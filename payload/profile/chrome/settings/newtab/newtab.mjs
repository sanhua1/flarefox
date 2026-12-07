// Flarefox new tab page (about:flarefox-newtab). Privileged page: data via FlarefoxNewTab.sys.mjs,
// search via Services.search. Layout and behaviour: docs/NEWTAB-PLAN.md.

import { NEWTAB_PREF, NEWTAB_STYLES_PREF } from "./newtab-config.mjs";
import { formatClock, formatDateLine, msUntilNextTick } from "./clock-logic.mjs";
import { matchLibraryIcon } from "./icon-library.mjs";
import { parseCssColor, averageRgba, themeGradientColor, effectiveSearchBg, pickSearchForeground } from "./search-tone.mjs";
import { resolveCardIcon, faviconLook, tileTextScale, gridGeometry, groupIconKey, GROUP_ICONS } from "./icon-logic.mjs";
import { S, IS_ZH } from "./newtab-strings.mjs";
import { engineHost, glyphForHost } from "./engine-icons.mjs";
import { h, toast, openMenu, closeMenu, openDialog, getSearchService } from "./newtab-ui.mjs";
import { openSettingsDrawer, closeSettingsDrawer } from "./newtab-settings.mjs";
import { uploadImage, releaseImage, providerLabel } from "chrome://flarefox/content/modules/image-host.mjs";

const Data = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxNewTab.sys.mjs");
const { SearchSuggestionController } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/search/SearchSuggestionController.sys.mjs"
);
const { PrivateBrowsingUtils } = ChromeUtils.importESModule("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");

const $ = (id) => document.getElementById(id);
const state = {
  config: Data.readConfig(),
  groups: [],
  folderGuid: "",
  current: "", // active group guid
  engine: null,
  iconIndex: null, // icon library index (Data.getIconIndex), null until loaded / offline
};
const isPrivate = PrivateBrowsingUtils.isContentWindowPrivate(window);

document.title = S.title;

// ---------------------------------------------------------------------------
// Config → CSS
// ---------------------------------------------------------------------------

const SHAPE_RADIUS = { round: "50%", rounded: "22%", square: "8%" };

function applyConfig() {
  const c = state.config;
  const r = document.documentElement.style;
  r.setProperty("--clock-size", c.clockSize + "px");
  r.setProperty("--clock-weight", c.clockWeight);
  r.setProperty("--clock-color", c.clockColor);
  r.setProperty("--search-width", c.searchWidth + "px");
  r.setProperty("--search-height", c.searchHeight + "px");
  r.setProperty("--search-radius", c.searchRadius + "px");
  r.setProperty("--search-opacity", c.searchOpacity);
  // search box background: "" = the Flarefox theme (CSS fallback to --flarefox-bg); foreground is computed in real time
  // by updateSearchTone() from the composited wallpaper + mask + search box surface (not the raw theme / box colour alone)
  if (c.searchColor) r.setProperty("--search-bg", c.searchColor.slice(0, 7));
  else r.removeProperty("--search-bg");
  r.setProperty("--icon-size", c.iconSize + "px");
  r.setProperty("--icon-radius", SHAPE_RADIUS[c.iconShape]);
  r.setProperty("--icon-opacity", c.iconOpacity);
  r.setProperty("--gap-y", c.gridGapY + "px");
  r.setProperty("--label-size", c.labelSize + "px");
  r.setProperty("--label-color", c.labelColor);
  r.setProperty("--groupbar-opacity", c.groupBarOpacity);
  r.setProperty("--wall-blur", c.wallpaperBlur + "px");
  r.setProperty("--wall-mask", c.wallpaperMask);
  const b = document.body.classList;
  b.toggle("bar-left", c.groupBarSide === "left");
  b.toggle("bar-icons-only", !c.groupBarLabels);
  b.toggle("bar-autohide", c.groupBarAutoHide);
  b.toggle("no-label", !c.labelShow);
  b.toggle("shadow", c.textShadow);
  b.toggle("minimal", c.minimal);
  $("clock").hidden = !c.clockShow;
  $("date").hidden = !c.dateShow;
  $("search").hidden = !c.searchShow;
  layoutGrid();
  tickClock();
  applyWallpaper();
  updateSearchTone();
}

// ---------------------------------------------------------------------------
// Search box foreground tone (real-time composited contrast)
// ---------------------------------------------------------------------------

let toneCanvas = null;
let toneCtx = null;

function searchSampleRect() {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const el = $("search");
  const r = el && !el.hidden ? el.getBoundingClientRect() : null;
  if (r && r.width >= 2 && r.height >= 2) return { left: r.left, top: r.top, width: r.width, height: r.height, vw, vh };
  const width = Math.min(state.config.searchWidth, Math.max(200, vw - 160));
  return { left: (vw - width) / 2, top: vh * 0.3, width, height: state.config.searchHeight, vw, vh };
}

/** Average wallpaper RGB directly behind #search (before #mask and #search itself). */
function sampleBehindSearch() {
  const c = state.config;
  const rect = searchSampleRect();
  const canvas = $("wall-canvas");
  const isImageWall = wallKey && wallKey !== "theme" && !wallKey.startsWith("color:");
  if (isImageWall && canvas && canvas.width > 0 && canvas.height > 0) {
    try {
      if (!toneCanvas) {
        toneCanvas = document.createElement("canvas");
        toneCanvas.width = 16;
        toneCanvas.height = 4;
        toneCtx = toneCanvas.getContext("2d", { willReadFrequently: true });
      }
      const sx = Math.max(0, Math.floor((rect.left / rect.vw) * canvas.width));
      const sy = Math.max(0, Math.floor((rect.top / rect.vh) * canvas.height));
      const sw = Math.max(1, Math.min(canvas.width - sx, Math.ceil((rect.width / rect.vw) * canvas.width)));
      const sh = Math.max(1, Math.min(canvas.height - sy, Math.ceil((rect.height / rect.vh) * canvas.height)));
      toneCtx.clearRect(0, 0, 16, 4);
      toneCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, 16, 4);
      return averageRgba(toneCtx.getImageData(0, 0, 16, 4).data);
    } catch {}
  }
  if (c.wallpaperType === "color") return parseCssColor(c.wallpaperColor);
  const themeBg = getComputedStyle(document.documentElement).getPropertyValue("--flarefox-bg").trim();
  const t = ((rect.left + rect.width / 2) / rect.vw + (rect.top + rect.height / 2) / rect.vh) / 2;
  return themeGradientColor(themeBg, t);
}

