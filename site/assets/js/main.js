/* Page wiring: icons, language, scenes, install tabs, copy buttons, small looping widgets. */
(function () {
  "use strict";
  const FX = window.FX;

  // icons in static HTML: <i data-icon="name">
  for (const i of document.querySelectorAll("i[data-icon]")) i.outerHTML = FX.icon(i.dataset.icon);

  // Set up the showcase before translating so its mobile caption follows the active language.
  FX.start();
  FX.applyLang(FX.lang);
  document.querySelector(".lang-btn").addEventListener("click", () => { FX.toggleLang(); FX.refresh(); });
  document.querySelector(".theme-btn").addEventListener("click", () => { FX.toggleTheme(); FX.refresh(); });

  const reduced = document.documentElement.classList.contains("reduced");

  // install tabs
  const tabs = document.querySelectorAll(".os-tabs button");
  const show = (os) => {
    tabs.forEach((b) => b.classList.toggle("on", b.dataset.os === os));
    document.querySelectorAll(".os-pane").forEach((p) => p.classList.toggle("on", p.dataset.os === os));
  };
  tabs.forEach((b) => b.addEventListener("click", () => show(b.dataset.os)));
  const plat = (navigator.userAgentData?.platform || navigator.platform || "").toLowerCase();
  show(plat.includes("mac") ? "mac" : plat.includes("linux") ? "linux" : "win");

  // copy buttons
  for (const btn of document.querySelectorAll(".code .copy")) {
    btn.addEventListener("click", async () => {
      const text = btn.parentElement.querySelector("pre").textContent;
      try { await navigator.clipboard.writeText(text); }
      catch (e) {
        const r = document.createRange(); r.selectNodeContents(btn.parentElement.querySelector("pre"));
        const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand("copy"); s.removeAllRanges();
      }
      btn.classList.add("ok"); btn.innerHTML = FX.icon("check");
      setTimeout(() => { btn.classList.remove("ok"); btn.innerHTML = FX.icon("copy"); }, 1600);
    });
  }

  // new-tab card: live clock + date + cycling engine
  const clock = document.querySelector("[data-clock]"), date = document.querySelector("[data-date]");
  const paint = () => {
    const d = new Date();
    clock.textContent = d.toLocaleTimeString(FX.lang === "zh" ? "zh-CN" : "en-GB", { hour: "2-digit", minute: "2-digit" });
    date.textContent = d.toLocaleDateString(FX.lang === "zh" ? "zh-CN" : "en-US", { weekday: "long", month: "long", day: "numeric" });
  };
  paint(); setInterval(paint, 10000); FX.onLang(paint);
  const engines = ["Google", "Bing", "DuckDuckGo", "Wikipedia", "Perplexity"];
  const eng = document.querySelector("[data-engine]");
  let ei = 0;
  if (!reduced) setInterval(() => { ei = (ei + 1) % engines.length; eng.textContent = engines[ei]; eng.classList.remove("flip"); void eng.offsetWidth; eng.classList.add("flip"); }, 2200);

  // history card: a month of heat cells
  const cal = document.querySelector(".more-visual.cal");
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 35; i++) {
    const c = document.createElement("i");
    c.style.setProperty("--h", (0.12 + rnd() * 0.88).toFixed(2));
    c.style.animationDelay = (i * 0.06).toFixed(2) + "s";
    cal.append(c);
  }

  // reveal on scroll
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach((e) => io.observe(e));

  // nav shadow once scrolled
  const nav = document.querySelector(".nav");
  addEventListener("scroll", () => nav.classList.toggle("scrolled", scrollY > 8), { passive: true });
})();
