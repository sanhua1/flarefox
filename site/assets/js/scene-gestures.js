/* Scene 05 — mouse gestures, drawn like FlarefoxGestures.sys.mjs: a 6px accent-coloured trail and the dark label
 * (arrows + command name from gesture-logic.mjs) in the middle of the page. The shapes are the default gestures
 * (DEFAULT_GESTURES: ← back, counter-clockwise circle reload, cross close tab, ←↓ scroll to bottom), and each one
 * really happens in the window: back, the reload button turns into stop while the tab loads, the tab closes. */
(function () {
  "use strict";
  const { seg, lerp } = window.FX;
  const T = (id, parentId, zh, en, icon, f = {}) => ({ id, parentId, zh, en, icon, ...f });
  const G = [
    { command: "back", scale: 1.8, a: 0.06, b: 0.16 },
    { command: "reload", scale: 0.95, a: 0.28, b: 0.42 },
    { command: "closeTab", scale: 1.25, a: 0.54, b: 0.66 },
    { command: "scrollBottom", scale: 1.35, a: 0.78, b: 0.88 },
  ];

  /** Pattern segments → a slightly hand-drawn polyline centred in the page area. */
  function polyline(pattern, scale, page) {
    const pts = [[0, 0]];
    for (const [dx, dy] of pattern) {
      const [x, y] = pts[pts.length - 1];
      const n = 8;
      for (let k = 1; k <= n; k++) pts.push([x + (dx * scale * k) / n, y + (dy * scale * k) / n]);
    }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const cx = page.x + page.w / 2 - (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = page.y + page.h / 2 - (Math.min(...ys) + Math.max(...ys)) / 2;
    return pts.map(([x, y], i) => [x + cx + Math.sin(i * 0.9) * 1.6, y + cy + Math.cos(i * 0.7) * 1.6]);
  }
  /** First fraction t of a polyline (by length). */
  function partial(pts, t) {
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const goal = len[len.length - 1] * t;
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      if (len[i] <= goal) out.push(pts[i]);
      else {
        const k = (goal - len[i - 1]) / (len[i] - len[i - 1] || 1);
        out.push([lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]);
        break;
      }
    }
    return out;
  }

  window.FX.defineScene("gestures", (scene) => {
    const win = window.FX.mountWindow(scene.querySelector(".mock"));
    let shapes = null;

    function update(p) {
      const api = win.api;
      if (!shapes && api?.gestures) {
        // content area of the demo window (page starts after the 303px left column; window = the mock's design size)
        const fit = scene.querySelector(".mock-fit");
        const page = { x: 303, y: 0, w: +fit.dataset.w - 303, h: +fit.dataset.h };
        shapes = G.map((g) => polyline(api.gestures[g.command], g.scale, page));
      }
      const back = p >= 0.165, closed = p >= 0.665;
      const loading = seg(p, 0.425, 0.5);
      const tabs = [
        T("s1", "", "文档 — 快速上手", "Docs — Getting started", "docs"),
        T("s2", "", "Hacker News", "Hacker News", "hn"),
        T("s3", "", back ? "博客 — 第 1 篇" : "博客 — 第 2 篇", back ? "Blog — part 1" : "Blog — part 2", "news", { active: !closed, busy: loading > 0 && loading < 1 }),
        T("s4", "", "Firefox — 维基百科", "Firefox — Wikipedia", "wikipedia", { active: closed }),
        T("s5", "", "4K 延时摄影 — YouTube", "4K timelapse — YouTube", "youtube"),
      ].filter((t) => !(closed && t.id === "s3"));

      const state = {
        url: closed ? "https://zh.wikipedia.org/wiki/Firefox" : back ? "https://blog.example.com/part-1" : "https://blog.example.com/part-2",
        loading: loading > 0 && loading < 1,
        page: closed
          ? { variant: "wiki", title: { zh: "Firefox", en: "Firefox" }, sub: { zh: "维基百科，自由的百科全书", en: "From Wikipedia, the free encyclopedia" }, scroll: 380 * seg(p, 0.885, 0.93) }
          : { variant: back ? "alt" : "", title: { zh: back ? "第 1 篇：为什么要竖着放标签" : "第 2 篇：手势比快捷键更顺手", en: back ? "Part 1: why tabs belong on the side" : "Part 2: gestures beat shortcuts" }, sub: { zh: "博客", en: "Blog" }, load: loading, fade: loading > 0 && loading < 1 ? 0.35 : 0 },
        sidebar: { tabs },
        gesture: null,
        cursor: { hidden: true },
      };

      if (shapes) {
        // which gesture is current (drawing, or its label still showing)
        let i = -1;
        G.forEach((g, k) => { if (p >= g.a - 0.06) i = k; });
        if (i >= 0) {
          const g = G[i], pts = shapes[i];
          const t = seg(p, g.a, g.b);
          const drawing = p >= g.a && p <= g.b;
          const drawn = partial(pts, t);
          if (p < g.a) state.cursor = { x: lerp(pts[0][0] + 90, pts[0][0], seg(p, g.a - 0.06, g.a)), y: lerp(pts[0][1] + 50, pts[0][1], seg(p, g.a - 0.06, g.a)) };
          else {
            const last = drawn[drawn.length - 1];
            state.cursor = { x: last[0], y: last[1], down: drawing };
          }
          // like the real overlay: trail + label only while the button is held; release hides both and runs the command
          if (drawing && t > 0) {
            state.gesture = { points: drawn, label: t > 0.3 ? { pattern: api.gestures[g.command], command: g.command } : null };
          }
        } else state.cursor = { x: shapes[0][0][0] + 120, y: shapes[0][0][1] + 60 };
      }
      win.render(state);
    }
    return { update, ready: win.ready, still: 0.64, duration: 9800 };
  });
})();
