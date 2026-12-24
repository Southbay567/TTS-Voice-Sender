import { AppError } from "../errors.mjs";
import {
  decodeBase64,
  ensureOk,
  isMp3,
  isOgg,
  isRiffWave,
  mimeForFormat,
  readAudio,
  readJson,
  requireConfigValue,
  timeoutMsFrom,
  withHttp,
} from "./common.mjs";

const LABEL = "自定义 TTS";
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const PLACEHOLDER_PATTERN = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g;
const PLACEHOLDER_NAMES = new Set(["text", "model", "voice", "format", "speed", "apiKey"]);
const PLACEHOLDER_HINT = "{{text}}、{{model}}、{{voice}}、{{format}}、{{speed}}、{{apiKey}}";
const BASE64_PATTERN = /^[A-Za-z0-9+/_-]+={0,2}$/;

function jsonStringContent(value) {
  return JSON.stringify(String(value ?? "")).slice(1, -1);
}

// 把请求体模板里的占位符替换为实际值：
// 字符串类占位符替换为 JSON 字符串内部内容（已转义），数值类 {{speed}} 替换为数字字面量。
export function renderCustomBodyTemplate(template, variables = {}) {
  const source = String(template ?? "");
  const unknown = new Set();
  const rendered = source.replace(PLACEHOLDER_PATTERN, (_match, name) => {
    if (!PLACEHOLDER_NAMES.has(name)) {
      unknown.add(name);
      return "";
    }
    if (name === "speed") {
      const speed = Number(variables.speed);
      return Number.isFinite(speed) ? String(speed) : "1";
    }
    return jsonStringContent(variables[name]);
  });
  if (unknown.size > 0) {
    const names = [...unknown].map((name) => `{{${name}}}`).join("、");
    throw new AppError(`${LABEL} 请求体模板包含未知占位符：${names}。可用占位符：${PLACEHOLDER_HINT}`, {
      status: 400,
      code: "TTS_TEMPLATE_INVALID",
    });
  }
  return rendered;
}

export function parseCustomBodyTemplate(template, variables = {}) {
  const rendered = renderCustomBodyTemplate(template, variables);
  let parsed;
  try {
    parsed = JSON.parse(rendered);
  } catch (error) {
    throw new AppError(
      `${LABEL} 请求体模板不是有效的 JSON。字符串占位符请保留双引号（例如 "text": "{{text}}"），数值占位符 {{speed}} 可不加引号；并检查逗号与括号是否完整。`,
      { status: 400, code: "TTS_TEMPLATE_INVALID", cause: error },
    );
  }
  if (parsed === null || typeof parsed !== "object") {
    throw new AppError(`${LABEL} 请求体模板必须是 JSON 对象或数组`, {
      status: 400,
      code: "TTS_TEMPLATE_INVALID",
    });
  }
  return parsed;
}

export function parseCustomHeaders(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return {};
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new AppError(`${LABEL} 附加请求头不是有效的 JSON，格式示例：{"X-Custom-Header": "value"}`, {
      status: 400,
      code: "TTS_HEADERS_INVALID",
      cause: error,
    });
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppError(`${LABEL} 附加请求头必须是 JSON 对象，格式示例：{"X-Custom-Header": "value"}`, {
      status: 400,
      code: "TTS_HEADERS_INVALID",
    });
  }
  const headers = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (!HEADER_NAME_PATTERN.test(name)) {
      throw new AppError(`${LABEL} 附加请求头名称无效：${name}`, {
        status: 400,
        code: "TTS_HEADERS_INVALID",
      });
    }
    if (value === null || typeof value === "object") {
      throw new AppError(`${LABEL} 附加请求头 ${name} 的值必须是字符串、数字或布尔值`, {
        status: 400,
        code: "TTS_HEADERS_INVALID",
      });
    }
    const headerValue = String(value).trim();
    if (/[\r\n]/.test(headerValue)) {
      throw new AppError(`${LABEL} 附加请求头 ${name} 的值不能包含换行`, {
        status: 400,
        code: "TTS_HEADERS_INVALID",
      });
    }
    headers[name] = headerValue;
  }
  return headers;
}

// 按字段路径（如 data.audio、data.url、data[0].url、$.data.audio）读取 JSON 中的值。
export function readJsonPath(source, rawPath) {
  const text = String(rawPath ?? "").trim();
  if (!text) return { found: false, value: undefined };
  const normalized = text
    .replace(/^\$\.?/, "")
    .replace(/\[\s*["']([^"']+)["']\s*\]/g, ".$1")
    .replace(/\[\s*(\d+)\s*\]/g, ".$1");
  const segments = normalized
    .split(".")
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (segments.length === 0) return { found: false, value: undefined };
  let current = source;
  for (const segment of segments) {
    if (current === null || current === undefined) return { found: false, value: undefined };
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        return { found: false, value: undefined };
      }
      current = current[index];
      continue;
    }
    if (typeof current !== "object" || !Object.hasOwn(current, segment)) {
      return { found: false, value: undefined };
    }
    current = current[segment];
  }
  return { found: true, value: current };
}

