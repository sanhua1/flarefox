/* Flarefox: sync pinned tabs across devices (v0.7.34) through the settings sync (FlarefoxSync, pref flarefox.pinned.v1).
 * Pure rules live in pin-sync-logic.mjs (unit-tested); this file only talks to tabs. Decisions (user, 2026-12-04):
 *   - another device unpins → here the tab is unpinned too, but stays open (never closed)
 *   - the synced address is the one at pin time (kept per tab in SessionStore "flarefox-pin-url")
 *   - tabs arriving from another device are lazy (load when first selected)
 *   - they go to the main window (the oldest non-private browser window)
 *   - order is synced
 * Local switch (not synced): flarefox.pinSync.enabled (default true).
 *
 * Writes from this device are event-driven only (pin / unpin / close / move). A tab that disappears without an event
 * (window closed, browser quit) is NOT a deletion — otherwise a fresh start or a closed second window would wipe
 * every other device's pinned tabs.
 */
import {
  isSyncableUrl,
  parseEntries,
  serializeEntries,
  markPinned,
  markUnpinned,
  setOrders,
  seedEntries,
  planApply,
} from "chrome://flarefox/content/modules/pin-sync-logic.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  FlarefoxSync: "chrome://flarefox/content/modules/FlarefoxSync.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});

export const PINNED_PREF = "flarefox.pinned.v1";
export const PIN_SYNC_ENABLED_PREF = "flarefox.pinSync.enabled";
const PIN_URL_KEY = "flarefox-pin-url";

let applying = 0; // > 0 while we change tabs ourselves: their events are not user actions
let lastWritten = null;
let ready = false; // after the session is restored
let applyTimer = 0;
const windows = new Set();

function enabled() {
  try {
    return Services.prefs.getBoolPref(PIN_SYNC_ENABLED_PREF, true);
  } catch (_) {
    return true;
  }
}

function readEntries() {
  return parseEntries(Services.prefs.getStringPref(PINNED_PREF, ""));
}

function writeEntries(entries) {
  const text = serializeEntries(entries);
  if (Services.prefs.getStringPref(PINNED_PREF, "") === text) return;
  lastWritten = text;
  Services.prefs.setStringPref(PINNED_PREF, text);
}

function isUsableWindow(win) {
  return !!win && !win.closed && !!win.gBrowser && !lazy.PrivateBrowsingUtils.isWindowPrivate(win);
}

function browserWindows() {
  const out = [];
  const e = Services.wm.getEnumerator("navigator:browser"); // oldest first
  while (e.hasMoreElements()) {
    const w = e.getNext();
    if (isUsableWindow(w)) out.push(w);
  }
  return out;
}

/** The sync address of a pinned tab: remembered at pin time; older pinned tabs adopt their current address once. */
function pinUrlOf(tab) {
  let url = "";
  try {
    url = lazy.SessionStore.getCustomTabValue(tab, PIN_URL_KEY) || "";
  } catch (_) {}
  if (url) return url;
  url = tab.linkedBrowser?.currentURI?.spec || "";
  if (isSyncableUrl(url)) rememberPinUrl(tab, url);
  return url;
}

function rememberPinUrl(tab, url) {
  try {
    lazy.SessionStore.setCustomTabValue(tab, PIN_URL_KEY, url);
  } catch (_) {}
}

function forgetPinUrl(tab) {
  try {
    lazy.SessionStore.deleteCustomTabValue(tab, PIN_URL_KEY);
  } catch (_) {}
}

const pinnedTabs = (win) => Array.from(win.gBrowser.tabs).filter((t) => t.pinned && !t.closing);
// Firefox 160+: a tab's window is tab.documentGlobal (ownerGlobal does not reach gBrowser)
const winOf = (tab) => tab.documentGlobal || tab.ownerGlobal;

// ---------------------------------------------------------------------------
// local → pref
// ---------------------------------------------------------------------------

function onPinned(e) {
  if (applying || !ready || !enabled()) return;
  const tab = e.target;
  const win = winOf(tab);
  const url = tab.linkedBrowser?.currentURI?.spec || "";
  if (!isSyncableUrl(url)) return;
  rememberPinUrl(tab, url);
  const entries = readEntries();
  const tabs = pinnedTabs(win);
  markPinned(entries, url, tab.label, tabs.indexOf(tab));
  setOrders(entries, tabs.map(pinUrlOf));
  writeEntries(entries);
}

function onUnpinned(e) {
  if (applying || !ready || !enabled()) return;
  const tab = e.target;
  const url = pinUrlOf(tab);
  forgetPinUrl(tab);
  const entries = readEntries();
  if (markUnpinned(entries, url)) writeEntries(entries);
}

function onClose(e) {
  if (applying || !ready || !enabled()) return;
  const tab = e.target;
  if (!tab.pinned) return;
  const win = winOf(tab);
  const url = pinUrlOf(tab);
  // closing the whole window (its last tab) is not "unpin": wait a moment to see whether the window goes away
  lazy.setTimeout(() => {
    if (win.closed || !win.gBrowser || !win.gBrowser.tabs.length) return;
    const entries = readEntries();
    if (markUnpinned(entries, url)) writeEntries(entries);
  }, 500);
}

