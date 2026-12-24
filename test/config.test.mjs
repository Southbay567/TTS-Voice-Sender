import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ConfigStore, defaultConfig, mergeConfig, publicConfig, MAX_TARGET_HISTORY } from "../src/config.mjs";
import { AppError } from "../src/errors.mjs";
import { PROVIDER_CATALOG, providerIds } from "../src/providers/catalog.mjs";

function tempConfigPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-sender-config-"));
  return { dir, file: path.join(dir, "config.json") };
}

test("默认配置包含 16 家语音服务，默认使用 FishAudio 与 WAV", () => {
  const config = defaultConfig();
  assert.equal(config.tts.provider, "fishaudio");
  assert.equal(Object.keys(config.tts.providers).length, 16);
  assert.deepEqual(Object.keys(config.tts.providers).sort(), [...providerIds()].sort());
  assert.equal(config.tts.providers.fishaudio.format, "wav");
  assert.equal(config.tts.providers.fishaudio.model, "s3-pro-free");
  assert.equal(config.tts.providers.edge.format, "mp3");
  assert.equal(config.tts.providers.custom.format, "wav");
  assert.equal(PROVIDER_CATALOG.length, 16);
});

test("旧版 fish 配置会自动迁移到 tts.providers.fishaudio", () => {
  const legacy = {
    fish: {
      baseUrl: "https://api.fish.audio",
      proxyUrl: "",
      apiKey: "legacy-fish-key",
      referenceId: "legacy-ref",
      model: "s2.1-pro",
      format: "mp3",
      speed: 1.2,
      volume: 2,
    },
    onebot: {
      transport: "http",
      httpUrl: "http://127.0.0.1:3000",
      targetType: "user",
      targetId: "480227640",
      targetName: "小忆",
      targets: {
        group: { targetId: "195946408", targetName: "测试群" },
        user: { targetId: "480227640", targetName: "小忆" },
      },
    },
  };
  const migrated = mergeConfig(defaultConfig(), legacy);
  assert.equal(migrated.tts.provider, "fishaudio");
  assert.equal(migrated.tts.providers.fishaudio.apiKey, "legacy-fish-key");
  assert.equal(migrated.tts.providers.fishaudio.referenceId, "legacy-ref");
  assert.equal(migrated.tts.providers.fishaudio.model, "s2.1-pro");
  assert.equal(migrated.tts.providers.fishaudio.format, "mp3");
  assert.equal(migrated.tts.providers.fishaudio.speed, 1.2);
  assert.equal(migrated.tts.providers.fishaudio.volume, 2);
  assert.equal(migrated.tts.providers.fishaudio.timeoutSec, 60);
  assert.equal(migrated.onebot.targetId, "480227640");
  assert.equal(migrated.onebot.targets.group.targetId, "195946408");

  const view = publicConfig(migrated);
  assert.equal(view.tts.provider, "fishaudio");
  assert.equal(view.tts.providers.fishaudio.hasApiKey, true);
  assert.equal(view.tts.providers.fishaudio.apiKey, undefined);
  assert.equal(view.tts.ready, true);
});

