/* Flarefox: full-page history (about:flarefox-history).
 *
 * - Registers about:flarefox-history -> chrome://flarefox/content/history/history.html
 *   as a privileged parent-process page (same mechanism as about:preferences).
 * - Data API used by the page: visits by range via SQL, search, deletion.
 * - Takeover settings: JSON pref "flarefox.history.v1".
 */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  PlacesUIUtils: "moz-src:///browser/components/places/PlacesUIUtils.sys.mjs",
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
});

export const HISTORY_PREF = "flarefox.history.v1";
export const HISTORY_URL = "about:flarefox-history";
const ABOUT_NAME = "flarefox-history";
const CHROME_URL = "chrome://flarefox/content/history/history.html";
const CID = Components.ID("{6f1d3c62-7a5e-4f0b-9c2a-5e8b1d7f4a31}");

export const HISTORY_DEFAULTS = Object.freeze({
  takeSidebar: true,
  takeLibrary: true,
  takeToolbarBtn: true,
  sideberyBtn: true,
});

export function readHistorySettings() {
  let stored = {};
  try {
    stored = JSON.parse(Services.prefs.getStringPref(HISTORY_PREF, "{}")) || {};
  } catch (_) {}
  const out = { ...HISTORY_DEFAULTS };
  for (const key of Object.keys(HISTORY_DEFAULTS)) {
    if (typeof stored[key] === "boolean") out[key] = stored[key];
  }
  return out;
}

export function saveHistorySettings(next) {
  const clean = { ...HISTORY_DEFAULTS };
  for (const key of Object.keys(HISTORY_DEFAULTS)) {
    if (typeof next?.[key] === "boolean") clean[key] = next[key];
  }
  Services.prefs.setStringPref(HISTORY_PREF, JSON.stringify(clean));
  return clean;
}

// ---------------------------------------------------------------------------
// about: page
// ---------------------------------------------------------------------------

class AboutFlarefoxHistory {
  QueryInterface = ChromeUtils.generateQI(["nsIAboutModule"]);

