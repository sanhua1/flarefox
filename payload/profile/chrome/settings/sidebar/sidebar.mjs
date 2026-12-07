// 书签面板 UI 需要本文档的 document，必须作为普通 ES 模块导入（不能用 ChromeUtils.importESModule）
import { createBookmarksPanel } from "chrome://flarefox/content/sidebar/bookmarks-panel.mjs";
// 行结构 / 布局变量与设置页实时预览共用（preview.mjs），保证两边一模一样
import {
  FALLBACK_FAVICON,
  resolveFavicon,
  createTabRowElement as buildTabRow,
  updateTabRow as writeTabRow,
  createPinnedItem,
  updatePinnedItem,
  applyTabsSettingsToRoot,
  localizeNewTabButtons,
} from "chrome://flarefox/content/sidebar/tab-row.mjs";
// 顶栏面板按钮与设置页预览共用
import { renderPanelPills, markSelectedPill } from "chrome://flarefox/content/sidebar/panel-bar.mjs";
// 深色背景下自动反色近黑的网站图标（含嵌入的同步标签页等面板）
import {
  isDarkBackground,
  annotateFavicon,
  attachEmbeddedFaviconTone,
  syncEmbeddedFaviconScheme,
} from "chrome://flarefox/content/sidebar/favicon-tone.mjs";

/* Flarefox: native privileged tree-tabs sidebar UI.
 *
 * 性能与稳定性设计：
 * - 同进程直连 topChromeWindow 的 gBrowser 与 FlarefoxTabs，零 IPC 序列化
 * - 正常文档流 + 按 tabId 精确增量复用 DOM + CSS content-visibility: auto（杜绝合成残影）
 * - 全局事件委托（单个标签行上 0 个事件监听器）
 */

const FlarefoxTabs = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxTabs.sys.mjs");
const FlarefoxDiscard = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxDiscard.sys.mjs");
const FlarefoxHistory = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxHistory.sys.mjs");
const { computeTreeGuides, computeSelectionRange } = ChromeUtils.importESModule(
  "chrome://flarefox/content/sidebar/tree-logic.mjs"
);
const FlarefoxSync = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxSync.sys.mjs");
const FlarefoxBookmarks = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxBookmarks.sys.mjs");
const FlarefoxTabPreview = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxTabPreview.sys.mjs");
const FlarefoxPanels = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxPanels.sys.mjs");
const FlarefoxUpdater = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxUpdater.sys.mjs");

const topWin = window.browsingContext?.topChromeWindow || window.top;
const ctrl = FlarefoxTabs.getController(topWin);

const lang = Services.locale.appLocaleAsBCP47 || navigator.language || "en";
const IS_ZH = lang.toLowerCase().startsWith("zh");

const STR = IS_ZH
  ? {
      tabs: "标签页",
      bookmarks: "书签（Ctrl+B 切换）",
      bmSearchPh: "搜索书签…",
      bmDropInside: "放入文件夹",
      bmUntitledFolder: "（无标题文件夹）",
      bmEmpty: "没有书签",
      bmNoResults: "没有匹配的书签",
      foldAllBm: "折叠 / 展开全部文件夹",
      newTab: "新建标签页",
      newTabChild: "新建子标签页（放在当前标签之下）",
      newTabRoot: "在末尾新建顶级标签页",
      history: "历史记录",
      recentlyClosed: "最近关闭的标签页",
      sync: {
        ok: "立即同步 Flarefox 设置（Firefox 账号）",
        syncing: "正在同步…",
        disabled: "Flarefox 设置同步已关闭（点击打开设置）",
        "signed-out": "登录 Firefox 账号以同步设置",
        unverified: "Firefox 账号尚未验证，点击处理",
        "login-failed": "Firefox 账号需要重新登录",
        "sync-off": "Firefox 同步未开启，点击打开同步设置",
        "prefs-off": "Firefox 同步未勾选“设置”，点击打开同步设置",
      },
      lastSync: "上次同步：",
      settings: "Flarefox 设置",
      foldAll: "折叠 / 展开全部层级",
      close: "关闭标签页",
      closeTree: "关闭此标签页及全部子标签页",
      fold: "折叠 / 展开子标签",
      mute: "静音 / 取消静音",
      searchPh: "搜索…",
      clearSearch: "清除搜索",
      dropChildBadge: "↳ 子级",
      pinHint: "拖到此处固定",
      statsTip: (total, loaded, discarded) =>
        `共 ${total} 个标签 · ${loaded} 个已加载 · ${discarded} 个已休眠`,
    }
  : {
      tabs: "Tabs",
      bookmarks: "Bookmarks (Ctrl+B to switch)",
      bmSearchPh: "Search bookmarks…",
      bmDropInside: "Into folder",
      bmUntitledFolder: "(Untitled folder)",
      bmEmpty: "No bookmarks",
      bmNoResults: "No matching bookmarks",
      foldAllBm: "Collapse / expand all folders",
      newTab: "New Tab",
      newTabChild: "New child tab (under the current tab)",
      newTabRoot: "New top-level tab at the end",
      history: "History",
      recentlyClosed: "Recently closed tabs",
      sync: {
        ok: "Sync Flarefox settings now (Firefox Account)",
        syncing: "Syncing…",
        disabled: "Flarefox settings sync is off (click to open settings)",
        "signed-out": "Sign in to a Firefox Account to sync settings",
        unverified: "Firefox Account not verified, click to fix",
        "login-failed": "Firefox Account needs to sign in again",
        "sync-off": "Firefox Sync is off, click to open Sync settings",
        "prefs-off": "Firefox Sync excludes “Settings”, click to open Sync settings",
      },
      lastSync: "Last synced: ",
      settings: "Flarefox Settings",
      foldAll: "Collapse / expand all branches",
      close: "Close tab",
      closeTree: "Close this tab and all its child tabs",
      fold: "Collapse / expand branch",
      mute: "Mute / unmute tab",
      searchPh: "Search…",
      clearSearch: "Clear search",
      dropChildBadge: "↳ Child",
      pinHint: "Drop to pin",
      statsTip: (total, loaded, discarded) =>
        `${total} tabs total · ${loaded} loaded · ${discarded} unloaded`,
    };

const elApp = document.getElementById("app");
const elTopBar = document.getElementById("top-bar");
const elPanelPill = document.getElementById("panel-pill");
const elCountBadge = document.getElementById("tab-count-badge");
const elPillBookmarks = document.getElementById("panel-pill-bookmarks");
const elPanelSwitch = document.getElementById("panel-switch");
const elEmbedViewport = document.getElementById("embed-viewport");
const elBmViewport = document.getElementById("bookmarks-viewport");
const elBmList = document.getElementById("bookmarks-view");
const elBmEmpty = document.getElementById("bookmarks-empty");
const elBtnFoldAll = document.getElementById("btn-fold-all");
const elPinned = document.getElementById("pinned-bar");
const elViewport = document.getElementById("tabs-viewport");
const elTabsList = document.getElementById("tabs-list");
const elInlineNew = document.getElementById("inline-new-tab");
const elSearchBox = document.getElementById("search-box");
const elSearchInput = document.getElementById("search-input");
const elSearchClear = document.getElementById("search-clear");
const elBottomNew = document.getElementById("bottom-new-tab");
const elBtnRecent = document.getElementById("btn-recently-closed");
const elBtnSync = document.getElementById("btn-sync");
const elBtnHistory = document.getElementById("btn-history");
const elBtnSettings = document.getElementById("btn-settings");
const elDropIndicator = document.getElementById("drop-indicator");
const elDragGhost = document.getElementById("drag-ghost");
const elGhostFav = document.getElementById("drag-ghost-fav");
const elGhostTitle = document.getElementById("drag-ghost-title");
const elGhostBadge = document.getElementById("drag-ghost-badge");

// 初始化多语言文案
elTopBar.dataset.pinHint = STR.pinHint;
elPanelPill.title = STR.tabs;
elBtnFoldAll.title = STR.foldAll;
elSearchInput.placeholder = STR.searchPh;
elSearchClear.title = STR.clearSearch;
localizeNewTabButtons(document, STR);
elBtnRecent.title = STR.recentlyClosed;
elBtnHistory.title = STR.history;
elBtnSettings.title = STR.settings;
elPillBookmarks.title = STR.bookmarks;

