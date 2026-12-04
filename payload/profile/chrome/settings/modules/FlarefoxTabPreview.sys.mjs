/* Flarefox: hover preview for tabs in the native sidebar.
 *
 * Firefox's own tab hover preview (tab-hover-preview.mjs) anchors to the hidden tab strip, so we use
 * our own <panel> in the browser window, opened at screen coordinates next to the sidebar row.
 * - Loaded tabs: live thumbnail via PageThumbs.captureTabPreviewThumbnail (same as native).
 * - Unloaded (discarded / not yet restored) tabs cannot be captured: the last thumbnail taken this
 *   session is shown (taken on hover, and when the user switches away from a tab). Memory only.
 */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PageThumbs: "resource://gre/modules/PageThumbs.sys.mjs",
});

const XHTML = "http://www.w3.org/1999/xhtml";
const THUMB_W = 280;
const THUMB_H = 140;
const PANEL_ID = "flarefox-tab-preview";

/** tab -> { url, canvas, time }   (tab elements survive discarding, so this also covers unloaded tabs) */
const thumbCache = new WeakMap();

const zh = () => (Services.locale.appLocaleAsBCP47 || "").toLowerCase().startsWith("zh");

function isLoaded(tab) {
  return Boolean(tab?.linkedPanel) && !tab.hasAttribute("pending");
}

function tabUrl(tab) {
  return tab?.linkedBrowser?.currentURI?.spec || "";
}

function prettyUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return (u.host.replace(/^www\./, "") + u.pathname + u.search).replace(/\/$/, "");
    }
  } catch (_) {}
  return url;
}

function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  const Z = zh();
  if (s < 60) return Z ? "刚刚" : "just now";
  const m = Math.round(s / 60);
  if (m < 60) return Z ? `${m} 分钟前` : `${m} min ago`;
  const h = Math.round(m / 60);
  return Z ? `${h} 小时前` : `${h} h ago`;
}

async function capture(win, tab) {
  if (!isLoaded(tab) || !tab.isConnected) return null;
  const canvas = win.document.createElementNS(XHTML, "canvas");
  const dpr = win.devicePixelRatio || 1;
  canvas.width = Math.round(THUMB_W * dpr);
  canvas.height = Math.round(THUMB_H * dpr);
  try {
    const ok = await lazy.PageThumbs.captureTabPreviewThumbnail(tab.linkedBrowser, canvas);
    if (!ok) return null;
  } catch (_) {
    return null;
  }
  const entry = { url: tabUrl(tab), canvas, time: Date.now() };
  thumbCache.set(tab, entry);
  return entry;
}

class TabPreview {
  constructor(win) {
    this.win = win;
    this.panel = null;
    this.tab = null;
    this.seq = 0;
    this._onTabSelect = this._onTabSelect.bind(this);
    win.gBrowser?.tabContainer?.addEventListener("TabSelect", this._onTabSelect);
    win.addEventListener(
      "unload",
      () => win.gBrowser?.tabContainer?.removeEventListener("TabSelect", this._onTabSelect),
      { once: true }
    );
  }

  /** Keep a thumbnail of the tab the user just left, so it still has a preview after being discarded. */
  _onTabSelect(e) {
    const prev = e.detail?.previousTab;
    if (!prev || !isLoaded(prev)) return;
    this.win.setTimeout(() => {
      if (prev.selected || !isLoaded(prev)) return;
      this.win.requestIdleCallback(() => capture(this.win, prev), { timeout: 2000 });
    }, 500);
  }

