import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  copyFileSync,
  readdirSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import Database from "better-sqlite3";
import { overlay } from "./package.mjs";
import { zip, retimeZip, crc32 } from "./zip.mjs";
import { DiscloudApi, DeployRejected, DeployUncertain } from "./api.mjs";
import {
  fingerprint,
  assertPreserved,
  installation,
  receipt,
  assertReceipt,
} from "./persistence.mjs";
import { prepareDependencies, dependencySignature } from "./runtime.mjs";
import {
  activateDependencies,
  restoreDependencies,
  repairDependencies,
  runtimeDirectory,
} from "./dependency-state.mjs";
import { CloudController } from "./controller.mjs";
import { backupDatabase } from "./database.mjs";
import { writeMigrationInventory, reconcileMigrations } from "./migrations.mjs";
import {
  jobDirectory,
  lockPath,
  readJob,
  saveJob,
  writeJson,
} from "../update-state.mjs";

const work = resolve("work");
mkdirSync(work, { recursive: true });
function directory(prefix = "hosting-qa-") {
  return mkdtempSync(join(work, prefix));
}
function dbFixture(home) {
  mkdirSync(join(home, "data"), { recursive: true });
  const file = join(home, "data/nimbo.db"),
    db = new Database(file);
  db.exec(
    "PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT);CREATE TABLE guilds(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),plan TEXT);CREATE TABLE audit_events(id TEXT PRIMARY KEY,guild_id TEXT REFERENCES guilds(id),action TEXT);",
  );
  db.prepare("INSERT INTO users VALUES(?,?)").run(
    "client-qa",
    "Cliente de teste",
  );
  db.prepare("INSERT INTO users VALUES(?,?)").run(
    "admin-qa",
    "Administrador de teste",
  );
  db.prepare("INSERT INTO guilds VALUES(?,?,?)").run(
    "guild-qa",
    "client-qa",
    "PREMIUM",
  );
  db.prepare("INSERT INTO audit_events VALUES(?,?,?)").run(
    "event-qa",
    "guild-qa",
    "CREATED",
  );
  db.close();
  return file;
}
function packageFixture(root, version = "1.0.0", dependency = "1.0.0") {
  writeJson(join(root, "package.json"), {
    name: "nimbo",
    version,
    engines: { node: ">=24.17.0" },
  });
  writeJson(join(root, "package-lock.json"), {
    lockfileVersion: 3,
    version,
    packages: {
      "": { version, dependencies: { example: dependency } },
      "node_modules/example": { version: dependency },
    },
  });
}
function job(home) {
  const state = {
    id: randomUUID(),
    phase: "QUEUED",
    release: { id: 1, tag: "v2.0.0" },
    previousVersion: "v1.0.0",
    events: [],
    startedAt: new Date().toISOString(),
    committed: false,
  };
  mkdirSync(jobDirectory(home, state.id), { recursive: true });
  writeJson(lockPath(home), { id: state.id });
  saveJob(home, state);
  return state;
}
function controllerFixture(overrides = {}) {
  const root = directory(),
    home = directory();
  packageFixture(root);
  dbFixture(home);
  installation(home, true);
  const state = job(home),
    events = [];
  const lifecycle = {
    stop: async () => events.push("stop"),
    start: async () => events.push("start"),
    verify: async () => events.push("verify"),
    activate: async () => events.push("activate"),
  };
  const options = {
    root,
    home,
    lifecycle,
    api: { deploy: async () => events.push("deploy") },
    prepare: async (_home, _state, target) => {
      mkdirSync(target, { recursive: true });
      packageFixture(target, "2.0.0");
    },
    adapt: () => {},
    pack: () => zip([["package.json", Buffer.from("{}")]]),
    prepareRuntime: async () => ({ changed: false }),
    migrate: async () => events.push("migrate"),
    ...overrides,
  };
  return {
    root,
    home,
    state,
    events,
    lifecycle,
    options,
    controller: new CloudController(options),
  };
}
function dosTime(bytes) {
  const d = bytes.readUInt16LE(12),
    t = bytes.readUInt16LE(10);
  return Date.UTC(
    1980 + (d >> 9),
    ((d >> 5) & 15) - 1,
    d & 31,
    t >> 11,
    (t >> 5) & 63,
    (t & 31) * 2,
  );
}