// ---------------------------------------------------------------------------
// 主题同步：从主窗口 :root 同步实时调色板，确保背景为实色（防止透明残影）
// ---------------------------------------------------------------------------

function isOpaqueColor(val) {
  if (!val) return false;
  const s = val.trim().toLowerCase();
  if (!s || s === "transparent" || s === "none") return false;
  if (s.startsWith("rgba(") && /,\s*0(\.0+)?\s*\)$/.test(s)) return false;
  return true;
}

function syncThemeFromTopWindow() {
  if (!topWin?.document?.documentElement) return;
  try {
    const cs = topWin.getComputedStyle(topWin.document.documentElement);
    const dst = document.documentElement.style;

    const sidebarBg = cs.getPropertyValue("--ff-sidebar-bg").trim();
    const frameBg = cs.getPropertyValue("--uc-frame-bg").trim();
    const chromeBg = cs.getPropertyValue("--uc-chrome-bg").trim();
    const tabFg = cs.getPropertyValue("--ff-tab-fg").trim() || cs.getPropertyValue("--uc-chrome-fg").trim();
    const tabBg = cs.getPropertyValue("--ff-tab-bg").trim();
    const activeBg =
      cs.getPropertyValue("--ff-active-bg").trim() ||
      cs.getPropertyValue("--flarefox-accent").trim() ||
      cs.getPropertyValue("--uc-tab-highlight").trim();
    const activeFg =
      cs.getPropertyValue("--ff-active-fg").trim() ||
      cs.getPropertyValue("--flarefox-accent-text").trim();
    const hover =
      cs.getPropertyValue("--ff-hover-bg").trim() ||
      cs.getPropertyValue("--flarefox-hover").trim();
    const searchBg = cs.getPropertyValue("--uc-search-bg").trim();
    const searchFg = cs.getPropertyValue("--uc-search-fg").trim();

    if (sidebarBg) dst.setProperty("--sb-frame-bg", sidebarBg);
    else if (isOpaqueColor(frameBg)) dst.setProperty("--sb-frame-bg", frameBg);
    else if (isOpaqueColor(chromeBg)) dst.setProperty("--sb-frame-bg", chromeBg);

    if (tabFg) dst.setProperty("--sb-fg", tabFg);
    if (tabBg) dst.setProperty("--sb-tab-bg", tabBg);
    else dst.setProperty("--sb-tab-bg", "transparent");

    if (activeBg) dst.setProperty("--sb-active-bg", activeBg);
    if (activeFg) dst.setProperty("--sb-active-fg", activeFg);
    if (hover) dst.setProperty("--sb-hover-bg", hover);
    else dst.removeProperty("--sb-hover-bg");

    if (searchBg) dst.setProperty("--sb-search-bg", searchBg);
    if (searchFg) dst.setProperty("--sb-search-fg", searchFg);

    // 深色主题下让近黑的网站图标反色（判定见 favicon-tone.mjs），同步到嵌入面板
    const pageBg = getComputedStyle(document.documentElement).backgroundColor;
    const scheme = isDarkBackground(pageBg) ? "dark" : "light";
    document.documentElement.dataset.faviconScheme = scheme;
    for (const frame of embedFrames.values()) syncEmbeddedFaviconScheme(frame, scheme);
  } catch (_) {}
}

syncThemeFromTopWindow();
let themeObserver = null;
try {
  if (topWin?.document?.documentElement) {
    themeObserver = new topWin.MutationObserver(() => syncThemeFromTopWindow());
    themeObserver.observe(topWin.document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "lwtheme", "lwt-sidebar"],
    });
  }
} catch (_) {}

// ---------------------------------------------------------------------------
// 休眠标记同步（直连 FlarefoxDiscard pref）
// ---------------------------------------------------------------------------

let discardSettings = FlarefoxDiscard.readDiscardSettings();
const discardPrefObserver = {
  observe(_s, _t, data) {
    if (data !== FlarefoxDiscard.DISCARD_PREF) return;
    discardSettings = FlarefoxDiscard.readDiscardSettings();
    renderNormalTabs();
  },
};
Services.prefs.addObserver(FlarefoxDiscard.DISCARD_PREF, discardPrefObserver);

// ---------------------------------------------------------------------------
// 状态与按 tabId 复用的增量 DOM 同步
// ---------------------------------------------------------------------------

let snapshot = { pinned: [], normal: [], visible: [], byId: new Map() };
let settings = FlarefoxTabs.readTabsSettings();
let searchQuery = "";
let bmQuery = "";
let panel = "tabs"; // "tabs" | "bookmarks" | 嵌入侧栏的键（每个窗口一份，见 FlarefoxBookmarks.setPanel）
let lastActiveId = "";

const rowById = new Map(); // tabId -> HTMLElement
const pinnedItemById = new Map(); // tabId -> HTMLElement

function createTabRowElement() {
  return buildTabRow(document, STR);
}

function updateTabRow(row, node, isSearching, guide = "") {
  const markPrefix =
    node.discarded && discardSettings.showMark && discardSettings.mark
      ? `${discardSettings.mark} `
      : "";
  const extra =
    (dragSourceIds.has(node.id) ? "is-drag-source" : "") +
    (dragCls.has(node.id) ? ` ${dragCls.get(node.id)}` : "");
  writeTabRow(row, node, {
    isSearching,
    guide,
    extraClass: extra.trim(),
    markPrefix,
    newTabLabel: STR.newTab,
  });
}

function applySettingsToRoot() {
  applyTabsSettingsToRoot(elApp, settings);
  elBottomNew.hidden = elApp.dataset.newTabPos !== "bottom";
}

function renderPinnedBar() {
  const pinned = snapshot.pinned || [];
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? pinned.filter(
        (n) =>
          (n.title && n.title.toLowerCase().includes(q)) ||
          (n.url && n.url.toLowerCase().includes(q))
      )
    : pinned;

  pinnedItemById.clear();
  if (filtered.length === 0) {
    elPinned.hidden = true;
    elPinned.replaceChildren();
    if (activeDrag) geomDirty = true;
    return;
  }
  elPinned.hidden = false;

  while (elPinned.children.length > filtered.length) {
    elPinned.lastElementChild.remove();
  }
  for (let i = 0; i < filtered.length; i++) {
    const node = filtered[i];
    let item = elPinned.children[i];
    if (!item) {
      item = createPinnedItem(document);
      elPinned.append(item);
    }
    pinnedItemById.set(node.id, item);
    const extra =
      (dragSourceIds.has(node.id) ? "is-drag-source" : "") +
      (dragCls.has(node.id) ? ` ${dragCls.get(node.id)}` : "");
    updatePinnedItem(item, node, extra.trim());
  }
  if (activeDrag) {
    geomDirty = true;
    scheduleEvaluate();
  }
}

function getDisplayedNormalTabs() {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return { list: snapshot.visible || [], isSearching: false };
  // 搜索时覆盖被折叠的子标签，避免漏搜
  const list = (snapshot.normal || []).filter(
    (n) =>
      !n.hidden &&
      ((n.title && n.title.toLowerCase().includes(q)) ||
        (n.url && n.url.toLowerCase().includes(q)))
  );
  return { list, isSearching: true };
}

function renderNormalTabs() {
  const { list, isSearching } = getDisplayedNormalTabs();
  const keepIds = new Set();
  const guides = isSearching ? null : computeTreeGuides(list.map((n) => n.renderDepth || 0));

  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    keepIds.add(node.id);
    let row = rowById.get(node.id);
    if (!row) {
      row = createTabRowElement();
      rowById.set(node.id, row);
    }
    updateTabRow(row, node, isSearching, guides ? guides[i] : "");

    const curAtIdx = elTabsList.children[i];
    if (curAtIdx !== row) {
      elTabsList.insertBefore(row, curAtIdx || null);
    }
  }

  // 移除不再显示的旧节点（已关闭或被折叠/过滤）
  while (elTabsList.children.length > list.length) {
    elTabsList.lastElementChild.remove();
  }
  for (const [id, row] of rowById.entries()) {
    if (!keepIds.has(id)) {
      row.remove();
      rowById.delete(id);
    }
  }

  elInlineNew.hidden = isSearching || settings.newTabBtnPos === "bottom";

  if (activeDrag) {
    // 拖拽中列表变化（悬停展开、标签开关）：几何失效，下一帧按新布局重新判定
    geomDirty = true;
    scheduleEvaluate();
  } else if (pendingFlip) {
    runFlip();
  }
}