function onMove(e) {
  if (applying || !ready || !enabled()) return;
  const tab = e.target;
  if (!tab.pinned) return;
  const entries = readEntries();
  if (setOrders(entries, pinnedTabs(winOf(tab)).map(pinUrlOf))) writeEntries(entries);
}

// ---------------------------------------------------------------------------
// pref → local
// ---------------------------------------------------------------------------

/** Make the local pinned tabs match the map (open missing ones lazily, unpin tombstoned ones, reorder). */
export function applyNow() {
  if (!ready || !enabled()) return null;
  const wins = browserWindows();
  const main = wins[0];
  if (!main) return null;
  const entries = readEntries();
  const all = wins.flatMap((w) => pinnedTabs(w).map((tab) => ({ tab, url: pinUrlOf(tab) })));
  const plan = planApply(entries, all.map((x) => x.url));
  const result = { opened: 0, unpinned: 0, moved: 0 };
  applying++;
  try {
    for (const { tab, url } of all) {
      if (plan.unpin.includes(url)) {
        winOf(tab).gBrowser.unpinTab(tab);
        forgetPinUrl(tab);
        result.unpinned++;
      }
    }
    const gBrowser = main.gBrowser;
    const sys = Services.scriptSecurityManager.getSystemPrincipal();
    for (const { url, title } of plan.open) {
      try {
        const tab = gBrowser.addTrustedTab(url, {
          createLazyBrowser: true,
          lazyTabTitle: title || url,
          inBackground: true,
          skipAnimation: true,
          triggeringPrincipal: sys,
        });
        gBrowser.pinTab(tab);
        rememberPinUrl(tab, url);
        result.opened++;
      } catch (e) {
        console.error("[FlarefoxPinSync] open failed", url, e);
      }
    }
    // order: the main window's synced pinned tabs follow the map; pinned tabs the map does not know stay after them
    const byUrl = new Map(pinnedTabs(main).map((tab) => [pinUrlOf(tab), tab]));
    let index = 0;
    for (const url of plan.order) {
      const tab = byUrl.get(url);
      if (!tab) continue;
      if (tab.index !== index) {
        gBrowser.moveTabTo(tab, { tabIndex: index });
        result.moved++;
      }
      index++;
    }
  } finally {
    applying--;
  }
  return result;
}

function scheduleApply(delay = 300) {
  if (applyTimer) lazy.clearTimeout(applyTimer);
  applyTimer = lazy.setTimeout(() => {
    applyTimer = 0;
    try {
      applyNow();
    } catch (e) {
      console.error("[FlarefoxPinSync] apply failed", e);
    }
  }, delay);
}

// ---------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------

let initialized = false;
let waitingForPull = false;

/** After the session is restored: record pinned tabs the map does not know yet, then apply the map. */
function start() {
  if (!enabled()) return;
  // 新装 / 重装且已登录同步但尚未完成首次云端拉取时：先等云端固定标签页和墓碑落地，再合并本机固定标签页
  try {
    const sync = lazy.FlarefoxSync;
    if (sync.isAwaitingInitialPull() && sync.getStatus().state === "ok") {
      if (!waitingForPull) {
        waitingForPull = true;
        const off = sync.onHydrated(() => {
          waitingForPull = false;
          off();
          if (ready && enabled()) start();
        });
      }
      return;
    }
  } catch (_) {}
  const entries = readEntries();
  const tabs = browserWindows().flatMap((w) => pinnedTabs(w).map((tab, i) => ({ url: pinUrlOf(tab), title: tab.label, order: i })));
  if (seedEntries(entries, tabs) || !Services.prefs.prefHasUserValue(PINNED_PREF)) writeEntries(entries);
  scheduleApply(0);
}

/** Per window (LeftChrome calls this for every browser window). */
export function initPinSync(win) {
  if (!isUsableWindow(win) || windows.has(win)) return;
  windows.add(win);
  const box = win.gBrowser.tabContainer;
  box.addEventListener("TabPinned", onPinned);
  box.addEventListener("TabUnpinned", onUnpinned);
  box.addEventListener("TabClose", onClose);
  box.addEventListener("TabMove", onMove);
  win.addEventListener("unload", () => windows.delete(win), { once: true });

  if (initialized) return;
  initialized = true;
  // a change we did not write = the settings sync applied another device's data
  Services.prefs.addObserver(PINNED_PREF, {
    observe() {
      if (Services.prefs.getStringPref(PINNED_PREF, "") === lastWritten) return;
      scheduleApply();
    },
  });
  Services.prefs.addObserver(PIN_SYNC_ENABLED_PREF, { observe: () => ready && start() });
  lazy.SessionStore.promiseAllWindowsRestored
    .then(() => {
      ready = true;
      start();
    })
    .catch((e) => console.error("[FlarefoxPinSync] init failed", e));
}
