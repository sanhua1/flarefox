/* Flarefox: built-in new tab page (about:flarefox-newtab). Process-wide singleton.
 *
 * - Registers about:flarefox-newtab -> chrome://flarefox/content/newtab/newtab.html (privileged parent-process page,
 *   same mechanism as about:flarefox-history).
 * - It is a CHOICE, never forced (DECISIONS #22): Flarefox settings → "New tab" only makes the page available (enabled);
 *   the user picks it in Firefox Settings → Home → "New windows" / "New tabs" (FlarefoxNewTabPrefsPane adds the option),
 *   or answers "yes" when enabling. New tabs: AboutNewTab.newTabURL (also disables Activity Stream and keeps the URL bar
 *   empty + focused). New windows: browser.startup.homepage = about:flarefox-newtab, with that pref's own Firefox Sync
 *   switched off on this device while chosen (other devices may not have Flarefox).
 * - Data (DECISIONS #20):
 *     groups / shortcuts  → a native bookmark folder ("Other Bookmarks / Flarefox 主页"), synced by the Bookmarks engine
 *     settings            → pref flarefox.newtab.v1 (synced through FlarefoxSync)
 *     card / group styles → pref flarefox.newtab.styles.v1 keyed by bookmark guid (synced through FlarefoxSync)
 *     last group, wallpaper cache → unsynced (pref flarefox.newtab.local.v1 + <profile>/flarefox-newtab/)
 * - Wallpaper images are never synced, only their URL (DECISIONS #21); downloaded once, then read from disk.
 */

import {
  NEWTAB_PREF,
  NEWTAB_STYLES_PREF,
  NEWTAB_LOCAL_PREF,
  NEWTAB_DEFAULTS,
  normalizeNewtabConfig,
  normalizeStyles,
  normalizeCardStyle,
} from "chrome://flarefox/content/newtab/newtab-config.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AboutNewTab: "resource:///modules/AboutNewTab.sys.mjs",
  ExtensionSettingsStore: "resource://gre/modules/ExtensionSettingsStore.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  FlarefoxSync: "chrome://flarefox/content/modules/FlarefoxSync.sys.mjs",
});

export { NEWTAB_PREF, NEWTAB_STYLES_PREF, NEWTAB_DEFAULTS };
export const NEWTAB_URL = "about:flarefox-newtab";
const ABOUT_NAME = "flarefox-newtab";
const CHROME_URL = "chrome://flarefox/content/newtab/newtab.html";
const CID = Components.ID("{0c8f5a3e-2b7d-4e61-9a4f-3d6c1e8b7f52}");
const FOLDER_TITLES = ["Flarefox 主页", "Flarefox Home"];
const CACHE_DIR = "flarefox-newtab";

const isZh = () => (Services.locale.appLocaleAsBCP47 || "en").toLowerCase().startsWith("zh");

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function readJsonPref(pref) {
  try {
    return JSON.parse(Services.prefs.getStringPref(pref, "{}")) || {};
  } catch {
    return {};
  }
}

export function readConfig() {
  return normalizeNewtabConfig(readJsonPref(NEWTAB_PREF));
}

/** Merge `patch` into the settings; unknown fields already in the pref are kept (newer versions / sync). */
export function saveConfig(patch) {
  const raw = readJsonPref(NEWTAB_PREF);
  const next = normalizeNewtabConfig({ ...raw, ...patch });
  Services.prefs.setStringPref(NEWTAB_PREF, JSON.stringify({ ...raw, ...next }));
  return next;
}

export function readStyles() {
  return normalizeStyles(readJsonPref(NEWTAB_STYLES_PREF));
}

/** style === null → tombstone (keeps the deletion syncable). */
export function setStyles(entries) {
  const raw = readJsonPref(NEWTAB_STYLES_PREF);
  for (const [guid, style] of Object.entries(entries)) {
    raw[guid] = style === null ? null : normalizeCardStyle(style);
  }
  Services.prefs.setStringPref(NEWTAB_STYLES_PREF, JSON.stringify(raw));
}

