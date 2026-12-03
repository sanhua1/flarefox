// 书签面板 UI 需要本文档的 document，必须作为普通 ES 模块导入（不能用 ChromeUtils.importESModule）
import { createBookmarksPanel } from "chrome://flarefox/content/sidebar/bookmarks-panel.mjs";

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
const { computeTreeGuides } = ChromeUtils.importESModule("chrome://flarefox/content/sidebar/tree-logic.mjs");
const FlarefoxSync = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxSync.sys.mjs");
const FlarefoxBookmarks = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxBookmarks.sys.mjs");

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
      fold: "Collapse / expand branch",
      mute: "Mute / unmute tab",
      searchPh: "Search…",
      clearSearch: "Clear search",
      dropChildBadge: "↳ Child",
      pinHint: "Drop to pin",
      statsTip: (total, loaded, discarded) =>
        `${total} tabs total · ${loaded} loaded · ${discarded} unloaded`,
    };

const FALLBACK_FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
      '<circle cx="8" cy="8" r="5.5" fill="none" stroke="#888" stroke-width="1.3"/>' +
      '<ellipse cx="8" cy="8" rx="2.5" ry="5.5" fill="none" stroke="#888" stroke-width="1.1"/>' +
      '<path d="M2.6 8h10.8" stroke="#888" stroke-width="1.1"/>' +
      "</svg>"
  );

const elApp = document.getElementById("app");
const elTopBar = document.getElementById("top-bar");
const elPanelPill = document.getElementById("panel-pill");
const elCountBadge = document.getElementById("tab-count-badge");
const elPillBookmarks = document.getElementById("panel-pill-bookmarks");
const elBmViewport = document.getElementById("bookmarks-viewport");
const elBmList = document.getElementById("bookmarks-view");
const elBmEmpty = document.getElementById("bookmarks-empty");
const elBtnFoldAll = document.getElementById("btn-fold-all");
const elBtnTopSettings = document.getElementById("btn-top-settings");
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
elBtnTopSettings.title = STR.settings;
elInlineNew.title = STR.newTab;
elSearchInput.placeholder = STR.searchPh;
elSearchClear.title = STR.clearSearch;
elBottomNew.title = STR.newTab;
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

    if (isOpaqueColor(sidebarBg)) dst.setProperty("--sb-frame-bg", sidebarBg);
    else if (isOpaqueColor(frameBg)) dst.setProperty("--sb-frame-bg", frameBg);
    else if (isOpaqueColor(chromeBg)) dst.setProperty("--sb-frame-bg", chromeBg);

    if (tabFg) dst.setProperty("--sb-fg", tabFg);
    if (tabBg) dst.setProperty("--sb-tab-bg", tabBg);
    else dst.setProperty("--sb-tab-bg", "transparent");

    if (activeBg) dst.setProperty("--sb-active-bg", activeBg);
    if (activeFg) dst.setProperty("--sb-active-fg", activeFg);
    if (hover) dst.setProperty("--sb-hover-bg", hover);
    else dst.removeProperty("--sb-hover-bg");

    if (isOpaqueColor(searchBg)) dst.setProperty("--sb-search-bg", searchBg);
    if (searchFg) dst.setProperty("--sb-search-fg", searchFg);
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
let panel = "tabs"; // "tabs" | "bookmarks"（每个窗口一份，见 FlarefoxBookmarks.setPanel）
let lastActiveId = "";

const rowById = new Map(); // tabId -> HTMLElement
const pinnedItemById = new Map(); // tabId -> HTMLElement

