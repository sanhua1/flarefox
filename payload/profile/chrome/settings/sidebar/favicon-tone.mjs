/* Flarefox: 深色背景下自动反色近黑的网站图标（共享给侧栏、书签工具栏/菜单、同步标签页、历史页与预览）。
 *
 * 问题：有些站点只提供黑色图标（例如黑色 logo / 黑色圆形图标），深色主题下和背景融成一片。
 * 这里用 canvas 取一次 16×16 像素，按“不透明像素的平均最大通道值”判断是否近黑；只给近黑图标加
 * `.is-dark-favicon`（或 XUL 上的 `data-ff-dark-favicon="true"`），由 CSS 在深色主题下应用
 * `invert(1) hue-rotate(180deg)`（色相基本不变，黑色变白色）。
 *
 * 关键保护：
 *  - `chrome://` / `resource://` / `moz-icon://` 与含 `currentColor` / `context-fill` 的内联 SVG
 *    本身会随深浅主题自适应，画到离屏 canvas 会退化成纯黑，必须跳过（绝不反色）。
 *  - `page-icon:` 未命中 Places 缓存时会返回默认小地球 `defaultFavicon.svg`（同样使用 `context-fill`），
 *    采样前缓存一次默认小地球的 16×16 像素指纹，逐字节一致时视为默认图标跳过。
 *  - 使用 XHTML 命名空间创建临时 `<img>` / `<canvas>`，同时兼容 HTML 页面与主窗口 XUL 文档。
 */

const XHTML_NS = "http://www.w3.org/1999/xhtml";

/** 不透明像素的平均最大通道 ≤ 此值视为“近黑”（0~255）。 */
export const DARK_ICON_MAX = 80;

/** 背景相对亮度低于此值视为深色主题（0~255，按 sRGB 直接加权）。 */
export const DARK_BG_MAX = 110;

export const DEFAULT_FAVICON_URL = "chrome://global/skin/icons/defaultFavicon.svg";

const MAX_CACHE = 512;
const cache = new Map(); // url -> "dark" | "light" | "unknown"
const pending = new Map(); // url -> Promise<"dark" | "light" | "unknown">
let defaultGlobePromise = null; // Promise<Uint8ClampedArray | null>

/**
 * 判断图标地址是否属于“随深浅主题自适应”的内置矢量/系统图标（绝不应反色）。
 */
export function isThemeAdaptiveIconUrl(url) {
  const s = String(url || "").trim();
  if (!s) return true;
  if (/^(chrome|resource|moz-icon):/i.test(s)) return true;
  if (/^data:image\/svg\+xml/i.test(s)) {
    let decoded = s;
    try {
      decoded = decodeURIComponent(s);
    } catch (_) {}
    if (/currentcolor|context-fill|context-stroke/i.test(decoded)) return true;
  }
  return false;
}

/** 比较两块 RGBA 像素数据是否逐字节完全一致。 */
export function pixelsEqual(a, b) {
  if (!a || !b || !a.length || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** 从 CSS `background-image` / `list-style-image` 中提取 `url(...)` 里的地址。 */
export function extractCssUrl(value) {
  const s = String(value || "").trim();
  if (!s || s === "none") return "";
  const m = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/i.exec(s);
  return (m && (m[1] ?? m[2] ?? m[3]) || "").trim();
}

/**
 * 从 RGBA 像素数据判断图标明暗。
 * 只看 alpha ≥ 16 的像素；用 max(r,g,b) 而不是亮度，避免纯红 / 纯蓝这类
 * 亮度低但很鲜艳的图标被误判成“近黑”。
 */
export function toneFromPixels(data) {
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    sum += r > g ? (r > b ? r : b) : g > b ? g : b;
    count++;
  }
  if (!count) return "unknown";
  return sum / count <= DARK_ICON_MAX ? "dark" : "light";
}

/** 解析 rgb()/rgba()/hex/color(srgb ...) 为 { r, g, b, a }；失败返回 null。 */
function parseBgColor(color) {
  const text = String(color || "").trim().toLowerCase();
  if (!text || text === "transparent") return null;

  const srgb = /^color\(\s*srgb\s+([^)]*)\)$/.exec(text)?.[1];
  if (srgb) {
    const parts = srgb.split(/[\s/]+/).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    const ch = (p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p) * 255);
    const [r, g, b] = parts.slice(0, 3).map(ch);
    let a = 1;
    if (parts[3] !== undefined) a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r, g, b, a: Math.max(0, Math.min(1, a)) };
  }

  const rgb = /^rgba?\(\s*([^)]*)\)$/.exec(text)?.[1];
  if (rgb) {
    const parts = rgb.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    const ch = (p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const [r, g, b] = parts.slice(0, 3).map(ch);
    let a = 1;
    if (parts[3] !== undefined) a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r, g, b, a: Math.max(0, Math.min(1, a)) };
  }

  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1];
  if (!hex || ![3, 4, 6, 8].includes(hex.length)) return null;
  const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
  const n = (i) => parseInt(full.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? n(6) / 255 : 1 };
}

