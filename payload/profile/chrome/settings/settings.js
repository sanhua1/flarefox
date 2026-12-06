"use strict";

const DEFAULT_QUICK_ACTION_IDS = [
  "unified-extensions-button",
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
const DEFAULT_APPEARANCE = {
  bg: "",
  fg: "",
  fieldBg: "",
  accent: "",
  popupBg: "",
  hoverBg: "",
  activeFg: "",
  fieldFg: "",
  tabBg: "",
  tooltipDelayMs: 500,
};
const CORE_COLOR_SLOTS = ["bg", "fg", "fieldBg", "accent", "popupBg"];
const ADVANCED_COLOR_SLOTS = ["hoverBg", "activeFg", "fieldFg", "tabBg"];

const INITIAL_PAGE_DATA = readPageData();
const IS_ZH =
  typeof INITIAL_PAGE_DATA?.state?.isZh === "boolean"
    ? INITIAL_PAGE_DATA.state.isZh
    : String(navigator.language || "en").toLowerCase().startsWith("zh");
const TEXT = IS_ZH
  ? {
      title: "Flarefox 设置",
      power: {
        on: "Flarefox 已开启",
        offPending: "下次启动时关闭",
        confirm:
          "关闭后 Firefox 恢复原样：左上角布局、树形标签侧栏、自动休眠、历史记录接管都会停用（设置会保留）。\n需要重启 Firefox 才能生效。之后在工具栏空白处点右键，选“开启 Flarefox”即可重新打开。",
        pending: "Flarefox 将在下次启动 Firefox 时关闭。",
        offNow: "立即重启并关闭",
        offLater: "下次启动时关闭",
        cancel: "取消",
        restartNow: "立即重启",
        undo: "撤销，保持开启",
      },
      subtitle: "配置外观（按钮布局、配色、侧栏布局）、树形侧栏、标签休眠、历史记录和新标签页。",
      appearance: "外观",
      studioTitle: "实时预览",
      studioResetDemo: "重置演示",
      studioResetDemoTip: "撤销在预览里做的点击、折叠、关闭等操作",
      studioHint:
        "与真实左上角和侧栏一模一样：拖动按钮可调整位置，拖动右边的分隔条可调宽度；预览里的标签可以点击、折叠、静音、关闭、搜索（Ctrl+点击多选）。点击“应用”后生效。",
      widthChipTip: "侧栏宽度",
      buttonsHeading: "按钮布局",
      widthLabel: "侧栏宽度",
      widthHelp: "也可以直接拖动预览右边的分隔条。点击“应用”后，所有窗口的侧栏都改为这个宽度。",
      lookHeading: "侧栏元素",
      urlSample: "github.com/sanhua1/flarefox",
      tabsTab: "侧栏标签",
      discardTab: "标签休眠",
      historyTab: "历史记录",
      newtabTab: "新标签页",
      gesturesTab: "手势",
      syncTab: "同步",
      updateTab: "更新",
      syncState: {
        ok: "已登录 Firefox 账号，设置同步正常。",
        disabled: "Flarefox 设置同步已关闭。",
        "signed-out": "尚未登录 Firefox 账号：点击“立即同步”登录后即可同步。",
        unverified: "Firefox 账号尚未验证邮箱。",
        "login-failed": "Firefox 账号需要重新登录。",
        "sync-off": "已登录 Firefox 账号，但未开启同步。",
        "prefs-off": "Firefox 同步未勾选“设置”项：请在 Firefox 同步设置里勾选“设置”。",
      },
      lastSync: "上次同步：",
      moduleUnavailable: "无法加载 Flarefox 模块，请确认 chrome/settings/modules 已安装并重启 Firefox。",
      row1: "第一行",
      row2: "第二行",
      available: "可添加",
      availableHint: "把按钮拖到左侧预览的任意按钮行即可添加；从预览拖回这里即可隐藏。红绿灯固定。行数不够可以在下方增加。",
      dragSort: "拖拽排序",
      canAdd: "可添加",
      moveUp: "上移",
      moveDown: "下移",
      moveOtherRow: "移到另一行",
      hide: "隐藏",
      emptyRow1: "第一行当前只有窗口控制组。",
      emptyRow2: "第二行当前为空。",
      emptyRowN: "这一行是空的，把按钮拖到这里。",
      tooltipDelayLabel: "提示文字延迟",
      tooltipDelayHelp: "鼠标停在按钮上多久后显示提示文字（Firefox 默认 500 毫秒）。对整个浏览器的提示文字都生效，包括网页上的。",
      rowCountLabel: "按钮行数",
      rowCountHelp: "地址栏上方的按钮行（含第一行）。减少行数时，最后一行的按钮回到“可添加”。",
      emptyAvailable: "没有其他可添加的原生单按钮。",
      reset: "恢复默认",
      apply: "应用",
      saved: "设置已应用。",
      saveFailed: "保存失败：",
      appearanceHeading: "全局配色",
      appearanceHint: "开关关闭时默认读取当前 Firefox 主题色（主题未指定时自动推算）；打开任意开关即可独立覆盖颜色与不透明度，互不影响。",
      advancedColors: "更多细调颜色",
      opacity: "不透明度",
      colorSlots: {
        bg: { label: "主背景", help: "左上角控件区、侧栏底色、内置页面画布" },
        fg: { label: "主文字", help: "标签文字、工具栏图标与页面正文" },
        fieldBg: { label: "输入框背景", help: "地址栏、侧栏搜索框、历史页搜索框" },
        accent: { label: "强调色", help: "激活标签背景、按钮与焦点高亮" },
        popupBg: { label: "菜单与面板背景", help: "右键菜单、下拉面板、悬停提示框" },
        hoverBg: { label: "悬停背景", help: "鼠标滑过标签、按钮与菜单项（默认由强调色推算）" },
        activeFg: { label: "激活项文字", help: "激活标签与强调按钮文字（默认按亮度自动选黑/白）" },
        fieldFg: { label: "输入框文字", help: "地址栏与搜索框文字（默认跟主题或按对比度自动选择）" },
        tabBg: { label: "普通标签背景", help: "未激活标签的独立卡片底色（默认透明）" },
      },
      on: "已自设",
      off: "跟随主题",
      appearanceUnavailable: "无法读取外观配置。",
      layoutHeading: "侧栏标签布局",
      colorsHeading: "配色",
      stateUnavailable: "无法读取 Flarefox 配置。请关闭此标签页并重新打开。",
    }
  : {
      title: "Flarefox Settings",
      power: {
        on: "Flarefox is on",
        offPending: "Turns off at next start",
        confirm:
          "When off, Firefox looks and works as stock: the upper-left layout, tree-tabs sidebar, auto-discard and history takeover all stop (your settings are kept).\nIt takes effect after restarting Firefox. To turn it back on, right-click an empty toolbar area and choose “Turn Flarefox on”.",
        pending: "Flarefox will turn off the next time Firefox starts.",
        offNow: "Restart now and turn off",
        offLater: "Turn off at next start",
        cancel: "Cancel",
        restartNow: "Restart now",
        undo: "Undo, keep it on",
      },
      subtitle: "Configure the appearance (buttons, colors, sidebar layout), tree tabs sidebar, tab unloading, history and the new tab page.",
      appearance: "Appearance",
      studioTitle: "Live preview",
      studioResetDemo: "Reset demo",
      studioResetDemoTip: "Undo clicks, folds, closes etc. made inside the preview",
      studioHint:
        "Identical to the real upper-left chrome and sidebar: drag buttons to rearrange them and drag the splitter on the right to resize. Tabs in the preview can be clicked, folded, muted, closed and searched (Ctrl+click to multi-select). Click Apply to use it.",
      widthChipTip: "Sidebar width",
      buttonsHeading: "Button layout",
      widthLabel: "Sidebar width",
      widthHelp: "You can also drag the splitter on the right of the preview. Apply sets this width for the sidebar in every window.",
      lookHeading: "Sidebar elements",
      urlSample: "github.com/sanhua1/flarefox",
      tabsTab: "Sidebar Tabs",
      discardTab: "Tab Unloading",
      historyTab: "History",
      newtabTab: "New tab",
      gesturesTab: "Gestures",
      syncTab: "Sync",
      updateTab: "Updates",
      syncState: {
        ok: "Signed in to your Firefox Account; settings sync is working.",
        disabled: "Flarefox settings sync is turned off.",
        "signed-out": "Not signed in to a Firefox Account: click “Sync now” to sign in.",
        unverified: "Your Firefox Account email is not verified yet.",
        "login-failed": "Your Firefox Account needs to sign in again.",
        "sync-off": "Signed in, but Firefox Sync is turned off.",
        "prefs-off": "Firefox Sync does not include “Settings”: enable it in Firefox Sync settings.",
      },
      lastSync: "Last synced: ",
      moduleUnavailable: "Flarefox modules are unavailable. Make sure chrome/settings/modules is installed and restart Firefox.",
      row1: "First row",
      row2: "Second row",
      available: "Available",
      availableHint: "Drag a button onto any button row of the preview to add it; drag it back here to hide it. Window controls stay fixed. Add more rows below if needed.",
      dragSort: "Drag to reorder",
      canAdd: "Available to add",
      moveUp: "Move up",
      moveDown: "Move down",
      moveOtherRow: "Move to other row",
      hide: "Hide",
      emptyRow1: "Only the window controls are in the first row.",
      emptyRow2: "The second row is empty.",
      emptyRowN: "This row is empty. Drag buttons here.",
      tooltipDelayLabel: "Tooltip delay",
      tooltipDelayHelp: "How long the pointer must rest on a button before its tooltip appears (Firefox default: 500 ms). Applies to all tooltips in the browser, including web pages.",
      rowCountLabel: "Button rows",
      rowCountHelp: "Button rows above the address bar (including the first row). Removing a row returns its buttons to Available.",
      emptyAvailable: "No other native single-button widgets are available.",
      reset: "Restore defaults",
      apply: "Apply",
      saved: "Settings applied.",
      saveFailed: "Save failed: ",
      appearanceHeading: "Global Colors",
      appearanceHint: "Toggled off uses your active Firefox theme as the default source (with derived fallbacks); toggle on any slot to override color and opacity independently.",
      advancedColors: "More color overrides",
      opacity: "Opacity",
      colorSlots: {
        bg: { label: "Base background", help: "Upper-left toolbar, sidebar backdrop and built-in pages" },
        fg: { label: "Base text", help: "Tab titles, toolbar icons and page text" },
        fieldBg: { label: "Input background", help: "Address bar, sidebar search and history search" },
        accent: { label: "Accent", help: "Active tab, primary buttons and focus highlights" },
        popupBg: { label: "Menus & panels", help: "Context menus, popups and tooltips" },
        hoverBg: { label: "Hover background", help: "Hovered tabs, buttons and menu items (derived from accent by default)" },
        activeFg: { label: "Active text", help: "Active tab and accent button text (auto contrast by default)" },
        fieldFg: { label: "Input text", help: "Address bar and search text (follows theme or auto contrast)" },
        tabBg: { label: "Inactive tab background", help: "Card fill for inactive tabs (transparent by default)" },
      },
      on: "Custom",
      off: "From theme",
      appearanceUnavailable: "Unable to read appearance settings.",
      layoutHeading: "Sidebar tab layout",
      colorsHeading: "Colors",
      stateUnavailable: "Unable to read Flarefox settings. Close this tab and open it again.",
    };

let candidates = [];
/** 按钮行草稿：[第一行, 第二行, 第三行…]，至少 2 行，最多 MAX_BUTTON_ROWS 行。 */
let rowsIds = [[], []];
const MAX_BUTTON_ROWS = 6;
/** 组合控件占用的按钮槽位数（与 LeftChrome ACTION_SLOT_COUNT 一致）。 */
const ACTION_SLOT_COUNT = { "zoom-controls": 3, "edit-controls": 3 };
let appearance = null;
let appearanceDefaults = null;
let appearanceTheme = null;
let appearanceThemeDefaults = null;
/** 本会话中暂存的色槽自设值：关闭开关后再重新打开时恢复刚才编过的颜色。 */
let colorDraftCache = {};
let appearanceError = "";
let activeTab = "appearance";
let discard = null, discardDefaults = null;
let history = null, historyDefaults = null;
let newtab = null, newtabDefaults = null;
let gestures = null, gesturesDefaults = null;
let sync = null, syncDefaults = null, syncStatus = null;
let update = null, updateDefaults = null, updateStatus = null;
let tabs = null, tabsDefaults = null;
const MODULE_FORMS = buildModuleForms(IS_ZH);
const TABS = ["appearance", "tabs", "discard", "history", "newtab", "gestures", "sync", "update"];
let preview = null;
let dragState = null;
/** 侧栏宽度草稿（null = 未改动，应用时不触碰真实宽度）。 */
let sidebarWidth = 0;
let sidebarWidthDirty = false;
/** 预览 iframe（sidebar/preview.html）暴露的接口。 */
let previewApi = null;

/** 解析浏览器外壳写入地址片段的配置数据。 */
function readPageData() {
  const prefix = "#data=";
  if (!window.location.hash.startsWith(prefix)) return null;
  try {
    return JSON.parse(decodeURIComponent(window.location.hash.slice(prefix.length)));
  } catch (_) {
    return null;
  }
}

/** 创建统一样式的按钮。 */
function makeButton(label, action, title = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (action) button.dataset.action = action;
  if (title) button.title = title;
  return button;
}

/** 标记草稿已变化，并清除上次保存状态。 */
function markDirty() {
  const status = document.querySelector("#save-status");
  status.textContent = "";
  status.classList.remove("error");
  document.querySelector("#apply-button").disabled = false;
}

/** 放置区名称 "row:N" → 行序号；不是按钮行返回 -1。 */
function rowIndexOfZone(zoneName) {
  const m = /^row:(\d+)$/.exec(zoneName || "");
  const index = m ? Number(m[1]) : -1;
  return index >= 0 && index < rowsIds.length ? index : -1;
}

/** 从所有按钮行里移除某个按钮。 */
function removeActionFromRows(id) {
  rowsIds = rowsIds.map((row) => row.filter((item) => item !== id));
}

/** 增减按钮行：减少时最后一行的按钮回到“可添加”。 */
function setRowCount(count) {
  const n = Math.max(2, Math.min(MAX_BUTTON_ROWS, count));
  if (n === rowsIds.length) return;
  rowsIds =
    n > rowsIds.length
      ? [...rowsIds, ...Array.from({ length: n - rowsIds.length }, () => [])]
      : rowsIds.slice(0, n);
  markDirty();
  renderQuickActions();
  renderMockChrome();
}

/** 把按钮移动到指定行和插入位置，同时保证各行不重复。 */
function moveActionToRow(id, rowIndex, index = null) {
  if (!id || rowIndex < 0 || rowIndex >= rowsIds.length) return;
  removeActionFromRows(id);
  const target = rowsIds[rowIndex];
  const insertAt =
    index === null
      ? target.length
      : Math.max(0, Math.min(index, target.length));
  target.splice(insertAt, 0, id);
  markDirty();
  renderQuickActions();
}

/** 组合控件在仿真栏里按真实样子分段绘制（每段一个图标或文字）。 */
function createComboAction(item) {
  const action = document.createElement("button");
  action.type = "button";
  action.className = "toolbar-action is-combo";
  action.dataset.widgetId = item.id;
  action.title = item.label;
  action.setAttribute("aria-label", item.label);
  for (const part of item.parts) {
    const span = document.createElement("span");
    span.className = "combo-part";
    if (part.icon) {
      const icon = document.createElement("img");
      icon.src = part.icon;
      icon.alt = "";
      span.append(icon);
    } else {
      span.classList.add("is-text");
      span.textContent = part.text || "";
    }
    action.append(span);
  }
  return action;
}

/** 创建仿真栏或按钮托盘中的原生按钮。 */
function createToolbarAction(item, { inMock = false } = {}) {
  if (inMock && Array.isArray(item.parts) && item.parts.length) return createComboAction(item);
  const action = document.createElement("button");
  action.type = "button";
  action.className = "toolbar-action";
  action.dataset.widgetId = item.id;
  action.title = item.label;
  action.setAttribute("aria-label", item.label);

  if (item.icon) {
    const icon = document.createElement("img");
    icon.src = item.icon;
    icon.alt = "";
    icon.addEventListener(
      "error",
      () => {
        const fallback = document.createElement("span");
        fallback.className = "toolbar-action-fallback";
        fallback.textContent = "·";
        icon.replaceWith(fallback);
      },
      { once: true }
    );
    action.append(icon);
  } else {
    const fallback = document.createElement("span");
    fallback.className = "toolbar-action-fallback";
    fallback.textContent = "·";
    action.append(fallback);
  }

  const label = document.createElement("span");
  label.className = "toolbar-action-label";
  label.textContent = item.label;
  action.append(label);
  return action;
}

/** 绘制 Flarefox 仿真按钮行（第一行 + 动态行）和可添加按钮托盘。 */
function renderQuickActions() {
  const row1List = document.querySelector("#row1-actions");
  const extraBox = document.querySelector("#mock-button-rows");
  const availableList = document.querySelector("#available-actions");
  const previewNode = document.querySelector("#toolbar-preview");
  row1List.replaceChildren();
  availableList.replaceChildren();
  // 第二行起：每行一个放置区（对应真实的 #uc-left-quick-actions、-3、-4 …）
  const lists = [row1List];
  extraBox.replaceChildren();
  for (let i = 1; i < rowsIds.length; i++) {
    const row = document.createElement("div");
    row.className = "mock-row mock-row-quick";
    row.dataset.dropZone = `row:${i}`;
    const list = document.createElement("div");
    list.className = "toolbar-action-list";
    row.append(list);
    extraBox.append(row);
    lists.push(list);
  }
  const countValue = document.querySelector("#row-count-value");
  if (countValue) countValue.textContent = String(rowsIds.length);
  const minus = document.querySelector("#row-count-minus");
  const plus = document.querySelector("#row-count-plus");
  if (minus) minus.disabled = rowsIds.length <= 2;
  if (plus) plus.disabled = rowsIds.length >= MAX_BUTTON_ROWS;

  if (previewNode && preview) {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--preview-background", preview.background || "#1a1a1a");
    rootStyle.setProperty("--preview-foreground", preview.foreground || "#f9f9fa");
  }

  const candidateMap = new Map(candidates.map((item) => [item.id, item]));
  const renderRow = (list, ids, emptyText) => {
    ids.forEach((id) => {
      list.append(createToolbarAction(candidateMap.get(id) || { id, label: id }, { inMock: true }));
    });
    if (!ids.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = emptyText;
      list.append(empty);
    }
  };
  rowsIds.forEach((ids, i) =>
    renderRow(lists[i], ids, i === 0 ? TEXT.emptyRow1 : i === 1 ? TEXT.emptyRow2 : TEXT.emptyRowN)
  );
  clampSidebarWidth();

  const enabledIds = new Set(rowsIds.flat());
  const available = candidates
    .filter((item) => !enabledIds.has(item.id))
    .sort((a, b) => a.label.localeCompare(b.label, IS_ZH ? "zh-CN" : "en"));
  available.forEach((item) => availableList.append(createToolbarAction(item)));
  if (!available.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = TEXT.emptyAvailable;
    availableList.append(empty);
  }
}

/** 返回放置区域中真正承载按钮的弹性容器。 */
function getDropContainer(zone) {
  if (!zone) return null;
  if (rowIndexOfZone(zone.dataset.dropZone) >= 0) {
    return zone.querySelector(":scope > .toolbar-action-list");
  }
  switch (zone.dataset.dropZone) {
    case "available":
      return document.querySelector("#available-actions");
    default:
      return null;
  }
}

/** 根据指针位置找到占位块应插入的按钮之前。 */
function findDropReference(container, clientX, clientY) {
  const actions = Array.from(container.querySelectorAll(":scope > .toolbar-action"));
  for (const action of actions) {
    const rect = action.getBoundingClientRect();
    if (!container.classList.contains("action-palette")) {
      if (clientX < rect.left + rect.width / 2) return action;
      continue;
    }
    if (clientY < rect.top + rect.height / 2) return action;
    if (clientY <= rect.bottom && clientX < rect.left + rect.width / 2) return action;
  }
  return null;
}

/** 用 FLIP 位移动画让占位块周围的按钮平滑让位。 */
function moveDragPlaceholder(container, reference) {
  if (!dragState || !container) return;
  const actions = Array.from(document.querySelectorAll(".toolbar-action"));
  const before = new Map(actions.map((action) => [action, action.getBoundingClientRect()]));
  container.insertBefore(dragState.placeholder, reference);
  for (const action of actions) {
    if (!action.isConnected) continue;
    const first = before.get(action);
    const last = action.getBoundingClientRect();
    const deltaX = first.left - last.left;
    const deltaY = first.top - last.top;
    if (deltaX || deltaY) {
      action.animate(
        [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: "translate(0, 0)" }],
        { duration: 150, easing: "cubic-bezier(.2,.8,.2,1)" }
      );
    }
  }
}

