import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { synthesizeSpeech, TTS_ADAPTERS } from "../src/tts.mjs";
import { PROVIDER_CATALOG, defaultProvidersConfig, getProvider } from "../src/providers/catalog.mjs";
import { buildEdgeSynthUrl } from "../src/providers/edge.mjs";
import { AppError } from "../src/errors.mjs";
import { getWavData, makeWav } from "./wav-fixture.mjs";

function makeTts(provider, overrides = {}) {
  const entry = getProvider(provider);
  return { provider, providers: { [provider]: { ...entry.defaults, ...overrides } } };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("服务目录与适配器一一对应，共 16 家", () => {
  assert.equal(PROVIDER_CATALOG.length, 16);
  assert.deepEqual(
    PROVIDER_CATALOG.map((entry) => entry.id),
    ["fishaudio", "openai", "stepfun", "deepseek", "mimo", "genie", "edge", "gsv", "gsvi", "bailian", "azure", "minimax", "volcengine", "gemini", "elevenlabs", "custom"],
  );
  assert.deepEqual(Object.keys(TTS_ADAPTERS).sort(), PROVIDER_CATALOG.map((entry) => entry.id).sort());
  const defaults = defaultProvidersConfig();
  for (const entry of PROVIDER_CATALOG) {
    assert.ok(entry.name && entry.description, entry.id);
    assert.ok(entry.fields.length > 0, entry.id);
    assert.equal(typeof defaults[entry.id], "object", entry.id);
    const hasSecretField = entry.fields.some((field) => field.secret);
    assert.equal(Object.hasOwn(defaults[entry.id], "apiKey"), hasSecretField, entry.id);
    for (const field of entry.fields) {
      assert.ok(Object.hasOwn(defaults[entry.id], field.key), `${entry.id}.${field.key}`);
    }
  }
  const mimoModels = getProvider("mimo").fields.find((field) => field.key === "model").list;
  for (const id of ["mimo-v2.5-tts", "mimo-v2.5-tts-voiceclone", "mimo-v2.5-tts-voicedesign", "mimo-v2.5-asr"]) {
    assert.ok(mimoModels.includes(id), id);
  }
});

test("供应商模型列表与官方当前文档同步", () => {
  const modelsOf = (id) => getProvider(id).fields.find((field) => field.key === "model").list;
  assert.deepEqual(modelsOf("fishaudio"), ["s3-pro-free", "s3-pro", "drama-3", "s2.1-pro", "s2.1-pro-free", "s2-pro", "s1"]);
  assert.ok(!modelsOf("fishaudio").includes("drama"));
  assert.deepEqual(modelsOf("openai"), ["gpt-4o-mini-tts", "tts-1", "tts-1-hd"]);
  assert.deepEqual(modelsOf("stepfun"), ["stepaudio-3-tts", "stepaudio-2.5-tts", "step-tts-2", "step-tts-mini", "step-tts-vivid"]);
  assert.deepEqual(modelsOf("bailian"), [
    "cosyvoice-v3-flash",
    "cosyvoice-v3-plus",
    "cosyvoice-v3.5-flash",
    "cosyvoice-v3.5-plus",
    "cosyvoice-v2",
    "qwen-audio-3.1-tts-flash",
    "qwen-audio-3.1-tts-plus",
    "qwen-audio-3.0-tts-flash",
    "qwen-audio-3.0-tts-plus",
    "qwen3-tts-flash",
  ]);
  assert.deepEqual(modelsOf("minimax"), [
    "speech-2.8-hd",
    "speech-2.8-turbo",
    "speech-2.6-hd",
    "speech-2.6-turbo",
    "speech-02-hd",
    "speech-02-turbo",
    "speech-01-hd",
    "speech-01-turbo",
  ]);
  assert.deepEqual(modelsOf("gemini"), [
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "gemini-3.1-flash-tts-preview",
    "gemini-2.5-pro-preview-tts",
    "gemini-2.5-flash-preview-tts",
  ]);
  assert.deepEqual(modelsOf("elevenlabs"), [
    "eleven_multilingual_v2",
    "eleven_v4",
    "eleven_v4_turbo",
    "eleven_v3",
    "eleven_v3_conversational",
    "eleven_flash_v2_5",
    "eleven_turbo_v2_5",
    "eleven_flash_v2",
    "eleven_turbo_v2",
  ]);
  assert.deepEqual(modelsOf("mimo"), ["mimo-v2.5-tts", "mimo-v2.5-tts-voiceclone", "mimo-v2.5-tts-voicedesign", "mimo-v2.5-asr"]);
});

test("OpenAI TTS：请求 /audio/speech 并为 WAV 添加前导静音", async () => {
  let captured;
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("openai", {
      apiKey: "oai-key",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini-tts",
      voice: "coral",
      format: "wav",
      speed: 1.2,
    }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://api.openai.com/v1/audio/speech");
  assert.equal(captured.options.headers.Authorization, "Bearer oai-key");
  assert.deepEqual(JSON.parse(captured.options.body), {
    model: "gpt-4o-mini-tts",
    input: "你好",
    voice: "coral",
    response_format: "wav",
    speed: 1.2,
  });
  assert.equal(result.provider, "openai");
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);
  assert.equal(getWavData(result.audio).size, 4 + 8000);
});

test("StepFun TTS：OpenAI 兼容请求体并校验返回的 WAV", async () => {
  let captured;
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("stepfun", { apiKey: "sf-key", speed: 1.1 }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://api.stepfun.com/v1/audio/speech");
  assert.equal(captured.options.headers.Authorization, "Bearer sf-key");
  assert.deepEqual(JSON.parse(captured.options.body), {
    model: "stepaudio-3-tts",
    input: "你好",
    voice: "wenrounvsheng",
    response_format: "wav",
    speed: 1.1,
  });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("stepfun", { apiKey: "sf-key" }),
        text: "你好",
        fetchImpl: async () => new Response("not a wav", { status: 200, headers: { "content-type": "audio/wav" } }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_INVALID_AUDIO",
  );
});

test("DeepSeek TTS：请求 /tools/tts，支持 stella / tide 与 Markdown 过滤", async () => {
  let captured;
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("deepseek", { apiKey: "ds-key", voice: "tide", filterMarkdown: false }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://api.deepseek.com/v1/tools/tts");
  assert.equal(captured.options.headers.Authorization, "Bearer ds-key");
  assert.deepEqual(JSON.parse(captured.options.body), {
    text: "你好",
    voice_id: "tide",
    format: "wav",
    filter_markdown: false,
  });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);
  assert.equal(getWavData(result.audio).size, 4 + 8000);

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("deepseek", { apiKey: "ds-key" }),
        text: "你好",
        fetchImpl: async () => new Response("oops", { status: 200, headers: { "content-type": "audio/wav" } }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_INVALID_AUDIO",
  );
});

test("MiMo TTS：构造 style 标签、参考文本与 audio 参数", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), headers: options.headers });
    return jsonResponse({ choices: [{ message: { audio: { data: sourceWav.toString("base64") } } }] });
  };

  const result = await synthesizeSpeech({
    ttsConfig: makeTts("mimo", {
      apiKey: "mimo-key",
      model: "mimo-v2.5-tts",
      voice: "default_zh",
      stylePrompt: "温柔",
      dialect: "东北话",
      seedText: "seed text",
    }),
    text: "你好",
    fetchImpl,
    random: () => 0,
  });
  assert.equal(calls[0].url, "https://api.xiaomimimo.com/v1/chat/completions");
  assert.equal(calls[0].headers.Authorization, "Bearer mimo-key");
  assert.equal(calls[0].body.model, "mimo-v2.5-tts");
  assert.deepEqual(calls[0].body.messages, [
    { role: "user", content: "seed text" },
    { role: "assistant", content: "<style>温柔 东北话</style>你好" },
  ]);
  assert.deepEqual(calls[0].body.audio, { format: "wav", voice: "default_zh" });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  await synthesizeSpeech({
    ttsConfig: makeTts("mimo", {
      apiKey: "mimo-key",
      model: "mimo-v2.5-tts-voicedesign",
      stylePrompt: "开心 唱歌",
      dialect: "四川话",
      seedText: "",
      format: "mp3",
      voice: "ignored",
    }),
    text: "你好",
    fetchImpl,
    random: () => 0,
  });
  assert.deepEqual(calls[1].body.messages, [{ role: "assistant", content: "<style>唱歌</style>你好" }]);
  assert.deepEqual(calls[1].body.audio, { format: "mp3" });

  const sampleDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-mimo-voice-"));
  try {
    const samplePath = path.join(sampleDir, "voice.wav");
    const sampleAudio = makeWav(Buffer.from([9, 8, 7, 6]));
    fs.writeFileSync(samplePath, sampleAudio);
    await synthesizeSpeech({
      ttsConfig: makeTts("mimo", {
        apiKey: "mimo-key",
        model: "mimo-v2.5-tts-voiceclone",
        voice: "mimo_default",
        voiceSamplePath: samplePath,
        seedText: "温柔一点",
        format: "wav",
      }),
      text: "你好",
      fetchImpl,
      random: () => 0,
    });
    assert.equal(calls[2].body.model, "mimo-v2.5-tts-voiceclone");
    assert.deepEqual(calls[2].body.messages, [
      { role: "user", content: "温柔一点" },
      { role: "assistant", content: "你好" },
    ]);
    assert.equal(calls[2].body.audio.format, "wav");
    assert.equal(calls[2].body.audio.voice, `data:audio/wav;base64,${sampleAudio.toString("base64")}`);

    await assert.rejects(
      () =>
        synthesizeSpeech({
          ttsConfig: makeTts("mimo", { apiKey: "mimo-key", model: "mimo-v2.5-tts-voiceclone", voiceSamplePath: path.join(sampleDir, "missing.wav") }),
          text: "你好",
          fetchImpl,
        }),
      (error) => error instanceof AppError && error.code === "TTS_VOICE_SAMPLE_NOT_FOUND",
    );
  } finally {
    fs.rmSync(sampleDir, { recursive: true, force: true });
  }

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("mimo", { apiKey: "mimo-key", model: "mimo-v2.5-tts-voiceclone", voiceSamplePath: "" }),
        text: "你好",
        fetchImpl,
      }),
    (error) => error instanceof AppError && error.code === "TTS_CONFIG_INCOMPLETE",
  );
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: makeTts("mimo", { apiKey: "mimo-key", model: "mimo-v2.5-asr" }), text: "你好", fetchImpl }),
    (error) => error instanceof AppError && error.code === "TTS_MODEL_UNSUPPORTED" && /语音识别模型/.test(error.message),
  );
});