function renderStats() {
  const all = (snapshot.pinned?.length || 0) + (snapshot.normal?.length || 0);
  let discarded = 0;
  for (const t of snapshot.pinned || []) if (t.discarded) discarded += 1;
  for (const t of snapshot.normal || []) if (t.discarded) discarded += 1;
  const loaded = Math.max(0, all - discarded);
  elCountBadge.textContent = String(all);
  elPanelPill.title = STR.statsTip(all, loaded, discarded);
}

function scrollToActive(force = false) {
  if (searchQuery.trim()) return;
  const active = (snapshot.visible || []).find((t) => t.active);
  if (!active) return;
  if (!force && active.id === lastActiveId) return;
  lastActiveId = active.id;
  const row = rowById.get(active.id);
  if (row) {
    row.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

function renderAll() {
  applySettingsToRoot();
  renderPinnedBar();
  renderNormalTabs();
  renderStats();
  scrollToActive(false);
}

// ---------------------------------------------------------------------------
// 搜索框交互
// ---------------------------------------------------------------------------

function setSearchQuery(next, scrollBack = false) {
  if (panel === "bookmarks") {
    bmQuery = next || "";
    elSearchBox.dataset.empty = bmQuery ? "false" : "true";
    elSearchClear.hidden = !bmQuery;
    if (elSearchInput.value !== bmQuery) elSearchInput.value = bmQuery;
    bmPanel.setQuery(bmQuery);
    return;
  }
  searchQuery = next || "";
  const isEmpty = searchQuery.length === 0;
  elSearchBox.dataset.empty = isEmpty ? "true" : "false";
  elSearchClear.hidden = isEmpty;
  if (elSearchInput.value !== searchQuery) elSearchInput.value = searchQuery;
  renderPinnedBar();
  renderNormalTabs();
  if (isEmpty && scrollBack) {
    requestAnimationFrame(() => scrollToActive(true));
  }
}

elSearchInput.addEventListener("input", () => {
  setSearchQuery(elSearchInput.value, elSearchInput.value.length === 0);
});

elSearchInput.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    setSearchQuery("", true);
    elSearchInput.blur();
  } else if (e.key === "Enter" && panel === "bookmarks") {
    if (bmPanel.openFirst(e)) setSearchQuery("", true);
  } else if (e.key === "Enter") {
    const first = elTabsList.firstElementChild;
    const id = first?.dataset?.tabId;
    if (id) {
      ctrl?.activateTab(id);
      setSearchQuery("", true);
    }
  }
});

elSearchClear.addEventListener("click", () => {
  setSearchQuery("", true);
  elSearchInput.focus();
});

// ---------------------------------------------------------------------------
// 全局事件委托
// ---------------------------------------------------------------------------

/**
 * 点击选择（与原生标签栏一致）：
 * - Ctrl/Cmd+点击：加入 / 移出多选；Shift+点击：选中侧栏可见区间（同时按 Ctrl/Cmd 则追加）；
 * - 普通点击：清除多选并切换到该标签。
 * 多选用 Firefox 原生多选，原生标签右键菜单（关闭、休眠、加书签、移动到新窗口……）自动作用于全部选中标签。
 */
function selectByClick(e, tabId, isPinned) {
  const accel = e.getModifierState("Accel");
  if (e.shiftKey && !isPinned) {
    const visible = getDisplayedNormalTabs().list.map((n) => n.id);
    ctrl.selectRange(computeSelectionRange(visible, ctrl.getSelectionAnchorId(), tabId), accel);
    return;
  }
  if (accel || e.shiftKey) {
    ctrl.toggleMultiSelect(tabId);
    return;
  }
  ctrl.clearMultiSelect();
  ctrl.activateTab(tabId);
}

function findTabIdFromEvent(e) {
  const row = e.target?.closest?.("[data-tab-id]");
  return row ? row.dataset.tabId : "";
}

elViewport.addEventListener("click", (e) => {
  if (!ctrl || e.button !== 0) return;
  const actionBtn = e.target?.closest?.("[data-action]");
  const tabId = findTabIdFromEvent(e);
  if (!tabId) return;

  if (actionBtn) {
    e.stopPropagation();
    const act = actionBtn.dataset.action;
    if (act === "fold") ctrl.toggleFold(tabId);
    else if (act === "close") ctrl.closeTab(tabId);
    else if (act === "close-tree") ctrl.closeTree(tabId);
    else if (act === "mute") ctrl.toggleMute(tabId);
    return;
  }
  selectByClick(e, tabId, false);
});

elViewport.addEventListener("auxclick", (e) => {
  if (!ctrl || e.button !== 1) return;
  const tabId = findTabIdFromEvent(e);
  if (tabId && settings.middleClickClose) {
    e.preventDefault();
    ctrl.closeTab(tabId);
  } else if (!tabId) {
    e.preventDefault();
    ctrl.createNewTab({ asRoot: isRootNewTabButton(e.target) });
  }
});

elViewport.addEventListener("mousedown", (e) => {
  if (e.button === 1 && (findTabIdFromEvent(e) || e.target === elViewport || e.target === elTabsList)) {
    e.preventDefault();
  }
});

elViewport.addEventListener("dblclick", (e) => {
  if (!ctrl) return;
  if (!findTabIdFromEvent(e) && !e.target?.closest?.("button")) {
    const mode = settings.blankDblClick || "root";
    if (mode !== "none") ctrl.createNewTab({ asRoot: mode === "root" });
  }
});

elViewport.addEventListener("contextmenu", (e) => {
  if (!ctrl) return;
  const tabId = findTabIdFromEvent(e);
  if (!tabId) return;
  e.preventDefault();
  ctrl.openNativeContextMenu(tabId, e.screenX, e.screenY, e);
});

elPinned.addEventListener("click", (e) => {
  if (!ctrl || e.button !== 0) return;
  const tabId = findTabIdFromEvent(e);
  if (tabId) selectByClick(e, tabId, true);
});

elPinned.addEventListener("auxclick", (e) => {
  if (!ctrl || e.button !== 1) return;
  const tabId = findTabIdFromEvent(e);
  if (tabId && settings.middleClickClose) {
    e.preventDefault();
    ctrl.closeTab(tabId);
  }
});

elPinned.addEventListener("mousedown", (e) => {
  if (e.button === 1 && findTabIdFromEvent(e)) e.preventDefault();
});

elPinned.addEventListener("contextmenu", (e) => {
  if (!ctrl) return;
  const tabId = findTabIdFromEvent(e);
  if (!tabId) return;
  e.preventDefault();
  ctrl.openNativeContextMenu(tabId, e.screenX, e.screenY, e);
});

// ---------------------------------------------------------------------------
// 物理跟手树形拖拽（v0.6.4 重写）
//
// 关键设计（解决“插入线闪烁 / 不跟手”）：
// - 命中检测不再使用 elementFromPoint / getBoundingClientRect（会被让位 transform 干扰，
//   鼠标落进劈开的缝隙时命中空白 → 引导线跳到列表末尾 → 来回闪烁）。改为拖拽开始时缓存
//   基于 offsetTop 的静态几何模型（不受 transform 与滚动影响），按 y 二分查找目标行。
// - 视觉状态（让位 / 子级高亮）以 Map 记录、差量切换 class，并融入 updateTabRow /
//   renderPinnedBar，后台重绘（标题、加载状态变化）不会再把拖拽 class 抹掉。
// - pointermove 只做一次 transform 移动卡片（零布局读取），落点判定合并到每帧一次。
// - 插入线放在滚动内容内部（随内容滚动，不追帧），只在目标变化时更新。
// - 松手后 FLIP 动画：被拖标签从卡片位置平滑落位，其余行平滑归位。
// ---------------------------------------------------------------------------

const DRAG_THRESHOLD_PX = 4;
const HOVER_EXPAND_MS = 420;
const EDGE_PX = 44;

