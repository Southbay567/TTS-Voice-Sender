import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  checkForUpdate,
  collectProxyCandidates,
  compareVersions,
  createUpdateService,
  parseVersion,
} from "../src/update.mjs";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function releasePayload(version) {
  return {
    tag_name: `v${version}`,
    name: `TTS Voice Sender v${version}`,
    html_url: `https://github.com/Southbay567/TTS-Voice-Sender/releases/tag/v${version}`,
    published_at: "2026-12-25T00:00:00Z",
  };
}

const NO_ONLINE_ENV = {};
const TEST_PLATFORM = "linux";

test("更新检查：版本解析与比较支持 v 前缀、预发布后缀", () => {
  assert.equal(parseVersion("v1.3.0")?.normalized, "1.3.0");
  assert.equal(parseVersion("TTS Voice Sender v1.2.6")?.normalized, "1.2.6");
  assert.equal(parseVersion("1.3.0-beta.1")?.prerelease, "beta.1");
  assert.equal(parseVersion("not-a-version"), null);
  assert.equal(compareVersions("1.2.6", "1.3.0"), -1);
  assert.equal(compareVersions("1.3.0", "1.3.0"), 0);
  assert.equal(compareVersions("1.3.1", "1.3.0"), 1);
  assert.equal(compareVersions("2.0.0", "1.9.9"), 1);
  assert.equal(compareVersions("1.3.0-beta.1", "1.3.0"), -1);
});

test("更新检查：GitHub API 直连成功时判断有新版本并给出 Release 链接", async () => {
  const calls = [];
  const result = await checkForUpdate({
    currentVersion: "1.2.6",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url === "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest") {
        return jsonResponse(releasePayload("1.3.0"));
      }
      throw new TypeError("fetch failed");
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.updateAvailable, true);
  assert.equal(result.currentVersion, "1.2.6");
  assert.equal(result.latestVersion, "1.3.0");
  assert.equal(result.source, "GitHub API（直连）");
  assert.equal(result.releaseUrl, "https://github.com/Southbay567/TTS-Voice-Sender/releases/tag/v1.3.0");
  assert.ok(calls.some((call) => call.url === "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest"));
});

test("更新检查：最新版本与当前版本相同或更旧时不提示更新", async () => {
  const same = await checkForUpdate({
    currentVersion: "1.3.0",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    fetchImpl: async () => jsonResponse(releasePayload("1.3.0")),
  });
  assert.equal(same.ok, true);
  assert.equal(same.updateAvailable, false);
  assert.equal(same.latestVersion, "1.3.0");

  const older = await checkForUpdate({
    currentVersion: "1.3.0",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    fetchImpl: async () => jsonResponse(releasePayload("1.2.9")),
  });
  assert.equal(older.ok, true);
  assert.equal(older.updateAvailable, false);
});

