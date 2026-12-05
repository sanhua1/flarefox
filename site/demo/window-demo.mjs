/* A Flarefox window driven by the website scenes: window.flarefoxWindow.render(state) draws one frame.
 *
 * - upper-left chrome: positions / sizes measured from the real one, Firefox's own icons (site/ffx/firefox)
 * - sidebar: the real sidebar (sidebar.html → sidebar-demo.mjs), reached through its iframe
 * - full-URL view: same DOM and classes as FlarefoxUrlbarFull.sys.mjs, styled by the real urlbar-full.css, values
 *   tokenized / parsed by the real urlbar-url-logic.mjs
 * - gestures: trail + label exactly as FlarefoxGestures.sys.mjs draws them; arrows / names from gesture-logic.mjs
 * - tab context menu: the real item list (read from Firefox by tools/checks/site-reference-menu.js)
 * - colours: dark (the author's) or light (`state.theme`), resolved by the real appearance-palette.mjs (demo-theme.mjs)
 * The hero scene also uses `state.morph` to fly everything from Firefox's classic layout into this one.
 */
import { tokenizeUrl, parseUrlParams, buildUrl, decodeForDisplay, trackingIndexes } from "../ffx/modules/urlbar-url-logic.mjs";
import { patternArrows, commandLabel, DEFAULT_GESTURES } from "../ffx/modules/gesture-logic.mjs";
import { demoTheme } from "./demo-theme.mjs";

const FF = "../ffx/firefox/";
const DEMO_ICONS = "../assets/img/demo/";
const $ = (id) => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerpRect = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });
const place = (el, r) => {
  el.style.transform = `translate(${r.x}px, ${r.y}px)`;
  if (r.w != null) el.style.width = `${r.w}px`;
  if (r.h != null) el.style.height = `${r.h}px`;
};

// ---------------------------------------------------------------------------
// layout (Flarefox = measured; classic = Firefox's default horizontal-tabs layout, dark theme)
// ---------------------------------------------------------------------------
const W = () => window.innerWidth;
const H = () => window.innerHeight;
const SIDEBAR = { x: 6, y: 129, w: 293 };
const PAGE_X = 303;
const EXTENSION_BUTTON_SIZE = 32;
const EXTENSIONS = [
  { id: "tampermonkey", name: "Tampermonkey" },
  { id: "ublockorigin", name: "uBlock Origin" },
  { id: "bitwarden", name: "Bitwarden" },
  { id: "darkreader", name: "Dark Reader" },
];
const PINNED_TABS = [
  { id: "pin-claude", zh: "Claude", en: "Claude", icon: DEMO_ICONS + "claude.svg", url: "https://claude.ai/", pinned: true },
  { id: "pin-chatgpt", zh: "ChatGPT", en: "ChatGPT", icon: DEMO_ICONS + "chatgpt.svg", url: "https://chatgpt.com/", pinned: true },
  { id: "pin-gemini", zh: "Gemini", en: "Gemini", icon: DEMO_ICONS + "gemini.svg", url: "https://gemini.google.com/", pinned: true },
];

