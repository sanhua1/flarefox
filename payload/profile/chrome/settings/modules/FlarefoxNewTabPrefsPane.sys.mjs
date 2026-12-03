/* Flarefox: offer "Flarefox new tab page" in Firefox Settings → Home → "New windows" / "New tabs" (DECISIONS #22).
 *
 * Firefox 161 builds those two drop-downs from setting configs registered with `window.Preferences.addSetting`
 * (browser/preferences/config/home-startup.mjs: ids "homepageNewWindows" and "homepageNewTabs"). Its extension options
 * come from ExtensionSettingsStore and require a real WebExtension, so Flarefox wraps the configs instead:
 *   get                → report our option when it is in use
 *   set                → our option = FlarefoxNewTab.setNewTabChoice / homepage URL; anything else releases ours first
 *   getControlConfig   → append our option while the page is enabled in Flarefox settings
 * Patching happens when an about:preferences document loads (both before and after the configs register).
 * If Firefox changes these ids, nothing breaks: the option simply doesn't appear (tools/checks/newtab-prefs-pane.js).
 */

import * as NT from "chrome://flarefox/content/modules/FlarefoxNewTab.sys.mjs";

const OPTION = "flarefox-newtab";
const IDS = ["homepageNewWindows", "homepageNewTabs"];
const isZh = () => (Services.locale.appLocaleAsBCP47 || "en").toLowerCase().startsWith("zh");
const optionConfig = () => ({ value: OPTION, controlAttrs: { label: isZh() ? "Flarefox 新标签页" : "Flarefox new tab page" } });

/** Windows we patched (to re-render their drop-downs when the choice / enabled state changes elsewhere). */
const windows = new Set();

function withOption(result) {
  if (!result || !Array.isArray(result.options)) return result;
  const options = result.options.filter((o) => o.value !== OPTION);
  if (NT.isEnabled()) options.push(optionConfig());
  return { ...result, options };
}

function patchConfig(config) {
  if (!config || config.__flarefox || !IDS.includes(config.id)) return;
  config.__flarefox = true;
  const orig = { get: config.get, set: config.set, getControlConfig: config.getControlConfig };
  const call = (fn, self, args) => (fn ? fn.apply(self, args) : args[0]);

  if (config.id === "homepageNewTabs") {
    config.get = function (...args) {
      if (NT.getChoice().newTab) return OPTION;
      return call(orig.get, this, args);
    };
    config.set = function (value, ...rest) {
      if (value === OPTION) {
        NT.setNewTabChoice(true).catch((e) => console.error("[FlarefoxNewTab] choose failed", e));
        return true; // browser.newtabpage.enabled
      }
      if (NT.readLocal().newTab) NT.setNewTabChoice(false); // synchronous for "off": release before Firefox applies its pick
      return call(orig.set, this, [value, ...rest]);
    };
  } else {
    config.get = function (prefVal, ...rest) {
      if (!this.useCustomHomepage && prefVal === NT.NEWTAB_URL && NT.isEnabled()) return OPTION;
      return call(orig.get, this, [prefVal, ...rest]);
    };
    config.set = function (value, ...rest) {
      if (value === OPTION) {
        call(orig.set, this, ["home", ...rest]); // same side effects as "Firefox Home": leave custom mode, deselect extension
        return NT.NEWTAB_URL; // → browser.startup.homepage
      }
      return call(orig.set, this, [value, ...rest]);
    };
  }
  config.getControlConfig = function (...args) {
    return withOption(orig.getControlConfig ? orig.getControlConfig.apply(this, args) : args[0]);
  };
}

function refresh(win) {
  for (const id of IDS) {
    try {
      win.Preferences?.getSetting?.(id)?.onChange?.();
    } catch {}
  }
}

function patchWindow(win) {
  const P = win?.Preferences;
  if (!P || P.__flarefoxNewTab) return !!P;
  P.__flarefoxNewTab = true;
  // configs registered later
  const addSetting = P.addSetting;
  if (typeof addSetting === "function") {
    P.addSetting = function (config, ...rest) {
      try {
        patchConfig(config);
      } catch (e) {
        console.error("[FlarefoxNewTab] prefs patch failed", e);
      }
      return addSetting.call(this, config, ...rest);
    };
  }
  // configs already registered
  let patched = false;
  for (const id of IDS) {
    const setting = P.getSetting?.(id);
    if (setting?.config) {
      patchConfig(setting.config);
      patched = true;
    }
  }
  windows.add(win);
  win.addEventListener("unload", () => windows.delete(win), { once: true });
  if (patched) refresh(win);
  return true;
}

function isPrefsDoc(doc) {
  return /^about:(preferences|settings)\b/.test(doc?.documentURI || "");
}

const docObserver = {
  observe(doc) {
    if (!isPrefsDoc(doc)) return;
    const win = doc.defaultView;
    if (!win) return;
    // Preferences is created by the page's scripts; try as early as possible and again once the DOM is ready
    win.addEventListener("DOMContentLoaded", () => patchWindow(win), { once: true });
    win.addEventListener("load", () => patchWindow(win), { once: true });
  },
};

const refreshAll = () => {
  for (const win of windows) {
    if (win.closed) windows.delete(win);
    else refresh(win);
  }
};

let initialized = false;

export function init() {
  if (initialized) return;
  initialized = true;
  Services.obs.addObserver(docObserver, "document-element-inserted");
  Services.prefs.addObserver(NT.NEWTAB_PREF, refreshAll);
  Services.prefs.addObserver("flarefox.newtab.local.v1", refreshAll);
  // settings tabs that were already open before this module loaded
  for (const w of Services.wm.getEnumerator("navigator:browser")) {
    for (const tab of w.gBrowser?.tabs || []) {
      const cw = tab.linkedBrowser?.contentWindow;
      if (cw && isPrefsDoc(cw.document)) patchWindow(cw);
    }
  }
}