/**
 * 解析 rgb()/rgba()/hex/color(srgb ...) 判断是否深色背景；解析失败按浅色处理。
 * 可选 backdrop：当 color 带透明度时，先与不透明 backdrop 合成再判定（未传则直接看 color 的 RGB）。
 */
export function isDarkBackground(color, backdrop = null) {
  const c = parseBgColor(color);
  if (!c) return backdrop ? isDarkBackground(backdrop) : false;
  let { r, g, b, a } = c;
  if (backdrop && a < 1) {
    const bg = parseBgColor(backdrop);
    if (bg) {
      r = r * a + bg.r * (1 - a);
      g = g * a + bg.g * (1 - a);
      b = b * a + bg.b * (1 - a);
    }
  } else if (a === 0) {
    return false;
  }
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < DARK_BG_MAX;
}

function cacheTone(url, tone) {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(url, tone);
}

function createHtmlEl(doc, tag) {
  return doc.createElementNS ? doc.createElementNS(XHTML_NS, tag) : doc.createElement(tag);
}

/** 独立加载图标地址并采样 16×16 RGBA 数据（兼容 HTML 与 XUL 文档、以及无全局 setTimeout 的 .sys.mjs）。 */
function sampleUrlPixels(doc, url) {
  return new Promise((resolve) => {
    let settled = false;
    const win = doc?.defaultView || globalThis;
    const img = createHtmlEl(doc, "img");
    const finish = (data) => {
      if (settled) return;
      settled = true;
      img.onload = img.onerror = null;
      resolve(data);
    };
    const timer = win.setTimeout ? win.setTimeout(() => finish(null), 3000) : 0;
    const clear = () => {
      if (timer && win.clearTimeout) win.clearTimeout(timer);
    };
    img.onload = () => {
      clear();
      if (!img.naturalWidth || !img.naturalHeight) return finish(null);
      try {
        const canvas = createHtmlEl(doc, "canvas");
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return finish(null);
        ctx.clearRect(0, 0, 16, 16);
        ctx.drawImage(img, 0, 0, 16, 16);
        finish(ctx.getImageData(0, 0, 16, 16).data);
      } catch (_) {
        finish(null);
      }
    };
    img.onerror = () => {
      clear();
      finish(null);
    };
    img.src = url;
  });
}

function getDefaultGlobePixels(doc) {
  if (!defaultGlobePromise) {
    defaultGlobePromise = sampleUrlPixels(doc, DEFAULT_FAVICON_URL).catch(() => null);
  }
  return defaultGlobePromise;
}

/**
 * 分类任意图标 URL（带共享缓存与并发去重），返回 "dark" | "light" | "unknown"。
 */
export function classifyFaviconUrl(doc, url) {
  const s = String(url || "").trim();
  if (!s) return Promise.resolve("unknown");
  if (isThemeAdaptiveIconUrl(s)) return Promise.resolve("light");
  const known = cache.get(s);
  if (known) return Promise.resolve(known);
  const inflight = pending.get(s);
  if (inflight) return inflight;

  const job = (async () => {
    try {
      const data = await sampleUrlPixels(doc, s);
      if (!data) {
        cacheTone(s, "unknown");
        return "unknown";
      }
      if (/^page-icon:/i.test(s)) {
        const globe = await getDefaultGlobePixels(doc);
        if (globe && pixelsEqual(data, globe)) {
          cacheTone(s, "light");
          return "light";
        }
      }
      const tone = toneFromPixels(data);
      cacheTone(s, tone);
      return tone;
    } catch (_) {
      cacheTone(s, "unknown");
      return "unknown";
    } finally {
      pending.delete(s);
    }
  })();

  pending.set(s, job);
  return job;
}

function faviconUrlOf(img) {
  return img?.dataset?.src || img?.getAttribute?.("src") || "";
}

function setTargetDark(el, isDark, { className = "is-dark-favicon", attr = "" } = {}) {
  if (!el) return;
  if (attr) {
    if (isDark) el.setAttribute(attr, "true");
    else el.removeAttribute(attr);
  } else {
    el.classList.toggle(className, isDark);
  }
}

/**
 * 给任意承载图标的元素（<img> / <div> / XUL <toolbarbutton> / <menuitem>）补上明暗标记。
 * 通过记录最近一次请求 URL 避免异步返回时元素已换图导致的竞态。
 */
