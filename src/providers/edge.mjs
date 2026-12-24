import { randomUUID } from "node:crypto";
import { HttpsProxyAgent } from "https-proxy-agent";
import { WebSocket } from "ws";
import { AppError } from "../errors.mjs";
import { isSocksProxyUrl } from "../socks.mjs";
import { requireConfigValue, timeoutMsFrom } from "./common.mjs";

const LABEL = "Edge TTS";
const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const WSS_URL = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const SEC_MS_GEC_VERSION = "2-143.0.3650.96";
const EDGE_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
const EDGE_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
};
const AUDIO_DELIM = "Path:audio\r\n";

// 以下 Sec-MS-GEC v2 计算方式参考 MsEdgeTTS（MIT License，https://github.com/Migushthe2nd/MsEdgeTTS）。
const EDGE_COPYRIGHT = "Copyright (C) Microsoft Corporation. All rights reserved.";
const SWAP_FIRST_WORD = { swappedWord: 0xef0569fb, swappedSum: 0x76f50f34, swappedProduct: 0xc3efea97 };
const SWAP_SECOND_WORD = { swappedWord: 0xc31713db, swappedSum: 0x1881ce3c, swappedProduct: 0x35bd1ec9 };
const MIX_FIRST_WORD = [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83];
const MIX_SECOND_WORD = [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69];

function swapHalves(value) {
  return ((value << 16) | (value >>> 16)) >>> 0;
}

function swapTerm(word, key, multipliers) {
  const sum = Math.imul(word, key) + Math.imul(swapHalves(word), multipliers.swappedWord);
  const product = Math.imul(swapHalves(sum), multipliers.swappedSum) >>> 0;
  return (Math.imul(swapHalves(product), multipliers.swappedProduct) + product) >>> 0;
}

function swapAndMultiply(value, multipliers) {
  let result = value;
  for (const multiplier of multipliers) {
    result = Math.imul(swapHalves(result), multiplier) >>> 0;
  }
  return result;
}

function toUpperHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function cs64(message, digest) {
  const digestView = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const firstKey = (digestView.getUint32(0, true) | 1) >>> 0;
  const secondKey = (digestView.getUint32(4, true) | 1) >>> 0;
  const padded = new Uint8Array(Math.ceil(message.length / 8) * 8);
  padded.set(message);
  const words = new DataView(padded.buffer);
  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;
  for (let offset = 0; offset < padded.length; offset += 8) {
    const firstWord = words.getUint32(offset, true);
    const secondWord = words.getUint32(offset + 4, true);
    const firstSwap = swapTerm(firstWord, firstKey, SWAP_FIRST_WORD);
    lastSwap = swapTerm(secondWord, secondKey, SWAP_SECOND_WORD);
    swapSum = (swapSum + firstSwap + lastSwap) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + firstWord, firstKey), MIX_FIRST_WORD);
    mixSum = (mixSum + mix) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + secondWord, secondKey), MIX_SECOND_WORD);
    mixSum = (mixSum + mix) >>> 0;
  }
  const checksum = new Uint8Array(8);
  const checksumView = new DataView(checksum.buffer);
  checksumView.setUint32(0, lastSwap ^ mix, true);
  checksumView.setUint32(4, swapSum ^ mixSum, true);
  return checksum;
}

export async function hashSecMsGecV2(ticksAndToken) {
  const message = new TextEncoder().encode(EDGE_COPYRIGHT + ticksAndToken);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", message));
  return `${toUpperHex(cs64(message, digest))}-${toUpperHex(digest)}`;
}

export async function buildEdgeSynthUrl({ clockOffsetMs = 0, now = Date.now(), connectionId } = {}) {
  const ticks = Math.floor((now + clockOffsetMs) / 1000) + 11644473600;
  const rounded = ticks - (ticks % 300);
  const windowsTicks = rounded * 10000000;
  const secMsGec = await hashSecMsGecV2(`${windowsTicks}${TRUSTED_CLIENT_TOKEN}`);
  const id = connectionId ?? randomUUID().replaceAll("-", "");
  return `${WSS_URL}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${id}`;
}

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

export function buildEdgeSsml({ voice, text, rate = "+0%", volume = "+0%", pitch = "+0Hz" }) {
  const locale = /\b[a-z]{2,}-[A-Z]{2}\b/.exec(String(voice))?.[0] ?? "zh-CN";
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${locale}">` +
    `<voice name="${escapeXml(voice)}"><prosody pitch="${escapeXml(pitch)}" rate="${escapeXml(rate)}" volume="${escapeXml(volume)}">` +
    `${escapeXml(text)}</prosody></voice></speak>`
  );
}

function buildSpeechConfigMessage() {
  const config = {
    context: {
      synthesis: {
        audio: {
          metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
          outputFormat: EDGE_OUTPUT_FORMAT,
        },
      },
    },
  };
  return (
    "X-Timestamp:" + new Date().toString() +
    "\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
    JSON.stringify(config)
  );
}

function buildSsmlMessage(ssml, requestId) {
  return (
    `X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\n` +
    `X-Timestamp:${new Date().toISOString()}\r\nPath:ssml\r\n\r\n${ssml}`
  );
}

