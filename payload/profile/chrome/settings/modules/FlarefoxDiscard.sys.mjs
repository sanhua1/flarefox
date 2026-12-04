/* Flarefox: automatic tab unloading (replaces Auto Tab Discard).
 *
 * One scheduler per process. Every browser window is attached by LeftChrome.uc.js
 * (attachWindow) so tab events and context menus work everywhere.
 * Settings: JSON pref "flarefox.discard.v1" (written by the Flarefox settings page).
 */

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
});

export const DISCARD_PREF = "flarefox.discard.v1";
const PROTECT_KEY = "flarefoxNoDiscard";
const MAX_WAIT_MS = 30_000;
const MIN_WAIT_MS = 1_000;
const IMMEDIATE_DELAY_MS = 1_000;
const NEW_BG_TAB_WINDOW_MS = 15_000;
const DISCARDABLE_URL_RE = /^(https?|file):/;
const MARK_SHEET_PREF = "flarefox.discardMarkSheet.v1";

export const DISCARD_DEFAULTS = Object.freeze({
  enabled: true,
  mode: "time", // time | list
  delay: 5,
  delayUnit: "min", // sec | min | hr
  minTabs: 0,
  maxPerRun: 50,
  skipAudible: true,
  skipPinned: false,
  skipForm: true,
  skipNotif: false,
  skipOffline: false,
  onlyIdle: false,
  idleTimeout: 300,
  hidden: false,
  newBg: false,
  never: "",
  only: "",
  immediate: "",
  showMark: false,
  mark: "💤",
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function readDiscardSettings() {
  let stored = {};
  try {
    stored = JSON.parse(Services.prefs.getStringPref(DISCARD_PREF, "{}")) || {};
  } catch (_) {}
  const out = { ...DISCARD_DEFAULTS };
  for (const key of Object.keys(DISCARD_DEFAULTS)) {
    if (typeof stored[key] === typeof DISCARD_DEFAULTS[key]) out[key] = stored[key];
  }
  return out;
}

export function saveDiscardSettings(next) {
  const clean = { ...DISCARD_DEFAULTS };
  for (const key of Object.keys(DISCARD_DEFAULTS)) {
    if (typeof next?.[key] === typeof DISCARD_DEFAULTS[key]) clean[key] = next[key];
  }
  if (!["time", "list"].includes(clean.mode)) clean.mode = "time";
  if (!["sec", "min", "hr"].includes(clean.delayUnit)) clean.delayUnit = "min";
  for (const k of ["delay", "minTabs", "maxPerRun", "idleTimeout"]) {
    clean[k] = Math.max(0, Number(clean[k]) || 0);
  }
  clean.mark = String(clean.mark).slice(0, 8);
  Services.prefs.setStringPref(DISCARD_PREF, JSON.stringify(clean));
  return clean;
}

let settings = readDiscardSettings();
let rules = buildRules(settings);

// ---------------------------------------------------------------------------
// Rules: one per line (commas too, # = comment)
//   example.com     -> host and subdomains
//   github.com/user -> url prefix (scheme optional)
//   /regexp/i       -> regexp on full url
// ---------------------------------------------------------------------------

export function parseRules(text) {
  const out = [];
  for (let raw of String(text || "").split(/[\n,]/)) {
    raw = raw.trim();
    if (!raw || raw.startsWith("#")) continue;
    const re = /^\/(.+)\/([gimsuy]*)$/.exec(raw);
    if (re) {
      try {
        out.push({ re: new RegExp(re[1], re[2].replace("g", "")) });
      } catch (_) {}
      continue;
    }
    const noScheme = raw.replace(/^[a-z]+:\/\//i, "").toLowerCase();
    if (noScheme.includes("/")) out.push({ prefix: noScheme });
    else out.push({ host: noScheme.replace(/^\*\./, "") });
  }
  return out;
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch (_) {
    return "";
  }
}

export function matchRules(url, list) {
  if (!url || !list.length) return false;
  const host = hostOf(url);
  const noScheme = url.replace(/^[a-z]+:\/\//i, "").toLowerCase();
  for (const r of list) {
    if (r.re) {
      if (r.re.test(url)) return true;
    } else if (r.host) {
      if (host === r.host || host.endsWith("." + r.host)) return true;
    } else if (r.prefix && noScheme.startsWith(r.prefix)) {
      return true;
    }
  }
  return false;
}

function buildRules(s) {
  return {
    never: parseRules(s.never),
    only: parseRules(s.only),
    immediate: parseRules(s.immediate),
  };
}

function delayMs(s) {
  const v = Math.max(0, Number(s.delay) || 0);
  if (s.delayUnit === "sec") return v * 1000;
  if (s.delayUnit === "hr") return v * 3_600_000;
  return v * 60_000;
}

// ---------------------------------------------------------------------------
// Tab helpers
// ---------------------------------------------------------------------------

function* browserWindows() {
  const e = Services.wm.getEnumerator("navigator:browser");
  while (e.hasMoreElements()) {
    const w = e.getNext();
    if (!w.closed && w.gBrowser) yield w;
  }
}

function tabUrl(tab) {
  return tab.linkedBrowser?.currentURI?.spec || "";
}

export function isDiscarded(tab) {
  return !tab.linkedPanel || tab.hasAttribute("pending") || tab.hasAttribute("discarded");
}

export function isProtected(tab) {
  try {
    return lazy.SessionStore.getCustomTabValue(tab, PROTECT_KEY) === "1";
  } catch (_) {
    return false;
  }
}

export function setProtected(tab, value) {
  try {
    if (value) lazy.SessionStore.setCustomTabValue(tab, PROTECT_KEY, "1");
    else lazy.SessionStore.deleteCustomTabValue(tab, PROTECT_KEY);
  } catch (_) {}
}

/** Cheap checks; null = can be discarded now */
function blocker(tab, s, now) {
  if (tab.selected || tab.closing) return "active";
  if (isDiscarded(tab)) return "discarded";
  const url = tabUrl(tab);
  if (!DISCARDABLE_URL_RE.test(url)) return "url";
  if (s.skipPinned && tab.pinned) return "pinned";
  if (s.skipAudible && tab.soundPlaying) return "audible";
  if (matchRules(url, rules.never)) return "never";
  if (s.mode === "list" && !matchRules(url, rules.only)) return "only";
  const last = Number.isFinite(tab.lastAccessed) ? tab.lastAccessed : now;
  if (last > now - delayMs(s)) return "recent";
  return null;
}

/** Page state that makes unloading unsafe: "form" | "notif" | false */
function blockedByPage(tab, s) {
  const browser = tab.linkedBrowser;
  if (!browser) return false;
  // Pages that would show a "leave page?" prompt are refused by discardBrowser()
  // itself (permitUnload "dontUnload"); browser.hasBeforeUnload is NOT used here
  // because most sites register a beforeunload listener without ever prompting.
  if (s.skipForm) {
    try {
      const state = JSON.parse(lazy.SessionStore.getTabState(tab));
      if (hasFormData(state.formdata)) return "form";
      const entry = state.entries?.[(state.index || 1) - 1];
      if (hasFormData(entry?.formdata)) return "form";
    } catch (_) {}
  }
  if (s.skipNotif) {
    try {
      const p = Services.perms.testPermissionFromPrincipal(
        browser.contentPrincipal,
        "desktop-notification"
      );
      if (p === Services.perms.ALLOW_ACTION) return "notif";
    } catch (_) {}
  }
  return false;
}

function hasFormData(fd) {
  if (!fd) return false;
  return ["id", "xpath"].some((k) => fd[k] && Object.keys(fd[k]).length);
}

/** Flush session state first (like Firefox's TabUnloader), then unload.
 *  Without force, Firefox itself refuses pages with beforeunload handlers. */
let lastDiscardError = "";

async function discardTab(tab) {
  try {
    // Firefox 160: tab.documentGlobal (ext-tabs.js uses it); ownerGlobal is the old name
    const gBrowser = (tab.documentGlobal ?? tab.ownerGlobal)?.gBrowser;
    if (!gBrowser) {
      lastDiscardError = "no gBrowser";
      return false;
    }
    if (tab.selected || isDiscarded(tab)) return false;
    // Flushing session state must never stall the scheduler
    await Promise.race([
      gBrowser.prepareDiscardBrowser?.(tab),
      new Promise((r) => setTimeout(r, 5000)),
    ]);
    if (!tab.isConnected || tab.selected || isDiscarded(tab)) return false;
    const ok = gBrowser.discardBrowser(tab);
    if (!ok) lastDiscardError = "discardBrowser refused (beforeunload prompt or dialog?)";
    return !!ok;
  } catch (e) {
    lastDiscardError = String(e?.stack || e).slice(0, 500);
    return false;
  }
}

function idleMs() {
  try {
    return Cc["@mozilla.org/widget/useridleservice;1"].getService(Ci.nsIUserIdleService).idleTime;
  } catch (_) {
    return Infinity;
  }
}

function isOffline() {
  try {
    return Services.io.offline || !Services.io.connectivity;
  } catch (_) {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

let timer = null;
let timerAt = Infinity;

function schedule(ms) {
  ms = Math.min(MAX_WAIT_MS, Math.max(MIN_WAIT_MS, ms));
  const at = Date.now() + ms;
  if (timer && timerAt <= at) return;
  if (timer) clearTimeout(timer);
  timerAt = at;
  timer = setTimeout(async () => {
    timer = null;
    timerAt = Infinity;
    let next = MAX_WAIT_MS;
    try {
      next = (await check()) ?? MAX_WAIT_MS;
    } catch (e) {
      console.error("Flarefox discard: check failed", e);
    }
    schedule(next);
  }, ms);
}

// Diagnostics: user_pref("flarefox.discard.debug", true) writes the result of every
// check to <profile>/flarefox-discard-debug.json
const DEBUG_PREF = "flarefox.discard.debug";
let checkSeq = 0;
function writeDebug(info) {
  if (!Services.prefs.getBoolPref(DEBUG_PREF, false)) return;
  IOUtils.writeJSON(PathUtils.join(PathUtils.profileDir, "flarefox-discard-debug.json"), {
    at: new Date().toISOString(),
    seq: checkSeq,
    lastDiscardError,
    settings,
    ...info,
  }).catch((e) => console.error("Flarefox discard debug", e));
}

/** One pass; returns ms until the next useful check */
async function check() {
  checkSeq++;
  const info = { reasons: {}, tabs: [], discarded: 0, failed: 0 };
  try {
    return await checkInner(info);
  } finally {
    writeDebug(info);
  }
}

async function checkInner(info) {
  const s = settings;
  if (!s.enabled) return (info.stop = "disabled"), undefined;
  if (s.skipOffline && isOffline()) return (info.stop = "offline"), undefined;
  if (s.onlyIdle && idleMs() < Math.max(15, s.idleTimeout) * 1000) {
    return (info.stop = "not idle"), undefined;
  }

  const now = Date.now();
  const loaded = [];
  for (const w of browserWindows()) {
    for (const tab of w.gBrowser.tabs) {
      if (!isDiscarded(tab)) loaded.push(tab);
    }
  }

  if (s.hidden) {
    for (const tab of loaded) {
      if (tab.hidden && !tab.selected && !isProtected(tab)) await discardTab(tab);
    }
  }

  info.loaded = loaded.length;
  if (loaded.length <= Math.max(0, s.minTabs)) return (info.stop = "minTabs"), undefined;

  let next;
  const candidates = [];
  for (const tab of loaded) {
    const b = blocker(tab, s, now);
    info.reasons[b ?? "candidate"] = (info.reasons[b ?? "candidate"] || 0) + 1;
    if (info.tabs.length < 60) {
      info.tabs.push({ url: tabUrl(tab).slice(0, 80), b, idle: Math.round((now - tab.lastAccessed) / 1000) });
    }
    if (b === null) candidates.push(tab);
    else if (b === "recent") {
      const due = tab.lastAccessed + delayMs(s) - now + 300;
      if (next === undefined || due < next) next = due;
    }
  }
  candidates.sort((a, b) => a.lastAccessed - b.lastAccessed);

  const max = Math.max(1, s.maxPerRun || 50);
  let count = 0;
  for (const tab of candidates) {
    if (count >= max) return MIN_WAIT_MS;
    const why = isProtected(tab) ? "protected" : blockedByPage(tab, s);
    if (why) {
      info.reasons[why] = (info.reasons[why] || 0) + 1;
      continue;
    }
    if (await discardTab(tab)) count++;
    else info.failed++;
  }
  info.discarded = count;
  info.next = next;
  return next;
}

// ---------------------------------------------------------------------------
// Window events
// ---------------------------------------------------------------------------

const newBgTabs = new WeakMap(); // tab -> created ts

function onTabSelect(e) {
  const s = settings;
  if (!s.enabled) return;
  schedule(delayMs(s) + 500);
  const prev = e.detail?.previousTab;
  if (!prev || !rules.immediate.length) return;
  setTimeout(() => {
    if (!prev.isConnected || prev.selected || isDiscarded(prev)) return;
    const url = tabUrl(prev);
    if (!matchRules(url, rules.immediate) || matchRules(url, rules.never)) return;
    if (s.skipAudible && prev.soundPlaying) return;
    if (isProtected(prev) || blockedByPage(prev, s)) return;
    discardTab(prev);
  }, IMMEDIATE_DELAY_MS);
}

function onTabOpen(e) {
  if (!settings.enabled || !settings.newBg) return;
  const tab = e.target;
  if (!tab.selected) newBgTabs.set(tab, Date.now());
}

function onTabAttrModified(e) {
  const tab = e.target;
  const created = newBgTabs.get(tab);
  if (created === undefined) return;
  if (Date.now() - created > NEW_BG_TAB_WINDOW_MS || tab.selected) {
    newBgTabs.delete(tab);
    return;
  }
  if (!e.detail?.changed?.includes("label")) return;
  const url = tabUrl(tab);
  if (!DISCARDABLE_URL_RE.test(url)) return;
  newBgTabs.delete(tab);
  if (matchRules(url, rules.never)) return;
  // let the page finish its first paint/title before unloading
  setTimeout(() => discardTab(tab), 300);
}

// ---------------------------------------------------------------------------
// Context menus
// ---------------------------------------------------------------------------

const IS_ZH = String(Services.locale.appLocaleAsBCP47 || "").toLowerCase().startsWith("zh");
const T = IS_ZH
  ? {
      openLinkDiscarded: "在新的休眠标签页中打开链接",
      protect: "不要自动休眠此标签页",
      neverSite: "永不休眠此网站",
      unloadNow: "立即休眠此标签页",
    }
  : {
      openLinkDiscarded: "Open Link in New Unloaded Tab",
      protect: "Don't Auto-Unload This Tab",
      neverSite: "Never Unload This Site",
      unloadNow: "Unload This Tab Now",
    };

function addSiteToNever(url) {
  const host = hostOf(url).replace(/^www\./, "");
  if (!host || matchRules(url, rules.never)) return;
  const cur = settings.never.trim();
  saveDiscardSettings({ ...settings, never: (cur ? cur + "\n" : "") + host });
}

function setupMenus(win) {
  const doc = win.document;
  const XUL = (tag, attrs) => {
    const el = doc.createXULElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };

  // Link context menu
  const ctx = doc.getElementById("contentAreaContextMenu");
  const after = doc.getElementById("context-openlinkintab");
  if (ctx && after && !doc.getElementById("flarefox-open-link-discarded")) {
    const item = XUL("menuitem", { id: "flarefox-open-link-discarded", label: T.openLinkDiscarded });
    item.addEventListener("command", () => {
      const cm = win.gContextMenu;
      if (!cm?.linkURL) return;
      const gBrowser = win.gBrowser;
      const sel = gBrowser.selectedTab;
      gBrowser.addTab(cm.linkURL, {
        createLazyBrowser: true,
        lazyTabTitle: cm.linkTextStr || cm.linkURL,
        inBackground: true,
        relatedToCurrent: true,
        index: sel.index + 1,
        userContextId: Number(sel.getAttribute("usercontextid") || 0),
        triggeringPrincipal: cm.principal || Services.scriptSecurityManager.getSystemPrincipal(),
      });
    });
    after.after(item);
    ctx.addEventListener("popupshowing", (e) => {
      if (e.target !== ctx) return;
      item.hidden = !settings.enabled || !win.gContextMenu?.onLink || win.gContextMenu?.onMailtoLink;
    });
  }

  // Tab context menu
  const tabMenu = doc.getElementById("tabContextMenu");
  if (tabMenu && !doc.getElementById("flarefox-tab-protect")) {
    const sep = XUL("menuseparator", { id: "flarefox-tab-sep" });
    const unload = XUL("menuitem", { id: "flarefox-tab-unload", label: T.unloadNow });
    const protect = XUL("menuitem", { id: "flarefox-tab-protect", label: T.protect, type: "checkbox" });
    const never = XUL("menuitem", { id: "flarefox-tab-never", label: T.neverSite });
    tabMenu.append(sep, unload, protect, never);
    const contextTabs = () => {
      const t = win.TabContextMenu?.contextTab;
      if (!t) return [];
      return t.multiselected ? win.gBrowser.selectedTabs : [t];
    };
    unload.addEventListener("command", () => contextTabs().forEach((t) => discardTab(t)));
    protect.addEventListener("command", () => {
      const tabs = contextTabs();
      const on = !tabs.every(isProtected);
      tabs.forEach((t) => setProtected(t, on));
    });
    never.addEventListener("command", () => contextTabs().forEach((t) => addSiteToNever(tabUrl(t))));
    tabMenu.addEventListener("popupshowing", (e) => {
      if (e.target !== tabMenu) return;
      const tabs = contextTabs();
      const hide = !settings.enabled || !tabs.length;
      for (const el of [sep, unload, protect, never]) el.hidden = hide;
      if (hide) return;
      // Firefox 160+ 的 menuitem 只看 [checked] 是否存在，checked="false" 也会显示为勾选
      protect.toggleAttribute("checked", tabs.every(isProtected));
      unload.disabled = tabs.every((t) => t.selected || isDiscarded(t));
      never.disabled = !tabs.some((t) => DISCARDABLE_URL_RE.test(tabUrl(t)));
    });
  }
}

// ---------------------------------------------------------------------------
// Unloaded mark on native tabs (Sidebery mark is handled by LeftChrome)
// ---------------------------------------------------------------------------

function updateMarkSheet() {
  const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
  const prev = Services.prefs.getStringPref(MARK_SHEET_PREF, "");
  if (prev) {
    try {
      const uri = Services.io.newURI(prev);
      if (sss.sheetRegistered(uri, sss.USER_SHEET)) sss.unregisterSheet(uri, sss.USER_SHEET);
    } catch (_) {}
    Services.prefs.clearUserPref(MARK_SHEET_PREF);
  }
  if (!settings.enabled || !settings.showMark || !settings.mark) return;
  const mark = settings.mark.replace(/["\\]/g, "");
  const css = `@-moz-document url("chrome://browser/content/browser.xhtml") {
.tabbrowser-tab[pending] .tab-label::before { content: "${mark} "; }
}`;
  const spec = "data:text/css;charset=utf-8," + encodeURIComponent(css);
  try {
    sss.loadAndRegisterSheet(Services.io.newURI(spec), sss.USER_SHEET);
    Services.prefs.setStringPref(MARK_SHEET_PREF, spec);
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

const attached = new WeakSet();
let initialized = false;
const changeListeners = new Set();

function init() {
  if (initialized) return;
  initialized = true;
  Services.prefs.addObserver(DISCARD_PREF, () => {
    settings = readDiscardSettings();
    rules = buildRules(settings);
    updateMarkSheet();
    for (const fn of changeListeners) {
      try {
        fn(settings);
      } catch (_) {}
    }
    if (settings.enabled) schedule(MIN_WAIT_MS);
  });
  updateMarkSheet();
  schedule(10_000);
}

export function attachWindow(win) {
  init();
  if (attached.has(win) || !win.gBrowser) return;
  attached.add(win);
  const tc = win.gBrowser.tabContainer;
  tc.addEventListener("TabSelect", onTabSelect);
  tc.addEventListener("TabOpen", onTabOpen);
  tc.addEventListener("TabAttrModified", onTabAttrModified);
  try {
    setupMenus(win);
  } catch (e) {
    console.error("Flarefox discard: menus", e);
  }
}

export function getDiscardSettings() {
  return settings;
}

/** fn(settings) on every settings change (used to sync the Sidebery mark) */
export function onDiscardSettingsChanged(fn) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}
