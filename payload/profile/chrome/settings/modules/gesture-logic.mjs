/* Flarefox mouse gestures — pure logic (v0.7.31), shared by the browser module (FlarefoxGestures.sys.mjs) and the
 * settings page editor (settings/gestures-editor.mjs). No DOM, no ChromeUtils: unit-tested in
 * tools/tests/gesture-logic.test.mjs.
 *
 * Shape matching (v0.7.31, DECISIONS #29): a gesture is a list of line segments [[dx, dy], …] at any angle
 * (screen pixels, y grows downwards). While drawing, a new segment starts when the direction turns by more than
 * TURN_ANGLE. A drawn shape is compared with every saved shape by direction along the path (proportional alignment
 * and dynamic time warping, weighted 0.3 / 0.7 → 0 = same, 1 = opposite); the closest one under the tolerance wins.
 * Old settings stored strings of strokes ("LU" = left, up); they are converted on read.
 * Behaviour inspired by Gesturefy (GPL-3.0); no code was copied — Flarefox is Apache-2.0.
 */

export const GESTURES_PREF = "flarefox.gestures.v1";
export const MAX_SEGMENTS = 64;
/** Direction change (radians) that starts a new segment while recording. */
export const TURN_ANGLE = Math.PI / 7;
const SAMPLES = 32;

/** Commands a gesture can run. `group` only orders the editor list. Labels: [zh, en]. */
export const GESTURE_COMMANDS = Object.freeze([
  { id: "back", group: "nav", label: ["后退", "Back"] },
  { id: "forward", group: "nav", label: ["前进", "Forward"] },
  { id: "reload", group: "nav", label: ["刷新", "Reload"] },
  { id: "reloadSkipCache", group: "nav", label: ["强制刷新（忽略缓存）", "Reload (skip cache)"] },
  { id: "stop", group: "nav", label: ["停止加载", "Stop loading"] },
  { id: "scrollTop", group: "page", label: ["滚动到顶部", "Scroll to top"] },
  { id: "scrollBottom", group: "page", label: ["滚动到底部", "Scroll to bottom"] },
  { id: "pageUp", group: "page", label: ["向上翻一页", "Page up"] },
  { id: "pageDown", group: "page", label: ["向下翻一页", "Page down"] },
  { id: "prevTab", group: "tabs", label: ["上一个标签页", "Previous tab"] },
  { id: "nextTab", group: "tabs", label: ["下一个标签页", "Next tab"] },
  { id: "parentTab", group: "tabs", label: ["切到父标签页", "Go to parent tab"] },
  { id: "closeTab", group: "tabs", label: ["关闭标签页", "Close tab"] },
  { id: "closeTree", group: "tabs", label: ["关闭此标签及全部子标签", "Close tab and its children"] },
  { id: "undoCloseTab", group: "tabs", label: ["恢复关闭的标签页", "Reopen closed tab"] },
  { id: "newTab", group: "tabs", label: ["新建标签页", "New tab"] },
  { id: "newChildTab", group: "tabs", label: ["新建子标签页", "New child tab"] },
  { id: "duplicateTab", group: "tabs", label: ["复制标签页", "Duplicate tab"] },
  { id: "discardTab", group: "tabs", label: ["休眠此标签页", "Unload tab"] },
  { id: "fullscreen", group: "window", label: ["全屏 / 退出全屏", "Toggle full screen"] },
  { id: "newWindow", group: "window", label: ["新建窗口", "New window"] },
  { id: "openHistory", group: "window", label: ["打开历史记录页", "Open history page"] },
]);
export const COMMAND_IDS = Object.freeze(GESTURE_COMMANDS.map((c) => c.id));
export const COMMAND_GROUPS = Object.freeze({
  nav: ["导航", "Navigation"],
  page: ["页面", "Page"],
  tabs: ["标签页", "Tabs"],
  window: ["窗口", "Window"],
});

// ---------------------------------------------------------------------------
// patterns
// ---------------------------------------------------------------------------

const STROKE = { U: [0, -100], D: [0, 100], L: [-100, 0], R: [100, 0] };