function createTabRowElement() {
  const row = document.createElement("div");
  row.className = "tab-row";
  row.setAttribute("role", "treeitem");
  row.dataset.dropBadge = STR.dropChildBadge;

  const twisty = document.createElement("button");
  twisty.type = "button";
  twisty.className = "twisty-btn";
  twisty.title = STR.fold;
  twisty.dataset.action = "fold";
  twisty.innerHTML =
    '<svg class="twisty-icon" viewBox="0 0 10 10" aria-hidden="true">' +
    '<path d="M2 3.2L5 6.8L8 3.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
    "</svg>";

  const favWrap = document.createElement("span");
  favWrap.className = "fav-wrap";
  const favImg = document.createElement("img");
  favImg.className = "fav-img";
  favImg.alt = "";
  favImg.draggable = false;
  favImg.decoding = "async";
  favImg.addEventListener("error", () => {
    if (favImg.src !== FALLBACK_FAVICON) favImg.src = FALLBACK_FAVICON;
  });
  const spinner = document.createElement("span");
  spinner.className = "fav-spinner";
  favWrap.append(favImg, spinner);

  const title = document.createElement("span");
  title.className = "tab-title";

  const badge = document.createElement("span");
  badge.className = "branch-badge";

  const audioBtn = document.createElement("button");
  audioBtn.type = "button";
  audioBtn.className = "audio-btn";
  audioBtn.title = STR.mute;
  audioBtn.dataset.action = "mute";
  audioBtn.innerHTML =
    '<svg class="icon-sm" viewBox="0 0 16 16" aria-hidden="true">' +
    '<path d="M3 6.2h2.4L8.6 3.5v9L5.4 9.8H3z" fill="currentColor"/>' +
    '<path class="audio-wave" d="M10.8 5.6a3.4 3.4 0 0 1 0 4.8M12.5 3.9a5.8 5.8 0 0 1 0 8.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" fill="none"/>' +
    '<path class="audio-mute" d="M10.8 6l3.4 4M14.2 6l-3.4 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none"/>' +
    "</svg>";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "close-btn";
  closeBtn.title = STR.close;
  closeBtn.dataset.action = "close";
  closeBtn.innerHTML =
    '<svg class="icon-sm" viewBox="0 0 16 16" aria-hidden="true">' +
    '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>' +
    "</svg>";

  // 树形连接线容器（每条线是独立的 1px 边框元素：对齐整数设备像素，粗细一致）
  const guides = document.createElement("span");
  guides.className = "tree-guides";
  guides.setAttribute("aria-hidden", "true");

  row.append(guides, twisty, favWrap, title, badge, audioBtn, closeBtn);
  row._refs = { favImg, title, badge, audioBtn, guides };
  row._guides = "";
  return row;
}

function resolveFavicon(node) {
  if (node.icon) return node.icon;
  if (node.url && /^https?:/.test(node.url)) {
    return `page-icon:${node.url}`;
  }
  return FALLBACK_FAVICON;
}

/** 按连接线描述串重建该行的线条元素（描述串不变时零 DOM 操作）。 */
function renderGuides(row, spec) {
  if (row._guides === spec) return;
  row._guides = spec;
  const box = row._refs.guides;
  const frag = document.createDocumentFragment();
  for (let k = 0; k < spec.length; k++) {
    const c = spec[k];
    if (c === " ") continue;
    const add = (cls) => {
      const el = document.createElement("span");
      el.className = `tg ${cls}`;
      el.style.setProperty("--k", String(k));
      frag.append(el);
    };
    if (c === "|") add("tg-v");
    else if (c === "T") {
      add("tg-v");
      add("tg-h");
    } else if (c === "L") add("tg-l");
  }
  box.replaceChildren(frag);
}

function updateTabRow(row, node, isSearching, guide = "") {
  const { favImg, title, badge, audioBtn } = row._refs;
  renderGuides(row, guide);
  const depth = isSearching ? 0 : node.renderDepth;

  row.dataset.tabId = node.id;
  if (row._depth !== depth) {
    row._depth = depth;
    row.style.setProperty("--depth", String(depth));
  }
  row.setAttribute("aria-level", String(node.depth + 1));
  row.setAttribute("aria-selected", node.active ? "true" : "false");

  const nextClass =
    "tab-row" +
    (node.active ? " is-active" : "") +
    (node.busy ? " is-busy" : "") +
    (node.discarded ? " is-discarded" : "") +
    (!isSearching && node.folded ? " is-folded" : "") +
    (!isSearching && node.hasChildren ? " has-children" : "") +
    (depth > 0 ? " has-depth" : "") +
    (node.soundPlaying ? " is-audible" : "") +
    (node.muted ? " is-muted" : "") +
    (dragSourceIds.has(node.id) ? " is-drag-source" : "") +
    (dragCls.has(node.id) ? ` ${dragCls.get(node.id)}` : "");

  if (row.className !== nextClass) row.className = nextClass;

  const favSrc = resolveFavicon(node);
  if (favImg.dataset.src !== favSrc) {
    favImg.dataset.src = favSrc;
    favImg.src = favSrc;
  }

  const markPrefix =
    node.discarded && discardSettings.showMark && discardSettings.mark
      ? `${discardSettings.mark} `
      : "";
  const displayTitle = markPrefix + (node.title || node.url || STR.newTab);
  if (title.textContent !== displayTitle) {
    title.textContent = displayTitle;
  }

  const tooltip = node.url && node.url !== node.title ? `${node.title}\n${node.url}` : node.title;
  if (row.title !== tooltip) row.title = tooltip;

  if (!isSearching && node.folded && node.branchCount > 0) {
    const countText = String(node.branchCount);
    if (badge.textContent !== countText) badge.textContent = countText;
  }

  const wave = audioBtn.querySelector(".audio-wave");
  const mute = audioBtn.querySelector(".audio-mute");
  if (wave && mute) {
    wave.style.display = node.muted ? "none" : "";
    mute.style.display = node.muted ? "" : "none";
  }
}