export function readLocal() {
  const raw = readJsonPref(NEWTAB_LOCAL_PREF);
  return {
    lastGroup: typeof raw.lastGroup === "string" ? raw.lastGroup : "",
    localWallpaper: typeof raw.localWallpaper === "string" ? raw.localWallpaper : "",
    newTab: raw.newTab === true, // chosen as Firefox's new tab page on this device
    homepageSync: typeof raw.homepageSync === "boolean" ? raw.homepageSync : null, // saved sync flag of browser.startup.homepage
  };
}

export function saveLocal(patch) {
  const raw = readJsonPref(NEWTAB_LOCAL_PREF);
  Services.prefs.setStringPref(NEWTAB_LOCAL_PREF, JSON.stringify({ ...raw, ...patch }));
  return readLocal();
}

// ---------------------------------------------------------------------------
// about: page + new tab takeover
// ---------------------------------------------------------------------------

class AboutFlarefoxNewTab {
  QueryInterface = ChromeUtils.generateQI(["nsIAboutModule"]);
  newChannel(uri, loadInfo) {
    const channel = Services.io.newChannelFromURIWithLoadInfo(Services.io.newURI(CHROME_URL), loadInfo);
    channel.originalURI = uri;
    return channel;
  }
  getURIFlags() {
    return Ci.nsIAboutModule.ALLOW_SCRIPT | Ci.nsIAboutModule.IS_SECURE_CHROME_UI;
  }
  getChromeURI() {
    return Services.io.newURI(CHROME_URL);
  }
}

function registerAboutPage() {
  const contract = `@mozilla.org/network/protocol/about;1?what=${ABOUT_NAME}`;
  const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
  if (registrar.isContractIDRegistered(contract)) return false;
  const module = new AboutFlarefoxNewTab();
  registrar.registerFactory(CID, "Flarefox new tab page", contract, {
    QueryInterface: ChromeUtils.generateQI(["nsIFactory"]),
    createInstance(iid) {
      return module.QueryInterface(iid);
    },
  });
  return true;
}

// ---------------------------------------------------------------------------
// Choice: Firefox's "New tabs" / "New windows" (DECISIONS #22 — a choice, never forced)
// ---------------------------------------------------------------------------

const HOMEPAGE_PREF = "browser.startup.homepage";
const HOMEPAGE_SYNC_PREF = "services.sync.prefs.sync.browser.startup.homepage";
const NEWTAB_ENABLED_PREF = "browser.newtabpage.enabled";
const URL_OVERRIDES = "url_overrides";
const NEW_TAB_KEY = "newTabURL";
const PREF_SETTING_TYPE = "prefs";
const HOMEPAGE_OVERRIDE_KEY = "homepage_override";

const flarefoxOff = () => Services.prefs.getBoolPref("flarefox.disabled", false);

/** The page is offered as a choice (Flarefox settings → New tab). */
export function isEnabled() {
  return readConfig().enabled && !flarefoxOff();
}

/** What Firefox currently uses on this device. */
export function getChoice() {
  return {
    newTab: isEnabled() && readLocal().newTab,
    newWindow: Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL,
  };
}

let applying = false;
let syncingChoice = 0; // > 0 while mirroring local ↔ synced choice flags (prevents observer loops)

/** Point AboutNewTab at our page when chosen, give it back otherwise (only touches it when we own the override). */
function applyNewTab() {
  const want = isEnabled() && readLocal().newTab;
  const AboutNewTab = lazy.AboutNewTab;
  applying = true;
  try {
    if (want) {
      if (AboutNewTab.newTabURL !== NEWTAB_URL) AboutNewTab.newTabURL = NEWTAB_URL;
    } else if (AboutNewTab.newTabURL === NEWTAB_URL) {
      AboutNewTab.resetNewTabURL();
    }
  } finally {
    applying = false;
  }
}

/** Same low-level call Firefox Settings uses when the user picks "Firefox Home" over an extension. */
async function deselectExtension(type, key) {
  try {
    await lazy.ExtensionSettingsStore.initialize();
    if (lazy.ExtensionSettingsStore.getSetting(type, key)?.id) lazy.ExtensionSettingsStore.select(null, type, key);
  } catch (e) {
    console.error("[FlarefoxNewTab] deselect extension failed", type, key, e);
  }
}

