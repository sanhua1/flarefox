/**
 * Flarefox 全局配色架构（纯函数核心模块，无 DOM / Firefox API 依赖）。
 *
 * 三层模型中的 Layer 2（语义解析与推算）+ Layer 3（全局样式表生成）：
 *   输入 1：theme     — 从 Firefox 主题纯净采集到的原始语义色（未声明的字段留空）
 *   输入 2：overrides — 用户在 Flarefox 外观设置中保存的新结构配置（"" = 跟随主题）
 *   输出：完整的全局配色表，统一供给主窗口、树形侧栏、弹窗/菜单、about 页、历史页、设置页与实时预览。
 *
 * 优先级规则（各色槽彼此独立，改一项不影响其他未开启项）：
 *   用户自设（非空） → Firefox 主题显式声明 → 由主背景/主文字自动推算兜底
 */

/** 一级核心色槽（直接覆盖浏览器全部主要视觉面）。 */
export const CORE_COLOR_SLOTS = Object.freeze(["bg", "fg", "fieldBg", "accent", "popupBg"]);

/** 折叠高级色槽（精细覆写，未设时全部自动推算或跟随主题）。 */
export const ADVANCED_COLOR_SLOTS = Object.freeze(["hoverBg", "activeFg", "fieldFg", "tabBg"]);

/** 全部可配置色槽（顺序即 UI 展示顺序；存储时始终完整写出以兼容字段级同步）。 */
export const COLOR_SLOTS = Object.freeze([...CORE_COLOR_SLOTS, ...ADVANCED_COLOR_SLOTS]);

/** 外观设置默认数据结构（空字符串 = 跟随 Firefox 主题默认值）。 */
export const DEFAULT_APPEARANCE = Object.freeze({
  bg: "",
  fg: "",
  fieldBg: "",
  accent: "",
  popupBg: "",
  hoverBg: "",
  activeFg: "",
  fieldFg: "",
  tabBg: "",
  tooltipDelayMs: 500,
});

/** 缺失颜色时的推算混合比例（集中定义便于微调）。 */
export const MIX = Object.freeze({
  field: 0.08,
  fieldFocus: 0.12,
  fieldFocusShift: 0.06,
  fieldFocusAlphaBoost: 0.14,
  accent: 0.18,
  popup: 0.05,
  box: 0.05,
  boxStrong: 0.09,
  border: 0.16,
  borderStrong: 0.32,
  textDim: 0.35,
  hoverPreview: 0.35,
});

/** 规范化外观设置对象：始终写出全部字段，保证跨设备字段级同步完整无缺失。 */
export function normalizeAppearance(raw, defaultTooltipDelayMs = 500) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const slot of COLOR_SLOTS) {
    out[slot] = typeof src[slot] === "string" ? src[slot].trim() : "";
  }
  const n = Math.round(Number(src.tooltipDelayMs));
  out.tooltipDelayMs = Number.isFinite(n)
    ? Math.max(0, Math.min(3000, n))
    : Math.max(0, Math.min(3000, Math.round(Number(defaultTooltipDelayMs) || 500)));
  return out;
}

/** 解析 #rgb / #rgba / #rrggbb / #rrggbbaa / rgb() / rgba() / transparent。失败返回 null。 */
export function parseColor(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return null;
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1];
  if (hex) {
    if (![3, 4, 6, 8].includes(hex.length)) return null;
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    const n = (i) => parseInt(full.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? Math.round((n(6) / 255) * 1000) / 1000 : 1 };
  }
  const fn = /^rgba?\(\s*([^)]*)\)$/.exec(text)?.[1];
  if (!fn) return null;
  const parts = fn.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  const channel = (p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p));
  const [r, g, b] = parts.slice(0, 3).map(channel);
  let a = 1;
  if (parts[3] !== undefined) a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
  if (![r, g, b, a].every(Number.isFinite)) return null;
  const clamp = (v, max) => Math.max(0, Math.min(max, v));
  return { r: clamp(r, 255), g: clamp(g, 255), b: clamp(b, 255), a: clamp(a, 1) };
}

