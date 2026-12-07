/* Flarefox: quick-add toolbar button in the extension row (#uc-left-row3, right next to #unified-extensions-button).
 *
 * Shown only when Flarefox New Tab is enabled AND chosen as Firefox's new tab page on this device.
 * Clicking opens an arrow panel hosting chrome://flarefox/content/newtab/quick-add.html (which shares
 * shortcut-editor.mjs with about:flarefox-newtab), pre-filled with the active tab's URL & title.
 */

import * as FlarefoxNewTab from "chrome://flarefox/content/modules/FlarefoxNewTab.sys.mjs";

export const QUICK_ADD_BTN_ID = "flarefox-newtab-quick-add";
const PANEL_ID = "flarefox-newtab-quick-add-panel";
const BROWSER_ID = "flarefox-newtab-quick-add-browser";
const POPUP_URL = "chrome://flarefox/content/newtab/quick-add.html";
const ICON_URL = "chrome://flarefox/content/icons/newtab-add.svg";
const EXT_ROW_ID = "uc-left-row3";
const UNIFIED_EXT_ID = "unified-extensions-button";

const isZh = () => (Services.locale.appLocaleAsBCP47 || "en").toLowerCase().startsWith("zh");

const controllers = new Set();
let observersInstalled = false;

/** Show the quick-add button iff Flarefox New Tab is enabled AND chosen as Firefox's new tab page. */
export function shouldShow() {
  try {
    return !!FlarefoxNewTab.isEnabled() && !!FlarefoxNewTab.getChoice().newTab;
  } catch (e) {
    console.error("[FlarefoxNewTabQuickAdd] shouldShow", e);
    return false;
  }
}

function refreshAll() {
  for (const ctl of controllers) {
    try {
      ctl.syncVisibility();
    } catch (e) {
      console.error("[FlarefoxNewTabQuickAdd] syncVisibility", e);
    }
  }
}

function ensureObservers() {
  if (observersInstalled) return;
  observersInstalled = true;
  const obs = {
    observe() {
      refreshAll();
    },
  };
  for (const pref of ["flarefox.newtab.v1", "flarefox.newtab.local.v1", "flarefox.disabled"]) {
    Services.prefs.addObserver(pref, obs);
  }
  Services.obs.addObserver(obs, "newtab-url-changed");
}

