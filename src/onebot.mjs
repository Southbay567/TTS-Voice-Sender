import { randomUUID } from "node:crypto";
import { AppError } from "./errors.mjs";

const DEFAULT_ONEBOT_TIMEOUT_MS = 20_000;

function trimTrailingSlash(value) {
  return String(value ?? "").replace(/\/+$/, "");
}

function unwrapActionResponse(payload, action) {
  if (!payload || typeof payload !== "object") {
    throw new AppError(`OneBot ${action} 返回了无法识别的数据`, {
      status: 502,
      code: "ONEBOT_BAD_RESPONSE",
    });
  }
  const hasStatus = typeof payload.status === "string";
  const retcode = payload.retcode == null ? null : Number(payload.retcode);
  const ok = hasStatus
    ? payload.status === "ok" && (retcode === null || retcode === 0)
    : retcode === 0;
  if (!ok) {
    const detail = payload.wording || payload.msg || payload.message || `retcode=${payload.retcode}`;
    throw new AppError(`OneBot ${action} 失败：${detail}`, {
      status: 502,
      code: "ONEBOT_ACTION_FAILED",
      details: { action, retcode: payload.retcode },
    });
  }
  return payload.data ?? null;
}

function extractHttpError(rawText, status) {
  const raw = String(rawText ?? "").trim();
  if (!raw) return `HTTP ${status}`;
  try {
    const data = JSON.parse(raw);
    const detail = data?.wording || data?.msg || data?.message || data?.error;
    if (typeof detail === "string" && detail.trim()) return `${detail.trim()} (HTTP ${status})`;
  } catch {
    // 忽略解析失败，直接截断原文。
  }
  return `HTTP ${status}: ${raw.slice(0, 200)}`;
}

