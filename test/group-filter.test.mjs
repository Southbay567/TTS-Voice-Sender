import test from "node:test";
import assert from "node:assert/strict";
import {
  filterFriends,
  filterGroups,
  formatFriendSearchCount,
  formatGroupSearchCount,
} from "../public/group-filter.js";

test("群聊搜索支持群名、群号和多关键词", () => {
  const groups = [
    { groupId: "123456", groupName: "测试群" },
    { groupId: "888888", groupName: "聊天群" },
  ];
  assert.equal(filterGroups(groups, "测试").length, 1);
  assert.equal(filterGroups(groups, "888").length, 1);
  assert.equal(filterGroups(groups, "测试 123").length, 1);
  assert.equal(filterGroups(groups, "不存在").length, 0);
  assert.equal(formatGroupSearchCount(1, 2, true), "1 / 2 个群");
  assert.equal(formatGroupSearchCount(2, 2, false), "共 2 个群");
});

test("私聊搜索支持 QQ 号、昵称、备注和多关键词", () => {
  const friends = [
    { userId: "10001", nickname: "小明", remark: "张总" },
    { userId: "10002", nickname: "Alice", remark: "" },
  ];
  assert.equal(filterFriends(friends, "10002").length, 1);
  assert.equal(filterFriends(friends, "小明").length, 1);
  assert.equal(filterFriends(friends, "张总").length, 1);
  assert.equal(filterFriends(friends, "alice").length, 1);
  assert.equal(filterFriends(friends, "张总 10001").length, 1);
  assert.equal(filterFriends(friends, "不存在").length, 0);
  assert.equal(formatFriendSearchCount(1, 2, true), "1 / 2 个好友");
  assert.equal(formatFriendSearchCount(2, 2, false), "共 2 个好友");
});
