// Flarefox new tab: in-page settings drawer (gear button). Every change is saved to flarefox.newtab.v1 at once;
// the page re-renders through its pref observer, so the drawer doubles as a live preview.

import { NEWTAB_DEFAULTS } from "./newtab-config.mjs";
import { S } from "./newtab-strings.mjs";
import { h, getSearchService } from "./newtab-ui.mjs";

let ctx = null; // { Data, uploadWallpaper, preview }
let saveTimer = 0;
let pending = {};

// The page previews a change at once (ctx.preview); the synced pref is written once the user pauses — every write
// also wakes FlarefoxSync and every other open new tab page.
function save(patch) {
  Object.assign(pending, patch);
  ctx.preview?.(patch);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 250);
}

function flushSave() {
  clearTimeout(saveTimer);
  const p = pending;
  pending = {};
  if (Object.keys(p).length) ctx?.Data.saveConfig(p);
}

// ---------- control builders ----------

function toggle(label, key, c) {
  const input = h("input", { type: "checkbox" });
  input.checked = !!c[key];
  input.addEventListener("change", () => save({ [key]: input.checked }));
  return h("label", { class: "row-ctl" }, [h("span", {}, label), input]);
}

function range(label, key, c, min, max, step = 1, fmt = (v) => v) {
  const input = h("input", { type: "range", min, max, step, value: c[key] });
  const val = h("span", { class: "val" }, fmt(c[key]));
  input.addEventListener("input", () => {
    val.textContent = fmt(+input.value);
    save({ [key]: +input.value });
  });
  return h("div", { class: "row-ctl" }, [h("span", {}, label), input, val]);
}

const pct = (v) => Math.round(v * 100) + "%";

