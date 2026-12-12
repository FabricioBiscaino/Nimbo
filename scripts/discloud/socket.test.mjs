import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import WebSocket, { WebSocketServer } from "ws";
import { commitSocket } from "./socket.mjs";
import { DiscloudApi, DeployRejected, DeployUncertain } from "./api.mjs";
import { zip } from "./zip.mjs";

async function serverFixture(handler) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  server.on("connection", handler);
  return {
    factory(url, options) {
      assert.equal(url, "wss://api.discloud.app/v2/ws/app/test-app/commit");
      assert.equal(options.headers["api-token"], "test-token");
      assert.equal(options.followRedirects, false);
      assert.equal(options.rejectUnauthorized, undefined);
      return new WebSocket(`ws://127.0.0.1:${server.address().port}`, options);
    },
    async close() {
      for (const socket of server.clients) socket.terminate();
      await new Promise(done => server.close(done));
    },
  };
}

test("WebSocket envia chunks oficiais e so reinicia apos confirmacao final", async () => {
  const bytes = zip([["fixture.bin", randomBytes(180000)]]), chunks = [];
  let confirmed = false, restarts = 0;
  const fixture = await serverFixture((socket, request) => {
    assert.equal(request.headers["api-token"], "test-token");
    socket.on("message", raw => {
      const part = JSON.parse(raw.toString());
      assert.equal(part.current, chunks.length + 1);
      assert.equal(part.offset, chunks.length * 64 * 1024);
      assert.equal(part.pending, part.current < part.total);
      chunks.push(Buffer.from(part.chunk));
      socket.send(JSON.stringify({event:"commit",statusCode:102,progress:{bar:91}}));
      if (!part.pending) {
        assert.equal(restarts, 0);
        confirmed = true;
        socket.send(JSON.stringify({event:"commit",status:"ok",statusCode:200}));
      }
    });
  });
  try {
    const api = new DiscloudApi("test-app", "test-token", async (url, options) => {
      assert.equal(confirmed, true);
      assert.equal(url, "https://api.discloud.app/v2/app/test-app/restart");
      assert.equal(options.redirect, "error");
      assert.equal(options.headers["api-token"], "test-token");
      restarts++;
      return Response.json({status:"ok"});
    }, {socketCommit:(id,token,archive)=>commitSocket(id,token,archive,{socketFactory:fixture.factory})});
    await api.deploy(bytes);
    const delivered = Buffer.concat(chunks);
    assert.equal(delivered.length, bytes.length);
    assert.equal(delivered.readUInt32LE(14), bytes.readUInt32LE(14));
    assert.deepEqual(delivered.subarray(30, bytes.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]))), bytes.subarray(30, bytes.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]))));
    assert.equal(restarts, 1);
  } finally { await fixture.close(); }
});

for (const scenario of ["close", "timeout", "error", "unauthorized"]) {
  test(`WebSocket ${scenario} preserva incerteza ou recusa sem repetir upload`, async () => {
    let restCalls=0, connections=0;
    const fixture=await serverFixture(socket=>{
      connections++;
      socket.on("message",()=>{
        if(scenario==="close")socket.close(1000);
        if(scenario==="error")socket.send(JSON.stringify({status:"error",statusCode:500,message:"private provider log"}));
        if(scenario==="unauthorized")socket.send(JSON.stringify({status:"error",statusCode:403}));
      });
    });
    try {
      const api=new DiscloudApi("test-app","test-token",async()=>{restCalls++;return Response.json({status:"ok"});},{socketCommit:(id,token,bytes)=>commitSocket(id,token,bytes,{socketFactory:fixture.factory,timeoutMs:scenario==="timeout"?100:5000})});
      await assert.rejects(api.deploy(zip([["a",Buffer.from("x")]])),scenario==="unauthorized"?DeployRejected:DeployUncertain);
      assert.equal(restCalls,0);
      assert.equal(connections,1);
    }finally{await fixture.close();}
  });
}
