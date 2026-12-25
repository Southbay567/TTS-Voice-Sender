import { filterFriends, filterGroups, formatFriendSearchCount, formatGroupSearchCount } from "./group-filter.js";

const $ = (id) => document.getElementById(id);

const els = {
  ttsStatus: $("tts-status"),
  ttsStatusText: $("tts-status-text"),
  onebotStatus: $("onebot-status"),
  onebotStatusText: $("onebot-status-text"),
  openSettingsTop: $("open-settings-top"),
  openSettingsSide: $("open-settings-side"),
  composeLead: $("compose-lead"),
  targetBanner: $("target-banner"),
  targetBannerKicker: $("target-banner-kicker"),
  targetBannerTitle: $("target-banner-title"),
  targetBannerSubtitle: $("target-banner-subtitle"),
  targetBannerMain: $("target-banner-main"),
  targetEditBtn: $("target-edit-btn"),
  targetHistoryBtn: $("target-history-btn"),
  targetHistoryMenu: $("target-history-menu"),
  targetHistoryClearBtn: $("target-history-clear-btn"),
  historyMenuGroupColumn: $("history-menu-group-column"),
  historyMenuUserColumn: $("history-menu-user-column"),
  historyMenuGroupList: $("history-menu-group-list"),
  historyMenuUserList: $("history-menu-user-list"),
  historyMenuEmpty: $("history-menu-empty"),
  quickTargetTypeBtn: $("quick-target-type-btn"),
  quickTargetTypeLabel: $("quick-target-type-label"),
  sideProvider: $("side-provider"),
  sideTargetType: $("side-target-type"),
  sideTargetName: $("side-target-name"),
  sideTargetId: $("side-target-id"),
  sideModel: $("side-model"),
  sideFormat: $("side-format"),
  sideVoice: $("side-voice"),
  sideSpeed: $("side-speed"),
  transportBadge: $("transport-badge"),
  textInput: $("text-input"),
  charCount: $("char-count"),
  shortcutBtn: $("shortcut-btn"),
  shortcutKeys: $("shortcut-keys"),
  shortcutText: $("shortcut-text"),
  previewBtn: $("preview-btn"),
  sendBtn: $("send-btn"),
  sendBtnLabel: $("send-btn-label"),
  stepInput: $("step-input"),
  stepSynth: $("step-synth"),
  stepSend: $("step-send"),
  queueBox: $("queue-box"),
  queueList: $("queue-list"),
  queueSummary: $("queue-summary"),
  queuePausedBar: $("queue-paused-bar"),
  queuePausedText: $("queue-paused-text"),
  queueRetryBtn: $("queue-retry-btn"),
  queueSkipBtn: $("queue-skip-btn"),
  queuePauseBtn: $("queue-pause-btn"),
  queuePausedFailureActions: $("queue-paused-failure-actions"),
  queuePausedManualActions: $("queue-paused-manual-actions"),
  queueResumeBtn: $("queue-resume-btn"),
  queueClearBtn: $("queue-clear-btn"),
  feedback: $("feedback"),
  feedbackTitle: $("feedback-title"),
  feedbackMessage: $("feedback-message"),
  previewBox: $("preview-box"),
  previewAudio: $("preview-audio"),
  previewMeta: $("preview-meta"),
  previewClose: $("preview-close"),
  settingsModal: $("settings-modal"),
  settingsPanel: $("settings-panel"),
  settingsClose: $("settings-close"),
  settingsForm: $("settings-form"),
  saveCloseSettings: $("save-close-settings"),
  saveCloseLabel: $("save-close-label"),
  cancelCloseSettings: $("cancel-close-settings"),
  groupSearchRow: $("group-search-row"),
  groupSearch: $("group-search"),
  groupSearchCount: $("group-search-count"),
  userPickerRow: $("user-picker-row"),
  userSearchRow: $("user-search-row"),
  userSearch: $("user-search"),
  userSearchCount: $("user-search-count"),
  userSelect: $("user-select"),
  loadUsersBtn: $("load-users-btn"),
  ttsSection: $("tts-settings-section"),
  onebotSection: $("onebot-settings-section"),
  targetSection: $("target-settings-section"),
  providerCount: $("provider-count"),
  providerGrid: $("provider-grid"),
  providerSummary: $("provider-summary"),
  providerSummaryLogo: $("provider-summary-logo"),
  providerSummaryName: $("provider-summary-name"),
  providerSummaryDesc: $("provider-summary-desc"),
  providerDocsLink: $("provider-docs-link"),
  providerFields: $("provider-fields"),
  providerAdvanced: $("provider-advanced"),
  providerAdvancedFields: $("provider-advanced-fields"),
  saveTtsBtn: $("save-tts-btn"),
  saveTtsLabel: $("save-tts-label"),
  ttsSaveStatus: $("tts-save-status"),
  testTtsBtn: $("test-tts-btn"),
  testTtsLabel: $("test-tts-label"),
  ttsTestResult: $("tts-test-result"),
  saveOnebotBtn: $("save-onebot-btn"),
  saveOnebotLabel: $("save-onebot-label"),
  onebotSaveStatus: $("onebot-save-status"),
  saveTargetBtn: $("save-target-btn"),
  saveTargetLabel: $("save-target-label"),
  targetSaveStatus: $("target-save-status"),
  targetHistoryBlock: $("target-history-block"),
  targetHistoryChips: $("target-history-chips"),
  targetHistoryClearChipsBtn: $("target-history-clear-chips-btn"),
  transportHttp: $("transport-http"),
  transportWs: $("transport-ws"),
  httpUrlField: $("http-url-field"),
  wsUrlField: $("ws-url-field"),
  onebotHttpUrl: $("onebot-http-url"),
  onebotWsUrl: $("onebot-ws-url"),
  onebotToken: $("onebot-token"),
  tokenSavedNote: $("token-saved-note"),
  tokenClearRow: $("token-clear-row"),
  clearOnebotToken: $("clear-onebot-token"),
  testOnebotBtn: $("test-onebot-btn"),
  onebotTestResult: $("onebot-test-result"),
  targetGroupRadio: $("target-group-radio"),
  targetUserRadio: $("target-user-radio"),
  groupPickerRow: $("group-picker-row"),
  groupSelect: $("group-select"),
  loadGroupsBtn: $("load-groups-btn"),
  targetIdLabel: $("target-id-label"),
  onebotTargetId: $("onebot-target-id"),
  onebotTargetName: $("onebot-target-name"),
  toast: $("toast"),
  appVersion: $("app-version"),
  updateLink: $("update-link"),
};

const DEFAULT_SEND_LABEL = "确认并发送语音";

const PROVIDER_LOGOS = {
  openai:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.4a5.3 5.3 0 0 1 4.6 2.7 5.3 5.3 0 0 1 1.7 8.5A5.3 5.3 0 0 1 9.3 19a5.3 5.3 0 0 1-4.9-3.2 5.3 5.3 0 0 1 1.7-9.7A5.3 5.3 0 0 1 12 4.4Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  stepfun: "<span>S</span>",
  deepseek: "<span>D</span>",
  mimo: "<span>mi</span>",
  genie: "<span>G</span>",
  edge:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.4" fill="currentColor"/><rect x="13" y="4" width="7" height="7" rx="1.4" fill="currentColor"/><rect x="4" y="13" width="7" height="7" rx="1.4" fill="currentColor"/><rect x="13" y="13" width="7" height="7" rx="1.4" fill="currentColor"/></svg>',
  gsv: "<span>G</span>",
  gsvi:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><text x="12" y="17.5" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor">G</text><circle cx="18.5" cy="6.5" r="2" fill="#4c8dff"/></svg>',
  fishaudio:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12c2.6-4.2 6.1-6.3 10.4-6.3 2.1 0 4 .5 5.3 1.5v9.6c-1.3 1-3.2 1.5-5.3 1.5C10.1 18.3 6.6 16.2 4 12Z" fill="currentColor"/><path d="M4 12 1.8 8.7v6.6L4 12Z" fill="currentColor" opacity=".65"/><circle cx="16.6" cy="10.2" r="1" fill="#fff"/></svg>',
  bailian:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6H4v12h4M16 6h4v12h-4M9.5 12h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  azure: "<span>A</span>",
  minimax:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4M8 6v12M12 9v6M16 5v14M20 10v4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>',
  volcengine:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 19h5l3-6 3 6h5L12 3Z" fill="currentColor"/><path d="M12 10 9.2 15h5.6L12 10Z" fill="#fff" opacity=".85"/></svg>',
  gemini:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8c.7 5 3.7 8 9.2 9.2-5.5 1.2-8.5 4.2-9.2 9.2-.7-5-3.7-8-9.2-9.2 5.5-1.2 8.5-4.2 9.2-9.2Z" fill="currentColor"/></svg>',
  elevenlabs:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="13" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>',
  custom:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="16" cy="7" r="2.2" fill="currentColor"/><circle cx="8" cy="17" r="2.2" fill="currentColor"/></svg>',
};

const state = {
  config: null,
  catalog: [],
  activeProvider: "fishaudio",
  providerDrafts: {},
  providerDirty: {},
  groups: [],
  friends: [],
  processing: false,
  onebotPreflight: false,
  queue: [],
  queueSeq: 0,
  currentQueueId: null,
  currentAbort: null,
  queuePaused: false,
  pausedItemId: null,
  pauseRequested: false,
  previewing: false,
  previewUrl: null,
  previewBlob: null,
  previewText: "",
  quickSendShortcut: { ctrl: true, alt: false, shift: false, meta: false, code: "Enter" },
  recordingShortcut: false,
  testSeq: 0,
  toastTimer: null,
  dirty: { tts: false, onebot: false, target: false },
  savingAll: false,
  switchingTarget: false,
  targetDrafts: {
    group: { targetId: "", targetName: "" },
    user: { targetId: "", targetName: "" },
  },
  activeTargetType: "group",
  privateLookupTimer: null,
  privateLookupSeq: 0,
};

function setStatus(element, textElement, status, text) {
  element.dataset.state = status;
  textElement.textContent = text;
}

function setStep(element, status) {
  element.dataset.state = status;
}

function resetSteps() {
  setStep(els.stepInput, "idle");
  setStep(els.stepSynth, "idle");
  setStep(els.stepSend, "idle");
}

function formatMs(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return "-";
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)} s`;
}

function formatSpeed(value) {
  return `${Number(value).toFixed(2)}×`;
}

function formatVolume(value) {
  const number = Number(value);
  return `${number > 0 ? "+" : ""}${number} dB`;
}

function shortenReference(value) {
  const text = String(value ?? "").trim();
  if (!text) return "未填写";
  if (text.length <= 24) return text;
  return `${text.slice(0, 8)}…${text.slice(-4)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function targetDisplayName(onebot) {
  if (!onebot?.targetId) return "";
  if (onebot.targetName) return onebot.targetName;
  return onebot.targetType === "group" ? `群 ${onebot.targetId}` : `QQ ${onebot.targetId}`;
}

function targetTypeLabel(type) {
  return type === "group" ? "群聊" : "私聊";
}

function formatLabel(format) {
  const value = String(format ?? "wav").toLowerCase();
  if (value === "wav") return "WAV";
  if (value === "mp3") return "MP3";
  if (value === "opus" || value === "ogg") return "OPUS";
  return value.toUpperCase();
}

function catalogEntry(id = state.activeProvider) {
  return state.catalog.find((entry) => entry.id === id) ?? null;
}

function activeProviderEntry() {
  return catalogEntry(state.activeProvider) ?? state.catalog[0] ?? null;
}

function providerLogoInner(id) {
  return PROVIDER_LOGOS[id] ?? `<span>${escapeHtml(String(id).slice(0, 2).toUpperCase())}</span>`;
}

function formatFieldValue(field, value) {
  if (field.type === "range" || field.type === "number") {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value ?? "");
    if (field.unit === "x") return `${number.toFixed(2)}×`;
    if (field.unit === "dB") return formatVolume(number);
    if (field.unit) return `${number}${field.unit}`;
    return String(number);
  }
  return String(value ?? "");
}

function providerDisplayInfo(entry, settings) {
  if (!entry) return { model: "—", voice: "未填写", speed: "—", format: "WAV" };
  const merged = { ...entry.defaults, ...(settings ?? {}) };
  const model = merged.model || merged.voiceName || merged.voiceId || merged.character || "—";
  const voice =
    merged.referenceId ||
    merged.voice ||
    merged.voiceName ||
    merged.voiceId ||
    merged.voiceType ||
    merged.character ||
    "—";
  const speedRaw = merged.speed ?? merged.speedFactor ?? merged.speedRatio ?? merged.rate;
  let speed = "—";
  if (typeof speedRaw === "number" && Number.isFinite(speedRaw)) {
    speed = formatSpeed(speedRaw);
  } else if (typeof speedRaw === "string" && speedRaw.trim()) {
    speed = speedRaw.trim();
  }
  return {
    model: String(model),
    voice: shortenReference(voice),
    voiceFull: String(voice),
    speed,
    format: formatLabel(merged.format),
  };
}

function defaultProviderDraft(entry) {
  return { ...entry.defaults, apiKey: "", clearApiKey: false, hasApiKey: false };
}

function loadProviderDraftsFromConfig(tts) {
  const drafts = {};
  for (const entry of state.catalog) {
    const saved = tts?.providers?.[entry.id] ?? {};
    drafts[entry.id] = {
      ...entry.defaults,
      ...saved,
      apiKey: "",
      clearApiKey: false,
      hasApiKey: Boolean(saved.hasApiKey),
    };
  }
  state.providerDrafts = drafts;
  state.providerDirty = {};
  const savedProvider = tts?.provider;
  state.activeProvider = state.catalog.some((entry) => entry.id === savedProvider)
    ? savedProvider
    : state.catalog[0]?.id ?? "fishaudio";
}

function renderProviderGrid() {
  if (!els.providerGrid) return;
  els.providerCount.textContent = `共 ${state.catalog.length} 家`;
  els.providerGrid.innerHTML = state.catalog
    .map((entry) => {
      const active = entry.id === state.activeProvider;
      return (
        `<button type="button" class="provider-card${active ? " is-active" : ""}" data-provider="${escapeAttr(entry.id)}" role="radio" aria-checked="${active}" title="${escapeAttr(entry.description)}">` +
        `<span class="provider-logo" data-logo="${escapeAttr(entry.id)}" aria-hidden="true">${providerLogoInner(entry.id)}</span>` +
        `<span class="provider-card-name">${escapeHtml(entry.name)}</span>` +
        `</button>`
      );
    })
    .join("");
}

