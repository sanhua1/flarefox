/* Flarefox: bookmarks panel backend (process-wide module).
 *
 * - Data: Firefox's own Places bookmarks (PlacesUtils.promiseBookmarksTree) — nothing is stored
 *   separately, so the native library, the bookmarks toolbar and Firefox Sync stay authoritative.
 *   One Places observer for all windows; changes are coalesced and pushed to subscribers.
 * - Panel switching (tabs ↔ bookmarks) is per window; LeftChrome.uc.js redirects the native
 *   bookmarks sidebar (Ctrl+B, menus, "Show in folder") here.
 * - Context menu: the native #placesContext of the browser window, driven by a small "places view"
 *   adapter (same contract as PlacesViewBase in browserPlacesViews.js) so every native command
 *   (open, edit, delete, new folder, cut/copy/paste, sort…) works unchanged, including undo.
 * - Drag & drop: native data flavours via PlacesUtils.wrapNode, drops via PlacesControllerDragHelper.
 */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  PlacesUIUtils: "moz-src:///browser/components/places/PlacesUIUtils.sys.mjs",
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  PlacesTransactions: "resource://gre/modules/PlacesTransactions.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

export const NATIVE_BOOKMARKS_SIDEBAR_ID = "viewBookmarksSidebar";
export const UI_PREF = "flarefox.bookmarks.ui"; // local only (expanded folders); not synced
export const PANELS = Object.freeze(["tabs", "bookmarks"]);

const TYPE_BOOKMARK = 1;
const TYPE_FOLDER = 2;
const TYPE_SEPARATOR = 3;

// ---------------------------------------------------------------------------
// UI state (expanded folders)
// ---------------------------------------------------------------------------

export function readUiState() {
  let raw = {};
  try {
    raw = JSON.parse(Services.prefs.getStringPref(UI_PREF, "{}")) || {};
  } catch (_) {}
  const expanded = Array.isArray(raw.expanded) ? raw.expanded.filter((g) => typeof g === "string") : null;
  return {
    // First run: open the bookmarks toolbar folder.
    expanded: expanded ?? [lazy.PlacesUtils.bookmarks.toolbarGuid],
  };
}

export function saveUiState(state) {
  try {
    const expanded = [...new Set(state.expanded || [])].slice(0, 2000);
    Services.prefs.setStringPref(UI_PREF, JSON.stringify({ expanded }));
  } catch (e) {
    console.error("[FlarefoxBookmarks] save ui state failed", e);
  }
}

// ---------------------------------------------------------------------------
// Tree data
// ---------------------------------------------------------------------------

function rootOrder() {
  const B = lazy.PlacesUtils.bookmarks;
  return [B.toolbarGuid, B.menuGuid, B.unfiledGuid, B.mobileGuid];
}

function normalize(item, parentGuid) {
  const B = lazy.PlacesUtils.bookmarks;
  const kind =
    item.typeCode === TYPE_FOLDER ? "folder" : item.typeCode === TYPE_SEPARATOR ? "separator" : "bookmark";
  let title = item.title || "";
  if (kind === "folder" && rootOrder().includes(item.guid)) {
    try {
      title = B.getLocalizedTitle({ guid: item.guid, title });
    } catch (_) {}
  }
  const node = { guid: item.guid, kind, title, url: item.uri || "", parentGuid, index: item.index ?? 0 };
  if (kind === "bookmark" && node.url.startsWith("place:")) node.isQuery = true;
  if (kind === "folder") {
    node.children = (item.children || []).map((c) => normalize(c, item.guid));
  }
  return node;
}

/** @returns {Promise<object[]>} root folders in display order (empty mobile folder omitted) */
export async function loadRoots() {
  const P = lazy.PlacesUtils;
  const tree = await P.promiseBookmarksTree(P.bookmarks.rootGuid);
  const byGuid = new Map((tree?.children || []).map((c) => [c.guid, c]));
  const roots = [];
  for (const guid of rootOrder()) {
    const item = byGuid.get(guid);
    if (!item) continue;
    if (guid === P.bookmarks.mobileGuid && !(item.children?.length > 0)) continue;
    roots.push(normalize(item, P.bookmarks.rootGuid));
  }
  return roots;
}

