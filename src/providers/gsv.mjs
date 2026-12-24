import { AppError } from "../errors.mjs";
import {
  ensureOk,
  mimeForFormat,
  readAudio,
  readJson,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const GSV_LABEL = "GSV TTS";
const GSVI_LABEL = "GSVI TTS";
const gsvWeightsCache = new Map();

function boolParam(value, fallback) {
  return (value === undefined ? fallback : Boolean(value)) ? "true" : "false";
}

export function buildGsvQuery(config, text) {
  const params = new URLSearchParams();
  params.set("text", text);
  params.set("text_lang", String(config.textLang ?? "zh").trim() || "zh");
  params.set("ref_audio_path", String(config.refAudioPath ?? "").trim());
  params.set("prompt_text", String(config.promptText ?? ""));
  params.set("prompt_lang", String(config.promptLang ?? "zh").trim() || "zh");
  params.set("text_split_method", String(config.textSplitMethod ?? "cut3").trim() || "cut3");
  params.set("media_type", ["wav", "mp3"].includes(config.format) ? config.format : "wav");
  const speedFactor = Number(config.speedFactor);
  if (Number.isFinite(speedFactor) && speedFactor !== 1) params.set("speed_factor", String(speedFactor));
  params.set("streaming_mode", boolParam(config.streamingMode, false));
  params.set("parallel_infer", boolParam(config.parallelInfer, true));
  params.set("split_bucket", "true");
  return params;
}

export async function synthesizeGsv({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const baseUrl = trimTrailingSlash(requireConfigValue(config, "baseUrl", " GPT-SoVITS API 地址"));
  const refAudioPath = requireConfigValue(config, "refAudioPath", " GPT-SoVITS 参考音频路径");
  const format = ["wav", "mp3"].includes(config.format) ? config.format : "wav";
  const gptWeightsPath = String(config.gptWeightsPath ?? "").trim();
  const sovitsWeightsPath = String(config.sovitsWeightsPath ?? "").trim();

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 120),
      label: GSV_LABEL,
    },
    async (doFetch) => {
      const cached = gsvWeightsCache.get(baseUrl) ?? { gpt: "", sovits: "" };
      if (gptWeightsPath && cached.gpt !== gptWeightsPath) {
        const url = `${baseUrl}/set_gpt_weights?${new URLSearchParams({ weights_path: gptWeightsPath })}`;
        const res = await doFetch(url, { method: "GET" });
        await ensureOk(res, `${GSV_LABEL}（设置 GPT 权重）`);
        await res.arrayBuffer().catch(() => null);
        cached.gpt = gptWeightsPath;
        gsvWeightsCache.set(baseUrl, cached);
      }
      if (sovitsWeightsPath && cached.sovits !== sovitsWeightsPath) {
        const url = `${baseUrl}/set_sovits_weights?${new URLSearchParams({ weights_path: sovitsWeightsPath })}`;
        const res = await doFetch(url, { method: "GET" });
        await ensureOk(res, `${GSV_LABEL}（设置 SoVITS 权重）`);
        await res.arrayBuffer().catch(() => null);
        cached.sovits = sovitsWeightsPath;
        gsvWeightsCache.set(baseUrl, cached);
      }

      const query = buildGsvQuery({ ...config, refAudioPath, format }, text);
      const response = await doFetch(`${baseUrl}/tts?${query}`, { method: "GET" });
      await ensureOk(response, GSV_LABEL);
      const { audio, mimeType } = await readAudio(response, {
        label: GSV_LABEL,
        fallbackMime: mimeForFormat(format),
      });
      return { audio, mimeType, format };
    },
  );
}

export function gsviAudioUrl(audioUrl, baseUrl) {
  const raw = String(audioUrl ?? "").trim();
  if (!raw) return "";
  try {
    return new URL(raw, `${trimTrailingSlash(baseUrl)}/`).toString();
  } catch {
    return raw;
  }
}

function detectFormat(audioUrl, mimeType) {
  const mime = String(mimeType ?? "").toLowerCase();
  const url = String(audioUrl ?? "").toLowerCase();
  if (mime.includes("mpeg") || mime.includes("mp3") || url.includes(".mp3")) return "mp3";
  if (mime.includes("ogg") || mime.includes("opus") || url.includes(".ogg") || url.includes(".opus")) return "opus";
  return "wav";
}

export async function synthesizeGsvi({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const baseUrl = trimTrailingSlash(requireConfigValue(config, "baseUrl", " GSVI 服务地址"));
  const character = requireConfigValue(config, "character", " GSVI 角色 / 模型名称");
  const apiKey = String(config.apiKey ?? "").trim();
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const payload = {
    dl_url: baseUrl,
    version: String(config.version ?? "v4").trim() || "v4",
    model_name: character,
    prompt_text_lang: String(config.promptTextLang ?? "中文").trim() || "中文",
    emotion: String(config.emotion ?? "默认").trim() || "默认",
    text,
    text_lang: String(config.textLang ?? "中文").trim() || "中文",
  };

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: GSVI_LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(`${baseUrl}/infer_single`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      await ensureOk(response, GSVI_LABEL);
      const data = await readJson(response, GSVI_LABEL);
      const audioUrl = String(data?.audio_url ?? "").trim();
      const message = String(data?.msg ?? data?.message ?? "").trim();
      if (!audioUrl) {
        throw new AppError(`GSVI TTS 合成失败${message ? `：${message}` : "：未返回 audio_url"}`, {
          status: 502,
          code: "TTS_UPSTREAM_ERROR",
        });
      }
      if (message && message !== "合成成功" && /失败|错误|error|fail/i.test(message)) {
        throw new AppError(`GSVI TTS 合成失败：${message}`, {
          status: 502,
          code: "TTS_UPSTREAM_ERROR",
        });
      }

      const downloadUrl = gsviAudioUrl(audioUrl, baseUrl);
      const audioResponse = await doFetch(downloadUrl, { method: "GET" });
      await ensureOk(audioResponse, `${GSVI_LABEL}（下载音频）`);
      const { audio, mimeType } = await readAudio(audioResponse, {
        label: `${GSVI_LABEL}（下载音频）`,
        fallbackMime: "audio/wav",
      });
      const format = detectFormat(downloadUrl, mimeType);
      return { audio, mimeType: mimeType || mimeForFormat(format), format };
    },
  );
}