/** 开始 Pointer Events 拖拽，并用浮动图标跟随指针。 */
function beginActionDrag(event) {
  if (dragState || event.button !== 0) return;
  const action = event.target.closest?.(".toolbar-action");
  const sourceZoneNode = action?.closest?.("[data-drop-zone]");
  const sourceZone = sourceZoneNode?.dataset.dropZone;
  if (!action || !sourceZone) return;
  event.preventDefault();

  const placeholder = document.createElement("span");
  placeholder.className = "drag-placeholder";
  action.replaceWith(placeholder);
  const ghost = action.cloneNode(true);
  ghost.classList.add("drag-ghost");
  document.body.append(ghost);
  dragState = {
    pointerId: event.pointerId,
    id: action.dataset.widgetId,
    sourceZone,
    placeholder,
    ghost,
    activeZone: sourceZoneNode,
  };
  document.body.classList.add("is-dragging");
  updateActionDrag(event);
}

/** 更新浮动图标、命中区域和实时占位位置。 */
function updateActionDrag(event) {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  dragState.ghost.style.left = `${event.clientX}px`;
  dragState.ghost.style.top = `${event.clientY}px`;
  document.querySelectorAll(".drop-active").forEach((node) => node.classList.remove("drop-active"));
  const zone = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("[data-drop-zone]");
  dragState.activeZone = zone || null;
  if (!zone) return;
  zone.classList.add("drop-active");
  const container = getDropContainer(zone);
  const reference = findDropReference(container, event.clientX, event.clientY);
  if (dragState.placeholder.parentNode !== container || dragState.placeholder.nextSibling !== reference) {
    moveDragPlaceholder(container, reference);
  }
}

