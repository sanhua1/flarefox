// ==UserScript==
// @name            LeftChrome
// @description     PLAN.md v0.7.16 - child / top-level new tab buttons in the sidebar
// @version         0.7.16
// @author          local
// ==/UserScript==

/**
 * Layout strategy:
 *   Row1 XUL hbox: lights + account + hamburger + back + forward + reload
 *   Quick row XUL hbox: downloads + bookmarks + history + logins +
 *                       developer tools + settings
 *   Row2 XUL hbox: REAL #urlbar-container (identity lock, Places autocomplete,
 *                  star, page actions) — constrained to left chrome width
 *   Row3 XUL hbox: extension toolbar buttons only
 *
 * History:
 *   v0.4.x parked native urlbar and used #uc-fake-url (no cert UI / no suggest).
 *   v0.5.0 restores native urlbar into row2.
 *   v0.5.1 tried to clamp breakout geometry with CSS + rAF.
 *   v0.5.2 blocks Firefox's popover/top-layer breakout through the native
 *           incrementBreakoutBlockerCount() API. The native UrlbarView still
 *           opens, but CSS lays it out inside row2 instead of the viewport.
 *   v0.5.3 leaves sidebar sizing to Firefox's native splitter and mirrors its
 *           measured width to the three-row chrome without a second clamp.
 *   v0.5.4 removes the redundant native sidebar toggle from row1.
 *   v0.5.5 optically aligns Firefox 152's trust/certificate button in row2.
 *   v0.5.6 restores the native unified-extensions puzzle icon in the XUL row.
 *   v0.5.7 uses Firefox's solid native puzzle asset to avoid the hollow-mask look.
 *   v0.5.8 excludes the Firefox Profiler toolbar widget from the extension row.
 *   v0.5.9 gives the four row1 navigation controls equal compact button slots.
 *   v0.5.10 tightens those equal slots from 40px to 24px without moving the
 *            hamburger icon's accepted centre position.
 *   v0.5.11 moves the Firefox account avatar from row3 into the same compact
 *            row1 group, immediately before the hamburger button.
 *   v0.5.12 moves downloads from row3 into the same compact row1 group,
 *            immediately after reload.
 *   v0.5.13 normalizes row3 extensions to equal 38px wrapping slots with
 *            centered 18px icon canvases.
 *   v0.5.14 tightens row3 to 32×32px slots and removes extra row padding.
 *   v0.5.15 moves unified extensions into row1 after reload, before downloads.
 *   v0.5.16 excludes Firefox 152's invisible #ai-window-toggle from row3.
 *   v0.5.17 removes the bottom divider and gap between row3 and Sidebery.
 *   v0.5.18 makes row3 extension-only and excludes #smartwindow-ask-button.
 *   v0.5.19 maps the custom chrome background/foreground/border to Firefox's
 *            active theme variables while retaining dark fallbacks.
 *   v0.5.22 opens Sidebery on clean profiles after its sidebar command is
 *            registered, without adding a persistent observer or polling loop.
 *   v0.5.24 adds a native quick-actions row and shifts the original URL and
 *            extension rows down without changing their internal behavior.
 *   v0.5.25 matches the quick-actions row to row1's compact control sizing.
 *   v0.5.26 renders Windows and Linux caption controls as CSS traffic lights.
 *   v0.5.27 normalizes native quick-action hover and active backgrounds.
 *   v0.5.28 applies the same bounded state layer to row1 controls.
 *   v0.5.29 lets blank space in the quick-actions row drag the window.
 *   v0.5.30 adds a persisted, sortable settings panel for native quick actions.
 *   v0.5.31 supports fresh Sidebery defaults and restores back/forward order.
 *   v0.5.32 opens Flarefox settings in a dedicated privileged browser tab.
 *   v0.5.33 bridges the settings tab through browser chrome without page privileges.
 *   v0.5.34 keeps the settings tab reusable and restores missing page state.
 *   v0.5.35 prevents the sidebar from becoming narrower than its first two rows.
 *   v0.5.36 allows all non-window-control actions to move between the first two rows.
 *   v0.5.37 shows each native action's real icon in the settings page.
 *   v0.5.38 closes stale settings tabs before opening a fresh one.
 *   v0.5.39 hides Firefox's toolbar customization entry to prevent misclicks.
 *   v0.5.40 resolves icons for unused native actions with hidden preview nodes.
 *   v0.5.41 adds the live two-row toolbar preview used by the settings editor.
 *   v0.5.42 exposes Sidebery frame, normal-tab, and activated-tab colors.
 *   v0.5.43 syncs Sidebery colors after installation and Firefox theme changes.
 *   v0.5.44 keeps Sidebery toolbar and scrollbar colors with the tab foreground.
 *   v0.5.45 derives the activated background from Firefox's theme attention color.
 *   v0.5.46 rejects transparent toolbar colors and samples the painted toolbox.
 *   v0.5.47 aligns the unfocused URL bar with the final Flarefox foreground.
 *   v0.5.48 keeps URL bar and Sidebery navigation icons on the same foreground.
 *   v0.5.49 targets the actual URL SVGs and Sidebery bottom-bar foreground.
 *   v0.5.50 preserves Firefox foregrounds inside URL bar buttons with light fills.
 *   v0.5.51 aligns extension identity buttons with the compact URL bar surface.
 *   v0.5.52 pins the tracking-protection SVG to the compact URL bar foreground.
 *   v0.5.53 also pins Firefox 152's new trust shield to that foreground.
 *   v0.5.54 aligns Firefox internal-page identity chips with the compact URL bar.
 *   v0.5.55 drives every native URL bar chip through Firefox's shared palette.
 *   v0.5.56 paints the native sidebar splitter with the shared Flarefox palette.
 *   v0.5.57 maps Firefox's tab_line theme color to Sidebery's activated background.
 *   v0.5.58 maps Sidebery's native scrollbar thumb to the same tab highlight.
 *   v0.5.59 maps every Firefox Color basic color to its Sidebery counterpart.
 *   v0.5.60 keeps activated and normal tab text on the same Firefox theme color.
 *   v0.5.61 keeps Sidebery navigation icons on the toolbar foreground.
 *   v0.5.62 overrides navigation SVG fill after panel inline colors are applied.
 *   v0.5.63 samples the toolbar's painted foreground before raw theme tokens.
 *   v0.5.64 pins the unified extensions button first in the extension row.
 *   v0.5.65 resolves Flarefox colors from the painted Firefox toolbar palette.
 *   v0.5.66 keeps Flarefox and Sidebery chrome on the shared frame background.
 *   v0.5.67 reads only the nine basic Firefox theme colors.
 *   v0.5.68 derives a visible tab highlight when built-in themes omit tab_line.
 *   v0.5.69 removes bright native borders from the sidebar boundary.
 *   v0.5.70 prefers live Firefox Color values over the stored theme manifest.
 *   v0.5.71 keeps Sidebery's selected border with the active tab background.
 *   v0.5.72 maps Sidebery's actual active-element border to the tab highlight.
 *   v0.5.73 captures live Firefox Color values from the theme update event.
 *   v0.5.74 fixes install-token creation under Windows PowerShell 5.1.
 *   v0.5.75 lets the Windows installer explicitly stop residual Firefox processes.
 *   v0.5.76 hides toolbars and splitters in DOM and video fullscreen mode.
 *   v0.5.77 disables Flarefox chrome in popup and authentication windows.
 *   v0.5.78 keeps an inert nav-bar overflowable so pinned extensions reach row 4.
 *   v0.5.79 overrides Firefox (Nova) accent tokens with the active item background.
 *   v0.5.80 adds a hover background shared by Firefox menus/pages and Sidebery.
 *   v0.5.81 redirects Firefox history sidebar / Library history to flarefox-tabs' history page.
 *   v0.5.82 moves tab unloading and the history page into Flarefox (modules + about:flarefox-history).
 *   v0.6.0 adds native privileged tree-tabs sidebar (FlarefoxTabs + virtual-list chrome:// sidebar).
 *   v0.6.3 fixes SessionStore import (moz-src) and adds pointer-based tactile drag-and-drop.
 *   v0.6.4 makes sidebar drag hit-testing geometry-based (no indicator flicker) and lower latency.
 *   v0.6.5 adds the sidebar recently-closed button and a new-tab button position option.
 *   v0.6.6 adds pixel-level sidebar layout settings (live preview) and Firefox-native sidebar icons.
 *   v0.6.7 enlarges settings text, stops tab-switch jumps, adds tree line color, hides the splitter line.
 *   v0.6.8 overlays the fold twisty on the favicon (aligned icons/guide lines) and removes Nova sidebar/content borders.
 *   v0.6.9 draws classic tree connectors with pixel-snapped 1px borders.
 *   v0.7.0 syncs Flarefox settings through Firefox Sync (prefs engine) and adds a sidebar sync button.
 *   v0.7.1 syncs a single timestamped envelope merged per setting (last writer wins, schema-evolution safe).
 *   v0.7.2 adds the Flarefox logo (chrome://flarefox/content/icons/flarefox.svg) to pages, sidebar and menu.
 *   v0.7.3 adds an on/off switch: flarefox.disabled leaves Firefox stock except a "Turn Flarefox on" menu item.
 *   v0.7.4 fixes urlbar icon alignment/crowding (measured with tools/urlbar-probe) and adds a dev eval hook.
 *   v0.7.5 adds a bookmarks panel to the native sidebar (Ctrl+B switches tabs ↔ bookmarks).
 *   v0.7.6 adds multi-select (Ctrl/Shift+click, group drag), tab hover previews and a recently-closed view in history.
 *   v0.7.7 merges Button Layout into Appearance with a live, resizable mock of the whole sidebar (head + body).
 *   v0.7.8 supports up to six button rows and adds buttons for hidden entry points (other sidebars, menu bar,
 *          new container tab) plus all-tabs / screenshot / zoom / edit controls.
 *   v0.7.13 adds the built-in new tab page about:flarefox-newtab (off by default; Settings → New tab).
 *   v0.7.14 gives the hovered active sidebar tab its own accent-derived color (--sb-active-hover-bg).
 *   v0.7.15 makes the tab hover preview an arrow panel so it no longer swallows sidebar wheel scrolling.
 *   v0.7.16 adds the sidebar new-tab button setting: child of current tab / top-level at the end / both.
 *
 * SAFE: no style MutationObserver loops.
 */

