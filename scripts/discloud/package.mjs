import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { zip } from "./zip.mjs";
import { writeMigrationInventory } from "./migrations.mjs";

const files = [
  "package.json",
  "package-lock.json",
  "prisma.config.ts",
  "src/config.ts",
  "Dockerfile",
  ".dockerignore",
  "discloud.config",
  ".env.example",
  "hosting/discloud/service.mjs",
  "hosting/discloud/migrations.json",

];
const roots = ["dist", "web/dist", "assets", "prisma", "scripts"];
export function bundle(root, receipt) {
  const entries = [];
  function add(relative) {
    const file = join(root, relative),
      stat = lstatSync(file);
    if (stat.isSymbolicLink())
      throw new Error("Links não são permitidos no pacote.");
    if (stat.isDirectory()) {
      for (const name of readdirSync(file).sort()) add(`${relative}/${name}`);
    } else if (stat.isFile()) {
      if (
        /\.test\.mjs$/.test(relative) ||
        /hosting\/discloud\/(dependencies\.lock|deployment)\.json$/.test(
          relative,
        )
      )
        return;
      if (
        relative
          .split("/")
          .some(
            (part) =>
              ["node_modules", ".git", "work", "data"].includes(part) ||
              (part.startsWith(".env") && part !== ".env.example"),
          ) ||
        /\.(db|sqlite)(-|$)/i.test(relative)
      )
        throw new Error("Arquivo privado não permitido no pacote.");
      entries.push([relative, readFileSync(file)]);
    }
  }
  for (const path of [...files, ...roots]) {
    if (!existsSync(join(root, path)))
      throw new Error(`Arquivo necessário ausente: ${path}`);
    add(path);
  }
  entries.push([
    "hosting/discloud/dependencies.lock.json",
    readFileSync(join(root, "package-lock.json")),
  ]);
  const mysqlInventory = join(root, "hosting/discloud/mysql-migrations.json");
  if (existsSync(mysqlInventory)) entries.push(["hosting/discloud/mysql-migrations.json", readFileSync(mysqlInventory)]);
  if (receipt)
    entries.push([
      "hosting/discloud/deployment.json",
      Buffer.from(JSON.stringify(receipt)),
    ]);
  return zip(entries);
}
export function overlay(source, target) {
  const adapter = existsSync(join(target, "scripts/discloud/service.mjs"))
    ? target
    : source;
  if (adapter !== target)
    cpSync(
      join(adapter, "scripts/discloud"),
      join(target, "scripts/discloud"),
      { recursive: true, filter: (p) => !p.endsWith(".test.mjs") },
    );
  mkdirSync(join(target, "hosting/discloud"), { recursive: true });
  // Compatibilidade com imagens já hospedadas cujo CMD usa o caminho anterior.
  writeFileSync(
    join(target, "hosting/discloud/service.mjs"),
    'import "../../scripts/discloud/entry.mjs";\n',
  );
  writeFileSync(
    join(target, "Dockerfile"),
    readFileSync(join(target, "scripts/discloud/Dockerfile.template")),
  );
  writeFileSync(
    join(target, ".dockerignore"),
    ".git\n.env\n.env.*\n!.env.example\nnode_modules\ndata\nwork\ntests\nsrc/generated\nweb/src\n*.db\n*.db-*\n*.sqlite\n*.sqlite-*\n",
  );
  const id = process.env.DISCLOUD_APP_ID || "SEU_SUBDOMINIO";
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id))
    throw new Error("ID Discloud inválido para empacotamento.");
  const currentConfig = existsSync(join(source, "discloud.config")) ? readFileSync(join(source, "discloud.config"), "utf8") : "";
  const network = currentConfig.split(/\r?\n/).filter(line => /^(?:VLAN=(?:true|false)|HOSTNAME=[a-zA-Z0-9_-]{1,25})$/i.test(line.trim())).map(line => line.trim());
  writeFileSync(
    join(target, "discloud.config"),
    `NAME=Nimbo\nTYPE=site\nMAIN=Dockerfile\nRAM=1024\nID=${id}\nAUTORESTART=true\n${network.length ? network.join("\n") + "\n" : ""}`,
  );
  if (!existsSync(join(target, ".env.example")))
    cpSync(join(source, ".env.example"), join(target, ".env.example"));
  writeMigrationInventory(target);
  const file = join(target, "package.json"),
    pkg = JSON.parse(readFileSync(file, "utf8"));
  Object.assign(pkg.scripts, {
    start: "node scripts/discloud/entry.mjs",
    "package:discloud": "node scripts/discloud/package.mjs",
    "db:deploy": "node scripts/discloud/task.mjs db:deploy",
    "account:recover": "node scripts/discloud/task.mjs account:recover",
    "update:recover": "node scripts/discloud/task.mjs update:status",
  });
  pkg.nimbo = { ...pkg.nimbo, hosting: "discloud-v2" };
  writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
}
export function packageDiscloud(root) {
  mkdirSync(join(root, "work"), { recursive: true });
  const target = mkdtempSync(join(root, "work/discloud-package-"));
  for (const path of [
    "package.json",
    "package-lock.json",
    "prisma.config.ts",
    "src/config.ts",
    ".env.example",
    "dist",
    "web/dist",
    "assets",
    "prisma",
    "scripts",
  ]) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    cpSync(join(root, path), join(target, path), {
      recursive: true,
      filter: (p) => !p.endsWith(".test.mjs"),
    });
  }
  overlay(root, target);
  const version = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ).version;
  const output = join(root, "work", `Nimbo-Discloud-${version}.zip`);
  writeFileSync(output, bundle(target));
  return output;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  console.info("Pacote Discloud: " + packageDiscloud(process.cwd()));