export function sniffCustomAudioFormat(audio) {
  if (isRiffWave(audio)) return "wav";
  if (isMp3(audio)) return "mp3";
  if (isOgg(audio)) return "opus";
  return "";
}

function formatFromMime(mimeType) {
  const mime = String(mimeType ?? "").toLowerCase();
  if (mime.includes("wav") || mime.includes("wave")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("ogg") || mime.includes("opus")) return "opus";
  return "";
}

function normalizeAudioResult(audio, mimeType, fallbackFormat) {
  const sniffed = sniffCustomAudioFormat(audio);
  const cleanMime = String(mimeType ?? "").split(";")[0].trim().toLowerCase();
  const format = sniffed || formatFromMime(cleanMime) || fallbackFormat;
  return {
    audio,
    mimeType: cleanMime && cleanMime !== "application/octet-stream" ? cleanMime : mimeForFormat(format),
    format,
  };
}

function jsonMessageHint(data) {
  const candidates = [
    data?.error?.message,
    data?.message,
    data?.msg,
    data?.error,
    data?.detail?.message,
    data?.detail,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim().slice(0, 200);
    if (candidate && typeof candidate === "object") {
      const text = JSON.stringify(candidate);
      if (text && text !== "{}") return text.slice(0, 200);
    }
  }
  return "";
}

function decodeBase64Audio(cleaned) {
  return decodeBase64(cleaned.replace(/-/g, "+").replace(/_/g, "/"), LABEL);
}

function decodeDataUrlAudio(value, fallbackFormat) {
  const match = /^data:([^,]*),(.*)$/is.exec(value);
  if (!match) return null;
  const meta = String(match[1] ?? "");
  const mimeType = meta.split(";")[0].trim().toLowerCase();
  const isBase64 = /(?:^|;)base64(?:;|$)/i.test(meta);
  let audio;
  if (isBase64) {
    const cleaned = String(match[2] ?? "").replace(/\s+/g, "");
    if (!cleaned || !BASE64_PATTERN.test(cleaned)) {
      throw new AppError(`${LABEL} 返回的 data URL 音频不是有效的 Base64 数据`, {
        status: 502,
        code: "TTS_INVALID_AUDIO",
      });
    }
    audio = decodeBase64Audio(cleaned);
  } else {
    let decoded;
    try {
      decoded = decodeURIComponent(String(match[2] ?? ""));
    } catch (error) {
      throw new AppError(`${LABEL} 返回的 data URL 音频无法解码`, {
        status: 502,
        code: "TTS_INVALID_AUDIO",
        cause: error,
      });
    }
    audio = Buffer.from(decoded, "utf8");
    if (!audio.length) {
      throw new AppError(`${LABEL} 返回了空音频`, { status: 502, code: "TTS_EMPTY_AUDIO" });
    }
  }
  return normalizeAudioResult(audio, mimeType, fallbackFormat);
}

function resolveAudioUrl(value, endpointUrl) {
  const raw = String(value ?? "").trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) {
    try {
      return new URL(raw, endpointUrl).toString();
    } catch {
      return "";
    }
  }
  return "";
}

// 保存配置时校验模板 / 请求头 / 鉴权头，避免保存后合成时才发现配置错误。
export function validateCustomProviderConfig(config) {
  try {
    const template = String(config?.bodyTemplate ?? "").trim();
    if (template) {
      parseCustomBodyTemplate(template, {
        text: "你好，这是一次连接测试。",
        model: config?.model ?? "",
        voice: config?.voice ?? "",
        format: config?.format ?? "wav",
        speed: config?.speed ?? 1,
        apiKey: config?.apiKey ?? "",
      });
    }
    parseCustomHeaders(config?.headersJson);
    const authHeader = String(config?.authHeader ?? "").trim();
    if (authHeader && (!HEADER_NAME_PATTERN.test(authHeader) || /[\r\n]/.test(authHeader))) {
      throw new AppError(`${LABEL} 鉴权请求头名称无效：${authHeader}`, {
        status: 400,
        code: "TTS_CONFIG_INVALID",
      });
    }
    const authPrefix = String(config?.authPrefix ?? "");
    if (/[\r\n]/.test(authPrefix)) {
      throw new AppError(`${LABEL} API Key 前缀不能包含换行`, {
        status: 400,
        code: "TTS_CONFIG_INVALID",
      });
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw new AppError(error.message, { status: 400, code: "INVALID_CONFIG", cause: error });
    }
    throw error;
  }
  return config;
}

