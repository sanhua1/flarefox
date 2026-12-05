/* The real Flarefox sidebar, driven by the website scenes.
 *
 * Same sources as the browser: the shell is ../ffx/sidebar/sidebar.html, the look is sidebar.css, rows come from
 * tab-row.mjs, the tree from tree-logic.mjs, the top-bar buttons from panel-bar.mjs (all copied verbatim from
 * browser/…/settings/sidebar by tools/build-site.mjs). Only the data is demo data, exactly like the settings page
 * preview (preview.mjs, whose helpers are mirrored here).
 *
 * window.flarefoxDemo.render(state) draws one frame; rect(spec) returns geometry for the parent's scripted cursor.
 */
import { buildTreeModel, computeTreeGuides } from "../ffx/sidebar/tree-logic.mjs";
import {
  createTabRowElement,
  updateTabRow,
  createPinnedItem,
  updatePinnedItem,
  applyTabsSettingsToRoot,
  localizeNewTabButtons,
} from "../ffx/sidebar/tab-row.mjs";
import { renderPanelPills, markSelectedPill } from "../ffx/sidebar/panel-bar.mjs";
import { visibleTopPanels } from "../ffx/sidebar/panel-logic.mjs";

const FF = "../ffx/firefox/";

const STRINGS = {
  zh: {
    tabs: "标签页", bookmarks: "书签", passwords: "密码", syncedtabs: "同步的标签页", history: "历史记录",
    foldAll: "折叠 / 展开全部层级", settings: "Flarefox 设置", newTab: "新标签页",
    newTabChild: "新建子标签页（放在当前标签之下）", newTabRoot: "在末尾新建顶级标签页",
    searchPh: "搜索…", clearSearch: "清除搜索", sync: "同步", recentlyClosed: "最近关闭的标签页",
    close: "关闭标签页", closeTree: "关闭此标签页及全部子标签页", fold: "折叠 / 展开子标签", mute: "静音 / 取消静音",
    dropChildBadge: "↳ 子级", pinHint: "拖到此处固定",
  },
  en: {
    tabs: "Tabs", bookmarks: "Bookmarks", passwords: "Passwords", syncedtabs: "Synced Tabs", history: "History",
    foldAll: "Collapse / expand all branches", settings: "Flarefox Settings", newTab: "New Tab",
    newTabChild: "New child tab (under the current tab)", newTabRoot: "New top-level tab at the end",
    searchPh: "Search…", clearSearch: "Clear search", sync: "Sync", recentlyClosed: "Recently closed tabs",
    close: "Close tab", closeTree: "Close this tab and all its child tabs", fold: "Collapse / expand branch", mute: "Mute / unmute tab",
    dropChildBadge: "↳ Child", pinHint: "Drop to pin",
  },
};

/** Default layout of a fresh install (FlarefoxTabs TABS_DEFAULTS). */
const TABS_SETTINGS = {
  density: "compact", fontSize: "m", showCloseBtn: "hover", showCloseTreeBtn: true, showTreeLines: true,
  indentPx: 14, maxDepth: 12, fontSizePx: 13, titleWeight: "400", activeBold: false, rowHeight: 28, rowGap: 1,
  rowRadius: 5, rowPadX: 6, iconSize: 16, iconGap: 6, listPadX: 4, pinnedSize: 30, titleFade: true,
  treeLineColor: "", treeLineOpacity: 28, treeLineElbow: true, newTabBtnPos: "bottom", newTabBtnMode: "both",
  topPanels: "tabs,bookmarks,passwords,syncedtabs,history",
};

/** Colours of the author's Flarefox (dark window, rose accent), as the real sidebar receives them.
 *  The window replaces them through setColors() (dark / light, see demo-theme.mjs). */
const COLORS = {
  "--sb-frame-bg": "rgb(26, 26, 26)",
  "--sb-fg": "rgb(249, 249, 250)",
  "--sb-tab-bg": "rgb(26, 26, 26)",
  "--sb-active-bg": "rgb(231, 61, 99)",
  "--sb-active-fg": "rgb(255, 255, 255)",
  "--sb-hover-bg": "rgb(40, 40, 40)",
  "--sb-search-bg": "rgba(231, 61, 99, 0.56)",
  "--sb-search-fg": "rgb(249, 249, 250)",
};