let pendingDrag = null;
let activeDrag = null; // { tabId, isPinned, subtreeIds, pointerId, offsetX, offsetY, lastX, lastY, ghostX, ghostY }
let currentDrop = null; // { kind: "normal"|"pinned"|"pin-zone"|"end", tabId, zone, insertBefore }
let currentDropKey = "";
let hoverExpandTimer = 0;
let hoverExpandTargetId = "";
let edgeScrollSpeed = 0;
let edgeScrollRaf = 0;
let evalRaf = 0;
let suppressNextClick = false;
let geom = null; // 静态几何缓存
let geomDirty = true;
let pendingFlip = null; // { tops: Map<id, clientTop>, expires }

const dragCls = new Map(); // tabId -> "shift-up" | "shift-down" | "shift-left" | "shift-right" | "drop-inside"
const dragSourceIds = new Set();
const canDropCache = new Map();

// 横向插入线：放在滚动容器内部，随内容一起滚动
const elDropLine = document.createElement("div");
elDropLine.className = "drop-line";
elViewport.append(elDropLine);
let dropLineKey = "";

function clearHoverExpand() {
  if (hoverExpandTimer) {
    clearTimeout(hoverExpandTimer);
    hoverExpandTimer = 0;
  }
  hoverExpandTargetId = "";
}

function stopEdgeScroll() {
  edgeScrollSpeed = 0;
  if (edgeScrollRaf) {
    cancelAnimationFrame(edgeScrollRaf);
    edgeScrollRaf = 0;
  }
}

function dragElFor(id) {
  return rowById.get(id) || pinnedItemById.get(id) || null;
}

/** 差量应用视觉 class：只切换真正变化的元素，避免过渡动画被反复重启。 */
function applyDragVisual(next) {
  for (const [id, cls] of dragCls) {
    if (next.get(id) === cls) continue;
    dragElFor(id)?.classList.remove(cls);
  }
  for (const [id, cls] of next) {
    if (dragCls.get(id) === cls) continue;
    dragElFor(id)?.classList.add(cls);
  }
  dragCls.clear();
  for (const [id, cls] of next) dragCls.set(id, cls);
}

function setPinZone(on) {
  elTopBar.classList.toggle("drop-pin-zone", on && elPinned.hidden);
  elPinned.classList.toggle("drop-pin-zone", on && !elPinned.hidden);
}

function hideDropLine() {
  if (dropLineKey === "") return;
  dropLineKey = "";
  elDropLine.classList.remove("is-shown");
}

/** y 为滚动内容坐标；depth 为插入后的层级。 */
function showDropLine(y, depth) {
  const indentPx = settings.indentPx || 14;
  // 与行内容起点对齐：视口左内边距 + 行左内边距 + 层级缩进
  const left = (settings.listPadX ?? 4) + (settings.rowPadX ?? 6) + Math.max(0, depth) * indentPx;
  const top = Math.round(y - 1);
  const key = `${top}|${left}`;
  if (key === dropLineKey) return;
  const wasShown = dropLineKey !== "";
  dropLineKey = key;
  elDropLine.style.width = `${Math.max(28, elViewport.clientWidth - left - 6)}px`;
  if (!wasShown) {
    // 首次出现：直接定位，不做位移过渡（否则会从上一次的位置“飞”过来）
    elDropLine.classList.add("no-anim");
    elDropLine.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    void elDropLine.offsetWidth;
    elDropLine.classList.remove("no-anim");
  } else {
    elDropLine.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  }
  elDropLine.classList.add("is-shown");
}

function showPinnedIndicator(x, top) {
  elDropIndicator.classList.add("is-vertical");
  elDropIndicator.style.left = `${Math.round(x - 1)}px`;
  elDropIndicator.style.top = `${Math.round(top)}px`;
  elDropIndicator.hidden = false;
}

function hidePinnedIndicator() {
  elDropIndicator.hidden = true;
}

/** 构建静态几何（offsetTop/offsetLeft 不受 transform 与滚动影响）。 */
function buildGeometry() {
  const rows = [];
  const children = elTabsList.children;
  for (let i = 0; i < children.length; i++) {
    const el = children[i];
    rows.push({ id: el.dataset.tabId, el, top: el.offsetTop, height: el.offsetHeight });
  }
  const pinned = [];
  if (!elPinned.hidden) {
    for (const el of elPinned.children) {
      pinned.push({
        id: el.dataset.tabId,
        el,
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      });
    }
  }
  geom = {
    rows,
    pinned,
    topBar: elTopBar.getBoundingClientRect(),
    pinnedBar: elPinned.hidden ? null : elPinned.getBoundingClientRect(),
    vp: elViewport.getBoundingClientRect(),
  };
  geomDirty = false;
  canDropCache.clear();
}

function canDropCached(targetId, zone) {
  const key = `${targetId}|${zone}`;
  let ok = canDropCache.get(key);
  if (ok === undefined) {
    ok = activeDrag.multiIds
      ? ctrl.canDropMulti(activeDrag.multiIds, targetId, zone)
      : Boolean(ctrl.canDropNormal(activeDrag.tabId, targetId, zone));
    canDropCache.set(key, ok);
  }
  return ok;
}

function inRect(r, x, y) {
  return Boolean(r) && x >= r.left && x < r.right && y >= r.top && y < r.bottom;
}

/** 二分查找内容坐标 y 所在的行下标（行槽 = [top_i, top_{i+1})，行间缝隙归上一行）。 */
function findRowIndex(rows, y) {
  let lo = 0;
  let hi = rows.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].top <= y) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function updateEdgeScroll(clientY) {
  const rect = geom?.vp;
  if (!rect) return;
  let speed = 0;
  if (clientY >= rect.top - 16 && clientY < rect.top + EDGE_PX) {
    const ratio = Math.min(1, Math.max(0, (rect.top + EDGE_PX - clientY) / EDGE_PX));
    speed = -(2 + ratio * ratio * 16);
  } else if (clientY <= rect.bottom + 40 && clientY > rect.bottom - EDGE_PX) {
    const ratio = Math.min(1, Math.max(0, (clientY - (rect.bottom - EDGE_PX)) / EDGE_PX));
    speed = 2 + ratio * ratio * 16;
  }
  edgeScrollSpeed = speed;
  if (speed !== 0 && !edgeScrollRaf) {
    const step = () => {
      if (edgeScrollSpeed === 0 || !activeDrag) {
        edgeScrollRaf = 0;
        return;
      }
      const before = elViewport.scrollTop;
      elViewport.scrollTop = before + edgeScrollSpeed;
      if (elViewport.scrollTop !== before) evaluateDrop();
      edgeScrollRaf = requestAnimationFrame(step);
    };
    edgeScrollRaf = requestAnimationFrame(step);
  } else if (speed === 0) {
    stopEdgeScroll();
  }
}

function scheduleEvaluate() {
  if (evalRaf || !activeDrag) return;
  evalRaf = requestAnimationFrame(() => {
    evalRaf = 0;
    evaluateDrop();
  });
}

/** 只在落点真正变化时更新视觉（同一目标重复判定 = 零 DOM 写入）。 */
function setDrop(drop, visual, line) {
  const key = drop
    ? `${drop.kind}|${drop.tabId || ""}|${drop.zone || ""}|${drop.insertBefore ? 1 : 0}`
    : "";
  currentDrop = drop;
  if (key === currentDropKey) {
    if (line) showDropLine(line.y, line.depth); // 几何重建（展开/重绘）后位置可能变化
    return;
  }
  currentDropKey = key;
  applyDragVisual(visual || new Map());
  setPinZone(drop?.kind === "pin-zone");
  if (line) showDropLine(line.y, line.depth);
  else hideDropLine();
  if (drop?.kind === "pinned" && geom?.pinnedBar) {
    const p = geom.pinned.find((g) => g.id === drop.tabId);
    if (p) {
      const x = geom.pinnedBar.left + p.left - elPinned.scrollLeft + (drop.insertBefore ? -2 : p.width + 1);
      showPinnedIndicator(x, geom.pinnedBar.top + p.top - elPinned.scrollTop + 3);
    }
  } else {
    hidePinnedIndicator();
  }
}

// 拖动标签悬停在面板按钮上 ≈0.4 秒：切换面板（拖到书签面板 = 为标签添加书签）
const PANEL_HOVER_MS = 400;
let panelHoverTimer = 0;
let panelHoverTarget = "";

