/* Flarefox: pure tree state & virtual-list logic for native sidebar.
 *
 * 零 Firefox API 依赖，可在 Firefox chrome:// 环境与 Node 测试中直接复用。
 */

/**
 * 规范化普通标签的树形关系并计算层级、子节点数与折叠可见性。
 *
 * 规则：
 * - 固定标签（pinned）不参与树形嵌套，单独返回在 `pinned`。
 * - 普通标签（normal）按 Firefox 原生顺序做单趟构建：若 parentId 不存在、
 *   指向固定标签、指向自身或位于自身之后（违反前序遍历），自动回退为根节点 ""。
 * - 自动计算每个节点的 depth、hasChildren、branchCount、hiddenByFold。
 *
 * @param {Array<object>} rawTabs 按 Firefox gBrowser.tabs 顺序排列的标签快照
 * @param {object} [opts]
 * @param {number} [opts.maxDepth=12] 渲染缩进允许的最大深度
 */
export function buildTreeModel(rawTabs, opts = {}) {
  const maxDepth = Number.isFinite(opts.maxDepth) ? Math.max(0, opts.maxDepth) : 12;
  const pinned = [];
  const normal = [];
  const byId = new Map();

  for (const raw of rawTabs || []) {
    if (!raw || !raw.id) continue;
    if (raw.pinned) {
      const node = {
        ...raw,
        parentId: "",
        folded: false,
        depth: 0,
        renderDepth: 0,
        hasChildren: false,
        branchCount: 0,
        hiddenByFold: false,
      };
      pinned.push(node);
      continue;
    }

    const parentId = typeof raw.parentId === "string" ? raw.parentId : "";
    const parent = parentId ? byId.get(parentId) : null;

    // 仅允许指向已出现过的普通标签，天然避免环和倒挂
    const validParent = parent && parent.id !== raw.id ? parent : null;
    const depth = validParent ? validParent.depth + 1 : 0;
    const hiddenByFold = Boolean(validParent && (validParent.folded || validParent.hiddenByFold));

    const node = {
      ...raw,
      parentId: validParent ? validParent.id : "",
      folded: Boolean(raw.folded),
      depth,
      renderDepth: Math.min(depth, maxDepth),
      hasChildren: false,
      branchCount: 0,
      hiddenByFold,
    };

    normal.push(node);
    byId.set(node.id, node);

    // 向上累计祖先的子树节点计数
    if (validParent) {
      validParent.hasChildren = true;
      let cur = validParent;
      while (cur) {
        cur.branchCount += 1;
        cur = cur.parentId ? byId.get(cur.parentId) : null;
      }
    }
  }

  // 无子节点的标签不保留 folded 状态，避免孤立折叠标记
  for (const node of normal) {
    if (!node.hasChildren && node.folded) {
      node.folded = false;
    }
  }

  const visible = normal.filter((n) => !n.hidden && !n.hiddenByFold);
  return { pinned, normal, visible, byId };
}

/**
 * 收集某标签及其全部后代 ID（按 normal 数组当前顺序）。
 */
export function getSubtreeIds(normalNodes, rootId) {
  const result = [];
  if (!rootId) return result;
  const inSubtree = new Set([rootId]);
  let foundRoot = false;

  for (const node of normalNodes) {
    if (node.id === rootId) {
      foundRoot = true;
      result.push(node.id);
      continue;
    }
    if (!foundRoot) continue;
    if (node.parentId && inSubtree.has(node.parentId)) {
      inSubtree.add(node.id);
      result.push(node.id);
    }
  }
  return result;
}

