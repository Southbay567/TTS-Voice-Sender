export function filterGroups(groups, query) {
  const list = Array.isArray(groups) ? groups : [];
  const tokens = String(query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return list.slice();
  return list.filter((group) => {
    const name = String(group?.groupName ?? "").toLowerCase();
    const id = String(group?.groupId ?? "").toLowerCase();
    return tokens.every((token) => name.includes(token) || id.includes(token));
  });
}

export function formatGroupSearchCount(matched, total, hasQuery) {
  if (!total) return "";
  return hasQuery ? `${matched} / ${total} 个群` : `共 ${total} 个群`;
}
export function filterFriends(friends, query) {
  const list = Array.isArray(friends) ? friends : [];
  const tokens = String(query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return list.slice();
  return list.filter((friend) => {
    const nickname = String(friend?.nickname ?? "").toLowerCase();
    const remark = String(friend?.remark ?? "").toLowerCase();
    const id = String(friend?.userId ?? "").toLowerCase();
    return tokens.every((token) => nickname.includes(token) || remark.includes(token) || id.includes(token));
  });
}

export function formatFriendSearchCount(matched, total, hasQuery) {
  if (!total) return "";
  return hasQuery ? `${matched} / ${total} 个好友` : `共 ${total} 个好友`;
}
