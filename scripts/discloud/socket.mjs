import WebSocket from "ws";
import { DeployRejected, DeployUncertain } from "./deployment-errors.mjs";

// Official chunk protocol: https://docs.discloud.com/api-and-sdks/api-overview/applications
// One attempt only. Loss of confirmation must never trigger another upload.
export function commitSocket(id, token, bytes, {
  socketFactory = (url, options) => new WebSocket(url, options),
  timeoutMs = 15 * 60000,
} = {}) {
  return new Promise((resolve, reject) => {
    let socket, settled = false, sent = false;
    const uncertain = () => new DeployUncertain(
      "A Discloud não confirmou o envio por WebSocket. Preserve o backup e confira o estado antes de repetir.",
    );
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket?.terminate();
      error ? reject(error) : resolve();
    }
    const timer = setTimeout(() => finish(uncertain()), timeoutMs);
    function result(value) {
      if (value?.statusCode === 102) return;
      if (value?.status === "ok" && value.statusCode === 200) return finish();
      if ([401, 403, 404, 413, 429].includes(value?.statusCode))
        return finish(new DeployRejected(
          `A Discloud recusou o envio (HTTP ${value.statusCode}). Confira ID, token, permissões e plano.`,
        ));
      if (value?.status === "error") finish(uncertain());
    }
    try {
      socket = socketFactory(`wss://api.discloud.app/v2/ws/app/${encodeURIComponent(id)}/commit`, {
        headers: { "api-token": token },
        followRedirects: false,
        handshakeTimeout: 15000,
        maxPayload: 8 * 1024 * 1024,
        perMessageDeflate: false,
      });
      socket.on("error", () => finish(uncertain()));
      socket.on("unexpected-response", (_request, response) => {
        response.resume();
        result({status: "error", statusCode: response.statusCode});
      });
      socket.on("message", data => {
        try { result(JSON.parse(data.toString())); }
        catch { finish(uncertain()); }
      });
      socket.on("close", (code, reason) => {
        if (settled) return;
        if (code === 3000 && !sent)
          return finish(new DeployRejected("A Discloud recusou a autenticação do WebSocket."));
        if (code === 1000 && reason.length) {
          try { result(JSON.parse(reason.toString())); } catch {}
        }
        if (!settled) finish(uncertain());
      });
      socket.on("open", async () => {
        const size = 64 * 1024, total = Math.ceil(bytes.length / size);
        try {
          if (!total) throw new Error();
          for (let current = 1; current <= total && !settled; current++) {
            const offset = (current - 1) * size;
            sent = true;
            await new Promise((done, fail) => socket.send(JSON.stringify({
              chunk: Array.from(bytes.subarray(offset, offset + size)),
              current, offset, total, pending: current < total,
            }), error => error ? fail(error) : done()));
          }
        } catch { finish(uncertain()); }
      });
    } catch { finish(uncertain()); }
  });
}
