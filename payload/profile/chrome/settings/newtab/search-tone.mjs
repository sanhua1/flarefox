/* Flarefox new tab: real-time search box foreground colour computation (pure, no DOM).
 *
 * A semi-transparent search box (white or dark, from the Flarefox theme or custom searchColor) sits over:
 *   page base (#111) → wallpaper (sampled canvas pixels / solid colour / theme gradient) → #mask (black at wallpaperMask)
 *   → #search background (colour at searchOpacity, +0.15 when focused).
 * Rather than deciding light/dark text from the un-blended theme or box colour alone, we composite the actual layers
 * and pick white (#ffffff) or dark (#1d1d22) by APCA perceptual contrast.
 */

export const FG_LIGHT = "#ffffff";
export const FG_DARK = "#1d1d22";

const PAGE_BASE = Object.freeze({ r: 17, g: 17, b: 17 }); // html, body { background: #111 }
const THEME_WALL_START = Object.freeze({ r: 31, g: 36, b: 48 }); // #1f2430 fallback
const THEME_WALL_END = Object.freeze({ r: 13, g: 15, b: 20 }); // #0d0f14

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Parse a CSS colour string into { r, g, b, a } (r/g/b in 0..255, a in 0..1), or null.
 * Handles #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba() (comma or space/slash), color(srgb ...), transparent.
 */
export function parseCssColor(value) {
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

  const hex = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (hex) {
    if (![3, 4, 6, 8].includes(hex.length)) return null;
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    const byte = (i) => parseInt(full.slice(i, i + 2), 16);
    return { r: byte(0), g: byte(2), b: byte(4), a: full.length === 8 ? byte(6) / 255 : 1 };
  }

  const srgb = /^color\(\s*srgb\s+([^)]*)\)$/.exec(s)?.[1];
  if (srgb) {
    const parts = srgb.split(/[\s/]+/).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    const ch = (p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p) * 255);
    const [r, g, b] = parts.slice(0, 3).map(ch);
    let a = 1;
    if (parts[3] !== undefined) a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), a: clamp(a, 0, 1) };
  }

  const rgb = /^rgba?\(\s*([^)]*)\)$/.exec(s)?.[1];
  if (rgb) {
    const parts = rgb.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    const ch = (p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const [r, g, b] = parts.slice(0, 3).map(ch);
    let a = 1;
    if (parts[3] !== undefined) a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), a: clamp(a, 0, 1) };
  }

  return null;
}

/** Porter-Duff source-over composite of fg { r, g, b, a } over opaque bg { r, g, b }. */
export function compositeOver(fg, bg = PAGE_BASE) {
  const a = clamp(fg?.a ?? 1, 0, 1);
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

/** Average opaque RGB of an RGBA pixel buffer (transparent pixels composited over page base #111). */
export function averageRgba(data, fallback = PAGE_BASE) {
  const n = data ? Math.floor(data.length / 4) : 0;
  if (!n) return { ...fallback };
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < n * 4; i += 4) {
    const a = data[i + 3] / 255;
    r += data[i] * a + PAGE_BASE.r * (1 - a);
    g += data[i + 1] * a + PAGE_BASE.g * (1 - a);
    b += data[i + 2] * a + PAGE_BASE.b * (1 - a);
  }
  return { r: r / n, g: g / n, b: b / n };
}

/**
 * Colour along the default theme wallpaper gradient `linear-gradient(135deg, var(--flarefox-bg, #1f2430), #0d0f14)`
 * at position `t` in [0, 1] (0 = top-left, 1 = bottom-right).
 */
export function themeGradientColor(themeBg, t = 0.4) {
  const parsed = typeof themeBg === "string" ? parseCssColor(themeBg) : themeBg;
  const start = parsed ? compositeOver(parsed, PAGE_BASE) : THEME_WALL_START;
  const k = clamp(Number.isFinite(t) ? t : 0.4, 0, 1);
  return {
    r: start.r * (1 - k) + THEME_WALL_END.r * k,
    g: start.g * (1 - k) + THEME_WALL_END.g * k,
    b: start.b * (1 - k) + THEME_WALL_END.b * k,
  };
}

/**
 * Effective opaque RGB actually shown behind the search box text / icons after compositing:
 *   behindRgb → black #mask (wallMask) → #search background (boxColor mixed with transparent at effOpacity).
 */
export function effectiveSearchBg({ behindRgb, wallMask = 0, boxColor, boxOpacity = 0.5, focused = false }) {
  const behind = behindRgb ? compositeOver({ a: 1, ...behindRgb }, PAGE_BASE) : PAGE_BASE;
  const maskA = clamp(Number(wallMask) || 0, 0, 1);
  const afterMask = compositeOver({ r: 0, g: 0, b: 0, a: maskA }, behind);
  const parsedBox = typeof boxColor === "string" ? parseCssColor(boxColor) : boxColor;
  const box = parsedBox || { r: 0, g: 0, b: 0, a: 1 };
  const baseOp = clamp(Number.isFinite(boxOpacity) ? boxOpacity : 0.5, 0, 1);
  const effOp = focused ? Math.min(1, baseOp + 0.15) : baseOp;
  // CSS `color-mix(in srgb, box calc(effOp * 100%), transparent)` keeps box RGB and scales its alpha by effOp.
  return compositeOver({ r: box.r, g: box.g, b: box.b, a: clamp(box.a ?? 1, 0, 1) * effOp }, afterMask);
}

/** APCA (WCAG 3) luminance Y from 0..255 sRGB channels. */
function apcaY({ r, g, b }) {
  const Y =
    0.2126729 * (clamp(r, 0, 255) / 255) ** 2.4 +
    0.7151522 * (clamp(g, 0, 255) / 255) ** 2.4 +
    0.072175 * (clamp(b, 0, 255) / 255) ** 2.4;
  return Y < 0.022 ? Y + (0.022 - Y) ** 1.414 : Y;
}

/** Signed APCA perceptual contrast Lc (positive = dark text on light bg, negative = light text on dark bg). */
export function apcaContrast(textRgb, bgRgb) {
  const Yt = apcaY(textRgb);
  const Yb = apcaY(bgRgb);
  if (Math.abs(Yb - Yt) < 0.0005) return 0;
  if (Yb > Yt) {
    const sapc = (Yb ** 0.56 - Yt ** 0.57) * 1.14;
    return sapc > 0.1 ? (sapc - 0.027) * 100 : 0;
  }
  const sapc = (Yb ** 0.65 - Yt ** 0.62) * 1.14;
  return sapc < -0.1 ? (sapc + 0.027) * 100 : 0;
}

const WHITE_RGB = Object.freeze({ r: 255, g: 255, b: 255 });
const DARK_RGB = Object.freeze({ r: 29, g: 29, b: 34 }); // #1d1d22

/** Pick #ffffff or #1d1d22 for an opaque background RGB by whichever gives stronger APCA perceptual contrast. */
export function pickSearchForeground(bgRgb) {
  const cWhite = Math.abs(apcaContrast(WHITE_RGB, bgRgb));
  const cDark = Math.abs(apcaContrast(DARK_RGB, bgRgb));
  return cDark > cWhite ? FG_DARK : FG_LIGHT;
}