test("GSV TTS(Local)：设置权重、调用 api_v2 /tts 并缓存权重", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/set_gpt_weights") || String(url).includes("/set_sovits_weights")) {
      return new Response("ok", { status: 200, headers: { "content-type": "text/plain" } });
    }
    return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
  };
  const ttsConfig = makeTts("gsv", {
    baseUrl: "http://127.0.0.1:9880",
    refAudioPath: "D:\\voices\\ref.wav",
    promptText: "参考文本",
    promptLang: "zh",
    textLang: "ja",
    textSplitMethod: "cut2",
    speedFactor: 1.2,
    format: "wav",
    gptWeightsPath: "gpt.ckpt",
    sovitsWeightsPath: "sovits.pth",
    parallelInfer: true,
    streamingMode: false,
  });

  const result = await synthesizeSpeech({ ttsConfig, text: "こんにちは", fetchImpl, random: () => 0 });
  assert.equal(calls.length, 3);
  assert.match(calls[0], /\/set_gpt_weights\?weights_path=gpt\.ckpt$/);
  assert.match(calls[1], /\/set_sovits_weights\?weights_path=sovits\.pth$/);
  const ttsUrl = new URL(calls[2]);
  assert.equal(ttsUrl.pathname, "/tts");
  assert.equal(ttsUrl.searchParams.get("text"), "こんにちは");
  assert.equal(ttsUrl.searchParams.get("text_lang"), "ja");
  assert.equal(ttsUrl.searchParams.get("ref_audio_path"), "D:\\voices\\ref.wav");
  assert.equal(ttsUrl.searchParams.get("prompt_text"), "参考文本");
  assert.equal(ttsUrl.searchParams.get("prompt_lang"), "zh");
  assert.equal(ttsUrl.searchParams.get("text_split_method"), "cut2");
  assert.equal(ttsUrl.searchParams.get("media_type"), "wav");
  assert.equal(ttsUrl.searchParams.get("speed_factor"), "1.2");
  assert.equal(ttsUrl.searchParams.get("parallel_infer"), "true");
  assert.equal(ttsUrl.searchParams.get("streaming_mode"), "false");
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  // 相同权重不会重复设置。
  await synthesizeSpeech({ ttsConfig, text: "二回目", fetchImpl, random: () => 0 });
  assert.equal(calls.length, 4);
  assert.match(calls[3], /\/tts\?/);
});