function renderProviderSummary() {
  const entry = activeProviderEntry();
  if (!entry) return;
  els.providerSummaryLogo.dataset.logo = entry.id;
  els.providerSummaryLogo.innerHTML = providerLogoInner(entry.id);
  els.providerSummaryName.textContent = entry.name;
  els.providerSummaryDesc.textContent = entry.description;
  if (entry.docsUrl) {
    els.providerDocsLink.href = entry.docsUrl;
    els.providerDocsLink.textContent = entry.docsLabel || "查看文档";
    els.providerDocsLink.hidden = false;
  } else {
    els.providerDocsLink.hidden = true;
  }
}

function fieldHtml(entry, field, draft) {
  const id = `pf-${entry.id}-${field.key}`;
  const span = field.span === 2 ? " span-2" : "";
  const raw = draft[field.key];
  const help = field.help ? `<span class="field-help">${field.help}</span>` : "";

  if (field.type === "checkbox") {
    const checked = raw ? " checked" : "";
    return (
      `<div class="field${span}">` +
      `<label class="check-line" for="${id}"><input id="${id}" type="checkbox" data-field="${escapeAttr(field.key)}"${checked}><span>${escapeHtml(field.label)}</span></label>` +
      `${help}</div>`
    );
  }

  let control = "";
  if (field.type === "select") {
    const options = (field.options ?? [])
      .map(
        (option) =>
          `<option value="${escapeAttr(option.value)}"${String(raw) === String(option.value) ? " selected" : ""}>${escapeHtml(option.label)}</option>`,
      )
      .join("");
    control = `<select id="${id}" data-field="${escapeAttr(field.key)}">${options}</select>`;
  } else if (field.type === "range") {
    const value = Number(raw ?? field.min ?? 0);
    const left = field.scale?.[0] ?? `${field.min}${field.unit ?? ""}`;
    const right = field.scale?.[1] ?? `${field.max}${field.unit ?? ""}`;
    control =
      `<input id="${id}" type="range" data-field="${escapeAttr(field.key)}" min="${field.min}" max="${field.max}" step="${field.step ?? 1}" value="${value}">` +
      `<div class="range-scale"><span>${escapeHtml(left)}</span><span>${escapeHtml(right)}</span></div>`;
  } else if (field.type === "textarea") {
    const value = raw === undefined || raw === null ? "" : String(raw);
    const maxLength = field.maxLength ? ` maxlength="${field.maxLength}"` : "";
    control =
      `<textarea id="${id}" data-field="${escapeAttr(field.key)}" rows="${field.rows ?? 5}" spellcheck="false" autocomplete="off" placeholder="${escapeAttr(field.placeholder ?? "")}"${maxLength}>` +
      `${escapeHtml(value)}</textarea>`;
  } else if (field.type === "password") {
    const hasSaved = Boolean(draft.hasApiKey);
    const placeholder = hasSaved ? "已保存，留空保持不变" : field.placeholder ?? "";
    const value = draft.apiKey ? escapeAttr(draft.apiKey) : "";
    control =
      `<input id="${id}" type="password" data-field="${escapeAttr(field.key)}" value="${value}" autocomplete="off" placeholder="${escapeAttr(placeholder)}"${draft.clearApiKey ? " disabled" : ""}>` +
      (hasSaved
        ? `<label class="check-line"><input type="checkbox" data-clear-secret${draft.clearApiKey ? " checked" : ""}><span>清除已保存的 ${escapeHtml(field.label)}</span></label>`
        : "");
  } else {
    const type = field.type === "number" ? "number" : field.type === "url" ? "url" : "text";
    const value = raw === undefined || raw === null ? "" : String(raw);
    const listId = `dl-${entry.id}-${field.key}`;
    const list = field.list?.length ? ` list="${listId}"` : "";
    const datalist = field.list?.length
      ? `<datalist id="${listId}">${field.list.map((item) => `<option value="${escapeAttr(item)}"></option>`).join("")}</datalist>`
      : "";
    const attrs =
      field.type === "number"
        ? ` min="${field.min ?? ""}" max="${field.max ?? ""}" step="${field.step ?? "any"}"`
        : "";
    control =
      `<input id="${id}" type="${type}" data-field="${escapeAttr(field.key)}" value="${escapeAttr(value)}" autocomplete="off" placeholder="${escapeAttr(field.placeholder ?? "")}"${list}${attrs}>${datalist}`;
  }

  const savedNote = field.type === "password" && draft.hasApiKey ? '<em class="saved-note">已保存</em>' : "";
  const output =
    field.type === "range"
      ? `<output data-output="${escapeAttr(field.key)}">${escapeHtml(formatFieldValue(field, raw ?? field.min))}</output>`
      : "";
  return `<div class="field${span}"><label class="field-label" for="${id}">${escapeHtml(field.label)}${savedNote}${output}</label>${control}${help}</div>`;
}

function renderProviderFields() {
  const entry = activeProviderEntry();
  if (!entry) return;
  if (!state.providerDrafts[entry.id]) state.providerDrafts[entry.id] = defaultProviderDraft(entry);
  const draft = state.providerDrafts[entry.id];
  const main = entry.fields.filter((field) => !field.advanced);
  const advanced = entry.fields.filter((field) => field.advanced);
  els.providerFields.innerHTML = main.map((field) => fieldHtml(entry, field, draft)).join("");
  els.providerAdvancedFields.innerHTML = advanced.map((field) => fieldHtml(entry, field, draft)).join("");
  els.providerAdvanced.hidden = advanced.length === 0;
  els.providerAdvanced.open = false;
  const summary = els.providerAdvanced.querySelector("summary");
  if (summary) summary.textContent = entry.advancedLabel || "高级设置（API 地址 / 代理 / 超时）";
}

function readProviderForm() {
  const entry = activeProviderEntry();
  if (!entry) return;
  const draft = state.providerDrafts[entry.id] ?? defaultProviderDraft(entry);
  const fieldMap = new Map(entry.fields.map((field) => [field.key, field]));
  for (const container of [els.providerFields, els.providerAdvancedFields]) {
    for (const input of container.querySelectorAll("[data-field]")) {
      const field = fieldMap.get(input.dataset.field);
      if (!field) continue;
      if (field.type === "checkbox") {
        draft[field.key] = input.checked;
      } else if (field.type === "range" || field.type === "number") {
        if (field.type === "number" && input.value.trim() === "") {
          draft[field.key] = "";
        } else {
          const number = Number(input.value);
          draft[field.key] = Number.isFinite(number) ? number : field.min ?? 0;
        }
      } else {
        draft[field.key] = input.value;
      }
    }
    const clearBox = container.querySelector("[data-clear-secret]");
    if (clearBox) draft.clearApiKey = clearBox.checked;
  }
  state.providerDrafts[entry.id] = draft;
}

function updateProviderOutputs() {
  const entry = activeProviderEntry();
  if (!entry) return;
  const fieldMap = new Map(entry.fields.map((field) => [field.key, field]));
  for (const container of [els.providerFields, els.providerAdvancedFields]) {
    for (const input of container.querySelectorAll('input[type="range"][data-field]')) {
      const field = fieldMap.get(input.dataset.field);
      const output = input.closest(".field")?.querySelector("output");
      if (field && output) output.textContent = formatFieldValue(field, input.value);
    }
  }
}

function handleProviderFormEvent(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (!target.matches("[data-field], [data-clear-secret]")) return;
  const entry = activeProviderEntry();
  if (!entry) return;
  if (target.matches("[data-clear-secret]")) {
    const password = target.closest(".field")?.querySelector('input[type="password"]');
    if (password) {
      password.disabled = target.checked;
      if (target.checked) password.value = "";
    }
  }
  readProviderForm();
  updateProviderOutputs();
  state.providerDirty[entry.id] = true;
  markSectionDirty("tts", els.ttsSaveStatus);
  clearTtsTestResult();
}

function handleProviderGridClick(event) {
  const card = event.target instanceof HTMLElement ? event.target.closest("[data-provider]") : null;
  if (!card) return;
  const nextId = card.dataset.provider;
  if (!nextId || nextId === state.activeProvider || !catalogEntry(nextId)) return;
  readProviderForm();
  state.activeProvider = nextId;
  renderProviderGrid();
  renderProviderSummary();
  renderProviderFields();
  markSectionDirty("tts", els.ttsSaveStatus);
  clearTtsTestResult();
}

function findFirstMissingProviderInput() {
  const entry = activeProviderEntry();
  if (!entry) return null;
  const draft = state.providerDrafts[entry.id] ?? {};
  for (const field of entry.fields) {
    if (!field.required) continue;
    let filled;
    if (field.secret) {
      filled = Boolean(draft.apiKey) || (Boolean(draft.hasApiKey) && !draft.clearApiKey);
    } else {
      filled = Boolean(String(draft[field.key] ?? "").trim());
    }
    if (filled) continue;
    if (field.advanced) els.providerAdvanced.open = true;
    const input = document.getElementById(`pf-${entry.id}-${field.key}`);
    if (input) return input;
  }
  return null;
}

function targetDraftsFromConfig(onebot) {
  const activeType = onebot?.targetType === "user" ? "user" : "group";
  const group = onebot?.targets?.group ?? {};
  const user = onebot?.targets?.user ?? {};
  return {
    group: {
      targetId: String(group.targetId ?? (activeType === "group" ? onebot?.targetId ?? "" : "")),
      targetName: String(group.targetName ?? (activeType === "group" ? onebot?.targetName ?? "" : "")),
    },
    user: {
      targetId: String(user.targetId ?? (activeType === "user" ? onebot?.targetId ?? "" : "")),
      targetName: String(user.targetName ?? (activeType === "user" ? onebot?.targetName ?? "" : "")),
    },
  };
}

function loadTargetDraftsFromConfig(onebot) {
  state.targetDrafts = targetDraftsFromConfig(onebot);
  state.activeTargetType = onebot?.targetType === "user" ? "user" : "group";
}

function syncTargetInputsToDraft() {
  const type = state.activeTargetType === "user" ? "user" : "group";
  state.targetDrafts[type] = {
    targetId: els.onebotTargetId.value.trim(),
    targetName: els.onebotTargetName.value.trim(),
  };
  updateTargetHistoryHighlight();
}

function loadTargetInputs(type) {
  const draft = state.targetDrafts[type] ?? { targetId: "", targetName: "" };
  els.onebotTargetId.value = draft.targetId || "";
  els.onebotTargetName.value = draft.targetName || "";
}

function cancelPrivateNameLookup() {
  clearTimeout(state.privateLookupTimer);
  state.privateLookupTimer = null;
  state.privateLookupSeq += 1;
}

async function lookupPrivateName(userId) {
  const seq = ++state.privateLookupSeq;
  try {
    const data = await apiJson("/api/onebot/user", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
    if (seq !== state.privateLookupSeq) return;
    if (state.activeTargetType !== "user") return;
    if (els.onebotTargetId.value.trim() !== userId) return;
    const nickname = String(data?.nickname ?? "").trim();
    if (!nickname) return;
    const changed = els.onebotTargetName.value.trim() !== nickname;
    els.onebotTargetName.value = nickname;
    state.targetDrafts.user = { targetId: userId, targetName: nickname };
    if (changed) {
      markSectionDirty("target", els.targetSaveStatus);
      showToast(`已填入 QQ 昵称：${nickname}`);
    }
  } catch {
    // 查询失败时保留手动填写的会话名称，不打断设置流程。
  }
}

function schedulePrivateNameLookup() {
  if (state.activeTargetType !== "user") return;
  clearTimeout(state.privateLookupTimer);
  state.privateLookupSeq += 1;
  const userId = els.onebotTargetId.value.trim();
  if (!/^\d{5,20}$/.test(userId)) return;
  const scheduledSeq = state.privateLookupSeq;
  state.privateLookupTimer = setTimeout(() => {
    if (scheduledSeq !== state.privateLookupSeq) return;
    void lookupPrivateName(userId);
  }, 450);
}

function lookupPrivateNameNow() {
  if (state.activeTargetType !== "user") return;
  clearTimeout(state.privateLookupTimer);
  state.privateLookupSeq += 1;
  const userId = els.onebotTargetId.value.trim();
  if (!/^\d{5,20}$/.test(userId)) return;
  void lookupPrivateName(userId);
}

function handleTargetTypeChange() {
  const nextType = selectedTargetType();
  if (nextType === state.activeTargetType) {
    updateTargetTypeFields();
    return;
  }
  syncTargetInputsToDraft();
  state.activeTargetType = nextType;
  loadTargetInputs(nextType);
  updateTargetTypeFields();
  if (nextType === "group") {
    cancelPrivateNameLookup();
    resetGroupSelect();
  } else {
    resetUserSelect();
    if (!state.targetDrafts.user.targetName) lookupPrivateNameNow();
  }
  markSectionDirty("target", els.targetSaveStatus);
  renderTargetHistory();
}

function savedTargetOfType(type) {
  const onebot = state.config?.onebot;
  const target = onebot?.targets?.[type];
  return {
    targetId: String(target?.targetId ?? ""),
    targetName: String(target?.targetName ?? ""),
  };
}

async function handleQuickTargetSwitch() {
  if (!state.config || state.switchingTarget || state.processing || state.queuePaused) return;
  closeTargetHistoryMenu();
  const currentType = state.config.onebot.targetType === "user" ? "user" : "group";
  const nextType = currentType === "group" ? "user" : "group";
  const nextLabel = targetTypeLabel(nextType);
  const nextTarget = savedTargetOfType(nextType);

  if (!nextTarget.targetId) {
    openSettings({ targetType: nextType });
    showToast(`还没有保存${nextLabel}目标，请先填写并保存`);
    return;
  }

  state.switchingTarget = true;
  els.quickTargetTypeBtn.disabled = true;
  try {
    const data = await apiJson("/api/config", {
      method: "PUT",
      body: JSON.stringify({ onebot: { targetType: nextType } }),
    });
    applySavedConfig(data.config, "target");
    showToast(`已切换到${nextLabel}：${targetDisplayName(data.config.onebot)}`);
  } catch (error) {
    showToast(error.message || "切换发送目标失败");
  } finally {
    state.switchingTarget = false;
    setBusyControls();
  }
}

async function apiJson(url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const response = await fetch(url, { ...options, headers });
  const contentType = String(response.headers.get("content-type") ?? "");
  let data = null;
  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => null);
  } else {
    data = await response.text().catch(() => "");
  }
  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      (typeof data === "string" && data.trim() ? data.trim().slice(0, 200) : "") ||
      `请求失败（${response.status}）`;
    const error = new Error(message);
    error.code = data?.error?.code ?? "REQUEST_FAILED";
    error.status = response.status;
    throw error;
  }
  return data;
}

