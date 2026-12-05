/* Scene 02 — tree tabs in the real sidebar: fold a branch, drag a subtree (ghost card + drop line, then the FLIP
 * landing of sidebar.mjs), close a branch with the close-tree button, and the tree coming back after a restart. */
(function () {
  "use strict";
  const { seg, ease, lerp } = window.FX;
  const T = (id, parentId, zh, en, icon, f = {}) => ({ id, parentId, zh, en, icon, ...f });
  const BASE = [
    T("g1", "", "sanhua1/flarefox：更加优雅高效的 Firefox", "sanhua1/flarefox: a more elegant, efficient Firefox", "github"),
    T("g2", "g1", "Issues · sanhua1/flarefox", "Issues · sanhua1/flarefox", "github"),
    T("g3", "g2", "#42 拖到折叠的分组上时自动展开", "#42 Auto-expand folded branch on drag hover", "github"),
    T("g4", "", "MDN Web Docs", "MDN Web Docs", "mdn"),
    T("g5", "g4", "color-mix() - CSS | MDN", "color-mix() - CSS | MDN", "mdn", { active: true }),
    T("g6", "g4", "content-visibility - CSS | MDN", "content-visibility - CSS | MDN", "mdn"),
    T("g7", "", "维基百科 — Firefox", "Wikipedia — Firefox", "wikipedia"),
    T("g8", "g7", "Gecko", "Gecko", "wikipedia"),
    T("g9", "g7", "SpiderMonkey", "SpiderMonkey", "wikipedia"),
    T("g10", "", "Lo-fi beats to relax/study to — YouTube", "Lo-fi beats to relax/study to — YouTube", "youtube", { soundPlaying: true }),
  ];
  const ORDER_MOVED = ["g4", "g5", "g6", "g1", "g2", "g3", "g7", "g8", "g9", "g10"];
  const SB_Y = 129; // sidebar top inside the window (measured)
  const P = { fold: 0.115, drop: 0.58, close: 0.705 };

  function tabsAt(p) {
    let tabs = BASE.map((t) => ({ ...t }));
    if (p >= P.fold) tabs.find((t) => t.id === "g7").folded = true;
    if (p >= P.drop) tabs = ORDER_MOVED.map((id) => tabs.find((t) => t.id === id));
    if (p >= P.close) tabs = tabs.filter((t) => !["g1", "g2", "g3"].includes(t.id));
    return tabs;
  }

  const CURSOR = [
    { p: 0, at: "page", fx: 0.5, fy: 0.75 },
    { p: 0.08, at: "sb:twisty:g7" },
    { p: 0.105, at: "sb:twisty:g7", down: true },
    { p: 0.115, at: "sb:twisty:g7" },
    { p: 0.2, at: "sb:twisty:g7", dx: 60, dy: 40 },
    { p: 0.36, at: "sb:row:g4", fx: 0.4 },
  ];
  const CURSOR_AFTER = [
    { p: 0.585, at: "sb:row:g4", fx: 0.4 },
    { p: 0.66, at: "sb:closeTree:g1" },
    { p: 0.69, at: "sb:closeTree:g1", down: true },
    { p: 0.705, at: "sb:closeTree:g1" },
    { p: 0.8, at: "page", fx: 0.45, fy: 0.7 },
    { p: 1, at: "page", fx: 0.45, fy: 0.7 },
  ];

  window.FX.defineScene("tree", (scene) => {
    const win = window.FX.mountWindow(scene.querySelector(".mock"));
    let grab = null; // geometry captured when the drag starts

    function update(p) {
      const api = win.api;
      const state = {
        url: "https://developer.mozilla.org/docs/Web/CSS/color_value/color-mix",
        page: { title: { zh: "color-mix()", en: "color-mix()" }, sub: { zh: "CSS 函数 · MDN Web Docs", en: "CSS function · MDN Web Docs" }, variant: "alt" },
        sidebar: { tabs: tabsAt(p), hover: null, drag: null, opacity: 1 },
      };
      if (p > 0.08 && p < P.fold) state.sidebar.hover = "twisty:g7";
      if (p > 0.34 && p < 0.4) state.sidebar.hover = "row:g4";
      if (p > 0.62 && p < P.close) state.sidebar.hover = "closeTree:g1";

      if (p >= 0.4 && p < P.drop && api) {
        // pressed on MDN (g4) and dragged above the first tab: whole subtree moves (ghost +2, dashed source rows)
        if (!grab) {
          const r4 = api.rectOf("sb:row:g4"), r1 = api.rectOf("sb:row:g1");
          if (r4 && r1) grab = { x: r4.x + r4.w * 0.4, from: r4.y, to: r1.y + 3 };
        }
        if (grab) {
          const t = ease(seg(p, 0.41, 0.55));
          const cy = lerp(grab.from + 14, grab.to, t);
          state.sidebar.drag = {
            ids: ["g4", "g5", "g6"],
            x: 5,
            y: cy - 14 - SB_Y,
            line: t > 0.6 ? { beforeId: "g1", depth: 0 } : null,
            shift: t > 0.6 ? { g1: "shift-down" } : {},
          };
          state.cursor = { x: grab.x, y: cy, down: true };
        }
      } else if (p < 0.4) grab = null;

      if (!state.cursor) {
        const keys = p < 0.4 ? CURSOR : CURSOR_AFTER;
        state.cursor = { keys, p };
        if (p >= 0.4 && p < 0.585) state.cursor = { keys: CURSOR_AFTER, p: 0.585 };
      }
      // restart: the window goes away and comes back with the same tree
      if (p > 0.84) {
        const k = seg(p, 0.84, 0.89) * (1 - seg(p, 0.9, 0.95));
        state.sidebar.opacity = 1 - k;
        state.page.fade = k;
        state.cursor = { hidden: true };
      }
      win.render(state);
    }
    return { update, ready: win.ready, still: 0.6, duration: 8800 };
  });
})();
