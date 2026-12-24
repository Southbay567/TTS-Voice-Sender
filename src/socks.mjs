import net from "node:net";
import tls from "node:tls";
import dns from "node:dns";
import { AppError } from "./errors.mjs";

export const SOCKS_PROTOCOLS = ["socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"];

const DEADLINE_TIMEOUT_MS = 60_000;
const DNS_TIMEOUT_MS = 5_000;
const REDIRECT_LIMIT = 5;
const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

export function isSocksProxyUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return false;
  try {
    return SOCKS_PROTOCOLS.includes(String(new URL(raw).protocol).toLowerCase());
  } catch {
    return false;
  }
}

function decodePart(value) {
  const raw = String(value ?? "");
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function parseSocksProxy(proxyUrl) {
  const raw = String(proxyUrl ?? "").trim();
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AppError("代理地址不是有效的 URL", { status: 400, code: "TTS_PROXY_INVALID" });
  }
  const protocol = String(parsed.protocol).toLowerCase();
  if (!SOCKS_PROTOCOLS.includes(protocol)) {
    throw new AppError("代理地址必须是 SOCKS4 / SOCKS5 代理", {
      status: 400,
      code: "TTS_PROXY_INVALID",
    });
  }
  const host = String(parsed.hostname || "").replace(/^\[|\]$/g, "");
  if (!host) {
    throw new AppError("SOCKS 代理地址缺少主机名", { status: 400, code: "TTS_PROXY_INVALID" });
  }
  const port = Number(parsed.port) || 1080;
  return {
    host,
    port,
    version: protocol === "socks4:" || protocol === "socks4a:" ? 4 : 5,
    // SOCKS4a 把域名交给代理解析；其余 SOCKS4 由本机解析域名后传 IP。
    nameLookup: protocol === "socks4a:",
    username: decodePart(parsed.username),
    password: decodePart(parsed.password),
  };
}

function isIPv4(host) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  return host.split(".").every((part) => Number(part) <= 255);
}

function ipv4Bytes(host) {
  return host.split(".").map((part) => Number(part));
}

function toBytes(value) {
  if (typeof value === "string") return Buffer.from(value);
  if (Buffer.isBuffer(value)) return value;
  return Buffer.from(String(value ?? ""));
}

function findSequence(buf, pattern, from = 0) {
  const p = Buffer.isBuffer(pattern) ? pattern : Buffer.from(pattern);
  for (let i = from; i <= buf.length - p.length; i++) {
    let matched = true;
    for (let j = 0; j < p.length; j++) {
      if (buf[i + j] !== p[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return i;
  }
  return -1;
}

function portBytes(port) {
  const value = Number(port) & 0xffff;
  return [Math.floor(value / 256) & 0xff, value & 0xff];
}

function lookUpHost(host) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (ip) => {
      if (finished) return;
      finished = true;
      resolve(String(ip ?? "").trim());
    };
    try {
      dns.lookup(host, {}, (error, address) => {
        if (error) return finish("");
        if (typeof address === "string") return finish(address);
        if (Array.isArray(address) && address.length > 0) {
          const first = address[0];
          if (typeof first === "string") return finish(first);
          return finish(first?.address ?? first?.[0] ?? "");
        }
        finish("");
      });
    } catch {
      finish("");
    }
    setTimeout(() => finish(""), DNS_TIMEOUT_MS);
  });
}

