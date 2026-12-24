import fs from "node:fs";
import path from "node:path";
import { AppError } from "./errors.mjs";
import {
  DEFAULT_PROVIDER_ID,
  PROVIDER_CATALOG,
  defaultProvidersConfig,
  getProvider,
} from "./providers/catalog.mjs";
import { validateCustomProviderConfig } from "./providers/custom.mjs";

export const MAX_TEXT_LENGTH = 100;

export function defaultConfig() {
  return {
    tts: {
      provider: DEFAULT_PROVIDER_ID,
      providers: defaultProvidersConfig(),
    },
    onebot: {
      transport: "http",
      httpUrl: "http://127.0.0.1:3000",
      wsUrl: "ws://127.0.0.1:3001",
      accessToken: "",
      targetType: "group",
      targetId: "",
      targetName: "",
      targets: {
        group: { targetId: "", targetName: "" },
        user: { targetId: "", targetName: "" },
      },
      targetHistory: {
        group: [],
        user: [],
      },
    },
  };
}

export const MAX_TARGET_HISTORY = 8;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function boundedString(value, label, maxLength = 500) {
  if (typeof value !== "string") {
    throw new AppError(`${label} 必须是文本`, { status: 400, code: "INVALID_CONFIG" });
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(`${label} 过长（最多 ${maxLength} 个字符）`, {
      status: 400,
      code: "INVALID_CONFIG",
    });
  }
  return trimmed;
}

const PROXY_PROTOCOLS = ["http:", "https:", "socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"];

function normalizeUrl(value, label, protocols, { allowCredentials = false } = {}) {
  const raw = boundedString(value, label, 500);
  if (!raw) return "";
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AppError(`${label} 不是有效的 URL`, { status: 400, code: "INVALID_CONFIG" });
  }
  if (!protocols.includes(parsed.protocol)) {
    throw new AppError(`${label} 必须以 ${protocols.map((p) => `${p}//`).join(" 或 ")} 开头`, {
      status: 400,
      code: "INVALID_CONFIG",
    });
  }
  if (!allowCredentials && (parsed.username || parsed.password)) {
    throw new AppError(`${label} 请不要在 URL 中写入账号密码`, {
      status: 400,
      code: "INVALID_CONFIG",
    });
  }
  parsed.hash = "";
  return parsed.toString().replace(/\/+$/, "");
}

function normalizeNumber(value, label, min, max) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new AppError(`${label} 必须在 ${min} 到 ${max} 之间`, {
      status: 400,
      code: "INVALID_CONFIG",
    });
  }
  return Math.round(number * 100) / 100;
}

function normalizeTargetId(value) {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value !== "string") {
    throw new AppError("目标会话 ID 必须是数字", { status: 400, code: "INVALID_CONFIG" });
  }
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!/^\d{1,20}$/.test(trimmed)) {
    throw new AppError("目标会话 ID 只能填写数字（QQ 号或群号）", {
      status: 400,
      code: "INVALID_CONFIG",
    });
  }
  return trimmed;
}

function normalizeTargetHistory(history) {
  const source = isObject(history) ? history : {};
  const result = { group: [], user: [] };
  for (const type of ["group", "user"]) {
    const list = Array.isArray(source[type]) ? source[type] : [];
    const seen = new Set();
    for (const item of list) {
      if (!isObject(item)) continue;
      let targetId = "";
      try {
        targetId = normalizeTargetId(item.targetId);
      } catch {
        continue;
      }
      if (!targetId || seen.has(targetId)) continue;
      seen.add(targetId);
      const targetName = typeof item.targetName === "string" ? item.targetName.trim().slice(0, 200) : "";
      result[type].push({ targetId, targetName });
      if (result[type].length >= MAX_TARGET_HISTORY) break;
    }
  }
  return result;
}

