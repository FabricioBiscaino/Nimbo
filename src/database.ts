import { mysqlConnectionOptions } from "../scripts/database-configuration.mjs";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient as MysqlClient } from "./generated/mysql/client.js";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "./generated/prisma/client.js";
import { databaseUrl } from "./config.js";

export function createDatabase(url = databaseUrl()): PrismaClient {
  if (url.startsWith("mysql:")) {
    // Both clients are generated from the same logical models and scalar types.
    return new MysqlClient({
      adapter: new PrismaMariaDb(mysqlConnectionOptions(url)),
    }) as unknown as PrismaClient;
  }
  const adapter = new PrismaBetterSqlite3({ url });
  return new PrismaClient({ adapter });
}
