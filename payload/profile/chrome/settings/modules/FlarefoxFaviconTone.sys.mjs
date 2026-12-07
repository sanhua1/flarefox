/* Flarefox: 主窗口原生 UI（书签工具栏、书签菜单/文件夹子菜单、历史/同步标签弹窗、地址栏下拉）的
 * 近黑网站图标自动反色。共享 sidebar/favicon-tone.mjs 的采样缓存与默认小地球排除逻辑。
 */

import {
  isDarkBackground,
  isThemeAdaptiveIconUrl,
  annotateFaviconTarget,
} from "chrome://flarefox/content/sidebar/favicon-tone.mjs";

const XHTML_NS = "http://www.w3.org/1999/xhtml";
const STYLE_ID = "flarefox-favicon-tone-style";
const ATTACHED = new WeakSet();

const CHROME_STYLE = [
  ':root[data-ff-chrome-scheme="dark"] #PlacesToolbarItems .bookmark-item[data-ff-dark-favicon="true"] > .toolbarbutton-icon,',
  '[data-ff-popup-scheme="dark"] [data-ff-dark-favicon="true"] > .toolbarbutton-icon,',
  '[data-ff-popup-scheme="dark"] [data-ff-dark-favicon="true"] > .menu-iconic-left > .menu-iconic-icon,',
  '[data-ff-popup-scheme="dark"] [data-ff-dark-favicon="true"] > .menu-iconic-icon,',
  ':root[data-ff-urlbar-scheme="dark"] #urlbar-results .urlbarView-favicon.is-dark-favicon {',
  "  filter: invert(1) hue-rotate(180deg);",
  "}",
].join("\n");

function isOpaqueish(color) {
  const s = String(color || "").trim().toLowerCase();
  return !!s && s !== "transparent" && s !== "rgba(0, 0, 0, 0)" && s !== "color(srgb 0 0 0 / 0)";
}

function firstBg(win, candidates) {
  for (const c of candidates) {
    if (isOpaqueish(c)) return c;
  }
  return "";
}

function readWindowBackdrop(win) {
  const doc = win.document;
  const rootCs = win.getComputedStyle(doc.documentElement);
  const pt = doc.getElementById("PersonalToolbar");
  const nav = doc.getElementById("nav-bar");
  return firstBg(win, [
    pt && win.getComputedStyle(pt).backgroundColor,
    rootCs.getPropertyValue("--flarefox-bg").trim(),
    nav && win.getComputedStyle(nav).backgroundColor,
    rootCs.backgroundColor,
  ]);
}

function updateWindowSchemes(win) {
  const doc = win.document;
  const root = doc.documentElement;
  if (!root) return;
  const rootCs = win.getComputedStyle(root);
  const backdrop = readWindowBackdrop(win);
  root.dataset.ffChromeScheme = isDarkBackground(backdrop) ? "dark" : "light";

  const ub = doc.getElementById("urlbar");
  const fieldBg = firstBg(win, [
    rootCs.getPropertyValue("--toolbar-field-background-color").trim(),
    ub && win.getComputedStyle(ub).backgroundColor,
    backdrop,
  ]);
  root.dataset.ffUrlbarScheme = isDarkBackground(fieldBg, backdrop) ? "dark" : "light";
}

function readPopupScheme(win, popupEl) {
  const doc = win.document;
  const rootCs = win.getComputedStyle(doc.documentElement);
  const backdrop = readWindowBackdrop(win);
  const pcs = popupEl ? win.getComputedStyle(popupEl) : null;
  const bg = firstBg(win, [
    pcs?.backgroundColor,
    rootCs.getPropertyValue("--arrowpanel-background").trim(),
    rootCs.getPropertyValue("--panel-background").trim(),
    backdrop,
  ]);
  return isDarkBackground(bg, backdrop) ? "dark" : "light";
}

function inspectXulItem(el) {
  if (!el || el.nodeType !== 1) return;
  if (el.getAttribute("container") === "true") {
    el.removeAttribute("data-ff-dark-favicon");
    return;
  }
  let url = el.getAttribute("image") || "";
  if (!url && el.localName === "toolbarbutton") {
    url = el.querySelector(":scope > .toolbarbutton-icon")?.getAttribute("src") || "";
  }
  if (!url || isThemeAdaptiveIconUrl(url)) {
    el.removeAttribute("data-ff-dark-favicon");
    return;
  }
  annotateFaviconTarget(el, url, { attr: "data-ff-dark-favicon" });
}

function scanXulContainer(root) {
  if (!root) return;
  if (root.matches?.("toolbarbutton, menuitem")) inspectXulItem(root);
  if (!root.querySelectorAll) return;
  for (const el of root.querySelectorAll("toolbarbutton[image], menuitem[image], .bookmark-item")) {
    inspectXulItem(el);
  }
}

