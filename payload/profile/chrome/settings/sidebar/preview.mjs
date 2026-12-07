/* Flarefox: live sidebar preview for the settings page (Appearance tab).
 *
 * 一模一样的来源：
 * - 结构：直接读取 sidebar.html 的 #app 节点（顶栏、固定栏、列表、搜索框、底栏与真实侧栏同一份标记）
 * - 样式：sidebar.css 原样加载；把其中所有 :hover 规则复制一份到 .pv-hover，用于“常驻悬停”演示
 * - 行：tab-row.mjs 与真实侧栏共用；树形：tree-logic.mjs 同一套算法
 * 数据换成一组“饱和式”的模拟标签，覆盖所有视觉状态；预览可交互（切换、折叠、静音、关闭、搜索、新建）。
 * 设置页（同源 chrome://flarefox）通过 window.flarefoxPreview.update(state) 推送草稿。
 */

import { buildTreeModel, computeTreeGuides } from "chrome://flarefox/content/sidebar/tree-logic.mjs";
import {
  createTabRowElement,
  updateTabRow,
  createPinnedItem,
  updatePinnedItem,
  applyTabsSettingsToRoot,
  localizeNewTabButtons,
} from "chrome://flarefox/content/sidebar/tab-row.mjs";
import { renderPanelPills, markSelectedPill } from "chrome://flarefox/content/sidebar/panel-bar.mjs";
import { visibleTopPanels } from "chrome://flarefox/content/sidebar/panel-logic.mjs";
import { isDarkBackground } from "chrome://flarefox/content/sidebar/favicon-tone.mjs";

const STRINGS = {
  zh: {
    tabs: "标签页",
    bookmarks: "书签",
    foldAll: "折叠 / 展开全部层级",
    settings: "Flarefox 设置",
    newTab: "新标签页",
    newTabChild: "新建子标签页（放在当前标签之下）",
    newTabRoot: "在末尾新建顶级标签页",
    searchPh: "搜索…",
    clearSearch: "清除搜索",
    sync: "同步",
    recentlyClosed: "最近关闭的标签页",
    history: "历史记录",
    close: "关闭标签页",
    closeTree: "关闭此标签页及全部子标签页",
    fold: "折叠 / 展开子标签",
    mute: "静音 / 取消静音",
    dropChildBadge: "↳ 子级",
    statsTip: (total, loaded, discarded) => `共 ${total} 个标签 · ${loaded} 个已加载 · ${discarded} 个已休眠`,
  },
  en: {
    tabs: "Tabs",
    bookmarks: "Bookmarks",
    foldAll: "Collapse / expand all branches",
    settings: "Flarefox Settings",
    newTab: "New Tab",
    newTabChild: "New child tab (under the current tab)",
    newTabRoot: "New top-level tab at the end",
    searchPh: "Search…",
    clearSearch: "Clear search",
    sync: "Sync",
    recentlyClosed: "Recently closed tabs",
    history: "History",
    close: "Close tab",
    closeTree: "Close this tab and all its child tabs",
    fold: "Collapse / expand branch",
    mute: "Mute / unmute tab",
    dropChildBadge: "↳ Child",
    statsTip: (total, loaded, discarded) => `${total} tabs total · ${loaded} loaded · ${discarded} unloaded`,
  },
};

/** 预览用的站点图标（自绘，保证在任何电脑、无浏览记录时都一致显示）。 */
function siteIcon(text, bg, fg = "#fff", round = false) {
  const size = text.length > 1 ? 7.5 : 10.5;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
    (round
      ? `<circle cx="8" cy="8" r="8" fill="${bg}"/>`
      : `<rect width="16" height="16" rx="3.5" fill="${bg}"/>`) +
    `<text x="8" y="8" dy=".36em" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${size}" fill="${fg}">${text}</text>` +
    "</svg>";
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

const SITE_ICONS = [
  ["mail.google.com", siteIcon("M", "#ea4335")],
  ["calendar.google.com", siteIcon("31", "#1a73e8")],
  ["music.youtube.com", siteIcon("▶", "#ff0033", "#fff", true)],
  ["youtube.com", siteIcon("▶", "#ff0033")],
  ["github.com", siteIcon("G", "#f0f6fc", "#1f2328", true)],
  ["spotify.com", siteIcon("S", "#1db954", "#000", true)],
  ["notion.so", siteIcon("N", "#ffffff", "#111")],
  ["developer.mozilla.org", siteIcon("M", "#83d0f2", "#0b1b2b")],
  ["wikipedia.org", siteIcon("W", "#f8f9fa", "#202122", true)],
  ["bilibili.com", siteIcon("B", "#00aeec")],
  ["stackoverflow.com", siteIcon("S", "#f48024")],
  ["zhihu.com", siteIcon("知", "#1772f6")],
  ["ycombinator.com", siteIcon("Y", "#ff6600")],
  ["mozilla.org", siteIcon("F", "#ff7139")],
  ["rust-lang.org", siteIcon("R", "#ce422b")],
  ["reddit.com", siteIcon("R", "#ff4500", "#fff", true)],
  ["example.com", siteIcon("E", "#7c5cff")],
];

function iconFor(url) {
  if (!url) return "";
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch (_) {
      return "";
    }
  })();
  return SITE_ICONS.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] || "";
}

