import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface BotConfig {
  token: string;
  applicationId: string;
  guildId: string | undefined;
  prefixCommandsEnabled: boolean;
}

export function databaseUrl(
  value = process.env.DATABASE_URL ?? "file:./data/nimbo.db",
): string {
  if (value.startsWith("mysql:")) {
    try {
      const url = new URL(value);
      if (
        url.protocol !== "mysql:" ||
        !url.hostname ||
        !url.username ||
        !url.password ||
        !/^\/[a-zA-Z0-9_]+$/.test(url.pathname) ||
        url.hash
      )
        throw new Error();
      return value;
    } catch {
      throw new Error(
        "DATABASE_URL MySQL inválida. Informe host, base, usuário e senha.",
      );
    }
  }
  if (!value.startsWith("file:") || value.length === 5) {
    throw new Error(
      "DATABASE_URL deve apontar para um arquivo SQLite com o prefixo file:.",
    );
  }

  const path = resolve(value.slice(5));
  mkdirSync(dirname(path), { recursive: true });
  // Prepara o arquivo SQLite para a primeira migração também no Windows.
  closeSync(openSync(path, "a"));
  return `file:${path.replaceAll("\\", "/")}`;
}

export function readBotConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  const token = env.DISCORD_TOKEN?.trim();
  const applicationId = env.DISCORD_APPLICATION_ID?.trim();
  const guildId = env.DISCORD_GUILD_ID?.trim() || undefined;
  const prefixFlag = env.ENABLE_PREFIX_COMMANDS ?? "true";

  if (!token || !applicationId) {
    throw new Error("Preencha DISCORD_TOKEN e DISCORD_APPLICATION_ID no arquivo .env.");
  }
  if (!/^\d{17,20}$/u.test(applicationId) || (guildId && !/^\d{17,20}$/u.test(guildId))) {
    throw new Error("Os IDs da aplicação e do servidor devem ser IDs válidos do Discord.");
  }
  if (prefixFlag !== "true" && prefixFlag !== "false") {
    throw new Error("ENABLE_PREFIX_COMMANDS deve ser true ou false.");
  }

  return { token, applicationId, guildId, prefixCommandsEnabled: prefixFlag === "true" };
}