/** Legacy stroke string ("LU") → segments. Returns null for anything that is not a valid old pattern. */
export function patternFromStrokes(s) {
  if (typeof s !== "string" || !/^[UDLR]{1,12}$/.test(s)) return null;
  return Array.from(s, (c) => [...STROKE[c]]);
}

/** Clean a segment list: finite integers, no zero-length segments, at most MAX_SEGMENTS. null if nothing is left. */
export function cleanPattern(p) {
  if (typeof p === "string") return patternFromStrokes(p);
  if (!Array.isArray(p)) return null;
  const out = [];
  for (const v of p) {
    if (!Array.isArray(v) || v.length !== 2) return null;
    const x = Math.round(Number(v[0]));
    const y = Math.round(Number(v[1]));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x || y) out.push([x, y]);
  }
  return out.length && out.length <= MAX_SEGMENTS ? out : null;
}

export function isValidPattern(p) {
  return !!cleanPattern(p);
}

/** Counter-clockwise circle starting at the bottom heading right: a regular 12-gon (each side turns 30°). */
export const CIRCLE_CCW = Object.freeze(
  Array.from({ length: 12 }, (_, k) => {
    const a = ((15 + 30 * k) * Math.PI) / 180;
    return Object.freeze([Math.round(50 * Math.cos(a)), Math.round(-50 * Math.sin(a))]);
  })
);
/** Cross drawn from the top right: ↙ to the bottom left, ↑ to the top left, ↘ to the bottom right. */
export const CROSS = Object.freeze([Object.freeze([-100, 100]), Object.freeze([0, -100]), Object.freeze([100, 100])]);

// The author's own set (v0.7.32): circle = reload, cross = close tab (tidied versions of what the author drew).
export const DEFAULT_GESTURES = Object.freeze(
  [
    ["L", "back"],
    ["R", "forward"],
    ["U", "prevTab"],
    ["D", "nextTab"],
    [CIRCLE_CCW, "reload"],
    [CROSS, "closeTab"],
    ["LU", "scrollTop"],
    ["LD", "scrollBottom"],
  ].map(([p, command]) =>
    Object.freeze({ pattern: typeof p === "string" ? patternFromStrokes(p) : p.map((v) => [...v]), command })
  )
);

/**
 * Settings (pref flarefox.gestures.v1, synced field by field). Every field is always written
 * (sync treats a missing field as "older version", see AGENTS.md).
 */
export const GESTURES_DEFAULTS = Object.freeze({
  enabled: true,
  threshold: 15, // px the pointer must travel before a movement counts
  tolerance: 20, // % difference still accepted as the same shape
  trail: true,
  trailWidth: 6,
  trailColor: "", // "" = Flarefox accent colour
  showLabel: true,
  wrapTabs: true, // previous / next tab wraps around at the ends
  gestures: DEFAULT_GESTURES,
});
export const GESTURES_RANGES = Object.freeze({
  threshold: [4, 60],
  tolerance: [5, 50],
  trailWidth: [1, 12],
});

export function commandLabel(id, isZh = true) {
  const c = GESTURE_COMMANDS.find((x) => x.id === id);
  return c ? c.label[isZh ? 0 : 1] : id;
}

/** Keep only valid gestures with known commands; identical shapes are kept once (first one wins). */
export function normalizeGestureList(list) {
  if (!Array.isArray(list)) return DEFAULT_GESTURES.map((g) => ({ pattern: g.pattern.map((v) => [...v]), command: g.command }));
  const seen = new Set();
  const out = [];
  for (const g of list) {
    const pattern = cleanPattern(g?.pattern);
    const command = String(g?.command || "");
    if (!pattern || !COMMAND_IDS.includes(command)) continue;
    const key = JSON.stringify(pattern);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ pattern, command });
  }
  return out;
}