/** 模拟标签：[id, parentId, zh 标题, en 标题, url, 状态...]；覆盖侧栏所有视觉状态。 */
function buildDemoTabs() {
  const T = (id, parentId, zh, en, url, flags = {}) => ({ id, parentId, zh, en, url, ...flags });
  return [
    T("p1", "", "Gmail - 收件箱 (3)", "Inbox (3) - Gmail", "https://mail.google.com/", { pinned: true }),
    T("p2", "", "GitHub", "GitHub", "https://github.com/", { pinned: true }),
    T("p3", "", "YouTube Music", "YouTube Music", "https://music.youtube.com/", { pinned: true, soundPlaying: true }),
    T("p4", "", "日历", "Calendar", "https://calendar.google.com/", { pinned: true, discarded: true }),
    T("p5", "", "Spotify", "Spotify", "https://open.spotify.com/", { pinned: true, muted: true }),
    T("p6", "", "Notion", "Notion", "https://www.notion.so/", { pinned: true }),

    T("t1", "", "sanhua1/flarefox：为 Firefox 打造的树形侧栏", "sanhua1/flarefox: tree tabs for Firefox", "https://github.com/sanhua1/flarefox"),
    T("t2", "t1", "Issues · sanhua1/flarefox", "Issues · sanhua1/flarefox", "https://github.com/sanhua1/flarefox/issues"),
    T("t3", "t2", "#42 拖到折叠的分组上时自动展开", "#42 Auto-expand folded branch on drag hover", "https://github.com/sanhua1/flarefox/issues/42", { busy: true }),
    T("t4", "t2", "#41 休眠的标签在侧栏中变暗", "#41 Dim unloaded tabs in the sidebar", "https://github.com/sanhua1/flarefox/issues/41", { discarded: true }),
    T("t5", "t1", "Pull requests · sanhua1/flarefox", "Pull requests · sanhua1/flarefox", "https://github.com/sanhua1/flarefox/pulls", { multiselected: true }),
    T("t6", "t1", "Actions · 构建 #318 通过", "Actions · Build #318 passed", "https://github.com/sanhua1/flarefox/actions", { multiselected: true }),

    T("t7", "", "MDN Web Docs", "MDN Web Docs", "https://developer.mozilla.org/"),
    T("t8", "t7", "color-mix() - CSS | MDN", "color-mix() - CSS | MDN", "https://developer.mozilla.org/docs/Web/CSS/color_value/color-mix", { active: true }),
    T("t9", "t7", "content-visibility - CSS | MDN", "content-visibility - CSS | MDN", "https://developer.mozilla.org/docs/Web/CSS/content-visibility", { pvHover: true }),
    T("t10", "t9", "CSS 嵌套 - 第二层", "CSS nesting - level 2", "https://developer.mozilla.org/docs/Web/CSS/CSS_nesting"),
    T("t11", "t10", "选择器 - 第三层", "Selectors - level 3", "https://developer.mozilla.org/docs/Web/CSS/CSS_selectors"),
    T("t12", "t11", "伪类 :has() - 第四层", ":has() - level 4", "https://developer.mozilla.org/docs/Web/CSS/:has"),

    T("t13", "", "维基百科 — Firefox（已折叠）", "Wikipedia — Firefox (collapsed)", "https://zh.wikipedia.org/wiki/Firefox", { folded: true }),
    T("t14", "t13", "Gecko", "Gecko", "https://zh.wikipedia.org/wiki/Gecko"),
    T("t15", "t13", "SpiderMonkey", "SpiderMonkey", "https://zh.wikipedia.org/wiki/SpiderMonkey"),
    T("t16", "t15", "JavaScript", "JavaScript", "https://zh.wikipedia.org/wiki/JavaScript"),
    T("t17", "t13", "Mozilla 基金会", "Mozilla Foundation", "https://zh.wikipedia.org/wiki/Mozilla"),

    T("t18", "", "Lo-fi beats to relax/study to — YouTube", "Lo-fi beats to relax/study to — YouTube", "https://www.youtube.com/watch?v=jfKfPfyJRdk", { soundPlaying: true }),
    T("t19", "", "播客：前端早早聊 · 第 128 期（已静音）", "Podcast: Syntax · Episode 128 (muted)", "https://www.bilibili.com/video/BV1xx", { soundPlaying: true, muted: true }),
    T(
      "t20",
      "",
      "这是一个非常非常长的标签标题，用来演示长标题在侧栏右侧的渐隐或省略号截断效果 — Example Domain",
      "This is a really, really long tab title that shows how long titles fade out or get an ellipsis at the right edge — Example Domain",
      "https://example.com/"
    ),
    T("t21", "", "Stack Overflow — 如何把树结构拍平成列表", "Stack Overflow — How to flatten a tree in JS", "https://stackoverflow.com/questions/1", { discarded: true }),
    T("t22", "t21", "相关问题：递归还是迭代？", "Related: recursion or iteration?", "https://stackoverflow.com/questions/2", { discarded: true }),
    T("t23", "", "哔哩哔哩 (゜-゜)つロ 干杯~", "Bilibili", "https://www.bilibili.com/"),
    T("t24", "", "知乎 - 有问题，就会有答案", "Zhihu", "https://www.zhihu.com/"),
    T("t25", "", "Hacker News", "Hacker News", "https://news.ycombinator.com/"),
    T("t26", "t25", "Show HN: 一个原生树形标签侧栏", "Show HN: A native tree-tabs sidebar", "https://news.ycombinator.com/item?id=1"),
    T("t27", "", "", "", ""),
    T("t28", "", "正在加载…", "Loading…", "https://www.mozilla.org/firefox/releases/", { busy: true }),
    T("t29", "", "Rust 程序设计语言", "The Rust Programming Language", "https://doc.rust-lang.org/book/"),
    T("t30", "", "Reddit — r/firefox", "Reddit — r/firefox", "https://www.reddit.com/r/firefox/", { discarded: true }),
  ];
}