test("更新检查：直连失败后自动通过本机代理访问 GitHub API", async () => {
  const attempts = [];
  const result = await checkForUpdate({
    currentVersion: "1.2.6",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    fetchImpl: async (url, options) => {
      attempts.push({ url, hasDispatcher: Boolean(options.dispatcher) });
      if (options.dispatcher && url.startsWith("https://api.github.com/")) {
        return jsonResponse(releasePayload("1.3.0"));
      }
      throw new TypeError("fetch failed");
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.updateAvailable, true);
  assert.match(result.source, /代理 127\.0\.0\.1:7890/);
  assert.ok(attempts.some((call) => call.hasDispatcher && call.url.startsWith("https://api.github.com/")));
});

test("更新检查：直连和代理失败后自动使用镜像仓库 package.json 的版本", async () => {
  const result = await checkForUpdate({
    currentVersion: "1.2.6",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    fetchImpl: async (url) => {
      if (url.includes("cdn.jsdelivr.net/gh/Southbay567/TTS-Voice-Sender@main/package.json")) {
        return jsonResponse({ version: "1.3.0" });
      }
      throw new TypeError("blocked");
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.updateAvailable, true);
  assert.equal(result.latestVersion, "1.3.0");
  assert.match(result.source, /jsDelivr/);
  assert.equal(result.releaseUrl, "https://github.com/Southbay567/TTS-Voice-Sender/releases/tag/v1.3.0");
});

test("更新检查：GitHub 加速地址可从 releases.atom 解析最新版本", async () => {
  const atom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>TTS Voice Sender v1.4.2</title>
    <updated>2027-01-01T00:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Southbay567/TTS-Voice-Sender/releases/tag/v1.4.2"/>
  </entry>
</feed>`;
  const result = await checkForUpdate({
    currentVersion: "1.2.6",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    fetchImpl: async (url) => {
      if (url === "https://gh-proxy.com/https://github.com/Southbay567/TTS-Voice-Sender/releases.atom") {
        return new Response(atom, { status: 200, headers: { "content-type": "application/atom+xml" } });
      }
      throw new TypeError("blocked");
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.updateAvailable, true);
  assert.equal(result.latestVersion, "1.4.2");
  assert.match(result.source, /gh-proxy\.com/);
  assert.equal(result.releaseUrl, "https://github.com/Southbay567/TTS-Voice-Sender/releases/tag/v1.4.2");
});

test("更新检查：所有方式都失败时返回 ok=false 且不提示更新", async () => {
  const result = await checkForUpdate({
    currentVersion: "1.2.6",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.updateAvailable, false);
  assert.equal(result.latestVersion, "");
});

test("更新检查服务：结果缓存、并发去重与强制刷新", async () => {
  let clock = 1_000_000;
  let fetchCount = 0;
  let remoteVersion = "1.3.0";
  const service = createUpdateService({
    currentVersion: "1.2.6",
    env: NO_ONLINE_ENV,
    platform: TEST_PLATFORM,
    now: () => clock,
    fetchImpl: async (url) => {
      fetchCount += 1;
      if (url === "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest") {
        return jsonResponse(releasePayload(remoteVersion));
      }
      throw new TypeError("blocked");
    },
  });

  const [first, second] = await Promise.all([service.check(), service.check()]);
  assert.equal(first.latestVersion, "1.3.0");
  assert.equal(second.latestVersion, "1.3.0");
  assert.equal(first.updateAvailable, true);
  const callsAfterFirst = fetchCount;

  // 缓存期内直接复用结果
  clock += 5 * 60 * 1000;
  const cached = await service.check();
  assert.equal(cached.latestVersion, "1.3.0");
  assert.equal(fetchCount, callsAfterFirst);

  // 超过 TTL 后重新检查
  clock += 10 * 60 * 1000;
  remoteVersion = "1.4.0";
  const refreshed = await service.check();
  assert.equal(refreshed.latestVersion, "1.4.0");
  assert.ok(fetchCount > callsAfterFirst);

  // force 强制刷新
  remoteVersion = "1.5.0";
  const forced = await service.check({ force: true });
  assert.equal(forced.latestVersion, "1.5.0");
});

test("代理候选：支持环境变量 HTTP / SOCKS4 / SOCKS5 代理", () => {
  const proxies = collectProxyCandidates({
    env: {
      HTTPS_PROXY: "http://user:pass@127.0.0.1:8888/",
      ALL_PROXY: "socks5://127.0.0.1:1080",
      HTTP_PROXY: "socks4a://user:pass@127.0.0.1:1081/",
    },
    platform: "linux",
  });
  assert.ok(proxies.includes("http://user:pass@127.0.0.1:8888"));
  assert.ok(proxies.includes("socks5://127.0.0.1:1080"));
  assert.ok(proxies.includes("socks4a://user:pass@127.0.0.1:1081"));
  assert.ok(proxies.includes("http://127.0.0.1:7890"));
});

test("更新检查：访问顺序为 直连 → 代理 → 其他 GitHub 入口 → GitHub 加速地址 → 镜像仓库", async () => {
  const env = { HTTPS_PROXY: "http://127.0.0.1:8888" };
  const atom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>TTS Voice Sender v1.6.0</title>
    <updated>2027-01-01T00:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Southbay567/TTS-Voice-Sender/releases/tag/v1.6.0"/>
  </entry>
</feed>`;

  // 1) 只有加速地址可用：前面四层都被尝试，镜像仓库（第 5 层）不应被请求。
  const seenAccelerator = [];
  const viaAccelerator = await checkForUpdate({
    currentVersion: "1.5.2",
    env,
    platform: "linux",
    fetchImpl: async (url) => {
      seenAccelerator.push(url);
      if (url === "https://gh-proxy.com/https://github.com/Southbay567/TTS-Voice-Sender/releases.atom") {
        return new Response(atom, { status: 200, headers: { "content-type": "application/atom+xml" } });
      }
      throw new TypeError("blocked");
    },
  });
  assert.equal(viaAccelerator.ok, true);
  assert.equal(viaAccelerator.latestVersion, "1.6.0");
  assert.match(viaAccelerator.source, /gh-proxy\.com/);
  assert.equal(viaAccelerator.savable, false, "加速地址方式不应保存为常用方式");
  const accelIdx = seenAccelerator.findIndex((url) => url.includes("gh-proxy.com"));
  assert.ok(accelIdx >= 0);
  assert.equal(seenAccelerator.slice(accelIdx + 1).some((url) => /jsdelivr|statically|gitmirror/.test(url)), false, "加速地址成功后不应再请求镜像仓库");
  assert.equal(seenAccelerator.some((url) => url === "https://raw.githubusercontent.com/Southbay567/TTS-Voice-Sender/main/package.json"), true, "加速前应先尝试其他 GitHub 入口");
  assert.equal(seenAccelerator.some((url) => url === "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest"), true, "应先尝试直连");
  assert.equal(seenAccelerator.some((url) => url === "https://github.com/Southbay567/TTS-Voice-Sender/releases.atom"), true, "应先尝试直连 GitHub 站点");

  // 2) 其他 GitHub 入口（GitHub Raw main 分支 package.json）可用时：加速地址 / 镜像都不应被请求。
  const seenRaw = [];
  const viaRaw = await checkForUpdate({
    currentVersion: "1.5.2",
    env,
    platform: "linux",
    fetchImpl: async (url) => {
      seenRaw.push(url);
      if (url === "https://raw.githubusercontent.com/Southbay567/TTS-Voice-Sender/main/package.json") {
        return jsonResponse({ version: "1.6.2" });
      }
      throw new TypeError("blocked");
    },
  });
  assert.equal(viaRaw.ok, true);
  assert.equal(viaRaw.latestVersion, "1.6.2");
  assert.equal(viaRaw.savable, false);
  assert.equal(seenRaw.some((url) => /gh-proxy|ghproxy|ghfast|moeyy|ghproxy\.cc|gh\.llkk\.cc|jsdelivr|statically|gitmirror/.test(url)), false, "其他 GitHub 入口成功后不应再请求加速地址 / 镜像仓库");
});

test("更新检查：仅直连或代理连接 GitHub 才保存常用方式，镜像 / 加速地址不保存，旧的非直连记录会被清理", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-update-savable-"));
  const storagePath = path.join(tempDir, "update-method.json");
  try {
    let clock = 2_000_000;
    const env = {};
    let mode = "mirror";
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      if (mode === "mirror") {
        if (url.includes("cdn.jsdelivr.net/gh/Southbay567/TTS-Voice-Sender@main/package.json")) {
          return jsonResponse({ version: "1.6.0" });
        }
        throw new TypeError("blocked");
      }
      if (mode === "direct") {
        if (url === "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest") {
          return jsonResponse(releasePayload("1.6.1"));
        }
        throw new TypeError("blocked");
      }
      throw new TypeError("blocked");
    };

    // 旧版本遗留：保存的是镜像方式 → 加载时应忽略并删除。
    fs.writeFileSync(storagePath, JSON.stringify({ method: "package-mirror:https://cdn.jsdelivr.net/gh/Southbay567/TTS-Voice-Sender@main/package.json", source: "jsDelivr 镜像" }));
    const service = createUpdateService({ currentVersion: "1.5.2", fetchImpl, env, platform: "linux", storagePath, now: () => clock });
    assert.equal(fs.existsSync(storagePath), false, "旧的非直连 / 代理常用方式应被清理");

    // 第一次：直连 / 代理 / 其他入口 / 加速地址全失败，最后镜像成功 → 不应保存常用方式。
    const first = await service.check();
    assert.equal(first.ok, true);
    assert.equal(first.latestVersion, "1.6.0");
    assert.match(first.source, /jsDelivr/);
    assert.equal(first.method.startsWith("package-mirror:"), true);
    assert.equal(first.savable, false);
    assert.equal(fs.existsSync(storagePath), false, "镜像方式不应被保存为常用方式");
    assert.equal(/^https:\/\/api\.github\.com\//.test(calls[0]), true, "即使上次镜像成功，下次仍应先尝试直连 GitHub");

    // 第二次：直连成功 → 保存 github-api。
    clock += 10 * 60 * 1000 + 1;
    mode = "direct";
    calls.length = 0;
    const second = await service.check();
    assert.equal(second.ok, true);
    assert.equal(second.latestVersion, "1.6.1");
    assert.equal(second.method, "github-api");
    assert.equal(second.savable, true);
    assert.equal(JSON.parse(fs.readFileSync(storagePath, "utf8")).method, "github-api");
    assert.equal(/^https:\/\/api\.github\.com\//.test(calls[0]), true);

    // 第三次（模拟重启后）：优先使用保存的直连常用方式。
    calls.length = 0;
    const restarted = createUpdateService({ currentVersion: "1.5.2", fetchImpl, env, platform: "linux", storagePath, now: () => clock + 10 * 60 * 1000 + 1 });
    const third = await restarted.check();
    assert.equal(third.method, "github-api");
    assert.equal(calls.length, 1);
    assert.equal(calls[0], "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("更新检查服务：保存成功方式为常用方式，失效时从头尝试全部方式并更新保存", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-update-method-"));
  const storagePath = path.join(tempDir, "update-method.json");
  try {
    let clock = 1_000_000;
    const env = { HTTPS_PROXY: "http://user:pass@127.0.0.1:8888" };
    let mode = "proxy";
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url, dispatcher: Boolean(options.dispatcher) });
      if (url === "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest") {
        if (mode === "proxy" && options.dispatcher) return jsonResponse(releasePayload("1.3.0"));
        if (mode === "direct" && !options.dispatcher) return jsonResponse(releasePayload("1.3.1"));
      }
      throw new TypeError("blocked");
    };

    const service = createUpdateService({
      currentVersion: "1.2.6",
      fetchImpl,
      env,
      platform: "linux",
      storagePath,
      now: () => clock,
    });
    const first = await service.check();
    assert.equal(first.ok, true);
    assert.equal(first.latestVersion, "1.3.0");
    assert.equal(first.method, "github-api-proxy:http://127.0.0.1:8888:api");
    assert.match(first.source, /代理 127\.0\.0\.1:8888/);

    // 保存的常用方式不包含代理账号密码
    const savedText = fs.readFileSync(storagePath, "utf8");
    const saved = JSON.parse(savedText);
    assert.equal(saved.method, "github-api-proxy:http://127.0.0.1:8888:api");
    assert.ok(!savedText.includes("user"));
    assert.ok(!savedText.includes("pass"));

    // 常用方式失效：先尝试保存的代理，失败后从头尝试全部方式，最终直连成功并更新保存
    clock += 10 * 60 * 1000 + 1;
    mode = "direct";
    calls.length = 0;
    const second = await service.check();
    assert.equal(second.ok, true);
    assert.equal(second.latestVersion, "1.3.1");
    assert.equal(second.method, "github-api");
    assert.equal(calls[0].url, "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest");
    assert.equal(calls[0].dispatcher, true, "应优先尝试上次保存的代理方式");
    assert.ok(
      calls.some((call) => call.url === "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest" && !call.dispatcher),
      "常用方式失败后应回退尝试直连",
    );
    assert.equal(JSON.parse(fs.readFileSync(storagePath, "utf8")).method, "github-api");

    // 模拟重启：新服务读取保存的常用方式，直接走直连成功，不再尝试其他方式
    calls.length = 0;
    const restarted = createUpdateService({
      currentVersion: "1.2.6",
      fetchImpl,
      env,
      platform: "linux",
      storagePath,
      now: () => clock + 10 * 60 * 1000 + 1,
    });
    const third = await restarted.check();
    assert.equal(third.ok, true);
    assert.equal(third.method, "github-api");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.github.com/repos/Southbay567/TTS-Voice-Sender/releases/latest");
    assert.equal(calls[0].dispatcher, false);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