/**
 * 计算新打开标签的父子归属与目标插入下标（相对 normalNodes）。
 *
 * @param {Array<object>} normalNodes 当前已规范化的普通标签数组（不含新建标签）
 * @param {string} openerId 触发打开该标签的源标签 ID（可为空）
 * @param {object} [policy]
 * @param {boolean} [policy.attachToOpener=true] 是否自动挂为 opener 的子标签
 * @param {"end"|"start"} [policy.newChildPos="end"] 插入到子树末尾还是紧贴父标签之后
 * @param {boolean} [policy.autoExpandOnNewChild=true] 父标签折叠时是否展开
 * @returns {{ parentId: string, insertIndex: number, expandParent: boolean }}
 */
export function computeNewTabPlacement(normalNodes, openerId, policy = {}) {
  const attachToOpener = policy.attachToOpener !== false;
  const newChildPos = policy.newChildPos === "start" ? "start" : "end";
  const autoExpandOnNewChild = policy.autoExpandOnNewChild !== false;

  if (!attachToOpener || !openerId) {
    return { parentId: "", insertIndex: normalNodes.length, expandParent: false };
  }

  const openerIdx = normalNodes.findIndex((n) => n.id === openerId);
  if (openerIdx === -1) {
    // opener 不在普通标签里（例如是固定标签）→ 作为普通根标签
    return { parentId: "", insertIndex: normalNodes.length, expandParent: false };
  }

  const opener = normalNodes[openerIdx];
  if (newChildPos === "start") {
    return {
      parentId: opener.id,
      insertIndex: openerIdx + 1,
      expandParent: Boolean(opener.folded && autoExpandOnNewChild),
    };
  }

  // 插到父节点整个子树的末尾（遍历直到遇到不属于该子树的节点）
  const subtree = new Set([opener.id]);
  let insertIndex = openerIdx + 1;
  while (insertIndex < normalNodes.length) {
    const cur = normalNodes[insertIndex];
    if (cur.parentId && subtree.has(cur.parentId)) {
      subtree.add(cur.id);
      insertIndex += 1;
    } else {
      break;
    }
  }

  return {
    parentId: opener.id,
    insertIndex,
    expandParent: Boolean(opener.folded && autoExpandOnNewChild),
  };
}

/**
 * 计算关闭指定父标签时的级联动作。
 *
 * @param {Array<object>} normalNodes 已规范化的普通标签数组
 * @param {string} closingId 被关闭的标签 ID
 * @param {"folded"|"promote"|"all"} [mode="folded"]
 *   - "folded": 折叠时连同全部子标签一起关闭；展开时仅关闭自身并将直接子标签上提一级
 *   - "promote": 始终仅关闭自身，将直接子标签上提一级
 *   - "all": 始终连同全部后代子标签一起关闭
 * @returns {{ closeIds: string[], reparents: Array<{ id: string, parentId: string }> }}
 */
export function computeCloseAction(normalNodes, closingId, mode = "folded") {
  const target = normalNodes.find((n) => n.id === closingId);
  if (!target) return { closeIds: [], reparents: [] };

  const shouldCloseBranch =
    mode === "all" || (mode === "folded" && Boolean(target.folded) && target.hasChildren);

  if (shouldCloseBranch) {
    return {
      closeIds: getSubtreeIds(normalNodes, closingId),
      reparents: [],
    };
  }

  const reparents = [];
  for (const node of normalNodes) {
    if (node.parentId === closingId) {
      reparents.push({ id: node.id, parentId: target.parentId || "" });
    }
  }
  return {
    closeIds: [closingId],
    reparents,
  };
}

/**
 * 计算切换某父标签折叠状态后的结果；若当前激活标签被折叠隐藏，则建议激活父标签。
 */
export function computeFoldToggle(normalNodes, tabId, activeId) {
  const target = normalNodes.find((n) => n.id === tabId);
  if (!target || !target.hasChildren) {
    return { changed: false, nextFolded: false, activateId: null };
  }
  const nextFolded = !target.folded;
  let activateId = null;
  if (nextFolded && activeId && activeId !== tabId) {
    const subtree = getSubtreeIds(normalNodes, tabId);
    if (subtree.includes(activeId)) {
      activateId = tabId;
    }
  }
  return { changed: true, nextFolded, activateId };
}