/** Toolbar buttons of a fresh install: row 1 (after the title-bar buttons) and the button row (DEFAULT_*_ACTION_IDS). */
const BUTTONS = [
  { id: "fxa-toolbar-menu-button", icon: "avatar-empty.svg", ff: [68, 7.7], classic: () => [W() - 76, 48] },
  { id: "PanelUI-menu-button", icon: "menu.svg", ff: [92, 7.7], classic: () => [W() - 40, 48] },
  { id: "back-button", icon: "back.svg", ff: [116, 7.7], classic: () => [8, 48] },
  { id: "forward-button", icon: "forward.svg", ff: [140, 7.7], classic: () => [40, 48] },
  { id: "reload-button", icon: "reload.svg", ff: [164, 7.7], classic: () => [72, 48] },
  { id: "downloads-button", icon: "downloads.svg", ff: [4, 36.7], classic: () => [W() - 140, 48] },
  { id: "bookmarks-menu-button", icon: "bookmark-star-on-tray.svg", ff: [28, 36.7], fromMenu: true },
  { id: "history-panelmenu", icon: "history.svg", ff: [52, 36.7], fromMenu: true },
  { id: "logins-button", icon: "login.svg", ff: [76, 36.7], fromMenu: true },
  { id: "developer-button", icon: "developer.svg", ff: [100, 36.7], fromMenu: true },
  { id: "preferences-button", icon: "settings.svg", ff: [124, 36.7], fromMenu: true },
  { id: "privatebrowsing-button", icon: "privateBrowsing.svg", ff: [148, 36.7], fromMenu: true },
  { id: "unified-extensions-button", icon: "extensionGeneric.svg", ff: [4, 92.7], ext: true, classic: () => [W() - 108, 48] },
  ...EXTENSIONS.map(({ id, name }, index) => ({
    id, name, icon: `${id}.svg`, ext: true,
    ff: [4 + (index + 1) * EXTENSION_BUTTON_SIZE, 92.7],
    classic: () => [W() - 140 - (EXTENSIONS.length - index) * EXTENSION_BUTTON_SIZE, 48],
  })),
];
const URLBAR_FF = { x: 4, y: 65.7, w: 291, h: 24 };
const URLBAR_CLASSIC = () => ({ x: 112, y: 48, w: Math.max(200, W() - 112 - 152 - EXTENSIONS.length * EXTENSION_BUTTON_SIZE), h: 32 });
const LIGHTS_FF = { x: 4, y: 7.7 };
const LIGHTS_CLASSIC = { x: 10, y: 9 };

// ---------------------------------------------------------------------------
// strings
// ---------------------------------------------------------------------------
/** FlarefoxUrlbarFull.sys.mjs STRINGS (verbatim). */
const URLX = {
  zh: {
    params: (n) => `参数 ${n} 个`, removedN: (n) => `（已去掉 ${n} 个）`, dropTracking: "去掉跟踪参数", tracking: "跟踪",
    copy: "复制", copyClean: "复制干净链接", open: "打开", restoreAll: "全部恢复",
    chars: (a, b) => (b === a ? `${a} 字符` : `${a} → ${b} 字符`), copied: "已复制",
  },
  en: {
    params: (n) => `${n} parameter${n === 1 ? "" : "s"}`, removedN: (n) => ` (${n} removed)`, dropTracking: "Remove tracking",
    tracking: "tracking", copy: "Copy", copyClean: "Copy clean link", open: "Open", restoreAll: "Restore all",
    chars: (a, b) => (b === a ? `${a} chars` : `${a} → ${b} chars`), copied: "Copied",
  },
};

/** The tab context menu of Firefox 161 + Flarefox's three items (labels read from the real menu; English from Firefox's en-US). */
const MENU = [
  ["context_openANewTab", "在右侧新建标签页", "New Tab to the Right"],
  ["context_moveTabToNewGroup", "将标签页添加到新群组", "Add Tab to New Group"],
  ["context_moveTabToSplitView", "添加分屏", "Add Split View", { disabled: true }],
  "-",
  ["context_reloadTab", "刷新标签页", "Reload Tab"],
  ["context_toggleMuteTab", "静音标签页", "Mute Tab"],
  ["context_pinTab", "固定标签页", "Pin Tab"],
  ["context_unloadTab", "卸载标签页", "Unload Tab"],
  ["context_duplicateTab", "克隆标签页", "Duplicate Tab"],
  "-",
  ["context_bookmarkTab", "为标签页添加书签…", "Bookmark Tab…"],
  ["context_moveTabOptions", "移动标签页", "Move Tab", { submenu: true }],
  ["context_shareTab", "共享", "Share", { submenu: true }],
  ["context_reopenInContainer", "新建身份标签页打开", "Open in New Container Tab", { submenu: true }],
  ["context_selectAllTabs", "选择所有标签页", "Select All Tabs"],
  "-",
  ["context_sendTabToDevice", "发送到设备", "Send Tab to Device", { submenu: true }],
  "-",
  ["context_closeTab", "关闭标签页", "Close Tab"],
  ["context_closeDuplicateTabs", "关闭重复标签页", "Close Duplicate Tabs", { disabled: true }],
  ["context_closeTabOptions", "批量关闭标签页", "Close Multiple Tabs", { submenu: true }],
  ["context_undoCloseTab", "恢复关闭的标签页", "Reopen Closed Tab"],
  "-",
  ["flarefox-tab-unload", "立即休眠此标签页", "Unload This Tab Now"],
  ["flarefox-tab-protect", "不要自动休眠此标签页", "Don't Auto-Unload This Tab", { checkbox: true }],
  ["flarefox-tab-never", "永不休眠此网站", "Never Unload This Site"],
];

