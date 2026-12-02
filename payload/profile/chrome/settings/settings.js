"use strict";

const DEFAULT_QUICK_ACTION_IDS = [
  "unified-extensions-button",
  "downloads-button",
  "bookmarks-menu-button",
  "history-panelmenu",
  "logins-button",
  "developer-button",
  "preferences-button",
];
const DEFAULT_ROW1_ACTION_IDS = [
  "fxa-toolbar-menu-button",
  "PanelUI-button",
  "back-button",
  "forward-button",
  "stop-reload-button",
];
const DEFAULT_APPEARANCE = {
  fontSize: "m",
  density: "compact",
  sidebarBackgroundEnabled: false,
  sidebarBackground: "#1a1a1a",
  normalForegroundEnabled: false,
  normalForeground: "rgb(249,249,250)",
  normalBackgroundEnabled: false,
  normalBackground: "rgba(255,255,255,0.08)",
  activeForegroundEnabled: false,
  activeForeground: "rgb(255,255,255)",
  activeBackgroundEnabled: false,
  activeBackground: "#7a2626",
  hoverBackgroundEnabled: false,
  hoverBackground: "rgba(255,255,255,0.086)",
};
const FONT_SIZES = ["xxs", "xs", "s", "m", "l", "xl", "xxl"];
const DENSITIES = ["compact", "default", "loose"];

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
      subtitle: "配置按钮布局、外观、树形侧栏、标签休眠和历史记录。",
      quickActions: "按钮布局",
      appearance: "外观设置",
      tabsTab: "侧栏标签",
      discardTab: "标签休眠",
      historyTab: "历史记录",
      syncTab: "同步",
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
      previewTitle: "Flarefox 栏预览",
      previewHint: "拖动图标调整位置；三大金刚固定。",
      availableHint: "拖入上方添加，拖回这里隐藏。",
      dragSort: "拖拽排序",
      canAdd: "可添加",
      moveUp: "上移",
      moveDown: "下移",
      moveOtherRow: "移到另一行",
      hide: "隐藏",
      emptyRow1: "第一行当前只有窗口控制组。",
      emptyRow2: "第二行当前为空。",
      emptyAvailable: "没有其他可添加的原生单按钮。",
      reset: "恢复默认",
      apply: "应用",
      saved: "设置已应用。",
      saveFailed: "保存失败：",
      appearanceHeading: "侧栏与主题外观",
      appearanceHint: "颜色开关关闭时自动跟随当前 Firefox 主题色；打开开关即可手动覆盖。",
      fontSize: "字体大小",
      density: "排列方式",
      compact: "紧凑",
      normal: "默认",
      loose: "宽松",
      foreground: "激活项前景色",
      background: "激活项背景色",
      hoverBackground: "悬停背景色",
      sidebarBackground: "侧栏背景色",
      normalForeground: "标签前景色",
      normalBackground: "标签背景色",
      on: "打开",
      off: "关闭",
      appearanceUnavailable: "无法读取外观配置。",
      layoutHeading: "侧栏标签布局",
      layoutPreview: "实时预览（点击“应用”后生效到侧栏）",
      colorsHeading: "配色",
      pvTabs: ["Flarefox 项目", "GitHub · flarefox", "维基百科（已休眠）", "MDN Web Docs", "Example Domain"],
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
      subtitle: "Configure buttons, appearance, tree tabs sidebar, tab unloading and history.",
      quickActions: "Button Layout",
      appearance: "Appearance",
      tabsTab: "Sidebar Tabs",
      discardTab: "Tab Unloading",
      historyTab: "History",
      syncTab: "Sync",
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
      previewTitle: "Flarefox Toolbar Preview",
      previewHint: "Drag icons to arrange them. Window controls stay fixed.",
      availableHint: "Drag upward to add; drag back here to hide.",
      dragSort: "Drag to reorder",
      canAdd: "Available to add",
      moveUp: "Move up",
      moveDown: "Move down",
      moveOtherRow: "Move to other row",
      hide: "Hide",
      emptyRow1: "Only the window controls are in the first row.",
      emptyRow2: "The second row is empty.",
      emptyAvailable: "No other native single-button widgets are available.",
      reset: "Restore defaults",
      apply: "Apply",
      saved: "Settings applied.",
      saveFailed: "Save failed: ",
      appearanceHeading: "Sidebar & Theme Appearance",
      appearanceHint: "Colors follow your active Firefox theme while toggled off; enable any switch to override.",
      fontSize: "Font size",
      density: "Density",
      compact: "Compact",
      normal: "Default",
      loose: "Relaxed",
      foreground: "Activated foreground",
      background: "Activated background",
      hoverBackground: "Hover background",
      sidebarBackground: "Sidebar background",
      normalForeground: "Tab foreground",
      normalBackground: "Tab background",
      on: "On",
      off: "Off",
      appearanceUnavailable: "Unable to read appearance settings.",
      layoutHeading: "Sidebar tab layout",
      layoutPreview: "Live preview (click Apply to update the sidebar)",
      colorsHeading: "Colors",
      pvTabs: ["Flarefox project", "GitHub · flarefox", "Wikipedia (unloaded)", "MDN Web Docs", "Example Domain"],
      stateUnavailable: "Unable to read Flarefox settings. Close this tab and open it again.",
    };