function targetHistoryFor(type) {
  const list = state.config?.onebot?.targetHistory?.[type];
  return Array.isArray(list) ? list : [];
}

function historyItemLabel(item, type) {
  if (item.targetName) return item.targetName;
  return type === "group" ? `群 ${item.targetId}` : `QQ ${item.targetId}`;
}

function renderTargetHistoryMenu() {
  if (!els.targetHistoryBtn || !els.targetHistoryMenu) return;
  const onebot = state.config?.onebot;
  const group = targetHistoryFor("group");
  const user = targetHistoryFor("user");
  const hasAny = group.length + user.length > 0;
  els.targetHistoryBtn.hidden = !hasAny;
  if (!hasAny) {
    closeTargetHistoryMenu();
    return;
  }
  const currentType = onebot?.targetType === "user" ? "user" : "group";
  const currentId = String(onebot?.targetId ?? "");
  const renderItem = (item, type) => {
    const current = type === currentType && item.targetId === currentId;
    const label = historyItemLabel(item, type);
    return (
      `<div class="history-menu-entry">` +
      `<button type="button" class="history-menu-item${current ? " is-current" : ""}" data-history-type="${escapeAttr(type)}" data-history-id="${escapeAttr(item.targetId)}" data-history-name="${escapeAttr(item.targetName || "")}" title="${escapeAttr(`${label}（${item.targetId}）`)}">` +
      `<span class="history-menu-item-name">${escapeHtml(label)}</span>` +
      `<span class="history-menu-item-id">${type === "group" ? "群" : "QQ"} ${escapeHtml(item.targetId)}</span>` +
      `${current ? '<span class="history-menu-item-current">当前</span>' : ""}` +
      `</button>` +
      `<button type="button" class="history-remove-btn" data-history-remove-type="${escapeAttr(type)}" data-history-remove-id="${escapeAttr(item.targetId)}" title="删除这条历史记录" aria-label="删除历史记录：${escapeAttr(label)}">×</button>` +
      `</div>`
    );
  };
  els.historyMenuGroupColumn.hidden = group.length === 0;
  els.historyMenuUserColumn.hidden = user.length === 0;
  els.historyMenuGroupList.innerHTML = group.map((item) => renderItem(item, "group")).join("");
  els.historyMenuUserList.innerHTML = user.map((item) => renderItem(item, "user")).join("");
  els.historyMenuEmpty.hidden = hasAny;
}
function closeTargetHistoryMenu() {
  if (!els.targetHistoryMenu) return;
  els.targetHistoryMenu.hidden = true;
  els.targetHistoryBtn?.setAttribute("aria-expanded", "false");
}

function handleTargetHistoryButtonClick() {
  if (!state.config || state.switchingTarget || state.processing || state.queuePaused) return;
  if (!els.targetHistoryMenu.hidden) {
    closeTargetHistoryMenu();
    return;
  }
  renderTargetHistoryMenu();
  els.targetHistoryMenu.hidden = false;
  els.targetHistoryBtn.setAttribute("aria-expanded", "true");
}

async function switchToHistoryTarget(type, targetId, targetName) {
  if (!state.config || state.switchingTarget || state.processing || state.queuePaused) return;
  closeTargetHistoryMenu();
  state.switchingTarget = true;
  setBusyControls();
  try {
    const data = await apiJson("/api/config", {
      method: "PUT",
      body: JSON.stringify({ onebot: { targetType: type, targetId, targetName } }),
    });
    applySavedConfig(data.config, "target");
    showToast(`已切换到历史${targetTypeLabel(type)}：${targetDisplayName(data.config.onebot)}`);
  } catch (error) {
    showToast(error.message || "切换发送目标失败");
  } finally {
    state.switchingTarget = false;
    setBusyControls();
    renderTargetHistoryMenu();
  }
}

async function handleTargetHistoryMenuClick(event) {
  const button = event.target instanceof HTMLElement ? event.target.closest("[data-history-type]") : null;
  if (!button) return;
  const type = button.dataset.historyType === "user" ? "user" : "group";
  const targetId = String(button.dataset.historyId ?? "");
  const targetName = String(button.dataset.historyName ?? "");
  if (!targetId) return;
  const current = state.config?.onebot;
  if (current?.targetType === type && current?.targetId === targetId) {
    closeTargetHistoryMenu();
    showToast(`当前已经是这个${targetTypeLabel(type)}目标`);
    return;
  }
  await switchToHistoryTarget(type, targetId, targetName);
}

function applyTargetHistoryFromConfig(config) {
  if (!state.config || !config?.onebot) return;
  state.config.onebot.targetHistory = config.onebot.targetHistory ?? { group: [], user: [] };
  renderTargetHistoryMenu();
  renderTargetHistory();
  updateTargetHistoryHighlight();
}

async function deleteTargetHistoryEntry(type, targetId, targetName = "") {
  if (!state.config || !targetId) return;
  const label = targetName || (type === "user" ? `QQ ${targetId}` : `群 ${targetId}`);
  try {
    const data = await apiJson("/api/config", {
      method: "PUT",
      body: JSON.stringify({ onebot: { targetHistoryDelete: { type, targetId } } }),
    });
    applyTargetHistoryFromConfig(data.config);
    showToast(`已删除历史${targetTypeLabel(type)}：${label}`);
  } catch (error) {
    showToast(error.message || "删除历史记录失败");
  }
}

async function clearTargetHistory(scope) {
  if (!state.config) return;
  const type = scope === "group" || scope === "user" ? scope : null;
  try {
    const data = await apiJson("/api/config", {
      method: "PUT",
      body: JSON.stringify({ onebot: { targetHistoryClear: type ?? "all" } }),
    });
    applyTargetHistoryFromConfig(data.config);
    showToast(type ? `已一键删除全部${targetTypeLabel(type)}历史` : "已一键删除全部历史记录");
  } catch (error) {
    showToast(error.message || "清空历史记录失败");
  }
}

function handleTargetHistoryRemoveClick(event) {
  const button = event.target instanceof HTMLElement ? event.target.closest("[data-history-remove-id]") : null;
  if (!button) return;
  const type = button.dataset.historyRemoveType === "user" ? "user" : "group";
  const targetId = String(button.dataset.historyRemoveId ?? "");
  if (!targetId) return;
  const item = targetHistoryFor(type).find((entry) => entry.targetId === targetId);
  void deleteTargetHistoryEntry(type, targetId, item?.targetName || "");
}

function handleTargetHistoryChipRemoveClick(event) {
  const button = event.target instanceof HTMLElement ? event.target.closest("[data-history-chip-remove-id]") : null;
  if (!button) return;
  const type = state.activeTargetType === "user" ? "user" : "group";
  const targetId = String(button.dataset.historyChipRemoveId ?? "");
  if (!targetId) return;
  const item = targetHistoryFor(type).find((entry) => entry.targetId === targetId);
  void deleteTargetHistoryEntry(type, targetId, item?.targetName || "");
}
function renderTargetHistory() {
  if (!els.targetHistoryBlock || !els.targetHistoryChips) return;
  const type = state.activeTargetType === "user" ? "user" : "group";
  const history = targetHistoryFor(type);
  els.targetHistoryBlock.hidden = history.length === 0;
  if (els.targetHistoryClearChipsBtn) {
    els.targetHistoryClearChipsBtn.title = `一键删除全部${targetTypeLabel(type)}历史记录`;
  }
  if (history.length === 0) {
    els.targetHistoryChips.replaceChildren();
    return;
  }
  const currentId = state.targetDrafts[type]?.targetId ?? "";
  els.targetHistoryChips.innerHTML = history
    .map((item) => {
      const label = historyItemLabel(item, type);
      const current = item.targetId === currentId;
      const title = item.targetName ? `${item.targetName}（${item.targetId}）` : `${type === "group" ? "群" : "QQ"} ${item.targetId}`;
      return (
        `<span class="history-chip-wrap">` +
        `<button type="button" class="history-chip${current ? " is-current" : ""}" data-history-id="${escapeAttr(item.targetId)}" title="点击填入：${escapeAttr(title)}">${escapeHtml(label)}（${escapeHtml(item.targetId)}）</button>` +
        `<button type="button" class="history-chip-remove" data-history-chip-remove-id="${escapeAttr(item.targetId)}" title="删除这条历史记录" aria-label="删除历史记录：${escapeAttr(label)}">×</button>` +
        `</span>`
      );
    })
    .join("");
}
function updateTargetHistoryHighlight() {
  if (!els.targetHistoryChips) return;
  const type = state.activeTargetType === "user" ? "user" : "group";
  const currentId = state.targetDrafts[type]?.targetId ?? "";
  for (const chip of els.targetHistoryChips.querySelectorAll("[data-history-id]")) {
    chip.classList.toggle("is-current", chip.dataset.historyId === currentId);
  }
}

function handleTargetHistoryChipClick(event) {
  const chip = event.target instanceof HTMLElement ? event.target.closest("[data-history-id]") : null;
  if (!chip) return;
  const type = state.activeTargetType === "user" ? "user" : "group";
  const targetId = String(chip.dataset.historyId ?? "");
  const item = targetHistoryFor(type).find((entry) => entry.targetId === targetId) ?? { targetId, targetName: "" };
  if (!item.targetId) return;
  syncTargetInputsToDraft();
  state.targetDrafts[type] = { targetId: item.targetId, targetName: item.targetName || "" };
  loadTargetInputs(type);
  if (type === "group") {
    els.groupSearch.value = "";
    resetGroupSelect();
  } else {
    els.userSearch.value = "";
    resetUserSelect();
    if (!item.targetName) lookupPrivateNameNow();
  }
  markSectionDirty("target", els.targetSaveStatus);
  renderTargetHistory();
  updateTargetHistoryHighlight();
  showToast(`已填入历史${targetTypeLabel(type)}：${historyItemLabel(item, type)}`);
}

function renderConfig() {
  const config = state.config;
  if (!config) return;
  const tts = config.tts;
  const entry = catalogEntry(tts.provider) ?? state.catalog[0] ?? null;
  const settings = tts.providers?.[entry?.id] ?? {};
  if (tts.ready) {
    setStatus(els.ttsStatus, els.ttsStatusText, "ok", "TTS 已配置");
  } else {
    setStatus(els.ttsStatus, els.ttsStatusText, "warn", "TTS 待配置");
  }
  if (els.composeLead) {
    els.composeLead.textContent = `点击确认后，会自动请求 ${entry?.name ?? "所选语音服务"} 合成语音，再通过 OneBot 发到指定会话。`;
  }

  const onebot = config.onebot;
  const isGroup = onebot.targetType === "group";
  const hasTarget = Boolean(onebot.targetId);
  const displayName = targetDisplayName(onebot);

  const nextTargetType = isGroup ? "user" : "group";
  const nextTargetLabel = targetTypeLabel(nextTargetType);
  const nextTargetId = savedTargetOfType(nextTargetType).targetId;
  els.quickTargetTypeLabel.textContent = `切换到${nextTargetLabel}`;
  els.quickTargetTypeBtn.title = nextTargetId
    ? `当前为${targetTypeLabel(onebot.targetType)}，点击切换到${nextTargetLabel}`
    : `当前为${targetTypeLabel(onebot.targetType)}，点击设置${nextTargetLabel}目标`;
  els.quickTargetTypeBtn.setAttribute("aria-label", els.quickTargetTypeBtn.title);

  if (hasTarget) {
    els.targetBanner.classList.remove("is-missing");
    els.targetBannerKicker.textContent = `将发送到${targetTypeLabel(onebot.targetType)}`;
    els.targetBannerTitle.textContent = displayName;
    els.targetBannerSubtitle.textContent = onebot.targetName
      ? `${isGroup ? "群号" : "QQ 号"} ${onebot.targetId} · 点击修改`
      : `会话 ID ${onebot.targetId} · 点击修改`;
  } else {
    els.targetBanner.classList.add("is-missing");
    els.targetBannerKicker.textContent = "发送目标未设置";
    els.targetBannerTitle.textContent = `点击这里设置${targetTypeLabel(onebot.targetType)}目标`;
    els.targetBannerSubtitle.textContent = "设置一次后，之后只需输入文字并确认";
  }

  els.sideTargetType.textContent = `${targetTypeLabel(onebot.targetType)}${hasTarget ? "" : "未设置"}`;
  els.sideTargetName.textContent = hasTarget ? displayName : "请先完成设置";
  els.sideTargetId.textContent = hasTarget
    ? `${isGroup ? "群号" : "QQ 号"} ${onebot.targetId}`
    : "尚未选择目标会话";
  els.transportBadge.textContent = onebot.transport === "ws" ? "WebSocket" : "HTTP";

  const info = providerDisplayInfo(entry, settings);
  els.sideProvider.textContent = entry?.name ?? "—";
  els.sideProvider.title = entry?.name ?? "";
  els.sideModel.textContent = info.model;
  els.sideModel.title = info.model;
  els.sideFormat.textContent = info.format;
  els.sideVoice.textContent = info.voice;
  els.sideVoice.title = info.voiceFull ?? "";
  els.sideSpeed.textContent = info.speed;
  renderTargetHistoryMenu();
}

async function loadConfig() {
  const data = await apiJson("/api/config");
  state.config = data.config;
  state.catalog = Array.isArray(data.providers) ? data.providers : [];
  if (els.appVersion && data.version) {
    els.appVersion.textContent = `TTS Voice Sender ${data.version}`;
  }
  renderConfig();
  updateCharCount();
}

function showToast(message) {
  clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.hidden = false;
  state.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2600);
}

const UPDATE_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const UPDATE_RELEASE_PREFIXES = [
  "https://github.com/Southbay567/TTS-Voice-Sender/releases/",
  "https://github.com/Southbay567/tts-voice-sender/releases/",
];

function hideUpdateLink() {
  if (!els.updateLink) return;
  els.updateLink.hidden = true;
}

function applyUpdateInfo(info) {
  if (!els.updateLink) return;
  if (!info || info.ok !== true) return;
  if (!info.updateAvailable) {
    hideUpdateLink();
    return;
  }
  const version = String(info.latestVersion ?? "").trim();
  const releaseUrl = String(info.releaseUrl ?? "");
  if (!version || !UPDATE_RELEASE_PREFIXES.some((prefix) => releaseUrl.startsWith(prefix))) {
    hideUpdateLink();
    return;
  }
  els.updateLink.href = releaseUrl;
  els.updateLink.hidden = false;
  els.updateLink.dataset.version = version;
  els.updateLink.title = `发现新版本 v${version}（当前 v${info.currentVersion || "?"}），点击前往 GitHub Release 下载`;
}

