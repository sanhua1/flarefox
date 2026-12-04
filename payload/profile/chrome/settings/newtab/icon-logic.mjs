/* Flarefox new tab: shortcut icon + grid helpers (pure).
 *
 * Icon source order (docs/NEWTAB-PLAN.md 1.2): custom image → open-source icon library (icon-library.mjs, by link)
 * → Firefox favicon cache → generated text tile.
 * The page tries the image candidates in order and falls back to the text tile on error, so a broken
 * white "A" (the iTab pain point) never appears.
 */

import { matchLibraryIcon } from "./icon-library.mjs";

/** Pleasant, readable-with-white-text tile colours. */
export const TILE_COLORS = [
  "#1677ff", "#13a8a8", "#52c41a", "#7cb305", "#fa8c16", "#f5222d",
  "#eb2f96", "#722ed1", "#2f54eb", "#08979c", "#d4380d", "#5b6b7f",
];

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Stable small hash (FNV-1a) → tile colour for a URL / string. */
export function tileColor(key) {
  let h = 0x811c9dc5;
  for (const ch of String(key ?? "")) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return TILE_COLORS[h % TILE_COLORS.length];
}

const CJK = /[㐀-鿿豈-﫿]/u;

/**
 * Auto tile text (iTab-like): CJK titles → first 2 CJK characters ("知乎" → "知乎", "淘宝网" → "淘宝");
 * others → first 3 letters/digits of the title, else of the host ("codeplayground.dev" → "Cod").
 */
export function autoTileText(title, url) {
  const t = String(title ?? "").trim();
  const cjk = [...t].filter((c) => CJK.test(c));
  if (cjk.length && CJK.test([...t][0])) return cjk.slice(0, 2).join("");
  const pick = (s) => {
    const word = [...String(s).replace(/^www\./i, "")].filter((c) => /[\p{L}\p{N}]/u.test(c)).slice(0, 3).join("");
    return word ? word[0].toUpperCase() + word.slice(1) : "";
  };
  return pick(t) || pick(hostOf(url)) || "?";
}

/** Font size factor (× icon size) so 1–6 characters fit inside the tile. CJK chars count ~1.6 Latin. */
export function tileTextScale(text) {
  const width = [...String(text ?? "")].reduce((w, c) => w + (CJK.test(c) ? 1.6 : 1), 0);
  if (width <= 1.6) return 0.5;
  if (width <= 2) return 0.4;
  if (width <= 3.2) return 0.32;
  if (width <= 4) return 0.27;
  if (width <= 5) return 0.22;
  return 0.18;
}

/**
 * What to render for a shortcut.
 * @param {{url:string,title:string}} item
 * @param {{kind?:string,text?:string,bg?:string,src?:string}|null} style
 * @param {object|null} iconIndex icon library index (icon-library.mjs buildIconIndex), null = not loaded / offline
 * @returns {{images:{src:string, fit:"cover"|"glyph"|"logo"|"favicon", bg:string}[], text:string, bg:string}}
 *   images: candidate images in order (may be empty → text tile straight away); fit = how the page lays it out:
 *     cover = fills the tile (custom image), glyph = brand glyph on its brand colour, logo = colour logo on white,
 *     favicon = decided after loading by faviconLook()
 *   text/bg: the text tile used when there are no images or all fail
 */
export function resolveCardIcon(item, style, iconIndex = null) {
  const s = style || {};
  const kind = s.kind || "auto";
  const text = s.text || autoTileText(item.title, item.url);
  const bg = s.bg || tileColor(hostOf(item.url) || item.url);
  if (kind === "text") return { images: [], text, bg };
  const images = [];
  if (kind === "image" && s.src) images.push({ src: s.src, fit: "cover", bg: s.bg || "" });
  // also the fallback of a custom image (e.g. iTab's CDN images, should that CDN ever refuse hotlinking)
  const lib = matchLibraryIcon(item.url, iconIndex);
  if (lib) images.push({ src: lib.src, fit: lib.fit, bg: lib.bg });
  if (/^https?:/i.test(item.url || "")) images.push({ src: "page-icon:" + item.url, fit: "favicon", bg: "" });
  return { images, text, bg };
}

/**
 * How to show a loaded site icon, from its pixels (RGBA, a small square sample such as 32×32).
 *   - opaque square icon (a designed tile: apple-touch-icon, many CJK sites) → fill the tile when it is large enough,
 *     otherwise centre it on its own corner colour so it blends in instead of sitting on white;
 *   - transparent icon → white tile, or a dark tile when the icon itself is almost white.
 * @param {Uint8ClampedArray|number[]} data RGBA pixels
 * @param {number} size sample width = height
 * @param {number} naturalSize the icon's real width
 * @returns {{fit:"cover"|"favicon", bg:string}}
 */
export function faviconLook(data, size, naturalSize) {
  const px = (x, y) => {
    const i = (y * size + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  const m = Math.max(1, Math.round(size / 16)); // a little inside the corners (anti-aliased edges)
  const corners = [px(m, m), px(size - 1 - m, m), px(m, size - 1 - m), px(size - 1 - m, size - 1 - m)];
  const hex = (c) => "#" + c.slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("");
  if (corners.every((c) => c[3] >= 240)) {
    if (naturalSize >= 64) return { fit: "cover", bg: hex(corners[0]) };
    // average corner colour
    const avg = [0, 1, 2].map((k) => Math.round(corners.reduce((a, c) => a + c[k], 0) / 4));
    return { fit: "favicon", bg: hex(avg) };
  }
  let n = 0;
  let light = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    n++;
    if (data[i] > 225 && data[i + 1] > 225 && data[i + 2] > 225) light++;
  }
  return { fit: "favicon", bg: n && light / n > 0.8 ? "#2b2f36" : "#ffffff" };
}

/**
 * Grid geometry. Each cell is `iconSize + gapX + 16` wide (≈ iTab: 88px icons, 30px gap, 1350px → 10 columns);
 * the label may use the whole cell width.
 * @returns {{columns:number, cellWidth:number, width:number}}
 */
export function gridGeometry({ available, maxWidth, iconSize, gapX, columns = 0 }) {
  const cellWidth = iconSize + gapX + 16;
  const room = Math.max(cellWidth, Math.min(available, maxWidth));
  let cols = Math.max(1, Math.floor(room / cellWidth));
  if (columns > 0) cols = Math.min(columns, Math.max(1, Math.floor(Math.max(available, cellWidth) / cellWidth)));
  return { columns: cols, cellWidth, width: cols * cellWidth };
}

/** Built-in group icons (keys stored in group style `icon`). Unknown keys fall back to "folder". */
export const GROUP_ICONS = ["home", "heart", "star", "app", "code", "server", "work", "game", "video", "music", "book", "shop", "chat", "tool", "folder"];

export function groupIconKey(key) {
  return GROUP_ICONS.includes(key) ? key : "folder";
}
