import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import {
  savedConnection,
  activateConnection,
} from "./database-configuration.mjs";
import { diagnostic } from "./discloud/diagnostics.mjs";
import { databaseIdentity } from "./discloud/mysql-cutover.mjs";
import { createDatabase } from "../src/database.js";
import { databaseUrl } from "../src/config.js";
import { transferDatabase } from "../src/database-transfer.js";

// Credentials are accepted only through environment variables, never command arguments.
if (!process.argv.includes("--confirm-stopped"))
  throw new Error(
    "Pare todas as instâncias e os escritores das duas bases e informe --confirm-stopped.",
  );
const home =
  process.env.NIMBO_HOME ?? process.env.NIMBO_DATA_DIR ?? process.cwd();
const savedTarget = process.env.NIMBO_TRANSFER_TARGET
  ? null
  : savedConnection(home);
const sourceUrl = databaseUrl(process.env.NIMBO_TRANSFER_SOURCE ?? ""),
  targetUrl = databaseUrl(
    process.env.NIMBO_TRANSFER_TARGET || savedTarget?.url || "",
  );
const receiptPath =
  process.env.NIMBO_TRANSFER_RECEIPT ||
  (savedTarget ? resolve(home, "work/mysql-transfer.json") : undefined);
if (savedTarget)
  mkdirSync(resolve(home, "work"), { recursive: true, mode: 0o700 });
if (sourceUrl.startsWith("file:") === targetUrl.startsWith("file:"))
  throw new Error(
    "Selecione uma origem SQLite e um destino MySQL, ou o caminho inverso.",
  );
const source = createDatabase(sourceUrl),
  target = createDatabase(targetUrl);
let committed = false;
let preparingSchema = false;
try {
  if (savedTarget) {
    const tables = await target.$queryRawUnsafe<{ total: bigint }[]>(
      "SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()",
    );
    if (Number(tables[0]?.total) === 0) {
      preparingSchema = true;
      execFileSync(
        process.execPath,
        [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
        {
          env: { ...process.env, DATABASE_URL: targetUrl },
          windowsHide: true,
          stdio: "pipe",
          timeout: 600000,
        },
      );
      preparingSchema = false;
    }
  }
  const report = await transferDatabase(
    source,
    target,
    undefined,
    sourceUrl.startsWith("mysql:") ? "mysql" : "sqlite",
  );
  committed = true;
  if (receiptPath)
    writeFileSync(
      receiptPath,
      JSON.stringify({
        protocol: 1,
        database: targetUrl.startsWith("mysql:")
          ? databaseIdentity(targetUrl)
          : null,
        ...report,
      }),
      { flag: "wx", mode: 0o600 },
    );
  if (savedTarget) activateConnection(home, savedTarget.id);
  console.info(JSON.stringify(report));
} catch (failure) {
  if (preparingSchema)
    console.error("Falha ao preparar o esquema MySQL. " + diagnostic(failure, { ...process.env, DATABASE_URL: targetUrl, PASSWORD: decodeURIComponent(new URL(targetUrl).password) }));
  console.error(
    committed
      ? "Dados importados e conferidos. O recibo ou a seleção da conexão não foi concluído. Preserve o destino e confira a configuração antes de repetir."
      : "Transferência recusada ou revertida. Preserve a origem e confira o esquema e o catálogo do destino.",
  );
  process.exitCode = 1;
} finally {
  await source.$disconnect();
  await target.$disconnect();
}
