import { ProxyAgent } from "undici";
import { AppError } from "../errors.mjs";
import { isSocksProxyUrl, socksFetch } from "../socks.mjs";

export function trimTrailingSlash(value) {
  return String(value ?? "").replace(/\/+$/, "");
}

export function extractUpstreamMessage(rawBody) {
  const raw = String(rawBody ?? "").trim();
  if (!raw) return "";
  try {
    const data = JSON.parse(raw);
    const candidates = [
      data?.error?.message,
      data?.message,
      data?.msg,
      data?.error,
      data?.base_resp?.status_msg,
      data?.detail?.message,
      data?.detail,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim().slice(0, 300);
      if (candidate && typeof candidate === "object") {
        const text = JSON.stringify(candidate);
        if (text && text !== "{}") return text.slice(0, 300);
      }
    }
  } catch {
    // 非 JSON 响应，回退为纯文本。
  }
  return raw.slice(0, 300);
}

export function httpError(label, status, rawBody) {
  const upstream = extractUpstreamMessage(rawBody);
  if (status === 401 || status === 403) {
    return new AppError(`${label} 鉴权失败（${status}），请检查 API Key / Token 或权限`, {
      status: 502,
      code: "TTS_UNAUTHORIZED",
    });
  }
  if (status === 402) {
    return new AppError(`${label} 账户余额不足（402）`, {
      status: 502,
      code: "TTS_PAYMENT_REQUIRED",
    });
  }
  if (status === 429) {
    return new AppError(`${label} 请求过于频繁（429），请稍后再试`, {
      status: 502,
      code: "TTS_RATE_LIMITED",
    });
  }
  if (status === 400 || status === 404 || status === 422) {
    return new AppError(`${label} 拒绝了本次请求（${status}）${upstream ? `：${upstream}` : ""}`, {
      status: 502,
      code: "TTS_BAD_REQUEST",
    });
  }
  return new AppError(`${label} 服务异常（${status}）${upstream ? `：${upstream}` : ""}`, {
    status: 502,
    code: "TTS_UPSTREAM_ERROR",
  });
}

export function isTimeoutError(error) {
  return (
    error?.name === "TimeoutError" ||
    error?.name === "AbortError" ||
    error?.code === "UND_ERR_CONNECT_TIMEOUT" ||
    error?.code === "UND_ERR_HEADERS_TIMEOUT" ||
    error?.code === "UND_ERR_BODY_TIMEOUT"
  );
}

export async function withHttp(
  {
    proxyUrl = "",
    fetchImpl = globalThis.fetch,
    proxyAgentFactory = (url) => new ProxyAgent(url),
    timeoutMs = 60_000,
    label = "语音服务",
  } = {},
  fn,
) {
  if (typeof fetchImpl !== "function") {
    throw new AppError("当前运行环境不支持 fetch", { status: 500, code: "FETCH_UNAVAILABLE" });
  }
  const proxy = String(proxyUrl ?? "").trim();
  const isSocks = Boolean(proxy) && isSocksProxyUrl(proxy);
  let proxyAgent = null;
  if (proxy && !isSocks) {
    if (typeof proxyAgentFactory !== "function") {
      throw new AppError(`当前运行环境不支持 ${label} 代理`, {
        status: 500,
        code: "TTS_PROXY_UNAVAILABLE",
      });
    }
    try {
      proxyAgent = proxyAgentFactory(proxy);
    } catch (error) {
      throw new AppError(`${label} 代理地址无效或无法初始化`, {
        status: 400,
        code: "TTS_PROXY_INVALID",
        cause: error,
      });
    }
  }

  const doFetch = async (url, init = {}) => {
    const options = { ...init };
    if (!options.signal) options.signal = AbortSignal.timeout(Math.max(1000, Number(timeoutMs) || 60_000));
    if (proxyAgent) options.dispatcher = proxyAgent;
    try {
      if (isSocks) {
        return await socksFetch(proxy, url, {
          ...options,
          timeoutMs: Math.max(1000, Number(timeoutMs) || 60_000),
        });
      }
      return await fetchImpl(url, options);
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (isTimeoutError(error)) {
        throw new AppError(`${label} 请求超时，请检查网络或代理后重试`, {
          status: 504,
          code: "TTS_TIMEOUT",
          cause: error,
        });
      }
      throw new AppError(`无法连接 ${label}，请检查网络、代理或 API 地址`, {
        status: 502,
        code: "TTS_UNREACHABLE",
        cause: error,
      });
    }
  };

  try {
    return await fn(doFetch);
  } finally {
    if (proxyAgent) {
      try {
        await proxyAgent.close?.();
      } catch {
        try {
          proxyAgent.destroy?.();
        } catch {
          // 忽略代理连接关闭错误。
        }
      }
    }
  }
}

