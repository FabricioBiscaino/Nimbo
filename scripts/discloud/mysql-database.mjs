import mariadb from "mariadb";
import { databaseIdentity } from "./mysql-cutover.mjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const quote = (name) => "`" + name.replaceAll("`", "``") + "`";
const encode = (value) =>
  JSON.stringify(value, (_, item) =>
    typeof item === "bigint" ? { $bigint: String(item) } : item,
  );
const decode = (text) =>
  JSON.parse(text, (_, item) => (item?.$bigint ? BigInt(item.$bigint) : item));
function digest(rows) {
  return createHash("sha256")
    .update(
      rows
        .map((row) =>
          encode(
            Object.fromEntries(
              Object.entries(row).sort(([a], [b]) => a.localeCompare(b)),
            ),
          ),
        )
        .sort()
        .join("\n"),
    )
    .digest("hex");
}
async function connection(url) {
  // Return DATETIME as strings to preserve milliseconds and avoid timezone conversion.
  return mariadb.createConnection({
    ...mariadbOptions(url),
    dateStrings: true,
    timezone: "Z",
  });
}
function mariadbOptions(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== "mysql:")
    throw new Error("Conexão MySQL necessária.");
  if (parsed.search)
    throw new Error(
      "Use a URL privada MySQL sem parâmetros no supervisor Discloud.",
    );
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.slice(1),
  };
}
async function capture(db) {
  const tables = await db.query(
    'SHOW FULL TABLES WHERE Table_type = "BASE TABLE"',
  );
  const result = {};
  for (const table of tables.map((row) => Object.values(row)[0]).sort()) {
    const ddl = await db.query("SHOW CREATE TABLE " + quote(table));
    result[table] = {
      ddl: ddl[0]["Create Table"],
      rows: await db.query("SELECT * FROM " + quote(table)),
    };
  }
  return result;
}
function signatures(tables, expected, includeHistory = false) {
  const result = {};
  for (const table of Object.keys(expected ?? tables)) {
    if (!tables[table]) throw new Error("Tabela anterior ausente.");
    const columns =
      expected?.[table]?.columns ?? Object.keys(tables[table].rows[0] ?? {});
    const rows = tables[table].rows.map((row) =>
      Object.fromEntries(
        columns.map((column) => {
          if (!Object.hasOwn(row, column))
            throw new Error("Coluna anterior ausente.");
          return [column, row[column]];
        }),
      ),
    );
    // Migration history is changed by migrate deploy and is included in the backup only.
    if (includeHistory || table !== "_prisma_migrations")
      result[table] = { columns, count: rows.length, sha256: digest(rows) };
  }
  return result;
}
export function mysqlDatabase(url) {
  return {
    async backup(_home, file) {
      const db = await connection(url);
      try {
        await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
        await db.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");
        const tables = await capture(db);
        const body = encode({
          protocol: 1,
          database: databaseIdentity(url),
          tables,
        });
        writeFileSync(
          file,
          encode({
            sha256: createHash("sha256").update(body).digest("hex"),
            body,
          }),
          { mode: 0o600, flag: "wx" },
        );
        await db.commit();
      } finally {
        await db.end();
      }
    },
    fingerprint(file) {
      const snapshot = decode(readFileSync(file, "utf8"));
      if (
        createHash("sha256").update(snapshot.body).digest("hex") !==
        snapshot.sha256
      )
        throw new Error("Backup MySQL inválido.");
      return signatures(decode(snapshot.body).tables);
    },
    async assertPreserved(_file, expected) {
      const db = await connection(url);
      try {
        const actual = signatures(await capture(db), expected);
        if (encode(actual) !== encode(expected))
          throw new Error(
            "Registros anteriores diferentes. Ativação recusada.",
          );
      } finally {
        await db.end();
      }
    },
    async restore(_home, file) {
      // Called only after the application stopped and before activation. DDL is not transactional.
      // If interrupted, the controller keeps maintenance and the immutable snapshot for retry.
      const snapshot = decode(readFileSync(file, "utf8"));
      if (
        createHash("sha256").update(snapshot.body).digest("hex") !==
        snapshot.sha256
      )
        throw new Error("Backup MySQL inválido.");
      const { protocol, database, tables } = decode(snapshot.body);
      if (database !== databaseIdentity(url))
        throw new Error("O backup pertence a outra base MySQL.");
      if (protocol !== 1 || !tables.users || !tables._prisma_migrations)
        throw new Error("Backup MySQL incompleto.");
      const db = await connection(url);
      try {
        await db.query("SET FOREIGN_KEY_CHECKS=0");
        const current = await capture(db);
        for (const name of Object.keys(current))
          await db.query("DROP TABLE " + quote(name));
        for (const [name, table] of Object.entries(tables)) {
          await db.query(table.ddl);
          for (const row of table.rows) {
            const columns = Object.keys(row);
            await db.query(
              "INSERT INTO " +
                quote(name) +
                " (" +
                columns.map(quote).join(",") +
                ") VALUES (" +
                columns.map(() => "?").join(",") +
                ")",
              Object.values(row),
            );
          }
        }
        await db.query("SET FOREIGN_KEY_CHECKS=1");
        const foreignKeys =
          await db.query(`SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
          FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`);
        const groups = new Map();
        for (const key of foreignKeys) {
          const name = key.TABLE_NAME + "/" + key.CONSTRAINT_NAME;
          if (!groups.has(name)) groups.set(name, []);
          groups.get(name).push(key);
        }
        for (const keys of groups.values()) {
          const present = keys
            .map((key) => "child." + quote(key.COLUMN_NAME) + " IS NOT NULL")
            .join(" AND ");
          const match = keys
            .map(
              (key) =>
                "parent." +
                quote(key.REFERENCED_COLUMN_NAME) +
                "=child." +
                quote(key.COLUMN_NAME),
            )
            .join(" AND ");
          const orphan = await db.query(
            "SELECT 1 FROM " +
              quote(keys[0].TABLE_NAME) +
              " child WHERE " +
              present +
              " AND NOT EXISTS (SELECT 1 FROM " +
              quote(keys[0].REFERENCED_TABLE_NAME) +
              " parent WHERE " +
              match +
              ") LIMIT 1",
          );
          if (orphan.length)
            throw new Error(
              "Relacionamento inválido após restauração. Mantenha a manutenção.",
            );
        }
        const actual = signatures(await capture(db), undefined, true);
        if (encode(actual) !== encode(signatures(tables, undefined, true)))
          throw new Error("Restauração MySQL não conferida.");
      } finally {
        await db.end();
      }
    },
  };
}