/** 输出 rgb()/rgba() 字符串（通道取整）。 */
export function formatColor({ r, g, b, a = 1 }) {
  const c = [r, g, b].map((v) => Math.round(v));
  return a >= 1 ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.round(a * 1000) / 1000})`;
}

/** 读取颜色的不透明度百分比（0–100 整数）；无法解析时返回 100。 */
export function getColorAlphaPercent(value) {
  const parsed = parseColor(value);
  if (!parsed) return 100;
  return Math.max(0, Math.min(100, Math.round(parsed.a * 100)));
}

/** 将 { r, g, b } 转为 #rrggbb（小写），供原生 color picker 使用。 */
export function formatHexRgb({ r, g, b }) {
  return `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * 选色器修改 RGB 时保留原有透明度：
 * - 原来不透明 → 输出 #rrggbb；
 * - 原来带透明度 → 输出 rgba(r, g, b, a)（保留原有不透明度，避免选色时丢掉透明设置）。
 */
export function setColorRgb(currentValue, hexRgb) {
  const next = parseColor(hexRgb);
  if (!next) return String(hexRgb ?? "").trim();
  const prev = parseColor(currentValue);
  const alpha = prev ? Math.round(prev.a * 100) / 100 : 1;
  return alpha >= 0.995 ? formatHexRgb(next) : formatColor({ r: next.r, g: next.g, b: next.b, a: alpha });
}

/**
 * 透明度滑块修改不透明度（0–100%）时保留原有 RGB：
 * - 100% 且原值为十六进制 → 输出 #rrggbb，否则输出 rgb(r, g, b)；
 * - < 100% → 输出 rgba(r, g, b, a)（精确到两位小数）。
 */
export function setColorAlphaPercent(currentValue, percent) {
  const parsed = parseColor(currentValue) || { r: 0, g: 0, b: 0, a: 1 };
  const pct = Math.max(0, Math.min(100, Math.round(Number(percent))));
  const a = Number.isFinite(pct) ? pct / 100 : 1;
  if (a >= 0.995) {
    return /^#/.test(String(currentValue ?? "").trim())
      ? formatHexRgb(parsed)
      : formatColor({ r: parsed.r, g: parsed.g, b: parsed.b, a: 1 });
  }
  return formatColor({ r: parsed.r, g: parsed.g, b: parsed.b, a });
}

/** 把半透明前景按 alpha 合成到背景上，用于准确计算叠加后的实际亮度。 */
export function compositeOver(foreground, background) {
  const fg = parseColor(foreground);
  if (!fg) return String(foreground || "").trim();
  if (fg.a >= 0.999) return formatColor(fg);
  const bg = parseColor(background);
  if (!bg) return formatColor({ ...fg, a: 1 });
  const a = fg.a;
  return formatColor({
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  });
}

/**
 * 在 base 中混入 ratio 比例的 other（保留 base 的透明度）。
 * 任一颜色无法解析时退回 CSS color-mix()，交给浏览器计算。
 */
export function mixColors(base, other, ratio) {
  const t = Math.max(0, Math.min(1, Number(ratio) || 0));
  const a = parseColor(base);
  const b = parseColor(other);
  if (!a || !b) {
    if (!base) return other || "";
    if (!other) return base;
    return `color-mix(in srgb, ${other} ${Math.round(t * 1000) / 10}%, ${base})`;
  }
  return formatColor({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
    a: a.a,
  });
}

