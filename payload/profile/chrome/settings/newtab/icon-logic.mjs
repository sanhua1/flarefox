/* Flarefox new tab: shortcut icon + grid helpers (pure).
 *
 * Icon source order (docs/NEWTAB-PLAN.md 1.2): custom image → Firefox favicon cache → site icon → generated text tile.
 * The page tries the image candidates in order and falls back to the text tile on error, so a broken
 * white "A" (the iTab pain point) never appears.
 */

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
 * @returns {{images:string[], text:string, bg:string, imageBg:string}}
 *   images: candidate image URLs in order (may be empty → text tile straight away)
 *   text/bg: the text tile used when there are no images or all fail
 *   imageBg: background behind a (possibly transparent) image
 */
export function resolveCardIcon(item, style) {
  const s = style || {};
  const kind = s.kind || "auto";
  const text = s.text || autoTileText(item.title, item.url);
  const bg = s.bg || tileColor(hostOf(item.url) || item.url);
  if (kind === "text") return { images: [], text, bg, imageBg: "" };
  const images = [];
  if (kind === "image" && s.src) images.push(s.src);
  if (/^https?:/i.test(item.url || "")) {
    images.push("page-icon:" + item.url);
  }
  return { images, text, bg, imageBg: kind === "image" ? s.bg || "" : "" };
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
