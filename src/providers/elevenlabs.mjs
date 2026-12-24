import { AppError } from "../errors.mjs";
import { pcmToWav } from "../wav.mjs";
import {
  ensureOk,
  mimeForFormat,
  readAudio,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const LABEL = "ElevenLabs TTS";

export function elevenLabsOutputFormat(format) {
  if (format === "mp3") return "mp3_44100_128";
  if (format === "opus") return "opus_48000_128";
  return "pcm_24000";
}

function optionalUnitValue(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const number = Number(raw);
  if (!Number.isFinite(number) || number < 0 || number > 1) return null;
  return number;
}

export function buildElevenLabsPayload(config, text) {
  const voiceSettings = {};
  const stability = optionalUnitValue(config.stability);
  const similarityBoost = optionalUnitValue(config.similarityBoost);
  const style = optionalUnitValue(config.style);
  if (stability !== null) voiceSettings.stability = stability;
  if (similarityBoost !== null) voiceSettings.similarity_boost = similarityBoost;
  if (style !== null) voiceSettings.style = style;
  if (typeof config.useSpeakerBoost === "boolean") voiceSettings.use_speaker_boost = config.useSpeakerBoost;
  const speed = Number(config.speed);
  if (Number.isFinite(speed) && speed !== 1) voiceSettings.speed = speed;

  const payload = {
    text,
    model_id: String(config.model ?? "").trim() || "eleven_multilingual_v2",
  };
  if (Object.keys(voiceSettings).length > 0) payload.voice_settings = voiceSettings;
  return payload;
}

export async function synthesizeElevenLabs({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " ElevenLabs API Key");
  const voiceId = requireConfigValue(config, "voiceId", " ElevenLabs Voice ID");
  const baseUrl = trimTrailingSlash(config.baseUrl) || "https://api.elevenlabs.io/v1";
  const format = ["wav", "mp3", "opus"].includes(config.format) ? config.format : "wav";
  const apiFormat = elevenLabsOutputFormat(format);
  const payload = buildElevenLabsPayload(config, text);
  const endpoint = `${baseUrl}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${encodeURIComponent(apiFormat)}`;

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
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/*",
        },
        body: JSON.stringify(payload),
      });
      await ensureOk(response, LABEL);
      const { audio, mimeType } = await readAudio(response, {
        label: LABEL,
        fallbackMime: format === "wav" ? "audio/L16" : mimeForFormat(format),
      });
      if (format === "wav") {
        if (audio.length === 0) {
          throw new AppError(`${LABEL} 返回了空音频`, { status: 502, code: "TTS_EMPTY_AUDIO" });
        }
        const wav = pcmToWav(audio, { sampleRate: 24000, channels: 1, bitsPerSample: 16 });
        return { audio: wav, mimeType: "audio/wav", format: "wav" };
      }
      return { audio, mimeType: mimeType || mimeForFormat(format), format };
    },
  );
}
