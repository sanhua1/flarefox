/* Flarefox: settings sync through the official Firefox Sync (Firefox Account).
 *
 * 传输：Firefox 同步的“设置（prefs）”引擎会同步任何存在本地控制 pref
 *   `services.sync.prefs.sync.<name>` 的偏好（Firefox 156/160：只检查控制 pref 是否存在，
 *   见 omni.ja modules/services-sync/engines/prefs.sys.mjs）。
 *
 * 但 prefs 引擎是“整条 pref 覆盖、远端优先、缺失即清空”，不适合直接同步各模块的 JSON 设置。
 * 所以只让一个“同步信封” pref（SYNC_DATA_PREF）参与 Firefox 同步，信封内按字段记录
 * [值, 逻辑时间戳, 设备 ID]，由 sync-logic.mjs 做按字段的“后写者胜”合并：
 *   - 两台设备改不同字段互不覆盖；同字段以后修改者为准（混合逻辑时钟抵御时钟偏差）
 *   - 首次启用 / 新设备：与默认值相同的字段时间戳为 0，永远不会覆盖别的设备
 *   - 新增配置：本机不认识的字段原样保留在信封里；升级后首次出现的字段采用信封中的值
 *
 * 新增一个需要同步的设置：在 SPECS 里加一行即可（对象型逐字段同步，数组等用 "whole"）。
 * 本机专属的 pref（flarefox.dev.*、调试、安装标记、本状态 pref）不要加进 SPECS。
 */

import {
  emptyState,
  flattenPref,
  parseEnvelope,
  reconcile,
  applyToRaw,
  envelopeHasEntries,
  planBootstrap,
  planSyncWrite,
} from "chrome://flarefox/content/modules/sync-logic.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  UIState: "resource://services-sync/UIState.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  // 注意：defineESModuleGetters 按“导出名”取值，键名必须与模块导出同名
  TABS_DEFAULTS: "chrome://flarefox/content/modules/FlarefoxTabs.sys.mjs",
  DISCARD_DEFAULTS: "chrome://flarefox/content/modules/FlarefoxDiscard.sys.mjs",
  HISTORY_DEFAULTS: "chrome://flarefox/content/modules/FlarefoxHistory.sys.mjs",
  NEWTAB_DEFAULTS: "chrome://flarefox/content/newtab/newtab-config.mjs",
  GESTURES_DEFAULTS: "chrome://flarefox/content/modules/gesture-logic.mjs",
  UPDATE_DEFAULTS: "chrome://flarefox/content/modules/FlarefoxUpdater.sys.mjs",
});

export const SYNC_ENABLED_PREF = "flarefox.sync.enabled"; // 本机开关，默认 true，不同步
export const SYNC_DATA_PREF = "flarefox.sync.data.v1"; // 同步信封（唯一参与 Firefox 同步的 pref）
const SYNC_STATE_PREF = "flarefox.sync.state.v1"; // 本机合并状态，不同步
const DEVICE_ID_PREF = "flarefox.sync.deviceId"; // 本机设备 ID，不同步
const PUSHED_PREF = "flarefox.sync.pushed"; // 已确认服务器上存在的信封摘要，不同步
const HYDRATED_PREF = "flarefox.sync.hydrated"; // 本机是否已完成首次云端拉取对齐（不同步；防止新装/重装空壳覆盖云端）
// Firefox 设置引擎“本地已修改”标记：只有为 true 时才会上传（启动阶段的写入不会被它的追踪器捕获）
const PREFS_ENGINE_MODIFIED_PREF = "services.sync.engine.prefs.modified";
const PREFS_LAST_SYNC_PREF = "services.sync.prefs.lastSync";
const RETRY_MIN_INTERVAL_MS = 60 * 1000;
const CONTROL_PREFIX = "services.sync.prefs.sync.";
const SEEN_PREFIX = "services.sync.prefs.sync-seen.";
const PREFS_ENGINE_PREF = "services.sync.engine.prefs";

const APPEARANCE_COLORS = [
  "bg",
  "fg",
  "fieldBg",
  "accent",
  "popupBg",
  "hoverBg",
  "activeFg",
  "fieldFg",
  "tabBg",
];

