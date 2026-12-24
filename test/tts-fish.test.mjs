import test from "node:test";
import assert from "node:assert/strict";
import { pickLeadingSilenceMs, synthesizeSpeech, prepareText } from "../src/tts.mjs";
import { fishAudioEndpoint } from "../src/providers/fishaudio.mjs";
import { AppError } from "../src/errors.mjs";
import { getWavData, makeWav } from "./wav-fixture.mjs";

const baseFish = {
  baseUrl: "https://api.fish.audio/",
  apiKey: "secret-key",
  referenceId: "voice-ref-123",
  model: "s3-pro",
  format: "wav",
  speed: 1,
  volume: 0,
};

function fishTts(overrides = {}) {
  return { provider: "fishaudio", providers: { fishaudio: { ...baseFish, ...overrides } } };
}

test("FishAudio 请求包含鉴权、模型头和正确请求体，并为 WAV 添加前导静音", async () => {
  let captured;
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const fakeFetch = async (url, options) => {
    captured = { url, options };
    return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
  };

  const result = await synthesizeSpeech({
    ttsConfig: fishTts({ speed: 1.25, volume: 3 }),
    text: "  你好，世界  ",
    fetchImpl: fakeFetch,
    random: () => 0,
  });

  assert.equal(captured.url, "https://api.fish.audio/v1/tts");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers.Authorization, "Bearer secret-key");
  assert.equal(captured.options.headers.model, "s3-pro");
  const body = JSON.parse(captured.options.body);
  assert.deepEqual(body, {
    text: "你好，世界",
    reference_id: "voice-ref-123",
    format: "wav",
    prosody: { speed: 1.25, volume: 3 },
  });
  assert.equal(result.mimeType, "audio/wav");
  assert.equal(result.format, "wav");
  assert.equal(result.provider, "fishaudio");
  assert.equal(result.leadingSilenceMs, 500);
  assert.equal(result.leadingSilenceApplied, true);

  const wav = getWavData(result.audio);
  assert.equal(wav.size, 4 + 8000);
  assert.ok(wav.data.subarray(0, 8000).every((byte) => byte === 0));
  assert.deepEqual([...wav.data.subarray(-4)], [1, 2, 3, 4]);
});

test("FishAudio Base URL 带不带 /v1 都能拼出正确地址", () => {
  assert.equal(fishAudioEndpoint("https://api.fish.audio"), "https://api.fish.audio/v1/tts");
  assert.equal(fishAudioEndpoint("https://api.fish.audio/"), "https://api.fish.audio/v1/tts");
  assert.equal(fishAudioEndpoint("https://api.fish.audio/v1"), "https://api.fish.audio/v1/tts");
  assert.equal(fishAudioEndpoint("https://api.fish.audio/v1/"), "https://api.fish.audio/v1/tts");
});

test("前导静音随机时长限制在 0.5 到 1 秒", () => {
  assert.equal(pickLeadingSilenceMs(() => 0), 500);
  assert.equal(pickLeadingSilenceMs(() => 0.5), 750);
  assert.equal(pickLeadingSilenceMs(() => 1), 1000);
});

test("MP3 / OPUS 使用 FishAudio 停顿标签实现前导延迟", async () => {
  const bodies = [];
  const result = await synthesizeSpeech({
    ttsConfig: fishTts({ format: "mp3" }),
    text: "切换格式",
    fetchImpl: async (_url, options) => {
      bodies.push(JSON.parse(options.body));
      return new Response(new Uint8Array([7, 8]), { status: 200, headers: { "content-type": "audio/mpeg" } });
    },
    random: () => 0,
  });
  assert.equal(bodies[0].format, "mp3");
  assert.equal(bodies[0].text, "[break] 切换格式");
  assert.equal(result.format, "mp3");
  assert.equal(result.mimeType, "audio/mpeg");
  assert.equal(result.leadingSilenceMs, 500);
  assert.equal(result.leadingSilenceApplied, true);
  assert.deepEqual([...result.audio], [7, 8]);

  await synthesizeSpeech({
    ttsConfig: fishTts({ model: "s1", format: "opus" }),
    text: "旧模型",
    fetchImpl: async (_url, options) => {
      bodies.push(JSON.parse(options.body));
      return new Response(new Uint8Array([3, 4]), { status: 200, headers: { "content-type": "audio/ogg" } });
    },
    random: () => 1,
  });
  assert.equal(bodies[1].format, "opus");
  assert.equal(bodies[1].text, "(long-break) 旧模型");
});