async function checkForUpdates() {
  if (!els.updateLink) return;
  try {
    const data = await apiJson("/api/update/check");
    applyUpdateInfo(data);
  } catch {
    // 检测请求本身失败时保持现状：没有显示就继续隐藏，已经显示则继续保留。
  }
}

function showFeedback(type, title, message) {
  els.feedback.hidden = false;
  els.feedback.dataset.type = type;
  els.feedbackTitle.textContent = title;
  els.feedbackMessage.textContent = message;
}

function hideFeedback() {
  els.feedback.hidden = true;
}

function closePreview() {
  els.previewAudio.pause();
  els.previewAudio.removeAttribute("src");
  els.previewAudio.load();
  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = null;
  }
  els.previewBox.hidden = true;
}

// 试听成功后缓存音频 Blob 与对应文字；发送时文字未变就直接复用，不再重复请求 TTS。
function clearPreviewCache() {
  state.previewBlob = null;
  state.previewText = "";
}

function updateCharCount() {
  const maxLength = state.config?.limits?.maxTextLength ?? 100;
  const length = els.textInput.value.length;
  els.charCount.textContent = `${length} / ${maxLength}`;
  els.charCount.classList.toggle("is-near-limit", length >= Math.max(1, maxLength - 10));
}

function setBusyControls() {
  const busy = state.processing || state.previewing || state.onebotPreflight;
  // 队列处理中仍可点击发送把新内容加入队列；队列暂停时禁用发送按钮，等待用户选择重试或跳过。
  els.previewBtn.disabled = busy || state.queuePaused;
  els.quickTargetTypeBtn.disabled = busy || state.queuePaused || state.switchingTarget;
  els.targetHistoryBtn.disabled = busy || state.queuePaused || state.switchingTarget;
  els.sendBtn.disabled = state.previewing || state.queuePaused || state.onebotPreflight;
  els.sendBtn.classList.toggle("is-busy", state.processing || state.onebotPreflight);
  const pausedTitle = state.pausedItemId
    ? "发送队列已暂停，请先处理失败的条目"
    : "发送队列已手动暂停，请先点击「继续发送」或「清空排队」";
  els.sendBtn.title = state.onebotPreflight
    ? "正在检查 OneBot 连接…"
    : state.processing
      ? "当前队列处理中，点击可将输入框中的文字加入队列"
      : state.queuePaused
        ? pausedTitle
        : "";
  els.sendBtnLabel.textContent = state.onebotPreflight
    ? "正在检查 OneBot…"
    : state.processing
      ? "加入发送队列"
      : state.queuePaused
        ? "队列已暂停"
        : DEFAULT_SEND_LABEL;
}

function setSectionStatus(element, message, type = "") {
  element.textContent = message;
  element.className = `section-save-status${type ? ` is-${type}` : ""}`;
}

function clearSectionStatuses() {
  setSectionStatus(els.ttsSaveStatus, "");
  setSectionStatus(els.onebotSaveStatus, "");
  setSectionStatus(els.targetSaveStatus, "");
}

function resetDirtyState() {
  state.dirty = { tts: false, onebot: false, target: false };
}

function markSectionDirty(section, element) {
  state.dirty[section] = true;
  setSectionStatus(element, "有未保存修改", "dirty");
}

function setTestResult(message, type = "") {
  els.onebotTestResult.textContent = message;
  els.onebotTestResult.className = `test-result${type ? ` is-${type}` : ""}`;
}

function setTtsTestResult(message, type = "") {
  els.ttsTestResult.textContent = message;
  els.ttsTestResult.className = `test-result${type ? ` is-${type}` : ""}`;
}

function clearTtsTestResult() {
  setTtsTestResult("");
}

function selectedTransport() {
  return els.transportWs.checked ? "ws" : "http";
}

function selectedTargetType() {
  return els.targetUserRadio.checked ? "user" : "group";
}

function updateTransportFields() {
  const transport = selectedTransport();
  els.httpUrlField.hidden = transport !== "http";
  els.wsUrlField.hidden = transport !== "ws";
}

function updateTargetTypeFields() {
  const isGroup = selectedTargetType() === "group";
  els.groupPickerRow.hidden = !isGroup;
  els.userPickerRow.hidden = isGroup;
  els.targetIdLabel.textContent = isGroup ? "群号" : "QQ 号";
  els.onebotTargetId.placeholder = isGroup ? "例如：123456789" : "例如：10001";
}

function syncSecretUiFromConfig(scope = null) {
  if (scope && scope !== "onebot") return;
  const onebot = state.config.onebot;
  els.onebotToken.value = "";
  els.onebotToken.disabled = false;
  els.onebotToken.placeholder = onebot.hasAccessToken ? "已保存，留空保持不变" : "没有设置 Token 可留空";
  els.tokenSavedNote.hidden = !onebot.hasAccessToken;
  els.tokenClearRow.hidden = !onebot.hasAccessToken;
  els.clearOnebotToken.checked = false;
}

function resetGroupSelect() {
  if (state.groups.length > 0) {
    fillGroupSelect();
    return;
  }
  els.groupSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "先点击右侧按钮读取群列表";
  els.groupSelect.append(placeholder);

  const groupTarget = state.targetDrafts.group ?? { targetId: "", targetName: "" };
  if (groupTarget.targetId) {
    const current = document.createElement("option");
    current.value = groupTarget.targetId;
    current.textContent = groupTarget.targetName
      ? `${groupTarget.targetName}（${groupTarget.targetId}）`
      : `当前群（${groupTarget.targetId}）`;
    els.groupSelect.append(current);
    els.groupSelect.value = groupTarget.targetId;
  }
  els.groupSearchRow.hidden = true;
  els.groupSearchCount.textContent = "";
}

function resetUserSelect() {
  if (state.friends.length > 0) {
    fillUserSelect();
    return;
  }
  els.userSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "先点击右侧按钮读取私聊列表";
  els.userSelect.append(placeholder);

  const userTarget = state.targetDrafts.user ?? { targetId: "", targetName: "" };
  if (userTarget.targetId) {
    const current = document.createElement("option");
    current.value = userTarget.targetId;
    current.textContent = userTarget.targetName
      ? `${userTarget.targetName}（${userTarget.targetId}）`
      : `当前私聊（${userTarget.targetId}）`;
    els.userSelect.append(current);
    els.userSelect.value = userTarget.targetId;
  }
  els.userSearchRow.hidden = true;
  els.userSearchCount.textContent = "";
}

function populateSettingsForm() {
  const config = state.config;
  if (!config) return;
  cancelPrivateNameLookup();
  const onebot = config.onebot;

  loadProviderDraftsFromConfig(config.tts);
  renderProviderGrid();
  renderProviderSummary();
  renderProviderFields();

  els.transportHttp.checked = onebot.transport !== "ws";
  els.transportWs.checked = onebot.transport === "ws";
  els.onebotHttpUrl.value = onebot.httpUrl || "http://127.0.0.1:3000";
  els.onebotWsUrl.value = onebot.wsUrl || "ws://127.0.0.1:3001";
  updateTransportFields();

  loadTargetDraftsFromConfig(onebot);
  els.targetGroupRadio.checked = state.activeTargetType !== "user";
  els.targetUserRadio.checked = state.activeTargetType === "user";
  loadTargetInputs(state.activeTargetType);
  updateTargetTypeFields();
  els.groupSearch.value = "";
  els.userSearch.value = "";
  resetGroupSelect();
  resetUserSelect();
  renderTargetHistory();

  syncSecretUiFromConfig("onebot");
  resetDirtyState();
  setTestResult("");
  clearTtsTestResult();
  clearSectionStatuses();
}

function openSettings(options = {}) {
  if (!state.config) return;
  const preferredType =
    options?.targetType === "user" || options?.targetType === "group" ? options.targetType : null;
  populateSettingsForm();
  if (preferredType && preferredType !== state.activeTargetType) {
    els.targetGroupRadio.checked = preferredType === "group";
    els.targetUserRadio.checked = preferredType === "user";
    handleTargetTypeChange();
  }
  els.settingsModal.hidden = false;
  document.body.style.overflow = "hidden";
  setTimeout(() => {
    if (!state.config.tts?.ready) {
      const missingInput = findFirstMissingProviderInput();
      if (missingInput) {
        missingInput.focus();
        return;
      }
      els.providerGrid.querySelector(".provider-card.is-active")?.focus();
      return;
    }
    if (preferredType || !state.config.onebot.targetId) {
      els.onebotTargetId.focus();
      return;
    }
    els.settingsClose.focus();
  }, 30);
}

function closeSettings() {
  cancelPrivateNameLookup();
  els.settingsModal.hidden = true;
  document.body.style.overflow = "";
}

function collectTtsPayload() {
  readProviderForm();
  const activeId = state.activeProvider;
  const providers = {};
  for (const entry of state.catalog) {
    if (entry.id !== activeId && !state.providerDirty[entry.id]) continue;
    const draft = state.providerDrafts[entry.id] ?? defaultProviderDraft(entry);
    const settings = {};
    for (const [key, value] of Object.entries(entry.defaults)) {
      if (key === "apiKey") continue;
      settings[key] = draft[key] === undefined ? value : draft[key];
    }
    for (const field of entry.fields) {
      if (field.secret) continue;
      settings[field.key] = draft[field.key];
    }
    for (const field of entry.fields) {
      if (!field.secret) continue;
      const value = String(draft[field.key] ?? "").trim();
      if (value) settings[field.key] = value;
    }
    if (draft.clearApiKey) settings.clearApiKey = true;
    providers[entry.id] = settings;
  }
  return { tts: { provider: activeId, providers } };
}

function collectOneBotPayload() {
  const transport = selectedTransport();
  const onebot = {
    transport,
    ...(transport === "http"
      ? { httpUrl: els.onebotHttpUrl.value.trim() }
      : { wsUrl: els.onebotWsUrl.value.trim() }),
  };
  if (els.clearOnebotToken.checked) onebot.clearAccessToken = true;
  else if (els.onebotToken.value.trim()) onebot.accessToken = els.onebotToken.value.trim();
  return { onebot };
}

function collectTargetPayload() {
  syncTargetInputsToDraft();
  const activeType = state.activeTargetType;
  const activeTarget = state.targetDrafts[activeType];
  return {
    onebot: {
      targetType: activeType,
      targetId: activeTarget.targetId,
      targetName: activeTarget.targetName,
      targets: {
        group: { ...state.targetDrafts.group },
        user: { ...state.targetDrafts.user },
      },
    },
  };
}

function validateUrl(value, protocols, label) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return `${label}不是有效的 URL`;
  }
  if (!protocols.includes(parsed.protocol)) {
    return `${label}必须以 ${protocols.map((p) => `${p}//`).join(" 或 ")} 开头`;
  }
  return "";
}

function validateTtsDraft(payload, { allowClearedSecret = true } = {}) {
  const tts = payload.tts;
  const entry = catalogEntry(tts.provider);
  if (!entry) return "请选择语音合成提供商";
  const settings = tts.providers?.[entry.id] ?? {};
  const draft = state.providerDrafts[entry.id] ?? {};

  for (const field of entry.fields) {
    const shortLabel = String(field.label).replace(/（[^）]*）/g, "").trim();
    const raw = settings[field.key];
    if (field.secret) {
      const typed = Boolean(String(raw ?? "").trim());
      const willHave = draft.clearApiKey ? typed : typed || Boolean(draft.hasApiKey);
      const explicitlyClearing = Boolean(draft.clearApiKey) && !typed;
      if (field.required && !willHave && !(allowClearedSecret && explicitlyClearing)) {
        return `请填写 ${entry.shortName} ${shortLabel}`;
      }
      continue;
    }
    if (field.type === "checkbox") continue;
    const text = String(raw ?? "").trim();
    if (field.required && !text) {
      return `请填写 ${field.label}`;
    }
    if (field.type === "url" && text) {
      const protocols = field.key === "proxyUrl"
        ? ["http:", "https:", "socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"]
        : ["http:", "https:"];
      const error = validateUrl(text, protocols, `${entry.shortName} ${shortLabel}`);
      if (error) return error;
    }
    if (field.type === "range" || (field.type === "number" && text !== "")) {
      const number = Number(raw);
      if (!Number.isFinite(number) || number < field.min || number > field.max) {
        return `${shortLabel} 必须在 ${field.min} 到 ${field.max} 之间`;
      }
    }
  }
  return "";
}

function validateOneBotDraft(payload) {
  if (payload.onebot.transport === "http") {
    return validateUrl(payload.onebot.httpUrl, ["http:", "https:"], "OneBot HTTP 地址");
  }
  return validateUrl(payload.onebot.wsUrl, ["ws:", "wss:"], "OneBot WebSocket 地址");
}

function validateTargetDraft(payload) {
  const targets = payload.onebot.targets ?? {};
  const activeType = payload.onebot.targetType === "user" ? "user" : "group";
  if (!targets[activeType]?.targetId) {
    return activeType === "group" ? "请填写或选择目标群号" : "请填写目标 QQ 号";
  }
  for (const type of ["group", "user"]) {
    const id = targets[type]?.targetId ?? "";
    if (id && !/^\d+$/.test(id)) return type === "group" ? "群号只能填写数字" : "QQ 号只能填写数字";
  }
  return "";
}

function applySavedConfig(config, section = null) {
  state.config = config;
  if (section) state.dirty[section] = false;
  if (section === "tts") {
    loadProviderDraftsFromConfig(config.tts);
    renderProviderGrid();
    renderProviderSummary();
    renderProviderFields();
  }
  if (section === "target") {
    loadTargetDraftsFromConfig(config.onebot);
    els.targetGroupRadio.checked = state.activeTargetType !== "user";
    els.targetUserRadio.checked = state.activeTargetType === "user";
    loadTargetInputs(state.activeTargetType);
    updateTargetTypeFields();
    if (state.groups.length > 0) fillGroupSelect();
    if (state.friends.length > 0) fillUserSelect();
    renderTargetHistory();
  }
  renderConfig();
  syncSecretUiFromConfig(section);
  closePreview();
  clearPreviewCache();
  resetSteps();
  hideFeedback();
  setBusyControls();
}

