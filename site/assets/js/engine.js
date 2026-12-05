/* Live, time-based playback for the Flarefox browser demos. */
(function () {
  "use strict";
  const FX = (window.FX = {});

  // ── math ────────────────────────────────────────────────────────────
  FX.clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  FX.seg = (p, a, b) => FX.clamp((p - a) / (b - a));
  FX.lerp = (a, b, t) => a + (b - a) * t;
  FX.ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  FX.lang = document.documentElement.dataset.lang || "en";
  /** Colours of the demo windows ("dark" = the author's Flarefox, default; "light" = Firefox light theme). The site stays light. */
  FX.theme = document.documentElement.dataset.demoTheme === "light" ? "light" : "dark";
  FX.toggleTheme = () => {
    FX.theme = FX.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.demoTheme = FX.theme;
    try { localStorage.setItem("flarefox-demo-theme", FX.theme); } catch (e) {}
  };

  // ── icons (Tabler-style strokes; Tabler Icons are MIT) ──────────────
  const P = {
    back: "M5 12h14M5 12l6 6M5 12l6-6",
    fwd: "M5 12h14M13 18l6-6M13 6l6 6",
    reload: "M20 11a8.1 8.1 0 0 0-15.5-2m-.5-4v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4",
    menu: "M4 6h16M4 12h16M4 18h16",
    download: "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5l5-5M12 4v12",
    star: "M12 17.75l-6.17 3.25l1.18-6.88l-5-4.87l6.9-1l3.09-6.25l3.09 6.25l6.9 1l-5 4.87l1.18 6.88z",
    clock: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0-18 0M12 7v5l3 3",
    key: "M7 18a4 4 0 1 0 0-8a4 4 0 0 0 0 8M10 12l9-9M16 6l3 3M14 8l2 2",
    gear: "M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
    puzzle: "M4 7h3a1 1 0 0 0 1-1v-1a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0-1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-1a2 2 0 0 0-4 0v1a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a2 2 0 0 0 0-4h-1a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1",
    shield: "M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1-8.5 15a12 12 0 0 1-8.5-15a12 12 0 0 0 8.5-3",
    x: "M18 6L6 18M6 6l12 12",
    chevron: "M6 9l6 6l6-6",
    "chevron-right": "M9 6l6 6l-6 6",
    speaker: "M15 8a5 5 0 0 1 0 8M17.7 5a9 9 0 0 1 0 14M6 15h-2a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h2l3.5-4.5a.8.8 0 0 1 1.5.5v14a.8.8 0 0 1-1.5.5l-3.5-4.5",
    pencil: "M4 20h4l10.5-10.5a2.83 2.83 0 1 0-4-4l-10.5 10.5v4M13.5 6.5l4 4",
    pin: "M15 4.5l-4 4l-4 1.5l-1.5 1.5l7 7l1.5-1.5l1.5-4l4-4M9 15l-4.5 4.5M14.5 4l5.5 5.5",
    moon: "M12 3h.39a7.5 7.5 0 0 0 7.92 12.45a9 9 0 1 1-8.31-12.45z",
    sun: "M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 12h1m8-9v1m8 8h1m-9 8v1M5.6 5.6l.7.7m12.1-.7l-.7.7m0 11.4l.7.7m-12.1-.7l-.7.7",
    copy: "M8 10a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2zM16 8v-2a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2",
    check: "M5 12l5 5l10-10",
    search: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6",
    pause: "M9 5v14M15 5v14",
    play: "M7 5l13 7l-13 7z",
    plus: "M12 5v14M5 12h14",
    tabs: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2zM4 9h16",
    bookmark: "M18 7v14l-6-4l-6 4v-14a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4",
    open: "M12 6h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 13l9-9M15 4h5v5",
    undo: "M9 14l-4-4l4-4M5 10h11a4 4 0 1 1 0 8h-1",
    github: "M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2c2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2a4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0c-2.4-1.6-3.5-1.3-3.5-1.3a4.2 4.2 0 0 0-.1 3.2a4.6 4.6 0 0 0-1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6.6-.6 1.2-.5 2v3.5",
  };
  FX.icon = (name, cls = "") =>
    `<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || ""}"/></svg>`;

  // The renderer and its real sidebar live in same-origin iframes at a fixed design size.
  FX.mountWindow = (mock) => {
    const frame = document.createElement("iframe");
    frame.className = "demo-frame";
    frame.src = "demo/window.html";
    frame.title = "";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    const handle = { api: null };
    handle.render = (state) => handle.api?.render({ lang: FX.lang, theme: FX.theme, ...state });
    handle.ready = new Promise((resolve) => {
      frame.addEventListener("load", () => {
        const win = frame.contentWindow;
        const ready = () => {
          handle.api = win.flarefoxWindow;
          resolve();
        };
        if (win.flarefoxWindow) ready();
        else win.addEventListener("flarefox-window-ready", ready, { once: true });
      }, { once: true });
    });
    mock.append(frame);
    return handle;
  };

  const factories = {};
  FX.defineScene = (name, factory) => { factories[name] = factory; };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let paused = false;

  function createPlayer(el, advance) {
    const { update, ready, still, duration, lead = 0 } = factories[el.dataset.demo](el);
    const loop = lead + duration + 1200;
    let elapsed = 0;
    let progress = still;
    let selected = false;
    let visible = false;
    let loaded = false;
    let pending = 0;
    let previous = null;

    function tick(now) {
      pending = 0;
      if (previous === null) previous = now;
      const delta = now - previous;
      // Keep DOM work to roughly 30 frames per second on high-refresh screens.
      if (delta >= 30) {
        elapsed += delta;
        previous = now;
        if (elapsed >= loop) {
          if (advance?.()) return;
          elapsed %= loop;
        }
        const next = elapsed < lead ? still : FX.clamp((elapsed - lead) / duration);
        if (next !== progress) {
          progress = next;
          update(progress);
        }
      }
      pending = requestAnimationFrame(tick);
    }

    function sync() {
      if (loaded && selected && visible && !paused && !document.hidden) {
        if (!pending) pending = requestAnimationFrame(tick);
      } else if (pending) {
        cancelAnimationFrame(pending);
        pending = 0;
        previous = null;
      }
    }

    const refresh = () => update(progress);
    function restart() {
      elapsed = 0;
      previous = null;
      progress = paused || lead ? still : 0;
      refresh();
    }
    ready.then(() => {
      loaded = true;
      refresh();
      sync();
    });

    return {
      refresh,
      sync,
      select(active) {
        selected = active;
        if (active) restart();
        sync();
      },
      setVisible(inside) {
        visible = inside;
        sync();
      },
    };
  }

  FX.start = () => {
    const sizes = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        target.style.setProperty("--demo-scale", contentRect.width / +target.dataset.w);
      }
    });
    for (const fit of document.querySelectorAll(".mock-fit")) {
      fit.style.setProperty("--demo-width", `${fit.dataset.w}px`);
      fit.style.setProperty("--demo-height", `${fit.dataset.h}px`);
      fit.style.setProperty("--demo-ratio", `${fit.dataset.w} / ${fit.dataset.h}`);
      sizes.observe(fit);
    }

    const hero = document.querySelector("[data-demo='hero']");
    const stack = document.querySelector(".feature-stack");
    const panels = [...stack.querySelectorAll("[data-demo]")];
    let advance;
    const players = new Map([[hero, createPlayer(hero)]]);
    for (const panel of panels) players.set(panel, createPlayer(panel, () => advance()));
    const threshold = 0.2;
    const visibility = new IntersectionObserver((entries) => {
      for (const { target, intersectionRatio } of entries) {
        const inside = intersectionRatio >= threshold;
        if (target === stack) panels.forEach((el) => players.get(el).setVisible(inside));
        else players.get(hero).setVisible(inside);
      }
    }, { threshold });
    visibility.observe(hero.querySelector(".mock-fit"));
    visibility.observe(stack);

    const sync = () => players.forEach((player) => player.sync());
    const setPaused = (value) => {
      paused = value;
      document.documentElement.toggleAttribute("data-demo-paused", paused);
      sync();
    };
    setPaused(paused);
    document.querySelectorAll("[data-demo-motion]").forEach((button) => {
      button.addEventListener("click", () => setPaused(!paused));
    });
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", () => {
      document.documentElement.classList.toggle("reduced", motion.matches);
    });
    FX.refresh = () => players.forEach((player) => player.refresh());

    players.get(hero).select(true);
    advance = FX.initShowcase(players);
  };
})();
