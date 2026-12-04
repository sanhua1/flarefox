// Flarefox new tab: tiny DOM helpers (element builder, toast, context menu, modal dialog).

import { S } from "./newtab-strings.mjs";

/** Firefox search service. Firefox 161 has no Services.search: it's the SearchService singleton (moz-src). */
let searchPromise = null;
export function getSearchService() {
  searchPromise ??= (async () => {
    const { SearchService } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");
    await SearchService.init();
    return SearchService;
  })();
  return searchPromise;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const SVG_TAGS = new Set(["svg", "use"]);

/** h("div", {class: "x", onclick: fn}, [children | "text"]) */
export function h(tag, attrs = {}, children = []) {
  const el = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "value" && "value" in el) el.value = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === "string" || typeof c === "number" ? String(c) : c);
  }
  return el;
}

let toastTimer = 0;
export function toast(text, ms = 3200) {
  document.querySelector(".toast")?.remove();
  const el = h("div", { class: "toast" }, text);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), ms);
}

// ---------- context menu ----------

export function closeMenu() {
  const menu = document.getElementById("menu");
  menu.hidden = true;
  menu.replaceChildren();
}

/** items: [{label, run, danger, sub:[…]}, "-"] */
export function openMenu(event, items) {
  const menu = document.getElementById("menu");
  const build = (list) =>
    list.map((it) => {
      if (it === "-") return h("hr");
      const b = h("button", { class: it.danger ? "danger" : "" }, it.label + (it.sub ? " ›" : ""));
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        if (it.sub) {
          menu.replaceChildren(...build(it.sub));
          return;
        }
        closeMenu();
        Promise.resolve()
          .then(() => it.run())
          .catch((err) => console.error("[newtab] menu action failed", err));
      });
      return b;
    });
  menu.replaceChildren(...build(items));
  menu.hidden = false;
  const { innerWidth: W, innerHeight: H } = window;
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.min(event.clientX, W - r.width - 8) + "px";
  menu.style.top = Math.min(event.clientY, H - r.height - 8) + "px";
  const away = (e) => {
    if (menu.contains(e.target)) return;
    closeMenu();
    document.removeEventListener("mousedown", away, true);
  };
  document.addEventListener("mousedown", away, true);
}

// ---------- modal dialog ----------

/** openDialog({title, body: [nodes], ok: async () => boolean (true closes), focus}) */
export function openDialog({ title, body, ok, focus, onCancel }) {
  const layer = document.getElementById("dialog-layer");
  const okBtn = h("button", { class: "btn primary", type: "submit" }, S.ok);
  const cancelBtn = h("button", { class: "btn", type: "button" }, S.cancel);
  const form = h("form", { class: "dialog" }, [h("h3", {}, title), ...body, h("div", { class: "actions" }, [cancelBtn, okBtn])]);
  let done = false;
  const close = () => {
    if (!done) onCancel?.();
    done = true;
    layer.hidden = true;
    layer.replaceChildren();
    document.removeEventListener("keydown", onKey, true);
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };
  cancelBtn.addEventListener("click", close);
  layer.onmousedown = (e) => {
    if (e.target === layer) close();
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    okBtn.disabled = true;
    try {
      if (await ok()) {
        done = true;
        close();
      }
    } catch (err) {
      console.error("[newtab] dialog failed", err);
      toast(String(err?.message || err));
    } finally {
      okBtn.disabled = false;
    }
  });
  document.addEventListener("keydown", onKey, true);
  layer.replaceChildren(form);
  layer.hidden = false;
  (focus || form.querySelector("input"))?.focus();
}
