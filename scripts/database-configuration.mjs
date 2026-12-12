import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { inside, readJson, writeJson } from "./update-state.mjs";

function key(value = process.env.DISCORD_TOKEN_ENCRYPTION_KEY ?? "") {
  if (!/^[a-f0-9]{64}$/iu.test(value))
    throw new Error(
      "Configure a chave de criptografia da instalação para salvar a conexão.",
    );
  return Buffer.from(value, "hex");
}
const file = (home) => inside(home, "data/database-connection.json");
export function connectionUrl(value) {
  if (!value || typeof value !== "object")
    throw new Error("Preencha os dados da conexão.");
  const { host, port, database, username, password } = value;
  if (
    typeof host !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,252}$/.test(host) ||
    host.includes("..") ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    typeof database !== "string" ||
    !/^[a-zA-Z0-9_]{1,64}$/.test(database) ||
    typeof username !== "string" ||
    !username.length ||
    username.length > 128 ||
    /[\r\n\x00]/u.test(username) ||
    typeof password !== "string" ||
    !password.length ||
    password.length > 1024 ||
    /[\r\n\x00]/u.test(password)
  )
    throw new Error(
      "Confira o host, a porta, a base, o usuário e a senha do MySQL.",
    );
  return `mysql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
}
function seal(url, encryptionKey) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(encryptionKey), iv);
  cipher.setAAD(Buffer.from("nimbo.database-connection.v1"));
  const encrypted = Buffer.concat([cipher.update(url, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((item) => item.toString("base64url"))
    .join(".");
}
function open(value, encryptionKey) {
  try {
    const [iv, tag, data] = value.split(".");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key(encryptionKey),
      Buffer.from(iv, "base64url"),
    );
    decipher.setAAD(Buffer.from("nimbo.database-connection.v1"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error(
      "Não foi possível abrir a configuração do banco. Confira a chave da instalação.",
    );
  }
}
export function savedConnection(home, encryptionKey, active = false) {
  const settings = readJson(file(home));
  const selected = active ? settings?.active : settings?.candidate;
  return selected
    ? {
        id: selected.id,
        url: open(selected.encrypted, encryptionKey),
        testedAt: selected.testedAt,
      }
    : null;
}
export function saveConnection(home, url, encryptionKey) {
  const settings = readJson(file(home), {});
  const candidate = {
    id: randomUUID(),
    encrypted: seal(url, encryptionKey),
    testedAt: new Date().toISOString(),
  };
  writeJson(file(home), {
    protocol: 1,
    candidate,
    ...(settings.active ? { active: settings.active } : {}),
  });
  return candidate.id;
}
export function activateConnection(home, id) {
  const settings = readJson(file(home));
  if (settings?.candidate?.id !== id)
    throw new Error(
      "A conexão de destino foi alterada. Confira a migração antes de ativar.",
    );
  writeJson(file(home), { ...settings, active: settings.candidate });
}
export function activeDatabaseUrl(home, env = process.env) {
  return (
    env.DATABASE_URL ||
    savedConnection(home, env.DISCORD_TOKEN_ENCRYPTION_KEY, true)?.url
  );
}
export function mysqlConnectionOptions(value) {
  const url = new URL(value);
  if (url.protocol !== "mysql:" || url.search || url.hash)
    throw new Error("Use a URL MySQL privada sem parâmetros.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const privateHost =
    /^[a-z0-9_][a-z0-9_-]{0,24}$/i.test(host) ||
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".discloud") ||
    /^(127|10)\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host);
  return {
    host,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    timezone: "Z",
    allowPublicKeyRetrieval: privateHost,
    ...(privateHost ? {} : { ssl: { rejectUnauthorized: true } }),
  };
}
