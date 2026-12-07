// Flarefox full-page history (about:flarefox-history).
// Privileged page: data comes straight from Places via FlarefoxHistory.sys.mjs.
// UI ported from the flarefox-tabs Vue version.

import { html, nothing, LitElement } from "chrome://global/content/vendor/lit.all.mjs";
import * as H from "./history-logic.mjs";
import { annotateFavicon, isDarkBackground } from "chrome://flarefox/content/sidebar/favicon-tone.mjs";

const Data = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxHistory.sys.mjs");

const lang = Services.locale.appLocaleAsBCP47 || navigator.language || "en";
const IS_ZH = lang.toLowerCase().startsWith("zh");

const S = IS_ZH
  ? {
      title: "历史记录",
      day: "日",
      week: "周",
      month: "月",
      today: "今天",
      prev: "上一个",
      next: "下一个",
      searchPh: "搜索标题或网址… 可用 site:域名 限定站点",
      scopeRange: "当前范围",
      scopeAll: "全部历史",
      scopeHint:
        "“当前范围”只搜当前日/周/月；“全部历史”搜索全部记录（每个网址只显示最后一次访问）",
      merge: "合并相邻重复",
      mergeHint: "同一网址连续访问多次时只显示一行，并标出次数",
      sites: "站点",
      allSites: "全部站点",
      showMore: "显示更多",
      loading: "加载中…",
      empty: "这段时间没有历史记录",
      emptySearch: "没有匹配的记录",
      visits: (n) => `${n} 次访问`,
      selected: (n) => `已选 ${n} 项`,
      delSelVisits: "删除所选访问",
      delSelUrls: "删除所选网址的全部记录",
      clearSel: "取消选择",
      delThisVisit: "删除这次访问",
      delUrl: "删除该网址的全部记录",
      delSite: "删除该站点的全部历史",
      filterSite: "只看该站点",
      delRange: { day: "删除这一天", week: "删除这一周", month: "删除这个月" },
      confirmRange: (label) => `确定删除 ${label} 的全部历史记录吗？此操作不可撤销。`,
      confirmSite: (d, n) => `确定删除站点 ${d} 的全部历史记录吗？共 ${n} 个网址，此操作不可撤销。`,
      confirmUrls: (n) => `确定删除这 ${n} 个网址的全部访问记录（不限于当前范围）吗？`,
      hotkeys: "快捷键：/ 搜索 · ← → 翻页 · Esc 清除 · Delete 删除所选",
      closed: "最近关闭",
      closedHint: "最近关闭的标签页和窗口（来自 Firefox 会话记录，可以恢复）",
      closedTabs: "标签页",
      closedWindows: "窗口",
      restore: "恢复",
      restoreAllTabs: "全部恢复",
      forget: "从列表中移除",
      noClosed: "没有最近关闭的标签页或窗口",
      windowTabs: (n) => `${n} 个标签页`,
      closedCount: (t, w) => `${t} 个标签页 · ${w} 个窗口`,
      showTabs: "展开 / 收起标签页列表",
      clickRestores: "单击恢复（Ctrl / 中键：在新标签页打开该网址）",
    }
  : {
      title: "History",
      day: "Day",
      week: "Week",
      month: "Month",
      today: "Today",
      prev: "Previous",
      next: "Next",
      searchPh: "Search title or URL… use site:domain to limit",
      scopeRange: "This range",
      scopeAll: "All history",
      scopeHint:
        '"This range" searches the current day/week/month; "All history" searches everything (last visit per URL only)',
      merge: "Merge repeats",
      mergeHint: "Show consecutive visits of the same URL as one row with a counter",
      sites: "Sites",
      allSites: "All sites",
      showMore: "Show more",
      loading: "Loading…",
      empty: "No history in this period",
      emptySearch: "Nothing found",
      visits: (n) => `${n} visit${n === 1 ? "" : "s"}`,
      selected: (n) => `${n} selected`,
      delSelVisits: "Delete selected visits",
      delSelUrls: "Delete all visits of selected URLs",
      clearSel: "Clear selection",
      delThisVisit: "Delete this visit",
      delUrl: "Delete all visits of this URL",
      delSite: "Delete all history of this site",
      filterSite: "Only this site",
      delRange: { day: "Delete this day", week: "Delete this week", month: "Delete this month" },
      confirmRange: (label) => `Delete all history of ${label}? This cannot be undone.`,
      confirmSite: (d, n) => `Delete all history of ${d} (${n} URLs)? This cannot be undone.`,
      confirmUrls: (n) => `Delete all visits of these ${n} URLs (not only in this range)?`,
      hotkeys: "Keys: / search · ← → page · Esc clear · Delete remove selected",
      closed: "Recently closed",
      closedHint: "Recently closed tabs and windows (from the Firefox session; restorable)",
      closedTabs: "Tabs",
      closedWindows: "Windows",
      restore: "Restore",
      restoreAllTabs: "Restore all",
      forget: "Remove from list",
      noClosed: "No recently closed tabs or windows",
      windowTabs: (n) => `${n} tab${n === 1 ? "" : "s"}`,
      closedCount: (t, w) => `${t} tabs · ${w} windows`,
      showTabs: "Show / hide tabs",
      clickRestores: "Click to restore (Ctrl / middle click: open the URL in a new tab)",
    };