// ---------------------------------------------------------------------------
// build
// ---------------------------------------------------------------------------
let lang = "zh";
let theme = null; // { scheme, windowVars, sidebarVars, morph } from demoTheme()
let sb = null; // sidebar demo api
const btnEls = new Map();
const flyTabs = new Map();

function buildButtons() {
  const box = $("buttons");
  for (const b of BUTTONS) {
    const el = document.createElement("div");
    el.className = "tbtn" + (b.ext ? " ext" : "");
    if (b.name) {
      el.classList.add("extension-brand");
      el.title = b.name;
    }
    el.innerHTML = `<img src="${b.name ? DEMO_ICONS : FF}${b.icon}" alt="">`;
    box.append(el);
    btnEls.set(b.id, el);
  }
}

function buildPage() {
  $("page-scroll").innerHTML = `<div class="site" id="site">
    <div class="site-head"><span class="logo"></span><span class="nav"></span><span class="nav"></span><span class="nav"></span><span class="search"></span></div>
    <div class="site-body">
      <div class="site-kicker"></div>
      <div class="site-h1" id="site-h1"></div>
      <div class="site-sub" id="site-sub"></div>
      <div class="site-hero"></div>
      <div class="site-line w90"></div><div class="site-line"></div><div class="site-line w80"></div><div class="site-line w60"></div>
      <div class="site-grid"><div class="site-card"></div><div class="site-card"></div><div class="site-card"></div></div>
      <div class="site-line"></div><div class="site-line w80"></div><div class="site-line w90"></div><div class="site-line w60"></div>
      <div class="site-grid"><div class="site-card"></div><div class="site-card"></div><div class="site-card"></div></div>
      <div class="site-line w80"></div><div class="site-line"></div><div class="site-line w60"></div>
      <div class="site-foot">— end —</div>
    </div></div>`;
}

function buildMenu() {
  const m = $("tab-menu");
  m.replaceChildren();
  for (const it of MENU) {
    if (it === "-") { const s = document.createElement("div"); s.className = "menuseparator"; m.append(s); continue; }
    const [id, zh, en, f = {}] = it;
    const el = document.createElement("div");
    el.className = "menuitem" + (f.disabled ? " disabled" : "") + (f.submenu ? " submenu" : "") + (f.checkbox ? " checkbox" : "");
    el.dataset.id = id;
    el.textContent = lang === "zh" ? zh : en;
    m.append(el);
  }
}

/** Dark / light: CSS variables of the window and the sidebar, as the real browser sets them. */
function applyTheme(name) {
  theme = demoTheme(name);
  const root = document.documentElement;
  root.dataset.theme = theme.scheme;
  for (const [k, v] of Object.entries(theme.windowVars)) root.style.setProperty(k, v);
  sb?.setColors(theme.sidebarVars, theme.scheme);
}