/** Recompute --search-fg (#ffffff / #1d1d22) from the actual composited colour of #search. */
function updateSearchTone() {
  const c = state.config;
  const behindRgb = sampleBehindSearch();
  const themeBg = getComputedStyle(document.documentElement).getPropertyValue("--flarefox-bg").trim();
  const boxColor = c.searchColor ? c.searchColor.slice(0, 7) : themeBg || "#000000";
  const focused = !!$("search")?.matches(":focus-within");
  const effBg = effectiveSearchBg({
    behindRgb,
    wallMask: c.wallpaperMask,
    boxColor,
    boxOpacity: c.searchOpacity,
    focused,
  });
  const fg = pickSearchForeground(effBg);
  document.documentElement.style.setProperty("--search-fg", fg);
  return { behindRgb, effBg, fg, focused };
}

// ---------------------------------------------------------------------------
// Clock
// ---------------------------------------------------------------------------

let clockTimer = 0;
function tickClock() {
  clearTimeout(clockTimer);
  const c = state.config;
  const now = new Date();
  const { text, suffix } = formatClock(now, { hour24: c.clockHour24, seconds: c.clockSeconds });
  $("clock-time").textContent = text;
  $("clock-suffix").textContent = suffix;
  $("date").textContent = formatDateLine(now, { isZh: IS_ZH, week: c.dateWeek, lunar: c.dateLunar }).join(" ");
  clockTimer = setTimeout(tickClock, msUntilNextTick(now, c.clockSeconds));
}

// ---------------------------------------------------------------------------
// Wallpaper (URL synced, image cached locally — DECISIONS #21)
// ---------------------------------------------------------------------------

let wallKey = null;
// Image wallpapers are blurred ONCE into a canvas (bakeWallpaper) instead of a CSS `filter: blur()` on a full-screen
// element: WebRender re-runs a CSS blur every frame anything on the page changes, which made the settings drawer's
// live preview stutter (2026-12-04).
// The canvas result is also saved as a screen-sized JPEG ("baked", FlarefoxNewTab.readBakedWallpaper): a new tab
// shows that at once instead of decoding the original again (a 5600×3200 JPEG took ~300 ms per tab). The original
// is only loaded when the size / blur no longer match the baked copy.
let wallImage = null; // ImageBitmap | HTMLImageElement of the original; null while only the baked copy is shown
let bakedKey = ""; // "WxH:blur" the canvas currently shows ("" = stretched interim / nothing)
let bakeTimer = 0;
let saveBakedTimer = 0;
let originalPending = false;

function wallCanvas() {
  let canvas = $("wall-canvas");
  if (!canvas) {
    canvas = h("canvas", { id: "wall-canvas" });
    $("wallpaper").append(canvas);
  }
  return canvas;
}

function dropWallImage() {
  wallImage?.close?.();
  wallImage = null;
  bakedKey = "";
  clearTimeout(saveBakedTimer);
  $("wall-canvas")?.remove();
}

function setWallBackground(css) {
  dropWallImage();
  $("wallpaper").style.setProperty("--wall-bg", css);
  $("wallpaper").classList.remove("loading");
  updateSearchTone();
}

/** Canvas size (device pixels) and blur for the current window: { w, ht, blur, key }. */
function wallTarget() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(window.innerWidth * dpr));
  const ht = Math.max(1, Math.round(window.innerHeight * dpr));
  const blur = state.config.wallpaperBlur * dpr;
  return { w, ht, blur, key: `${w}x${ht}:${blur}` };
}