function applySettingsToRoot() {
  elApp.dataset.density = settings.density || "compact";
  elApp.dataset.fontSize = settings.fontSize || "m";
  elApp.dataset.closeBtn = settings.showCloseBtn || "hover";
  elApp.dataset.treeLines = settings.showTreeLines ? "true" : "false";
  const st = elApp.style;
  const px = (v, d) => `${Number.isFinite(v) ? v : d}px`;
  st.setProperty("--sb-indent", px(settings.indentPx, 14));
  st.setProperty("--sb-font-size", px(settings.fontSizePx, 13));
  st.setProperty("--sb-row-height", px(settings.rowHeight, 28));
  st.setProperty("--sb-row-gap", px(settings.rowGap, 1));
  st.setProperty("--sb-radius", px(settings.rowRadius, 5));
  st.setProperty("--sb-row-pad-x", px(settings.rowPadX, 6));
  st.setProperty("--sb-icon-size", px(settings.iconSize, 16));
  st.setProperty("--sb-icon-gap", px(settings.iconGap, 6));
  st.setProperty("--sb-list-pad-x", px(settings.listPadX, 4));
  st.setProperty("--sb-pinned-size", px(settings.pinnedSize, 30));
  st.setProperty("--sb-title-weight", settings.titleWeight || "400");
  st.setProperty(
    "--sb-tree-line",
    `color-mix(in srgb, ${settings.treeLineColor || "var(--sb-fg)"} ${settings.treeLineOpacity ?? 28}%, transparent)`
  );
  elApp.dataset.activeBold = settings.activeBold ? "true" : "false";
  elApp.dataset.titleFade = settings.titleFade === false ? "false" : "true";
  elApp.dataset.treeElbow = settings.treeLineElbow === false ? "false" : "true";
  elApp.dataset.newTabPos = settings.newTabBtnPos === "bottom" ? "bottom" : "inline";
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
      item = document.createElement("div");
      item.className = "pinned-item";
      const img = document.createElement("img");
      img.className = "fav-img";
      img.alt = "";
      img.draggable = false;
      img.addEventListener("error", () => {
        if (img.src !== FALLBACK_FAVICON) img.src = FALLBACK_FAVICON;
      });
      const dot = document.createElement("span");
      dot.className = "pinned-audio-dot";
      item.append(img, dot);
      elPinned.append(item);
    }
    item.dataset.tabId = node.id;
    pinnedItemById.set(node.id, item);
    item.title = node.url && node.url !== node.title ? `${node.title}\n${node.url}` : node.title;
    item.className =
      "pinned-item" +
      (node.active ? " is-active" : "") +
      (node.discarded ? " is-discarded" : "") +
      (node.muted ? " is-muted" : "") +
      (dragSourceIds.has(node.id) ? " is-drag-source" : "") +
      (dragCls.has(node.id) ? ` ${dragCls.get(node.id)}` : "");

    const img = item.firstElementChild;
    const favSrc = resolveFavicon(node);
    if (img.dataset.src !== favSrc) {
      img.dataset.src = favSrc;
      img.src = favSrc;
    }
    const dot = item.lastElementChild;
    dot.hidden = !(node.soundPlaying || node.muted);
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
    else if (act === "mute") ctrl.toggleMute(tabId);
    return;
  }
  ctrl.activateTab(tabId);
});

