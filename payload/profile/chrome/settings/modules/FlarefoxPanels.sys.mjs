/* Flarefox: panels for the sidebar top bar (process-wide module, holds no window references).
 *
 * The top bar of the Flarefox sidebar shows one button per panel. Besides Flarefox's own
 * "tabs" and "bookmarks" panels, every sidebar Firefox lists under View → Sidebar (history,
 * synced tabs, AI chatbot, passwords, extension sidebars…) can be added; they are embedded in the
 * Flarefox sidebar (an <iframe> loading the sidebar's own page) so the top bar stays visible.
 * Which panels are shown and their order: `topPanels` in flarefox.tabs.v1 (see sidebar/panel-logic.mjs).
 */

import {
  TABS_KEY,
  DEFAULT_TOP_PANELS,
  parseTopPanels,
  visibleTopPanels,
} from "chrome://flarefox/content/sidebar/panel-logic.mjs";

export { TABS_KEY, DEFAULT_TOP_PANELS, parseTopPanels, visibleTopPanels };

export const BOOKMARKS_KEY = "bookmarks";
export const FLAREFOX_SIDEBAR_LABEL = "flarefox-sidebar";
export const TABS_ICON = "chrome://flarefox/content/icons/tabs-panel.svg";
export const BOOKMARKS_ICON = "chrome://browser/skin/bookmark-hollow.svg";
export const GENERIC_EXTENSION_ICON = "chrome://mozapps/skin/extensions/extensionGeneric.svg";

// Native sidebars that are not offered as embedded panels
const SKIP_COMMANDS = new Set([
  "viewFlarefoxTabsSidebar", // the Flarefox sidebar itself
  "viewBookmarksSidebar", // replaced by the Flarefox bookmarks panel
  "viewCustomizeSidebar",
]);

function label(isZh, zh, en) {
  return isZh ? zh : en;
}

/**
 * Every panel that can be shown in the top bar on this window, in native menu order.
 * → [{ key, label, icon, url?, commandID?, extensionId? }]
 */
export function listPanels(win, isZh = true) {
  const out = [
    { key: TABS_KEY, label: label(isZh, "标签页", "Tabs"), icon: TABS_ICON },
    { key: BOOKMARKS_KEY, label: label(isZh, "书签", "Bookmarks"), icon: BOOKMARKS_ICON },
  ];
  const SC = win?.SidebarController;
  if (!SC?.sidebars) return out;
  const seen = new Set(out.map((p) => p.key));
  for (const [commandID, def] of SC.sidebars) {
    if (SKIP_COMMANDS.has(commandID) || !def?.url) continue;
    // Only sidebars visible in the native View → Sidebar menu (hidden experiments are skipped)
    const menu = def.menuId ? win.document.getElementById(def.menuId) : null;
    if (!menu || menu.hidden) continue;
    const key = def.extensionId || def.name || commandID;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      label: menu.getAttribute("label") || def.title || def.label || commandID,
      icon: def.iconUrl || (def.extensionId ? GENERIC_EXTENSION_ICON : ""),
      url: def.url,
      commandID,
      extensionId: def.extensionId || "",
    });
  }
  return out;
}

/** Map a SidebarController command id to its panel key ("" if it isn't an embeddable panel). */
export function keyForCommand(win, commandID) {
  if (!commandID || SKIP_COMMANDS.has(commandID)) return "";
  const def = win?.SidebarController?.sidebars?.get(commandID);
  if (!def?.url) return "";
  return def.extensionId || def.name || commandID;
}

/** The page an extension shows in its sidebar (manifest sidebar_action.default_panel). */
export function extensionPanel(extensionId) {
  const policy = WebExtensionPolicy.getByID(extensionId);
  const action = policy?.extension?.manifest?.sidebar_action;
  if (!policy || !action?.default_panel) return null;
  const path = String(action.default_panel);
  const url = /^[a-z-]+:/i.test(path) ? path : policy.getURL(path.replace(/^\//, ""));
  return { url, browserStyle: Boolean(action.browser_style) };
}
