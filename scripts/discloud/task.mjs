import "dotenv/config";
import { activeDatabaseUrl } from "../database-configuration.mjs";
import { mkdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  inside,
  lockPath,
  readJob,
  readJson,
} from "../../scripts/update-state.mjs";
import { command } from "./service.mjs";

const [task, ...args] = process.argv.slice(2),
  root = process.cwd();
const path = resolve(process.env.NIMBO_DATA_DIR || "/home/discloud/nimbo");
mkdirSync(path, { recursive: true, mode: 0o700 });
const home = realpathSync(path);
mkdirSync(inside(home, "data"), { recursive: true, mode: 0o700 });
const selectedUrl = activeDatabaseUrl(home);
const url = selectedUrl?.startsWith("mysql:")
  ? selectedUrl
  : `file:${inside(home, "data", "nimbo.db").replaceAll("\\", "/")}`;
if (process.env.DATABASE_URL && process.env.DATABASE_URL !== url)
  throw new Error("DATABASE_URL não corresponde ao volume desta hospedagem.");
process.env.DATABASE_URL = url;
process.env.NIMBO_HOME = home;
if (task === "account:recover") {
  if (readJson(lockPath(home)))
    throw new Error(
      "Aguarde a manutenção terminar antes de recuperar uma conta.",
    );
  process.argv = [
    process.execPath,
    resolve("dist/recover-account.js"),
    ...args,
  ];
  await import(pathToFileURL(resolve("dist/recover-account.js")).href);
} else if (task === "db:deploy") {
  if (readJson(lockPath(home)))
    throw new Error(
      "Existe uma publicação pendente; o serviço gerencia as migrações.",
    );
  await command(
    [resolve(root, "node_modules/prisma/build/index.js"), "migrate", "deploy"],
    root,
  );
} else if (task === "update:status") {
  const lock = readJson(lockPath(home));
  const state = lock ? readJob(home, lock.id) : null;
  console.info(
    state
      ? `Atualização ${state.release.tag}: ${state.phase}. ${state.message}`
      : "Nenhuma publicação pendente.",
  );
  console.info(
    "Na Discloud, consulte o estado, os logs e HOSPEDAGEM-DISCLOUD.md. O recuperador local de arquivos não é usado nesta hospedagem.",
  );
} else throw new Error("Tarefa de hospedagem desconhecida.");