/** Use (or stop using) the Flarefox page for new tabs on this device (and sync the choice to other Flarefox devices). */
export function setNewTabChoice(on, { sync = true } = {}) {
  const want = !!on;
  if (!want) {
    // Synchronous for "off": callers (e.g. Firefox Settings drop-down) release before applying another choice.
    saveLocal({ newTab: false });
    applyNewTab();
    if (sync && readConfig().useAsNewTab) {
      syncingChoice++;
      try {
        saveConfig({ useAsNewTab: false });
      } finally {
        syncingChoice--;
      }
    }
    return Promise.resolve();
  }
  return (async () => {
    syncingChoice++;
    try {
      if (sync) {
        const cfg = readConfig();
        if (!cfg.enabled || !cfg.useAsNewTab) saveConfig({ enabled: true, useAsNewTab: true });
      }
      await deselectExtension(URL_OVERRIDES, NEW_TAB_KEY);
      Services.prefs.setBoolPref(NEWTAB_ENABLED_PREF, true);
      saveLocal({ newTab: true });
      applyNewTab();
    } finally {
      syncingChoice--;
    }
  })();
}

/** Use (or stop using) the Flarefox page for new windows (Firefox's homepage pref, synced via FlarefoxSync only). */
export async function setNewWindowChoice(on, { sync = true } = {}) {
  const want = !!on;
  syncingChoice++;
  try {
    if (want) {
      if (sync) {
        const cfg = readConfig();
        if (!cfg.enabled || !cfg.useAsHomepage) saveConfig({ enabled: true, useAsHomepage: true });
      }
      await deselectExtension(PREF_SETTING_TYPE, HOMEPAGE_OVERRIDE_KEY);
      Services.prefs.setStringPref(HOMEPAGE_PREF, NEWTAB_URL);
    } else {
      if (Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL) Services.prefs.clearUserPref(HOMEPAGE_PREF);
      if (sync && readConfig().useAsHomepage) saveConfig({ useAsHomepage: false });
    }
    updateHomepageSync();
  } finally {
    syncingChoice--;
  }
}

/**
 * While the homepage is our page, don't sync that pref from this device (a device without Flarefox would get a
 * broken page). The previous sync flag is remembered and restored when the homepage changes away.
 */
function updateHomepageSync() {
  const ours = Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL;
  const saved = readLocal().homepageSync;
  if (ours && saved === null) {
    saveLocal({ homepageSync: Services.prefs.getBoolPref(HOMEPAGE_SYNC_PREF, true) });
    Services.prefs.setBoolPref(HOMEPAGE_SYNC_PREF, false);
  } else if (!ours && saved !== null) {
    Services.prefs.setBoolPref(HOMEPAGE_SYNC_PREF, saved);
    saveLocal({ homepageSync: null });
  }
}

/** Page no longer offered (Flarefox setting off / Flarefox turned off): give both choices back to Firefox. */
function releaseChoices({ clearSynced = false } = {}) {
  syncingChoice++;
  try {
    if (readLocal().newTab) saveLocal({ newTab: false });
    if (Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL) Services.prefs.clearUserPref(HOMEPAGE_PREF);
    applyNewTab();
    updateHomepageSync();
    if (clearSynced) {
      const cfg = readConfig();
      if (cfg.useAsNewTab || cfg.useAsHomepage) saveConfig({ useAsNewTab: false, useAsHomepage: false });
    }
  } finally {
    syncingChoice--;
  }
}

/** Apply synced useAsNewTab / useAsHomepage choices locally (only affects devices with Flarefox installed). */
function applySyncedChoices() {
  if (!isEnabled()) {
    releaseChoices({ clearSynced: !flarefoxOff() });
    return;
  }
  const cfg = readConfig();
  if (cfg.useAsNewTab !== readLocal().newTab) {
    setNewTabChoice(cfg.useAsNewTab, { sync: false }).catch((e) => console.error("[FlarefoxNewTab] sync newTab failed", e));
  }
  const oursHome = Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL;
  if (cfg.useAsHomepage !== oursHome) {
    setNewWindowChoice(cfg.useAsHomepage, { sync: false }).catch((e) => console.error("[FlarefoxNewTab] sync homepage failed", e));
  }
}