let candidates = [];
let row1Ids = [];
let row2Ids = [];
let appearance = null;
let appearanceDefaults = null;
let appearanceError = "";
let activeTab = "quick-actions";
let discard = null;
let discardDefaults = null;
let history = null;
let historyDefaults = null;
let sync = null;
let syncDefaults = null;
let syncStatus = null;
let tabs = null;
let tabsDefaults = null;
const MODULE_FORMS = buildModuleForms(IS_ZH);
const TABS = ["quick-actions", "appearance", "tabs", "discard", "history", "sync"];
let preview = null;
let dragState = null;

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

/** 返回指定按钮行对应的草稿数组。 */
function getActionRow(rowName) {
  return rowName === "row1" ? row1Ids : row2Ids;
}

/** 把按钮移动到指定行和插入位置，同时保证两行不重复。 */
function moveActionToRow(id, rowName, index = null) {
  if (!id || (rowName !== "row1" && rowName !== "row2")) return;
  row1Ids = row1Ids.filter((item) => item !== id);
  row2Ids = row2Ids.filter((item) => item !== id);
  const target = getActionRow(rowName);
  const insertAt =
    index === null
      ? target.length
      : Math.max(0, Math.min(index, target.length));
  target.splice(insertAt, 0, id);
  markDirty();
  renderQuickActions();
}