test("ZIP usa horário atual e mantém conteúdo e CRC", () => {
  const before = Date.now(),
    content = Buffer.from("Nimbo ☁️"),
    bytes = zip([["index.js", content]]),
    after = Date.now();
  assert.ok(dosTime(bytes) >= before - 2000 && dosTime(bytes) <= after);
  const start = 30 + bytes.readUInt16LE(26),
    restored = inflateRawSync(
      bytes.subarray(start, start + bytes.readUInt32LE(18)),
    );
  assert.deepEqual(restored, content);
  assert.equal(bytes.readUInt32LE(14), crc32(content));
});
test("reenvio e rollback renovam timestamps sem alterar conteúdo nem o ZIP original", () => {
  const original = zip([["index.js", Buffer.from("previous")]]),
    copy = Buffer.from(original),
    first = retimeZip(original),
    second = retimeZip(original);
  assert.ok(dosTime(first) > dosTime(original));
  assert.ok(dosTime(second) > dosTime(first));
  assert.deepEqual(original, copy);
  const central = second.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.equal(second.readUInt16LE(central + 14), second.readUInt16LE(12));
  assert.equal(second.readUInt32LE(14), original.readUInt32LE(14));
});
test("ZIP rejeita caminhos perigosos e nomes duplicados", () => {
  for (const path of ["../data", "/data", "a\\b", "C:data"])
    assert.throws(() => zip([[path, Buffer.from("x")]]));
  assert.throws(() =>
    zip([
      ["a", Buffer.from("x")],
      ["A", Buffer.from("y")],
    ]),
  );
  assert.throws(() => retimeZip(Buffer.from("invalid")));
});
test("API confirma commit e depois solicita restart nas rotas documentadas", async () => {
  const calls = [],
    api = new DiscloudApi("test-app", "test-token", async (url, options) => {
      calls.push({ url, method: options.method, body: options.body });
      return Response.json({ status: "ok" });
    }, { transport: "http" });
  await api.deploy(zip([["package.json", Buffer.from("{}")]]));
  assert.deepEqual(
    calls.map((c) => c.url.split("/").at(-1)),
    ["commit", "restart"],
  );
  assert.ok(calls[0].body.get("file") instanceof Blob);
  assert.equal(calls[1].body, undefined);
});
test("recusa explícita do commit não solicita reinício", async () => {
  let calls = 0;
  const api = new DiscloudApi("test-app", "test-token", async () => {
    calls++;
    return Response.json({ status: "error" }, { status: 401 });
  }, { transport: "http" });
  await assert.rejects(
    api.deploy(zip([["a", Buffer.from("x")]])),
    DeployRejected,
  );
  assert.equal(calls, 1);
});
test("erro após o commit é incerto e não autoriza restaurar dados", async () => {
  let calls = 0;
  const api = new DiscloudApi("test-app", "test-token", async () => {
    calls++;
    return Response.json(
      { status: calls === 1 ? "ok" : "error" },
      { status: calls === 1 ? 200 : 403 },
    );
  }, { transport: "http" });
  await assert.rejects(
    api.deploy(zip([["a", Buffer.from("x")]])),
    DeployUncertain,
  );
  assert.equal(calls, 2);
});
test("contas, servidor e histórico são preservados em migração aditiva", () => {
  const home = directory(),
    file = dbFixture(home),
    expected = fingerprint(file);
  const db = new Database(file);
  db.exec("ALTER TABLE guilds ADD COLUMN description TEXT");
  db.close();
  assert.doesNotThrow(() => assertPreserved(file, expected));
});
test("detecta perda ou alteração de registros antes de ativar", () => {
  const home = directory(),
    file = dbFixture(home),
    expected = fingerprint(file),
    db = new Database(file);
  db.prepare("UPDATE guilds SET plan=?").run("FREE");
  db.close();
  assert.throws(() => assertPreserved(file, expected), /não foram preservados/);
});
test("recibo impede recriação silenciosa se o volume perdeu sua identidade", () => {
  const root = directory(),
    home = directory(),
    file = dbFixture(home),
    state = job(home);
  installation(home, true);
  state.backupCompleted = true;
  saveJob(home, state);
  writeJson(
    join(root, "hosting/discloud/deployment.json"),
    receipt(home, state, fingerprint(file)),
  );
  assert.ok(assertReceipt(root, home, "v2.0.0"));
  const fresh = directory();
  dbFixture(fresh);
  assert.throws(
    () => assertReceipt(root, fresh, "v2.0.0"),
    /Identidade persistente ausente/,
  );
});
test("recibo permite novos dados após uma atualização concluída", () => {
  const root = directory(),
    home = directory(),
    file = dbFixture(home),
    state = job(home);
  installation(home, true);
  state.backupCompleted = true;
  writeJson(
    join(root, "hosting/discloud/deployment.json"),
    receipt(home, state, fingerprint(file)),
  );
  state.committed = true;
  state.phase = "COMPLETE";
  saveJob(home, state);
  const db = new Database(file);
  db.prepare("INSERT INTO users VALUES(?,?)").run("new-user", "Nova conta");
  db.close();
  assert.ok(assertReceipt(root, home, "v2.0.0"));
});
test("mudança só da versão não reinstala dependências", async () => {
  const root = directory(),
    home = directory(),
    target = join(home, "candidate");
  mkdirSync(target);
  packageFixture(root, "1.0.0");
  packageFixture(target, "2.0.0");
  let called = false;
  assert.equal(
    dependencySignature(join(root, "package-lock.json")),
    dependencySignature(join(target, "package-lock.json")),
  );
  assert.deepEqual(
    await prepareDependencies(root, home, target, randomUUID(), async () => {
      called = true;
    }),
    { changed: false },
  );
  assert.equal(called, false);
});
test("prepara novas dependências isoladamente, sem credenciais e sem trocar as atuais", async () => {
  const root = directory(),
    home = directory(),
    target = join(home, "candidate");
  mkdirSync(target);
  packageFixture(root);
  packageFixture(target, "2.0.0", "2.0.0");
  mkdirSync(join(root, "node_modules"));
  writeFileSync(join(root, "node_modules/current"), "old");
  const id = randomUUID(),
    result = await prepareDependencies(
      root,
      home,
      target,
      id,
      async (staging, env) => {
        assert.notEqual(env.DATABASE_URL, process.env.DATABASE_URL);
        assert.ok(
          !Object.keys(env).some((k) =>
            /TOKEN|PASSWORD|SECRET|ENCRYPTION_KEY|^NIMBO_/i.test(k),
          ),
        );
        mkdirSync(join(staging, "node_modules"));
        writeFileSync(join(staging, "node_modules/current"), "new");
      },
    );
  assert.equal(readFileSync(join(root, "node_modules/current"), "utf8"), "old");
  const state = {
    id,
    runtime: result,
    previousVersion: "v1.0.0",
    release: { tag: "v2.0.0" },
  };
  activateDependencies(root, state);
  assert.equal(readFileSync(join(root, "node_modules/current"), "utf8"), "new");
  restoreDependencies(root, state);
  assert.equal(readFileSync(join(root, "node_modules/current"), "utf8"), "old");
});
test("interrupção antes do commit recupera dependências anteriores no bootstrap", () => {
  const root = directory(),
    id = randomUUID(),
    stage = runtimeDirectory(root, id);
  packageFixture(root);
  mkdirSync(join(root, "node_modules"));
  writeFileSync(join(root, "node_modules/current"), "old");
  mkdirSync(join(stage, "node_modules"), { recursive: true });
  writeFileSync(join(stage, "node_modules/current"), "new");
  activateDependencies(root, {
    id,
    runtime: { changed: true },
    previousVersion: "v1.0.0",
    release: { tag: "v2.0.0" },
  });
  repairDependencies(root);
  assert.equal(readFileSync(join(root, "node_modules/current"), "utf8"), "old");
});
test("controlador prepara, pausa, faz backup e publica; nova instância valida e ativa", async () => {
  const f = controllerFixture();
  await f.controller.deploy(f.state);
  assert.equal(readJob(f.home, f.state.id).phase, "INSTALLING");
  assert.deepEqual(f.events, ["stop", "deploy"]);
  assert.equal(await f.controller.resume("v2.0.0"), true);
  const state = readJob(f.home, f.state.id);
  assert.equal(state.phase, "COMPLETE");
  assert.equal(state.committed, true);
  assert.equal(existsSync(lockPath(f.home)), false);
  assert.deepEqual(f.events, [
    "stop",
    "deploy",
    "migrate",
    "start",
    "verify",
    "activate",
  ]);
  assertPreserved(join(f.home, "data/nimbo.db"), state.fingerprint);
});
test("falha de preparação mantém o bot atual e não solicita publicação", async () => {
  const f = controllerFixture({
    prepareRuntime: async () => {
      throw new Error("npm indisponível");
    },
  });
  await f.controller.deploy(f.state);
  assert.equal(readJob(f.home, f.state.id).phase, "FAILED");
  assert.deepEqual(f.events, []);
  assert.equal(existsSync(lockPath(f.home)), false);
});