function parseRgb(str) {
  if (!str) return null;
  const m = String(str).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return [+m[1], +m[2], +m[3]];
  const h = String(str).trim().match(/^#([0-9a-f]{6}|[0-9a-f]{3})/i);
  if (!h) return null;
  const hex = h[1].length === 3 ? [...h[1]].map((c) => c + c).join("") : h[1];
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

function luma(rgb) {
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
}

function readWindowTheme(win) {
  const cs = win.getComputedStyle(win.document.documentElement);
  const pick = (...names) => {
    for (const n of names) {
      const v = cs.getPropertyValue(n).trim();
      if (v) return v;
    }
    return "";
  };
  const panelBg = pick("--flarefox-panel-bg", "--arrowpanel-background", "--panel-background");
  const panelFg = pick("--flarefox-panel-fg", "--arrowpanel-color", "--panel-color");
  const panelBorder = pick("--flarefox-panel-border", "--arrowpanel-border-color", "--panel-border-color");
  const rawAccent = pick("--flarefox-accent", "--focus-outline-color");
  const bgRgb = parseRgb(panelBg);
  const isDark = bgRgb ? luma(bgRgb) < 140 : win.matchMedia("(prefers-color-scheme: dark)").matches;
  const effBgRgb = bgRgb || (isDark ? [35, 37, 43] : [255, 255, 255]);
  const accRgb = parseRgb(rawAccent);
  // If the theme's accent is nearly indistinguishable from the panel background (e.g. dark neutral themes),
  // fall back to a crisp blue accent so primary buttons & active states stay readable.
  const lowContrastAccent =
    accRgb && Math.abs(luma(accRgb) - luma(effBgRgb)) < 38 && Math.max(...accRgb) - Math.min(...accRgb) < 28;
  const accent = lowContrastAccent ? "#1677ff" : rawAccent;
  const accentFg = accRgb && !lowContrastAccent ? (luma(accRgb) > 155 ? "#16181d" : "#ffffff") : "#ffffff";
  return { isDark, panelBg, panelFg, panelBorder, accent, accentFg };
}

class QuickAddController {
  constructor(win) {
    this.win = win;
    this.doc = win.document;
    this.btn = null;
    this.panel = null;
    this.browser = null;
    this.addedTimer = 0;
    this.onCommand = this.onCommand.bind(this);
    this.onPopupHiding = this.onPopupHiding.bind(this);
    this.syncPlacement();
  }

  destroy() {
    controllers.delete(this);
    if (this.addedTimer) this.win.clearTimeout(this.addedTimer);
    this.btn?.removeEventListener("command", this.onCommand);
    this.panel?.removeEventListener("popuphiding", this.onPopupHiding);
    this.panel?.remove();
    this.btn?.remove();
    this.panel = null;
    this.browser = null;
    this.btn = null;
  }

  ensureButton() {
    const row3 = this.doc.getElementById(EXT_ROW_ID);
    if (!row3) return null;
    let btn = this.doc.getElementById(QUICK_ADD_BTN_ID);
    if (!btn) {
      btn = this.doc.createXULElement("toolbarbutton");
      btn.id = QUICK_ADD_BTN_ID;
      btn.className = "toolbarbutton-1 chromeclass-toolbar-additional";
      const label = isZh() ? "添加到 Flarefox 新标签页" : "Add to Flarefox New Tab";
      btn.setAttribute("label", label);
      btn.setAttribute("tooltiptext", label);
      btn.setAttribute("image", ICON_URL);
      btn.addEventListener("command", this.onCommand);
    }
    this.btn = btn;
    const extBtn = this.doc.getElementById(UNIFIED_EXT_ID);
    if (extBtn?.parentNode === row3) {
      if (btn.parentNode !== row3 || btn.previousSibling !== extBtn) {
        row3.insertBefore(btn, extBtn.nextSibling);
      }
    } else if (btn.parentNode !== row3) {
      row3.insertBefore(btn, row3.firstChild);
    }
    return btn;
  }

  syncVisibility() {
    const show = shouldShow();
    const btn = this.ensureButton();
    if (!btn) return;
    btn.hidden = !show;
    if (!show && this.panel && this.panel.state !== "closed") {
      this.panel.hidePopup();
    }
  }

  /** Called by LeftChrome.uc.js fillExtRow() after rearranging #uc-left-row3. */
  syncPlacement() {
    this.ensureButton();
    this.syncVisibility();
  }

  ensurePanel() {
    if (this.panel?.isConnected && this.browser?.isConnected) return this.panel;
    const doc = this.doc;
    const panel = doc.createXULElement("panel");
    panel.id = PANEL_ID;
    panel.className = "panel-no-padding";
    panel.setAttribute("type", "arrow");
    panel.setAttribute("flip", "both");
    panel.setAttribute("orient", "vertical");
    panel.setAttribute("level", "top");
    panel.setAttribute("role", "dialog");
    panel.addEventListener("popuphiding", this.onPopupHiding);

    const browser = doc.createXULElement("browser");
    browser.id = BROWSER_ID;
    browser.setAttribute("type", "chrome");
    browser.setAttribute("disableglobalhistory", "true");
    browser.setAttribute("src", POPUP_URL);
    browser.style.display = "block";
    browser.style.width = "396px";
    browser.style.minWidth = "396px";
    browser.style.height = "420px";
    browser.style.minHeight = "420px";
    browser.style.border = "0";
    panel.append(browser);

    (doc.getElementById("mainPopupSet") || doc.documentElement).append(panel);
    this.panel = panel;
    this.browser = browser;
    return panel;
  }

  onPopupHiding() {
    try {
      this.browser?.contentWindow?.flarefoxQuickAdd?.onHostHide?.();
    } catch {}
    this.panel?.removeAttribute("noautohide");
    this.btn?.removeAttribute("open");
  }

  async waitForPopupApi() {
    const b = this.browser;
    if (!b) return null;
    const isReady = () => b.contentDocument?.readyState === "complete" && !!b.contentWindow?.flarefoxQuickAdd;
    if (isReady()) return b.contentWindow.flarefoxQuickAdd;
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        b.removeEventListener("load", onLoad, true);
        resolve();
      };
      const onLoad = () => finish();
      b.addEventListener("load", onLoad, true);
      this.win.setTimeout(finish, 2000);
    });
    for (let i = 0; i < 40 && !isReady(); i++) {
      await new Promise((r) => this.win.setTimeout(r, 25));
    }
    return b.contentWindow?.flarefoxQuickAdd || null;
  }

  async openPanel() {
    const btn = this.ensureButton();
    if (!btn || btn.hidden) return;
    const panel = this.ensurePanel();
    const tab = this.win.gBrowser?.selectedTab;
    const spec = tab?.linkedBrowser?.currentURI?.spec || "";
    const isWeb = /^https?:\/\//i.test(spec);
    const url = isWeb ? spec : "";
    const title = isWeb ? tab?.label || "" : "";
    const theme = readWindowTheme(this.win);

    btn.setAttribute("open", "true");
    panel.openPopup(btn, "after_start", 0, 4, false, false);

    const api = await this.waitForPopupApi();
    if (!api || (panel.state !== "open" && panel.state !== "showing")) return;
    await api.open({
      url,
      title,
      ...theme,
      lockAutoHide: (locked) => {
        if (!this.panel?.isConnected) return;
        if (locked) this.panel.setAttribute("noautohide", "true");
        else this.panel.removeAttribute("noautohide");
      },
      resize: (height) => {
        if (!this.browser?.isConnected) return;
        const clamped = Math.max(240, Math.min(640, Math.ceil(height)));
        this.browser.style.height = clamped + "px";
        this.browser.style.minHeight = clamped + "px";
      },
      close: () => {
        if (this.panel && this.panel.state !== "closed") this.panel.hidePopup();
      },
      onAdded: () => {
        if (!this.btn?.isConnected) return;
        this.btn.setAttribute("data-added", "true");
        if (this.addedTimer) this.win.clearTimeout(this.addedTimer);
        this.addedTimer = this.win.setTimeout(() => {
          this.btn?.removeAttribute("data-added");
          this.addedTimer = 0;
        }, 1400);
      },
    });
  }

  onCommand() {
    if (this.panel && (this.panel.state === "open" || this.panel.state === "showing")) {
      this.panel.hidePopup();
    } else {
      this.openPanel().catch((e) => console.error("[FlarefoxNewTabQuickAdd] openPanel", e));
    }
  }
}

export function attachWindow(win) {
  if (!win?.gBrowser) return null;
  if (win.__flarefoxNewTabQuickAdd) {
    win.__flarefoxNewTabQuickAdd.syncPlacement();
    return win.__flarefoxNewTabQuickAdd;
  }
  ensureObservers();
  const ctl = new QuickAddController(win);
  controllers.add(ctl);
  win.__flarefoxNewTabQuickAdd = ctl;
  win.addEventListener("unload", () => ctl.destroy(), { once: true });
  return ctl;
}