/** Draw `img` "cover"-fitted (and blurred) into the canvas. */
function drawCover(img, w, ht, blur) {
  const canvas = wallCanvas();
  canvas.width = w;
  canvas.height = ht;
  const ctx = canvas.getContext("2d");
  // inflate the drawn area so the blur does not fade in from transparent edges (the old CSS used inset: -2.5 × blur)
  const pad = blur * 2.5;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.max((w + pad * 2) / iw, (ht + pad * 2) / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.clearRect(0, 0, w, ht);
  ctx.filter = blur > 0 ? `blur(${blur}px)` : "none";
  ctx.drawImage(img, (w - dw) / 2, (ht - dh) / 2, dw, dh);
  ctx.filter = "none";
  updateSearchTone();
}

/** Draw the original blurred into the canvas; skipped when size / blur did not change. */
function bakeWallpaper() {
  clearTimeout(bakeTimer);
  const t = wallTarget();
  if (t.key === bakedKey) return;
  if (!wallImage) {
    loadOriginal(); // only the baked copy is on screen: redraw from the original
    return;
  }
  bakedKey = t.key;
  drawCover(wallImage, t.w, t.ht, t.blur);
  scheduleSaveBaked();
}

/** Re-bake soon (slider drags / window resizes fire in bursts). */
function scheduleBake() {
  if (!wallImage && !$("wall-canvas")) return;
  clearTimeout(bakeTimer);
  bakeTimer = setTimeout(bakeWallpaper, 60);
}

/** Keep the canvas as the baked copy for the next new tab (once things settle; not for a hidden / tiny page). */
function scheduleSaveBaked() {
  clearTimeout(saveBakedTimer);
  const key = wallKey;
  const size = bakedKey;
  saveBakedTimer = setTimeout(() => {
    const canvas = $("wall-canvas");
    if (!canvas || wallKey !== key || bakedKey !== size) return;
    if (document.visibilityState !== "visible" || canvas.width < 400 || canvas.height < 300) return;
    canvas.toBlob(
      async (blob) => {
        if (!blob || wallKey !== key || bakedKey !== size) return;
        try {
          await Data.writeBakedWallpaper(key, size, new Uint8Array(await blob.arrayBuffer()));
        } catch (e) {
          console.warn("[newtab] saving the baked wallpaper failed", e);
        }
      },
      "image/jpeg",
      0.92
    );
  }, 1000);
}

function showImage(img) {
  wallImage?.close?.();
  wallImage = img;
  bakedKey = "";
  bakeWallpaper();
  $("wallpaper").style.removeProperty("--wall-bg");
  $("wallpaper").classList.remove("loading");
}

/** Show the baked copy; true when it already matches this window (the original is not needed yet). */
function showBaked(bmp, size) {
  wallImage?.close?.();
  wallImage = null;
  const t = wallTarget();
  drawCover(bmp, t.w, t.ht, 0); // already blurred
  bmp.close();
  bakedKey = size === t.key ? size : "";
  $("wallpaper").style.removeProperty("--wall-bg");
  $("wallpaper").classList.remove("loading");
  return size === t.key;
}

async function loadOriginal() {
  if (originalPending || wallImage) return;
  originalPending = true;
  try {
    await loadOriginalWallpaper(wallKey);
  } finally {
    originalPending = false;
  }
}

async function showBytes(bytes, type) {
  const key = wallKey;
  const img = await createImageBitmap(new Blob([bytes], { type }));
  if (wallKey !== key) return img.close();
  showImage(img);
}

/** Last resort for a URL that could not be downloaded: let the image loader fetch it (not cached). */
async function showUrlDirect(url) {
  const key = wallKey;
  const img = new Image();
  img.src = url;
  await img.decode();
  if (wallKey === key) showImage(img);
}

async function downloadAndCache(key, url) {
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const type = res.headers.get("content-type") || "image/jpeg";
  const bytes = new Uint8Array(await res.arrayBuffer());
  await Data.writeWallpaperCache(key, bytes, type);
  return { bytes, type };
}

async function bingImageUrl() {
  const res = await fetch(`https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=${IS_ZH ? "zh-CN" : "en-US"}`, {
    credentials: "omit",
  });
  const json = await res.json();
  const path = json?.images?.[0]?.url;
  if (!path) throw new Error("bing: no image");
  return new URL(path, "https://www.bing.com").href;
}

async function applyWallpaper() {
  const c = state.config;
  const today = new Date().toISOString().slice(0, 10);
  const key =
    c.wallpaperType === "url" && c.wallpaperUrl
      ? c.wallpaperUrl
      : c.wallpaperType === "bing"
        ? "bing:" + today
        : c.wallpaperType === "local"
          ? "local"
          : c.wallpaperType === "color"
            ? "color:" + c.wallpaperColor
            : "theme";
  if (key === wallKey) return scheduleBake(); // same image: maybe a new blur radius
  wallKey = key;
  const el = $("wallpaper");
  if (key === "theme" || (c.wallpaperType === "url" && !c.wallpaperUrl)) {
    dropWallImage();
    el.style.removeProperty("--wall-bg");
    el.classList.remove("loading");
    updateSearchTone();
    return;
  }
  if (key.startsWith("color:")) return setWallBackground(c.wallpaperColor);
  const baked = await Data.readBakedWallpaper(key);
  if (wallKey !== key) return;
  if (baked) {
    try {
      const bmp = await createImageBitmap(new Blob([baked.bytes], { type: "image/jpeg" }));
      if (wallKey !== key) return bmp.close();
      if (showBaked(bmp, baked.size)) return;
    } catch (e) {
      console.warn("[newtab] baked wallpaper unusable", e);
    }
  }
  await loadOriginalWallpaper(key);
}

/** Decode the original image of wallpaper `key` (cache, else download) and bake it. */
async function loadOriginalWallpaper(key) {
  const c = state.config;
  const today = new Date().toISOString().slice(0, 10);
  const el = $("wallpaper");
  const cached = await Data.readWallpaperCache(key);
  if (wallKey !== key) return;
  if (cached) return showBytes(cached.bytes, cached.type);
  // A local image only exists on the device where it was chosen (DECISIONS #21); elsewhere show Bing's image.
  let fetchKey = key;
  if (key === "local") {
    fetchKey = "bing:" + today;
    const bing = await Data.readWallpaperCache(fetchKey);
    if (wallKey !== key) return;
    if (bing) return showBytes(bing.bytes, bing.type);
  }
  if (!$("wall-canvas")) el.classList.add("loading"); // keep a baked interim visible while downloading
  try {
    const url = fetchKey.startsWith("bing:") ? await bingImageUrl() : fetchKey;
    const { bytes, type } = await downloadAndCache(fetchKey, url);
    if (wallKey === key) await showBytes(bytes, type);
  } catch (e) {
    console.warn("[newtab] wallpaper failed", e);
    // last resort: let the browser load the URL directly (not cached)
    if (wallKey === key && !fetchKey.startsWith("bing:")) {
      await showUrlDirect(key).catch(() => wallKey === key && setWallBackground(c.wallpaperColor));
    } else if (wallKey === key) setWallBackground(c.wallpaperColor);
  }
}

// ---------------------------------------------------------------------------
// Uploaded images (modules/image-host.mjs, DECISIONS #25): nothing stays a local-only file, only the link syncs
// ---------------------------------------------------------------------------

/** Is `url` still used by the wallpaper or a shortcut (other than `exceptGuid`)? */
function imageInUse(url, exceptGuid = "") {
  if (!url) return false;
  if (Data.readConfig().wallpaperUrl === url) return true;
  return Object.entries(Data.readStyles()).some(([guid, st]) => guid !== exceptGuid && st?.src === url);
}

/** Delete an image Flarefox uploaded once nothing uses it any more (other devices see the same synced data). */
function releaseIfUnused(url, exceptGuid = "") {
  if (url && !imageInUse(url, exceptGuid)) releaseImage(url);
}

/** Upload a picked file with a toast; resolves to the direct link (throws on failure, after telling the user). */
async function uploadWithToast(file) {
  toast(S.uploading(providerLabel()), 60000);
  try {
    const { url } = await uploadImage(file);
    toast(S.uploaded);
    return url;
  } catch (e) {
    console.warn("[newtab] upload failed", e);
    toast(S.uploadFailed(String(e?.message || e)), 6000);
    throw e;
  }
}

/** Wallpaper picked in the settings drawer: upload it, use the link everywhere, delete the replaced upload. */
export async function uploadWallpaper(file) {
  const old = Data.readConfig().wallpaperUrl;
  const url = await uploadWithToast(file);
  // the bytes are already here: seed the wallpaper cache instead of downloading them again
  await Data.writeWallpaperCache(url, new Uint8Array(await file.arrayBuffer()), file.type || "image/jpeg");
  Data.saveConfig({ wallpaperUrl: url, wallpaperType: "url" });
  if (old !== url) releaseIfUnused(old);
  return url;
}

/** v0.7.19 and older kept a "local image" wallpaper only on this device → upload it once and switch to its link. */
async function migrateLocalWallpaper() {
  if (state.config.wallpaperType !== "local") return;
  const cached = await Data.readWallpaperCache("local");
  if (!cached) return; // another device: the device that has the image migrates it, the link then syncs here
  try {
    const { url } = await uploadImage(new Blob([cached.bytes], { type: cached.type }));
    await Data.writeWallpaperCache(url, cached.bytes, cached.type);
    Data.saveConfig({ wallpaperUrl: url, wallpaperType: "url" });
    toast(S.wallMigrated);
  } catch (e) {
    console.warn("[newtab] local wallpaper migration failed (retried on the next page)", e);
  }
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

async function currentEngine() {
  const name = state.config.searchEngine;
  const search = await getSearchService();
  const engines = await search.getVisibleEngines();
  const pick =
    (name && engines.find((e) => e.name === name || e.name.toLowerCase() === name.toLowerCase())) ||
    (isPrivate ? await search.getDefaultPrivate() : await search.getDefault());
  return pick;
}

/** Line glyph id for an engine ("" = use its favicon), honouring the searchLineIcons setting. */
function engineGlyph(engine) {
  return engine && state.config.searchLineIcons ? glyphForHost(engineHost(engine)) : "";
}
const engineFavicon = async (engine) => (await engine?.getIconURL?.(32)) || "chrome://global/skin/icons/search-glass.svg";

async function refreshEngine() {
  state.engine = await currentEngine();
  const glyph = engineGlyph(state.engine);
  const img = $("engine-icon");
  const svg = $("engine-glyph");
  if (glyph) svg.firstElementChild.setAttribute("href", "#" + glyph);
  else img.src = await engineFavicon(state.engine);
  img.hidden = !!glyph;
  svg.toggleAttribute("hidden", !glyph); // SVGElement has no .hidden property
  $("engine-btn").title = state.engine?.name || "";
  // no placeholder text (the engine icon says enough); keep the name for screen readers
  $("search-input").setAttribute("aria-label", state.engine ? S.searchWith(state.engine.name) : S.searchPh);
}

/** Engines offered by Tab cycling and the engine menu: the user's list (searchEngines), or all when empty. */
async function switchableEngines() {
  const all = await (await getSearchService()).getVisibleEngines();
  const wanted = state.config.searchEngines;
  const picked = wanted.length ? all.filter((e) => wanted.includes(e.name)) : [];
  return picked.length ? picked : all;
}

async function cycleEngine(delta) {
  const engines = await switchableEngines();
  if (!engines.length || (engines.length < 2 && engines[0].name === state.engine?.name)) return;
  const i = engines.findIndex((e) => e.name === state.engine?.name);
  // current engine not in the list → start at the first one
  const next = i < 0 ? engines[0] : engines[(i + delta + engines.length) % engines.length];
  state.engine = next; // immediate feedback; the pref observer refreshes the icon
  Data.saveConfig({ searchEngine: next.name });
  await refreshEngine();
  if ($("search-input").value.trim()) updateSuggestions();
}

async function toggleEngineList() {
  const list = $("engine-list");
  if (!list.hidden) return (list.hidden = true);
  $("suggest-list").hidden = true;
  const engines = await switchableEngines();
  list.replaceChildren(
    ...(await Promise.all(
      engines.map(async (e) => {
        const li = h("li", { class: e.name === state.engine?.name ? "current" : "" }, [
          engineGlyph(e) ? h("svg", { class: "engine-glyph" }, [h("use", { href: "#" + engineGlyph(e) })]) : h("img", { src: await engineFavicon(e), alt: "" }),
          h("span", {}, e.name),
        ]);
        li.addEventListener("click", () => {
          list.hidden = true;
          Data.saveConfig({ searchEngine: e.name });
          $("search-input").focus();
        });
        return li;
      })
    ))
  );
  list.hidden = false;
}

function openUrl(url, where, background = false) {
  const top = window.browsingContext.topChromeWindow;
  top.openTrustedLinkIn(url, where, where === "tab" ? { inBackground: background } : {});
}

function doSearch(term, ev) {
  term = term.trim();
  if (!term || !state.engine) return;
  const url = state.engine.getSubmission(term).uri.spec;
  const newTab = state.config.searchNewTab || ev?.ctrlKey || ev?.metaKey || ev?.button === 1;
  $("suggest-list").hidden = true;
  openUrl(url, newTab ? "tab" : "current");
  if (newTab) $("search-input").select();
}

const suggester = new SearchSuggestionController();
let suggestSeq = 0;
let suggestIndex = -1;

async function updateSuggestions() {
  const input = $("search-input");
  const term = input.value;
  const list = $("suggest-list");
  const seq = ++suggestSeq;
  suggestIndex = -1;
  if (!term.trim() || !state.engine) return (list.hidden = true);
  let values = [];
  try {
    const res = await suggester.fetch({ searchString: term, inPrivateBrowsing: isPrivate, engine: state.engine, maxLocalResults: 3, maxRemoteResults: 8 });
    values = [...(res?.local || []), ...(res?.remote || [])].map((e) => e.value).filter(Boolean);
  } catch {}
  if (seq !== suggestSeq) return;
  values = [...new Set(values)].slice(0, 8);
  list.replaceChildren(
    ...values.map((v) => {
      const li = h("li", {}, v);
      li.addEventListener("mousedown", (e) => {
        e.preventDefault();
        input.value = v;
        doSearch(v, e);
      });
      return li;
    })
  );
  list.hidden = !values.length || document.activeElement !== input;
}

function moveSuggestion(delta) {
  const items = [...$("suggest-list").children];
  if ($("suggest-list").hidden || !items.length) return false;
  suggestIndex = (suggestIndex + delta + items.length + 1) % (items.length + 1) - 0;
  if (suggestIndex === items.length) suggestIndex = -1;
  items.forEach((li, i) => li.classList.toggle("active", i === suggestIndex));
  if (suggestIndex >= 0) $("search-input").value = items[suggestIndex].textContent;
  return true;
}

function bindSearch() {
  const input = $("search-input");
  $("search").addEventListener("submit", (e) => {
    e.preventDefault();
    doSearch(input.value, e);
  });
  $("search-go").addEventListener("auxclick", (e) => doSearch(input.value, e));
  $("engine-btn").addEventListener("click", toggleEngineList);
  input.addEventListener("input", updateSuggestions);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && moveSuggestion(1)) e.preventDefault();
    else if (e.key === "ArrowUp" && moveSuggestion(-1)) e.preventDefault();
    else if (e.key === "Escape") $("suggest-list").hidden = true;
    else if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // Tab / Shift+Tab: next / previous search engine (iTab behaviour); the choice is saved
      e.preventDefault();
      cycleEngine(e.shiftKey ? -1 : 1);
    }
    else if (e.key === "Enter" && (e.ctrlKey || e.metaKey || e.altKey)) {
      e.preventDefault();
      doSearch(input.value, { ctrlKey: true });
    }
  });
  input.addEventListener("blur", () => setTimeout(() => ($("suggest-list").hidden = true), 120));
  input.addEventListener("focus", () => {
    if ($("suggest-list").children.length && input.value.trim()) $("suggest-list").hidden = false;
  });
  document.addEventListener("mousedown", (e) => {
    if (!e.target.closest("#engine-list, #engine-btn")) $("engine-list").hidden = true;
  });
  $("search").addEventListener("focusin", () => updateSearchTone());
  $("search").addEventListener("focusout", () => queueMicrotask(updateSearchTone));
  Services.obs.addObserver(refreshEngineObserver, "browser-search-engine-modified");
  window.addEventListener("unload", () => Services.obs.removeObserver(refreshEngineObserver, "browser-search-engine-modified"));
}
const refreshEngineObserver = () => refreshEngine();

