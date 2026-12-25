import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ProxyAgent } from "undici";
import { isSocksProxyUrl, socksFetch } from "./socks.mjs";

export const UPDATE_REPO = "Southbay567/TTS-Voice-Sender";
// 旧仓库名（GitHub 会自动重定向）作为额外入口与链接兼容。
const LEGACY_REPO = "Southbay567/tts-voice-sender";
const PROXY_PROTOCOLS = ["http:", "https:", "socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"];
const REPO_URL = `https://github.com/${UPDATE_REPO}`;
const REPO_URLS = [REPO_URL, `https://github.com/${LEGACY_REPO}`];
const API_LATEST_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
const RELEASES_ATOM_URL = `${REPO_URL}/releases.atom`;
const RELEASES_LATEST_URL = `${REPO_URL}/releases/latest`;
const RAW_PACKAGE_URL = `https://raw.githubusercontent.com/${UPDATE_REPO}/main/package.json`;
const RELEASE_URL_PATTERN = /^https:\/\/github\.com\/(?:Southbay567\/tts-voice-sender|Southbay567\/TTS-Voice-Sender)\/releases\/tag\/[^/?#\s]+/i;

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
// 新仓库名优先，旧仓库路径作为兜底（GitHub 改名后镜像可能只索引了其中一个名字）。
const PACKAGE_MIRRORS = [
  { url: `https://cdn.jsdelivr.net/gh/${UPDATE_REPO}@main/package.json`, label: "jsDelivr 镜像" },
  { url: `https://fastly.jsdelivr.net/gh/${UPDATE_REPO}@main/package.json`, label: "jsDelivr Fastly 镜像" },
  { url: `https://gcore.jsdelivr.net/gh/${UPDATE_REPO}@main/package.json`, label: "jsDelivr Gcore 镜像" },
  { url: `https://cdn.statically.io/gh/${UPDATE_REPO}/main/package.json`, label: "Statically 镜像" },
  { url: `https://raw.gitmirror.com/${UPDATE_REPO}/main/package.json`, label: "GitMirror 镜像" },
  { url: `https://cdn.jsdelivr.net/gh/${LEGACY_REPO}@main/package.json`, label: "jsDelivr 镜像（旧仓库名）" },
  { url: `https://raw.githubusercontent.com/${LEGACY_REPO}/main/package.json`, label: "GitHub Raw（旧仓库名）" },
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
  if (RELEASE_URL_PATTERN.test(raw)) {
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

// 每类「连接 GitHub 仓库」的入口：保存为常用方式只允许这些类型（镜像 / 加速地址不保存）。
const DIRECT_HEAD = "github-api";
const PROXY_HEAD = "github-api-proxy:";
const OTHER_GITHUB_HEAD = "github-other:";

export function buildUpdateWaves({ env = process.env, platform = process.platform } = {}) {
  const apiHeaders = { Accept: "application/vnd.github+json" };
  const atomHeaders = { Accept: "application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5" };
  const htmlHeaders = { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" };
  const packageHeaders = { Accept: "application/json, text/plain;q=0.8, */*;q=0.5" };

  // 第 1 层：直连 GitHub（API → Releases Atom → Releases 页面）
  const direct = [
    { key: DIRECT_HEAD, url: API_LATEST_URL, kind: "api", headers: apiHeaders, label: "GitHub API（直连）" },
    { key: "github-atom", url: RELEASES_ATOM_URL, kind: "atom", headers: atomHeaders, label: "GitHub Releases（直连）" },
    { key: "github-releases-page", url: RELEASES_LATEST_URL, kind: "page", headers: htmlHeaders, label: "GitHub Releases 页面（直连）" },
  ];

  // 第 2 层：通过代理连接 GitHub（每个代理 3 个入口；api.github.com 走 github-api-proxy:<代理> 以保留常用方式）
  const proxy = [];
  for (const proxyUrl of collectProxyCandidates({ env, platform })) {
    const proxyId = proxyIdentity(proxyUrl) || hostLabel(proxyUrl);
    const proxyLabel = hostLabel(proxyUrl);
    // 只要是通过代理成功连上 GitHub，就保存该代理方式为常用方式（下次会先试它；失效则按顺序重来）。
    const prefix = `${PROXY_HEAD}${proxyId}:`;
    proxy.push(
      {
        key: `${prefix}api`,
        url: API_LATEST_URL,
        kind: "api",
        proxyUrl,
        headers: apiHeaders,
        label: `GitHub API（代理 ${proxyLabel}）`,
      },
      {
        key: `${prefix}atom`,
        url: RELEASES_ATOM_URL,
        kind: "atom",
        proxyUrl,
        headers: atomHeaders,
        label: `GitHub Releases（代理 ${proxyLabel}）`,
      },
      {
        key: `${prefix}page`,
        url: RELEASES_LATEST_URL,
        kind: "page",
        proxyUrl,
        headers: htmlHeaders,
        label: `GitHub Releases 页面（代理 ${proxyLabel}）`,
      },
    );
  }

  // 第 3 层：其他 GitHub 入口（不经过镜像，仍属于 GitHub 仓库本身）
  const otherGithub = [
    { key: `${OTHER_GITHUB_HEAD}raw-main`, url: RAW_PACKAGE_URL, kind: "package", headers: packageHeaders, label: "GitHub Raw（main 分支 package.json）" },
    { key: `${OTHER_GITHUB_HEAD}legacy-api`, url: `https://api.github.com/repos/${LEGACY_REPO}/releases/latest`, kind: "api", headers: apiHeaders, label: "GitHub API（旧仓库名入口）" },
    { key: `${OTHER_GITHUB_HEAD}legacy-atom`, url: `https://github.com/${LEGACY_REPO}/releases.atom`, kind: "atom", headers: atomHeaders, label: "GitHub Releases（旧仓库名入口）" },
    { key: `${OTHER_GITHUB_HEAD}legacy-raw`, url: `https://raw.githubusercontent.com/${LEGACY_REPO}/main/package.json`, kind: "package", headers: packageHeaders, label: "GitHub Raw（旧仓库名入口）" },
  ];

  // 第 4 层：第三方 GitHub 加速地址
  const accelerators = [];
  for (const prefix of GITHUB_ACCELERATORS) {
    const label = `GitHub 加速（${hostLabel(prefix)}）`;
    accelerators.push(
      {
        key: `accelerator-atom:${prefix}`,
        url: `${prefix}${RELEASES_ATOM_URL}`,
        kind: "atom",
        headers: atomHeaders,
        label,
      },
      {
        key: `accelerator-api:${prefix}`,
        url: `${prefix}${API_LATEST_URL}`,
        kind: "api",
        headers: apiHeaders,
        label: `${label} API`,
      },
      {
        key: `accelerator-raw:${prefix}`,
        url: `${prefix}${RAW_PACKAGE_URL}`,
        kind: "package",
        headers: packageHeaders,
        label: `${label} package.json`,
      },
    );
  }

  // 第 5 层：镜像仓库 / CDN（最慢，只在前面全部失败后才尝试）
  const mirrors = PACKAGE_MIRRORS.map((mirror) => ({
    key: `package-mirror:${mirror.url}`,
    url: mirror.url,
    kind: "package",
    headers: packageHeaders,
    label: mirror.label,
  }));

  return [direct, proxy, otherGithub, accelerators, mirrors];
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

// 只有「直连 GitHub」或「通过代理连接 GitHub」成功时才保存为常用方式；
// 其他 GitHub 入口 / GitHub 加速地址 / 镜像仓库 都不保存（它们更慢或更不稳定）。
export function isSavableMethod(methodKey) {
  const key = String(methodKey ?? "").trim();
  if (!key) return false;
  // 直连 GitHub（API / Releases Atom / Releases 页面）或通过代理连接 GitHub（含代理的三种入口）。
  return isDirectKey(key) || isProxyKey(key);
}

function isDirectKey(key) {
  return key === DIRECT_HEAD || key === "github-atom" || key === "github-releases-page";
}

function isProxyKey(key) {
  return key.startsWith(PROXY_HEAD) || key.startsWith("github-atom-proxy:") || key.startsWith("github-page-proxy:");
}

// 在一层候选入口中并发尝试，返回最先成功的那个（失败 / 被取消的请求直接忽略）。
async function raceLayer(sources, { fetchImpl, waveSignal, timeoutMs }) {
  if (sources.length === 0) return null;
  const attempts = sources.map(async (source) => {
    const result = await attemptUpdateSource(source, { fetchImpl, waveSignal, timeoutMs });
    if (!result) throw new Error(`${source.label}: 未获取到版本`);
    return result;
  });
  try {
    return await Promise.any(attempts);
  } catch {
    return null;
  }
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

  // 访问顺序严格为：直连 → 代理连接 GitHub → 其他 GitHub 入口 → GitHub 加速地址 → 镜像仓库。
  // waves 的结构：[直连, 代理, 其他 GitHub 入口, 加速地址, 镜像仓库]。
  const waves = buildUpdateWaves({ env, platform });
  const [direct, proxy, otherGithub, accelerators, mirrors] = waves;
  const deadline = now() + TOTAL_DEADLINE_MS;
  const savedKey = String(preferredKey ?? "").trim();
  const savedSource =
    savedKey && isSavableMethod(savedKey) ? waves.flat().find((source) => source.key === savedKey) ?? null : null;
  let winner = null;

  const timeoutFor = () => Math.min(REQUEST_TIMEOUT_MS, Math.max(500, deadline - now()));

  // 1) 先尝试上次保存的「常用方式」（只可能是直连或代理连接 GitHub）。
  if (savedSource) {
    const preferredController = new AbortController();
    winner = await attemptUpdateSource(savedSource, {
      fetchImpl,
      waveSignal: preferredController.signal,
      timeoutMs: timeoutFor(),
    });
    if (winner) {
      logger?.info?.(`[update] 常用方式连接成功：${winner.source}`);
    } else {
      logger?.info?.(`[update] 常用方式不可用（${savedSource.label}），按顺序重新尝试全部获取方式`);
    }
  }

  // 2) 常用方式不可用（或尚未保存）时，按「直连 → 代理 → 其他 GitHub 入口 → GitHub 加速地址 → 镜像仓库」逐层尝试。
  if (!winner) {
    const layers = [
      { name: "直连 GitHub", sources: direct.slice() },
      { name: "代理连接 GitHub", sources: proxy.slice() },
      { name: "其他 GitHub 入口", sources: otherGithub.slice() },
      { name: "GitHub 加速地址", sources: accelerators.slice() },
      { name: "镜像仓库", sources: mirrors.slice() },
    ];
    // 常用方式已单独试过；重头尝试时把对应入口从所在层去掉，避免短时间重复同一个失败请求。
    if (savedSource && isDirectKey(savedSource.key)) {
      layers[0].sources = layers[0].sources.filter((source) => source.key !== savedSource.key);
    }
    if (savedSource && isProxyKey(savedSource.key)) {
      layers[1].sources = layers[1].sources.filter((source) => source.key !== savedSource.key);
    }
    for (const layer of layers) {
      if (now() >= deadline) break;
      if (layer.sources.length === 0) continue;
      const controller = new AbortController();
      const attemptTimeout = timeoutFor();
      try {
        winner = await raceLayer(layer.sources, {
          fetchImpl,
          waveSignal: controller.signal,
          timeoutMs: attemptTimeout,
        });
      } finally {
        controller.abort();
      }
      if (winner) {
        logger?.info?.(`[update] 通过「${layer.name}」获取到版本：${winner.source}`);
        break;
      }
    }
  }

  if (!winner) {
    const failed = failureResult(current, now, "无法获取 GitHub 最新版本");
    logger?.info?.("[update] 所有获取方式均失败，本次隐藏更新入口");
    return failed;
  }

  const comparison = compareVersions(winner.version, current);
  const method = winner.methodKey ?? "";
  const result = {
    ok: true,
    updateAvailable: comparison !== null && comparison > 0,
    currentVersion: current.normalized,
    latestVersion: winner.version.normalized,
    releaseName: winner.releaseName,
    publishedAt: winner.publishedAt,
    releaseUrl: winner.releaseUrl,
    source: winner.source,
    method,
    // 是否属于「直连 / 代理连接 GitHub」的常用方式（其他入口、加速地址、镜像仓库为 false）。
    savable: isSavableMethod(method),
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
    const method = typeof parsed?.method === "string" ? parsed.method.trim() : "";
    // 旧版本可能保存过镜像 / 加速地址等非 GitHub 直连 / 代理方式，这里直接忽略，不再作为常用方式。
    return isSavableMethod(method) ? method : "";
  } catch {
    return "";
  }
}

function removeStoredMethod(storagePath) {
  if (!storagePath) return;
  try {
    if (fs.existsSync(storagePath)) fs.rmSync(storagePath, { force: true });
  } catch {
    // 删除失败不影响本次检查。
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

// 带内存缓存、并发去重与「常用获取方式」持久化：
// 只有通过直连或代理连接 GitHub 仓库成功时才保存常用方式（其他入口 / 加速地址 / 镜像仓库不保存），
// 常用方式失效时按「直连 → 代理 → 其他 GitHub 入口 → GitHub 加速地址 → 镜像仓库」顺序重新尝试。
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
  if (!preferredKey && storagePath) {
    // 清理旧版本遗留的不可保存方式（例如旧版本保存过的镜像 / 加速地址）。
    removeStoredMethod(storagePath);
  }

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
        if (result.ok && result.method && isSavableMethod(result.method) && result.method !== preferredKey) {
          preferredKey = result.method;
          saveStoredMethod(storagePath, result.method, result.source);
          logger?.info?.(`[update] 已保存常用获取方式：${result.source}`);
        } else if (result.ok && result.method && !isSavableMethod(result.method)) {
          logger?.info?.(`[update] ${result.source} 不是直连 / 代理方式，不保存为常用方式（下次仍优先尝试直连 / 代理）`);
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
