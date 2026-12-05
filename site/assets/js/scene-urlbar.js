/* Scene 04 — the real full-URL view (urlbar-full.css + the same DOM as FlarefoxUrlbarFull.sys.mjs): click the narrow
 * address bar, the whole address wraps and the parameters are listed; "Remove tracking", then "Copy". */
(function () {
  "use strict";
  const URL_ =
    "https://shop.example.com/products/mechanical-keyboard?id=8812&color=graphite&utm_source=newsletter&utm_medium=email&utm_campaign=winter_sale&fbclid=IwAR2xk9Lq3hP0vT";
  const T = (id, parentId, zh, en, icon, f = {}) => ({ id, parentId, zh, en, icon, ...f });
  const TABS = [
    T("u1", "", "邮箱 — 新品通讯：冬季特卖", "Mail — Newsletter: winter sale", "gmail"),
    T("u2", "u1", "机械键盘 · Graphite — Example Shop", "Mechanical keyboard · Graphite — Example Shop", "shop", { active: true }),
    T("u3", "", "MDN Web Docs", "MDN Web Docs", "mdn"),
    T("u4", "", "维基百科 — Firefox", "Wikipedia — Firefox", "wikipedia"),
  ];
  const CLICK = 0.09, DROP = 0.4, COPY = 0.6;
  const CURSOR = [
    { p: 0, at: "page", fx: 0.5, fy: 0.7 },
    { p: 0.075, at: "urlbar", fx: 0.62 },
    { p: 0.085, at: "urlbar", fx: 0.62, down: true },
    { p: CLICK, at: "urlbar", fx: 0.62 },
    { p: 0.2, at: "page", fx: 0.2, fy: 0.45 },
    { p: 0.36, at: "urlx:drop-tracking", fx: 0.5 },
    { p: 0.39, at: "urlx:drop-tracking", fx: 0.5, down: true },
    { p: DROP, at: "urlx:drop-tracking", fx: 0.5 },
    { p: 0.56, at: "urlx:copy" },
    { p: 0.59, at: "urlx:copy", down: true },
    { p: COPY, at: "urlx:copy" },
    { p: 0.8, at: "page", fx: 0.25, fy: 0.75 },
    { p: 1, at: "page", fx: 0.25, fy: 0.75 },
  ];

  window.FX.defineScene("urlbar", (scene) => {
    const win = window.FX.mountWindow(scene.querySelector(".mock"));
    function update(p) {
      const state = {
        url: URL_,
        page: { title: { zh: "机械键盘 · Graphite", en: "Mechanical keyboard · Graphite" }, sub: { zh: "Example Shop", en: "Example Shop" } },
        sidebar: { tabs: TABS },
        cursor: { keys: CURSOR, p },
      };
      if (p >= CLICK) {
        state.urlx = {
          original: URL_,
          removed: p >= DROP ? "tracking" : [],
          copied: p >= COPY && p < 0.78,
          hover: p > 0.34 && p < DROP ? "drop-tracking" : p > 0.54 && p < 0.8 ? "copy" : null,
        };
      } else if (p > 0.06) state.buttonHover = null;
      win.render(state);
    }
    return { update, ready: win.ready, still: 0.5, duration: 7200 };
  });
})();
