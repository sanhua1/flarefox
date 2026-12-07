/* Flarefox: bookmarks panel of the native sidebar (UI only; data/actions in FlarefoxBookmarks.sys.mjs).
 *
 * - Tree of Firefox's own bookmark roots, folders remember expanded state (local pref).
 * - Same row look as the tabs panel (shared CSS variables, tree guide lines).
 * - Native context menu, native drag & drop flavours (drag out to the toolbar / pages works too).
 * - Also receives tabs dragged from the tabs panel (pointer drag engine in sidebar.mjs).
 */

import { annotateFavicon } from "chrome://flarefox/content/sidebar/favicon-tone.mjs";

const Bm = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxBookmarks.sys.mjs");
const {
  indexTree,
  flattenVisible,
  ancestorGuids,
  isSelfOrDescendant,
  searchTree,
  dropZoneFor,
  computeInsertion,
  toggleAllExpanded,
  pruneExpanded,
} = ChromeUtils.importESModule("chrome://flarefox/content/sidebar/bookmarks-logic.mjs");
const { computeTreeGuides } = ChromeUtils.importESModule("chrome://flarefox/content/sidebar/tree-logic.mjs");

const ICON = {
  folder: "chrome://global/skin/icons/folder.svg",
  toolbar: "chrome://browser/skin/places/bookmarksToolbar.svg",
  menu: "chrome://browser/skin/places/bookmarksMenu.svg",
  query: "chrome://browser/skin/places/folder-smart.svg",
};
const ROOT_ICON = {
  toolbar_____: ICON.toolbar,
  menu________: ICON.menu,
};
const HOVER_EXPAND_MS = 600;
const EDGE_PX = 40;

/**
 * @param {object} o
 * @param {Window} o.topWin          browser window
 * @param {object} o.STR             localized strings (see sidebar.mjs)
 * @param {HTMLElement} o.viewport   scroll container
 * @param {HTMLElement} o.list       rows container (#bookmarks-view, used by native "Show in folder")
 * @param {HTMLElement} o.empty      empty-state element
 * @param {string} o.fallbackFavicon
 * @param {() => {urls:Set<string>, activeUrl:string}} o.getOpenUrls
 */
