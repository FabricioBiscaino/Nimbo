import { spawnSync } from "node:child_process";
if (!process.env.NIMBO_TEST_MYSQL_URL)
  throw new Error(
    "Informe NIMBO_TEST_MYSQL_URL apontando para uma base exclusiva de teste.",
  );
const result = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", "tests/mysql.test.ts"],
  { stdio: "inherit", windowsHide: true },
);
process.exitCode = result.status ?? 1;
