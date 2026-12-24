import { AppError } from "../errors.mjs";
import {
  ensureOk,
  isRiffWave,
  readAudio,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const LABEL = "DeepSeek TTS";

export function deepSeekEndpoint(baseUrl) {
  const base = trimTrailingSlash(baseUrl) || "https://api.deepseek.com/v1";
  return /\/tools\/tts$/i.test(base) ? base : `${base}/tools/tts`;
}

export async function synthesizeDeepSeek({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " DeepSeek API Key");
  const baseUrl = requireConfigValue(config, "baseUrl", " DeepSeek API Base URL");
  const body = {
    text,
    voice_id: config.voice === "tide" ? "tide" : "stella",
    format: "wav",
    filter_markdown: config.filterMarkdown !== false,
  };

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(deepSeekEndpoint(baseUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      await ensureOk(response, LABEL);
      const { audio, mimeType } = await readAudio(response, {
        label: LABEL,
        fallbackMime: "audio/wav",
      });
      if (!isRiffWave(audio)) {
        throw new AppError("DeepSeek TTS 返回的不是有效的 WAV 音频", {
          status: 502,
          code: "TTS_INVALID_AUDIO",
        });
      }
      return { audio, mimeType: mimeType || "audio/wav", format: "wav" };
    },
  );
}
