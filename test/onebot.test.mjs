import test from "node:test";
import assert from "node:assert/strict";
import {
  callOneBot,
  sendVoiceViaOneBot,
  getGroupList,
  getFriendList,
  getUserInfo,
  testOneBotConnection,
} from "../src/onebot.mjs";
import { AppError } from "../src/errors.mjs";

const httpOneBot = {
  transport: "http",
  httpUrl: "http://127.0.0.1:3000/",
  wsUrl: "ws://127.0.0.1:3001",
  accessToken: "token-123",
  targetType: "group",
  targetId: "123456",
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("OneBot HTTP 调用使用 Bearer Token 并解析 data", async () => {
  let captured;
  const data = await callOneBot(
    httpOneBot,
    "get_login_info",
    {},
    {
      fetchImpl: async (url, options) => {
        captured = { url, options };
        return jsonResponse({ status: "ok", retcode: 0, data: { user_id: 10001, nickname: "Bot" } });
      },
    },
  );
  assert.equal(captured.url, "http://127.0.0.1:3000/get_login_info");
  assert.equal(captured.options.headers.Authorization, "Bearer token-123");
  assert.equal(data.nickname, "Bot");
});

test("HTTP 401 时会改用 access_token 查询参数重试", async () => {
  const calls = [];
  const data = await callOneBot(
    httpOneBot,
    "get_login_info",
    {},
    {
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        if (calls.length === 1) return jsonResponse({ message: "unauthorized" }, 401);
        return jsonResponse({ status: "ok", retcode: 0, data: { user_id: 1, nickname: "RetryBot" } });
      },
    },
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.headers.Authorization, "Bearer token-123");
  assert.match(calls[1].url, /access_token=token-123/);
  assert.equal(calls[1].options.headers.Authorization, undefined);
  assert.equal(data.nickname, "RetryBot");
});

test("发送群语音会构造 base64://音频 的 record 段", async () => {
  let captured;
  const audio = Buffer.from("fake-audio-bytes");
  const sent = await sendVoiceViaOneBot(
    httpOneBot,
    audio,
    {
      fetchImpl: async (url, options) => {
        captured = { url, body: JSON.parse(options.body) };
        return jsonResponse({ status: "ok", retcode: 0, data: { message_id: 9001 } });
      },
    },
  );
  assert.equal(captured.url, "http://127.0.0.1:3000/send_group_msg");
  assert.equal(captured.body.group_id, 123456);
  assert.equal(captured.body.message.length, 1);
  assert.equal(captured.body.message[0].type, "record");
  assert.equal(captured.body.message[0].data.file, `base64://${audio.toString("base64")}`);
  assert.equal(sent.messageId, 9001);
});

test("发送私聊语音使用 send_private_msg 和 user_id", async () => {
  let captured;
  await sendVoiceViaOneBot(
    { ...httpOneBot, targetType: "user", targetId: "10001" },
    Buffer.from([1, 2, 3]),
    {
      fetchImpl: async (url, options) => {
        captured = { url, body: JSON.parse(options.body) };
        return jsonResponse({ status: "ok", retcode: 0, data: { message_id: 2 } });
      },
    },
  );
  assert.match(captured.url, /send_private_msg$/);
  assert.equal(captured.body.user_id, 10001);
  assert.equal(captured.body.group_id, undefined);
});

test("群列表会映射字段、过滤非法项并排序", async () => {
  const groups = await getGroupList(httpOneBot, {
    fetchImpl: async () =>
      jsonResponse({
        status: "ok",
        retcode: 0,
        data: [
          { group_id: 222, group_name: "B群", member_count: 5, max_member_count: 200 },
          { group_id: "bad", group_name: "坏数据" },
          { group_id: 111, group_name: "A群", member_count: 3, max_member_count: 100 },
        ],
      }),
  });
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map((group) => group.groupId), ["111", "222"]);
  assert.equal(groups[0].groupName, "A群");
  assert.equal(groups[0].memberCount, 3);
});

