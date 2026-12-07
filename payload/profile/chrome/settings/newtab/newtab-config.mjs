/* Flarefox new tab: settings schema + normalisation (pure, no DOM, no privileges).
 *
 * Pref `flarefox.newtab.v1` (JSON object, synced field by field through FlarefoxSync).
 * Every field is always written out (see AGENTS.md: a missing field is treated as "old version" by sync).
 * Local-only state (last group, local wallpaper cache) lives in a separate, unsynced pref.
 * Groups / shortcuts are NOT here: they live in a native bookmark folder (DECISIONS #20).
 */

export const NEWTAB_PREF = "flarefox.newtab.v1";
export const NEWTAB_STYLES_PREF = "flarefox.newtab.styles.v1"; // { [bookmark guid]: card / group style }, synced
export const NEWTAB_LOCAL_PREF = "flarefox.newtab.local.v1"; // unsynced

export const ICON_SHAPES = ["round", "rounded", "square"];
export const WALLPAPER_TYPES = ["theme", "color", "url", "bing", "local"];
export const GROUP_BAR_SIDES = ["right", "left"];

/** Defaults follow the author's current iTab look (docs/NEWTAB-PLAN.md 1.1). */
export const NEWTAB_DEFAULTS = Object.freeze({
  enabled: true, // page offered as a choice in Firefox Settings → Home (on for new installs since v0.7.27; Flarefox settings → New tab)
  useAsNewTab: false, // synced: use Flarefox as Firefox's new tab page (applied only on devices with Flarefox installed)
  useAsHomepage: false, // synced: use Flarefox as Firefox's new-window homepage (applied only on devices with Flarefox installed)
  folderGuid: "", // bookmark folder holding the groups (synced so every device uses the same folder)

  clockShow: true,
  clockHour24: true,
  clockSeconds: true,
  clockSize: 130,
  clockWeight: 600,
  clockColor: "#ffffff",
  dateShow: true,
  dateWeek: true,
  dateLunar: true,

  searchShow: true,
  searchWidth: 740,
  searchHeight: 46,
  searchRadius: 23,
  searchOpacity: 0.5,
  searchColor: "", // search box background; "" = follow the Flarefox theme (toolbar background + text colours)
  searchEngine: "", // engine name; "" = Firefox default engine
  searchEngines: [], // engines for Tab cycling + the engine menu; [] = all visible engines
  searchNewTab: true,
  searchLineIcons: true, // engine icons as line glyphs (engine-icons.mjs) instead of the engines' own favicons

  iconSize: 88,
  iconShape: "round",
  iconOpacity: 1,
  gridColumns: 0, // 0 = automatic
  gridGapX: 30,
  gridGapY: 30,
  gridMaxWidth: 1350,
  labelShow: true,
  labelSize: 12,
  labelColor: "#ffffff",
  iconNewTab: true,
  addTileShow: false, // show the "+" add-shortcut card in the grid (off by default; right-click background or toolbar button)

  groupBarSide: "right",
  groupBarLabels: true,
  groupBarAutoHide: false,
  groupBarOpacity: 0.4,
  groupWheel: true,

  wallpaperType: "bing", // nothing configured → Bing image of the day
  wallpaperColor: "#1f2430",
  wallpaperUrl: "",
  wallpaperBlur: 6,
  wallpaperMask: 0.41,

  textShadow: true,
  minimal: false,
});

/** [min, max, integer?] for numeric fields. */
const RANGES = {
  clockSize: [40, 220, true],
  clockWeight: [100, 900, true],
  searchWidth: [280, 1400, true],
  searchHeight: [30, 72, true],
  searchRadius: [0, 36, true],
  searchOpacity: [0, 1, false],
  iconSize: [32, 160, true],
  iconOpacity: [0.1, 1, false],
  gridColumns: [0, 20, true],
  gridGapX: [0, 120, true],
  gridGapY: [0, 120, true],
  gridMaxWidth: [400, 3000, true],
  labelSize: [9, 24, true],
  groupBarOpacity: [0, 1, false],
  wallpaperBlur: [0, 40, true],
  wallpaperMask: [0, 0.95, false],
};

const ENUMS = {
  iconShape: ICON_SHAPES,
  wallpaperType: WALLPAPER_TYPES,
  groupBarSide: GROUP_BAR_SIDES,
};

const COLOR_FIELDS = ["clockColor", "labelColor", "wallpaperColor"];
const OPTIONAL_COLOR_FIELDS = ["searchColor"]; // "" is a valid value (= follow the theme)

/** "#fff" → "#ffffff", "#ABCDEF80" → "#abcdef80"; rgb()/rgba()/hsl() kept as-is; anything else → null. */
export function normalizeColor(value) {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3,4})$/);
  if (m) return "#" + [...m[1]].map((c) => c + c).join("");
  if (/^#([0-9a-f]{6}|[0-9a-f]{8})$/.test(v)) return v;
  if (/^(rgb|rgba|hsl|hsla)\([\d\s.,%/+-]+\)$/.test(v)) return v;
  return null;
}