test("配置代理时通过 ProxyAgent 请求并在完成后关闭", async () => {
  let capturedOptions;
  let factoryUrl;
  let closed = false;
  const fakeAgent = {
    async close() {
      closed = true;
    },
  };
  const sourceWav = makeWav(Buffer.from([5, 6]));

  const result = await synthesizeSpeech({
    ttsConfig: fishTts({ proxyUrl: "http://127.0.0.1:7890" }),
    text: "代理测试",
    fetchImpl: async (_url, options) => {
      capturedOptions = options;
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    proxyAgentFactory: (url) => {
      factoryUrl = url;
      return fakeAgent;
    },
    random: () => 0,
  });

  assert.equal(factoryUrl, "http://127.0.0.1:7890");
  assert.equal(capturedOptions.dispatcher, fakeAgent);
  assert.equal(closed, true);
  assert.equal(result.leadingSilenceMs, 500);
  assert.equal(result.leadingSilenceApplied, true);
  assert.deepEqual([...getWavData(result.audio).data.subarray(-2)], [5, 6]);
});

test("未配置代理时不创建 ProxyAgent", async () => {
  let factoryCalled = false;
  let capturedOptions;
  await synthesizeSpeech({
    ttsConfig: fishTts(),
    text: "直连测试",
    fetchImpl: async (_url, options) => {
      capturedOptions = options;
      return new Response(makeWav(Buffer.from([1])), { status: 200, headers: { "content-type": "audio/wav" } });
    },
    proxyAgentFactory: () => {
      factoryCalled = true;
      return { close() {} };
    },
    random: () => 0,
  });
  assert.equal(factoryCalled, false);
  assert.equal(capturedOptions.dispatcher, undefined);
});

test("默认语速与音量不会发送 prosody 字段", async () => {
  let body;
  await synthesizeSpeech({
    ttsConfig: fishTts(),
    text: "测试",
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      return new Response(makeWav(Buffer.from([9])), { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(Object.hasOwn(body, "prosody"), false);
});

test("上游 402 会映射为余额不足错误", async () => {
  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: fishTts(),
        text: "测试",
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: "Insufficient balance" }), {
            status: 402,
            headers: { "content-type": "application/json" },
          }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_PAYMENT_REQUIRED" && /余额不足/.test(error.message),
  );
});

test("上游返回 JSON 而不是音频时报错", async () => {
  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: fishTts(),
        text: "测试",
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: "unexpected" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_INVALID_AUDIO",
  );
});

test("WAV 前导静音处理异常时保留原始音频，不阻塞合成", async () => {
  const original = Buffer.from("RIFF-fake-wav-audio-data");
  const result = await synthesizeSpeech({
    ttsConfig: fishTts(),
    text: "回退测试",
    fetchImpl: async () => new Response(original, { status: 200, headers: { "content-type": "audio/wav" } }),
    random: () => 0,
  });
  assert.equal(result.leadingSilenceApplied, false);
  assert.deepEqual(result.audio, original);
});

test("缺少必填配置时给出明确提示", async () => {
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: fishTts({ apiKey: "" }), text: "测试", fetchImpl: async () => new Response() }),
    (error) => error instanceof AppError && error.code === "TTS_CONFIG_INCOMPLETE" && /FishAudio API Key/.test(error.message),
  );
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: fishTts({ referenceId: "" }), text: "测试", fetchImpl: async () => new Response() }),
    (error) => error instanceof AppError && error.code === "TTS_CONFIG_INCOMPLETE" && /Reference ID/.test(error.message),
  );
});

test("文本校验会拒绝空文本和超长文本", () => {
  assert.throws(
    () => prepareText("   "),
    (error) => error instanceof AppError && error.code === "TEXT_REQUIRED",
  );
  assert.throws(
    () => prepareText("字".repeat(101)),
    (error) => error instanceof AppError && error.code === "TEXT_TOO_LONG",
  );
  assert.equal(prepareText("  正常文本  "), "正常文本");
  assert.equal(prepareText("字".repeat(100)).length, 100);
});
