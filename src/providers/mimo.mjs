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

export function mimoEndpoint(baseUrl) {
  const base = trimTrailingSlash(baseUrl) || "https://api.xiaomimimo.com/v1";
  return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
}

export function buildMiMoPayload(config, text) {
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
  if (!/voicedesign/i.test(String(config.model ?? "")) && config.voice) {
    audio.voice = String(config.voice).trim();
  }
  return { model: config.model, messages, audio };
}

export async function synthesizeMiMo({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " MiMo API Key");
  const baseUrl = requireConfigValue(config, "baseUrl", " MiMo API Base URL");
  const model = requireConfigValue(config, "model", " MiMo 模型");
  const payload = buildMiMoPayload({ ...config, model }, text);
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