/**
 * 参与同步的设置。
 *   pref    本机 pref 名
 *   group   信封里的字段前缀
 *   mode    "object"（逐字段）| "whole"（整体）
 *   defaults() 返回默认值对象（首次观察到时与之相同的字段不参与竞争）
 *   isDefault / ignoreChange 可选的特殊判断
 *   refresh 应用远端值后需要刷新窗口（外观、工具栏）
 */
const SPECS = [
  { pref: "flarefox.tabs.v1", group: "tabs", mode: "object", defaults: () => lazy.TABS_DEFAULTS },
  { pref: "flarefox.discard.v1", group: "discard", mode: "object", defaults: () => lazy.DISCARD_DEFAULTS },
  { pref: "flarefox.history.v1", group: "history", mode: "object", defaults: () => lazy.HISTORY_DEFAULTS },
  {
    pref: "flarefox.appearance.v1",
    group: "appearance",
    mode: "object",
    refresh: true,
    // 空字符串表示“跟随当前 Firefox 主题默认值”，不参与跨设备竞争
    isDefault: (field, json) => {
      if (field === "tooltipDelayMs") return json === "500";
      if (APPEARANCE_COLORS.includes(field)) return json === '""';
      return false;
    },
  },
  { pref: "flarefox.quickActions.v1", group: "quickActions", mode: "whole", refresh: true },
  { pref: "flarefox.toolbarRows.v1", group: "toolbarRows", mode: "object", refresh: true },
  // 新标签页：设置逐字段；卡片/分组样式以书签 guid 为字段（删除写 null 墓碑），分组与图标本身走书签同步
  { pref: "flarefox.newtab.v1", group: "newtab", mode: "object", defaults: () => lazy.NEWTAB_DEFAULTS },
  { pref: "flarefox.newtab.styles.v1", group: "newtabStyles", mode: "object" },
  // 鼠标手势：设置逐字段；手势列表 gestures 是一个字段（整张表一起同步）
  { pref: "flarefox.gestures.v1", group: "gestures", mode: "object", defaults: () => lazy.GESTURES_DEFAULTS },
  // 固定标签页（FlarefoxPinSync，v0.7.34）：以网址为字段逐个合并，取消固定写 { pinned: false } 墓碑
  { pref: "flarefox.pinned.v1", group: "pinned", mode: "object" },
  // 自动更新检测偏好（开关与检测间隔；检查结果与跳过版本在 update.state.v1 保留本机独立）
  { pref: "flarefox.update.v1", group: "update", mode: "object", defaults: () => lazy.UPDATE_DEFAULTS },
];
const SPEC_BY_GROUP = new Map(SPECS.map((s) => [s.group, s]));
/** 旧版（v0.7.0）直接同步的 pref：需要撤销其控制 pref。 */
const LEGACY_DIRECT_PREFS = SPECS.map((s) => s.pref);

// ---------------------------------------------------------------------------
// 基础读写
// ---------------------------------------------------------------------------

export function isSyncEnabled() {
  try {
    return Services.prefs.getBoolPref(SYNC_ENABLED_PREF, true);
  } catch (_) {
    return true;
  }
}

function getDeviceId() {
  let id = "";
  try {
    id = Services.prefs.getStringPref(DEVICE_ID_PREF, "");
  } catch (_) {}
  if (!id) {
    id = Services.uuid.generateUUID().toString().replace(/[{}]/g, "").slice(0, 12);
    Services.prefs.setStringPref(DEVICE_ID_PREF, id);
  }
  return id;
}

function readRaw(pref) {
  try {
    if (!Services.prefs.prefHasUserValue(pref)) return undefined;
    return JSON.parse(Services.prefs.getStringPref(pref, ""));
  } catch (_) {
    return undefined;
  }
}

function loadState() {
  try {
    const s = JSON.parse(Services.prefs.getStringPref(SYNC_STATE_PREF, ""));
    if (s && typeof s === "object" && s.entries && s.lv) return s;
  } catch (_) {}
  return emptyState();
}

function saveState(state) {
  const text = JSON.stringify(state);
  if (Services.prefs.getStringPref(SYNC_STATE_PREF, "") !== text) {
    Services.prefs.setStringPref(SYNC_STATE_PREF, text);
  }
}

