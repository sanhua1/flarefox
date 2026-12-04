/* Flarefox: full-URL view of the narrow address bar (v0.7.26, docs/design/urlbar-full-url-mockups.html, plan 2).
 *
 * While the address bar is focused the native single-line <input> stays the real editor — it keeps focus and handles
 * every key, the results list, Enter, Tab engine switching and IME — but it is made invisible. In its place a "mirror"
 * shows the same text wrapped over several lines (scheme dimmed, host bold, query keys dimmed) with the caret and the
 * selection drawn in sync. Mouse clicks / drags / double-clicks on the mirror are mapped back to input offsets.
 * Below it, as long as the user has not typed, a parameter table lists ?key=value pairs one per line; tracking params
 * can be removed / restored and the clean link copied or opened. Typing (or ↑ / ↓) hides the table and shows the
 * native results again.
 *
 * Off switch: pref flarefox.urlbar.fullView (default true). Styles: chrome://flarefox/content/urlbar/urlbar-full.css
 * (loaded as a USER sheet so it can override userChrome.css).
 */

import {
  tokenizeUrl,
  parseUrlParams,
  buildUrl,
  decodeForDisplay,
  trackingIndexes,
  wordRangeAt,
} from "chrome://flarefox/content/modules/urlbar-url-logic.mjs";

export const FULLVIEW_PREF = "flarefox.urlbar.fullView";
const SHEET_URL = "chrome://flarefox/content/urlbar/urlbar-full.css";
const HTML_NS = "http://www.w3.org/1999/xhtml";

const STRINGS = {
  zh: {
    params: (n) => `参数 ${n} 个`,
    removedN: (n) => `（已去掉 ${n} 个）`,
    dropTracking: "去掉跟踪参数",
    tracking: "跟踪",
    copy: "复制",
    copyClean: "复制干净链接",
    open: "打开",
    remove: "去掉这个参数",
    restore: "恢复这个参数",
    restoreAll: "全部恢复",
    chars: (a, b) => (b === a ? `${a} 字符` : `${a} → ${b} 字符`),
    copied: "已复制",
  },
  en: {
    params: (n) => `${n} parameter${n === 1 ? "" : "s"}`,
    removedN: (n) => ` (${n} removed)`,
    dropTracking: "Remove tracking",
    tracking: "tracking",
    copy: "Copy",
    copyClean: "Copy clean link",
    open: "Open",
    remove: "Remove this parameter",
    restore: "Restore this parameter",
    restoreAll: "Restore all",
    chars: (a, b) => (b === a ? `${a} chars` : `${a} → ${b} chars`),
    copied: "Copied",
  },
};

const sheetLoaded = new WeakSet();

export function isEnabled(Services) {
  return Services.prefs.getBoolPref(FULLVIEW_PREF, true);
}

/** Attach the full-URL view to one browser window. Safe to call more than once. */
export function initUrlbarFull(win, { isZh = true } = {}) {
  if (win.__flarefoxUrlbarFull) return win.__flarefoxUrlbarFull;
  const U = win.gURLBar;
  const urlbar = win.document.getElementById("urlbar");
  const input = U?.inputField;
  const container = urlbar?.querySelector(".urlbar-input-container");
  if (!U || !urlbar || !input || !container) return null;
  const ctl = new FullView(win, U, urlbar, input, container, isZh ? STRINGS.zh : STRINGS.en);
  win.__flarefoxUrlbarFull = ctl;
  win.addEventListener("unload", () => ctl.destroy(), { once: true });
  return ctl;
}

class FullView {
  constructor(win, U, urlbar, input, container, S) {
    this.win = win;
    this.doc = win.document;
    this.U = U;
    this.urlbar = urlbar;
    this.input = input;
    this.container = container;
    this.S = S;
    this.active = false;
    this.typed = false; // user typed since focus → hide the param table, show native results
    this.parsed = null; // params of the value at focus / after our own edits
    this.removed = new Set();
    this.last = "";
    this.timer = 0;
    this.dragAnchor = -1;
    this.Services = win.Services;

    this.loadSheet();
    this.build();
    this.bind();
    this.prefObserver = () => this.applyPref();
    this.Services.prefs.addObserver(FULLVIEW_PREF, this.prefObserver);
    this.applyPref();
  }

  loadSheet() {
    if (sheetLoaded.has(this.win)) return;
    try {
      const wu = this.win.windowUtils;
      wu.loadSheetUsingURIString(SHEET_URL, wu.USER_SHEET);
      sheetLoaded.add(this.win);
    } catch (e) {
      console.error("[FlarefoxUrlbarFull] load sheet", e);
    }
  }

