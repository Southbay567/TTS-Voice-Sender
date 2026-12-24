import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { socksFetch } from "../src/socks.mjs";
import { synthesizeSpeech } from "../src/tts.mjs";
import { getWavData, makeWav } from "./wav-fixture.mjs";

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(Number(server.address().port)));
  });
}

function close(server) {
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(() => resolve()));
}

function makeSocks5Server({ requireAuth = false } = {}) {
  const state = { authOk: null, proxied: [] };
  const server = net.createServer((conn) => {
    let buf = Buffer.alloc(0);
    let phase = "greeting";
    let target = null;
    let pending = Buffer.alloc(0);
    let connected = false;
    const reply = (arr) => conn.write(Buffer.from(arr));
    const connectTarget = (host, port) => {
      const realHost = host === "localhost" ? "127.0.0.1" : host;
      state.proxied.push({ host, port });
      target = net.connect(port, realHost, () => {
        connected = true;
        reply([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
        if (pending.length) target.write(pending);
        pending = Buffer.alloc(0);
      });
      target.on("data", (d) => conn.write(d));
      target.once("close", () => {
        try {
          conn.end?.();
        } catch {
          conn.destroy?.();
        }
      });
      target.on("error", () => conn.destroy());
    };
    const onGreeting = () => {
      if (buf.length < 2) return false;
      const count = buf[1];
      if (buf.length < 2 + count) return false;
      const methods = [];
      for (let i = 0; i < count; i++) methods.push(buf[2 + i]);
      buf = buf.subarray(2 + count);
      if (requireAuth) {
        if (!methods.includes(2)) {
          conn.destroy();
          return true;
        }
        reply([5, 2]);
        phase = "auth";
        return true;
      }
      reply([5, 0]);
      phase = "request";
      return true;
    };
    const onAuth = () => {
      if (buf.length < 2) return false;
      const userLen = buf[1];
      if (buf.length < 2 + userLen) return false;
      const user = buf.subarray(2, 2 + userLen).toString("utf8");
      let offset = 2 + userLen;
      if (buf.length < offset + 1) return false;
      const passLen = buf[offset];
      if (buf.length < offset + 1 + passLen) return false;
      const pass = buf.subarray(offset + 1, offset + 1 + passLen).toString("utf8");
      buf = buf.subarray(offset + 1 + passLen);
      state.authOk = user === "pxuser" && pass === "pxpass";
      reply([1, state.authOk ? 0 : 1]);
      if (!state.authOk) {
        conn.destroy();
        return true;
      }
      phase = "request";
      return true;
    };
    const onRequest = () => {
      if (buf.length < 4) return false;
      const atype = buf[3];
      let host = "";
      let port = 0;
      let offset = 0;
      if (atype === 1) {
        if (buf.length < 10) return false;
        host = `${buf[4]}.${buf[5]}.${buf[6]}.${buf[7]}`;
        port = buf[8] * 256 + buf[9];
        offset = 10;
      } else if (atype === 3) {
        if (buf.length < 5) return false;
        const len = buf[4];
        if (buf.length < 5 + len + 2) return false;
        host = buf.subarray(5, 5 + len).toString("utf8");
        port = buf[5 + len] * 256 + buf[6 + len];
        offset = 7 + len;
      } else {
        conn.destroy();
        return true;
      }
      pending = buf.subarray(offset);
      buf = Buffer.alloc(0);
      phase = "tunnel";
      connectTarget(host, port);
      return true;
    };
    conn.on("data", (data) => {
      if (phase === "tunnel") {
        if (target && connected) target.write(data);
        else pending = Buffer.concat([pending, data]);
        return;
      }
      buf = Buffer.concat([buf, data]);
      while (true) {
        if (phase === "greeting") {
          if (!onGreeting()) return;
        } else if (phase === "auth") {
          if (!onAuth()) return;
        } else if (phase === "request") {
          if (!onRequest()) return;
        } else {
          return;
        }
      }
    });
    conn.on("error", () => {});
  });
  return { server, state };
}

function makeSocks4Server() {
  const state = { proxied: [] };
  const server = net.createServer((conn) => {
    let buf = Buffer.alloc(0);
    let phase = "request";
    let target = null;
    let pending = Buffer.alloc(0);
    let connected = false;
    const onRequest = () => {
      if (buf.length < 8) return false;
      if (buf[0] !== 4 || buf[1] !== 1) {
        conn.destroy();
        return true;
      }
      const port = buf[2] * 256 + buf[3];
      const ip = `${buf[4]}.${buf[5]}.${buf[6]}.${buf[7]}`;
      let offset = 8;
      // 跳过 userid（以空字节结尾）
      while (offset < buf.length && buf[offset] !== 0) offset++;
      if (offset >= buf.length) return false;
      offset++;
      let host = ip;
      if (ip === "0.0.0.1") {
        let end = offset;
        while (end < buf.length && buf[end] !== 0) end++;
        if (end >= buf.length) return false;
        host = buf.subarray(offset, end).toString("utf8");
        offset = end + 1;
      }
      pending = buf.subarray(offset);
      buf = Buffer.alloc(0);
      phase = "tunnel";
      const realHost = host === "localhost" ? "127.0.0.1" : host;
      state.proxied.push({ host, port });
      target = net.connect(port, realHost, () => {
        connected = true;
        conn.write(Buffer.from([0, 0x5a, 0, 0, 0, 0, 0, 0]));
        if (pending.length) target.write(pending);
        pending = Buffer.alloc(0);
      });
      target.on("data", (d) => conn.write(d));
      target.once("close", () => {
        try {
          conn.end?.();
        } catch {
          conn.destroy?.();
        }
      });
      target.on("error", () => conn.destroy());
      return true;
    };
    conn.on("data", (data) => {
      if (phase === "tunnel") {
        if (target && connected) target.write(data);
        else pending = Buffer.concat([pending, data]);
        return;
      }
      buf = Buffer.concat([buf, data]);
      onRequest();
    });
    conn.on("error", () => {});
  });
  return { server, state };
}

test("SOCKS5 代理：无认证 / 用户名密码 / 代理解析域名 / 重定向 / 二进制", async () => {
  const jsonBody = JSON.stringify({ answer: "hello socks" });
  const wavBody = makeWav(Buffer.from([1, 2, 3, 4]));
  const target = http.createServer((req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "/plain" });
      res.end();
      return;
    }
    if (req.url === "/binary") {
      res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": wavBody.length });
      res.end(wavBody);
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": jsonBody.length });
    res.end(jsonBody);
  });
  const targetPort = await listen(target);
  const { server: proxy, state } = makeSocks5Server();
  const proxyPort = await listen(proxy);
  const { server: authProxy, state: authState } = makeSocks5Server({ requireAuth: true });
  const authPort = await listen(authProxy);
  try {
    const r1 = await socksFetch(`socks5://127.0.0.1:${proxyPort}`, `http://127.0.0.1:${targetPort}/plain`);
    assert.equal(r1.status, 200);
    assert.equal(r1.ok, true);
    assert.equal(r1.headers.get("content-type"), "application/json");
    assert.deepEqual(await r1.json(), { answer: "hello socks" });

    const r2 = await socksFetch(`socks5://pxuser:pxpass@127.0.0.1:${authPort}`, `http://localhost:${targetPort}/plain`);
    assert.equal(r2.status, 200);
    assert.equal(authState.authOk, true);
    assert.deepEqual(await r2.json(), { answer: "hello socks" });

    const r3 = await socksFetch(`socks5h://127.0.0.1:${proxyPort}`, `http://127.0.0.1:${targetPort}/redirect`);
    assert.equal(r3.status, 200);
    assert.equal(r3.ok, true);
    assert.match(r3.url, /\/plain$/);
    assert.deepEqual(await r3.json(), { answer: "hello socks" });

    const r4 = await socksFetch(`socks://127.0.0.1:${proxyPort}`, `http://127.0.0.1:${targetPort}/binary`);
    assert.equal(r4.status, 200);
    assert.deepEqual([...Buffer.from(await r4.arrayBuffer())], [...wavBody]);
    assert.ok(state.proxied.length >= 3);
  } finally {
    await close(proxy);
    await close(authProxy);
    await close(target);
  }
});

