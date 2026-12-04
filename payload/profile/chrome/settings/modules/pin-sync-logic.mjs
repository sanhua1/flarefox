/* Flarefox: pinned-tab sync — pure logic (no Firefox APIs; unit-tested in tools/tests/pin-sync-logic.test.mjs).
 *
 * Data: pref flarefox.pinned.v1 = { [url]: { pinned, title, order } }, synced by FlarefoxSync per field
 * ("object" mode), so every pinned site merges on its own: two devices pinning different sites both keep them.
 *   - url   = the address when the tab was pinned (navigating inside a pinned tab does not change it)
 *   - unpinning / closing writes a tombstone { pinned: false } — never delete a field: the sync layer treats a
 *     missing field as "an old version dropped it", not as a deletion
 *   - order = position among the pinned tabs (ties broken by url)
 */

/** Any address with a scheme, except about:blank (an empty tab has nothing to sync). */
export function isSyncableUrl(url) {
  if (typeof url !== "string" || !/^[a-z][a-z0-9+.-]*:/i.test(url)) return false;
  return !/^about:blank([?#]|$)/i.test(url);
}

function normEntry(e) {
  if (!e || typeof e !== "object") return null;
  return { pinned: e.pinned === true, title: typeof e.title === "string" ? e.title : "", order: Number.isFinite(e.order) ? e.order : 0 };
}

/** Parse the pref text; anything malformed becomes an empty map. */
export function parseEntries(text) {
  let obj;
  try {
    obj = JSON.parse(text || "{}");
  } catch (_) {
    return {};
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const out = {};
  for (const [url, e] of Object.entries(obj)) {
    const n = normEntry(e);
    if (n && isSyncableUrl(url)) out[url] = n;
  }
  return out;
}

/** Stable text (sorted keys) so an unchanged map writes the same pref value. */
export function serializeEntries(entries) {
  const out = {};
  for (const url of Object.keys(entries).sort()) {
    const e = entries[url];
    out[url] = { pinned: e.pinned === true, title: e.title || "", order: e.order || 0 };
  }
  return JSON.stringify(out);
}

const same = (a, b) => !!a && !!b && a.pinned === b.pinned && a.title === b.title && a.order === b.order;

/** Local pin: (re)mark the url pinned. The title is kept from the first pin so it does not churn the sync. */
export function markPinned(entries, url, title, order) {
  if (!isSyncableUrl(url)) return false;
  const prev = entries[url];
  const next = { pinned: true, title: prev?.pinned && prev.title ? prev.title : String(title || ""), order: Number.isFinite(order) ? order : prev?.order || 0 };
  if (same(prev, next)) return false;
  entries[url] = next;
  return true;
}

/** Local unpin / close: tombstone (keeps title and order). */
export function markUnpinned(entries, url) {
  const prev = entries[url];
  if (!prev || !prev.pinned) return false;
  entries[url] = { ...prev, pinned: false };
  return true;
}

/** Local reorder: the urls of one window's pinned tabs, in tab order. Only pinned entries are touched. */
export function setOrders(entries, urls) {
  let changed = false;
  urls.forEach((url, i) => {
    const e = entries[url];
    if (e?.pinned && e.order !== i) {
      entries[url] = { ...e, order: i };
      changed = true;
    }
  });
  return changed;
}

/** Startup: add pinned tabs the map does not know yet. Never overrides an existing entry (tombstones included). */
export function seedEntries(entries, tabs) {
  let changed = false;
  for (const { url, title, order } of tabs) {
    if (!isSyncableUrl(url) || entries[url]) continue;
    entries[url] = { pinned: true, title: String(title || ""), order: Number.isFinite(order) ? order : 0 };
    changed = true;
  }
  return changed;
}

/** Pinned urls in their synced order. */
export function sortedPinned(entries) {
  return Object.keys(entries)
    .filter((url) => entries[url].pinned)
    .sort((a, b) => entries[a].order - entries[b].order || (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * What to do locally to match the map.
 * @param entries     the map
 * @param pinnedUrls  sync urls of every pinned tab in every (non-private) window
 * @returns { open: [{ url, title }], unpin: [url], order: [url] }
 *   open  = pinned in the map, pinned nowhere locally → open (lazily) and pin in the main window
 *   unpin = tombstoned in the map, still pinned locally → unpin (the tab stays open)
 *   order = desired order of the main window's synced pinned tabs
 */
export function planApply(entries, pinnedUrls) {
  const have = new Set(pinnedUrls);
  const order = sortedPinned(entries);
  const open = order.filter((url) => !have.has(url)).map((url) => ({ url, title: entries[url].title }));
  const unpin = [...have].filter((url) => entries[url] && !entries[url].pinned);
  return { open, unpin, order };
}
