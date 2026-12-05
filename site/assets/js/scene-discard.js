/* Scene 03 — automatic discarding in the real sidebar: as idle time passes, background tabs become unloaded
 * (the sidebar's real .is-discarded look); the audible tab, the one with form input and the pinned tabs stay.
 * Then the real tab context menu: "Unload This Tab Now". Idle time / memory are shown next to the demo (site UI). */
(function () {
  "use strict";
  const { seg, ease } = window.FX;
  const T = (id, parentId, zh, en, icon, f = {}) => ({ id, parentId, zh, en, icon, ...f });
  const TABS = [
    T("d1", "", "MDN Web Docs", "MDN Web Docs", "mdn", { active: true, mem: 260 }),
    T("d2", "", "YouTube Music — 正在播放", "YouTube Music — playing", "ytmusic", { soundPlaying: true, mem: 420 }),
    T("d3", "", "结算 — 填写收货地址", "Checkout — shipping address", "shop", { mem: 240 }),
    T("d4", "", "Hacker News", "Hacker News", "hn", { at: 15, mem: 190 }),
    T("d5", "d4", "Show HN: 一个原生树形标签侧栏", "Show HN: A native tree-tabs sidebar", "hn", { at: 17, mem: 210 }),
    T("d6", "", "Stack Overflow — 如何把树结构拍平成列表", "Stack Overflow — How to flatten a tree", "stackoverflow", { at: 21, mem: 330 }),
    T("d7", "", "4K 延时摄影 — YouTube", "4K timelapse — YouTube", "youtube", { at: 26, mem: 640 }),
    T("d8", "", "Reddit — r/firefox", "Reddit — r/firefox", "reddit", { mem: 380 }),
  ];
  // The three pinned demo tabs are shown in every window and stay loaded in this scene.
  const PINNED_MEMORY = 490;
  const TOTAL = TABS.reduce((a, t) => a + t.mem, PINNED_MEMORY);
  const UNLOAD_AT = 0.765;

  const CURSOR = [
    { p: 0, at: "page", fx: 0.6, fy: 0.8 },
    { p: 0.58, at: "page", fx: 0.6, fy: 0.8 },
    { p: 0.63, at: "sb:row:d8", fx: 0.35 },
    { p: 0.64, at: "sb:row:d8", fx: 0.35, down: true },
    { p: 0.65, at: "sb:row:d8", fx: 0.35 },
    { p: 0.72, at: "menu:flarefox-tab-unload", fx: 0.3 },
    { p: 0.75, at: "menu:flarefox-tab-unload", fx: 0.3, down: true },
    { p: UNLOAD_AT, at: "menu:flarefox-tab-unload", fx: 0.3 },
    { p: 0.85, at: "page", fx: 0.55, fy: 0.75 },
    { p: 1, at: "page", fx: 0.55, fy: 0.75 },
  ];

  window.FX.defineScene("discard", (scene) => {
    const win = window.FX.mountWindow(scene.querySelector(".mock"));
    const clock = scene.querySelector("[data-meter-clock]");
    const mem = scene.querySelector("[data-meter-mem]");
    const bar = scene.querySelector("[data-meter-bar]");
    let menuAnchor = null;

    function update(p) {
      const min = 40 * seg(p, 0.04, 0.56);
      const tabs = TABS.map((t) => {
        const discarded = (t.at != null && min >= t.at) || (t.id === "d8" && p >= UNLOAD_AT);
        return { ...t, discarded };
      });
      const used = tabs.reduce((a, t) => a + (t.discarded ? t.mem * 0.06 : t.mem), PINNED_MEMORY);
      const mm = Math.floor(min), ss = Math.floor((min - mm) * 60);
      clock.textContent = `+${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
      mem.textContent = (used / 1024).toFixed(2) + " GB";
      bar.style.transform = `scaleX(${used / TOTAL})`;
      scene.classList.toggle("saved", used < TOTAL * 0.7);

      const state = {
        url: "https://developer.mozilla.org/",
        page: { title: { zh: "MDN Web Docs", en: "MDN Web Docs" }, sub: { zh: "为 Web 开发者提供的资料", en: "Resources for developers, by developers" }, variant: "alt" },
        sidebar: { tabs, hover: p > 0.62 && p < 0.645 ? "row:d8" : null },
        cursor: { keys: CURSOR, p },
      };
      if (p >= 0.645 && p < UNLOAD_AT) {
        // the menu opens where the right button was released
        if (!menuAnchor && win.api) {
          const r = win.api.rectOf("sb:row:d8");
          if (r) menuAnchor = [r.x + r.w * 0.35 + 2, r.y + r.h / 2 + 2];
        }
        state.menu = { at: menuAnchor || [120, 400], opacity: ease(seg(p, 0.645, 0.655)), hover: p > 0.71 ? "flarefox-tab-unload" : null };
        state.sidebar.hover = "row:d8";
      } else if (p < 0.645) menuAnchor = null;
      win.render(state);
    }
    return { update, ready: win.ready, still: 0.74, duration: 9100 };
  });
})();