test("GSVI TTS(API)：提交 /infer_single 并下载 audio_url", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const baseUrl = "http://127.0.0.1:8000";
  let postBody;
  let authHeader;
  const fetchImpl = async (url, options) => {
    if (String(url).endsWith("/infer_single")) {
      postBody = JSON.parse(options.body);
      authHeader = options.headers.Authorization;
      return jsonResponse({ msg: "合成成功", audio_url: `${baseUrl}/files/out.wav` });
    }
    if (String(url).endsWith("/files/out.wav")) {
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    }
    throw new Error(`unexpected ${url}`);
  };
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("gsvi", {
      baseUrl,
      apiKey: "gsvi-key",
      character: "测试角色",
      version: "v4",
      emotion: "开心",
      promptTextLang: "中文",
      textLang: "中文",
    }),
    text: "你好",
    fetchImpl,
    random: () => 0,
  });
  assert.equal(authHeader, "Bearer gsvi-key");
  assert.deepEqual(postBody, {
    dl_url: baseUrl,
    version: "v4",
    model_name: "测试角色",
    prompt_text_lang: "中文",
    emotion: "开心",
    text: "你好",
    text_lang: "中文",
  });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("gsvi", { baseUrl, character: "角色" }),
        text: "你好",
        fetchImpl: async () => jsonResponse({ msg: "合成失败", audio_url: "" }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_UPSTREAM_ERROR" && /合成失败/.test(error.message),
  );
});

test("阿里云百炼 TTS：调用 SpeechSynthesizer 并下载音频，支持业务空间域名", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/SpeechSynthesizer")) {
      return jsonResponse({ output: { audio: { data: "", url: "https://oss.example.com/audio.wav" } }, usage: { characters: 2 } });
    }
    if (String(url) === "https://oss.example.com/audio.wav") {
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    }
    throw new Error(`unexpected ${url}`);
  };
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("bailian", {
      apiKey: "sk-test",
      model: "cosyvoice-v3-flash",
      voice: "longanyang",
      format: "wav",
      rate: 1.1,
      volume: 60,
      pitch: 1.05,
      instruction: "请用开心的语气说",
      languageHint: "zh",
    }),
    text: "你好",
    fetchImpl,
    random: () => 0,
  });
  assert.equal(calls[0].url, "https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer");
  assert.equal(calls[0].options.headers.Authorization, "Bearer sk-test");
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    model: "cosyvoice-v3-flash",
    input: {
      text: "你好",
      voice: "longanyang",
      format: "wav",
      sample_rate: 24000,
      rate: 1.1,
      volume: 60,
      pitch: 1.05,
      instruction: "请用开心的语气说",
      language_hints: ["zh"],
    },
  });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  const calls2 = [];
  const fetch2 = async (url) => {
    calls2.push(String(url));
    return jsonResponse({ output: { audio: { data: sourceWav.toString("base64"), url: "" } } });
  };
  const result2 = await synthesizeSpeech({
    ttsConfig: makeTts("bailian", {
      apiKey: "sk-test",
      workspaceId: "ws-123",
      format: "mp3",
      rate: 1,
      volume: 50,
      pitch: 1,
      instruction: "",
      languageHint: "",
    }),
    text: "hi",
    fetchImpl: fetch2,
    random: () => 0,
  });
  assert.equal(calls2[0], "https://ws-123.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer");
  assert.equal(result2.format, "mp3");
  assert.equal(result2.leadingSilenceApplied, false);
});

