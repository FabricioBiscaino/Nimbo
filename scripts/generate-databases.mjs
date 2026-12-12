import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

// The SQLite schema is the source of truth for relations and application types.
// Native MySQL types are added only in this generated, versioned schema.
export function mysqlSchema() {
  const textFields = new Set([
    "description",
    "detail",
    "body",
    "notes",
    "accessToken",
    "refreshToken",
    "checkoutUrl",
    "iconUrl",
  ]);
  return readFileSync("prisma/schema.prisma", "utf8")
    .replace('provider = "sqlite"', 'provider = "mysql"')
    .replace("../src/generated/prisma", "../../src/generated/mysql")
    .replace(/^(\s+)(\w+)(\s+)String(\??)(.*)$/gm, (line, space, name) =>
      line.replace(
        /(\s*\/\/.*)?$/,
        (comment = "") =>
          (textFields.has(name) ? " @db.LongText" : " @db.VarChar(191)") +
          comment,
      ),
    );
}
const source = readFileSync("prisma/schema.prisma", "utf8");
const models = [...source.matchAll(/model (\w+) \{([\s\S]*?)^\}/gm)].map(
  ([, name, body]) => ({
    name,
    dbName: body.match(/@@map\("([^"\n]+)"\)/)?.[1] ?? name,
    fields: [...body.matchAll(/^\s+(\w+)\s+(\w+)[?\[\]]*(.*)$/gm)].map(
      ([, name, type, attributes]) => ({
        name,
        type,
        dbName: attributes.match(/@map\("([^"\n]+)"\)/)?.[1] ?? name,
        relationToFields:
          attributes
            .match(/references: \[([^\]]+)\]/)?.[1]
            .split(",")
            .map((value) => value.trim()) ?? [],
        relationFromFields:
          attributes
            .match(/fields: \[([^\]]+)\]/)?.[1]
            .split(",")
            .map((value) => value.trim()) ?? [],
      }),
    ),
  }),
);
for (const model of models)
  for (const field of model.fields)
    field.kind = models.some((model) => model.name === field.type)
      ? "object"
      : "scalar";
writeFileSync("prisma/model-map.json", JSON.stringify(models, null, 2) + "\n");
mkdirSync("prisma/mysql", { recursive: true });
writeFileSync("prisma/mysql/schema.prisma", mysqlSchema());
for (const schema of ["prisma/schema.prisma", "prisma/mysql/schema.prisma"]) {
  const result = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "generate", "--schema", schema],
    {
      stdio: "inherit",
      windowsHide: true,
      env: { ...process.env, DATABASE_URL: "file:./work/generate.sqlite" },
    },
  );
  if (result.status !== 0) process.exit(result.status || 1);
}