/** Site icons drawn locally (same helper as preview.mjs) so the demo never loads anything from the network. */
function siteIcon(text, bg, fg = "#fff", round = false) {
  const size = text.length > 1 ? 7.5 : 10.5;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
    (round ? `<circle cx="8" cy="8" r="8" fill="${bg}"/>` : `<rect width="16" height="16" rx="3.5" fill="${bg}"/>`) +
    `<text x="8" y="8" dy=".36em" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${size}" fill="${fg}">${text}</text>` +
    "</svg>";
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
export const SITE_ICONS = {
  github: siteIcon("G", "#f0f6fc", "#1f2328", true),
  mdn: siteIcon("M", "#83d0f2", "#0b1b2b"),
  wikipedia: siteIcon("W", "#f8f9fa", "#202122", true),
  youtube: siteIcon("▶", "#ff0033"),
  ytmusic: siteIcon("▶", "#ff0033", "#fff", true),
  gmail: siteIcon("M", "#ea4335"),
  calendar: siteIcon("31", "#1a73e8"),
  notion: siteIcon("N", "#ffffff", "#111"),
  stackoverflow: siteIcon("S", "#f48024"),
  hn: siteIcon("Y", "#ff6600"),
  reddit: siteIcon("R", "#ff4500", "#fff", true),
  rust: siteIcon("R", "#ce422b"),
  bilibili: siteIcon("B", "#00aeec"),
  zhihu: siteIcon("知", "#1772f6"),
  mozilla: siteIcon("F", "#ff7139"),
  spotify: siteIcon("S", "#1db954", "#000", true),
  maps: siteIcon("M", "#34a853"),
  news: siteIcon("N", "#222", "#fff"),
  shop: siteIcon("S", "#7c5cff"),
  docs: siteIcon("D", "#4285f4"),
  figma: siteIcon("F", "#a259ff"),
};

let lang = "zh";
let str = STRINGS.zh;
let elApp = null;
const $ = (id) => document.getElementById(id);
const rowById = new Map();
let modelKey = "";
let model = { pinned: [], normal: [], visible: [], byId: new Map() };
let lastDrag = null;
let dropLine = null;

/** Copy every :hover rule of sidebar.css to .pv-hover (as preview.mjs does) so a row / button can be shown hovered. */
function cloneHoverRules() {
  for (const sheet of Array.from(document.styleSheets)) {
    if (!/sidebar\.css$/.test(sheet.href || "")) continue;
    let rules;
    try { rules = Array.from(sheet.cssRules); } catch { continue; }
    for (const rule of rules) {
      if (!(rule instanceof CSSStyleRule) || !rule.selectorText.includes(":hover")) continue;
      const selector = rule.selectorText
        .split(",")
        .filter((part) => /\.tab-row|\.pinned-item|-btn|\.panel-pill/.test(part))
        .map((part) => part.replaceAll(":hover", ".pv-hover"))
        .join(",");
      if (!selector) continue;
      try { sheet.insertRule(`${selector} { ${rule.style.cssText} }`, sheet.cssRules.length); } catch {}
    }
  }
}

async function loadShell() {
  const res = await fetch("../ffx/sidebar/sidebar.html");
  const parsed = new DOMParser().parseFromString(await res.text(), "text/html");
  const app = parsed.getElementById("app");
  app.querySelectorAll("script").forEach((n) => n.remove());
  // Firefox icons in the shell point at ../firefox/… relative to ffx/sidebar/: rebase for this page
  for (const img of app.querySelectorAll("img[src]")) img.setAttribute("src", new URL(img.getAttribute("src"), res.url).href);
  document.body.append(document.importNode(app, true));
  elApp = $("app");
  elApp.dataset.panel = "tabs";
  for (const [k, v] of Object.entries(COLORS)) document.documentElement.style.setProperty(k, v);
  dropLine = document.createElement("div");
  dropLine.className = "drop-line";
  $("tabs-viewport").append(dropLine);
}

/** Dark / light: the --sb-* values the real sidebar copies from the window (sidebar.mjs syncThemeFromTopWindow). */
function setColors(vars, scheme = "dark") {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.theme = scheme;
}

function localize() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  $("panel-pill").title = str.tabs;
  $("panel-pill-bookmarks").title = str.bookmarks;
  $("btn-fold-all").title = str.foldAll;
  localizeNewTabButtons(document, str);
  $("search-input").placeholder = str.searchPh;
  $("top-bar").dataset.pinHint = str.pinHint;
  rowById.forEach((row) => row.remove());
  rowById.clear();
}