// ---------------------------------------------------------------------------
// Groups + grid
// ---------------------------------------------------------------------------

function activeGroup() {
  return state.groups.find((g) => g.guid === state.current) || state.groups[0] || null;
}

function selectGroup(guid) {
  state.current = guid;
  Data.saveLocal({ lastGroup: guid });
  renderGroups();
  renderGrid();
}

function groupIcon(g) {
  return h("svg", {}, [h("use", { href: "#gi-" + groupIconKey(g.style?.icon) })]);
}

function renderGroups() {
  const list = $("group-list");
  list.replaceChildren(
    ...state.groups.map((g) => {
      const btn = h("button", { class: "group" + (g.guid === activeGroup()?.guid ? " active" : ""), title: g.title }, [groupIcon(g), h("span", {}, g.title)]);
      btn.dataset.guid = g.guid;
      btn.addEventListener("click", () => selectGroup(g.guid));
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        groupMenu(e, g);
      });
      // drop a card here → move it to this group
      btn.addEventListener("dragover", (e) => {
        if (!dragGuid || g.guid === activeGroup()?.guid) return;
        e.preventDefault();
        btn.classList.add("drop-target");
      });
      btn.addEventListener("dragleave", () => btn.classList.remove("drop-target"));
      btn.addEventListener("drop", async (e) => {
        e.preventDefault();
        btn.classList.remove("drop-target");
        if (dragGuid) await Data.moveItem(dragGuid, g.guid, -1);
      });
      return btn;
    })
  );
}