const VIEWS = ["day", "week", "month"];
// Page UI state (view / scope / merge), local to this device. Not localStorage: this page runs with the
// system principal, where localStorage throws NS_ERROR_NOT_AVAILABLE (it broke every view / scope switch).
const UI_PREF = "flarefox.historyPage.v1";

function readUiState() {
  try {
    return JSON.parse(Services.prefs.getStringPref(UI_PREF, "{}")) || {};
  } catch (_) {
    return {};
  }
}

function saveUiState(state) {
  try {
    Services.prefs.setStringPref(UI_PREF, JSON.stringify(state));
  } catch (e) {
    console.error("[flarefox-history] save page state failed", e);
  }
}
const PAGE = 500;

const firstDay = (() => {
  try {
    const loc = new Intl.Locale(lang);
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    return info?.firstDay ?? 1;
  } catch (_) {
    return 1;
  }
})();

const fmtDay = new Intl.DateTimeFormat(lang, { month: "long", day: "numeric", weekday: "short" });
const fmtDayFull = new Intl.DateTimeFormat(lang, {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
});
const fmtMonth = new Intl.DateTimeFormat(lang, { year: "numeric", month: "long" });
const fmtTime = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hour12: false });
const fmtShortDate = new Intl.DateTimeFormat(lang, { month: "numeric", day: "numeric" });
const fmtWd = new Intl.DateTimeFormat(lang, { weekday: "narrow" });
const WEEKDAYS = (() => {
  const s = H.startOfWeek(Date.now(), firstDay);
  return Array.from({ length: 7 }, (_, i) => fmtWd.format(H.addDays(s, i)));
})();

function safeDecode(url) {
  try {
    return decodeURI(url);
  } catch (_) {
    return url;
  }
}

function domainOf(url) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch (_) {
    return "";
  }
}

function closedWhen(ms) {
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? fmtTime.format(ms) : `${fmtShortDate.format(ms)} ${fmtTime.format(ms)}`;
}

function letterOf(domain) {
  return (String(domain).replace(/^www\./, "")[0] || "?").toUpperCase();
}

function favUrlFor(url) {
  return /^(https?|file):/i.test(url) ? `page-icon:${url}` : "";
}

function fav(pageUrl, domain, title = "") {
  const src = favUrlFor(pageUrl);
  return html`<span class="fav-box" title=${title}>
    ${src
      ? html`<img class="fav" src=${src} @error=${(e) => (e.target.dataset.err = "1")} />`
      : nothing}
    <span class="fav -letter">${letterOf(domain)}</span>
  </span>`;
}

class ZfHistoryApp extends LitElement {
  static properties = {
    view: { state: true },
    anchor: { state: true },
    calAnchor: { state: true },
    query: { state: true },
    scope: { state: true },
    merge: { state: true },
    siteFilter: { state: true },
    loading: { state: true },
    rowLimit: { state: true },
    siteLimit: { state: true },
    sel: { state: true },
    months: { state: true },
    globalResults: { state: true },
    closedMode: { state: true },
    closedData: { state: true },
    openWindows: { state: true },
  };