/**
 * 固定行高虚拟滚动区间计算。
 *
 * @param {number} totalCount 可见项总数
 * @param {number} itemHeight 单行高度（px）
 * @param {number} scrollTop 当前滚动距离（px）
 * @param {number} viewportHeight 视口高度（px）
 * @param {number} [overscan=8] 上下缓冲条数
 */
export function computeVisibleRange(
  totalCount,
  itemHeight,
  scrollTop,
  viewportHeight,
  overscan = 8
) {
  const count = Math.max(0, totalCount | 0);
  const rowH = Math.max(1, Number(itemHeight) || 30);
  const totalHeight = count * rowH;
  if (count === 0) {
    return { startIndex: 0, endIndex: 0, offsetY: 0, totalHeight: 0 };
  }
  const safeScroll = Math.max(0, Number(scrollTop) || 0);
  const safeView = Math.max(rowH, Number(viewportHeight) || rowH);
  const rawStart = Math.floor(safeScroll / rowH);
  const visibleCount = Math.ceil(safeView / rowH);
  const startIndex = Math.max(0, rawStart - overscan);
  const endIndex = Math.min(count, rawStart + visibleCount + overscan + 1);
  return {
    startIndex,
    endIndex,
    offsetY: startIndex * rowH,
    totalHeight,
  };
}

/**
 * 从 Sidebery 写入 Firefox SessionStore 的 TabSessionData 批量还原父子关系与折叠状态。
 *
 * @param {Array<{ id: string, pinned: boolean, hasOwnParent: boolean, sidebery: { id?: string|number, parentId?: string|number, folded?: boolean } | null }>} entries
 * @returns {Array<{ id: string, parentId: string, folded: boolean }>} 需要写入的迁移项
 */
export function resolveSideberyTreeMigration(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return [];

  // 第一趟：建立 Sidebery 旧 tab.id -> 当前 Flarefox zfTabId 的映射（仅普通标签）
  const sbIdToZfId = new Map();
  for (const item of entries) {
    if (!item || item.pinned || !item.id || !item.sidebery) continue;
    const sbId = item.sidebery.id;
    if (sbId !== undefined && sbId !== null && sbId !== "" && sbId !== -1) {
      sbIdToZfId.set(String(sbId), item.id);
    }
  }

  // 第二趟：为尚未建立 Flarefox 树关系的标签映射 parentId 与 folded
  const updates = [];
  for (const item of entries) {
    if (!item || item.pinned || !item.id || item.hasOwnParent || !item.sidebery) continue;
    const rawParent = item.sidebery.parentId;
    const hasSbParent =
      rawParent !== undefined && rawParent !== null && rawParent !== "" && rawParent !== -1 && rawParent !== "-1";
    const mappedParent = hasSbParent ? sbIdToZfId.get(String(rawParent)) || "" : "";
    const safeParent = mappedParent && mappedParent !== item.id ? mappedParent : "";
    const folded = Boolean(item.sidebery.folded);
    if (safeParent || folded) {
      updates.push({ id: item.id, parentId: safeParent, folded });
    }
  }
  return updates;
}

/**
 * 计算将普通标签（及其整棵子树）拖拽到目标普通标签指定落点后的重排计划。
 *
 * 规则：
 * - 不允许将节点拖到自身或自身任意后代上（返回 null）。
 * - zone === "inside"：成为 targetId 的子标签（插入到目标子树末尾，并要求展开折叠中的目标）。
 * - zone === "before"：插入到 targetId 正上方，继承 targetId 的 parentId（同级兄弟）。
 * - zone === "after"：
 *   - 若 targetId 有子标签且当前处于展开状态：插到 targetId 紧后方并成为其第一个子标签；
 *   - 否则（叶子或已折叠的父标签）：插到 targetId 整棵子树之后，继承 targetId 的 parentId（同级兄弟）。
 *
 * @param {Array<object>} normalNodes 已规范化的普通标签数组
 * @param {string} draggedId 被拖动子树的根标签 ID
 * @param {string} targetId 目标标签 ID
 * @param {"before"|"inside"|"after"} zone 落点区域
 * @returns {{
 *   subtreeIds: string[],
 *   newParentId: string,
 *   expandTarget: boolean,
 *   orderedIds: string[],
 *   insertIndexInRemaining: number
 * } | null}
 */