  el(tag, cls, text) {
    const e = this.doc.createElementNS(HTML_NS, tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  build() {
    this.mirror = this.el("div", "ffx-urlx-mirror");
    this.mirror.setAttribute("aria-hidden", "true");
    this.container.querySelector(".urlbar-input-box")?.after(this.mirror);

    this.panel = this.el("div", "ffx-urlx-panel");
    this.panel.hidden = true;
    // directly after the input row, before the native results
    this.container.after(this.panel);
  }

  bind() {
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      (this.unbinds ||= []).push(() => target.removeEventListener(type, fn, opts));
    };
    on(this.input, "focus", () => this.onFocus());
    on(this.input, "blur", () => this.onBlur());
    on(this.input, "input", (e) => {
      if (e.isTrusted) this.typed = true;
      this.sync();
    });
    on(this.input, "select", () => this.sync());
    on(this.input, "selectionchange", () => this.sync());
    on(this.input, "keydown", (e) => {
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !this.typed && !this.panel.hidden) {
        this.typed = true; // keyboard user wants the results
      }
      this.win.setTimeout(() => this.sync(), 0);
    });
    on(this.mirror, "mousedown", (e) => this.onMirrorDown(e));
    on(this.mirror, "dblclick", (e) => this.onMirrorDblClick(e));
    on(this.panel, "mousedown", (e) => {
      // keep the focus in the native input (a blur would close everything)
      if (!e.target.closest?.("input, textarea")) e.preventDefault();
    });
    on(this.panel, "click", (e) => this.onPanelClick(e));
  }

  applyPref() {
    this.enabled = isEnabled(this.Services);
    if (!this.enabled) this.deactivate();
    else if (this.input === this.doc.activeElement || this.urlbar.hasAttribute("focused")) this.onFocus();
  }

  // ---------- focus life cycle ----------

  onFocus() {
    if (!this.enabled || !this.urlbar.closest("#uc-left-row2")) return;
    if (!this.active) {
      this.active = true;
      this.typed = false;
      this.removed = new Set();
      this.parsed = parseUrlParams(this.input.value);
      this.urlbar.setAttribute("ffx-urlx", "");
    }
    this.last = "";
    this.sync();
    this.win.clearInterval(this.timer);
    // Firefox changes the value without events (autofill, ↑↓ through results, revert): poll cheaply while focused
    this.timer = this.win.setInterval(() => this.sync(), 120);
  }

  onBlur() {
    // focus may come straight back (clicks on our own panel use preventDefault, but be safe)
    this.win.setTimeout(() => {
      if (this.doc.activeElement !== this.input) this.deactivate();
    }, 0);
  }

  deactivate() {
    this.win.clearInterval(this.timer);
    this.timer = 0;
    if (!this.active) return;
    this.active = false;
    this.urlbar.removeAttribute("ffx-urlx");
    this.urlbar.removeAttribute("ffx-urlx-params");
    this.mirror.replaceChildren();
    this.panel.hidden = true;
    this.panel.replaceChildren();
    this.last = "";
  }

  destroy() {
    this.deactivate();
    try {
      this.Services.prefs.removeObserver(FULLVIEW_PREF, this.prefObserver);
    } catch {}
    for (const f of this.unbinds || []) f();
    this.mirror.remove();
    this.panel.remove();
  }

  // ---------- rendering ----------

  sync() {
    if (!this.active) return;
    const v = this.input.value;
    const focused = this.doc.activeElement === this.input;
    const { selectionStart: a, selectionEnd: b, selectionDirection: dir } = this.input;
    const key = `${v}\u0000${a}\u0000${b}\u0000${dir}\u0000${focused}\u0000${this.typed}`;
    if (key === this.last) return;
    this.last = key;
    this.renderMirror(v, a ?? v.length, b ?? v.length, dir, focused);
    this.renderPanel(v);
  }