async function buildSocks4Request(proxy, host, port) {
  let ip = "";
  let extraHost = "";
  if (isIPv4(host)) {
    ip = host;
  } else if (proxy.nameLookup) {
    ip = "0.0.0.1";
    extraHost = host;
  } else {
    const resolved = await lookUpHost(host);
    if (isIPv4(resolved)) {
      ip = resolved;
    } else {
      throw new AppError(`无法解析 SOCKS4 目标域名 ${host}，请改用 socks4a:// 让代理解析或检查本机 DNS`, {
        status: 502,
        code: "TTS_PROXY_DNS_FAILED",
      });
    }
  }
  const bytes = [0x04, 0x01, ...portBytes(port), ...ipv4Bytes(ip)];
  const userId = toBytes(proxy.username);
  for (let i = 0; i < userId.length; i++) bytes.push(userId[i]);
  bytes.push(0x00);
  if (extraHost) {
    const hostBytes = toBytes(extraHost);
    for (let i = 0; i < hostBytes.length; i++) bytes.push(hostBytes[i]);
    bytes.push(0x00);
  }
  return Buffer.from(bytes);
}

function buildSocks5Greeting(proxy) {
  if (proxy.username || proxy.password) {
    return Buffer.from([0x05, 0x02, 0x00, 0x02]);
  }
  return Buffer.from([0x05, 0x01, 0x00]);
}

function buildSocks5Auth(proxy) {
  const user = toBytes(proxy.username);
  const pass = toBytes(proxy.password);
  const bytes = [0x01, user.length];
  for (let i = 0; i < user.length; i++) bytes.push(user[i]);
  bytes.push(pass.length);
  for (let i = 0; i < pass.length; i++) bytes.push(pass[i]);
  return Buffer.from(bytes);
}

function buildSocks5Connect(host, port) {
  const bytes = [0x05, 0x01, 0x00];
  if (isIPv4(host)) {
    bytes.push(0x01, ...ipv4Bytes(host));
  } else {
    const hostBytes = toBytes(host);
    if (hostBytes.length > 255) {
      throw new AppError("SOCKS5 目标域名过长", { status: 400, code: "TTS_PROXY_INVALID" });
    }
    bytes.push(0x03, hostBytes.length);
    for (let i = 0; i < hostBytes.length; i++) bytes.push(hostBytes[i]);
  }
  bytes.push(...portBytes(port));
  return Buffer.from(bytes);
}

function parseSocks5Reply(buf) {
  if (buf.length < 4) return null;
  const reply = buf[1];
  const atype = buf[3];
  let length = 4;
  if (atype === 1) {
    length += 4 + 2;
  } else if (atype === 4) {
    length += 16 + 2;
  } else if (atype === 3) {
    if (buf.length < 5) return null;
    length += 1 + buf[4] + 2;
  } else {
    throw new AppError(`SOCKS5 代理返回了不支持的地址类型 ${atype}`, {
      status: 502,
      code: "TTS_PROXY_BAD_RESPONSE",
    });
  }
  if (buf.length < length) return null;
  return { length, reply };
}

function makeResponse(url, status, statusText, headerMap, bodyBytes) {
  const headers = {
    get(name) {
      const key = String(name ?? "").toLowerCase();
      return headerMap[key] ?? null;
    },
  };
  const body = Buffer.isBuffer(bodyBytes) ? bodyBytes : Buffer.from(bodyBytes ?? []);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    url,
    headers,
    async text() {
      return body.toString("utf8");
    },
    async arrayBuffer() {
      return body;
    },
    async json() {
      return JSON.parse(body.toString("utf8"));
    },
  };
}

function parseHead(text) {
  const lines = text.split("\r\n");
  const firstLine = lines[0] ?? "";
  const match = /^HTTP\/[0-9.]+\s+(\d{3})(?:\s+(.*))?$/i.exec(firstLine.trim());
  if (!match) return null;
  const headerMap = {};
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index];
    const sep = line.indexOf(":");
    if (sep <= 0) continue;
    const name = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();
    if (!name) continue;
    headerMap[name] = Object.hasOwn(headerMap, name) ? `${headerMap[name]}, ${value}` : value;
  }
  return {
    status: Number(match[1]),
    statusText: String(match[2] ?? "").trim(),
    headerMap,
  };
}

