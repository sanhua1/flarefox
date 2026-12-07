/* Flarefox mouse gestures (v0.7.30; shape matching v0.7.31). Hold the right mouse button in the page and draw; release to run the command.
 *
 * Why in the browser layer instead of an extension (Gesturefy): the listeners sit on the chrome window in the capture
 * phase, so they see mouse events for every page — remote web pages (target = the <browser>), parent-process pages
 * (about:preferences, about:flarefox-newtab, about:addons, PDF viewer…) and pages that are still loading or hung.
 * Nothing is injected into pages.
 *
 * Context menu: Firefox builds the page menu in the `popupshowing` handler of #contentAreaContextMenu
 * (browser-context.js). A capture-phase window listener runs before it, so we can cancel the menu after a gesture.
 *  - Windows: `contextmenu` comes after mouseup → a gesture sets `suppressUntil`, the next menu inside it is cancelled.
 *  - macOS / Linux: `contextmenu` comes on mousedown → while the button is held the menu is held back; if no gesture was
 *    drawn it is reopened on mouseup (nsContextMenu.contentData is untouched because the popupshowing handler never ran).
 *
 * Pages can opt out with a `data-no-flarefox-gesture` attribute (parent-process pages only, e.g. the recorder in
 * Flarefox settings). Shift + right click always gives the plain context menu.
 * Settings: pref flarefox.gestures.v1 (gesture-logic.mjs). Behaviour inspired by Gesturefy; no code copied.
 */

import {
  GESTURES_PREF,
  normalizeGestureSettings,
  createRecognizer,
  matchGesture,
  commandLabel,
  patternArrows,
  neighborId,
} from "chrome://flarefox/content/modules/gesture-logic.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  FlarefoxTabs: "chrome://flarefox/content/modules/FlarefoxTabs.sys.mjs",
  FlarefoxHistory: "chrome://flarefox/content/modules/FlarefoxHistory.sys.mjs",
});

const HTML_NS = "http://www.w3.org/1999/xhtml";
const ACTOR_NAME = "FlarefoxGestures";
const ACTOR_URL = "chrome://flarefox/content/modules/FlarefoxGesturesActor.sys.mjs";
const SUPPRESS_MS = 1200;
const CUSTOM_MENU_NATIVE_SELECTOR =
  "input, textarea, select, [contenteditable], #drawer, #dialog-layer, #menu, #suggest-list, #engine-list";
const replayedContextEvents = new WeakSet();

// ---------------------------------------------------------------------------
// settings (process-wide cache, refreshed by a pref observer)
// ---------------------------------------------------------------------------

let settings = null;
const listeners = new Set();
const prefObserver = {
  observe() {
    settings = null;
    for (const fn of listeners) {
      try {
        fn(getGestureSettings());
      } catch (_) {}
    }
  },
};
let observing = false;

export function readGestureSettings() {
  let raw = {};
  try {
    raw = JSON.parse(Services.prefs.getStringPref(GESTURES_PREF, "{}")) || {};
  } catch (_) {}
  return normalizeGestureSettings(raw);
}

export function saveGestureSettings(next) {
  const clean = normalizeGestureSettings(next);
  Services.prefs.setStringPref(GESTURES_PREF, JSON.stringify(clean));
  return clean;
}

export function getGestureSettings() {
  if (!observing) {
    Services.prefs.addObserver(GESTURES_PREF, prefObserver);
    observing = true;
  }
  if (!settings) settings = readGestureSettings();
  return settings;
}

/** Register the scroll actor once per process (FlarefoxGesturesActor.sys.mjs). */
let actorRegistered = false;
function ensureActor() {
  if (actorRegistered) return;
  actorRegistered = true;
  try {
    ChromeUtils.registerWindowActor(ACTOR_NAME, {
      parent: { esModuleURI: ACTOR_URL },
      child: { esModuleURI: ACTOR_URL },
      messageManagerGroups: ["browsers"],
      allFrames: false,
      // Firefox 161: without this the actor is refused in web content processes ("doesn't match remote type").
      // Safe: the parent side never handles (or trusts) messages from the child.
      safeForUntrustedWebProcess: true,
    });
  } catch (e) {
    // already registered (e.g. module re-evaluated) is fine
    if (e?.name !== "NotSupportedError") console.error("[FlarefoxGestures] registerWindowActor", e);
  }
}

// ---------------------------------------------------------------------------
// per window
// ---------------------------------------------------------------------------