let lastLayout = "";
function layoutGrid() {
  const c = state.config;
  const count = (activeGroup()?.items.length ?? 0) + 1; // + "add" tile
  const geo = gridGeometry({
    available: window.innerWidth - 160,
    maxWidth: c.gridMaxWidth,
    iconSize: c.iconSize,
    gapX: c.gridGapX,
    columns: c.gridColumns,
  });
  geo.columns = Math.min(geo.columns, count); // a short single row stays centred
  const key = geo.columns + ":" + geo.cellWidth;
  if (key === lastLayout) return;
  lastLayout = key;
  const r = document.documentElement.style;
  r.setProperty("--columns", geo.columns);
  r.setProperty("--cell-width", geo.cellWidth + "px");
}

/** RGBA of an image scaled to 32×32 (for faviconLook). */
function samplePixels(img) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 32, 32);
  return ctx.getImageData(0, 0, 32, 32).data;
}

/** Tile: starts as the text tile and swaps in an image only after a real one loaded → never a blank tile. */
function tileFor(item) {
  const icon = resolveCardIcon(item, item.style, state.iconIndex);
  const tile = h("div", { class: "tile" });
  const text = h("span", { class: "tile-text" }, icon.text);
  text.style.fontSize = `calc(var(--icon-size) * ${tileTextScale(icon.text)})`;
  tile.style.setProperty("--tile-bg", icon.bg);
  tile.append(text);
  const show = (img, fit, bg) => {
    img.alt = "";
    img.draggable = false;
    img.className = fit === "cover" ? "" : fit; // glyph / logo / favicon: sized in newtab.css
    tile.replaceChildren(img);
    tile.style.setProperty("--tile-bg", bg || "transparent");
  };
  let i = 0;
  const next = () => {
    if (i >= icon.images.length) return;
    const cand = icon.images[i++];
    const img = new Image();
    img.onload = () => {
      if (cand.fit !== "favicon") return show(img, cand.fit, cand.bg);
      // page-icon: answers with Firefox's generic 16px globe when nothing is cached → treat as missing
      if (img.naturalWidth <= 16) return next();
      let look = { fit: "favicon", bg: "#ffffff" };
      try {
        look = faviconLook(samplePixels(img), 32, img.naturalWidth);
      } catch {}
      show(img, look.fit, look.bg);
    };
    img.onerror = next;
    img.src = cand.fit === "favicon" ? cand.src + "#size=128" : cand.src;
  };
  next();
  return tile;
}

