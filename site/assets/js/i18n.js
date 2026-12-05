/* Bilingual switching. English is written in the HTML; every translatable element carries its
 * Chinese text in data-zh (HTML allowed). The English original is captured into data-en on first
 * use, so one mechanism serves both the static page and the elements the scenes create. */
(function () {
  "use strict";
  const FX = window.FX;
  const META = {
    en: {
      title: "Flarefox — a more elegant, efficient Firefox",
      desc: "Flarefox reshapes Firefox's own interface: controls in the upper-left corner, a native tree-tabs sidebar, automatic tab discarding, full-page history and mouse gestures. One command to install.",
    },
    zh: {
      title: "Flarefox — 更加优雅高效的 Firefox",
      desc: "Flarefox 直接改造 Firefox 自己的界面：控件集中在左上角、原生树形标签侧栏、自动休眠标签、全页历史记录和鼠标手势。一行命令安装。",
    },
  };
  const listeners = [];
  FX.onLang = (fn) => listeners.push(fn);

  FX.applyLang = (lang, root = document) => {
    FX.lang = lang;
    const html = document.documentElement;
    html.dataset.lang = lang;
    html.lang = lang === "zh" ? "zh-CN" : "en";
    for (const e of root.querySelectorAll("[data-zh]")) {
      if (e.dataset.en == null) e.dataset.en = e.innerHTML;
      const next = lang === "zh" ? e.dataset.zh : e.dataset.en;
      if (e.innerHTML !== next) e.innerHTML = next;
    }
    // tooltips: title / aria-label in English, data-zh-title in Chinese
    for (const e of root.querySelectorAll("[data-zh-title]")) {
      if (e.dataset.enTitle == null) e.dataset.enTitle = e.title;
      e.title = lang === "zh" ? e.dataset.zhTitle : e.dataset.enTitle;
      e.setAttribute("aria-label", e.title);
    }
    document.title = META[lang].title;
    document.querySelector('meta[name="description"]').content = META[lang].desc;
    for (const b of document.querySelectorAll(".lang-btn [data-l]")) b.classList.toggle("on", b.dataset.l === lang);
    listeners.forEach((fn) => fn(lang));
  };

  FX.toggleLang = () => {
    const next = FX.lang === "zh" ? "en" : "zh";
    try { localStorage.setItem("flarefox-lang", next); } catch (e) {}
    FX.applyLang(next);
  };
})();
