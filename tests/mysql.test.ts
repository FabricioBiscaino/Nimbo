import assert from "node:assert/strict";
import { test } from "node:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createDatabase } from "../src/database.js";
import { databaseUrl } from "../src/config.js";
import {
  transferDatabase,
  readImage,
  imageDigest,
  orderedModels,
} from "../src/database-transfer.js";
import { hashPassword, newSession } from "../src/portal/auth.js";
import { SettingsRepository } from "../src/settings.js";
import { testMysqlConnection } from "../src/portal/database-configuration.js";
import {
  saveConnection,
  activeDatabaseUrl,
} from "../scripts/database-configuration.mjs";
import { createPortalApp } from "../src/portal/app.js";
import { randomUUID } from "node:crypto";
import { CloudController } from "../scripts/discloud/controller.mjs";
import {
  saveJob,
  readJob,
  writeJson,
  lockPath,
  jobDirectory,
} from "../scripts/update-state.mjs";
import {
  assertMysqlCutover,
  databaseIdentity,
} from "../scripts/discloud/mysql-cutover.mjs";
import Sqlite from "better-sqlite3";
import { mysqlDatabase } from "../scripts/discloud/mysql-database.mjs";

const mysqlUrl = process.env.NIMBO_TEST_MYSQL_URL;
test(
  "MySQL preserva todas as tabelas, acesso, falha transacional e rollback para SQLite",
  { skip: !mysqlUrl },
  async () => {
    // Only an explicitly supplied dedicated, empty database is accepted.
    assert.match(
      new URL(mysqlUrl!).pathname,
      /^\/nimbo_(test|lab)[a-zA-Z0-9_]*$/,
    );
    mkdirSync("work", { recursive: true });
    const home = mkdtempSync(resolve("work/mysql-test-"));
    const sqliteUrl = databaseUrl(`file:${join(home, "source.db")}`);
    const rollbackUrl = databaseUrl(`file:${join(home, "rollback.db")}`);
    for (const url of [sqliteUrl, rollbackUrl])
      execFileSync(
        process.execPath,
        ["node_modules/prisma/build/index.js", "migrate", "deploy"],
        { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" },
      );
    const source = createDatabase(sqliteUrl),
      target = createDatabase(mysqlUrl!),
      rollback = createDatabase(rollbackUrl);
    const server = createServer();
    function transferUsingSavedConnection() {
      const configurationHome = mkdtempSync(
        resolve("work/mysql-saved-target-test-"),
      );
      const encryptionKey = "d".repeat(64);
      saveConnection(configurationHome, mysqlUrl!, encryptionKey);
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          "scripts/database-transfer.ts",
          "--confirm-stopped",
        ],
        {
          env: {
            ...process.env,
            NIMBO_HOME: configurationHome,
            NIMBO_TRANSFER_SOURCE: sqliteUrl,
            NIMBO_TRANSFER_TARGET: "",
            NIMBO_TRANSFER_RECEIPT: "",
            DISCORD_TOKEN_ENCRYPTION_KEY: encryptionKey,
          },
          stdio: "pipe",
        },
      );
      assert.equal(
        activeDatabaseUrl(configurationHome, {
          DISCORD_TOKEN_ENCRYPTION_KEY: encryptionKey,
        }),
        mysqlUrl,
      );
      return JSON.parse(
        readFileSync(
          join(configurationHome, "work/mysql-transfer.json"),
          "utf8",
        ),
      );
    }
    try {
      // Start with a completely empty MySQL and exercise automatic schema preparation.
      transferUsingSavedConnection();
      assert.equal(
        await target.user.count(),
        0,
        "A base de laboratório deve estar vazia",
      );
      const fields = JSON.parse(readFileSync("prisma/model-map.json", "utf8"));
      const values: Record<string, Record<string, unknown>> = {};
      const password = "Fixture MySQL password 2026";
      for (const model of orderedModels) {
        const api = (source as any)[
          model.name[0]!.toLowerCase() + model.name.slice(1)
        ];
        const initial = await api.findFirst();
        if (initial) {
          values[model.name] = initial;
          continue;
        }
        const data: Record<string, unknown> = {};
        for (const field of model.fields.filter(
          (field) => field.kind !== "object",
        )) {
          data[field.name] =
            field.type === "DateTime"
              ? new Date("2026-12-12T03:04:05.123Z")
              : field.type === "Int"
                ? 42
                : field.type === "Boolean"
                  ? true
                  : ((
                      {
                        UserRole: "ADMIN",
                        CommandMode: "BOTH",
                        SubscriptionStatus: "AUTHORIZED",
                        SupportMessageKind: "INTERNAL",
                      } as Record<string, string>
                    )[field.type] ?? `${model.name}-${field.name}`);
        }
        for (const relation of fields
          .find((item: any) => item.name === model.name)
          .fields.filter((field: any) => field.relationFromFields.length))
          relation.relationFromFields.forEach(
            (name: string, index: number) =>
              (data[name] =
                values[relation.type]![relation.relationToFields[index]]),
          );
        if (model.name === "User")
          Object.assign(data, {
            name: "Administrador fictício",
            email: "mysql@nimbo.test",
            removedAt: null,
            adminRoleId: "administrador",
          });
        if (model.name === "PasswordCredential")
          data.passwordHash = await hashPassword(password);
        if (model.name === "WebSession")
          data.expiresAt = new Date("2030-01-01T00:00:00Z");
        if (model.name === "SupportMessage")
          data.body = "Mensagem privada com emoji 🧪 e acentuação\n".repeat(
            2000,
          );
        values[model.name] = await api.create({ data });
      }
      const original = imageDigest(await readImage(source));
      await source.$executeRawUnsafe(
        "CREATE TABLE legacy_data (id TEXT PRIMARY KEY)",
      );
      await assert.rejects(transferDatabase(source, target), /fora do modelo/);
      await source.$executeRawUnsafe("DROP TABLE legacy_data");
      const initialTarget = imageDigest(await readImage(target));
      await assert.rejects(
        transferDatabase(source, target, () => {
          throw new Error("Falha injetada antes do commit");
        }),
      );
      assert.equal(imageDigest(await readImage(target)), initialTarget);
      const connectionCheck = await testMysqlConnection(mysqlUrl!);
      assert.match(connectionCheck.version, /^(?:8\.|9\.0(?:\.|$))/);
      const report = transferUsingSavedConnection();
      assert.equal(report.tables, orderedModels.length);
      assert.equal(imageDigest(await readImage(target)), original);
      await assert.rejects(transferDatabase(source, target), /Destino contém/);
      assert.equal(imageDigest(await readImage(source)), original);
      const migrationHome = mkdtempSync(resolve("work/mysql-cutover-test-"));
      mkdirSync(join(migrationHome, "data"));
      const sqliteBackup = new Sqlite(join(home, "source.db"), {
        readonly: true,
      });
      try {
        await sqliteBackup.backup(join(migrationHome, "data/nimbo.db"));
      } finally {
        sqliteBackup.close();
      }
      await assert.rejects(
        assertMysqlCutover(process.cwd(), migrationHome, mysqlUrl!),
        /Recibo/,
      );
      writeJson(join(migrationHome, "work/mysql-transfer.json"), {
        protocol: 1,
        database: databaseIdentity(mysqlUrl!),
        sha256: original,
      });
      await assertMysqlCutover(process.cwd(), migrationHome, mysqlUrl!);
      await assert.rejects(
        assertMysqlCutover(
          process.cwd(),
          migrationHome,
          new URL("/another_database", mysqlUrl!).href,
        ),
        /difere/,
      );
      // Exercise the actual portal routes against the migrated MySQL database.
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      const address = server.address() as { port: number };
      const origin = `http://127.0.0.1:${address.port}`;
      server.on(
        "request",
        createPortalApp({
          database: target,
          repository: new SettingsRepository(target),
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
      const login = await fetch(origin + "/api/admin/auth/login", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ email: "mysql@nimbo.test", password }),
      });
      assert.equal(login.status, 200);
      assert.ok(login.headers.get("set-cookie")?.includes("HttpOnly"));
      const cookie = login.headers.getSetCookie()[0]!.split(";")[0]!;
      const access = await fetch(origin + "/api/admin/admin-roles", {
        headers: { Cookie: cookie },
      });
      assert.equal(access.status, 200);
      const csrf = await fetch(origin + "/api/admin/admin-roles", {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: "https://foreign.invalid",
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      assert.equal(csrf.status, 403);
      const clientSession = newSession();
      const client = await target.user.create({
        data: {
          name: "Cliente MySQL",
          role: "CLIENT",
          sessions: {
            create: {
              tokenHash: clientSession.hash,
              expiresAt: clientSession.expiresAt,
            },
          },
        },
      });
      const clientForbidden = await fetch(origin + "/api/admin/admin-roles", {
        headers: { Cookie: `nimbo_admin_session=${clientSession.token}` },
      });
      assert.equal(clientForbidden.status, 401);
      const supportSession = newSession();
      await target.user.create({
        data: {
          name: "Suporte MySQL",
          role: "ADMIN",
          adminRoleId: "suporte",
          sessions: {
            create: {
              tokenHash: supportSession.hash,
              expiresAt: supportSession.expiresAt,
            },
          },
        },
      });
      const supportForbidden = await fetch(origin + "/api/admin/admin-roles", {
        method: "POST",
        headers: {
          Cookie: `nimbo_admin_session=${supportSession.token}`,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      assert.equal(supportForbidden.status, 403);
      await target.user.update({
        where: { id: client.id },
        data: { active: false },
      });
      const suspended = await fetch(origin + "/api/client/overview", {
        headers: { Cookie: `nimbo_client_session=${clientSession.token}` },
      });
      assert.equal(suspended.status, 401);
      const denied = await fetch(origin + "/api/overview");
      assert.equal(denied.status, 401);
      // MySQL update snapshots restore both the original schema and migration history.
      const persistence = mysqlDatabase(mysqlUrl!);
      const snapshot = join(home, "database.mysql.json");
      await persistence.backup(home, snapshot);
      const expected = persistence.fingerprint(snapshot);
      await target.user.update({
        where: { id: values.User!.id as string },
        data: { name: "Alteração inválida" },
      });
      await assert.rejects(persistence.assertPreserved("", expected));
      await target.$executeRawUnsafe(
        "ALTER TABLE users ADD COLUMN failed_migration INT NULL",
      );
      await persistence.restore(home, snapshot);
      await persistence.assertPreserved("", expected);
      // Exercise the production controller with a failed DDL migration and API/lifecycle doubles.
      const controllerHome = mkdtempSync(
        resolve("work/mysql-controller-test-"),
      );
      writeJson(join(controllerHome, ".nimbo-installation.json"), {
        id: randomUUID(),
      });
      const events: string[] = [];
      const state = {
        id: randomUUID(),
        phase: "QUEUED",
        release: { id: 1, tag: "v2.0.0" },
        previousVersion: "v1.0.0",
        events: [],
        startedAt: new Date().toISOString(),
        committed: false,
      };
      writeJson(lockPath(controllerHome), { id: state.id });
      mkdirSync(jobDirectory(controllerHome, state.id), { recursive: true });
      saveJob(controllerHome, state);
      const controller = new CloudController({
        root: controllerHome,
        home: controllerHome,
        api: { deploy: async () => events.push("deploy") },
        lifecycle: {
          stop: async () => events.push("stop"),
          start: async () => events.push("start"),
          verify: async () => events.push("verify"),
          activate: async () => events.push("activate"),
        },
        prepare: async (
          _home: string,
          _state: unknown,
          targetDirectory: string,
        ) => {
          mkdirSync(join(targetDirectory, "prisma/mysql"), { recursive: true });
          writeJson(join(targetDirectory, "package.json"), { version: "2.0.0" });
          copyFileSync(
            "prisma/mysql/schema.prisma",
            join(targetDirectory, "prisma/mysql/schema.prisma"),
          );
        },
        adapt: () => {},
        pack: () => Buffer.from("fixture"),
        prepareRuntime: async () => ({ changed: false }),
        activateRuntime: () => {},
        restoreRuntime: () => {},
        finishRuntime: () => {},
        backup: persistence.backup,
        restore: persistence.restore,
        fingerprintDatabase: persistence.fingerprint,
        verifyDatabase: persistence.assertPreserved,
        snapshotName: "database.mysql.json",
        migrate: async () => {
          await target.$executeRawUnsafe(
            "ALTER TABLE users ADD COLUMN failed_controller_migration INT NULL",
          );
          await target.user.updateMany({
            data: { name: "Migração corrompida" },
          });
          throw new Error("Falha simulada de DDL");
        },
      });
      await controller.deploy(state);
      await controller.resume("v2.0.0");
      assert.equal(readJob(controllerHome, state.id).phase, "RESTORING");
      assert.ok(!events.includes("activate"));
      await controller.resume("v1.0.0");
      assert.equal(readJob(controllerHome, state.id).phase, "ROLLED_BACK");
      await persistence.assertPreserved("", expected);
      // Simulate valid new writes after cutover, then return all data to a fresh SQLite.
      await target.auditEvent.create({
        data: {
          action: "POST_CUTOVER",
          detail: "Registro fictício após a virada",
        },
      });
      const current = imageDigest(await readImage(target));
      await transferDatabase(target, rollback, undefined, "mysql");
      assert.equal(imageDigest(await readImage(rollback)), current);
      assert.equal(
        await rollback.auditEvent.count({ where: { action: "POST_CUTOVER" } }),
        1,
      );
      assert.equal(imageDigest(await readImage(source)), original);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((done) =>
        server.listening ? server.close(() => done()) : done(),
      );
      await Promise.all([
        source.$disconnect(),
        target.$disconnect(),
        rollback.$disconnect(),
      ]);
    }
  },
);