  newChannel(uri, loadInfo) {
    const chromeURI = Services.io.newURI(CHROME_URL);
    const channel = Services.io.newChannelFromURIWithLoadInfo(chromeURI, loadInfo);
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

export function registerAboutPage() {
  const contract = `@mozilla.org/network/protocol/about;1?what=${ABOUT_NAME}`;
  const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
  if (registrar.isContractIDRegistered(contract)) return false;
  const module = new AboutFlarefoxHistory();
  registrar.registerFactory(CID, "Flarefox history page", contract, {
    QueryInterface: ChromeUtils.generateQI(["nsIFactory"]),
    createInstance(iid) {
      return module.QueryInterface(iid);
    },
  });
  return true;
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

// Hidden visit types: 0 = invalid, 4 = embed, 7 = download, 8 = framed link
const VISIBLE_VISITS = "v.visit_type NOT IN (0, 4, 7, 8)";

function rowToVisit(row) {
  const url = row.getResultByName("url");
  return {
    id: String(row.getResultByName("vid")),
    url,
    title: row.getResultByName("title") || "",
    domain: row.getResultByName("host") || hostOf(url) || url,
    time: Math.floor(row.getResultByName("visit_date") / 1000),
  };
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch (_) {
    return "";
  }
}

/** Every visible visit in [startMs, endMs), newest first */
export async function queryVisits(startMs, endMs) {
  const db = await lazy.PlacesUtils.promiseDBConnection();
  const rows = await db.executeCached(
    `SELECT v.id AS vid, v.visit_date, p.url, p.title, o.host
       FROM moz_historyvisits v
       JOIN moz_places p ON p.id = v.place_id
       LEFT JOIN moz_origins o ON o.id = p.origin_id
      WHERE v.visit_date >= :start AND v.visit_date < :end
        AND p.hidden = 0 AND ${VISIBLE_VISITS}
      ORDER BY v.visit_date DESC`,
    { start: startMs * 1000, end: endMs * 1000 }
  );
  return rows.map(rowToVisit);
}

/** Search the whole history; every term must match title or url. Last visit per url. */
export async function searchAll(terms, sites, limit = 3000) {
  const db = await lazy.PlacesUtils.promiseDBConnection();
  const where = ["p.hidden = 0", "p.last_visit_date NOT NULL"];
  const params = { limit };
  const esc = (t) => "%" + t.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
  terms.forEach((t, i) => {
    where.push(`(p.url LIKE :t${i} ESCAPE '\\' OR p.title LIKE :t${i} ESCAPE '\\')`);
    params[`t${i}`] = esc(t);
  });
  sites.forEach((s, i) => {
    where.push(`o.host LIKE :s${i} ESCAPE '\\'`);
    params[`s${i}`] = esc(s);
  });
  const rows = await db.execute(
    `SELECT p.id AS vid, p.last_visit_date AS visit_date, p.url, p.title, o.host
       FROM moz_places p
       LEFT JOIN moz_origins o ON o.id = p.origin_id
      WHERE ${where.join(" AND ")}
      ORDER BY p.last_visit_date DESC
      LIMIT :limit`,
    params
  );
  return rows.map(rowToVisit);
}

/** Delete single visits (exact visit time) */
export async function deleteVisits(times) {
  for (const t of times) {
    await lazy.PlacesUtils.history.removeVisitsByFilter({
      beginDate: new Date(t),
      endDate: new Date(t + 1),
    });
  }
}

/** Delete every visit of these urls */
export async function deleteUrls(urls) {
  const uniq = [...new Set(urls)].filter(Boolean);
  for (let i = 0; i < uniq.length; i += 500) {
    await lazy.PlacesUtils.history.remove(uniq.slice(i, i + 500));
  }
}

/** Delete every visit in [startMs, endMs) */
export async function deleteRange(startMs, endMs) {
  await lazy.PlacesUtils.history.removeVisitsByFilter({
    beginDate: new Date(startMs),
    endDate: new Date(endMs - 1),
  });
}

/** Count urls of a host in the whole history */
export async function countHostUrls(host) {
  const db = await lazy.PlacesUtils.promiseDBConnection();
  const rows = await db.execute(
    `SELECT COUNT(*) AS n FROM moz_places p JOIN moz_origins o ON o.id = p.origin_id
      WHERE o.host = :host AND p.last_visit_date NOT NULL`,
    { host }
  );
  return rows[0]?.getResultByName("n") ?? 0;
}

/** Delete the whole history of a host (exact host, not subdomains) */
export async function deleteHost(host) {
  await lazy.PlacesUtils.history.removeByFilter({ host });
}

// ---------------------------------------------------------------------------
// Opening
// ---------------------------------------------------------------------------

/** Open (or switch to) the history page in the given browser window */
export function openHistoryPage(win, hash = "") {
  const url = hash ? `${HISTORY_URL}#${hash}` : HISTORY_URL;
  win.switchToTabHavingURI(url, true, {
    ignoreFragment: "whenComparingAndReplace",
    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
  });
}

// ---------------------------------------------------------------------------
// 最近关闭的标签页 / 窗口（SessionStore；历史页“最近关闭”视图）
// ---------------------------------------------------------------------------

export const CLOSED_TOPIC = "sessionstore-closed-objects-changed";

function entryOf(tabState) {
  const entries = tabState?.entries || [];
  const i = Math.min(entries.length, Math.max(1, tabState?.index || entries.length)) - 1;
  return entries[i] || {};
}

function iconOf(image) {
  if (!image) return "";
  try {
    return lazy.PlacesUIUtils.getImageURL(image);
  } catch (_) {
    return "";
  }
}

/**
 * 读取最近关闭的标签页（所有已打开的非隐私窗口）与窗口，按关闭时间倒序。
 * @returns {{ tabs: object[], windows: object[] }}
 */
export function getRecentlyClosed() {
  const SS = lazy.SessionStore;
  const tabs = [];
  try {
    for (const t of SS.getClosedTabData({ closedTabsFromAllWindows: true, private: false }) || []) {
      const e = entryOf(t.state);
      const url = e.url || "";
      if (!url) continue;
      tabs.push({
        kind: "tab",
        closedId: t.closedId,
        closedAt: t.closedAt || 0,
        title: t.title || e.title || url,
        url,
        icon: iconOf(t.image),
        sourceWindowId: t.sourceWindowId || "",
      });
    }
  } catch (e) {
    console.error("[FlarefoxHistory] closed tabs", e);
  }
  const windows = [];
  try {
    for (const w of SS.getClosedWindowData() || []) {
      const wtabs = (w.tabs || []).map((t) => {
        const e = entryOf(t);
        return { title: e.title || e.url || "", url: e.url || "", icon: iconOf(t.image) };
      });
      windows.push({
        kind: "window",
        closedId: w.closedId,
        closedAt: w.closedAt || 0,
        title: w.title || wtabs[(w.selected || 1) - 1]?.title || "",
        tabs: wtabs,
      });
    }
  } catch (e) {
    console.error("[FlarefoxHistory] closed windows", e);
  }
  tabs.sort((a, b) => b.closedAt - a.closedAt);
  windows.sort((a, b) => b.closedAt - a.closedAt);
  return { tabs, windows };
}

/** 恢复一个关闭的标签页（恢复到 targetWin）或窗口。 */
export function restoreClosed(closedId, targetWin) {
  try {
    return lazy.SessionStore.undoCloseById(closedId, false, targetWin) || null;
  } catch (e) {
    console.error("[FlarefoxHistory] restore closed", e);
    return null;
  }
}

/** 从“最近关闭”中移除（不再可恢复）。 */
export function forgetClosed(item) {
  try {
    if (item.kind === "window") lazy.SessionStore.forgetClosedWindowById(item.closedId);
    else lazy.SessionStore.forgetClosedTabById(item.closedId, { includePrivate: false });
  } catch (e) {
    console.error("[FlarefoxHistory] forget closed", e);
  }
}
