/* Flarefox: 深色背景下自动反色近黑的网站图标（共享给真实侧栏与设置页预览）。
 *
 * 问题：有些站点只提供黑色图标（例如黑色 logo / 黑色圆形图标），深色主题下和侧栏背景
 * 融成一片。CSS 无法读取图片颜色，这里用 canvas 取一次 16×16 像素，按“不透明像素的
 * 平均最大通道值”判断是否近黑；只给近黑图标加 `.is-dark-favicon`，由 sidebar.css 在
 * 深色主题下做换色（invert + hue-rotate，色相基本不变，黑色变白色）。
 *
 * 性能：每个图标地址只加载 / 采样一次，结果按 URL 缓存。采样用独立临时 <img>，
 *       同一个地址通常直接命中浏览器的图片缓存，不产生实际网络流量；拿不到像素
 *       （画布被污染等）时保持原样。
 */

/** 不透明像素的平均最大通道 ≤ 此值视为“近黑”（0~255）。 */
export const DARK_ICON_MAX = 80;

/** 背景相对亮度低于此值视为深色主题（0~255，按 sRGB 直接加权）。 */
export const DARK_BG_MAX = 110;

const MAX_CACHE = 512;
const cache = new Map(); // url -> "dark" | "light" | "unknown"
const pending = new Set();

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

/** 解析 rgb()/rgba()/十六进制颜色，判断是否深色背景；解析失败按浅色处理。 */
export function isDarkBackground(color) {
  const text = String(color || "").trim();
  if (!text || text === "transparent") return false;
  let r;
  let g;
  let b;
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(text);
  if (rgb) {
    [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  } else {
    const hex = /^#([0-9a-f]{3,8})$/i.exec(text);
    if (!hex) return false;
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = h.slice(0, 3).replace(/./g, (c) => c + c);
    if (h.length < 6) return false;
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
  }
  if (![r, g, b].every(Number.isFinite)) return false;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < DARK_BG_MAX;
}

function cacheTone(url, tone) {
  if (cache.size >= MAX_CACHE) {
    // Map 保持插入顺序：先删最旧的
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(url, tone);
}

function faviconUrlOf(img) {
  return img?.dataset?.src || img?.getAttribute?.("src") || "";
}

function applyToneToDocument(doc, url, tone) {
  if (!doc) return;
  for (const el of doc.querySelectorAll("img.fav-img")) {
    if (faviconUrlOf(el) !== url) continue;
    el.classList.toggle("is-dark-favicon", tone === "dark");
  }
}

/** 独立加载图标地址，避免复用行内 <img> 时取到上一张图的竞态。 */
function loadFaviconImage(doc, url) {
  return new Promise((resolve, reject) => {
    const img = doc.createElement("img");
    const done = (fn, value) => {
      img.onload = img.onerror = null;
      fn(value);
    };
    img.onload = () => done(resolve, img);
    img.onerror = () => done(reject, new Error("favicon load failed"));
    setTimeout(() => done(reject, new Error("favicon load timeout")), 3000);
    img.src = url;
  });
}

async function classifyUrl(doc, url) {
  let img;
  try {
    img = await loadFaviconImage(doc, url);
  } catch (_) {
    return "unknown";
  }
  if (!img.naturalWidth || !img.naturalHeight) return "unknown";
  try {
    const canvas = doc.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "unknown";
    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(img, 0, 0, 16, 16);
    return toneFromPixels(ctx.getImageData(0, 0, 16, 16).data);
  } catch (_) {
    return "unknown";
  }
}

/**
 * 给一个 .fav-img 元素补上明暗标记；同一个图标地址只判定一次。
 * 设置 src 之后调用即可；判断结果异步返回后会自动应用到文档里相同的图标。
 */
export function annotateFavicon(img) {
  if (!img) return;
  const url = faviconUrlOf(img);
  const known = cache.get(url);
  if (known) {
    img.classList.toggle("is-dark-favicon", known === "dark");
    return;
  }
  img.classList.remove("is-dark-favicon");
  if (!url || pending.has(url)) return;
  pending.add(url);
  classifyUrl(img.ownerDocument, url)
    .then((tone) => {
      cacheTone(url, tone);
      applyToneToDocument(img.ownerDocument, url, tone);
    })
    .catch(() => cacheTone(url, "unknown"))
    .finally(() => pending.delete(url));
}
