import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { synthesizeSpeech } from "../src/tts.mjs";
import { getWavData, makeWav } from "./wav-fixture.mjs";

function listen(server) {
  return new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", onError);
      const address = server.address();
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function close(server) {
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(() => resolve()));
}

test("真实 HTTP 代理可转发 TTS 请求并携带代理认证", async () => {
  let fishHits = 0;
  let proxyHits = 0;
  let proxyAuth = "";

  const fishServer = http.createServer(async (req, res) => {
    fishHits += 1;
    for await (const _chunk of req) {
      // 消费请求体。
    }
    res.writeHead(200, { "Content-Type": "audio/wav" });
    res.end(makeWav(Buffer.from("proxy-audio")));
  });

  const proxyServer = http.createServer((req, res) => {
    proxyHits += 1;
    if (req.headers["proxy-authorization"]) proxyAuth = String(req.headers["proxy-authorization"]);
    let target;
    try {
      target = new URL(req.url);
    } catch {
      res.writeHead(400);
      res.end("bad proxy request");
      return;
    }
    const upstream = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
        method: req.method,
        headers: { ...req.headers, host: target.host },
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      },
    );
    upstream.on("error", (error) => {
      res.writeHead(502);
      res.end(String(error));
    });
    req.pipe(upstream);
  });

  proxyServer.on("connect", (req, clientSocket, head) => {
    proxyHits += 1;
    if (req.headers["proxy-authorization"]) proxyAuth = String(req.headers["proxy-authorization"]);
    const [host, port] = String(req.url).split(":");
    const upstream = net.connect(Number(port), host, () => {
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head?.length) upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });
    upstream.on("error", () => clientSocket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"));
    clientSocket.on("error", () => upstream.destroy());
  });

  const fishUrl = await listen(fishServer);
  const proxyUrl = await listen(proxyServer);
  const proxyPort = new URL(proxyUrl).port;

  try {
    const result = await synthesizeSpeech({
      ttsConfig: {
        provider: "fishaudio",
        providers: {
          fishaudio: {
            baseUrl: fishUrl,
            proxyUrl: `http://proxyuser:proxypass@127.0.0.1:${proxyPort}`,
            apiKey: "fish-key",
            referenceId: "voice-ref",
            model: "s3-pro-free",
            format: "wav",
            speed: 1,
            volume: 0,
          },
        },
      },
      text: "代理集成测试",
      random: () => 0,
    });

    assert.equal(getWavData(result.audio).data.subarray(-11).toString("utf8"), "proxy-audio");
    assert.equal(result.leadingSilenceMs, 500);
    assert.equal(fishHits, 1);
    assert.ok(proxyHits >= 1);
    assert.equal(
      proxyAuth,
      `Basic ${Buffer.from("proxyuser:proxypass").toString("base64")}`,
    );
  } finally {
    await close(proxyServer);
    await close(fishServer);
  }
});
