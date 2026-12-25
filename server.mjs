import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ConfigStore, mergeConfig, publicConfig, MAX_TEXT_LENGTH } from "./src/config.mjs";
import { synthesizeSpeech, prepareText, describeProvider } from "./src/tts.mjs";
import { getProvider, publicProviderCatalog } from "./src/providers/catalog.mjs";
import { testOneBotConnection, getGroupList, getFriendList, getUserInfo, sendVoiceViaOneBot } from "./src/onebot.mjs";
import { AppError, publicError } from "./src/errors.mjs";
import { createUpdateService } from "./src/update.mjs";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC_DIR = path.join(MODULE_DIR, "public");
const DEFAULT_CONFIG_PATH = path.join(MODULE_DIR, "data", "config.json");
const MAX_JSON_BYTES = 64 * 1024;
const MAX_SEND_BODY_BYTES = 32 * 1024 * 1024;
const MAX_DIRECT_AUDIO_BYTES = 20 * 1024 * 1024;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const TTS_TEST_TEXT = "你好，这是一次连接测试。";
const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(MODULE_DIR, "package.json"), "utf8")).version || "0.0.0";
  } catch {
    return "0.0.0";
  }
})();
export const DEFAULT_PORT = 5000;

const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".ico", "image/x-icon"],
]);

function securityHeaders(contentType = "") {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
  };
  if (contentType.startsWith("text/html")) {
    headers["Content-Security-Policy"] = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "media-src 'self' blob: data:",
      "connect-src 'self'",
      "font-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");
  }
  return headers;
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...securityHeaders("application/json"),
  });
  res.end(body);
}

function sendApiError(res, error) {
  const payload = publicError(error);
  sendJson(res, error instanceof AppError ? error.status : 500, { error: payload });
}

async function readJsonBody(req, maxBytes = MAX_JSON_BYTES) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new AppError("请求内容过大", { status: 413, code: "BODY_TOO_LARGE" });
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError("请求 JSON 格式不正确", { status: 400, code: "INVALID_JSON" });
  }
}

// 直接发送已有音频（试听音频或上一次已合成的语音）时，请求体里携带 Base64 音频数据；空值表示仍走正常文字合成。
function decodeDirectAudio(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\s+/g, "");
  if (!cleaned) return null;
  if (!BASE64_PATTERN.test(cleaned)) {
    throw new AppError("直接发送的音频数据格式不正确", { status: 400, code: "AUDIO_INVALID" });
  }
  const audio = Buffer.from(cleaned, "base64");
  if (!audio.length) {
    throw new AppError("直接发送的音频数据为空", { status: 400, code: "AUDIO_INVALID" });
  }
  if (audio.length > MAX_DIRECT_AUDIO_BYTES) {
    throw new AppError("音频过大，无法直接发送", { status: 413, code: "AUDIO_TOO_LARGE" });
  }
  return audio;
}

function safePathSegment(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

function serveStatic(req, res, publicDir, pathname) {
  if (!["GET", "HEAD"].includes(req.method)) {
    sendJson(res, 405, { error: { code: "METHOD_NOT_ALLOWED", message: "不支持的请求方法" } });
    return;
  }
  const decoded = safePathSegment(pathname);
  if (decoded === null) {
    sendJson(res, 400, { error: { code: "BAD_PATH", message: "路径格式不正确" } });
    return;
  }
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const resolvedRoot = path.resolve(publicDir);
  let filePath = path.resolve(resolvedRoot, relative);
  if (filePath !== resolvedRoot && !filePath.startsWith(`${resolvedRoot}${path.sep}`)) {
    sendJson(res, 404, { error: { code: "NOT_FOUND", message: "页面不存在" } });
    return;
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
      stat = fs.statSync(filePath);
    }
  } catch {
    sendJson(res, 404, { error: { code: "NOT_FOUND", message: "页面不存在" } });
    return;
  }

  const contentType = MIME_TYPES.get(path.extname(filePath).toLowerCase()) ?? "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    "Cache-Control": "no-cache",
    ...securityHeaders(contentType),
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function writeNdjson(res, payload) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`${JSON.stringify(payload)}\n`);
}

