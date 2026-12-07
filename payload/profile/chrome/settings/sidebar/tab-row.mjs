/* Flarefox: shared DOM builders for the tree-tabs sidebar.
 *
 * 纯 DOM、零特权 API：真实侧栏（sidebar.mjs）与设置页里的实时预览（preview.mjs）共用同一份
 * 行结构、class 规则和布局变量写入逻辑，保证预览与真实侧栏像素级一致。
 */

import { annotateFavicon } from "chrome://flarefox/content/sidebar/favicon-tone.mjs";

export const FALLBACK_FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
      '<circle cx="8" cy="8" r="5.5" fill="none" stroke="#888" stroke-width="1.3"/>' +
      '<ellipse cx="8" cy="8" rx="2.5" ry="5.5" fill="none" stroke="#888" stroke-width="1.1"/>' +
      '<path d="M2.6 8h10.8" stroke="#888" stroke-width="1.1"/>' +
      "</svg>"
  );

/** 网站图标：显式图标优先，其次 Firefox 的 page-icon: 协议，最后兜底地球图标。 */
export function resolveFavicon(node) {
  if (node.icon) return node.icon;
  if (node.url && /^https?:/.test(node.url)) {
    return `page-icon:${node.url}`;
  }
  return FALLBACK_FAVICON;
}

/** 创建一行标签（str: { dropChildBadge, fold, mute, close, closeTree }）。 */
export function createTabRowElement(doc, str) {
  const row = doc.createElement("div");
  row.className = "tab-row";
  row.setAttribute("role", "treeitem");
  row.dataset.dropBadge = str.dropChildBadge;

  const twisty = doc.createElement("button");
  twisty.type = "button";
  twisty.className = "twisty-btn";
  twisty.title = str.fold;
  twisty.dataset.action = "fold";
  twisty.innerHTML =
    '<svg class="twisty-icon" viewBox="0 0 10 10" aria-hidden="true">' +
    '<path d="M2 3.2L5 6.8L8 3.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
    "</svg>";

  const favWrap = doc.createElement("span");
  favWrap.className = "fav-wrap";
  const favImg = doc.createElement("img");
  favImg.className = "fav-img";
  favImg.alt = "";
  favImg.draggable = false;
  favImg.decoding = "async";
  favImg.addEventListener("error", () => {
    if (favImg.src !== FALLBACK_FAVICON) favImg.src = FALLBACK_FAVICON;
  });
  const spinner = doc.createElement("span");
  spinner.className = "fav-spinner";
  favWrap.append(favImg, spinner);

  const title = doc.createElement("span");
  title.className = "tab-title";

  const badge = doc.createElement("span");
  badge.className = "branch-badge";

  const audioBtn = doc.createElement("button");
  audioBtn.type = "button";
  audioBtn.className = "audio-btn";
  audioBtn.title = str.mute;
  audioBtn.dataset.action = "mute";
  audioBtn.innerHTML =
    '<svg class="icon-sm" viewBox="0 0 16 16" aria-hidden="true">' +
    '<path d="M3 6.2h2.4L8.6 3.5v9L5.4 9.8H3z" fill="currentColor"/>' +
    '<path class="audio-wave" d="M10.8 5.6a3.4 3.4 0 0 1 0 4.8M12.5 3.9a5.8 5.8 0 0 1 0 8.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" fill="none"/>' +
    '<path class="audio-mute" d="M10.8 6l3.4 4M14.2 6l-3.4 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none"/>' +
    "</svg>";

  const closeBtn = doc.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "close-btn";
  closeBtn.title = str.close;
  closeBtn.dataset.action = "close";
  closeBtn.innerHTML =
    '<svg class="icon-sm" viewBox="0 0 16 16" aria-hidden="true">' +
    '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>' +
    "</svg>";

  // 关闭此标签及全部子标签（只在有子标签的行显示，见 sidebar.css .close-tree-btn）
  const closeTreeBtn = doc.createElement("button");
  closeTreeBtn.type = "button";
  closeTreeBtn.className = "close-tree-btn";
  closeTreeBtn.title = str.closeTree || "";
  closeTreeBtn.dataset.action = "close-tree";
  closeTreeBtn.innerHTML =
    '<svg class="icon-sm" viewBox="0 0 16 16" aria-hidden="true">' +
    // 叠在一起的两个方框 + ×：“关闭一叠（这一枝）”，与普通关闭按钮的 × 区分开
    '<path d="M5.2 2.6h7a1.2 1.2 0 0 1 1.2 1.2v7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" fill="none"/>' +
    '<rect x="2.6" y="5.2" width="8.2" height="8.2" rx="1.4" stroke="currentColor" stroke-width="1.3" fill="none"/>' +
    '<path d="M5 7.6l3.4 3.4M8.4 7.6L5 11" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" fill="none"/>' +
    "</svg>";

  // 树形连接线容器（每条线是独立的 1px 边框元素：对齐整数设备像素，粗细一致）
  const guides = doc.createElement("span");
  guides.className = "tree-guides";
  guides.setAttribute("aria-hidden", "true");

  row.append(guides, twisty, favWrap, title, badge, audioBtn, closeTreeBtn, closeBtn);
  row._refs = { favImg, title, badge, audioBtn, guides };
  row._guides = "";
  return row;
}