async function httpCall(
  onebot,
  action,
  params,
  { fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_ONEBOT_TIMEOUT_MS, signal } = {},
) {
  if (typeof fetchImpl !== "function") {
    throw new AppError("当前运行环境不支持 fetch", { status: 500, code: "FETCH_UNAVAILABLE" });
  }
  if (!onebot?.httpUrl) {
    throw new AppError("请先填写 OneBot HTTP 地址", { status: 400, code: "ONEBOT_CONFIG_INCOMPLETE" });
  }
  if (signal?.aborted) {
    throw new AppError("OneBot 请求已取消", { status: 499, code: "ONEBOT_ABORTED" });
  }

  const actionUrl = `${trimTrailingSlash(onebot.httpUrl)}/${action}`;
  const accessToken = String(onebot.accessToken ?? "");
  const abortedError = (cause) =>
    new AppError("OneBot 请求已取消", { status: 499, code: "ONEBOT_ABORTED", cause });

  const attempt = async (useQueryToken) => {
    let url = actionUrl;
    const headers = { "Content-Type": "application/json", Accept: "application/json" };
    if (accessToken && !useQueryToken) headers.Authorization = `Bearer ${accessToken}`;
    if (accessToken && useQueryToken) {
      const parsed = new URL(actionUrl);
      parsed.searchParams.set("access_token", accessToken);
      url = parsed.toString();
    }

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const requestSignal = signal ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal;
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(params ?? {}),
        signal: requestSignal,
      });
    } catch (error) {
      if (signal?.aborted) throw abortedError(error);
      if (error?.name === "TimeoutError" || error?.name === "AbortError") {
        throw new AppError("连接 OneBot 超时，请检查地址、Token 和协议端服务是否正常", {
          status: 504,
          code: "ONEBOT_TIMEOUT",
          cause: error,
        });
      }
      throw new AppError("无法连接 OneBot，请确认 HTTP 服务已开启且地址正确", {
        status: 502,
        code: "ONEBOT_UNREACHABLE",
        cause: error,
      });
    }

    let rawText;
    try {
      rawText = await response.text();
    } catch (error) {
      if (signal?.aborted) throw abortedError(error);
      throw error;
    }
    if ((response.status === 401 || response.status === 403) && accessToken && !useQueryToken) {
      return { authRetry: true };
    }
    if (!response.ok) {
      const code = response.status === 401 || response.status === 403 ? "ONEBOT_UNAUTHORIZED" : "ONEBOT_HTTP_ERROR";
      const prefix = code === "ONEBOT_UNAUTHORIZED" ? "OneBot 拒绝了访问，请检查 Access Token" : "OneBot HTTP 请求失败";
      throw new AppError(`${prefix}：${extractHttpError(rawText, response.status)}`, {
        status: 502,
        code,
      });
    }

    try {
      return JSON.parse(rawText);
    } catch {
      throw new AppError(`OneBot ${action} 返回的不是 JSON`, {
        status: 502,
        code: "ONEBOT_BAD_RESPONSE",
      });
    }
  };

  let payload = await attempt(false);
  if (payload?.authRetry) payload = await attempt(true);
  return unwrapActionResponse(payload, action);
}
function decodeWsData(data) {
  if (typeof data === "string") return Promise.resolve(data);
  if (data instanceof ArrayBuffer) return Promise.resolve(Buffer.from(data).toString("utf8"));
  if (ArrayBuffer.isView(data)) {
    return Promise.resolve(Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8"));
  }
  if (data && typeof data.text === "function") return data.text();
  return Promise.resolve(String(data ?? ""));
}

function buildWsUrl(wsUrl, accessToken) {
  const parsed = new URL(wsUrl);
  if (accessToken && !parsed.searchParams.has("access_token")) {
    parsed.searchParams.set("access_token", accessToken);
  }
  return parsed.toString();
}

function wsCall(onebot, action, params, { WebSocketImpl = globalThis.WebSocket, timeoutMs = DEFAULT_ONEBOT_TIMEOUT_MS, signal } = {}) {
  if (typeof WebSocketImpl !== "function") {
    throw new AppError("当前 Node.js 不支持内置 WebSocket，请升级到 Node.js 22 或更高版本", {
      status: 500,
      code: "WEBSOCKET_UNAVAILABLE",
    });
  }
  if (!onebot?.wsUrl) {
    throw new AppError("请先填写 OneBot WebSocket 地址", {
      status: 400,
      code: "ONEBOT_CONFIG_INCOMPLETE",
    });
  }

  return new Promise((resolve, reject) => {
    let socket;
    let settled = false;
    const echo = `tts-sender-${Date.now()}-${randomUUID()}`;

    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      try {
        socket?.close();
      } catch {
        // 忽略关闭错误。
      }
      if (error) reject(error);
      else resolve(value);
    };

    const onAbort = () =>
      finish(new AppError("OneBot 请求已取消", { status: 499, code: "ONEBOT_ABORTED" }));

    const timer = setTimeout(() => {
      finish(
        new AppError("等待 OneBot WebSocket 响应超时，请检查连接地址和 Token", {
          status: 504,
          code: "ONEBOT_TIMEOUT",
        }),
      );
    }, timeoutMs);

    try {
      socket = new WebSocketImpl(buildWsUrl(onebot.wsUrl, String(onebot.accessToken ?? "")));
    } catch (error) {
      finish(
        new AppError("OneBot WebSocket 地址无效或无法创建连接", {
          status: 502,
          code: "ONEBOT_WS_ERROR",
          cause: error,
        }),
      );
      return;
    }

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    socket.addEventListener("open", () => {
      try {
        socket.send(JSON.stringify({ action, params: params ?? {}, echo }));
      } catch (error) {
        finish(
          new AppError("向 OneBot WebSocket 发送请求失败", {
            status: 502,
            code: "ONEBOT_WS_SEND_FAILED",
            cause: error,
          }),
        );
      }
    });

    socket.addEventListener("message", async (event) => {
      let payload;
      try {
        const raw = await decodeWsData(event.data);
        payload = JSON.parse(raw);
      } catch {
        return;
      }
      if (!payload || payload.echo !== echo) return;
      try {
        finish(null, unwrapActionResponse(payload, action));
      } catch (error) {
        finish(error);
      }
    });

    socket.addEventListener("error", () => {
      finish(
        new AppError("无法连接 OneBot WebSocket：请确认填写的是 OneBot「正向 WebSocket 服务端」地址，且服务已开启、Token 正确。若 OneBot 配的是「反向 WebSocket 客户端」，两边都是客户端，无法直接连接；请改用 HTTP API 或正向 WS 服务端。", {
          status: 502,
          code: "ONEBOT_UNREACHABLE",
        }),
      );
    });

    socket.addEventListener("close", (event) => {
      if (!settled) {
        finish(
          new AppError(`OneBot WebSocket 已断开${event?.code ? `（${event.code}）` : ""}`, {
            status: 502,
            code: "ONEBOT_WS_CLOSED",
          }),
        );
      }
    });
  });
}

export async function callOneBot(onebot, action, params = {}, options = {}) {
  if (onebot?.transport === "ws") return wsCall(onebot, action, params, options);
  return httpCall(onebot, action, params, options);
}

