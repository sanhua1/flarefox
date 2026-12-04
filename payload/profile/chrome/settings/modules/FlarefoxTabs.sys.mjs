/* Flarefox: native privileged tree-tabs engine.
 *
 * 进程级模块：每个浏览器窗口维护一份 WindowTreeController，负责：
 * - 为每个标签分配稳定唯一 ID（SessionStore 持久化，并自动处理复制标签的 ID 碰撞）
 * - 基于 openerTab 自动建树、维护父子关系与折叠状态（SessionStore 持久化）
 * - 关闭父标签时按配置（folded / promote / all）级联关闭或上提子标签
 * - 以 requestAnimationFrame 合帧向特权侧栏 UI 推送不可变视图快照
 */

import {
  buildTreeModel,
  getSubtreeIds,
  computeNewTabPlacement,
  computeCloseAction,
  computeFoldToggle,
  resolveSideberyTreeMigration,
  computeDropPlan,
  computeMultiDropPlan,
  computeMultiSelection,
} from "chrome://flarefox/content/sidebar/tree-logic.mjs";
import { serializeTopPanels } from "chrome://flarefox/content/sidebar/panel-logic.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  RecentlyClosedTabsAndWindowsMenuUtils:
    "moz-src:///browser/components/sessionstore/RecentlyClosedTabsAndWindowsMenuUtils.sys.mjs",
});

function getSessionStore(win) {
  try {
    if (win?.SessionStore) return win.SessionStore;
  } catch (_) {}
  try {
    return lazy.SessionStore;
  } catch (e) {
    console.error("[FlarefoxTabs] SessionStore import failed", e);
    return null;
  }
}

export const TABS_PREF = "flarefox.tabs.v1";
export const SIDEBAR_COMMAND_ID = "viewFlarefoxTabsSidebar";
export const SIDEBAR_URL = "chrome://flarefox/content/sidebar/sidebar.html";

const SS_ID_KEY = "zfTabId";
const SS_PARENT_KEY = "zfParentId";
const SS_FOLDED_KEY = "zfFolded";
const SS_MIGRATED_KEY = "zfSbMigrated";
const SIDEBERY_SS_KEY = "extension:{3c078156-979c-498b-8990-85f7987dd929}:data";

export const TABS_DEFAULTS = Object.freeze({
  nativeSidebar: true,
  attachToOpener: true,
  newChildPos: "end", // "end" | "start"
  autoExpandOnNewChild: true,
  closeParentMode: "folded", // "folded" | "promote" | "all"
  density: "compact", // "compact" | "default" | "loose"
  fontSize: "m", // "xxs" | "xs" | "s" | "m" | "l" | "xl" | "xxl"
  indentPx: 14,
  maxDepth: 12,
  showTreeLines: true,
  showCloseBtn: "hover", // "hover" | "always" | "active"
  showCloseTreeBtn: true, // 有子标签的行在关闭按钮左边多一个“关闭此标签及全部子标签”按钮（显示时机同关闭按钮）
  middleClickClose: true,
  blankDblClick: "root", // 双击侧栏空白处："root"（末尾新建顶级标签，默认）| "child"（当前标签的子标签，v0.7.22 及以前）| "none"
  newTabBtnPos: "bottom", // "inline"（紧跟最后一个标签）| "bottom"（固定在搜索框上方，v0.7.27 起默认）
  // 新建标签按钮："child"（当前标签的子标签，v0.7.15 及以前的行为）| "root"（列表末尾的顶级标签）| "both"（两个按钮各占一半，默认）
  newTabBtnMode: "both",
  hoverPreview: true, // 鼠标悬停标签显示网页缩略图预览（FlarefoxTabPreview.sys.mjs）
  hoverPreviewDelay: 500, // 毫秒
  // 侧栏顶栏的面板按钮（顺序 = 显示顺序）；键的含义见 sidebar/panel-logic.mjs，标签页始终显示
  topPanels: "tabs,bookmarks,passwords,syncedtabs,history",
  // ---- 侧栏精细外观（像素；未保存过时由旧的 fontSize / density 预设换算）----
  fontSizePx: 13,
  titleWeight: "400", // "300" | "400" | "500" | "600"
  activeBold: false,
  rowHeight: 28,
  rowGap: 1,
  rowRadius: 5,
  rowPadX: 6,
  iconSize: 16,
  iconGap: 6,
  listPadX: 4,
  pinnedSize: 30,
  titleFade: true,
  treeLineColor: "", // "" = 跟随标签文字颜色；否则 #rrggbb
  treeLineOpacity: 28, // 百分比
  treeLineElbow: true, // 连接线带 ├ └ 横向短线
});

/** 数值型外观项：[最小, 最大]（统一在读写时钳制）。 */
export const TABS_LAYOUT_RANGES = Object.freeze({
  fontSizePx: [9, 24],
  rowHeight: [16, 56],
  rowGap: [0, 16],
  rowRadius: [0, 16],
  rowPadX: [0, 24],
  iconSize: [10, 28],
  iconGap: [0, 20],
  listPadX: [0, 24],
  pinnedSize: [20, 48],
  indentPx: [0, 40],
  treeLineOpacity: [5, 100],
});
const PRESET_FONT_PX = { xxs: 10, xs: 11, s: 12, m: 13, l: 14, xl: 15, xxl: 16 };
const PRESET_ROW_HEIGHT = { compact: 28, default: 32, loose: 36 };
const VALID_TITLE_WEIGHTS = new Set(["300", "400", "500", "600"]);