export function createBookmarksPanel(o) {
  const { topWin, STR, viewport, list, empty } = o;

  let roots = [];
  let byGuid = new Map();
  let expanded = new Set(Bm.readUiState().expanded);
  let query = "";
  let rows = []; // what is rendered: { node, depth, expanded, hasChildren, path? }
  let active = false;
  let loaded = false;
  let pendingReveal = "";
  let revealedGuid = "";
  let revealTimer = 0;
  let unsubscribeTree = null;
  const rowEls = new Map(); // guid -> element

  const persist = () => Bm.saveUiState({ expanded: [...expanded] });

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  function iconFor(node) {
    if (node.kind === "folder") return ROOT_ICON[node.guid] || ICON.folder;
    if (node.isQuery) return ICON.query;
    if (node.url && /^https?:/.test(node.url)) return `page-icon:${node.url}`;
    return o.fallbackFavicon;
  }

  function createRow() {
    const row = document.createElement("div");
    row.className = "tab-row bm-row";
    row.setAttribute("role", "treeitem");
    row.draggable = true;
    row.dataset.dropBadge = STR.bmDropInside;
    const guides = document.createElement("span");
    guides.className = "tree-guides";
    guides.setAttribute("aria-hidden", "true");
    const favWrap = document.createElement("span");
    favWrap.className = "fav-wrap";
    const img = document.createElement("img");
    img.className = "fav-img";
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.addEventListener("error", () => {
      if (img.src !== o.fallbackFavicon) img.src = o.fallbackFavicon;
    });
    favWrap.append(img);
    const text = document.createElement("span");
    text.className = "tab-title bm-text";
    const title = document.createElement("span");
    title.className = "bm-title";
    const path = document.createElement("span");
    path.className = "bm-path";
    text.append(title, path);
    const count = document.createElement("span");
    count.className = "bm-count";
    const sep = document.createElement("span");
    sep.className = "bm-sep-line";
    row.append(guides, favWrap, text, count, sep);
    row._refs = { guides, img, title, path, count };
    row._guides = "";
    return row;
  }

  function renderGuides(row, spec) {
    if (row._guides === spec) return;
    row._guides = spec;
    const frag = document.createDocumentFragment();
    for (let k = 0; k < spec.length; k++) {
      const c = spec[k];
      if (c === " ") continue;
      const add = (cls) => {
        const el = document.createElement("span");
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
    row._refs.guides.replaceChildren(frag);
  }

  function updateRow(row, r, guide, open) {
    const n = r.node;
    const { img, title, path, count } = row._refs;
    renderGuides(row, guide);
    row.dataset.guid = n.guid;
    row.style.setProperty("--depth", String(r.depth));
    row.setAttribute("aria-level", String(r.depth + 1));
    if (n.kind === "folder") row.setAttribute("aria-expanded", r.expanded ? "true" : "false");
    else row.removeAttribute("aria-expanded");
    const isRoot = n.parentGuid === "root________";
    const cls =
      "tab-row bm-row" +
      ` bm-${n.kind}` +
      (isRoot ? " bm-root" : "") +
      (r.expanded ? " is-expanded" : "") +
      (r.depth > 0 ? " has-depth" : "") +
      (n.url && open.urls.has(n.url) ? " is-open" : "") +
      (n.url && n.url === open.activeUrl ? " is-current" : "") +
      (n.guid === revealedGuid ? " is-revealed" : "") +
      (row._dropCls ? ` ${row._dropCls}` : "");
    if (row.className !== cls) row.className = cls;
    row.draggable = !isRoot;

    if (n.kind === "separator") {
      title.textContent = "";
      path.textContent = "";
      count.textContent = "";
      row.title = "";
      return;
    }
    const src = iconFor(n);
    if (img.dataset.src !== src) {
      img.dataset.src = src;
      img.src = src;
      annotateFavicon(img);
    }
    const t = n.title || n.url || (n.kind === "folder" ? STR.bmUntitledFolder : "");
    if (title.textContent !== t) title.textContent = t;
    const p = r.path || "";
    if (path.textContent !== p) path.textContent = p;
    path.hidden = !p;
    const c = n.kind === "folder" && !r.expanded && n.children?.length ? String(n.children.length) : "";
    if (count.textContent !== c) count.textContent = c;
    const tip = n.kind === "bookmark" ? (n.url && n.url !== t ? `${t}\n${n.url}` : t) : t;
    if (row.title !== tip) row.title = tip;
  }

  function render() {
    if (!active) return;
    const searching = query.trim().length > 0;
    rows = searching
      ? searchTree(roots, query).map((m) => ({ node: m.node, depth: 0, expanded: false, hasChildren: false, path: m.path }))
      : flattenVisible(roots, expanded);
    const guides = searching ? null : computeTreeGuides(rows.map((r) => r.depth));
    const open = o.getOpenUrls();
    const keep = new Set();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      keep.add(r.node.guid);
      let el = rowEls.get(r.node.guid);
      if (!el) {
        el = createRow();
        rowEls.set(r.node.guid, el);
      }
      updateRow(el, r, guides ? guides[i] : "", open);
      if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null);
    }
    while (list.children.length > rows.length) list.lastElementChild.remove();
    for (const [g, el] of rowEls) {
      if (!keep.has(g)) {
        el.remove();
        rowEls.delete(g);
      }
    }
    empty.hidden = !loaded || rows.length > 0;
    empty.textContent = searching ? STR.bmNoResults : STR.bmEmpty;
    if (pendingReveal && loaded) doReveal(pendingReveal);
  }

  function rowFor(el) {
    const g = el?.closest?.(".bm-row[data-guid]")?.dataset.guid;
    if (!g) return null;
    return rows.find((r) => r.node.guid === g) || null;
  }

  // -------------------------------------------------------------------------
  // Expand / reveal
  // -------------------------------------------------------------------------

  function setExpanded(guid, open) {
    if (open) expanded.add(guid);
    else expanded.delete(guid);
    persist();
    render();
  }

  function doReveal(guid) {
    if (!byGuid.has(guid)) {
      pendingReveal = loaded ? "" : guid;
      return;
    }
    pendingReveal = "";
    if (query) {
      query = "";
      o.onQueryReset?.();
    }
    for (const g of ancestorGuids(byGuid, guid)) expanded.add(g);
    persist();
    revealedGuid = guid;
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      revealedGuid = "";
      render();
    }, 1600);
    render();
    rowEls.get(guid)?.scrollIntoView({ block: "center" });
  }

  // Native "Show in folder" (controller.js) calls this on #bookmarks-view.
  list.selectItems = (guids) => {
    const g = guids?.[0];
    if (!g) return;
    Bm.setPanel(topWin, "bookmarks");
    doReveal(g);
  };

  // -------------------------------------------------------------------------
  // Mouse
  // -------------------------------------------------------------------------

  viewport.addEventListener("click", (e) => {
    if (e.button !== 0) return;
    const r = rowFor(e.target);
    if (!r) return;
    const n = r.node;
    if (n.kind === "folder") {
      if (query) {
        doReveal(n.guid);
        setExpanded(n.guid, true);
      } else {
        setExpanded(n.guid, !expanded.has(n.guid));
      }
    } else if (n.kind === "bookmark") {
      Bm.openBookmark(topWin, n, e);
    }
  });

  viewport.addEventListener("auxclick", (e) => {
    if (e.button !== 1) return;
    const r = rowFor(e.target);
    if (r?.node.kind === "bookmark") {
      e.preventDefault();
      Bm.openBookmark(topWin, r.node, e);
    }
  });

  viewport.addEventListener("mousedown", (e) => {
    if (e.button === 1) e.preventDefault(); // no autoscroll
  });

  viewport.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const r = rowFor(e.target);
    Bm.openContextMenu(topWin, r ? r.node : null, e.screenX, e.screenY);
  });

  // -------------------------------------------------------------------------
  // HTML5 drag & drop (bookmarks inside the panel, links / tabs from outside)
  // -------------------------------------------------------------------------

  const dropLine = document.createElement("div");
  dropLine.className = "drop-line no-anim";
  viewport.append(dropLine);
  let dragGuid = "";
  let dropTarget = null; // { row, zone, el }
  let hoverTimer = 0;
  let hoverGuid = "";
  let edgeRaf = 0;
  let edgeSpeed = 0;

  function clearHover() {
    clearTimeout(hoverTimer);
    hoverTimer = 0;
    hoverGuid = "";
  }

  function setDropVisual(target) {
    const prevEl = dropTarget?.el;
    if (prevEl && (!target || prevEl !== target.el || target.zone !== "inside")) {
      prevEl._dropCls = "";
      prevEl.classList.remove("drop-inside");
    }
    dropTarget = target;
    if (!target) {
      dropLine.classList.remove("is-shown");
      return;
    }
    if (target.zone === "inside") {
      target.el._dropCls = "drop-inside";
      target.el.classList.add("drop-inside");
      dropLine.classList.remove("is-shown");
      return;
    }
    const el = target.el;
    const ins = computeInsertion(target.row, target.zone);
    const depth = ins.parentGuid === target.row.node.guid ? target.row.depth + 1 : target.row.depth;
    const y = target.zone === "before" ? el.offsetTop - 1 : el.offsetTop + el.offsetHeight + 1;
    const cs = getComputedStyle(el);
    const padX = parseFloat(cs.getPropertyValue("--sb-row-pad-x")) || 6;
    const indent = parseFloat(cs.getPropertyValue("--sb-indent")) || 14;
    const x = el.offsetLeft + padX + depth * indent;
    dropLine.style.transform = `translate(${x}px, ${y - 1}px)`;
    dropLine.style.width = `${Math.max(24, el.offsetLeft + el.offsetWidth - x - 4)}px`;
    dropLine.classList.add("is-shown");
  }

  function stopEdgeScroll() {
    edgeSpeed = 0;
    if (edgeRaf) cancelAnimationFrame(edgeRaf);
    edgeRaf = 0;
  }

  function updateEdgeScroll(clientY) {
    const r = viewport.getBoundingClientRect();
    let s = 0;
    if (clientY < r.top + EDGE_PX) s = -Math.pow((r.top + EDGE_PX - clientY) / EDGE_PX, 2) * 14;
    else if (clientY > r.bottom - EDGE_PX) s = Math.pow((clientY - (r.bottom - EDGE_PX)) / EDGE_PX, 2) * 14;
    edgeSpeed = Math.max(-18, Math.min(18, s));
    if (edgeSpeed && !edgeRaf) {
      const step = () => {
        if (!edgeSpeed) {
          edgeRaf = 0;
          return;
        }
        viewport.scrollTop += edgeSpeed;
        edgeRaf = requestAnimationFrame(step);
      };
      edgeRaf = requestAnimationFrame(step);
    } else if (!edgeSpeed) stopEdgeScroll();
  }

  /** Target under the pointer, or null. `draggingGuid` = internal bookmark being moved. */
  function targetAt(clientX, clientY, draggingGuid) {
    let el = document.elementFromPoint(clientX, clientY)?.closest?.(".bm-row[data-guid]");
    if (!el || !viewport.contains(el)) {
      // Below the last row → append to the last root's parent level: use "Other bookmarks" end.
      const vr = viewport.getBoundingClientRect();
      if (clientX < vr.left || clientX > vr.right || clientY < vr.top || clientY > vr.bottom) return null;
      const lastEl = list.lastElementChild;
      if (!lastEl || clientY < lastEl.getBoundingClientRect().bottom) return null;
      el = lastEl;
      const r = rowFor(el);
      if (!r) return null;
      const isRoot = r.node.parentGuid === "root________";
      return { row: r, zone: isRoot ? "inside" : "after", el };
    }
    const r = rowFor(el);
    if (!r || query) return null;
    const rect = el.getBoundingClientRect();
    const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    const zone = dropZoneFor(ratio, {
      isFolder: r.node.kind === "folder",
      isRoot: r.node.parentGuid === "root________",
    });
    const ins = computeInsertion(r, zone);
    if (draggingGuid && byGuid.get(draggingGuid)?.kind === "folder") {
      if (isSelfOrDescendant(byGuid, ins.parentGuid, draggingGuid)) return null;
    }
    if (draggingGuid === r.node.guid) return null;
    return { row: r, zone, el };
  }

  function maybeHoverExpand(target) {
    const n = target?.zone === "inside" ? target.row.node : null;
    if (!n || n.kind !== "folder" || expanded.has(n.guid) || !n.children?.length) {
      clearHover();
      return;
    }
    if (hoverGuid === n.guid) return;
    clearHover();
    hoverGuid = n.guid;
    hoverTimer = setTimeout(() => {
      hoverTimer = 0;
      setExpanded(n.guid, true);
    }, HOVER_EXPAND_MS);
  }

  viewport.addEventListener("dragstart", (e) => {
    const r = rowFor(e.target);
    if (!r || query || r.node.parentGuid === "root________") {
      e.preventDefault();
      return;
    }
    if (!Bm.setDragData(e.dataTransfer, r.node)) {
      e.preventDefault();
      return;
    }
    dragGuid = r.node.guid;
    e.target.closest(".bm-row")?.classList.add("is-drag-source");
  });

  viewport.addEventListener("dragend", () => {
    for (const el of list.querySelectorAll(".is-drag-source")) el.classList.remove("is-drag-source");
    dragGuid = "";
    setDropVisual(null);
    clearHover();
    stopEdgeScroll();
  });

  viewport.addEventListener("dragover", (e) => {
    if (query) return;
    updateEdgeScroll(e.clientY);
    const t = targetAt(e.clientX, e.clientY, dragGuid);
    const ins = t && computeInsertion(t.row, t.zone);
    if (!t || !Bm.canDrop(topWin, ins, e.dataTransfer)) {
      setDropVisual(null);
      clearHover();
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = dragGuid ? "move" : "copy";
    if (!dropTarget || dropTarget.el !== t.el || dropTarget.zone !== t.zone) setDropVisual(t);
    maybeHoverExpand(t);
  });

  viewport.addEventListener("dragleave", (e) => {
    if (!viewport.contains(e.relatedTarget)) {
      setDropVisual(null);
      clearHover();
      stopEdgeScroll();
    }
  });

  viewport.addEventListener("drop", (e) => {
    const t = dropTarget;
    setDropVisual(null);
    clearHover();
    stopEdgeScroll();
    if (!t) return;
    e.preventDefault();
    const ins = computeInsertion(t.row, t.zone);
    if (t.zone === "inside") {
      expanded.add(t.row.node.guid);
      persist();
    }
    Bm.drop(topWin, ins, e.dataTransfer);
  });

  // -------------------------------------------------------------------------
  // Tabs dragged from the tabs panel (pointer drag engine in sidebar.mjs)
  // -------------------------------------------------------------------------

  const external = {
    /** Update indicator for a pointer at (x, y); returns an insertion or null. */
    evaluate(x, y) {
      updateEdgeScroll(y);
      const t = targetAt(x, y, "");
      if (!dropTarget || !t || dropTarget.el !== t.el || dropTarget.zone !== t.zone) setDropVisual(t);
      maybeHoverExpand(t);
      return t ? computeInsertion(t.row, t.zone) : null;
    },
    end() {
      setDropVisual(null);
      clearHover();
      stopEdgeScroll();
    },
  };

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  function onTree(next) {
    roots = next;
    byGuid = indexTree(roots);
    if (!loaded) {
      loaded = true;
      const pruned = pruneExpanded(byGuid, expanded);
      if (pruned.size !== expanded.size) {
        expanded = pruned;
        persist();
      }
    }
    render();
  }

  return {
    external,
    setActive(on) {
      active = on;
      if (on && !unsubscribeTree) unsubscribeTree = Bm.subscribeTree(onTree);
      if (on) render();
    },
    setQuery(q) {
      query = q || "";
      viewport.scrollTop = 0;
      render();
    },
    reveal(guid) {
      if (!guid) return;
      if (loaded) doReveal(guid);
      else pendingReveal = guid;
    },
    toggleAll() {
      expanded = toggleAllExpanded(roots, expanded);
      persist();
      render();
    },
    /** Enter in the search box: open the first result. */
    openFirst(e) {
      const r = rows.find((x) => x.node.kind === "bookmark");
      if (r) Bm.openBookmark(topWin, r.node, e);
      return !!r;
    },
    refreshOpenState() {
      render();
    },
    destroy() {
      unsubscribeTree?.();
      unsubscribeTree = null;
      clearTimeout(revealTimer);
      clearHover();
      stopEdgeScroll();
    },
  };
}