function renderPanels() {
  const defs = new Map([
    ["tabs", { label: str.tabs }],
    ["bookmarks", { label: str.bookmarks }],
    ["passwords", { label: str.passwords, icon: new URL(FF + "login.svg", location.href).href }],
    ["syncedtabs", { label: str.syncedtabs, icon: new URL(FF + "synced-tabs.svg", location.href).href }],
    ["history", { label: str.history, icon: new URL(FF + "history.svg", location.href).href }],
  ]);
  renderPanelPills($("panel-switch"), visibleTopPanels(TABS_SETTINGS.topPanels, defs.keys()), defs);
  markSelectedPill($("panel-switch"), "tabs");
}

function rebuild(tabs) {
  const key = lang + JSON.stringify(tabs);
  if (key === modelKey) return;
  modelKey = key;
  const raw = tabs.map((t) => ({
    ...t,
    title: lang === "zh" ? t.zh : t.en,
    icon: t.icon ? SITE_ICONS[t.icon] || t.icon : SITE_ICONS.mozilla,
  }));
  model = buildTreeModel(raw, { maxDepth: TABS_SETTINGS.maxDepth });
}

function rowTops() {
  const m = new Map();
  for (const [id, row] of rowById) if (row.isConnected) m.set(id, row.getBoundingClientRect().top);
  return m;
}

/** FLIP after a drop, like sidebar.mjs runFlip (rows slide from where they were into their new places). */
let onSettle = null;
function runFlip(before) {
  const anims = [];
  for (const row of $("tabs-list").children) {
    const old = before.get(row.dataset.tabId);
    if (old === undefined) continue;
    const delta = old - row.getBoundingClientRect().top;
    if (Math.abs(delta) < 1) continue;
    anims.push(row.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], {
      duration: Math.round(Math.min(230, 130 + Math.abs(delta) * 0.2)),
      easing: "cubic-bezier(0.2, 0.9, 0.3, 1)",
    }));
  }
  // geometry read during the landing animation is off: tell the window to draw again once rows have settled
  if (anims.length) Promise.all(anims.map((a) => a.finished)).then(() => onSettle?.(), () => {});
}

/**
 * state: {
 *   lang, tabs: [{ id, parentId, zh, en, icon, url, pinned, active, folded, discarded, soundPlaying, muted, busy }],
 *   hover: "row:<id>" | "twisty:<id>" | "close:<id>" | "closeTree:<id>" | "pinned:<id>" | null,
 *   drag: { ids: [...], x, y, line: { beforeId | afterId, depth }, shift: { <id>: "shift-up" | "shift-down" | "drop-inside" } } | null,
 *   opacity: 0..1, hideRows: [ids] (rows kept in layout but invisible — hero scene)
 * }
 */