/** 创建仿真栏或按钮托盘中的原生按钮。 */
function createToolbarAction(item) {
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

/** 绘制两行 Flarefox 仿真栏和可添加按钮托盘。 */
function renderQuickActions() {
  const row1List = document.querySelector("#row1-actions");
  const row2List = document.querySelector("#row2-actions");
  const availableList = document.querySelector("#available-actions");
  const previewNode = document.querySelector("#toolbar-preview");
  row1List.replaceChildren();
  row2List.replaceChildren();
  availableList.replaceChildren();

  if (previewNode && preview) {
    previewNode.style.setProperty("--preview-width", `${preview.width || 307}px`);
    previewNode.style.setProperty("--preview-background", preview.background || "#1a1a1a");
    previewNode.style.setProperty("--preview-foreground", preview.foreground || "#f9f9fa");
    previewNode.style.setProperty("--preview-border", preview.border || "rgba(255,255,255,.12)");
  }

  const candidateMap = new Map(candidates.map((item) => [item.id, item]));
  const renderRow = (list, ids, emptyText) => {
    ids.forEach((id) => {
      list.append(createToolbarAction(candidateMap.get(id) || { id, label: id }));
    });
    if (!ids.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = emptyText;
      list.append(empty);
    }
  };
  renderRow(row1List, row1Ids, TEXT.emptyRow1);
  renderRow(row2List, row2Ids, TEXT.emptyRow2);

  const enabledIds = new Set([...row1Ids, ...row2Ids]);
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
  switch (zone.dataset.dropZone) {
    case "row1":
      return document.querySelector("#row1-actions");
    case "row2":
      return document.querySelector("#row2-actions");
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

  if (targetZone === "row1" || targetZone === "row2") {
    moveActionToRow(id, targetZone, Math.max(0, targetIndex));
    return;
  }
  if (targetZone === "available" && sourceZone !== "available") {
    row1Ids = row1Ids.filter((item) => item !== id);
    row2Ids = row2Ids.filter((item) => item !== id);
    markDirty();
  }
  renderQuickActions();
}

/** 将 CSS 颜色转换为颜色选择器接受的十六进制值。 */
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

/** 创建字体大小和排列方式的分段选项。 */
function makeOptions(field, values, labels) {
  const group = document.createElement("div");
  group.className = "segmented";
  values.forEach((value, index) => {
    const button = makeButton(labels[index], "");
    button.dataset.appearanceField = field;
    button.dataset.value = value;
    const selected = appearance?.[field] === value;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.disabled = !appearance;
    group.append(button);
  });
  return group;
}

/** 创建分段选项行。 */
function renderOptionRow(selector, label, field, values, labels) {
  const row = document.querySelector(selector);
  row.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = label;
  row.append(title, makeOptions(field, values, labels));
}

/** 创建颜色选项行。 */
function renderColorRow(selector, label, field) {
  const row = document.querySelector(selector);
  row.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = label;
  const controls = document.createElement("div");
  controls.className = "color-controls";
  const picker = document.createElement("input");
  picker.type = "color";
  picker.dataset.colorPicker = field;
  picker.value = toColorInputValue(appearance?.[field]);
  const input = document.createElement("input");
  input.type = "text";
  input.spellcheck = false;
  input.dataset.colorText = field;
  input.value = appearance?.[field] || "";
  const enabled = !!appearance?.[`${field}Enabled`];
  const toggle = makeButton("", "");
  toggle.classList.add("switch-control");
  toggle.dataset.appearanceToggle = field;
  toggle.classList.toggle("selected", enabled);
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", String(enabled));
  toggle.setAttribute("aria-label", `${label}：${enabled ? TEXT.on : TEXT.off}`);
  toggle.title = enabled ? TEXT.on : TEXT.off;
  const disabled = !appearance || !enabled;
  picker.disabled = disabled;
  input.disabled = disabled;
  toggle.disabled = !appearance;
  controls.append(picker, input, toggle);
  row.append(title, controls);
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

/** 迷你侧栏预览：与真实侧栏使用同一套尺寸变量。 */
function renderLayoutPreview() {
  const box = document.querySelector("#layout-preview");
  if (!box) return;
  if (!tabs) {
    box.replaceChildren();
    return;
  }
  const s = box.style;
  const px = (v) => `${v}px`;
  s.setProperty("--pv-font", px(tabs.fontSizePx));
  s.setProperty("--pv-weight", tabs.titleWeight);
  s.setProperty("--pv-row-h", px(tabs.rowHeight));
  s.setProperty("--pv-gap", px(tabs.rowGap));
  s.setProperty("--pv-radius", px(tabs.rowRadius));
  s.setProperty("--pv-pad-x", px(tabs.rowPadX));
  s.setProperty("--pv-list-pad", px(tabs.listPadX));
  s.setProperty("--pv-indent", px(tabs.indentPx));
  s.setProperty("--pv-icon", px(tabs.iconSize));
  s.setProperty("--pv-icon-gap", px(tabs.iconGap));
  s.setProperty("--pv-pinned", px(tabs.pinnedSize));
  const a = appearance || {};
  if (a.sidebarBackground) s.setProperty("--pv-bg", a.sidebarBackground);
  if (a.normalForeground) s.setProperty("--pv-fg", a.normalForeground);
  if (a.activeBackground) s.setProperty("--pv-active-bg", a.activeBackground);
  if (a.activeForeground) s.setProperty("--pv-active-fg", a.activeForeground);
  if (a.normalBackgroundEnabled && a.normalBackground) s.setProperty("--pv-tab-bg", a.normalBackground);
  else s.removeProperty("--pv-tab-bg");
  box.dataset.activeBold = tabs.activeBold ? "true" : "false";
  box.dataset.titleFade = tabs.titleFade === false ? "false" : "true";
  box.dataset.treeLines = tabs.showTreeLines === false ? "false" : "true";
  box.dataset.treeElbow = tabs.treeLineElbow === false ? "false" : "true";
  s.setProperty(
    "--pv-line",
    `color-mix(in srgb, ${tabs.treeLineColor || "var(--pv-fg)"} ${tabs.treeLineOpacity ?? 28}%, transparent)`
  );

  if (!box.firstChild) {
    const pinned = document.createElement("div");
    pinned.className = "pv-pinned";
    ["#e8663d", "#3d8be8", "#5bbf63"].forEach((c) => {
      const p = document.createElement("span");
      p.className = "pv-pin";
      const i = document.createElement("span");
      i.className = "pv-icon";
      i.style.background = c;
      p.append(i);
      pinned.append(p);
    });
    const list = document.createElement("div");
    list.className = "pv-list";
    const rows = [
      [0, "#f28c28", "parent"],
      [1, "#8b949e", "active"],
      [1, "#3366cc", "discarded"],
      [2, "#4d8ef0", ""],
      [0, "#9b59b6", ""],
    ];
    // 与侧栏 tree-logic.mjs computeTreeGuides 相同的连接线算法（├ └）
    const depths = rows.map((r) => r[0]);
    const guides = [];
    const open = [];
    for (let i = depths.length - 1; i >= 0; i--) {
      const d = depths[i];
      let g = "";
      for (let k = 0; k < d - 1; k++) g += open[k + 1] ? "|" : " ";
      if (d > 0) g += open[d] ? "T" : "L";
      guides[i] = g;
      open.length = d + 1;
      open[d] = true;
    }
    rows.forEach(([depth, color, kind], idx) => {
      const r = document.createElement("div");
      r.className = `pv-row${kind ? ` is-${kind}` : ""}`;
      r.style.setProperty("--depth", String(depth));
      const gbox = document.createElement("span");
      gbox.className = "pv-guides";
      [...guides[idx]].forEach((c, k) => {
        const cls = c === "|" ? ["pv-tg-v"] : c === "T" ? ["pv-tg-v", "pv-tg-h"] : c === "L" ? ["pv-tg-l"] : [];
        for (const name of cls) {
          const el = document.createElement("span");
          el.className = `pv-tg ${name}`;
          el.style.setProperty("--k", String(k));
          gbox.append(el);
        }
      });
      r.append(gbox);
      const i = document.createElement("span");
      i.className = "pv-icon";
      i.style.background = color;
      const t = document.createElement("span");
      t.className = "pv-title";
      t.dataset.idx = String(idx);
      r.append(i, t);
      list.append(r);
    });
    box.append(pinned, list);
  }
  box.querySelectorAll(".pv-title").forEach((t) => {
    t.textContent = TEXT.pvTabs[Number(t.dataset.idx)] || "";
  });
}

/** 渲染外观页中的“侧栏标签布局”表单（写入 tabs 草稿）。 */
function renderLayoutForm() {
  const box = document.querySelector("#layout-form");
  if (!box) return;
  const block = document.querySelector("#layout-block");
  block.hidden = !tabs;
  if (!tabs) return;
  renderModuleForm(
    box,
    MODULE_FORMS.layout,
    tabs,
    (key, value, rerender) => {
      tabs = { ...tabs, [key]: value };
      markDirty();
      if (rerender) renderLayoutForm();
      renderLayoutPreview();
    },
    () => {}
  );
  renderLayoutPreview();
}

/** 绘制 Flarefox 外观草稿和错误状态。 */
function renderAppearance() {
  renderLayoutForm();
  // 字号 / 排列方式预设已由上方像素级布局取代
  const presetsHidden = true;
  document.querySelector("#font-size-row").hidden = presetsHidden;
  document.querySelector("#density-row").hidden = presetsHidden;
  renderOptionRow("#font-size-row", TEXT.fontSize, "fontSize", FONT_SIZES, FONT_SIZES.map((v) => v.toUpperCase()));
  renderOptionRow("#density-row", TEXT.density, "density", DENSITIES, [TEXT.compact, TEXT.normal, TEXT.loose]);
  renderColorRow("#sidebar-background-row", TEXT.sidebarBackground, "sidebarBackground");
  renderColorRow("#normal-foreground-row", TEXT.normalForeground, "normalForeground");
  renderColorRow("#normal-background-row", TEXT.normalBackground, "normalBackground");
  renderColorRow("#foreground-row", TEXT.foreground, "activeForeground");
  renderColorRow("#background-row", TEXT.background, "activeBackground");
  renderColorRow("#hover-background-row", TEXT.hoverBackground, "hoverBackground");

  const status = document.querySelector("#appearance-status");
  status.textContent = appearanceError ? TEXT.appearanceUnavailable : "";
  status.classList.toggle("error", !!appearanceError);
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
    else history = { ...history, [key]: value };
    markDirty();
    if (rerender) renderModules();
  };
  const onAction = (action) => {
    if (action === "open-history") window.location.hash = `open-history-${Date.now()}`;
    else if (action === "sync-now") window.location.hash = `sync-now-${Date.now()}`;
    else if (action === "sync-prefs") window.location.hash = `sync-prefs-${Date.now()}`;
  };
  renderSyncStatus();
  for (const [name, draft] of [
    ["tabs", tabs],
    ["discard", discard],
    ["history", history],
    ["sync", sync],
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
  activeTab = TABS.includes(tab) ? tab : "quick-actions";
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
    (activeTab === "sync" && !syncDefaults);
}

/** 处理按钮排序、外观选择和恢复默认。 */
function handleClick(event) {
  const tabButton = event.target.closest?.("[data-settings-tab]");
  if (tabButton) {
    selectTab(tabButton.dataset.settingsTab);
    return;
  }

  const appearanceButton = event.target.closest?.("[data-appearance-field]");
  if (appearanceButton && appearance) {
    appearance = { ...appearance, [appearanceButton.dataset.appearanceField]: appearanceButton.dataset.value };
    markDirty();
    renderAppearance();
    return;
  }

  const toggleButton = event.target.closest?.("[data-appearance-toggle]");
  if (toggleButton && appearance) {
    const field = toggleButton.dataset.appearanceToggle;
    appearance = { ...appearance, [`${field}Enabled`]: !appearance[`${field}Enabled`] };
    markDirty();
    renderAppearance();
    return;
  }

  if (event.target.id === "reset-button") {
    if (activeTab === "appearance") {
      appearance = { ...(appearanceDefaults || DEFAULT_APPEARANCE) };
      appearanceError = "";
      if (tabs && tabsDefaults) {
        const next = { ...tabs };
        for (const key of LAYOUT_KEYS) next[key] = tabsDefaults[key];
        tabs = next;
        renderModules();
      }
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
    } else if (activeTab === "sync") {
      sync = { ...syncDefaults };
      renderModules();
    } else {
      row1Ids = [...DEFAULT_ROW1_ACTION_IDS];
      row2Ids = [...DEFAULT_QUICK_ACTION_IDS];
      renderQuickActions();
    }
    markDirty();
  }
}

/** 同步颜色输入框到外观草稿。 */
function handleInput(event) {
  if (!appearance) return;
  const field = event.target.dataset?.colorText || event.target.dataset?.colorPicker;
  if (!field) return;
  appearance = { ...appearance, [field]: event.target.value };
  markDirty();
  renderLayoutPreview();

  if (event.target.dataset.colorPicker) {
    const textInput = document.querySelector(`[data-color-text="${field}"]`);
    if (textInput) textInput.value = event.target.value;
  }
}

/** 把草稿交给浏览器外壳保存。 */
function applySettings() {
  const button = document.querySelector("#apply-button");
  const status = document.querySelector("#save-status");
  button.disabled = true;
  status.classList.remove("error");
  status.textContent = "";
  window.location.hash = `apply=${encodeURIComponent(
    JSON.stringify({ row1Ids, row2Ids, appearance, tabs, discard, history, sync, requestId: Date.now() })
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
  }));
  row1Ids = Array.from(state.rows?.row1 || DEFAULT_ROW1_ACTION_IDS);
  row2Ids = Array.from(state.rows?.row2 || DEFAULT_QUICK_ACTION_IDS);
  appearance = state.appearance ? { ...state.appearance } : null;
  appearanceDefaults = state.appearanceDefaults ? { ...state.appearanceDefaults } : { ...DEFAULT_APPEARANCE };
  appearanceError = state.appearanceError || "";
  preview = state.preview ? { ...state.preview } : null;
  discard = state.discard ? { ...state.discard } : null;
  discardDefaults = state.discardDefaults || null;
  history = state.history ? { ...state.history } : null;
  historyDefaults = state.historyDefaults || null;
  sync = state.sync ? { enabled: state.sync.enabled !== false } : null;
  syncDefaults = state.syncDefaults || null;
  syncStatus = state.sync?.status || null;
  tabs = state.tabs ? { ...state.tabs } : null;
  tabsDefaults = state.tabsDefaults || null;
  renderQuickActions();
  renderAppearance();
  renderModules();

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
  document.querySelector('[data-settings-tab="quick-actions"]').textContent = TEXT.quickActions;
  document.querySelector('[data-settings-tab="appearance"]').textContent = TEXT.appearance;
  document.querySelector('[data-settings-tab="tabs"]').textContent = TEXT.tabsTab;
  document.querySelector('[data-settings-tab="discard"]').textContent = TEXT.discardTab;
  document.querySelector('[data-settings-tab="history"]').textContent = TEXT.historyTab;
  document.querySelector('[data-settings-tab="sync"]').textContent = TEXT.syncTab;
  document.querySelector("#preview-title").textContent = TEXT.previewTitle;
  document.querySelector("#preview-hint").textContent = TEXT.previewHint;
  document.querySelector("#available-title").textContent = TEXT.available;
  document.querySelector("#available-hint").textContent = TEXT.availableHint;
  document.querySelector("#appearance-heading").textContent = TEXT.appearanceHeading;
  document.querySelector("#appearance-hint").textContent = TEXT.appearanceHint;
  document.querySelector("#layout-heading").textContent = TEXT.layoutHeading;
  document.querySelector("#layout-preview-label").textContent = TEXT.layoutPreview;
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
  selectTab("quick-actions");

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
