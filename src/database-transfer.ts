import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { PrismaClient } from "./generated/prisma/client.js";

interface Model {
  name: string;
  dbName: string;
  fields: {
    name: string;
    dbName: string;
    kind: string;
    type: string;
    relationFromFields: string[];
  }[];
}
const models = JSON.parse(
  readFileSync(new URL("../prisma/model-map.json", import.meta.url), "utf8"),
) as Model[];
export const orderedModels = (() => {
  const ordered: (typeof models)[number][] = [];
  const pending = [...models];
  while (pending.length) {
    const index = pending.findIndex((model) =>
      model.fields.every(
        (field) =>
          field.kind !== "object" ||
          !field.relationFromFields?.length ||
          ordered.some((parent) => parent.name === field.type),
      ),
    );
    if (index < 0)
      throw new Error("Dependências cíclicas no esquema de transferência.");
    ordered.push(...pending.splice(index, 1));
  }
  return ordered;
})();
type Row = Record<string, unknown>;
export type DatabaseImage = Record<string, Row[]>;
// Model delegates share the same scalar API across the two generated clients.
function delegate(database: unknown, name: string) {
  return (
    database as Record<
      string,
      {
        findMany(): Promise<Row[]>;
        deleteMany(): Promise<unknown>;
        create(args: { data: Row }): Promise<unknown>;
      }
    >
  )[name[0]!.toLowerCase() + name.slice(1)]!;
}
export function imageDigest(image: DatabaseImage) {
  return createHash("sha256")
    .update(
      JSON.stringify(
        Object.fromEntries(
          Object.entries(image)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([table, rows]) => [
              table,
              rows
                .map((row) =>
                  JSON.stringify(
                    Object.fromEntries(
                      Object.entries(row).sort(([a], [b]) =>
                        a.localeCompare(b),
                      ),
                    ),
                  ),
                )
                .sort(),
            ]),
        ),
      ),
    )
    .digest("hex");
}
export async function readImage(database: unknown): Promise<DatabaseImage> {
  const result: DatabaseImage = {};
  for (const model of orderedModels)
    result[model.name] = await delegate(database, model.name).findMany();
  return result;
}
function assertInitialCatalog(image: DatabaseImage) {
  const catalog = JSON.parse(
    readFileSync(
      new URL("../prisma/mysql/initial-catalog.json", import.meta.url),
      "utf8",
    ),
  ) as DatabaseImage;
  for (const model of orderedModels) {
    const expected = catalog[model.dbName ?? model.name] ?? [];
    const rows = image[model.name]!;
    if (!rows.length) continue;
    const mapped = rows.map((row) =>
      Object.fromEntries(
        model.fields
          .filter(
            (field) => field.kind !== "object" && field.type !== "DateTime",
          )
          .map((field) => [
            field.dbName ?? field.name,
            field.type === "Boolean"
              ? Number(row[field.name])
              : row[field.name],
          ]),
      ),
    );
    const initial = expected.map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(
          ([name]) =>
            !model.fields.some(
              (field) =>
                field.type === "DateTime" &&
                (field.dbName ?? field.name) === name,
            ),
        ),
      ),
    );
    if (imageDigest({ rows: mapped }) !== imageDigest({ rows: initial }))
      throw new Error(
        "Destino contém registros além do catálogo inicial. Use uma base nova.",
      );
  }
}
async function assertKnownSchema(database: PrismaClient, provider: "sqlite" | "mysql") {
  const columns = await database.$queryRawUnsafe<{ name: string; column_name: string }[]>(
    provider === "mysql"
      ? "SELECT TABLE_NAME AS name, COLUMN_NAME AS column_name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()"
      : "SELECT m.name, p.name AS column_name FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type='table'",
  );
  for (const column of columns) {
    if (column.name === "_prisma_migrations" || (provider === "sqlite" && column.name.startsWith("sqlite_"))) continue;
    const model = models.find(model => model.dbName === column.name);
    if (!model?.fields.some(field => field.kind !== "object" && field.dbName === column.column_name))
      throw new Error("A origem possui tabelas ou colunas fora do modelo. Adapte a transferência antes de continuar.");
  }
}
export async function transferDatabase(
  source: PrismaClient,
  target: PrismaClient,
  beforeCommit?: () => void,
  sourceProvider: "sqlite" | "mysql" = "sqlite",
) {
  await assertKnownSchema(source, sourceProvider);
  // Both applications must be stopped. The source transaction provides one consistent image.
  const image = await source.$transaction((tx) => readImage(tx), {
    isolationLevel: "Serializable",
    timeout: 600000,
  });
  await target.$transaction(
    async (tx) => {
      assertInitialCatalog(await readImage(tx));
      for (const model of [...orderedModels].reverse())
        await delegate(tx, model.name).deleteMany();
      for (const model of orderedModels) {
        for (const row of image[model.name]!)
          await delegate(tx, model.name).create({ data: row });
      }
      if (imageDigest(await readImage(tx)) !== imageDigest(image))
        throw new Error(
          "A conferência integral dos dados falhou. Transferência revertida.",
        );
      beforeCommit?.();
    },
    { isolationLevel: "Serializable", timeout: 600000 },
  );
  return {
    tables: orderedModels.length,
    records: Object.values(image).reduce((sum, rows) => sum + rows.length, 0),
    sha256: imageDigest(image),
  };
}