function clearPanelHover() {
  clearTimeout(panelHoverTimer);
  panelHoverTimer = 0;
  panelHoverTarget = "";
  elPanelPill.classList.remove("drop-hover");
  elPillBookmarks.classList.remove("drop-hover");
}

/** 返回 true = 指针在某个面板按钮上（本帧不再做其他判定）。 */
function evaluatePanelHover(x, y) {
  for (const pill of [elPanelPill, elPillBookmarks]) {
    if (!pill.isConnected || !inRect(pill.getBoundingClientRect(), x, y)) continue;
    const target = pill.dataset.panel;
    if (target === panel) return true;
    if (panelHoverTarget !== target) {
      clearPanelHover();
      panelHoverTarget = target;
      pill.classList.add("drop-hover");
      panelHoverTimer = setTimeout(() => {
        clearPanelHover();
        if (!activeDrag) return;
        FlarefoxBookmarks.setPanel(topWin, target);
        geomDirty = true;
        scheduleEvaluate();
      }, PANEL_HOVER_MS);
    }
    return true;
  }
  if (panelHoverTarget) clearPanelHover();
  return false;
}

function evaluateDrop() {
  if (!activeDrag || !ctrl) return;
  const x = activeDrag.lastX;
  const y = activeDrag.lastY;
  if (evaluatePanelHover(x, y)) {
    if (panel === "bookmarks") bmPanel.external.end();
    clearHoverExpand();
    setDrop(null, null, null);
    return;
  }
  if (panel === "bookmarks") {
    stopEdgeScroll();
    const ins = bmPanel.external.evaluate(x, y);
    setDrop(ins ? { kind: "bookmark", tabId: "", zone: `${ins.parentGuid}:${ins.index}`, ins } : null, null, null);
    return;
  }
  if (geomDirty || !geom) buildGeometry();
  updateEdgeScroll(y);

  // 1) 固定区：命中固定标签或顶部接收区
  if (geom.pinnedBar && inRect(geom.pinnedBar, x, y)) {
    clearHoverExpand();
    const px = x - geom.pinnedBar.left + elPinned.scrollLeft;
    const py = y - geom.pinnedBar.top + elPinned.scrollTop;
    let best = null;
    let bestDist = Infinity;
    for (const p of geom.pinned) {
      // 只看同一行，取水平方向最近的固定标签（缝隙也能稳定命中）
      if (py < p.top - 3 || py > p.top + p.height + 3) continue;
      const d = Math.abs(px - (p.left + p.width / 2));
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (!best) {
      setDrop({ kind: "pin-zone", tabId: "", insertBefore: false }, null, null);
      return;
    }
    if (best.id === activeDrag.tabId) {
      setDrop(null, null, null);
      return;
    }
    const insertBefore = px < best.left + best.width / 2;
    const idx = geom.pinned.indexOf(best);
    const prev = geom.pinned[idx - 1];
    const next = geom.pinned[idx + 1];
    const visual = new Map();
    if (insertBefore) {
      if (prev && !dragSourceIds.has(prev.id)) visual.set(prev.id, "shift-left");
      visual.set(best.id, "shift-right");
    } else {
      visual.set(best.id, "shift-left");
      if (next && !dragSourceIds.has(next.id)) visual.set(next.id, "shift-right");
    }
    setDrop({ kind: "pinned", tabId: best.id, insertBefore }, visual, null);
    return;
  }
  if (inRect(geom.topBar, x, y)) {
    clearHoverExpand();
    setDrop({ kind: "pin-zone", tabId: "", insertBefore: false }, null, null);
    return;
  }

  // 2) 普通树形区域（底部留 40px 宽容带，滚屏时仍能持续判定）
  const vp = geom.vp;
  if (x >= vp.left - 8 && x < vp.right + 8 && y >= vp.top && y < vp.bottom + 40) {
    const rows = geom.rows;
    const cy = Math.min(y, vp.bottom - 1) - vp.top + elViewport.scrollTop;
    if (!rows.length) {
      clearHoverExpand();
      setDrop({ kind: "end", tabId: "" }, null, { y: 6, depth: 0 });
      return;
    }
    const last = rows[rows.length - 1];
    const lastBottom = last.top + last.height;
    if (cy >= lastBottom + 3) {
      clearHoverExpand();
      setDrop({ kind: "end", tabId: "" }, null, { y: lastBottom + 2, depth: 0 });
      return;
    }
    const idx = Math.max(0, findRowIndex(rows, cy));
    const g = rows[idx];
    const ratio = g.height > 0 ? (cy - g.top) / g.height : 0.5;
    const zone = ratio < 0.27 ? "before" : ratio > 0.73 ? "after" : "inside";
    const targetId = g.id;

    if (dragSourceIds.has(targetId) || !canDropCached(targetId, zone)) {
      clearHoverExpand();
      setDrop(null, null, null);
      return;
    }

    const targetNode = snapshot.byId?.get?.(targetId);
    const targetDepth = targetNode?.renderDepth || 0;
    const prev = rows[idx - 1];
    const next = rows[idx + 1];
    const visual = new Map();

    if (zone === "inside") {
      visual.set(targetId, "drop-inside");
      if (targetNode?.hasChildren && targetNode?.folded) {
        if (hoverExpandTargetId !== targetId) {
          clearHoverExpand();
          hoverExpandTargetId = targetId;
          hoverExpandTimer = setTimeout(() => {
            hoverExpandTimer = 0;
            ctrl.setFolded(targetId, false);
          }, HOVER_EXPAND_MS);
        }
      } else {
        clearHoverExpand();
      }
      setDrop({ kind: "normal", tabId: targetId, zone }, visual, null);
      return;
    }

    clearHoverExpand();
    let lineY;
    let depth;
    if (zone === "before") {
      if (prev && !dragSourceIds.has(prev.id)) visual.set(prev.id, "shift-up");
      visual.set(targetId, "shift-down");
      lineY = prev ? (prev.top + prev.height + g.top) / 2 : g.top - 1;
      depth = targetDepth;
    } else {
      visual.set(targetId, "shift-up");
      if (next && !dragSourceIds.has(next.id)) visual.set(next.id, "shift-down");
      lineY = next ? (g.top + g.height + next.top) / 2 : g.top + g.height + 1;
      depth = targetNode?.hasChildren && !targetNode?.folded ? targetDepth + 1 : targetDepth;
    }
    setDrop({ kind: "normal", tabId: targetId, zone }, visual, { y: lineY, depth });
    return;
  }

  clearHoverExpand();
  setDrop(null, null, null);
}

function startActiveDrag(e) {
  if (!pendingDrag || !ctrl) return;
  const { tabId, isPinned, pointerId, sourceEl } = pendingDrag;
  const node =
    snapshot.byId?.get?.(tabId) ||
    (snapshot.pinned || []).find((p) => p.id === tabId);
  if (!node) {
    pendingDrag = null;
    return;
  }

  // 拖动的是多选中的普通标签：整组（各自连同子树）一起移动
  let multiIds = null;
  if (!isPinned && node.multiselected) {
    const ids = ctrl.getMultiSelectedIds().filter((id) => snapshot.byId?.has?.(id));
    if (ids.length > 1) multiIds = ids;
  }
  const subtreeIds = multiIds ? ctrl.getMultiMovingIds(multiIds) : isPinned ? [tabId] : ctrl.getSubtreeIds(tabId);
  const srcRect = sourceEl.getBoundingClientRect();
  const ghostW = Math.max(120, Math.min(window.innerWidth - 16, Math.round(elViewport.clientWidth - 10)));

  const ghostFavSrc = resolveFavicon(node);
  elGhostFav.dataset.src = ghostFavSrc;
  elGhostFav.src = ghostFavSrc;
  annotateFavicon(elGhostFav);
  elGhostTitle.textContent = node.title || node.url || STR.newTab;
  if (subtreeIds.length > 1) {
    elGhostBadge.textContent = `+${subtreeIds.length - 1}`;
    elGhostBadge.hidden = false;
  } else {
    elGhostBadge.hidden = true;
  }
  elDragGhost.style.width = `${ghostW}px`;

  activeDrag = {
    tabId,
    isPinned,
    multiIds,
    subtreeIds,
    pointerId,
    offsetX: Math.min(ghostW - 24, Math.max(16, e.clientX - srcRect.left)),
    offsetY: Math.min(srcRect.height, Math.max(8, e.clientY - srcRect.top)),
    lastX: e.clientX,
    lastY: e.clientY,
    ghostX: 0,
    ghostY: 0,
  };
  pendingDrag = null;
  suppressNextClick = true;
  currentDrop = null;
  currentDropKey = "";

  dragSourceIds.clear();
  for (const id of subtreeIds) {
    dragSourceIds.add(id);
    dragElFor(id)?.classList.add("is-drag-source");
  }

  elApp.classList.add("is-dragging-active");
  positionGhost(e.clientX, e.clientY);
  elDragGhost.hidden = false;

  try {
    elApp.setPointerCapture(pointerId);
  } catch (_) {}

  geomDirty = true;
  evaluateDrop();
}

function positionGhost(clientX, clientY) {
  if (!activeDrag) return;
  const x = Math.max(4, Math.min(window.innerWidth - 40, clientX - activeDrag.offsetX));
  const y = Math.max(2, Math.min(window.innerHeight - 28, clientY - activeDrag.offsetY));
  activeDrag.ghostX = x;
  activeDrag.ghostY = y;
  elDragGhost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

/** 松手前记录各行当前屏幕位置，供重绘后做 FLIP 落位动画。 */
function captureFlip(drag) {
  if (!geom) return;
  const vpTop = geom.vp.top - elViewport.scrollTop;
  const tops = new Map();
  for (const g of geom.rows) {
    if (!dragSourceIds.has(g.id)) tops.set(g.id, vpTop + g.top);
  }
  // 被拖动的标签（及其子树）从悬浮卡片的位置“落”下来
  const step = geom.rows.length > 1 ? geom.rows[1].top - geom.rows[0].top : 29;
  drag.subtreeIds.forEach((id, i) => tops.set(id, drag.ghostY + i * step));
  pendingFlip = { tops, expires: performance.now() + 500 };
}

function runFlip() {
  const flip = pendingFlip;
  pendingFlip = null;
  if (!flip || performance.now() > flip.expires) return;
  const vpRect = elViewport.getBoundingClientRect();
  const vpTop = vpRect.top - elViewport.scrollTop;
  const minY = vpRect.top - 120;
  const maxY = vpRect.bottom + 120;
  for (const row of elTabsList.children) {
    const oldTop = flip.tops.get(row.dataset.tabId);
    if (oldTop === undefined) continue;
    const newTop = vpTop + row.offsetTop;
    const delta = oldTop - newTop;
    if (Math.abs(delta) < 1) continue;
    if (newTop < minY || newTop > maxY) continue; // 落在视口外的不必动画
    row.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], {
      duration: Math.round(Math.min(230, 130 + Math.abs(delta) * 0.2)),
      easing: "cubic-bezier(0.2, 0.9, 0.3, 1)",
    });
  }
}