test("SOCKS4 / SOCKS4a 代理：IP 目标与域名目标", async () => {
  const jsonBody = JSON.stringify({ answer: "socks4 ok" });
  const target = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": jsonBody.length });
    res.end(jsonBody);
  });
  const targetPort = await listen(target);
  const { server: proxy, state } = makeSocks4Server();
  const proxyPort = await listen(proxy);
  try {
    const r1 = await socksFetch(`socks4://127.0.0.1:${proxyPort}`, `http://127.0.0.1:${targetPort}/plain`);
    assert.equal(r1.status, 200);
    assert.deepEqual(await r1.json(), { answer: "socks4 ok" });

    const r2 = await socksFetch(`socks4a://127.0.0.1:${proxyPort}`, `http://localhost:${targetPort}/plain`);
    assert.equal(r2.status, 200);
    assert.deepEqual(await r2.json(), { answer: "socks4 ok" });
    assert.ok(state.proxied.some((entry) => entry.host === "localhost"));
  } finally {
    await close(proxy);
    await close(target);
  }
});

test("语音合成：FishAudio 通过 SOCKS5 代理请求并携带 SOCKS 认证", async () => {
  const audioBytes = Buffer.from([1, 2, 3, 4]);
  const wav = makeWav(audioBytes);
  let fishHits = 0;
  const fish = http.createServer(async (req, res) => {
    fishHits += 1;
    for await (const _chunk of req) {
      // 读取请求体。
    }
    res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": wav.length });
    res.end(wav);
  });
  const fishPort = await listen(fish);
  const { server: proxy } = makeSocks5Server();
  const proxyPort = await listen(proxy);
  try {
    const result = await synthesizeSpeech({
      ttsConfig: {
        provider: "fishaudio",
        providers: {
          fishaudio: {
            baseUrl: `http://127.0.0.1:${fishPort}`,
            proxyUrl: `socks5://pxuser:pxpass@127.0.0.1:${proxyPort}`,
            apiKey: "fish-key",
            referenceId: "voice-ref",
            model: "s3-pro-free",
            format: "wav",
            speed: 1,
            volume: 0,
          },
        },
      },
      text: "SOCKS5 代理合成测试",
      random: () => 0,
    });
    assert.equal(fishHits, 1);
    assert.deepEqual([...getWavData(result.audio).data.subarray(-4)], [1, 2, 3, 4]);
    assert.equal(result.leadingSilenceMs, 500);
  } finally {
    await close(proxy);
    await close(fish);
  }
});

test("SOCKS 代理：取消信号会中止进行中的请求", async () => {
  const target = http.createServer((req, res) => {
    // 故意不响应
  });
  const targetPort = await listen(target);
  const { server: proxy } = makeSocks5Server();
  const proxyPort = await listen(proxy);
  try {
    const controller = new AbortController();
    const pending = socksFetch(`socks5://127.0.0.1:${proxyPort}`, `http://127.0.0.1:${targetPort}/hang`, {
      signal: controller.signal,
      timeouts: 5000,
    });
    setTimeout(() => controller.abort(), 150);
    let failed = false;
    try {
      await pending;
    } catch (error) {
      failed = true;
      assert.equal(error?.name, "AbortError");
    }
    assert.equal(failed, true);
  } finally {
    await close(proxy);
    await close(target);
  }
});