function render(state = {}) {
  if (!elApp) return;
  if (state.lang && state.lang !== lang) {
    lang = state.lang;
    str = STRINGS[lang] || STRINGS.en;
    localize();
    modelKey = "";
  }
  const flipFrom = lastDrag && !state.drag ? rowTops() : null;
  if (flipFrom && lastDrag) {
    // dragged rows "drop" from the ghost card, like captureFlip()
    const step = TABS_SETTINGS.rowHeight + TABS_SETTINGS.rowGap;
    lastDrag.ids.forEach((id, i) => flipFrom.set(id, lastDrag.y + i * step));
  }
  rebuild(state.tabs || []);
  applyTabsSettingsToRoot(elApp, TABS_SETTINGS);
  renderPanels();
  $("bottom-new-tab").hidden = elApp.dataset.newTabPos !== "bottom";
  $("inline-new-tab").hidden = elApp.dataset.newTabPos === "bottom";

  const hover = state.hover || "";
  const [hoverKind, hoverId] = hover.split(":");
  const drag = state.drag || null;
  const dragIds = new Set(drag?.ids || []);
  const hidden = new Set(state.hideRows || []);

  // pinned
  const elPinned = $("pinned-bar");
  elPinned.hidden = model.pinned.length === 0;
  while (elPinned.children.length > model.pinned.length) elPinned.lastElementChild.remove();
  model.pinned.forEach((node, i) => {
    let item = elPinned.children[i];
    if (!item) { item = createPinnedItem(document); elPinned.append(item); }
    updatePinnedItem(item, node, hoverKind === "pinned" && hoverId === node.id ? "pv-hover" : "");
    item.style.visibility = hidden.has(node.id) ? "hidden" : "";
  });

  // tree rows
  const list = model.visible;
  const guides = computeTreeGuides(list.map((n) => n.renderDepth || 0));
  const elList = $("tabs-list");
  const keep = new Set();
  list.forEach((node, i) => {
    keep.add(node.id);
    let row = rowById.get(node.id);
    if (!row) { row = createTabRowElement(document, str); rowById.set(node.id, row); }
    const extra = [];
    if (hoverId === node.id && hoverKind) extra.push("pv-hover");
    if (dragIds.has(node.id)) extra.push("is-drag-source");
    if (drag?.shift?.[node.id]) extra.push(drag.shift[node.id]);
    updateTabRow(row, node, { guide: guides[i], extraClass: extra.join(" "), newTabLabel: str.newTab });
    for (const [kind, sel] of [["twisty", ".twisty-btn"], ["close", ".close-btn"], ["closeTree", ".close-tree-btn"]]) {
      row.querySelector(sel)?.classList.toggle("pv-hover", hoverId === node.id && hoverKind === kind);
    }
    row.style.visibility = hidden.has(node.id) ? "hidden" : "";
    if (elList.children[i] !== row) elList.insertBefore(row, elList.children[i] || null);
  });
  for (const [id, row] of rowById) if (!keep.has(id)) { row.remove(); rowById.delete(id); }

  const all = model.pinned.length + model.normal.length;
  $("tab-count-badge").textContent = String(all);

  // drag visuals: grabbing state, ghost card, drop line (same classes / elements as sidebar.mjs)
  elApp.classList.toggle("is-dragging-active", !!drag);
  const ghost = $("drag-ghost");
  if (drag) {
    const src = model.byId.get(drag.ids[0]);
    $("drag-ghost-fav").src = src?.icon || "";
    $("drag-ghost-title").textContent = src?.title || "";
    const badge = $("drag-ghost-badge");
    badge.hidden = drag.ids.length < 2;
    badge.textContent = `+${drag.ids.length - 1}`;
    ghost.style.width = `${Math.round($("tabs-viewport").clientWidth - 10)}px`;
    ghost.style.transform = `translate3d(${drag.x}px, ${drag.y}px, 0)`;
    ghost.hidden = false;
    const line = drag.line;
    const ref = line && rowById.get(line.beforeId || line.afterId);
    if (ref) {
      const y = line.beforeId ? ref.offsetTop - 1 : ref.offsetTop + ref.offsetHeight;
      const left = TABS_SETTINGS.listPadX + TABS_SETTINGS.rowPadX + Math.max(0, line.depth || 0) * TABS_SETTINGS.indentPx;
      dropLine.style.width = `${Math.max(28, $("tabs-viewport").clientWidth - left - 6)}px`;
      dropLine.style.transform = `translate3d(${left}px, ${Math.round(y - 1)}px, 0)`;
      dropLine.classList.add("is-shown");
    } else dropLine.classList.remove("is-shown");
  } else {
    ghost.hidden = true;
    dropLine.classList.remove("is-shown");
  }
  if (flipFrom) runFlip(flipFrom);
  lastDrag = drag ? { ids: drag.ids, y: drag.y } : null;

  elApp.style.opacity = state.opacity ?? 1;
}

/** Geometry for the parent's cursor: "row:<id>", "twisty:<id>", "close:<id>", "closeTree:<id>", "fav:<id>". */
function rect(spec) {
  const [kind, id] = String(spec).split(":");
  const row = rowById.get(id) || document.querySelector(`.pinned-item[data-tab-id="${id}"]`);
  if (!row) return null;
  const el =
    kind === "twisty" ? row.querySelector(".twisty-btn") :
    kind === "close" ? row.querySelector(".close-btn") :
    kind === "closeTree" ? row.querySelector(".close-tree-btn") :
    kind === "fav" ? row.querySelector(".fav-wrap") :
    kind === "title" ? row.querySelector(".tab-title") : row;
  const r = (el && el.getBoundingClientRect().width ? el : row).getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

function rowRects() {
  const out = {};
  for (const [id, row] of rowById) {
    const r = row.getBoundingClientRect();
    out[id] = { x: r.left, y: r.top, w: r.width, h: r.height };
  }
  return out;
}

async function init() {
  await loadShell();
  cloneHoverRules();
  localize();
  window.flarefoxDemo = { render, rect, rowRects, setColors, icons: SITE_ICONS, set onSettle(fn) { onSettle = fn; } };
  window.dispatchEvent(new Event("flarefox-demo-ready"));
  try { window.parent?.postMessage?.({ flarefoxDemoReady: "sidebar" }, "*"); } catch {}
}

init().catch((e) => {
  document.body.textContent = `Demo failed: ${e?.message || e}`;
});