function finishDrag(commit) {
  const drag = activeDrag;
  const drop = currentDrop;

  if (commit && drag && drop) captureFlip(drag);

  pendingDrag = null;
  activeDrag = null;
  currentDrop = null;
  currentDropKey = "";
  if (evalRaf) {
    cancelAnimationFrame(evalRaf);
    evalRaf = 0;
  }

  clearHoverExpand();
  clearPanelHover();
  bmPanel.external.end();
  stopEdgeScroll();
  applyDragVisual(new Map());
  setPinZone(false);
  hideDropLine();
  hidePinnedIndicator();
  elDragGhost.hidden = true;
  elApp.classList.remove("is-dragging-active");

  for (const id of dragSourceIds) dragElFor(id)?.classList.remove("is-drag-source");
  dragSourceIds.clear();
  geom = null;
  geomDirty = true;

  if (drag) {
    try {
      if (elApp.hasPointerCapture(drag.pointerId)) {
        elApp.releasePointerCapture(drag.pointerId);
      }
    } catch (_) {}
  }

  let moved = false;
  if (commit && drag && drop && ctrl) {
    try {
      if (drop.kind === "bookmark" && drop.ins) {
        bookmarkTabs(drag.subtreeIds, drop.ins);
        moved = false;
      } else if (drag.multiIds) {
        if (drop.kind === "normal" && drop.tabId) moved = ctrl.dropMultiNormal(drag.multiIds, drop.tabId, drop.zone);
        else if (drop.kind === "pinned") moved = ctrl.dropMultiToPinned(drag.multiIds, drop.tabId, drop.insertBefore);
        else if (drop.kind === "pin-zone") moved = ctrl.dropMultiToPinned(drag.multiIds, "", false);
        else if (drop.kind === "end") moved = ctrl.dropMultiToEnd(drag.multiIds);
      } else if (drop.kind === "normal" && drop.tabId) {
        moved = ctrl.dropNormalTab(drag.tabId, drop.tabId, drop.zone);
      } else if (drop.kind === "pinned") {
        moved = ctrl.dropToPinned(drag.tabId, drop.tabId, drop.insertBefore);
      } else if (drop.kind === "pin-zone") {
        moved = ctrl.dropToPinned(drag.tabId, "", false);
      } else if (drop.kind === "end") {
        moved = ctrl.dropToNormalEnd(drag.tabId);
      }
    } catch (e) {
      console.error("[FlarefoxTabsSidebar] drop failed", e);
      moved = false;
    }
  }
  if (moved === false) pendingFlip = null;

  if (drag) {
    setTimeout(() => {
      suppressNextClick = false;
    }, 60);
  }
}

/** 把拖到书签面板的标签（含整棵子树，按顺序）添加为书签。 */
async function bookmarkTabs(ids, ins) {
  let index = ins.index;
  for (const id of ids) {
    const t = snapshot.byId?.get?.(id) || (snapshot.pinned || []).find((p) => p.id === id);
    if (!t?.url || !/^(https?|file|ftp|about|moz-extension|chrome):/i.test(t.url)) continue;
    try {
      await FlarefoxBookmarks.insertBookmark({ parentGuid: ins.parentGuid, index, url: t.url, title: t.title });
      if (index >= 0) index += 1;
    } catch (e) {
      console.error("[FlarefoxTabsSidebar] bookmark tab failed", e);
    }
  }
}

function onPointerDownTab(e) {
  if (!ctrl || e.button !== 0) return;
  if (e.target?.closest?.("[data-action], button, input")) return;
  const el = e.target?.closest?.(".tab-row[data-tab-id], .pinned-item[data-tab-id]");
  if (!el) return;
  pendingDrag = {
    pointerId: e.pointerId,
    tabId: el.dataset.tabId,
    isPinned: el.classList.contains("pinned-item"),
    startX: e.clientX,
    startY: e.clientY,
    sourceEl: el,
  };
}

elViewport.addEventListener("pointerdown", onPointerDownTab);
elPinned.addEventListener("pointerdown", onPointerDownTab);

// 阻止在标签上触发原生 HTML5 拖拽（按在图标上会启动图片拖拽，抢走指针并触发 pointercancel）
for (const el of [elViewport, elPinned]) {
  el.addEventListener("dragstart", (e) => {
    if (e.target?.closest?.(".tab-row, .pinned-item")) e.preventDefault();
  });
}

window.addEventListener("pointermove", (e) => {
  if (activeDrag) {
    if (e.pointerId !== activeDrag.pointerId) return;
    activeDrag.lastX = e.clientX;
    activeDrag.lastY = e.clientY;
    positionGhost(e.clientX, e.clientY); // 零布局读取，立即跟手
    scheduleEvaluate(); // 落点判定合并到每帧一次
    return;
  }
  if (pendingDrag && e.pointerId === pendingDrag.pointerId) {
    const dx = e.clientX - pendingDrag.startX;
    const dy = e.clientY - pendingDrag.startY;
    if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      startActiveDrag(e);
    }
  }
});

window.addEventListener("pointerup", (e) => {
  if (activeDrag && e.pointerId === activeDrag.pointerId) {
    // 松手时用最终坐标再判定一次，保证落点与所见一致
    activeDrag.lastX = e.clientX;
    activeDrag.lastY = e.clientY;
    if (evalRaf) {
      cancelAnimationFrame(evalRaf);
      evalRaf = 0;
    }
    evaluateDrop();
    finishDrag(true);
  } else if (pendingDrag && e.pointerId === pendingDrag.pointerId) {
    pendingDrag = null;
  }
});

