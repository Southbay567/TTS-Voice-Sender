import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ProxyAgent } from "undici";
import { isSocksProxyUrl, socksFetch } from "./socks.mjs";

export const UPDATE_REPO = "Southbay567/tts-voice-sender";
const PROXY_PROTOCOLS = ["http:", "https:", "socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"];
const REPO_URL = `https://github.com/${UPDATE_REPO}`;
const API_LATEST_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
const RELEASES_ATOM_URL = `${REPO_URL}/releases.atom`;
const RELEASES_LATEST_URL = `${REPO_URL}/releases/latest`;
const RAW_PACKAGE_URL = `https://raw.githubusercontent.com/${UPDATE_REPO}/main/package.json`;

const REQUEST_TIMEOUT_MS = 5000;
const TOTAL_DEADLINE_MS = 30000;
const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_FAILURE_CACHE_TTL_MS = 60 * 1000;

// 常见的本机 HTTP 代理端口（Clash / Clash Verge / v2rayN 等），连不上会立即跳过。
const DEFAULT_LOCAL_PROXIES = [
  "http://127.0.0.1:7890",
  "http://127.0.0.1:7897",
  "http://127.0.0.1:10809",
  "http://127.0.0.1:1087",
];

// GitHub 加速前缀（第三方公共服务，可用性会变化，失败会自动跳过）。
const GITHUB_ACCELERATORS = [
  "https://gh-proxy.com/",
  "https://ghproxy.net/",
  "https://ghfast.top/",
  "https://github.moeyy.xyz/",
  "https://ghproxy.cc/",
  "https://gh.llkk.cc/",
];

// 镜像仓库 / CDN 读取 main 分支 package.json 的版本号（自动发版流程会把版本号提交到 main）。
const PACKAGE_MIRRORS = [
  { url: `https://cdn.jsdelivr.net/gh/${UPDATE_REPO}@main/package.json`, label: "jsDelivr 镜像" },
  { url: `https://fastly.jsdelivr.net/gh/${UPDATE_REPO}@main/package.json`, label: "jsDelivr Fastly 镜像" },
  { url: `https://gcore.jsdelivr.net/gh/${UPDATE_REPO}@main/package.json`, label: "jsDelivr Gcore 镜像" },
  { url: `https://cdn.statically.io/gh/${UPDATE_REPO}/main/package.json`, label: "Statically 镜像" },
  { url: `https://raw.gitmirror.com/${UPDATE_REPO}/main/package.json`, label: "GitMirror 镜像" },
  { url: RAW_PACKAGE_URL, label: "GitHub Raw" },
];

export function parseVersion(value) {
  const text = String(value ?? "").trim();
  const match = /(?:^|[^\d])v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(text);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every(Number.isFinite)) return null;
  const prerelease = match[4] ?? "";
  return {
    major,
    minor,
    patch,
    prerelease,
    normalized: `${major}.${minor}.${patch}${prerelease ? `-${prerelease}` : ""}`,
  };
}

export function compareVersions(left, right) {
  const a = typeof left === "string" ? parseVersion(left) : left;
  const b = typeof right === "string" ? parseVersion(right) : right;
  if (!a || !b) return null;
  for (const key of ["major", "minor", "patch"]) {
    if (a[key] !== b[key]) return a[key] > b[key] ? 1 : -1;
  }
  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  return a.prerelease.localeCompare(b.prerelease);
}

function decodeXmlEntities(value) {
  return String(value ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripTags(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ");
}

function hostLabel(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
  } catch {
    return String(url ?? "").replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");
  }
}

// 保存 / 展示用的代理标识：只保留协议、主机与端口，绝不包含账号密码。
function proxyIdentity(proxyUrl) {
  try {
    const parsed = new URL(proxyUrl);
    return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
  } catch {
    return "";
  }
}

function trustedReleaseUrl(url) {
  const raw = String(url ?? "").trim();
  if (/^https:\/\/github\.com\/Southbay567\/tts-voice-sender\/releases\/tag\/[^/?#\s]+/i.test(raw)) {
    return raw.split("#")[0];
  }
  return "";
}

function buildReleaseResult(version, { releaseName = "", publishedAt = "", releaseUrl = "", source }) {
  if (!version) return null;
  const safeUrl = trustedReleaseUrl(releaseUrl) || `${REPO_URL}/releases/tag/v${encodeURIComponent(version.normalized)}`;
  return {
    version,
    releaseName: String(releaseName || `v${version.normalized}`).trim().slice(0, 200),
    publishedAt: String(publishedAt ?? "").trim().slice(0, 60),
    releaseUrl: safeUrl,
    source,
  };
}

function parseApiRelease(text, source) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || data.draft || data.prerelease) return null;
  const tag = String(data.tag_name ?? "").trim();
  const releaseName = String(data.name ?? tag).trim();
  const version = parseVersion(tag) ?? parseVersion(releaseName);
  if (!version) return null;
  return buildReleaseResult(version, {
    releaseName: releaseName || tag,
    publishedAt: data.published_at ?? data.created_at ?? "",
    releaseUrl: data.html_url ?? "",
    source,
  });
}