function color(label, key, c) {
  const input = h("input", { type: "color", value: /^#[0-9a-f]{6}/i.test(c[key]) ? c[key].slice(0, 7) : "#ffffff" });
  input.addEventListener("input", () => save({ [key]: input.value }));
  return h("div", { class: "row-ctl" }, [h("span", {}, label), input]);
}

function seg(label, key, c, options) {
  const wrap = h("div", { class: "seg" });
  for (const [value, text] of options) {
    const b = h("button", { type: "button", class: c[key] === value ? "on" : "" }, text);
    b.dataset.value = value;
    b.addEventListener("click", () => {
      wrap.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      save({ [key]: value });
      onSegChange?.(key, value);
    });
    wrap.append(b);
  }
  return h("div", { class: "row-ctl" }, [h("span", {}, label), wrap]);
}
let onSegChange = null;

function section(title, children) {
  return h("section", {}, [h("h4", {}, title), ...children]);
}

// ---------- drawer ----------

async function engineSelect(c) {
  const engines = await (await getSearchService()).getVisibleEngines();
  const select = h("select", { class: "ctl" }, [h("option", { value: "" }, S.engineDefault), ...engines.map((e) => h("option", { value: e.name }, e.name))]);
  select.value = engines.some((e) => e.name === c.searchEngine) ? c.searchEngine : "";
  select.addEventListener("change", () => save({ searchEngine: select.value }));
  return h("div", { class: "row-ctl" }, [h("span", {}, S.engine), select]);
}

/** Which engines Tab / the engine menu switch between. All checked (or none) = every engine → stored as []. */
async function engineChecklist(c) {
  const engines = await (await getSearchService()).getVisibleEngines();
  const names = engines.map((e) => e.name);
  let chosen = new Set(c.searchEngines.filter((n) => names.includes(n)));
  if (!chosen.size) chosen = new Set(names);
  const wrap = h("div", { class: "engine-checks" });
  for (const name of names) {
    const box = h("input", { type: "checkbox" });
    box.checked = chosen.has(name);
    box.addEventListener("change", () => {
      box.checked ? chosen.add(name) : chosen.delete(name);
      const list = names.filter((n) => chosen.has(n));
      save({ searchEngines: list.length === names.length || !list.length ? [] : list });
    });
    wrap.append(h("label", { class: "engine-check" }, [box, h("span", {}, name)]));
  }
  return h("div", { class: "field" }, [h("span", {}, S.engineCycle), wrap, h("p", { class: "hint" }, S.engineCycleHint)]);
}

/** Search box colour: follow the Flarefox theme (searchColor "") or a custom colour. */
function searchColorRow(c) {
  const theme = getComputedStyle(document.documentElement).getPropertyValue("--flarefox-bg").trim();
  const start = c.searchColor || (/^#[0-9a-f]{6}/i.test(theme) ? theme : "#000000");
  const follow = h("input", { type: "checkbox" });
  follow.checked = !c.searchColor;
  const pick = h("input", { type: "color", value: start.slice(0, 7) });
  pick.disabled = follow.checked;
  follow.addEventListener("change", () => {
    pick.disabled = follow.checked;
    save({ searchColor: follow.checked ? "" : pick.value });
  });
  pick.addEventListener("input", () => save({ searchColor: pick.value }));
  return h("div", {}, [
    h("label", { class: "row-ctl" }, [h("span", {}, S.searchColorTheme), follow]),
    h("div", { class: "row-ctl" }, [h("span", {}, S.searchColor), pick]),
  ]);
}

function wallpaperSection(c) {
  const urlInput = h("input", { class: "ctl", type: "url", value: c.wallpaperUrl, placeholder: "https://…" });
  urlInput.addEventListener("change", () => save({ wallpaperUrl: urlInput.value.trim(), wallpaperType: "url" }));
  // upload a picture (DECISIONS #25): it goes to the image host and its direct link fills the field
  const file = h("input", { type: "file", accept: "image/*", hidden: true });
  const pick = h("button", { class: "btn", type: "button" }, S.uploadImage);
  pick.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    pick.disabled = true;
    try {
      flushSave(); // a pending wallpaperUrl edit must not overwrite the uploaded link
      urlInput.value = await ctx.uploadWallpaper(f);
      typeSeg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.value === "url"));
      sync("url");
    } catch {
    } finally {
      pick.disabled = false;
    }
  });
  const urlRow = h("div", {}, [
    h("label", { class: "field" }, [h("span", {}, S.wallUrlLabel), urlInput]),
    h("div", { class: "drawer-actions" }, [pick, file]),
    h("p", { class: "hint" }, S.wallUrlHint),
  ]);
  const colorRow = color(S.color, "wallpaperColor", c);
  const sync = (type) => {
    urlRow.hidden = type !== "url";
    colorRow.hidden = type !== "color";
  };
  sync(c.wallpaperType);
  onSegChange = (key, value) => key === "wallpaperType" && sync(value);
  const typeRow = seg(S.wallType, "wallpaperType", c, [
    ["theme", S.wallTheme],
    ["color", S.wallColor],
    ["url", S.wallUrl],
    ["bing", S.wallBing],
  ]);
  const typeSeg = typeRow.querySelector(".seg");
  return section(S.sWallpaper, [typeRow, urlRow, colorRow, range(S.blur, "wallpaperBlur", c, 0, 40), range(S.mask, "wallpaperMask", c, 0, 0.95, 0.01, pct)]);
}

