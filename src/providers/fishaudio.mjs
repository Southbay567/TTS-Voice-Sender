import { AppError } from "../errors.mjs";
import { ensureOk, mimeForFormat, readAudio, requireConfigValue, timeoutMsFrom, trimTrailingSlash, withHttp } from "./common.mjs";

const LABEL = "FishAudio TTS";

function leadingPauseTag(model, delayMs) {
  const legacyS1 = /^s1(?:$|[-.])/i.test(String(model ?? "").trim());
  const cue = delayMs < 750 ? "break" : "long-break";
  return legacyS1 ? `(${cue}) ` : `[${cue}] `;
}

export function fishAudioEndpoint(baseUrl) {
  const base = trimTrailingSlash(baseUrl) || "https://api.fish.audio";
  return /\/v1$/i.test(base) ? `${base}/tts` : `${base}/v1/tts`;
}

export async function synthesizeFishAudio({
  config,
  text,
  leadingSilenceMs = 800,
  fetchImpl,
  timeoutMs,
  proxyAgentFactory,
}) {
  const apiKey = requireConfigValue(config, "apiKey", " FishAudio API Key");
  const referenceId = requireConfigValue(config, "referenceId", " Fish 音色 Reference ID");
  const format = ["wav", "mp3", "opus"].includes(config.format) ? config.format : "wav";
  const body = {
    text: format === "wav" ? text : `${leadingPauseTag(config.model, leadingSilenceMs)}${text}`,
    reference_id: referenceId,
    format,
  };
  const prosody = {};
  if (Number(config.speed) !== 1) prosody.speed = Number(config.speed);
  if (Number(config.volume) !== 0) prosody.volume = Number(config.volume);
  if (Object.keys(prosody).length > 0) body.prosody = prosody;

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(fishAudioEndpoint(config.baseUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          model: config.model || "s3-pro-free",
        },
        body: JSON.stringify(body),
      });
      await ensureOk(response, LABEL);
      const { audio, mimeType } = await readAudio(response, {
        label: LABEL,
        fallbackMime: mimeForFormat(format),
      });
      return {
        audio,
        mimeType,
        format,
        // MP3 / OPUS 通过停顿标签实现前导延迟；WAV 由上层写入真实静音。
        leadingSilenceApplied: format !== "wav",
        leadingSilenceMs,
      };
    },
  );
}