// ---------------------------------------------------------------------------
// address bar
// ---------------------------------------------------------------------------
/** Unfocused address bar: Firefox trims "https://" and dims everything after the host. */
function renderUrlText(url) {
  const m = /^https?:\/\/([^/?#]+)(.*)$/.exec(url || "");
  const el = $("url-text");
  if (!m) { el.textContent = url || ""; return; }
  el.innerHTML = "";
  const host = document.createElement("span");
  host.textContent = m[1];
  const rest = document.createElement("span");
  rest.className = "dim";
  rest.textContent = m[2];
  el.append(host, rest);
}

let urlxKey = "";
/** Full-URL view: mirror + parameter table, as FullView.renderMirror / renderPanel build them. */
function renderUrlx(urlx) {
  const bar = $("urlbar");
  const key = urlx ? JSON.stringify(urlx) + lang : "";
  if (key === urlxKey) return;
  urlxKey = key;
  bar.querySelector(".ffx-urlx-mirror")?.remove();
  bar.querySelector(".ffx-urlx-panel")?.remove();
  bar.toggleAttribute("ffx-urlx", !!urlx);
  bar.toggleAttribute("ffx-urlx-params", false);
  if (!urlx) return;
  const S = URLX[lang];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const parsed = parseUrlParams(urlx.original);
  const removed = new Set(urlx.removed === "tracking" ? trackingIndexes(parsed) : urlx.removed || []);
  const value = buildUrl(parsed, removed);

  const mirror = el("div", "ffx-urlx-mirror");
  for (const t of tokenizeUrl(value)) mirror.append(el("span", `ffx-urlx-t ffx-urlx-${t.kind}`, t.text));
  mirror.append(el("span", "ffx-urlx-caret"));
  bar.querySelector(".urlbar-input-box").after(mirror);

  if (!parsed || !parsed.params.length) return;
  bar.setAttribute("ffx-urlx-params", "");
  const tracking = trackingIndexes(parsed);
  const original = buildUrl(parsed);
  const current = buildUrl(parsed, removed);
  const clean = buildUrl(parsed, new Set([...removed, ...tracking]));
  const modified = removed.size > 0;
  const panel = el("div", "ffx-urlx-panel");
  const top = el("div", "ffx-urlx-bar");
  const btn = (label, act, pri) => { const b = el("button", "ffx-urlx-btn" + (pri ? " pri" : ""), label); b.dataset.act = act; return b; };
  if (modified) top.append(btn(S.open, "open", true));
  if (clean !== current) top.append(btn(S.copyClean, "copy-clean", !modified));
  const copyBtn = btn(urlx.copied ? S.copied : S.copy, "copy");
  top.append(copyBtn, el("span", "ffx-urlx-sp"), el("span", "ffx-urlx-meta", S.chars(original.length, current.length)));
  const hd = el("div", "ffx-urlx-hd");
  hd.append(el("span", "", S.params(parsed.params.length) + (modified ? S.removedN(removed.size) : "")));
  const pending = [...tracking].filter((i) => !removed.has(i));
  if (pending.length) { const l = el("span", "ffx-urlx-link", S.dropTracking); l.dataset.act = "drop-tracking"; hd.append(l); }
  else if (modified) { const l = el("span", "ffx-urlx-link", S.restoreAll); l.dataset.act = "restore-all"; hd.append(l); }
  const list = el("div", "ffx-urlx-params");
  parsed.params.forEach((p, i) => {
    const row = el("div", "ffx-urlx-p" + (removed.has(i) ? " removed" : ""));
    const k = el("span", "ffx-urlx-pk", decodeForDisplay(p.key));
    if (tracking.has(i) && !removed.has(i)) k.append(el("span", "ffx-urlx-badge", S.tracking));
    const x = el("span", "ffx-urlx-px", removed.has(i) ? "↺" : "×");
    x.dataset.act = removed.has(i) ? "restore" : "remove";
    row.append(k, el("span", "ffx-urlx-pv", decodeForDisplay(p.value)), x);
    list.append(row);
  });
  panel.append(top, hd, list);
  bar.append(panel);
  if (urlx.hover) bar.querySelector(`[data-act="${urlx.hover}"]`)?.style.setProperty("text-decoration", urlx.hover === "drop-tracking" ? "underline" : "");
  if (urlx.hover && urlx.hover !== "drop-tracking") {
    const b = bar.querySelector(`.ffx-urlx-btn[data-act="${urlx.hover}"]`);
    if (b && !b.classList.contains("pri")) b.style.background = "color-mix(in srgb, var(--ffx-urlx-popup-fg) 14%, transparent)";
  }
}

// ---------------------------------------------------------------------------
// gestures
// ---------------------------------------------------------------------------
function renderGesture(g) {
  const c = $("flarefox-gesture-trail");
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(W() * dpr)) { c.width = Math.round(W() * dpr); c.height = Math.round(H() * dpr); }
  const ctx = c.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W(), H());
  const label = $("flarefox-gesture-label");
  if (!g) { label.style.display = "none"; return; }
  const pts = g.points || [];
  if (pts.length > 1) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 6; // GESTURES_DEFAULTS.trailWidth
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--flarefox-accent").trim();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  if (g.label) {
    const r = $("tabbrowser-tabbox").getBoundingClientRect();
    label.style.left = `${r.left + r.width / 2}px`;
    label.style.top = `${r.top + r.height / 2}px`;
    label.querySelector(".arrows").textContent = patternArrows(g.label.pattern);
    label.querySelector(".name").textContent = g.label.command ? commandLabel(g.label.command, lang === "zh") : lang === "zh" ? "（没有对应的手势）" : "(no gesture)";
    label.style.display = "flex";
    label.style.opacity = g.label.opacity ?? 1;
  } else label.style.display = "none";
}