let dragGuid = null;

function cardFor(item, index, group) {
  const a = h("a", { class: "card", href: item.url, draggable: "true", title: item.title + "\n" + item.url }, [tileFor(item), h("div", { class: "label" }, item.title)]);
  a.addEventListener("click", (e) => {
    e.preventDefault();
    const bg = e.ctrlKey || e.metaKey;
    openUrl(item.url, state.config.iconNewTab || bg ? "tab" : "current", bg);
  });
  a.addEventListener("auxclick", (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    openUrl(item.url, "tab", true);
  });
  a.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    cardMenu(e, item, group);
  });
  a.addEventListener("dragstart", (e) => {
    dragGuid = item.guid;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/uri-list", item.url);
    e.dataTransfer.setData("text/plain", item.url);
    requestAnimationFrame(() => a.classList.add("dragging"));
  });
  a.addEventListener("dragend", () => {
    dragGuid = null;
    a.classList.remove("dragging");
    document.querySelectorAll(".drop-before, .drop-after").forEach((n) => n.classList.remove("drop-before", "drop-after"));
  });
  a.addEventListener("dragover", (e) => {
    if (!dragGuid || dragGuid === item.guid) return;
    e.preventDefault();
    const rect = a.getBoundingClientRect();
    const after = e.clientX > rect.left + rect.width / 2;
    a.classList.toggle("drop-after", after);
    a.classList.toggle("drop-before", !after);
  });
  a.addEventListener("dragleave", () => a.classList.remove("drop-before", "drop-after"));
  a.addEventListener("drop", async (e) => {
    e.preventDefault();
    const after = a.classList.contains("drop-after");
    a.classList.remove("drop-before", "drop-after");
    if (!dragGuid) return;
    const from = group.items.findIndex((x) => x.guid === dragGuid);
    let to = index + (after ? 1 : 0);
    if (from >= 0 && from < to) to--; // Places index is computed after removal
    await Data.moveItem(dragGuid, group.guid, to);
  });
  return a;
}

function renderGrid() {
  const grid = $("grid");
  const empty = $("empty");
  const g = activeGroup();
  grid.hidden = !g;
  if (!g) {
    grid.replaceChildren();
    renderEmpty();
    return;
  }
  empty.hidden = true;
  const add = h("a", { class: "card add", href: "#", draggable: "false" }, [
    h("div", { class: "tile" }, [h("svg", {}, [h("use", { href: "#i-plus" })])]),
    h("div", { class: "label" }, S.addIcon),
  ]);
  add.addEventListener("click", (e) => {
    e.preventDefault();
    editItemDialog(null, g);
  });
  grid.replaceChildren(...g.items.map((item, i) => cardFor(item, i, g)), add);
  layoutGrid();
}

function renderEmpty() {
  const empty = $("empty");
  const newBtn = h("button", { class: "btn primary" }, S.newGroup);
  newBtn.addEventListener("click", () => editGroupDialog(null));
  empty.replaceChildren(h("p", {}, S.emptyText), h("div", { class: "row" }, [newBtn]));
  empty.hidden = false;
}

async function reloadGroups() {
  const { folderGuid, groups } = await Data.getGroups();
  state.folderGuid = folderGuid;
  state.groups = groups;
  if (!groups.some((g) => g.guid === state.current)) {
    const last = Data.readLocal().lastGroup;
    state.current = groups.some((g) => g.guid === last) ? last : groups[0]?.guid || "";
  }
  renderGroups();
  renderGrid();
}

// ---------------------------------------------------------------------------
// Menus and dialogs
// ---------------------------------------------------------------------------

function cardMenu(e, item, group) {
  openMenu(e, [
    { label: S.openNewTab, run: () => openUrl(item.url, "tab", true) },
    { label: S.openCurrent, run: () => openUrl(item.url, "current") },
    "-",
    { label: S.edit, run: () => editItemDialog(item, group) },
    ...(state.groups.length > 1
      ? [{ label: S.moveTo, sub: state.groups.filter((x) => x.guid !== group.guid).map((x) => ({ label: x.title, run: () => Data.moveItem(item.guid, x.guid, -1) })) }]
      : []),
    "-",
    {
      label: S.remove,
      danger: true,
      run: async () => {
        await Data.removeItem(item.guid);
        releaseIfUnused(item.style?.src, item.guid);
      },
    },
  ]);
}