test("ConfigStore 保存密钥并在公开视图中隐藏", () => {
  const { dir, file } = tempConfigPath();
  try {
    const store = new ConfigStore(file);
    store.load();
    assert.equal(store.get().tts.providers.fishaudio.format, "wav");
    assert.equal(publicConfig(store.get()).ready, false);

    const saved = store.savePatch({
      tts: {
        provider: "fishaudio",
        providers: {
          fishaudio: {
            apiKey: "fish-secret",
            referenceId: "voice-ref",
            model: "s3-pro",
            speed: 1.1,
          },
        },
      },
      onebot: {
        transport: "http",
        httpUrl: "http://127.0.0.1:3000/",
        accessToken: "onebot-secret",
        targetType: "group",
        targetId: "123456",
        targetName: "测试群",
      },
    });
    assert.equal(saved.tts.providers.fishaudio.apiKey, "fish-secret");
    assert.equal(saved.onebot.accessToken, "onebot-secret");

    const view = publicConfig(saved);
    assert.equal(view.ready, true);
    assert.equal(view.tts.ready, true);
    assert.equal(view.tts.providers.fishaudio.hasApiKey, true);
    assert.equal(view.tts.providers.fishaudio.apiKey, undefined);
    assert.equal(view.tts.providers.openai.hasApiKey, false);
    assert.equal(view.onebot.hasAccessToken, true);
    assert.equal(view.onebot.accessToken, undefined);
    assert.deepEqual(view.missing, []);

    const reloaded = new ConfigStore(file);
    reloaded.load();
    assert.equal(reloaded.get().tts.providers.fishaudio.apiKey, "fish-secret");
    assert.equal(reloaded.get().onebot.targetName, "测试群");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("空密钥不会覆盖已保存密钥，clearApiKey 可以清除", () => {
  const initial = mergeConfig(defaultConfig(), {
    tts: { provider: "fishaudio", providers: { fishaudio: { apiKey: "keep-me", referenceId: "ref" } } },
    onebot: { accessToken: "keep-token" },
  });
  const kept = mergeConfig(initial, {
    tts: { providers: { fishaudio: { apiKey: "", referenceId: "ref-2" } } },
    onebot: { accessToken: "", targetId: "88" },
  });
  assert.equal(kept.tts.providers.fishaudio.apiKey, "keep-me");
  assert.equal(kept.onebot.accessToken, "keep-token");
  assert.equal(kept.tts.providers.fishaudio.referenceId, "ref-2");

  const cleared = mergeConfig(kept, {
    tts: { providers: { fishaudio: { clearApiKey: true } } },
    onebot: { clearAccessToken: true },
  });
  assert.equal(cleared.tts.providers.fishaudio.apiKey, "");
  assert.equal(cleared.onebot.accessToken, "");
  assert.equal(publicConfig(cleared).tts.ready, false);
});

test("切换语音服务不会互相覆盖各家的配置", () => {
  const openaiSaved = mergeConfig(defaultConfig(), {
    tts: {
      provider: "openai",
      providers: {
        openai: { apiKey: "oai-key", model: "gpt-4o-mini-tts", voice: "coral", format: "mp3" },
        fishaudio: { apiKey: "fish-key", referenceId: "ref-1" },
      },
    },
  });
  assert.equal(openaiSaved.tts.provider, "openai");
  assert.equal(openaiSaved.tts.providers.openai.apiKey, "oai-key");
  assert.equal(openaiSaved.tts.providers.openai.voice, "coral");
  assert.equal(openaiSaved.tts.providers.fishaudio.apiKey, "fish-key");

  const view = publicConfig(openaiSaved);
  assert.equal(view.tts.provider, "openai");
  assert.equal(view.tts.ready, true);
  assert.equal(view.tts.providers.openai.hasApiKey, true);
  assert.equal(view.tts.providers.fishaudio.hasApiKey, true);

  const switched = mergeConfig(openaiSaved, { tts: { provider: "fishaudio" } });
  assert.equal(switched.tts.provider, "fishaudio");
  assert.equal(switched.tts.providers.openai.apiKey, "oai-key");
  assert.equal(switched.tts.providers.openai.voice, "coral");
  assert.equal(switched.tts.providers.fishaudio.apiKey, "fish-key");
});

test("缺少必填项时 publicConfig 会列出当前服务的缺失项", () => {
  const noKey = mergeConfig(defaultConfig(), { tts: { provider: "openai" } });
  const view = publicConfig(noKey);
  assert.equal(view.tts.ready, false);
  assert.ok(view.tts.missing.some((item) => item.includes("OpenAI API Key")));

  const edge = mergeConfig(defaultConfig(), { tts: { provider: "edge" } });
  assert.equal(publicConfig(edge).tts.ready, true);

  const volc = publicConfig(mergeConfig(defaultConfig(), { tts: { provider: "volcengine" } }));
  assert.ok(volc.tts.missing.some((item) => item.includes("AppID")));
  assert.ok(volc.tts.missing.some((item) => item.includes("Access Token")));
  assert.ok(volc.tts.missing.some((item) => item.includes("voice_type")));
});

test("目标 ID 改变时清空旧的显示名称", () => {
  const initial = mergeConfig(defaultConfig(), {
    onebot: { targetId: "111", targetName: "旧群" },
  });
  const changed = mergeConfig(initial, { onebot: { targetId: "222" } });
  assert.equal(changed.onebot.targetName, "");

  // 前端表单会把旧名称一起提交；ID 变化而名称没变时仍应清空旧名称。
  const changedWithForm = mergeConfig(initial, {
    onebot: { targetId: "333", targetName: "旧群" },
  });
  assert.equal(changedWithForm.onebot.targetName, "");

  // 从群列表选择了新群，同时提交了新名称，应保留新名称。
  const selectedNew = mergeConfig(initial, {
    onebot: { targetId: "444", targetName: "新群" },
  });
  assert.equal(selectedNew.onebot.targetName, "新群");
});

test("群聊和私聊目标分开保存，切换类型不会互相覆盖", () => {
  const groupSaved = mergeConfig(defaultConfig(), {
    onebot: { targetType: "group", targetId: "111", targetName: "测试群" },
  });
  assert.equal(groupSaved.onebot.targets.group.targetId, "111");
  assert.equal(groupSaved.onebot.targets.user.targetId, "");

  const userSaved = mergeConfig(groupSaved, {
    onebot: { targetType: "user", targetId: "222", targetName: "测试好友" },
  });
  assert.equal(userSaved.onebot.targetType, "user");
  assert.equal(userSaved.onebot.targetId, "222");
  assert.equal(userSaved.onebot.targets.group.targetId, "111");
  assert.equal(userSaved.onebot.targets.user.targetId, "222");

  const backToGroup = mergeConfig(userSaved, { onebot: { targetType: "group" } });
  assert.equal(backToGroup.onebot.targetType, "group");
  assert.equal(backToGroup.onebot.targetId, "111");
  assert.equal(backToGroup.onebot.targets.user.targetId, "222");

  const view = publicConfig(backToGroup);
  assert.equal(view.onebot.targets.group.targetId, "111");
  assert.equal(view.onebot.targets.user.targetId, "222");
});

test("群聊和私聊目标会记录历史会话并按最近使用排序", () => {
  let cfg = defaultConfig();
  assert.deepEqual(cfg.onebot.targetHistory, { group: [], user: [] });

  cfg = mergeConfig(cfg, { onebot: { targetType: "group", targetId: "111", targetName: "群一" } });
  cfg = mergeConfig(cfg, { onebot: { targetType: "user", targetId: "222", targetName: "好友一" } });
  cfg = mergeConfig(cfg, { onebot: { targetType: "group", targetId: "333", targetName: "群二" } });
  assert.deepEqual(cfg.onebot.targetHistory.group, [
    { targetId: "333", targetName: "群二" },
    { targetId: "111", targetName: "群一" },
  ]);
  assert.deepEqual(cfg.onebot.targetHistory.user, [{ targetId: "222", targetName: "好友一" }]);

  // 重复选择已有会话会移到最前并更新名称
  cfg = mergeConfig(cfg, { onebot: { targetType: "group", targetId: "111", targetName: "群一改名" } });
  assert.deepEqual(cfg.onebot.targetHistory.group.map((item) => item.targetId), ["111", "333"]);
  assert.equal(cfg.onebot.targetHistory.group[0].targetName, "群一改名");

  // 从历史列表直接切换私聊：只带 targetId / targetName 也能更新历史顺序
  cfg = mergeConfig(cfg, { onebot: { targetType: "user", targetId: "222", targetName: "好友一" } });
  assert.equal(cfg.onebot.targetType, "user");
  assert.equal(cfg.onebot.targetId, "222");
  assert.equal(cfg.onebot.targetHistory.user[0].targetId, "222");

  // 历史最多保留 MAX_TARGET_HISTORY 条，最新在前
  for (let i = 0; i < MAX_TARGET_HISTORY + 4; i += 1) {
    cfg = mergeConfig(cfg, { onebot: { targetType: "group", targetId: String(1000 + i), targetName: `群${i}` } });
  }
  assert.equal(cfg.onebot.targetHistory.group.length, MAX_TARGET_HISTORY);
  assert.equal(cfg.onebot.targetHistory.group[0].targetId, String(1000 + MAX_TARGET_HISTORY + 3));

  // 公开视图包含历史，不包含密钥
  const view = publicConfig(cfg);
  assert.equal(view.onebot.targetHistory.group.length, MAX_TARGET_HISTORY);
  assert.equal(view.onebot.targetHistory.user[0].targetName, "好友一");

  // 旧配置没有 targetHistory 时自动补空历史
  const legacy = mergeConfig(defaultConfig(), { onebot: { targetId: "55", targetName: "旧目标" } });
  assert.deepEqual(legacy.onebot.targetHistory.group, [{ targetId: "55", targetName: "旧目标" }]);
  assert.deepEqual(legacy.onebot.targetHistory.user, []);

  // 模拟重启：用 defaultConfig() 作为基础重新合并已保存的配置，历史记录不能丢失
  const reloaded = mergeConfig(defaultConfig(), JSON.parse(JSON.stringify(cfg)));
  assert.deepEqual(
    reloaded.onebot.targetHistory.group.map((item) => item.targetId),
    cfg.onebot.targetHistory.group.map((item) => item.targetId),
  );
  assert.deepEqual(reloaded.onebot.targetHistory.user, [{ targetId: "222", targetName: "好友一" }]);
});

test("重启后从配置文件重新加载不会丢失群聊 / 私聊历史", () => {
  const { dir, file } = tempConfigPath();
  try {
    const store = new ConfigStore(file);
    store.load();
    store.savePatch({ onebot: { targetType: "group", targetId: "111", targetName: "群一" } });
    store.savePatch({ onebot: { targetType: "group", targetId: "333", targetName: "群二" } });
    store.savePatch({ onebot: { targetType: "user", targetId: "222", targetName: "好友一" } });

    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.deepEqual(saved.onebot.targetHistory.group.map((item) => item.targetId), ["333", "111"]);
    assert.deepEqual(saved.onebot.targetHistory.user.map((item) => item.targetId), ["222"]);

    const restarted = new ConfigStore(file);
    restarted.load();
    const view = publicConfig(restarted.get());
    assert.equal(view.onebot.targetType, "user");
    assert.equal(view.onebot.targetId, "222");
    assert.deepEqual(view.onebot.targetHistory.group.map((item) => item.targetId), ["333", "111"]);
    assert.deepEqual(view.onebot.targetHistory.user.map((item) => item.targetId), ["222"]);

    // 重启后继续切换群聊：旧历史仍保留并按最近使用排序
    restarted.savePatch({ onebot: { targetType: "group", targetId: "111", targetName: "群一" } });
    assert.deepEqual(
      publicConfig(restarted.get()).onebot.targetHistory.group.map((item) => item.targetId),
      ["111", "333"],
    );
    assert.deepEqual(publicConfig(restarted.get()).onebot.targetHistory.user.map((item) => item.targetId), ["222"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("语音、OneBot、目标三个分区可以分别保存", () => {
  const { dir, file } = tempConfigPath();
  try {
    const store = new ConfigStore(file);
    store.load();

    store.savePatch({
      tts: {
        provider: "fishaudio",
        providers: { fishaudio: { apiKey: "fish-key", referenceId: "voice-ref", model: "s3-pro", format: "wav" } },
      },
    });
    assert.equal(store.get().tts.providers.fishaudio.apiKey, "fish-key");
    assert.equal(store.get().onebot.targetId, "");
    assert.equal(publicConfig(store.get()).ready, false);

    store.savePatch({ onebot: { transport: "http", httpUrl: "http://127.0.0.1:3000" } });
    assert.equal(store.get().tts.providers.fishaudio.apiKey, "fish-key");
    assert.equal(store.get().onebot.httpUrl, "http://127.0.0.1:3000");
    assert.equal(publicConfig(store.get()).ready, false);

    store.savePatch({ onebot: { targetType: "group", targetId: "123456", targetName: "测试群" } });
    assert.equal(store.get().tts.providers.fishaudio.apiKey, "fish-key");
    assert.equal(publicConfig(store.get()).ready, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("各服务的代理地址支持 HTTP/HTTPS / SOCKS4 / SOCKS5 和认证信息", () => {
  const merged = mergeConfig(defaultConfig(), {
    tts: { providers: { fishaudio: { proxyUrl: "http://user:pass@127.0.0.1:7890/" } } },
  });
  assert.equal(merged.tts.providers.fishaudio.proxyUrl, "http://user:pass@127.0.0.1:7890");
  assert.equal(publicConfig(merged).tts.providers.fishaudio.proxyUrl, "http://user:pass@127.0.0.1:7890");

  const openai = mergeConfig(defaultConfig(), {
    tts: { providers: { openai: { proxyUrl: "https://proxy.example.com:8443" } } },
  });
  assert.equal(openai.tts.providers.openai.proxyUrl, "https://proxy.example.com:8443");

  const socks5 = mergeConfig(defaultConfig(), {
    tts: { providers: { fishaudio: { proxyUrl: "socks5://pxuser:pxpass@127.0.0.1:1080/" } } },
  });
  assert.equal(socks5.tts.providers.fishaudio.proxyUrl, "socks5://pxuser:pxpass@127.0.0.1:1080");
  assert.equal(publicConfig(socks5).tts.providers.fishaudio.proxyUrl, "socks5://pxuser:pxpass@127.0.0.1:1080");

  for (const proxyUrl of [
    "socks4://127.0.0.1:1080",
    "socks4a://127.0.0.1:1080",
    "socks5h://127.0.0.1:1080",
    "socks://127.0.0.1:1080",
  ]) {
    const merged2 = mergeConfig(defaultConfig(), { tts: { providers: { openai: { proxyUrl } } } });
    assert.equal(merged2.tts.providers.openai.proxyUrl, proxyUrl);
  }

  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { fishaudio: { proxyUrl: "socks6://127.0.0.1:1080" } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
});

test("配置校验会拒绝非法 URL、范围、选项、服务和目标 ID", () => {
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { fishaudio: { baseUrl: "ftp://example.com" } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { fishaudio: { speed: 3 } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { fishaudio: { format: "aac" } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { provider: "unknown-tts" } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { openai: { format: "flac" } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { elevenlabs: { stability: 2 } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { onebot: { targetId: "abc" } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { onebot: { transport: "grpc" } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );

  const emptyOptional = mergeConfig(defaultConfig(), { tts: { providers: { elevenlabs: { stability: "" } } } });
  assert.equal(emptyOptional.tts.providers.elevenlabs.stability, "");
});

test("自定义 TTS 配置：保存合法模板与请求头，密钥不回显", () => {
  const template = '{\n  "text": "{{text}}",\n  "voice": "{{voice}}",\n  "speed": {{speed}}\n}';
  const merged = mergeConfig(defaultConfig(), {
    tts: {
      provider: "custom",
      providers: {
        custom: {
          baseUrl: "https://thirdparty.example.com/v1/tts/",
          apiKey: "custom-secret",
          authHeader: "X-API-Key",
          authPrefix: "",
          headersJson: '{"X-App":"demo"}',
          bodyTemplate: template,
          model: "my-model",
          voice: "my-voice",
          format: "wav",
          speed: 1.1,
          audioPath: "data.audio",
        },
      },
    },
  });
  const saved = merged.tts.providers.custom;
  assert.equal(merged.tts.provider, "custom");
  assert.equal(saved.baseUrl, "https://thirdparty.example.com/v1/tts");
  assert.equal(saved.apiKey, "custom-secret");
  assert.equal(saved.authPrefix, "");
  assert.equal(saved.headersJson, '{"X-App":"demo"}');
  assert.equal(saved.bodyTemplate, template);
  assert.equal(saved.format, "wav");
  assert.equal(saved.audioPath, "data.audio");

  const pub = publicConfig(merged);
  assert.equal(pub.tts.ready, true);
  assert.equal(pub.tts.providers.custom.apiKey, undefined);
  assert.equal(pub.tts.providers.custom.hasApiKey, true);
  assert.equal(pub.tts.providers.custom.bodyTemplate, template);
});

test("自定义 TTS 配置：未填写请求地址或模板时提示缺失，非法模板 / 请求头会被拒绝", () => {
  const pub = publicConfig(mergeConfig(defaultConfig(), { tts: { provider: "custom" } }));
  assert.equal(pub.tts.ready, false);
  assert.ok(pub.tts.missing.some((item) => item.includes("请求地址")));
  assert.ok(!pub.tts.missing.some((item) => item.includes("API Key")));

  const emptyTemplate = publicConfig(
    mergeConfig(defaultConfig(), { tts: { provider: "custom", providers: { custom: { bodyTemplate: "" } } } }),
  );
  assert.ok(emptyTemplate.tts.missing.some((item) => item.includes("请求体模板")));

  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { custom: { bodyTemplate: '{"text": "{{unknown}}"}' } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG" && /\{\{unknown\}\}/.test(error.message),
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { custom: { bodyTemplate: '{"text": {{text}}}' } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG" && /JSON/.test(error.message),
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { custom: { headersJson: '["x"]' } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
  assert.throws(
    () => mergeConfig(defaultConfig(), { tts: { providers: { custom: { authHeader: "Bad Header" } } } }),
    (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
  );
});

test("历史记录支持单条删除与一键清空，删除当前目标后不会自动加回", () => {
  const { dir, file } = tempConfigPath();
  try {
    const store = new ConfigStore(file);
    store.load();
    store.savePatch({ onebot: { targetType: "group", targetId: "111", targetName: "群一" } });
    store.savePatch({ onebot: { targetType: "group", targetId: "333", targetName: "群二" } });
    store.savePatch({ onebot: { targetType: "user", targetId: "222", targetName: "好友一" } });
    store.savePatch({ onebot: { targetType: "group", targetId: "333", targetName: "群二" } });
    assert.deepEqual(store.get().onebot.targetHistory.group.map((item) => item.targetId), ["333", "111"]);
    assert.deepEqual(store.get().onebot.targetHistory.user.map((item) => item.targetId), ["222"]);

    // 删除非当前群聊
    store.savePatch({ onebot: { targetHistoryDelete: { type: "group", targetId: "111" } } });
    assert.deepEqual(store.get().onebot.targetHistory.group.map((item) => item.targetId), ["333"]);

    // 删除当前群聊的历史记录：当前目标仍保留，但历史列表里不再自动加回
    store.savePatch({ onebot: { targetHistoryDelete: { type: "group", targetId: "333" } } });
    assert.equal(store.get().onebot.targetId, "333");
    assert.equal(store.get().onebot.targetName, "群二");
    assert.deepEqual(store.get().onebot.targetHistory.group, []);

    // 保存其他分区（TTS / OneBot 连接设置）不会把已删除的当前目标加回历史
    store.savePatch({ tts: { provider: "fishaudio", providers: { fishaudio: { model: "s3-pro" } } } });
    store.savePatch({ onebot: { httpUrl: "http://127.0.0.1:3001" } });
    assert.deepEqual(store.get().onebot.targetHistory.group, []);

    // 重启后依然保持删除状态
    const restarted = new ConfigStore(file);
    restarted.load();
    assert.deepEqual(restarted.get().onebot.targetHistory.group, []);
    assert.deepEqual(restarted.get().onebot.targetHistory.user.map((item) => item.targetId), ["222"]);

    // 一键清空指定类型 / 全部类型
    restarted.savePatch({ onebot: { targetHistoryClear: "user" } });
    assert.deepEqual(restarted.get().onebot.targetHistory, { group: [], user: [] });
    restarted.savePatch({ onebot: { targetType: "group", targetId: "444", targetName: "群四" } });
    restarted.savePatch({ onebot: { targetType: "user", targetId: "555", targetName: "好友五" } });
    restarted.savePatch({ onebot: { targetHistoryClear: "all" } });
    assert.deepEqual(restarted.get().onebot.targetHistory, { group: [], user: [] });
    assert.equal(restarted.get().onebot.targetId, "555");

    // 非法参数会被拒绝
    assert.throws(
      () => mergeConfig(defaultConfig(), { onebot: { targetHistoryDelete: { type: "group", targetId: "abc" } } }),
      (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
    );
    assert.throws(
      () => mergeConfig(defaultConfig(), { onebot: { targetHistoryClear: "nope" } }),
      (error) => error instanceof AppError && error.code === "INVALID_CONFIG",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