test("suspensão impede preparação e pausa do bot", async () => {
  const f = controllerFixture({
    api: {
      assertInstallAllowed() {
        throw new DeployRejected("Instalação suspensa");
      },
      async deploy() {
        assert.fail("Não deve publicar");
      },
    },
  });
  await f.controller.deploy(f.state);
  assert.equal(readJob(f.home, f.state.id).phase, "FAILED");
  assert.deepEqual(f.events, []);
  assert.equal(existsSync(lockPath(f.home)), false);
});

test("retomada após ativação não desfaz registros criados por clientes", async () => {
  const f = controllerFixture();
  await f.controller.deploy(f.state);
  const state = readJob(f.home, f.state.id);
  state.committed = true;
  state.phase = "ACTIVATING";
  saveJob(f.home, state);
  const file = join(f.home, "data/nimbo.db");
  const db = new Database(file);
  db.prepare("INSERT INTO users VALUES(?,?)").run(
    "post-activation",
    "Novo cliente",
  );
  db.close();
  const expected = fingerprint(file);
  f.controller.migrate = async () =>
    assert.fail("Não deve reaplicar migrações");
  await f.controller.resume("v2.0.0");
  assertPreserved(file, expected);
  assert.equal(readJob(f.home, state.id).phase, "COMPLETE");
  assert.equal(existsSync(lockPath(f.home)), false);
});
test("rejeição do commit retoma a versão atual com banco preservado", async () => {
  const f = controllerFixture({
    api: {
      deploy: async () => {
        throw new DeployRejected("Credencial inválida");
      },
    },
  });
  await f.controller.deploy(f.state);
  assert.equal(readJob(f.home, f.state.id).phase, "FAILED");
  assert.ok(f.events.includes("activate"));
  assert.equal(existsSync(lockPath(f.home)), false);
});
test("resultado incerto mantém trava e não executa código parcialmente copiado", async () => {
  const f = controllerFixture({
    api: {
      deploy: async () => {
        throw new DeployUncertain("Conexão encerrada");
      },
    },
  });
  await f.controller.deploy(f.state);
  assert.equal(readJob(f.home, f.state.id).phase, "RECOVERY_REQUIRED");
  assert.deepEqual(f.events, ["stop"]);
  assert.equal(existsSync(lockPath(f.home)), true);
});
test("migração que altera registros provoca rollback antes da liberação", async () => {
  const f = controllerFixture();
  await f.controller.deploy(f.state);
  f.controller.migrate = async () => {
    const db = new Database(join(f.home, "data/nimbo.db"));
    db.prepare("UPDATE guilds SET plan=?").run("FREE");
    db.close();
  };
  await f.controller.resume("v2.0.0");
  const state = readJob(f.home, f.state.id);
  assert.equal(state.phase, "RESTORING");
  assert.equal(state.rollbackRequested, true);
  assert.equal(state.committed, false);
  assertPreserved(join(f.home, "data/nimbo.db"), state.fingerprint);
  assert.equal(f.events.includes("activate"), false);
});