const treeSubscribers = new Set();
let placesListener = null;
let reloadTimer = null;
let cachedRoots = null;
let loading = null;

const PLACES_EVENTS = [
  "bookmark-added",
  "bookmark-removed",
  "bookmark-moved",
  "bookmark-title-changed",
  "bookmark-url-changed",
  "bookmark-guid-changed",
];

async function reload() {
  if (loading) return loading;
  loading = (async () => {
    try {
      cachedRoots = await loadRoots();
      for (const fn of treeSubscribers) {
        try {
          fn(cachedRoots);
        } catch (e) {
          console.error("[FlarefoxBookmarks] subscriber failed", e);
        }
      }
    } catch (e) {
      console.error("[FlarefoxBookmarks] load tree failed", e);
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Subscribe to the bookmarks tree; fn(roots) is called now (async) and after every change. */
export function subscribeTree(fn) {
  treeSubscribers.add(fn);
  if (!placesListener) {
    placesListener = () => {
      if (reloadTimer) return;
      reloadTimer = lazy.setTimeout(() => {
        reloadTimer = null;
        reload();
      }, 120);
    };
    lazy.PlacesUtils.observers.addListener(PLACES_EVENTS, placesListener);
  }
  if (cachedRoots) {
    Promise.resolve().then(() => treeSubscribers.has(fn) && fn(cachedRoots));
  } else {
    reload();
  }
  return () => {
    treeSubscribers.delete(fn);
    if (!treeSubscribers.size && placesListener) {
      lazy.PlacesUtils.observers.removeListener(PLACES_EVENTS, placesListener);
      placesListener = null;
      cachedRoots = null;
    }
  };
}

// ---------------------------------------------------------------------------
// Per-window panel state (tabs | bookmarks)
// ---------------------------------------------------------------------------

const winState = new WeakMap(); // win -> { panel, listeners:Set, pendingReveal }

function stateFor(win) {
  let st = winState.get(win);
  if (!st) {
    st = { panel: "tabs", listeners: new Set(), pendingReveal: "" };
    winState.set(win, st);
  }
  return st;
}

export function getPanel(win) {
  return stateFor(win).panel;
}

/** Switch the panel; `reveal` = bookmark guid to select and scroll to (Show in folder). */
export function setPanel(win, panel, { reveal = "" } = {}) {
  // "tabs" | "bookmarks" | key of an embedded sidebar from the top bar (see FlarefoxPanels.sys.mjs)
  if (typeof panel !== "string" || !panel) return;
  const st = stateFor(win);
  st.panel = panel;
  if (reveal) st.pendingReveal = reveal;
  for (const fn of st.listeners) {
    try {
      fn(panel, { reveal });
    } catch (e) {
      console.error("[FlarefoxBookmarks] panel listener failed", e);
    }
  }
}

/** The sidebar takes a reveal request that arrived before it was loaded. */
export function takePendingReveal(win) {
  const st = stateFor(win);
  const g = st.pendingReveal;
  st.pendingReveal = "";
  return g;
}

export function onPanelChange(win, fn) {
  const st = stateFor(win);
  st.listeners.add(fn);
  return () => st.listeners.delete(fn);
}

// ---------------------------------------------------------------------------
// Opening bookmarks
// ---------------------------------------------------------------------------

/** Plain object accepted by PlacesUIUtils._openNodeIn (isURILike / nodeIsBookmark). */
function pseudoNode(item) {
  return {
    uri: item.url,
    title: item.title,
    type: Ci.nsINavHistoryResultNode.RESULT_TYPE_URI,
    itemId: 1,
    bookmarkGuid: item.guid,
  };
}

/**
 * Open like the native bookmarks sidebar (PlacesUIUtils.openNodeWithEvent): modifiers / middle click
 * choose tab or window, and browser.tabs.loadBookmarksInTabs is respected.
 */
export function openBookmark(win, item, event) {
  if (!item?.url || item.isQuery) return;
  const U = lazy.PlacesUIUtils;
  let where = lazy.BrowserUtils.whereToOpenLink(event, false, true);
  if (U.loadBookmarksInTabs) {
    if (where === "current" && !item.url.startsWith("javascript:")) where = "tab";
    if (where === "tab" && win.gBrowser?.selectedTab?.isEmpty) where = "current";
  }
  U._openNodeIn(pseudoNode(item), where, win);
}

// ---------------------------------------------------------------------------
// Places view adapter for the native context menu (#placesContext)
// ---------------------------------------------------------------------------

/** Find the live result node for `guid` (its parent container is left open in `result`). */
function resultNodeFor(guid, parentGuid) {
  const P = lazy.PlacesUtils;
  const result = P.getFolderContents(parentGuid, false, false);
  const root = result.root;
  for (let i = 0; i < root.childCount; i++) {
    const child = root.getChild(i);
    if (child.bookmarkGuid === guid) return { result, node: child };
  }
  root.containerOpen = false;
  return null;
}

class BookmarksViewAdapter {
  constructor(win) {
    this.win = win;
    const doc = win.document;
    let elt = doc.getElementById("flarefox-bookmarks-view");
    if (!elt) {
      elt = doc.createXULElement("box");
      elt.id = "flarefox-bookmarks-view";
      elt.hidden = true;
      (doc.getElementById("mainPopupSet") || doc.documentElement).append(elt);
    }
    this._viewElt = elt;
    elt._placesView = this;
    this._controller = new win.PlacesController(this);
    elt.controllers.appendController(this._controller);
    this._result = null;
    this._node = null;
    this._inside = false;
    this._contextMenuShown = null;
    this.onSelectItems = null;
  }

  get ownerWindow() {
    return this.win;
  }
  get associatedElement() {
    return this._viewElt;
  }
  get controllers() {
    return this._viewElt.controllers;
  }
  get controller() {
    return this._controller;
  }
  get result() {
    return this._result;
  }
  get selType() {
    return "single";
  }
  get singleClickOpens() {
    return true;
  }
  get selectedNode() {
    return this._node;
  }
  get hasSelection() {
    return !!this._node;
  }
  get selectedNodes() {
    return this._node ? [this._node] : [];
  }
  get removableSelectionRanges() {
    return this._node && this._node.parent ? [[this._node]] : [];
  }
  get draggableSelection() {
    return [];
  }

  /** Folder (or empty area = its root) → inside at the end; item → right after it. */
  get insertionPoint() {
    const P = lazy.PlacesUtils;
    const node = this._node;
    if (!node) return null;
    let container;
    let index = P.bookmarks.DEFAULT_INDEX;
    let orientation = Ci.nsITreeView.DROP_ON;
    if (this._inside || !node.parent || P.nodeIsFolderOrShortcut(node)) {
      container = node;
    } else {
      container = node.parent;
      index = container.getChildIndex(node) + 1;
      orientation = Ci.nsITreeView.DROP_AFTER;
    }
    if (this._controller.disallowInsertion(container)) return null;
    return new this.win.PlacesInsertionPoint({
      parentGuid: P.getConcreteItemGuid(container),
      index,
      orientation,
    });
  }

  selectItems(guids) {
    const g = guids?.[0];
    if (g) setPanel(this.win, "bookmarks", { reveal: g });
  }
  selectAll() {}

  buildContextMenu(popup) {
    this._contextMenuShown = popup;
    this.win.updateCommands("places");
    // Same cleanup as PlacesViewBase for a non-toolbar view.
    popup.querySelector("#show-other-bookmarks_PersonalToolbar")?.remove();
    popup.querySelector("#toggle_PersonalToolbar")?.remove();
    popup.querySelector("#placesContext_showAllBookmarks")?.setAttribute("hidden", "true");
    return this._controller.buildContextMenu(popup);
  }

  destroyContextMenu() {
    this._contextMenuShown = null;
  }

  _setSelection(result, node, inside) {
    if (this._result && this._result !== result) {
      try {
        this._result.root.containerOpen = false;
      } catch (_) {}
    }
    this._result = result;
    this._node = node;
    this._inside = inside;
  }

  /** guid "" = empty area (acts on "Other bookmarks"). */
  openContextMenu(item, screenX, screenY) {
    const P = lazy.PlacesUtils;
    let found = null;
    if (item?.guid && item.parentGuid) {
      found = resultNodeFor(item.guid, item.parentGuid);
      if (!found) return false;
      this._setSelection(found.result, found.node, false);
    } else {
      const result = P.getFolderContents(P.bookmarks.unfiledGuid, false, false);
      this._setSelection(result, result.root, true);
    }
    const popup = this.win.document.getElementById("placesContext");
    if (!popup) return false;
    // The popup's triggerNode must be our view element: getViewForNode(triggerNode) → this.
    const elt = this._viewElt;
    const open = (e) => popup.openPopupAtScreen(Math.round(screenX), Math.round(screenY), true, e);
    elt.addEventListener("flarefox-bookmarks-context", open, { once: true });
    elt.dispatchEvent(new this.win.CustomEvent("flarefox-bookmarks-context"));
    return true;
  }
}

const adapters = new WeakMap();

function adapterFor(win) {
  let a = adapters.get(win);
  if (!a) {
    a = new BookmarksViewAdapter(win);
    adapters.set(win, a);
  }
  return a;
}

export function openContextMenu(win, item, screenX, screenY) {
  try {
    return adapterFor(win).openContextMenu(item, screenX, screenY);
  } catch (e) {
    console.error("[FlarefoxBookmarks] context menu failed", e);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Drag & drop
// ---------------------------------------------------------------------------

/** Fill dataTransfer for dragging a bookmark/folder/separator (same flavours as PlacesController). */
export function setDragData(dt, item) {
  const P = lazy.PlacesUtils;
  const found = resultNodeFor(item.guid, item.parentGuid);
  if (!found) return false;
  const { result, node } = found;
  try {
    const add = (type) => dt.mozSetDataAt(type, P.wrapNode(node, type), 0);
    add(P.TYPE_X_MOZ_PLACE);
    if (node.uri) {
      add(P.TYPE_X_MOZ_URL);
      add(P.TYPE_PLAINTEXT);
      add(P.TYPE_HTML);
    }
    dt.effectAllowed = "copyMove";
    return true;
  } finally {
    result.root.containerOpen = false;
  }
}

function insertionPoint(win, { parentGuid, index }) {
  return new win.PlacesInsertionPoint({
    parentGuid,
    index: index < 0 ? lazy.PlacesUtils.bookmarks.DEFAULT_INDEX : index,
    orientation: index < 0 ? Ci.nsITreeView.DROP_ON : Ci.nsITreeView.DROP_BEFORE,
  });
}

export function canDrop(win, target, dt) {
  try {
    const H = win.PlacesControllerDragHelper;
    H.currentDropTarget = null;
    return H.canDrop(insertionPoint(win, target), dt);
  } catch (_) {
    return false;
  }
}

/** Must be called synchronously from the drop handler (DataTransfer is only valid there). */
export function drop(win, target, dt) {
  return win.PlacesControllerDragHelper.onDrop(insertionPoint(win, target), dt, null).catch((e) =>
    console.error("[FlarefoxBookmarks] drop failed", e)
  );
}

/** Bookmark a URL at a position (used when a tab is dragged from the tabs panel). */
export async function insertBookmark({ parentGuid, index, url, title }) {
  const P = lazy.PlacesUtils;
  return lazy.PlacesTransactions.NewBookmark({
    parentGuid,
    index: index < 0 ? P.bookmarks.DEFAULT_INDEX : index,
    url: new URL(url),
    title: title || url,
  }).transact();
}