function groupMenu(e, g) {
  const real = state.groups.filter((x) => !x.loose);
  const realIdx = real.indexOf(g);
  openMenu(e, [
    ...(g.loose ? [] : [{ label: S.editGroup, run: () => editGroupDialog(g) }]),
    ...(!g.loose && realIdx > 0 ? [{ label: S.moveUp, run: () => Data.moveGroup(g.guid, realIdx - 1) }] : []),
    ...(!g.loose && realIdx < real.length - 1 ? [{ label: S.moveDown, run: () => Data.moveGroup(g.guid, realIdx + 1) }] : []),
    { label: S.newGroup, run: () => editGroupDialog(null) },
    ...(g.loose
      ? []
      : [
          "-",
          {
            label: S.removeGroup,
            danger: true,
            run: () => {
              if (window.confirm(S.confirmRemoveGroup(g.title, g.items.length))) Data.removeGroup(g.guid);
            },
          },
        ]),
  ]);
}

function editItemDialog(item, group) {
  const style = { kind: "auto", text: "", bg: "", src: "", ...(item?.style || {}) };
  const title = h("input", { class: "ctl", type: "text", value: item?.title || "", placeholder: S.titlePh });
  const url = h("input", { class: "ctl", type: "url", value: item?.url || "", placeholder: "https://" });
  const text = h("input", { class: "ctl", type: "text", value: style.text, placeholder: S.tileTextPh, maxlength: "8" });
  const bg = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(style.bg) ? style.bg : "#1677ff" });
  const src = h("input", { class: "ctl", type: "url", value: style.src, placeholder: "https://…png" });
  const preview = h("div", { class: "preview-row" });
  const kinds = [
    ["auto", S.kindAuto],
    ["text", S.kindText],
    ["image", S.kindImage],
  ];
  const seg = h("div", { class: "seg" });
  const libHint = h("p", { class: "hint" });
  let kind = style.kind;
  let bgTouched = !!style.bg;
  bg.addEventListener("input", () => (bgTouched = true));
  const textRow = h("label", { class: "field" }, [h("span", {}, S.tileText), text]);
  const bgRow = h("div", { class: "row-ctl" }, [h("span", {}, S.tileBg), bg]);
  // upload instead of pasting a link: the file goes to the image host, its direct link fills the field
  const file = h("input", { type: "file", accept: "image/*", hidden: true });
  const uploadBtn = h("button", { class: "btn", type: "button" }, S.uploadImage);
  let uploadedHere = ""; // uploaded in this dialog and not saved yet → deleted again on cancel
  uploadBtn.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    uploadBtn.disabled = true;
    try {
      const url = await uploadWithToast(f);
      if (uploadedHere && uploadedHere !== url) releaseImage(uploadedHere);
      uploadedHere = url;
      src.value = url;
      refresh();
    } catch {
    } finally {
      uploadBtn.disabled = false;
    }
  });
  const srcRow = h("div", { class: "field" }, [
    h("span", {}, S.imageUrl),
    h("div", { class: "src-row" }, [src, uploadBtn, file]),
    h("p", { class: "hint" }, S.imageHint(providerLabel())),
  ]);
  const current = () => ({
    kind,
    text: text.value.trim(),
    bg: bgTouched ? bg.value : "",
    src: src.value.trim(),
  });
  const refresh = () => {
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.kind === kind));
    textRow.hidden = kind === "image";
    srcRow.hidden = kind !== "image";
    const lib = kind === "auto" ? matchLibraryIcon(url.value.trim(), state.iconIndex) : null;
    libHint.textContent = lib ? S.libraryHint(lib.source === "simple-icons" ? "Simple Icons" : "dashboard-icons", lib.name) : "";
    libHint.hidden = !lib;
    const fake = { title: title.value || url.value, url: url.value, style: current() };
    preview.replaceChildren(tileFor(fake), h("div", {}, [h("div", {}, fake.title || "—"), h("div", { class: "hint" }, url.value)]));
  };
  for (const [k, label] of kinds) {
    const b = h("button", { type: "button" }, label);
    b.dataset.kind = k;
    b.addEventListener("click", () => {
      kind = k;
      refresh();
    });
    seg.append(b);
  }
  for (const el of [title, url, text, bg, src]) el.addEventListener("change", refresh);
  refresh();
  openDialog({
    title: item ? S.editIcon : S.addIcon,
    body: [
      preview,
      h("label", { class: "field" }, [h("span", {}, S.url), url]),
      h("label", { class: "field" }, [h("span", {}, S.titleLabel), title]),
      h("div", { class: "field" }, [h("span", {}, S.iconKind), seg, libHint]),
      textRow,
      bgRow,
      srcRow,
    ],
    ok: async () => {
      let u = url.value.trim();
      if (!u) return false;
      if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u;
      try {
        new URL(u);
      } catch {
        toast(S.badUrl);
        return false;
      }
      const t = title.value.trim() || u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
      const st = current();
      const styleToSave = st.kind === "auto" && !st.text && !st.bg ? null : st;
      const oldSrc = item?.style?.src || "";
      if (item) await Data.updateItem(item.guid, { title: t, url: u, style: styleToSave });
      else await Data.addItem(group.guid, { title: t, url: u, style: styleToSave });
      const newSrc = styleToSave?.src || "";
      if (oldSrc && oldSrc !== newSrc) releaseIfUnused(oldSrc);
      if (uploadedHere && uploadedHere !== newSrc) releaseIfUnused(uploadedHere);
      uploadedHere = "";
      return true;
    },
    onCancel: () => uploadedHere && releaseIfUnused(uploadedHere),
    focus: item ? title : url,
  });
}