let str = STRINGS.zh;
let isZh = true;
let tabsSettings = {};
let panels = []; // 浏览器里可用的面板（设置页 state.sidebarPanels）
let discard = { showMark: false, mark: "💤" };
let demo = buildDemoTabs();
let model = { pinned: [], normal: [], visible: [], byId: new Map() };
let searchQuery = "";
let forcedHover = true;

let elApp = null;
const rowById = new Map();

/** 把 sidebar.css 中所有 :hover 规则复制到 .pv-hover（模拟“鼠标正悬停”的那一行）。 */
function cloneHoverRules() {
  for (const sheet of Array.from(document.styleSheets)) {
    if (!/sidebar\.css$/.test(sheet.href || "")) continue;
    let rules;
    try {
      rules = Array.from(sheet.cssRules);
    } catch (_) {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSStyleRule) || !rule.selectorText.includes(":hover")) continue;
      const selector = rule.selectorText
        .split(",")
        .filter((part) => /\.tab-row|\.pinned-item/.test(part))
        .map((part) => part.replaceAll(":hover", ".pv-hover"))
        .join(",");
      if (!selector) continue;
      try {
        sheet.insertRule(`${selector} { ${rule.style.cssText} }`, sheet.cssRules.length);
      } catch (_) {}
    }
  }
}

/** 从 sidebar.html 拿到与真实侧栏完全相同的界面骨架。 */
async function loadShell() {
  const res = await fetch("chrome://flarefox/content/sidebar/sidebar.html");
  const html = await res.text();
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const app = parsed.getElementById("app");
  app.querySelectorAll("script").forEach((n) => n.remove());
  document.body.append(document.importNode(app, true));
  elApp = document.getElementById("app");
  elApp.dataset.panel = "tabs";
}

const $ = (id) => document.getElementById(id);

function localizeShell() {
  $("panel-pill").title = str.tabs;
  $("panel-pill-bookmarks").title = str.bookmarks;
  $("btn-fold-all").title = str.foldAll;
  localizeNewTabButtons(document, str);
  $("search-input").placeholder = str.searchPh;
  $("search-clear").title = str.clearSearch;
  $("btn-sync").title = str.sync;
  $("btn-recently-closed").title = str.recentlyClosed;
  $("btn-history").title = str.history;
  $("btn-settings").title = str.settings;
}