window.addEventListener("pointercancel", () => {
  if (activeDrag || pendingDrag) finishDrag(false);
});

window.addEventListener("blur", () => {
  if (activeDrag || pendingDrag) finishDrag(false);
});

window.addEventListener("resize", () => {
  if (activeDrag) {
    geomDirty = true;
    scheduleEvaluate();
  }
});

elViewport.addEventListener(
  "scroll",
  () => {
    if (activeDrag && !edgeScrollRaf) scheduleEvaluate();
  },
  { passive: true }
);
elPinned.addEventListener(
  "scroll",
  () => {
    if (activeDrag) scheduleEvaluate();
  },
  { passive: true }
);

window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (activeDrag || pendingDrag) {
    e.preventDefault();
    finishDrag(false);
  } else if (document.activeElement !== elSearchInput && ctrl?.getMultiSelectedIds().length) {
    e.preventDefault();
    ctrl.clearMultiSelect();
  }
});

// 拦截拖拽刚松手时触发的伴随 click，防止误切标签
document.addEventListener(
  "click",
  (e) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      e.stopPropagation();
      e.preventDefault();
    }
  },
  true
);

// 保留轻量 HTML5 Drop：用于从网页直接拖入外部链接打开新标签页
function extractDroppedUrl(dt) {
  if (!dt) return "";
  try {
    const mozUrl = dt.getData("text/x-moz-url");
    if (mozUrl) {
      const firstLine = mozUrl.split(/\r?\n/)[0].trim();
      if (/^(https?|file|about):/i.test(firstLine)) return firstLine;
    }
  } catch (_) {}
  try {
    const uriList = dt.getData("text/uri-list");
    if (uriList) {
      const line = uriList
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find((s) => s && !s.startsWith("#"));
      if (line && /^(https?|file|about):/i.test(line)) return line;
    }
  } catch (_) {}
  try {
    const plain = dt.getData("text/plain")?.trim();
    if (plain && /^https?:\/\/\S+$/i.test(plain)) return plain;
  } catch (_) {}
  return "";
}

elViewport.addEventListener("dragover", (e) => {
  if (activeDrag) return;
  if (e.dataTransfer?.types?.some((t) => t === "text/x-moz-url" || t === "text/uri-list" || t === "text/plain")) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }
});

elViewport.addEventListener("drop", (e) => {
  if (activeDrag || !ctrl) return;
  const url = extractDroppedUrl(e.dataTransfer);
  if (!url) return;
  e.preventDefault();
  const row = e.target?.closest?.(".tab-row[data-tab-id]");
  if (row) {
    const rect = row.getBoundingClientRect();
    const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    const zone = ratio < 0.28 ? "before" : ratio > 0.72 ? "after" : "inside";
    ctrl.openDroppedUrl(url, { targetId: row.dataset.tabId, zone });
  } else {
    ctrl.openDroppedUrl(url, {});
  }
});

// 顶部与底部工具按钮
const openSettings = () => {
  try {
    if (typeof topWin?.FlarefoxSettings?.open === "function") {
      topWin.FlarefoxSettings.open();
      return;
    }
    topWin?.openTrustedLinkIn?.("chrome://flarefox/content/settings.html", "tab");
  } catch (e) {
    console.error("[FlarefoxTabsSidebar] open settings failed", e);
  }
};

elBtnFoldAll.addEventListener("click", () => {
  if (panel === "bookmarks") bmPanel.toggleAll();
  else ctrl?.toggleFoldAll();
});
// 新建标签按钮组：data-new-tab="root" 在末尾建顶级标签，"child" 建当前标签的子标签
function isRootNewTabButton(target) {
  return target?.closest?.("[data-new-tab]")?.dataset.newTab === "root";
}
function onNewTabButton(e) {
  if (!e.target?.closest?.("[data-new-tab]")) return;
  if (e.type === "auxclick" && e.button !== 1) return;
  ctrl?.createNewTab({ asRoot: isRootNewTabButton(e.target) });
}
elInlineNew.addEventListener("click", onNewTabButton);
elBottomNew.addEventListener("click", onNewTabButton);
elBottomNew.addEventListener("auxclick", onNewTabButton);
// 主动同步按钮：状态来自 Firefox UIState（sync-ui-state:update 广播）
function renderSyncButton(st) {
  if (!st) return;
  const syncing = st.state === "ok" && st.syncing;
  elBtnSync.classList.toggle("is-syncing", syncing);
  elBtnSync.dataset.state = st.state;
  let tip = syncing ? STR.sync.syncing : STR.sync[st.state] || STR.sync.ok;
  if (st.lastSync) {
    tip += `\n${STR.lastSync}${new Date(st.lastSync).toLocaleString()}`;
  }
  elBtnSync.title = tip;
}
renderSyncButton(FlarefoxSync.getStatus());
const unsubscribeSync = FlarefoxSync.subscribe(renderSyncButton);
elBtnSync.addEventListener("click", () => {
  const res = FlarefoxSync.syncNow(topWin);
  if (res === "syncing") elBtnSync.classList.add("is-syncing");
});

elBtnRecent.addEventListener("click", () => {
  const r = elBtnRecent.getBoundingClientRect();
  // 侧栏文档坐标 → 屏幕坐标；菜单在底部空间不足时由 Gecko 自动向上翻转
  ctrl?.openRecentlyClosedMenu(window.mozInnerScreenX + r.left, window.mozInnerScreenY + r.top);
});
elBtnSettings.addEventListener("click", openSettings);
function renderUpdateButton(st) {
  if (!st || !elBtnSettings) return;
  if (st.updateAvailable && st.latestVersion) {
    elBtnSettings.dataset.update = "available";
    elBtnSettings.title = `${STR.settings} (${IS_ZH ? "有新版本" : "Update available"} v${st.latestVersion})`;
  } else {
    delete elBtnSettings.dataset.update;
    elBtnSettings.title = STR.settings;
  }
}
renderUpdateButton(FlarefoxUpdater.getStatus());
const unsubscribeUpdater = FlarefoxUpdater.subscribe(renderUpdateButton);
elBtnHistory.addEventListener("click", () => {
  try {
    FlarefoxHistory.openHistoryPage(topWin);
  } catch (e) {
    console.error("[FlarefoxTabsSidebar] open history failed", e);
  }
});

// ---------------------------------------------------------------------------
// 面板：标签页 / 书签（Ctrl+B、菜单里的“书签侧栏”由 LeftChrome.uc.js 转到这里）
// ---------------------------------------------------------------------------

function getOpenUrls() {
  const urls = new Set();
  let activeUrl = "";
  for (const list of [snapshot.pinned || [], snapshot.normal || []]) {
    for (const t of list) {
      if (!t.url) continue;
      urls.add(t.url);
      if (t.active) activeUrl = t.url;
    }
  }
  return { urls, activeUrl };
}

const bmPanel = createBookmarksPanel({
  topWin,
  STR,
  viewport: elBmViewport,
  list: elBmList,
  empty: elBmEmpty,
  fallbackFavicon: FALLBACK_FAVICON,
  getOpenUrls,
  onQueryReset: () => {
    bmQuery = "";
    if (panel === "bookmarks") setSearchQuery("");
  },
});

// ---------------------------------------------------------------------------
// 顶栏面板按钮：标签页、书签 + 用户在设置里加的其他侧栏（topPanels，见 panel-logic.mjs）。
// 其他侧栏嵌在本侧栏里（iframe 加载它自己的页面），顶栏始终可见；iframe 首次打开时创建并保留。
// ---------------------------------------------------------------------------

let panelDefs = new Map(); // key -> { key, label, icon, url, extensionId }
let visiblePanels = ["tabs"];
let panelRetry = 0;
let panelRetryTimer = 0;
const embedFrames = new Map(); // key -> iframe

function isEmbedKey(key) {
  return key !== "tabs" && key !== "bookmarks";
}