function clampInt(v, [min, max], fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function normalizeGestureSettings(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const D = GESTURES_DEFAULTS;
  const bool = (k) => (typeof r[k] === "boolean" ? r[k] : D[k]);
  const color = typeof r.trailColor === "string" && /^#[0-9a-f]{6}$/i.test(r.trailColor.trim()) ? r.trailColor.trim() : "";
  return {
    enabled: bool("enabled"),
    threshold: clampInt(r.threshold, GESTURES_RANGES.threshold, D.threshold),
    tolerance: clampInt(r.tolerance, GESTURES_RANGES.tolerance, D.tolerance),
    trail: bool("trail"),
    trailWidth: clampInt(r.trailWidth, GESTURES_RANGES.trailWidth, D.trailWidth),
    trailColor: color,
    showLabel: bool("showLabel"),
    wrapTabs: bool("wrapTabs"),
    gestures: normalizeGestureList(r.gestures),
  };
}

// ---------------------------------------------------------------------------
// recording
// ---------------------------------------------------------------------------

function turn(ax, ay, bx, by) {
  const d = Math.abs(Math.atan2(ay, ax) - Math.atan2(by, bx)) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}

/**
 * Incremental recorder. Movements shorter than `threshold` px are ignored (they accumulate); a movement that turns
 * more than `turnAngle` away from the current segment closes it and starts a new one.
 */
export function createRecognizer(threshold = 15, turnAngle = TURN_ANGLE) {
  let anchor = null; // start of the current segment
  let last = null; // last accepted point
  let done = [];
  return {
    start(x, y) {
      anchor = { x, y };
      last = { x, y };
      done = [];
    },
    /** @returns true when the movement was accepted (the shape may have changed). */
    move(x, y) {
      if (!anchor) return false;
      const dx = x - last.x;
      const dy = y - last.y;
      if (Math.hypot(dx, dy) < threshold) return false;
      const sx = last.x - anchor.x;
      const sy = last.y - anchor.y;
      if ((sx || sy) && turn(sx, sy, dx, dy) > turnAngle && done.length < MAX_SEGMENTS - 1) {
        done.push([sx, sy]);
        anchor = last;
      }
      last = { x, y };
      return true;
    },
    /** Segments so far, including the one being drawn ([] = not a gesture yet). */
    get pattern() {
      const out = done.slice();
      if (anchor && (last.x !== anchor.x || last.y !== anchor.y)) out.push([last.x - anchor.x, last.y - anchor.y]);
      return out.map(([x, y]) => [Math.round(x), Math.round(y)]).filter(([x, y]) => x || y);
    },
  };
}

/** Pattern from a whole recorded point list ([{x,y}…]) — used by the settings page recorder. */
export function patternFromPoints(points, threshold = 15) {
  const rec = createRecognizer(threshold);
  if (!points?.length) return [];
  rec.start(points[0].x, points[0].y);
  for (const p of points.slice(1)) rec.move(p.x, p.y);
  return rec.pattern;
}

// ---------------------------------------------------------------------------
// matching
// ---------------------------------------------------------------------------

/** Direction (radians) at SAMPLES evenly spaced points along the path. */
function sampleDirections(pattern, n = SAMPLES) {
  const lens = pattern.map(([x, y]) => Math.hypot(x, y));
  const total = lens.reduce((a, b) => a + b, 0);
  const out = [];
  let seg = 0;
  let start = 0;
  for (let i = 0; i < n; i++) {
    const pos = ((i + 0.5) / n) * total;
    while (seg < pattern.length - 1 && pos > start + lens[seg]) {
      start += lens[seg];
      seg++;
    }
    out.push(Math.atan2(pattern[seg][1], pattern[seg][0]));
  }
  return out;
}

/** 0 = same direction, 1 = opposite. */
function dirDiff(a, b) {
  let d = Math.abs(a - b) % (2 * Math.PI);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d / Math.PI;
}

function proportionalDistance(A, B) {
  let sum = 0;
  for (let i = 0; i < A.length; i++) sum += dirDiff(A[i], B[i]);
  return sum / A.length;
}

/** Dynamic time warping over the direction samples: tolerant to segments drawn longer or shorter. */
function warpedDistance(A, B) {
  const n = A.length;
  const m = B.length;
  let prev = new Float64Array(m + 1).fill(Infinity);
  let cur = new Float64Array(m + 1);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    cur.fill(Infinity);
    for (let j = 1; j <= m; j++) {
      cur[j] = dirDiff(A[i - 1], B[j - 1]) + Math.min(prev[j], cur[j - 1], prev[j - 1]);
    }
    [prev, cur] = [cur, prev];
  }
  return Math.min(1, prev[m] / Math.max(n, m));
}