function targetSummary(onebot) {
  return {
    type: onebot.targetType,
    id: onebot.targetId,
    name: onebot.targetName || "",
  };
}

export function createApp({
  configPath = DEFAULT_CONFIG_PATH,
  publicDir = DEFAULT_PUBLIC_DIR,
  fetchImpl = globalThis.fetch,
  updateFetchImpl = fetchImpl,
  updateStoragePath = path.join(path.dirname(configPath), "update-method.json"),
  WebSocketImpl = globalThis.WebSocket,
  logger = console,
} = {}) {
  const store = new ConfigStore(configPath);
  store.load();
  // /api/send 的串行队列：后到的请求会等待前面的发送完成，再按顺序处理。
  let sendChain = Promise.resolve();

  const oneBotOptions = { fetchImpl, WebSocketImpl };
  const ttsOptions = { fetchImpl };
  const updateService = createUpdateService({
    currentVersion: APP_VERSION,
    fetchImpl: updateFetchImpl,
    storagePath: updateStoragePath,
    logger,
  });

  const server = http.createServer(async (req, res) => {
    let pathname = "/";
    try {
      pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    } catch {
      sendJson(res, 400, { error: { code: "BAD_URL", message: "请求地址格式不正确" } });
      return;
    }

    try {
      if (pathname === "/api/health" && req.method === "GET") {
        sendJson(res, 200, { ok: true, version: APP_VERSION });
        return;
      }

      if (pathname === "/api/config" && req.method === "GET") {
        sendJson(res, 200, {
          config: publicConfig(store.get()),
          providers: publicProviderCatalog(),
          version: APP_VERSION,
        });
        return;
      }

      if (pathname === "/api/config" && req.method === "PUT") {
        const patch = await readJsonBody(req);
        const saved = store.savePatch(patch);
        sendJson(res, 200, { config: publicConfig(saved) });
        return;
      }

      if (pathname === "/api/update/check" && req.method === "GET") {
        // 检查 GitHub Release 是否有新版本；多种直连 / 代理 / 镜像 / 加速方式自动回退。
        const force = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("force") === "1";
        const result = await updateService.check({ force });
        sendJson(res, 200, result);
        return;
      }

      if (pathname === "/api/onebot/test" && req.method === "POST") {
        const config = store.get();
        const result = await testOneBotConnection(config.onebot, oneBotOptions);
        sendJson(res, 200, result);
        return;
      }

      if (pathname === "/api/onebot/groups" && req.method === "POST") {
        const config = store.get();
        const groups = await getGroupList(config.onebot, oneBotOptions);
        sendJson(res, 200, { groups });
        return;
      }
      if (pathname === "/api/onebot/friends" && req.method === "POST") {
        const config = store.get();
        const friends = await getFriendList(config.onebot, oneBotOptions);
        sendJson(res, 200, { friends });
        return;
      }
      if (pathname === "/api/onebot/user" && req.method === "POST") {
        const body = await readJsonBody(req);
        const config = store.get();
        const user = await getUserInfo(config.onebot, body?.userId, oneBotOptions);
        sendJson(res, 200, { ok: true, userId: user.userId, nickname: user.nickname });
        return;
      }

      if (pathname === "/api/tts/test" && req.method === "POST") {
        const body = await readJsonBody(req);
        const current = store.get();
        const ttsPatch = body?.tts;
        const merged =
          ttsPatch && typeof ttsPatch === "object" && !Array.isArray(ttsPatch)
            ? mergeConfig(current, { tts: ttsPatch })
            : current;
        const startedAt = Date.now();
        const speech = await synthesizeSpeech({
          ttsConfig: merged.tts,
          text: TTS_TEST_TEXT,
          ...ttsOptions,
        });
        const elapsedMs = Date.now() - startedAt;
        const entry = getProvider(merged.tts.provider);
        const summary = describeProvider(entry, merged.tts.providers[entry.id]);
        logger.info?.(
          `[tts-test] provider=${entry.id} format=${speech.format} bytes=${speech.audio.length} elapsed=${elapsedMs}ms`,
        );
        sendJson(res, 200, {
          ok: true,
          provider: entry.id,
          providerName: entry.name,
          model: summary.model,
          voice: summary.voice,
          format: speech.format,
          elapsedMs,
          audioBytes: speech.audio.length,
        });
        return;
      }
      if (pathname === "/api/preview" && req.method === "POST") {
        const body = await readJsonBody(req);
        const text = prepareText(body.text);
        const config = store.get();
        const startedAt = Date.now();
        const speech = await synthesizeSpeech({ ttsConfig: config.tts, text, ...ttsOptions });
        const elapsedMs = Date.now() - startedAt;
        res.writeHead(200, {
          "Content-Type": speech.mimeType,
          "Content-Length": speech.audio.length,
          "Cache-Control": "no-store",
          "X-TTS-Synthesis-Ms": String(elapsedMs),
          ...securityHeaders(speech.mimeType),
        });
        res.end(speech.audio);
        return;
      }

      if (pathname === "/api/synthesize" && req.method === "POST") {
        // 只负责语音合成（队列可以并发调用多个请求）；真正的 OneBot 发送由 /api/send 单独串行完成。
        const abortController = new AbortController();
        const onResponseClose = () => {
          if (!res.writableEnded) abortController.abort();
        };
        res.on("close", onResponseClose);
        try {
          const body = await readJsonBody(req);
          const text = prepareText(body?.text);
          const config = store.get();
          const view = publicConfig(config);
          if (!view.tts?.ready) {
            throw new AppError(`请先完成语音设置：${view.tts?.missing?.join("、") || "语音服务配置"}`, {
              status: 400,
              code: "CONFIG_INCOMPLETE",
            });
          }
          const startedAt = Date.now();
          const speech = await synthesizeSpeech({
            ttsConfig: config.tts,
            text,
            ...ttsOptions,
            signal: abortController.signal,
          });
          if (abortController.signal.aborted) return;
          const synthMs = Date.now() - startedAt;
          sendJson(res, 200, {
            ok: true,
            audio: speech.audio.toString("base64"),
            mimeType: speech.mimeType,
            format: speech.format,
            audioBytes: speech.audio.length,
            synthMs,
          });
        } catch (error) {
          if (abortController.signal.aborted) {
            logger.info?.("[synthesize] cancelled: client closed the connection");
            return;
          }
          throw error;
        } finally {
          res.off("close", onResponseClose);
        }
        return;
      }

      if (pathname === "/api/send" && req.method === "POST") {
        // 排队：等待前一条发送结束后再开始本条，而不是直接拒绝并发请求。
        const previous = sendChain;
        let release;
        sendChain = new Promise((resolve) => {
          release = resolve;
        });
        // 客户端断开连接（例如在队列里点「暂停 / 删除」）时，立即中止本次合成 / 发送。
        const abortController = new AbortController();
        const onResponseClose = () => {
          if (!res.writableEnded) abortController.abort();
        };
        res.on("close", onResponseClose);
        let streaming = false;
        let failureStage = "request";
        try {
          await previous;
          if (abortController.signal.aborted) return;

          const body = await readJsonBody(req, MAX_SEND_BODY_BYTES);
          const directAudio = decodeDirectAudio(body?.audio);
          failureStage = directAudio ? "sending" : "synthesizing";
          // 直接发送试听音频时，text 仅用于日志，可省略；正常流程仍要求填写文字。
          const text = directAudio
            ? typeof body?.text === "string" && body.text.trim()
              ? prepareText(body.text)
              : ""
            : prepareText(body?.text);
          const config = store.get();
          const view = publicConfig(config);
          if (!view.ready) {
            throw new AppError(`请先完成设置：${view.missing.join("、")}`, {
              status: 400,
              code: "CONFIG_INCOMPLETE",
            });
          }

          const wantsStream =
            String(req.headers.accept ?? "").includes("application/x-ndjson") ||
            new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("progress") === "1";

          const startedAt = Date.now();
          if (wantsStream) {
            streaming = true;
            res.writeHead(200, {
              "Content-Type": "application/x-ndjson; charset=utf-8",
              "Cache-Control": "no-store",
              "X-Accel-Buffering": "no",
              ...securityHeaders("application/x-ndjson"),
            });
            if (!directAudio) {
              writeNdjson(res, {
                type: "progress",
                stage: "synthesizing",
                message: `正在请求 ${getProvider(config.tts.provider)?.name ?? "语音服务"} 合成语音…`,
              });
            }
          }

          let speech;
          let synthMs = 0;
          if (directAudio) {
            // 复用刚试听过的音频，跳过语音合成，直接发送到 OneBot。
            speech = { audio: directAudio, mimeType: "application/octet-stream" };
          } else {
            failureStage = "synthesizing";
            const synthStarted = Date.now();
            speech = await synthesizeSpeech({
              ttsConfig: config.tts,
              text,
              ...ttsOptions,
              signal: abortController.signal,
            });
            synthMs = Date.now() - synthStarted;
            failureStage = "sending";
          }
          if (abortController.signal.aborted) {
            throw new AppError("请求已取消", { status: 499, code: "REQUEST_CANCELLED" });
          }
          if (streaming) {
            writeNdjson(res, {
              type: "progress",
              stage: "sending",
              message: directAudio ? "正在发送已有音频到 OneBot…" : "语音已生成，正在发送到 OneBot…",
              synthMs,
              audioBytes: speech.audio.length,
              reusedPreview: Boolean(directAudio),
              ...(directAudio ? {} : { audio: speech.audio.toString("base64"), mimeType: speech.mimeType || "audio/wav" }),
            });
          }

          const sendStarted = Date.now();
          const sent = await sendVoiceViaOneBot(config.onebot, speech.audio, {
            ...oneBotOptions,
            signal: abortController.signal,
          });
          const sendMs = Date.now() - sendStarted;
          const result = {
            ok: true,
            messageId: sent.messageId,
            action: sent.action,
            target: targetSummary(config.onebot),
            synthMs,
            sendMs,
            totalMs: Date.now() - startedAt,
            audioBytes: speech.audio.length,
            textLength: text.length,
            reusedPreview: Boolean(directAudio),
          };

          logger.info?.(
            `[send] target=${config.onebot.targetType}:${config.onebot.targetId} provider=${config.tts.provider} chars=${text.length} bytes=${speech.audio.length} tts=${synthMs}ms send=${sendMs}ms reused_preview=${Boolean(directAudio)} message_id=${sent.messageId ?? "-"}`,
          );

          if (streaming) {
            writeNdjson(res, { type: "result", result });
            res.end();
          } else {
            sendJson(res, 200, { result });
          }
        } catch (error) {
          if (abortController.signal.aborted) {
            logger.info?.("[send] cancelled: client closed the connection");
            return;
          }
          logger.error?.(`[send] failed code=${error?.code ?? "UNKNOWN"}: ${error?.message ?? error}`);
          if (streaming) {
            writeNdjson(res, { type: "error", stage: failureStage, error: publicError(error) });
            res.end();
          } else {
            throw error;
          }
        } finally {
          res.off("close", onResponseClose);
          release();
        }
        return;
      }
      if (pathname.startsWith("/api/")) {
        sendJson(res, 404, { error: { code: "NOT_FOUND", message: "接口不存在" } });
        return;
      }

      serveStatic(req, res, publicDir, pathname);
    } catch (error) {
      if (!(error instanceof AppError)) {
        logger.error?.("[server] unexpected error:", error);
      }
      if (!res.headersSent) {
        sendApiError(res, error);
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  return { server, store };
}

function isLoopbackHost(host) {
  return ["127.0.0.1", "localhost", "::1"].includes(String(host).toLowerCase());
}

function openBrowser(url) {
  try {
    if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // 打开浏览器失败不影响服务本身。
  }
}

export function parseStartPort(rawValue) {
  if (rawValue === undefined || String(rawValue).trim() === "") return DEFAULT_PORT;
  const port = Number(rawValue);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new RangeError(`PORT 必须是 1 到 65535 之间的整数，当前值：${rawValue}`);
  }
  return port;
}

export async function listenWithFallback(
  server,
  { host = "127.0.0.1", startPort = DEFAULT_PORT, maxPort = 65535, onBusy } = {},
) {
  if (!Number.isInteger(startPort) || startPort < 1 || startPort > 65535) {
    throw new RangeError("startPort 必须是 1 到 65535 之间的整数");
  }
  if (!Number.isInteger(maxPort) || maxPort < startPort || maxPort > 65535) {
    throw new RangeError("maxPort 必须是大于等于 startPort 且不超过 65535 的整数");
  }

  for (let port = startPort; port <= maxPort; port += 1) {
    try {
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          server.off("error", onError);
          server.off("listening", onListening);
        };
        const onError = (error) => {
          cleanup();
          reject(error);
        };
        const onListening = () => {
          cleanup();
          resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        try {
          server.listen(port, host);
        } catch (error) {
          cleanup();
          reject(error);
        }
      });
      return port;
    } catch (error) {
      if (error?.code !== "EADDRINUSE") throw error;
      if (port === maxPort) break;
      onBusy?.(port, port + 1);
    }
  }

  const error = new Error(`端口 ${startPort} 到 ${maxPort} 均被占用，找不到可用端口`);
  error.code = "NO_AVAILABLE_PORT";
  throw error;
}

async function main() {
  const host = process.env.HOST || "127.0.0.1";
  if (!isLoopbackHost(host) && process.env.ALLOW_REMOTE !== "1") {
    console.error("出于密钥安全考虑，本工具默认只监听本机。若确需远程访问，请同时设置 ALLOW_REMOTE=1。");
    process.exit(1);
  }

  let requestedPort;
  try {
    requestedPort = parseStartPort(process.env.PORT);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  const configPath = process.env.TTS_SENDER_CONFIG || process.env.FISH_SENDER_CONFIG
    ? path.resolve(process.env.TTS_SENDER_CONFIG || process.env.FISH_SENDER_CONFIG)
    : DEFAULT_CONFIG_PATH;

  const { server } = createApp({ configPath });
  let port;
  try {
    port = await listenWithFallback(server, {
      host,
      startPort: requestedPort,
      onBusy: (busyPort, nextPort) => {
        console.warn(`端口 ${busyPort} 已被占用，自动尝试 ${nextPort}…`);
      },
    });
  } catch (error) {
    console.error(`服务启动失败：${error?.message ?? error}`);
    process.exitCode = 1;
    return;
  }

  server.on("error", (error) => {
    console.error("服务运行错误：", error);
  });

  const displayHost = host === "::1" ? "[::1]" : host;
  const url = `http://${displayHost}:${port}`;
  console.log("");
  console.log("  TTS Voice Sender · 多 TTS 服务 → OneBot 语音发送器");
  console.log(`  界面地址：${url}`);
  console.log(`  配置文件：${configPath}`);
  console.log("  按 Ctrl+C 停止服务");
  console.log("");
  if (process.env.NO_OPEN !== "1") openBrowser(url);

  const stop = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

const isDirectRun = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectRun) {
  main();
}