  renderMirror(v, a, b, dir, focused) {
    const frag = this.doc.createDocumentFragment();
    const caretAt = dir === "backward" ? a : b;
    const caret = () => {
      const c = this.el("span", "ffx-urlx-caret");
      c.dataset.o = String(caretAt);
      return c;
    };
    let pos = 0;
    let placedCaret = false;
    const tokens = v ? tokenizeUrl(v) : [];
    if (!tokens.length) {
      const ph = this.el("span", "ffx-urlx-ph", this.input.placeholder || "");
      ph.dataset.o = "0";
      if (focused) frag.append(caret());
      frag.append(ph);
      placedCaret = true;
    }
    for (const t of tokens) {
      const start = pos;
      const end = pos + t.text.length;
      pos = end;
      // split the token at the selection edges / caret
      const cuts = [start, end];
      for (const c of [a, b]) if (c > start && c < end) cuts.push(c);
      cuts.sort((x, y) => x - y);
      for (let i = 0; i < cuts.length - 1; i++) {
        const s = cuts[i];
        const e = cuts[i + 1];
        if (e <= s) continue;
        if (focused && !placedCaret && a === b && caretAt === s) {
          frag.append(caret());
          placedCaret = true;
        }
        const span = this.el("span", `ffx-urlx-t ffx-urlx-${t.kind}${a !== b && s >= a && e <= b ? " ffx-urlx-sel" : ""}`, v.slice(s, e));
        span.dataset.o = String(s);
        frag.append(span);
      }
    }
    if (focused && !placedCaret && a === b) frag.append(caret());
    this.mirror.replaceChildren(frag);
    // keep the caret / selection end visible when the text is taller than the mirror's max height
    const target = this.mirror.querySelector(".ffx-urlx-caret") || this.mirror.querySelector(".ffx-urlx-sel:last-of-type");
    if (target && this.mirror.scrollHeight > this.mirror.clientHeight) {
      const mr = this.mirror.getBoundingClientRect();
      const tr = target.getBoundingClientRect();
      if (tr.top < mr.top) this.mirror.scrollTop -= mr.top - tr.top;
      else if (tr.bottom > mr.bottom) this.mirror.scrollTop += tr.bottom - mr.bottom;
    }
  }

  renderPanel(v) {
    const parsed = this.parsed;
    const show = !this.typed && parsed && parsed.params.length > 0;
    const panelKey = `${show}|${v}|${[...this.removed].join(",")}`;
    if (panelKey === this.panelKey) return;
    this.panelKey = panelKey;
    this.panel.hidden = !show;
    this.urlbar.toggleAttribute("ffx-urlx-params", !!show);
    if (!show) {
      this.panel.replaceChildren();
      return;
    }
    const S = this.S;
    const tracking = trackingIndexes(parsed);
    const original = buildUrl(parsed);
    const current = buildUrl(parsed, this.removed);
    const clean = buildUrl(parsed, new Set([...this.removed, ...tracking]));
    const modified = this.removed.size > 0;

    const bar = this.el("div", "ffx-urlx-bar");
    const btn = (label, act, pri) => {
      const b = this.el("button", "ffx-urlx-btn" + (pri ? " pri" : ""), label);
      b.type = "button";
      b.dataset.act = act;
      return b;
    };
    if (modified) bar.append(btn(S.open, "open", true));
    if (clean !== current) bar.append(btn(S.copyClean, "copy-clean", !modified));
    bar.append(btn(S.copy, "copy"));
    const meta = this.el("span", "ffx-urlx-meta", S.chars(original.length, current.length));
    bar.append(this.el("span", "ffx-urlx-sp"), meta);

    const hd = this.el("div", "ffx-urlx-hd");
    hd.append(this.el("span", "", S.params(parsed.params.length) + (modified ? S.removedN(this.removed.size) : "")));
    const pendingTracking = [...tracking].filter((i) => !this.removed.has(i));
    if (pendingTracking.length) {
      const l = this.el("span", "ffx-urlx-link", S.dropTracking);
      l.dataset.act = "drop-tracking";
      hd.append(l);
    } else if (modified) {
      const l = this.el("span", "ffx-urlx-link", S.restoreAll);
      l.dataset.act = "restore-all";
      hd.append(l);
    }

    const list = this.el("div", "ffx-urlx-params");
    parsed.params.forEach((p, i) => {
      const row = this.el("div", "ffx-urlx-p" + (this.removed.has(i) ? " removed" : ""));
      const k = this.el("span", "ffx-urlx-pk", decodeForDisplay(p.key));
      if (tracking.has(i) && !this.removed.has(i)) k.append(this.el("span", "ffx-urlx-badge", S.tracking));
      const val = this.el("span", "ffx-urlx-pv", decodeForDisplay(p.value));
      val.title = p.raw;
      const x = this.el("span", "ffx-urlx-px", this.removed.has(i) ? "↺" : "×");
      x.dataset.act = this.removed.has(i) ? "restore" : "remove";
      x.dataset.i = String(i);
      x.title = this.removed.has(i) ? S.restore : S.remove;
      row.append(k, val, x);
      list.append(row);
    });
    this.panel.replaceChildren(bar, hd, list);
  }

