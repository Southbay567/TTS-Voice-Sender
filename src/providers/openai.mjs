import { AppError } from "../errors.mjs";
import {
  ensureOk,
  isRiffWave,
  mimeForFormat,
  readAudio,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const OPENAI_LABEL = "OpenAI TTS";
const STEPFUN_LABEL = "StepFun TTS";

export function speechEndpoint(baseUrl) {
  const base = trimTrailingSlash(baseUrl);
  if (/\/audio\/speech$/i.test(base)) return base;
  return `${base}/audio/speech`;
}

export async function synthesizeOpenAI({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " OpenAI API Key");
  const baseUrl = requireConfigValue(config, "baseUrl", " OpenAI API Base URL");
  const model = requireConfigValue(config, "model", " OpenAI 模型");
  const voice = requireConfigValue(config, "voice", " OpenAI 音色");
  const format = ["wav", "mp3", "opus"].includes(config.format) ? config.format : "wav";
  const speed = Number(config.speed);
  const body = { model, input: text, voice, response_format: format };
  if (Number.isFinite(speed) && speed !== 1) body.speed = speed;

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: OPENAI_LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(speechEndpoint(baseUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      await ensureOk(response, OPENAI_LABEL);
      const { audio, mimeType } = await readAudio(response, {
        label: OPENAI_LABEL,
        fallbackMime: mimeForFormat(format),
      });
      return { audio, mimeType, format };
    },
  );
}

export async function synthesizeStepFun({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " StepFun API Key");
  const baseUrl = requireConfigValue(config, "baseUrl", " StepFun API Base URL");
  const model = requireConfigValue(config, "model", " StepFun 模型");
  const voice = requireConfigValue(config, "voice", " StepFun 音色 ID");
  const speed = Number(config.speed);
  const body = { model, input: text, voice, response_format: "wav" };
  if (Number.isFinite(speed) && speed !== 1) body.speed = speed;

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: STEPFUN_LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(speechEndpoint(baseUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      await ensureOk(response, STEPFUN_LABEL);
      const { audio, mimeType } = await readAudio(response, {
        label: STEPFUN_LABEL,
        fallbackMime: "audio/wav",
      });
      if (!isRiffWave(audio)) {
        throw new AppError("StepFun TTS 返回的不是有效的 WAV 音频", {
          status: 502,
          code: "TTS_INVALID_AUDIO",
        });
      }
      return { audio, mimeType: mimeType || "audio/wav", format: "wav" };
    },
  );
}