// ---------------------------------------------------------------------------
// geometry for the scripted cursor
// ---------------------------------------------------------------------------
function rectOf(spec) {
  if (Array.isArray(spec)) return { x: spec[0], y: spec[1], w: 0, h: 0 };
  const [kind, ...rest] = String(spec).split(":");
  const arg = rest.join(":");
  let r = null;
  if (kind === "sb") {
    const s = sb?.rect(arg);
    if (s) r = { x: s.x + SIDEBAR.x, y: s.y + SIDEBAR.y, w: s.w, h: s.h };
  } else if (kind === "btn") r = btnEls.get(arg)?.getBoundingClientRect();
  else if (kind === "urlbar") r = $("uc-left-row2").getBoundingClientRect();
  else if (kind === "urlx") r = $("urlbar").querySelector(arg.startsWith("p") ? `.ffx-urlx-p:nth-child(${+arg.slice(1) + 1}) .ffx-urlx-px` : `[data-act="${arg}"]`)?.getBoundingClientRect();
  else if (kind === "menu") r = $("tab-menu").querySelector(`[data-id="${arg}"]`)?.getBoundingClientRect();
  else if (kind === "page") r = $("tabbrowser-tabbox").getBoundingClientRect();
  if (!r) return null;
  return { x: r.x ?? r.left, y: r.y ?? r.top, w: r.width ?? r.w, h: r.height ?? r.h };
}

function pointOf(key) {
  const r = rectOf(key.at);
  if (!r) return null;
  return [r.x + r.w * (key.fx ?? 0.5) + (key.dx || 0), r.y + r.h * (key.fy ?? 0.5) + (key.dy || 0)];
}

/** cursor: { x, y, down, hidden } or { keys: [{ p, at, fx, fy, dx, dy, down }], p } (eased between keys). */
function renderCursor(c) {
  const el = $("cursor");
  if (!c || c.hidden) { el.style.opacity = 0; return; }
  let x = c.x, y = c.y, down = !!c.down;
  if (c.keys) {
    const keys = c.keys, p = c.p;
    let i = keys.findIndex((k) => k.p > p);
    if (i === -1) i = keys.length;
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(keys.length - 1, i)];
    const pa = pointOf(a) || [W() / 2, H() / 2], pb = pointOf(b) || pa;
    const t = a === b ? 1 : ease(clamp((p - a.p) / (b.p - a.p || 1)));
    x = lerp(pa[0], pb[0], t);
    y = lerp(pa[1], pb[1], t);
    down = !!a.down && (a === b || !!b.down || t < 0.15);
  }
  el.style.opacity = 1;
  el.style.transform = `translate(${x - 4}px, ${y - 3}px)`;
  el.classList.toggle("down", down);
}