/** WCAG 相对亮度（0 = 黑，1 = 白）；带透明度时可指定底色先合成再计算。 */
export function relativeLuminance(value, backdrop = null) {
  const resolved = backdrop ? compositeOver(value, backdrop) : value;
  const c = parseColor(resolved);
  if (!c) return null;
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** 背景偏暗用 dark，否则 light；背景无法解析时看文字（文字亮 → dark）。 */
export function pickColorScheme(background, foreground) {
  const bg = relativeLuminance(background);
  if (bg !== null) return bg < 0.4 ? "dark" : "light";
  const fg = relativeLuminance(foreground);
  if (fg !== null) return fg > 0.4 ? "dark" : "light";
  return "dark";
}

/** 根据背景亮度（半透明时先叠在 backdrop 上）挑选高对比文字色。 */
export function pickContrastText(background, backdrop = null) {
  const lum = relativeLuminance(background, backdrop);
  if (lum === null) return "rgb(255, 255, 255)";
  return lum > 0.4 ? "rgb(21, 20, 26)" : "rgb(255, 255, 255)";
}

/**
 * 为显式颜色的输入框计算聚焦态背景：
 * - 半透明色（如主题粉色 rgba(255, 77, 80, 0.6)）提高少量不透明度，保留原色系；
 * - 不透明色向文字方向微混，避免聚焦时突兀变色。
 */
export function deriveFieldFocus(fieldBg, bg, fg) {
  const parsed = parseColor(fieldBg);
  if (!parsed) return fieldBg;
  if (parsed.a < 0.99) {
    return formatColor({
      r: parsed.r,
      g: parsed.g,
      b: parsed.b,
      a: Math.min(1, parsed.a + MIX.fieldFocusAlphaBoost),
    });
  }
  return mixColors(fieldBg, fg || bg, MIX.fieldFocusShift);
}

/** 清理颜色字符串：合法可解析的格式化为标准 rgb()/rgba()，其余合法 CSS 字符串保留原样。 */
function cleanColor(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const parsed = parseColor(text);
  return parsed ? formatColor(parsed) : text;
}

/**
 * 解析完整全局配色（主入口：浏览器层、设置页预览、单测共用）。
 *
 * @param {{
 *   theme?: {
 *     bg?: string,
 *     fg?: string,
 *     fieldBg?: string,
 *     fieldBgFocus?: string,
 *     fieldFg?: string,
 *     accent?: string,
 *     popupBg?: string,
 *     popupFg?: string,
 *     fallbackScheme?: "dark" | "light",
 *   },
 *   overrides?: Record<string, string>,
 * }} input
 */
export function resolveFlarefoxPalette({ theme = {}, overrides = {} } = {}) {
  const t = theme && typeof theme === "object" ? theme : {};
  const o = overrides && typeof overrides === "object" ? overrides : {};

  const fallbackScheme = t.fallbackScheme === "light" ? "light" : "dark";
  const fallbackBg = fallbackScheme === "light" ? "rgb(249, 249, 251)" : "rgb(26, 26, 26)";
  const fallbackFg = fallbackScheme === "light" ? "rgb(21, 20, 26)" : "rgb(249, 249, 250)";

  const userBg = cleanColor(o.bg);
  const userFg = cleanColor(o.fg);
  const userFieldBg = cleanColor(o.fieldBg);
  const userFieldFg = cleanColor(o.fieldFg);
  const userAccent = cleanColor(o.accent);
  const userActiveFg = cleanColor(o.activeFg);
  const userPopupBg = cleanColor(o.popupBg);
  const userHoverBg = cleanColor(o.hoverBg);
  const userTabBg = cleanColor(o.tabBg);

  const themeBg = cleanColor(t.bg);
  const themeFg = cleanColor(t.fg);
  const themeFieldBg = cleanColor(t.fieldBg);
  const themeFieldBgFocus = cleanColor(t.fieldBgFocus);
  const themeFieldFg = cleanColor(t.fieldFg);
  const themeAccent = cleanColor(t.accent);
  const themePopupBg = cleanColor(t.popupBg);
  const themePopupFg = cleanColor(t.popupFg);

  // 1) 主背景与主文字（彼此独立，缺失则按系统明暗兜底）
  const background = userBg || themeBg || fallbackBg;
  const colorScheme = pickColorScheme(background, userFg || themeFg || fallbackFg);
  const foreground =
    userFg || themeFg || (colorScheme === "light" ? "rgb(21, 20, 26)" : "rgb(249, 249, 250)");

  // 2) 输入框（地址栏 / 侧栏搜索框 / 历史搜索框）：自设 > 主题显式值 > 推算兜底
  const fieldBackground = userFieldBg || themeFieldBg || mixColors(background, foreground, MIX.field);
  const fieldBackgroundFocus =
    (!userFieldBg && themeFieldBgFocus) ||
    (userFieldBg || themeFieldBg
      ? deriveFieldFocus(fieldBackground, background, foreground)
      : mixColors(background, foreground, MIX.fieldFocus));
  const fieldForeground =
    userFieldFg ||
    (!userFieldBg && themeFieldFg) ||
    (userFieldBg ? pickContrastText(fieldBackground, background) : foreground);

  // 3) 强调色（激活标签 / 全局按钮与焦点框）与激活文字
  const accent = userAccent || themeAccent || mixColors(background, foreground, MIX.accent);
  const activeForeground = userActiveFg || pickContrastText(accent, background);

  // 4) 浮层 / 菜单 / 提示框：自设 > 主题显式值 > 推算兜底
  const popupBackground = userPopupBg || themePopupBg || mixColors(background, foreground, MIX.popup);
  const popupForeground =
    (!userPopupBg && themePopupFg) || pickContrastText(popupBackground, background);
  const popupBorder = mixColors(popupBackground, popupForeground, MIX.border);

  // 5) 悬停与普通标签底色
  const hoverBackground = userHoverBg || `color-mix(in srgb, ${accent} 45%, transparent)`;
  const itemActiveBackground = userHoverBg
    ? `color-mix(in srgb, ${userHoverBg} 80%, currentColor)`
    : `color-mix(in srgb, ${accent} 65%, transparent)`;
  const tabBackground = userTabBg;

  // 6) 页面表面、边框、次级文字与强调色交互态
  const boxBackground = mixColors(background, foreground, MIX.box);
  const boxBackgroundStrong = mixColors(background, foreground, MIX.boxStrong);
  const border = mixColors(background, foreground, MIX.border);
  const borderStrong = mixColors(background, foreground, MIX.borderStrong);
  const foregroundDim = mixColors(foreground, background, MIX.textDim);
  const accentHover = `color-mix(in srgb, ${accent} 86%, ${activeForeground})`;
  const accentActive = `color-mix(in srgb, ${accent} 72%, ${activeForeground})`;

  return {
    colorScheme,
    background,
    foreground,
    foregroundDim,
    fieldBackground,
    fieldBackgroundFocus,
    fieldForeground,
    accent,
    accentHover,
    accentActive,
    activeForeground,
    popupBackground,
    popupForeground,
    popupBorder,
    hoverBackground,
    itemActiveBackground,
    tabBackground,
    boxBackground,
    boxBackgroundStrong,
    border,
    borderStrong,
  };
}

/**
 * 计算设置页在各色槽关闭自定义时展示的默认颜色（即当前 Firefox 主题提供的值，缺失项为推算值）。
 * hoverBg 与 tabBg 给出实色起点，便于用户打开开关后直接用选色器微调。
 */
export function buildThemeDefaults(theme = {}) {
  const base = resolveFlarefoxPalette({ theme, overrides: {} });
  return {
    bg: base.background,
    fg: base.foreground,
    fieldBg: base.fieldBackground,
    accent: base.accent,
    popupBg: base.popupBackground,
    hoverBg: mixColors(base.background, compositeOver(base.accent, base.background), MIX.hoverPreview),
    activeFg: base.activeForeground,
    fieldFg: base.fieldForeground,
    tabBg: base.background,
  };
}

/**
 * 生成注入特权页面（chrome:// 与 about:）的原生配色变量声明（不含 @-moz-document 包裹）。
 */
export function buildPaletteDeclarations(p) {
  const d = (name, value) => `  ${name}: ${value} !important;`;
  const chrome = [
    d("color-scheme", p.colorScheme),
    d("--flarefox-bg", p.background),
    d("--flarefox-fg", p.foreground),
    d("--flarefox-fg-dim", p.foregroundDim),
    d("--flarefox-surface", p.boxBackground),
    d("--flarefox-surface-2", p.boxBackgroundStrong),
    d("--flarefox-border", p.border),
    d("--flarefox-field-bg", p.fieldBackground),
    d("--flarefox-field-fg", p.fieldForeground),
    d("--flarefox-accent", p.accent),
    d("--flarefox-accent-text", p.activeForeground),
    d("--flarefox-hover", p.hoverBackground),
    d("--color-accent-primary", p.accent),
    d("--color-accent-primary-hover", p.accentHover),
    d("--color-accent-primary-active", p.accentActive),
    d("--color-accent-primary-selected", p.accent),
    d("--button-background-color-primary", p.accent),
    d("--button-background-color-primary-hover", p.accentHover),
    d("--button-background-color-primary-active", p.accentActive),
    d("--button-text-color-primary", p.activeForeground),
    d("--button-text-color-primary-hover", p.activeForeground),
    d("--button-text-color-primary-active", p.activeForeground),
    d("--focus-outline-color", p.accent),
    d("--icon-color-information", p.accent),
    d("--button-background-color-hover", p.hoverBackground),
    d("--button-background-color-active", p.itemActiveBackground),
    d("--button-background-color-ghost-hover", p.hoverBackground),
    d("--button-background-color-ghost-active", p.itemActiveBackground),
    d("--button-background-color-menu-hover", p.hoverBackground),
    d("--button-background-color-menu-active", p.itemActiveBackground),
    d("--toolbarbutton-background-color-hover", p.hoverBackground),
    d("--toolbarbutton-background-color-active", p.itemActiveBackground),
    d("--toolbox-background-color", p.background),
    d("--toolbox-background-color-inactive", p.background),
    d("--toolbox-text-color", p.foreground),
    d("--toolbox-text-color-inactive", p.foreground),
    d("--toolbar-background-color", p.background),
    d("--toolbar-text-color", p.foreground),
    d("--toolbar-field-background-color", p.fieldBackground),
    d("--toolbar-field-background-color-focus", p.fieldBackgroundFocus),
    d("--toolbar-field-color", p.fieldForeground),
    d("--toolbar-field-text-color", p.fieldForeground),
    d("--toolbar-field-text-color-focus", p.fieldForeground),
    d("--sidebar-background-color", p.background),
    d("--sidebar-text-color", p.foreground),
    d("--chrome-content-separator-color", p.border),
  ];
  const popup = [
    d("color-scheme", p.colorScheme),
    d("--panel-background-color", p.popupBackground),
    d("--panel-text-color", p.popupForeground),
    d("--panel-border-color", p.popupBorder),
  ];
  const page = [
    d("color-scheme", p.colorScheme),
    d("--background-color-canvas", p.background),
    d("--background-color-box", p.boxBackground),
    d("--text-color", p.foreground),
    d("--border-color", p.borderStrong),
    d("--border-color-card", p.border),
    d("--card-border-color", p.border),
    d("--table-background-color", p.boxBackground),
    d("--in-content-page-background", p.background),
    d("--in-content-page-color", p.foreground),
    d("--newtab-background-color", p.background),
    d("--newtab-background-color-secondary", p.boxBackground),
    d("--newtab-text-primary-color", p.foreground),
  ];
  return { chrome: chrome.join("\n"), popup: popup.join("\n"), page: page.join("\n") };
}

/** 生成完整的进程级 USER_SHEET CSS（只匹配 chrome:// 与特权 about:，不影响普通网页）。 */
export function buildGlobalStyleSheet(p) {
  const decls = buildPaletteDeclarations(p);
  return `@-moz-document url-prefix("chrome:"), regexp("^about:(?!blank|srcdoc).*$") {
@media not (forced-colors) {
:root {
${decls.chrome}
}
panel {
${decls.popup}
}
@media not (-moz-platform: macos) {
menupopup, tooltip {
${decls.popup}
}
tooltip {
  background-color: ${p.popupBackground} !important;
  color: ${p.popupForeground} !important;
  border-color: ${p.popupBorder} !important;
}
}
}
}
@-moz-document url-prefix("chrome://flarefox/"), regexp("^about:(?!blank|srcdoc|reader).*$") {
@media not (forced-colors) {
:root {
${decls.page}
}
}
}`;
}