test("retorno usa o esquema do snapshot sem reaplicar SQL da versão recusada", async () => {
  const f = controllerFixture();
  await f.controller.deploy(f.state);
  f.controller.migrate = async () => {
    throw new Error("Migração recusada");
  };
  await f.controller.resume("v2.0.0");
  f.events.length = 0;
  await f.controller.resume("v1.0.0");
  assert.equal(readJob(f.home, f.state.id).phase, "ROLLED_BACK");
  assert.deepEqual(f.events, ["start", "verify", "activate"]);
  assert.equal(existsSync(lockPath(f.home)), false);
});

test("migrações extras ficam preservadas fora do diretório executável após rollback", () => {
  const root = directory(),
    approved = join(root, "prisma/migrations/20261201_initial");
  mkdirSync(approved, { recursive: true });
  writeFileSync(join(approved, "migration.sql"), "SELECT 1;");
  writeMigrationInventory(root);
  const stale = join(root, "prisma/migrations/20261202_rejected");
  mkdirSync(stale);
  writeFileSync(join(stale, "migration.sql"), "DELETE FROM users;");
  reconcileMigrations(root);
  assert.ok(existsSync(approved));
  assert.equal(existsSync(stale), false);
  const quarantine = readdirSync(join(root, ".nimbo-stale-migrations"))[0];
  assert.equal(
    readFileSync(
      join(
        root,
        ".nimbo-stale-migrations",
        quarantine,
        "20261202_rejected/migration.sql",
      ),
      "utf8",
    ),
    "DELETE FROM users;",
  );
  assert.doesNotThrow(() => reconcileMigrations(root));
  writeFileSync(join(approved, "migration.sql"), "SELECT 2;");
  assert.throws(() => reconcileMigrations(root), /SQL diferente/);
});