export function computeDropPlan(normalNodes, draggedId, targetId, zone) {
  if (!Array.isArray(normalNodes) || !draggedId || !targetId) return null;
  if (zone !== "before" && zone !== "inside" && zone !== "after") return null;

  const subtreeIds = getSubtreeIds(normalNodes, draggedId);
  if (subtreeIds.length === 0) return null;
  const subtreeSet = new Set(subtreeIds);

  // 禁止拖放到自身或自身任意后代上
  if (subtreeSet.has(targetId)) return null;

  const target = normalNodes.find((n) => n.id === targetId);
  if (!target) return null;

  // 移除被拖动子树后的剩余列表，用于精确计算插入位置
  const remaining = normalNodes.filter((n) => !subtreeSet.has(n.id));
  const targetIdxInRem = remaining.findIndex((n) => n.id === targetId);
  if (targetIdxInRem === -1) return null;

  // 在 remaining 里找到 target 及其全部后代的末尾下标（半开区间终点）
  const targetSubtreeEnd = (() => {
    const set = new Set([targetId]);
    let idx = targetIdxInRem + 1;
    while (idx < remaining.length) {
      const cur = remaining[idx];
      if (cur.parentId && set.has(cur.parentId)) {
        set.add(cur.id);
        idx += 1;
      } else {
        break;
      }
    }
    return idx;
  })();

  let newParentId = "";
  let insertIndexInRemaining = targetIdxInRem;
  let expandTarget = false;

  if (zone === "before") {
    newParentId = target.parentId || "";
    insertIndexInRemaining = targetIdxInRem;
  } else if (zone === "inside") {
    newParentId = target.id;
    insertIndexInRemaining = targetSubtreeEnd;
    expandTarget = Boolean(target.folded);
  } else {
    // zone === "after"
    const targetHasRemainingChildren = targetSubtreeEnd > targetIdxInRem + 1;
    if (targetHasRemainingChildren && !target.folded) {
      newParentId = target.id;
      insertIndexInRemaining = targetIdxInRem + 1;
    } else {
      newParentId = target.parentId || "";
      insertIndexInRemaining = targetSubtreeEnd;
    }
  }

  const orderedIds = remaining.map((n) => n.id);
  orderedIds.splice(insertIndexInRemaining, 0, ...subtreeIds);

  return {
    subtreeIds,
    newParentId,
    expandTarget,
    orderedIds,
    insertIndexInRemaining,
  };
}



/**
 * 计算每一行的树形连接线（经典 ├ └ 画法）。
 * 输入：按显示顺序排列的层级数组；输出：同长度的字符串数组，每个字符对应一个层级列 k（0..depth-1）：
 *   "|" = 该列竖线贯穿本行（祖先分支下方还有兄弟）
 *   " " = 该列无线（祖先分支已结束）
 *   "T" = 直接父级列：├（本行之后还有兄弟）
 *   "L" = 直接父级列：└（本行是最后一个子标签）
 * depth 0 的行返回 ""。
 */
export function computeTreeGuides(depths) {
  const n = depths.length;
  const out = new Array(n);
  const open = []; // open[d] = 下方（在出现更浅的行之前）还有层级为 d 的行
  for (let i = n - 1; i >= 0; i--) {
    const d = Math.max(0, depths[i] | 0);
    let s = "";
    for (let k = 0; k < d - 1; k++) s += open[k + 1] ? "|" : " ";
    if (d > 0) s += open[d] ? "T" : "L";
    out[i] = s;
    open.length = d + 1;
    open[d] = true;
  }
  return out;
}