export async function openSettingsDrawer(context) {
  ctx = context;
  const drawer = document.getElementById("drawer");
  if (!drawer.hidden) return closeSettingsDrawer();
  const c = ctx.Data.readConfig();
  const close = h("button", { type: "button", title: S.cancel }, [h("svg", {}, [h("use", { href: "#i-close" })])]);
  close.addEventListener("click", closeSettingsDrawer);

  const libraryBtn = h("button", { class: "btn", type: "button" }, S.openFolder);
  libraryBtn.addEventListener("click", () => window.browsingContext.topChromeWindow.PlacesCommandHook.showPlacesOrganizer("UnfiledBookmarks"));
  const resetBtn = h("button", { class: "btn", type: "button" }, S.resetDefaults);
  resetBtn.addEventListener("click", () => {
    if (!window.confirm(S.confirmReset)) return;
    clearTimeout(saveTimer);
    pending = {}; // unsaved drags must not overwrite the reset when the drawer closes
    const { enabled, folderGuid } = ctx.Data.readConfig();
    ctx.Data.saveConfig({ ...NEWTAB_DEFAULTS, enabled, folderGuid });
    closeSettingsDrawer();
  });

  drawer.replaceChildren(
    h("header", {}, [h("h2", {}, S.settings), close]),
    section(S.sClock, [
      toggle(S.show, "clockShow", c),
      toggle(S.hour24, "clockHour24", c),
      toggle(S.seconds, "clockSeconds", c),
      range(S.size, "clockSize", c, 40, 220),
      range(S.weight, "clockWeight", c, 100, 900, 100),
      color(S.color, "clockColor", c),
      toggle(S.dateShow, "dateShow", c),
      toggle(S.dateWeek, "dateWeek", c),
      toggle(S.dateLunar, "dateLunar", c),
    ]),
    section(S.sSearch, [
      toggle(S.show, "searchShow", c),
      await engineSelect(c),
      await engineChecklist(c),
      toggle(S.searchLineIcons, "searchLineIcons", c),
      toggle(S.searchNewTab, "searchNewTab", c),
      range(S.width, "searchWidth", c, 280, 1400, 10),
      range(S.height, "searchHeight", c, 30, 72),
      range(S.radius, "searchRadius", c, 0, 36),
      searchColorRow(c),
      range(S.opacity, "searchOpacity", c, 0, 1, 0.01, pct),
    ]),
    section(S.sGrid, [
      range(S.iconSize, "iconSize", c, 32, 160),
      seg(S.iconShape, "iconShape", c, [
        ["round", S.shapeRound],
        ["rounded", S.shapeRounded],
        ["square", S.shapeSquare],
      ]),
      range(S.iconOpacity, "iconOpacity", c, 0.1, 1, 0.01, pct),
      range(S.columns, "gridColumns", c, 0, 20),
      range(S.gapX, "gridGapX", c, 0, 120),
      range(S.gapY, "gridGapY", c, 0, 120),
      range(S.maxWidth, "gridMaxWidth", c, 400, 3000, 10),
      toggle(S.labelShow, "labelShow", c),
      range(S.labelSize, "labelSize", c, 9, 24),
      color(S.labelColor, "labelColor", c),
      toggle(S.iconNewTabOpt, "iconNewTab", c),
      toggle(S.addTileShow, "addTileShow", c),
    ]),
    section(S.sGroups, [
      seg(S.side, "groupBarSide", c, [
        ["right", S.sideRight],
        ["left", S.sideLeft],
      ]),
      toggle(S.barLabels, "groupBarLabels", c),
      toggle(S.autoHide, "groupBarAutoHide", c),
      range(S.barOpacity, "groupBarOpacity", c, 0, 1, 0.01, pct),
      toggle(S.wheel, "groupWheel", c),
    ]),
    wallpaperSection(c),
    section(S.sOverall, [toggle(S.textShadow, "textShadow", c), toggle(S.minimal, "minimal", c)]),
    section(S.sData, [h("div", { class: "drawer-actions" }, [libraryBtn, resetBtn])])
  );
  drawer.hidden = false;
  window.addEventListener("pagehide", flushSave);
  setTimeout(() => document.addEventListener("mousedown", outside, true));
}

function outside(e) {
  if (e.target.closest("#drawer, #settings-btn, #dialog-layer, #menu")) return;
  closeSettingsDrawer();
}

export function closeSettingsDrawer() {
  flushSave();
  const drawer = document.getElementById("drawer");
  drawer.hidden = true;
  drawer.replaceChildren();
  document.removeEventListener("mousedown", outside, true);
}
