import "dotenv/config";
import { defineConfig } from "prisma/config";
import { databaseUrl } from "./src/config.js";

const url = databaseUrl();
const mysql = url.startsWith("mysql:");

export default defineConfig({
  schema: mysql ? "prisma/mysql/schema.prisma" : "prisma/schema.prisma",
  migrations: { path: mysql ? "prisma/mysql/migrations" : "prisma/migrations" },
  datasource: { url },
});
