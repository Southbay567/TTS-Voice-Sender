import {
  ensureOk,
  mimeForFormat,
  readAudio,
  requireConfigValue,
  timeoutMsFrom,
  trimTrailingSlash,
  withHttp,
} from "./common.mjs";

const LABEL = "Azure TTS";

function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&apos;";
    }
  });
}

export function azureOutputFormat(format) {
  if (format === "mp3") return "audio-24khz-48kbitrate-mono-mp3";
  if (format === "opus") return "ogg-24khz-16bit-mono-opus";
  return "riff-24khz-16bit-mono-pcm";
}

export function buildAzureSsml({ voice, style, role, rate, volume, text }) {
  const locale = /\b[a-z]{2,}-[A-Z]{2}\b/.exec(String(voice))?.[0] ?? "zh-CN";
  const rateAttr = String(rate ?? "").trim();
  const volumeAttr = String(volume ?? "").trim();
  const prosodyAttrs = [
    rateAttr ? `rate="${escapeXml(rateAttr)}"` : "",
    volumeAttr ? `volume="${escapeXml(volumeAttr)}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const inner = prosodyAttrs ? `<prosody ${prosodyAttrs}>${escapeXml(text)}</prosody>` : escapeXml(text);
  const styleAttr = String(style ?? "").trim();
  const roleAttr = String(role ?? "").trim();
  const expressAttrs = [
    styleAttr ? `style="${escapeXml(styleAttr)}"` : "",
    roleAttr ? `role="${escapeXml(roleAttr)}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const body = expressAttrs ? `<mstts:express-as ${expressAttrs}>${inner}</mstts:express-as>` : inner;
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" xml:lang="${locale}">` +
    `<voice name="${escapeXml(voice)}">${body}</voice></speak>`
  );
}

export function azureEndpoint(config) {
  const base = String(config.baseUrl ?? "").trim();
  if (base) return base;
  const region = requireConfigValue(config, "region", " Azure 区域").toLowerCase();
  return `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
}

export async function synthesizeAzure({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const apiKey = requireConfigValue(config, "apiKey", " Azure 订阅密钥");
  const voice = requireConfigValue(config, "voice", " Azure 音色");
  const region = requireConfigValue(config, "region", " Azure 区域");
  const format = ["wav", "mp3", "opus"].includes(config.format) ? config.format : "wav";
  const ssml = buildAzureSsml({
    voice,
    style: config.style,
    role: config.role,
    rate: config.rate,
    volume: config.volume,
    text,
  });

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const endpoint =
        String(config.baseUrl ?? "").trim() ||
        `https://${region.toLowerCase()}.tts.speech.microsoft.com/cognitiveservices/v1`;
      const response = await doFetch(trimTrailingSlash(endpoint), {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": apiKey,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": azureOutputFormat(format),
          "User-Agent": "tts-voice-sender",
        },
        body: ssml,
      });
      await ensureOk(response, LABEL);
      const { audio, mimeType } = await readAudio(response, {
        label: LABEL,
        fallbackMime: mimeForFormat(format),
      });
      return { audio, mimeType: mimeType || mimeForFormat(format), format };
    },
  );
}