/** 按连接线描述串重建该行的线条元素（描述串不变时零 DOM 操作）。 */
export function renderGuides(row, spec) {
  if (row._guides === spec) return;
  row._guides = spec;
  const box = row._refs.guides;
  const doc = row.ownerDocument;
  const frag = doc.createDocumentFragment();
  for (let k = 0; k < spec.length; k++) {
    const c = spec[k];
    if (c === " ") continue;
    const add = (cls) => {
      const el = doc.createElement("span");
      el.className = `tg ${cls}`;
      el.style.setProperty("--k", String(k));
      frag.append(el);
    };
    if (c === "|") add("tg-v");
    else if (c === "T") {
      add("tg-v");
      add("tg-h");
    } else if (c === "L") add("tg-l");
  }
  box.replaceChildren(frag);
}

/**
 * 把标签节点状态写入行元素（差量更新，值不变时不碰 DOM）。
 * opts: { isSearching, guide, extraClass, markPrefix, newTabLabel }
 */
export function updateTabRow(row, node, opts = {}) {
  const { isSearching = false, guide = "", extraClass = "", markPrefix = "", newTabLabel = "" } = opts;
  const { favImg, title, badge, audioBtn } = row._refs;
  renderGuides(row, guide);
  const depth = isSearching ? 0 : node.renderDepth;

  row.dataset.tabId = node.id;
  if (row._depth !== depth) {
    row._depth = depth;
    row.style.setProperty("--depth", String(depth));
  }
  row.setAttribute("aria-level", String(node.depth + 1));
  row.setAttribute("aria-selected", node.active ? "true" : "false");

  const nextClass =
    "tab-row" +
    (node.active ? " is-active" : "") +
    (node.busy ? " is-busy" : "") +
    (node.discarded ? " is-discarded" : "") +
    (!isSearching && node.folded ? " is-folded" : "") +
    (!isSearching && node.hasChildren ? " has-children" : "") +
    (depth > 0 ? " has-depth" : "") +
    (node.soundPlaying ? " is-audible" : "") +
    (node.muted ? " is-muted" : "") +
    (node.multiselected ? " is-multiselected" : "") +
    (extraClass ? ` ${extraClass}` : "");

  if (row.className !== nextClass) row.className = nextClass;

  const favSrc = resolveFavicon(node);
  if (favImg.dataset.src !== favSrc) {
    favImg.dataset.src = favSrc;
    favImg.src = favSrc;
    annotateFavicon(favImg);
  }

  const displayTitle = markPrefix + (node.title || node.url || newTabLabel);
  if (title.textContent !== displayTitle) {
    title.textContent = displayTitle;
  }

  const tooltip = node.url && node.url !== node.title ? `${node.title}\n${node.url}` : node.title;
  if (row.title !== tooltip) row.title = tooltip;

  if (!isSearching && node.folded && node.branchCount > 0) {
    const countText = String(node.branchCount);
    if (badge.textContent !== countText) badge.textContent = countText;
  }

  const wave = audioBtn.querySelector(".audio-wave");
  const mute = audioBtn.querySelector(".audio-mute");
  if (wave && mute) {
    wave.style.display = node.muted ? "none" : "";
    mute.style.display = node.muted ? "" : "none";
  }
}