async function saveConfigPatch({
  section,
  patch,
  validate,
  statusEl,
  button,
  labelEl,
  idleLabel,
  busyLabel = "保存中…",
  successMessage,
  silent = false,
}) {
  setSectionStatus(statusEl, "");
  const validationError = validate(patch);
  if (validationError) {
    setSectionStatus(statusEl, validationError, "error");
    return false;
  }

  button.disabled = true;
  labelEl.textContent = busyLabel;
  try {
    const data = await apiJson("/api/config", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
    applySavedConfig(data.config, section);
    setSectionStatus(statusEl, successMessage, "ok");
    if (!silent) showToast(successMessage);
    return true;
  } catch (error) {
    setSectionStatus(statusEl, error.message || "保存失败", "error");
    return false;
  } finally {
    button.disabled = false;
    labelEl.textContent = idleLabel;
  }
}

async function saveTtsSection({ silent = false } = {}) {
  return saveConfigPatch({
    section: "tts",
    patch: collectTtsPayload(),
    validate: validateTtsDraft,
    statusEl: els.ttsSaveStatus,
    button: els.saveTtsBtn,
    labelEl: els.saveTtsLabel,
    idleLabel: "保存语音设置",
    successMessage: "语音设置已保存",
    silent,
  });
}

async function saveOneBotSection({ silent = false, checkAfter = false, updateModalResult = false } = {}) {
  const saved = await saveConfigPatch({
    section: "onebot",
    patch: collectOneBotPayload(),
    validate: validateOneBotDraft,
    statusEl: els.onebotSaveStatus,
    button: els.saveOnebotBtn,
    labelEl: els.saveOnebotLabel,
    idleLabel: "保存 OneBot 设置",
    successMessage: "OneBot 设置已保存",
    silent,
  });
  if (saved && (checkAfter || updateModalResult)) {
    await checkOneBotStatus({ silent: !updateModalResult, updateModalResult });
  }
  return saved;
}

async function saveTargetSection({ silent = false } = {}) {
  return saveConfigPatch({
    section: "target",
    patch: collectTargetPayload(),
    validate: validateTargetDraft,
    statusEl: els.targetSaveStatus,
    button: els.saveTargetBtn,
    labelEl: els.saveTargetLabel,
    idleLabel: "保存发送目标",
    successMessage: "发送目标已保存",
    silent,
  });
}

function handleSaveTts() {
  void saveTtsSection();
}

function handleSaveOneBot() {
  void saveOneBotSection({ checkAfter: true });
}

function handleSaveTarget() {
  void saveTargetSection();
}

async function handleTestTts() {
  const payload = collectTtsPayload();
  const validationError = validateTtsDraft(payload, { allowClearedSecret: false });
  if (validationError) {
    setTtsTestResult(validationError, "error");
    return;
  }

  els.testTtsBtn.disabled = true;
  els.testTtsLabel.textContent = "测试中…";
  setTtsTestResult("正在请求语音服务合成测试语音…");
  try {
    const data = await apiJson("/api/tts/test", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const detail = [data.model, data.voice ? `音色 ${shortenReference(data.voice)}` : "", formatLabel(data.format), formatMs(data.elapsedMs)]
      .filter(Boolean)
      .join(" · ");
    setTtsTestResult(`连接成功 · ${data.providerName}${detail ? ` · ${detail}` : ""}`, "ok");
    showToast(`${data.providerName} 连接成功`);
  } catch (error) {
    setTtsTestResult(error.message || "连接测试失败", "error");
  } finally {
    els.testTtsBtn.disabled = false;
    els.testTtsLabel.textContent = "测试连接";
  }
}

function updateOneBotPillFromResult(result) {
  if (result?.ok && result.login) {
    setStatus(els.onebotStatus, els.onebotStatusText, "ok", "OneBot 已连接");
  } else {
    setStatus(els.onebotStatus, els.onebotStatusText, "error", "OneBot 未连接");
  }
}

function describeOneBotResult(result) {
  const login = result?.login ?? {};
  const botLabel = login.nickname || "QQ 机器人";
  const botId = login.userId ? ` (${login.userId})` : "";
  let text = `已连接：${botLabel}${botId}`;
  if (result?.target) {
    const targetName = result.target.name || (result.target.type === "group" ? `群 ${result.target.id}` : `QQ ${result.target.id}`);
    text += ` · 目标：${targetName}`;
  } else if (result?.targetWarning) {
    text += ` · ${result.targetWarning}`;
  }
  return text;
}

async function checkOneBotStatus({ silent = false, updateModalResult = false } = {}) {
  const seq = ++state.testSeq;
  if (updateModalResult) {
    els.testOnebotBtn.disabled = true;
    setTestResult("正在连接 OneBot…");
  } else if (!silent) {
    setStatus(els.onebotStatus, els.onebotStatusText, "idle", "OneBot 检测中…");
  }

  try {
    const result = await apiJson("/api/onebot/test", { method: "POST", body: "{}" });
    if (seq !== state.testSeq) return false;
    updateOneBotPillFromResult(result);
    if (updateModalResult) {
      setTestResult(describeOneBotResult(result), result.targetWarning ? "warn" : "ok");
    }
    return true;
  } catch (error) {
    if (seq !== state.testSeq) return false;
    setStatus(els.onebotStatus, els.onebotStatusText, "error", "OneBot 未连接");
    if (updateModalResult) setTestResult(error.message || "连接失败", "error");
    return false;
  } finally {
    if (updateModalResult && seq === state.testSeq) els.testOnebotBtn.disabled = false;
  }
}

async function handleTestOneBot() {
  await saveOneBotSection({ silent: true, updateModalResult: true });
}

// 确认发送前先检查 OneBot 是否真的能连上（不是只看静态配置是否填写）。
async function checkOneBotConnectionBeforeSend() {
  setStatus(els.onebotStatus, els.onebotStatusText, "idle", "OneBot 检测中…");
  try {
    const result = await apiJson("/api/onebot/test", { method: "POST", body: "{}" });
    updateOneBotPillFromResult(result);
    if (result?.ok) return { ok: true, message: "" };
    return { ok: false, message: "OneBot 未连接" };
  } catch (error) {
    setStatus(els.onebotStatus, els.onebotStatusText, "error", "OneBot 未连接");
    return { ok: false, message: error?.message || "OneBot 未连接" };
  }
}

function fillGroupSelect() {
  const hasGroups = state.groups.length > 0;
  const query = els.groupSearch.value.trim();
  const filtered = hasGroups ? filterGroups(state.groups, query) : [];
  els.groupSearchRow.hidden = !hasGroups;
  els.groupSearchCount.textContent = formatGroupSearchCount(filtered.length, state.groups.length, Boolean(query));

  const currentId = state.targetDrafts.group?.targetId?.trim() ?? "";
  els.groupSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  if (!hasGroups) {
    placeholder.textContent = "没有读取到群聊";
  } else if (filtered.length === 0) {
    placeholder.textContent = "未找到匹配的群聊";
  } else if (query) {
    placeholder.textContent = `匹配到 ${filtered.length} 个群聊，请选择`;
  } else {
    placeholder.textContent = "请选择要发送到的群聊";
  }
  els.groupSelect.append(placeholder);

  for (const group of filtered) {
    const option = document.createElement("option");
    option.value = group.groupId;
    const count = group.memberCount != null ? ` · ${group.memberCount} 人` : "";
    option.textContent = `${group.groupName || `群 ${group.groupId}`}（${group.groupId}）${count}`;
    els.groupSelect.append(option);
  }
  if (currentId && filtered.some((group) => group.groupId === currentId)) {
    els.groupSelect.value = currentId;
  }
}

function fillUserSelect() {
  const hasFriends = state.friends.length > 0;
  const query = els.userSearch.value.trim();
  const filtered = hasFriends ? filterFriends(state.friends, query) : [];
  els.userSearchRow.hidden = !hasFriends;
  els.userSearchCount.textContent = formatFriendSearchCount(filtered.length, state.friends.length, Boolean(query));

  const currentId = state.targetDrafts.user?.targetId?.trim() ?? "";
  els.userSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  if (!hasFriends) {
    placeholder.textContent = "没有读取到私聊";
  } else if (filtered.length === 0) {
    placeholder.textContent = "未找到匹配的私聊";
  } else if (query) {
    placeholder.textContent = `匹配到 ${filtered.length} 个私聊，请选择`;
  } else {
    placeholder.textContent = "请选择要发送到的私聊";
  }
  els.userSelect.append(placeholder);

  for (const friend of filtered) {
    const option = document.createElement("option");
    option.value = friend.userId;
    const displayName = friend.remark || friend.nickname || `QQ ${friend.userId}`;
    const nickname = friend.remark && friend.nickname && friend.remark !== friend.nickname ? ` · ${friend.nickname}` : "";
    option.textContent = `${displayName}${nickname}（${friend.userId}）`;
    els.userSelect.append(option);
  }
  if (currentId && filtered.some((friend) => friend.userId === currentId)) {
    els.userSelect.value = currentId;
  }
}

async function handleLoadGroups() {
  els.loadGroupsBtn.disabled = true;
  const originalText = els.loadGroupsBtn.textContent;
  els.loadGroupsBtn.textContent = "读取中…";
  setTestResult("正在连接 OneBot 并读取群列表…");

  try {
    const saved = await saveOneBotSection({ silent: true });
    if (!saved) {
      setTestResult("请先修正 OneBot 设置", "error");
      return;
    }
    const data = await apiJson("/api/onebot/groups", { method: "POST", body: "{}" });
    state.groups = Array.isArray(data.groups) ? data.groups : [];
    els.groupSearch.value = "";
    fillGroupSelect();
    if (state.groups.length === 0) {
      setTestResult("连接成功，但这个账号目前没有群聊", "warn");
    } else {
      setTestResult(`已读取 ${state.groups.length} 个群，可输入关键词搜索并选择`, "ok");
      els.groupSearch.focus();
    }
    setStatus(els.onebotStatus, els.onebotStatusText, "ok", "OneBot 已连接");
  } catch (error) {
    setTestResult(error.message || "读取群列表失败", "error");
    setStatus(els.onebotStatus, els.onebotStatusText, "error", "OneBot 未连接");
  } finally {
    els.loadGroupsBtn.disabled = false;
    els.loadGroupsBtn.textContent = originalText;
  }
}

async function handleLoadUsers() {
  els.loadUsersBtn.disabled = true;
  const originalText = els.loadUsersBtn.textContent;
  els.loadUsersBtn.textContent = "读取中…";
  setTestResult("正在连接 OneBot 并读取私聊列表…");

  try {
    const saved = await saveOneBotSection({ silent: true });
    if (!saved) {
      setTestResult("请先修正 OneBot 设置", "error");
      return;
    }
    const data = await apiJson("/api/onebot/friends", { method: "POST", body: "{}" });
    state.friends = Array.isArray(data.friends) ? data.friends : [];
    els.userSearch.value = "";
    fillUserSelect();
    if (state.friends.length === 0) {
      setTestResult("连接成功，但这个账号目前没有私聊好友", "warn");
    } else {
      setTestResult(`已读取 ${state.friends.length} 个私聊，可输入关键词搜索并选择`, "ok");
      els.userSearch.focus();
    }
    setStatus(els.onebotStatus, els.onebotStatusText, "ok", "OneBot 已连接");
  } catch (error) {
    setTestResult(error.message || "读取私聊列表失败", "error");
    setStatus(els.onebotStatus, els.onebotStatusText, "error", "OneBot 未连接");
  } finally {
    els.loadUsersBtn.disabled = false;
    els.loadUsersBtn.textContent = originalText;
  }
}

function handleUserSearchInput() {
  fillUserSelect();
}

function handleUserSelect() {
  const userId = els.userSelect.value;
  if (!userId) return;
  cancelPrivateNameLookup();
  const friend = state.friends.find((item) => item.userId === userId);
  const targetName = friend?.remark || friend?.nickname || `QQ ${userId}`;
  state.targetDrafts.user = { targetId: userId, targetName };
  els.onebotTargetId.value = userId;
  els.onebotTargetName.value = targetName;
  markSectionDirty("target", els.targetSaveStatus);
  els.userSearch.value = "";
  fillUserSelect();
  updateTargetHistoryHighlight();
  showToast(`已选择：${targetName}`);
}

function handleGroupSearchInput() {
  fillGroupSelect();
}

function handleGroupSelect() {
  const groupId = els.groupSelect.value;
  if (!groupId) return;
  const group = state.groups.find((item) => item.groupId === groupId);
  const targetName = group?.groupName || `群 ${groupId}`;
  state.targetDrafts.group = { targetId: groupId, targetName };
  els.onebotTargetId.value = groupId;
  els.onebotTargetName.value = targetName;
  markSectionDirty("target", els.targetSaveStatus);
  els.groupSearch.value = "";
  fillGroupSelect();
  updateTargetHistoryHighlight();
  showToast(`已选择：${group?.groupName || `群 ${groupId}`}`);
}

async function handleSaveAndClose() {
  if (state.savingAll) return;
  const names = ["tts", "onebot", "target"].filter((name) => state.dirty[name]);
  if (names.length === 0) {
    closeSettings();
    return;
  }

  state.savingAll = true;
  const sectionButtons = [els.saveTtsBtn, els.saveOnebotBtn, els.saveTargetBtn];
  els.saveCloseSettings.disabled = true;
  els.cancelCloseSettings.disabled = true;
  for (const button of sectionButtons) button.disabled = true;
  els.saveCloseLabel.textContent = "保存中…";
  let savedOneBot = false;
  try {
    for (const name of names) {
      let ok = false;
      if (name === "tts") ok = await saveTtsSection({ silent: true });
      else if (name === "onebot") ok = await saveOneBotSection({ silent: true });
      else if (name === "target") ok = await saveTargetSection({ silent: true });
      if (!ok) {
        const statusEl =
          name === "tts" ? els.ttsSaveStatus : name === "onebot" ? els.onebotSaveStatus : els.targetSaveStatus;
        statusEl.closest(".settings-section")?.scrollIntoView({ block: "center" });
        return;
      }
      if (name === "onebot" || name === "target") savedOneBot = true;
    }
    closeSettings();
    showToast("设置已保存并关闭");
    if (savedOneBot) void checkOneBotStatus({ silent: true });
  } finally {
    state.savingAll = false;
    els.saveCloseSettings.disabled = false;
    els.cancelCloseSettings.disabled = false;
    for (const button of sectionButtons) button.disabled = false;
    els.saveCloseLabel.textContent = "保存并关闭";
  }
}

function handleCancelAndClose() {
  if (state.savingAll) return;
  const hadChanges = Object.values(state.dirty).some(Boolean);
  closeSettings();
  if (hadChanges) showToast("已放弃未保存的修改");
}

function parseSseLine(line, onEvent) {
  const trimmed = line.trim();
  if (!trimmed) return;
  const payload = JSON.parse(trimmed);
  onEvent(payload);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("读取试听音频失败"));
    reader.readAsDataURL(blob);
  });
}