/** Called when Flarefox starts in the "off" state (flarefox.disabled): the page must not stay chosen. */
export function onFlarefoxDisabled() {
  try {
    if (Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL) Services.prefs.clearUserPref(HOMEPAGE_PREF);
    updateHomepageSync();
  } catch (e) {
    console.error("[FlarefoxNewTab] release on disable failed", e);
  }
}

/** Ask after the user turns the page on in Flarefox settings (DECISIONS #22). Returns true if chosen now. */
export async function askToUse(win) {
  const zh = isZh();
  const title = zh ? "Flarefox 新标签页" : "Flarefox new tab page";
  // dev/check hook: flarefox.dev.newtabAskAnswer = "yes" | "no" answers without a modal prompt
  const devAnswer = Services.prefs.getStringPref("flarefox.dev.newtabAskAnswer", "");
  const ask = (w, t, text) => (devAnswer ? devAnswer === "yes" : Services.prompt.confirm(w, t, text));
  const yes = ask(
    win,
    title,
    zh
      ? "要把 Firefox 的“新窗口”和“新标签页”都设为 Flarefox 新标签页吗？"
      : "Use the Flarefox new tab page for Firefox's new windows and new tabs?"
  );
  if (yes) {
    await setNewTabChoice(true);
    await setNewWindowChoice(true);
  } else if (!devAnswer) {
    Services.prompt.alert(
      win,
      title,
      zh
        ? "Flarefox 新标签页已启用，但目前还没有生效。\n以后可以在 Firefox 设置 → 主页与启动 → “新窗口”“新标签页”里选择它。"
        : "The Flarefox new tab page is enabled but not in use yet.\nYou can pick it later in Firefox Settings → Home → “New windows” / “New tabs”."
    );
  }
  return yes;
}

let initialized = false;