test("Azure TTS：发送 SSML、订阅密钥与输出格式", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  let captured;
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("azure", {
      apiKey: "az-key",
      region: "eastasia",
      voice: "zh-CN-XiaoxiaoNeural",
      style: "cheerful",
      role: "Girl",
      rate: "1.1",
      volume: "90",
      format: "wav",
    }),
    text: "你好 & <世界>",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1");
  assert.equal(captured.options.headers["Ocp-Apim-Subscription-Key"], "az-key");
  assert.equal(captured.options.headers["X-Microsoft-OutputFormat"], "riff-24khz-16bit-mono-pcm");
  const ssml = captured.options.body;
  assert.match(ssml, /<voice name="zh-CN-XiaoxiaoNeural">/);
  assert.match(ssml, /<mstts:express-as style="cheerful" role="Girl">/);
  assert.match(ssml, /<prosody rate="1\.1" volume="90">/);
  assert.match(ssml, /你好 &amp; &lt;世界&gt;/);
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  let outputFormat;
  await synthesizeSpeech({
    ttsConfig: makeTts("azure", { apiKey: "az-key", region: "eastus", format: "mp3", style: "", role: "" }),
    text: "hi",
    fetchImpl: async (_url, options) => {
      outputFormat = options.headers["X-Microsoft-OutputFormat"];
      return new Response(new Uint8Array([1, 2]), { status: 200, headers: { "content-type": "audio/mpeg" } });
    },
    random: () => 0,
  });
  assert.equal(outputFormat, "audio-24khz-48kbitrate-mono-mp3");
});

test("MiniMax TTS：t2a_v2 非流式请求并解析十六进制音频", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  let captured;
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("minimax", {
      apiKey: "mm-key",
      groupId: "g-123",
      model: "speech-02-turbo",
      voiceId: "female-shaonv",
      emotion: "happy",
      speed: 1.2,
      vol: 2,
      pitch: 1,
      format: "wav",
      languageBoost: "Chinese",
    }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return jsonResponse({
        data: { audio: sourceWav.toString("hex"), status: 2 },
        base_resp: { status_code: 0, status_msg: "success" },
      });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://api.minimax.chat/v1/t2a_v2?GroupId=g-123");
  assert.equal(captured.options.headers.Authorization, "Bearer mm-key");
  const body = JSON.parse(captured.options.body);
  assert.equal(body.model, "speech-02-turbo");
  assert.equal(body.stream, false);
  assert.equal(body.text, "你好");
  assert.equal(body.language_boost, "Chinese");
  assert.deepEqual(body.voice_setting, {
    voice_id: "female-shaonv",
    speed: 1.2,
    vol: 2,
    pitch: 1,
    emotion: "happy",
  });
  assert.deepEqual(body.audio_setting, { sample_rate: 32000, bitrate: 128000, format: "wav" });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("minimax", { apiKey: "mm-key", groupId: "bad" }),
        text: "你好",
        fetchImpl: async () =>
          jsonResponse({ data: null, base_resp: { status_code: 1004, status_msg: "login fail" } }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_UPSTREAM_ERROR" && /1004/.test(error.message),
  );
});

test("火山引擎 TTS：V1 HTTP 接口请求头、参数与 base64 音频", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  let captured;
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("volcengine", {
      apiKey: "volc-token",
      appId: "app-1",
      cluster: "volcano_tts",
      voiceType: "BV700_streaming",
      format: "wav",
      speedRatio: 1.1,
      loudnessRatio: 1.2,
    }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return jsonResponse({ code: 3000, message: "Success", data: sourceWav.toString("base64") });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://openspeech.bytedance.com/api/v1/tts");
  assert.equal(captured.options.headers.Authorization, "Bearer; volc-token");
  const body = JSON.parse(captured.options.body);
  assert.deepEqual(body.app, { appid: "app-1", token: "volc-token", cluster: "volcano_tts" });
  assert.equal(body.audio.voice_type, "BV700_streaming");
  assert.equal(body.audio.encoding, "wav");
  assert.equal(body.audio.speed_ratio, 1.1);
  assert.equal(body.audio.loudness_ratio, 1.2);
  assert.equal(body.request.text, "你好");
  assert.equal(body.request.operation, "query");
  assert.equal(body.request.text_type, "plain");
  assert.ok(body.user.uid);
  assert.ok(body.request.reqid);
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("volcengine", { apiKey: "token", appId: "app", voiceType: "v" }),
        text: "你好",
        fetchImpl: async () => jsonResponse({ code: 3001, message: "load grant: requested grant not found" }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_UPSTREAM_ERROR" && /3001/.test(error.message),
  );
});