function rebuildModel() {
  const raw = demo.map((t) => ({ ...t, title: isZh ? t.zh : t.en, icon: iconFor(t.url) }));
  model = buildTreeModel(raw, { maxDepth: Number.isFinite(tabsSettings.maxDepth) ? tabsSettings.maxDepth : 12 });
}

function matches(node, q) {
  return (node.title && node.title.toLowerCase().includes(q)) || (node.url && node.url.toLowerCase().includes(q));
}

/** 顶栏面板按钮：按草稿 topPanels 与浏览器里实际可用的侧栏绘制（与真实侧栏同一个 panel-bar.mjs）。 */
function renderTopPanels() {
  const defs = new Map(panels.map((p) => [p.key, p]));
  const keys = visibleTopPanels(tabsSettings.topPanels, panels.length ? defs.keys() : ["bookmarks"]);
  renderPanelPills($("panel-switch"), keys, defs);
  markSelectedPill($("panel-switch"), "tabs");
}

function render() {
  if (!elApp) return;
  applyTabsSettingsToRoot(elApp, tabsSettings);
  renderTopPanels();
  $("bottom-new-tab").hidden = elApp.dataset.newTabPos !== "bottom";

  const q = searchQuery.trim().toLowerCase();

  // 固定标签
  const elPinned = $("pinned-bar");
  const pinned = q ? model.pinned.filter((n) => matches(n, q)) : model.pinned;
  elPinned.hidden = pinned.length === 0;
  while (elPinned.children.length > pinned.length) elPinned.lastElementChild.remove();
  pinned.forEach((node, i) => {
    let item = elPinned.children[i];
    if (!item) {
      item = createPinnedItem(document);
      elPinned.append(item);
    }
    updatePinnedItem(item, node);
  });

  // 普通标签
  const list = q ? model.normal.filter((n) => !n.hidden && matches(n, q)) : model.visible;
  const isSearching = !!q;
  const guides = isSearching ? null : computeTreeGuides(list.map((n) => n.renderDepth || 0));
  const elList = $("tabs-list");
  const keep = new Set();
  list.forEach((node, i) => {
    keep.add(node.id);
    let row = rowById.get(node.id);
    if (!row) {
      row = createTabRowElement(document, str);
      rowById.set(node.id, row);
    }
    const markPrefix = node.discarded && discard.showMark && discard.mark ? `${discard.mark} ` : "";
    updateTabRow(row, node, {
      isSearching,
      guide: guides ? guides[i] : "",
      extraClass: node.pvHover && forcedHover ? "pv-hover" : "",
      markPrefix,
      newTabLabel: str.newTab,
    });
    if (elList.children[i] !== row) elList.insertBefore(row, elList.children[i] || null);
  });
  for (const [id, row] of rowById) {
    if (!keep.has(id)) {
      row.remove();
      rowById.delete(id);
    }
  }
  $("inline-new-tab").hidden = isSearching || elApp.dataset.newTabPos === "bottom";

  // 顶栏计数
  const all = model.pinned.length + model.normal.length;
  const discarded = [...model.pinned, ...model.normal].filter((t) => t.discarded).length;
  $("tab-count-badge").textContent = String(all);
  $("panel-pill").title = str.statsTip(all, all - discarded, discarded);
}

/** 把设置页传来的配色写成与真实侧栏 syncThemeFromTopWindow 相同的变量。 */
function applyColors(colors = {}) {
  const dst = document.documentElement.style;
  const set = (name, value) => {
    if (value) dst.setProperty(name, value);
    else dst.removeProperty(name);
  };
  set("--sb-frame-bg", colors.frameBg);
  set("--sb-fg", colors.fg);
  set("--sb-tab-bg", colors.tabBg || "transparent");
  set("--sb-active-bg", colors.activeBg);
  set("--sb-active-fg", colors.activeFg);
  set("--sb-hover-bg", colors.hoverBg);
  set("--sb-search-bg", colors.searchBg);
  set("--sb-search-fg", colors.searchFg);
  // 深色预览下近黑的网站图标反色（与真实侧栏同一条规则）
  const pageBg = getComputedStyle(document.documentElement).backgroundColor;
  document.documentElement.dataset.faviconScheme = isDarkBackground(pageBg) ? "dark" : "light";
}

function setActive(id) {
  for (const t of demo) {
    t.active = t.id === id;
    if (t.id === id) {
      t.discarded = false;
      t.multiselected = false;
    }
  }
}