function inspectUrlbarIcon(el) {
  if (!el || el.nodeType !== 1) return;
  if (!el.classList?.contains("urlbarView-favicon")) return;
  annotateFaviconTarget(el, el.getAttribute("src") || "");
}

function scanUrlbarContainer(root) {
  if (!root) return;
  inspectUrlbarIcon(root);
  if (!root.querySelectorAll) return;
  for (const el of root.querySelectorAll(".urlbarView-favicon")) inspectUrlbarIcon(el);
}

/** 在浏览器主窗口挂接近黑网站图标自动反色（幂等）。 */
export function attachWindow(win) {
  if (!win || ATTACHED.has(win)) return;
  ATTACHED.add(win);
  const doc = win.document;

  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElementNS(XHTML_NS, "style");
    st.id = STYLE_ID;
    st.textContent = CHROME_STYLE;
    (doc.head || doc.documentElement).append(st);
  }

  updateWindowSchemes(win);

  const observers = [];
  const observe = (target, opts, cb) => {
    if (!target) return;
    const mo = new win.MutationObserver(cb);
    mo.observe(target, opts);
    observers.push(mo);
  };

  // 1) 原生书签工具栏 (#PlacesToolbarItems)
  const ptItems = doc.getElementById("PlacesToolbarItems");
  if (ptItems) {
    scanXulContainer(ptItems);
    observe(ptItems, { childList: true, subtree: true, attributes: true, attributeFilter: ["image", "src"] }, (list) => {
      for (const m of list) {
        if (m.type === "attributes") {
          const item = m.target.closest?.("toolbarbutton, menuitem") || m.target;
          inspectXulItem(item);
        } else if (m.type === "childList") {
          for (const n of m.addedNodes) scanXulContainer(n);
        }
      }
    });
  }

  // 2) 地址栏下拉结果 (#urlbar-results)
  const ubResults = doc.getElementById("urlbar-results");
  if (ubResults) {
    scanUrlbarContainer(ubResults);
    observe(ubResults, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] }, (list) => {
      for (const m of list) {
        if (m.type === "attributes") inspectUrlbarIcon(m.target);
        else if (m.type === "childList") {
          for (const n of m.addedNodes) scanUrlbarContainer(n);
        }
      }
    });
  }

  // 3) 书签菜单弹窗、文件夹子菜单、历史 / 同步的标签页 / 所有标签页面板视图
  const handlePopupOrView = (ev) => {
    const target = ev.target;
    if (!target || target.nodeType !== 1) return;
    const tag = target.localName;
    if (tag !== "menupopup" && tag !== "panel" && tag !== "panelview") return;
    const scheme = readPopupScheme(win, target);
    target.dataset.ffPopupScheme = scheme;
    scanXulContainer(target);
  };
  win.addEventListener("popupshown", handlePopupOrView, true);
  win.addEventListener("ViewShown", handlePopupOrView, true);

  // 4) 主题 / 外观变化时刷新深浅标记；启动初期补扫一次延迟加载的书签工具栏
  let t1 = 0;
  let t2 = 0;
  const onTheme = () => {
    win.clearTimeout(t1);
    win.clearTimeout(t2);
    t1 = win.setTimeout(() => updateWindowSchemes(win), 60);
    t2 = win.setTimeout(() => updateWindowSchemes(win), 240);
  };
  const initRescan = win.setTimeout(() => {
    updateWindowSchemes(win);
    if (ptItems) scanXulContainer(ptItems);
  }, 800);

  const schemeMedia = win.matchMedia("(prefers-color-scheme: dark)");
  schemeMedia.addEventListener("change", onTheme);
  Services.prefs.addObserver("flarefox.appearance.v1", onTheme);
  Services.obs.addObserver(onTheme, "lightweight-theme-styling-update");

  win.addEventListener(
    "unload",
    () => {
      for (const mo of observers) mo.disconnect();
      win.removeEventListener("popupshown", handlePopupOrView, true);
      win.removeEventListener("ViewShown", handlePopupOrView, true);
      schemeMedia.removeEventListener("change", onTheme);
      try {
        Services.prefs.removeObserver("flarefox.appearance.v1", onTheme);
        Services.obs.removeObserver(onTheme, "lightweight-theme-styling-update");
      } catch (_) {}
      win.clearTimeout(t1);
      win.clearTimeout(t2);
      win.clearTimeout(initRescan);
    },
    { once: true }
  );
}

/** 供诊断脚本触发一次全量刷新。 */
export function refreshWindow(win) {
  if (!win?.document) return;
  updateWindowSchemes(win);
  scanXulContainer(win.document.getElementById("PlacesToolbarItems"));
  scanUrlbarContainer(win.document.getElementById("urlbar-results"));
}