  _ensurePanel() {
    if (this.panel?.isConnected) return this.panel;
    const doc = this.win.document;
    const panel = doc.createXULElement("panel");
    panel.id = PANEL_ID;
    // type="arrow" is required, not cosmetic: while an autohide popup is open, the widget layer asks
    // nsXULPopupManager::ShouldConsumeOnMouseWheelEvent(), which swallows every wheel event outside
    // the popup unless it is an arrow panel -> the sidebar could not scroll while a preview was shown.
    // Firefox's own #tab-preview-panel uses type="arrow" for the same reason. animate="false" keeps the
    // preview appearing instantly (arrow panels otherwise run the open/close animation).
    panel.setAttribute("type", "arrow");
    panel.setAttribute("animate", "false");
    panel.setAttribute("noautofocus", "true");
    panel.setAttribute("norolluponanchor", "true");
    panel.setAttribute("consumeoutsideclicks", "false");
    panel.setAttribute("level", "parent");
    panel.setAttribute("role", "tooltip");
    const box = doc.createElementNS(XHTML, "div");
    box.className = "ffp-box";
    const thumb = doc.createElementNS(XHTML, "div");
    thumb.className = "ffp-thumb";
    const title = doc.createElementNS(XHTML, "div");
    title.className = "ffp-title";
    const url = doc.createElementNS(XHTML, "div");
    url.className = "ffp-url";
    const meta = doc.createElementNS(XHTML, "div");
    meta.className = "ffp-meta";
    box.append(thumb, title, url, meta);
    panel.append(box);
    (doc.getElementById("mainPopupSet") || doc.documentElement).append(panel);
    panel._refs = { thumb, title, url, meta };
    this.panel = panel;
    return panel;
  }

  _fill(tab, entry, capturing) {
    const { thumb, title, url, meta } = this.panel._refs;
    const u = tabUrl(tab);
    title.textContent = tab.label || u;
    url.textContent = prettyUrl(u);
    const Z = zh();
    const notes = [];
    if (!isLoaded(tab)) notes.push(Z ? "已休眠" : "Unloaded");
    if (tab.soundPlaying) notes.push(Z ? "正在播放声音" : "Playing audio");
    if (tab.muted) notes.push(Z ? "已静音" : "Muted");
    if (entry && !isLoaded(tab)) notes.push((Z ? "预览截于 " : "Preview from ") + ago(entry.time));
    meta.textContent = notes.join(" · ");
    meta.hidden = !notes.length;
    if (entry?.canvas) {
      if (thumb.firstChild !== entry.canvas) thumb.replaceChildren(entry.canvas);
      thumb.hidden = false;
      thumb.classList.remove("is-loading");
    } else if (capturing) {
      thumb.replaceChildren();
      thumb.hidden = false;
      thumb.classList.add("is-loading");
    } else {
      thumb.replaceChildren();
      thumb.hidden = true;
    }
  }

  /** Show (or move) the preview for `tab` with its top-left corner at screen (x, y). */
  show(tab, screenX, screenY) {
    if (!tab?.isConnected) return;
    const panel = this._ensurePanel();
    const seq = ++this.seq;
    this.tab = tab;
    const cached = thumbCache.get(tab);
    const cachedOk = cached && cached.url === tabUrl(tab) ? cached : null;
    const live = isLoaded(tab);
    this._fill(tab, cachedOk, live);
    const x = Math.round(screenX);
    const y = Math.round(screenY);
    if (panel.state === "open" || panel.state === "showing") panel.moveTo(x, y);
    else panel.openPopupAtScreen(x, y, false);
    if (live) {
      capture(this.win, tab).then((entry) => {
        if (seq !== this.seq || this.tab !== tab) return;
        this._fill(tab, entry || cachedOk, false);
      });
    }
  }

  hide() {
    this.seq++;
    this.tab = null;
    if (this.panel && this.panel.state !== "closed") this.panel.hidePopup();
  }

  get isOpen() {
    return this.panel?.state === "open" || this.panel?.state === "showing";
  }
}

const perWindow = new WeakMap();

export function getPreview(win) {
  let p = perWindow.get(win);
  if (!p) {
    p = new TabPreview(win);
    perWindow.set(win, p);
  }
  return p;
}

export const PREVIEW_SIZE = Object.freeze({ width: THUMB_W, height: THUMB_H });
