import type { Express, Response } from "express";
import type { PrismaClient, User } from "../generated/prisma/client.js";
import { rateLimit } from "express-rate-limit";
import { createConnection } from "mariadb";
import { HttpError } from "./auth.js";
import { requireAdministrator } from "./authorization.js";
import {
  connectionUrl,
  savedConnection,
  saveConnection,
} from "../../scripts/database-configuration.mjs";
import { lockPath } from "../../scripts/update-state.mjs";
import { existsSync } from "node:fs";

export async function testMysqlConnection(url: string) {
  let connection;
  try {
    const parsed = new URL(url);
    connection = await createConnection({
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      database: parsed.pathname.slice(1),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      connectTimeout: 5000,
      socketTimeout: 5000,
    });
    const rows = await connection.query(
      "SELECT VERSION() AS version, DATABASE() AS name",
    );
    if (!/^8\./u.test(String(rows[0].version)))
      throw new Error("Versão incompatível");
    const tables = await connection.query(
      "SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()",
    );
    return {
      version: String(rows[0].version),
      tables: Number(tables[0].total),
    };
  } catch {
    throw new HttpError(
      400,
      "Não foi possível validar o MySQL 8. Confira as credenciais, a VLAN e o cluster da aplicação.",
    );
  } finally {
    await connection?.end();
  }
}
export class DatabaseConfiguration {
  constructor(
    readonly home = process.env.NIMBO_HOME ?? process.cwd(),
    readonly encryptionKey = process.env.DISCORD_TOKEN_ENCRYPTION_KEY ?? "",
    readonly tester = testMysqlConnection,
  ) {}
  status() {
    const saved = savedConnection(this.home, this.encryptionKey);
    const url = saved ? new URL(saved.url) : null;
    return {
      provider: (process.env.DATABASE_URL || "file:").startsWith(
        "mysql:",
      )
        ? "mysql"
        : "sqlite",
      configured: Boolean(saved),
      encryptionReady: /^[a-f0-9]{64}$/iu.test(this.encryptionKey),
      host: url?.hostname ?? "",
      port: Number(url?.port || 3306),
      database: url?.pathname.slice(1) ?? "nimbo",
      username: url ? decodeURIComponent(url.username) : "",
      passwordSaved: Boolean(saved),
      environmentOverride:
        process.env.NIMBO_DATABASE_SOURCE === "environment" ||
        (!process.env.NIMBO_DATABASE_SOURCE && Boolean(process.env.DATABASE_URL)),
      testedAt: saved?.testedAt ?? null,
    };
  }
  async validate(body: Record<string, unknown>) {
    const saved = savedConnection(this.home, this.encryptionKey);
    let password = body.password;
    if (password === "" && saved) {
      const previous = new URL(saved.url);
      if (
        body.host !== previous.hostname ||
        Number(body.port) !== Number(previous.port || 3306) ||
        body.database !== previous.pathname.slice(1) ||
        body.username !== decodeURIComponent(previous.username)
      )
        throw new HttpError(
          400,
          "Informe a senha ao alterar o destino ou o usuário.",
        );
      password = decodeURIComponent(previous.password);
    }
    let url: string;
    try {
      url = connectionUrl({ ...body, port: Number(body.port), password });
    } catch {
      throw new HttpError(
        400,
        "Confira o host, a porta, a base, o usuário e a senha do MySQL.",
      );
    }
    return { url, result: await this.tester(url) };
  }
}
export function registerDatabaseRoutes(
  app: Express,
  database: PrismaClient,
  configuration = new DatabaseConfiguration(),
) {
  async function administrator(response: Response) {
    const user = response.locals.user as User | undefined;
    if (!user) throw new HttpError(401, "Entre na sua conta para continuar.");
    return requireAdministrator(database, user.id);
  }
  app.get("/api/database/configuration", async (_request, response) => {
    await administrator(response);
    response.json(configuration.status());
  });
  app.use(
    ["/api/database/test", "/api/database/configuration"],
    rateLimit({
      windowMs: 60000,
      limit: 10,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );
  for (const action of ["test", "configuration"])
    app.post(`/api/database/${action}`, async (request, response) => {
      const user = await administrator(response);
      if (existsSync(lockPath(configuration.home)))
        throw new HttpError(
          409,
          "Aguarde a manutenção terminar antes de configurar o banco.",
        );
      const { url, result } = await configuration.validate(request.body ?? {});
      if (action === "configuration") {
        // Permissions are revalidated after the connection attempt and before storing a secret.
        await requireAdministrator(database, user.id);
        if (existsSync(lockPath(configuration.home)))
          throw new HttpError(409, "Existe uma manutenção em andamento.");
        if (!configuration.status().encryptionReady)
          throw new HttpError(
            409,
            "Configure a chave de criptografia da instalação.",
          );
        await database.auditEvent.create({
          data: {
            userId: user.id,
            action: "DATABASE_CONNECTION_VALIDATED",
            detail:
              "Administrador validou a conexão MySQL e solicitou seu armazenamento para migração.",
          },
        });
        saveConnection(configuration.home, url, configuration.encryptionKey);
      }
      response.json({
        ...result,
        ...(action === "configuration"
          ? { configuration: configuration.status() }
          : {}),
      });
    });
}