export async function sendVoiceViaOneBot(onebot, audio, options = {}) {
  if (!onebot?.targetId) {
    throw new AppError("请先设置要发送到的群聊或私聊", { status: 400, code: "TARGET_REQUIRED" });
  }
  if (!/^\d+$/.test(String(onebot.targetId))) {
    throw new AppError("目标会话 ID 必须是数字", { status: 400, code: "TARGET_INVALID" });
  }
  if (!Buffer.isBuffer(audio) || audio.length === 0) {
    throw new AppError("没有可发送的音频数据", { status: 400, code: "AUDIO_REQUIRED" });
  }

  const isGroup = onebot.targetType === "group";
  const action = isGroup ? "send_group_msg" : "send_private_msg";
  const id = Number(onebot.targetId);
  const message = [
    {
      type: "record",
      data: { file: `base64://${audio.toString("base64")}` },
    },
  ];
  const params = isGroup ? { group_id: id, message } : { user_id: id, message };
  const data = await callOneBot(onebot, action, params, options);
  return {
    action,
    messageId: data?.message_id ?? data?.messageId ?? null,
    raw: data,
  };
}

export async function testOneBotConnection(onebot, options = {}) {
  const login = await callOneBot(onebot, "get_login_info", {}, options);
  const result = {
    ok: true,
    login: {
      userId: login?.user_id != null ? String(login.user_id) : "",
      nickname: String(login?.nickname ?? ""),
    },
    target: null,
    targetWarning: null,
  };

  if (!onebot?.targetId) {
    result.targetWarning = "已连接，但尚未设置目标会话。";
    return result;
  }

  try {
    if (onebot.targetType === "group") {
      const group = await callOneBot(
        onebot,
        "get_group_info",
        { group_id: Number(onebot.targetId), no_cache: false },
        options,
      );
      result.target = {
        type: "group",
        id: String(group?.group_id ?? onebot.targetId),
        name: String(group?.group_name ?? ""),
      };
    } else {
      const user = await getUserInfo(onebot, onebot.targetId, options);
      result.target = {
        type: "user",
        id: user.userId,
        name: user.nickname,
      };
    }
  } catch (error) {
    result.targetWarning = `机器人已连接，但读取目标信息失败：${error instanceof Error ? error.message : String(error)}`;
  }
  return result;
}

export async function getUserInfo(onebot, userId, options = {}) {
  const id = String(userId ?? "").trim();
  if (!/^\d{1,20}$/.test(id)) {
    throw new AppError("QQ 号格式不正确", { status: 400, code: "USER_ID_INVALID" });
  }
  const data = await callOneBot(
    onebot,
    "get_stranger_info",
    { user_id: Number(id), no_cache: false },
    options,
  );
  return {
    userId: String(data?.user_id ?? id),
    nickname: String(data?.nickname ?? data?.nick ?? data?.name ?? data?.remark ?? "").trim(),
  };
}

export async function getFriendList(onebot, options = {}) {
  const data = await callOneBot(onebot, "get_friend_list", {}, options);
  if (!Array.isArray(data)) {
    throw new AppError("OneBot 返回的好友列表格式不正确", {
      status: 502,
      code: "ONEBOT_BAD_FRIEND_LIST",
    });
  }
  return data
    .map((friend) => ({
      userId: String(friend?.user_id ?? friend?.userId ?? friend?.id ?? ""),
      nickname: String(friend?.nickname ?? friend?.nick ?? friend?.name ?? "").trim(),
      remark: String(friend?.remark ?? "").trim(),
    }))
    .filter((friend) => /^\d+$/.test(friend.userId))
    .sort((a, b) => {
      const nameA = a.remark || a.nickname || a.userId;
      const nameB = b.remark || b.nickname || b.userId;
      return nameA.localeCompare(nameB, "zh-CN") || a.userId.localeCompare(b.userId);
    });
}
export async function getGroupList(onebot, options = {}) {
  const data = await callOneBot(onebot, "get_group_list", {}, options);
  if (!Array.isArray(data)) {
    throw new AppError("OneBot 返回的群列表格式不正确", {
      status: 502,
      code: "ONEBOT_BAD_GROUP_LIST",
    });
  }
  return data
    .map((group) => ({
      groupId: String(group?.group_id ?? group?.id ?? ""),
      groupName: String(group?.group_name ?? group?.name ?? ""),
      memberCount: Number.isFinite(Number(group?.member_count)) ? Number(group.member_count) : null,
      maxMemberCount: Number.isFinite(Number(group?.max_member_count)) ? Number(group.max_member_count) : null,
    }))
    .filter((group) => /^\d+$/.test(group.groupId))
    .sort((a, b) => {
      const byName = a.groupName.localeCompare(b.groupName, "zh-CN");
      return byName !== 0 ? byName : a.groupId.localeCompare(b.groupId);
    });
}