// ---------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------
let lastState = {};
function render(state = {}) {
  lastState = state;
  if (state.lang && state.lang !== lang) { lang = state.lang; buildMenu(); urlxKey = ""; }
  if ((state.theme || "dark") !== theme?.scheme) applyTheme(state.theme || "dark");
  const m = state.morph || null; // hero only
  const tBar = m ? m.bar : 1, tSide = m ? m.side : 1, tPage = m ? m.page : 1, tTop = m ? m.top : 1, tExtra = m ? m.extras : 1;

  // classic chrome fades away, the left column slides in
  $("ff-strip").style.opacity = 1 - tTop;
  $("ff-navbar").style.opacity = 1 - tTop;
  $("ff-strip").hidden = $("ff-navbar").hidden = tTop >= 1;
  place($("sidebar-box"), { x: -299 * (1 - ease(tSide)), y: 0 });
  place($("sidebar-splitter"), { x: 299 - 303 * (1 - ease(tSide)), y: 0 });
  $("sidebar").style.opacity = tSide >= 1 ? 1 : ease(clamp(tSide * 1.2));

  // page
  const pr = lerpRect({ x: 0, y: 84, w: W(), h: H() - 84 }, { x: PAGE_X, y: 0, w: W() - PAGE_X, h: H() }, ease(tPage));
  place($("tabbrowser-tabbox"), pr);
  const page = state.page || {};
  const site = $("site");
  site.className = "site" + (page.variant ? ` ${page.variant}` : "");
  $("site-h1").textContent = page.title?.[lang] || page.title?.en || "";
  $("site-sub").textContent = page.sub?.[lang] || page.sub?.en || "";
  $("page-scroll").style.transform = `translateY(${-(page.scroll || 0)}px)`;
  $("page-scroll").style.opacity = 1 - (page.fade || 0);
  const load = $("page-load");
  load.style.opacity = page.load > 0 && page.load < 1 ? 1 : 0;
  load.style.transform = `scaleX(${page.load || 0})`;

  // buttons
  for (const [index, b] of BUTTONS.entries()) {
    const el = btnEls.get(b.id);
    const ff = { x: b.ff[0], y: b.ff[1], w: b.ext ? EXTENSION_BUTTON_SIZE : 24, h: b.ext ? EXTENSION_BUTTON_SIZE : 26 };
    let r = ff, op = 1;
    if (m) {
      if (b.fromMenu) {
        const [mx, my] = BUTTONS[1].classic();
        // Give each delayed button the rest of the phase to reach its final slot.
        const delay = index * 0.04;
        const t = ease(clamp((tExtra - delay) / (1 - delay)));
        r = lerpRect({ x: mx, y: my, w: 32, h: 32 }, ff, t);
        op = t;
      } else {
        const [cx, cy] = b.classic();
        r = lerpRect({ x: cx, y: cy, w: 32, h: 32 }, ff, ease(tBar));
      }
    }
    place(el, r);
    el.style.opacity = op;
    el.classList.toggle("classic", !!m && tBar < 0.5);
    el.classList.toggle("hover", state.buttonHover === b.id);
  }
  // reload ↔ stop while a page loads (the real #stop-reload-button)
  btnEls.get("reload-button").firstElementChild.src = FF + (state.loading ? "close.svg" : "reload.svg");

  // title-bar buttons
  place($("lights"), m ? lerpRect({ ...LIGHTS_CLASSIC, w: 60, h: 26 }, { ...LIGHTS_FF, w: 60, h: 26 }, ease(tBar)) : { ...LIGHTS_FF });

  // address bar
  const ur = m ? lerpRect(URLBAR_CLASSIC(), URLBAR_FF, ease(tBar)) : URLBAR_FF;
  place($("uc-left-row2"), ur);
  const bar = $("urlbar");
  const tb = ease(tBar);
  bar.classList.toggle("classic", !!m && tBar < 0.5);
  bar.style.setProperty("--url-radius", `${lerp(4, 12, tb)}px`);
  // classic field (opaque) → Flarefox field (composited over the window background)
  const mix = (a, b) => a.map((v, i) => Math.round(lerp(v, b[i], tb)));
  const [r, g, bl] = mix(theme.morph.fieldFrom, theme.morph.fieldTo);
  const [fr, fg, fb] = theme.morph.border;
  bar.style.setProperty("--url-bg", m && tBar < 1 ? `rgb(${r}, ${g}, ${bl})` : "var(--uc-search-bg)");
  bar.style.setProperty("--url-border", m && tBar < 1 ? `rgba(${fr}, ${fg}, ${fb}, ${lerp(0, 0.24, tb)})` : "var(--url-border-default)");
  renderUrlText(state.url || "");
  renderUrlx(state.urlx || null);

  // sidebar (+ flying tabs in the hero)
  const normalTabs = state.sidebar?.tabs || [];
  const tabs = [...PINNED_TABS, ...normalTabs];
  const sbState = { lang, ...state.sidebar, tabs };
  const travel = m && [
    ...PINNED_TABS.map((_, i) => {
      const delay = i * 0.12;
      return clamp(((m.pins ?? 1) - delay) / (1 - delay));
    }),
    ...normalTabs.map((_, i) => clamp(m.tabs?.[i] ?? 0)),
  ];
  if (travel) sbState.hideRows = tabs.filter((_, i) => travel[i] < 1).map((tab) => tab.id);
  sb?.render(sbState);
  renderFlyTabs(tabs, travel);

  // menu
  const menu = $("tab-menu");
  if (state.menu) {
    menu.hidden = false;
    menu.style.opacity = state.menu.opacity ?? 1;
    const at = pointOf({ at: state.menu.at, fx: state.menu.fx ?? 0.5, fy: state.menu.fy ?? 0.5 }) || [0, 0];
    const mh = menu.offsetHeight, mw = menu.offsetWidth;
    const x = Math.min(at[0], W() - mw - 4);
    const y = at[1] + mh > H() - 4 ? Math.max(4, at[1] - mh) : at[1];
    menu.style.transform = `translate(${x}px, ${y}px)`;
    for (const it of menu.querySelectorAll(".menuitem")) {
      it.classList.toggle("hover", it.dataset.id === state.menu.hover);
      if (it.classList.contains("checkbox")) it.classList.toggle("checked", !!state.menu.checked?.[it.dataset.id]);
    }
  } else menu.hidden = true;

  renderGesture(state.gesture || null);
  renderCursor(state.cursor || null);
}