function editGroupDialog(g) {
  const name = h("input", { class: "ctl", type: "text", value: g?.title || "", placeholder: S.groupNamePh });
  let icon = groupIconKey(g?.style?.icon || "folder");
  const picks = h("div", { class: "icon-picks" });
  for (const key of GROUP_ICONS) {
    const b = h("button", { type: "button", title: key, class: key === icon ? "on" : "" }, [h("svg", {}, [h("use", { href: "#gi-" + key })])]);
    b.addEventListener("click", () => {
      icon = key;
      picks.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    });
    picks.append(b);
  }
  openDialog({
    title: g ? S.editGroup : S.newGroup,
    body: [h("label", { class: "field" }, [h("span", {}, S.groupName), name]), h("div", { class: "field" }, [h("span", {}, S.groupIcon), picks])],
    ok: async () => {
      const t = name.value.trim();
      if (!t) return false;
      if (g) await Data.updateGroup(g.guid, { title: t, icon });
      else state.current = await Data.addGroup(t, icon);
      return true;
    },
    focus: name,
  });
}


// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function onWheel(e) {
  if (!state.config.groupWheel || state.groups.length < 2) return;
  if (e.target.closest("#drawer, #dialog-layer, #menu, #suggest-list, #engine-list")) return;
  const main = $("main");
  if (main.scrollHeight > main.clientHeight + 4) return; // page scrolls → don't hijack
  if (Math.abs(e.deltaY) < 4) return;
  const now = Date.now();
  if (now - (onWheel.last || 0) < 350) return;
  onWheel.last = now;
  const i = state.groups.indexOf(activeGroup());
  const next = state.groups[(i + (e.deltaY > 0 ? 1 : -1) + state.groups.length) % state.groups.length];
  selectGroup(next.guid);
}

let reloadTimer = 0;
const placesListener = (events) => {
  if (!events.some((ev) => ev.itemType !== undefined || ev.type?.startsWith("bookmark"))) return;
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(reloadGroups, 120);
};
const PLACES_EVENTS = ["bookmark-added", "bookmark-removed", "bookmark-moved", "bookmark-title-changed", "bookmark-url-changed"];

const prefObserver = {
  observe(_s, _t, pref) {
    if (pref === NEWTAB_PREF) {
      const prev = state.config;
      state.config = Data.readConfig();
      applyConfig();
      if (engineLookChanged(prev, state.config)) refreshEngine();
    } else if (pref === NEWTAB_STYLES_PREF) {
      reloadGroups();
    }
  },
};

/** Settings drawer: show a change at once; the pref write (and the observer's re-apply) follows debounced. */
function preview(patch) {
  const prev = state.config;
  state.config = { ...state.config, ...patch };
  applyConfig();
  if (engineLookChanged(prev, state.config)) refreshEngine();
}
const engineLookChanged = (a, b) => a.searchEngine !== b.searchEngine || a.searchLineIcons !== b.searchLineIcons;

async function main() {
  applyConfig();
  migrateLocalWallpaper();
  bindSearch();
  refreshEngine();
  await reloadGroups();
  Data.getIconIndex().then((index) => {
    if (!index) return;
    state.iconIndex = index;
    renderGrid();
  });
  $("group-add").addEventListener("click", () => editGroupDialog(null));
  $("group-add").title = S.newGroup;
  $("settings-btn").title = S.settings;
  $("settings-btn").addEventListener("click", () => openSettingsDrawer({ Data, uploadWallpaper, preview }));
  window.addEventListener("wheel", onWheel, { passive: true });
  // ResizeObserver, not window "resize": a page loaded in a background / hidden tab starts at 300×150 and does not
  // always get a resize event when it is laid out for real (the wallpaper stayed a stretched 450×225 bitmap)
  new ResizeObserver(() => {
    layoutGrid();
    scheduleBake();
    updateSearchTone();
  }).observe(document.documentElement);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeMenu();
      closeSettingsDrawer();
    }
  });
  let themeToneT1 = 0;
  let themeToneT2 = 0;
  const onThemeChange = () => {
    clearTimeout(themeToneT1);
    clearTimeout(themeToneT2);
    themeToneT1 = setTimeout(updateSearchTone, 50);
    themeToneT2 = setTimeout(updateSearchTone, 200);
  };
  const schemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
  schemeMedia.addEventListener("change", onThemeChange);
  PlacesObservers.addListener(PLACES_EVENTS, placesListener);
  Services.prefs.addObserver(NEWTAB_PREF, prefObserver);
  Services.prefs.addObserver(NEWTAB_STYLES_PREF, prefObserver);
  Services.prefs.addObserver("flarefox.appearance.v1", onThemeChange);
  Services.obs.addObserver(onThemeChange, "lightweight-theme-styling-update");
  window.addEventListener("unload", () => {
    PlacesObservers.removeListener(PLACES_EVENTS, placesListener);
    Services.prefs.removeObserver(NEWTAB_PREF, prefObserver);
    Services.prefs.removeObserver(NEWTAB_STYLES_PREF, prefObserver);
    Services.prefs.removeObserver("flarefox.appearance.v1", onThemeChange);
    Services.obs.removeObserver(onThemeChange, "lightweight-theme-styling-update");
    schemeMedia.removeEventListener("change", onThemeChange);
    clearTimeout(themeToneT1);
    clearTimeout(themeToneT2);
    clearTimeout(clockTimer);
    dropWallImage();
  });
  // diagnostics hook for tools/checks
  window.flarefoxNewTab = { state, reloadGroups, applyConfig, uploadWallpaper, updateSearchTone };
}

main().catch((e) => console.error("[newtab] init failed", e));