export async function synthesizeCustom({ config, text, fetchImpl, timeoutMs, proxyAgentFactory }) {
  const endpointUrl = requireConfigValue(config, "baseUrl", "自定义 TTS 的请求地址");
  const template = requireConfigValue(config, "bodyTemplate", "自定义 TTS 的请求体模板");
  const format = ["wav", "mp3", "opus"].includes(config.format) ? config.format : "wav";
  const apiKey = String(config.apiKey ?? "").trim();
  const speed = Number.isFinite(Number(config.speed)) ? Number(config.speed) : 1;
  const payload = parseCustomBodyTemplate(template, {
    text,
    model: config.model ?? "",
    voice: config.voice ?? "",
    format,
    speed,
    apiKey,
  });
  const extraHeaders = parseCustomHeaders(config.headersJson);
  const requestHeaders = {
    "Content-Type": "application/json",
    Accept: "audio/*, application/json, */*;q=0.8",
    ...extraHeaders,
  };
  if (apiKey) {
    const headerName = String(config.authHeader ?? "").trim() || "Authorization";
    if (!HEADER_NAME_PATTERN.test(headerName) || /[\r\n]/.test(headerName)) {
      throw new AppError(`${LABEL} 鉴权请求头名称无效：${headerName}`, {
        status: 400,
        code: "TTS_CONFIG_INVALID",
      });
    }
    const prefix = String(config.authPrefix ?? "").trim();
    const headerValue = prefix ? `${prefix} ${apiKey}` : apiKey;
    if (/[\r\n]/.test(headerValue)) {
      throw new AppError(`${LABEL} API Key 或前缀不能包含换行`, {
        status: 400,
        code: "TTS_CONFIG_INVALID",
      });
    }
    requestHeaders[headerName] = headerValue;
  }

  return withHttp(
    {
      proxyUrl: config.proxyUrl,
      fetchImpl,
      proxyAgentFactory,
      timeoutMs: timeoutMs ?? timeoutMsFrom(config, 60),
      label: LABEL,
    },
    async (doFetch) => {
      const response = await doFetch(endpointUrl, {
        method: "POST",
        headers: requestHeaders,
        body: JSON.stringify(payload),
      });
      await ensureOk(response, LABEL);

      const responseMime = String(response.headers.get("content-type") ?? "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (!responseMime.includes("json")) {
        const { audio, mimeType } = await readAudio(response, {
          label: LABEL,
          fallbackMime: mimeForFormat(format),
        });
        return normalizeAudioResult(audio, mimeType, format);
      }

      const data = await readJson(response, LABEL);
      const hint = jsonMessageHint(data);
      const path = String(config.audioPath ?? "").trim();
      if (!path) {
        throw new AppError(
          `${LABEL} 返回了 JSON 而不是音频${hint ? `（${hint}）` : ""}。请在「高级设置」中填写响应音频字段，例如 data.audio 或 data.url`,
          { status: 502, code: "TTS_INVALID_AUDIO" },
        );
      }
      const { found, value } = readJsonPath(data, path);
      if (!found) {
        throw new AppError(
          `${LABEL} 返回的 JSON 中找不到音频字段「${path}」${hint ? `：${hint}` : ""}`,
          { status: 502, code: "TTS_INVALID_AUDIO" },
        );
      }
      if (typeof value !== "string" || !value.trim()) {
        throw new AppError(`${LABEL} 的响应字段「${path}」不是有效的音频数据（应为 Base64 或音频 URL 字符串）`, {
          status: 502,
          code: "TTS_INVALID_AUDIO",
        });
      }

      const raw = value.trim();
      if (/^data:/i.test(raw)) {
        const decoded = decodeDataUrlAudio(raw, format);
        if (decoded) return decoded;
      }
      const downloadUrl = resolveAudioUrl(raw, endpointUrl);
      if (downloadUrl) {
        const download = await doFetch(downloadUrl, {
          method: "GET",
          headers: { Accept: "audio/*, */*;q=0.8" },
        });
        await ensureOk(download, LABEL);
        const { audio, mimeType } = await readAudio(download, {
          label: LABEL,
          fallbackMime: mimeForFormat(format),
        });
        return normalizeAudioResult(audio, mimeType, format);
      }

      const cleaned = raw.replace(/\s+/g, "");
      if (!BASE64_PATTERN.test(cleaned)) {
        throw new AppError(`${LABEL} 的响应字段「${path}」既不是音频 URL，也不是有效的 Base64 数据`, {
          status: 502,
          code: "TTS_INVALID_AUDIO",
        });
      }
      const audio = decodeBase64Audio(cleaned);
      return normalizeAudioResult(audio, "", format);
    },
  );
}