async function sendWithProgress(text, onEvent, signal, audioPayload = null) {
  const payload = audioPayload
    ? { text, audio: audioPayload.base64, mimeType: audioPayload.mimeType || "audio/wav" }
    : { text };
  const response = await fetch("/api/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify(payload),
    signal,
  });

  const contentType = String(response.headers.get("content-type") ?? "");
  if (!response.ok || !contentType.includes("application/x-ndjson")) {
    const data = await response.json().catch(() => null);
    const message = data?.error?.message || `发送请求失败（${response.status}）`;
    const error = new Error(message);
    error.code = data?.error?.code ?? "SEND_FAILED";
    throw error;
  }
  if (!response.body) throw new Error("浏览器不支持读取进度流");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult = null;

  const processLine = (line) => {
    parseSseLine(line, (event) => {
      onEvent(event);
      if (event.type === "result") finalResult = event.result;
      if (event.type === "error") {
        const error = new Error(event.error?.message || "发送失败");
        error.code = event.error?.code ?? "SEND_FAILED";
        error.stage = event.stage || "";
        throw error;
      }
    });
  };

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    let newlineIndex;
    while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      processLine(line);
    }
    if (done) break;
  }
  if (buffer.trim()) processLine(buffer);
  if (!finalResult) throw new Error("服务器未返回最终发送结果");
  return finalResult;
}

function describeSuccess(result, item = null) {
  const target = result.target ?? {};
  const name = target.name ? `「${target.name}」` : "";
  const id = target.id ? `（${target.id}）` : "";
  const messageId = result.messageId != null ? ` · 消息 ID ${result.messageId}` : "";
  const reusedPart = item?.audioSource === "generated" ? "使用已生成的语音" : "使用试听音频";
  const synthPart = result.reusedPreview ? reusedPart : `合成 ${formatMs(result.synthMs)}`;
  return `已发送到${targetTypeLabel(target.type)}${name}${id}${messageId} · ${synthPart} · 总计 ${formatMs(result.totalMs)}`;
}

const QUEUE_STATUS_LABELS = {
  queued: "排队中",
  synthesizing: "合成中",
  sending: "发送中",
  retrying: "重试中",
  ready: "待发送",
  done: "已发送",
  error: "失败",
  skipped: "已跳过",
  paused: "已暂停",
};

// 仅语音合成失败后自动重试 MAX_AUTO_RETRIES 次；OneBot 发送失败不自动重试。
// 手动重试时会直接复用已生成的语音，不再重新请求语音合成。
const MAX_AUTO_RETRIES = 1;
const RETRY_DELAY_MS = 1000;
const sleep = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener("abort", finish, { once: true });
  });
const isWaitingQueueItem = (item) => item.status === "queued" || item.status === "paused" || item.status === "ready";
const isActiveQueueItem = (item) =>
  item.status === "synthesizing" || item.status === "retrying" || item.status === "sending";
const isSynthActiveItem = (item) => item.status === "synthesizing" || item.status === "retrying";
let sendLoopRunning = false;

async function synthesizeAudioForQueue(text, signal) {
  const response = await fetch("/api/synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal,
  });
  const contentType = String(response.headers.get("content-type") ?? "");
  const data = contentType.includes("application/json") ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    const error = new Error(data?.error?.message || `语音合成失败（${response.status}）`);
    error.code = data?.error?.code ?? "TTS_FAILED";
    error.stage = "synthesizing";
    throw error;
  }
  if (!data?.audio || typeof data.audio !== "string") {
    const error = new Error("服务器未返回合成后的音频");
    error.code = "TTS_BAD_RESPONSE";
    error.stage = "synthesizing";
    throw error;
  }
  return { base64: data.audio, mimeType: data.mimeType || "audio/wav", synthMs: Number(data.synthMs) || 0 };
}

function updateStepsForQueue() {
  const sending = state.queue.some((item) => item.status === "sending");
  const synthesizing = state.queue.some(isSynthActiveItem);
  const hasReady = state.queue.some((item) => item.status === "ready");
  resetSteps();
  setStep(els.stepInput, "done");
  if (sending) {
    setStep(els.stepSynth, "done");
    setStep(els.stepSend, "active");
  } else if (synthesizing) {
    setStep(els.stepSynth, "active");
  } else if (hasReady) {
    setStep(els.stepSynth, "done");
  }
}

function syncQueueState() {
  state.processing =
    !state.queuePaused &&
    state.queue.some((item) => ["queued", "synthesizing", "retrying", "ready", "sending"].includes(item.status));
  setBusyControls();
  renderQueue();
  if (state.processing) updateStepsForQueue();
}

function renderQueue() {
  const items = state.queue;
  els.queueBox.hidden = items.length === 0;
  els.queuePausedBar.hidden = !state.queuePaused;
  if (items.length === 0) {
    els.queueList.replaceChildren();
    els.queueSummary.textContent = "";
    els.queuePausedText.textContent = "";
    els.queuePauseBtn.hidden = true;
    return;
  }
  const pending = items.filter(isWaitingQueueItem).length;
  const done = items.filter((item) => item.status === "done").length;
  const failed = items.filter((item) => item.status === "error").length;
  const skipped = items.filter((item) => item.status === "skipped").length;
  const sendingItem = items.find((item) => item.status === "sending") ?? null;
  const synthItems = items.filter(isSynthActiveItem);
  const pauseRequested = state.pauseRequested && state.processing && !state.queuePaused;
  const pausedWaiting = items.find((item) => item.status === "paused") ?? null;

  els.queuePauseBtn.hidden = !(state.processing && !state.queuePaused);
  els.queuePauseBtn.disabled = pauseRequested;
  els.queuePauseBtn.textContent = pauseRequested ? "等待进行中的任务完成后暂停…" : "暂停队列";

  let summary;
  if (state.processing) {
    const parts = [];
    if (sendingItem) {
      const sendingIndex = items.indexOf(sendingItem);
      parts.push(`正在发送第 ${sendingIndex + 1} / ${items.length} 条`);
    }
    if (synthItems.length > 0) {
      parts.push(sendingItem ? `另有 ${synthItems.length} 条正在合成` : `正在并发合成 ${synthItems.length} 条`);
    }
    if (!sendingItem && synthItems.length === 0) {
      const readyCount = items.filter((item) => item.status === "ready").length;
      parts.push(readyCount > 0 ? `已合成 ${readyCount} 条，等待发送` : "正在处理");
    }
    if (pending > 0) parts.push(`还有 ${pending} 条等待`);
    if (pauseRequested) parts.push("将在进行中的任务完成后暂停");
    summary = parts.join(" · ") || "正在处理";
  } else if (state.queuePaused) {
    if (state.pausedItemId) {
      const pausedIndex = items.findIndex((item) => item.id === state.pausedItemId);
      summary = `已暂停${pausedIndex >= 0 ? ` · 第 ${pausedIndex + 1} 条失败待处理` : ""}${pending > 0 ? ` · 还有 ${pending} 条等待` : ""}`;
    } else if (pausedWaiting) {
      const pausedIndex = items.findIndex((item) => item.id === pausedWaiting.id);
      summary = `已强制暂停${pausedIndex >= 0 ? ` · 第 ${pausedIndex + 1} 条` : ""}${pending > 1 ? ` · 还有 ${pending - 1} 条等待` : ""}`;
    } else {
      summary = `已手动暂停 · ${pending} 条等待发送`;
    }
  } else if (failed > 0 || skipped > 0) {
    summary = `完成 ${done} 条${failed > 0 ? ` · 失败 ${failed} 条` : ""}${skipped > 0 ? ` · 跳过 ${skipped} 条` : ""}`;
  } else {
    summary = `已全部发送（${done} 条）`;
  }
  els.queueSummary.textContent = summary;

  const failurePaused = state.queuePaused && Boolean(state.pausedItemId);
  const manualPaused = state.queuePaused && !state.pausedItemId;
  els.queuePausedFailureActions.hidden = !failurePaused;
  els.queuePausedManualActions.hidden = !manualPaused;

  if (failurePaused) {
    const pausedItem = items.find((item) => item.id === state.pausedItemId) ?? items.find((item) => item.status === "error");
    if (pausedItem) {
      if (pausedItem.failureStage === "sending") {
        const canReuse = Boolean(pausedItem.audioBase64);
        els.queuePausedText.textContent =
          `「${pausedItem.text}」发送失败：${pausedItem.error || "发送失败"}。OneBot 发送失败不会自动重试，` +
          (canReuse ? "点击「重试此条」会直接使用已生成的语音重新发送，或选择跳过并继续。" : "请选择重试此条或跳过并继续。");
      } else if (pausedItem.failureStage === "synthesizing") {
        els.queuePausedText.textContent =
          `「${pausedItem.text}」语音合成失败（已自动重试 ${MAX_AUTO_RETRIES} 次后仍失败）：${pausedItem.error || "合成失败"}。队列已暂停，请选择重试此条或跳过并继续。`;
      } else {
        els.queuePausedText.textContent = `「${pausedItem.text}」发送失败：${pausedItem.error || "发送失败"}。队列已暂停，请选择重试此条或跳过并继续。`;
      }
    } else {
      els.queuePausedText.textContent = "队列已暂停，请选择重试或跳过。";
    }
  } else if (manualPaused) {
    if (pausedWaiting) {
      const others = pending - 1;
      els.queuePausedText.textContent = `「${pausedWaiting.text}」已强制暂停，队列已自动暂停${others > 0 ? `，后面还有 ${others} 条等待` : ""}。点击「继续发送」会重新处理这条消息，也可以删除它或清空排队。`;
    } else {
      els.queuePausedText.textContent = `队列已手动暂停，还有 ${pending} 条等待发送。可以继续发送，也可以删除单条或清空排队消息。`;
    }
  } else {
    els.queuePausedText.textContent = "";
  }

  els.queueList.innerHTML = items
    .map((item, index) => {
      let baseLabel = QUEUE_STATUS_LABELS[item.status] ?? item.status;
      if (item.status === "retrying") baseLabel = `重试中（${item.retryCount}/${MAX_AUTO_RETRIES}）`;
      else if (item.status === "synthesizing" && item.attempts > 1) baseLabel = "合成中（重试）";
      const label = item.abortAction === "delete" ? "删除中…" : item.abortAction === "pause" ? "暂停中…" : baseLabel;
      const tip = item.status === "error" && item.error ? `${item.text}\n失败原因：${item.error}` : item.text;
      let actions = "";
      if (isActiveQueueItem(item) && !item.abortAction) {
        actions =
          `<button type="button" class="queue-item-pause" data-pause-id="${item.id}" title="强制暂停这条语音的合成 / 发送，并自动暂停整个发送队列">暂停</button>` +
          `<button type="button" class="queue-item-del" data-remove-id="${item.id}" title="强制删除这条语音的合成 / 发送，并自动暂停整个发送队列">删除</button>`;
      } else if (item.status === "queued" || item.status === "paused" || item.status === "ready") {
        const deleteTitle = item.status === "ready" ? "从队列中删除这条已合成待发送的消息" : item.status === "paused" ? "从队列中删除这条已暂停的消息" : "从队列中删除这条排队消息";
        actions = `<button type="button" class="queue-item-del" data-remove-id="${item.id}" title="${deleteTitle}">删除</button>`;
      }
      return (
        `<li class="queue-item" data-status="${escapeAttr(item.status)}" title="${escapeAttr(tip)}">` +
        `<span class="queue-item-index">${index + 1}</span>` +
        `<span class="queue-item-text">${escapeHtml(item.text)}</span>` +
        `<span class="queue-item-status">${escapeHtml(label)}</span>` +
        actions +
        `</li>`
      );
    })
    .join("");
}

function abortAndResetItem(item) {
  const controller = item.controller;
  item.controller = null;
  if (controller && !controller.signal.aborted) controller.abort();
  item.abortAction = "";
  item.status = "queued";
  item.error = "";
  item.failureStage = "";
  item.attempts = 0;
  item.retryCount = 0;
}

function pauseQueueForFailure(item) {
  state.queuePaused = true;
  state.pausedItemId = item.id;
  state.pauseRequested = false;
  state.currentQueueId = null;
  state.currentAbort = null;
  for (const other of state.queue) {
    if (other === item) continue;
    if (isActiveQueueItem(other)) abortAndResetItem(other);
  }
  resetSteps();
  setStep(els.stepInput, "done");
  if (item.failureStage === "sending") {
    setStep(els.stepSynth, "done");
    setStep(els.stepSend, "error");
    const reusesAudio = Boolean(item.audioBase64);
    showFeedback(
      "error",
      "语音发送失败，队列已暂停",
      `${item.error}（OneBot 发送失败不会自动重试${reusesAudio ? "，点击「重试此条」会直接使用已生成的语音重新发送" : ""}；也可以选择「跳过并继续」）`,
    );
    showToast("语音发送失败，发送队列已暂停");
  } else {
    setStep(els.stepSynth, "error");
    showFeedback(
      "error",
      "语音合成失败，队列已暂停",
      `${item.error}（语音合成失败已自动重试 ${MAX_AUTO_RETRIES} 次仍失败，请在发送队列中选择「重试此条」或「跳过并继续」）`,
    );
    showToast("语音合成失败，发送队列已暂停");
  }
  syncQueueState();
}

function maybeFinalizePauseRequest() {
  if (!state.pauseRequested || state.queuePaused) return false;
  const busy = state.queue.some(isActiveQueueItem);
  if (busy) return false;
  state.pauseRequested = false;
  state.queuePaused = true;
  state.pausedItemId = null;
  const remaining = state.queue.filter(isWaitingQueueItem).length;
  if (remaining > 0) showToast(`队列已手动暂停，还有 ${remaining} 条等待发送`);
  syncQueueState();
  return true;
}

function startSynthesis(item) {
  item.attempts = 0;
  item.retryCount = 0;
  item.error = "";
  item.failureStage = "";
  item.abortAction = "";
  item.status = "synthesizing";
  void runSynthesis(item);
}

