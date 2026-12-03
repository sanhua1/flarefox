/* Flarefox: pure logic for the sidebar bookmarks panel (no Firefox APIs; unit-tested with node --test).
 *
 * Input tree shape (normalised by FlarefoxBookmarks.sys.mjs from PlacesUtils.promiseBookmarksTree):
 *   { guid, kind: "folder" | "bookmark" | "separator", title, url, parentGuid, index, children? }
 */

/** Map every node by guid (roots included). */
export function indexTree(roots) {
  const byGuid = new Map();
  const walk = (node) => {
    byGuid.set(node.guid, node);
    if (node.children) for (const c of node.children) walk(c);
  };
  for (const r of roots || []) walk(r);
  return byGuid;
}

/**
 * Rows currently visible in tree mode.
 * @returns {{ node, depth: number, expanded: boolean, hasChildren: boolean }[]}
 */
export function flattenVisible(roots, expanded) {
  const rows = [];
  const walk = (node, depth) => {
    const isFolder = node.kind === "folder";
    const hasChildren = isFolder && (node.children?.length || 0) > 0;
    const open = isFolder && expanded.has(node.guid);
    rows.push({ node, depth, expanded: open, hasChildren });
    if (open && hasChildren) for (const c of node.children) walk(c, depth + 1);
  };
  for (const r of roots || []) walk(r, 0);
  return rows;
}

/** Folder guids from the root down to (excluding) `guid`. */
export function ancestorGuids(byGuid, guid) {
  const out = [];
  let cur = byGuid.get(guid);
  const seen = new Set();
  while (cur && cur.parentGuid && byGuid.has(cur.parentGuid) && !seen.has(cur.parentGuid)) {
    seen.add(cur.parentGuid);
    out.unshift(cur.parentGuid);
    cur = byGuid.get(cur.parentGuid);
  }
  return out;
}

/** true if `guid` is `ancestorGuid` itself or lies inside it. */
export function isSelfOrDescendant(byGuid, guid, ancestorGuid) {
  if (guid === ancestorGuid) return true;
  return ancestorGuids(byGuid, guid).includes(ancestorGuid);
}

/**
 * Search bookmarks and folders: every whitespace-separated term must appear in the title or url
 * (case-insensitive). Results keep tree order and carry the folder path for display.
 * @returns {{ node, path: string }[]}
 */
export function searchTree(roots, query, limit = 500) {
  const terms = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return [];
  const out = [];
  const walk = (node, path) => {
    if (out.length >= limit) return;
    if (node.kind !== "separator") {
      const hay = `${node.title || ""}\n${node.url || ""}`.toLowerCase();
      if (terms.every((t) => hay.includes(t))) out.push({ node, path: path.join(" / ") });
    }
    if (node.children) {
      const next = [...path, node.title || ""];
      for (const c of node.children) walk(c, next);
    }
  };
  for (const r of roots || []) {
    // Roots themselves are never results; their names start the path.
    if (r.children) for (const c of r.children) walk(c, [r.title || ""]);
  }
  return out;
}

/**
 * Which part of a row the pointer is over.
 * Folders: top quarter = before, bottom quarter = after, middle = inside. Others: halves.
 * Roots only accept "inside" (their position is fixed).
 */
export function dropZoneFor(ratio, { isFolder = false, isRoot = false } = {}) {
  if (isRoot) return "inside";
  if (isFolder) return ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside";
  return ratio < 0.5 ? "before" : "after";
}

/**
 * Turn (target row, zone) into a Places insertion point.
 * "after" on an expanded folder that has children inserts as its first child (what the user sees).
 * @returns {{ parentGuid: string, index: number }}  index -1 = append
 */
export function computeInsertion(row, zone) {
  const node = row.node;
  if (zone === "inside") return { parentGuid: node.guid, index: -1 };
  if (zone === "after" && node.kind === "folder" && row.expanded && row.hasChildren) {
    return { parentGuid: node.guid, index: 0 };
  }
  return { parentGuid: node.parentGuid, index: zone === "before" ? node.index : node.index + 1 };
}

/** Expanded set after "collapse/expand all": collapse everything if anything is open, otherwise open the roots. */
export function toggleAllExpanded(roots, expanded) {
  if (expanded.size > 0) return new Set();
  return new Set((roots || []).filter((r) => r.kind === "folder").map((r) => r.guid));
}

/** Drop expanded guids that no longer exist (keeps the stored state small). */
export function pruneExpanded(byGuid, expanded) {
  const next = new Set();
  for (const g of expanded) if (byGuid.get(g)?.kind === "folder") next.add(g);
  return next;
}
