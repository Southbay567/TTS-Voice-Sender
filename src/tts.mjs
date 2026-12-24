import { AppError } from "./errors.mjs";
import { MAX_TEXT_LENGTH } from "./config.mjs";
import { getProvider } from "./providers/catalog.mjs";
import { mimeForFormat, timeoutMsFrom } from "./providers/common.mjs";
import { synthesizeAzure } from "./providers/azure.mjs";
import { synthesizeBailian } from "./providers/bailian.mjs";
import { synthesizeDeepSeek } from "./providers/deepseek.mjs";
import { synthesizeEdge } from "./providers/edge.mjs";
import { synthesizeElevenLabs } from "./providers/elevenlabs.mjs";
import { synthesizeFishAudio } from "./providers/fishaudio.mjs";
import { synthesizeGemini } from "./providers/gemini.mjs";
import { synthesizeGenie } from "./providers/genie.mjs";
import { synthesizeGsv, synthesizeGsvi } from "./providers/gsv.mjs";
import { synthesizeMiMo } from "./providers/mimo.mjs";
import { synthesizeMiniMax } from "./providers/minimax.mjs";
import { synthesizeOpenAI, synthesizeStepFun } from "./providers/openai.mjs";
import { synthesizeVolcengine } from "./providers/volcengine.mjs";
import { prependLeadingSilenceToWav } from "./wav.mjs";

export const TTS_ADAPTERS = {
  fishaudio: synthesizeFishAudio,
  openai: synthesizeOpenAI,
  stepfun: synthesizeStepFun,
  deepseek: synthesizeDeepSeek,
  mimo: synthesizeMiMo,
  genie: synthesizeGenie,
  edge: synthesizeEdge,
  gsv: synthesizeGsv,
  gsvi: synthesizeGsvi,
  bailian: synthesizeBailian,
  azure: synthesizeAzure,
  minimax: synthesizeMiniMax,
  volcengine: synthesizeVolcengine,
  gemini: synthesizeGemini,
  elevenlabs: synthesizeElevenLabs,
};

export function pickLeadingSilenceMs(random = Math.random) {
  const value = Number(random());
  const clamped = Number.isFinite(value) ? Math.min(0.999999, Math.max(0, value)) : 0.5;
  return 500 + Math.floor(clamped * 501);
}

export function prepareText(rawText) {
  if (typeof rawText !== "string") {
    throw new AppError("请输入要合成的文字", { status: 400, code: "TEXT_REQUIRED" });
  }
  const text = rawText.trim();
  if (!text) {
    throw new AppError("请输入要合成的文字", { status: 400, code: "TEXT_REQUIRED" });
  }
  if (text.length > MAX_TEXT_LENGTH) {
    throw new AppError(`文字过长，最多 ${MAX_TEXT_LENGTH} 个字符`, {
      status: 400,
      code: "TEXT_TOO_LONG",
    });
  }
  return text;
}

export function normalizeAudioFormat(format, mimeType) {
  const raw = String(format ?? "").toLowerCase();
  if (raw === "ogg" || raw === "opus") return "opus";
  if (raw === "wav" || raw === "mp3") return raw;
  const mime = String(mimeType ?? "").toLowerCase();
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("ogg") || mime.includes("opus")) return "opus";
  return "wav";
}

export function describeProvider(entry, providerConfig = {}) {
  const settings = { ...(entry?.defaults ?? {}), ...(providerConfig ?? {}) };
  const model =
    settings.model ||
    settings.voiceName ||
    settings.voiceId ||
    settings.voiceType ||
    settings.character ||
    settings.voice ||
    "";
  const voice =
    settings.referenceId ||
    settings.voice ||
    settings.voiceName ||
    settings.voiceId ||
    settings.voiceType ||
    settings.character ||
    "";
  const speedRaw = settings.speed ?? settings.speedFactor ?? settings.speedRatio ?? settings.rate;
  let speed = "";
  if (typeof speedRaw === "number" && Number.isFinite(speedRaw)) speed = `${speedRaw.toFixed(2)}×`;
  else if (typeof speedRaw === "string" && speedRaw.trim()) speed = speedRaw.trim();
  const format = settings.format || "wav";
  return {
    model: String(model),
    voice: String(voice),
    speed,
    format: String(format).toUpperCase(),
  };
}

export async function synthesizeSpeech({
  ttsConfig,
  text: rawText,
  fetchImpl = globalThis.fetch,
  proxyAgentFactory,
  random = Math.random,
  ...adapterOptions
} = {}) {
  const text = prepareText(rawText);
  const providerId = String(ttsConfig?.provider ?? "");
  const entry = getProvider(providerId);
  if (!entry) {
    throw new AppError("尚未选择有效的语音合成服务，请先在设置中选择提供商", {
      status: 400,
      code: "TTS_PROVIDER_INVALID",
    });
  }
  const adapter = TTS_ADAPTERS[entry.id];
  if (!adapter) {
    throw new AppError(`暂不支持语音合成服务：${entry.name}`, {
      status: 501,
      code: "TTS_PROVIDER_UNSUPPORTED",
    });
  }

  const config = { ...entry.defaults, ...(ttsConfig.providers?.[entry.id] ?? {}) };
  const leadingSilenceMs = pickLeadingSilenceMs(random);
  const result = await adapter({
    config,
    text,
    provider: entry,
    leadingSilenceMs,
    fetchImpl,
    timeoutMs: timeoutMsFrom(config, 60),
    proxyAgentFactory,
    ...adapterOptions,
  });

  let { audio, mimeType } = result;
  const format = normalizeAudioFormat(result.format, mimeType);
  let leadingSilenceApplied = Boolean(result.leadingSilenceApplied);
  if (format === "wav" && !leadingSilenceApplied) {
    try {
      audio = prependLeadingSilenceToWav(audio, leadingSilenceMs);
      leadingSilenceApplied = true;
    } catch {
      // 前导静音处理失败时保留原始音频，优先保证合成和发送可用。
      leadingSilenceApplied = false;
    }
  }

  return {
    audio,
    mimeType: mimeType || mimeForFormat(format),
    format,
    leadingSilenceMs,
    leadingSilenceApplied,
    provider: entry.id,
    providerName: entry.name,
  };
}