/** 结束拖拽，把占位位置写回现有双行配置草稿。 */
function finishActionDrag(event, cancelled = false) {
  if (!dragState || (event && event.pointerId !== dragState.pointerId)) return;
  const { id, sourceZone, placeholder, ghost, activeZone } = dragState;
  const targetZone = cancelled ? "" : activeZone?.dataset.dropZone || "";
  const container = placeholder.parentNode;
  const targetIndex = container
    ? Array.from(container.children).filter((node) =>
        node.matches?.(".toolbar-action, .drag-placeholder")
      ).indexOf(placeholder)
    : -1;

  dragState = null;
  ghost.remove();
  document.body.classList.remove("is-dragging");
  document.querySelectorAll(".drop-active").forEach((node) => node.classList.remove("drop-active"));

  const targetRow = rowIndexOfZone(targetZone);
  if (targetRow >= 0) {
    moveActionToRow(id, targetRow, Math.max(0, targetIndex));
    return;
  }
  if (targetZone === "available" && sourceZone !== "available") {
    removeActionFromRows(id);
    markDirty();
  }
  renderQuickActions();
}

/** 将 CSS 颜色（hex / rgb / rgba / 空格语法）转换为颜色选择器接受的 #rrggbb。 */
function toColorInputValue(value) {
  const text = String(value || "").trim();
  const hex3 = /^#([0-9a-f]{3,4})$/i.exec(text)?.[1];
  if (hex3) return `#${hex3[0]}${hex3[0]}${hex3[1]}${hex3[1]}${hex3[2]}${hex3[2]}`.toLowerCase();
  const hex6 = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(text)?.[1];
  if (hex6) return `#${hex6.toLowerCase()}`;
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (!rgb) return "#000000";
  return `#${rgb
    .slice(1, 4)
    .map((part) => Math.max(0, Math.min(255, Math.round(Number(part)))).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** 读取某个色槽当前“跟随主题”时的默认展示颜色。 */
function themeDefaultFor(slot) {
  if (appearanceThemeDefaults?.[slot]) return appearanceThemeDefaults[slot];
  const P = window.flarefoxPalette;
  if (P?.buildThemeDefaults) {
    appearanceThemeDefaults = P.buildThemeDefaults(appearanceTheme || {});
    if (appearanceThemeDefaults[slot]) return appearanceThemeDefaults[slot];
  }
  return "#1a1a1a";
}

/** 创建单个颜色设置行（左：标题与范围说明；右：选色器 + 透明度滑块 + 文本 + 独立覆盖开关）。 */
function buildColorRow(slot) {
  const meta = TEXT.colorSlots[slot] || { label: slot, help: "" };
  const row = document.createElement("div");
  row.className = "appearance-row";
  row.dataset.colorSlot = slot;

  const textWrap = document.createElement("div");
  textWrap.className = "form-text";
  const title = document.createElement("strong");
  title.textContent = meta.label;
  textWrap.append(title);
  if (meta.help) {
    const help = document.createElement("p");
    help.className = "form-help";
    help.textContent = meta.help;
    textWrap.append(help);
  }

  const customVal = typeof appearance?.[slot] === "string" ? appearance[slot].trim() : "";
  const enabled = Boolean(customVal);
  const shownVal = enabled ? customVal : themeDefaultFor(slot);
  const alphaPct = window.flarefoxPalette?.getColorAlphaPercent?.(shownVal) ?? 100;

  const controls = document.createElement("div");
  controls.className = "color-controls";
  const picker = document.createElement("input");
  picker.type = "color";
  picker.dataset.colorPicker = slot;
  picker.value = toColorInputValue(shownVal);

  const alphaWrap = document.createElement("div");
  alphaWrap.className = "color-alpha";
  alphaWrap.title = TEXT.opacity;
  const alphaRange = document.createElement("input");
  alphaRange.type = "range";
  alphaRange.min = "0";
  alphaRange.max = "100";
  alphaRange.step = "1";
  alphaRange.dataset.colorAlpha = slot;
  alphaRange.value = String(alphaPct);
  alphaRange.setAttribute("aria-label", `${meta.label} ${TEXT.opacity}`);
  const alphaLabel = document.createElement("span");
  alphaLabel.className = "color-alpha-value";
  alphaLabel.dataset.colorAlphaLabel = slot;
  alphaLabel.textContent = `${alphaPct}%`;
  alphaWrap.append(alphaRange, alphaLabel);

  const input = document.createElement("input");
  input.type = "text";
  input.spellcheck = false;
  input.dataset.colorText = slot;
  input.value = shownVal;
  const toggle = makeButton("", "");
  toggle.classList.add("switch-control");
  toggle.dataset.appearanceToggle = slot;
  toggle.classList.toggle("selected", enabled);
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", String(enabled));
  toggle.setAttribute("aria-label", `${meta.label}：${enabled ? TEXT.on : TEXT.off}`);
  toggle.title = enabled ? TEXT.on : TEXT.off;
  const disabled = !appearance || !enabled;
  picker.disabled = disabled;
  alphaRange.disabled = disabled;
  input.disabled = disabled;
  alphaWrap.classList.toggle("is-disabled", disabled);
  toggle.disabled = !appearance;
  controls.append(picker, alphaWrap, input, toggle);
  row.append(textWrap, controls);
  return row;
}

const LAYOUT_KEYS = [
  "fontSizePx",
  "titleWeight",
  "activeBold",
  "titleFade",
  "rowHeight",
  "rowGap",
  "rowRadius",
  "rowPadX",
  "listPadX",
  "indentPx",
  "iconSize",
  "iconGap",
  "pinnedSize",
  "treeLineColor",
  "treeLineOpacity",
];

// 「外观」页重置时一并恢复的侧栏元素选项（与 MODULE_FORMS.look 对应）
LAYOUT_KEYS.push("treeLineElbow", "maxDepth", "showTreeLines", "showCloseBtn", "showCloseTreeBtn", "newTabBtnPos", "newTabBtnMode", "topPanels");

/* ---------- 实时预览：模拟窗口（头部四行 + 侧栏 iframe + 分隔条） ----------
 * 头部按浏览器实测数据（state.preview.metrics）绘制；侧栏身体是 sidebar/preview.html，
 * 与真实侧栏共用 sidebar.css / tab-row.mjs。宽度由分隔条或右侧滑块调节，应用时写回真实侧栏。
 */

const MIN_SIDEBAR_WIDTH = 160;
const MIN_PAGE_WIDTH = 72;

function previewMetrics() {
  return preview?.metrics || {};
}

/** 与 LeftChrome applyFlarefoxAppearance 共用同一纯函数解析器（appearance-palette.mjs）。 */
function effectiveColors() {
  const P = window.flarefoxPalette;
  if (P?.resolveFlarefoxPalette) {
    const p = P.resolveFlarefoxPalette({
      theme: appearanceTheme || {},
      overrides: appearance || {},
    });
    return {
      frameBg: p.background,
      fg: p.foreground,
      tabBg: p.tabBackground,
      activeBg: p.accent,
      activeFg: p.activeForeground,
      hoverBg: p.hoverBackground,
      chromeBg: p.background,
      chromeFg: p.foreground,
      searchBg: p.fieldBackground,
      searchFg: p.fieldForeground,
    };
  }
  const bg = appearance?.bg || "#1a1a1a";
  const fg = appearance?.fg || "#f9f9fa";
  const accent = appearance?.accent || "#7a2626";
  return {
    frameBg: bg,
    fg,
    tabBg: appearance?.tabBg || "",
    activeBg: accent,
    activeFg: appearance?.activeFg || "#ffffff",
    hoverBg: appearance?.hoverBg || `color-mix(in srgb, ${accent} 45%, transparent)`,
    chromeBg: bg,
    chromeFg: fg,
    searchBg: appearance?.fieldBg || `color-mix(in srgb, ${fg} 8%, ${bg})`,
    searchFg: appearance?.fieldFg || fg,
  };
}

/** 把推算出的头部配色写到模拟窗口（草稿变化时实时更新）。 */
function applyMockChromeColors(colors = effectiveColors()) {
  const sidebar = document.querySelector("#mock-sidebar");
  if (!sidebar) return;
  const st = sidebar.style;
  if (colors.chromeBg) st.setProperty("--mk-chrome-bg", colors.chromeBg);
  if (colors.chromeFg) st.setProperty("--mk-chrome-fg", colors.chromeFg);
  if (colors.searchBg) st.setProperty("--mk-url-bg", colors.searchBg);
  if (colors.searchFg) st.setProperty("--mk-url-fg", colors.searchFg);
}

/** 把当前草稿推送给预览（侧栏 iframe + 头部配色）。 */
function pushPreview() {
  const colors = effectiveColors();
  applyMockChromeColors(colors);
  const sidebar = document.querySelector("#mock-sidebar");
  if (sidebar) {
    sidebar.style.setProperty("--mk-frame-bg", colors.frameBg || "");
    sidebar.style.setProperty("--mk-hover", colors.hoverBg || "");
  }
  const splitter = document.querySelector("#mock-splitter");
  splitter?.style.setProperty("--mk-frame-bg", colors.frameBg || "");
  if (!previewApi) return;
  try {
    previewApi.update({
      isZh: IS_ZH,
      tabs: tabs || tabsDefaults || {},
      panels: window.flarefoxSidebarPanels || [],
      colors,
      discard: discard ? { showMark: !!discard.showMark, mark: discard.mark || "" } : undefined,
    });
  } catch (error) {
    console.error("Flarefox preview", error);
  }
}

/**
 * 预览缩放补偿：设置页可能被网页缩放（Ctrl+滚轮 / 90% 等），而浏览器界面只受系统缩放影响。
 * 两者设备像素比之比就是需要抵消的倍数；用 CSS zoom 作用于整个模拟窗口（含 iframe）。
 */
function previewZoom() {
  const chromeDpr = Number(previewMetrics().devicePixelRatio) || 0;
  if (!chromeDpr || !window.devicePixelRatio) return 1;
  const z = chromeDpr / window.devicePixelRatio;
  return Math.abs(z - 1) < 0.005 ? 1 : z;
}

function applyPreviewZoom() {
  const win = document.querySelector("#mock-window");
  if (!win) return;
  const z = previewZoom();
  if (z === 1) win.style.removeProperty("zoom");
  else win.style.zoom = String(z);
}

/** 按实测数据绘制头部的静态部分：尺寸变量、红绿灯、地址栏、扩展行。 */
function renderMockChrome() {
  const sidebar = document.querySelector("#mock-sidebar");
  if (!sidebar) return;
  applyPreviewZoom();
  let m = previewMetrics();
  // 草稿行数与真实界面不同：头部高度按行差调整（每行 = 行高 + 行间距）
  if (m.headHeight > 40) {
    const realRows = Number(m.buttonRows) || 2;
    const rowStep = (m.quickHeight > 0 ? m.quickHeight : 26) + (Number.isFinite(m.gap) ? m.gap : 3);
    m = { ...m, headHeight: m.headHeight + (rowsIds.length - realRows) * rowStep };
  }
  const st = sidebar.style;
  const px = (v, d) => `${Number.isFinite(v) && v > 0 ? v : d}px`;
  st.setProperty("--mk-pad", px(m.pad, 4));
  // 头部与真实 #nav-bar 等高、首行同样的上边距（含标题栏留白）
  st.setProperty("--mk-head-top", px(m.headTop, m.pad || 4));
  if (m.headHeight > 40) st.setProperty("--mk-head-h", `${m.headHeight}px`);
  else st.removeProperty("--mk-head-h");
  st.setProperty("--mk-gap", `${Number.isFinite(m.gap) ? m.gap : 3}px`);
  st.setProperty("--mk-row1-h", px(m.row1Height, 26));
  st.setProperty("--mk-quick-h", px(m.quickHeight, 26));
  st.setProperty("--mk-url-h", px(m.urlHeight, 24));
  st.setProperty("--mk-ext-h", px(m.extHeight, 32));
  st.setProperty("--mk-btn-w", px(m.buttonWidth, 24));
  st.setProperty("--mk-btn-h", px(m.buttonHeight, 26));
  st.setProperty("--mk-icon", px(m.iconSize, 16));
  st.setProperty("--mk-ext-btn", px(m.extButtonSize, 32));
  st.setProperty("--mk-ext-icon", px(m.extIconSize, 18));
  st.setProperty("--mk-sb-pad-left", `${Number.isFinite(m.sidebarPadLeft) ? m.sidebarPadLeft : 0}px`);
  st.setProperty("--mk-sb-gap", `${Number.isFinite(m.sidebarGap) ? m.sidebarGap : 0}px`);
  st.setProperty("--mk-lights-me", `${Number.isFinite(m.lightsMarginEnd) ? m.lightsMarginEnd : 4}px`);
  st.setProperty("--mk-chrome-bg", m.chromeBackground || preview?.background || "#1a1a1a");
  st.setProperty("--mk-chrome-fg", m.chromeForeground || preview?.foreground || "#f9f9fa");
  if (m.fontFamily) st.setProperty("--mk-font", m.fontFamily);
  st.setProperty("--mk-font-size", px(m.fontSize, 12));
  const url = m.urlbar || {};
  st.setProperty("--mk-url-bg", url.background || m.searchBackground || "rgba(255,255,255,.1)");
  st.setProperty("--mk-url-fg", url.color || m.searchForeground || "inherit");
  st.setProperty("--mk-url-radius", url.radius || "6px");
  st.setProperty("--mk-url-border", url.border || "0");
  st.setProperty("--mk-url-font-size", px(url.fontSize, 11));
  applyMockChromeColors();
  document
    .querySelector("#mock-splitter")
    ?.style.setProperty("--mk-splitter-w", px(m.splitterWidth, 4));

  // 红绿灯 / 窗口按钮：直接复用实测的背景图（macOS 风格圆点）或图标
  const lights = document.querySelector("#mock-lights");
  lights.replaceChildren();
  const lightList = Array.isArray(m.lights) && m.lights.length
    ? m.lights
    : ["close", "min", "max"].map((kind) => ({ kind, width: 20, height: 26, image: "" }));
  for (const light of lightList) {
    const el = document.createElement("span");
    el.className = `mock-light is-${light.kind}`;
    el.style.width = `${light.width}px`;
    el.style.height = `${light.height}px`;
    if (light.image) el.style.backgroundImage = light.image;
    else if (light.icon) {
      const img = document.createElement("img");
      img.src = light.icon;
      img.alt = "";
      el.append(img);
    } else el.classList.add("is-fallback");
    lights.append(el);
  }

  // 地址栏
  const trust = document.querySelector("#mock-trust-icon");
  const star = document.querySelector("#mock-star-icon");
  trust.src = url.trustIcon || "chrome://global/skin/icons/security.svg";
  star.src = url.starIcon || "chrome://browser/skin/bookmark-hollow.svg";

  // 扩展行（第四行，只读：用的是你真实的扩展图标）
  const ext = document.querySelector("#mock-ext-row");
  ext.replaceChildren();
  for (const item of m.extensions || []) {
    const el = document.createElement("span");
    el.className = "mock-ext";
    el.title = item.label || "";
    if (item.icon) {
      const img = document.createElement("img");
      img.src = item.icon;
      img.alt = "";
      img.addEventListener("error", () => img.remove(), { once: true });
      el.append(img);
    }
    ext.append(el);
  }
  ext.hidden = !(m.extensions || []).length;
}

/** 与 LeftChrome updateSidebarMinWidth 相同：前两行内容宽度 + 左右内边距。 */
function computeMinSidebarWidth() {
  const m = previewMetrics();
  const btn = Number.isFinite(m.buttonWidth) ? m.buttonWidth : 24;
  const pad = Number.isFinite(m.pad) ? m.pad : 4;
  const lights = (m.lights || []).reduce((sum, l) => sum + (l.width || 0), 0) || 60;
  const lightsMe = Number.isFinite(m.lightsMarginEnd) ? m.lightsMarginEnd : 4;
  const slots = (ids) => ids.reduce((sum, id) => sum + (ACTION_SLOT_COUNT[id] || 1), 0);
  const widths = rowsIds.map((ids, i) => slots(ids) * btn + (i === 0 ? lights + lightsMe : 0));
  return Math.max(MIN_SIDEBAR_WIDTH, Math.ceil(Math.max(...widths) + pad * 2));
}

function computeMaxSidebarWidth() {
  const m = previewMetrics();
  const native = m.maxWidth > 0 ? m.maxWidth : 2000;
  return Math.max(computeMinSidebarWidth(), Math.floor(Math.min(native, 900)));
}

/** 写入宽度：模拟侧栏、宽度标签、右侧滑块同步。 */
function setSidebarWidth(width, { dirty = true } = {}) {
  const min = computeMinSidebarWidth();
  const max = computeMaxSidebarWidth();
  const w = Math.round(Math.min(max, Math.max(min, Number(width) || 0)));
  if (dirty && w !== sidebarWidth) {
    sidebarWidthDirty = true;
    markDirty();
  }
  sidebarWidth = w;
  document.querySelector(".studio-preview")?.style.setProperty("--mk-width", `${w}px`);
  document.querySelector("#studio-width").textContent = `${w} px`;
  for (const id of ["#width-range", "#width-number"]) {
    const input = document.querySelector(id);
    if (!input) continue;
    input.min = String(min);
    input.max = String(max);
    if (document.activeElement !== input || id === "#width-range") input.value = String(w);
  }
}

/** 按钮增减后最小宽度可能变化：保持宽度合法，但不把它算作用户修改。 */
function clampSidebarWidth() {
  if (!sidebarWidth) return;
  const before = sidebarWidth;
  setSidebarWidth(sidebarWidth, { dirty: false });
  if (sidebarWidth !== before) {
    sidebarWidthDirty = true;
    markDirty();
  }
}

/** 绑定分隔条拖动、宽度输入框，以及预览 iframe 的就绪回调。 */
function bindPreview() {
  window.flarefoxPreviewReady = (api) => {
    previewApi = api;
    pushPreview();
  };
  const frame = document.querySelector("#sidebar-preview-frame");
  const tryAttach = () => {
    try {
      const api = frame.contentWindow?.flarefoxPreview;
      if (api && api !== previewApi) window.flarefoxPreviewReady(api);
    } catch (_) {}
  };
  frame.addEventListener("load", tryAttach);
  tryAttach();

  const splitter = document.querySelector("#mock-splitter");
  let drag = null;
  splitter.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try {
      splitter.setPointerCapture(event.pointerId);
    } catch (_) {}
    drag = { id: event.pointerId, startX: event.clientX, startW: sidebarWidth };
    document.body.classList.add("is-resizing");
    splitter.classList.add("is-active");
  });
  splitter.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    // 指针位移是设置页像素，模拟窗口被 zoom 补偿过：换算回真实界面像素
    setSidebarWidth(drag.startW + (event.clientX - drag.startX) / previewZoom());
  });
  const end = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    document.body.classList.remove("is-resizing");
    splitter.classList.remove("is-active");
  };
  splitter.addEventListener("pointerup", end);
  splitter.addEventListener("pointercancel", end);
  // 网页缩放变化会触发 resize（devicePixelRatio 随之改变）
  window.addEventListener("resize", applyPreviewZoom);
  splitter.addEventListener("dblclick", () => setSidebarWidth(Math.round(preview?.width || 307)));

  document.querySelector("#width-range").addEventListener("input", (event) => {
    setSidebarWidth(event.target.value);
  });
  const number = document.querySelector("#width-number");
  number.addEventListener("input", () => {
    if (number.value === "" || !Number.isFinite(Number(number.value))) return;
    const v = Number(number.value);
    if (v >= computeMinSidebarWidth() && v <= computeMaxSidebarWidth()) setSidebarWidth(v);
  });
  number.addEventListener("change", () => {
    setSidebarWidth(number.value);
    number.value = String(sidebarWidth);
  });
}
/** 渲染外观页中的“侧栏标签布局”表单（写入 tabs 草稿）。 */
function renderLayoutForm() {
  const box = document.querySelector("#layout-form");
  if (!box) return;
  const block = document.querySelector("#layout-block");
  block.hidden = !tabs;
  document.querySelector("#look-block").hidden = !tabs;
  if (!tabs) {
    pushPreview();
    return;
  }
  renderModuleForm(
    box,
    MODULE_FORMS.layout,
    tabs,
    (key, value, rerender) => {
      tabs = { ...tabs, [key]: value };
      markDirty();
      if (rerender) renderLayoutForm();
      pushPreview();
    },
    () => {}
  );
  const look = document.querySelector("#look-form");
  renderModuleForm(
    look,
    MODULE_FORMS.look,
    tabs,
    (key, value, rerender) => {
      tabs = { ...tabs, [key]: value };
      markDirty();
      if (rerender) renderLayoutForm();
      pushPreview();
    },
    () => {}
  );
  document.querySelector("#look-block").hidden = !tabs;
  pushPreview();
}

/** 提示文字延迟：滑块与数字框同步写入外观草稿的 tooltipDelayMs。 */
function bindTooltipDelay() {
  const range = document.querySelector("#tooltip-delay-range");
  const number = document.querySelector("#tooltip-delay-number");
  const set = (value) => {
    if (!appearance) return;
    const ms = Math.max(0, Math.min(3000, Math.round(Number(value))));
    if (!Number.isFinite(ms)) return;
    if (ms !== appearance.tooltipDelayMs) {
      appearance = { ...appearance, tooltipDelayMs: ms };
      markDirty();
    }
    renderTooltipDelay();
  };
  range.addEventListener("input", () => set(range.value));
  number.addEventListener("change", () => set(number.value));
}

function renderTooltipDelay() {
  const value = Number.isFinite(appearance?.tooltipDelayMs) ? appearance.tooltipDelayMs : 500;
  const range = document.querySelector("#tooltip-delay-range");
  const number = document.querySelector("#tooltip-delay-number");
  if (!range || !number) return;
  range.value = String(Math.min(value, Number(range.max)));
  if (document.activeElement !== number) number.value = String(value);
  range.disabled = number.disabled = !appearance;
}

/** 绘制 Flarefox 外观草稿和错误状态（5 项核心色槽 + 折叠高级细调）。 */
function renderAppearance() {
  renderTooltipDelay();
  renderLayoutForm();

  const coreBox = document.querySelector("#core-color-rows");
  coreBox.replaceChildren(...CORE_COLOR_SLOTS.map(buildColorRow));

  const advBox = document.querySelector("#advanced-color-rows");
  advBox.replaceChildren(...ADVANCED_COLOR_SLOTS.map(buildColorRow));
  const activeAdvCount = ADVANCED_COLOR_SLOTS.filter((slot) => Boolean(appearance?.[slot]?.trim())).length;
  document.querySelector("#advanced-colors-summary").textContent = activeAdvCount
    ? `${TEXT.advancedColors} (${activeAdvCount})`
    : TEXT.advancedColors;

  const status = document.querySelector("#appearance-status");
  status.textContent = appearanceError ? TEXT.appearanceUnavailable : "";
  status.classList.toggle("error", !!appearanceError);
  pushPreview();
}

/** 同步分页顶部的状态条。 */
function renderSyncStatus() {
  const box = document.querySelector("#sync-status");
  if (!box) return;
  const st = syncStatus;
  if (!st) {
    box.textContent = "";
    return;
  }
  const state = sync && sync.enabled === false ? "disabled" : st.state;
  let text = TEXT.syncState[state] || "";
  if (state === "ok" && st.email) text = `${text} (${st.email})`;
  if (st.lastSync) text += `  ${TEXT.lastSync}${new Date(st.lastSync).toLocaleString()}`;
  box.textContent = text;
  box.dataset.state = state;
}

/** 绘制侧栏标签、休眠与历史设置表单。 */
function renderModules() {
  const mk = (name) => (key, value, rerender) => {
    if (name === "discard") discard = { ...discard, [key]: value };
    else if (name === "tabs") tabs = { ...tabs, [key]: value };
    else if (name === "sync") sync = { ...sync, [key]: value };
    else if (name === "update") update = { ...update, [key]: value };
    else if (name === "newtab") newtab = { ...newtab, [key]: value };
    else if (name === "gestures") gestures = { ...gestures, [key]: value };
    else history = { ...history, [key]: value };
    markDirty();
    if (rerender) renderModules();
  };
  const onAction = (action) => {
    if (action === "open-history") window.location.hash = `open-history-${Date.now()}`;
    else if (action === "open-newtab") window.location.hash = `open-newtab-${Date.now()}`;
    else if (action === "open-ffhome") window.location.hash = `open-ffhome-${Date.now()}`;
    else if (action === "sync-now") window.location.hash = `sync-now-${Date.now()}`;
    else if (action === "sync-prefs") window.location.hash = `sync-prefs-${Date.now()}`;
  };
  renderSyncStatus();
  for (const [name, draft] of [
    ["tabs", tabs],
    ["discard", discard],
    ["history", history],
    ["newtab", newtab],
    ["gestures", gestures],
    ["sync", sync],
    ["update", update],
  ]) {
    const box = document.querySelector(`#${name}-form`);
    renderModuleForm(box, MODULE_FORMS[name], draft, mk(name), onAction);
    if (!draft) {
      const p = document.createElement("p");
      p.className = "status-text error";
      p.textContent = TEXT.moduleUnavailable;
      box.append(p);
    }
  }
}