  constructor() {
    super();
    const saved = readUiState();
    this.view = VIEWS.includes(saved.view) ? saved.view : "day";
    this.anchor = Date.now();
    this.calAnchor = H.startOfMonth(Date.now());
    this.query = "";
    this.scope = saved.scope === "all" ? "all" : "range";
    this.merge = saved.merge !== false;
    this.siteFilter = "";
    this.loading = false;
    this.rowLimit = PAGE;
    this.siteLimit = 50;
    this.sel = new Map();
    this.months = {};
    this.globalResults = [];
    this.closedMode = false;
    this.closedData = { tabs: [], windows: [] };
    this.openWindows = new Set();
    this._closedObserver = { observe: () => this.closedMode && this._loadClosed() };
    this._loadSeq = 0;
    this._lastChecked = null;
    this._onKeydown = this._onKeydown.bind(this);
    this._onPlaces = this._onPlaces.bind(this);
    this._syncFaviconScheme = this._syncFaviconScheme.bind(this);
    this._onThemeChange = () => {
      setTimeout(this._syncFaviconScheme, 50);
      setTimeout(this._syncFaviconScheme, 200);
    };
  }

  createRenderRoot() {
    return this; // light DOM: page stylesheet applies
  }

  // ---------------------------------------------------------------- lifecycle
  connectedCallback() {
    super.connectedCallback();
    document.title = S.title;
    document.documentElement.lang = IS_ZH ? "zh-CN" : "en";
    document.addEventListener("keydown", this._onKeydown);
    window.addEventListener("hashchange", () => this._applyHash());
    PlacesObservers.addListener(
      ["page-visited", "page-removed", "history-cleared", "page-title-changed"],
      this._onPlaces
    );
    Services.obs.addObserver(this._closedObserver, Data.CLOSED_TOPIC);
    Services.prefs.addObserver("flarefox.appearance.v1", this._onThemeChange);
    Services.obs.addObserver(this._onThemeChange, "lightweight-theme-styling-update");
    this._schemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
    this._schemeMedia.addEventListener("change", this._onThemeChange);
    this._syncFaviconScheme();
    window.addEventListener("unload", () => {
      try {
        Services.obs.removeObserver(this._closedObserver, Data.CLOSED_TOPIC);
        Services.prefs.removeObserver("flarefox.appearance.v1", this._onThemeChange);
        Services.obs.removeObserver(this._onThemeChange, "lightweight-theme-styling-update");
        this._schemeMedia?.removeEventListener("change", this._onThemeChange);
      } catch (_) {}
      PlacesObservers.removeListener(
        ["page-visited", "page-removed", "history-cleared", "page-title-changed"],
        this._onPlaces
      );
    });
    this._applyHash();
    this._loadRange();
  }

  _syncFaviconScheme() {
    const bg = getComputedStyle(document.documentElement).backgroundColor;
    document.documentElement.dataset.faviconScheme = isDarkBackground(bg) ? "dark" : "light";
  }

  updated() {
    for (const img of this.querySelectorAll(".fav-box img.fav")) {
      annotateFavicon(img);
    }
  }

  willUpdate(changed) {
    if (changed.has("view") || changed.has("scope") || changed.has("merge")) {
      saveUiState({ view: this.view, scope: this.scope, merge: this.merge });
    }
    if (changed.has("view") || changed.has("anchor")) {
      if (changed.get("view") !== undefined || changed.get("anchor") !== undefined) {
        this.rowLimit = PAGE;
        this._loadRange();
      }
    }
    if (changed.has("calAnchor")) this._ensureMonths([H.monthKey(this.calAnchor)]);
  }