function decodeChunked(buf) {
  let offset = 0;
  const chunks = [];
  while (true) {
    const lineEnd = findSequence(buf, "\r\n", offset);
    if (lineEnd == null || lineEnd < 0) return null;
    const sizeText = buf.subarray(offset, lineEnd).toString("utf8").split(";")[0].trim();
    const size = parseInt(sizeText, 16);
    if (!Number.isFinite(size) || size < 0) return null;
    offset = lineEnd + 2;
    if (size === 0) {
      // 取到 0 块后，忽略拖尾的头。
      return Buffer.concat(chunks);
    }
    if (buf.length < offset + size + 2) return null;
    chunks.push(buf.subarray(offset, offset + size));
    offset += size + 2;
  }
}

function normalizeProxyError(error, code = "TTS_PROXY_ERROR") {
  if (error instanceof AppError) return error;
  const wrapped = new Error(error?.message || String(error ?? "SOCKS 代理请求失败"));
  wrapped.name = error?.name && error.name !== "Error" ? error.name : "Error";
  wrapped.cause = error;
  wrapped.code = error?.code ?? code;
  return wrapped;
}

function watchAbort(signal, onAbort) {
  if (!signal) return () => {};
  if (signal.aborted) {
    onAbort();
    return () => {};
  }
  if (typeof signal.addEventListener === "function") {
    try {
      signal.addEventListener("abort", onAbort, { once: true });
      return () => {
        try {
          signal.removeEventListener?.("abort", onAbort);
        } catch {
          // 忽略取消监听失败。
        }
      };
    } catch {
      // 退回到轮询。
    }
  } else if (typeof signal.once === "function") {
    try {
      signal.once("abort", onAbort);
      return () => {
        try {
          signal.removeListener?.("abort", onAbort);
        } catch {
          // 忽略取消监听失败。
        }
      };
    } catch {
      // 退回到轮询。
    }
  }
  const timer = setInterval(() => {
    if (signal.aborted) onAbort();
  }, 100);
  return () => clearInterval(timer);
}