/** 切换设置分类并保留当前草稿。 */
function selectTab(tab) {
  activeTab = TABS.includes(tab) ? tab : "appearance";
  document.querySelectorAll("[data-settings-tab]").forEach((button) => {
    const selected = button.dataset.settingsTab === activeTab;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-selected", String(selected));
  });
  document.querySelectorAll("[data-settings-view]").forEach((view) => {
    view.hidden = view.dataset.settingsView !== activeTab;
  });
  // 两个分页共用 tabs 草稿：切换时重绘，保证彼此修改即时可见
  if (activeTab === "appearance" && appearance) renderAppearance();
  else if (activeTab === "tabs") renderModules();
  document.querySelector("#reset-button").disabled =
    (activeTab === "appearance" && !appearance) ||
    (activeTab === "tabs" && !tabsDefaults) ||
    (activeTab === "discard" && !discardDefaults) ||
    (activeTab === "history" && !historyDefaults) ||
    (activeTab === "newtab" && !newtabDefaults) ||
    (activeTab === "gestures" && !gesturesDefaults) ||
    (activeTab === "sync" && !syncDefaults) ||
    (activeTab === "update" && !updateDefaults);
}

/** 处理按钮排序、外观选择和恢复默认。 */
function handleClick(event) {
  const tabButton = event.target.closest?.("[data-settings-tab]");
  if (tabButton) {
    selectTab(tabButton.dataset.settingsTab);
    return;
  }

  const toggleButton = event.target.closest?.("[data-appearance-toggle]");
  if (toggleButton && appearance) {
    const slot = toggleButton.dataset.appearanceToggle;
    const current = typeof appearance[slot] === "string" ? appearance[slot].trim() : "";
    if (current) {
      colorDraftCache[slot] = current;
      appearance = { ...appearance, [slot]: "" };
    } else {
      appearance = { ...appearance, [slot]: colorDraftCache[slot] || themeDefaultFor(slot) };
    }
    markDirty();
    renderAppearance();
    return;
  }

  if (event.target.id === "reset-button") {
    if (activeTab === "appearance") {
      appearance = { ...(appearanceDefaults || DEFAULT_APPEARANCE) };
      colorDraftCache = {};
      appearanceError = "";
      if (tabs && tabsDefaults) {
        const next = { ...tabs };
        for (const key of LAYOUT_KEYS) next[key] = tabsDefaults[key];
        tabs = next;
        renderModules();
      }
      rowsIds = [[...DEFAULT_ROW1_ACTION_IDS], [...DEFAULT_QUICK_ACTION_IDS]];
      renderQuickActions();
      renderMockChrome();
      renderAppearance();
    } else if (activeTab === "tabs") {
      tabs = { ...tabsDefaults };
      renderModules();
    } else if (activeTab === "discard") {
      discard = { ...discardDefaults };
      renderModules();
    } else if (activeTab === "history") {
      history = { ...historyDefaults };
      renderModules();
    } else if (activeTab === "newtab") {
      newtab = { ...newtabDefaults };
      renderModules();
    } else if (activeTab === "gestures") {
      gestures = JSON.parse(JSON.stringify(gesturesDefaults));
      renderModules();
    } else if (activeTab === "sync") {
      sync = { ...syncDefaults };
      renderModules();
    } else if (activeTab === "update") {
      update = { ...updateDefaults };
      renderModules();
    }
    markDirty();
  }
}