/** 控制 pref：开启时只让信封参与同步；同时撤销旧版直接同步各设置的控制 pref。 */
export function applySyncControlPrefs() {
  const on = isSyncEnabled();
  const setControl = (name, enabled) => {
    const control = CONTROL_PREFIX + name;
    try {
      if (enabled) {
        if (Services.prefs.getBoolPref(control, false) !== true) Services.prefs.setBoolPref(control, true);
      } else if (Services.prefs.prefHasUserValue(control)) {
        Services.prefs.clearUserPref(control);
      }
    } catch (e) {
      console.error("[FlarefoxSync] control pref failed", name, e);
    }
  };
  setControl(SYNC_DATA_PREF, on);
  for (const name of LEGACY_DIRECT_PREFS) {
    setControl(name, false);
    try {
      if (Services.prefs.prefHasUserValue(SEEN_PREFIX + name)) Services.prefs.clearUserPref(SEEN_PREFIX + name);
    } catch (_) {}
  }
}

// ---------------------------------------------------------------------------
// 协调：本机设置 ⇄ 同步信封
// ---------------------------------------------------------------------------

let busy = false;
let again = false;
let lastWritten = ""; // 本进程最近一次写入的信封（用来区分“我们写的”和“同步下载的”）
let lastRetryAt = 0;
const hydratedListeners = new Set();

function isHydrated() {
  try {
    return Services.prefs.getBoolPref(HYDRATED_PREF, false);
  } catch (_) {
    return false;
  }
}

function setHydrated(val) {
  const next = Boolean(val);
  try {
    if (Services.prefs.getBoolPref(HYDRATED_PREF, false) !== next) {
      Services.prefs.setBoolPref(HYDRATED_PREF, next);
    }
  } catch (_) {}
  if (next && hydratedListeners.size) {
    for (const fn of [...hydratedListeners]) {
      try {
        fn();
      } catch (e) {
        console.error("[FlarefoxSync] hydrated listener failed", e);
      }
    }
  }
}

/**
 * 本机是否正在等待首次云端拉取（新装或卸载重装后、尚未完成首次同步前为 true）。
 * 同步被禁用时返回 false（不阻塞纯本地功能或测试）。
 */
export function isAwaitingInitialPull() {
  return isSyncEnabled() && !isHydrated();
}

/** 订阅“首次云端拉取完成（或同步关闭）”通知；若已就绪立即异步回调。返回取消函数。 */
export function onHydrated(fn) {
  if (!isAwaitingInitialPull()) {
    lazy.setTimeout(() => {
      try {
        fn();
      } catch (e) {
        console.error("[FlarefoxSync] hydrated listener failed", e);
      }
    }, 0);
    return () => {};
  }
  hydratedListeners.add(fn);
  return () => hydratedListeners.delete(fn);
}

/** 若本机从未拉取过云端数据且 Firefox 已有旧的 prefs.lastSync 游标，将其归零以强制重新拉取云端记录。 */
function ensureInitialPullCursor() {
  const state = loadState();
  const plan = planBootstrap({
    hydrated: isHydrated(),
    hasPushed: Services.prefs.prefHasUserValue(PUSHED_PREF) && Boolean(Services.prefs.getStringPref(PUSHED_PREF, "")),
    envelopeText: readEnvelopeText(),
    stateEntries: state.entries,
    prefsLastSync: Services.prefs.getStringPref(PREFS_LAST_SYNC_PREF, "0"),
  });
  if (plan.hydrated) {
    setHydrated(true);
    return;
  }
  if (plan.resetPrefsLastSync) {
    try {
      Services.prefs.setStringPref(PREFS_LAST_SYNC_PREF, "0");
    } catch (_) {}
  }
  // 清理可能残留的 sync-seen，避免未设置信封时 prefs 引擎按旧 seen 状态上传 null
  for (const name of [SYNC_DATA_PREF, CONTROL_PREFIX + SYNC_DATA_PREF]) {
    try {
      if (Services.prefs.prefHasUserValue(SEEN_PREFIX + name)) Services.prefs.clearUserPref(SEEN_PREFIX + name);
    } catch (_) {}
  }
}