test("Gemini TTS：generateContent 音频输出封装为 WAV 并添加前导静音", async () => {
  const pcm = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
  let captured;
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("gemini", {
      apiKey: "gem-key",
      model: "gemini-3.8-flash-tts",
      voiceName: "Kore",
      prefix: "用温柔的语气说",
    }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: "audio/L16;codec=pcm;rate=24000",
                    data: pcm.toString("base64"),
                  },
                },
              ],
            },
          },
        ],
      });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent");
  assert.equal(captured.options.headers["x-goog-api-key"], "gem-key");
  assert.deepEqual(JSON.parse(captured.options.body), {
    contents: [{ role: "user", parts: [{ text: "用温柔的语气说: 你好" }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
      },
    },
  });
  assert.equal(result.format, "wav");
  assert.equal(result.mimeType, "audio/wav");
  assert.equal(result.leadingSilenceApplied, true);
  const wav = getWavData(result.audio);
  assert.equal(wav.size, pcm.length + 24000);
  assert.deepEqual([...wav.data.subarray(-pcm.length)], [...pcm]);

  // Gemini 3.8 的 unary 请求返回带 RIFF 头的完整 WAV，不应再被当成 PCM 二次封装。
  const wavSource = makeWav(Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]));
  const wavResult = await synthesizeSpeech({
    ttsConfig: makeTts("gemini", { apiKey: "gem-key", model: "gemini-3.8-flash-lite-tts", voiceName: "Kore" }),
    text: "你好",
    fetchImpl: async () =>
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [{ inlineData: { mimeType: "audio/wav", data: wavSource.toString("base64") } }],
            },
          },
        ],
      }),
    random: () => 0,
  });
  assert.equal(wavResult.format, "wav");
  assert.equal(wavResult.mimeType, "audio/wav");
  assert.equal(wavResult.leadingSilenceApplied, true);
  const wavOut = getWavData(wavResult.audio);
  assert.equal(wavOut.size, 8 + 8000);
  assert.deepEqual([...wavOut.data.subarray(-8)], [1, 0, 2, 0, 3, 0, 4, 0]);
});

test("ElevenLabs TTS：WAV 通过 PCM 24kHz 封装，MP3 直接返回", async () => {
  const pcm = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
  let captured;
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("elevenlabs", {
      apiKey: "el-key",
      voiceId: "voice-1",
      model: "eleven_multilingual_v2",
      format: "wav",
      stability: 0.4,
      similarityBoost: 0.8,
      style: "",
      useSpeakerBoost: true,
      speed: 1.1,
    }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(pcm, { status: 200, headers: { "content-type": "audio/L16" } });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://api.elevenlabs.io/v1/text-to-speech/voice-1?output_format=pcm_24000");
  assert.equal(captured.options.headers["xi-api-key"], "el-key");
  const body = JSON.parse(captured.options.body);
  assert.equal(body.text, "你好");
  assert.equal(body.model_id, "eleven_multilingual_v2");
  assert.deepEqual(body.voice_settings, {
    stability: 0.4,
    similarity_boost: 0.8,
    use_speaker_boost: true,
    speed: 1.1,
  });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);
  const wav = getWavData(result.audio);
  assert.equal(wav.size, pcm.length + 24000);
  assert.deepEqual([...wav.data.subarray(-pcm.length)], [...pcm]);

  let mp3Captured;
  const mp3 = await synthesizeSpeech({
    ttsConfig: makeTts("elevenlabs", { apiKey: "el-key", format: "mp3", stability: "", similarityBoost: "", style: "" }),
    text: "hi",
    fetchImpl: async (url, options) => {
      mp3Captured = { url, options };
      return new Response(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), {
        status: 200,
        headers: { "content-type": "audio/mpeg" },
      });
    },
    random: () => 0,
  });
  assert.match(mp3Captured.url, /output_format=mp3_44100_128/);
  assert.deepEqual(JSON.parse(mp3Captured.options.body).voice_settings, { use_speaker_boost: true });
  assert.equal(mp3.format, "mp3");
  assert.equal(mp3.leadingSilenceApplied, false);
  assert.deepEqual([...mp3.audio], [0xff, 0xfb, 0x90, 0x00]);
});