export async function ensureOk(response, label) {
  if (response.ok) return response;
  const rawBody = await response.text().catch(() => "");
  throw httpError(label, response.status, rawBody);
}

export async function readAudio(response, { label, fallbackMime = "application/octet-stream" }) {
  const contentType = String(response.headers.get("content-type") ?? "");
  const mimeType = contentType.split(";")[0].trim().toLowerCase() || fallbackMime;
  let audio;
  try {
    audio = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw new AppError(`读取 ${label} 返回的音频失败`, {
      status: 502,
      code: "TTS_AUDIO_READ_FAILED",
      cause: error,
    });
  }
  if (audio.length === 0) {
    throw new AppError(`${label} 返回了空音频`, { status: 502, code: "TTS_EMPTY_AUDIO" });
  }
  if (mimeType.includes("json") || mimeType.includes("html") || mimeType.startsWith("text/")) {
    const upstream = extractUpstreamMessage(audio.toString("utf8"));
    throw new AppError(`${label} 未返回音频${upstream ? `：${upstream}` : ""}`, {
      status: 502,
      code: "TTS_INVALID_AUDIO",
    });
  }
  return { audio, mimeType };
}

export async function readJson(response, label) {
  const raw = await response.text().catch(() => "");
  if (!raw.trim()) {
    throw new AppError(`${label} 返回了空响应`, { status: 502, code: "TTS_EMPTY_RESPONSE" });
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError(`${label} 返回了无法解析的响应：${raw.slice(0, 200)}`, {
      status: 502,
      code: "TTS_INVALID_RESPONSE",
    });
  }
}

export function mimeForFormat(format) {
  if (format === "wav") return "audio/wav";
  if (format === "mp3") return "audio/mpeg";
  if (format === "opus" || format === "ogg") return "audio/ogg";
  return "application/octet-stream";
}

export function timeoutMsFrom(config, fallbackSec = 60) {
  const seconds = Number(config?.timeoutSec);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : fallbackSec) * 1000;
}

export function decodeBase64(value, label) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    throw new AppError(`${label} 返回了空的音频数据`, { status: 502, code: "TTS_EMPTY_AUDIO" });
  }
  let audio;
  try {
    audio = Buffer.from(raw, "base64");
  } catch {
    audio = Buffer.alloc(0);
  }
  if (!audio.length) {
    throw new AppError(`${label} 返回的音频数据不是有效的 Base64`, {
      status: 502,
      code: "TTS_INVALID_AUDIO",
    });
  }
  return audio;
}

export function requireConfigValue(config, key, label) {
  const value = String(config?.[key] ?? "").trim();
  if (!value) {
    throw new AppError(`请先填写${label}`, { status: 400, code: "TTS_CONFIG_INCOMPLETE" });
  }
  return value;
}

export function isRiffWave(audio) {
  return (
    Buffer.isBuffer(audio) &&
    audio.length >= 12 &&
    audio.toString("ascii", 0, 4) === "RIFF" &&
    audio.toString("ascii", 8, 12) === "WAVE"
  );
}

export function isMp3(audio) {
  if (!Buffer.isBuffer(audio) || audio.length < 3) return false;
  if (audio.toString("ascii", 0, 3) === "ID3") return true;
  return audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0;
}

export function isOgg(audio) {
  return Buffer.isBuffer(audio) && audio.length >= 4 && audio.toString("ascii", 0, 4) === "OggS";
}