export function annotateFaviconTarget(el, url, opts = {}) {
  if (!el) return;
  const s = String(url || "").trim();
  el._ffFavToneUrl = s;
  if (!s || isThemeAdaptiveIconUrl(s)) {
    setTargetDark(el, false, opts);
    return;
  }
  const known = cache.get(s);
  if (known) {
    setTargetDark(el, known === "dark", opts);
    return;
  }
  setTargetDark(el, false, opts);
  const doc = el.ownerDocument;
  if (!doc) return;
  classifyFaviconUrl(doc, s).then((tone) => {
    if (el._ffFavToneUrl !== s) return;
    setTargetDark(el, tone === "dark", opts);
  });
}

/**
 * 给一个 <img> 元素补上 `.is-dark-favicon` 标记（兼容原有签名，侧栏 / 历史页 / 预览共用）。
 */
export function annotateFavicon(img) {
  if (!img) return;
  annotateFaviconTarget(img, faviconUrlOf(img));
}

const EMBED_STYLE_ID = "ff-favicon-tone-style";
const EMBED_STYLE_HREF = "chrome://flarefox/content/sidebar/favicon-tone.css";

/** 同步嵌入的原生侧栏 iframe（如“同步的标签页”）的深浅主题标记。 */
export function syncEmbeddedFaviconScheme(frame, scheme) {
  try {
    frame?._ffWireFavTone?.();
    const fdoc = frame?.contentDocument;
    if (fdoc?.documentElement) fdoc.documentElement.dataset.faviconScheme = scheme;
  } catch (_) {}
}

/**
 * 监听嵌入在侧栏里的原生特权 HTML 面板（例如 chrome://browser/content/syncedtabs/sidebar.html）：
 * 注入反色样式，并对动态渲染的 `.item-icon-container`（background-image）与 `<img>` 自动标暗反色。
 */
export function attachEmbeddedFaviconTone(frame, getScheme) {
  if (!frame || frame._ffFavToneBound) return;
  frame._ffFavToneBound = true;
  let observer = null;
  let wiredDoc = null;
  let pollTimer = 0;

  const inspectEl = (el) => {
    if (!el || el.nodeType !== 1) return;
    if (el.classList?.contains("item-icon-container")) {
      const url = extractCssUrl(el.style?.backgroundImage || "");
      annotateFaviconTarget(el, url);
    } else if (el.localName === "img") {
      annotateFaviconTarget(el, el.getAttribute("src") || "");
    }
  };

  const scanSubtree = (root) => {
    if (!root) return;
    inspectEl(root);
    if (!root.querySelectorAll) return;
    for (const el of root.querySelectorAll(".item-icon-container, img")) inspectEl(el);
  };

  const wireDoc = () => {
    let fdoc;
    try {
      fdoc = frame.contentDocument;
    } catch (_) {
      return false;
    }
    if (!fdoc?.documentElement || fdoc.URL === "about:blank") return false;
    // 只处理同源特权 HTML 文档（例如 syncedtabs），跳过 XUL <tree> 或远程扩展页面
    if (fdoc.documentElement.localName !== "html") return true;
    if (wiredDoc === fdoc && fdoc.getElementById(EMBED_STYLE_ID)) {
      fdoc.documentElement.dataset.faviconScheme = getScheme();
      return true;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    try {
      if (!fdoc.getElementById(EMBED_STYLE_ID)) {
        const link = createHtmlEl(fdoc, "link");
        link.id = EMBED_STYLE_ID;
        link.rel = "stylesheet";
        link.href = EMBED_STYLE_HREF;
        (fdoc.head || fdoc.documentElement).append(link);
      }
      wiredDoc = fdoc;
      fdoc.documentElement.dataset.faviconScheme = getScheme();
      const target = fdoc.body || fdoc.documentElement;
      scanSubtree(target);
      const MO = fdoc.defaultView?.MutationObserver || frame.ownerDocument?.defaultView?.MutationObserver;
      if (MO) {
        observer = new MO((mutations) => {
          for (const m of mutations) {
            if (m.type === "attributes") inspectEl(m.target);
            else if (m.type === "childList") {
              for (const node of m.addedNodes) scanSubtree(node);
            }
          }
        });
        observer.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "src"] });
        fdoc.defaultView?.addEventListener("unload", () => observer?.disconnect(), { once: true });
      }
      return true;
    } catch (_) {
      return false;
    }
  };

  frame._ffWireFavTone = wireDoc;
  frame.addEventListener("load", wireDoc);
  const hostWin = frame.ownerDocument?.defaultView || globalThis;
  let tries = 0;
  const poll = () => {
    pollTimer = 0;
    if (!frame.isConnected) return;
    if (wireDoc()) return;
    if (++tries < 40 && hostWin.setTimeout) pollTimer = hostWin.setTimeout(poll, 120);
  };
  if (!wireDoc() && hostWin.setTimeout) pollTimer = hostWin.setTimeout(poll, 80);
  hostWin.addEventListener?.(
    "unload",
    () => {
      if (pollTimer && hostWin.clearTimeout) hostWin.clearTimeout(pollTimer);
      observer?.disconnect();
    },
    { once: true }
  );
}