/** Attach gestures to one browser window. Safe to call more than once. */
export function initGestures(win, { isZh = true } = {}) {
  if (win.__flarefoxGestures) return win.__flarefoxGestures;
  if (!win.gBrowser) return null;
  ensureActor();
  const ctl = new GestureController(win, isZh);
  win.__flarefoxGestures = ctl;
  win.addEventListener("unload", () => ctl.destroy(), { once: true });
  return ctl;
}

class GestureController {
  constructor(win, isZh) {
    this.win = win;
    this.doc = win.document;
    this.isZh = isZh;
    this.state = null; // { browser, points, rec, pattern, drawing, lastX, lastY }
    this.suppressUntil = 0;
    this.heldMenu = null; // { x, y } screen coords of a context menu held back while the button is down
    this.heldPageContextMenu = null; // deferred in-process custom contextmenu (macOS / Linux mousedown order)
    this.trace = []; // diagnostics: last ~40 decisions ("down ok", "down skip: …", "cancel: …", "up …")
    this.last = null; // diagnostics (tools/checks/gestures-basic.js): { pattern, command, time }
    this.canvas = null;
    this.ctx = null;
    this.label = null;
    this.onEvent = this.onEvent.bind(this);
    this.events = ["mousedown", "mousemove", "mouseup", "contextmenu", "popupshowing", "keydown", "deactivate"];
    for (const t of this.events) win.addEventListener(t, this.onEvent, true);
  }

  destroy() {
    for (const t of this.events) this.win.removeEventListener(t, this.onEvent, true);
    this.canvas?.remove();
    this.label?.remove();
    this.state = null;
  }

  get settings() {
    return getGestureSettings();
  }

  onEvent(e) {
    switch (e.type) {
      case "mousedown":
        return this.onDown(e);
      case "mousemove":
        return this.onMove(e);
      case "mouseup":
        return this.onUp(e);
      case "contextmenu":
        return this.onContextMenuEvent(e);
      case "popupshowing":
        return this.onPopupShowing(e);
      case "keydown":
        if (e.key === "Escape" && this.state) this.cancel("Escape");
        return undefined;
      case "deactivate":
        // the whole window lost focus (e.g. Alt+Tab mid-gesture). Not "blur": the chrome window also gets a blur when
        // focus moves from the toolbar into an in-process page (new tab, about:), i.e. on the very mousedown we track.
        if (this.state) this.cancel("window deactivated");
        return undefined;
    }
    return undefined;
  }

  /** The content-area <browser> an event belongs to, or null (sidebar, toolbars, popups…). */
  contentBrowserFor(e) {
    const panels = this.win.gBrowser.tabpanels;
    const t = e.composedTarget || e.target;
    const doc = t?.ownerDocument || t;
    if (!doc) return null;
    if (doc === this.doc) {
      return t.localName === "browser" && panels?.contains(t) ? t : null;
    }
    if (t.closest?.("[data-no-flarefox-gesture]")) return null;
    const el = doc.defaultView?.browsingContext?.top?.embedderElement;
    return el && el.ownerDocument === this.doc && panels?.contains(el) ? el : null;
  }

  /** Event position in chrome-window CSS pixels (works for remote and in-process pages, any zoom). */
  pos(e) {
    const view = e.view || this.win;
    const ratio = (view.devicePixelRatio || 1) / (this.win.devicePixelRatio || 1);
    return { x: e.screenX * ratio - this.win.mozInnerScreenX, y: e.screenY * ratio - this.win.mozInnerScreenY };
  }

  onDown(e) {
    if (e.button !== 2) {
      if (this.state) this.cancel(`button ${e.button} pressed`); // other button while drawing = abort
      return;
    }
    this.heldMenu = null;
    this.heldPageContextMenu = null;
    this.suppressUntil = 0;
    const s = this.settings;
    if (!s.enabled || e.shiftKey || !s.gestures.length) {
      this.note(`down skip: enabled=${s.enabled} shift=${e.shiftKey} gestures=${s.gestures.length}`);
      return;
    }
    const browser = this.contentBrowserFor(e);
    if (!browser) {
      this.note(`down skip: not in page (${(e.composedTarget || e.target)?.localName})`);
      return;
    }
    const p = this.pos(e);
    const rec = createRecognizer(s.threshold);
    rec.start(p.x, p.y);
    this.state = { browser, rec, points: [p], start: p, match: null, drawing: false, screenX: e.screenX, screenY: e.screenY };
    this.note("down ok");
  }