/** Difference between two shapes, 0 (same) … 1 (opposite). */
export function patternDistance(a, b) {
  const pa = cleanPattern(a);
  const pb = cleanPattern(b);
  if (!pa || !pb) return 1;
  const A = sampleDirections(pa);
  const B = sampleDirections(pb);
  // order of directions matters more than how long each part is (a short final flick still counts)
  return 0.3 * proportionalDistance(A, B) + 0.7 * warpedDistance(A, B);
}

/**
 * Closest gesture to `pattern` whose difference is below `tolerance` (percent).
 * @returns { gesture, index, distance } or null.
 */
export function matchGesture(pattern, gestures, tolerance = GESTURES_DEFAULTS.tolerance) {
  if (!pattern?.length || !gestures?.length) return null;
  const limit = tolerance / 100;
  let best = null;
  gestures.forEach((g, index) => {
    const distance = patternDistance(pattern, g.pattern);
    if (distance < limit && (!best || distance < best.distance)) best = { gesture: g, index, distance };
  });
  return best;
}

// ---------------------------------------------------------------------------
// display
// ---------------------------------------------------------------------------

const ARROWS8 = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];

/** Approximate arrows for a shape (8 directions; tiny segments ignored, repeats merged), e.g. "↘↑↙". */
export function patternArrows(pattern) {
  const p = cleanPattern(pattern);
  if (!p) return "";
  const lens = p.map(([x, y]) => Math.hypot(x, y));
  const longest = Math.max(...lens);
  let out = "";
  p.forEach(([x, y], i) => {
    if (lens[i] < longest * 0.15) return;
    const k = (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8;
    if (out.at(-1) !== ARROWS8[k]) out += ARROWS8[k];
  });
  return out;
}

/**
 * Polyline for drawing a shape inside a `size`×`size` box with `pad` margin (gesture tiles in settings).
 * Keeps the aspect ratio and centres it. A segment that doubles straight back (e.g. up then down) is drawn as a
 * narrow U-turn so the two strokes do not overlap. Returns [{x,y}…].
 */
export function patternToPoints(pattern, size = 100, pad = 12) {
  const p = cleanPattern(pattern) || [];
  const pts = [{ x: 0, y: 0 }];
  let prev = null;
  for (const [dx, dy] of p) {
    if (prev && turn(prev[0], prev[1], dx, dy) > Math.PI * 0.94) {
      const len = Math.min(Math.hypot(...prev), Math.hypot(dx, dy)) * 0.3;
      const nx = -dy / Math.hypot(dx, dy);
      const ny = dx / Math.hypot(dx, dy);
      const last = pts.at(-1);
      pts.push({ x: last.x + Math.abs(nx) * len, y: last.y + Math.abs(ny) * len });
    }
    const last = pts.at(-1);
    pts.push({ x: last.x + dx, y: last.y + dy });
    prev = [dx, dy];
  }
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const scale = (size - pad * 2) / span;
  const offX = (size - (maxX - minX) * scale) / 2;
  const offY = (size - (maxY - minY) * scale) / 2;
  return pts.map((q) => ({ x: offX + (q.x - minX) * scale, y: offY + (q.y - minY) * scale }));
}

/**
 * Previous / next entry in a display order (ids), starting from `currentId`.
 * Returns "" when there is nowhere to go (single entry, or at an end without wrap).
 */
export function neighborId(order, currentId, delta, wrap = true) {
  const n = order.length;
  if (n < 2) return "";
  const i = order.indexOf(currentId);
  if (i < 0) return order[delta > 0 ? 0 : n - 1];
  let j = i + delta;
  if (j < 0 || j >= n) {
    if (!wrap) return "";
    j = (j + n) % n;
  }
  return order[j];
}
