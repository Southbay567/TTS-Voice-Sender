import fs from "node:fs";
import path from "node:path";
import { AppError } from "../errors.mjs";
import {
  decodeBase64,
  ensureOk,
  mimeForFormat,
  readJson,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const LABEL = "MiMo TTS";
const VOICE_SAMPLE_MIME = { ".wav": "audio/wav", ".mp3": "audio/mpeg" };
const VOICE_DATA_URL_MAX_LENGTH = 10 * 1024 * 1024;
const ASR_UNSUPPORTED_MESSAGE =
  "mimo-v2.5-asr 是语音识别模型，不能用于语音合成；请改用 mimo-v2.5-tts、mimo-v2.5-tts-voiceclone 或 mimo-v2.5-tts-voicedesign";

export function mimoEndpoint(baseUrl) {
  const base = trimTrailingSlash(baseUrl) || "https://api.xiaomimimo.com/v1";
  return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
}

export function mimoModelKind(model) {
  const id = String(model ?? "").trim().toLowerCase();
  if (id.includes("voiceclone")) return "voiceclone";
  if (id.includes("voicedesign")) return "voicedesign";
  if (/(^|[-_.])asr($|[-_.])/.test(id)) return "asr";
  return "tts";
}

// VoiceClone 模型要求 audio.voice 为 data:{MIME};base64,{音频}，这里把本机 wav / mp3 样本文件转成 data URL。
export function loadMiMoVoiceSample(config) {
  const filePath = String(config.voiceSamplePath ?? "").trim();
  if (!filePath) {
    throw new AppError("使用 MiMo VoiceClone 模型时，请先在「音色样本文件」中填写本机 wav / mp3 音频文件路径", {
      status: 400,
      code: "TTS_CONFIG_INCOMPLETE",
    });
  }
  const mime = VOICE_SAMPLE_MIME[path.extname(filePath).toLowerCase()];
  if (!mime) {
    throw new AppError("MiMo 音色样本仅支持 wav 或 mp3 文件", {
      status: 400,
      code: "TTS_CONFIG_INVALID",
    });
  }
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    throw new AppError(`找不到 MiMo 音色样本文件：${filePath}`, {
      status: 400,
      code: "TTS_VOICE_SAMPLE_NOT_FOUND",
      cause: error,
    });
  }
  if (!stat.isFile()) {
    throw new AppError(`MiMo 音色样本不是文件：${filePath}`, {
      status: 400,
      code: "TTS_VOICE_SAMPLE_NOT_FOUND",
    });
  }
  if (stat.size === 0) {
    throw new AppError("MiMo 音色样本文件为空", { status: 400, code: "TTS_VOICE_SAMPLE_EMPTY" });
  }
  let audio;
  try {
    audio = fs.readFileSync(filePath);
  } catch (error) {
    throw new AppError(`读取 MiMo 音色样本文件失败：${filePath}`, {
      status: 400,
      code: "TTS_VOICE_SAMPLE_READ_FAILED",
      cause: error,
    });
  }
  const dataUrl = `data:${mime};base64,${audio.toString("base64")}`;
  if (dataUrl.length > VOICE_DATA_URL_MAX_LENGTH) {
    throw new AppError("MiMo 音色样本过大：转为 Base64 后不能超过 10 MB，请换用更短的音频", {
      status: 400,
      code: "TTS_VOICE_SAMPLE_TOO_LARGE",
    });
  }
  return dataUrl;
}

export function buildMiMoPayload(config, text) {
  const model = String(config.model ?? "").trim();
  const kind = mimoModelKind(model);
  if (kind === "asr") {
    throw new AppError(ASR_UNSUPPORTED_MESSAGE, { status: 400, code: "TTS_MODEL_UNSUPPORTED" });
  }

  const styleParts = [config.stylePrompt, config.dialect]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
  let content = text;
  if (styleParts.length > 0) {
    const style = styleParts.join(" ");
    content = style.includes("唱歌") ? `<style>唱歌</style>${text}` : `<style>${style}</style>${text}`;
  }

  const messages = [];
  const seedText = String(config.seedText ?? "").trim();
  if (seedText) messages.push({ role: "user", content: seedText });
  messages.push({ role: "assistant", content });

  const format = config.format === "mp3" ? "mp3" : "wav";
  const audio = { format };
  // voicedesign 不使用音色；voiceclone 的 audio.voice 由上层预先替换为样本 data URL。
  if (kind !== "voicedesign" && config.voice) {
    audio.voice = String(config.voice).trim();
  }
  return { model, messages, audio };
}

export async function synthesizeMiMo({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " MiMo API Key");
  const baseUrl = requireConfigValue(config, "baseUrl", " MiMo API Base URL");
  const model = requireConfigValue(config, "model", " MiMo 模型");
  const kind = mimoModelKind(model);
  if (kind === "asr") {
    throw new AppError(ASR_UNSUPPORTED_MESSAGE, { status: 400, code: "TTS_MODEL_UNSUPPORTED" });
  }
  const voice = kind === "voiceclone" ? loadMiMoVoiceSample(config) : config.voice;
  const payload = buildMiMoPayload({ ...config, model, voice }, text);
  const format = payload.audio.format;

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(mimoEndpoint(baseUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      await ensureOk(response, LABEL);
      const data = await readJson(response, LABEL);
      const base64Audio = data?.choices?.[0]?.message?.audio?.data;
      if (!base64Audio) {
        const upstream = data?.error?.message || data?.message || "";
        throw new AppError(`MiMo TTS 未返回音频${upstream ? `：${upstream}` : ""}`, {
          status: 502,
          code: "TTS_INVALID_RESPONSE",
        });
      }
      const audio = decodeBase64(base64Audio, LABEL);
      return { audio, mimeType: mimeForFormat(format), format };
    },
  );
}