function bindInteractions() {
  const viewport = $("tabs-viewport");
  // 鼠标进入列表时取消“常驻悬停”演示行，避免出现两行悬停
  viewport.addEventListener("mouseenter", () => {
    forcedHover = false;
    render();
  });
  viewport.addEventListener("mouseleave", () => {
    forcedHover = true;
    render();
  });

  elApp.addEventListener("click", (e) => {
    const row = e.target.closest?.(".tab-row, .pinned-item");
    const action = e.target.closest?.("[data-action]")?.dataset.action;
    if (row) {
      const t = demo.find((x) => x.id === row.dataset.tabId);
      if (!t) return;
      if (action === "fold") t.folded = !t.folded;
      else if (action === "mute") t.muted = !t.muted;
      else if (action === "close") {
        const parent = t.parentId;
        for (const c of demo) if (c.parentId === t.id) c.parentId = parent;
        demo = demo.filter((x) => x !== t);
        if (t.active) setActive((demo.find((x) => !x.pinned) || demo[0])?.id);
      } else if (e.ctrlKey || e.metaKey) {
        t.multiselected = !t.multiselected;
      } else setActive(t.id);
      rebuildModel();
      render();
      return;
    }
    const newBtn = e.target.closest?.("#inline-new-tab [data-new-tab], #bottom-new-tab [data-new-tab]");
    if (newBtn) {
      const id = `n${Date.now()}`;
      const tab = { id, parentId: "", zh: "", en: "", url: "" };
      const cur = demo.find((t) => t.active && !t.pinned);
      if (newBtn.dataset.newTab === "child" && cur) {
        // 与真实侧栏一致：子标签放在当前标签整棵子树的末尾
        const sub = new Set([cur.id]);
        let at = demo.indexOf(cur) + 1;
        while (at < demo.length && sub.has(demo[at].parentId)) sub.add(demo[at++].id);
        tab.parentId = cur.id;
        cur.folded = false;
        demo.splice(at, 0, tab);
      } else {
        demo.push(tab);
      }
      setActive(id);
      rebuildModel();
      render();
      const r = rowById.get(id);
      r?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.target.closest?.("#btn-fold-all")) {
      const anyOpen = model.normal.some((n) => n.hasChildren && !n.folded);
      for (const t of demo) if (model.byId.get(t.id)?.hasChildren) t.folded = anyOpen;
      rebuildModel();
      render();
      return;
    }
    if (e.target.closest?.("#search-clear")) {
      setSearch("");
    }
  });

  const input = $("search-input");
  input.addEventListener("input", () => setSearch(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setSearch("");
  });
}

function setSearch(q) {
  searchQuery = q || "";
  const input = $("search-input");
  if (input.value !== searchQuery) input.value = searchQuery;
  $("search-box").dataset.empty = searchQuery ? "false" : "true";
  $("search-clear").hidden = !searchQuery;
  render();
}

function scrollActiveIntoView() {
  const active = model.visible.find((n) => n.active);
  const row = active && rowById.get(active.id);
  if (!row) return;
  const vp = $("tabs-viewport");
  vp.scrollTop = Math.max(0, row.offsetTop - vp.clientHeight / 3);
}

const api = {
  /** state: { isZh, tabs, colors, discard } */
  update(state = {}) {
    const langChanged = typeof state.isZh === "boolean" && state.isZh !== isZh;
    if (typeof state.isZh === "boolean") {
      isZh = state.isZh;
      str = isZh ? STRINGS.zh : STRINGS.en;
    }
    if (langChanged) {
      document.documentElement.lang = isZh ? "zh-CN" : "en";
      rowById.forEach((row) => row.remove());
      rowById.clear();
      localizeShell();
    }
    const prevDepth = tabsSettings.maxDepth;
    if (state.tabs) tabsSettings = { ...state.tabs };
    if (Array.isArray(state.panels)) panels = state.panels;
    if (state.discard) discard = { ...discard, ...state.discard };
    if (state.colors) applyColors(state.colors);
    if (langChanged || prevDepth !== tabsSettings.maxDepth || !model.normal.length) rebuildModel();
    render();
  },
  /** 恢复演示数据（撤销预览里的点击、折叠、关闭等操作）。 */
  resetDemo() {
    demo = buildDemoTabs();
    setSearch("");
    rebuildModel();
    render();
    scrollActiveIntoView();
  },
};

async function init() {
  await loadShell();
  cloneHoverRules();
  localizeShell();
  bindInteractions();
  rebuildModel();
  render();
  window.flarefoxPreview = api;
  try {
    window.parent?.flarefoxPreviewReady?.(api);
  } catch (_) {}
  requestAnimationFrame(scrollActiveIntoView);
}

init().catch((error) => {
  document.body.textContent = `Preview failed: ${error?.message || error}`;
});
