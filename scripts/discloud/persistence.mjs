import Database from "better-sqlite3";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { inside, readJob, readJson } from "../update-state.mjs";

const tables = [
  "users",
  "password_credentials",
  "web_sessions",
  "oauth_attempts",
  "password_resets",
  "discord_accounts",
  "client_profiles",
  "user_billing_contacts",
  "guilds",
  "guild_profiles",
  "guild_assignments",
  "guild_command_settings",
  "subscriptions",
  "subscription_leases",
  "billing_invoices",
  "billing_webhooks",
  "plans",
  "plan_prices",
  "plan_features",
  "features",
  "admin_roles",
  "admin_permissions",
  "admin_role_permissions",
  "support_categories",
  "support_statuses",
  "support_tickets",
  "support_messages",
  "audit_events",
  "admin_invites",
  "admin_access_requests",
];
const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
const json = (value) =>
  JSON.stringify(value, (_, v) =>
    typeof v === "bigint" ? { integer: v.toString() } : v,
  );
export function assertVolume(
  home,
  mountInfo = readFileSync("/proc/self/mountinfo", "utf8"),
) {
  const directory = realpathSync(home);
  const volume = mountInfo
    .split("\n")
    .map((line) => line.split(" "))
    .filter(
      (parts) =>
        parts[4] === "/home/discloud" && parts[5]?.split(",").includes("rw"),
    );
  if (
    !volume.length ||
    !(directory === "/home/discloud" || directory.startsWith("/home/discloud/"))
  )
    throw new Error(
      "O diretório de dados não está no volume persistente /home/discloud.",
    );
}
export function installation(home, create = false) {
  const file = inside(home, ".nimbo-installation.json");
  if (!existsSync(file) && create) {
    const db = inside(home, "data/nimbo.db");
    if (!process.env.DATABASE_URL?.startsWith("mysql:") && !existsSync(db))
      throw new Error(
        "Banco existente necessário para identificar a instalação.",
      );
    writeFileSync(
      file,
      JSON.stringify({ id: randomUUID(), createdAt: new Date().toISOString() }),
      { flag: "wx", mode: 0o600 },
    );
  }
  const value = readJson(file);
  if (!/^[a-f0-9-]{36}$/.test(value?.id || ""))
    throw new Error(
      "Identidade persistente ausente. Não recrie o banco durante uma atualização.",
    );
  return value.id;
}
export function fingerprint(file, expected) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  db.defaultSafeIntegers(true);
  try {
    if (db.pragma("quick_check", { simple: true }) !== "ok")
      throw new Error("Verificação de integridade do banco falhou.");
    const result = {};
    for (const table of expected ? Object.keys(expected) : tables) {
      if (!tables.includes(table))
        throw new Error("Tabela não permitida na verificação.");
      const present = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
        .get(table);
      if (!present) {
        if (expected) throw new Error("Tabela com dados anteriores ausente.");
        else continue;
      }
      const schema = db.pragma("table_info(" + quote(table) + ")");
      const columns = expected?.[table]?.columns || schema.map((c) => c.name);
      if (
        !columns.length ||
        columns.some((c) => !schema.some((actual) => actual.name === c))
      )
        throw new Error("Coluna anterior ausente após a migração.");
      const order = schema
        .filter((c) => Number(c.pk) > 0)
        .sort((a, b) => Number(a.pk) - Number(b.pk))
        .map((c) => c.name);
      const names = columns.map(quote).join(",");
      const rows = db.prepare(
        "SELECT " +
          names +
          " FROM " +
          quote(table) +
          " ORDER BY " +
          (order.length ? order : columns).map(quote).join(","),
      );
      const hash = createHash("sha256");
      let count = 0;
      for (const row of rows.iterate()) {
        hash.update(json(row) + "\n");
        count++;
      }
      result[table] = { columns, count, sha256: hash.digest("hex") };
    }
    return result;
  } finally {
    db.close();
  }
}
export function assertPreserved(file, expected) {
  const actual = fingerprint(file, expected);
  for (const table of Object.keys(expected)) {
    if (
      actual[table].count !== expected[table].count ||
      actual[table].sha256 !== expected[table].sha256
    )
      throw new Error(
        "Os registros anteriores não foram preservados. A nova versão não será liberada.",
      );
  }
}
export function receipt(home, state, expected, rollback = false) {
  return {
    protocol: 2,
    installation: installation(home),
    jobId: state.id,
    version: rollback ? state.previousVersion : state.release.tag,
    fingerprint: expected,
  };
}
export function assertReceipt(root, home, version) {
  const value = readJson(resolve(root, "hosting/discloud/deployment.json"));
  if (!value) return null;
  if (
    value.protocol !== 2 ||
    value.version !== version ||
    value.installation !== installation(home)
  )
    throw new Error(
      "O volume não corresponde à instalação esperada. Banco novo não será criado.",
    );
  const state = readJob(home, value.jobId);
  if (!state || !state.backupCompleted)
    throw new Error(
      "Histórico ou backup da publicação ausente. Banco preservado.",
    );
  const file = inside(home, "data/nimbo.db");
  if (!process.env.DATABASE_URL?.startsWith("mysql:") && !existsSync(file))
    throw new Error(
      "Banco persistente ausente. A atualização não pode criar outro banco.",
    );
  // A comparação dos registros pertence ao controlador, dentro da recuperação.
  // Assim uma migração interrompida ainda pode restaurar o backup antes de ativar.
  return value;
}