test("getFriendList 会调用 get_friend_list、提取昵称备注并排序", async () => {
  let captured;
  const friends = await getFriendList(httpOneBot, {
    fetchImpl: async (url, options) => {
      captured = { url, body: JSON.parse(options.body) };
      return jsonResponse({
        status: "ok",
        retcode: 0,
        data: [
          { user_id: 10002, nickname: "乙好友", remark: "" },
          { user_id: 10001, nickname: "甲昵称", remark: "甲备注" },
          { user_id: "bad", nickname: "坏数据" },
        ],
      });
    },
  });
  assert.match(captured.url, /get_friend_list$/);
  assert.deepEqual(captured.body, {});
  assert.equal(friends.length, 2);
  assert.deepEqual(friends[0], { userId: "10001", nickname: "甲昵称", remark: "甲备注" });
  assert.deepEqual(friends[1], { userId: "10002", nickname: "乙好友", remark: "" });
});
test("getUserInfo 会调用 get_stranger_info 并提取昵称", async () => {
  let captured;
  const user = await getUserInfo(
    httpOneBot,
    "10001",
    {
      fetchImpl: async (url, options) => {
        captured = { url, body: JSON.parse(options.body) };
        return jsonResponse({
          status: "ok",
          retcode: 0,
          data: { user_id: 10001, nickname: "测试好友" },
        });
      },
    },
  );
  assert.match(captured.url, /get_stranger_info$/);
  assert.deepEqual(captured.body, { user_id: 10001, no_cache: false });
  assert.deepEqual(user, { userId: "10001", nickname: "测试好友" });
});

test("getUserInfo 会拒绝非法 QQ 号", async () => {
  await assert.rejects(
    () => getUserInfo(httpOneBot, "abc", { fetchImpl: async () => jsonResponse({}) }),
    (error) => error?.code === "USER_ID_INVALID",
  );
});
test("连接测试在 get_group_info 不支持时仍返回登录成功和警告", async () => {
  const result = await testOneBotConnection(httpOneBot, {
    fetchImpl: async (url) => {
      if (url.endsWith("get_login_info")) {
        return jsonResponse({ status: "ok", retcode: 0, data: { user_id: 10001, nickname: "TestBot" } });
      }
      return jsonResponse({ status: "failed", retcode: 1404, wording: "unsupported" });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.login.nickname, "TestBot");
  assert.equal(result.target, null);
  assert.match(result.targetWarning, /get_group_info/);
});

test("正向 WebSocket 使用 access_token 查询参数并通过 echo 匹配响应", async () => {
  class FakeWebSocket {
    static last;
    constructor(url) {
      this.url = url;
      this.listeners = new Map();
      FakeWebSocket.last = this;
      queueMicrotask(() => this.emit("open", {}));
    }
    addEventListener(type, handler) {
      const list = this.listeners.get(type) ?? [];
      list.push(handler);
      this.listeners.set(type, list);
    }
    emit(type, event) {
      for (const handler of this.listeners.get(type) ?? []) handler(event);
    }
    send(raw) {
      const request = JSON.parse(raw);
      assert.equal(request.action, "send_group_msg");
      queueMicrotask(() =>
        this.emit("message", {
          data: JSON.stringify({
            status: "ok",
            retcode: 0,
            data: { message_id: 321 },
            echo: request.echo,
          }),
        }),
      );
    }
    close() {
      this.emit("close", { code: 1000 });
    }
  }

  const result = await sendVoiceViaOneBot(
    { ...httpOneBot, transport: "ws", accessToken: "ws token" },
    Buffer.from("abc"),
    { WebSocketImpl: FakeWebSocket },
  );
  assert.match(FakeWebSocket.last.url, /^ws:\/\/127\.0\.0\.1:3001\/\?access_token=ws\+token$/);
  assert.equal(result.messageId, 321);
});

test("取消信号会中止 OneBot HTTP 请求", async () => {
  const controller = new AbortController();
  let capturedSignal;
  const pending = callOneBot(httpOneBot, "send_group_msg", {}, {
    signal: controller.signal,
    fetchImpl: (url, options) => {
      capturedSignal = options.signal;
      return new Promise((resolve, reject) => {
        options.signal.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(capturedSignal);
  controller.abort();
  await assert.rejects(pending, (error) => error instanceof AppError && error.code === "ONEBOT_ABORTED");
  assert.equal(capturedSignal.aborted, true);
});

test("取消信号会关闭进行中的 OneBot WebSocket 请求", async () => {
  class HangingWebSocket {
    static last;
    constructor(url) {
      this.url = url;
      this.listeners = new Map();
      this.closed = false;
      HangingWebSocket.last = this;
    }
    addEventListener(type, handler) {
      const list = this.listeners.get(type) ?? [];
      list.push(handler);
      this.listeners.set(type, list);
    }
    emit(type, event) {
      for (const handler of this.listeners.get(type) ?? []) handler(event);
    }
    send() {}
    close() {
      this.closed = true;
      this.emit("close", { code: 1000 });
    }
  }

  const controller = new AbortController();
  const pending = callOneBot(
    { ...httpOneBot, transport: "ws" },
    "send_group_msg",
    {},
    { WebSocketImpl: HangingWebSocket, signal: controller.signal },
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(pending, (error) => error instanceof AppError && error.code === "ONEBOT_ABORTED");
  assert.equal(HangingWebSocket.last.closed, true);
});