async function performRequest(proxy, urlStr, { method, headers, body, signal, timeoutMs }) {
  const url = new URL(urlStr);
  const protocol = String(url.protocol).toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") {
    throw new AppError(`代理请求仅支持 HTTP / HTTPS 地址：${urlStr}`, {
      status: 400,
      code: "TTS_PROXY_BAD_URL",
    });
  }
  const targetHost = String(url.hostname || "").replace(/^\[|\]$/g, "");
  const isSecure = protocol === "https:";
  const targetPort = Number(url.port) || (isSecure ? 443 : 80);
  const requestPath = `${url.pathname || "/"}${url.search || ""}` || "/";
  const requestMethod = String(method || "GET").toUpperCase();

  const bodyBytes = body == null || body === "" ? null : toBytes(body);
  const headerPairs = [];
  const seen = new Set();
  const rawHeaders = headers && typeof headers === "object" ? headers : {};
  for (const [name, value] of Object.entries(rawHeaders)) {
    const key = String(name);
    if (!key || value == null) continue;
    const lower = key.toLowerCase();
    if (["host", "content-length", "connection", "dispatcher"].includes(lower)) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    const text = Array.isArray(value) ? value.join(", ") : String(value);
    if (/[\r\n]/.test(key) || /[\r\n]/.test(text)) continue;
    headerPairs.push([key, text]);
  }
  if (!seen.has("accept-encoding")) headerPairs.push(["Accept-Encoding", "identity"]);
  headerPairs.push(["Host", String(url.host || targetHost)]);
  headerPairs.push(["Connection", "close"]);
  if (bodyBytes) headerPairs.push(["Content-Length", String(bodyBytes.length)]);

  let headText = `${requestMethod} ${requestPath} HTTP/1.1`;
  for (const [name, value] of headerPairs) headText += `\r\n${name}: ${value}`;
  headText += "\r\n\r\n";
  const requestBytes = bodyBytes
    ? Buffer.concat([Buffer.from(headText), bodyBytes])
    : Buffer.from(headText);

  let s4Request = null;
  if (proxy.version === 4) {
    s4Request = await buildSocks4Request(proxy, targetHost, targetPort);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let rawSocket = null;
    let activeSocket = null;
    let stage = proxy.version === 5 ? "greeting" : "request";
    let buf = Buffer.alloc(0);
    let responseMeta = null;
    let tlsSocket = null;
    let timeoutId = null;
    let unwatch = () => {};

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timeoutId != null) clearTimeout(timeoutId);
      unwatch();
      try {
        tlsSocket?.destroy?.();
      } catch {
        // 忽略关闭错误。
      }
      try {
        activeSocket?.destroy?.();
      } catch {
        // 忽略关闭错误。
      }
      if (activeSocket !== rawSocket) {
        try {
          rawSocket?.destroy?.();
        } catch {
          // 忽略关闭错误。
        }
      }
      resolve(result);
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      if (timeoutId != null) clearTimeout(timeoutId);
      unwatch();
      try {
        tlsSocket?.destroy?.();
      } catch {
        // 忽略关闭错误。
      }
      try {
        rawSocket?.destroy?.();
      } catch {
        // 忽略关闭错误。
      }
      reject(normalizeProxyError(error));
    };

    unwatch = watchAbort(signal, () => {
      const error = new Error("SOCKS 代理请求已取消");
      error.name = "AbortError";
      fail(error);
    });
    const wrapTimeout = Math.max(1000, Number(timeoutMs) || DEADLINE_TIMEOUT_MS);
    timeoutId = setTimeout(() => {
      const error = new Error(`SOCKS 代理请求超时（超过 ${Math.round(wrapTimeout / 1000)} 秒）`);
      error.name = "TimeoutError";
      fail(error);
    }, wrapTimeout);

    const sendHttpRequest = (socket) => {
      stage = "http";
      try {
        socket.write(requestBytes);
      } catch (error) {
        fail(error);
      }
    };

    const completeHttp = (rest) => {
      const meta = responseMeta;
      const headerEnd = meta?.headerEnd ?? -1;
      void headerEnd;
      let body = null;
      const responseBody = rest;
      const status = meta.status;
      const headerMap = meta.headerMap;
      if (requestMethod === "HEAD" || status === 204 || status === 304) {
        body = Buffer.alloc(0);
      } else if (/chunked/i.test(String(headerMap["transfer-encoding"] ?? ""))) {
        body = decodeChunked(responseBody);
        if (body == null) return false;
      } else if (headerMap["content-length"] != null) {
        const length = Number(headerMap["content-length"]);
        if (Number.isFinite(length) && length >= 0) {
          if (responseBody.length < length) return false;
          body = responseBody.subarray(0, length);
        }
      }
      if (body == null) return false;
      finish({
        url: urlStr,
        status,
        statusText: meta.statusText,
        headerMap,
        body,
      });
      return true;
    };

    const tryCompleteHttp = () => {
      if (!responseMeta) {
        let sep = findSequence(buf, "\r\n\r\n", 0);
        let sepLength = 4;
        if (sep < 0) {
          sep = findSequence(buf, "\n\n", 0);
          sepLength = 2;
        }
        if (sep < 0) return false;
        const head = buf.subarray(0, sep).toString("utf8");
        const meta = parseHead(head);
        if (!meta) return false;
        meta.headerEnd = sep + sepLength;
        responseMeta = meta;
        const rest = buf.subarray(meta.headerEnd);
        // 跳过 1xx 中间响应（如 100 Continue）。
        if (meta.status >= 100 && meta.status < 200) {
          buf = rest;
          responseMeta = null;
          return tryCompleteHttp();
        }
        buf = rest;
      }
      return completeHttp(buf);
    };

    const onSocketClose = () => {
      if (settled) return;
      if (stage === "http" && responseMeta) {
        const meta = responseMeta;
        if (!/chunked/i.test(String(meta.headerMap["transfer-encoding"] ?? "")) && meta.headerMap["content-length"] == null) {
          finish({ url: urlStr, status: meta.status, statusText: meta.statusText, headerMap: meta.headerMap, body: buf });
          return;
        }
      }
      if (stage !== "http") {
        const error = new Error("与 SOCKS 代理的连接被提前关闭");
        error.code = "UND_ERR_SOCKET";
        fail(error);
      }
    };

    const tryStartHttp = (leftover) => {
      if (leftover && leftover.length) buf = leftover;
      if (isSecure) {
        stage = "tls";
        try {
          tlsSocket = tls.connect({
            highWaterMark: 16384,
            ALPNProtocols: ["http/1.1"],
            socket: rawSocket,
            servername: targetHost,
            port: targetPort,
            host: targetHost,
          });
        } catch (error) {
          fail(error);
          return;
        }
        activeSocket = tlsSocket;
        tlsSocket.on("data", onTlsData);
        tlsSocket.once("error", (error) => fail(error));
        tlsSocket.once("close", onTlsClose);
        tlsSocket.once("secureConnect", () => {
          if (settled) return;
          sendHttpRequest(tlsSocket);
        });
      } else {
        sendHttpRequest(rawSocket);
      }
    };

    const onTlsData = (data) => {
      if (settled) return;
      if (stage !== "http") {
        if (stage === "tls") return;
        return;
      }
      buf = Buffer.concat([buf, data]);
      tryCompleteHttp();
    };

    const onTlsClose = () => {
      if (settled) return;
      if (stage === "http" && responseMeta) {
        const meta = responseMeta;
        if (!/chunked/i.test(String(meta.headerMap["transfer-encoding"] ?? "")) && meta.headerMap["content-length"] == null) {
          finish({ url: urlStr, status: meta.status, statusText: meta.statusText, headerMap: meta.headerMap, body: buf });
          return;
        }
      }
      const error = new Error("与目标站点的 TLS 连接被提前关闭");
      fail(error);
    };

    const processHandshake = () => {
      try {
        while (true) {
          if (stage === "greeting") {
            if (buf.length < 2) return;
            const version = buf[0];
            const method = buf[1];
            if (version !== 0x05) {
              throw new AppError(`SOCKS5 代理版本不匹配（${version}）`, { status: 502, code: "TTS_PROXY_BAD_RESPONSE" });
            }
            if (method === 0xff) {
              throw new AppError("SOCKS5 代理拒绝了认证方式", { status: 502, code: "TTS_PROXY_AUTH_FAILED" });
            }
            buf = buf.subarray(2);
            if (method === 0x02) {
              rawSocket.write(buildSocks5Auth(proxy));
              stage = "auth";
            } else if (method === 0x00) {
              rawSocket.write(buildSocks5Connect(targetHost, targetPort));
              stage = "connect";
            } else {
              throw new AppError(`SOCKS5 代理选择了不支持的认证方式（${method}）`, { status: 502, code: "TTS_PROXY_AUTH_FAILED" });
            }
          } else if (stage === "auth") {
            if (buf.length < 2) return;
            const version = buf[0];
            const status = buf[1];
            if (version !== 0x01 || status !== 0x00) {
              throw new AppError("SOCKS5 代理认证失败，请检查用户名或密码", { status: 502, code: "TTS_PROXY_AUTH_FAILED" });
            }
            buf = buf.subarray(2);
            rawSocket.write(buildSocks5Connect(targetHost, targetPort));
            stage = "connect";
          } else if (stage === "connect" && proxy.version === 5) {
            const parsed = parseSocks5Reply(buf);
            if (!parsed) return;
            if (parsed.reply !== 0x00) {
              throw new AppError(`SOCKS5 代理连接目标失败（代码 ${parsed.reply}）`, {
                status: 502,
                code: "TTS_PROXY_CONNECT_FAILED",
              });
            }
            const leftover = buf.subarray(parsed.length);
            buf = Buffer.alloc(0);
            tryStartHttp(leftover);
            return;
          } else if (stage === "request" && proxy.version === 4) {
            rawSocket.write(s4Request);
            stage = "connect4";
          } else if (stage === "connect4") {
            if (buf.length < 8) return;
            const version = buf[0];
            const cd = buf[1];
            if (version !== 0x00 && version !== 0x04) {
              throw new AppError(`SOCKS4 代理返回了无法识别的响应（${version}）`, { status: 502, code: "TTS_PROXY_BAD_RESPONSE" });
            }
            if (cd !== 0x5a) {
              throw new AppError(`SOCKS4 代理连接目标失败（代码 ${cd}）`, { status: 502, code: "TTS_PROXY_CONNECT_FAILED" });
            }
            const leftover = buf.subarray(8);
            buf = Buffer.alloc(0);
            tryStartHttp(leftover);
            return;
          } else if (stage === "http") {
            tryCompleteHttp();
            if (settled) return;
            if (stage !== "http") return;
            return;
          } else {
            return;
          }
        }
      } catch (error) {
        fail(error);
      }
    };

    const onData = (data) => {
      if (settled) return;
      if (stage === "http") {
        buf = Buffer.concat([buf, data]);
        tryCompleteHttp();
        return;
      }
      if (stage === "tls") return;
      buf = Buffer.concat([buf, data]);
      processHandshake();
    };

    const onError = (error) => {
      if (settled) return;
      fail(error);
    };

    try {
      rawSocket = net.connect(proxy.port, proxy.host, () => {
        if (settled) return;
        try {
          if (proxy.version === 5) {
            rawSocket.write(buildSocks5Greeting(proxy));
            stage = "greeting";
          } else {
            // SOCKS4 请求已经在连接前构造好，连接建立后直接发送。
            rawSocket.write(s4Request);
            stage = "connect4";
          }
        } catch (error) {
          fail(error);
        }
      });
    } catch (error) {
      fail(error);
      return;
    }
    activeSocket = rawSocket;
    rawSocket.on("data", onData);
    rawSocket.once("error", onError);
    rawSocket.once("close", onSocketClose);
  });
}

