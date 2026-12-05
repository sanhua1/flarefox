/* Scene 00 — Firefox's classic layout turns into Flarefox. The window is demo/window.html: at the end it is the
 * real Flarefox chrome (measured) with the real sidebar; `morph` drives the transition. */
(function () {
  "use strict";
  const { seg } = window.FX;
  const T = (id, parentId, zh, en, icon, f = {}) => ({ id, parentId, zh, en, icon, ...f });
  const TABS = [
    T("a", "", "sanhua1/flarefox：更加优雅高效的 Firefox", "sanhua1/flarefox: a more elegant, efficient Firefox", "github", { active: true }),
    T("b", "a", "Issues · sanhua1/flarefox", "Issues · sanhua1/flarefox", "github"),
    T("c", "a", "Pull requests · sanhua1/flarefox", "Pull requests · sanhua1/flarefox", "github"),
    T("d", "", "MDN Web Docs", "MDN Web Docs", "mdn"),
    T("e", "d", "color-mix() - CSS | MDN", "color-mix() - CSS | MDN", "mdn"),
    T("f", "e", "content-visibility - CSS | MDN", "content-visibility - CSS | MDN", "mdn"),
    T("g", "", "维基百科 — Firefox", "Wikipedia — Firefox", "wikipedia"),
    T("h", "", "Lo-fi beats to relax/study to — YouTube", "Lo-fi beats to relax/study to — YouTube", "youtube", { soundPlaying: true }),
  ];
  const PAGE = { title: { zh: "sanhua1/flarefox", en: "sanhua1/flarefox" }, sub: { zh: "更加优雅高效的 Firefox。", en: "A more elegant, efficient Firefox." } };

  window.FX.defineScene("hero", (scene) => {
    const win = window.FX.mountWindow(scene.querySelector(".mock"));
    function update(p) {
      win.render({
        url: "https://github.com/sanhua1/flarefox",
        page: PAGE,
        sidebar: { tabs: TABS },
        morph: {
          bar: seg(p, 0.12, 0.36),
          side: seg(p, 0.08, 0.22),
          extras: seg(p, 0.3, 0.52),
          pins: seg(p, 0.31, 0.55),
          tabs: TABS.map((_, i) => seg(p, 0.38 + i * 0.03, 0.56 + i * 0.03)),
          page: seg(p, 0.7, 0.88),
          top: seg(p, 0.68, 0.8),
        },
      });
    }
    return { update, ready: win.ready, still: 1, duration: 4400, lead: 2000 };
  });
})();