async function runSynthesis(item) {
  while (true) {
    if (state.queuePaused || state.pauseRequested) {
      if (item.status !== "paused") {
        item.status = "queued";
        item.attempts = 0;
        item.retryCount = 0;
      }
      return;
    }
    item.attempts += 1;
    item.status = "synthesizing";
    item.error = "";
    const controller = new AbortController();
    item.controller = controller;
    renderQueue();
    if (state.processing) updateStepsForQueue();

    try {
      const audio = await synthesizeAudioForQueue(item.text, controller.signal);
      if (controller.signal.aborted || item.controller !== controller) return;
      item.controller = null;
      item.audioBase64 = audio.base64;
      item.audioMimeType = audio.mimeType || "audio/wav";
      item.audioSource = "generated";
      item.error = "";
      item.failureStage = "";
      item.status = "ready";
      pumpQueue();
      return;
    } catch (error) {
      if (controller.signal.aborted || item.controller !== controller) return;
      item.controller = null;
      item.error = error?.message || "语音合成失败";
      item.failureStage = "synthesizing";
      if (item.attempts <= MAX_AUTO_RETRIES) {
        item.retryCount = item.attempts;
        item.status = "retrying";
        renderQueue();
        showFeedback(
          "info",
          "语音合成失败，正在自动重试",
          `${item.error} · ${Math.round(RETRY_DELAY_MS / 100) / 10} 秒后进行第 ${item.attempts} 次自动重试（最多 ${MAX_AUTO_RETRIES} 次）`,
        );
        syncQueueState();
        const sleepController = new AbortController();
        item.controller = sleepController;
        await sleep(RETRY_DELAY_MS, sleepController.signal);
        if (sleepController.signal.aborted || item.controller !== sleepController) return;
        item.controller = null;
        if (state.queuePaused || state.pauseRequested) {
          item.status = "queued";
          item.attempts = 0;
          item.retryCount = 0;
          renderQueue();
          maybeFinalizePauseRequest();
          return;
        }
        continue;
      }
      item.status = "error";
      renderQueue();
      pauseQueueForFailure(item);
      return;
    }
  }
}

function pumpSynthesis() {
  if (state.queuePaused || state.pauseRequested) return;
  for (const item of state.queue) {
    if (item.status !== "queued" || item.controller) continue;
    if (item.audioBase64) {
      item.status = "ready";
      continue;
    }
    startSynthesis(item);
  }
}

async function pumpSendLoop() {
  if (sendLoopRunning || state.queuePaused || state.pauseRequested) return;
  const next = state.queue.find((item) => item.status !== "done" && item.status !== "skipped");
  if (!next || next.status !== "ready") return;

  sendLoopRunning = true;
  state.currentQueueId = next.id;
  next.status = "sending";
  next.error = "";
  next.failureStage = "";
  next.abortAction = "";
  const controller = new AbortController();
  next.controller = controller;
  state.currentAbort = controller;
  hideFeedback();
  setBusyControls();
  renderQueue();
  updateStepsForQueue();

  let continueAfter = false;
  try {
    const result = await sendWithProgress(
      next.text,
      (event) => {
        if (controller.signal.aborted || next.controller !== controller) return;
        if (event.type === "progress" && event.stage === "sending") {
          next.status = "sending";
          renderQueue();
          updateStepsForQueue();
        }
      },
      controller.signal,
      { base64: next.audioBase64, mimeType: next.audioMimeType || "audio/wav" },
    );
    if (controller.signal.aborted || next.controller !== controller) {
      continueAfter = true;
      return;
    }
    next.controller = null;
    next.status = "done";
    next.error = "";
    next.failureStage = "";
    const feedbackText = describeSuccess(result, next);
    next.audioBase64 = "";
    next.audioBlob = null;
    setStep(els.stepInput, "done");
    setStep(els.stepSynth, "done");
    setStep(els.stepSend, "done");
    showFeedback("success", "语音发送成功", feedbackText);
    showToast("语音已发送");
    setStatus(els.onebotStatus, els.onebotStatusText, "ok", "OneBot 已连接");
    continueAfter = true;
  } catch (error) {
    if (controller.signal.aborted || next.controller !== controller) {
      continueAfter = true;
      return;
    }
    next.controller = null;
    next.status = "error";
    next.error = error?.message || "发送失败";
    next.failureStage = "sending";
    pauseQueueForFailure(next);
    return;
  } finally {
    sendLoopRunning = false;
    if (state.currentQueueId === next.id) state.currentQueueId = null;
    if (state.currentAbort === controller) state.currentAbort = null;
    if (continueAfter && !state.queuePaused) queueMicrotask(() => pumpQueue());
    syncQueueState();
  }
}

function pumpQueue() {
  if (state.queuePaused) {
    syncQueueState();
    return;
  }
  if (state.pauseRequested) {
    if (maybeFinalizePauseRequest()) return;
  } else {
    pumpSynthesis();
  }
  if (!state.pauseRequested) void pumpSendLoop();
  if (state.pauseRequested && maybeFinalizePauseRequest()) return;
  syncQueueState();
}

function handleQueueRetry() {
  if (state.processing || !state.queuePaused) return;
  const item =
    state.queue.find((entry) => entry.id === state.pausedItemId) ?? state.queue.find((entry) => entry.status === "error");
  state.queuePaused = false;
  state.pausedItemId = null;
  state.pauseRequested = false;
  if (item) {
    item.status = "queued";
    item.error = "";
    item.failureStage = "";
    item.attempts = 0;
    item.retryCount = 0;
    item.abortAction = "";
    item.controller = null;
    hideFeedback();
    resetSteps();
    pumpQueue();
    return;
  }
  syncQueueState();
}

function handleQueueSkip() {
  if (state.processing || !state.queuePaused) return;
  const item =
    state.queue.find((entry) => entry.id === state.pausedItemId) ?? state.queue.find((entry) => entry.status === "error");
  if (item) {
    item.status = "skipped";
    item.error = "";
    item.failureStage = "";
    item.controller = null;
    item.abortAction = "";
  }
  state.queuePaused = false;
  state.pausedItemId = null;
  state.pauseRequested = false;
  hideFeedback();
  resetSteps();
  renderQueue();
  setBusyControls();
  showToast("已跳过失败的条目");
  if (state.queue.some((entry) => ["queued", "synthesizing", "retrying", "ready"].includes(entry.status))) {
    pumpQueue();
  } else {
    syncQueueState();
  }
}

function handleQueuePauseClick() {
  if (!state.processing || state.queuePaused || state.pauseRequested) return;
  state.pauseRequested = true;
  renderQueue();
  showToast("将在进行中的合成 / 发送完成后暂停队列");
  if (maybeFinalizePauseRequest()) return;
  syncQueueState();
}

function handleQueueResume() {
  if (state.processing || !state.queuePaused || state.pausedItemId) return;
  state.queuePaused = false;
  state.pauseRequested = false;
  for (const item of state.queue) {
    if (item.status !== "paused") continue;
    item.status = "queued";
    item.error = "";
    item.failureStage = "";
    item.attempts = 0;
    item.retryCount = 0;
    item.abortAction = "";
    item.controller = null;
  }
  hideFeedback();
  resetSteps();
  renderQueue();
  showToast("已继续发送队列");
  pumpQueue();
}

function handleQueueClear() {
  if (state.processing || !state.queuePaused || state.pausedItemId) return;
  const waiting = state.queue.filter(isWaitingQueueItem).length;
  state.queue = state.queue.filter((entry) => !isWaitingQueueItem(entry));
  state.queuePaused = false;
  state.pauseRequested = false;
  state.pausedItemId = null;
  hideFeedback();
  resetSteps();
  renderQueue();
  setBusyControls();
  showToast(waiting > 0 ? `已清空排队中的 ${waiting} 条消息` : "没有排队中的消息");
}

function forcePauseQueueFromItem(targetItem, action) {
  for (const item of state.queue) {
    if (item === targetItem) continue;
    if (isActiveQueueItem(item)) abortAndResetItem(item);
  }
  const controller = targetItem.controller;
  targetItem.controller = null;
  if (controller && !controller.signal.aborted) controller.abort();
  state.currentQueueId = null;
  state.currentAbort = null;
  const preview = targetItem.text.length > 14 ? `${targetItem.text.slice(0, 14)}…` : targetItem.text;
  if (action === "delete") {
    const index = state.queue.indexOf(targetItem);
    if (index >= 0) state.queue.splice(index, 1);
    const remaining = state.queue.filter(isWaitingQueueItem).length;
    state.pauseRequested = false;
    state.pausedItemId = null;
    resetSteps();
    hideFeedback();
    if (remaining > 0) {
      state.queuePaused = true;
      showFeedback(
        "info",
        "已删除正在处理的语音，发送队列已暂停",
        `「${preview}」已从队列删除，后面还有 ${remaining} 条等待发送。点击「继续发送」可继续处理后面的消息。`,
      );
      showToast(`已删除正在处理的语音，队列已暂停（还有 ${remaining} 条）`);
    } else {
      state.queuePaused = false;
      showToast("已删除正在处理的语音");
    }
  } else {
    targetItem.status = "paused";
    targetItem.error = "";
    targetItem.failureStage = "";
    targetItem.attempts = 0;
    targetItem.retryCount = 0;
    targetItem.abortAction = "";
    state.queuePaused = true;
    state.pauseRequested = false;
    state.pausedItemId = null;
    resetSteps();
    hideFeedback();
    const others = state.queue.filter(isWaitingQueueItem).length - 1;
    showFeedback(
      "info",
      "当前语音已强制暂停，发送队列已暂停",
      `「${preview}」的合成/发送已中止并保留在队列中${others > 0 ? `，后面还有 ${others} 条等待` : ""}。点击「继续发送」会重新处理这条消息，也可以删除它或清空排队。`,
    );
    showToast("已强制暂停当前语音，发送队列已暂停");
  }
  syncQueueState();
}

function handleQueueItemPause(event) {
  const button = event.target instanceof HTMLElement ? event.target.closest("[data-pause-id]") : null;
  if (!button) return;
  const id = Number(button.dataset.pauseId);
  const item = state.queue.find((entry) => entry.id === id);
  if (!item || !isActiveQueueItem(item)) return;
  forcePauseQueueFromItem(item, "pause");
}

function handleQueueItemRemove(event) {
  const button = event.target instanceof HTMLElement ? event.target.closest("[data-remove-id]") : null;
  if (!button) return;
  const id = Number(button.dataset.removeId);
  const item = state.queue.find((entry) => entry.id === id);
  if (!item) return;

  if (isActiveQueueItem(item)) {
    forcePauseQueueFromItem(item, "delete");
    return;
  }

  const index = state.queue.findIndex(
    (entry) => entry.id === id && (entry.status === "queued" || entry.status === "paused" || entry.status === "ready"),
  );
  if (index < 0) return;
  const [removed] = state.queue.splice(index, 1);
  if (state.queuePaused && !state.pausedItemId && !state.queue.some(isWaitingQueueItem)) {
    state.queuePaused = false;
    state.pauseRequested = false;
  }
  renderQueue();
  setBusyControls();
  const preview = removed.text.length > 14 ? `${removed.text.slice(0, 14)}…` : removed.text;
  showToast(`已删除排队消息：${preview}`);
  pumpQueue();
}

async function handleSend() {
  if (state.onebotPreflight) return;
  if (state.queuePaused) {
    showToast(
      state.pausedItemId
        ? "发送队列已暂停，请先点击「重试此条」或「跳过并继续」"
        : "发送队列已手动暂停，请先点击「继续发送」或「清空排队」",
    );
    els.textInput.focus();
    return;
  }
  const text = els.textInput.value.trim();
  if (!text) {
    if (state.processing) {
      showToast("请先输入要发送的文字");
      els.textInput.focus();
      return;
    }
    resetSteps();
    setStep(els.stepInput, "error");
    showFeedback("error", "还没有文字", "请先输入要合成的文字，再点击确认发送。");
    els.textInput.focus();
    return;
  }
  if (!state.config?.ready) {
    showToast(`请先完成设置：${state.config?.missing?.join("、") || "连接配置"}`);
    openSettings();
    return;
  }

  // 发送前先检测 OneBot 连接；连接失败时不入队、不清空输入框，也不请求语音合成。
  state.onebotPreflight = true;
  setBusyControls();
  let onebotCheck;
  try {
    onebotCheck = await checkOneBotConnectionBeforeSend();
  } finally {
    state.onebotPreflight = false;
    setBusyControls();
  }
  if (!onebotCheck?.ok) {
    const reason = String(onebotCheck?.message || "无法连接 OneBot").replace(/[。.!！\s]+$/, "");
    showFeedback(
      "error",
      "OneBot 未连接",
      `${reason}。请先确认 OneBot 已启动并连接成功后再发送语音。`,
    );
    showToast("OneBot 未连接，未发送语音");
    els.textInput.focus();
    return;
  }

  // 刚试听过且文字没有改变：直接复用试听音频发送，不再请求语音服务重复合成。
  const previewAudioBlob =
    state.previewBlob && state.previewText && state.previewText === text ? state.previewBlob : null;
  clearPreviewCache();
  if (previewAudioBlob) closePreview();

  let previewAudioBase64 = "";
  let previewMimeType = "";
  if (previewAudioBlob) {
    try {
      previewAudioBase64 = await blobToBase64(previewAudioBlob);
      previewMimeType = previewAudioBlob.type || "audio/wav";
    } catch {
      previewAudioBase64 = "";
      previewMimeType = "";
    }
  }

  if (!state.processing) {
    // 新一轮发送：清掉上一轮已经结束的记录。
    state.queue = state.queue.filter((item) => item.status === "queued");
  }
  const item = {
    id: ++state.queueSeq,
    text,
    status: previewAudioBase64 ? "ready" : "queued",
    error: "",
    failureStage: "",
    attempts: 0,
    retryCount: 0,
    audioBase64: previewAudioBase64,
    audioMimeType: previewAudioBase64 ? previewMimeType : "",
    audioSource: previewAudioBase64 ? "preview" : "",
    controller: null,
    abortAction: "",
  };
  const aheadCount = state.queue.filter(
    (entry) => !["done", "skipped", "error"].includes(entry.status),
  ).length;
  state.queue.push(item);

  // 点击发送后立即清空输入框，可直接输入下一条；新消息会立即开始并发合成，发送仍严格按队列顺序。
  els.textInput.value = "";
  updateCharCount();
  els.textInput.focus();
  renderQueue();
  pumpQueue();
  if (aheadCount > 0) {
    showToast(`已加入发送队列，前面还有 ${aheadCount} 条`);
  }
}

async function handlePreview() {
  if (state.previewing) return;
  if (state.queuePaused) {
    showToast(state.pausedItemId ? "发送队列已暂停，请先处理失败的条目" : "发送队列已手动暂停，请先继续发送或清空排队");
    return;
  }
  if (state.processing) {
    showToast("发送队列正在处理中，请稍候");
    return;
  }
  const text = els.textInput.value.trim();
  if (!text) {
    showFeedback("error", "还没有文字", "请先输入要试听的文字。");
    els.textInput.focus();
    return;
  }
  if (!state.config?.tts?.ready) {
    showToast("请先完成语音服务设置");
    openSettings();
    return;
  }

  clearPreviewCache();
  closePreview();
  hideFeedback();
  resetSteps();
  state.previewing = true;
  setBusyControls();
  showFeedback("info", "正在生成试听", "正在请求语音服务合成，仅在本机播放，不会发送到 QQ。");

  try {
    const startedAt = performance.now();
    const response = await fetch("/api/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error?.message || `试听生成失败（${response.status}）`);
    }
    const blob = await response.blob();
    state.previewBlob = blob;
    state.previewText = text;
    state.previewUrl = URL.createObjectURL(blob);
    els.previewAudio.src = state.previewUrl;
    const elapsed = Math.round(performance.now() - startedAt);
    els.previewMeta.textContent = `仅在本机播放，不会发送 · 约 ${formatMs(elapsed)}`;
    els.previewBox.hidden = false;
    hideFeedback();
    try {
      await els.previewAudio.play();
    } catch {
      // 浏览器阻止自动播放时，用户可以点击音频控件播放。
    }
  } catch (error) {
    showFeedback("error", "试听失败", error.message || "请检查语音服务配置");
  } finally {
    state.previewing = false;
    setBusyControls();
  }
}