  onMove(e) {
    const st = this.state;
    if (!st) return;
    if (!(e.buttons & 2)) {
      // button released outside the window
      this.cancel("buttons released outside");
      return;
    }
    const p = this.pos(e);
    st.points.push(p);
    st.screenX = e.screenX;
    st.screenY = e.screenY;
    const changed = st.rec.move(p.x, p.y);
    if (!st.drawing && changed) {
      st.drawing = true;
      this.beginOverlay();
    }
    if (st.drawing) {
      this.drawTrail();
      if (changed) {
        const pattern = st.rec.pattern;
        st.match = matchGesture(pattern, this.settings.gestures, this.settings.tolerance);
        this.showLabel(pattern, st.match);
      }
    }
  }

  onUp(e) {
    const st = this.state;
    if (!st || e.button !== 2) return;
    this.state = null;
    this.hideOverlay();
    if (st.drawing) {
      this.suppressUntil = Date.now() + SUPPRESS_MS;
      this.heldMenu = null;
      this.heldPageContextMenu = null;
      const pattern = st.rec.pattern;
      const match = matchGesture(pattern, this.settings.gestures, this.settings.tolerance);
      const g = match?.gesture;
      this.note(`up: ${patternArrows(pattern)} → ${g?.command || "(none)"}`);
      this.last = {
        pattern: patternArrows(pattern),
        command: g?.command || "",
        distance: match ? Math.round(match.distance * 1000) / 1000 : null,
        time: Date.now(),
      };
      if (g) {
        // after the mouseup has been delivered, so commands never run inside the event dispatch
        this.win.setTimeout(() => this.run(g.command, st.browser, st.start), 0);
      }
      return;
    }
    if (this.heldPageContextMenu) {
      // macOS / Linux: no gesture was drawn on a custom-contextmenu in-process page → replay contextmenu on release
      const held = this.heldPageContextMenu;
      this.heldPageContextMenu = null;
      this.heldMenu = null;
      this.win.setTimeout(() => {
        try {
          if (!held.target?.isConnected) return;
          const view = held.view || held.target.ownerDocument?.defaultView || this.win;
          const ev = new view.MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            view,
            button: 2,
            buttons: 0,
            clientX: held.clientX,
            clientY: held.clientY,
            screenX: held.screenX,
            screenY: held.screenY,
            ctrlKey: held.ctrlKey,
            altKey: held.altKey,
            metaKey: held.metaKey,
          });
          replayedContextEvents.add(ev);
          held.target.dispatchEvent(ev);
        } catch (err) {
          console.error("[FlarefoxGestures] replay custom contextmenu", err);
        }
      }, 0);
      return;
    }
    if (this.heldMenu) {
      // macOS / Linux: no gesture was drawn → show the menu we held back
      const { x, y } = this.heldMenu;
      this.heldMenu = null;
      try {
        this.doc.getElementById("contentAreaContextMenu")?.openPopupAtScreen(x, y, true);
      } catch (err) {
        console.error("[FlarefoxGestures] reopen context menu", err);
      }
    }
  }

  note(msg) {
    this.trace.push(`${Date.now() % 100000} ${msg}`);
    if (this.trace.length > 40) this.trace.shift();
  }

  cancel(reason = "") {
    this.note(`cancel: ${reason}`);
    const st = this.state;
    this.state = null;
    this.hideOverlay();
    if (st?.drawing) this.suppressUntil = Date.now() + SUPPRESS_MS;
    this.heldMenu = null;
    this.heldPageContextMenu = null;
  }

  /** Page-level contextmenu event (in-process pages see it here first). */
  onContextMenuEvent(e) {
    if (replayedContextEvents.has(e)) return;
    if (this.state?.drawing || Date.now() < this.suppressUntil) {
      if (!this.contentBrowserFor(e)) return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // macOS / Linux fire contextmenu on mousedown before we know whether the user is starting a gesture.
    // For privileged in-process pages that render their own custom context menu (e.g. about:flarefox-newtab),
    // hold the event until mouseup so right-drag gestures work cleanly without flashing the custom menu.
    if (this.state && !e.shiftKey) {
      if (!this.contentBrowserFor(e)) return;
      const target = e.composedTarget || e.target;
      const doc = target?.ownerDocument;
      if (!doc || doc === this.doc || !doc.documentElement?.hasAttribute?.("data-flarefox-custom-contextmenu")) return;
      if (target.closest?.(CUSTOM_MENU_NATIVE_SELECTOR)) return;
      this.heldPageContextMenu = {
        target,
        view: e.view,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
      };
      e.preventDefault();
      e.stopPropagation();
    }
  }

  onPopupShowing(e) {
    if (e.target?.id !== "contentAreaContextMenu") return;
    let block = false;
    if (this.state) {
      // button still down (macOS / Linux order): hold the menu until we know whether this is a gesture
      if (!this.state.drawing) this.heldMenu = { x: this.state.screenX, y: this.state.screenY };
      block = true;
    } else if (Date.now() < this.suppressUntil) {
      this.suppressUntil = 0;
      block = true;
    }
    if (block) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  // -------------------------------------------------------------------------
  // overlay: trail canvas + command label
  // -------------------------------------------------------------------------

  accentColor() {
    const custom = this.settings.trailColor;
    if (custom) return custom;
    const cs = this.win.getComputedStyle(this.doc.documentElement);
    return (
      cs.getPropertyValue("--flarefox-accent").trim() ||
      cs.getPropertyValue("--focus-outline-color").trim() ||
      "#0a84ff"
    );
  }

  beginOverlay() {
    const s = this.settings;
    if (s.trail) {
      if (!this.canvas) {
        const c = this.doc.createElementNS(HTML_NS, "canvas");
        c.id = "flarefox-gesture-trail";
        c.style.cssText =
          "position:fixed;left:0;top:0;pointer-events:none;z-index:2147483647;margin:0;padding:0;border:0;";
        this.doc.documentElement.append(c);
        this.canvas = c;
      }
      const dpr = this.win.devicePixelRatio || 1;
      const w = this.win.innerWidth;
      const h = this.win.innerHeight;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
      this.canvas.hidden = false;
      this.ctx = this.canvas.getContext("2d");
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.lineCap = "round";
      this.ctx.lineJoin = "round";
      this.ctx.lineWidth = s.trailWidth;
      this.ctx.strokeStyle = this.accentColor();
    }
    if (s.showLabel && !this.label) {
      const l = this.doc.createElementNS(HTML_NS, "div");
      l.id = "flarefox-gesture-label";
      l.style.cssText =
        "position:fixed;pointer-events:none;z-index:2147483647;transform:translate(-50%,-50%);" +
        "padding:10px 18px;border-radius:12px;background:rgba(24,24,27,.82);color:#fff;" +
        "font:600 16px/1.3 system-ui,sans-serif;white-space:nowrap;box-shadow:0 4px 18px rgba(0,0,0,.28);" +
        "display:flex;flex-direction:column;align-items:center;gap:2px;";
      const arrows = this.doc.createElementNS(HTML_NS, "span");
      arrows.className = "arrows";
      arrows.style.cssText = "font-size:20px;letter-spacing:2px;";
      const name = this.doc.createElementNS(HTML_NS, "span");
      name.className = "name";
      l.append(arrows, name);
      this.doc.documentElement.append(l);
      this.label = l;
    }
  }

  drawTrail() {
    const pts = this.state?.points;
    if (!this.ctx || !pts?.length) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.win.innerWidth, this.win.innerHeight);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  showLabel(pattern, match) {
    if (!this.settings.showLabel || !this.label) return;
    const g = match?.gesture;
    const r = this.state?.browser?.getBoundingClientRect?.();
    if (r) {
      this.label.style.left = `${r.left + r.width / 2}px`;
      this.label.style.top = `${r.top + r.height / 2}px`;
    }
    this.label.querySelector(".arrows").textContent = patternArrows(pattern);
    const name = this.label.querySelector(".name");
    name.textContent = g ? commandLabel(g.command, this.isZh) : this.isZh ? "（没有对应的手势）" : "(no gesture)";
    name.style.opacity = g ? "1" : ".6";
    this.label.style.display = "flex"; // inline display wins over the hidden attribute, so toggle display itself
  }

  hideOverlay() {
    if (this.canvas) {
      this.ctx?.clearRect(0, 0, this.win.innerWidth, this.win.innerHeight);
      this.canvas.hidden = true;
    }
    if (this.label) this.label.style.display = "none";
  }

  // -------------------------------------------------------------------------
  // commands
  // -------------------------------------------------------------------------

  run(command, browser, start) {
    try {
      const fn = COMMANDS[command];
      if (fn) fn(this, browser, start);
    } catch (err) {
      console.error("[FlarefoxGestures] command failed", command, err);
    }
  }

  doCommand(id) {
    const el = this.doc.getElementById(id);
    if (el && !el.hasAttribute("disabled")) el.doCommand();
  }

  /**
   * Scroll the element under the gesture start point (actor in the page's process); falls back to the focused
   * scroll command when the actor is unavailable.
   */
  scroll(browser, start, action) {
    const b = browser?.isConnected ? browser : this.win.gBrowser.selectedBrowser;
    try {
      const actor = b.browsingContext?.currentWindowGlobal?.getActor(ACTOR_NAME);
      const r = b.getBoundingClientRect();
      const zoom = b.fullZoom || 1;
      const x = start ? (start.x - r.left) / zoom : NaN;
      const y = start ? (start.y - r.top) / zoom : NaN;
      actor.sendAsyncMessage("scroll", { action, x, y });
      if (this.last) this.last.via = "actor";
      return;
    } catch (e) {
      if (this.last) this.last.via = "fallback: " + e;
    }
    const cmd = { top: "cmd_scrollTop", bottom: "cmd_scrollBottom", pageUp: "cmd_scrollPageUp", pageDown: "cmd_scrollPageDown" }[action];
    b.focus();
    this.win.goDoCommand(cmd);
  }

  tabsController() {
    try {
      return lazy.FlarefoxTabs.getController(this.win) || null;
    } catch (_) {
      return null;
    }
  }

  /** Tabs in the order the sidebar shows them (pinned, then the tree without folded children). */
  displayOrder() {
    const ctrl = this.tabsController();
    if (ctrl) {
      try {
        const model = ctrl.buildSnapshot();
        const list = [...model.pinned, ...model.visible].filter((n) => !n.hidden && n._tab?.isConnected);
        if (list.length) return list.map((n) => n._tab);
      } catch (_) {}
    }
    return Array.from(this.win.gBrowser.visibleTabs || this.win.gBrowser.tabs);
  }

  switchTab(delta) {
    const gb = this.win.gBrowser;
    const order = this.displayOrder();
    const ids = order.map((_, i) => String(i));
    const cur = String(order.indexOf(gb.selectedTab));
    const next = neighborId(ids, cur, delta, this.settings.wrapTabs);
    if (next) gb.selectedTab = order[Number(next)];
  }

  tabId(tab) {
    return this.tabsController()?.meta?.get(tab)?.id || "";
  }
}

const COMMANDS = {
  back: (c) => c.doCommand("Browser:Back"),
  forward: (c) => c.doCommand("Browser:Forward"),
  reload: (c) => c.doCommand("Browser:Reload"),
  reloadSkipCache: (c) => c.doCommand("Browser:ReloadSkipCache"),
  stop: (c) => c.doCommand("Browser:Stop"),
  scrollTop: (c, b, p) => c.scroll(b, p, "top"),
  scrollBottom: (c, b, p) => c.scroll(b, p, "bottom"),
  pageUp: (c, b, p) => c.scroll(b, p, "pageUp"),
  pageDown: (c, b, p) => c.scroll(b, p, "pageDown"),
  prevTab: (c) => c.switchTab(-1),
  nextTab: (c) => c.switchTab(1),
  parentTab: (c) => {
    const ctrl = c.tabsController();
    const gb = c.win.gBrowser;
    const parentId = ctrl?.meta?.get(gb.selectedTab)?.parentId;
    const parent = parentId ? ctrl.getTabById(parentId) : null;
    if (parent) gb.selectedTab = parent;
  },
  closeTab: (c) => c.doCommand("cmd_close"),
  closeTree: (c) => {
    const ctrl = c.tabsController();
    const id = c.tabId(c.win.gBrowser.selectedTab);
    if (ctrl && id) ctrl.closeTree(id);
    else c.doCommand("cmd_close");
  },
  undoCloseTab: (c) => c.doCommand("History:UndoCloseTab"),
  newTab: (c) => c.doCommand("cmd_newNavigatorTab"),
  newChildTab: (c) => {
    const ctrl = c.tabsController();
    const id = c.tabId(c.win.gBrowser.selectedTab);
    if (ctrl && id) ctrl.createNewTab({ parentId: id });
    else c.doCommand("cmd_newNavigatorTab");
  },
  duplicateTab: (c) => {
    const gb = c.win.gBrowser;
    gb.selectedTab = gb.duplicateTab(gb.selectedTab);
  },
  discardTab: (c) => {
    const gb = c.win.gBrowser;
    const tab = gb.selectedTab;
    const order = c.displayOrder().filter((t) => t !== tab);
    if (!order.length) return;
    const i = c.displayOrder().indexOf(tab);
    gb.selectedTab = order[Math.min(Math.max(i, 0), order.length - 1)];
    gb.discardBrowser(tab);
  },
  fullscreen: (c) => c.doCommand("View:FullScreen"),
  newWindow: (c) => c.doCommand("cmd_newNavigator"),
  openHistory: (c) => lazy.FlarefoxHistory.openHistoryPage(c.win),
};
