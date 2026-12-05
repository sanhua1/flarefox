/* Colours of the demo window in dark / light mode, resolved by Flarefox's real palette code
 * (appearance-palette.mjs → resolveFlarefoxPalette, the same function LeftChrome.uc.js and the settings preview use).
 *
 * - dark  = the author's Flarefox: their "Appearance" colour overrides (flarefox.appearance.v1) on a dark Firefox
 * - light = Firefox's built-in Light theme (declares no colours → Flarefox's light fallback) + the same rose accent
 *
 * The variables are mapped the way the real browser maps them:
 *   window chrome  ← applyFlarefoxWindowPalette() in LeftChrome.uc.js
 *   sidebar --sb-* ← syncThemeFromTopWindow() in sidebar.mjs
 */
import { resolveFlarefoxPalette, compositeOver, parseColor } from "../ffx/modules/appearance-palette.mjs";

const AUTHOR_DARK = {
  bg: "rgb(26, 26, 26)", fg: "rgb(249, 249, 250)", fieldBg: "rgba(231, 61, 99, 0.56)", accent: "#e73d63",
  popupBg: "rgb(37, 37, 37)", hoverBg: "rgb(40, 40, 40)", activeFg: "rgb(255, 255, 255)", fieldFg: "rgb(249, 249, 250)",
  tabBg: "rgb(26, 26, 26)",
};

const SOURCES = {
  dark: { theme: { fallbackScheme: "dark" }, overrides: AUTHOR_DARK },
  light: { theme: { fallbackScheme: "light" }, overrides: { accent: "#e73d63" } },
};

/** Firefox's own default horizontal-tabs look (hero scene start), per colour scheme. */
const CLASSIC = {
  dark: { frame: "rgb(28, 27, 34)", toolbar: "rgb(43, 42, 51)", tabSelected: "rgb(66, 65, 77)", field: "rgb(28, 27, 34)", text: "rgb(251, 251, 254)" },
  light: { frame: "rgb(240, 240, 244)", toolbar: "rgb(249, 249, 251)", tabSelected: "rgb(255, 255, 255)", field: "rgb(240, 240, 244)", text: "rgb(21, 20, 26)" },
};

const cache = new Map();

/** { scheme, windowVars, sidebarVars, morph: { fieldFrom, fieldTo, border } } for "dark" | "light". */
export function demoTheme(name) {
  const scheme = name === "light" ? "light" : "dark";
  if (cache.has(scheme)) return cache.get(scheme);
  const p = resolveFlarefoxPalette(SOURCES[scheme]);
  const c = CLASSIC[scheme];
  const rgb = (v) => { const x = parseColor(v); return [x.r, x.g, x.b]; };
  const fg = parseColor(p.foreground);
  const windowVars = {
    "--uc-chrome-bg": p.background,
    "--uc-chrome-fg": p.foreground,
    "--uc-frame-bg": p.background,
    "--uc-search-bg": p.fieldBackground,
    "--uc-search-bg-focus": p.fieldBackgroundFocus,
    "--uc-search-fg": p.fieldForeground,
    "--uc-popup-bg": p.popupBackground,
    "--uc-popup-fg": p.popupForeground,
    "--uc-tab-highlight": p.accent,
    "--flarefox-accent": p.accent,
    "--flarefox-accent-text": p.activeForeground,
    "--flarefox-hover": p.hoverBackground,
    "--ff-active-fg": p.activeForeground,
    "--chrome-content-separator-color": p.border,
    "--menu-bg": p.popupBackground,
    "--menu-fg": p.popupForeground,
    "--menu-border": p.popupBorder,
    "--url-border-default": `rgba(${fg.r}, ${fg.g}, ${fg.b}, 0.24)`,
    "--ff-frame": c.frame,
    "--ff-toolbar": c.toolbar,
    "--ff-tab-selected": c.tabSelected,
    "--ff-field": c.field,
    "--ff-text": c.text,
  };
  const sidebarVars = {
    "--sb-frame-bg": p.background,
    "--sb-fg": p.foreground,
    "--sb-tab-bg": p.tabBackground || "transparent",
    "--sb-active-bg": p.accent,
    "--sb-active-fg": p.activeForeground,
    "--sb-hover-bg": p.hoverBackground,
    "--sb-search-bg": p.fieldBackground,
    "--sb-search-fg": p.fieldForeground,
  };
  const out = {
    scheme,
    windowVars,
    sidebarVars,
    // hero: the address bar field goes from Firefox's opaque field to Flarefox's (composited over the window)
    morph: { fieldFrom: rgb(c.field), fieldTo: rgb(compositeOver(p.fieldBackground, p.background)), border: [fg.r, fg.g, fg.b] },
  };
  cache.set(scheme, out);
  return out;
}