function handleTextInput() {
  updateCharCount();
  if (state.previewUrl || !els.previewBox.hidden) closePreview();
  if (!state.processing && !state.queuePaused) {
    resetSteps();
    hideFeedback();
    // 开始输入下一条时，收起上一轮已经结束的队列记录。
    if (state.queue.some((item) => item.status !== "queued")) {
      state.queue = state.queue.filter((item) => item.status === "queued");
      renderQueue();
    }
  }
}

const DEFAULT_QUICK_SEND_SHORTCUT = { ctrl: true, alt: false, shift: false, meta: false, code: "Enter" };
const SHORTCUT_STORAGE_KEY = "ttsVoiceSender.quickSendShortcut";
const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "CapsLock", "OS"]);

function normalizeShortcutCombo(combo) {
  if (!combo || typeof combo !== "object") return null;
  const code = String(combo.code ?? "").trim();
  const ctrl = Boolean(combo.ctrl);
  const alt = Boolean(combo.alt);
  const shift = Boolean(combo.shift);
  const meta = Boolean(combo.meta);
  if (!code || MODIFIER_KEYS.has(code)) return null;
  // 至少需要 Ctrl / Alt / ⌘ 之一，避免普通输入按键被当成快捷键。
  if (!ctrl && !alt && !meta) return null;
  return { ctrl, alt, shift, meta, code };
}

function loadQuickSendShortcut() {
  try {
    const raw = localStorage.getItem(SHORTCUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_QUICK_SEND_SHORTCUT };
    return normalizeShortcutCombo(JSON.parse(raw)) ?? { ...DEFAULT_QUICK_SEND_SHORTCUT };
  } catch {
    return { ...DEFAULT_QUICK_SEND_SHORTCUT };
  }
}

function saveQuickSendShortcut(combo) {
  try {
    localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(combo));
  } catch {
    // 浏览器禁用本地存储时，快捷键仅在本次页面会话中生效。
  }
}

function keyLabelFromCode(code) {
  if (code === "Enter") return "Enter";
  if (code === "NumpadEnter") return "Num Enter";
  if (code === "Space") return "Space";
  if (code === "Tab") return "Tab";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return `Num ${code.slice(6)}`;
  if (/^F\d{1,2}$/.test(code)) return code;
  const punctuation = {
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Backquote: "`",
    Comma: ",",
    Period: ".",
    Slash: "/",
    IntlBackslash: "\\",
    NumpadAdd: "Num +",
    NumpadSubtract: "Num -",
    NumpadMultiply: "Num *",
    NumpadDivide: "Num /",
    NumpadDecimal: "Num .",
  };
  if (punctuation[code]) return punctuation[code];
  return code.replace(/^Key/, "").replace(/^Digit/, "");
}

function quickSendShortcutParts(combo = state.quickSendShortcut) {
  const parts = [];
  if (combo.ctrl) parts.push("Ctrl");
  if (combo.alt) parts.push("Alt");
  if (combo.shift) parts.push("Shift");
  if (combo.meta) parts.push("⌘");
  parts.push(keyLabelFromCode(combo.code));
  return parts;
}

function quickSendShortcutText(combo = state.quickSendShortcut) {
  return quickSendShortcutParts(combo).join(" + ");
}

function renderShortcutButton() {
  if (!els.shortcutBtn) return;
  if (state.recordingShortcut) {
    els.shortcutBtn.classList.add("is-recording");
    els.shortcutKeys.innerHTML = '<span class="shortcut-recording-tip">请按下新快捷键…</span>';
    els.shortcutText.textContent = "Esc 取消 · Delete 恢复默认";
    els.shortcutBtn.title = "请按下包含 Ctrl / Alt / ⌘ 的快捷键；Esc 取消，Delete 恢复默认";
    els.shortcutBtn.setAttribute("aria-label", "正在录制快速发送快捷键");
    return;
  }
  els.shortcutBtn.classList.remove("is-recording");
  els.shortcutKeys.innerHTML = quickSendShortcutParts()
    .map((part) => `<kbd>${escapeHtml(part)}</kbd>`)
    .join('<span class="shortcut-plus">+</span>');
  els.shortcutText.textContent = "快速发送";
  const comboText = quickSendShortcutText();
  els.shortcutBtn.title = `快速发送快捷键：${comboText}（点击自定义）`;
  els.shortcutBtn.setAttribute("aria-label", `快速发送快捷键 ${comboText}，点击自定义`);
}

function startShortcutRecording() {
  if (state.recordingShortcut) {
    stopShortcutRecording();
    return;
  }
  state.recordingShortcut = true;
  els.textInput.blur();
  renderShortcutButton();
  els.shortcutBtn.focus();
  showToast("请按下新的快捷键（需包含 Ctrl / Alt / ⌘）；Esc 取消，Delete 恢复默认");
}

function stopShortcutRecording({ focusInput = true } = {}) {
  state.recordingShortcut = false;
  renderShortcutButton();
  if (focusInput) els.textInput.focus();
}

function handleShortcutCapture(event) {
  if (!state.recordingShortcut) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.isComposing) return;
  if (event.key === "Escape") {
    stopShortcutRecording();
    showToast("已取消自定义快捷键");
    return;
  }
  if (MODIFIER_KEYS.has(event.key) || MODIFIER_KEYS.has(event.code)) return;
  const plainDelete = (event.key === "Delete" || event.key === "Backspace") && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
  if (plainDelete) {
    state.quickSendShortcut = { ...DEFAULT_QUICK_SEND_SHORTCUT };
    saveQuickSendShortcut(state.quickSendShortcut);
    stopShortcutRecording();
    showToast(`已恢复默认快捷键：${quickSendShortcutText()}`);
    return;
  }
  const combo = normalizeShortcutCombo({
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
    code: event.code || event.key,
  });
  if (!combo) {
    showToast("快捷键至少需要包含 Ctrl / Alt / ⌘ 之一，请重新按下");
    return;
  }
  state.quickSendShortcut = combo;
  saveQuickSendShortcut(combo);
  stopShortcutRecording();
  showToast(`快速发送快捷键已设为：${quickSendShortcutText(combo)}`);
}

function cancelShortcutRecordingOnOutsideClick(event) {
  if (!state.recordingShortcut) return;
  const target = event.target;
  if (target instanceof HTMLElement && target.closest("#shortcut-btn")) return;
  stopShortcutRecording({ focusInput: false });
}

function matchesQuickSendShortcut(event) {
  const combo = state.quickSendShortcut;
  if (!combo) return false;
  if (Boolean(event.ctrlKey) !== combo.ctrl) return false;
  if (Boolean(event.altKey) !== combo.alt) return false;
  if (Boolean(event.shiftKey) !== combo.shift) return false;
  if (Boolean(event.metaKey) !== combo.meta) return false;
  return (event.code || event.key) === combo.code;
}

function bindEvents() {
  els.openSettingsTop.addEventListener("click", openSettings);
  els.openSettingsSide.addEventListener("click", openSettings);
  els.targetBannerMain.addEventListener("click", openSettings);
  els.targetEditBtn.addEventListener("click", openSettings);
  els.quickTargetTypeBtn.addEventListener("click", handleQuickTargetSwitch);
  els.targetHistoryBtn.addEventListener("click", handleTargetHistoryButtonClick);
  els.targetHistoryMenu.addEventListener("click", handleTargetHistoryMenuClick);
  els.targetHistoryMenu.addEventListener("click", handleTargetHistoryRemoveClick);
  els.targetHistoryClearBtn?.addEventListener("click", () => void clearTargetHistory("all"));
  els.targetHistoryChips.addEventListener("click", handleTargetHistoryChipClick);
  els.targetHistoryChips.addEventListener("click", handleTargetHistoryChipRemoveClick);
  els.targetHistoryClearChipsBtn?.addEventListener("click", () => void clearTargetHistory(state.activeTargetType));
  els.queueRetryBtn.addEventListener("click", handleQueueRetry);
  els.queueSkipBtn.addEventListener("click", handleQueueSkip);
  els.queuePauseBtn.addEventListener("click", handleQueuePauseClick);
  els.queueResumeBtn.addEventListener("click", handleQueueResume);
  els.queueClearBtn.addEventListener("click", handleQueueClear);
  els.queueList.addEventListener("click", handleQueueItemPause);
  els.queueList.addEventListener("click", handleQueueItemRemove);
  els.settingsClose.addEventListener("click", handleCancelAndClose);
  els.saveCloseSettings.addEventListener("click", handleSaveAndClose);
  els.cancelCloseSettings.addEventListener("click", handleCancelAndClose);
  // 只有左键「在遮罩层按下 + 在遮罩层松开」才算点击遮罩关闭。
  // 选中文字时拖到弹窗外（或从遮罩层按下拖进弹窗）再松开，浏览器 click 的 target 是公共祖先（遮罩层），
  // 不能据此关闭设置窗口，否则全选/拖选文字时会误退出。
  let modalPointerDownOnBackdrop = false;
  els.settingsModal.addEventListener("pointerdown", (event) => {
    modalPointerDownOnBackdrop = event.button === 0 && event.target === els.settingsModal;
  });
  els.settingsModal.addEventListener("pointerup", (event) => {
    const shouldClose = modalPointerDownOnBackdrop && event.button === 0 && event.target === els.settingsModal;
    modalPointerDownOnBackdrop = false;
    if (shouldClose) handleCancelAndClose();
  });
  els.settingsModal.addEventListener("pointercancel", () => {
    modalPointerDownOnBackdrop = false;
  });
  document.addEventListener("click", (event) => {
    if (els.targetHistoryMenu.hidden) return;
    const target = event.target;
    if (target instanceof Node && els.targetBanner.contains(target)) return;
    closeTargetHistoryMenu();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkForUpdates();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!els.targetHistoryMenu.hidden) closeTargetHistoryMenu();
    if (!els.settingsModal.hidden) handleCancelAndClose();
  });
  document.addEventListener("keydown", handleShortcutCapture, true);
  document.addEventListener("pointerdown", cancelShortcutRecordingOnOutsideClick, true);
  els.shortcutBtn.addEventListener("click", startShortcutRecording);

  els.settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const sectionId = document.activeElement?.closest?.(".settings-section")?.id;
    if (sectionId === "tts-settings-section") handleSaveTts();
    else if (sectionId === "onebot-settings-section") handleSaveOneBot();
    else if (sectionId === "target-settings-section") handleSaveTarget();
  });

  els.providerGrid.addEventListener("click", handleProviderGridClick);
  for (const container of [els.providerFields, els.providerAdvancedFields]) {
    container.addEventListener("input", handleProviderFormEvent);
    container.addEventListener("change", handleProviderFormEvent);
  }
  els.ttsSection.addEventListener("input", clearTtsTestResult);
  els.ttsSection.addEventListener("change", clearTtsTestResult);
  els.testTtsBtn.addEventListener("click", handleTestTts);
  els.saveTtsBtn.addEventListener("click", handleSaveTts);
  els.saveOnebotBtn.addEventListener("click", handleSaveOneBot);
  els.saveTargetBtn.addEventListener("click", handleSaveTarget);

  for (const [sectionName, section, statusEl] of [
    ["tts", els.ttsSection, els.ttsSaveStatus],
    ["onebot", els.onebotSection, els.onebotSaveStatus],
    ["target", els.targetSection, els.targetSaveStatus],
  ]) {
    const handleDirty = (event) => {
      if (event.target === els.groupSearch || event.target === els.userSearch) return;
      markSectionDirty(sectionName, statusEl);
    };
    section.addEventListener("input", handleDirty);
    section.addEventListener("change", handleDirty);
  }

  els.transportHttp.addEventListener("change", updateTransportFields);
  els.transportWs.addEventListener("change", updateTransportFields);
  els.targetGroupRadio.addEventListener("change", handleTargetTypeChange);
  els.targetUserRadio.addEventListener("change", handleTargetTypeChange);
  els.onebotTargetId.addEventListener("input", syncTargetInputsToDraft);
  els.onebotTargetId.addEventListener("input", schedulePrivateNameLookup);
  els.onebotTargetId.addEventListener("change", lookupPrivateNameNow);
  els.onebotTargetName.addEventListener("input", syncTargetInputsToDraft);

  els.clearOnebotToken.addEventListener("change", () => {
    els.onebotToken.disabled = els.clearOnebotToken.checked;
    if (els.clearOnebotToken.checked) els.onebotToken.value = "";
  });

  els.testOnebotBtn.addEventListener("click", handleTestOneBot);
  els.loadGroupsBtn.addEventListener("click", handleLoadGroups);
  els.groupSearch.addEventListener("input", handleGroupSearchInput);
  els.groupSelect.addEventListener("change", handleGroupSelect);
  els.loadUsersBtn.addEventListener("click", handleLoadUsers);
  els.userSearch.addEventListener("input", handleUserSearchInput);
  els.userSelect.addEventListener("change", handleUserSelect);

  els.textInput.addEventListener("input", handleTextInput);
  els.textInput.addEventListener("keydown", (event) => {
    if (state.recordingShortcut || event.isComposing) return;
    if (matchesQuickSendShortcut(event)) {
      event.preventDefault();
      handleSend();
    }
  });
  els.sendBtn.addEventListener("click", handleSend);
  els.previewBtn.addEventListener("click", handlePreview);
  els.previewClose.addEventListener("click", closePreview);
}

async function init() {
  bindEvents();
  state.quickSendShortcut = loadQuickSendShortcut();
  renderShortcutButton();
  updateCharCount();
  renderQueue();
  try {
    await loadConfig();
    checkOneBotStatus({ silent: true });
  } catch (error) {
    showFeedback("error", "初始化失败", error.message || "无法读取本机配置");
  }
  void checkForUpdates();
  window.setInterval(() => {
    if (document.visibilityState !== "hidden") void checkForUpdates();
  }, UPDATE_CHECK_INTERVAL_MS);
}

init();