  _applyHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const v = p.get("view");
    if (v && VIEWS.includes(v)) this.view = v;
    if (v === "closed") this._setClosedMode(true);
    const q = p.get("q");
    if (q) this.query = q;
    const site = p.get("site");
    if (site) this.siteFilter = site;
  }

  // ---------------------------------------------------------------- derived
  get range() {
    return H.getRange(this.view, this.anchor, firstDay);
  }
  get parsedQuery() {
    return H.parseQuery(this.query);
  }
  get hasQuery() {
    return !H.isEmptyQuery(this.parsedQuery);
  }
  get globalSearch() {
    return this.scope === "all" && this.hasQuery;
  }

  _compute() {
    const [s, e] = this.range;
    const rangeVisits = [];
    for (const k of H.monthKeysOfRange(s, e)) {
      for (const v of this.months[k] || []) if (v.time >= s && v.time < e) rangeVisits.push(v);
    }
    const src = this.globalSearch ? this.globalResults : rangeVisits;
    const q = this.parsedQuery;
    const queried = this.hasQuery ? src.filter((v) => H.matchVisit(v, q)) : src;
    const filtered = this.siteFilter
      ? queried.filter((v) => v.domain === this.siteFilter)
      : queried;
    const rows = H.toRows(filtered, this.merge && !this.globalSearch);
    const by = this.view === "day" && !this.globalSearch ? "hour" : "day";
    const groups = H.groupRows(rows.slice(0, this.rowLimit), by);
    return { rangeVisits, queried, filtered, rows, groups, siteStats: H.domainStats(queried) };
  }

  get rangeLabel() {
    if (this.globalSearch) return S.scopeAll;
    const [s, e] = this.range;
    if (this.view === "day") return fmtDayFull.format(s);
    if (this.view === "month") return fmtMonth.format(s);
    return `${fmtDay.format(s)} – ${fmtDay.format(H.addDays(e, -1))}`;
  }

  _groupTitle(g) {
    if (g.key.startsWith("hour:")) return fmtTime.format(g.start);
    const prefix = g.start === H.startOfDay(Date.now()) ? `${S.today} · ` : "";
    return prefix + (H.isSameMonth(g.start, Date.now()) ? fmtDay : fmtDayFull).format(g.start);
  }

  // ---------------------------------------------------------------- loading
  async _ensureMonths(keys, force = false) {
    const missing = force ? keys : keys.filter((k) => !this.months[k]);
    if (!missing.length) return;
    const loaded = await Promise.all(
      missing.map((k) => {
        const start = H.monthKeyToTime(k);
        return Data.queryVisits(start, H.addMonths(start, 1)).catch((e) => {
          console.error(e);
          return [];
        });
      })
    );
    const next = { ...this.months };
    missing.forEach((k, i) => (next[k] = loaded[i]));
    this.months = next;
  }

  async _loadRange() {
    const seq = ++this._loadSeq;
    const [s, e] = this.range;
    const keys = H.monthKeysOfRange(s, e);
    if (keys.some((k) => !this.months[k])) this.loading = true;
    try {
      await this._ensureMonths(keys);
    } finally {
      if (seq === this._loadSeq) this.loading = false;
    }
    this._ensureMonths([H.monthKey(this.calAnchor)]);
  }

  async _runGlobalSearch() {
    const q = this.parsedQuery;
    const seq = ++this._loadSeq;
    this.loading = true;
    try {
      const res = await Data.searchAll(q.terms, q.sites);
      if (seq === this._loadSeq) this.globalResults = res;
    } catch (e) {
      console.error(e);
    } finally {
      if (seq === this._loadSeq) this.loading = false;
    }
  }

  /** Re-query every cached month (after deletions / live changes) */
  async _reloadAll() {
    const keys = Object.keys(this.months);
    this.months = {};
    await this._ensureMonths(keys, true);
    if (this.globalSearch) this._runGlobalSearch();
  }

  _onPlaces() {
    clearTimeout(this._liveTimer);
    this._liveTimer = setTimeout(() => this._reloadAll(), 800);
  }

  // ---------------------------------------------------------------- navigation
  _setClosedMode(on) {
    this.closedMode = on;
    if (on) this._loadClosed();
    this.querySelector(".main")?.scrollTo({ top: 0 });
  }
  _loadClosed() {
    this.closedData = Data.getRecentlyClosed();
  }
  _restoreClosed(item) {
    Data.restoreClosed(item.closedId, window.browsingContext.topChromeWindow);
    this._loadClosed();
  }
  _restoreAllClosedTabs(list) {
    const win = window.browsingContext.topChromeWindow;
    // 从最早关闭的开始恢复，标签顺序与关闭前一致
    for (const t of [...list].reverse()) Data.restoreClosed(t.closedId, win);
    this._loadClosed();
  }
  _forgetClosed(item) {
    Data.forgetClosed(item);
    this._loadClosed();
  }
  _toggleWindowTabs(id) {
    const next = new Set(this.openWindows);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.openWindows = next;
  }
  _onClosedTabClick(e, t) {
    e.preventDefault();
    if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) this._restoreClosed(t);
    else this._onLinkClick(e, t.url);
  }

  _setView(v) {
    this.closedMode = false;
    if (this.globalSearch) this.scope = "range";
    this.view = v;
    this.calAnchor = H.startOfMonth(this.anchor);
  }
  _shift(dir) {
    this.anchor = H.shiftAnchor(this.view, this.anchor, dir);
    this.calAnchor = H.startOfMonth(this.anchor);
    this.querySelector(".main")?.scrollTo({ top: 0 });
  }
  _goToday() {
    this.closedMode = false;
    this.anchor = Date.now();
    this.calAnchor = H.startOfMonth(Date.now());
  }
  _pickDay(t) {
    this.closedMode = false;
    if (this.globalSearch) this.scope = "range";
    this.anchor = t;
    this.view = "day";
    this.calAnchor = H.startOfMonth(t);
    this.querySelector(".main")?.scrollTo({ top: 0 });
  }
  _toggleSite(d) {
    this.siteFilter = this.siteFilter === d ? "" : d;
    this.rowLimit = PAGE;
    this._clearSel();
  }
  _onQueryInput(e) {
    this.query = e.target.value;
    this._afterQueryChange();
  }
  _setScope(s) {
    this.scope = s;
    this._afterQueryChange();
  }
  _afterQueryChange() {
    this.rowLimit = PAGE;
    this._clearSel();
    if (this.globalSearch) {
      clearTimeout(this._globalTimer);
      this._globalTimer = setTimeout(() => this._runGlobalSearch(), 250);
    }
  }

  // ---------------------------------------------------------------- links
  _onLinkClick(e, url) {
    e.preventDefault();
    if (e.button > 1) return;
    let where = "tab";
    if (e.shiftKey) where = "window";
    else if (e.button === 1 || e.ctrlKey || e.metaKey) where = "tabshifted";
    const win = window.browsingContext.topChromeWindow;
    win.openTrustedLinkIn(url, where, { relatedToCurrent: true });
  }

  // ---------------------------------------------------------------- selection
  _onCheck(e, r, visibleRows) {
    const next = new Map(this.sel);
    const on = !next.has(r.visit.id);
    if (e.shiftKey && this._lastChecked) {
      const a = visibleRows.findIndex((x) => x.visit.id === this._lastChecked);
      const b = visibleRows.findIndex((x) => x.visit.id === r.visit.id);
      if (a !== -1 && b !== -1) {
        const [from, to] = a < b ? [a, b] : [b, a];
        for (let i = from; i <= to; i++) {
          if (on) next.set(visibleRows[i].visit.id, visibleRows[i].visit);
          else next.delete(visibleRows[i].visit.id);
        }
      }
    } else if (on) next.set(r.visit.id, r.visit);
    else next.delete(r.visit.id);
    this._lastChecked = r.visit.id;
    this.sel = next;
  }
  _clearSel() {
    this.sel = new Map();
    this._lastChecked = null;
  }

  // ---------------------------------------------------------------- deletion
  /** Merged rows stand for all their merged visits */
  _expandRows(target, c) {
    if (!this.merge || this.globalSearch) return target.map((r) => r.visit);
    const ids = new Set(target.map((r) => r.visit.id));
    const sorted = [...c.filtered].sort((a, b) => b.time - a.time);
    const out = [];
    let i = 0;
    for (const row of c.rows) {
      const take = ids.has(row.visit.id);
      for (let n = 0; n < row.count; n++, i++) if (take) out.push(sorted[i]);
    }
    return out;
  }

  async _deleteRows(target) {
    const c = this._compute();
    if (this.globalSearch) {
      await this._deleteUrls(target.map((r) => r.visit.url), true);
      return;
    }
    const visits = this._expandRows(target, c);
    await Data.deleteVisits(visits.map((v) => v.time));
    this._clearSel();
    await this._reloadAll();
  }

  async _deleteSelectedVisits() {
    const c = this._compute();
    await this._deleteRows(c.rows.filter((r) => this.sel.has(r.visit.id)));
  }

  async _deleteUrls(urls, skipConfirm = false) {
    const uniq = [...new Set(urls)];
    if (!skipConfirm && uniq.length > 1 && !confirm(S.confirmUrls(uniq.length))) return;
    await Data.deleteUrls(uniq);
    this._clearSel();
    await this._reloadAll();
  }

  async _deleteSite(domain) {
    const n = await Data.countHostUrls(domain);
    if (!n || !confirm(S.confirmSite(domain, n))) return;
    await Data.deleteHost(domain);
    if (this.siteFilter === domain) this.siteFilter = "";
    this._clearSel();
    await this._reloadAll();
  }

  async _deleteCurrentRange() {
    if (!confirm(S.confirmRange(this.rangeLabel))) return;
    const [s, e] = this.range;
    await Data.deleteRange(s, e);
    this._clearSel();
    await this._reloadAll();
  }

  // ---------------------------------------------------------------- keyboard
  _onKeydown(e) {
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA") && t.type !== "checkbox") return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "/") {
      e.preventDefault();
      this.querySelector(".search input")?.focus();
    } else if (e.key === "ArrowLeft" && !this.closedMode) this._shift(-1);
    else if (e.key === "ArrowRight" && !this.closedMode) this._shift(1);
    else if (e.key === "Escape") {
      if (this.sel.size) this._clearSel();
      else if (this.siteFilter) this.siteFilter = "";
      else if (this.query) {
        this.query = "";
        this._afterQueryChange();
      }
    } else if (e.key === "Delete" && this.sel.size) this._deleteSelectedVisits();
  }

  _onSearchKeydown(e) {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    if (this.query) {
      this.query = "";
      this._afterQueryChange();
    } else e.target.blur();
  }

  // ---------------------------------------------------------------- render
  render() {
    const c = this._compute();
    return html`<div
      class="HistoryPage"
      data-view=${this.view}
      data-closed=${this.closedMode}
      data-has-sel=${this.sel.size > 0}
    >
      ${this._renderTop()}
      <div class="body">${this._renderSide(c)} ${this._renderMain(c)}</div>
    </div>`;
  }

  _renderTop() {
    return html`<header class="top">
      <div class="brand"><img class="brand-logo" src="chrome://flarefox/content/icons/flarefox.svg" alt="" />${S.title}</div>
      <div class="views">
        ${VIEWS.map(
          (v) => html`<button
            data-active=${this.view === v && !this.globalSearch && !this.closedMode}
            @click=${() => this._setView(v)}
          >
            ${S[v]}
          </button>`
        )}
        <button
          class="closed-btn"
          data-active=${this.closedMode}
          title=${S.closedHint}
          @click=${() => this._setClosedMode(true)}
        >
          ${S.closed}
        </button>
      </div>
      <div class="nav">
        <button class="icon" title=${S.prev} @click=${() => this._shift(-1)}>‹</button>
        <button class="today" @click=${() => this._goToday()}>${S.today}</button>
        <button class="icon" title=${S.next} @click=${() => this._shift(1)}>›</button>
        <div class="range-label">${this.rangeLabel}</div>
      </div>
      <div class="search">
        <svg class="search-icon"><use href="#icon_search"></use></svg>
        <input
          .value=${this.query}
          placeholder=${S.searchPh}
          @input=${(e) => this._onQueryInput(e)}
          @keydown=${(e) => this._onSearchKeydown(e)}
        />
        <div class="scope" title=${S.scopeHint}>
          <button data-active=${this.scope === "range"} @click=${() => this._setScope("range")}>
            ${S.scopeRange}
          </button>
          <button data-active=${this.scope === "all"} @click=${() => this._setScope("all")}>
            ${S.scopeAll}
          </button>
        </div>
      </div>
    </header>`;
  }

  _renderSide(c) {
    const counts = H.dayCounts(this.months[H.monthKey(this.calAnchor)] || []);
    const max = Math.max(0, ...Object.values(counts));
    const [rs, re] = this.range;
    const days = H.monthGrid(this.calAnchor, firstDay);
    const sites = c.siteStats.slice(0, this.siteLimit);
    return html`<aside class="side">
      <div class="cal">
        <div class="cal-head">
          <button class="icon" @click=${() => (this.calAnchor = H.addMonths(this.calAnchor, -1))}>‹</button>
          <div class="cal-title">${fmtMonth.format(this.calAnchor)}</div>
          <button class="icon" @click=${() => (this.calAnchor = H.addMonths(this.calAnchor, 1))}>›</button>
        </div>
        <div class="cal-grid">
          ${WEEKDAYS.map((w) => html`<div class="wd">${w}</div>`)}
          ${days.map((t) => {
            const n = counts[H.dayKey(t)] || 0;
            return html`<button
              class="day"
              data-out=${!H.isSameMonth(t, this.calAnchor)}
              data-today=${H.isToday(t)}
              data-in-range=${!this.globalSearch && t >= rs && t < re}
              data-heat=${H.heatLevel(n, max)}
              title=${`${fmtDayFull.format(t)}\n${S.visits(n)}`}
              @click=${() => this._pickDay(t)}
            >
              ${new Date(t).getDate()}
            </button>`;
          })}
        </div>
      </div>
      <div class="sites">
        <div class="sites-title">
          <span>${S.sites}</span>
          ${this.siteFilter
            ? html`<button class="link" @click=${() => (this.siteFilter = "")}>${S.allSites}</button>`
            : nothing}
        </div>
        ${sites.map(
          (s) => html`<div
            class="site"
            data-active=${this.siteFilter === s.domain}
            @click=${() => this._toggleSite(s.domain)}
          >
            ${fav(`https://${s.domain}/`, s.domain)}
            <div class="site-name">${s.domain}</div>
            <div class="site-count">${s.count}</div>
            <button
              class="del"
              title=${S.delSite}
              @click=${(e) => {
                e.stopPropagation();
                this._deleteSite(s.domain);
              }}
            >
              <svg><use href="#icon_trash"></use></svg>
            </button>
          </div>`
        )}
        ${c.siteStats.length > this.siteLimit
          ? html`<button class="link more" @click=${() => (this.siteLimit += 50)}>${S.showMore}</button>`
          : nothing}
      </div>
      <div class="footer-hint">${S.hotkeys}</div>
    </aside>`;
  }

  _renderClosed() {
    const terms = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (text) => terms.every((t) => text.toLowerCase().includes(t));
    const tabs = this.closedData.tabs.filter((t) => match(`${t.title}\n${t.url}`));
    const wins = this.closedData.windows.filter((w) =>
      match([w.title, ...w.tabs.map((x) => `${x.title}\n${x.url}`)].join("\n"))
    );
    const empty = !tabs.length && !wins.length;
    const link = (t, onClick, title = t.title) => html`<a
      class="title"
      href=${t.url}
      title=${`${t.title}\n${safeDecode(t.url)}`}
      @click=${onClick}
      @auxclick=${(e) => this._onLinkClick(e, t.url)}
      >${title || safeDecode(t.url)}</a
    >`;
    const acts = (item) => html`<div class="acts closed-acts">
      <button class="restore" @click=${() => this._restoreClosed(item)}>${S.restore}</button>
      <button title=${S.forget} @click=${() => this._forgetClosed(item)}>
        <svg><use href="#icon_trash"></use></svg>
      </button>
    </div>`;

    return html`<main class="main closed-view">
      <div class="toolbar">
        <div class="summary">${S.closedCount(tabs.length, wins.length)}</div>
        ${tabs.length > 1
          ? html`<button @click=${() => this._restoreAllClosedTabs(tabs)}>${S.restoreAllTabs}</button>`
          : nothing}
      </div>
      ${empty ? html`<div class="empty">${this.hasQuery ? S.emptySearch : S.noClosed}</div>` : nothing}
      ${wins.length
        ? html`<section class="group">
            <h3 class="group-title">${S.closedWindows}</h3>
            ${wins.map((w) => {
              const open = this.openWindows.has(w.closedId);
              const first = w.tabs[0] || { url: "" };
              return html`<div class="row closed-row">
                  <div class="time">${closedWhen(w.closedAt)}</div>
                  ${fav(first.url, domainOf(first.url))}
                  <button class="title win-toggle" title=${S.showTabs} @click=${() => this._toggleWindowTabs(w.closedId)}>
                    <span class="caret">${open ? "▾" : "▸"}</span>${w.title}
                    <span class="sub">${S.windowTabs(w.tabs.length)}</span>
                  </button>
                  ${acts(w)}
                </div>
                ${open
                  ? w.tabs.map(
                      (t) => html`<div class="row closed-row sub-row">
                        <div class="time"></div>
                        ${fav(t.url, domainOf(t.url))}
                        ${link(t, (e) => this._onLinkClick(e, t.url))}
                        <div class="domain">${domainOf(t.url)}</div>
                      </div>`
                    )
                  : nothing}`;
            })}
          </section>`
        : nothing}
      ${tabs.length
        ? html`<section class="group">
            <h3 class="group-title">${S.closedTabs}</h3>
            ${tabs.map(
              (t) => html`<div class="row closed-row" title=${S.clickRestores}>
                <div class="time">${closedWhen(t.closedAt)}</div>
                ${fav(t.url, domainOf(t.url))}
                ${link(t, (e) => this._onClosedTabClick(e, t))}
                <div class="domain">${domainOf(t.url)}</div>
                ${acts(t)}
              </div>`
            )}
          </section>`
        : nothing}
    </main>`;
  }

  _renderMain(c) {
    if (this.closedMode) return this._renderClosed();
    const showMonth = this.view === "month" && !this.globalSearch && !this.hasQuery;
    let content;
    if (this.loading) content = html`<div class="loading">${S.loading}</div>`;
    else if (showMonth) content = this._renderMonth(c);
    else content = this._renderList(c);

    return html`<main class="main">
      <div class="toolbar">
        <div class="summary">
          ${S.visits(c.filtered.length)}${this.siteFilter ? ` · ${this.siteFilter}` : ""}
        </div>
        <label class="opt" title=${S.mergeHint}>
          <input
            type="checkbox"
            .checked=${this.merge}
            @change=${(e) => (this.merge = e.target.checked)}
          />
          <span>${S.merge}</span>
        </label>
        ${!this.globalSearch && c.rangeVisits.length
          ? html`<button class="danger" @click=${() => this._deleteCurrentRange()}>
              ${S.delRange[this.view]}
            </button>`
          : nothing}
      </div>
      ${this.sel.size
        ? html`<div class="selbar">
            <span>${S.selected(this.sel.size)}</span>
            <button class="danger" @click=${() => this._deleteSelectedVisits()}>${S.delSelVisits}</button>
            <button
              class="danger"
              @click=${() => this._deleteUrls([...this.sel.values()].map((v) => v.url))}
            >
              ${S.delSelUrls}
            </button>
            <button @click=${() => this._clearSel()}>${S.clearSel}</button>
          </div>`
        : nothing}
      ${content}
    </main>`;
  }

  _renderMonth(c) {
    const byDay = {};
    for (const v of c.filtered) (byDay[H.dayKey(v.time)] ??= []).push(v);
    const max = Math.max(0, ...Object.values(byDay).map((l) => l.length));
    return html`<div class="month">
      ${WEEKDAYS.map((w) => html`<div class="wd">${w}</div>`)}
      ${H.monthGrid(this.anchor, firstDay).map((t) => {
        const list = byDay[H.dayKey(t)] || [];
        const top = H.domainStats(list).slice(0, 6);
        return html`<div
          class="mcell"
          data-out=${!H.isSameMonth(t, this.anchor)}
          data-today=${H.isToday(t)}
          data-heat=${H.heatLevel(list.length, max)}
          @click=${() => this._pickDay(t)}
        >
          <div class="mnum">${new Date(t).getDate()}</div>
          ${list.length ? html`<div class="mcount">${S.visits(list.length)}</div>` : nothing}
          <div class="mtop">
            ${top.map((s) => {
              const sample = list.find((v) => v.domain === s.domain);
              return fav(sample?.url || "", s.domain, s.domain);
            })}
          </div>
        </div>`;
      })}
    </div>`;
  }

  _renderList(c) {
    if (!c.groups.length) {
      return html`<div class="empty">
        ${this.hasQuery || this.siteFilter ? S.emptySearch : S.empty}
      </div>`;
    }
    const visibleRows = c.groups.flatMap((g) => g.rows);
    return html`${c.groups.map(
        (g) => html`<section class="group">
          <h3 class="group-title">
            <span>${this._groupTitle(g)}</span><span class="group-count">${g.rows.length}</span>
          </h3>
          ${g.rows.map((r) => this._renderRow(r, visibleRows))}
        </section>`
      )}
      ${c.rows.length > this.rowLimit
        ? html`<button class="link more" @click=${() => (this.rowLimit += PAGE)}>
            ${S.showMore} (${c.rows.length - this.rowLimit})
          </button>`
        : nothing}`;
  }

  _renderRow(r, visibleRows) {
    const v = r.visit;
    const selected = this.sel.has(v.id);
    return html`<div class="row" data-sel=${selected}>
      <input
        class="check"
        type="checkbox"
        .checked=${selected}
        @click=${(e) => this._onCheck(e, r, visibleRows)}
      />
      <div class="time">${fmtTime.format(v.time)}</div>
      ${fav(v.url, v.domain)}
      <a
        class="title"
        href=${v.url}
        title=${`${v.title}\n${safeDecode(v.url)}`}
        @click=${(e) => this._onLinkClick(e, v.url)}
        @auxclick=${(e) => this._onLinkClick(e, v.url)}
        >${v.title || safeDecode(v.url)}</a
      >
      ${r.count > 1 ? html`<div class="count">×${r.count}</div>` : nothing}
      <button class="domain" title=${S.filterSite} @click=${() => this._toggleSite(v.domain)}>
        ${v.domain}
      </button>
      <div class="acts">
        <button title=${S.delThisVisit} @click=${() => this._deleteRows([r])}>
          <svg><use href="#icon_trash"></use></svg>
        </button>
        <button title=${S.delUrl} @click=${() => this._deleteUrls([v.url])}>∞</button>
      </div>
    </div>`;
  }
}

customElements.define("zf-history-app", ZfHistoryApp);