test("Edge TTS：生成 Sec-MS-GEC 地址并通过 WebSocket 协议合成 MP3", async () => {
  const url = await buildEdgeSynthUrl({ now: 1790000000000, connectionId: "abc123" });
  assert.match(url, /^wss:\/\/speech\.platform\.bing\.com\/consumer\/speech\/synthesize\/readaloud\/edge\/v1\?/);
  assert.match(url, /TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4/);
  assert.match(url, /Sec-MS-GEC=[0-9A-F]{16}-[0-9A-F]{64}/);
  assert.match(url, /Sec-MS-GEC-Version=2-143\.0\.3650\.96/);
  assert.match(url, /ConnectionId=abc123/);

  class FakeEdgeWebSocket extends EventEmitter {
    static last;
    constructor(wsUrl, options) {
      super();
      this.url = wsUrl;
      this.options = options;
      this.sent = [];
      this.closed = false;
      FakeEdgeWebSocket.last = this;
      queueMicrotask(() => this.emit("open"));
    }
    send(data) {
      const text = String(data);
      this.sent.push(text);
      if (text.includes("Path:ssml")) {
        const requestId = /X-RequestId:([0-9a-f]+)/.exec(text)?.[1];
        const audioFrame = Buffer.concat([
          Buffer.from(`X-RequestId:${requestId}\r\nContent-Type:audio/mpeg\r\nPath:audio\r\n`),
          Buffer.from([0xff, 0xfb, 0x90, 0x00]),
        ]);
        queueMicrotask(() => {
          this.emit("message", audioFrame, true);
          this.emit("message", Buffer.from(`X-RequestId:${requestId}\r\nPath:turn.end\r\n\r\n`), false);
        });
      }
    }
    close() {
      this.closed = true;
    }
  }

  const result = await synthesizeSpeech({
    ttsConfig: makeTts("edge", {
      voice: "zh-CN-XiaoxiaoNeural",
      rate: "+10%",
      volume: "+0%",
      pitch: "+0Hz",
    }),
    text: "你好 & <测试>",
    WebSocketImpl: FakeEdgeWebSocket,
    random: () => 0,
  });
  assert.equal(FakeEdgeWebSocket.last.sent.length, 2);
  assert.match(FakeEdgeWebSocket.last.sent[0], /Path:speech\.config/);
  assert.match(FakeEdgeWebSocket.last.sent[0], /audio-24khz-48kbitrate-mono-mp3/);
  assert.match(FakeEdgeWebSocket.last.sent[1], /Path:ssml/);
  assert.match(FakeEdgeWebSocket.last.sent[1], /<voice name="zh-CN-XiaoxiaoNeural">/);
  assert.match(FakeEdgeWebSocket.last.sent[1], /rate="\+10%"/);
  assert.match(FakeEdgeWebSocket.last.sent[1], /你好 &amp; &lt;测试&gt;/);
  assert.equal(result.format, "mp3");
  assert.equal(result.mimeType, "audio/mpeg");
  assert.equal(result.leadingSilenceApplied, false);
  assert.deepEqual([...result.audio], [0xff, 0xfb, 0x90, 0x00]);

  let agentUrl;
  const fakeAgent = {
    destroyed: false,
    destroy() {
      this.destroyed = true;
    },
  };
  await synthesizeSpeech({
    ttsConfig: makeTts("edge", { proxyUrl: "http://127.0.0.1:7890" }),
    text: "hi",
    WebSocketImpl: FakeEdgeWebSocket,
    agentFactory: (proxy) => {
      agentUrl = proxy;
      return fakeAgent;
    },
    random: () => 0,
  });
  assert.equal(agentUrl, "http://127.0.0.1:7890");
  assert.equal(fakeAgent.destroyed, true);
  assert.equal(FakeEdgeWebSocket.last.options.agent, fakeAgent);
});

test("Genie TTS：通过本地 Python 子进程合成 WAV 并处理错误", async () => {
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  let capturedPython;
  let capturedArgs;
  const spawnImpl = (python, args) => {
    capturedPython = python;
    capturedArgs = args;
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    process.nextTick(() => {
      fs.writeFileSync(args[args.length - 1], sourceWav);
      child.stdout.emit("data", Buffer.from('{"ok": true}\n'));
      child.emit("close", 0);
    });
    return child;
  };
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("genie", {
      pythonPath: "C:\\Python311\\python.exe",
      characterName: "mika",
      language: "Japanese",
      onnxModelDir: "models/mika",
      referAudioPath: "ref.wav",
      referText: "参考文本",
    }),
    text: "こんにちは",
    spawnImpl,
    random: () => 0,
  });
  assert.equal(capturedPython, "C:\\Python311\\python.exe");
  assert.equal(capturedArgs[0], "-c");
  assert.equal(capturedArgs[2], "mika");
  assert.equal(capturedArgs[3], "Japanese");
  assert.equal(capturedArgs[4], "models/mika");
  assert.equal(capturedArgs[5], "ref.wav");
  assert.equal(capturedArgs[6], "参考文本");
  assert.equal(capturedArgs[7], "こんにちは");
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);

  const spawnMissing = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    process.nextTick(() => child.emit("error", Object.assign(new Error("spawn python ENOENT"), { code: "ENOENT" })));
    return child;
  };
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: makeTts("genie"), text: "hi", spawnImpl: spawnMissing }),
    (error) => error instanceof AppError && error.code === "TTS_CONFIG_INCOMPLETE" && /找不到 Python/.test(error.message),
  );

  const spawnFail = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    process.nextTick(() => {
      child.stdout.emit("data", Buffer.from('{"ok": false, "error": "模型加载失败"}\n'));
      child.emit("close", 1);
    });
    return child;
  };
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: makeTts("genie"), text: "hi", spawnImpl: spawnFail }),
    (error) => error instanceof AppError && error.code === "TTS_UPSTREAM_ERROR" && /模型加载失败/.test(error.message),
  );
});