export async function socksFetch(proxyUrl, url, init = {}) {
  const proxy = parseSocksProxy(proxyUrl);
  let currentUrl = String(url ?? "").trim();
  let method = String(init.method ?? "GET").toUpperCase();
  let headers = init.headers ? { ...init.headers } : {};
  let body = init.body;
  const signal = init.signal;
  const timeoutMs = Number(init.timeoutMs) || DEADLINE_TIMEOUT_MS;
  const followRedirects = init.redirect !== "manual";
  let hops = 0;

  while (true) {
    if (signal?.aborted) {
      const error = new Error("SOCKS 代理请求已取消");
      error.name = "AbortError";
      throw error;
    }
    const result = await performRequest(proxy, currentUrl, {
      method,
      headers,
      body,
      signal,
      timeoutMs,
    });
    if (followRedirects && REDIRECT_STATUSES.includes(result.status)) {
      const location = result.headerMap["location"];
      if (location && hops < REDIRECT_LIMIT) {
        hops += 1;
        let nextUrl;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return makeResponse(result.url, result.status, result.statusText, result.headerMap, result.body);
        }
        if (result.status === 303 || ((result.status === 301 || result.status === 302) && method === "POST")) {
          method = "GET";
          body = null;
          delete headers["Content-Type"];
          delete headers["content-type"];
          delete headers["Content-Length"];
          delete headers["content-length"];
        }
        currentUrl = nextUrl;
        continue;
      }
    }
    return makeResponse(result.url, result.status, result.statusText, result.headerMap, result.body);
  }
}