(function () {
  const win = window;
  const doc = document;
  if (win !== win.top || !doc) return;

  const root = doc.documentElement;
  const $ = (id) => doc.getElementById(id);
  const SIDEBERY_ID = "{3c078156-979c-498b-8990-85f7987dd929}";
  const PREF_QUICK_ACTIONS = "flarefox.quickActions.v1";
  const PREF_TOOLBAR_ROWS = "flarefox.toolbarRows.v1";
  const PREF_APPEARANCE = "flarefox.appearance.v1";
  const PREF_SIDEBERY_APPEARANCE_BACKUP = "flarefox.sideberyAppearanceBackup.v1";
  const PREF_SIDEBERY_CSS_BACKUP = "flarefox.sideberyCssBackup.v1";
  const PREF_SIDEBERY_THEME_SYNC = "flarefox.sideberyThemeSync.v1";
  const PREF_ACCENT_SHEET = "flarefox.accentSheet.v1";
  const FLAREFOX_VERSION = "0.7.16";
  const SETTINGS_URL = "chrome://flarefox/content/settings.html";
  const LOGO_URL = "chrome://flarefox/content/icons/flarefox.svg";
  const ServicesApi = (() => {
    if (win.Services) return win.Services;
    if (typeof Services !== "undefined") return Services;
    try {
      return ChromeUtils.importESModule(
        "resource://gre/modules/Services.sys.mjs"
      ).Services;
    } catch (_) {
      return null;
    }
  })();

  const IS_ZH = (() => {
    const locale =
      ServicesApi?.locale?.appLocaleAsBCP47 ||
      ServicesApi?.locale?.requestedLocale ||
      win.navigator?.language ||
      "en";
    return String(locale).toLowerCase().startsWith("zh");
  })();

  const TEXT = IS_ZH
    ? {
        settings: "Flarefox 设置",
        powerOn: "开启 Flarefox（重启 Firefox）",
        quickActions: "按钮布局",
        appearance: "外观设置",
        subtitle: "配置前两行按钮和 Sidebery 外观。",
        enabled: "已显示",
        available: "可添加",
        dragSort: "拖拽排序",
        canAdd: "可添加",
        moveUp: "上移",
        moveDown: "下移",
        hide: "隐藏",
        add: "添加",
        emptyEnabled: "第二行当前为空。",
        emptyAvailable: "没有其他可添加的原生单按钮。",
        reset: "恢复默认",
        cancel: "取消",
        apply: "应用",
        close: "关闭",
        sidebery: "Sidebery",
        fontSize: "字体大小",
        density: "排列方式",
        densityCompact: "紧凑",
        densityDefault: "默认",
        densityLoose: "宽松",
        sideberyBackground: "主体背景色",
        toolbarBackground: "工具栏背景色",
        toolbarForeground: "工具栏前景色",
        normalForeground: "标签前景色",
        normalBackground: "标签背景色",
        activatedForeground: "激活项前景色",
        activatedBackground: "激活项背景色",
        hoverBackground: "悬停背景色",
        searchBackground: "搜索框背景色",
        searchForeground: "搜索框前景色",
        popupBackground: "弹窗背景色",
        popupForeground: "弹窗前景色",
        enabled: "打开",
        disabled: "关闭",
        sideberyLoading: "正在读取 Sidebery 配置…",
        sideberyUnavailable: "无法读取 Sidebery 配置。请确认 Sidebery 已启用。",
        sideberySaved: "Sidebery 外观已应用。",
      }
    : {
        settings: "Flarefox Settings",
        powerOn: "Turn Flarefox on (restarts Firefox)",
        quickActions: "Button Layout",
        appearance: "Appearance",
        subtitle: "Configure the first two button rows and Sidebery appearance.",
        enabled: "Shown",
        available: "Available",
        dragSort: "Drag to reorder",
        canAdd: "Available to add",
        moveUp: "Move up",
        moveDown: "Move down",
        hide: "Hide",
        add: "Add",
        emptyEnabled: "The second row is empty.",
        emptyAvailable: "No other native single-button widgets are available.",
        reset: "Restore defaults",
        cancel: "Cancel",
        apply: "Apply",
        close: "Close",
        sidebery: "Sidebery",
        fontSize: "Font size",
        density: "Density",
        densityCompact: "Compact",
        densityDefault: "Default",
        densityLoose: "Relaxed",
        sideberyBackground: "Frame background",
        toolbarBackground: "Toolbar background",
        toolbarForeground: "Toolbar foreground",
        normalForeground: "Tab foreground",
        normalBackground: "Tab background",
        activatedForeground: "Activated foreground",
        activatedBackground: "Activated background",
        hoverBackground: "Hover background",
        searchBackground: "Search background",
        searchForeground: "Search foreground",
        popupBackground: "Popup background",
        popupForeground: "Popup foreground",
        enabled: "On",
        disabled: "Off",
        sideberyLoading: "Loading Sidebery settings…",
        sideberyUnavailable: "Unable to read Sidebery settings. Make sure Sidebery is enabled.",
        sideberySaved: "Sidebery appearance applied.",
      };

  const SIDEBERY_FONT_SIZES = ["xxs", "xs", "s", "m", "l", "xl", "xxl"];
  const SIDEBERY_DENSITIES = ["compact", "default", "loose"];
  const SIDEBERY_COLOR_RULES = {
    sideberyBackground: ["--frame-bg"],
    toolbarBackground: ["--toolbar-bg"],
    toolbarForeground: [
      "--toolbar-fg",
      "--nav-btn-fg",
      { selector: "#root.root .NavigationBar .nav-item", cssVar: "--color" },
      {
        selector: "#root.root .NavigationBar .nav-item .icon",
        cssVar: "fill",
      },
    ],
    normalForeground: ["--tabs-normal-fg", "--frame-fg"],
    normalBackground: ["--tabs-normal-bg"],
    activeForeground: ["--tabs-activated-fg"],
    activeBackground: [
      "--tabs-activated-bg",
      "--s-act-el-border",
      "--frame-el-overlay-selected-border",
      "--scroll-color",
    ],
    // 只覆盖普通项与工具栏按钮的悬停层；激活标签保留 Sidebery 原有悬停。
    hoverBackground: ["--frame-el-overlay-hover-bg", "--toolbar-el-overlay-hover-bg"],
    searchBackground: [
      { selector: "#root.root .SearchBar", cssVar: "--toolbar-bg" },
    ],
    searchForeground: [
      { selector: "#root.root .SearchBar", cssVar: "--toolbar-fg" },
    ],
    popupBackground: ["--s-popup-bg"],
    popupForeground: ["--s-popup-fg"],
  };
  const SIDEBERY_COLOR_DEFAULTS = {
    sideberyBackground: "#1a1a1a",
    toolbarBackground: "#1a1a1a",
    toolbarForeground: "rgb(249,249,250)",
    normalForeground: "rgb(249,249,250)",
    normalBackground: "#1a1a1a",
    activeForeground: "rgb(255,255,255)",
    activeBackground: "#f20006ff",
    hoverBackground: "rgba(255,255,255,0.086)",
    searchBackground: "#1a1a1a",
    searchForeground: "rgb(249,249,250)",
    popupBackground: "#1a1a1a",
    popupForeground: "rgb(249,249,250)",
  };

  const CFG = {
    defaultWidth: 307,
    pad: 4,
  };

  const DEFAULT_QUICK_ACTION_IDS = [
    "downloads-button",
    "bookmarks-menu-button",
    "history-panelmenu",
    "logins-button",
    "developer-button",
    "preferences-button",
    "privatebrowsing-button",
  ];

  const DEFAULT_ROW1_ACTION_IDS = [
    "fxa-toolbar-menu-button",
    "PanelUI-button",
    "back-button",
    "forward-button",
    "stop-reload-button",
  ];

  const KNOWN_NATIVE_QUICK_ACTION_IDS = [
    ...DEFAULT_ROW1_ACTION_IDS,
    ...DEFAULT_QUICK_ACTION_IDS,
    "save-page-button",
    "print-button",
    "find-button",
    "open-file-button",
    "characterencoding-button",
    "email-link-button",
    "share-tab-button",
    "sync-button",
    "send-tab-button",
    "panic-button",
    "privatebrowsing-button",
    "tab-groups-button",
    "alltabs-button",
    "screenshot-button",
    "zoom-controls",
    "edit-controls",
    "flarefox-sidebars-button",
    "flarefox-menubar-button",
    "flarefox-container-button",
  ];

  /**
   * 不满足通用筛选（来源不是 builtin / 不是单按钮控件）但确认能放进按钮行的控件：
   * 截图（Firefox 标为外部来源）、缩放与编辑（三格组合控件）、列出所有标签页（原在标签栏）、Flarefox 自己的按钮。
   */
  const TRUSTED_ACTION_IDS = new Set([
    "alltabs-button",
    "screenshot-button",
    "zoom-controls",
    "edit-controls",
    "flarefox-sidebars-button",
    "flarefox-menubar-button",
    "flarefox-container-button",
  ]);

  /** 组合控件占用的按钮槽位数（计算侧栏最小宽度用）。 */
  const ACTION_SLOT_COUNT = { "zoom-controls": 3, "edit-controls": 3 };

  /** 读不到图标的控件在设置页里用的图标。 */
  const ACTION_ICON_OVERRIDES = {
    "zoom-controls": "chrome://global/skin/icons/plus.svg",
    "edit-controls": "chrome://browser/skin/edit-cut.svg",
    "screenshot-button": "chrome://browser/skin/screenshot.svg",
    "flarefox-sidebars-button": "chrome://browser/skin/sidebar-expanded.svg",
    "flarefox-menubar-button": "chrome://browser/skin/window.svg",
    "flarefox-container-button": "chrome://browser/skin/new-tab.svg",
  };

  /**
   * 组合控件在设置页预览里按真实样子分段绘制（图标 / 文字），与 Firefox 161 的子按钮图标一致。
   * 缩放的中间段显示当前标签页的缩放比例（读不到时 100%）。
   */
  const ACTION_PARTS = {
    "zoom-controls": [
      { icon: "chrome://global/skin/icons/minus.svg" },
      { text: "100%", id: "zoom-reset-button" },
      { icon: "chrome://global/skin/icons/plus.svg" },
    ],
    "edit-controls": [
      { icon: "chrome://browser/skin/edit-cut.svg" },
      { icon: "chrome://global/skin/icons/edit-copy.svg" },
      { icon: "chrome://browser/skin/edit-paste.svg" },
    ],
  };

  function readActionParts(id) {
    const parts = ACTION_PARTS[id];
    if (!parts) return undefined;
    return parts.map((part) => {
      if (!part.id) return { ...part };
      const label = $(part.id)?.getAttribute?.("label") || "";
      return { text: /^d+%$/.test(label) ? label : part.text };
    });
  }

  /** 按钮行上限：第一行（窗口控制所在行）+ 最多 5 行。 */
  const MAX_BUTTON_ROWS = 6;

  const QUICK_ACTION_LABELS = IS_ZH
    ? {
        "fxa-toolbar-menu-button": "Firefox 账户",
        "PanelUI-button": "Firefox 菜单",
        "back-button": "后退",
        "forward-button": "前进",
        "stop-reload-button": "刷新",
        "downloads-button": "下载",
        "bookmarks-menu-button": "书签",
        "history-panelmenu": "历史记录",
        "logins-button": "密码",
        "developer-button": "开发者工具",
        "preferences-button": "设置",
        "save-page-button": "保存页面",
        "print-button": "打印",
        "find-button": "查找",
        "open-file-button": "打开文件",
        "characterencoding-button": "文本编码",
        "email-link-button": "发送链接",
        "share-tab-button": "分享标签页",
        "sync-button": "同步标签页",
        "send-tab-button": "发送标签页",
        "panic-button": "清除近期历史",
        "privatebrowsing-button": "新建隐私窗口",
        "tab-groups-button": "标签页组",
        "alltabs-button": "列出所有标签页",
        "screenshot-button": "截图",
        "zoom-controls": "缩放",
        "edit-controls": "剪切 / 复制 / 粘贴",
        "flarefox-sidebars-button": "其他侧栏",
        "flarefox-menubar-button": "菜单栏",
        "flarefox-container-button": "新建容器标签页",
        "firefox-view-button": "Firefox View",
        "home-button": "主页",
        "library-button": "图书馆",
        "mini-window-button": "迷你窗口",
        "new-window-button": "新建窗口",
      }
    : {
        "fxa-toolbar-menu-button": "Firefox Account",
        "PanelUI-button": "Firefox Menu",
        "back-button": "Back",
        "forward-button": "Forward",
        "stop-reload-button": "Reload",
        "downloads-button": "Downloads",
        "bookmarks-menu-button": "Bookmarks",
        "history-panelmenu": "History",
        "logins-button": "Passwords",
        "developer-button": "Developer Tools",
        "preferences-button": "Settings",
        "save-page-button": "Save Page",
        "print-button": "Print",
        "find-button": "Find",
        "open-file-button": "Open File",
        "characterencoding-button": "Text Encoding",
        "email-link-button": "Email Link",
        "share-tab-button": "Share Tab",
        "sync-button": "Sync Tabs",
        "send-tab-button": "Send Tab",
        "panic-button": "Forget Recent History",
        "privatebrowsing-button": "New Private Window",
        "tab-groups-button": "Tab Groups",
        "alltabs-button": "List All Tabs",
        "screenshot-button": "Screenshot",
        "zoom-controls": "Zoom",
        "edit-controls": "Cut / Copy / Paste",
        "flarefox-sidebars-button": "Other Sidebars",
        "flarefox-menubar-button": "Menu Bar",
        "flarefox-container-button": "New Container Tab",
        "firefox-view-button": "Firefox View",
        "home-button": "Home",
        "library-button": "Library",
        "mini-window-button": "Mini Window",
        "new-window-button": "New Window",
      };

  const QUICK_ACTION_EXCLUDED_IDS = new Set([
    "unified-extensions-button",
    "urlbar-container",
    "reload-button",
    "stop-button",
    "PanelUI-menu-button",
    "sidebar-button",
    "vertical-spacer",
    "nav-bar-overflow-button",
    "profiler-button",
    "profiler-button-button",
    "ai-window-toggle",
    "ai-window-toggle-button",
    "smartwindow-ask-button",
    "smart-window-ask-button",
  ]);

  const SKIP_IDS = new Set([
    "urlbar-container",
    "back-button",
    "forward-button",
    "stop-reload-button",
    "reload-button",
    "stop-button",
    "fxa-toolbar-menu-button",
    "downloads-button",
    "unified-extensions-button",
    "bookmarks-menu-button",
    "history-panelmenu",
    "logins-button",
    "developer-button",
    "preferences-button",
    "sidebar-button",
    "vertical-spacer",
  ]);

  // 设为 true 可排查布局；日常保持 false，减少控制台噪音
  const DEBUG = false;

  function log(...a) {
    if (!DEBUG) return;
    try {
      console.log("[LeftChrome]", ...a);
    } catch (_) {}
  }

  function logAlways(...a) {
    try {
      console.log("[LeftChrome]", ...a);
    } catch (_) {}
  }

  function isPopup() {
    if (!root) return false;
    if (root.getAttribute("windowtype") !== "navigator:browser") return true;
    if (win.toolbar && !win.toolbar.visible) return true;
    if (root.hasAttribute("chromehidden")) return true;
    return false;
  }

  function isBrowser() {
    if (isPopup()) {
      try {
        root.setAttribute("uc-window-popup", "true");
      } catch (_) {}
      return false;
    }
    return !!( $("navigator-toolbox") || $("nav-bar") || $("main-window") );
  }

  function setWidth(px) {
    // The native sidebar splitter owns its min/max constraints. Mirror the
    // measured width exactly so the chrome never fights or lags behind it.
    const n = Number(px);
    const w = Math.round(Number.isFinite(n) && n > 0 ? n : CFG.defaultWidth);
    root.style.setProperty("--uc-left-width", w + "px");
    return w;
  }

  function measureSidebar() {
    for (const id of ["sidebar-box"]) {
      const box = $(id);
      if (!box) continue;
      const r = box.getBoundingClientRect();
      if (r.width >= 40) return r.width;
    }
    return null;
  }

  function syncWidth() {
    const m = measureSidebar();
    if (m) setWidth(m);
    else if (!root.style.getPropertyValue("--uc-left-width")) setWidth(CFG.defaultWidth);
  }

  /** 计算单行所有可见子项及间距占用的总宽度。 */
  function measureRowContentWidth(row) {
    if (!row) return 0;
    const rowStyle = win.getComputedStyle(row);
    const gap = parseFloat(rowStyle.columnGap || rowStyle.gap) || 0;
    const children = Array.from(row.children).filter((child) => {
      const style = win.getComputedStyle(child);
      const rect = child.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "collapse" && rect.width > 0;
    });

    const childrenWidth = children.reduce((total, child) => {
      const style = win.getComputedStyle(child);
      const rect = child.getBoundingClientRect();
      const marginStart = parseFloat(style.marginInlineStart || style.marginLeft) || 0;
      const marginEnd = parseFloat(style.marginInlineEnd || style.marginRight) || 0;
      return total + rect.width + marginStart + marginEnd;
    }, 0);
    return Math.ceil(childrenWidth + Math.max(0, children.length - 1) * gap);
  }

  /**
   * 用前两行较大的内容宽度约束 Firefox 原生侧栏分隔条
   * 导航栏内边距计入侧边栏 border-box 最小宽度
   */
  function isFullscreenHidden() {
    return (
      root.hasAttribute("inDOMFullscreen") ||
      root.hasAttribute("fullscreenNavToolboxHidden")
    );
  }

  function updateSidebarMinWidth() {
    if (isFullscreenHidden()) return;
    const nav = $("nav-bar");
    const sidebar = $("sidebar-box");
    const row1 = $("uc-left-row1");
    const quickRow = $("uc-left-quick-actions");
    if (!nav || !sidebar || !row1 || !quickRow) return;

    const navStyle = win.getComputedStyle(nav);
    const paddingStart = parseFloat(navStyle.paddingInlineStart || navStyle.paddingLeft) || 0;
    const paddingEnd = parseFloat(navStyle.paddingInlineEnd || navStyle.paddingRight) || 0;
    const contentWidth = Math.max(
      measureRowContentWidth(row1),
      measureRowContentWidth(quickRow),
      ...getExtraButtonRows().map((row) => measureRowContentWidth(row))
    );
    const minimumWidth = Math.ceil(contentWidth + paddingStart + paddingEnd);
    if (minimumWidth > 0) {
      root.style.setProperty("--uc-sidebar-min-width", `${minimumWidth}px`);
    }
  }

  function measureChromeHeight() {
    if (isFullscreenHidden()) return;
    const nav = $("nav-bar");
    if (!nav) return;
    // #nav-bar is position:fixed; top:0 — its bottom edge is exactly where Sidebery should start
    const r = nav.getBoundingClientRect();
    const h = Math.ceil(r.bottom); // viewport Y of bottom edge
    if (h > 40 && h < 480) {
      root.style.setProperty("--uc-chrome-height", h + "px");
    }
  }

  function setImp(el, map) {
    if (!el) return;
    for (const [k, v] of Object.entries(map)) {
      el.style.setProperty(k, v, "important");
    }
  }

  function makeBox(id, row) {
    // Prefer XUL boxes — HTML div + toolbarbutton causes icon/hit-target mismatch
    let node = null;
    try {
      if (doc.createXULElement) {
        node = doc.createXULElement(row ? "hbox" : "vbox");
      }
    } catch (_) {}
    if (!node) {
      node = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    }
    node.id = id;
    if (row) node.classList.add("uc-left-row");
    try {
      if (row) {
        node.setAttribute("align", "center");
        node.setAttribute("flex", "0");
      }
    } catch (_) {}
    return node;
  }

  /** Reset geometry so click target matches painted icon */
  function resetToolbarGeom(node) {
    if (!node) return;
    setImp(node, {
      position: "relative",
      top: "auto",
      left: "auto",
      right: "auto",
      bottom: "auto",
      inset: "auto",
      transform: "none",
      margin: "0",
      "margin-inline": "0",
      "margin-block": "0",
    });
    // Clear overflow bookkeeping attrs that pin widgets to the chevron panel
    try {
      node.removeAttribute("overflowedItem");
      if (node.getAttribute("cui-anchorid") === "nav-bar-overflow-button") {
        node.removeAttribute("cui-anchorid");
      }
    } catch (_) {}
  }

  function move(parent, node) {
    if (!parent || !node) return false;
    if (node.parentNode === parent) return true;
    try {
      parent.appendChild(node);
      return true;
    } catch (e) {
      log("move fail", node?.id, e);
      return false;
    }
  }

  /**
   * Left chrome is always narrow → Firefox packs almost every extension into
   * the overflow panel, leaving only downloads + unified-extensions on row3
   * and a stray ">>" chevron as a fake first row. Kill overflow permanently
   * and pull widgets back into #nav-bar-customization-target.
   */
  /**
   * Minimal OverflowableToolbar stand-in: never overflows, always inserts into
   * the customization target (fillExtRow then moves extensions to row 4), and
   * reports the extension row as the container so unpin/remove works.
   */
  function makeInertOverflowable() {
    const target = () => $("nav-bar-customization-target");
    return {
      __ucInert: true,
      uninit() {},
      show() {
        return Promise.resolve();
      },
      isInOverflowList() {
        return false;
      },
      getContainerFor(node) {
        const row = $("uc-left-row3");
        if (row && node?.parentNode === row) return row;
        return target();
      },
      findOverflowedInsertionPoints() {
        return [target(), null];
      },
    };
  }

  function disableOverflowAndRestore() {
    const nav = $("nav-bar");
    if (!nav) return;

    const overflowBtn = $("nav-bar-overflow-button");
    if (overflowBtn) {
      setImp(overflowBtn, {
        display: "none",
        visibility: "collapse",
        width: "0",
        "min-width": "0",
        "max-width": "0",
        margin: "0",
        padding: "0",
        flex: "0 0 0",
        order: "99",
      });
    }

    // Prefer official teardown so items return from #widget-overflow-list,
    // then replace it with an inert shim. CustomizableUI still calls
    // nav.overflowable.findOverflowedInsertionPoints()/getContainerFor() when
    // an extension is pinned/unpinned; leaving it null throws and the pinned
    // button vanishes instead of reaching the extension row.
    if (!nav.overflowable?.__ucInert) {
      try {
        if (nav.overflowable && typeof nav.overflowable.uninit === "function") {
          nav.overflowable.uninit();
        }
      } catch (e) {
        log("overflow uninit", e);
      }
      try {
        nav.overflowable = makeInertOverflowable();
      } catch (e) {
        log("overflow shim", e);
      }
      nav.__ucOverflowKilled = true;
    }

    try {
      nav.removeAttribute("overflowable");
      nav.removeAttribute("overflowing");
    } catch (_) {}

    const target = $("nav-bar-customization-target");
    if (!target) return;

    // Manual rescue: anything still parked in the overflow list / panel
    const rescueRoots = [];
    for (const id of ["widget-overflow-list", "widget-overflow-fixed-list"]) {
      const el = $(id);
      if (el) rescueRoots.push(el);
    }
    try {
      const body = doc.querySelector("#widget-overflow .panel-subview-body");
      if (body) rescueRoots.push(body);
    } catch (_) {}

    const isToolbarWidget = (node) => {
      if (!node || node.nodeType !== 1) return false;
      const ln = node.localName;
      return ln === "toolbarbutton" || ln === "toolbaritem";
    };

    const shouldSkip = (id) =>
      !id ||
      SKIP_IDS.has(id) ||
      id === "urlbar-container" ||
      id === "PanelUI-button" ||
      id === "PanelUI-menu-button" ||
      id === "nav-bar-overflow-button" ||
      id === "uc-left-host" ||
      id === "uc-left-row1" ||
      id === "uc-left-quick-actions" ||
      id === "uc-left-row2" ||
      id === "uc-fake-url";

    for (const root of rescueRoots) {
      for (const child of Array.from(root.children || [])) {
        let widget = child;
        if (child.localName === "toolbarpaletteitem") {
          widget = child.firstElementChild;
        }
        if (!isToolbarWidget(widget)) continue;
        const id = widget.id || "";
        if (shouldSkip(id)) continue;
        try {
          if (widget.parentNode && widget.parentNode.localName === "toolbarpaletteitem") {
            const wrap = widget.parentNode;
            target.appendChild(widget);
            try {
              wrap.remove();
            } catch (_) {}
          } else if (widget.parentNode !== target) {
            target.appendChild(widget);
          }
          resetToolbarGeom(widget);
        } catch (e) {
          log("rescue fail", id, e);
        }
      }
    }

    // Clear overflowedItem on anything already in target
    try {
      for (const child of Array.from(target.children)) {
        resetToolbarGeom(child);
      }
    } catch (_) {}
  }

  function findLights(nav) {
    return (
      nav.querySelector(".titlebar-buttonbox-container") ||
      doc.querySelector("#nav-bar .titlebar-buttonbox-container") ||
      doc.querySelector("#titlebar .titlebar-buttonbox-container") ||
      doc.querySelector(".titlebar-buttonbox-container")
    );
  }

  /** Resolve a CUI widget node even if it is not under #nav-bar yet. */
  function findWidgetNode(id) {
    let node = $(id);
    if (node) return node;
    try {
      const w = win.CustomizableUI?.getWidget?.(id);
      const inst = w?.forWindow?.(win);
      if (inst?.node) return inst.node;
    } catch (_) {}
    try {
      return (
        doc.querySelector("#" + id) ||
        doc.querySelector(`toolbarpaletteitem[id*="${id}"] > *`) ||
        null
      );
    } catch (_) {
      return null;
    }
  }

  /** Read the persisted ordered quick-action IDs, falling back to defaults. */
  function readQuickActionIds() {
    try {
      const raw = ServicesApi?.prefs?.getStringPref(PREF_QUICK_ACTIONS, "");
      if (!raw) return [...DEFAULT_QUICK_ACTION_IDS];
      const ids = JSON.parse(raw);
      if (!Array.isArray(ids)) return [...DEFAULT_QUICK_ACTION_IDS];
      return Array.from(
        new Set(
          ids.filter(
            (id) =>
              typeof id === "string" &&
              /^[A-Za-z0-9_{}@.+-]+$/.test(id) &&
              !QUICK_ACTION_EXCLUDED_IDS.has(id) &&
              !/-browser-action$/i.test(id)
          )
        )
      );
    } catch (error) {
      log("read quick actions", error);
      return [...DEFAULT_QUICK_ACTION_IDS];
    }
  }

  /** Persist the ordered quick-action IDs for future browser windows. */
  function saveQuickActionIds(ids) {
    ServicesApi?.prefs?.setStringPref(
      PREF_QUICK_ACTIONS,
      JSON.stringify(Array.from(new Set(ids)))
    );
  }

  /** 过滤可持久化的按钮 ID，并保持原有顺序。 */
  function sanitizeToolbarActionIds(ids) {
    return Array.from(
      new Set(
        (Array.isArray(ids) ? ids : []).filter(
          (id) =>
            typeof id === "string" &&
            /^[A-Za-z0-9_{}@.+-]+$/.test(id) &&
            !QUICK_ACTION_EXCLUDED_IDS.has(id) &&
            !/-browser-action$/i.test(id)
        )
      )
    );
  }

  /**
   * 把按钮行列表规整为合法配置：每个按钮只出现一次（靠前的行优先），
   * 至少两行（第一行 + 第二行），最多 MAX_BUTTON_ROWS 行；第三行起允许为空（用户主动加的空行）。
   */
  function normalizeToolbarRowList(list) {
    const seen = new Set();
    const rows = [];
    const input = Array.isArray(list) ? list.slice(0, MAX_BUTTON_ROWS) : [];
    while (input.length < 2) input.push([]);
    for (const ids of input) {
      const row = sanitizeToolbarActionIds(ids).filter((id) => !seen.has(id));
      row.forEach((id) => seen.add(id));
      rows.push(row);
    }
    return rows;
  }

  /** 配置对象 → 按钮行列表（[第一行, 第二行, ...more]）。 */
  function toolbarRowList(rows) {
    return [rows.row1, rows.row2, ...(rows.more || [])];
  }

  /**
   * 读取按钮行配置；首次升级时沿用原第二行配置。
   * 结构 { row1, row2, more: [[...], ...] }：row1/row2 保持旧字段（旧版本与同步兼容），more 是第三行起的行。
   */
  function readToolbarRows() {
    try {
      const raw = ServicesApi?.prefs?.getStringPref(PREF_TOOLBAR_ROWS, "");
      if (raw) {
        const stored = JSON.parse(raw);
        if (Array.isArray(stored?.row1) && Array.isArray(stored?.row2)) {
          const more = Array.isArray(stored.more) ? stored.more.filter(Array.isArray) : [];
          const [row1, row2, ...rest] = normalizeToolbarRowList([stored.row1, stored.row2, ...more]);
          const rows = { row1, row2, more: rest };
          const before = JSON.stringify({ row1: stored.row1, row2: stored.row2, more });
          if (before !== JSON.stringify(rows)) saveToolbarRows(toolbarRowList(rows));
          return rows;
        }
      }
    } catch (error) {
      log("read toolbar rows", error);
    }
    return {
      row1: [...DEFAULT_ROW1_ACTION_IDS],
      row2: readQuickActionIds(),
      more: [],
    };
  }

  /** 持久化全部按钮行的归属和顺序（参数：按钮行列表）。 */
  function saveToolbarRows(list) {
    const [row1, row2, ...more] = normalizeToolbarRowList(list);
    // more 始终写出（空数组也写）：设置同步把“字段消失”视为旧版本丢字段而不是删除，
    // 减少行数必须是一次真实的字段修改才能同步到其他设备。
    ServicesApi?.prefs?.setStringPref(PREF_TOOLBAR_ROWS, JSON.stringify({ row1, row2, more }));
  }

  /**
   * 读取 Sidebery 自己的 storage.local
   * 优先使用 Firefox 当前的 IndexedDB 后端，保留旧后端兼容
   */
  async function getSideberyStorage() {
    const { ExtensionParent } = ChromeUtils.importESModule(
      "resource://gre/modules/ExtensionParent.sys.mjs"
    );
    const extension = ExtensionParent.GlobalManager.getExtension(SIDEBERY_ID);
    if (!extension || extension.hasShutdown) throw new Error("Sidebery is unavailable");

    const { ExtensionStorageIDB } = ChromeUtils.importESModule(
      "resource://gre/modules/ExtensionStorageIDB.sys.mjs"
    );
    const backend = await ExtensionStorageIDB.selectBackend({ extension });
    if (backend.backendEnabled) {
      const storagePrincipal = ExtensionStorageIDB.getStoragePrincipal(extension);
      const connection = await ExtensionStorageIDB.open(
        storagePrincipal,
        extension.hasPermission("unlimitedStorage")
      );
      return {
        extension,
        get: (keys) => connection.get(keys),
        set: async (items) => {
          const changes = await connection.set(items);
          if (changes) ExtensionStorageIDB.notifyListeners(SIDEBERY_ID, changes);
        },
      };
    }

    const { ExtensionStorage } = ChromeUtils.importESModule(
      "resource://gre/modules/ExtensionStorage.sys.mjs"
    );
    return {
      extension,
      get: (keys) => ExtensionStorage.get(SIDEBERY_ID, keys),
      set: (items) => ExtensionStorage.set(SIDEBERY_ID, items),
    };
  }

  /** 统一根变量和局部变量的 Sidebery 自定义 CSS 描述。 */
  function normalizeSideberyCssRule(rule) {
    return typeof rule === "string"
      ? { selector: "#root.root", cssVar: rule }
      : rule;
  }

  /** 转义动态 CSS 选择器和变量名，供精确规则匹配使用。 */
  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function getSideberyCssRule(css, rule) {
    const { selector, cssVar } = normalizeSideberyCssRule(rule);
    const re = new RegExp(
      `${escapeRegExp(selector)}\\s*\\{\\s*${escapeRegExp(cssVar)}\\s*:\\s*([^;{}]+);\\s*\\}`,
      "g"
    );
    const match = re.exec(css || "");
    return match ? match[1].trim() : "";
  }

  function setSideberyCssRule(css, rule, enabled, value) {
    const { selector, cssVar } = normalizeSideberyCssRule(rule);
    const re = new RegExp(
      `${escapeRegExp(selector)}\\s*\\{\\s*${escapeRegExp(cssVar)}\\s*:\\s*[^;{}]+;\\s*\\}\\s*`,
      "g"
    );
    const rest = String(css || "").replace(re, "").trim();
    if (!enabled) return rest;
    const normalized = String(value || "").trim();
    if (!normalized || normalized.length > 100 || /[;{}\r\n]/.test(normalized)) {
      throw new Error(`Invalid Sidebery color: ${cssVar}`);
    }
    const declaration = `${selector} {${cssVar}: ${normalized};}`;
    return rest ? `${declaration}\n${rest}` : declaration;
  }

  /** 读取并校验 Flarefox 支持的 Sidebery 外观字段。 */
  async function readSideberyAppearance() {
    const storage = await getSideberyStorage();
    const stored = await storage.get(["settings", "sidebarCSS"]);
    // 全新 Sidebery 会在内存中使用默认值，不一定立即创建 settings 键。
    const settings =
      stored?.settings && typeof stored.settings === "object" ? stored.settings : {};
    const sidebarCSS = typeof stored.sidebarCSS === "string" ? stored.sidebarCSS : "";
    const result = {
      fontSize: SIDEBERY_FONT_SIZES.includes(settings.fontSize)
        ? settings.fontSize
        : "m",
      density: SIDEBERY_DENSITIES.includes(settings.density)
        ? settings.density
        : "default",
      version: storage.extension.manifest?.version || "unknown",
    };
    for (const [field, cssRules] of Object.entries(SIDEBERY_COLOR_RULES)) {
      const value = cssRules
        .map((rule) => getSideberyCssRule(sidebarCSS, rule))
        .find(Boolean);
      result[`${field}Enabled`] = !!value;
      result[field] = value || SIDEBERY_COLOR_DEFAULTS[field];
    }
    return result;
  }

  /**
   * 重建正在显示的 Sidebery 侧栏
   * 使用 Firefox 原生关闭/打开链路，避免直接 reload 后留下空白侧栏
   */
  async function reloadSideberySidebars() {
    const windows = ServicesApi?.wm?.getEnumerator("navigator:browser");
    if (!windows) return;

    const reloads = [];
    while (windows.hasMoreElements()) {
      const browserWindow = windows.getNext();
      try {
        const controller = browserWindow.SidebarController;
        const extension = controller
          ?.getExtensions?.()
          ?.find((item) => item?.extensionId === SIDEBERY_ID);
        if (!extension?.commandID || controller.currentID !== extension.commandID) continue;

        controller.hide({ dismissPanel: false });
        reloads.push(Promise.resolve(controller.show(extension.commandID)));
      } catch (error) {
        log("rebuild Sidebery sidebar", error);
      }
    }
    await Promise.all(reloads);
  }

  /**
   * 合并写回 Flarefox 支持的外观字段
   * 第一次修改前保存原值，Sidebery 的其他配置保持不变
   */
  async function saveSideberyAppearance(appearance) {
    if (
      !SIDEBERY_FONT_SIZES.includes(appearance?.fontSize) ||
      !SIDEBERY_DENSITIES.includes(appearance?.density)
    ) {
      throw new Error("Invalid Sidebery appearance values");
    }

    const storage = await getSideberyStorage();
    const stored = await storage.get(["settings", "sidebarCSS"]);
    // settings 缺失是 Sidebery 全新 Profile 的合法状态，首次应用时增量创建。
    const settings =
      stored?.settings && typeof stored.settings === "object" ? stored.settings : {};

    if (!ServicesApi?.prefs?.prefHasUserValue(PREF_SIDEBERY_APPEARANCE_BACKUP)) {
      ServicesApi?.prefs?.setStringPref(
        PREF_SIDEBERY_APPEARANCE_BACKUP,
        JSON.stringify({
          fontSize: SIDEBERY_FONT_SIZES.includes(settings.fontSize)
            ? settings.fontSize
            : "m",
          density: SIDEBERY_DENSITIES.includes(settings.density)
            ? settings.density
            : "default",
          version: storage.extension.manifest?.version || "unknown",
        })
      );
    }
    const sidebarCSS = typeof stored.sidebarCSS === "string" ? stored.sidebarCSS : "";
    if (!ServicesApi?.prefs?.prefHasUserValue(PREF_SIDEBERY_CSS_BACKUP)) {
      ServicesApi?.prefs?.setStringPref(PREF_SIDEBERY_CSS_BACKUP, sidebarCSS);
    }

    let nextSidebarCSS = sidebarCSS;
    for (const [field, cssRules] of Object.entries(SIDEBERY_COLOR_RULES)) {
      for (const rule of cssRules) {
        nextSidebarCSS = setSideberyCssRule(
          nextSidebarCSS,
          rule,
          !!appearance[`${field}Enabled`],
          appearance[field]
        );
      }
    }

    await storage.set({
      settings: {
        ...settings,
        fontSize: appearance.fontSize,
        density: appearance.density,
      },
      sidebarCSS: nextSidebarCSS,
    });
    applyFlarefoxAccentFromAppearance(appearance);
    await reloadSideberySidebars();
  }

  /** 把 Firefox 主题变量解析成可写入 Sidebery 的固定 RGB 颜色。 */
  function resolveFirefoxThemeColor(value, fallback) {
    const text = String(value || "").trim();
    if (!text || !win.CSS?.supports?.("color", text)) return fallback;
    const probe = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
    probe.style.setProperty("position", "fixed");
    probe.style.setProperty("visibility", "hidden");
    probe.style.setProperty("color", text);
    root.appendChild(probe);
    try {
      const resolved = win.getComputedStyle(probe).color;
      return /^rgba?\(/i.test(resolved) ? resolved : fallback;
    } finally {
      probe.remove();
    }
  }

  /** 从候选颜色中选择第一个不透明背景，避免 Sidebery 露出自身底色。 */
  function resolveFirefoxThemeBackground(values, fallback) {
    for (const value of values) {
      const resolved = resolveFirefoxThemeColor(value, "");
      if (!resolved || /^transparent$/i.test(resolved)) continue;
      const alpha = /^rgba\([^/]+[,/]\s*([\d.]+)\s*\)$/i.exec(resolved)?.[1];
      if (alpha !== undefined && Number(alpha) <= 0.01) continue;
      return resolved;
    }
    return fallback;
  }

  /** 在两个已解析基础色之间混合，供缺失的基础字段回退。 */
  function mixFirefoxThemeColors(background, foreground, foregroundRatio) {
    const readRgb = (value) => {
      const channels = String(value || "").match(/[\d.]+/g)?.slice(0, 3).map(Number);
      return channels?.length === 3 && channels.every(Number.isFinite) ? channels : null;
    };
    const bg = readRgb(background);
    const fg = readRgb(foreground);
    if (!bg || !fg) return foreground;
    const ratio = Math.max(0, Math.min(1, Number(foregroundRatio) || 0));
    const mixed = bg.map((channel, index) =>
      Math.round(channel * (1 - ratio) + fg[index] * ratio)
    );
    return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
  }

  /** 把主题清单中的数组颜色转成 CSS 颜色。 */
  function normalizeFirefoxManifestColor(value) {
    if (!Array.isArray(value)) return value;
    const channels = value.map(Number);
    if (channels.length < 3 || channels.some((channel) => !Number.isFinite(channel))) {
      return "";
    }
    if (channels.length >= 4) {
      const alpha = channels[3] > 1 ? channels[3] / 255 : channels[3];
      return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${alpha})`;
    }
    return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
  }

  /** 读取当前主题清单，不接触 Firefox Color 的进阶字段。 */
  function readActiveFirefoxThemeColors() {
    try {
      const themeId = ServicesApi?.prefs?.getStringPref("extensions.activeThemeID", "");
      if (!themeId) return {};
      let extension = null;
      try {
        if (typeof WebExtensionPolicy !== "undefined") {
          extension = WebExtensionPolicy.getByID(themeId)?.extension || null;
        }
      } catch (_) {}
      if (!extension) {
        const { ExtensionParent } = ChromeUtils.importESModule(
          "resource://gre/modules/ExtensionParent.sys.mjs"
        );
        extension = ExtensionParent.GlobalManager.getExtension(themeId);
      }
      return extension?.manifest?.theme?.colors || {};
    } catch (error) {
      log("read active Firefox theme colors", error);
      return {};
    }
  }

  let liveFirefoxThemeColors = {};

  /** 从 Firefox 运行时主题对象提取显式语义色（切回默认主题时清空旧缓存）。 */
  function captureLiveFirefoxThemeColors(themeData) {
    if (!themeData || typeof themeData !== "object") return;
    if (themeData.window && themeData.window !== win.docShell?.outerWindowID) return;
    const theme = themeData.theme;
    if (!theme || typeof theme !== "object") {
      liveFirefoxThemeColors = {};
      return;
    }
    liveFirefoxThemeColors = {
      toolbar: theme.toolbarColor,
      toolbar_text: theme.toolbar_text,
      frame: theme.accentcolor,
      tab_background_text: theme.textcolor,
      toolbar_field: theme.toolbar_field,
      toolbar_field_focus: theme.toolbar_field_focus,
      toolbar_field_text: theme.toolbar_field_text,
      tab_line: theme.tab_line,
      popup: theme.popup,
      popup_text: theme.popup_text,
    };
  }

  /** 启动时读取 Firefox 保存的当前运行时主题对象。 */
  function captureCurrentFirefoxThemeColors() {
    try {
      const { LightweightThemeManager } = ChromeUtils.importESModule(
        "resource://gre/modules/LightweightThemeManager.sys.mjs"
      );
      captureLiveFirefoxThemeColors(LightweightThemeManager.themeData);
    } catch (error) {
      log("read current Firefox theme data", error);
    }
  }

  /** 判断 Firefox 未声明背景色时的默认明暗基调（不依赖被 USER_SHEET 覆盖的 CSS 变量）。 */
  function detectFallbackColorScheme() {
    try {
      const themeId = ServicesApi?.prefs?.getStringPref("extensions.activeThemeID", "");
      if (themeId === "firefox-compact-light@mozilla.org") return "light";
      if (themeId === "firefox-compact-dark@mozilla.org") return "dark";
    } catch (_) {}
    try {
      const pref = ServicesApi?.prefs?.getIntPref("ui.systemUsesDarkTheme", -1);
      if (pref === 0) return "light";
      if (pref === 1) return "dark";
    } catch (_) {}
    try {
      if (win.matchMedia?.("(prefers-color-scheme: light)")?.matches) return "light";
    } catch (_) {}
    return "dark";
  }

  /**
   * Layer 1（纯净主题采集）：
   * 只从 LightweightThemeManager 与活动主题 manifest 读取显式语义色，
   * 绝不回读被 Flarefox USER_SHEET 覆盖过的 :root CSS 变量，彻底避免自污染。
   */
  function readFirefoxThemeSource() {
    const colors = readActiveFirefoxThemeColors();
    const basic = (name) => normalizeFirefoxManifestColor(colors[name]);
    const live = (name) => normalizeFirefoxManifestColor(liveFirefoxThemeColors[name]);
    const pickVisible = (candidates) => resolveFirefoxThemeBackground(candidates, "");
    const pickAny = (candidates) => {
      for (const value of candidates) {
        const resolved = resolveFirefoxThemeColor(value, "");
        if (resolved) return resolved;
      }
      return "";
    };
    return {
      bg: pickVisible([live("frame"), basic("frame"), live("toolbar"), basic("toolbar")]),
      fg: pickAny([
        live("tab_background_text"),
        basic("tab_background_text"),
        live("toolbar_text"),
        basic("toolbar_text"),
      ]),
      fieldBg: pickVisible([live("toolbar_field"), basic("toolbar_field")]),
      fieldBgFocus: pickVisible([live("toolbar_field_focus"), basic("toolbar_field_focus")]),
      fieldFg: pickAny([live("toolbar_field_text"), basic("toolbar_field_text")]),
      accent: pickVisible([live("tab_line"), basic("tab_line")]),
      popupBg: pickVisible([live("popup"), basic("popup")]),
      popupFg: pickAny([live("popup_text"), basic("popup_text")]),
      fallbackScheme: detectFallbackColorScheme(),
    };
  }

  /** 全局配色核心模块（纯函数，浏览器层、设置页预览与单测共用）。 */
  const APPEARANCE_PALETTE_MODULE_URL = "chrome://flarefox/content/modules/appearance-palette.mjs";
  let appearancePaletteModule = null;
  function loadAppearancePalette() {
    if (!appearancePaletteModule) {
      try {
        appearancePaletteModule = ChromeUtils.importESModule(APPEARANCE_PALETTE_MODULE_URL);
      } catch (error) {
        log("load appearance palette", error);
      }
    }
    return appearancePaletteModule;
  }

  /** 把解析后的完整全局配色写入主窗口 CSS 变量。 */
  function applyFlarefoxWindowPalette(resolved) {
    root.style.setProperty("--uc-chrome-bg", resolved.background, "important");
    root.style.setProperty("--uc-chrome-fg", resolved.foreground, "important");
    root.style.setProperty("--uc-frame-bg", resolved.background, "important");
    root.style.setProperty("--uc-search-bg", resolved.fieldBackground, "important");
    root.style.setProperty("--uc-search-bg-focus", resolved.fieldBackgroundFocus, "important");
    root.style.setProperty("--uc-search-fg", resolved.fieldForeground, "important");
    // 地址栏下拉的结果区用「菜单与面板」色（urlbar/urlbar-full.css）
    root.style.setProperty("--uc-popup-bg", resolved.popupBackground, "important");
    root.style.setProperty("--uc-popup-fg", resolved.popupForeground, "important");
    root.style.setProperty("--uc-tab-highlight", resolved.accent, "important");

    root.style.setProperty("--ff-sidebar-bg", resolved.background, "important");
    root.style.setProperty("--ff-tab-fg", resolved.foreground, "important");
    if (resolved.tabBackground) root.style.setProperty("--ff-tab-bg", resolved.tabBackground, "important");
    else root.style.removeProperty("--ff-tab-bg");
    root.style.setProperty("--ff-active-fg", resolved.activeForeground, "important");
    root.style.setProperty("--ff-active-bg", resolved.accent, "important");
    root.style.setProperty("--ff-hover-bg", resolved.hoverBackground, "important");

    root.style.setProperty("--flarefox-accent", resolved.accent, "important");
    root.style.setProperty("--flarefox-accent-text", resolved.activeForeground, "important");
    root.style.setProperty("--flarefox-hover", resolved.hoverBackground, "important");
  }

  /**
   * 用进程级 USER_SHEET 统一覆盖 chrome:// 与特权 about: 页面的全局配色（不影响普通网页）。
   * 通过 pref 记录上一次注册的 URI，配色变化时先注销旧表再注册新表。
   */
  function applyFlarefoxGlobalSheet(resolved) {
    const P = loadAppearancePalette();
    const css = P?.buildGlobalStyleSheet?.(resolved);
    if (!css) return;
    const spec = "data:text/css;charset=utf-8," + encodeURIComponent(css);
    try {
      const sss = (win.Cc || Components.classes)["@mozilla.org/content/style-sheet-service;1"].getService(
        (win.Ci || Components.interfaces).nsIStyleSheetService
      );
      const previous = ServicesApi?.prefs?.getStringPref(PREF_ACCENT_SHEET, "") || "";
      if (previous === spec) {
        const uri = ServicesApi.io.newURI(spec);
        if (sss.sheetRegistered(uri, sss.USER_SHEET)) return;
      } else if (previous) {
        try {
          const oldUri = ServicesApi.io.newURI(previous);
          if (sss.sheetRegistered(oldUri, sss.USER_SHEET)) {
            sss.unregisterSheet(oldUri, sss.USER_SHEET);
          }
        } catch (_) {}
      }
      sss.loadAndRegisterSheet(ServicesApi.io.newURI(spec), sss.USER_SHEET);
      ServicesApi?.prefs?.setStringPref(PREF_ACCENT_SHEET, spec);
    } catch (error) {
      log("apply global palette sheet", error);
    }
  }

  /** 兼容内部旧调用点：统一走完整外观应用。 */
  function applyFlarefoxAccentFromAppearance() {
    applyFlarefoxAppearance();
  }

  /** 构造当前主题对应的默认外观对象（全部色槽为空串 = 跟随主题）。 */
  function buildDefaultFlarefoxAppearance() {
    const P = loadAppearancePalette();
    return P?.normalizeAppearance?.({}, defaultTooltipDelay()) || { tooltipDelayMs: defaultTooltipDelay() };
  }

  /* ---------- 鼠标悬停提示文字的延迟（Firefox 全局 pref ui.tooltip.delay_ms） ----------
   * 存在外观设置里（随 Flarefox 设置同步），应用时写到 Firefox 的 pref；等于 Firefox 默认值时清除用户值。
   */
  const TOOLTIP_DELAY_PREF = "ui.tooltip.delay_ms";

  function defaultTooltipDelay() {
    try {
      return ServicesApi.prefs.getDefaultBranch("").getIntPref(TOOLTIP_DELAY_PREF, 500);
    } catch (_) {
      return 500;
    }
  }

  function clampTooltipDelay(value, fallback) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.max(0, Math.min(3000, n)) : fallback;
  }

  function currentTooltipDelay() {
    try {
      return ServicesApi.prefs.getIntPref(TOOLTIP_DELAY_PREF, defaultTooltipDelay());
    } catch (_) {
      return defaultTooltipDelay();
    }
  }

  function applyTooltipDelay(value) {
    const ms = clampTooltipDelay(value, defaultTooltipDelay());
    try {
      if (ms === currentTooltipDelay() && (ms !== defaultTooltipDelay() || !ServicesApi.prefs.prefHasUserValue(TOOLTIP_DELAY_PREF))) {
        return;
      }
      if (ms === defaultTooltipDelay()) ServicesApi.prefs.clearUserPref(TOOLTIP_DELAY_PREF);
      else ServicesApi.prefs.setIntPref(TOOLTIP_DELAY_PREF, ms);
    } catch (error) {
      log("apply tooltip delay", error);
    }
  }

  /** 读取 Flarefox 外观设置（新扁平结构：空字符串 = 跟随当前 Firefox 主题默认值）。 */
  function readFlarefoxAppearance() {
    let stored = {};
    try {
      stored = JSON.parse(ServicesApi?.prefs?.getStringPref(PREF_APPEARANCE, "{}") || "{}") || {};
    } catch (_) {}
    const P = loadAppearancePalette();
    return P?.normalizeAppearance?.(stored, currentTooltipDelay()) || { tooltipDelayMs: currentTooltipDelay() };
  }

  /** 把当前 Firefox 主题源 + 用户覆盖设置解析为完整配色，并应用到窗口与全局样式表。 */
  function applyFlarefoxAppearance(appearance = readFlarefoxAppearance()) {
    const P = loadAppearancePalette();
    if (!P) return;
    const theme = readFirefoxThemeSource();
    // 对用户手动输入的颜色先走 CSS 解析规范化（如命名的颜色），不合法的回退为空串交由主题兜底
    const normalizedOverrides = {};
    for (const slot of P.COLOR_SLOTS) {
      const raw = typeof appearance?.[slot] === "string" ? appearance[slot].trim() : "";
      normalizedOverrides[slot] = raw ? resolveFirefoxThemeColor(raw, raw) : "";
    }
    const resolved = P.resolveFlarefoxPalette({ theme, overrides: normalizedOverrides });
    applyFlarefoxWindowPalette(resolved);
    applyFlarefoxGlobalSheet(resolved);
    if (appearance && "tooltipDelayMs" in appearance) applyTooltipDelay(appearance.tooltipDelayMs);
  }

  /** 保存 Flarefox 外观设置（始终写出全部字段以保证字段级同步完整）。 */
  async function saveFlarefoxAppearance(appearance) {
    const P = loadAppearancePalette();
    const clean = P?.normalizeAppearance?.(appearance, defaultTooltipDelay()) || {
      tooltipDelayMs: clampTooltipDelay(appearance?.tooltipDelayMs, defaultTooltipDelay()),
    };
    ServicesApi?.prefs?.setStringPref(PREF_APPEARANCE, JSON.stringify(clean));
    applyFlarefoxAppearance(clean);
    return clean;
  }

  /** 从旧版配置一次性无损迁移到 flarefox.* pref。 */
  function migrateLegacyPrefs() {
    const prefs = ServicesApi?.prefs;
    if (!prefs) return;
    const legacyPrefix = "zen" + "fox.";
    const pairs = [
      ["quickActions.v1", "string"],
      ["toolbarRows.v1", "string"],
      ["discard.v1", "string"],
      ["discard.debug", "bool"],
      ["history.v1", "string"],
      ["tabs.v1", "string"],
    ];
    for (const [suffix, kind] of pairs) {
      const oldKey = legacyPrefix + suffix;
      const newKey = "flarefox." + suffix;
      try {
        if (prefs.prefHasUserValue(oldKey) && !prefs.prefHasUserValue(newKey)) {
          if (kind === "bool") {
            prefs.setBoolPref(newKey, prefs.getBoolPref(oldKey));
          } else {
            prefs.setStringPref(newKey, prefs.getStringPref(oldKey));
          }
        }
        // 已迁移（或新值已存在）后清除旧名，不留 zenfox 痕迹
        if (prefs.prefHasUserValue(oldKey) && prefs.prefHasUserValue(newKey)) {
          prefs.clearUserPref(oldKey);
        }
      } catch (_) {}
    }
    // 旧版独有、已无用途的偏好
    for (const suffix of ["sideberyAppearanceBackup.v1", "sideberyCssBackup.v1", "sideberyThemeSync.v1", "dev.tabsAddonPath"]) {
      try {
        if (prefs.prefHasUserValue(legacyPrefix + suffix)) prefs.clearUserPref(legacyPrefix + suffix);
      } catch (_) {}
    }
    // 清理旧版强调色 USER_SHEET，避免与新样式表叠加
    try {
      const oldSheet = prefs.getStringPref(legacyPrefix + "accentSheet.v1", "");
      if (oldSheet) {
        const sss = (win.Cc || Components.classes)["@mozilla.org/content/style-sheet-service;1"].getService(
          (win.Ci || Components.interfaces).nsIStyleSheetService
        );
        const uri = ServicesApi.io.newURI(oldSheet);
        if (sss.sheetRegistered(uri, sss.USER_SHEET)) {
          sss.unregisterSheet(uri, sss.USER_SHEET);
        }
        prefs.clearUserPref(legacyPrefix + "accentSheet.v1");
      }
    } catch (_) {}
  }

  async function syncFlarefoxAccent() {
    applyFlarefoxAppearance();
  }

  /** 读取安装脚本生成的标记；本地覆盖脚本时按版本触发一次。 */
  async function readFlarefoxInstallToken() {
    try {
      const path = PathUtils.join(PathUtils.profileDir, "chrome", "flarefox-install-token");
      const token = String(await IOUtils.readUTF8(path)).trim();
      if (token) return token;
    } catch (_) {}
    return `version:${FLAREFOX_VERSION}`;
  }

  let sideberyThemeSyncPromise = null;
  let sideberyThemeSyncTimer = 0;
  let sideberyThemeSyncQueued = false;

  /** 延迟主题同步，等待 Firefox 完成主题变量重算。 */
  function scheduleSideberyThemeSync(reason, delay = 150, attempt = 0) {
    if (sideberyThemeSyncTimer) win.clearTimeout(sideberyThemeSyncTimer);
    sideberyThemeSyncTimer = win.setTimeout(() => {
      sideberyThemeSyncTimer = 0;
      syncSideberyTheme(reason, attempt);
    }, delay);
  }

  /**
   * 安装标记或 Firefox 主题指纹变化时覆盖十一组 Sidebery 颜色。
   * 同一主题期间保留用户在 Flarefox 设置页中的手动调整。
   */
  async function syncSideberyTheme(reason, attempt = 0) {
    if (sideberyThemeSyncPromise) {
      sideberyThemeSyncQueued = true;
      return sideberyThemeSyncPromise;
    }
    const P = loadAppearancePalette();
    const theme = readFirefoxThemeSource();
    const resolved = P?.resolveFlarefoxPalette?.({ theme, overrides: {} }) || {};
    const palette = {
      frameBackground: resolved.background,
      toolbarBackground: resolved.background,
      toolbarForeground: resolved.foreground,
      tabForeground: resolved.foreground,
      searchBackground: resolved.fieldBackground,
      searchForeground: resolved.fieldForeground,
      popupBackground: resolved.popupBackground,
      popupForeground: resolved.popupForeground,
      tabHighlight: resolved.accent,
      activeBackground: resolved.accent,
      fingerprint: JSON.stringify(theme),
    };
    applyFlarefoxAppearance();

    const newestWindow = ServicesApi?.wm?.getMostRecentWindow?.("navigator:browser");
    if (newestWindow && newestWindow !== win) return;

    sideberyThemeSyncPromise = (async () => {
      try {
        const installToken = await readFlarefoxInstallToken();
        let previous = {};
        try {
          previous = JSON.parse(
            ServicesApi?.prefs?.getStringPref(PREF_SIDEBERY_THEME_SYNC, "{}") || "{}"
          );
        } catch (_) {}
        if (
          previous.installToken === installToken &&
          previous.fingerprint === palette.fingerprint
        ) {
          return;
        }

        const appearance = await readSideberyAppearance();
        await saveSideberyAppearance({
          ...appearance,
          sideberyBackgroundEnabled: true,
          sideberyBackground: palette.frameBackground,
          toolbarBackgroundEnabled: true,
          toolbarBackground: palette.toolbarBackground,
          toolbarForegroundEnabled: true,
          toolbarForeground: palette.toolbarForeground,
          normalForegroundEnabled: true,
          normalForeground: palette.tabForeground,
          normalBackgroundEnabled: true,
          normalBackground: palette.frameBackground,
          activeForegroundEnabled: true,
          activeForeground: palette.tabForeground,
          activeBackgroundEnabled: true,
          activeBackground: palette.activeBackground,
          searchBackgroundEnabled: true,
          searchBackground: palette.searchBackground,
          searchForegroundEnabled: true,
          searchForeground: palette.searchForeground,
          popupBackgroundEnabled: true,
          popupBackground: palette.popupBackground,
          popupForegroundEnabled: true,
          popupForeground: palette.popupForeground,
        });
        ServicesApi?.prefs?.setStringPref(
          PREF_SIDEBERY_THEME_SYNC,
          JSON.stringify({
            installToken,
            fingerprint: palette.fingerprint,
          })
        );
        log("sync Sidebery theme", reason, palette);
        if (reason !== "stabilize") scheduleSideberyThemeSync("stabilize", 600);
      } catch (error) {
        log("sync Sidebery theme", reason, error);
        if (attempt < 19) scheduleSideberyThemeSync(reason, 500, attempt + 1);
      }
    })();

    try {
      await sideberyThemeSyncPromise;
    } finally {
      sideberyThemeSyncPromise = null;
      if (sideberyThemeSyncQueued) {
        sideberyThemeSyncQueued = false;
        scheduleSideberyThemeSync("queued");
      }
    }
  }

  /** 监听 Firefox 主题与系统配色变化，实时同步 Flarefox 调色板与外观设置。 */
  function bindThemeSync() {
    if (win.__ucThemeSyncBound) return;
    win.__ucThemeSyncBound = true;
    const observer = (subject) => {
      try {
        captureLiveFirefoxThemeColors(subject?.wrappedJSObject);
      } catch (_) {}
      win.setTimeout(() => {
        applyFlarefoxAppearance();
      }, 150);
    };
    ServicesApi?.obs?.addObserver(observer, "lightweight-theme-styling-update");
    ServicesApi?.obs?.addObserver(observer, "look-and-feel-changed");
    win.addEventListener(
      "unload",
      () => {
        try {
          ServicesApi?.obs?.removeObserver(observer, "lightweight-theme-styling-update");
          ServicesApi?.obs?.removeObserver(observer, "look-and-feel-changed");
        } catch (_) {}
      },
      { once: true }
    );
    win.setTimeout(() => applyFlarefoxAppearance(), 350);
  }

  /** Materialize every enabled quick action in this window's nav-bar area. */
  function ensureQuickActionsPlaced(ids) {
    const CUI = win.CustomizableUI;
    if (!CUI) return;

    // Firefox 延迟注册开发者按钮；启动阶段的定时布局会在注册后再次收纳。
    for (const id of ids) {
      try {
        const placement = CUI.getPlacementOfWidget?.(id);
        if (!placement || placement.area !== "nav-bar") {
          CUI.addWidgetToArea(id, CUI.AREA_NAVBAR || "nav-bar");
        }
        CUI.ensureWidgetPlacedInWindow?.(id, win);
      } catch (error) {
        log("place quick action", id, error);
      }
    }
  }

  /**
   * Light touch only — do NOT set display/width/height on XUL toolbarbuttons.
   * Fixed boxes + flex badge-stack desync painted icon vs click target.
   */
  function lightGeom(node) {
    if (!node) return;
    resetToolbarGeom(node);
    try {
      node.removeAttribute("hidden");
      node.removeAttribute("collapsed");
      node.hidden = false;
    } catch (_) {}
    try {
      node.style?.removeProperty("display");
      node.style?.removeProperty("width");
      node.style?.removeProperty("height");
      node.style?.removeProperty("min-width");
      node.style?.removeProperty("max-width");
      node.style?.removeProperty("min-height");
      node.style?.removeProperty("flex");
    } catch (_) {}
    setImp(node, {
      visibility: "visible",
      opacity: "1",
      overflow: "visible",
      margin: "0",
      "margin-inline": "0",
    });
  }

  /** 从 CSS URL 或节点属性中提取可供设置页加载的图标地址。 */
  function normalizeToolbarIcon(value) {
    const text = String(value || "").trim();
    const url = /url\(\s*["']?([^"')]+)["']?\s*\)/i.exec(text)?.[1] || text;
    return /^(?:chrome|resource|data|moz-extension|https):/i.test(url) ? url : "";
  }

  /** 读取工具栏节点及其图标子节点当前使用的图标。 */
  function readToolbarActionIcon(node) {
    if (!node) return "";
    const iconNode = node.querySelector?.(
      "#fxa-avatar-image, .toolbarbutton-icon, .toolbarbutton-badge-stack .toolbarbutton-icon"
    );
    for (const candidate of [iconNode, node]) {
      if (!candidate) continue;
      for (const value of [candidate.src, candidate.image]) {
        const icon = normalizeToolbarIcon(value);
        if (icon) return icon;
      }
      for (const attribute of ["src", "image"]) {
        const icon = normalizeToolbarIcon(candidate.getAttribute?.(attribute));
        if (icon) return icon;
      }
      try {
        const style = win.getComputedStyle(candidate);
        for (const value of [
          style.listStyleImage,
          style.backgroundImage,
          style.getPropertyValue("--webextension-menupanel-image"),
          style.getPropertyValue("--webextension-toolbar-image"),
        ]) {
          const icon = normalizeToolbarIcon(value);
          if (icon) return icon;
        }
      } catch (_) {}
    }
    return "";
  }

  /**
   * 创建不参与工具栏布局的临时原生按钮。
   * 让 Firefox 按按钮 ID 应用内置图标样式。
   */
  function probeToolbarActionIcon(id) {
    if (!id || !doc.createXULElement) return "";

    let host = $("uc-flarefox-icon-probe-host");
    if (!host) {
      host = doc.createXULElement("hbox");
      host.id = "uc-flarefox-icon-probe-host";
      host.style.setProperty("display", "none", "important");
      doc.documentElement.appendChild(host);
    }

    const probe = doc.createXULElement("toolbarbutton");
    probe.id = id;
    probe.className = "toolbarbutton-1 chromeclass-toolbar-additional";
    probe.setAttribute("cui-areatype", "toolbar");

    const iconNode = doc.createXULElement("image");
    iconNode.className = "toolbarbutton-icon";
    probe.appendChild(iconNode);
    host.appendChild(probe);

    try {
      win.getComputedStyle(probe).listStyleImage;
      return readToolbarActionIcon(probe);
    } finally {
      probe.remove();
    }
  }

  /** 优先读取真实节点；未放入工具栏时用隐藏预览节点解析原生图标。 */
  function getToolbarActionIcon(node, id = node?.id || "") {
    return readToolbarActionIcon(node) || probeToolbarActionIcon(id);
  }

  /** Collect built-in, single-button CUI widgets that fit the quick row. */
  function collectQuickActionCandidates() {
    const CUI = win.CustomizableUI;
    const candidates = new Map();
    if (!CUI) return [];

    const add = (widget, requestedId = null) => {
      const id = requestedId || widget?.id;
      if (
        !id ||
        candidates.has(id) ||
        QUICK_ACTION_EXCLUDED_IDS.has(id) ||
        /-browser-action$/i.test(id)
      ) {
        return;
      }

      let node = null;
      try {
        node = widget?.forWindow?.(win)?.node || findWidgetNode(id);
      } catch (_) {}

      const isDefault =
        DEFAULT_ROW1_ACTION_IDS.includes(id) || DEFAULT_QUICK_ACTION_IDS.includes(id);
      const trusted = TRUSTED_ACTION_IDS.has(id);
      if (!isDefault) {
        if (widget?.webExtension || isAiJunk(node)) return;
        if (widget?.provider === CUI.PROVIDER_API) {
          if (!trusted && widget.source && widget.source !== CUI.SOURCE_BUILTIN) return;
          if (!trusted && widget.type !== "button" && widget.type !== "view") return;
        } else if (!node || node.localName !== "toolbarbutton") {
          return;
        }
      }
      // 容器功能关闭时不提供“新建容器标签页”
      if (
        id === "flarefox-container-button" &&
        !ServicesApi?.prefs?.getBoolPref("privacy.userContext.enabled", false)
      ) {
        return;
      }

      const label =
        QUICK_ACTION_LABELS[id] ||
        widget?.label ||
        node?.getAttribute?.("label") ||
        node?.getAttribute?.("tooltiptext") ||
        id;
      candidates.set(id, {
        id,
        label: String(label),
        icon: getToolbarActionIcon(node, id) || ACTION_ICON_OVERRIDES[id] || "",
        parts: readActionParts(id),
      });
    };

    for (const id of KNOWN_NATIVE_QUICK_ACTION_IDS) {
      try {
        add(CUI.getWidget?.(id), id);
      } catch (_) {}
    }

    try {
      for (const widget of CUI.getUnusedWidgets?.(win.gNavToolbox?.palette) || []) {
        add(widget);
      }
    } catch (error) {
      log("collect unused widgets", error);
    }

    try {
      for (const id of CUI.getWidgetIdsInArea?.(CUI.AREA_NAVBAR || "nav-bar") || []) {
        add(CUI.getWidget?.(id), id);
      }
    } catch (error) {
      log("collect navbar widgets", error);
    }

    const configuredRows = readToolbarRows();
    for (const id of toolbarRowList(configuredRows).flat()) {
      if (!candidates.has(id)) {
        const node = findWidgetNode(id);
        candidates.set(id, {
          id,
          label: QUICK_ACTION_LABELS[id] || id,
          icon: getToolbarActionIcon(node, id) || ACTION_ICON_OVERRIDES[id] || "",
          parts: readActionParts(id),
        });
      }
    }
    return Array.from(candidates.values());
  }

  function createHtml(tag, className = "") {
    const node = doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
    if (className) node.className = className;
    return node;
  }

  function makeSettingsButton(label, action, title = "") {
    const button = createHtml("button", "uc-flarefox-settings-button");
    button.type = "button";
    button.textContent = label;
    button.dataset.action = action;
    if (title) button.title = title;
    return button;
  }

  /** Render the sortable enabled list and the filtered available list. */
  function renderQuickActionSettings(overlay) {
    const enabledList = overlay.querySelector("#uc-flarefox-enabled-actions");
    const availableList = overlay.querySelector("#uc-flarefox-available-actions");
    if (!enabledList || !availableList) return;

    enabledList.replaceChildren();
    availableList.replaceChildren();
    const enabledIds = overlay.__ucEnabledIds || [];
    const candidateMap = new Map(
      (overlay.__ucCandidates || []).map((item) => [item.id, item])
    );

    const createRow = (item, enabled, index = -1) => {
      const row = createHtml("div", "uc-flarefox-settings-row");
      row.dataset.widgetId = item.id;
      row.draggable = enabled;

      const drag = createHtml("span", "uc-flarefox-settings-drag");
      drag.textContent = enabled ? "⋮⋮" : "+";
      drag.title = enabled ? TEXT.dragSort : TEXT.canAdd;

      const text = createHtml("span", "uc-flarefox-settings-row-text");
      const label = createHtml("strong");
      label.textContent = item.label;
      const id = createHtml("small");
      id.textContent = item.id;
      text.append(label, id);

      const actions = createHtml("span", "uc-flarefox-settings-row-actions");
      if (enabled) {
        const up = makeSettingsButton("↑", "up", TEXT.moveUp);
        const down = makeSettingsButton("↓", "down", TEXT.moveDown);
        up.disabled = index === 0;
        down.disabled = index === enabledIds.length - 1;
        actions.append(up, down, makeSettingsButton(TEXT.hide, "hide"));
      } else {
        actions.append(makeSettingsButton(TEXT.add, "add"));
      }
      row.append(drag, text, actions);

      if (enabled) {
        row.addEventListener("dragstart", (event) => {
          event.dataTransfer?.setData("text/plain", item.id);
          event.dataTransfer?.setDragImage?.(row, 12, 12);
          row.classList.add("dragging");
        });
        row.addEventListener("dragend", () => row.classList.remove("dragging"));
        row.addEventListener("dragover", (event) => event.preventDefault());
        row.addEventListener("drop", (event) => {
          event.preventDefault();
          const sourceId = event.dataTransfer?.getData("text/plain");
          const targetId = item.id;
          if (!sourceId || sourceId === targetId) return;
          const next = [...enabledIds];
          const sourceIndex = next.indexOf(sourceId);
          const targetIndex = next.indexOf(targetId);
          if (sourceIndex < 0 || targetIndex < 0) return;
          next.splice(sourceIndex, 1);
          next.splice(targetIndex, 0, sourceId);
          overlay.__ucEnabledIds = next;
          renderQuickActionSettings(overlay);
        });
      }
      return row;
    };

    enabledIds.forEach((id, index) => {
      const item = candidateMap.get(id) || { id, label: id };
      enabledList.appendChild(createRow(item, true, index));
    });
    if (!enabledIds.length) {
      const empty = createHtml("p", "uc-flarefox-settings-empty");
      empty.textContent = TEXT.emptyEnabled;
      enabledList.appendChild(empty);
    }

    const available = (overlay.__ucCandidates || [])
      .filter((item) => !enabledIds.includes(item.id))
      .sort((a, b) => a.label.localeCompare(b.label, IS_ZH ? "zh-CN" : "en"));
    for (const item of available) {
      availableList.appendChild(createRow(item, false));
    }
    if (!available.length) {
      const empty = createHtml("p", "uc-flarefox-settings-empty");
      empty.textContent = TEXT.emptyAvailable;
      availableList.appendChild(empty);
    }
  }

  /** 绘制 Sidebery 外观选项，并标记当前草稿值。 */
  function renderSideberyAppearance(overlay) {
    const view = overlay.querySelector("#uc-flarefox-appearance-view");
    const status = overlay.querySelector("#uc-flarefox-sidebery-status");
    if (!view || !status) return;

    const appearance = overlay.__ucSideberyAppearance;
    const loading = overlay.__ucSideberyLoading;
    const error = overlay.__ucSideberyError;
    const unavailable = !!error && !appearance;
    view.querySelectorAll("button[data-sidebery-field]").forEach((button) => {
      const selected = appearance?.[button.dataset.sideberyField] === button.dataset.value;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
      button.disabled = loading || unavailable;
    });
    view.querySelectorAll("button[data-sidebery-toggle]").forEach((button) => {
      const field = button.dataset.sideberyToggle;
      const enabled = !!appearance?.[`${field}Enabled`];
      button.classList.toggle("selected", enabled);
      button.setAttribute("aria-pressed", String(enabled));
      button.textContent = enabled ? TEXT.enabled : TEXT.disabled;
      button.disabled = loading || unavailable;
    });
    view.querySelectorAll("input[data-sidebery-color-text]").forEach((input) => {
      const field = input.dataset.sideberyColorText;
      if (doc.activeElement !== input) input.value = appearance?.[field] || "";
      input.disabled = loading || unavailable || !appearance?.[`${field}Enabled`];
    });
    view.querySelectorAll("input[data-sidebery-color-picker]").forEach((input) => {
      const field = input.dataset.sideberyColorPicker;
      input.value = toColorInputValue(appearance?.[field]);
      input.disabled = loading || unavailable || !appearance?.[`${field}Enabled`];
    });
    status.textContent = loading
      ? TEXT.sideberyLoading
      : error
        ? unavailable
          ? TEXT.sideberyUnavailable
          : String(error.message || error)
        : "";
    status.classList.toggle("error", !!error);
  }

  /** 切换设置标签，不丢弃当前未应用的草稿。 */
  function selectSettingsTab(overlay, tab) {
    overlay.__ucActiveTab = tab === "appearance" ? "appearance" : "quick-actions";
    overlay.querySelectorAll("button[data-settings-tab]").forEach((button) => {
      const selected = button.dataset.settingsTab === overlay.__ucActiveTab;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-selected", String(selected));
    });
    overlay.querySelectorAll("[data-settings-view]").forEach((view) => {
      view.hidden = view.dataset.settingsView !== overlay.__ucActiveTab;
    });
  }

  function makeSideberyOptions(field, values, labels) {
    const group = createHtml("div", "uc-flarefox-settings-options");
    group.setAttribute("role", "group");
    values.forEach((value, index) => {
      const button = makeSettingsButton(labels[index], "");
      button.removeAttribute("data-action");
      button.dataset.sideberyField = field;
      button.dataset.value = value;
      button.setAttribute("aria-pressed", "false");
      group.appendChild(button);
    });
    return group;
  }

  function toColorInputValue(value) {
    const text = String(value || "").trim();
    const hex = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(text);
    if (hex) return `#${hex[1].toLowerCase()}`;
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(text);
    if (!rgb) return "#000000";
    return `#${rgb
      .slice(1, 4)
      .map((part) => Math.max(0, Math.min(255, Number(part))).toString(16).padStart(2, "0"))
      .join("")}`;
  }

  function makeSideberyColorRow(label, field) {
    const row = createHtml("div", "uc-flarefox-appearance-row");
    const title = createHtml("strong");
    title.textContent = label;
    const controls = createHtml("div", "uc-flarefox-color-controls");
    const picker = createHtml("input", "uc-flarefox-color-picker");
    picker.type = "color";
    picker.dataset.sideberyColorPicker = field;
    const textInput = createHtml("input", "uc-flarefox-color-text");
    textInput.type = "text";
    textInput.spellcheck = false;
    textInput.dataset.sideberyColorText = field;
    const toggle = makeSettingsButton(TEXT.disabled, "");
    toggle.removeAttribute("data-action");
    toggle.dataset.sideberyToggle = field;
    controls.append(picker, textInput, toggle);
    row.append(title, controls);
    return row;
  }

  /** Build the in-window settings overlay once and reuse it. */
  function ensureQuickActionSettingsOverlay() {
    let overlay = $("uc-flarefox-settings-overlay");
    if (overlay) return overlay;

    overlay = createHtml("div", "uc-flarefox-settings-overlay");
    overlay.id = "uc-flarefox-settings-overlay";
    overlay.hidden = true;

    const panel = createHtml("section", "uc-flarefox-settings-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "uc-flarefox-settings-title");

    const header = createHtml("header", "uc-flarefox-settings-header");
    const heading = createHtml("div");
    const title = createHtml("h2");
    title.id = "uc-flarefox-settings-title";
    title.textContent = TEXT.settings;
    const subtitle = createHtml("p");
    subtitle.textContent = TEXT.subtitle;
    heading.append(title, subtitle);
    const logo = createHtml("img", "uc-flarefox-settings-logo");
    logo.src = LOGO_URL;
    logo.alt = "";
    const close = makeSettingsButton("×", "close", TEXT.close);
    close.classList.add("uc-flarefox-settings-close");
    header.append(logo, heading, close);

    const tabs = createHtml("nav", "uc-flarefox-settings-tabs");
    tabs.setAttribute("role", "tablist");
    const quickTab = makeSettingsButton(TEXT.quickActions, "");
    quickTab.removeAttribute("data-action");
    quickTab.dataset.settingsTab = "quick-actions";
    quickTab.setAttribute("role", "tab");
    const appearanceTab = makeSettingsButton(TEXT.appearance, "");
    appearanceTab.removeAttribute("data-action");
    appearanceTab.dataset.settingsTab = "appearance";
    appearanceTab.setAttribute("role", "tab");
    tabs.append(quickTab, appearanceTab);

    const body = createHtml("div", "uc-flarefox-settings-body");
    const quickView = createHtml("div", "uc-flarefox-settings-view");
    quickView.dataset.settingsView = "quick-actions";
    const enabledSection = createHtml("section");
    const enabledTitle = createHtml("h3");
    enabledTitle.textContent = TEXT.enabled;
    const enabledList = createHtml("div", "uc-flarefox-settings-list");
    enabledList.id = "uc-flarefox-enabled-actions";
    enabledSection.append(enabledTitle, enabledList);

    const availableSection = createHtml("section");
    const availableTitle = createHtml("h3");
    availableTitle.textContent = TEXT.available;
    const availableList = createHtml("div", "uc-flarefox-settings-list");
    availableList.id = "uc-flarefox-available-actions";
    availableSection.append(availableTitle, availableList);
    quickView.append(enabledSection, availableSection);

    const appearanceView = createHtml("div", "uc-flarefox-settings-view uc-flarefox-appearance-view");
    appearanceView.id = "uc-flarefox-appearance-view";
    appearanceView.dataset.settingsView = "appearance";
    const sideberyTitle = createHtml("h3");
    sideberyTitle.textContent = TEXT.sidebery;
    const fontRow = createHtml("div", "uc-flarefox-appearance-row");
    const fontLabel = createHtml("strong");
    fontLabel.textContent = TEXT.fontSize;
    fontRow.append(
      fontLabel,
      makeSideberyOptions("fontSize", SIDEBERY_FONT_SIZES, SIDEBERY_FONT_SIZES.map((value) => value.toUpperCase()))
    );
    const densityRow = createHtml("div", "uc-flarefox-appearance-row");
    const densityLabel = createHtml("strong");
    densityLabel.textContent = TEXT.density;
    densityRow.append(
      densityLabel,
      makeSideberyOptions("density", SIDEBERY_DENSITIES, [
        TEXT.densityCompact,
        TEXT.densityDefault,
        TEXT.densityLoose,
      ])
    );
    const sideberyBackgroundRow = makeSideberyColorRow(
      TEXT.sideberyBackground,
      "sideberyBackground"
    );
    const toolbarBackgroundRow = makeSideberyColorRow(
      TEXT.toolbarBackground,
      "toolbarBackground"
    );
    const toolbarForegroundRow = makeSideberyColorRow(
      TEXT.toolbarForeground,
      "toolbarForeground"
    );
    const normalForegroundRow = makeSideberyColorRow(
      TEXT.normalForeground,
      "normalForeground"
    );
    const normalBackgroundRow = makeSideberyColorRow(
      TEXT.normalBackground,
      "normalBackground"
    );
    const activeForegroundRow = makeSideberyColorRow(
      TEXT.activatedForeground,
      "activeForeground"
    );
    const activeBackgroundRow = makeSideberyColorRow(
      TEXT.activatedBackground,
      "activeBackground"
    );
    const hoverBackgroundRow = makeSideberyColorRow(
      TEXT.hoverBackground,
      "hoverBackground"
    );
    const searchBackgroundRow = makeSideberyColorRow(
      TEXT.searchBackground,
      "searchBackground"
    );
    const searchForegroundRow = makeSideberyColorRow(
      TEXT.searchForeground,
      "searchForeground"
    );
    const popupBackgroundRow = makeSideberyColorRow(
      TEXT.popupBackground,
      "popupBackground"
    );
    const popupForegroundRow = makeSideberyColorRow(
      TEXT.popupForeground,
      "popupForeground"
    );
    const sideberyStatus = createHtml("p", "uc-flarefox-sidebery-status");
    sideberyStatus.id = "uc-flarefox-sidebery-status";
    appearanceView.append(
      sideberyTitle,
      fontRow,
      densityRow,
      sideberyBackgroundRow,
      toolbarBackgroundRow,
      toolbarForegroundRow,
      normalForegroundRow,
      normalBackgroundRow,
      activeForegroundRow,
      activeBackgroundRow,
      hoverBackgroundRow,
      searchBackgroundRow,
      searchForegroundRow,
      popupBackgroundRow,
      popupForegroundRow,
      sideberyStatus
    );
    body.append(quickView, appearanceView);

    const footer = createHtml("footer", "uc-flarefox-settings-footer");
    footer.append(
      makeSettingsButton(TEXT.reset, "reset"),
      makeSettingsButton(TEXT.cancel, "close"),
      makeSettingsButton(TEXT.apply, "apply")
    );
    footer.lastElementChild?.classList.add("primary");
    panel.append(header, tabs, body, footer);
    overlay.appendChild(panel);
    doc.documentElement.appendChild(overlay);

    overlay.addEventListener("click", async (event) => {
      if (event.target === overlay) {
        overlay.hidden = true;
        return;
      }

      const tabButton = event.target.closest?.("button[data-settings-tab]");
      if (tabButton) {
        selectSettingsTab(overlay, tabButton.dataset.settingsTab);
        return;
      }

      const sideberyButton = event.target.closest?.("button[data-sidebery-field]");
      if (sideberyButton && overlay.__ucSideberyAppearance) {
        overlay.__ucSideberyError = null;
        overlay.__ucSideberyAppearance = {
          ...overlay.__ucSideberyAppearance,
          [sideberyButton.dataset.sideberyField]: sideberyButton.dataset.value,
        };
        renderSideberyAppearance(overlay);
        return;
      }

      const toggleButton = event.target.closest?.("button[data-sidebery-toggle]");
      if (toggleButton && overlay.__ucSideberyAppearance) {
        overlay.__ucSideberyError = null;
        const field = toggleButton.dataset.sideberyToggle;
        overlay.__ucSideberyAppearance = {
          ...overlay.__ucSideberyAppearance,
          [`${field}Enabled`]: !overlay.__ucSideberyAppearance[`${field}Enabled`],
        };
        renderSideberyAppearance(overlay);
        return;
      }

      const button = event.target.closest?.("button[data-action]");
      if (!button) return;
      const row = button.closest(".uc-flarefox-settings-row");
      const id = row?.dataset?.widgetId;
      const ids = [...(overlay.__ucEnabledIds || [])];
      const index = id ? ids.indexOf(id) : -1;

      switch (button.dataset.action) {
        case "up":
          if (index > 0) [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
          break;
        case "down":
          if (index >= 0 && index < ids.length - 1)
            [ids[index], ids[index + 1]] = [ids[index + 1], ids[index]];
          break;
        case "hide":
          if (index >= 0) ids.splice(index, 1);
          break;
        case "add":
          if (id && !ids.includes(id)) ids.push(id);
          break;
        case "reset":
          if (overlay.__ucActiveTab === "appearance") {
            overlay.__ucSideberyAppearance = {
              fontSize: "m",
              density: "default",
              sideberyBackgroundEnabled: false,
              sideberyBackground: SIDEBERY_COLOR_DEFAULTS.sideberyBackground,
              toolbarBackgroundEnabled: false,
              toolbarBackground: SIDEBERY_COLOR_DEFAULTS.toolbarBackground,
              toolbarForegroundEnabled: false,
              toolbarForeground: SIDEBERY_COLOR_DEFAULTS.toolbarForeground,
              normalForegroundEnabled: false,
              normalForeground: SIDEBERY_COLOR_DEFAULTS.normalForeground,
              normalBackgroundEnabled: false,
              normalBackground: SIDEBERY_COLOR_DEFAULTS.normalBackground,
              activeForegroundEnabled: false,
              activeForeground: SIDEBERY_COLOR_DEFAULTS.activeForeground,
              activeBackgroundEnabled: false,
              activeBackground: SIDEBERY_COLOR_DEFAULTS.activeBackground,
              hoverBackgroundEnabled: false,
              hoverBackground: SIDEBERY_COLOR_DEFAULTS.hoverBackground,
              searchBackgroundEnabled: false,
              searchBackground: SIDEBERY_COLOR_DEFAULTS.searchBackground,
              searchForegroundEnabled: false,
              searchForeground: SIDEBERY_COLOR_DEFAULTS.searchForeground,
              popupBackgroundEnabled: false,
              popupBackground: SIDEBERY_COLOR_DEFAULTS.popupBackground,
              popupForegroundEnabled: false,
              popupForeground: SIDEBERY_COLOR_DEFAULTS.popupForeground,
            };
            renderSideberyAppearance(overlay);
            return;
          }
          overlay.__ucEnabledIds = [...DEFAULT_QUICK_ACTION_IDS];
          renderQuickActionSettings(overlay);
          return;
        case "apply":
          try {
            if (overlay.__ucSideberyAppearance && !overlay.__ucSideberyError) {
              await saveSideberyAppearance(overlay.__ucSideberyAppearance);
            }
            saveQuickActionIds(ids);
            overlay.hidden = true;
            layout("settings");
          } catch (error) {
            overlay.__ucSideberyError = error;
            renderSideberyAppearance(overlay);
            log("save Sidebery appearance", error);
          }
          return;
        case "close":
          overlay.hidden = true;
          return;
        default:
          return;
      }
      overlay.__ucEnabledIds = ids;
      renderQuickActionSettings(overlay);
    });

    overlay.addEventListener("input", (event) => {
      if (!overlay.__ucSideberyAppearance) return;
      const target = event.target;
      const field = target?.dataset?.sideberyColorText || target?.dataset?.sideberyColorPicker;
      if (!field) return;
      overlay.__ucSideberyError = null;
      overlay.__ucSideberyAppearance = {
        ...overlay.__ucSideberyAppearance,
        [field]: target.value,
      };
      renderSideberyAppearance(overlay);
    });

    win.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !overlay.hidden) overlay.hidden = true;
    });
    return overlay;
  }

  function openQuickActionSettings() {
    const overlay = ensureQuickActionSettingsOverlay();
    overlay.__ucCandidates = collectQuickActionCandidates();
    overlay.__ucEnabledIds = readQuickActionIds();
    overlay.__ucSideberyAppearance = null;
    overlay.__ucSideberyError = null;
    overlay.__ucSideberyLoading = true;
    renderQuickActionSettings(overlay);
    renderSideberyAppearance(overlay);
    selectSettingsTab(overlay, "quick-actions");
    overlay.hidden = false;
    overlay.querySelector(".uc-flarefox-settings-close")?.focus();

    readSideberyAppearance()
      .then((appearance) => {
        overlay.__ucSideberyAppearance = appearance;
        overlay.__ucSideberyError = null;
      })
      .catch((error) => {
        overlay.__ucSideberyError = error;
        log("read Sidebery appearance", error);
      })
      .finally(() => {
        overlay.__ucSideberyLoading = false;
        renderSideberyAppearance(overlay);
      });
  }

  /** 读取当前 Flarefox 栏宽度和 Firefox 主题颜色供设置页仿真。 */
  /**
   * 设置页「外观」实时预览需要的实测数据：头部四行的尺寸、按钮/图标大小、红绿灯、地址栏外观、
   * 扩展图标、侧栏边距与分隔条宽度等。预览据此绘制与真实左上角一模一样的头部。
   */
  function readToolbarPreview() {
    const host = $("uc-left-host") || $("nav-bar");
    const rootStyle = win.getComputedStyle(root);
    const hostStyle = host ? win.getComputedStyle(host) : rootStyle;
    const sidebarBox = $("sidebar-box");
    const measuredWidth = Math.round(sidebarBox?.getBoundingClientRect?.().width || 0) ||
      Math.round(host?.getBoundingClientRect?.().width || 0);
    const background =
      hostStyle.backgroundColor !== "rgba(0, 0, 0, 0)"
        ? hostStyle.backgroundColor
        : rootStyle.getPropertyValue("--toolbar-bgcolor").trim();
    const foreground =
      hostStyle.color || rootStyle.getPropertyValue("--toolbar-color").trim();
    const border = rootStyle.getPropertyValue("--chrome-content-separator-color").trim();
    const num = (value, fallback) => {
      const n = parseFloat(value);
      return Number.isFinite(n) ? n : fallback;
    };
    const height = (id, fallback) => {
      const h = $(id)?.getBoundingClientRect?.().height || 0;
      return h > 4 ? Math.round(h * 10) / 10 : fallback;
    };
    const metrics = {
      pad: num(rootStyle.getPropertyValue("--uc-pad"), 4),
      gap: num(rootStyle.getPropertyValue("--uc-gap"), 3),
      sidebarGap: num(rootStyle.getPropertyValue("--uc-sidebar-gap"), 0),
      row1Height: height("uc-left-row1", 26),
      quickHeight: height("uc-left-quick-actions", 26),
      // 真实界面当前的按钮行数：设置页草稿行数不同时，按差值调整模拟头部高度
      buttonRows: 2 + getExtraButtonRows().length,
      slotCounts: ACTION_SLOT_COUNT,
      urlHeight: height("uc-left-row2", 24),
      extHeight: height("uc-left-row3", 32),
      buttonWidth: 24,
      buttonHeight: 26,
      iconSize: 16,
      extButtonSize: 32,
      extIconSize: 18,
      sidebarPadLeft: 0,
      splitterWidth: 4,
      maxWidth: 0,
      fontFamily: hostStyle.fontFamily || "",
      fontSize: num(hostStyle.fontSize, 12),
      chromeBackground: rootStyle.getPropertyValue("--uc-chrome-bg").trim() || background || "#1a1a1a",
      chromeForeground: rootStyle.getPropertyValue("--uc-chrome-fg").trim() || foreground || "#f9f9fa",
      searchBackground: rootStyle.getPropertyValue("--uc-search-bg").trim(),
      searchForeground: rootStyle.getPropertyValue("--uc-search-fg").trim(),
      // 浏览器界面的设备像素比（只含系统缩放）；设置页据此抵消网页缩放，让预览与真实界面同样大
      devicePixelRatio: win.devicePixelRatio || 1,
      headTop: 0,
      headHeight: num(rootStyle.getPropertyValue("--uc-chrome-height"), 0),
      lights: [],
      lightsMarginEnd: 4,
      urlbar: null,
      extensions: [],
    };
    try {
      const hostTop = $("uc-left-host")?.getBoundingClientRect?.().top || 0;
      if (hostTop > 0 && hostTop < 60) metrics.headTop = Math.round(hostTop * 10) / 10;
      const button = $("back-button") || $("forward-button");
      if (button) {
        const r = button.getBoundingClientRect();
        if (r.width > 4) metrics.buttonWidth = Math.round(r.width * 10) / 10;
        if (r.height > 4) metrics.buttonHeight = Math.round(r.height * 10) / 10;
        const icon = button.querySelector(".toolbarbutton-icon");
        const ir = icon?.getBoundingClientRect();
        if (ir?.width > 4) metrics.iconSize = Math.round(ir.width * 10) / 10;
      }
      const ext = $("uc-left-row3");
      if (ext) {
        for (const node of Array.from(ext.children)) {
          const r = node.getBoundingClientRect();
          if (r.width < 4) continue;
          if (!metrics.extensions.length) {
            metrics.extButtonSize = Math.round(r.width * 10) / 10;
            const ir = node.querySelector(".toolbarbutton-icon")?.getBoundingClientRect();
            if (ir?.width > 4) metrics.extIconSize = Math.round(ir.width * 10) / 10;
          }
          const inner = node.matches?.("toolbarbutton") ? node : node.querySelector("toolbarbutton") || node;
          metrics.extensions.push({
            id: node.id,
            label: String(inner.getAttribute?.("label") || inner.getAttribute?.("tooltiptext") || node.id),
            icon: readToolbarActionIcon(inner) || readToolbarActionIcon(node),
          });
          if (metrics.extensions.length >= 24) break;
        }
      }
      const box = doc.querySelector("#uc-left-row1 .titlebar-buttonbox-container");
      if (box) {
        metrics.lightsMarginEnd = num(win.getComputedStyle(box).marginInlineEnd, 4);
        const buttons = Array.from(box.querySelectorAll(".titlebar-button")).filter(
          (b) => b.getBoundingClientRect().width > 0
        );
        buttons.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
        for (const b of buttons) {
          const r = b.getBoundingClientRect();
          const cs = win.getComputedStyle(b);
          const icon = b.querySelector(".toolbarbutton-icon");
          metrics.lights.push({
            kind: /close/.test(b.className) ? "close" : /min/.test(b.className) ? "min" : "max",
            width: Math.round(r.width * 10) / 10,
            height: Math.round(r.height * 10) / 10,
            image: cs.backgroundImage !== "none" ? cs.backgroundImage : "",
            icon: icon ? normalizeToolbarIcon(win.getComputedStyle(icon).listStyleImage) : "",
          });
        }
      }
      const urlBg = doc.querySelector("#urlbar .urlbar-background");
      if (urlBg) {
        const cs = win.getComputedStyle(urlBg);
        const input = $("urlbar-input");
        const ics = input ? win.getComputedStyle(input) : null;
        metrics.urlbar = {
          background: cs.backgroundColor,
          radius: cs.borderRadius,
          border: cs.border,
          fontSize: num(ics?.fontSize, 11),
          color: ics?.color || metrics.chromeForeground,
          trustIcon: normalizeToolbarIcon(win.getComputedStyle($("trust-icon") || urlBg).listStyleImage),
          starIcon: normalizeToolbarIcon(win.getComputedStyle($("star-button") || urlBg).listStyleImage),
        };
      }
      if (sidebarBox) {
        const cs = win.getComputedStyle(sidebarBox);
        metrics.sidebarPadLeft = num(cs.paddingLeft, 0);
        metrics.maxWidth = num(cs.maxWidth, 0);
      }
      const splitter = $("sidebar-splitter");
      const sw = splitter?.getBoundingClientRect?.().width || 0;
      if (sw > 0) metrics.splitterWidth = Math.round(sw * 10) / 10;
    } catch (error) {
      log("read preview metrics", error);
    }
    return {
      width: measuredWidth || CFG.defaultWidth,
      background: background || "#1a1a1a",
      foreground: foreground || "#f9f9fa",
      border: border || "rgba(255,255,255,.12)",
      metrics,
    };
  }

  /** 设置页拖动预览分隔条后，把侧栏宽度应用到所有窗口（与原生分隔条拖动效果相同）。 */
  function applySidebarWidth(width) {
    const w = Math.round(Number(width));
    if (!Number.isFinite(w) || w < 120 || w > 2000) return;
    const windows = ServicesApi?.wm?.getEnumerator("navigator:browser");
    while (windows?.hasMoreElements()) {
      const w2 = windows.getNext();
      const box = w2?.document?.getElementById("sidebar-box");
      if (!box) continue;
      box.style.width = `${w}px`;
      try {
        if (w2.SidebarController?._state) w2.SidebarController._state.panelWidth = w;
      } catch (_) {}
    }
  }

  /**
   * 向独立设置页提供受控的数据接口
   * 保存后刷新所有已打开的 Firefox 窗口
   */
  function registerSettingsPageApi() {
    if (win.FlarefoxSettings) return;

    win.FlarefoxSettings = Object.freeze({
      async read() {
        const P = loadAppearancePalette();
        const appearanceTheme = readFirefoxThemeSource();
        const appearance = readFlarefoxAppearance();
        const appearanceDefaults = buildDefaultFlarefoxAppearance();
        const appearanceThemeDefaults = P?.buildThemeDefaults?.(appearanceTheme) || {};
        const Discard = loadFlarefoxModule(DISCARD_MODULE_URL);
        const History = loadFlarefoxModule(HISTORY_MODULE_URL);
        const Tabs = loadFlarefoxModule(TABS_MODULE_URL);
        return JSON.stringify({
          isZh: IS_ZH,
          power: { disabled: !!loadFlarefoxModule(POWER_MODULE_URL)?.isDisabled() },
          candidates: collectQuickActionCandidates(),
          rows: readToolbarRows(),
          preview: readToolbarPreview(),
          appearance,
          appearanceDefaults,
          appearanceTheme,
          appearanceThemeDefaults,
          appearanceError: "",
          discard: Discard?.readDiscardSettings() || null,
          discardDefaults: Discard?.DISCARD_DEFAULTS || null,
          history: History?.readHistorySettings() || null,
          historyDefaults: History?.HISTORY_DEFAULTS || null,
          newtab: (() => {
            const NT = loadFlarefoxModule(NEWTAB_MODULE_URL);
            return NT ? { enabled: NT.readConfig().enabled } : null;
          })(),
          newtabDefaults: { enabled: true },
          gestures: (() => {
            const G = loadFlarefoxModule(GESTURES_MODULE_URL);
            return G ? G.readGestureSettings() : null;
          })(),
          gesturesDefaults: (() => {
            try {
              const L = ChromeUtils.importESModule("chrome://flarefox/content/modules/gesture-logic.mjs");
              return L.normalizeGestureSettings(null);
            } catch (_) {
              return null;
            }
          })(),
          tabs: Tabs?.readTabsSettings() || null,
          tabsDefaults: Tabs?.TABS_DEFAULTS || null,
          sidebarPanels: (() => {
            try {
              return loadFlarefoxModule(PANELS_MODULE_URL)?.listPanels(win, IS_ZH) || [];
            } catch (_) {
              return [];
            }
          })(),
          sync: (() => {
            const Sync = loadFlarefoxModule(SYNC_MODULE_URL);
            if (!Sync) return null;
            const st = Sync.getStatus();
            return { enabled: st.enabled, status: st };
          })(),
          syncDefaults: { enabled: true },
          update: (() => {
            const Upd = loadFlarefoxModule(UPDATER_MODULE_URL);
            return Upd ? Upd.readUpdateSettings() : null;
          })(),
          updateDefaults: loadFlarefoxModule(UPDATER_MODULE_URL)?.UPDATE_DEFAULTS || null,
          updateStatus: await (async () => {
            const Upd = loadFlarefoxModule(UPDATER_MODULE_URL);
            if (!Upd) return null;
            await Upd.readCurrentVersion();
            return Upd.getStatus();
          })(),
        });
      },

      async apply(payload) {
        const { toolbarRows, row1Ids, row2Ids, appearance, discard, history, newtab, gestures, tabs, sync, update, sidebarWidth } =
          JSON.parse(String(payload || "{}"));
        if (Array.isArray(toolbarRows)) saveToolbarRows(toolbarRows);
        else if (Array.isArray(row1Ids)) saveToolbarRows([row1Ids, row2Ids || []]);
        if (sidebarWidth) applySidebarWidth(sidebarWidth);
        if (sync && typeof sync.enabled === "boolean") {
          loadFlarefoxModule(SYNC_MODULE_URL)?.setSyncEnabled(sync.enabled);
        }
        if (update) loadFlarefoxModule(UPDATER_MODULE_URL)?.saveUpdateSettings(update);
        if (tabs) loadFlarefoxModule(TABS_MODULE_URL)?.saveTabsSettings(tabs);
        if (appearance) await saveFlarefoxAppearance(appearance);
        if (discard) loadFlarefoxModule(DISCARD_MODULE_URL)?.saveDiscardSettings(discard);
        if (history) loadFlarefoxModule(HISTORY_MODULE_URL)?.saveHistorySettings(history);
        if (gestures) loadFlarefoxModule(GESTURES_MODULE_URL)?.saveGestureSettings(gestures);
        if (newtab && typeof newtab.enabled === "boolean") {
          const NT = loadFlarefoxModule(NEWTAB_MODULE_URL);
          const wasEnabled = !!NT?.readConfig().enabled;
          NT?.saveConfig({ enabled: newtab.enabled });
          // 刚启用：询问是否把 Firefox 的新窗口 / 新标签页设为它（DECISIONS #22，选择而非强制）
          if (NT && newtab.enabled && !wasEnabled) {
            win.setTimeout(() => NT.askToUse(win).catch((e) => log("newtab ask", e)), 300);
          }
        }
        if (discard || history) {
          await syncSideberyForModules().catch(() => {});
        }

        const windows = ServicesApi?.wm?.getEnumerator("navigator:browser");
        while (windows?.hasMoreElements()) {
          windows.getNext()?.FlarefoxSettings?.refresh?.();
        }
      },

      open() {
        return openSettingsPage();
      },

      refresh() {
        applyFlarefoxAppearance();
        layout("settings-page");
      },
    });
  }

  /** 构造只含界面数据的设置页地址。 */
  async function buildSettingsPageUrl(result = null) {
    const state = JSON.parse(await win.FlarefoxSettings.read());
    return `${SETTINGS_URL}#data=${encodeURIComponent(JSON.stringify({ state, result }))}`;
  }

  /** 用系统权限向设置页回传最新配置和保存结果。 */
  async function loadSettingsPageState(browser, result = null) {
    const url = await buildSettingsPageUrl(result);
    const uri = ServicesApi?.io?.newURI ? ServicesApi.io.newURI(url) : url;
    browser.loadURI(uri, {
      triggeringPrincipal: ServicesApi?.scriptSecurityManager?.getSystemPrincipal(),
    });
  }

  /**
   * 监听设置页提交的地址片段
   * 页面不接触 ChromeUtils，所有配置读写留在浏览器外壳
   */
  function registerSettingsPageBridge() {
    const browser = win.gBrowser;
    if (!browser || win.__flarefoxSettingsBridge) return;

    const recoverPageState = (linkedBrowser) => {
      if (linkedBrowser.__flarefoxLoadingSettings) return;
      linkedBrowser.__flarefoxLoadingSettings = true;
      loadSettingsPageState(linkedBrowser)
        .catch((error) => log("restore settings page", error))
        .finally(() => {
          linkedBrowser.__flarefoxLoadingSettings = false;
        });
    };

    const listener = {
      onLocationChange(linkedBrowser, _webProgress, _request, location) {
        const spec = location?.spec || "";
        if (spec === SETTINGS_URL || spec === `${SETTINGS_URL}#`) {
          recoverPageState(linkedBrowser);
          return;
        }

        if (spec.startsWith(`${SETTINGS_URL}#sync-now-`) || spec.startsWith(`${SETTINGS_URL}#sync-prefs-`)) {
          try {
            const Sync = loadFlarefoxModule(SYNC_MODULE_URL);
            if (spec.includes("#sync-now-")) Sync?.syncNow(win);
            else Sync?.openFirefoxSyncPrefs(win);
          } catch (e) {
            log("sync action", e);
          }
          return;
        }

        // 开关：#power-off-now- 关闭并立即重启 / #power-off-later- 下次启动时关闭 /
        //       #power-on- 撤销关闭 / #restart- 立即重启
        const powerAction = /#(power-off-now|power-off-later|power-on|restart)-\d+$/.exec(spec)?.[1];
        if (powerAction) {
          try {
            const Power = loadFlarefoxModule(POWER_MODULE_URL);
            if (powerAction.startsWith("power-off")) Power.setDisabled(true);
            if (powerAction === "power-on") Power.setDisabled(false);
            if (powerAction === "power-off-now" || powerAction === "restart") Power.restart();
          } catch (e) {
            log("power action", e);
          }
          recoverPageState(linkedBrowser);
          return;
        }

        if (spec.startsWith(`${SETTINGS_URL}#open-ffhome-`)) {
          try {
            win.openPreferences("paneHome");
          } catch (e) {
            log("open firefox home settings", e);
          }
          return;
        }

        if (spec.startsWith(`${SETTINGS_URL}#open-newtab-`)) {
          try {
            win.openTrustedLinkIn("about:flarefox-newtab", "tab");
          } catch (e) {
            log("open new tab page", e);
          }
          return;
        }

        if (spec.startsWith(`${SETTINGS_URL}#open-history-`)) {
          try {
            loadFlarefoxModule(HISTORY_MODULE_URL)?.openHistoryPage(win);
          } catch (e) {
            log("open history page", e);
          }
          return;
        }

        const updateAction = /#(update-check|update-run|update-dismiss|update-undismiss|update-copy|update-open-url)-\d+$/.exec(spec)?.[1];
        if (updateAction) {
          Promise.resolve()
            .then(async () => {
              const Upd = loadFlarefoxModule(UPDATER_MODULE_URL);
              if (!Upd) return;
              if (updateAction === "update-open-url") {
                const st = Upd.getStatus();
                win.openTrustedLinkIn?.(st.releaseUrl || st.repoUrl, "tab");
                return;
              }
              if (updateAction === "update-check") {
                await Upd.checkNow({ manual: true });
                await loadSettingsPageState(linkedBrowser, { updateAction: "checked" });
              } else if (updateAction === "update-run") {
                const r = await Upd.runUpdate();
                await loadSettingsPageState(linkedBrowser, {
                  updateAction: r.ok ? "launched" : "launch-failed",
                  updateError: r.error || "",
                });
              } else if (updateAction === "update-dismiss") {
                Upd.dismissVersion();
                await loadSettingsPageState(linkedBrowser);
              } else if (updateAction === "update-undismiss") {
                Upd.clearDismissed();
                await loadSettingsPageState(linkedBrowser);
              } else if (updateAction === "update-copy") {
                Upd.copyManualCommand();
                await loadSettingsPageState(linkedBrowser, { updateAction: "copied" });
              }
            })
            .catch((e) => log("update action", e));
          return;
        }

        const prefix = `${SETTINGS_URL}#apply=`;
        if (!spec.startsWith(prefix) || linkedBrowser.__flarefoxApplyingSettings) return;

        linkedBrowser.__flarefoxApplyingSettings = true;
        const payload = spec.slice(prefix.length);
        Promise.resolve()
          .then(() => win.FlarefoxSettings.apply(decodeURIComponent(payload)))
          .then(() => loadSettingsPageState(linkedBrowser, { ok: true }))
          .catch((error) =>
            loadSettingsPageState(linkedBrowser, {
              ok: false,
              message: String(error?.message || error),
            })
          )
          .catch((error) => log("reload settings page", error))
          .finally(() => {
            linkedBrowser.__flarefoxApplyingSettings = false;
          });
      },
    };

    browser.addTabsProgressListener(listener);
    win.__flarefoxSettingsBridge = listener;
    for (const tab of browser.tabs || []) {
      const spec = tab.linkedBrowser?.currentURI?.spec || "";
      if (spec === SETTINGS_URL || spec === `${SETTINGS_URL}#`) {
        recoverPageState(tab.linkedBrowser);
      }
    }
    win.addEventListener(
      "unload",
      () => {
        try {
          browser.removeTabsProgressListener(listener);
        } catch (_) {}
      },
      { once: true }
    );
  }

  /** 关闭旧设置标签，再创建并选中新的受信任标签。 */
  async function openSettingsPage() {
    const browser = win.gBrowser;
    if (!browser) return;

    const existingTabs = Array.from(browser.tabs || []).filter(
      (tab) => tab.linkedBrowser?.currentURI?.spec?.startsWith(SETTINGS_URL)
    );
    const url = await buildSettingsPageUrl();
    for (const tab of existingTabs) {
      try {
        browser.removeTab(tab, { animate: false });
      } catch (error) {
        log("close stale settings tab", error);
      }
    }

    const tab = browser.addTrustedTab
      ? browser.addTrustedTab(url)
      : browser.addTab(url, {
          triggeringPrincipal: ServicesApi?.scriptSecurityManager?.getSystemPrincipal(),
        });
    browser.selectedTab = tab;
  }

  /** Add the Flarefox entry to Firefox's native toolbar context menu. */
  function ensureSettingsMenu() {
    const menu = $("toolbar-context-menu");
    if (!menu || $("uc-flarefox-settings-menuitem")) return;

    const separator = doc.createXULElement("menuseparator");
    separator.id = "uc-flarefox-settings-separator";
    const item = doc.createXULElement("menuitem");
    item.id = "uc-flarefox-settings-menuitem";
    item.className = "menuitem-iconic";
    item.setAttribute("label", TEXT.settings);
    item.setAttribute("image", LOGO_URL);
    item.addEventListener("command", openSettingsPage);

    const anchor = $("toolbar-context-customize");
    menu.insertBefore(separator, anchor || null);
    menu.insertBefore(item, anchor || null);
  }

  function isAiJunk(node) {
    if (!node) return false;
    const id = (node.id || "").toLowerCase();
    const label = (
      node.getAttribute?.("label") ||
      node.getAttribute?.("tooltiptext") ||
      ""
    ).toLowerCase();
    return (
      /chatbot|genai|aichat|ai[-_]?window|smart[-_]?window|smart-assist|ask-chat/.test(id) ||
      label === "ask" ||
      label.includes("ask chatbot") ||
      label.includes("ai window")
    );
  }

  function isExtensionAction(node) {
    return /-browser-action$/i.test(node?.id || "");
  }

  const FIXED_EXT_ROW_ID = "unified-extensions-button";
  const QUICK_ADD_EXT_ROW_ID = "flarefox-newtab-quick-add";

  /** 第四行只接收扩展按钮，并固定保留 Firefox 扩展入口与新标签页快捷添加按钮。 */
  function isExtRowAction(node) {
    return node?.id === FIXED_EXT_ROW_ID || node?.id === QUICK_ADD_EXT_ROW_ID || isExtensionAction(node);
  }

  const ROW1_IDS = new Set([
    "back-button",
    "forward-button",
    "stop-reload-button",
    "reload-button",
    "stop-button",
    "fxa-toolbar-menu-button",
    "downloads-button",
    "bookmarks-menu-button",
    "history-panelmenu",
    "logins-button",
    "developer-button",
    "preferences-button",
    "sidebar-button",
    "PanelUI-button",
    "PanelUI-menu-button",
    "urlbar-container",
    "vertical-spacer",
    "nav-bar-overflow-button",
  ]);

  const HIDDEN_TOOLBAR_IDS = new Set([
    "profiler-button",
    "profiler-button-button",
    "ai-window-toggle",
    "ai-window-toggle-button",
    "smartwindow-ask-button",
    "smart-window-ask-button",
  ]);

  /**
   * The fourth visual row uses the original row3 XUL hbox. Moving toolbarbuttons into an
   * HTML div breaks hit-testing; XUL→XUL is fine. Pull extension widgets
   * into #uc-left-row3; collapse the empty CUI target.
   */
  function fillExtRow(row3) {
    if (!row3) return;

    // Clean nodes already captured by an earlier layout pass. Otherwise the
    // iconless AI Window toggle can retain a clickable wrapping-grid slot.
    for (const node of Array.from(row3.children)) {
      const id = node.id || "";
      if (
        HIDDEN_TOOLBAR_IDS.has(id) ||
        isAiJunk(node) ||
        !isExtRowAction(node)
      ) {
        setImp(node, {
          display: "none",
          visibility: "collapse",
          flex: "0 0 0",
          width: "0",
          "min-width": "0",
          "max-width": "0",
          height: "0",
          margin: "0",
          padding: "0",
          "pointer-events": "none",
        });
      }
    }

    const target = $("nav-bar-customization-target");
    const nav = $("nav-bar");

    // Collect candidates from CUI target + direct nav-bar children
    const candidates = [];
    const seen = new Set();
    const push = (node) => {
      if (!node || seen.has(node)) return;
      const id = node.id || "";
      if (HIDDEN_TOOLBAR_IDS.has(id)) {
        setImp(node, {
          display: "none",
          visibility: "collapse",
          flex: "0 0 0",
          width: "0",
          "min-width": "0",
          "max-width": "0",
          height: "0",
          margin: "0",
          padding: "0",
          "pointer-events": "none",
        });
        return;
      }
      if (id !== FIXED_EXT_ROW_ID && (ROW1_IDS.has(id) || SKIP_IDS.has(id))) return;
      if (id.startsWith("uc-")) return;
      if (id === "customizableui-special-spring1" || id === "customizableui-special-spring2")
        return;
      if (node.localName === "toolbarspring") return;
      if (isAiJunk(node)) {
        setImp(node, { display: "none" });
        return;
      }
      if (
        node.localName !== "toolbarbutton" &&
        node.localName !== "toolbaritem"
      ) {
        return;
      }
      // Row3 is an extension launcher grid, not a catch-all for Firefox's
      // dynamically added native toolbar controls.
      if (!isExtRowAction(node)) return;
      seen.add(node);
      candidates.push(node);
    };

    // 原生扩展入口先入队，后续再按 CUI 顺序收集扩展按钮。
    push(findWidgetNode(FIXED_EXT_ROW_ID));

    if (target) {
      for (const child of Array.from(target.children)) push(child);
    }
    if (nav) {
      for (const child of Array.from(nav.children)) {
        if (child === target) continue;
        if (child.id === "uc-left-host") continue;
        push(child);
      }
    }

    // 把入口和扩展按钮移入第四行。
    for (const node of candidates) {
      try {
        if (
          node.parentNode &&
          node.parentNode.localName === "toolbarpaletteitem"
        ) {
          const wrap = node.parentNode;
          row3.appendChild(node);
          try {
            wrap.remove();
          } catch (_) {}
        } else {
          move(row3, node);
        }
        lightGeom(node);
      } catch (e) {
        log("fillExtRow move", node?.id, e);
      }
    }

    // 即使 Firefox 重排了原生节点，也把扩展入口恢复到首位，新标签页快捷添加按钮紧跟其右。
    const fixedLauncher = findWidgetNode(FIXED_EXT_ROW_ID);
    if (fixedLauncher?.parentNode === row3 && row3.firstChild !== fixedLauncher) {
      row3.insertBefore(fixedLauncher, row3.firstChild);
    }
    try {
      win.__flarefoxNewTabQuickAdd?.syncPlacement?.();
    } catch (_) {}

    // Hide empty/leftover customization-target so it doesn't take a flex slot
    if (target) {
      // Leave springs/urlbar leftovers cleaned
      for (const child of Array.from(target.children)) {
        if (child.localName === "toolbarspring" || child.id === "vertical-spacer") {
          setImp(child, { display: "none", width: "0" });
        }
      }
      setImp(target, {
        display: "none",
        width: "0",
        height: "0",
        "min-height": "0",
        "max-height": "0",
        overflow: "hidden",
        order: "9",
      });
    }

    const list = Array.from(row3.children)
      .map((c) => c.id || c.localName)
      .join(", ");
    log("row3 widgets:", list);
    // One-shot summary so user can verify downloads is present
    if (!row3.__ucLogged) {
      row3.__ucLogged = true;
      logAlways("row3 widgets:", list || "(empty)");
    }
  }

  /** Clear inline park styles left by older LeftChrome versions */
  function clearUrlbarParkStyles(el) {
    if (!el?.style) return;
    for (const p of [
      "position",
      "top",
      "left",
      "right",
      "bottom",
      "width",
      "height",
      "max-width",
      "max-height",
      "min-width",
      "min-height",
      "margin",
      "padding",
      "overflow",
      "opacity",
      "pointer-events",
      "z-index",
      "transform",
      "visibility",
    ]) {
      try {
        el.style.removeProperty(p);
      } catch (_) {}
    }
  }

  /**
   * Firefox 152 makes moz-urlbar a manual popover. showPopover() promotes it
   * to the top layer, where percentage widths are viewport-relative even after
   * reparenting. Use Firefox's public blocker API to keep the real urlbar and
   * UrlbarView in row2 without ever entering that top layer.
   */
  function disableUrlbarBreakout(urlbar) {
    if (!urlbar || urlbar.__ucBreakoutBlocked) return;
    try {
      if (typeof urlbar.incrementBreakoutBlockerCount === "function") {
        urlbar.incrementBreakoutBlockerCount();
        urlbar.__ucBreakoutBlocked = true;
      } else {
        // Defensive fallback for older Firefox builds.
        urlbar.removeAttribute("breakout");
        urlbar.parentNode?.removeAttribute?.("breakout");
        try {
          urlbar.hidePopover?.();
        } catch (_) {}
      }
    } catch (e) {
      log("disableUrlbarBreakout", e);
    }
  }

  /**
   * Mount the REAL #urlbar-container into row2.
   * Gives native identity/cert UI, Places autocomplete, star, page actions.
   * Firefox's top-layer breakout is blocked; native results render in row2.
   */
  function mountNativeUrlbar(row2) {
    if (!row2) return false;
    const container = $("urlbar-container");
    const urlbar = $("urlbar");
    if (!container) return false;

    // Drop legacy fake bar if present
    const fake = $("uc-fake-url");
    if (fake) {
      try {
        fake.remove();
      } catch (_) {
        setImp(fake, { display: "none" });
      }
    }

    move(row2, container);
    clearUrlbarParkStyles(container);
    clearUrlbarParkStyles(urlbar);
    disableUrlbarBreakout(urlbar);
    try {
      container.removeAttribute("hidden");
      container.hidden = false;
    } catch (_) {}

    setImp(container, {
      position: "relative",
      top: "auto",
      left: "auto",
      flex: "1 1 auto",
      width: "100%",
      "max-width": "100%",
      "min-width": "0",
      height: "var(--uc-urlbar-height)",
      "min-height": "var(--uc-urlbar-height)",
      margin: "0",
      padding: "0",
      opacity: "1",
      visibility: "visible",
      "pointer-events": "auto",
      overflow: "visible",
      "z-index": "20",
    });

    if (urlbar) {
      // With breakout blocked, the native bar always belongs to row2.
      if (!urlbar.hasAttribute("open")) {
        clearUrlbarParkStyles(urlbar);
        setImp(urlbar, {
          position: "relative",
          top: "auto",
          left: "auto",
          width: "100%",
          "max-width": "100%",
          "min-width": "0",
          opacity: "1",
          visibility: "visible",
          "pointer-events": "auto",
          overflow: "visible",
        });
      }
    }

    return true;
  }

  function focusUrlbar() {
    try {
      if (win.gURLBar) {
        win.gURLBar.focus();
        try {
          win.gURLBar.select();
        } catch (_) {}
        return;
      }
    } catch (_) {}
    try {
      const input =
        $("urlbar-input") ||
        doc.querySelector("#urlbar-input, .urlbar-input-box > input");
      if (input) {
        input.focus();
        input.select?.();
      }
    } catch (_) {}
  }

  // Legacy no-ops so older bind sites don't throw if any remain
  function syncFakeFromTab() {}
  function parkNativeUrlbar() {
    /* v0.5: native bar is mounted, not parked */
  }

  /** 第三行起的按钮行（#uc-left-quick-actions-3 …），返回按顺序排列的行节点。 */
  function getExtraButtonRows() {
    return Array.from(doc.querySelectorAll("#uc-left-host > .uc-left-quick-row.uc-left-extra-row"));
  }

  /**
   * 确保第三行起正好有 count 个按钮行：缺的创建（插在第二行 / 上一行后面），
   * 多的把按钮移到隐藏区后删除。
   */
  function ensureExtraButtonRows(host, quickRow, hiddenActions, count) {
    const rows = getExtraButtonRows();
    for (const row of rows.slice(Math.max(0, count))) {
      for (const node of Array.from(row.children)) move(hiddenActions, node);
      row.remove();
    }
    const kept = rows.slice(0, Math.max(0, count));
    let prev = kept[kept.length - 1] || quickRow;
    for (let i = kept.length; i < count; i++) {
      const row = makeBox(`uc-left-quick-actions-${i + 3}`, true);
      row.classList.add("uc-left-quick-row", "uc-left-extra-row");
      host.insertBefore(row, prev.nextSibling);
      kept.push(row);
      prev = row;
    }
    return kept;
  }

  function ensureRows() {
    const nav = $("nav-bar");
    if (!nav) return false;

    // 1) Kill overflow FIRST so widgets return to customization-target.
    //    (Must happen before row1 moves; uninit restores native placements.)
    disableOverflowAndRestore();

    let host = $("uc-left-host");
    if (!host) {
      host = makeBox("uc-left-host", false);
      nav.insertBefore(host, nav.firstChild);
    }

    // All four visual rows are XUL boxes under host (row = hbox).
    let row1 = $("uc-left-row1");
    let quickRow = $("uc-left-quick-actions");
    let row2 = $("uc-left-row2");
    let row3 = $("uc-left-row3");
    let hiddenActions = $("uc-left-hidden-actions");
    if (!row1) {
      row1 = makeBox("uc-left-row1", true);
      host.appendChild(row1);
    }
    if (!quickRow) {
      quickRow = makeBox("uc-left-quick-actions", true);
      host.appendChild(quickRow);
    }
    quickRow.classList.add("uc-left-quick-row");
    if (!row2) {
      row2 = makeBox("uc-left-row2", true);
      host.appendChild(row2);
    }
    if (!row3) {
      row3 = makeBox("uc-left-row3", true);
      host.appendChild(row3);
    } else if (row3.parentNode !== host) {
      host.appendChild(row3);
    }
    // If an older HTML div row3 somehow exists, replace with XUL
    if (row3.namespaceURI === "http://www.w3.org/1999/xhtml") {
      const neu = makeBox("uc-left-row3", true);
      try {
        while (row3.firstChild) neu.appendChild(row3.firstChild);
        row3.replaceWith(neu);
      } catch (_) {
        try {
          row3.remove();
        } catch (_) {}
        host.appendChild(neu);
      }
      row3 = neu;
    }
    if (!hiddenActions) {
      hiddenActions = makeBox("uc-left-hidden-actions", false);
      host.appendChild(hiddenActions);
    }

    // 2) 窗口控制组固定在第一行最左，不进入用户配置。
    const lights = findLights(nav);
    if (lights) {
      try {
        row1.insertBefore(lights, row1.firstChild);
        resetToolbarGeom(lights);
      } catch (error) {
        log("place window controls", error);
      }
    }

    // 3) 其余原生按钮按多行配置自由排列。第三行起的按钮行按需创建 / 移除，紧跟在第二行后面。
    const rowList = toolbarRowList(readToolbarRows());
    const configuredIds = new Set(rowList.flat());
    const buttonRows = ensureExtraButtonRows(host, quickRow, hiddenActions, rowList.length - 2);
    buttonRows.unshift(row1, quickRow);
    ensureQuickActionsPlaced(
      [...configuredIds].filter((id) => !DEFAULT_ROW1_ACTION_IDS.includes(id))
    );
    for (const row of buttonRows) {
      for (const node of Array.from(row.children)) {
        if (node === lights) continue;
        if (!configuredIds.has(node.id || "")) move(hiddenActions, node);
      }
    }

    const placeConfiguredRow = (row, ids) => {
      for (const id of ids) {
        const node = findWidgetNode(id);
        if (!node) continue;
        try {
          // 追加同一父容器中的节点，同时应用跨行归属和行内顺序。
          row.appendChild(node);
          lightGeom(node);
        } catch (error) {
          log("order toolbar action", id, error);
        }
      }
    };
    rowList.forEach((ids, index) => placeConfiguredRow(buttonRows[index], ids));

    ensureSettingsMenu();

    // 4) Original row2: REAL native urlbar (identity + autocomplete + star)
    mountNativeUrlbar(row2);

    // 5) Original row3: extension widgets in XUL hbox (hit-test safe)
    fillExtRow(row3);

    // Hide any leftover overflow button after layout
    const overflowBtn = $("nav-bar-overflow-button");
    if (overflowBtn) {
      setImp(overflowBtn, {
        display: "none",
        visibility: "collapse",
        width: "0",
        order: "99",
      });
    }

    // Hide AI Ask / callouts under nav-bar
    try {
      for (const el of nav.querySelectorAll(
        "[id*='chatbot' i], [id*='genai' i], [id*='aichat' i], " +
          "[id*='ai-window' i], [id*='aiwindow' i], " +
          "[id*='smart-window' i], [id*='smartwindow' i], " +
          "toolbarbutton[label='Ask'], .browser-callout, .feature-callout, " +
          "#selection-shortcut-action-panel"
      )) {
        el.style?.setProperty("display", "none", "important");
      }
    } catch (_) {}

    measureChromeHeight();
    win.requestAnimationFrame(() => measureChromeHeight());
    return true;
  }

  function watchSidebar() {
    for (const id of ["sidebar-box"]) {
      const node = $(id);
      if (!node || node.__ucRO) continue;
      try {
        const ro = new win.ResizeObserver(() => {
          syncWidth();
          measureChromeHeight();
        });
        ro.observe(node);
        node.__ucRO = ro;
      } catch (_) {}
    }
  }

  /** 注册 Flarefox 原生特权树形侧栏视图到 SidebarController.sidebars。 */
  function registerNativeTabsSidebar() {
    const Tabs = loadFlarefoxModule(TABS_MODULE_URL);
    const controller = win.SidebarController;
    if (!Tabs || !controller?.sidebars) return false;
    const id = Tabs.SIDEBAR_COMMAND_ID;
    if (!controller.sidebars.has(id)) {
      controller.sidebars.set(id, {
        title: "flarefox-sidebar",
        label: "flarefox-sidebar",
        url: Tabs.SIDEBAR_URL,
        iconUrl: LOGO_URL,
        name: "flarefoxtabs",
      });
    }
    return true;
  }

  /**
   * 书签面板接管（原生树形侧栏开启时）：
   * - Ctrl+B / 菜单“书签侧栏”/ 书签菜单“在侧栏中显示”（toggle）→ 在 Flarefox 侧栏里切换 标签页 ↔ 书签；
   * - 其他打开原生书签侧栏的路径（show / showInitially / “在文件夹中显示”都经过 _show）→ 改为显示 Flarefox 侧栏的书签面板；
   * - 打开了别的侧栏（扩展、同步标签页…）时，再按一次它的开关 = 回到 Flarefox 侧栏，而不是把侧栏整个关掉。
   * Flarefox 隐藏了原生侧栏头部的切换菜单，没有这层接管就回不到标签页侧栏。
   */
  function bindBookmarksPanel(Tabs) {
    const SC = win.SidebarController;
    const Bm = loadFlarefoxModule(BOOKMARKS_MODULE_URL);
    if (!SC || !Bm || SC.__ucZfBookmarksWrapped) return;
    SC.__ucZfBookmarksWrapped = true;
    const BM_ID = Bm.NATIVE_BOOKMARKS_SIDEBAR_ID;
    const FLARE_ID = Tabs.SIDEBAR_COMMAND_ID;
    const active = () => {
      try {
        return Boolean(Tabs.readTabsSettings().nativeSidebar) && registerNativeTabsSidebar();
      } catch (_) {
        return false;
      }
    };

    // 已加进 Flarefox 侧栏顶栏的其他侧栏（历史、同步的标签页、扩展侧栏…）：在顶栏面板里打开
    const Panels = loadFlarefoxModule(PANELS_MODULE_URL);
    const embeddedKey = (commandID) => {
      if (!Panels || !commandID || commandID === FLARE_ID || commandID === BM_ID) return "";
      try {
        const key = Panels.keyForCommand(win, commandID);
        if (!key) return "";
        const shown = Panels.visibleTopPanels(Tabs.readTabsSettings().topPanels, [key]);
        return shown.includes(key) ? key : "";
      } catch (_) {
        return "";
      }
    };

    const origToggle = SC.toggle;
    SC.toggle = function (commandID, ...rest) {
      if (active() && !win.CustomizationHandler?.isCustomizing?.()) {
        const flareShown = this.isOpen && this.currentID === FLARE_ID;
        const key = embeddedKey(commandID);
        if (key) {
          if (flareShown && Bm.getPanel(win) === key) {
            Bm.setPanel(win, "tabs");
            return Promise.resolve();
          }
          Bm.setPanel(win, key);
          return flareShown ? Promise.resolve() : this.show(FLARE_ID);
        }
        if (commandID === BM_ID) {
          if (flareShown && Bm.getPanel(win) === "bookmarks") {
            Bm.setPanel(win, "tabs");
            return Promise.resolve();
          }
          Bm.setPanel(win, "bookmarks");
          return flareShown ? Promise.resolve() : this.show(FLARE_ID);
        }
        if (commandID && commandID !== FLARE_ID && this.isOpen && this.currentID === commandID) {
          return this.show(FLARE_ID);
        }
      }
      return origToggle.call(this, commandID, ...rest);
    };

    const origShowImpl = SC._show;
    SC._show = function (commandID, ...rest) {
      if (commandID === BM_ID && active()) {
        Bm.setPanel(win, "bookmarks");
        return origShowImpl.call(this, FLARE_ID, ...rest);
      }
      const key = active() ? embeddedKey(commandID) : "";
      if (key) {
        Bm.setPanel(win, key);
        return origShowImpl.call(this, FLARE_ID, ...rest);
      }
      return origShowImpl.call(this, commandID, ...rest);
    };
  }

  /* ---------- Flarefox 自己的按钮：其他侧栏 / 菜单栏 / 新建容器标签页 ----------
   * 按钮由 FlarefoxWidgets.sys.mjs 注册（进程级），点击时调用本窗口的 window.FlarefoxActions。
   */
  function bindFlarefoxWidgets() {
    const W = loadFlarefoxModule(WIDGETS_MODULE_URL);
    if (!W) return;
    win.FlarefoxActions = Object.freeze({
      sidebars: openSidebarsMenu,
      menubar: openClassicMenubar,
      containers: openContainerMenu,
    });
    W.ensureWidgets(win.CustomizableUI, IS_ZH);
  }

  /** 点开地址栏时完整显示长网址 + 参数表（FlarefoxUrlbarFull.sys.mjs，v0.7.26）。 */
  function bindUrlbarFullView() {
    try {
      loadFlarefoxModule(URLBAR_FULL_MODULE_URL)?.initUrlbarFull(win, { isZh: IS_ZH });
    } catch (e) {
      logAlways("urlbar full view", e);
    }
  }

  /** 鼠标手势（FlarefoxGestures.sys.mjs，v0.7.30）：在窗口捕获阶段监听网页区域的右键拖动。 */
  function bindGestures() {
    try {
      loadFlarefoxModule(GESTURES_MODULE_URL)?.initGestures(win, { isZh: IS_ZH });
    } catch (e) {
      logAlways("gestures", e);
    }
  }

  /** 固定标签页跨设备同步（FlarefoxPinSync.sys.mjs，v0.7.34）：监听本窗口的固定 / 取消固定 / 关闭 / 移动。 */
  function bindPinSync() {
    try {
      loadFlarefoxModule(PIN_SYNC_MODULE_URL)?.initPinSync(win);
    } catch (e) {
      logAlways("pin sync", e);
    }
  }

  /** 取得（必要时创建）挂在 #mainPopupSet 下的弹出菜单。 */
  function getActionPopup(id, onShowing) {
    let popup = $(id);
    if (!popup) {
      popup = doc.createXULElement("menupopup");
      popup.id = id;
      popup.addEventListener("popupshowing", (event) => {
        if (event.target === popup) onShowing(popup, event);
      });
      ($("mainPopupSet") || doc.documentElement).appendChild(popup);
    }
    return popup;
  }

  /** 其他侧栏：列出原生“查看 → 侧栏”菜单里的全部侧栏（含扩展侧栏），Flarefox 标签页排第一。 */
  function openSidebarsMenu(anchor) {
    getActionPopup("flarefox-sidebars-popup", fillSidebarsMenu).openPopup(anchor, "after_start");
  }

  function fillSidebarsMenu(popup) {
    popup.replaceChildren();
    const SC = win.SidebarController;
    if (!SC?.sidebars) return;
    const Tabs = loadFlarefoxModule(TABS_MODULE_URL);
    const Bm = loadFlarefoxModule(BOOKMARKS_MODULE_URL);
    const flareId = Tabs?.SIDEBAR_COMMAND_ID || "";
    const current = SC.isOpen ? SC.currentID : "";
    let flarePanel = "";
    try {
      flarePanel = current && current === flareId ? Bm?.getPanel?.(win) || "tabs" : "";
    } catch (_) {}

    const entries = [];
    for (const [id, def] of SC.sidebars) {
      const menu = def?.menuId ? $(def.menuId) : null;
      if (id === flareId) {
        entries.unshift({ id, label: "flarefox-sidebar", checked: flarePanel === "tabs" });
        continue;
      }
      // 只列原生菜单里可见的侧栏（隐藏的实验功能不列）
      if (!menu || menu.hidden) continue;
      const key = loadFlarefoxModule(PANELS_MODULE_URL)?.keyForCommand?.(win, id) || "";
      const checked =
        current === id ||
        (id === "viewBookmarksSidebar" && flarePanel === "bookmarks") ||
        (Boolean(key) && flarePanel === key);
      entries.push({ id, label: menu.getAttribute("label") || def.title || id, checked });
    }

    for (const entry of entries) {
      const item = doc.createXULElement("menuitem");
      item.setAttribute("type", "checkbox");
      item.setAttribute("label", entry.label);
      if (entry.checked) item.setAttribute("checked", "true");
      item.addEventListener("command", () => {
        try {
          if (entry.id === flareId) {
            Bm?.setPanel?.(win, "tabs");
            if (!(SC.isOpen && SC.currentID === flareId)) SC.show(flareId);
          } else {
            // 历史 / 书签会经过 Flarefox 的接管（历史页、书签面板），其余是原生侧栏
            SC.show(entry.id);
          }
        } catch (error) {
          logAlways("open sidebar failed", entry.id, error);
        }
      });
      if (entry.id === flareId && entries.length > 1) {
        popup.append(item, doc.createXULElement("menuseparator"));
      } else {
        popup.append(item);
      }
    }
  }

  /**
   * 经典菜单栏：让原生菜单栏临时浮在按钮下方并展开第一个菜单（保留左右键切换菜单、子菜单等原生行为），
   * 所有菜单关闭后再隐藏（样式见 userChrome.css 的 [uc-menubar-open]）。
   */
  function openClassicMenubar(anchor) {
    const bar = $("toolbar-menubar");
    const menubar = $("main-menubar");
    if (!bar || !menubar) return;
    const r = anchor.getBoundingClientRect();
    root.style.setProperty("--uc-menubar-x", `${Math.round(r.left)}px`);
    root.style.setProperty("--uc-menubar-y", `${Math.round(r.bottom + 2)}px`);
    root.setAttribute("uc-menubar-open", "true");
    if (!menubar.__ucMenubarBound) {
      menubar.__ucMenubarBound = true;
      const maybeHide = () =>
        win.setTimeout(() => {
          const anyOpen = Array.from(menubar.children).some((menu) => menu.open);
          if (!anyOpen) root.removeAttribute("uc-menubar-open");
        }, 150);
      menubar.addEventListener("popuphidden", maybeHide);
      menubar.addEventListener("DOMMenuBarInactive", maybeHide);
    }
    bar.getBoundingClientRect(); // 先让菜单栏完成布局，菜单才能定位在它下面
    const first = menubar.querySelector(":scope > menu:not([hidden])");
    if (first) first.open = true;
  }

  /** 新建容器标签页：直接用 Firefox 自己的容器菜单（与长按新建标签按钮相同）。 */
  function openContainerMenu(anchor) {
    getActionPopup("flarefox-container-popup", (popup, event) => {
      win.createUserContextMenu?.(event, { showDefaultTab: true, containerSource: "flarefox" });
    }).openPopup(anchor, "after_start");
  }

  /**
   * 启动时 Firefox 会异步恢复“上次保存的侧栏状态”（SessionStore.restoreSidebar / 备用状态 /
   * 从打开者窗口继承 → SidebarController.updateUIState → SidebarState.loadCurrentState）。
   * 上次存的是“侧栏关闭”（卸载期间原版 Firefox 运行过、全新 profile、启动几秒就退出……）时，
   * 恢复若晚于 boot 里的 ensurePreferredSidebar，就会 hide() 掉刚打开的 Flarefox 侧栏，
   * 只剩左上角面板。所以：每次 updateUIState 完成后、以及侧栏初始化完成后，再确认一次。
   */
  function guardSidebarRestore() {
    const SC = win.SidebarController;
    if (!SC || SC.__ucRestoreGuard) return;
    SC.__ucRestoreGuard = true;
    const recheck = () => {
      if (!win.closed) ensurePreferredSidebar(0);
    };
    if (typeof SC.updateUIState === "function") {
      const origUpdate = SC.updateUIState;
      SC.updateUIState = function (...args) {
        const result = origUpdate.apply(this, args);
        Promise.resolve(result).then(recheck, recheck);
        return result;
      };
    }
    // 守卫装上之前就已开始的恢复：初始化完成时、以及稍后各再确认一次
    Promise.resolve(SC.promiseInitialized).then(
      () => win.setTimeout(recheck, 0),
      () => {}
    );
    win.setTimeout(recheck, 2500);
  }

  /** 根据设置打开首选侧栏：优先原生特权树形侧栏，关闭时回退到 Sidebery。 */
  function ensurePreferredSidebar(attempt = 0) {
    const Tabs = loadFlarefoxModule(TABS_MODULE_URL);
    const useNative = Tabs ? Tabs.readTabsSettings().nativeSidebar : false;
    if (!useNative) {
      ensureSideberySidebar(attempt);
      return;
    }

    try {
      const controller = win.SidebarController;
      if (registerNativeTabsSidebar() && controller) {
        const id = Tabs.SIDEBAR_COMMAND_ID;
        // 避免 transparent="true" 导致 chrome:// 侧栏在滚动时出现 WebRender 残影
        try {
          controller.browser?.removeAttribute?.("transparent");
        } catch (_) {}
        // 打开中但页面被换成了 about:blank（Firefox hide() 的做法）也算没打开，重新 show
        const loaded = controller.browser?.getAttribute?.("src") === Tabs.SIDEBAR_URL;
        if (!controller.isOpen || controller.currentID !== id || !loaded) {
          Promise.resolve(controller.show(id))
            .then(() => {
              syncWidth();
              measureChromeHeight();
            })
            .catch((error) => log("open native tabs sidebar", error));
        } else {
          syncWidth();
        }
        return;
      }
    } catch (error) {
      log("register native tabs sidebar", error);
    }

    if (attempt < 40) {
      win.setTimeout(() => ensurePreferredSidebar(attempt + 1), 80);
    }
  }

  /**
   * A newly-created Firefox profile knows that Sidebery is installed, but it
   * does not necessarily select its sidebar action. Wait briefly for the
   * WebExtension to register, then open its native sidebar command once.
   */
  function ensureSideberySidebar(attempt = 0) {
    try {
      const controller = win.SidebarController;
      const extension = controller
        ?.getExtensions?.()
        ?.find((item) => item?.extensionId === SIDEBERY_ID);

      if (extension?.commandID) {
        if (!controller.isOpen || controller.currentID !== extension.commandID) {
          Promise.resolve(controller.show(extension.commandID))
            .then(() => {
              syncWidth();
              measureChromeHeight();
            })
            .catch((error) => log("open Sidebery", error));
        } else {
          syncWidth();
        }
        return;
      }
    } catch (error) {
      log("find Sidebery", error);
    }

    // Finite startup retry only: 40 × 250ms = at most 10 seconds.
    if (attempt < 39) {
      win.setTimeout(() => ensureSideberySidebar(attempt + 1), 250);
    }
  }

  function bindTabSync() {
    if (win.__ucTabSync) return;
    win.__ucTabSync = true;

    // Cmd+L / Ctrl+L → native urlbar (do not steal if already handled)
    win.addEventListener(
      "keydown",
      (e) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && !e.altKey && !e.shiftKey && (e.key === "l" || e.key === "L")) {
          // Ensure bar is mounted, then focus native
          const row2 = $("uc-left-row2");
          if (row2) mountNativeUrlbar(row2);
          // Let default run too if gURLBar handles it; still force focus after
          win.setTimeout(focusUrlbar, 0);
        }
      },
      true
    );

  }

  function layout(reason) {
    if (isFullscreenHidden()) return;
    try {
      syncWidth();
      ensureRows();
      updateSidebarMinWidth();
      win.requestAnimationFrame(updateSidebarMinWidth);
      measureChromeHeight();
      log("layout", reason, "w=", root.style.getPropertyValue("--uc-left-width"));
    } catch (e) {
      if (DEBUG) console.error("[LeftChrome] layout error", e);
    }
  }

  // ---------------------------------------------------------------------------
  // Flarefox 模块：自动休眠 + 历史记录页（about:flarefox-history）+ 原生树形侧栏
  // 模块是进程级单例（chrome://flarefox/content/modules/*.sys.mjs），每个窗口只负责接入。
  // ---------------------------------------------------------------------------
  const DISCARD_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxDiscard.sys.mjs";
  const HISTORY_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxHistory.sys.mjs";
  const TABS_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxTabs.sys.mjs";
  const SYNC_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxSync.sys.mjs";
  const BOOKMARKS_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxBookmarks.sys.mjs";
  const POWER_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxPower.sys.mjs";
  const WIDGETS_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxWidgets.sys.mjs";
  const PANELS_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxPanels.sys.mjs";
  const NEWTAB_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxNewTab.sys.mjs";
  const NEWTAB_QUICK_ADD_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxNewTabQuickAdd.sys.mjs";
  const URLBAR_FULL_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxUrlbarFull.sys.mjs";
  const GESTURES_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxGestures.sys.mjs";
  const PIN_SYNC_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxPinSync.sys.mjs";
  const UPDATER_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxUpdater.sys.mjs";
  const FAVICON_TONE_MODULE_URL = "chrome://flarefox/content/modules/FlarefoxFaviconTone.sys.mjs";
  const SIDEBERY_MARK_RULE = {
    selector: '.Tab[data-discarded="true"] .title::before',
    cssVar: "content",
  };

  function loadFlarefoxModule(url) {
    try {
      return ChromeUtils.importESModule(url);
    } catch (e) {
      logAlways("load module failed", url, e);
      return null;
    }
  }

  /** flarefox-tabs 的旧设置 -> Flarefox pref（只在 pref 不存在时迁移一次）。 */
  async function migrateFromFlarefoxTabs(Discard, History) {
    const prefs = ServicesApi?.prefs;
    if (!prefs) return;
    const needDiscard = !prefs.prefHasUserValue(Discard.DISCARD_PREF);
    const needHistory = !prefs.prefHasUserValue(History.HISTORY_PREF);
    if (!needDiscard && !needHistory) return;
    let s = null;
    try {
      const storage = await getSideberyStorage();
      s = (await storage.get(["settings"]))?.settings || null;
    } catch (_) {}
    if (needDiscard) {
      const d = { ...Discard.DISCARD_DEFAULTS };
      if (s && typeof s.zfDiscard === "boolean") {
        const map = {
          enabled: "zfDiscard",
          mode: "zfDiscardMode",
          delay: "zfDiscardDelay",
          delayUnit: "zfDiscardDelayUnit",
          minTabs: "zfDiscardMinTabs",
          maxPerRun: "zfDiscardMaxPerRun",
          skipAudible: "zfDiscardSkipAudible",
          skipPinned: "zfDiscardSkipPinned",
          skipForm: "zfDiscardSkipForm",
          skipNotif: "zfDiscardSkipNotif",
          skipOffline: "zfDiscardSkipOffline",
          onlyIdle: "zfDiscardOnlyIdle",
          idleTimeout: "zfDiscardIdleTimeout",
          hidden: "zfDiscardHidden",
          newBg: "zfDiscardNewBg",
          never: "zfDiscardNever",
          only: "zfDiscardOnly",
          immediate: "zfDiscardImmediate",
        };
        for (const [k, old] of Object.entries(map)) {
          if (typeof s[old] === typeof d[k]) d[k] = s[old];
        }
        if (typeof s.zfDiscardMark === "string" && s.zfDiscardMark) d.mark = s.zfDiscardMark;
      }
      d.showMark = false;
      Discard.saveDiscardSettings(d);
    }
    if (needHistory) {
      const h = { ...History.HISTORY_DEFAULTS };
      if (s) {
        if (typeof s.zfHistTakeSidebar === "boolean") h.takeSidebar = s.zfHistTakeSidebar;
        if (typeof s.zfHistTakeLibrary === "boolean") h.takeLibrary = s.zfHistTakeLibrary;
        if (typeof s.zfHistTakeToolbarBtn === "boolean") h.takeToolbarBtn = s.zfHistTakeToolbarBtn;
        if (typeof s.zfHistNavBtnPage === "boolean") h.sideberyBtn = s.zfHistNavBtnPage;
      }
      History.saveHistorySettings(h);
    }
    await syncSideberyForModules().catch(() => {});
  }

  /**
   * 把与 Sidebery 有关的两项写进 Sidebery 存储：
   * - settings.zfHistNavBtnPage：底部历史按钮改为请求 Flarefox 打开历史页（需 flarefox-tabs 支持）
   * - sidebarCSS：休眠标记（任何 Sidebery 版本都有 .Tab[data-discarded]）
   */
  async function syncSideberyForModules() {
    const Discard = loadFlarefoxModule(DISCARD_MODULE_URL);
    const History = loadFlarefoxModule(HISTORY_MODULE_URL);
    if (!Discard || !History) return;
    const d = Discard.readDiscardSettings();
    const h = History.readHistorySettings();
    const storage = await getSideberyStorage();
    const stored = await storage.get(["settings", "sidebarCSS"]);
    const settings =
      stored?.settings && typeof stored.settings === "object" ? stored.settings : {};
    const css = typeof stored?.sidebarCSS === "string" ? stored.sidebarCSS : "";
    const showMark = d.enabled && d.showMark && !!d.mark;
    const mark = String(d.mark).replace(/["\\;{}\r\n]/g, "");
    const nextCss = setSideberyCssRule(css, SIDEBERY_MARK_RULE, showMark, `"${mark} "`);
    const items = {};
    if (settings.zfHistNavBtnPage !== h.sideberyBtn) {
      items.settings = { ...settings, zfHistNavBtnPage: h.sideberyBtn };
    }
    if (nextCss !== css) items.sidebarCSS = nextCss;
    if (Object.keys(items).length) await storage.set(items);
  }

  /**
   * 开发用优雅退出钩子（默认关闭；开发 profile 的 user.js 设 flarefox.dev.quitHook=true）。
   * tools/restart-firefox.sh 在 profile 目录写入 flarefox-quit.request，
   * 浏览器检测到后走与“菜单 → 退出”相同的正常退出流程（完整保存会话，多窗口也不丢）。
   */
  function bindDevQuitHook() {
    let enabled = false;
    try {
      enabled = Services.prefs.getBoolPref("flarefox.dev.quitHook", false);
    } catch (_) {}
    if (!enabled) return;
    const reqPath = PathUtils.join(PathUtils.profileDir, "flarefox-quit.request");
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        if (!(await IOUtils.exists(reqPath))) return;
        // ignoreAbsent:false —— 多窗口同时轮询时只有一个窗口能删除成功并执行退出
        await IOUtils.remove(reqPath, { ignoreAbsent: false });
      } catch (_) {
        return;
      } finally {
        busy = false;
      }
      clearInterval(timer);
      logAlways("dev quit hook: graceful quit requested");
      try {
        if (typeof window.goQuitApplication === "function") window.goQuitApplication({});
        else Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
      } catch (e) {
        console.error("[Flarefox] dev quit hook failed", e);
      }
    }, 1000);
    window.addEventListener("unload", () => clearInterval(timer), { once: true });
  }

  /**
   * 开发用脚本执行钩子（默认关闭；开发 profile 的 user.js 设 flarefox.dev.evalHook=true）。
   * 用于 agent 在真实浏览器里做诊断（例如 tools/urlbar-probe.sh 统计地址栏图标）：
   *   1. 把脚本放到 <profile>/flarefox-dev-eval.js，脚本里定义 async function main(ctx)
   *   2. 写入 <profile>/flarefox-eval.request
   *   3. 最近活动的浏览器窗口加载并执行 main({ window, document })，返回值 JSON 化后写入
   *      <profile>/flarefox-eval.result.json（出错时写 { error, stack }）
   * 只读取 profile 目录内的固定文件名，pref 关闭时完全不轮询。
   */
  function bindDevEvalHook() {
    let enabled = false;
    try {
      enabled = Services.prefs.getBoolPref("flarefox.dev.evalHook", false);
    } catch (_) {}
    if (!enabled) return;
    const dir = PathUtils.profileDir;
    const reqPath = PathUtils.join(dir, "flarefox-eval.request");
    const scriptPath = PathUtils.join(dir, "flarefox-dev-eval.js");
    const resultPath = PathUtils.join(dir, "flarefox-eval.result.json");
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      if (Services.wm.getMostRecentWindow("navigator:browser") !== win) return;
      busy = true;
      try {
        if (!(await IOUtils.exists(reqPath))) return;
        try {
          await IOUtils.remove(reqPath, { ignoreAbsent: false });
        } catch (_) {
          return;
        }
        let out;
        try {
          // file:// 不能用 loadSubScript；读入文本后在以本窗口为原型的系统沙箱里执行
          const code = await IOUtils.readUTF8(scriptPath);
          const sb = Components.utils.Sandbox(win, {
            sandboxPrototype: win,
            wantXrays: false,
            sandboxName: "flarefox-dev-eval",
          });
          Components.utils.evalInSandbox(code, sb, "latest", "flarefox-dev-eval.js", 1);
          if (typeof sb.main !== "function") throw new Error("flarefox-dev-eval.js must define main()");
          const limit = new Promise((_, reject) =>
            setTimeout(() => reject(new Error("dev eval timed out after 120s")), 120000)
          );
          out = await Promise.race([sb.main({ window: win, document: doc }), limit]);
        } catch (e) {
          out = { error: String(e), stack: e?.stack || "" };
        }
        await IOUtils.writeUTF8(resultPath, JSON.stringify(out ?? null));
        logAlways("dev eval hook: result written");
      } catch (e) {
        console.error("[Flarefox] dev eval hook failed", e);
      } finally {
        busy = false;
      }
    }, 1000);
    window.addEventListener("unload", () => clearInterval(timer), { once: true });
  }

  function bindFlarefoxModules() {
    if (win.__ucFlarefoxModulesBound) return;
    win.__ucFlarefoxModulesBound = true;
    const Discard = loadFlarefoxModule(DISCARD_MODULE_URL);
    const History = loadFlarefoxModule(HISTORY_MODULE_URL);
    const Tabs = loadFlarefoxModule(TABS_MODULE_URL);

    // 新标签页 about:flarefox-newtab：注册页面；是否用于新窗口 / 新标签页由用户在 Firefox 设置里选（DECISIONS #22）
    try {
      loadFlarefoxModule(NEWTAB_MODULE_URL)?.init();
    } catch (e) {
      logAlways("newtab init failed", e);
    }

    // 扩展行新标签页快捷添加按钮（仅在启用且设为新标签页时显示）
    try {
      loadFlarefoxModule(NEWTAB_QUICK_ADD_MODULE_URL)?.attachWindow(win);
    } catch (e) {
      logAlways("newtab quick-add attach failed", e);
    }

    // 设置同步：写入 Firefox 同步“设置”引擎的控制 pref（默认开启，幂等）
    try {
      loadFlarefoxModule(SYNC_MODULE_URL)?.init();
    } catch (e) {
      logAlways("sync init failed", e);
    }

    // 自动检测更新与顶部横幅提醒
    try {
      const Upd = loadFlarefoxModule(UPDATER_MODULE_URL);
      Upd?.init();
      Upd?.attachWindow(win);
    } catch (e) {
      logAlways("updater init failed", e);
    }

    // 主窗口书签工具栏 / 书签与历史菜单 / 地址栏下拉：深色背景下自动反色近黑网站图标
    try {
      loadFlarefoxModule(FAVICON_TONE_MODULE_URL)?.attachWindow(win);
    } catch (e) {
      logAlways("favicon-tone attach failed", e);
    }

    if (Tabs) {
      try {
        Tabs.attachWindow(win);
        registerNativeTabsSidebar();
        bindBookmarksPanel(Tabs);
        const unsubTabs = Tabs.onSettingsChanged(() => {
          ensurePreferredSidebar(0);
        });
        win.addEventListener("unload", () => unsubTabs(), { once: true });
      } catch (e) {
        logAlways("tabs attach failed", e);
      }
    }

    if (Discard) {
      try {
        Discard.attachWindow(win);
      } catch (e) {
        logAlways("discard attach failed", e);
      }
    }
    if (!History) return;

    // about:flarefox-history（进程内只注册一次）；启动时恢复失败的历史页重新加载
    try {
      if (History.registerAboutPage()) {
        const e = ServicesApi.wm.getEnumerator("navigator:browser");
        while (e.hasMoreElements()) {
          const w = e.getNext();
          for (const tab of w.gBrowser?.tabs || []) {
            const b = tab.linkedBrowser;
            if (
              b?.currentURI?.spec?.startsWith(History.HISTORY_URL) &&
              b.documentURI?.spec?.startsWith("about:neterror")
            ) {
              b.reload();
            }
          }
        }
      }
    } catch (e) {
      logAlways("register about page failed", e);
    }

    if (Discard) migrateFromFlarefoxTabs(Discard, History);

    const settings = () => History.readHistorySettings();
    const open = () => {
      try {
        History.openHistoryPage(win);
        return true;
      } catch (e) {
        logAlways("open history page failed", e);
        return false;
      }
    };

    // 1) 历史侧栏：Ctrl+H、侧栏切换菜单、新版侧栏按钮最终都走 SidebarController.show；
    //    启动恢复用 showInitially，不受影响。
    const SC = win.SidebarController;
    if (SC && typeof SC.show === "function" && !SC.__ucZfHistoryWrapped) {
      const origShow = SC.show;
      SC.show = function (commandID, ...rest) {
        if (commandID === "viewHistorySidebar" && settings().takeSidebar && open()) {
          return Promise.resolve(false);
        }
        return origShow.call(this, commandID, ...rest);
      };
      SC.__ucZfHistoryWrapped = true;
    }

    // 2) "显示所有历史"（Ctrl+Shift+H、菜单栏、汉堡菜单"管理历史"）
    // 3) 工具栏历史按钮（history-panelmenu；CustomizableUI 在按钮自身监听 command）
    const onCommand = (e) => {
      const s = settings();
      const id = e.target?.id;
      let take = false;
      if (id === "Browser:ShowAllHistory") take = s.takeLibrary;
      else if (e.target?.closest?.("#history-panelmenu")) take = s.takeToolbarBtn;
      if (!take) return;
      e.stopPropagation();
      e.preventDefault();
      open();
    };
    win.addEventListener("command", onCommand, true);

    const PCH = win.PlacesCommandHook;
    if (PCH && typeof PCH.showPlacesOrganizer === "function" && !PCH.__ucZfHistoryWrapped) {
      const origOrganizer = PCH.showPlacesOrganizer;
      PCH.showPlacesOrganizer = function (item, ...rest) {
        if (item === "History" && settings().takeLibrary && open()) return;
        return origOrganizer.call(this, item, ...rest);
      };
      PCH.__ucZfHistoryWrapped = true;
    }

    // 4) Sidebery 底部历史按钮：flarefox-tabs 写入 storage.local.zfOpenHistoryReq = { winId, t }
    const myWinId = win.docShell?.outerWindowID;
    const onStorageChanged = (changes) => {
      const req = changes?.zfOpenHistoryReq?.newValue;
      if (!req || !settings().sideberyBtn) return;
      // 扩展的 windowId 通常就是 outerWindowID；对不上时交给最近使用的窗口
      let target = req.winId === myWinId;
      if (!target) {
        let exists = false;
        const e = ServicesApi.wm.getEnumerator("navigator:browser");
        while (e.hasMoreElements()) {
          if (e.getNext().docShell?.outerWindowID === req.winId) exists = true;
        }
        target = !exists && ServicesApi.wm.getMostRecentWindow("navigator:browser") === win;
      }
      if (target) open();
    };
    const storageModules = [];
    for (const [url, name] of [
      ["resource://gre/modules/ExtensionStorageIDB.sys.mjs", "ExtensionStorageIDB"],
      ["resource://gre/modules/ExtensionStorage.sys.mjs", "ExtensionStorage"],
    ]) {
      try {
        const mod = ChromeUtils.importESModule(url)[name];
        mod?.addOnChangedListener?.(SIDEBERY_ID, onStorageChanged);
        storageModules.push(mod);
      } catch (_) {}
    }

    win.addEventListener(
      "unload",
      () => {
        win.removeEventListener("command", onCommand, true);
        for (const mod of storageModules) {
          try {
            mod.removeOnChangedListener?.(SIDEBERY_ID, onStorageChanged);
          } catch (_) {}
        }
      },
      { once: true }
    );
  }

  /**
   * Flarefox 已关闭（flarefox.disabled）：不改动任何界面，只在工具栏右键菜单放一个“开启 Flarefox”。
   * userChrome.css 由 @media not -moz-pref("flarefox.disabled") 自行失效。
   */
  function initDisabled(Power) {
    if (root.getAttribute("uc-left-chrome") === "off") return;
    root.setAttribute("uc-left-chrome", "off");
    Power.syncRuntimePrefs();
    // 新标签页页面不会注册：新窗口若选了它，交还 Firefox 默认主页（新标签页的接管本来就只在内存里）
    loadFlarefoxModule(NEWTAB_MODULE_URL)?.onFlarefoxDisabled();
    const menu = $("toolbar-context-menu");
    if (menu && !$("uc-flarefox-power-menuitem")) {
      const separator = doc.createXULElement("menuseparator");
      separator.id = "uc-flarefox-power-separator";
      const item = doc.createXULElement("menuitem");
      item.id = "uc-flarefox-power-menuitem";
      item.className = "menuitem-iconic";
      item.setAttribute("label", TEXT.powerOn);
      item.setAttribute("image", LOGO_URL);
      item.addEventListener("command", () => {
        Power.setDisabled(false);
        Power.restart();
      });
      const anchor = $("toolbar-context-customize");
      menu.insertBefore(separator, anchor || null);
      menu.insertBefore(item, anchor || null);
    }
    bindDevQuitHook();
    logAlways("disabled (flarefox.disabled = true)");
  }

  function init() {
    if (!isBrowser()) return;
    if (root.getAttribute("uc-left-chrome") === "ready") return;

    const Power = loadFlarefoxModule(POWER_MODULE_URL);
    Power?.init();
    if (Power?.isDisabled()) {
      initDisabled(Power);
      return;
    }

    root.setAttribute("uc-left-chrome", "init");
    setWidth(CFG.defaultWidth);
    registerSettingsPageApi();
    registerSettingsPageBridge();

    const boot = () => {
      migrateLegacyPrefs();
      Power?.syncRuntimePrefs();
      captureCurrentFirefoxThemeColors();
      bindFlarefoxWidgets();
      applyFlarefoxAppearance();
      layout("boot");
      bindUrlbarFullView();
      bindGestures();
      bindPinSync();
      watchSidebar();
      bindTabSync();
      bindFlarefoxModules();
      bindDevQuitHook();
      bindDevEvalHook();
      guardSidebarRestore();
      ensurePreferredSidebar();
      bindThemeSync();
      root.setAttribute("uc-left-chrome", "ready");
      logAlways("ready v0.7.16 (child / top-level new tab buttons)");
    };

    if ($("nav-bar")) boot();
    else {
      const mo = new win.MutationObserver(() => {
        if ($("nav-bar")) {
          mo.disconnect();
          boot();
        }
      });
      mo.observe(doc.documentElement, { childList: true, subtree: true });
      win.setTimeout(() => {
        mo.disconnect();
        if (root.getAttribute("uc-left-chrome") !== "ready") boot();
      }, 4000);
    }

    [700, 2000, 4000].forEach((ms) => {
      win.setTimeout(() => {
        layout("t+" + ms);
        watchSidebar();
      }, ms);
    });

    win.addEventListener("resize", () => {
      if (!isFullscreenHidden()) measureChromeHeight();
    });

    const onFullscreenChange = () => {
      win.setTimeout(() => {
        if (!isFullscreenHidden()) {
          layout("fullscreenchange");
        }
      }, 60);
    };
    win.addEventListener("fullscreenchange", onFullscreenChange);
    doc.addEventListener("fullscreenchange", onFullscreenChange);

    try {
      if (win.CustomizableUI?.addListener) {
        win.CustomizableUI.addListener({
          onCustomizeEnd() {
            win.setTimeout(() => layout("customizeEnd"), 150);
          },
          onWidgetAfterDOMChange(aNode, aNextNode, aContainer, aWasRemoval) {
            // AI/Smart Window controls can arrive after boot. Run cleanup
            // instead of ignoring them, or their iconless grid slot survives.
            if (!$("uc-left-host")) return;
            const id = aNode?.id || "";
            if (/chatbot|genai|aichat|ai[-_]?window|smart[-_]?window|callout|smart-assist/i.test(id)) {
              win.setTimeout(() => layout("nativeAiWidgetChange"), 0);
              return;
            }
            win.setTimeout(() => layout("widgetChange"), 300);
          },
        });
      }
    } catch (_) {}
  }

  if (doc.readyState === "complete") win.setTimeout(init, 0);
  else win.addEventListener("load", () => win.setTimeout(init, 0), { once: true });
})();