/** 同步选色器 / 透明度滑块 / 颜色文本框到外观草稿（三向联动，互不丢信息）。 */
function handleInput(event) {
  if (!appearance) return;
  const ds = event.target.dataset;
  const slot = ds?.colorText || ds?.colorPicker || ds?.colorAlpha;
  if (!slot) return;
  const P = window.flarefoxPalette;
  const current = appearance[slot] || themeDefaultFor(slot);
  let nextValue = event.target.value;

  if (ds.colorPicker) {
    nextValue = P?.setColorRgb ? P.setColorRgb(current, event.target.value) : event.target.value;
    const textInput = document.querySelector(`[data-color-text="${slot}"]`);
    if (textInput) textInput.value = nextValue;
  } else if (ds.colorAlpha) {
    const pct = Math.max(0, Math.min(100, Math.round(Number(event.target.value) || 0)));
    nextValue = P?.setColorAlphaPercent ? P.setColorAlphaPercent(current, pct) : current;
    const textInput = document.querySelector(`[data-color-text="${slot}"]`);
    if (textInput) textInput.value = nextValue;
    const alphaLabel = document.querySelector(`[data-color-alpha-label="${slot}"]`);
    if (alphaLabel) alphaLabel.textContent = `${pct}%`;
  } else {
    // 手动输入颜色时同步左侧色块与透明度滑块
    if (CSS.supports("color", nextValue)) {
      const picker = document.querySelector(`[data-color-picker="${slot}"]`);
      if (picker) picker.value = toColorInputValue(nextValue);
      const pct = P?.getColorAlphaPercent ? P.getColorAlphaPercent(nextValue) : 100;
      const alphaRange = document.querySelector(`[data-color-alpha="${slot}"]`);
      const alphaLabel = document.querySelector(`[data-color-alpha-label="${slot}"]`);
      if (alphaRange) alphaRange.value = String(pct);
      if (alphaLabel) alphaLabel.textContent = `${pct}%`;
    }
  }

  appearance = { ...appearance, [slot]: nextValue };
  if (nextValue.trim()) colorDraftCache[slot] = nextValue;
  markDirty();
  pushPreview();
}

