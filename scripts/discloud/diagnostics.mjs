export function diagnostic(failure, env = process.env) {
  let message =
    failure instanceof Error ? failure.message : "Falha desconhecida.";
  for (const [key, value] of Object.entries(env)) {
    if (
      /TOKEN|PASSWORD|SECRET|ENCRYPTION_KEY|DATABASE_URL|TRANSFER_SOURCE|TRANSFER_TARGET/i.test(key) &&
      typeof value === "string" &&
      value.length > 3
    ) {
      message = message
        .replaceAll(value, "[oculto]")
        .replaceAll(encodeURIComponent(value), "[oculto]");
    }
  }
  return message.replace(/[\r\n\t]+/g, " ").slice(0, 500);
}