function renderTopPanels() {
  const all = FlarefoxPanels.listPanels(topWin, IS_ZH);
  panelDefs = new Map(all.map((p) => [p.key, p]));
  const configured = FlarefoxPanels.parseTopPanels(settings.topPanels);
  visiblePanels = FlarefoxPanels.visibleTopPanels(settings.topPanels, panelDefs.keys());
  renderPanelPills(elPanelSwitch, visiblePanels, panelDefs);
  markSelectedPill(elPanelSwitch, panel);
  // 已不在顶栏的嵌入面板：释放 iframe
  for (const [key, frame] of embedFrames) {
    if (!visiblePanels.includes(key)) {
      frame.remove();
      embedFrames.delete(key);
    }
  }
  if (isEmbedKey(panel) && !visiblePanels.includes(panel)) FlarefoxBookmarks.setPanel(topWin, "tabs");
  // 扩展侧栏在启动后才注册：配置里有但还没出现的面板，稍后再试（最多约 20 秒）
  clearTimeout(panelRetryTimer);
  if (configured.length > visiblePanels.length && panelRetry < 20) {
    panelRetry += 1;
    panelRetryTimer = setTimeout(renderTopPanels, 1000);
  }
}

function ensureEmbedFrame(key) {
  let frame = embedFrames.get(key);
  if (frame) return frame;
  const def = panelDefs.get(key);
  if (!def?.url) return null;
  frame = document.createElement("iframe");
  frame.className = "embed-frame";
  frame.dataset.panel = key;
  if (def.extensionId) {
    // 与 Firefox 一样：先加载 webext-panels.xhtml，再让它在远程 browser 里打开扩展的侧栏页
    // （XUL 文档在 iframe 里不一定向 iframe 元素派发 load，所以轮询到页面就绪、loadPanel 出现为止，最多 10 秒）
    let tries = 0;
    const poll = () => {
      if (!frame.isConnected) return;
      const w = frame.contentWindow;
      const ready = w?.document?.readyState === "complete" && typeof w.loadPanel === "function";
      if (!ready) {
        if (++tries < 100) setTimeout(poll, 100);
        return;
      }
      try {
        const info = FlarefoxPanels.extensionPanel(def.extensionId);
        if (info) w.loadPanel(def.extensionId, info.url, info.browserStyle);
      } catch (e) {
        console.error("[FlarefoxTabsSidebar] load extension panel failed", def.extensionId, e);
      }
    };
    setTimeout(poll, 50);
  }
  frame.src = def.url;
  elEmbedViewport.append(frame);
  embedFrames.set(key, frame);
  if (!def.extensionId) {
    attachEmbeddedFaviconTone(frame, () => document.documentElement.dataset.faviconScheme || "light");
  }
  return frame;
}

function applyPanel(next) {
  let target = next || "tabs";
  if (isEmbedKey(target) && !(visiblePanels.includes(target) && ensureEmbedFrame(target))) target = "tabs";
  const changed = target !== panel;
  // 预览模块在后面初始化；用事件通知，避免初始化前调用（暂时性死区）
  if (changed) window.dispatchEvent(new CustomEvent("flarefox-panel-changed"));
  panel = target;
  const embed = isEmbedKey(panel);
  elApp.dataset.panel = embed ? "embed" : panel;
  elApp.dataset.embed = embed ? "true" : "false";
  for (const [key, frame] of embedFrames) frame.classList.toggle("is-active", key === panel);
  markSelectedPill(elPanelSwitch, panel);
  elBtnFoldAll.title = panel === "bookmarks" ? STR.foldAllBm : STR.foldAll;
  elSearchInput.placeholder = panel === "bookmarks" ? STR.bmSearchPh : STR.searchPh;
  bmPanel.setActive(panel === "bookmarks");
  if (!changed) return;
  if (embed) {
    try {
      embedFrames.get(panel)?.focus();
    } catch (_) {}
    return;
  }
  // 每个面板各自保留搜索词
  const q = panel === "bookmarks" ? bmQuery : searchQuery;
  elSearchBox.dataset.empty = q ? "false" : "true";
  elSearchClear.hidden = !q;
  elSearchInput.value = q;
  if (panel === "tabs") requestAnimationFrame(() => scrollToActive(true));
}

elPanelSwitch.addEventListener("click", (e) => {
  const pill = e.target?.closest?.(".panel-pill[data-panel]");
  if (pill) FlarefoxBookmarks.setPanel(topWin, pill.dataset.panel);
});

renderTopPanels();

const unsubscribePanel = FlarefoxBookmarks.onPanelChange(topWin, (next, detail) => {
  applyPanel(next);
  const reveal = detail?.reveal || FlarefoxBookmarks.takePendingReveal(topWin);
  if (reveal) {
    FlarefoxBookmarks.takePendingReveal(topWin);
    bmPanel.reveal(reveal);
  }
});
applyPanel(FlarefoxBookmarks.getPanel(topWin));
{
  const reveal = FlarefoxBookmarks.takePendingReveal(topWin);
  if (reveal) bmPanel.reveal(reveal);
}

// ---------------------------------------------------------------------------
// 悬停预览：停在标签上 hoverPreviewDelay 毫秒后，在侧栏右侧弹出网页缩略图（当前标签不弹）。
// 预览已显示时移到其他标签立即切换；离开侧栏、按下鼠标、滚动、拖拽、切换面板时关闭。
// ---------------------------------------------------------------------------

const preview = FlarefoxTabPreview.getPreview(topWin);
let previewTimer = 0;
let previewTabId = "";
let previewWarmUntil = 0;

function hidePreview() {
  clearTimeout(previewTimer);
  previewTimer = 0;
  if (previewTabId && preview.isOpen) previewWarmUntil = performance.now() + 400;
  previewTabId = "";
  preview.hide();
}

function showPreviewFor(el) {
  const id = el?.dataset?.tabId;
  const tab = id && ctrl?.getTabById(id);
  if (!tab || tab.selected) {
    hidePreview();
    return;
  }
  const r = el.getBoundingClientRect();
  const vp = (el.closest("#pinned-bar") ? elPinned : elViewport).getBoundingClientRect();
  previewTabId = id;
  preview.show(tab, window.mozInnerScreenX + vp.right + 6, window.mozInnerScreenY + r.top - 4);
}

function onPreviewOver(e) {
  if (!settings.hoverPreview || activeDrag || pendingDrag || panel !== "tabs") return;
  const el = e.target?.closest?.(".tab-row[data-tab-id], .pinned-item[data-tab-id]");
  if (!el) return;
  const id = el.dataset.tabId;
  if (id === previewTabId && preview.isOpen) return;
  clearTimeout(previewTimer);
  const warm = preview.isOpen || performance.now() < previewWarmUntil;
  previewTimer = setTimeout(() => {
    previewTimer = 0;
    if (!activeDrag && el.matches(":hover")) showPreviewFor(el);
  }, warm ? 30 : settings.hoverPreviewDelay || 500);
}

for (const el of [elViewport, elPinned]) {
  el.addEventListener("mouseover", onPreviewOver);
  el.addEventListener("mouseleave", hidePreview);
  el.addEventListener("pointerdown", hidePreview, true);
  el.addEventListener("scroll", hidePreview, { passive: true });
}
window.addEventListener("blur", hidePreview);
window.addEventListener("flarefox-panel-changed", hidePreview);
document.addEventListener("mouseleave", hidePreview);

// 订阅树形状态变更
const unsubscribe = ctrl
  ? ctrl.subscribe((nextSnapshot, nextSettings) => {
      snapshot = nextSnapshot;
      const panelsChanged = nextSettings?.topPanels !== settings?.topPanels;
      settings = nextSettings;
      if (panelsChanged) {
        panelRetry = 0;
        renderTopPanels();
      }
      renderAll();
      if (panel === "bookmarks") bmPanel.refreshOpenState();
    })
  : () => {};

window.addEventListener(
  "unload",
  () => {
    unsubscribe();
    unsubscribeSync();
    unsubscribeUpdater();
    unsubscribePanel();
    clearTimeout(panelRetryTimer);
    bmPanel.destroy();
    hidePreview();
    themeObserver?.disconnect();
    try {
      Services.prefs.removeObserver(FlarefoxDiscard.DISCARD_PREF, discardPrefObserver);
    } catch (_) {}
  },
  { once: true }
);