test("OverlayFS preserva e confere a pasta antes de retirar SQL excedente", () => {
  const root = directory(),
    migrations = join(root, "prisma/migrations");
  mkdirSync(join(migrations, "20261201_initial"), { recursive: true });
  writeFileSync(
    join(migrations, "20261201_initial/migration.sql"),
    "SELECT 1;",
  );
  writeMigrationInventory(root);
  mkdirSync(join(migrations, "20261202_rejected"));
  writeFileSync(
    join(migrations, "20261202_rejected/migration.sql"),
    "DELETE FROM users;",
  );
  reconcileMigrations(root, () => {
    throw Object.assign(new Error("OverlayFS"), { code: "EXDEV" });
  });
  assert.equal(existsSync(join(migrations, "20261202_rejected")), false);
  const saved = readdirSync(join(root, ".nimbo-stale-migrations"))[0];
  assert.equal(
    readFileSync(
      join(
        root,
        ".nimbo-stale-migrations",
        saved,
        "20261202_rejected/migration.sql",
      ),
      "utf8",
    ),
    "DELETE FROM users;",
  );
});


test("adaptador preserva VLAN e hostname nas atualizacoes MySQL", () => {
  const source = directory(), target = directory();
  mkdirSync(join(target,"scripts/discloud"),{recursive:true});
  writeFileSync(join(target,"scripts/discloud/service.mjs"),"// fixture");
  writeFileSync(join(target,"scripts/discloud/Dockerfile.template"),"FROM node:24");
  mkdirSync(join(target,"prisma/migrations/20261201_initial"),{recursive:true});
  writeFileSync(join(target,"prisma/migrations/20261201_initial/migration.sql"),"SELECT 1;");
  writeFileSync(join(target,"package.json"),JSON.stringify({scripts:{}}));
  writeFileSync(join(source,".env.example"),"# fixture");
  writeFileSync(join(source,"discloud.config"),"VLAN=true\nHOSTNAME=nimbo_mysql_qa\n");
  overlay(source,target);
  const config = readFileSync(join(target,"discloud.config"),"utf8");
  assert.match(config,/^VLAN=true$/m);
  assert.match(config,/^HOSTNAME=nimbo_mysql_qa$/m);
});
