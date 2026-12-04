/* Flarefox: pure helpers for the sidebar top-bar panel buttons (no DOM, no privileges).
 *
 * Setting `topPanels` (in flarefox.tabs.v1, synced) is a comma-separated list of panel keys in display order:
 *   "tabs" / "bookmarks"         Flarefox's own panels
 *   name of a native sidebar      "history", "syncedtabs", "aichat", "passwords"… (SidebarController.sidebars[*].name)
 *   extension id                  "{7a7a4a92-…}" for extension sidebars (stable across machines)
 * "tabs" can't be hidden: without it there would be no way back to the tab tree.
 * Unknown keys (an extension that isn't installed on this machine) are kept, so syncing between
 * machines with different extensions doesn't lose them.
 */

export const DEFAULT_TOP_PANELS = "tabs,bookmarks,passwords,syncedtabs,history";
export const TABS_KEY = "tabs";

/** "a, b,,a" → ["tabs", "a", "b"]: trimmed, deduplicated, "tabs" always present (first if missing). */
export function parseTopPanels(value) {
  const seen = new Set();
  const keys = [];
  for (const raw of String(value ?? "").split(",")) {
    const key = raw.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  if (!seen.has(TABS_KEY)) keys.unshift(TABS_KEY);
  return keys;
}

/** Normalised setting string; accepts a string or an array of keys. */
export function serializeTopPanels(keys) {
  return parseTopPanels(Array.isArray(keys) ? keys.join(",") : keys).join(",");
}

/**
 * Keys to show, in order: configured keys that are available on this machine.
 * `available` = iterable of keys present right now.
 */
export function visibleTopPanels(value, available) {
  const have = new Set(available || []);
  return parseTopPanels(value).filter((key) => key === TABS_KEY || have.has(key));
}

/**
 * Settings list model: shown panels in configured order, then the remaining available ones
 * in their native order. → [{ key, shown }]
 */
export function buildPanelChoices(value, availableKeys) {
  const shown = visibleTopPanels(value, availableKeys);
  const shownSet = new Set(shown);
  return [
    ...shown.map((key) => ({ key, shown: true })),
    ...(availableKeys || []).filter((key) => !shownSet.has(key)).map((key) => ({ key, shown: false })),
  ];
}

/**
 * Write the settings list back: shown keys in list order, plus configured keys that aren't
 * available here (kept at their old relative position at the end).
 */
export function applyPanelChoices(value, choices, availableKeys) {
  const have = new Set(availableKeys || []);
  const shown = (choices || []).filter((c) => c.shown || c.key === TABS_KEY).map((c) => c.key);
  const kept = parseTopPanels(value).filter((key) => key !== TABS_KEY && !have.has(key));
  return serializeTopPanels([...shown, ...kept]);
}
