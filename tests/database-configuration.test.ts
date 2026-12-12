import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { createServer } from "node:http";
import { test } from "node:test";
import { createDatabase } from "../src/database.js";
import { SettingsRepository } from "../src/settings.js";
import { createPortalApp } from "../src/portal/app.js";
import { DatabaseConfiguration } from "../src/portal/database-configuration.js";
import { newSession, HttpError } from "../src/portal/auth.js";
import {
  mysqlConnectionOptions,
  savedConnection,
  activeDatabaseUrl,
  activateConnection,
  saveConnection,
} from "../scripts/database-configuration.mjs";
import { writeJson, lockPath } from "../scripts/update-state.mjs";

test("configuração MySQL no portal protege credenciais, acesso, destino e ativação", async () => {
  assert.equal(
    mysqlConnectionOptions("mysql://user:password@nimbo.discloud:3306/nimbo")
      .allowPublicKeyRetrieval,
    true,
  );
  assert.equal(mysqlConnectionOptions("mysql://user:password@mysql_qa:3306/nimbo").allowPublicKeyRetrieval, true);
  const publicOptions = mysqlConnectionOptions(
    "mysql://user:password@database.example.com:3306/nimbo",
  );
  assert.equal(publicOptions.allowPublicKeyRetrieval, false);
  assert.deepEqual(publicOptions.ssl, { rejectUnauthorized: true });
  mkdirSync("work", { recursive: true });
  const home = mkdtempSync(resolve("work/database-settings-test-"));
  const url = `file:${join(home, "source.db").replaceAll("\\", "/")}`;
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" },
  );
  const database = createDatabase(url),
    encryptionKey = "a".repeat(64);
  let connectionAttempts = 0;
  const configuration = new DatabaseConfiguration(
    home,
    encryptionKey,
    async (url) => {
      connectionAttempts++;
      if (new URL(url).password === "invalid")
        throw new HttpError(400, "Conexão recusada.");
      return { version: "8.4.7", tables: 0 };
    },
  );
  const server = createServer();
  try {
    const cookies: Record<string, string> = {};
    for (const [name, role] of Object.entries({
      admin: "administrador",
      manager: "gerencia",
      support: "suporte",
      client: null,
    })) {
      const session = newSession();
      await database.user.create({
        data: {
          name,
          role: role ? "ADMIN" : "CLIENT",
          adminRoleId: role,
          sessions: {
            create: { tokenHash: session.hash, expiresAt: session.expiresAt },
          },
        },
      });
      cookies[name] =
        `nimbo_${role ? "admin" : "client"}_session=${session.token}`;
    }
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    server.on(
      "request",
      createPortalApp({
        database,
        repository: new SettingsRepository(database),
        databaseConfiguration: configuration,
        origin,
        development: false,
        bot: {
          status: () => ({
            online: false,
            configured: false,
            name: null,
            latency: null,
            uptimeSeconds: 0,
            prefixCommandsEnabled: false,
            inviteUrl: null,
          }),
          guilds: () => [],
        },
      }),
    );
    async function request(
      path: string,
      role = "admin",
      body?: unknown,
      foreign = false,
    ) {
      const response = await fetch(
        origin +
          `/api/${role === "client" ? "client" : "admin"}/database/` +
          path,
        {
          method: body ? "POST" : "GET",
          headers: {
            Cookie: cookies[role] ?? "",
            Origin: foreign ? "https://foreign.invalid" : origin,
            "Content-Type": "application/json",
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      );
      return { status: response.status, data: await response.json() };
    }
    assert.equal((await request("configuration", "anonymous")).status, 401);
    for (const role of ["manager", "support", "client"])
      assert.equal((await request("configuration", role)).status, 403);
    assert.equal((await request("configuration")).data.database, "nimbo");
    const fields = {
      host: "nimbo.discloud",
      port: 3306,
      database: "nimbo",
      username: "nimbo_user",
      password: "fixture-secret-@:#ç",
    };
    assert.equal(
      (await request("configuration", "admin", fields, true)).status,
      403,
    );
    assert.equal(connectionAttempts, 0);
    assert.equal((await request("test", "admin", fields)).status, 200);
    assert.equal(savedConnection(home, encryptionKey), null);
    const saved = await request("configuration", "admin", fields);
    assert.equal(saved.status, 200);
    assert.equal(saved.data.configuration.passwordSaved, true);
    assert.ok(!JSON.stringify(saved.data).includes(fields.password));
    const disk = readFileSync(
      join(home, "data/database-connection.json"),
      "utf8",
    );
    assert.ok(!disk.includes(fields.password));
    assert.ok(!disk.includes(fields.host));
    assert.equal(
      decodeURIComponent(
        new URL(savedConnection(home, encryptionKey)!.url).password,
      ),
      fields.password,
    );
    assert.equal(
      activeDatabaseUrl(home, { DISCORD_TOKEN_ENCRYPTION_KEY: encryptionKey }),
      undefined,
    );
    assert.equal(
      (await request("configuration", "admin", { ...fields, password: "" }))
        .status,
      200,
    );
    const preserved = savedConnection(home, encryptionKey)!;
    assert.equal(
      (
        await request("configuration", "admin", {
          ...fields,
          password: "invalid",
        })
      ).status,
      400,
    );
    assert.equal(savedConnection(home, encryptionKey)!.id, preserved.id);
    assert.equal(
      (
        await request("test", "admin", {
          ...fields,
          host: "other.discloud",
          password: "",
        })
      ).status,
      400,
    );
    for (const role of ["manager", "support", "client"])
      assert.equal((await request("configuration", role, fields)).status, 403);
    activateConnection(home, preserved.id);
    assert.equal(
      activeDatabaseUrl(home, { DISCORD_TOKEN_ENCRYPTION_KEY: encryptionKey }),
      preserved.url,
    );
    assert.equal(
      activeDatabaseUrl(home, {
        DATABASE_URL: "file:./rollback.db",
        DISCORD_TOKEN_ENCRYPTION_KEY: encryptionKey,
      }),
      "file:./rollback.db",
    );
    saveConnection(
      home,
      preserved.url.replace("nimbo.discloud", "replacement.discloud"),
      encryptionKey,
    );
    assert.equal(
      activeDatabaseUrl(home, { DISCORD_TOKEN_ENCRYPTION_KEY: encryptionKey }),
      preserved.url,
    );
    assert.throws(() => savedConnection(home, "b".repeat(64)), /chave/);
    writeJson(lockPath(home), { id: "maintenance" });
    assert.equal((await request("test", "admin", fields)).status, 409);
    const audit = await database.auditEvent.findMany();
    assert.ok(audit.length > 0);
    assert.ok(!JSON.stringify(audit).includes(fields.password));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) =>
      server.listening ? server.close(() => done()) : done(),
    );
    await database.$disconnect();
  }
});