function renderFlyTabs(tabs, travel) {
  const box = $("ff-tabs");
  if (!travel) { for (const el of flyTabs.values()) el.remove(); flyTabs.clear(); return; }
  const left = 80, right = 44, pinWidth = 40;
  const normalCount = tabs.length - PINNED_TABS.length;
  const tabWidth = Math.min(240, (W() - left - right - PINNED_TABS.length * pinWidth) / Math.max(1, normalCount));
  const rows = sb?.rowRects() || {};
  let x = left;
  tabs.forEach((t, i) => {
    let el = flyTabs.get(t.id);
    if (!el) {
      el = document.createElement("div");
      el.className = t.pinned ? "fly-tab is-pinned" : "fly-tab";
      el.innerHTML = `<img alt=""><span></span><img class="x" src="${FF}close.svg" alt="">`;
      box.append(el);
      flyTabs.set(t.id, el);
    }
    el.querySelector("img").src = sb?.icons?.[t.icon] || t.icon || "";
    el.querySelector("span").textContent = lang === "zh" ? t.zh : t.en;
    const width = t.pinned ? pinWidth : tabWidth;
    const from = { x, y: 4, w: width - 2, h: 36 };
    x += width;
    const tt = travel[i];
    const rr = t.pinned ? sb?.rect(`pinned:${t.id}`) : rows[t.id];
    const to = rr ? { x: rr.x + SIDEBAR.x, y: rr.y + SIDEBAR.y, w: rr.w, h: rr.h } : from;
    place(el, lerpRect(from, to, ease(tt)));
    el.classList.toggle("selected", !!t.active);
    el.classList.toggle("as-row", tt > 0.5);
    el.style.display = tt >= 1 ? "none" : "";
  });
}

async function init() {
  buildButtons();
  buildPage();
  buildMenu();
  const frame = $("sidebar");
  await new Promise((resolve) => {
    const check = () => {
      sb = frame.contentWindow?.flarefoxDemo || null;
      if (sb) resolve();
      else setTimeout(check, 30);
    };
    check();
  });
  sb.onSettle = () => render(lastState);
  applyTheme(theme?.scheme || "dark");
  const gestures = Object.fromEntries(DEFAULT_GESTURES.map((g) => [g.command, g.pattern.map((v) => [...v])]));
  window.flarefoxWindow = { render, rectOf, sidebar: sb, gestures };
  window.dispatchEvent(new Event("flarefox-window-ready"));
}

init().catch((e) => { document.body.textContent = `Demo failed: ${e?.message || e}`; });