/**
 * 多选：选中集合里祖先也被选中的标签随祖先移动；返回组根与实际移动的全部标签（树序）。
 */
export function computeMultiSelection(normalNodes, ids) {
  const byId = new Map((normalNodes || []).map((n) => [n.id, n]));
  const selected = new Set((ids || []).filter((id) => byId.has(id)));
  const hasSelectedAncestor = (id) => {
    const seen = new Set();
    let p = byId.get(id)?.parentId;
    while (p && byId.has(p) && !seen.has(p)) {
      if (selected.has(p)) return true;
      seen.add(p);
      p = byId.get(p).parentId;
    }
    return false;
  };
  const rootIds = normalNodes.filter((n) => selected.has(n.id) && !hasSelectedAncestor(n.id)).map((n) => n.id);
  const moving = new Set();
  for (const r of rootIds) for (const id of getSubtreeIds(normalNodes, r)) moving.add(id);
  return { rootIds, movingIds: normalNodes.filter((n) => moving.has(n.id)).map((n) => n.id) };
}

/**
 * 多选拖放：把多个标签（各自连同整棵子树）作为一组移动到目标的上 / 中 / 下。
 * - 选中集合里祖先也被选中的标签不单独计算（随祖先移动）；
 * - 各组按原有树序首尾相接插入，组根的父级统一改为 newParentId，组内父子关系不变。
 * @returns {{ rootIds: string[], movingIds: string[], newParentId: string, expandTarget: boolean, orderedIds: string[] } | null}
 */
export function computeMultiDropPlan(normalNodes, draggedIds, targetId, zone) {
  if (!Array.isArray(normalNodes) || !Array.isArray(draggedIds) || !targetId) return null;
  if (zone !== "before" && zone !== "inside" && zone !== "after") return null;
  const byId = new Map(normalNodes.map((n) => [n.id, n]));
  const sel = computeMultiSelection(normalNodes, draggedIds);
  if (!sel.rootIds.length) return null;
  const { rootIds } = sel;
  const moving = new Set(sel.movingIds);

  if (moving.has(targetId)) return null;

  const target = byId.get(targetId);
  if (!target) return null;
  const remaining = normalNodes.filter((n) => !moving.has(n.id));
  const tIdx = remaining.findIndex((n) => n.id === targetId);
  if (tIdx === -1) return null;
  let tEnd = tIdx + 1;
  const sub = new Set([targetId]);
  while (tEnd < remaining.length && remaining[tEnd].parentId && sub.has(remaining[tEnd].parentId)) {
    sub.add(remaining[tEnd].id);
    tEnd += 1;
  }

  let newParentId;
  let insertAt;
  let expandTarget = false;
  if (zone === "before") {
    newParentId = target.parentId || "";
    insertAt = tIdx;
  } else if (zone === "inside") {
    newParentId = target.id;
    insertAt = tEnd;
    expandTarget = Boolean(target.folded);
  } else if (tEnd > tIdx + 1 && !target.folded) {
    newParentId = target.id;
    insertAt = tIdx + 1;
  } else {
    newParentId = target.parentId || "";
    insertAt = tEnd;
  }

  const movingIds = sel.movingIds;
  const orderedIds = remaining.map((n) => n.id);
  orderedIds.splice(insertAt, 0, ...movingIds);
  return { rootIds, movingIds, newParentId, expandTarget, orderedIds };
}

/** 侧栏可见列表中 anchorId 到 targetId（含两端）之间的标签 ID，用于 Shift 连选。 */
export function computeSelectionRange(visibleIds, anchorId, targetId) {
  const a = visibleIds.indexOf(anchorId);
  const b = visibleIds.indexOf(targetId);
  if (b === -1) return [];
  if (a === -1) return [targetId];
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return visibleIds.slice(lo, hi + 1);
}