test("通用错误映射：未知服务、鉴权失败与超时", async () => {
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: { provider: "nope", providers: {} }, text: "hi" }),
    (error) => error instanceof AppError && error.code === "TTS_PROVIDER_INVALID",
  );

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("openai", { apiKey: "bad-key" }),
        text: "hi",
        fetchImpl: async () => jsonResponse({ error: { message: "Incorrect API key provided" } }, 401),
      }),
    (error) => error instanceof AppError && error.code === "TTS_UNAUTHORIZED" && /401/.test(error.message),
  );

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("openai", { apiKey: "key" }),
        text: "hi",
        fetchImpl: async () => {
          const timeout = new Error("The operation was aborted due to timeout");
          timeout.name = "TimeoutError";
          throw timeout;
        },
      }),
    (error) => error instanceof AppError && error.code === "TTS_TIMEOUT",
  );

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("openai", { apiKey: "key" }),
        text: "hi",
        fetchImpl: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    (error) => error instanceof AppError && error.code === "TTS_UNREACHABLE",
  );
});

test("自定义 TTS：默认模板按 OpenAI 兼容格式发送，字符串正确转义并添加 WAV 前导静音", async () => {
  let captured;
  const sourceWav = makeWav(Buffer.from([1, 2, 3, 4]));
  const text = '你好 "世界"\n第二行';
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("custom", {
      baseUrl: "https://thirdparty.example.com/v1/audio/speech",
      apiKey: "custom-key",
      model: "my-tts",
      voice: "xiaoyu",
      format: "wav",
      speed: 1.2,
    }),
    text,
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://thirdparty.example.com/v1/audio/speech");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers.Authorization, "Bearer custom-key");
  assert.equal(captured.options.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(captured.options.body), {
    model: "my-tts",
    input: text,
    voice: "xiaoyu",
    response_format: "wav",
  });
  assert.equal(result.provider, "custom");
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);
  assert.equal(getWavData(result.audio).size, 4 + 8000);
});

test("自定义 TTS：支持自定义请求体模板、鉴权请求头、附加请求头与数值占位符", async () => {
  let captured;
  const sourceMp3 = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
  const template = `{"text":"{{text}}","voice":"{{voice}}","format":"{{format}}","speed":{{speed}},"token":"{{apiKey}}"}`;
  const result = await synthesizeSpeech({
    ttsConfig: makeTts("custom", {
      baseUrl: "https://thirdparty.example.com/tts",
      apiKey: "sk-custom",
      authHeader: "X-API-Key",
      authPrefix: "",
      headersJson: '{"X-Custom":"value","X-Num":2}',
      bodyTemplate: template,
      model: "m1",
      voice: "v1",
      format: "mp3",
      speed: 1.25,
    }),
    text: "你好",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(sourceMp3, { status: 200, headers: { "content-type": "audio/mpeg" } });
    },
    random: () => 0,
  });
  assert.equal(captured.url, "https://thirdparty.example.com/tts");
  assert.equal(captured.options.headers["X-API-Key"], "sk-custom");
  assert.equal(captured.options.headers["X-Custom"], "value");
  assert.equal(captured.options.headers["X-Num"], "2");
  assert.equal(captured.options.headers.Authorization, undefined);
  assert.equal(captured.options.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(captured.options.body), {
    text: "你好",
    voice: "v1",
    format: "mp3",
    speed: 1.25,
    token: "sk-custom",
  });
  assert.equal(result.format, "mp3");
  assert.equal(result.leadingSilenceApplied, false);
  assert.deepEqual([...result.audio], [...sourceMp3]);
});

