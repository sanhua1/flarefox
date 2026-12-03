/* Flarefox settings: "top-bar panels" editor (Appearance → Sidebar elements).
 *
 * Two lists: panels shown in the sidebar top bar (ordered) and panels that can be added.
 * Drag within / between the lists, or click the ＋ / － button. "Tabs" always stays shown.
 * Writes the `topPanels` string of the tabs draft (see sidebar/panel-logic.mjs); the list of
 * available panels comes from the browser (state.sidebarPanels → window.flarefoxSidebarPanels).
 * Exposed to the classic scripts as window.flarefoxRenderPanelChoices (used by settings-modules.js).
 * Also exposes window.flarefoxDerivePalette (modules/appearance-palette.mjs) for the preview colors.
 */

import { TABS_KEY, buildPanelChoices, applyPanelChoices } from "./sidebar/panel-logic.mjs";
import {
  CORE_COLOR_SLOTS,
  ADVANCED_COLOR_SLOTS,
  COLOR_SLOTS,
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  resolveFlarefoxPalette,
  buildThemeDefaults,
  getColorAlphaPercent,
  setColorRgb,
  setColorAlphaPercent,
} from "./modules/appearance-palette.mjs";

// 预览与设置页配色与浏览器层共用同一套解析与推算规则（settings.js 是经典脚本，经 window 取用）
window.flarefoxPalette = Object.freeze({
  CORE_COLOR_SLOTS,
  ADVANCED_COLOR_SLOTS,
  COLOR_SLOTS,
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  resolveFlarefoxPalette,
  buildThemeDefaults,
  getColorAlphaPercent,
  setColorRgb,
  setColorAlphaPercent,
});

const TEXT = {
  zh: { shown: "顶栏显示", available: "可添加", empty: "（拖到这里）", add: "添加到顶栏", remove: "从顶栏移除", fixed: "标签页始终显示" },
  en: { shown: "In the top bar", available: "Available", empty: "(drop here)", add: "Add to the top bar", remove: "Remove from the top bar", fixed: "Tabs are always shown" },
};

let dragKey = "";

function panelList() {
  return Array.isArray(window.flarefoxSidebarPanels) ? window.flarefoxSidebarPanels : [];
}

function makeItem(panel, shown, t, onToggle) {
  const li = document.createElement("li");
  li.className = "panel-choice";
  li.dataset.key = panel.key;
  li.draggable = true;
  const grip = document.createElement("span");
  grip.className = "panel-choice-grip";
  grip.textContent = "⠿";
  const img = document.createElement("img");
  img.className = "panel-choice-icon";
  img.alt = "";
  if (panel.icon) img.src = panel.icon;
  img.classList.toggle("is-bitmap", Boolean(panel.icon) && !/^chrome:/i.test(panel.icon));
  const name = document.createElement("span");
  name.className = "panel-choice-label";
  name.textContent = panel.label || panel.key;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "panel-choice-toggle";
  if (panel.key === TABS_KEY) {
    btn.disabled = true;
    btn.textContent = "•";
    btn.title = t.fixed;
  } else {
    btn.textContent = shown ? "－" : "＋";
    btn.title = shown ? t.remove : t.add;
    btn.addEventListener("click", () => onToggle(panel.key));
  }
  li.append(grip, img, name, btn);
  return li;
}

/** Insert index inside `list` for a pointer at clientY (between item midpoints). */
function dropIndex(list, clientY) {
  const items = Array.from(list.querySelectorAll(":scope > .panel-choice:not(.is-dragging)"));
  for (let i = 0; i < items.length; i++) {
    const r = items[i].getBoundingClientRect();
    if (clientY < r.top + r.height / 2) return { index: i, before: items[i] };
  }
  return { index: items.length, before: null };
}

/**
 * Render into `container`. `value` = current topPanels string; `onChange(next)` gets the new string.
 */
function renderPanelChoices(container, value, onChange, { isZh = true, disabled = false } = {}) {
  const t = isZh ? TEXT.zh : TEXT.en;
  const panels = panelList();
  const byKey = new Map(panels.map((p) => [p.key, p]));
  const keys = panels.map((p) => p.key);
  const choices = buildPanelChoices(value, keys);
  const commit = (next) => onChange(applyPanelChoices(value, next, keys));

  const toggle = (key) => {
    commit(choices.map((c) => (c.key === key ? { ...c, shown: !c.shown } : c)));
  };

  const wrap = document.createElement("div");
  wrap.className = "panel-choices";
  wrap.classList.toggle("is-disabled", disabled);

  const lists = {};
  for (const group of ["shown", "available"]) {
    const box = document.createElement("div");
    box.className = "panel-choice-group";
    const h = document.createElement("div");
    h.className = "panel-choice-heading";
    h.textContent = t[group];
    const list = document.createElement("ol");
    list.className = "panel-choice-list";
    list.dataset.group = group;
    list.dataset.empty = t.empty;
    for (const c of choices) {
      if (c.shown !== (group === "shown")) continue;
      const panel = byKey.get(c.key);
      if (panel) list.append(makeItem(panel, c.shown, t, toggle));
    }
    box.append(h, list);
    wrap.append(box);
    lists[group] = list;
  }

  const marker = document.createElement("li");
  marker.className = "panel-choice-marker";

  if (!disabled) {
    wrap.addEventListener("dragstart", (e) => {
      const li = e.target?.closest?.(".panel-choice");
      if (!li) return;
      dragKey = li.dataset.key;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/x-flarefox-panel", dragKey);
      requestAnimationFrame(() => li.classList.add("is-dragging"));
    });
    wrap.addEventListener("dragend", () => {
      dragKey = "";
      marker.remove();
      wrap.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
    });
    for (const list of Object.values(lists)) {
      list.addEventListener("dragover", (e) => {
        if (!dragKey) return;
        // 标签页不能移到“可添加”
        if (dragKey === TABS_KEY && list.dataset.group !== "shown") return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const { before } = dropIndex(list, e.clientY);
        if (marker.parentNode !== list || marker.nextSibling !== before) list.insertBefore(marker, before);
      });
      list.addEventListener("drop", (e) => {
        if (!dragKey) return;
        e.preventDefault();
        const key = dragKey;
        const { index } = dropIndex(list, e.clientY);
        marker.remove();
        const toShown = list.dataset.group === "shown";
        const moved = choices.find((c) => c.key === key);
        if (!moved) return;
        const shown = choices.filter((c) => c.shown && c.key !== key);
        const hidden = choices.filter((c) => !c.shown && c.key !== key);
        const target = toShown ? shown : hidden;
        target.splice(index, 0, { key, shown: toShown || key === TABS_KEY });
        commit([...shown, ...hidden]);
      });
    }
  }

  container.append(wrap);
}

window.flarefoxRenderPanelChoices = renderPanelChoices;
