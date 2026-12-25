import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server.mjs";
import { getWavData, makeWav } from "./wav-fixture.mjs";

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function close(server) {
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(() => resolve()));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

test("端到端：保存配置 → 测试连接 → 读取群 → 试听 → 发送语音 → 切换服务商", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-sender-e2e-"));
  const configPath = path.join(tempDir, "config.json");
  const audioBytes = makeWav(Buffer.from([1, 2, 3, 4]));
  const fishRequests = [];
  const openaiRequests = [];
  const oneBotRequests = [];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let fishActive = 0;
  let fishMaxActive = 0;

  const fishServer = http.createServer(async (req, res) => {
    fishActive += 1;
    fishMaxActive = Math.max(fishMaxActive, fishActive);
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw);
      if (req.url === "/v1/audio/speech") {
        openaiRequests.push({ url: req.url, headers: req.headers, body });
        if (String(body.input).includes("触发402")) {
          res.writeHead(402, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Insufficient quota" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audioBytes.length });
        res.end(audioBytes);
        return;
      }
      fishRequests.push({ url: req.url, headers: req.headers, body });
      if (String(body.text).includes("触发402")) {
        res.writeHead(402, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "Insufficient balance" }));
        return;
      }
      if (String(body.text).includes("排队第一条")) await sleep(250);
      res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audioBytes.length });
      res.end(audioBytes);
    } finally {
      fishActive -= 1;
    }
  });

  const oneBotServer = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    const params = raw ? JSON.parse(raw) : {};
    const action = req.url.split("?")[0].replace(/^\//, "");
    oneBotRequests.push({ action, url: req.url, headers: req.headers, params });

    const auth = req.headers.authorization;
    const query = new URL(req.url, "http://localhost").searchParams.get("access_token");
    if (auth !== "Bearer onebot-secret" && query !== "onebot-secret") {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "failed", retcode: 1401, wording: "bad token" }));
      return;
    }

    let data = null;
    if (action === "get_login_info") data = { user_id: 10001, nickname: "TestBot" };
    if (action === "get_group_list") {
      data = [
        { group_id: 222222, group_name: "B 群", member_count: 8, max_member_count: 200 },
        { group_id: 123456, group_name: "测试群", member_count: 5, max_member_count: 200 },
      ];
    }
    if (action === "get_group_info") data = { group_id: 123456, group_name: "测试群" };
    if (action === "get_stranger_info") data = { user_id: 10001, nickname: "测试好友" };
    if (action === "get_friend_list") {
      data = [
        { user_id: 10001, nickname: "测试好友", remark: "好友备注" },
        { user_id: 10002, nickname: "另一个好友", remark: "" },
      ];
    }
    if (action === "send_group_msg") data = { message_id: 777 };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", retcode: 0, data }));
  });

  const fishUrl = await listen(fishServer);
  const oneBotUrl = await listen(oneBotServer);

  const app = createApp({
    configPath,
    fetchImpl: globalThis.fetch,
    logger: { info() {}, error() {} },
  });
  const appUrl = await listen(app.server);

  try {
    // 1. 初始配置未就绪，公开视图不暴露密钥字段，并提供 16 家服务目录。
    let response = await fetch(`${appUrl}/api/config`);
    let payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.config.ready, false);
    assert.equal(payload.version, JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
    assert.equal(payload.config.tts.provider, "fishaudio");
    assert.equal(payload.providers.length, 16);
    assert.deepEqual(
      payload.providers.map((provider) => provider.id),
      ["fishaudio", "openai", "stepfun", "deepseek", "mimo", "genie", "edge", "gsv", "gsvi", "bailian", "azure", "minimax", "volcengine", "gemini", "elevenlabs", "custom"],
    );
    for (const provider of payload.providers) {
      assert.ok(Array.isArray(provider.fields));
      assert.ok(provider.defaults && typeof provider.defaults === "object");
    }
    assert.equal(payload.config.tts.providers.fishaudio.apiKey, undefined);

    // 2. 保存配置。
    response = await fetch(`${appUrl}/api/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts: {
          provider: "fishaudio",
          providers: {
            fishaudio: {
              baseUrl: fishUrl,
              apiKey: "fish-secret",
              referenceId: "voice-ref",
              model: "s3-pro",
              speed: 1.2,
              volume: 0,
            },
          },
        },
        onebot: {
          transport: "http",
          httpUrl: oneBotUrl,
          accessToken: "onebot-secret",
          targetType: "group",
          targetId: "123456",
          targetName: "测试群",
        },
      }),
    });
    payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.config.ready, true);
    assert.equal(payload.config.tts.ready, true);
    assert.equal(payload.config.tts.providers.fishaudio.hasApiKey, true);
    assert.equal(payload.config.tts.providers.fishaudio.apiKey, undefined);
    assert.equal(payload.config.onebot.accessToken, undefined);
    assert.equal(payload.config.tts.providers.fishaudio.format, "wav");
    assert.equal(JSON.parse(fs.readFileSync(configPath, "utf8")).tts.providers.fishaudio.apiKey, "fish-secret");

    // 3. 测试 OneBot 连接并读取目标群信息。
    response = await fetch(`${appUrl}/api/onebot/test`, { method: "POST", body: "{}" });
    payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.login.nickname, "TestBot");
    assert.equal(payload.target.name, "测试群");
    assert.equal(payload.targetWarning, null);

    // 4. 读取群列表、私聊好友列表并查询私聊昵称。
    response = await fetch(`${appUrl}/api/onebot/groups`, { method: "POST", body: "{}" });
    payload = await response.json();
    assert.equal(payload.groups.length, 2);
    assert.ok(payload.groups.some((group) => group.groupId === "123456"));

    response = await fetch(`${appUrl}/api/onebot/friends`, { method: "POST", body: "{}" });
    payload = await response.json();
    assert.equal(payload.friends.length, 2);
    assert.ok(payload.friends.some((friend) => friend.userId === "10001"));

    response = await fetch(`${appUrl}/api/onebot/user`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "10001" }),
    });
    payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.userId, "10001");
    assert.equal(payload.nickname, "测试好友");

    // 5. 语音服务连接测试：使用当前表单覆盖值，不保存设置，也不向 OneBot 发消息。
    const oneBotCountBeforeTest = oneBotRequests.length;
    response = await fetch(`${appUrl}/api/tts/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts: {
          provider: "fishaudio",
          providers: {
            fishaudio: { model: "s3-pro-free", referenceId: "override-ref", format: "wav" },
          },
        },
      }),
    });
    payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    assert.equal(payload.provider, "fishaudio");
    assert.equal(payload.providerName, "FishAudio TTS(API)");
    assert.equal(payload.model, "s3-pro-free");
    assert.equal(payload.format, "wav");
    assert.ok(payload.audioBytes > audioBytes.length);
    assert.equal(oneBotRequests.length, oneBotCountBeforeTest);
    assert.equal(fishRequests.at(-1).headers.model, "s3-pro-free");
    assert.equal(fishRequests.at(-1).headers.authorization, "Bearer fish-secret");
    assert.equal(fishRequests.at(-1).body.reference_id, "override-ref");
    assert.equal(JSON.parse(fs.readFileSync(configPath, "utf8")).tts.providers.fishaudio.model, "s3-pro");

    // 6. 仅试听：只请求语音服务，不向 OneBot 发消息。
    const oneBotCountBeforePreview = oneBotRequests.length;
    response = await fetch(`${appUrl}/api/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "试听文本" }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "audio/wav");
    const previewAudio = Buffer.from(await response.arrayBuffer());
    assert.equal(previewAudio.subarray(0, 4).toString("ascii"), "RIFF");
    assert.ok(previewAudio.length > audioBytes.length);
    assert.deepEqual([...getWavData(previewAudio).data.subarray(-4)], [1, 2, 3, 4]);
    assert.equal(oneBotRequests.length, oneBotCountBeforePreview);
    assert.equal(fishRequests.at(-1).body.text, "试听文本");
    assert.equal(fishRequests.at(-1).body.reference_id, "voice-ref");
    assert.equal(fishRequests.at(-1).body.format, "wav");
    assert.equal(fishRequests.at(-1).headers.model, "s3-pro");

    // 7. 普通 JSON 发送：验证语音合成和 OneBot record 段。
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "正式发送文本" }),
    });
    payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.result.ok, true);
    assert.equal(payload.result.messageId, 777);
    assert.equal(payload.result.target.type, "group");
    assert.equal(payload.result.target.id, "123456");

    const sendRequest = oneBotRequests.at(-1);
    assert.equal(sendRequest.action, "send_group_msg");
    assert.equal(sendRequest.params.group_id, 123456);
    assert.equal(sendRequest.params.message[0].type, "record");
    const sentFile = sendRequest.params.message[0].data.file;
    assert.ok(sentFile.startsWith("base64://"));
    const sentAudio = Buffer.from(sentFile.slice("base64://".length), "base64");
    assert.equal(sentAudio.subarray(0, 4).toString("ascii"), "RIFF");
    assert.ok(sentAudio.length > audioBytes.length);
    assert.deepEqual([...getWavData(sentAudio).data.subarray(-4)], [1, 2, 3, 4]);

    // 8. 流式发送：验证会依次推送 synthesizing → sending → result。
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ text: "流式发送文本" }),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /application\/x-ndjson/);
    const lines = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(lines.map((event) => event.type), ["progress", "progress", "result"]);
    assert.equal(lines[0].stage, "synthesizing");
    assert.match(lines[0].message, /FishAudio/);
    assert.equal(lines[1].stage, "sending");
    assert.ok(typeof lines[1].audio === "string" && lines[1].audio.length > 0);
    const cachedAudio = Buffer.from(lines[1].audio, "base64");
    assert.equal(cachedAudio.subarray(0, 4).toString("ascii"), "RIFF");
    assert.deepEqual([...getWavData(cachedAudio).data.subarray(-4)], [1, 2, 3, 4]);
    assert.equal(lines[2].result.ok, true);
    assert.equal(lines[2].result.messageId, 777);

    // 9. 上游 402 错误会返回可读错误，不向 OneBot 发送。
    const oneBotCountBeforeError = oneBotRequests.length;
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "触发402" }),
    });
    payload = await response.json();
    assert.equal(response.status, 502);
    assert.equal(payload.error.code, "TTS_PAYMENT_REQUIRED");
    assert.match(payload.error.message, /余额不足/);
    assert.equal(oneBotRequests.length, oneBotCountBeforeError);

    // 9.5 发送队列：并发到达的两条发送请求会按顺序串行处理，而不是返回 409 或同时合成。
    fishMaxActive = 0;
    const fishCountBeforeQueue = fishRequests.length;
    const [queueResponseA, queueResponseB] = await Promise.all([
      fetch(`${appUrl}/api/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "排队第一条" }),
      }),
      fetch(`${appUrl}/api/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "排队第二条" }),
      }),
    ]);
    const queuePayloadA = await queueResponseA.json();
    const queuePayloadB = await queueResponseB.json();
    assert.equal(queueResponseA.status, 200);
    assert.equal(queueResponseB.status, 200);
    assert.equal(queuePayloadA.result.ok, true);
    assert.equal(queuePayloadB.result.ok, true);
    assert.equal(queuePayloadA.result.messageId, 777);
    assert.equal(queuePayloadB.result.messageId, 777);
    assert.equal(fishMaxActive, 1);
    assert.deepEqual(
      fishRequests.slice(fishCountBeforeQueue).map((request) => request.body.text).slice(0, 2),
      ["排队第一条", "排队第二条"],
    );

    // 10. 切换到 OpenAI TTS：试听与发送改走 OpenAI 兼容接口，Fish 配置保持不变。
    response = await fetch(`${appUrl}/api/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts: {
          provider: "openai",
          providers: {
            openai: {
              baseUrl: `${fishUrl}/v1`,
              apiKey: "oai-key",
              model: "gpt-4o-mini-tts",
              voice: "coral",
              format: "wav",
            },
          },
        },
      }),
    });
    payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.config.tts.provider, "openai");
    assert.equal(payload.config.tts.providers.fishaudio.hasApiKey, true);
    assert.equal(payload.config.tts.providers.openai.hasApiKey, true);
    assert.equal(JSON.parse(fs.readFileSync(configPath, "utf8")).tts.providers.fishaudio.apiKey, "fish-secret");

    response = await fetch(`${appUrl}/api/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "OpenAI 试听" }),
    });
    assert.equal(response.status, 200);
    const openaiAudio = Buffer.from(await response.arrayBuffer());
    assert.equal(openaiAudio.subarray(0, 4).toString("ascii"), "RIFF");
    assert.ok(openaiAudio.length > audioBytes.length);
    const openaiRequest = openaiRequests.at(-1);
    assert.equal(openaiRequest.url, "/v1/audio/speech");
    assert.equal(openaiRequest.headers.authorization, "Bearer oai-key");
    assert.equal(openaiRequest.body.model, "gpt-4o-mini-tts");
    assert.equal(openaiRequest.body.input, "OpenAI 试听");
    assert.equal(openaiRequest.body.voice, "coral");
    assert.equal(openaiRequest.body.response_format, "wav");

    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "OpenAI 发送" }),
    });
    payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.result.ok, true);
    assert.equal(openaiRequests.at(-1).body.input, "OpenAI 发送");

    // 11. 静态页面、CSP 和未知 API。
    response = await fetch(`${appUrl}/`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /TTS Voice Sender/);
    assert.match(html, /id="app-version"/);
    assert.doesNotMatch(html, /TTS Voice Sender 1\.0\.0/);
    assert.match(html, /maxlength="100"/);
    assert.match(html, /0 \/ 100/);
    assert.match(html, /id="tts-status"/);
    assert.match(html, /id="tts-settings-section"/);
    assert.match(html, /id="provider-grid"/);
    assert.match(html, /id="provider-summary"/);
    assert.match(html, /id="provider-fields"/);
    assert.match(html, /id="provider-advanced"/);
    assert.match(html, /id="test-tts-btn"/);
    assert.match(html, /id="save-tts-btn"/);
    assert.doesNotMatch(html, /id="fish-settings-section"/);
    assert.doesNotMatch(html, /id="save-fish-btn"/);
    assert.doesNotMatch(html, /Fish Voice Sender/);
    assert.match(html, /id="save-onebot-btn"/);
    assert.match(html, /id="save-target-btn"/);
    assert.match(html, /id="group-search"/);
    assert.match(html, /id="user-search"/);
    assert.match(html, /id="user-select"/);
    assert.match(html, /id="load-users-btn"/);
    assert.match(html, /id="quick-target-type-btn"/);
    assert.match(html, /id="target-edit-btn"/);
    assert.match(html, /id="target-banner-main"/);
    assert.doesNotMatch(html, /<button[^>]*id="target-banner"/);
    assert.match(html, /id="save-close-settings"/);
    assert.match(html, /id="cancel-close-settings"/);
    assert.doesNotMatch(html, /id="save-settings"/);
    assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'self'/);

    response = await fetch(`${appUrl}/api/not-found`);
    assert.equal(response.status, 404);
  } finally {
    await close(app.server);
    await close(fishServer);
    await close(oneBotServer);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("取消正在处理的发送请求：中止上游合成、不调用 OneBot 且释放发送队列", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-sender-cancel-"));
  const configPath = path.join(tempDir, "config.json");
  const audioBytes = makeWav(Buffer.from([1, 2, 3, 4]));
  let ttsMode = "hang";
  let ttsRequests = 0;
  let ttsAborted = false;
  const oneBotActions = [];

  const ttsServer = http.createServer(async (req, res) => {
    ttsRequests += 1;
    await readBody(req);
    if (ttsMode === "hang") {
      res.on("close", () => {
        if (!res.writableEnded) ttsAborted = true;
      });
      return;
    }
    res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audioBytes.length });
    res.end(audioBytes);
  });

  const oneBotServer = http.createServer(async (req, res) => {
    await readBody(req);
    const action = req.url.split("?")[0].replace(/^\//, "");
    oneBotActions.push(action);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", retcode: 0, data: action === "send_group_msg" ? { message_id: 88 } : null }));
  });

  const ttsUrl = await listen(ttsServer);
  const oneBotUrl = await listen(oneBotServer);
  const app = createApp({ configPath, logger: { info() {}, error() {} } });
  const appUrl = await listen(app.server);

  try {
    let response = await fetch(`${appUrl}/api/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts: {
          provider: "openai",
          providers: {
            openai: { baseUrl: `${ttsUrl}/v1`, apiKey: "cancel-key", model: "tts-1", voice: "alloy", format: "wav" },
          },
        },
        onebot: { transport: "http", httpUrl: oneBotUrl, targetType: "group", targetId: "123456", targetName: "测试群" },
      }),
    });
    assert.equal(response.status, 200);

    // 1. 启动流式发送；读到「正在合成」后模拟前端点击暂停 / 删除而中止连接
    const controller = new AbortController();
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ text: "正在合成的语音" }),
      signal: controller.signal,
    });
    assert.equal(response.status, 200);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const first = decoder.decode((await reader.read()).value);
    assert.match(first, /"stage":"synthesizing"/);
    controller.abort();
    await reader.cancel().catch(() => {});

    // 等待服务端感知断开并中止上游 TTS 请求
    const deadline = Date.now() + 4000;
    while (!ttsAborted && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(ttsAborted, true, "客户端断开后应中止上游 TTS 请求");
    assert.equal(oneBotActions.filter((action) => action === "send_group_msg").length, 0, "已取消的语音不应发送给 OneBot");

    // 2. 发送队列应已释放：后续请求（用户点击继续发送后）可正常完成
    ttsMode = "ok";
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ text: "继续发送" }),
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /"type":"result"/);
    assert.equal(oneBotActions.filter((action) => action === "send_group_msg").length, 1);
    assert.equal(ttsRequests, 2);
  } finally {
    await close(app.server);
    await close(ttsServer);
    await close(oneBotServer);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("试听复用：/api/send 携带试听音频时跳过 TTS，直接发送到 OneBot", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-sender-reuse-"));
  const configPath = path.join(tempDir, "config.json");
  const previewAudio = makeWav(Buffer.from([5, 6, 7, 8]));
  let ttsRequests = 0;
  const oneBotSends = [];

  const ttsServer = http.createServer(async (req, res) => {
    ttsRequests += 1;
    await readBody(req);
    res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": previewAudio.length });
    res.end(previewAudio);
  });
  const oneBotServer = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    const action = req.url.split("?")[0].replace(/^\//, "");
    if (action === "send_group_msg") oneBotSends.push(JSON.parse(raw));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", retcode: 0, data: action === "send_group_msg" ? { message_id: 9001 } : null }));
  });

  const ttsUrl = await listen(ttsServer);
  const oneBotUrl = await listen(oneBotServer);
  const app = createApp({ configPath, logger: { info() {}, error() {} } });
  const appUrl = await listen(app.server);

  try {
    let response = await fetch(`${appUrl}/api/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts: {
          provider: "openai",
          providers: { openai: { baseUrl: `${ttsUrl}/v1`, apiKey: "k", model: "tts-1", voice: "alloy", format: "wav" } },
        },
        onebot: { transport: "http", httpUrl: oneBotUrl, targetType: "group", targetId: "123456", targetName: "测试群" },
      }),
    });
    assert.equal(response.status, 200);

    // 1) 直接提交试听音频（Base64）：跳过 TTS 合成，直接发到 OneBot
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ text: "复用试听语音", audio: previewAudio.toString("base64"), mimeType: "audio/wav" }),
    });
    assert.equal(response.status, 200);
    const bodyText = await response.text();
    assert.match(bodyText, /"stage":"sending"/);
    assert.doesNotMatch(bodyText, /"stage":"synthesizing"/);
    assert.match(bodyText, /"reusedPreview":true/);
    assert.equal(ttsRequests, 0, "复用试听音频时不应再请求 TTS");
    assert.equal(oneBotSends.length, 1);
    assert.equal(oneBotSends[0].message[0].data.file, `base64://${previewAudio.toString("base64")}`);

    // 2) 普通文字发送仍然走 TTS 合成
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "正常合成" }),
    });
    assert.equal(response.status, 200);
    assert.equal(ttsRequests, 1);
    assert.equal(oneBotSends.length, 2);

    // 3) 非法音频数据会被拒绝
    response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "坏音频", audio: "not-base64!!!" }),
    });
    assert.equal(response.status, 400);
    const errorPayload = await response.json();
    assert.equal(errorPayload.error.code, "AUDIO_INVALID");
    assert.equal(ttsRequests, 1);
    assert.equal(oneBotSends.length, 2);
  } finally {
    await close(app.server);
    await close(ttsServer);
    await close(oneBotServer);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("流式失败阶段：TTS 失败标记 synthesizing，OneBot 发送失败标记 sending 并回传已生成音频", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-sender-stage-"));
  const configPath = path.join(tempDir, "config.json");
  const audioBytes = makeWav(Buffer.from([9, 8, 7, 6]));
  let ttsMode = "fail";
  let ttsRequests = 0;
  let oneBotMode = "fail";
  let oneBotSends = 0;

  const ttsServer = http.createServer(async (req, res) => {
    ttsRequests += 1;
    await readBody(req);
    if (ttsMode === "fail") {
      res.writeHead(402, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "余额不足" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audioBytes.length });
    res.end(audioBytes);
  });
  const oneBotServer = http.createServer(async (req, res) => {
    await readBody(req);
    const action = req.url.split("?")[0].replace(/^\//, "");
    if (action === "send_group_msg") oneBotSends += 1;
    if (action === "send_group_msg" && oneBotMode === "fail") {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "failed", retcode: 1200, wording: "send failed" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", retcode: 0, data: action === "send_group_msg" ? { message_id: 99 } : null }));
  });

  const ttsUrl = await listen(ttsServer);
  const oneBotUrl = await listen(oneBotServer);
  const app = createApp({ configPath, logger: { info() {}, error() {} } });
  const appUrl = await listen(app.server);

  const postStream = async (payload) => {
    const response = await fetch(`${appUrl}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify(payload),
    });
    assert.equal(response.status, 200);
    return (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
  };

  try {
    let response = await fetch(`${appUrl}/api/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts: {
          provider: "fishaudio",
          providers: {
            fishaudio: { baseUrl: ttsUrl, apiKey: "fish-key", referenceId: "voice-ref", model: "s3-pro-free", format: "wav" },
          },
        },
        onebot: { transport: "http", httpUrl: oneBotUrl, targetType: "group", targetId: "123456", targetName: "测试群" },
      }),
    });
    assert.equal(response.status, 200);

    // 1) 语音合成失败：进度只到 synthesizing，错误事件带 stage=synthesizing。
    let lines = await postStream({ text: "合成失败测试" });
    assert.deepEqual(lines.map((event) => event.type), ["progress", "error"]);
    assert.equal(lines[0].stage, "synthesizing");
    assert.equal(lines[1].stage, "synthesizing");
    assert.equal(lines[1].error.code, "TTS_PAYMENT_REQUIRED");
    assert.equal(ttsRequests, 1);
    assert.equal(oneBotSends, 0);

    // 2) 合成成功但 OneBot 发送失败：sending 事件回传已生成的音频，错误事件带 stage=sending。
    ttsMode = "ok";
    lines = await postStream({ text: "发送失败测试" });
    assert.deepEqual(lines.map((event) => event.type), ["progress", "progress", "error"]);
    assert.equal(lines[0].stage, "synthesizing");
    assert.equal(lines[1].stage, "sending");
    assert.equal(lines[2].stage, "sending");
    assert.equal(lines[2].error.code, "ONEBOT_HTTP_ERROR");
    assert.equal(ttsRequests, 2);
    assert.equal(oneBotSends, 1);
    assert.ok(typeof lines[1].audio === "string" && lines[1].audio.length > 0);
    const cachedAudioBase64 = lines[1].audio;
    const cached = Buffer.from(cachedAudioBase64, "base64");
    assert.equal(cached.subarray(0, 4).toString("ascii"), "RIFF");
    assert.deepEqual([...getWavData(cached).data.subarray(-4)], [9, 8, 7, 6]);

    // 3) 使用回传音频重试：不再请求 TTS；OneBot 恢复后同一音频可直接发送成功。
    lines = await postStream({ text: "发送失败测试", audio: cachedAudioBase64, mimeType: "audio/wav" });
    assert.deepEqual(lines.map((event) => event.type), ["progress", "error"]);
    assert.equal(lines[0].stage, "sending");
    assert.equal(lines[1].stage, "sending");
    assert.equal(ttsRequests, 2, "携带已生成音频重试时不应再次请求 TTS");
    assert.equal(oneBotSends, 2);

    oneBotMode = "ok";
    lines = await postStream({ text: "发送失败测试", audio: cachedAudioBase64, mimeType: "audio/wav" });
    assert.deepEqual(lines.map((event) => event.type), ["progress", "result"]);
    assert.equal(lines[0].stage, "sending");
    assert.equal(lines[1].result.ok, true);
    assert.equal(lines[1].result.reusedPreview, true);
    assert.equal(lines[1].result.messageId, 99);
    assert.equal(ttsRequests, 2);
    assert.equal(oneBotSends, 3);
  } finally {
    await close(app.server);
    await close(ttsServer);
    await close(oneBotServer);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("并发合成接口：/api/synthesize 支持并发请求、返回 Base64 音频并可取消上游合成", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-sender-synth-"));
  const configPath = path.join(tempDir, "config.json");
  const audioBytes = makeWav(Buffer.from([4, 3, 2, 1]));
  let mode = "concurrent";
  let active = 0;
  let maxActive = 0;
  let ttsRequests = 0;
  let upstreamAborted = false;
  let openGate;
  const gate = new Promise((resolve) => {
    openGate = resolve;
  });
  let bothReached;
  const bothStarted = new Promise((resolve) => {
    bothReached = resolve;
  });
  let hangReached;
  const hangStarted = new Promise((resolve) => {
    hangReached = resolve;
  });

  const ttsServer = http.createServer(async (req, res) => {
    ttsRequests += 1;
    await readBody(req);
    if (mode === "fail") {
      res.writeHead(402, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "余额不足" }));
      return;
    }
    active += 1;
    maxActive = Math.max(maxActive, active);
    if (mode === "concurrent") {
      if (active >= 2) bothReached();
      await gate;
      active -= 1;
      res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audioBytes.length });
      res.end(audioBytes);
      return;
    }
    if (mode === "hang") {
      res.on("close", () => {
        if (!res.writableEnded) {
          active -= 1;
          upstreamAborted = true;
        }
      });
      hangReached();
    }
  });

  const ttsUrl = await listen(ttsServer);
  const app = createApp({ configPath, logger: { info() {}, error() {} } });
  const appUrl = await listen(app.server);
  const postSynth = (text, init = {}) =>
    fetch(`${appUrl}/api/synthesize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      ...init,
    });

  try {
    let response = await fetch(`${appUrl}/api/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts: {
          provider: "fishaudio",
          providers: {
            fishaudio: { baseUrl: ttsUrl, apiKey: "fish-key", referenceId: "voice-ref", model: "s3-pro-free", format: "wav" },
          },
        },
        onebot: { transport: "http", httpUrl: "http://127.0.0.1:1", targetType: "group", targetId: "123456", targetName: "测试群" },
      }),
    });
    assert.equal(response.status, 200);

    // 1) 两个合成请求同时到达 TTS 上游，而不是等前一个结束。
    const pendingA = postSynth("并发合成 A");
    const pendingB = postSynth("并发合成 B");
    await bothStarted;
    assert.ok(maxActive >= 2, `应同时进行至少 2 个合成请求，实际 ${maxActive}`);
    openGate();
    const [responseA, responseB] = await Promise.all([pendingA, pendingB]);
    assert.equal(responseA.status, 200);
    assert.equal(responseB.status, 200);
    for (const res of [responseA, responseB]) {
      const payload = await res.json();
      assert.equal(payload.ok, true);
      assert.equal(payload.mimeType, "audio/wav");
      assert.equal(typeof payload.synthMs, "number");
      const synthesized = Buffer.from(payload.audio, "base64");
      assert.equal(synthesized.subarray(0, 4).toString("ascii"), "RIFF");
      assert.ok(synthesized.length > audioBytes.length, "应包含 0.5 秒前导静音");
      assert.deepEqual([...getWavData(synthesized).data.subarray(-4)], [4, 3, 2, 1]);
    }
    assert.ok(ttsRequests >= 2);

    // 2) 合成失败返回可读错误。
    mode = "fail";
    let failed = await postSynth("合成失败");
    assert.equal(failed.status, 502);
    let errorPayload = await failed.json();
    assert.equal(errorPayload.error.code, "TTS_PAYMENT_REQUIRED");

    // 3) 前端中止请求时，服务端会取消上游 TTS 请求。
    mode = "hang";
    const controller = new AbortController();
    const pendingCancel = postSynth("取消合成", { signal: controller.signal }).catch(() => null);
    await hangStarted;
    controller.abort();
    await pendingCancel;
    const deadline = Date.now() + 3000;
    while (!upstreamAborted && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(upstreamAborted, true, "客户端中止后应同时中止上游 TTS 请求");
  } finally {
    await close(app.server);
    await close(ttsServer);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("自动更新接口：返回是否有新版本并缓存检测结果", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-sender-update-"));
  const configPath = path.join(tempDir, "config.json");
  let updateRequests = 0;
  let latest = "9.9.9";
  const app = createApp({
    configPath,
    logger: { info() {}, error() {} },
    updateFetchImpl: async (url) => {
      updateRequests += 1;
      if (url === "https://api.github.com/repos/Southbay567/tts-voice-sender/releases/latest") {
        return new Response(
          JSON.stringify({
            tag_name: `v${latest}`,
            name: `TTS Voice Sender v${latest}`,
            html_url: `https://github.com/Southbay567/tts-voice-sender/releases/tag/v${latest}`,
            published_at: "2026-12-25T00:00:00Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new TypeError("blocked");
    },
  });
  const appUrl = await listen(app.server);
  try {
    let response = await fetch(`${appUrl}/api/update/check`);
    assert.equal(response.status, 200);
    let data = await response.json();
    assert.equal(data.ok, true);
    assert.equal(data.updateAvailable, true);
    assert.equal(
      data.currentVersion,
      JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version,
    );
    assert.equal(data.latestVersion, "9.9.9");
    assert.equal(data.releaseUrl, "https://github.com/Southbay567/tts-voice-sender/releases/tag/v9.9.9");
    const callsAfterFirst = updateRequests;
    assert.ok(callsAfterFirst >= 1);
    // 成功的获取方式会被保存为常用方式
    assert.equal(JSON.parse(fs.readFileSync(path.join(tempDir, "update-method.json"), "utf8")).method, "github-api");

    // 缓存期内不再真正发起检测
    response = await fetch(`${appUrl}/api/update/check`);
    data = await response.json();
    assert.equal(data.latestVersion, "9.9.9");
    assert.equal(updateRequests, callsAfterFirst);

    // force=1 强制重新检测
    latest = "9.9.10";
    response = await fetch(`${appUrl}/api/update/check?force=1`);
    data = await response.json();
    assert.equal(data.latestVersion, "9.9.10");
    assert.ok(updateRequests > callsAfterFirst);
  } finally {
    await close(app.server);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