/** 把草稿交给浏览器外壳保存。 */
function applySettings() {
  const button = document.querySelector("#apply-button");
  const status = document.querySelector("#save-status");
  button.disabled = true;
  status.classList.remove("error");
  status.textContent = "";
  window.location.hash = `apply=${encodeURIComponent(
    JSON.stringify({
      toolbarRows: rowsIds,
      appearance,
      tabs,
      discard,
      history,
      newtab,
      gestures,
      sync,
      update,
      sidebarWidth: sidebarWidthDirty ? sidebarWidth : null,
      requestId: Date.now(),
    })
  )}`;
}

/** 接收浏览器外壳回传的配置，并恢复可继续编辑的页面状态。 */
function applyPageData(pageData) {
  if (!pageData?.state) return false;

  const { state, result } = pageData;
  powerDisabledPending = !!state.power?.disabled;
  if (powerDisabledPending) powerConfirming = false;
  renderPower();
  candidates = Array.from(state.candidates || [], (item) => ({
    id: item.id,
    label: item.label,
    icon: item.icon || "",
    parts: Array.isArray(item.parts) ? item.parts : undefined,
  }));
  rowsIds = [
    Array.from(state.rows?.row1 || DEFAULT_ROW1_ACTION_IDS),
    Array.from(state.rows?.row2 || DEFAULT_QUICK_ACTION_IDS),
    ...(Array.isArray(state.rows?.more) ? state.rows.more.map((ids) => Array.from(ids)) : []),
  ].slice(0, MAX_BUTTON_ROWS);
  appearance = state.appearance ? { ...state.appearance } : null;
  appearanceDefaults = state.appearanceDefaults ? { ...state.appearanceDefaults } : { ...DEFAULT_APPEARANCE };
  appearanceTheme = state.appearanceTheme ? { ...state.appearanceTheme } : null;
  appearanceThemeDefaults = state.appearanceThemeDefaults ? { ...state.appearanceThemeDefaults } : null;
  colorDraftCache = {};
  appearanceError = state.appearanceError || "";
  preview = state.preview ? { ...state.preview } : null;
  discard = state.discard ? { ...state.discard } : null;
  discardDefaults = state.discardDefaults || null;
  history = state.history ? { ...state.history } : null;
  historyDefaults = state.historyDefaults || null;
  newtab = state.newtab ? { ...state.newtab } : null;
  newtabDefaults = state.newtabDefaults || null;
  gestures = state.gestures ? JSON.parse(JSON.stringify(state.gestures)) : null;
  gesturesDefaults = state.gesturesDefaults || null;
  sync = state.sync ? { enabled: state.sync.enabled !== false } : null;
  syncDefaults = state.syncDefaults || null;
  syncStatus = state.sync?.status || null;
  update = state.update ? { ...state.update } : null;
  updateDefaults = state.updateDefaults || null;
  updateStatus = state.updateStatus || null;
  tabs = state.tabs ? { ...state.tabs } : null;
  tabsDefaults = state.tabsDefaults || null;
  // 顶栏面板编辑器（settings-panels.mjs）与预览使用的可用面板列表
  window.flarefoxSidebarPanels = Array.isArray(state.sidebarPanels) ? state.sidebarPanels : [];
  // 保存后真实宽度已更新；未改动时始终以当前真实宽度为准
  sidebarWidth = Math.round(preview?.width || 307);
  sidebarWidthDirty = false;
  renderMockChrome();
  renderQuickActions();
  renderAppearance();
  renderModules();
  window.flarefoxRenderUpdatePanel?.(updateStatus, result, { isZh: IS_ZH, onSelectUpdateTab: () => selectTab("update") });

  const status = document.querySelector("#save-status");
  status.classList.remove("error");
  status.textContent = "";
  if (result?.ok) {
    status.textContent = TEXT.saved;
  } else if (result && !result.ok) {
    status.textContent = `${TEXT.saveFailed}${result.message || ""}`;
    status.classList.add("error");
  }
  document.querySelector("#apply-button").disabled = false;
  return true;
}

