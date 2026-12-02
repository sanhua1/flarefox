// Flarefox history page: pure logic (ported from flarefox-tabs src/services/zf-history.ts, unit-tested there).
const DAY_MS = 864e5;
function startOfDay(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
function addDays(t, n) {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
}
function startOfMonth(t) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}
function addMonths(t, n) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
}
function startOfWeek(t, firstDay = 1) {
  const day = startOfDay(t);
  const wd = new Date(day).getDay() || 7;
  const diff = (wd - firstDay + 7) % 7;
  return addDays(day, -diff);
}
function getRange(view, anchor, firstDay = 1) {
  if (view === "day") {
    const s2 = startOfDay(anchor);
    return [s2, addDays(s2, 1)];
  }
  if (view === "week") {
    const s2 = startOfWeek(anchor, firstDay);
    return [s2, addDays(s2, 7)];
  }
  const s = startOfMonth(anchor);
  return [s, addMonths(s, 1)];
}
function shiftAnchor(view, anchor, dir) {
  if (view === "day") return addDays(startOfDay(anchor), dir);
  if (view === "week") return addDays(startOfDay(anchor), dir * 7);
  return addMonths(anchor, dir);
}
function monthKeysOfRange(start, end) {
  const keys = [];
  for (let m = startOfMonth(start); m < end; m = addMonths(m, 1)) keys.push(monthKey(m));
  return keys;
}
function monthKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, "0")}`;
}
function monthKeyToTime(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).getTime();
}
function dayKey(t) {
  const d = new Date(t);
  const mm = `${d.getMonth() + 1}`.padStart(2, "0");
  const dd = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
function parseQuery(raw) {
  const q = { terms: [], sites: [] };
  for (const tok of raw.trim().toLowerCase().split(/\s+/)) {
    if (!tok) continue;
    if (tok.startsWith("site:")) {
      const s = tok.slice(5);
      if (s) q.sites.push(s);
    } else {
      q.terms.push(tok);
    }
  }
  return q;
}
function isEmptyQuery(q) {
  return !q.terms.length && !q.sites.length;
}
function matchVisit(v, q) {
  if (q.sites.length) {
    const d = v.domain.toLowerCase();
    if (!q.sites.some((s) => d === s || d.endsWith("." + s) || d.includes(s))) return false;
  }
  if (q.terms.length) {
    let hay = v.title.toLowerCase() + "\n" + v.url.toLowerCase();
    try {
      hay += "\n" + decodeURI(v.url).toLowerCase();
    } catch {
    }
    if (!q.terms.every((t) => hay.includes(t))) return false;
  }
  return true;
}
function toRows(visits, merge) {
  const sorted = [...visits].sort((a, b) => b.time - a.time);
  const rows = [];
  for (const v of sorted) {
    const prev = rows[rows.length - 1];
    if (merge && prev && prev.visit.url === v.url) {
      prev.count++;
      continue;
    }
    rows.push({ visit: v, count: 1 });
  }
  return rows;
}
function groupRows(rows, by) {
  const groups = [];
  let cur;
  for (const row of rows) {
    const d = new Date(row.visit.time);
    let start;
    if (by === "hour") {
      d.setMinutes(0, 0, 0);
      start = d.getTime();
    } else {
      start = startOfDay(row.visit.time);
    }
    const key = `${by}:${start}`;
    if (!cur || cur.key !== key) {
      cur = { key, start, rows: [] };
      groups.push(cur);
    }
    cur.rows.push(row);
  }
  return groups;
}
function domainStats(visits) {
  const map = /* @__PURE__ */ new Map();
  for (const v of visits) map.set(v.domain, (map.get(v.domain) ?? 0) + 1);
  return [...map].map(([domain, count]) => ({ domain, count })).sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}
function dayCounts(visits) {
  const out = {};
  for (const v of visits) {
    const k = dayKey(v.time);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
function heatLevel(count, max) {
  if (!count || max <= 0) return 0;
  const r = count / max;
  if (r > 0.75) return 4;
  if (r > 0.5) return 3;
  if (r > 0.25) return 2;
  return 1;
}
function monthGrid(monthAnchor, firstDay = 1) {
  const first = startOfMonth(monthAnchor);
  const s = startOfWeek(first, firstDay);
  const out = [];
  for (let i = 0; i < 42; i++) out.push(addDays(s, i));
  return out;
}
function isSameMonth(a, b) {
  return monthKey(a) === monthKey(b);
}
function isToday(t, now = Date.now()) {
  return startOfDay(t) === startOfDay(now);
}
export {
  DAY_MS,
  addDays,
  addMonths,
  dayCounts,
  dayKey,
  domainStats,
  getRange,
  groupRows,
  heatLevel,
  isEmptyQuery,
  isSameMonth,
  isToday,
  matchVisit,
  monthGrid,
  monthKey,
  monthKeyToTime,
  monthKeysOfRange,
  parseQuery,
  shiftAnchor,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toRows
};
