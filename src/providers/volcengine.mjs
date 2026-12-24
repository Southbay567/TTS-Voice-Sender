import { randomUUID } from "node:crypto";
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

const LABEL = "火山引擎 TTS";

export function buildVolcenginePayload(config, text) {
  const format = config.format === "mp3" ? "mp3" : "wav";
  const apiKey = String(config.apiKey ?? "").trim();
  const speedRatio = Number.isFinite(Number(config.speedRatio)) ? Number(config.speedRatio) : 1;
  const loudnessRatio = Number.isFinite(Number(config.loudnessRatio)) ? Number(config.loudnessRatio) : 1;
  const audio = {
    voice_type: String(config.voiceType ?? "").trim(),
    encoding: format,
    speed_ratio: speedRatio,
  };
  if (loudnessRatio !== 1) audio.loudness_ratio = loudnessRatio;
  return {
    app: {
      appid: String(config.appId ?? "").trim(),
      token: apiKey,
      cluster: String(config.cluster ?? "volcano_tts").trim() || "volcano_tts",
    },
    user: { uid: randomUUID() },
    audio,
    request: {
      reqid: randomUUID(),
      text,
      text_type: "plain",
      operation: "query",
      with_frontend: 1,
      frontend_type: "unitTson",
    },
  };
}

export async function synthesizeVolcengine({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " 火山引擎 Access Token");
  const appId = requireConfigValue(config, "appId", " 火山引擎 AppID");
  const cluster = requireConfigValue(config, "cluster", " 火山引擎 Cluster");
  const voiceType = requireConfigValue(config, "voiceType", " 火山引擎音色类型");
  const baseUrl = trimTrailingSlash(config.baseUrl) || "https://openspeech.bytedance.com/api/v1/tts";
  const payload = buildVolcenginePayload({ ...config, apiKey, appId, cluster, voiceType }, text);
  const format = payload.audio.encoding;

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer; ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });
      await ensureOk(response, LABEL);
      const data = await readJson(response, LABEL);
      const code = Number(data?.code ?? 3000);
      if (code !== 3000 || !data?.data) {
        const message = data?.message || data?.msg || "未返回音频数据";
        throw new AppError(`${LABEL} 请求失败（${Number.isFinite(code) ? code : "未知"}）：${message}`, {
          status: 502,
          code: "TTS_UPSTREAM_ERROR",
        });
      }
      const audio = decodeBase64(data.data, LABEL);
      return { audio, mimeType: mimeForFormat(format), format };
    },
  );
}