function cleanFieldLabel(label) {
  return String(label ?? "")
    .replace(/（[^）]*）/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function normalizeProviderConfig(entry, current, patch) {
  const base = { ...entry.defaults, ...(isObject(current) ? current : {}) };
  const prefix = entry.shortName;

  if (patch.clearApiKey === true) {
    base.apiKey = "";
  } else if (typeof patch.apiKey === "string" && patch.apiKey.trim()) {
    base.apiKey = boundedString(patch.apiKey, `${prefix} API Key`, 2000);
  }

  for (const field of entry.fields) {
    if (field.secret) continue;
    if (!Object.hasOwn(patch, field.key)) continue;
    const raw = patch[field.key];
    const label = `${prefix} ${cleanFieldLabel(field.label)}`;

    if (field.type === "url") {
      const protocols = field.key === "proxyUrl" ? PROXY_PROTOCOLS : ["http:", "https:"];
      base[field.key] = normalizeUrl(raw ?? "", label, protocols, { allowCredentials: field.key === "proxyUrl" });
    } else if (field.type === "select") {
      const options = field.options ?? [];
      const match = options.find((option) => String(option.value) === String(raw));
      if (!match) {
        throw new AppError(`${label} 不是可选项`, { status: 400, code: "INVALID_CONFIG" });
      }
      base[field.key] = match.value;
    } else if (field.type === "range" || field.type === "number") {
      if (field.type === "number" && (raw === "" || raw === null || raw === undefined)) {
        base[field.key] = "";
      } else {
        base[field.key] = normalizeNumber(raw, label, field.min ?? -1e9, field.max ?? 1e9);
      }
    } else if (field.type === "checkbox") {
      if (typeof raw !== "boolean") {
        throw new AppError(`${label} 必须是开关值`, { status: 400, code: "INVALID_CONFIG" });
      }
      base[field.key] = raw;
    } else {
      base[field.key] = boundedString(raw ?? "", label, field.maxLength ?? 2000);
    }
  }

  for (const [key, value] of Object.entries(entry.defaults)) {
    if (!Object.hasOwn(base, key)) base[key] = value;
  }
  return base;
}

export function mergeConfig(current, patch, { recordTargetHistory = true } = {}) {
  if (!isObject(patch)) {
    throw new AppError("配置内容格式不正确", { status: 400, code: "INVALID_CONFIG" });
  }

  const base = structuredClone(current ?? defaultConfig());

  if (!isObject(base.tts)) base.tts = { provider: DEFAULT_PROVIDER_ID, providers: {} };
  if (!isObject(base.tts.providers)) base.tts.providers = {};
  for (const entry of PROVIDER_CATALOG) {
    const existing = isObject(base.tts.providers[entry.id]) ? base.tts.providers[entry.id] : {};
    base.tts.providers[entry.id] = { ...entry.defaults, ...existing };
  }
  if (!getProvider(base.tts.provider)) base.tts.provider = DEFAULT_PROVIDER_ID;

  // 兼容旧版 fish 配置：首次加载旧 config.json 或旧客户端补丁时迁移到 tts.providers.fishaudio。
  let ttsPatch = isObject(patch.tts) ? patch.tts : null;
  if (!ttsPatch && isObject(patch.fish)) {
    ttsPatch = { provider: "fishaudio", providers: { fishaudio: patch.fish } };
  }
  const onebotPatch = isObject(patch.onebot) ? patch.onebot : {};

  if (ttsPatch) {
    if (Object.hasOwn(ttsPatch, "provider")) {
      const entry = getProvider(ttsPatch.provider);
      if (!entry) {
        throw new AppError(`不支持的语音合成服务：${ttsPatch.provider}`, {
          status: 400,
          code: "INVALID_CONFIG",
        });
      }
      base.tts.provider = entry.id;
    }
    if (Object.hasOwn(ttsPatch, "providers")) {
      if (!isObject(ttsPatch.providers)) {
        throw new AppError("语音服务配置格式不正确", { status: 400, code: "INVALID_CONFIG" });
      }
      for (const [id, providerPatch] of Object.entries(ttsPatch.providers)) {
        const entry = getProvider(id);
        if (!entry) {
          throw new AppError(`不支持的语音合成服务：${id}`, { status: 400, code: "INVALID_CONFIG" });
        }
        if (!isObject(providerPatch)) {
          throw new AppError(`${entry.shortName} 配置格式不正确`, {
            status: 400,
            code: "INVALID_CONFIG",
          });
        }
        const normalized = normalizeProviderConfig(entry, base.tts.providers[id], providerPatch);
        if (entry.id === "custom") validateCustomProviderConfig(normalized);
        base.tts.providers[id] = normalized;
      }
    }
  }

  if (Object.hasOwn(onebotPatch, "transport")) {
    if (!["http", "ws"].includes(onebotPatch.transport)) {
      throw new AppError("OneBot 连接方式只能是 HTTP 或 WebSocket", {
        status: 400,
        code: "INVALID_CONFIG",
      });
    }
    base.onebot.transport = onebotPatch.transport;
  }
  if (Object.hasOwn(onebotPatch, "httpUrl")) {
    base.onebot.httpUrl = normalizeUrl(onebotPatch.httpUrl, "OneBot HTTP 地址", ["http:", "https:"]);
  }
  if (Object.hasOwn(onebotPatch, "wsUrl")) {
    base.onebot.wsUrl = normalizeUrl(onebotPatch.wsUrl, "OneBot WebSocket 地址", ["ws:", "wss:"]);
  }
  if (onebotPatch.clearAccessToken === true) {
    base.onebot.accessToken = "";
  } else if (typeof onebotPatch.accessToken === "string" && onebotPatch.accessToken.trim()) {
    base.onebot.accessToken = boundedString(onebotPatch.accessToken, "OneBot Access Token", 1000);
  }
  if (!isObject(base.onebot.targets)) base.onebot.targets = {};
  for (const type of ["group", "user"]) {
    const target = base.onebot.targets[type];
    base.onebot.targets[type] = {
      targetId: typeof target?.targetId === "string" ? target.targetId : "",
      targetName: typeof target?.targetName === "string" ? target.targetName : "",
    };
  }
  const baseHistory = normalizeTargetHistory(base.onebot.targetHistory);
  const patchHistory = Object.hasOwn(onebotPatch, "targetHistory")
    ? normalizeTargetHistory(onebotPatch.targetHistory)
    : null;
  if (patchHistory) {
    // 重新加载配置文件时把文件中保存的历史会话合并回来（补丁中的顺序优先，再补充已有历史），
    // 否则启动时只会在下面记录当前目标，之前的历史记录会全部丢失。
    for (const type of ["group", "user"]) {
      const seen = new Set();
      const merged = [];
      for (const item of [...patchHistory[type], ...baseHistory[type]]) {
        if (seen.has(item.targetId)) continue;
        seen.add(item.targetId);
        merged.push(item);
        if (merged.length >= MAX_TARGET_HISTORY) break;
      }
      base.onebot.targetHistory[type] = merged;
    }
  } else {
    base.onebot.targetHistory = baseHistory;
  }

  if (Object.hasOwn(onebotPatch, "targetHistoryDelete")) {
    const removal = onebotPatch.targetHistoryDelete;
    if (!isObject(removal)) {
      throw new AppError("删除历史记录的参数格式不正确", { status: 400, code: "INVALID_CONFIG" });
    }
    const type = String(removal.type ?? "");
    if (!["group", "user"].includes(type)) {
      throw new AppError("历史记录类型只能是群聊或私聊", { status: 400, code: "INVALID_CONFIG" });
    }
    const targetId = normalizeTargetId(removal.targetId);
    if (!targetId) {
      throw new AppError("要删除的历史记录 ID 不能为空", { status: 400, code: "INVALID_CONFIG" });
    }
    base.onebot.targetHistory[type] = base.onebot.targetHistory[type].filter((item) => item.targetId !== targetId);
  }
  if (Object.hasOwn(onebotPatch, "targetHistoryClear")) {
    const scope = onebotPatch.targetHistoryClear;
    if (scope === "all" || scope === true) {
      base.onebot.targetHistory = { group: [], user: [] };
    } else if (scope === "group" || scope === "user") {
      base.onebot.targetHistory[scope] = [];
    } else {
      throw new AppError("清空历史记录的参数不正确", { status: 400, code: "INVALID_CONFIG" });
    }
  }

  const applyTargetPatch = (type, patch) => {
    if (!isObject(patch)) return;
    const target = base.onebot.targets[type];
    const previousName = target.targetName;
    let ignoreUnchangedTargetName = false;
    if (Object.hasOwn(patch, "targetId")) {
      const nextId = normalizeTargetId(patch.targetId);
      const changed = nextId !== target.targetId;
      target.targetId = nextId;
      if (changed) {
        if (!Object.hasOwn(patch, "targetName")) {
          target.targetName = "";
        } else if (String(patch.targetName ?? "").trim() === previousName) {
          // 前端表单总会携带旧的显示名称；目标 ID 变化而名称没变时，视为旧名称并清空。
          target.targetName = "";
          ignoreUnchangedTargetName = true;
        }
      }
    }
    if (Object.hasOwn(patch, "targetName") && !ignoreUnchangedTargetName) {
      target.targetName = boundedString(patch.targetName ?? "", "目标会话名称", 200);
    }
  };

  if (Object.hasOwn(onebotPatch, "targetType")) {
    if (!["group", "user"].includes(onebotPatch.targetType)) {
      throw new AppError("目标类型只能是群聊或私聊", { status: 400, code: "INVALID_CONFIG" });
    }
    base.onebot.targetType = onebotPatch.targetType;
  }

  if (Object.hasOwn(onebotPatch, "targets")) {
    if (!isObject(onebotPatch.targets)) {
      throw new AppError("目标配置格式不正确", { status: 400, code: "INVALID_CONFIG" });
    }
    for (const type of ["group", "user"]) {
      if (!Object.hasOwn(onebotPatch.targets, type)) continue;
      if (!isObject(onebotPatch.targets[type])) {
        throw new AppError("目标配置格式不正确", { status: 400, code: "INVALID_CONFIG" });
      }
      applyTargetPatch(type, onebotPatch.targets[type]);
    }
  } else if (Object.hasOwn(onebotPatch, "targetId") || Object.hasOwn(onebotPatch, "targetName")) {
    // 兼容旧版前端/旧配置：扁平 target 字段写入当前选中的会话类型。
    applyTargetPatch(base.onebot.targetType, onebotPatch);
  }

  base.onebot.targetId = base.onebot.targets[base.onebot.targetType].targetId;
  base.onebot.targetName = base.onebot.targets[base.onebot.targetType].targetName;

  // 记录最近保存/切换过的会话，按最近使用排序（相同 ID 去重并移到最前）。
  // 只有补丁确实涉及发送目标时才记录：保存 TTS / OneBot 设置或删除历史记录时，不会把刚删掉的当前目标又加回来。
  const touchesTarget =
    Object.hasOwn(onebotPatch, "targetType") ||
    Object.hasOwn(onebotPatch, "targets") ||
    Object.hasOwn(onebotPatch, "targetId") ||
    Object.hasOwn(onebotPatch, "targetName");
  if (recordTargetHistory && touchesTarget && base.onebot.targetId) {
    const type = base.onebot.targetType;
    const rest = base.onebot.targetHistory[type].filter((item) => item.targetId !== base.onebot.targetId);
    rest.unshift({ targetId: base.onebot.targetId, targetName: base.onebot.targetName || "" });
    base.onebot.targetHistory[type] = rest.slice(0, MAX_TARGET_HISTORY);
  }

  if (!base.onebot.httpUrl) {
    throw new AppError("OneBot HTTP 地址不能为空", { status: 400, code: "INVALID_CONFIG" });
  }
  if (!base.onebot.wsUrl) {
    throw new AppError("OneBot WebSocket 地址不能为空", { status: 400, code: "INVALID_CONFIG" });
  }

  return base;
}

export function publicConfig(config) {
  const entry = getProvider(config.tts?.provider) ?? getProvider(DEFAULT_PROVIDER_ID);
  const providers = {};
  for (const provider of PROVIDER_CATALOG) {
    const settings = { ...provider.defaults, ...(config.tts?.providers?.[provider.id] ?? {}) };
    const { apiKey, ...rest } = settings;
    providers[provider.id] = { ...rest, hasApiKey: Boolean(apiKey) };
  }

  const active = providers[entry.id];
  const ttsMissing = [];
  for (const field of entry.fields) {
    if (!field.required) continue;
    if (field.secret) {
      if (!active.hasApiKey) ttsMissing.push(`${entry.shortName} ${field.label}`);
    } else if (!String(active[field.key] ?? "").trim()) {
      ttsMissing.push(`${entry.shortName} ${field.label}`);
    }
  }

  const missing = [...ttsMissing];
  if (!config.onebot.targetId) missing.push("目标会话");
  if (config.onebot.transport === "http" && !config.onebot.httpUrl) missing.push("OneBot HTTP 地址");
  if (config.onebot.transport === "ws" && !config.onebot.wsUrl) missing.push("OneBot WebSocket 地址");

  return {
    tts: {
      provider: entry.id,
      providers,
      ready: ttsMissing.length === 0,
      missing: ttsMissing,
    },
    onebot: {
      transport: config.onebot.transport,
      httpUrl: config.onebot.httpUrl,
      wsUrl: config.onebot.wsUrl,
      hasAccessToken: Boolean(config.onebot.accessToken),
      targetType: config.onebot.targetType,
      targetId: config.onebot.targetId,
      targetName: config.onebot.targetName,
      targets: {
        group: {
          targetId: config.onebot.targets?.group?.targetId ?? "",
          targetName: config.onebot.targets?.group?.targetName ?? "",
        },
        user: {
          targetId: config.onebot.targets?.user?.targetId ?? "",
          targetName: config.onebot.targets?.user?.targetName ?? "",
        },
      },
      targetHistory: {
        group: (config.onebot.targetHistory?.group ?? []).map((item) => ({
          targetId: item.targetId,
          targetName: item.targetName ?? "",
        })),
        user: (config.onebot.targetHistory?.user ?? []).map((item) => ({
          targetId: item.targetId,
          targetName: item.targetName ?? "",
        })),
      },
    },
    ready: missing.length === 0,
    missing,
    limits: { maxTextLength: MAX_TEXT_LENGTH },
  };
}

export class ConfigStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.config = defaultConfig();
  }

  load() {
    if (!fs.existsSync(this.filePath)) {
      this.config = defaultConfig();
      return this.get();
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      // 配置文件里已经保存了 targetHistory 时直接以它为准，不再把当前目标自动塞回历史，
      // 这样用户手动删掉当前目标的历史记录后，重启也不会又冒出来。
      const hasSavedTargetHistory = isObject(parsed?.onebot?.targetHistory);
      this.config = mergeConfig(defaultConfig(), parsed, { recordTargetHistory: !hasSavedTargetHistory });
      return this.get();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(`配置文件读取失败：${this.filePath}`, {
        status: 500,
        code: "CONFIG_READ_FAILED",
        cause: error,
      });
    }
  }

  get() {
    return structuredClone(this.config);
  }

  savePatch(patch) {
    const next = mergeConfig(this.config, patch);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    const tempPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(next, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tempPath, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Windows 上 chmod 语义有限，忽略即可。
    }
    this.config = next;
    return this.get();
  }
}
