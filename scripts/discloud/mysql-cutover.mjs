import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inside, readJson, writeJson, lockPath } from "../update-state.mjs";

export function databaseIdentity(url) {
  const parsed = new URL(url);
  return createHash("sha256")
    .update(
      `${parsed.hostname.toLowerCase()}:${parsed.port || 3306}${parsed.pathname}`,
    )
    .digest("hex");
}
export async function assertMysqlCutover(root, home, url) {
  const identity = databaseIdentity(url);
  const marker = inside(home, ".nimbo-mysql.json");
  const previous = readJson(marker);
  if (previous) {
    if (previous.database !== identity)
      throw new Error("A base MySQL difere da instalação validada.");
    if (previous.initialized && !existsSync(lockPath(home))) {
      const { createDatabase } = await import(
        pathToFileURL(resolve(root, "dist/database.js")).href
      );
      const database = createDatabase(url);
      try {
        if (!(await database.user.count({ where: { role: "ADMIN" } })))
          throw new Error(
            "Contas administrativas anteriores ausentes. Restaure o MySQL antes de iniciar.",
          );
      } finally {
        await database.$disconnect();
      }
    }
    return;
  }
  if (existsSync(lockPath(home)))
    throw new Error("Conclua a atualização pendente antes da troca de banco.");
  const sqlite = inside(home, "data/nimbo.db");
  if (existsSync(sqlite)) {
    const receipt = readJson(inside(home, "work/mysql-transfer.json"));
    if (receipt?.protocol !== 1 || receipt.database !== identity)
      throw new Error("Recibo da transferência MySQL ausente ou incompatível.");
    const { createDatabase } = await import(
      pathToFileURL(resolve(root, "dist/database.js")).href
    );
    const { imageDigest, readImage } = await import(
      pathToFileURL(resolve(root, "dist/database-transfer.js")).href
    );
    for (const databaseUrl of [`file:${sqlite.replaceAll("\\", "/")}`, url]) {
      const database = createDatabase(databaseUrl);
      try {
        if (imageDigest(await readImage(database)) !== receipt.sha256)
          throw new Error(
            "A origem e o MySQL precisam corresponder integralmente ao recibo de transferência.",
          );
      } finally {
        await database.$disconnect();
      }
    }
  }
  writeJson(marker, {
    protocol: 1,
    database: identity,
    initialized: existsSync(sqlite),
  });
}

export function confirmMysqlInstallation(home, url) {
  writeJson(inside(home, ".nimbo-mysql.json"), {
    protocol: 1,
    database: databaseIdentity(url),
    initialized: true,
  });
}
