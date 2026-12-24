import { AppError } from "../errors.mjs";
import {
  decodeBase64,
  ensureOk,
  mimeForFormat,
  readAudio,
  readJson,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const LABEL = "阿里云百炼 TTS";

export function bailianEndpoint(config) {
  const workspaceId = String(config.workspaceId ?? "").trim();
  const base = workspaceId
    ? `https://${workspaceId}.cn-beijing.maas.aliyuncs.com`
    : trimTrailingSlash(config.baseUrl) || "https://dashscope.aliyuncs.com";
  const clean = trimTrailingSlash(base);
  if (/\/services\/audio\/tts\/SpeechSynthesizer$/i.test(clean)) return clean;
  if (/\/api\/v1$/i.test(clean)) return `${clean}/services/audio/tts/SpeechSynthesizer`;
  return `${clean}/api/v1/services/audio/tts/SpeechSynthesizer`;
}

export function buildBailianInput(config, text) {
  const format = ["wav", "mp3", "opus"].includes(config.format) ? config.format : "wav";
  const sampleRate = Number(config.sampleRate);
  const input = {
    text,
    voice: String(config.voice ?? "").trim(),
    format,
    sample_rate: Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 24000,
  };
  const rate = Number(config.rate);
  if (Number.isFinite(rate) && rate !== 1) input.rate = rate;
  const volume = Number(config.volume);
  if (Number.isFinite(volume) && volume !== 50) input.volume = volume;
  const pitch = Number(config.pitch);
  if (Number.isFinite(pitch) && pitch !== 1) input.pitch = pitch;
  const instruction = String(config.instruction ?? "").trim();
  if (instruction) input.instruction = instruction;
  const languageHint = String(config.languageHint ?? "").trim();
  if (languageHint) input.language_hints = [languageHint];
  return { input, format };
}

export async function synthesizeBailian({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " 阿里云百炼 API Key");
  const model = requireConfigValue(config, "model", " 阿里云百炼模型");
  const voice = requireConfigValue(config, "voice", " 阿里云百炼音色 ID");
  const { input, format } = buildBailianInput({ ...config, voice }, text);

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(bailianEndpoint(config), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model, input }),
      });
      await ensureOk(response, LABEL);
      const data = await readJson(response, LABEL);
      if (data?.error || data?.code) {
        const message = data?.message || data?.error?.message || data?.code;
        throw new AppError(`${LABEL} 请求失败：${message}`.slice(0, 400), {
          status: 502,
          code: "TTS_UPSTREAM_ERROR",
        });
      }
      const audioObj = data?.output?.audio ?? {};
      const base64Audio = String(audioObj.data ?? "").trim();
      if (base64Audio) {
        const audio = decodeBase64(base64Audio, LABEL);
        return { audio, mimeType: mimeForFormat(format), format };
      }
      const audioUrl = String(audioObj.url ?? "").trim();
      if (!audioUrl) {
        throw new AppError(`${LABEL} 未返回音频`, { status: 502, code: "TTS_INVALID_RESPONSE" });
      }
      const audioResponse = await doFetch(audioUrl, { method: "GET" });
      await ensureOk(audioResponse, `${LABEL}（下载音频）`);
      const { audio, mimeType } = await readAudio(audioResponse, {
        label: `${LABEL}（下载音频）`,
        fallbackMime: mimeForFormat(format),
      });
      return { audio, mimeType: mimeType || mimeForFormat(format), format };
    },
  );
}
