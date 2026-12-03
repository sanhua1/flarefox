/* Flarefox: top-bar panel buttons, shared by the real sidebar (sidebar.mjs) and the settings
 * page preview (preview.mjs) so both look identical.
 *
 * The "tabs" (with the tab count badge) and "bookmarks" buttons come from sidebar.html and are
 * reused (callers keep references to them); other panels get a button with the sidebar's own icon.
 */

const cache = new WeakMap(); // container -> Map(key -> pill element)

function pillCache(container) {
  let map = cache.get(container);
  if (!map) {
    map = new Map();
    for (const el of container.querySelectorAll(":scope > .panel-pill[data-panel]")) {
      map.set(el.dataset.panel, el);
    }
    cache.set(container, map);
  }
  return map;
}

function createPill(doc, key, panel) {
  const pill = doc.createElement("div");
  pill.className = "panel-pill";
  pill.dataset.panel = key;
  pill.setAttribute("role", "tab");
  const img = doc.createElement("img");
  img.className = "ff-icon";
  img.alt = "";
  pill.append(img);
  updatePill(pill, panel);
  return pill;
}

function updatePill(pill, panel) {
  pill.title = panel?.label || pill.dataset.panel;
  const img = pill.querySelector(":scope > img");
  if (!img) return;
  const icon = panel?.icon || "chrome://browser/skin/sidebars.svg";
  if (img.getAttribute("src") !== icon) img.src = icon;
  // 扩展图标是彩色位图，不套用 context-fill 着色
  img.classList.toggle("ext-icon", !/^chrome:/i.test(icon));
}

/**
 * Show the buttons for `keys` in order.
 * panels: Map(key -> { label, icon }) — keys missing from it are skipped (except tabs / bookmarks).
 */
export function renderPanelPills(container, keys, panels) {
  if (!container) return;
  const map = pillCache(container);
  const doc = container.ownerDocument;
  const wanted = [];
  for (const key of keys || []) {
    const panel = panels?.get?.(key);
    let pill = map.get(key);
    if (!pill) {
      if (!panel) continue;
      pill = createPill(doc, key, panel);
      map.set(key, pill);
    } else if (panel && key !== "tabs" && key !== "bookmarks") {
      updatePill(pill, panel);
    }
    wanted.push(pill);
  }
  const keep = new Set(wanted);
  for (const el of Array.from(container.children)) {
    if (!keep.has(el)) el.remove();
  }
  wanted.forEach((pill, i) => {
    if (container.children[i] !== pill) container.insertBefore(pill, container.children[i] || null);
  });
}

/** Highlight the button of the current panel. */
export function markSelectedPill(container, key) {
  if (!container) return;
  for (const el of container.querySelectorAll(":scope > .panel-pill")) {
    const on = el.dataset.panel === key;
    el.classList.toggle("is-selected", on);
    el.setAttribute("aria-selected", on ? "true" : "false");
  }
}