  // ---------- panel actions ----------

  onPanelClick(e) {
    const t = e.target.closest?.("[data-act]");
    if (!t || !this.parsed) return;
    const act = t.dataset.act;
    const tracking = trackingIndexes(this.parsed);
    if (act === "remove") this.removed.add(+t.dataset.i);
    else if (act === "restore") this.removed.delete(+t.dataset.i);
    else if (act === "drop-tracking") tracking.forEach((i) => this.removed.add(i));
    else if (act === "restore-all") this.removed.clear();
    else if (act === "copy" || act === "copy-clean") {
      const url = act === "copy" ? buildUrl(this.parsed, this.removed) : buildUrl(this.parsed, new Set([...this.removed, ...tracking]));
      this.copy(url, t);
      return;
    } else if (act === "open") {
      this.open(buildUrl(this.parsed, this.removed));
      return;
    }
    this.setValue(buildUrl(this.parsed, this.removed));
  }

  setValue(url) {
    this.U.value = url;
    // pageproxystate etc. follow the native setter; keep the caret at the end like after typing
    this.input.setSelectionRange(url.length, url.length);
    this.panelKey = "";
    this.last = "";
    this.sync();
  }

  copy(url, button) {
    try {
      const helper = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
      helper.copyString(url);
      const old = button.textContent;
      button.textContent = this.S.copied;
      this.win.setTimeout(() => (button.textContent = old), 1000);
    } catch (e) {
      console.error("[FlarefoxUrlbarFull] copy", e);
    }
  }

  open(url) {
    try {
      this.win.openTrustedLinkIn(url, "current");
      this.win.gBrowser.selectedBrowser.focus();
    } catch (e) {
      console.error("[FlarefoxUrlbarFull] open", e);
    }
  }

  // ---------- mouse on the mirror → input selection ----------

  offsetAt(x, y) {
    const pos = this.doc.caretPositionFromPoint?.(x, y);
    const node = pos?.offsetNode;
    const len = this.input.value.length;
    if (!node) return len;
    const span = node.nodeType === 3 ? node.parentNode : node;
    if (!this.mirror.contains(span)) return len;
    if (span === this.mirror) {
      // between spans: use the child index
      const child = this.mirror.childNodes[pos.offset];
      return child?.dataset?.o != null ? +child.dataset.o : len;
    }
    const base = span.dataset?.o != null ? +span.dataset.o : len;
    if (span.classList.contains("ffx-urlx-caret") || span.classList.contains("ffx-urlx-ph")) return base;
    return Math.min(len, base + (node.nodeType === 3 ? pos.offset : 0));
  }

  onMirrorDown(e) {
    if (e.button !== 0) return;
    e.preventDefault(); // the input keeps the focus
    if (this.doc.activeElement !== this.input) this.input.focus();
    const o = this.offsetAt(e.clientX, e.clientY);
    if (e.detail >= 3) {
      this.input.select();
      this.sync();
      return;
    }
    if (e.shiftKey) {
      const anchor = this.input.selectionDirection === "backward" ? this.input.selectionEnd : this.input.selectionStart;
      this.select(anchor, o);
    } else if (e.detail === 1) {
      this.select(o, o);
    }
    this.dragAnchor = e.shiftKey ? (this.input.selectionDirection === "backward" ? this.input.selectionEnd : this.input.selectionStart) : o;
    if (e.detail !== 1) return;
    const move = (ev) => this.select(this.dragAnchor, this.offsetAt(ev.clientX, ev.clientY));
    const up = () => {
      this.win.removeEventListener("mousemove", move, true);
      this.win.removeEventListener("mouseup", up, true);
    };
    this.win.addEventListener("mousemove", move, true);
    this.win.addEventListener("mouseup", up, true);
  }

  onMirrorDblClick(e) {
    const [s, t] = wordRangeAt(this.input.value, this.offsetAt(e.clientX, e.clientY));
    this.select(s, t);
  }

  select(anchor, focus) {
    if (anchor <= focus) this.input.setSelectionRange(anchor, focus, "forward");
    else this.input.setSelectionRange(focus, anchor, "backward");
    this.sync();
  }
}
