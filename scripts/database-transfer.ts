import "dotenv/config";
import { writeFileSync } from "node:fs";
import { databaseIdentity } from "./discloud/mysql-cutover.mjs";
import { createDatabase } from "../src/database.js";
import { databaseUrl } from "../src/config.js";
import { transferDatabase } from "../src/database-transfer.js";

// Credentials are accepted only through environment variables, never command arguments.
if (!process.argv.includes("--confirm-stopped"))
  throw new Error(
    "Pare todas as instâncias e os escritores das duas bases e informe --confirm-stopped.",
  );
const sourceUrl = databaseUrl(process.env.NIMBO_TRANSFER_SOURCE ?? ""),
  targetUrl = databaseUrl(process.env.NIMBO_TRANSFER_TARGET ?? "");
if (sourceUrl.startsWith("file:") === targetUrl.startsWith("file:"))
  throw new Error(
    "Selecione uma origem SQLite e um destino MySQL, ou o caminho inverso.",
  );
const source = createDatabase(sourceUrl),
  target = createDatabase(targetUrl);
let committed = false;
try {
  const report = await transferDatabase(source, target, undefined, sourceUrl.startsWith("mysql:") ? "mysql" : "sqlite");
  committed = true;
  if (process.env.NIMBO_TRANSFER_RECEIPT)
    writeFileSync(
      process.env.NIMBO_TRANSFER_RECEIPT,
      JSON.stringify({
        protocol: 1,
        database: targetUrl.startsWith("mysql:")
          ? databaseIdentity(targetUrl)
          : null,
        ...report,
      }),
      { flag: "wx", mode: 0o600 },
    );
  console.info(JSON.stringify(report));
} catch {
  console.error(
    committed
      ? "Dados importados e conferidos. A gravação do recibo falhou. Preserve o destino e confira o caminho do recibo antes de repetir."
      : "Transferência recusada ou revertida. Preserve a origem e confira o esquema e o catálogo do destino.",
  );
  process.exitCode = 1;
} finally {
  await source.$disconnect();
  await target.$disconnect();
}