function parseAtomRelease(text, source) {
  const entryMatch = /<entry\b[^>]*>[\s\S]*?<\/entry>/i.exec(text);
  const entry = entryMatch ? entryMatch[0] : text;
  const linkMatch = /<link\b[^>]*href=["']([^"']+)["']/i.exec(entry);
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(entry);
  const updatedMatch = /<updated\b[^>]*>([\s\S]*?)<\/updated>/i.exec(entry);
  const link = decodeXmlEntities(linkMatch?.[1] ?? "");
  const title = decodeXmlEntities(stripTags(titleMatch?.[1] ?? "")).replace(/\s+/g, " ").trim();
  const tagMatch = /\/releases\/tag\/([^/?#]+)/i.exec(link);
  let tag = "";
  if (tagMatch) {
    try {
      tag = decodeURIComponent(tagMatch[1]);
    } catch {
      tag = tagMatch[1];
    }
  }
  const version = parseVersion(tag) ?? parseVersion(title);
  if (!version) return null;
  return buildReleaseResult(version, {
    releaseName: title || tag,
    publishedAt: updatedMatch?.[1] ?? "",
    releaseUrl: link,
    source,
  });
}

function parseReleasePage(text, responseUrl, source) {
  let tag = "";
  for (const candidate of [responseUrl, text]) {
    const value = String(candidate ?? "");
    const match =
      /\/releases\/tag\/([^/?#"'\s<>&]+)/i.exec(value) ||
      /releases\\?\/tag\\?\/([^/?#"'\s<>&]+)/i.exec(value);
    let found = match?.[1] ?? "";
    if (found) {
      try {
        found = decodeURIComponent(found);
      } catch {
        // 保留原始片段
      }
      if (parseVersion(found)) {
        tag = found;
        break;
      }
    }
  }
  const version = parseVersion(tag);
  if (!version) return null;
  return buildReleaseResult(version, { releaseName: tag, source });
}

function parsePackageMirror(text, source) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const version = parseVersion(data?.version);
  if (!version) return null;
  return buildReleaseResult(version, {
    releaseName: `v${version.normalized}`,
    releaseUrl: `${REPO_URL}/releases/tag/v${version.normalized}`,
    source,
  });
}

function parseSourceResponse(source, response, text) {
  if (source.kind === "api") return parseApiRelease(text, source.label);
  if (source.kind === "atom") return parseAtomRelease(text, source.label);
  if (source.kind === "page") return parseReleasePage(text, response?.url ?? "", source.label);
  if (source.kind === "package") return parsePackageMirror(text, source.label);
  return null;
}

function readWindowsSystemProxy() {
  if (process.platform !== "win32") return "";
  try {
    const output = execFileSync(
      "reg",
      ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings"],
      { encoding: "utf8", windowsHide: true, timeout: 1500, stdio: ["ignore", "pipe", "ignore"] },
    );
    if (!/ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(output)) return "";
    const match = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(output);
    const raw = String(match?.[1] ?? "").trim();
    if (!raw) return "";
    const parts = raw
      .split(";")
      .map((part) => {
        const index = part.indexOf("=");
        return (index >= 0 ? part.slice(index + 1) : part).trim();
      })
      .filter(Boolean);
    return parts[0] ?? "";
  } catch {
    return "";
  }
}

export function collectProxyCandidates({ env = process.env, platform = process.platform } = {}) {
  const proxies = [];
  const add = (value) => {
    const raw = String(value ?? "").trim();
    if (!raw) return;
    let parsed;
    try {
      parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
    } catch {
      return;
    }
    // 支持 HTTP / HTTPS 与 SOCKS4 / SOCKS5 代理。
    if (!PROXY_PROTOCOLS.includes(String(parsed.protocol).toLowerCase())) return;
    const normalized = parsed.toString().replace(/\/+$/, "");
    if (!proxies.includes(normalized)) proxies.push(normalized);
  };

  for (const key of ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]) {
    add(env?.[key]);
  }
  if (platform === "win32") add(readWindowsSystemProxy());
  for (const local of DEFAULT_LOCAL_PROXIES) add(local);
  return proxies;
}

export function buildUpdateWaves({ env = process.env, platform = process.platform } = {}) {
  const apiHeaders = { Accept: "application/vnd.github+json" };
  const atomHeaders = { Accept: "application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5" };
  const htmlHeaders = { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" };

  const wave1 = [
    { key: "github-api", url: API_LATEST_URL, kind: "api", headers: apiHeaders, label: "GitHub API（直连）" },
    { key: "github-atom", url: RELEASES_ATOM_URL, kind: "atom", headers: atomHeaders, label: "GitHub Releases（直连）" },
    { key: "github-releases-page", url: RELEASES_LATEST_URL, kind: "page", headers: htmlHeaders, label: "GitHub Releases 页面（直连）" },
  ];
  for (const proxyUrl of collectProxyCandidates({ env, platform })) {
    const proxyId = proxyIdentity(proxyUrl) || hostLabel(proxyUrl);
    wave1.push({
      key: `github-api-proxy:${proxyId}`,
      url: API_LATEST_URL,
      kind: "api",
      proxyUrl,
      headers: apiHeaders,
      label: `GitHub API（代理 ${hostLabel(proxyUrl)}）`,
    });
    wave1.push({
      key: `github-atom-proxy:${proxyId}`,
      url: RELEASES_ATOM_URL,
      kind: "atom",
      proxyUrl,
      headers: atomHeaders,
      label: `GitHub Releases（代理 ${hostLabel(proxyUrl)}）`,
    });
  }

  const wave2 = PACKAGE_MIRRORS.map((mirror) => ({
    key: `package-mirror:${mirror.url}`,
    url: mirror.url,
    kind: "package",
    headers: { Accept: "application/json, text/plain;q=0.8, */*;q=0.5" },
    label: mirror.label,
  }));

  const wave3 = [];
  for (const prefix of GITHUB_ACCELERATORS) {
    const label = `GitHub 加速（${hostLabel(prefix)}）`;
    wave3.push({
      key: `accelerator-atom:${prefix}`,
      url: `${prefix}${RELEASES_ATOM_URL}`,
      kind: "atom",
      headers: atomHeaders,
      label,
    });
    wave3.push({
      key: `accelerator-api:${prefix}`,
      url: `${prefix}${API_LATEST_URL}`,
      kind: "api",
      headers: apiHeaders,
      label: `${label} API`,
    });
    wave3.push({
      key: `accelerator-raw:${prefix}`,
      url: `${prefix}${RAW_PACKAGE_URL}`,
      kind: "package",
      headers: { Accept: "application/json, text/plain;q=0.8, */*;q=0.5" },
      label: `${label} package.json`,
    });
  }

  return [wave1, wave2, wave3];
}

async function attemptUpdateSource(source, { fetchImpl, waveSignal, timeoutMs }) {
  let agent = null;
  const proxyUrl = String(source.proxyUrl ?? "").trim();
  const isSocks = Boolean(proxyUrl) && isSocksProxyUrl(proxyUrl);
  try {
    const requestSignal = AbortSignal.any([waveSignal, AbortSignal.timeout(timeoutMs)]);
    const requestInit = {
      method: "GET",
      headers: {
        "User-Agent": "tts-voice-sender-update-check",
        ...(source.headers ?? {}),
      },
      redirect: "follow",
      signal: requestSignal,
    };
    let response;
    if (isSocks) {
      response = await socksFetch(proxyUrl, source.url, requestInit);
    } else {
      if (proxyUrl) agent = new ProxyAgent(proxyUrl);
      response = await fetchImpl(source.url, { ...requestInit, ...(agent ? { dispatcher: agent } : {}) });
    }
    const text = await response.text();
    if (!response.ok) return null;
    const parsed = parseSourceResponse(source, response, text);
    if (!parsed) return null;
    return { ...parsed, source: source.label, methodKey: source.key };
  } catch {
    return null;
  } finally {
    if (agent) {
      try {
        await agent.close?.();
      } catch {
        try {
          agent.destroy?.();
        } catch {
          // 忽略代理关闭错误。
        }
      }
    }
  }
}

function failureResult(current, now, error) {
  return {
    ok: false,
    updateAvailable: false,
    currentVersion: current?.normalized ?? "",
    latestVersion: "",
    releaseUrl: "",
    error,
    checkedAt: new Date(now()).toISOString(),
  };
}

export async function checkForUpdate({
  currentVersion,
  fetchImpl = globalThis.fetch,
  env = process.env,
  platform = process.platform,
  now = Date.now,
  logger,
  preferredKey = "",
} = {}) {
  const current = parseVersion(currentVersion);
  if (!current) return failureResult(null, now, "当前版本号格式不正确");
  if (typeof fetchImpl !== "function") return failureResult(current, now, "当前运行环境不支持 fetch");

  const waves = buildUpdateWaves({ env, platform });
  const deadline = now() + TOTAL_DEADLINE_MS;
  let winner = null;
  const savedKey = String(preferredKey ?? "").trim();

  // 1) 先尝试上次成功访问仓库的「常用方式」。
  if (savedKey) {
    const preferredSource = waves.flat().find((source) => source.key === savedKey);
    if (preferredSource) {
      const preferredController = new AbortController();
      const timeoutMs = Math.min(REQUEST_TIMEOUT_MS, Math.max(500, deadline - now()));
      winner = await attemptUpdateSource(preferredSource, {
        fetchImpl,
        waveSignal: preferredController.signal,
        timeoutMs,
      });
      if (winner) {
        logger?.info?.(`[update] 常用方式连接成功：${winner.source}`);
      } else {
        logger?.info?.(`[update] 常用方式不可用（${preferredSource.label}），重新尝试全部获取方式`);
      }
    }
  }

  // 2) 常用方式不可用（或尚未保存）时，从头按波次尝试全部方式；本次刚失败的常用方式不再重复尝试。
  if (!winner) {
    for (const wave of waves) {
      if (now() >= deadline) break;
      const candidates = savedKey ? wave.filter((source) => source.key !== savedKey) : wave;
      if (candidates.length === 0) continue;
      const timeoutMs = Math.min(REQUEST_TIMEOUT_MS, Math.max(500, deadline - now()));
      const waveController = new AbortController();
      const attempts = candidates.map(async (source) => {
        const result = await attemptUpdateSource(source, {
          fetchImpl,
          waveSignal: waveController.signal,
          timeoutMs,
        });
        if (!result) throw new Error(`${source.label}: 未获取到版本`);
        if (!waveController.signal.aborted) waveController.abort();
        return result;
      });

      try {
        winner = await Promise.any(attempts);
      } catch {
        winner = null;
      } finally {
        waveController.abort();
      }
      if (winner) break;
    }
  }

  if (!winner) {
    const failed = failureResult(current, now, "无法获取 GitHub 最新版本");
    logger?.info?.("[update] 所有获取方式均失败，本次隐藏更新入口");
    return failed;
  }

  const comparison = compareVersions(winner.version, current);
  const result = {
    ok: true,
    updateAvailable: comparison !== null && comparison > 0,
    currentVersion: current.normalized,
    latestVersion: winner.version.normalized,
    releaseName: winner.releaseName,
    publishedAt: winner.publishedAt,
    releaseUrl: winner.releaseUrl,
    source: winner.source,
    method: winner.methodKey ?? "",
    checkedAt: new Date(now()).toISOString(),
  };
  logger?.info?.(
    `[update] latest=${result.latestVersion} current=${result.currentVersion} update=${result.updateAvailable} source=${result.source}`,
  );
  return result;
}

function loadStoredMethod(storagePath) {
  if (!storagePath) return "";
  try {
    const parsed = JSON.parse(fs.readFileSync(storagePath, "utf8"));
    return typeof parsed?.method === "string" ? parsed.method.trim() : "";
  } catch {
    return "";
  }
}

function saveStoredMethod(storagePath, method, source) {
  if (!storagePath || !method) return;
  try {
    fs.mkdirSync(path.dirname(storagePath), { recursive: true });
    const tempPath = `${storagePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = {
      method,
      source: String(source ?? ""),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tempPath, storagePath);
  } catch {
    // 保存失败不影响本次和后续更新检查。
  }
}

// 带内存缓存、并发去重与「常用获取方式」持久化：上次成功的方式下次优先尝试，失败再从头尝试全部方式。
export function createUpdateService({
  currentVersion,
  fetchImpl = globalThis.fetch,
  env = process.env,
  platform = process.platform,
  storagePath = "",
  ttlMs = DEFAULT_CACHE_TTL_MS,
  failureTtlMs = DEFAULT_FAILURE_CACHE_TTL_MS,
  now = Date.now,
  logger,
} = {}) {
  let cache = null;
  let inFlight = null;
  let preferredKey = loadStoredMethod(storagePath);

  async function check({ force = false } = {}) {
    const time = now();
    if (!force && cache && time < cache.expiresAt) return cache.result;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const result = await checkForUpdate({
          currentVersion,
          fetchImpl,
          env,
          platform,
          now,
          logger,
          preferredKey,
        });
        if (result.ok && result.method && result.method !== preferredKey) {
          preferredKey = result.method;
          saveStoredMethod(storagePath, result.method, result.source);
          logger?.info?.(`[update] 已保存常用获取方式：${result.source}`);
        }
        cache = { result, expiresAt: now() + (result.ok ? ttlMs : failureTtlMs) };
        return result;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  }

  return { check };
}
