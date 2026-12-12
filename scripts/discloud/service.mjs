import "dotenv/config";
import { activeDatabaseUrl } from "../database-configuration.mjs";
import { fork, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { request as httpRequest } from "node:http";
import {
  inside,
  lockPath,
  readJob,
  readJson,
  saveJob,
} from "../../scripts/update-state.mjs";
import { DiscloudApi } from "./api.mjs";
import { CloudController } from "./controller.mjs";
import { assertReceipt, assertVolume, installation } from "./persistence.mjs";
import {
  assertMysqlCutover,
  confirmMysqlInstallation,
} from "./mysql-cutover.mjs";
import { mysqlDatabase } from "./mysql-database.mjs";
import { reconcileMigrations } from "./migrations.mjs";

export function command(args, root, env = process.env) {
  return new Promise((done, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    child.once("error", () =>
      reject(new Error("Não foi possível iniciar a etapa de preparação.")),
    );
    child.once("exit", (code) =>
      code === 0
        ? done()
        : reject(new Error("A etapa de preparação terminou com erro.")),
    );
  });
}
export async function bootstrap(root, home) {
  const { createDatabase } = await import(
    pathToFileURL(resolve(root, "dist/database.js")).href
  );
  const { validateIdentity, validatePassword, hashPassword } = await import(
    pathToFileURL(resolve(root, "dist/portal/auth.js")).href
  );
  const database = createDatabase();
  try {
    if (await database.user.count({ where: { role: "ADMIN" } })) return;
    const identity = validateIdentity({
      name: process.env.NIMBO_BOOTSTRAP_ADMIN_NAME,
      email: process.env.NIMBO_BOOTSTRAP_ADMIN_EMAIL,
    });
    const passwordHash = await hashPassword(
      validatePassword(process.env.NIMBO_BOOTSTRAP_ADMIN_PASSWORD),
    );
    await database.$transaction(async (tx) => {
      if (await tx.user.count({ where: { role: "ADMIN" } })) return;
      const user = await tx.user.create({
        data: {
          ...identity,
          role: "ADMIN",
          adminRoleId: "administrador",
          credential: { create: { passwordHash } },
        },
      });
      await tx.auditEvent.create({
        data: {
          userId: user.id,
          action: "PORTAL_CREATED",
          detail:
            "Primeiro administrador configurado pelas variáveis da hospedagem.",
        },
      });
    });
    console.info(
      "[Nimbo/Discloud] Primeiro administrador configurado. As variáveis de cadastro podem ser removidas do painel.",
    );
  } catch {
    throw new Error(
      "Configure NIMBO_BOOTSTRAP_ADMIN_NAME, NIMBO_BOOTSTRAP_ADMIN_EMAIL e NIMBO_BOOTSTRAP_ADMIN_PASSWORD (10 a 128 caracteres) para o primeiro acesso.",
    );
  } finally {
    await database.$disconnect();
  }
}
export async function main({
  api: suppliedApi,
  controllerOptions = {},
  onController,
} = {}) {
  const root = realpathSync(process.cwd()),
    check = process.argv.includes("--check");
  const homePath = resolve(
    process.env.NIMBO_DATA_DIR || "/home/discloud/nimbo",
  );
  mkdirSync(homePath, { recursive: true, mode: 0o700 });
  const home = realpathSync(homePath);
  assertVolume(home);
  mkdirSync(inside(home, "data"), { recursive: true, mode: 0o700 });
  const databaseSource = process.env.DATABASE_URL ? "environment" : "portal";
  const selectedUrl = activeDatabaseUrl(home);
  const mysql = selectedUrl?.startsWith("mysql:");
  const url = mysql
    ? selectedUrl
    : `file:${inside(home, "data", "nimbo.db").replaceAll("\\", "/")}`;
  if (process.env.DATABASE_URL && process.env.DATABASE_URL !== url)
    throw new Error(
      "No pacote Discloud, o SQLite deve ficar em NIMBO_DATA_DIR/data/nimbo.db. Remova DATABASE_URL das variáveis do painel.",
    );
  Object.assign(process.env, {
    DATABASE_URL: url,
    NIMBO_DATABASE_SOURCE: selectedUrl ? databaseSource : "sqlite",
    NIMBO_HOME: home,
    HOST: process.env.HOST || "0.0.0.0",
    PORT: process.env.PORT || "8080",
  });
  let origin;
  try {
    origin = new URL(process.env.PUBLIC_ORIGIN);
  } catch {
    throw new Error(
      "Configure PUBLIC_ORIGIN com o endereço HTTPS definitivo do portal.",
    );
  }
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/"
  )
    throw new Error(
      "PUBLIC_ORIGIN deve conter apenas a origem HTTPS do portal.",
    );
  const version = `v${JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version}`;
  if (mysql) await assertMysqlCutover(root, home, url);
  assertReceipt(root, home, version);
  reconcileMigrations(
    root,
    undefined,
    mysql ? "prisma/mysql/migrations" : "prisma/migrations",
    mysql
      ? "hosting/discloud/mysql-migrations.json"
      : "hosting/discloud/migrations.json",
  );
  if (mysql || existsSync(inside(home, "data", "nimbo.db")))
    installation(home, true);
  const hasId = Boolean(process.env.DISCLOUD_APP_ID?.trim()),
    hasToken = Boolean(process.env.DISCLOUD_API_TOKEN?.trim());
  if (hasId !== hasToken)
    throw new Error(
      "Configure DISCLOUD_APP_ID e DISCLOUD_API_TOKEN juntos para habilitar o botão de atualização.",
    );
  const api =
    suppliedApi ??
    (hasId
      ? new DiscloudApi(
          process.env.DISCLOUD_APP_ID.trim(),
          process.env.DISCLOUD_API_TOKEN.trim(),
        )
      : undefined);
  let app,
    stopping,
    ending = false,
    accepting = false,
    controller;
  const expectedStops = new WeakSet();
  function exchange(child, message, expected, timeout = 90000) {
    return new Promise((done, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        child.off("message", receive);
        child.off("exit", failed);
        child.off("error", failed);
      };
      const failed = () => {
        cleanup();
        reject(new Error("O portal não concluiu a operação solicitada."));
      };
      const receive = (value) => {
        if (value?.type === expected) {
          cleanup();
          done(value);
        }
      };
      const timer = setTimeout(failed, timeout);
      child.on("message", receive);
      child.once("exit", failed);
      child.once("error", failed);
      if (message)
        child.send(message, (error) => {
          if (error) failed();
        });
    });
  }
  async function verify() {
    const host = ["0.0.0.0", "::"].includes(process.env.HOST)
      ? "127.0.0.1"
      : process.env.HOST;
    const { status, result } = await new Promise((done, reject) => {
      const request = httpRequest(
        {
          hostname: host,
          port: process.env.PORT,
          path: "/api/health",
          method: "GET",
          headers: { Host: origin.host },
          timeout: 10000,
        },
        (response) => {
          const chunks = [];
          let size = 0;
          response.on("data", (chunk) => {
            size += chunk.length;
            if (size > 64000)
              request.destroy(new Error("Resposta de saúde muito grande."));
            else chunks.push(chunk);
          });
          response.on("end", () => {
            try {
              done({
                status: response.statusCode,
                result: JSON.parse(Buffer.concat(chunks).toString()),
              });
            } catch {
              reject(new Error("Resposta de saúde inválida."));
            }
          });
          response.once("error", reject);
        },
      );
      request.once("timeout", () =>
        request.destroy(
          new Error("Verificação de disponibilidade excedeu o tempo limite."),
        ),
      );
      request.once("error", reject);
      request.end();
    });
    if (
      status !== 200 ||
      result.status !== "ok" ||
      result.application !== "Nimbo" ||
      result.version !== version
    )
      throw new Error(
        `A versão instalada não passou na verificação de disponibilidade (HTTP ${status}, aplicação ${String(result.application ?? "ausente").slice(0, 40)}, versão ${String(result.version ?? "ausente").slice(0, 40)}, esperada ${version}).`,
      );
  }
  async function start(probe = false, id = "") {
    if (app) throw new Error("A instância anterior continua ativa.");
    const managed = Boolean(api) || check || probe;
    const env = {
      ...process.env,
      NIMBO_MANAGED: managed ? "1" : "0",
      NIMBO_PROBE: probe ? "1" : "0",
      NIMBO_UPDATE_JOB: id,
      NIMBO_RELEASE_TAG: version,
    };
    for (const key of [
      "DISCLOUD_API_TOKEN",
      "NIMBO_BOOTSTRAP_ADMIN_PASSWORD",
      "NIMBO_BOOTSTRAP_ADMIN_EMAIL",
      "NIMBO_BOOTSTRAP_ADMIN_NAME",
    ])
      delete env[key];
    const child = fork(resolve(root, "dist/index.js"), [], {
      cwd: root,
      env,
      windowsHide: true,
      stdio: ["inherit", "inherit", "inherit", "ipc"],
    });
    app = child;
    child.once("exit", (code) => {
      if (app === child) app = undefined;
      if (!expectedStops.has(child) && !ending) {
        console.error("[Nimbo/Discloud] O portal encerrou inesperadamente.");
        process.exitCode = code || 1;
      }
    });
    child.on("message", (message) => {
      if (message?.type !== "NIMBO_UPDATE" || child !== app) return;
      let state;
      try {
        state =
          typeof message.id === "string" ? readJob(home, message.id) : null;
      } catch {
        state = null;
      }
      if (
        !api ||
        accepting ||
        controller.running ||
        ending ||
        !state ||
        state.phase !== "QUEUED" ||
        readJson(lockPath(home))?.id !== state.id
      ) {
        child.send({ type: "NIMBO_UPDATE_REJECTED", id: message.id });
        return;
      }
      accepting = true;
      state.supervisorPid = process.pid;
      saveJob(home, state);
      // A reserva é síncrona; o controlador também valida a trava na solicitação seguinte.
      child.send({ type: "NIMBO_UPDATE_ACCEPTED", id: state.id }, (error) => {
        if (!error)
          void controller
            .deploy(state)
            .catch(() => {
              console.error(
                "[Nimbo/Discloud] Não foi possível concluir a publicação.",
              );
              process.exitCode = 1;
            })
            .finally(() => {
              accepting = false;
            });
        else accepting = false;
      });
    });
    if (managed) await exchange(child, null, "NIMBO_READY");
    else {
      let ready = false;
      for (let attempt = 0; attempt < 100 && app === child; attempt++) {
        try {
          await verify();
          ready = true;
          break;
        } catch {
          await new Promise((done) => setTimeout(done, 100));
        }
      }
      if (!ready) throw new Error("O portal não iniciou.");
    }
  }
  async function stop() {
    if (!app) return;
    if (stopping) return stopping;
    const child = app;
    expectedStops.add(child);
    stopping = (async () => {
      const exited = new Promise((done) => child.once("exit", done));
      if (api || check || readJson(lockPath(home)))
        await exchange(child, { type: "NIMBO_STOP" }, "NIMBO_STOPPED");
      else child.kill("SIGTERM");
      await exited;
    })().finally(() => {
      stopping = undefined;
    });
    return stopping;
  }
  async function activate() {
    if (!app) throw new Error("Portal indisponível.");
    await exchange(app, { type: "NIMBO_ACTIVATE" }, "NIMBO_ACTIVE");
  }
  const migrate = () =>
    command(
      [
        resolve(root, "node_modules/prisma/build/index.js"),
        "migrate",
        "deploy",
      ],
      root,
    );
  const mysqlPersistence = mysql ? mysqlDatabase(url) : null;
  controller = new CloudController({
    root,
    home,
    api,
    lifecycle: { start, stop, verify, activate },
    migrate,
    ...(mysqlPersistence
      ? {
          backup: mysqlPersistence.backup,
          restore: mysqlPersistence.restore,
          fingerprintDatabase: mysqlPersistence.fingerprint,
          verifyDatabase: mysqlPersistence.assertPreserved,
          snapshotName: "database.mysql.json",
        }
      : {}),
    ...controllerOptions,
  });
  onController?.(controller);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      ending = true;
      void stop().catch(() => {
        process.exitCode = 1;
      });
    });
  // Canal de controle somente entre processos locais; não é uma rota HTTP.
  if (process.connected)
    process.on("message", (message) => {
      if (message?.type !== "NIMBO_SERVICE_STOP") return;
      ending = true;
      void stop()
        .then(() => {
          if (process.connected) process.disconnect();
        })
        .catch(() => {
          process.exitCode = 1;
          if (process.connected) process.disconnect();
        });
    });
  try {
    if (!(await controller.resume(version))) {
      await migrate();
      await bootstrap(root, home);
      if (mysql) confirmMysqlInstallation(home, url);
      installation(home, true);
      await start(check);
      await verify();
    }
    console.info(
      `[Nimbo/Discloud] ${version} iniciado; dados persistentes preparados.`,
    );
    if (check) {
      ending = true;
      await stop();
    }
  } catch (failure) {
    ending = true;
    await stop().catch(() => {});
    throw failure;
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  void main().catch((failure) => {
    let detail =
      failure instanceof Error ? failure.message : "Falha desconhecida.";
    for (const [key, value] of Object.entries(process.env)) {
      if (
        /TOKEN|PASSWORD|SECRET|ENCRYPTION_KEY/.test(key) &&
        value &&
        value.length > 3
      )
        detail = detail.replaceAll(value, "[oculto]");
    }
    console.error(
      "[Nimbo/Discloud] Inicialização interrompida. Confira PUBLIC_ORIGIN, as variáveis do primeiro administrador e o estado das migrações. O volume foi preservado.",
    );
    console.error(`[Nimbo/Discloud] ${detail.slice(0, 1000)}`);
    process.exitCode = 1;
  });
