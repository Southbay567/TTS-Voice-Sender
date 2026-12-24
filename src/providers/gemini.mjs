import { AppError } from "../errors.mjs";
import { pcmToWav } from "../wav.mjs";
import {
  decodeBase64,
  ensureOk,
  isRiffWave,
  readJson,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const LABEL = "Gemini TTS";

export function geminiEndpoint(config) {
  const model = requireConfigValue(config, "model", " Gemini 模型").replace(/^models\//i, "");
  const base = trimTrailingSlash(config.baseUrl) || "https://generativelanguage.googleapis.com";
  const prefix = /\/(v1beta|v1alpha|v1)$/i.test(base) ? base : `${base}/v1beta`;
  return `${prefix}/models/${encodeURIComponent(model)}:generateContent`;
}

export function buildGeminiPayload(config, text) {
  const voiceName = requireConfigValue(config, "voiceName", " Gemini 音色");
  const prefix = String(config.prefix ?? "").trim();
  const prompt = prefix ? `${prefix}: ${text}` : text;
  return {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  };
}

export function extractGeminiAudio(data) {
  if (data?.error) {
    throw new AppError(`${LABEL} 请求失败：${data.error.message || data.error.status || "未知错误"}`, {
      status: 502,
      code: "TTS_UPSTREAM_ERROR",
    });
  }
  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new AppError(`${LABEL} 拒绝了本次请求：${blockReason}`, {
      status: 502,
      code: "TTS_BAD_REQUEST",
    });
  }
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const inline = part?.inlineData ?? part?.inline_data;
    const base64 = inline?.data;
    if (typeof base64 === "string" && base64.trim()) {
      const mimeType = String(inline?.mimeType ?? inline?.mime_type ?? "audio/L16;codec=pcm;rate=24000");
      return { base64, mimeType };
    }
  }
  throw new AppError(`${LABEL} 未返回音频内容，请检查模型与音色是否可用`, {
    status: 502,
    code: "TTS_INVALID_RESPONSE",
  });
}

export function pcmSampleRateFromMime(mimeType) {
  const match = /rate=(\d+)/i.exec(String(mimeType ?? ""));
  const rate = match ? Number(match[1]) : 24000;
  return Number.isFinite(rate) && rate > 0 ? rate : 24000;
}

export async function synthesizeGemini({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " Gemini API Key");
  const payload = buildGeminiPayload(config, text);
  const endpoint = geminiEndpoint(config);

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
      });
      await ensureOk(response, LABEL);
      const data = await readJson(response, LABEL);
      const { base64, mimeType } = extractGeminiAudio(data);
      const raw = decodeBase64(base64, LABEL);
      // Gemini 3.8 的 unary 请求默认返回带 RIFF 头的完整 WAV；旧版预览模型返回无头 PCM，需要封装成 WAV。
      const audio = isRiffWave(raw)
        ? raw
        : pcmToWav(raw, { sampleRate: pcmSampleRateFromMime(mimeType), channels: 1, bitsPerSample: 16 });
      return { audio, mimeType: "audio/wav", format: "wav" };
    },
  );
}