/** 短摘要（djb2），只用于判断两个信封是否相同。 */
function digest(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

function readEnvelopeText() {
  return Services.prefs.getStringPref(SYNC_DATA_PREF, "");
}

function isPushed(text) {
  return Services.prefs.getStringPref(PUSHED_PREF, "") === digest(text);
}

function markPushed(text) {
  Services.prefs.setStringPref(PUSHED_PREF, digest(text));
}

/** 让 Firefox 下一次同步一定上传“设置”记录。 */
function markNeedsUpload() {
  try {
    if (!Services.prefs.getBoolPref(PREFS_ENGINE_MODIFIED_PREF, false)) {
      Services.prefs.setBoolPref(PREFS_ENGINE_MODIFIED_PREF, true);
    }
  } catch (_) {}
}

/** 执行一次协调（幂等）。返回是否向本机写入了远端设置。 */
export function reconcileNow() {
  if (!isSyncEnabled()) return false;
  if (busy) {
    again = true;
    return false;
  }
  busy = true;
  let appliedAny = false;
  try {
    for (let round = 0; round < 3; round++) {
      again = false;
      appliedAny = runOnce() || appliedAny;
      if (!again) break;
    }
  } catch (e) {
    console.error("[FlarefoxSync] reconcile failed", e);
  } finally {
    busy = false;
  }
  return appliedAny;
}

function runOnce() {
  const deviceId = getDeviceId();
  const raws = new Map();
  const local = {};
  for (const spec of SPECS) {
    const raw = readRaw(spec.pref);
    raws.set(spec.group, raw);
    Object.assign(local, flattenPref(spec, raw));
  }

  const isDefault = (key, json, localMap) => {
    const slash = key.indexOf("/");
    const group = slash < 0 ? key : key.slice(0, slash);
    const field = slash < 0 ? "" : key.slice(slash + 1);
    const spec = SPEC_BY_GROUP.get(group);
    if (!spec) return false;
    if (spec.isDefault) return spec.isDefault(field, json, localMap);
    if (!field || !spec.defaults) return false;
    let defs = null;
    try {
      defs = spec.defaults();
    } catch (_) {}
    return Boolean(defs) && field in defs && JSON.stringify(defs[field]) === json;
  };
  const ignoreChange = (key, localMap) => {
    const slash = key.indexOf("/");
    const spec = SPEC_BY_GROUP.get(slash < 0 ? key : key.slice(0, slash));
    return Boolean(spec?.ignoreChange) && spec.ignoreChange(key.slice(slash + 1), localMap);
  };

  const state = loadState();
  const remote = parseEnvelope(Services.prefs.getStringPref(SYNC_DATA_PREF, ""));
  const { applies, envelope } = reconcile(state, local, remote, {
    now: Date.now(),
    deviceId,
    isDefault,
    ignoreChange,
  });

  // 先保存状态（lv 已更新为将要写入的值），再写设置：设置的 pref 观察者触发的下一次协调将是空操作
  saveState(state);

  let needRefresh = false;
  let appliedAny = false;
  const applyKeys = Object.keys(applies);
  if (applyKeys.length) {
    for (const spec of SPECS) {
      const mine = {};
      for (const key of applyKeys) {
        if (key === spec.group || key.startsWith(`${spec.group}/`)) mine[key] = applies[key];
      }
      if (!Object.keys(mine).length) continue;
      const next = applyToRaw(spec, raws.get(spec.group), mine);
      if (next === undefined) continue;
      Services.prefs.setStringPref(spec.pref, JSON.stringify(next));
      appliedAny = true;
      if (spec.refresh) needRefresh = true;
    }
  }

  const currentText = readEnvelopeText();
  const action = planSyncWrite({
    hydrated: isHydrated(),
    envelope,
    currentEnvelopeText: currentText,
    isPushed: isPushed(envelope),
  });
  if (action.writeEnvelope) {
    lastWritten = envelope;
    Services.prefs.setStringPref(SYNC_DATA_PREF, envelope);
  }
  // 只有已完成首次拉取且有真实非默认改动时才标脏上传；绝不用空壳信封覆盖云端
  if (action.markNeedsUpload) markNeedsUpload();

  if (needRefresh) refreshAllWindows();
  return appliedAny;
}

function refreshAllWindows() {
  const windows = Services.wm.getEnumerator("navigator:browser");
  while (windows.hasMoreElements()) {
    try {
      windows.getNext()?.FlarefoxSettings?.refresh?.();
    } catch (_) {}
  }
}

let timer = 0;
function schedule(delay) {
  if (timer) lazy.clearTimeout(timer);
  timer = lazy.setTimeout(() => {
    timer = 0;
    reconcileNow();
  }, delay);
}

// ---------------------------------------------------------------------------
// 初始化与对外接口
// ---------------------------------------------------------------------------

let initialized = false;
/** 每个进程只需一次（多窗口重复调用无副作用）。 */
export function init() {
  // 先判断启动水合状态并在需要时归零 prefs.lastSync，再写控制 pref，确保下次同步必先下载云端信封
  if (isSyncEnabled()) ensureInitialPullCursor();
  applySyncControlPrefs();
  if (initialized) return;
  initialized = true;

  // 本机设置变化：稍等合并连续修改再记录
  const localObserver = { observe: () => schedule(400) };
  for (const spec of SPECS) Services.prefs.addObserver(spec.pref, localObserver);
  // 信封变化：不是我们写的 → 来自 Firefox 同步下载，说明服务器上就是这一份；立刻解除首次拉取锁并合并应用
  Services.prefs.addObserver(SYNC_DATA_PREF, {
    observe: () => {
      const text = readEnvelopeText();
      if (text && text !== lastWritten) {
        markPushed(text);
        if (!isHydrated()) setHydrated(true);
      }
      schedule(0);
    },
  });

  // 远端 prefs 引擎成功下载并应用过一次 → 即使云端当时还没有 Flarefox 信封，也确认完成了首次拉取
  Services.obs.addObserver(
    {
      observe(_subject, _topic, data) {
        if (data !== "prefs" || !isSyncEnabled()) return;
        if (!isHydrated()) {
          setHydrated(true);
          schedule(0);
        }
      },
    },
    "weave:engine:sync:applied"
  );

  // 上传确认：设置引擎上传成功 → 当前信封已在服务器上
  Services.obs.addObserver(
    {
      observe(subject, _topic, data) {
        if (data !== "prefs") return;
        const counts = subject?.wrappedJSObject?.object;
        if (counts && counts.sent > 0 && !counts.failed) {
          const text = readEnvelopeText();
          if (text) markPushed(text);
        }
      },
    },
    "weave:engine:sync:uploaded"
  );

  // 每轮同步成功结束：
  // 1) 若仍在等待首次拉取且 prefs 引擎已经拿到过非零游标（说明服务器连上了但云端为空），完成水合并检查本地改动；
  // 2) 若已完成首次拉取且本机有效信封仍未上传（例如被 Firefox“服务器优先”冲突规则丢弃），重新标记并补一次同步。
  Services.obs.addObserver(
    {
      observe() {
        if (!isSyncEnabled()) return;
        if (!isHydrated()) {
          const last = Services.prefs.getStringPref(PREFS_LAST_SYNC_PREF, "0");
          if (last && last !== "0" && last !== "0.0") {
            setHydrated(true);
            reconcileNow();
          } else {
            return;
          }
        }
        const text = readEnvelopeText();
        if (!text || !envelopeHasEntries(text) || isPushed(text)) return;
        markNeedsUpload();
        const now = Date.now();
        if (now - lastRetryAt < RETRY_MIN_INTERVAL_MS) return;
        lastRetryAt = now;
        lazy.setTimeout(() => {
          try {
            Services.wm.getMostRecentWindow("navigator:browser")?.gSync?.doSync?.();
          } catch (_) {}
        }, 5000);
      },
    },
    "weave:service:sync:finish"
  );
  Services.prefs.addObserver(SYNC_ENABLED_PREF, {
    observe: () => {
      if (isSyncEnabled()) ensureInitialPullCursor();
      else if (hydratedListeners.size) {
        // 同步关闭时唤醒等待中的模块（如 FlarefoxPinSync）
        for (const fn of [...hydratedListeners]) {
          try {
            fn();
          } catch (_) {}
        }
      }
      applySyncControlPrefs();
      schedule(0);
    },
  });

  // 启动时做一次本地状态登记；若处于首次拉取阶段（!hydrated），绝不写空壳信封也不标脏上传
  reconcileNow();

  // 新装 / 重装且已登录 Firefox 同步时：几秒后主动拉取一次，尽快把云端设置同步到位
  if (isAwaitingInitialPull()) {
    lazy.setTimeout(() => {
      try {
        if (!isAwaitingInitialPull()) return;
        const st = getStatus();
        if (st.state === "ok" && !st.syncing) {
          Services.wm.getMostRecentWindow("navigator:browser")?.gSync?.doSync?.();
        }
      } catch (_) {}
    }, 4500);
  }
}

export function setSyncEnabled(on) {
  Services.prefs.setBoolPref(SYNC_ENABLED_PREF, Boolean(on));
  applySyncControlPrefs();
}

/**
 * 读取当前同步状态（供侧栏按钮与设置页显示）。
 * state: "disabled" | "signed-out" | "unverified" | "login-failed" | "sync-off" | "prefs-off" | "ok"
 */
export function getStatus() {
  const out = {
    enabled: isSyncEnabled(),
    state: "signed-out",
    syncing: false,
    lastSync: 0,
    email: "",
  };
  try {
    const ui = lazy.UIState.get();
    out.syncing = Boolean(ui.syncing);
    out.lastSync = ui.lastSync ? new Date(ui.lastSync).getTime() : 0;
    out.email = ui.email || "";
    const S = lazy.UIState;
    if (ui.status === S.STATUS_NOT_CONFIGURED) out.state = "signed-out";
    else if (ui.status === S.STATUS_NOT_VERIFIED) out.state = "unverified";
    else if (ui.status === S.STATUS_LOGIN_FAILED) out.state = "login-failed";
    else if (ui.status === S.STATUS_SIGNED_IN && !ui.syncEnabled) out.state = "sync-off";
    else if (ui.status === S.STATUS_SIGNED_IN) {
      out.state = Services.prefs.getBoolPref(PREFS_ENGINE_PREF, true) ? "ok" : "prefs-off";
    }
  } catch (e) {
    console.error("[FlarefoxSync] getStatus failed", e);
  }
  if (!out.enabled) out.state = "disabled";
  return out;
}

/** 主动同步：先把本机未记录的修改写进信封，再触发 Firefox 同步；未就绪时打开对应页面。 */
export function syncNow(win) {
  const st = getStatus();
  try {
    if (st.state === "ok") {
      ensureInitialPullCursor();
      applySyncControlPrefs();
      if (timer) {
        lazy.clearTimeout(timer);
        timer = 0;
      }
      reconcileNow();
      win.gSync?.doSync?.();
      return "syncing";
    }
    if (st.state === "disabled") {
      win.FlarefoxSettings?.open?.();
      return "disabled";
    }
    if (st.state === "login-failed" || st.state === "unverified") {
      win.gSync?.openSignInAgainPage?.("flarefox");
      return st.state;
    }
    if (st.state === "signed-out") {
      win.gSync?.openFxAEmailFirstPage?.("flarefox");
      return st.state;
    }
    win.gSync?.openPrefs?.("flarefox");
    return st.state;
  } catch (e) {
    console.error("[FlarefoxSync] syncNow failed", e);
    return "error";
  }
}

export function openFirefoxSyncPrefs(win) {
  try {
    win.gSync?.openPrefs?.("flarefox");
  } catch (e) {
    console.error("[FlarefoxSync] open prefs failed", e);
  }
}

/** 订阅同步状态变化（UIState 广播 sync-ui-state:update）。返回取消函数。 */
export function subscribe(fn) {
  const topic = "sync-ui-state:update";
  const obs = { observe: () => fn(getStatus()) };
  const prefObs = { observe: () => fn(getStatus()) };
  Services.obs.addObserver(obs, topic);
  Services.prefs.addObserver(SYNC_ENABLED_PREF, prefObs);
  Services.prefs.addObserver(PREFS_ENGINE_PREF, prefObs);
  return () => {
    try {
      Services.obs.removeObserver(obs, topic);
      Services.prefs.removeObserver(SYNC_ENABLED_PREF, prefObs);
      Services.prefs.removeObserver(PREFS_ENGINE_PREF, prefObs);
    } catch (_) {}
  };
}