elViewport.addEventListener("auxclick", (e) => {
  if (!ctrl || e.button !== 1) return;
  const tabId = findTabIdFromEvent(e);
  if (tabId && settings.middleClickClose) {
    e.preventDefault();
    ctrl.closeTab(tabId);
  } else if (!tabId) {
    e.preventDefault();
    ctrl.createNewTab();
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
    ctrl.createNewTab();
  }
});

elViewport.addEventListener("contextmenu", (e) => {
  if (!ctrl) return;
  const tabId = findTabIdFromEvent(e);
  if (!tabId) return;
  e.preventDefault();
  ctrl.openNativeContextMenu(tabId, e.screenX, e.screenY);
});

elPinned.addEventListener("click", (e) => {
  if (!ctrl || e.button !== 0) return;
  const tabId = findTabIdFromEvent(e);
  if (tabId) ctrl.activateTab(tabId);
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
  ctrl.openNativeContextMenu(tabId, e.screenX, e.screenY);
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
    ok = Boolean(ctrl.canDropNormal(activeDrag.tabId, targetId, zone));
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
    if (!inRect(pill.getBoundingClientRect(), x, y)) continue;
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

  const subtreeIds = isPinned ? [tabId] : ctrl.getSubtreeIds(tabId);
  const srcRect = sourceEl.getBoundingClientRect();
  const ghostW = Math.max(120, Math.min(window.innerWidth - 16, Math.round(elViewport.clientWidth - 10)));

  elGhostFav.src = resolveFavicon(node);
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
  if (e.key === "Escape" && (activeDrag || pendingDrag)) {
    e.preventDefault();
    finishDrag(false);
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
elBtnTopSettings.addEventListener("click", openSettings);
elInlineNew.addEventListener("click", () => ctrl?.createNewTab());
elBottomNew.addEventListener("click", () => ctrl?.createNewTab());
elBottomNew.addEventListener("auxclick", (e) => e.button === 1 && ctrl?.createNewTab());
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

function applyPanel(next) {
  const changed = next !== panel;
  panel = next === "bookmarks" ? "bookmarks" : "tabs";
  elApp.dataset.panel = panel;
  elPanelPill.classList.toggle("is-selected", panel === "tabs");
  elPillBookmarks.classList.toggle("is-selected", panel === "bookmarks");
  elPanelPill.setAttribute("aria-selected", panel === "tabs" ? "true" : "false");
  elPillBookmarks.setAttribute("aria-selected", panel === "bookmarks" ? "true" : "false");
  elBtnFoldAll.title = panel === "bookmarks" ? STR.foldAllBm : STR.foldAll;
  elSearchInput.placeholder = panel === "bookmarks" ? STR.bmSearchPh : STR.searchPh;
  bmPanel.setActive(panel === "bookmarks");
  if (!changed) return;
  // 每个面板各自保留搜索词
  const q = panel === "bookmarks" ? bmQuery : searchQuery;
  elSearchBox.dataset.empty = q ? "false" : "true";
  elSearchClear.hidden = !q;
  elSearchInput.value = q;
  if (panel === "tabs") requestAnimationFrame(() => scrollToActive(true));
}

for (const pill of [elPanelPill, elPillBookmarks]) {
  pill.addEventListener("click", () => FlarefoxBookmarks.setPanel(topWin, pill.dataset.panel));
}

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

// 订阅树形状态变更
const unsubscribe = ctrl
  ? ctrl.subscribe((nextSnapshot, nextSettings) => {
      snapshot = nextSnapshot;
      settings = nextSettings;
      renderAll();
      if (panel === "bookmarks") bmPanel.refreshOpenState();
    })
  : () => {};

window.addEventListener(
  "unload",
  () => {
    unsubscribe();
    unsubscribeSync();
    unsubscribePanel();
    bmPanel.destroy();
    themeObserver?.disconnect();
    try {
      Services.prefs.removeObserver(FlarefoxDiscard.DISCARD_PREF, discardPrefObserver);
    } catch (_) {}
  },
  { once: true }
);