async function synthesizeOnce({ voice, text, rate, volume, pitch, agent, timeoutMs, clockOffsetMs, WebSocketImpl, signal }) {
  const url = await buildEdgeSynthUrl({ clockOffsetMs });
  const connectionTimeoutMs = Math.max(1000, Math.min(timeoutMs, 15000));
  const requestId = randomUUID().replaceAll("-", "");

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AppError("Edge TTS 合成已取消", { status: 499, code: "TTS_ABORTED" }));
      return;
    }
    let ws;
    try {
      ws = new WebSocketImpl(url, {
        headers: EDGE_HEADERS,
        agent,
        handshakeTimeout: connectionTimeoutMs,
      });
    } catch (error) {
      reject(error);
      return;
    }

    const audioChunks = [];
    let settled = false;
    const finish = (error, audio) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      try {
        ws.close();
      } catch {
        // 忽略关闭连接错误。
      }
      if (error) reject(error);
      else resolve(audio);
    };
    const onAbort = () => finish(new AppError("Edge TTS 合成已取消", { status: 499, code: "TTS_ABORTED" }));
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      finish(new Error(`Edge TTS 合成超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`));
    }, timeoutMs);

    ws.once("unexpected-response", (request, response) => {
      const error = new Error(`Unexpected server response: ${response.statusCode}`);
      error.statusCode = response.statusCode;
      error.serverDate = response.headers?.date;
      try {
        request.destroy();
        response.destroy();
      } catch {
        // 忽略销毁失败。
      }
      finish(error);
    });
    ws.on("open", () => {
      try {
        ws.send(buildSpeechConfigMessage(), { compress: true });
        ws.send(buildSsmlMessage(buildEdgeSsml({ voice, text, rate, volume, pitch }), requestId), { compress: true });
      } catch (error) {
        finish(error);
      }
    });
    ws.on("message", (data, isBinary) => {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
      if (isBinary) {
        const index = buffer.indexOf(AUDIO_DELIM);
        if (index >= 0) {
          const chunk = buffer.subarray(index + AUDIO_DELIM.length);
          if (chunk.length > 0) audioChunks.push(chunk);
        }
        return;
      }
      const message = buffer.toString("utf8");
      if (message.includes("Path:turn.end")) {
        finish(null, Buffer.concat(audioChunks));
      } else if (message.includes("Path:error")) {
        finish(new Error(message.slice(0, 200)));
      }
    });
    ws.on("error", (error) => finish(error));
    ws.on("close", () => {
      if (!settled) finish(new Error("Edge TTS 连接在合成完成前关闭"));
    });
  });
}

export async function synthesizeEdge({
  config,
  text,
  timeoutMs,
  WebSocketImpl = WebSocket,
  agentFactory = (url) => new HttpsProxyAgent(url),
  clockOffsetMs = 0,
  signal,
}) {
  const voice = requireConfigValue(config, "voice", " Edge TTS 音色");
  const limitMs = timeoutMs ?? timeoutMsFrom(config, 60);
  const proxyUrl = String(config.proxyUrl ?? "").trim();
  let agent;
  if (proxyUrl) {
    if (isSocksProxyUrl(proxyUrl)) {
      throw new AppError("Edge TTS 使用 WebSocket 连接，暂不支持 SOCKS 代理，请改用 HTTP / HTTPS 代理或留空直连", {
        status: 400,
        code: "TTS_PROXY_UNAVAILABLE",
      });
    }
    try {
      agent = agentFactory(proxyUrl);
    } catch (error) {
      throw new AppError("Edge TTS 代理地址无效或无法初始化", {
        status: 400,
        code: "TTS_PROXY_INVALID",
        cause: error,
      });
    }
  }

  const options = {
    voice,
    text,
    rate: String(config.rate ?? "").trim() || "+0%",
    volume: String(config.volume ?? "").trim() || "+0%",
    pitch: String(config.pitch ?? "").trim() || "+0Hz",
    agent,
    timeoutMs: limitMs,
    WebSocketImpl,
    signal,
  };

  try {
    let audio;
    try {
      audio = await synthesizeOnce({ ...options, clockOffsetMs });
    } catch (error) {
      // 本机时间偏差导致握手 403 时，按服务器 Date 校正后重试一次。
      if (error?.statusCode === 403 && error?.serverDate) {
        const serverTime = Date.parse(error.serverDate);
        if (Number.isFinite(serverTime)) {
          audio = await synthesizeOnce({ ...options, clockOffsetMs: serverTime - Date.now() });
        } else {
          throw error;
        }
      } else {
        throw error;
      }
    }
    if (!audio || audio.length === 0) {
      throw new AppError("Edge TTS 返回了空音频", { status: 502, code: "TTS_EMPTY_AUDIO" });
    }
    return { audio, mimeType: "audio/mpeg", format: "mp3" };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (/timed out|timeout|超时/i.test(String(error?.message))) {
      throw new AppError("Edge TTS 合成超时，请检查网络或代理后重试", {
        status: 504,
        code: "TTS_TIMEOUT",
        cause: error,
      });
    }
    throw new AppError(`Edge TTS 合成失败：${error?.message || error}`.slice(0, 300), {
      status: 502,
      code: "TTS_UPSTREAM_ERROR",
      cause: error,
    });
  } finally {
    try {
      agent?.destroy?.();
    } catch {
      // 忽略代理连接关闭错误。
    }
  }
}