export function clampNumber(value, min, max, integer) {
  let n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  n = Math.min(max, Math.max(min, n));
  return integer ? Math.round(n) : Math.round(n * 1000) / 1000;
}

/** Accepts only http(s) URLs (wallpaper / icon images that may be synced). */
export function normalizeHttpUrl(value) {
  if (typeof value !== "string") return "";
  const v = value.trim();
  if (!v) return "";
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

/** Any input (object, JSON string, garbage) → complete, valid settings object. */
export function normalizeNewtabConfig(raw) {
  let src = raw;
  if (typeof src === "string") {
    try {
      src = JSON.parse(src);
    } catch {
      src = null;
    }
  }
  if (!src || typeof src !== "object" || Array.isArray(src)) src = {};
  const out = {};
  for (const [key, def] of Object.entries(NEWTAB_DEFAULTS)) {
    const value = src[key];
    let next = null;
    if (key in RANGES) {
      const [min, max, integer] = RANGES[key];
      next = clampNumber(value, min, max, integer);
    } else if (key in ENUMS) {
      next = ENUMS[key].includes(value) ? value : null;
    } else if (COLOR_FIELDS.includes(key)) {
      next = normalizeColor(value);
    } else if (OPTIONAL_COLOR_FIELDS.includes(key)) {
      next = value === "" ? "" : normalizeColor(value);
    } else if (Array.isArray(def)) {
      next = Array.isArray(value)
        ? [...new Set(value.filter((v) => typeof v === "string" && v.trim()).map((v) => v.trim().slice(0, 100)))].slice(0, 30)
        : null;
    } else if (key === "wallpaperUrl") {
      next = typeof value === "string" ? normalizeHttpUrl(value) : null;
    } else if (typeof def === "boolean") {
      next = typeof value === "boolean" ? value : null;
    } else if (typeof def === "string") {
      next = typeof value === "string" ? value.trim().slice(0, 200) : null;
    }
    out[key] = next === null ? def : next;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Card / group styles (pref NEWTAB_STYLES_PREF, keyed by bookmark guid)
// ---------------------------------------------------------------------------

export const CARD_KINDS = ["auto", "text", "image"];

/**
 * Card style: { kind, text, bg, src }
 *   kind "auto"  = website icon, falling back to a generated text tile
 *        "text"  = coloured tile with `text`
 *        "image" = image from `src` (http(s)), `bg` behind transparent images
 * Group style: { icon } (built-in icon key).
 * A deleted style is stored as `null` (tombstone) so the deletion syncs (field-level merge).
 */
export function normalizeCardStyle(raw) {
  if (!raw || typeof raw !== "object") return null;
  const style = {
    kind: CARD_KINDS.includes(raw.kind) ? raw.kind : "auto",
    text: typeof raw.text === "string" ? raw.text.trim().slice(0, 8) : "",
    bg: normalizeColor(raw.bg) || "",
    src: normalizeHttpUrl(raw.src),
  };
  if (typeof raw.icon === "string" && raw.icon) style.icon = raw.icon.slice(0, 40);
  return style;
}

/** Whole styles map → { guid: style } with tombstones (null) preserved. */
export function normalizeStyles(raw) {
  let src = raw;
  if (typeof src === "string") {
    try {
      src = JSON.parse(src);
    } catch {
      src = null;
    }
  }
  const out = {};
  if (!src || typeof src !== "object" || Array.isArray(src)) return out;
  for (const [guid, value] of Object.entries(src)) {
    if (!/^[\w-]{1,64}$/.test(guid)) continue;
    out[guid] = value === null ? null : normalizeCardStyle(value);
  }
  return out;
}

/** Trim & prepend https:// when no scheme is present; returns valid URL string or "". */
export function normalizeShortcutUrl(input) {
  let u = typeof input === "string" ? input.trim() : "";
  if (!u) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u;
  try {
    new URL(u);
    return u;
  } catch {
    return "";
  }
}

/** Canonical comparison key for duplicate-URL hints (normalises origin case and trailing slash). */
export function canonicalShortcutUrl(input) {
  const valid = normalizeShortcutUrl(input);
  if (!valid) return "";
  try {
    const u = new URL(valid);
    if (u.protocol === "http:" || u.protocol === "https:") {
      const path = u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
      return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}${u.hash === "#" ? "" : u.hash}`;
    }
    return u.href;
  } catch {
    return valid;
  }
}

/** Names of groups that already contain `url` (deduplicated, in group order). */
export function findDuplicateGroups(groups, url) {
  const key = canonicalShortcutUrl(url);
  if (!key || !Array.isArray(groups)) return [];
  const hit = [];
  const seen = new Set();
  for (const g of groups) {
    if (!Array.isArray(g?.items)) continue;
    if (g.items.some((it) => canonicalShortcutUrl(it?.url) === key)) {
      const label = g.title || g.guid || "";
      if (label && !seen.has(label)) {
        seen.add(label);
        hit.push(label);
      }
    }
  }
  return hit;
}