/* ---------- Flarefox 总开关 ----------
 * 页面没有特权：动作通过地址片段交给浏览器外壳（LeftChrome.uc.js 的设置页桥接）：
 *   #power-off-now-<ts> 关闭并立即重启 · #power-off-later-<ts> 下次启动时关闭
 *   #power-on-<ts> 撤销关闭 · #restart-<ts> 立即重启
 */
let powerDisabledPending = false;
let powerConfirming = false;

function sendPowerAction(action) {
  window.location.hash = `${action}-${Date.now()}`;
}

function renderPower() {
  const toggle = document.querySelector("#power-toggle");
  const on = !powerDisabledPending && !powerConfirming;
  toggle.classList.toggle("selected", on);
  toggle.setAttribute("aria-checked", String(on));
  document.querySelector("#power-label").textContent = powerDisabledPending ? TEXT.power.offPending : TEXT.power.on;

  const panel = document.querySelector("#power-panel");
  const actions = document.querySelector("#power-actions");
  actions.replaceChildren();
  const addButton = (label, onClick, primary = false) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (primary) button.classList.add("primary");
    button.addEventListener("click", onClick);
    actions.append(button);
  };

  if (powerDisabledPending) {
    document.querySelector("#power-message").textContent = TEXT.power.pending;
    addButton(TEXT.power.restartNow, () => sendPowerAction("restart"), true);
    addButton(TEXT.power.undo, () => sendPowerAction("power-on"));
    panel.hidden = false;
  } else if (powerConfirming) {
    document.querySelector("#power-message").textContent = TEXT.power.confirm;
    addButton(TEXT.power.offNow, () => sendPowerAction("power-off-now"), true);
    addButton(TEXT.power.offLater, () => {
      powerConfirming = false;
      sendPowerAction("power-off-later");
    });
    addButton(TEXT.power.cancel, () => {
      powerConfirming = false;
      renderPower();
    });
    panel.hidden = false;
  } else {
    panel.hidden = true;
  }
}

