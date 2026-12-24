import { AppError } from "../errors.mjs";
import {
  ensureOk,
  mimeForFormat,
  readJson,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const LABEL = "MiniMax TTS";

export function minimaxUrl(config) {
  const base = trimTrailingSlash(config.baseUrl) || "https://api.minimax.chat/v1/t2a_v2";
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new AppError("MiniMax API 地址不是有效的 URL", { status: 400, code: "TTS_CONFIG_INCOMPLETE" });
  }
  const groupId = String(config.groupId ?? "").trim();
  if (groupId) url.searchParams.set("GroupId", groupId);
  return url.toString();
}

export function buildMiniMaxPayload(config, text) {
  const format = config.format === "mp3" ? "mp3" : "wav";
  const voiceSetting = {
    voice_id: String(config.voiceId ?? "").trim(),
    speed: Number.isFinite(Number(config.speed)) ? Number(config.speed) : 1,
    vol: Number.isFinite(Number(config.vol)) ? Number(config.vol) : 1,
    pitch: Number.isFinite(Number(config.pitch)) ? Number(config.pitch) : 0,
  };
  const emotion = String(config.emotion ?? "auto").trim();
  if (emotion && emotion !== "auto") voiceSetting.emotion = emotion;
  return {
    model: config.model,
    text,
    stream: false,
    language_boost: String(config.languageBoost ?? "auto").trim() || "auto",
    voice_setting: voiceSetting,
    audio_setting: { sample_rate: 32000, bitrate: 128000, format },
  };
}

export async function synthesizeMiniMax({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " MiniMax API Key");
  const groupId = requireConfigValue(config, "groupId", " MiniMax Group ID");
  const model = requireConfigValue(config, "model", " MiniMax 模型");
  const voiceId = requireConfigValue(config, "voiceId", " MiniMax 音色 ID");
  const payload = buildMiniMaxPayload({ ...config, model, voiceId }, text);
  const format = payload.audio_setting.format;

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(minimaxUrl({ ...config, groupId }), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });
      await ensureOk(response, LABEL);
      const data = await readJson(response, LABEL);
      const baseResp = data?.base_resp ?? {};
      const statusCode = Number(baseResp.status_code ?? 0);
      if (statusCode !== 0) {
        throw new AppError(
          `${LABEL} 请求失败（${statusCode}）${baseResp.status_msg ? `：${baseResp.status_msg}` : ""}`,
          { status: 502, code: "TTS_UPSTREAM_ERROR" },
        );
      }
      const hex = String(data?.data?.audio ?? "").trim();
      if (!hex) {
        throw new AppError(`${LABEL} 未返回音频数据，请检查 GroupId 与音色配置`, {
          status: 502,
          code: "TTS_EMPTY_AUDIO",
        });
      }
      if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) {
        throw new AppError(`${LABEL} 返回的音频数据格式无效`, {
          status: 502,
          code: "TTS_INVALID_AUDIO",
        });
      }
      const audio = Buffer.from(hex, "hex");
      if (!audio.length) {
        throw new AppError(`${LABEL} 返回了空音频`, { status: 502, code: "TTS_EMPTY_AUDIO" });
      }
      return { audio, mimeType: mimeForFormat(format), format };
    },
  );
}