/** 创建固定标签方块。 */
export function createPinnedItem(doc) {
  const item = doc.createElement("div");
  item.className = "pinned-item";
  const img = doc.createElement("img");
  img.className = "fav-img";
  img.alt = "";
  img.draggable = false;
  img.addEventListener("error", () => {
    if (img.src !== FALLBACK_FAVICON) img.src = FALLBACK_FAVICON;
  });
  const dot = doc.createElement("span");
  dot.className = "pinned-audio-dot";
  item.append(img, dot);
  return item;
}

/** 把固定标签状态写入方块。 */
export function updatePinnedItem(item, node, extraClass = "") {
  item.dataset.tabId = node.id;
  item.title = node.url && node.url !== node.title ? `${node.title}\n${node.url}` : node.title;
  item.className =
    "pinned-item" +
    (node.active ? " is-active" : "") +
    (node.discarded ? " is-discarded" : "") +
    (node.muted ? " is-muted" : "") +
    (node.multiselected ? " is-multiselected" : "") +
    (extraClass ? ` ${extraClass}` : "");

  const img = item.firstElementChild;
  const favSrc = resolveFavicon(node);
  if (img.dataset.src !== favSrc) {
    img.dataset.src = favSrc;
    img.src = favSrc;
    annotateFavicon(img);
  }
  const dot = item.lastElementChild;
  dot.hidden = !(node.soundPlaying || node.muted);
}

/** 把侧栏标签设置（FlarefoxTabs.readTabsSettings 结构）写成根节点的 data-* 与 CSS 变量。 */
export function applyTabsSettingsToRoot(elApp, settings) {
  elApp.dataset.density = settings.density || "compact";
  elApp.dataset.fontSize = settings.fontSize || "m";
  elApp.dataset.closeBtn = settings.showCloseBtn || "hover";
  elApp.dataset.closeTreeBtn = settings.showCloseTreeBtn === false ? "false" : "true";
  elApp.dataset.treeLines = settings.showTreeLines ? "true" : "false";
  const st = elApp.style;
  const px = (v, d) => `${Number.isFinite(v) ? v : d}px`;
  st.setProperty("--sb-indent", px(settings.indentPx, 14));
  st.setProperty("--sb-font-size", px(settings.fontSizePx, 13));
  st.setProperty("--sb-row-height", px(settings.rowHeight, 28));
  st.setProperty("--sb-row-gap", px(settings.rowGap, 1));
  st.setProperty("--sb-radius", px(settings.rowRadius, 5));
  st.setProperty("--sb-row-pad-x", px(settings.rowPadX, 6));
  st.setProperty("--sb-icon-size", px(settings.iconSize, 16));
  st.setProperty("--sb-icon-gap", px(settings.iconGap, 6));
  st.setProperty("--sb-list-pad-x", px(settings.listPadX, 4));
  st.setProperty("--sb-pinned-size", px(settings.pinnedSize, 30));
  st.setProperty("--sb-title-weight", settings.titleWeight || "400");
  st.setProperty(
    "--sb-tree-line",
    `color-mix(in srgb, ${settings.treeLineColor || "var(--sb-fg)"} ${settings.treeLineOpacity ?? 28}%, transparent)`
  );
  elApp.dataset.activeBold = settings.activeBold ? "true" : "false";
  elApp.dataset.titleFade = settings.titleFade === false ? "false" : "true";
  elApp.dataset.treeElbow = settings.treeLineElbow === false ? "false" : "true";
  elApp.dataset.newTabPos = settings.newTabBtnPos === "bottom" ? "bottom" : "inline";
  elApp.dataset.newTabMode = ["child", "root", "both"].includes(settings.newTabBtnMode) ? settings.newTabBtnMode : "both";
}

/** 新建标签按钮组（#inline-new-tab / #bottom-new-tab 里的 [data-new-tab] 按钮）的提示文字。 */
export function localizeNewTabButtons(root, str) {
  for (const btn of root.querySelectorAll(".new-tab-bar [data-new-tab]")) {
    btn.title = btn.dataset.newTab === "root" ? str.newTabRoot : str.newTabChild;
  }
}