/** Called from every window (LeftChrome bindFlarefoxModules); idempotent. Returns true on first registration. */
export function init() {
  const registered = registerAboutPage();
  if (initialized) return registered;
  initialized = true;
  const guard = (fn) => () => {
    try {
      fn();
    } catch (e) {
      console.error("[FlarefoxNewTab]", e);
    }
  };
  guard(() => {
    if (!readConfig().enabled) {
      releaseChoices({ clearSynced: !flarefoxOff() });
    } else {
      // 升级迁移：旧版本只在本地保存了选择，首次升级到支持同步的版本时补写入同步字段（等待首次云端拉取时不抢写）
      let awaiting = false;
      try {
        awaiting = lazy.FlarefoxSync.isAwaitingInitialPull();
      } catch (_) {}
      const raw = readJsonPref(NEWTAB_PREF);
      const patch = {};
      if (!awaiting) {
        if (!("useAsNewTab" in raw) && readLocal().newTab) patch.useAsNewTab = true;
        if (!("useAsHomepage" in raw) && Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL) patch.useAsHomepage = true;
      }
      if (Object.keys(patch).length) {
        syncingChoice++;
        try {
          saveConfig(patch);
        } finally {
          syncingChoice--;
        }
      }
      applyNewTab();
      updateHomepageSync();
      applySyncedChoices();
    }
  })();
  // enabled / useAsNewTab / useAsHomepage switched (here or by sync from another device)
  Services.prefs.addObserver(
    NEWTAB_PREF,
    guard(() => {
      if (syncingChoice) return;
      applySyncedChoices();
    })
  );
  Services.prefs.addObserver(
    HOMEPAGE_PREF,
    guard(() => {
      updateHomepageSync();
      if (syncingChoice || !isEnabled()) return;
      const ours = Services.prefs.getStringPref(HOMEPAGE_PREF, "") === NEWTAB_URL;
      if (readConfig().useAsHomepage !== ours) {
        syncingChoice++;
        try {
          saveConfig({ useAsHomepage: ours });
        } finally {
          syncingChoice--;
        }
      }
    })
  );
  // Someone else (a new tab extension) took over → yield. A plain reset back to about:newtab while we're chosen
  // (e.g. Firefox's url_overrides machinery after deselecting an extension) is not a takeover → re-apply.
  Services.obs.addObserver(
    guard(() => {
      if (applying || !readLocal().newTab || !isEnabled()) return;
      const A = lazy.AboutNewTab;
      if (A.newTabURL === NEWTAB_URL) return;
      if (!A.newTabURLOverridden) applyNewTab();
      else setNewTabChoice(false);
    }),
    "newtab-url-changed"
  );
  // Firefox Settings → Home: add the "Flarefox new tab page" option to both drop-downs
  guard(() => ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxNewTabPrefsPane.sys.mjs").init())();
  return registered;
}

// ---------------------------------------------------------------------------
// Bookmark folder: groups and shortcuts
// ---------------------------------------------------------------------------

async function folderExists(guid) {
  if (!guid) return false;
  const item = await lazy.PlacesUtils.bookmarks.fetch(guid);
  return !!item && item.type === lazy.PlacesUtils.bookmarks.TYPE_FOLDER;
}

/** Find the folder: synced guid first, then by title under Other Bookmarks. Never creates. */
export async function findFolder() {
  const { folderGuid } = readConfig();
  if (await folderExists(folderGuid)) return folderGuid;
  const PU = lazy.PlacesUtils;
  const tree = await PU.promiseBookmarksTree(PU.bookmarks.unfiledGuid);
  const hit = (tree?.children || []).find((c) => c.type === PU.TYPE_X_MOZ_PLACE_CONTAINER && FOLDER_TITLES.includes(c.title));
  if (hit) {
    saveConfig({ folderGuid: hit.guid });
    return hit.guid;
  }
  return "";
}

export async function ensureFolder() {
  const found = await findFolder();
  if (found) return found;
  const PU = lazy.PlacesUtils;
  const folder = await PU.bookmarks.insert({
    parentGuid: PU.bookmarks.unfiledGuid,
    type: PU.bookmarks.TYPE_FOLDER,
    title: isZh() ? FOLDER_TITLES[0] : FOLDER_TITLES[1],
  });
  saveConfig({ folderGuid: folder.guid });
  return folder.guid;
}

/**
 * Everything the page renders.
 * @returns {Promise<{folderGuid:string, groups:Array<{guid,title,style,items:Array<{guid,title,url,style}>}>}>}
 * Bookmarks lying directly in the root folder form a virtual first group (guid = folder guid).
 */
export async function getGroups() {
  const folderGuid = await findFolder();
  if (!folderGuid) return { folderGuid: "", groups: [] };
  const PU = lazy.PlacesUtils;
  const styles = readStyles();
  const tree = await PU.promiseBookmarksTree(folderGuid);
  const toItem = (n) => ({ guid: n.guid, title: n.title || "", url: n.uri, style: styles[n.guid] || null });
  const groups = [];
  const loose = [];
  for (const child of tree?.children || []) {
    if (child.type === PU.TYPE_X_MOZ_PLACE_CONTAINER) {
      groups.push({
        guid: child.guid,
        title: child.title || "",
        style: styles[child.guid] || null,
        items: (child.children || []).filter((n) => n.type === PU.TYPE_X_MOZ_PLACE && n.uri).map(toItem),
      });
    } else if (child.type === PU.TYPE_X_MOZ_PLACE && child.uri) {
      loose.push(toItem(child));
    }
  }
  if (loose.length) groups.unshift({ guid: folderGuid, title: isZh() ? "未分组" : "Ungrouped", style: null, items: loose, loose: true });
  return { folderGuid, groups };
}

export async function addGroup(title, icon = "folder") {
  const parentGuid = await ensureFolder();
  const PU = lazy.PlacesUtils;
  const folder = await PU.bookmarks.insert({ parentGuid, type: PU.bookmarks.TYPE_FOLDER, title: String(title).slice(0, 100) });
  setStyles({ [folder.guid]: { icon } });
  return folder.guid;
}

export async function updateGroup(guid, { title, icon }) {
  if (typeof title === "string") await lazy.PlacesUtils.bookmarks.update({ guid, title: title.slice(0, 100) });
  if (typeof icon === "string") setStyles({ [guid]: { icon } });
}

export async function removeGroup(guid) {
  const PU = lazy.PlacesUtils;
  const tree = await PU.promiseBookmarksTree(guid);
  const tomb = { [guid]: null };
  for (const c of tree?.children || []) tomb[c.guid] = null;
  await PU.bookmarks.remove(guid);
  setStyles(tomb);
}

export async function moveGroup(guid, index) {
  await lazy.PlacesUtils.bookmarks.update({ guid, index });
}

export async function addItem(groupGuid, { title, url, style }) {
  const PU = lazy.PlacesUtils;
  const bm = await PU.bookmarks.insert({ parentGuid: groupGuid, url, title: String(title || url).slice(0, 200) });
  if (style) setStyles({ [bm.guid]: style });
  return bm.guid;
}

export async function updateItem(guid, { title, url, style }) {
  const info = { guid };
  if (typeof title === "string") info.title = title.slice(0, 200);
  if (typeof url === "string") info.url = url;
  if (Object.keys(info).length > 1) await lazy.PlacesUtils.bookmarks.update(info);
  if (style !== undefined) setStyles({ [guid]: style });
}

export async function removeItem(guid) {
  await lazy.PlacesUtils.bookmarks.remove(guid);
  setStyles({ [guid]: null });
}

/** Move a shortcut to `index` inside `groupGuid` (same or another group). */
export async function moveItem(guid, groupGuid, index) {
  await lazy.PlacesUtils.bookmarks.update({ guid, parentGuid: groupGuid, index });
}

// ---------------------------------------------------------------------------
// Bulk add (no UI; used by dev tools such as tools/newtab/itab-to-eval.mjs)
// ---------------------------------------------------------------------------

/**
 * Append groups with their shortcuts and styles (existing groups are left alone).
 * @param {Array<{title, style, items: Array<{title, url, style}>}>} groups
 */
export async function importGroups(groups) {
  const parentGuid = await ensureFolder();
  const PU = lazy.PlacesUtils;
  const styleEntries = {};
  let items = 0;
  for (const group of groups) {
    const inserted = await PU.bookmarks.insertTree({
      guid: parentGuid,
      children: [
        {
          type: PU.bookmarks.TYPE_FOLDER,
          title: group.title,
          children: group.items.map((i) => ({ url: i.url, title: i.title })),
        },
      ],
    });
    // insertTree returns folder + children in tree order
    const [folder, ...children] = inserted;
    if (group.style) styleEntries[folder.guid] = group.style;
    children.forEach((bm, i) => {
      if (group.items[i]?.style) styleEntries[bm.guid] = group.items[i].style;
    });
    items += children.length;
  }
  setStyles(styleEntries);
  return { groups: groups.length, items };
}

// ---------------------------------------------------------------------------
// Icon library index (<profile>/flarefox-newtab/icon-index.json) — see newtab/icon-library.mjs, DECISIONS #24.
// Only the two index files are downloaded (weekly); the icons themselves are plain CDN links in the page.
// ---------------------------------------------------------------------------

const ICON_INDEX_FILE = "icon-index.json";
const ICON_INDEX_MAX_AGE = 7 * 24 * 3600 * 1000;
let iconIndexPromise = null;

async function fetchIconIndex() {
  const L = ChromeUtils.importESModule("chrome://flarefox/content/newtab/icon-library.mjs");
  const get = async (url) => {
    const res = await fetch(url, { credentials: "omit" });
    if (!res.ok) throw new Error(url + " → HTTP " + res.status);
    return res.json();
  };
  const [si, di] = await Promise.all([get(L.SI_INDEX_URL), get(L.DI_INDEX_URL)]);
  const index = L.buildIconIndex(si, di);
  if (Object.keys(index.si.slugs).length < 100) throw new Error("icon index looks empty");
  await IOUtils.makeDirectory(cacheDir(), { ignoreExisting: true });
  await IOUtils.writeJSON(PathUtils.join(cacheDir(), ICON_INDEX_FILE), { fetched: Date.now(), index });
  return index;
}

async function loadIconIndex() {
  let cached = null;
  try {
    cached = await IOUtils.readJSON(PathUtils.join(cacheDir(), ICON_INDEX_FILE));
  } catch {}
  if (cached?.index) {
    // stale → keep using it, refresh in the background for the next page
    if (Date.now() - (cached.fetched || 0) > ICON_INDEX_MAX_AGE) fetchIconIndex().catch((e) => console.warn("[FlarefoxNewTab] icon index refresh", e));
    return cached.index;
  }
  try {
    return await fetchIconIndex();
  } catch (e) {
    console.warn("[FlarefoxNewTab] icon index", e);
    iconIndexPromise = null; // offline: try again on the next page
    return null;
  }
}

/** Compact icon library index, or null when it never could be downloaded. Shared by all new tab pages. */
export function getIconIndex() {
  return (iconIndexPromise ||= loadIconIndex());
}

// ---------------------------------------------------------------------------
// Wallpaper cache (<profile>/flarefox-newtab/)
// ---------------------------------------------------------------------------

function cacheDir() {
  return PathUtils.join(PathUtils.profileDir, CACHE_DIR);
}

/** File name for a cache key (FNV-1a, two seeds → 64 bits; only a handful of files exist). */
function cacheName(key) {
  const fnv = (seed) => {
    let h = seed;
    for (const ch of String(key)) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  return fnv(0x811c9dc5) + fnv(0x01234567) + ".img";
}

// "Baked" wallpaper: the last screen-sized (and blurred) rendering of the image wallpaper, so a new tab can show it
// without decoding the original (a 5600×3200 JPEG took ~300 ms per tab). One file; what it was made from is kept in
// the local pref: { key, size: "WxH:blur" }.
const BAKED_FILE = "baked.jpg";

/** The baked rendering of wallpaper `key`, or null: { bytes, size }. */
export async function readBakedWallpaper(key) {
  try {
    const meta = readJsonPref(NEWTAB_LOCAL_PREF).baked;
    if (!meta || meta.key !== key) return null;
    const path = PathUtils.join(cacheDir(), BAKED_FILE);
    if (!(await IOUtils.exists(path))) return null;
    return { bytes: await IOUtils.read(path), size: String(meta.size || "") };
  } catch {
    return null;
  }
}

export async function writeBakedWallpaper(key, size, bytes) {
  const dir = cacheDir();
  await IOUtils.makeDirectory(dir, { ignoreExisting: true });
  await IOUtils.write(PathUtils.join(dir, BAKED_FILE), bytes);
  const raw = readJsonPref(NEWTAB_LOCAL_PREF);
  Services.prefs.setStringPref(NEWTAB_LOCAL_PREF, JSON.stringify({ ...raw, baked: { key, size } }));
}

/** Cached bytes for a wallpaper key (URL or "local"), or null. */
export async function readWallpaperCache(key) {
  try {
    const path = PathUtils.join(cacheDir(), cacheName(key));
    if (!(await IOUtils.exists(path))) return null;
    const meta = readJsonPref(NEWTAB_LOCAL_PREF).cacheTypes || {};
    return { bytes: await IOUtils.read(path), type: meta[key] || "image/jpeg" };
  } catch {
    return null;
  }
}

/** Store bytes for `key`; keeps only the most recent few files. */
export async function writeWallpaperCache(key, bytes, type) {
  const dir = cacheDir();
  await IOUtils.makeDirectory(dir, { ignoreExisting: true });
  const name = cacheName(key);
  await IOUtils.write(PathUtils.join(dir, name), bytes);
  const raw = readJsonPref(NEWTAB_LOCAL_PREF);
  const types = raw.cacheTypes || {};
  const order = (raw.cacheOrder || []).filter((k) => k !== key);
  types[key] = type || "image/jpeg";
  order.push(key);
  while (order.length > 4) {
    const old = order.shift();
    delete types[old];
    try {
      await IOUtils.remove(PathUtils.join(dir, cacheName(old)));
    } catch {}
  }
  Services.prefs.setStringPref(NEWTAB_LOCAL_PREF, JSON.stringify({ ...raw, cacheTypes: types, cacheOrder: order }));
}