function togglePower() {
  if (powerDisabledPending) {
    sendPowerAction("power-on");
    return;
  }
  powerConfirming = !powerConfirming;
  renderPower();
}

/** 写入本地化文本并加载当前配置。 */
async function init() {
  document.documentElement.lang = IS_ZH ? "zh-CN" : "en";
  document.title = TEXT.title;
  document.querySelector("#page-title").textContent = TEXT.title;
  document.querySelector("#page-subtitle").textContent = TEXT.subtitle;
  document.querySelector('[data-settings-tab="appearance"]').textContent = TEXT.appearance;
  document.querySelector('[data-settings-tab="tabs"]').textContent = TEXT.tabsTab;
  document.querySelector('[data-settings-tab="discard"]').textContent = TEXT.discardTab;
  document.querySelector('[data-settings-tab="history"]').textContent = TEXT.historyTab;
  document.querySelector('[data-settings-tab="newtab"]').textContent = TEXT.newtabTab;
  document.querySelector('[data-settings-tab="gestures"]').textContent = TEXT.gesturesTab;
  document.querySelector('[data-settings-tab="sync"]').textContent = TEXT.syncTab;
  document.querySelector('[data-settings-tab="update"]').textContent = TEXT.updateTab;
  document.querySelector("#studio-title").textContent = TEXT.studioTitle;
  document.querySelector("#studio-hint").textContent = TEXT.studioHint;
  const resetDemo = document.querySelector("#studio-reset-demo");
  resetDemo.textContent = TEXT.studioResetDemo;
  resetDemo.title = TEXT.studioResetDemoTip;
  resetDemo.addEventListener("click", () => previewApi?.resetDemo?.());
  document.querySelector("#studio-width").title = TEXT.widthChipTip;
  document.querySelector("#buttons-heading").textContent = TEXT.buttonsHeading;
  document.querySelector("#available-hint").textContent = TEXT.availableHint;
  document.querySelector("#width-label").textContent = TEXT.widthLabel;
  document.querySelector("#width-help").textContent = TEXT.widthHelp;
  document.querySelector("#tooltip-delay-label").textContent = TEXT.tooltipDelayLabel;
  document.querySelector("#tooltip-delay-help").textContent = TEXT.tooltipDelayHelp;
  bindTooltipDelay();
  document.querySelector("#row-count-label").textContent = TEXT.rowCountLabel;
  document.querySelector("#row-count-help").textContent = TEXT.rowCountHelp;
  document.querySelector("#row-count-minus").addEventListener("click", () => setRowCount(rowsIds.length - 1));
  document.querySelector("#row-count-plus").addEventListener("click", () => setRowCount(rowsIds.length + 1));
  document.querySelector("#look-heading").textContent = TEXT.lookHeading;
  document.querySelector("#mock-url-text").textContent = TEXT.urlSample;
  document.querySelector("#sidebar-preview-frame").title = TEXT.studioTitle;
  document.querySelector("#appearance-hint").textContent = TEXT.appearanceHint;
  document.querySelector("#layout-heading").textContent = TEXT.layoutHeading;
  document.querySelector("#colors-heading").textContent = TEXT.colorsHeading;
  document.querySelector("#reset-button").textContent = TEXT.reset;
  document.querySelector("#apply-button").textContent = TEXT.apply;

  document.addEventListener("click", handleClick);
  document.addEventListener("input", handleInput);
  document.addEventListener("pointerdown", beginActionDrag);
  window.addEventListener("pointermove", updateActionDrag);
  window.addEventListener("pointerup", (event) => finishActionDrag(event));
  window.addEventListener("pointercancel", (event) => finishActionDrag(event, true));
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && dragState) finishActionDrag(null, true);
  });
  document.querySelector("#apply-button").addEventListener("click", applySettings);
  document.querySelector("#power-toggle").addEventListener("click", togglePower);
  window.addEventListener("hashchange", () => {
    const pageData = readPageData();
    if (pageData) applyPageData(pageData);
  });
  bindPreview();
  selectTab("appearance");

  if (!applyPageData(INITIAL_PAGE_DATA)) {
    const status = document.querySelector("#save-status");
    status.textContent = TEXT.stateUnavailable;
    status.classList.add("error");
    document.querySelector("#apply-button").disabled = true;
    if (window.location.hash) window.location.hash = "";
    return;
  }
}

init().catch((error) => {
  const status = document.querySelector("#save-status");
  status.textContent = `${TEXT.saveFailed}${String(error?.message || error)}`;
  status.classList.add("error");
});