function clampLayout(out) {
  for (const [key, [min, max]] of Object.entries(TABS_LAYOUT_RANGES)) {
    const n = Math.round(Number(out[key]));
    out[key] = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : TABS_DEFAULTS[key];
  }
  if (!VALID_TITLE_WEIGHTS.has(out.titleWeight)) out.titleWeight = TABS_DEFAULTS.titleWeight;
  if (out.treeLineColor && !/^#[0-9a-f]{6}$/i.test(out.treeLineColor)) out.treeLineColor = "";
}

const VALID_NEW_CHILD_POS = new Set(["end", "start"]);
const VALID_CLOSE_MODES = new Set(["folded", "promote", "all"]);
const VALID_DENSITIES = new Set(["compact", "default", "loose"]);
const VALID_FONT_SIZES = new Set(["xxs", "xs", "s", "m", "l", "xl", "xxl"]);
const VALID_CLOSE_BTN = new Set(["hover", "always", "active"]);
const VALID_NEW_TAB_BTN_POS = new Set(["inline", "bottom"]);
const VALID_NEW_TAB_BTN_MODES = new Set(["child", "root", "both"]);
const VALID_BLANK_DBLCLICK = new Set(["root", "child", "none"]);

let idSeq = 0;
function nextTabId() {
  idSeq += 1;
  return `zft_${Date.now().toString(36)}_${idSeq.toString(36)}`;
}

// ---------------------------------------------------------------------------
// 设置读写与变更广播
// ---------------------------------------------------------------------------

export function readTabsSettings() {
  let stored = {};
  try {
    stored = JSON.parse(Services.prefs.getStringPref(TABS_PREF, "{}")) || {};
  } catch (_) {}
  const out = { ...TABS_DEFAULTS };
  for (const key of Object.keys(TABS_DEFAULTS)) {
    if (typeof stored[key] === typeof TABS_DEFAULTS[key]) {
      out[key] = stored[key];
    }
  }
  if (!VALID_NEW_CHILD_POS.has(out.newChildPos)) out.newChildPos = TABS_DEFAULTS.newChildPos;
  if (!VALID_CLOSE_MODES.has(out.closeParentMode)) out.closeParentMode = TABS_DEFAULTS.closeParentMode;
  if (!VALID_DENSITIES.has(out.density)) out.density = TABS_DEFAULTS.density;
  if (!VALID_FONT_SIZES.has(out.fontSize)) out.fontSize = TABS_DEFAULTS.fontSize;
  if (!VALID_CLOSE_BTN.has(out.showCloseBtn)) out.showCloseBtn = TABS_DEFAULTS.showCloseBtn;
  if (!VALID_NEW_TAB_BTN_POS.has(out.newTabBtnPos)) out.newTabBtnPos = TABS_DEFAULTS.newTabBtnPos;
  if (!VALID_NEW_TAB_BTN_MODES.has(out.newTabBtnMode)) out.newTabBtnMode = TABS_DEFAULTS.newTabBtnMode;
  if (!VALID_BLANK_DBLCLICK.has(out.blankDblClick)) out.blankDblClick = TABS_DEFAULTS.blankDblClick;
  // 旧配置没有像素字段时，从字号 / 密度预设换算，保持外观不变
  if (typeof stored.fontSizePx !== "number") out.fontSizePx = PRESET_FONT_PX[out.fontSize] || TABS_DEFAULTS.fontSizePx;
  if (typeof stored.rowHeight !== "number") out.rowHeight = PRESET_ROW_HEIGHT[out.density] || TABS_DEFAULTS.rowHeight;
  clampLayout(out);
  out.topPanels = serializeTopPanels(out.topPanels);
  out.maxDepth = Math.min(20, Math.max(2, Math.round(Number(out.maxDepth) || 12)));
  out.hoverPreviewDelay = Math.min(3000, Math.max(100, Math.round(Number(out.hoverPreviewDelay) || 500)));
  return out;
}

export function saveTabsSettings(next) {
  const merged = { ...readTabsSettings(), ...(next || {}) };
  const clean = { ...TABS_DEFAULTS };
  for (const key of Object.keys(TABS_DEFAULTS)) {
    if (typeof merged[key] === typeof TABS_DEFAULTS[key]) {
      clean[key] = merged[key];
    }
  }
  if (!VALID_NEW_CHILD_POS.has(clean.newChildPos)) clean.newChildPos = TABS_DEFAULTS.newChildPos;
  if (!VALID_CLOSE_MODES.has(clean.closeParentMode)) clean.closeParentMode = TABS_DEFAULTS.closeParentMode;
  if (!VALID_DENSITIES.has(clean.density)) clean.density = TABS_DEFAULTS.density;
  if (!VALID_FONT_SIZES.has(clean.fontSize)) clean.fontSize = TABS_DEFAULTS.fontSize;
  if (!VALID_CLOSE_BTN.has(clean.showCloseBtn)) clean.showCloseBtn = TABS_DEFAULTS.showCloseBtn;
  if (!VALID_NEW_TAB_BTN_POS.has(clean.newTabBtnPos)) clean.newTabBtnPos = TABS_DEFAULTS.newTabBtnPos;
  if (!VALID_NEW_TAB_BTN_MODES.has(clean.newTabBtnMode)) clean.newTabBtnMode = TABS_DEFAULTS.newTabBtnMode;
  if (!VALID_BLANK_DBLCLICK.has(clean.blankDblClick)) clean.blankDblClick = TABS_DEFAULTS.blankDblClick;
  clampLayout(clean);
  clean.topPanels = serializeTopPanels(clean.topPanels);
  clean.maxDepth = Math.min(20, Math.max(2, Math.round(Number(clean.maxDepth) || 12)));

  Services.prefs.setStringPref(TABS_PREF, JSON.stringify(clean));
  return clean;
}

let currentSettings = readTabsSettings();
const controllers = new Set();
const winMap = new WeakMap();
const settingsListeners = new Set();

export function onSettingsChanged(fn) {
  settingsListeners.add(fn);
  return () => settingsListeners.delete(fn);
}

const prefObserver = {
  observe(_subject, _topic, data) {
    if (data !== TABS_PREF) return;
    currentSettings = readTabsSettings();
    for (const ctrl of controllers) {
      ctrl.onSettingsUpdated(currentSettings);
    }
    for (const fn of settingsListeners) {
      try {
        fn(currentSettings);
      } catch (e) {
        console.error("[FlarefoxTabs] settings listener error", e);
      }
    }
  },
};
Services.prefs.addObserver(TABS_PREF, prefObserver);

// ---------------------------------------------------------------------------
// SessionStore 安全读写辅助
// ---------------------------------------------------------------------------

function ssGet(tab, key, win) {
  const SS = getSessionStore(win || tab?.ownerGlobal);
  if (!SS) return "";
  try {
    return SS.getCustomTabValue(tab, key) || "";
  } catch (_) {
    return "";
  }
}

function ssSet(tab, key, value, win) {
  const SS = getSessionStore(win || tab?.ownerGlobal);
  if (!SS) return;
  try {
    if (value) {
      SS.setCustomTabValue(tab, key, String(value));
    } else {
      SS.deleteCustomTabValue(tab, key);
    }
  } catch (e) {
    console.error("[FlarefoxTabs] ssSet failed", key, e);
  }
}

// ---------------------------------------------------------------------------
// 每窗口树形控制器
// ---------------------------------------------------------------------------

const TAB_EVENTS = [
  "TabOpen",
  "TabClose",
  "TabSelect",
  "TabMove",
  "TabPinned",
  "TabUnpinned",
  "TabAttrModified",
  "TabHide",
  "TabShow",
  "TabBrowserDiscarded",
  "SSTabRestored",
  "TabMultiSelect",
];

class WindowTreeController {
  constructor(win) {
    this.win = win;
    this.gBrowser = win.gBrowser;
    this.meta = new WeakMap(); // Tab -> { id, parentId, folded }
    this.subscribers = new Set();
    this.rafId = 0;
    this.isMovingInternally = false;
    this.isBatchClosing = false;
    this.pendingRestored = false;
    this.lastModel = null;

    this.sessionReady = false;
    this._onEvent = this._onEvent.bind(this);
    this._onWindowStateReady = this._onWindowStateReady.bind(this);
    this._onUnload = this._onUnload.bind(this);

    this._bindEvents();
    this._bootstrapSession();
  }

  _bootstrapSession() {
    const SS = getSessionStore(this.win);
    const finishHydrate = () => {
      if (this.win.closed) return;
      this.sessionReady = true;
      this._reloadFromSessionStore();
      this.scheduleRender();
    };

    // 先做一次只读加载（绝不覆写尚未恢复完的 SessionStore 数据）
    this._hydrateReadOnly();

    if (SS?.promiseAllWindowsRestored) {
      SS.promiseAllWindowsRestored.then(finishHydrate, finishHydrate);
    } else if (SS?.promiseInitialized) {
      SS.promiseInitialized.then(finishHydrate, finishHydrate);
    } else {
      finishHydrate();
    }
  }

  /** 启动早期只读加载：若 SessionStore 里已有 ID 则读出，没有则仅生成内存临时 ID，等恢复完成后再持久化。 */
  _hydrateReadOnly() {
    const usedIds = new Set();
    for (const tab of this.gBrowser?.tabs || []) {
      const existingId = ssGet(tab, SS_ID_KEY, this.win);
      const id = existingId && !usedIds.has(existingId) ? existingId : nextTabId();
      usedIds.add(id);
      const parentId = tab.pinned ? "" : ssGet(tab, SS_PARENT_KEY, this.win);
      const folded = tab.pinned ? false : ssGet(tab, SS_FOLDED_KEY, this.win) === "1";
      this.meta.set(tab, { id, parentId, folded, persisted: Boolean(existingId) });
    }
  }

  /** SessionStore 恢复就绪后权威重载：保留已有 zfTabId/zfParentId/zfFolded，为新标签补写 ID，并无损迁移 Sidebery 层级。 */
  _reloadFromSessionStore() {
    const usedIds = new Set();
    for (const tab of this.gBrowser?.tabs || []) {
      if (tab.closing) continue;
      let id = ssGet(tab, SS_ID_KEY, this.win);
      let needPersistId = false;
      if (!id || usedIds.has(id)) {
        const mem = this.meta.get(tab);
        id = mem?.id && !usedIds.has(mem.id) ? mem.id : nextTabId();
        needPersistId = true;
      }
      usedIds.add(id);
      if (needPersistId) ssSet(tab, SS_ID_KEY, id, this.win);

      const ssParent = tab.pinned ? "" : ssGet(tab, SS_PARENT_KEY, this.win);
      const ssFolded = tab.pinned ? false : ssGet(tab, SS_FOLDED_KEY, this.win) === "1";
      const prev = this.meta.get(tab);
      const parentId = ssParent || (!tab.pinned ? prev?.parentId || "" : "");
      const folded = ssFolded || (!tab.pinned ? Boolean(prev?.folded) : false);

      this.meta.set(tab, { id, parentId, folded, persisted: true });
      if (parentId && !ssParent) ssSet(tab, SS_PARENT_KEY, parentId, this.win);
      if (folded && !ssFolded) ssSet(tab, SS_FOLDED_KEY, "1", this.win);
    }
    this._migrateFromSideberySession();
  }

  _bindEvents() {
    const tc = this.gBrowser?.tabContainer;
    if (tc) {
      for (const ev of TAB_EVENTS) {
        tc.addEventListener(ev, this._onEvent);
      }
    }
    this.win.addEventListener("SSWindowStateReady", this._onWindowStateReady);
    this.win.addEventListener("unload", this._onUnload, { once: true });
  }

  _onUnload() {
    if (this.rafId) {
      try {
        this.win.cancelAnimationFrame(this.rafId);
      } catch (_) {}
      this.rafId = 0;
    }
    const tc = this.gBrowser?.tabContainer;
    if (tc) {
      for (const ev of TAB_EVENTS) {
        tc.removeEventListener(ev, this._onEvent);
      }
    }
    this.win.removeEventListener("SSWindowStateReady", this._onWindowStateReady);
    this.subscribers.clear();
    controllers.delete(this);
    winMap.delete(this.win);
  }

  /** 读取或初始化单个标签的内存元数据，同时确保同窗口 ID 唯一（防止复制标签碰撞）。 */
  _ensureMeta(tab, usedIds) {
    let m = this.meta.get(tab);
    if (!m) {
      let id = ssGet(tab, SS_ID_KEY, this.win);
      const existed = Boolean(id);
      if (!id || (usedIds && usedIds.has(id))) {
        id = nextTabId();
        if (this.sessionReady) ssSet(tab, SS_ID_KEY, id, this.win);
      }
      const parentId = tab.pinned ? "" : ssGet(tab, SS_PARENT_KEY, this.win);
      const folded = tab.pinned ? false : ssGet(tab, SS_FOLDED_KEY, this.win) === "1";
      m = { id, parentId, folded, persisted: existed || this.sessionReady };
      this.meta.set(tab, m);
    } else {
      if (usedIds && usedIds.has(m.id)) {
        m.id = nextTabId();
        if (this.sessionReady) ssSet(tab, SS_ID_KEY, m.id, this.win);
      } else if (this.sessionReady && !m.persisted) {
        ssSet(tab, SS_ID_KEY, m.id, this.win);
        m.persisted = true;
      }
    }
    if (usedIds) usedIds.add(m.id);
    return m;
  }

  _setParent(tab, parentId) {
    const m = this._ensureMeta(tab);
    const clean = tab.pinned ? "" : parentId || "";
    m.parentId = clean;
    ssSet(tab, SS_ID_KEY, m.id, this.win);
    m.persisted = true;
    ssSet(tab, SS_PARENT_KEY, clean, this.win);
  }

  _setFolded(tab, folded) {
    const m = this._ensureMeta(tab);
    const clean = tab.pinned ? false : Boolean(folded);
    m.folded = clean;
    ssSet(tab, SS_ID_KEY, m.id, this.win);
    m.persisted = true;
    ssSet(tab, SS_FOLDED_KEY, clean ? "1" : "", this.win);
  }

  /**
   * 只读迁移 Sidebery 写入 Firefox SessionStore 的树形层级与折叠状态（不修改 Sidebery 原数据）。
   * 若标签已拥有 Flarefox 树关系或已迁移过则跳过。
   */
  _migrateFromSideberySession() {
    const tabs = Array.from(this.gBrowser?.tabs || []);
    if (!tabs.length) return;

    const tabByZfId = new Map();
    const entries = [];
    let hasUnmigratedSidebery = false;

    for (const tab of tabs) {
      if (tab.closing) continue;
      const m = this._ensureMeta(tab);
      tabByZfId.set(m.id, tab);

      let sbData = null;
      try {
        const raw = ssGet(tab, SIDEBERY_SS_KEY, this.win);
        if (raw) sbData = JSON.parse(raw);
      } catch (_) {}

      const alreadyMigrated = ssGet(tab, SS_MIGRATED_KEY, this.win) === "1";
      const hasOwnParent = Boolean(m.parentId) || alreadyMigrated;
      if (sbData && !hasOwnParent) hasUnmigratedSidebery = true;

      entries.push({
        id: m.id,
        pinned: Boolean(tab.pinned),
        hasOwnParent,
        sidebery: sbData,
      });
    }

    if (!hasUnmigratedSidebery) return;

    const updates = resolveSideberyTreeMigration(entries);
    for (const u of updates) {
      const tab = tabByZfId.get(u.id);
      if (!tab) continue;
      if (u.parentId) this._setParent(tab, u.parentId);
      if (u.folded) this._setFolded(tab, true);
    }

    for (const e of entries) {
      if (e.sidebery && !e.hasOwnParent) {
        const tab = tabByZfId.get(e.id);
        if (tab) ssSet(tab, SS_MIGRATED_KEY, "1", this.win);
      }
    }
  }

  _onWindowStateReady() {
    this.sessionReady = true;
    this._reloadFromSessionStore();
    this.scheduleRender();
  }

  _onEvent(event) {
    const tab = event.target;
    switch (event.type) {
      case "TabOpen":
        this._handleTabOpen(tab);
        break;
      case "TabClose":
        this._handleTabClose(tab);
        break;
      case "TabPinned":
        this._handleTabPinned(tab);
        break;
      case "TabUnpinned":
        this._setParent(tab, "");
        this._setFolded(tab, false);
        break;
      case "SSTabRestored": {
        const id = ssGet(tab, SS_ID_KEY, this.win);
        const parentId = tab.pinned ? "" : ssGet(tab, SS_PARENT_KEY, this.win);
        const folded = tab.pinned ? false : ssGet(tab, SS_FOLDED_KEY, this.win) === "1";
        const m = this._ensureMeta(tab);
        if (id) {
          m.id = id;
          m.persisted = true;
        }
        m.parentId = parentId;
        m.folded = folded;
        break;
      }
      case "TabMove":
        if (this.isMovingInternally) return;
        break;
      default:
        break;
    }
    this.scheduleRender();
  }

  _handleTabOpen(tab) {
    if (!tab) return;
    const usedIds = new Set();
    for (const existing of this.gBrowser?.tabs || []) {
      if (existing === tab) continue;
      const em = this.meta.get(existing);
      if (em?.id) usedIds.add(em.id);
    }
    const m = this._ensureMeta(tab, usedIds);
    if (tab.pinned) return;

    // 侧栏“在末尾新建顶级标签”按钮：不挂到当前标签下（Firefox 前台打开新标签时默认 owner = 当前标签），移到最后
    if (this._openNextAsRoot) {
      this._openNextAsRoot = false;
      this._setParent(tab, "");
      this._moveTabToEnd(tab);
      return;
    }

    // 如果已经带有持久化父节点（如撤销关闭 Ctrl+Shift+T 或内部显式指定），优先保留
    if (m.parentId) return;

    const opener = tab.openerTab || tab.owner;
    if (!opener || opener === tab || opener.pinned || !opener.isConnected) return;

    const openerMeta = this._ensureMeta(opener);
    // 构建不含当前新标签的现有普通树
    const model = this._buildModelExcluding(tab);
    const placement = computeNewTabPlacement(model.normal, openerMeta.id, {
      attachToOpener: currentSettings.attachToOpener,
      newChildPos: currentSettings.newChildPos,
      autoExpandOnNewChild: currentSettings.autoExpandOnNewChild,
    });

    if (!placement.parentId) return;

    this._setParent(tab, placement.parentId);
    if (placement.expandParent) {
      this._setFolded(opener, false);
    }

    const pinnedCount = this.gBrowser.pinnedTabCount ?? 0;
    const targetTabIndex = pinnedCount + placement.insertIndex;
    if (typeof tab.index === "number" && tab.index !== targetTabIndex) {
      // 注意：如果新标签原本在目标位置之前，移到目标位置时下标不需要减 1 或需校正
      const adjusted =
        tab.index < targetTabIndex ? Math.max(pinnedCount, targetTabIndex - 1) : targetTabIndex;
      if (tab.index !== adjusted) {
        this.isMovingInternally = true;
        try {
          this.gBrowser.moveTabTo(tab, { tabIndex: adjusted });
        } catch (e) {
          console.error("[FlarefoxTabs] moveTabTo on TabOpen failed", e);
        } finally {
          this.isMovingInternally = false;
        }
      }
    }
  }

  _moveTabToEnd(tab) {
    const last = (this.gBrowser.tabs?.length ?? 1) - 1;
    if (typeof tab.index !== "number" || tab.index >= last) return;
    this.isMovingInternally = true;
    try {
      this.gBrowser.moveTabTo(tab, { tabIndex: last });
    } catch (e) {
      console.error("[FlarefoxTabs] moveTabTo end failed", e);
    } finally {
      this.isMovingInternally = false;
    }
  }

  _handleTabPinned(tab) {
    if (!tab) return;
    const m = this._ensureMeta(tab);
    const model = this.buildSnapshot();
    // 固定一个拥有子标签的父标签时，将直接子标签上提一级
    const parentOfPinned = m.parentId || "";
    for (const node of model.normal) {
      if (node.parentId === m.id && node._tab) {
        this._setParent(node._tab, parentOfPinned);
      }
    }
    this._setParent(tab, "");
    this._setFolded(tab, false);
  }

  _handleTabClose(tab) {
    if (!tab || tab.pinned || this.isBatchClosing) return;
    const m = this.meta.get(tab);
    if (!m?.id) return;

    const model = this.buildSnapshot();
    const action = computeCloseAction(model.normal, m.id, currentSettings.closeParentMode);

    // 1) 上提直接子标签
    for (const rep of action.reparents) {
      const childNode = model.byId.get(rep.id);
      if (childNode?._tab) {
        this._setParent(childNode._tab, rep.parentId);
      }
    }

    // 2) 若需连同关闭子树（如折叠时关闭父标签，或 mode === "all"），异步批量关闭其余后代
    const extraTabs = [];
    for (const id of action.closeIds) {
      if (id === m.id) continue;
      const node = model.byId.get(id);
      if (node?._tab && node._tab.isConnected && !node._tab.closing) {
        extraTabs.push(node._tab);
      }
    }
    if (extraTabs.length > 0) {
      this.win.setTimeout(() => {
        const alive = extraTabs.filter((t) => t.isConnected && !t.closing);
        if (!alive.length) return;
        this.isBatchClosing = true;
        try {
          this.gBrowser.removeTabs(alive, { animate: false });
        } catch (e) {
          console.error("[FlarefoxTabs] batch removeTabs failed", e);
        } finally {
          this.isBatchClosing = false;
          this.scheduleRender();
        }
      }, 0);
    }
  }

  _buildModelExcluding(excludeTab) {
    const raw = [];
    const usedIds = new Set();
    for (const tab of this.gBrowser?.tabs || []) {
      if (tab === excludeTab || tab.closing) continue;
      const m = this._ensureMeta(tab, usedIds);
      raw.push({
        id: m.id,
        parentId: m.parentId,
        folded: m.folded,
        pinned: Boolean(tab.pinned),
        hidden: Boolean(tab.hidden),
      });
    }
    return buildTreeModel(raw, { maxDepth: currentSettings.maxDepth });
  }

  /** 构建当前窗口的完整树形快照（供侧栏渲染）。 */
  buildSnapshot() {
    const raw = [];
    const usedIds = new Set();
    const tabs = this.gBrowser?.tabs || [];

    for (const tab of tabs) {
      if (tab.closing) continue;
      const m = this._ensureMeta(tab, usedIds);
      const discarded = tab.hasAttribute("pending") || !tab.linkedPanel;
      const url = tab.linkedBrowser?.currentURI?.spec || "";
      raw.push({
        id: m.id,
        parentId: m.parentId,
        folded: m.folded,
        pinned: Boolean(tab.pinned),
        active: Boolean(tab.selected),
        hidden: Boolean(tab.hidden),
        busy: tab.hasAttribute("busy"),
        discarded,
        soundPlaying: Boolean(tab.soundPlaying),
        muted: Boolean(tab.muted),
        multiselected: Boolean(tab.multiselected),
        title: tab.label || url || "New Tab",
        url,
        icon: tab.image || "",
        userContextId: Number(tab.userContextId) || 0,
        _tab: tab,
      });
    }

    const model = buildTreeModel(raw, { maxDepth: currentSettings.maxDepth });
    this.lastModel = model;
    return model;
  }

  getTabById(tabId) {
    if (!tabId) return null;
    for (const tab of this.gBrowser?.tabs || []) {
      if (this.meta.get(tab)?.id === tabId) return tab;
    }
    return null;
  }

  scheduleRender() {
    if (this.rafId || this.subscribers.size === 0) return;
    this.rafId = this.win.requestAnimationFrame(() => {
      this.rafId = 0;
      const snapshot = this.buildSnapshot();
      for (const fn of this.subscribers) {
        try {
          fn(snapshot, currentSettings);
        } catch (e) {
          console.error("[FlarefoxTabs] subscriber error", e);
        }
      }
    });
  }

  onSettingsUpdated(settings) {
    const snapshot = this.buildSnapshot();
    for (const fn of this.subscribers) {
      try {
        fn(snapshot, settings);
      } catch (e) {
        console.error("[FlarefoxTabs] settings push error", e);
      }
    }
  }

  subscribe(fn) {
    this.subscribers.add(fn);
    try {
      fn(this.buildSnapshot(), currentSettings);
    } catch (e) {
      console.error("[FlarefoxTabs] initial subscriber error", e);
    }
    return () => {
      this.subscribers.delete(fn);
    };
  }

  // ---- 侧栏交互动作 ----

  activateTab(tabId) {
    const tab = this.getTabById(tabId);
    if (!tab || !tab.isConnected) return;
    this.gBrowser.selectedTab = tab;
    this.win.focus();
  }

  closeTab(tabId) {
    const tab = this.getTabById(tabId);
    if (!tab || !tab.isConnected || tab.closing) return;
    this.gBrowser.removeTab(tab, { animate: false });
  }

  /** 关闭标签及其全部后代（一次批量关闭；不经 closeParentMode 的上提逻辑）。 */
  closeTree(tabId) {
    const tab = this.getTabById(tabId);
    if (!tab || !tab.isConnected || tab.closing) return;
    if (tab.pinned) return this.closeTab(tabId);
    const model = this.buildSnapshot();
    const tabs = getSubtreeIds(model.normal, tabId)
      .map((id) => model.byId.get(id)?._tab)
      .filter((t) => t && t.isConnected && !t.closing);
    if (!tabs.length) return;
    this.isBatchClosing = true;
    try {
      this.gBrowser.removeTabs(tabs, { animate: false });
    } catch (e) {
      console.error("[FlarefoxTabs] closeTree failed", e);
    } finally {
      this.isBatchClosing = false;
      this.scheduleRender();
    }
  }

  toggleFold(tabId) {
    const model = this.buildSnapshot();
    const activeTab = this.gBrowser?.selectedTab;
    const activeId = activeTab ? this.meta.get(activeTab)?.id || "" : "";
    const res = computeFoldToggle(model.normal, tabId, activeId);
    if (!res.changed) return;

    const tab = this.getTabById(tabId);
    if (!tab) return;
    this._setFolded(tab, res.nextFolded);
    if (res.activateId) {
      const target = this.getTabById(res.activateId);
      if (target && target.isConnected) {
        this.gBrowser.selectedTab = target;
      }
    }
    this.scheduleRender();
  }

  toggleMute(tabId) {
    const tab = this.getTabById(tabId);
    if (!tab || !tab.isConnected) return;
    tab.toggleMuteAudio();
    this.scheduleRender();
  }

  toggleFoldAll() {
    const model = this.buildSnapshot();
    const parents = model.normal.filter((n) => n.hasChildren && n._tab);
    if (!parents.length) return;
    const anyExpanded = parents.some((n) => !n.folded);
    for (const n of parents) {
      this._setFolded(n._tab, anyExpanded);
    }
    this.scheduleRender();
  }

  setFolded(tabId, folded) {
    const tab = this.getTabById(tabId);
    if (!tab || !tab.isConnected || tab.pinned) return;
    this._setFolded(tab, Boolean(folded));
    this.scheduleRender();
  }

  // ---- 多选（直接使用 Firefox 原生多选：原生标签右键菜单、休眠菜单等自动作用于全部选中标签）----

  /** Ctrl/Cmd+点击：切换该标签的多选状态（同原生 tab.mjs 的 accel 点击）。 */
  toggleMultiSelect(tabId) {
    const tab = this.getTabById(tabId);
    if (!tab || !tab.isConnected) return;
    const gb = this.gBrowser;
    if (tab.multiselected) {
      gb.removeFromMultiSelectedTabs(tab);
    } else if (tab !== gb.selectedTab) {
      gb.addToMultiSelectedTabs(tab);
      gb.lastMultiSelectedTab = tab;
    }
  }

  /** Shift+点击：选中侧栏可见区间 ids（additive = 同时按住 Ctrl/Cmd，保留已有选择）。 */
  selectRange(ids, additive = false) {
    const gb = this.gBrowser;
    const anchor = gb.lastMultiSelectedTab || gb.selectedTab;
    if (!additive) {
      if (anchor && anchor !== gb.selectedTab) gb.selectedTab = anchor;
      gb.clearMultiSelectedTabs();
    }
    for (const id of ids) {
      const tab = this.getTabById(id);
      if (tab && tab.isConnected && !tab.multiselected && tab !== gb.selectedTab) gb.addToMultiSelectedTabs(tab);
    }
    if (anchor) gb.lastMultiSelectedTab = anchor;
  }

  clearMultiSelect() {
    if (this.gBrowser.multiSelectedTabsCount > 0) this.gBrowser.clearMultiSelectedTabs();
  }

  /** Shift 连选的锚点（原生 lastMultiSelectedTab，缺省为当前标签）。 */
  getSelectionAnchorId() {
    const tab = this.gBrowser.lastMultiSelectedTab || this.gBrowser.selectedTab;
    return tab ? this.meta.get(tab)?.id || "" : "";
  }

  /** 当前多选的标签 ID（树序；未多选时为空数组）。 */
  getMultiSelectedIds() {
    if (!(this.gBrowser.multiSelectedTabsCount > 0)) return [];
    const ids = [];
    for (const tab of this.gBrowser.selectedTabs || []) {
      const id = this.meta.get(tab)?.id;
      if (id) ids.push(id);
    }
    return ids;
  }

  /** 多选拖拽实际移动的标签：普通标签按树序、各自连同子树（祖先已选中的不重复）。 */
  getMultiMovingIds(ids) {
    const model = this.buildSnapshot();
    return computeMultiSelection(model.normal, ids).movingIds;
  }

  canDropMulti(ids, targetId, zone) {
    const model = this.lastModel || this.buildSnapshot();
    return Boolean(computeMultiDropPlan(model.normal, ids, targetId, zone));
  }

  /** 多选拖放到普通标签的上/中/下：各组连同子树按原有顺序首尾相接。 */
  dropMultiNormal(ids, targetId, zone) {
    const model = this.buildSnapshot();
    const plan = computeMultiDropPlan(model.normal, ids, targetId, zone);
    if (!plan) return false;
    for (const id of plan.rootIds) {
      const tab = this.getTabById(id);
      if (tab) this._setParent(tab, plan.newParentId);
    }
    if (plan.expandTarget) {
      const targetTab = this.getTabById(targetId);
      if (targetTab) this._setFolded(targetTab, false);
    }
    this._syncNormalOrder(plan.orderedIds);
    this.scheduleRender();
    return true;
  }

  /** 多选拖到列表末尾：各组成为根级标签。 */
  dropMultiToEnd(ids) {
    const model = this.buildSnapshot();
    const { rootIds, movingIds } = computeMultiSelection(model.normal, ids);
    if (!rootIds.length) return false;
    for (const id of rootIds) {
      const tab = this.getTabById(id);
      if (tab) this._setParent(tab, "");
    }
    const moving = new Set(movingIds);
    const ordered = model.normal.map((n) => n.id).filter((id) => !moving.has(id));
    ordered.push(...movingIds);
    this._syncNormalOrder(ordered);
    this.scheduleRender();
    return true;
  }

  /** 多选拖到固定区：按顺序固定（固定标签没有子级，子标签由 _handleTabPinned 上提）。 */
  dropMultiToPinned(ids, targetPinnedId = "", insertBefore = true) {
    let ref = targetPinnedId;
    let before = insertBefore;
    let moved = false;
    for (const id of ids) {
      if (id === targetPinnedId) continue;
      if (this.dropToPinned(id, ref, before)) {
        moved = true;
        if (ref) {
          ref = id;
          before = false;
        }
      }
    }
    return moved;
  }

  getWindowId() {
    return this.win.docShell?.outerWindowID || 0;
  }

  getSubtreeIds(tabId) {
    const model = this.lastModel || this.buildSnapshot();
    return getSubtreeIds(model.normal, tabId);
  }

  /** 将普通标签按 orderedIds 精确对齐到 Firefox 原生 tabstrip（防止下标漂移）。 */
  _syncNormalOrder(orderedIds) {
    const pinnedCount = this.gBrowser.pinnedTabCount ?? 0;
    const byId = new Map();
    for (const tab of this.gBrowser.tabs || []) {
      if (tab.pinned || tab.closing) continue;
      const id = this.meta.get(tab)?.id;
      if (id) byId.set(id, tab);
    }
    this.isMovingInternally = true;
    try {
      for (let i = 0; i < orderedIds.length; i++) {
        const tab = byId.get(orderedIds[i]);
        if (!tab || !tab.isConnected) continue;
        const desired = pinnedCount + i;
        if (tab.index !== desired) {
          this.gBrowser.moveTabTo(tab, { tabIndex: desired });
        }
      }
    } catch (e) {
      console.error("[FlarefoxTabs] _syncNormalOrder failed", e);
    } finally {
      this.isMovingInternally = false;
    }
  }

  canDropNormal(draggedId, targetId, zone) {
    if (!draggedId || !targetId) return false;
    const draggedTab = this.getTabById(draggedId);
    if (!draggedTab) return true; // 跨窗口或外部拖入均允许
    if (draggedTab.pinned) return draggedId !== targetId;
    const model = this.lastModel || this.buildSnapshot();
    return Boolean(computeDropPlan(model.normal, draggedId, targetId, zone));
  }

  /** 同窗口内：将标签（含整棵子树）拖放到目标普通标签的上/中/下区域。 */
  dropNormalTab(draggedId, targetId, zone) {
    const draggedTab = this.getTabById(draggedId);
    const targetTab = this.getTabById(targetId);
    if (!draggedTab || !targetTab || !draggedTab.isConnected || !targetTab.isConnected) return false;

    if (draggedTab.pinned) {
      this.isMovingInternally = true;
      try {
        this.gBrowser.unpinTab(draggedTab);
      } finally {
        this.isMovingInternally = false;
      }
      this._setParent(draggedTab, "");
      this._setFolded(draggedTab, false);
    }

    const model = this.buildSnapshot();
    const plan = computeDropPlan(model.normal, draggedId, targetId, zone);
    if (!plan) return false;

    this._setParent(draggedTab, plan.newParentId);
    if (plan.expandTarget) {
      this._setFolded(targetTab, false);
    }
    this._syncNormalOrder(plan.orderedIds);
    this.scheduleRender();
    return true;
  }

  /** 将标签（含整棵子树）拖放到普通标签列表末尾（成为根级标签）。 */
  dropToNormalEnd(draggedId) {
    const draggedTab = this.getTabById(draggedId);
    if (!draggedTab || !draggedTab.isConnected) return false;

    if (draggedTab.pinned) {
      this.isMovingInternally = true;
      try {
        this.gBrowser.unpinTab(draggedTab);
      } finally {
        this.isMovingInternally = false;
      }
    }

    const model = this.buildSnapshot();
    const subtreeIds = getSubtreeIds(model.normal, draggedId);
    const subSet = new Set(subtreeIds);
    const orderedIds = model.normal.filter((n) => !subSet.has(n.id)).map((n) => n.id);
    orderedIds.push(...(subtreeIds.length ? subtreeIds : [draggedId]));

    this._setParent(draggedTab, "");
    this._syncNormalOrder(orderedIds);
    this.scheduleRender();
    return true;
  }

  /** 拖放到固定标签区（支持固定标签重排、以及普通标签拖入自动固定）。 */
  dropToPinned(draggedId, targetPinnedId = "", insertBefore = true) {
    const draggedTab = this.getTabById(draggedId);
    if (!draggedTab || !draggedTab.isConnected) return false;
    if (draggedId === targetPinnedId) return false;

    if (!draggedTab.pinned) {
      // 固定前先由 _handleTabPinned 的逻辑把子标签上提一级
      this._handleTabPinned(draggedTab);
      this.isMovingInternally = true;
      try {
        this.gBrowser.pinTab(draggedTab);
      } finally {
        this.isMovingInternally = false;
      }
    }

    const pinnedTabs = Array.from(this.gBrowser.tabs || []).filter((t) => t.pinned && !t.closing);
    let targetIdx = pinnedTabs.length - 1;
    if (targetPinnedId) {
      const targetTab = this.getTabById(targetPinnedId);
      if (targetTab && targetTab.pinned) {
        const curIdx = draggedTab.index;
        const refIdx = targetTab.index;
        targetIdx = insertBefore ? refIdx : refIdx + 1;
        if (curIdx < targetIdx) targetIdx -= 1;
        targetIdx = Math.max(0, Math.min(pinnedTabs.length - 1, targetIdx));
      }
    }

    if (draggedTab.index !== targetIdx) {
      this.isMovingInternally = true;
      try {
        this.gBrowser.moveTabTo(draggedTab, { tabIndex: targetIdx });
      } catch (e) {
        console.error("[FlarefoxTabs] move pinned tab failed", e);
      } finally {
        this.isMovingInternally = false;
      }
    }
    this.scheduleRender();
    return true;
  }

  /** 从另一个 Firefox 窗口拖入标签（含整棵子树，保留内部父子与折叠关系）。 */
  adoptFromOtherWindow(sourceWinId, sourceTabId, opts = {}) {
    let srcCtrl = null;
    for (const c of controllers) {
      if (c.getWindowId() === Number(sourceWinId) && c !== this) {
        srcCtrl = c;
        break;
      }
    }
    if (!srcCtrl) return false;

    const srcRoot = srcCtrl.getTabById(sourceTabId);
    if (!srcRoot || !srcRoot.isConnected) return false;

    const srcModel = srcCtrl.buildSnapshot();
    const idsToMove = srcRoot.pinned
      ? [sourceTabId]
      : getSubtreeIds(srcModel.normal, sourceTabId);
    const items = idsToMove
      .map((id) => {
        const node = srcModel.byId.get(id) || srcModel.pinned.find((p) => p.id === id);
        return node?._tab ? { id, parentId: node.parentId || "", folded: Boolean(node.folded), tab: node._tab } : null;
      })
      .filter(Boolean);
    if (!items.length) return false;

    const adoptedTabs = [];
    const oldToNewId = new Map();

    this.isMovingInternally = true;
    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const newTab = this.gBrowser.adoptTab(item.tab, {
          tabIndex: this.gBrowser.tabs.length,
          selectTab: i === 0,
        });
        if (!newTab) continue;
        const m = this._ensureMeta(newTab);
        oldToNewId.set(item.id, m.id);
        adoptedTabs.push({ newTab, newId: m.id, oldItem: item });
      }
    } catch (e) {
      console.error("[FlarefoxTabs] adoptFromOtherWindow failed", e);
    } finally {
      this.isMovingInternally = false;
    }

    if (!adoptedTabs.length) return false;

    // 恢复子树内部的相对父子关系与折叠态
    for (let i = 0; i < adoptedTabs.length; i++) {
      const { newTab, oldItem } = adoptedTabs[i];
      if (i > 0) {
        const mappedParent = oldToNewId.get(oldItem.parentId) || adoptedTabs[0].newId;
        this._setParent(newTab, mappedParent);
      } else {
        this._setParent(newTab, "");
      }
      this._setFolded(newTab, oldItem.folded);
    }

    const rootNewId = adoptedTabs[0].newId;
    if (opts.toPinned) {
      this.dropToPinned(rootNewId, opts.targetId || "", opts.insertBefore !== false);
    } else if (opts.targetId && opts.zone) {
      this.dropNormalTab(rootNewId, opts.targetId, opts.zone);
    } else {
      this.dropToNormalEnd(rootNewId);
    }
    srcCtrl.scheduleRender();
    this.scheduleRender();
    return true;
  }

  /** 将拖入的外部链接按指定落点（或固定区/末尾）直接打开为新标签页。 */
  openDroppedUrl(url, opts = {}) {
    const cleanUrl = String(url || "").trim();
    if (!cleanUrl || !/^(https?|file|about|moz-extension):/i.test(cleanUrl)) return false;

    let newTab = null;
    try {
      newTab = this.gBrowser.addTab(cleanUrl, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        inBackground: false,
      });
    } catch (e) {
      console.error("[FlarefoxTabs] openDroppedUrl failed", e);
      return false;
    }
    if (!newTab) return false;
    const newId = this._ensureMeta(newTab).id;

    if (opts.toPinned) {
      this.dropToPinned(newId, opts.targetId || "", opts.insertBefore !== false);
    } else if (opts.targetId && opts.zone) {
      this.dropNormalTab(newId, opts.targetId, opts.zone);
    }
    this.gBrowser.selectedTab = newTab;
    this.scheduleRender();
    return true;
  }

  /**
   * 新建标签。asRoot = true：在列表末尾建顶级标签（侧栏“顶级”按钮）；否则沿用 Firefox 默认，
   * 前台新标签的 owner = 当前标签 → _handleTabOpen 把它挂成当前标签的子标签。
   * BrowserCommands.openTab / addTab 都同步触发 TabOpen，所以用一次性标记告诉 _handleTabOpen。
   */
  createNewTab({ parentId = "", url = "", asRoot = false } = {}) {
    const openerTab = parentId ? this.getTabById(parentId) : null;
    this._openNextAsRoot = asRoot && !openerTab;
    try {
      if (url) {
        this.gBrowser.addTab(url, {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          openerTab: openerTab || undefined,
          inBackground: false,
        });
      } else if (typeof this.win.BrowserCommands?.openTab === "function" && !openerTab) {
        this.win.BrowserCommands.openTab();
      } else {
        const newTab = this.gBrowser.addTrustedTab(this.win.BROWSER_NEW_TAB_URL || "about:newtab", {
          openerTab: openerTab || undefined,
        });
        this.gBrowser.selectedTab = newTab;
      }
    } catch (e) {
      console.error("[FlarefoxTabs] createNewTab failed", e);
    } finally {
      this._openNextAsRoot = false;
    }
  }

  openNativeContextMenu(tabId, screenX, screenY, triggerEvent = null) {
    const tab = this.getTabById(tabId);
    const menu = this.win.document.getElementById("tabContextMenu");
    if (!tab || !menu) return false;
    try {
      // TabContextMenu.updateContextMenu() 在 popupshowing 时用 triggerNode.tab || triggerNode.closest("tab")
      // 重新算 contextTab，找不到就回退到当前标签——之前右键侧栏任何一行，菜单都作用在当前标签上。
      // 所以把侧栏的 contextmenu 事件当 triggerEvent 传进去，并在它的目标元素上挂 .tab。
      const trigger = triggerEvent?.target;
      if (trigger) {
        trigger.tab = tab;
        const cleanup = (ev) => {
          if (ev.target !== menu) return;
          menu.removeEventListener("popuphidden", cleanup);
          if (trigger.tab === tab) delete trigger.tab;
        };
        menu.addEventListener("popuphidden", cleanup);
      }
      // Firefox 161 起标签右键菜单的文字是懒加载的：原生标签栏在首次右键时调用 translateTabContextMenu()
      // 插入 browser/tabContextMenu.ftl。侧栏直接打开菜单，必须先调用，否则菜单项没有文字。
      this.gBrowser.translateTabContextMenu?.();
      if (this.win.TabContextMenu) {
        this.win.TabContextMenu.contextTab = tab;
      }
      menu.openPopupAtScreen(Math.round(screenX), Math.round(screenY), true, triggerEvent);
      return true;
    } catch (e) {
      console.error("[FlarefoxTabs] openNativeContextMenu failed", e);
      return false;
    }
  }

  /** 侧栏底部“回收站”：弹出原生“最近关闭的标签页”菜单（菜单项自带恢复命令与“全部恢复”）。 */
  openRecentlyClosedMenu(screenX, screenY) {
    const doc = this.win.document;
    try {
      let popup = doc.getElementById("flarefox-recently-closed-popup");
      if (!popup) {
        popup = doc.createXULElement("menupopup");
        popup.id = "flarefox-recently-closed-popup";
        (doc.getElementById("mainPopupSet") || doc.documentElement).append(popup);
      }
      popup.replaceChildren();
      const frag = lazy.RecentlyClosedTabsAndWindowsMenuUtils.getTabsFragment(this.win, "menuitem");
      if (frag.childElementCount > 0) {
        popup.append(frag);
      } else {
        const zh = (Services.locale.appLocaleAsBCP47 || "").toLowerCase().startsWith("zh");
        const empty = doc.createXULElement("menuitem");
        empty.setAttribute("label", zh ? "没有最近关闭的标签页" : "No recently closed tabs");
        empty.setAttribute("disabled", "true");
        popup.append(empty);
      }
      popup.openPopupAtScreen(Math.round(screenX), Math.round(screenY), false);
      return true;
    } catch (e) {
      console.error("[FlarefoxTabs] openRecentlyClosedMenu failed", e);
      return false;
    }
  }
}

// ---------------------------------------------------------------------------
// 导出入口
// ---------------------------------------------------------------------------

export function attachWindow(win) {
  if (!win || !win.gBrowser) return null;
  let ctrl = winMap.get(win);
  if (!ctrl) {
    ctrl = new WindowTreeController(win);
    winMap.set(win, ctrl);
    controllers.add(ctrl);
  }
  return ctrl;
}

export function getController(win) {
  if (!win) return null;
  return winMap.get(win) || attachWindow(win);
}