test("自定义 TTS：支持从 JSON 响应读取 Base64、Data URL 与音频 URL", async () => {
  const sourceWav = makeWav(Buffer.from([5, 6, 7, 8]));
  const base64 = sourceWav.toString("base64");
  const makeConfig = (overrides = {}) =>
    makeTts("custom", { baseUrl: "https://thirdparty.example.com/tts", format: "wav", ...overrides });

  let result = await synthesizeSpeech({
    ttsConfig: makeConfig({ audioPath: "data.audio" }),
    text: "你好",
    fetchImpl: async () => jsonResponse({ data: { audio: base64 } }),
    random: () => 0,
  });
  assert.equal(result.format, "wav");
  assert.equal(result.leadingSilenceApplied, true);
  assert.equal(getWavData(result.audio).size, 4 + 8000);

  result = await synthesizeSpeech({
    ttsConfig: makeConfig({ audioPath: "data[0].audio" }),
    text: "你好",
    fetchImpl: async () => jsonResponse({ data: [{ audio: `data:audio/wav;base64,${base64}` }] }),
    random: () => 0,
  });
  assert.equal(result.format, "wav");
  assert.equal(getWavData(result.audio).size, 4 + 8000);

  const calls = [];
  result = await synthesizeSpeech({
    ttsConfig: makeConfig({ audioPath: "$.result.url", apiKey: "secret-key" }),
    text: "hi",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (calls.length === 1) return jsonResponse({ result: { url: "https://cdn.example.com/audio/1.wav" } });
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://thirdparty.example.com/tts");
  assert.equal(calls[1].url, "https://cdn.example.com/audio/1.wav");
  assert.equal(calls[1].options.method, "GET");
  assert.equal(calls[1].options.headers.Authorization, undefined);
  assert.equal(result.format, "wav");
  assert.equal(getWavData(result.audio).size, 4 + 8000);

  result = await synthesizeSpeech({
    ttsConfig: makeConfig({ audioPath: "data.url" }),
    text: "hi",
    fetchImpl: async (url) => {
      if (url === "https://thirdparty.example.com/tts") return jsonResponse({ data: { url: "/files/voice.wav" } });
      assert.equal(url, "https://thirdparty.example.com/files/voice.wav");
      return new Response(sourceWav, { status: 200, headers: { "content-type": "audio/wav" } });
    },
    random: () => 0,
  });
  assert.equal(getWavData(result.audio).size, 4 + 8000);
});

test("自定义 TTS：模板 / 请求头 / 响应字段错误会给出明确提示", async () => {
  const base = { baseUrl: "https://thirdparty.example.com/tts" };
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: makeTts("custom", { ...base, bodyTemplate: '{"text":"{{unknown}}"}' }), text: "hi" }),
    (error) => error instanceof AppError && error.code === "TTS_TEMPLATE_INVALID" && /\{\{unknown\}\}/.test(error.message),
  );
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: makeTts("custom", { ...base, bodyTemplate: '{"text": {{text}}}' }), text: "hi" }),
    (error) => error instanceof AppError && error.code === "TTS_TEMPLATE_INVALID" && /JSON/.test(error.message),
  );
  await assert.rejects(
    () => synthesizeSpeech({ ttsConfig: makeTts("custom", { ...base, headersJson: "[1,2]" }), text: "hi" }),
    (error) => error instanceof AppError && error.code === "TTS_HEADERS_INVALID",
  );
  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("custom", { ...base, audioPath: "data.audio" }),
        text: "hi",
        fetchImpl: async () => jsonResponse({ error: { message: "voice not found" } }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_INVALID_AUDIO" && /voice not found/.test(error.message),
  );
  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("custom", base),
        text: "hi",
        fetchImpl: async () => jsonResponse({ message: "missing audio" }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_INVALID_AUDIO" && /missing audio/.test(error.message),
  );
  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("custom", { ...base, audioPath: "data.audio" }),
        text: "hi",
        fetchImpl: async () => jsonResponse({ data: { audio: "not base64!" } }),
      }),
    (error) => error instanceof AppError && error.code === "TTS_INVALID_AUDIO",
  );
});

test("外部取消信号会中止进行中的语音合成请求", async () => {
  const controller = new AbortController();
  let capturedSignal;
  const pending = synthesizeSpeech({
    ttsConfig: makeTts("openai", { apiKey: "key" }),
    text: "你好",
    signal: controller.signal,
    fetchImpl: (url, options) => {
      capturedSignal = options.signal;
      return new Promise((resolve, reject) => {
        options.signal.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, false);
  controller.abort();
  await assert.rejects(pending, (error) => error instanceof AppError && error.code === "TTS_ABORTED");
  assert.equal(capturedSignal.aborted, true);

  await assert.rejects(
    () =>
      synthesizeSpeech({
        ttsConfig: makeTts("openai", { apiKey: "key" }),
        text: "你好",
        signal: controller.signal,
        fetchImpl: async () => new Response(""),
      }),
    (error) => error instanceof AppError && error.code === "TTS_ABORTED",
  );
});

test("取消信号会关闭进行中的 Edge TTS WebSocket 连接", async () => {
  let resolveSocket;
  const socketCreated = new Promise((resolve) => {
    resolveSocket = resolve;
  });
  class FakeWebSocket extends EventEmitter {
    constructor() {
      super();
      this.closed = false;
      resolveSocket(this);
    }
    send() {}
    close() {
      this.closed = true;
    }
  }

  const controller = new AbortController();
  const pending = synthesizeSpeech({
    ttsConfig: makeTts("edge", { voice: "zh-CN-XiaoxiaoNeural" }),
    text: "你好",
    signal: controller.signal,
    WebSocketImpl: FakeWebSocket,
  });
  // 等 FakeWebSocket 真正创建后再取消，避免在较慢的 Node 22 上因 setTimeout(0) 竞态而偶发失败。
  let timeoutId;
  const socket = await Promise.race([
    socketCreated,
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("FakeWebSocket 未被创建")), 3000);
    }),
  ]);
  clearTimeout(timeoutId);
  controller.abort();
  await assert.rejects(pending, (error) => error instanceof AppError && error.code === "TTS_ABORTED");
  assert.equal(socket.closed, true);
});

test("取消信号会结束进行中的 Genie TTS Python 子进程", async () => {
  let killed = false;
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => {
    killed = true;
  };
  const controller = new AbortController();
  const pending = synthesizeSpeech({
    ttsConfig: makeTts("genie", { characterName: "mika" }),
    text: "你好",
    signal: controller.signal,
    spawnImpl: () => child,
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(pending, (error) => error instanceof AppError && error.code === "TTS_ABORTED");
  assert.equal(killed, true);
});
