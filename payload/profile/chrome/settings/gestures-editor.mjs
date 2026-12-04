/* Flarefox settings — "Gestures" list editor (v0.7.30). Layout modelled on Gesturefy's gesture page: a grid of tiles,
 * each showing the drawn shape of the gesture and its command; a "+" tile adds one; clicking a tile opens a dialog
 * with a drawing pad (record the gesture with the mouse) and the command list.
 *
 * Exposed to the classic scripts as window.flarefoxRenderGestureList(container, list, onChange, { isZh, disabled, threshold, tolerance })
 * (used by settings-modules.js for the field type "gestures"). Pure logic: modules/gesture-logic.mjs.
 * The drawing pad carries data-no-flarefox-gesture so the browser's own gesture handler ignores it.
 */

import {
  GESTURE_COMMANDS,
  COMMAND_GROUPS,
  commandLabel,
  patternArrows,
  patternToPoints,
  patternFromPoints,
  isValidPattern,
  matchGesture,
} from "./modules/gesture-logic.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";

const T = (isZh) => ({
  add: isZh ? "添加手势" : "Add gesture",
  edit: isZh ? "编辑手势" : "Edit gesture",
  remove: isZh ? "删除这个手势" : "Remove this gesture",
  padHint: isZh ? "在这里按住鼠标（左键或右键）画出手势" : "Hold a mouse button here and draw the gesture",
  padNone: isZh ? "还没有画手势" : "No gesture drawn yet",
  command: isZh ? "要执行的命令" : "Command",
  cancel: isZh ? "取消" : "Cancel",
  save: isZh ? "保存" : "Save",
  conflict: (name) => (isZh ? `和“${name}”的手势很像，用起来可能会认错，建议换个形状。` : `Very similar to the gesture for “${name}”; they may be confused.`),
  empty: isZh ? "还没有手势。点“+”添加一个。" : "No gestures yet. Click “+” to add one.",
});

/** SVG drawing of a pattern: line with a start dot and an arrow head. */
function patternSvg(pattern, size = 96) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("class", "gesture-shape");
  svg.setAttribute("aria-hidden", "true");
  if (!pattern?.length) return svg;
  const pts = patternToPoints(pattern, size, 18);
  const line = document.createElementNS(SVG_NS, "polyline");
  line.setAttribute("points", pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "));
  line.setAttribute("class", "gesture-line");
  const dot = document.createElementNS(SVG_NS, "circle");
  dot.setAttribute("cx", pts[0].x.toFixed(1));
  dot.setAttribute("cy", pts[0].y.toFixed(1));
  dot.setAttribute("r", "5");
  dot.setAttribute("class", "gesture-start");
  const a = pts.at(-2);
  const b = pts.at(-1);
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const L = 11;
  const W = 0.5;
  const head = document.createElementNS(SVG_NS, "polyline");
  head.setAttribute(
    "points",
    [
      [b.x - L * Math.cos(ang - W), b.y - L * Math.sin(ang - W)],
      [b.x, b.y],
      [b.x - L * Math.cos(ang + W), b.y - L * Math.sin(ang + W)],
    ]
      .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ")
  );
  head.setAttribute("class", "gesture-line");
  svg.append(line, dot, head);
  return svg;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function renderGestureList(container, list, onChange, opts = {}) {
  const isZh = opts.isZh !== false;
  const S = T(isZh);
  const items = Array.isArray(list) ? list : [];
  const grid = el("div", "gesture-grid");
  if (opts.disabled) grid.classList.add("-disabled");

  items.forEach((g, index) => {
    const tile = el("div", "gesture-tile");
    tile.tabIndex = opts.disabled ? -1 : 0;
    tile.setAttribute("role", "button");
    tile.title = `${patternArrows(g.pattern)}  ${commandLabel(g.command, isZh)}`;
    tile.append(patternSvg(g.pattern));
    const name = el("div", "gesture-name", commandLabel(g.command, isZh));
    const arrows = el("div", "gesture-arrows", patternArrows(g.pattern));
    const del = el("button", "gesture-delete", "×");
    del.type = "button";
    del.title = S.remove;
    del.setAttribute("aria-label", S.remove);
    del.disabled = !!opts.disabled;
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      onChange(items.filter((_, i) => i !== index));
    });
    tile.append(name, arrows, del);
    const open = () => {
      if (opts.disabled) return;
      openDialog({ isZh, items, index, threshold: opts.threshold, tolerance: opts.tolerance, onSave: onChange });
    };
    tile.addEventListener("click", open);
    tile.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
    grid.append(tile);
  });

  const add = el("button", "gesture-tile gesture-add");
  add.type = "button";
  add.disabled = !!opts.disabled;
  add.title = S.add;
  add.append(el("span", "gesture-plus", "+"), el("span", "gesture-name", S.add));
  add.addEventListener("click", () => openDialog({ isZh, items, index: -1, threshold: opts.threshold, tolerance: opts.tolerance, onSave: onChange }));
  grid.append(add);

  container.append(grid);
  if (!items.length) container.append(el("p", "form-help", S.empty));
}

/** Modal dialog: drawing pad + command list. Lives on <body> so form re-renders don't remove it. */
function openDialog({ isZh, items, index, threshold = 15, tolerance = 20, onSave }) {
  const S = T(isZh);
  const editing = index >= 0 ? items[index] : null;
  let pattern = editing?.pattern || null;
  let command = editing?.command || "";

  const backdrop = el("div", "gesture-dialog-backdrop");
  const dlg = el("div", "gesture-dialog");
  dlg.setAttribute("role", "dialog");
  dlg.setAttribute("aria-modal", "true");
  const title = el("h3", "gesture-dialog-title", editing ? S.edit : S.add);

  // --- drawing pad -------------------------------------------------------
  const padWrap = el("div", "gesture-pad-wrap");
  const pad = el("div", "gesture-pad");
  pad.dataset.noFlarefoxGesture = "";
  const canvas = el("canvas", "gesture-pad-canvas");
  const shape = el("div", "gesture-pad-shape");
  const hint = el("div", "gesture-pad-hint", S.padHint);
  pad.append(shape, canvas, hint);
  const readout = el("div", "gesture-pad-readout");
  padWrap.append(pad, readout);

  // --- command list ------------------------------------------------------
  const cmdBox = el("div", "gesture-commands");
  cmdBox.append(el("div", "gesture-commands-title", S.command));
  const cmdList = el("div", "gesture-command-list");
  cmdList.setAttribute("role", "listbox");
  for (const [gid, glabel] of Object.entries(COMMAND_GROUPS)) {
    cmdList.append(el("div", "gesture-command-group", glabel[isZh ? 0 : 1]));
    for (const c of GESTURE_COMMANDS.filter((x) => x.group === gid)) {
      const b = el("button", "gesture-command", c.label[isZh ? 0 : 1]);
      b.type = "button";
      b.dataset.command = c.id;
      b.setAttribute("role", "option");
      b.addEventListener("click", () => {
        command = c.id;
        update();
      });
      cmdList.append(b);
    }
  }
  cmdBox.append(cmdList);

  const body = el("div", "gesture-dialog-body");
  body.append(padWrap, cmdBox);

  const warn = el("p", "gesture-dialog-warn");
  const cancel = el("button", "", S.cancel);
  cancel.type = "button";
  const save = el("button", "primary", S.save);
  save.type = "button";
  const foot = el("div", "gesture-dialog-foot");
  foot.append(warn, cancel, save);

  dlg.append(title, body, foot);
  backdrop.append(dlg);
  document.body.append(backdrop);

  const close = () => {
    backdrop.remove();
    document.removeEventListener("keydown", onKey, true);
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };
  document.addEventListener("keydown", onKey, true);
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) close();
  });
  cancel.addEventListener("click", close);
  save.addEventListener("click", () => {
    if (!isValidPattern(pattern) || !command) return;
    const next = items.filter((_, i) => i !== index);
    const entry = { pattern, command };
    if (index >= 0) next.splice(Math.min(index, next.length), 0, entry);
    else next.push(entry);
    close();
    onSave(next);
  });

  function update() {
    shape.replaceChildren(pattern ? patternSvg(pattern, 200) : "");
    hint.hidden = !!pattern;
    readout.textContent = pattern ? patternArrows(pattern) : S.padNone;
    for (const b of cmdList.querySelectorAll(".gesture-command")) {
      const sel = b.dataset.command === command;
      b.classList.toggle("selected", sel);
      b.setAttribute("aria-selected", String(sel));
    }
    // the closest other gesture within the tolerance would compete with this one
    const others = items.filter((_, i) => i !== index);
    const other = pattern ? matchGesture(pattern, others, tolerance)?.gesture : null;
    warn.textContent = other ? S.conflict(commandLabel(other.command, isZh)) : "";
    save.disabled = !isValidPattern(pattern) || !command;
  }

  // drawing: any mouse button; the browser-level gesture handler ignores this pad
  let points = null;
  let ctx = null;
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  pad.addEventListener("contextmenu", (e) => e.preventDefault());
  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = getComputedStyle(pad).getPropertyValue("--gesture-ink").trim() || "#0a84ff";
    points = [local(e)];
    shape.replaceChildren();
    hint.hidden = true;
  });
  pad.addEventListener("pointermove", (e) => {
    if (!points) return;
    const p = local(e);
    const last = points.at(-1);
    points.push(p);
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    readout.textContent = patternArrows(patternFromPoints(points, threshold)) || S.padNone;
  });
  const finish = () => {
    if (!points) return;
    const raw = patternFromPoints(points, threshold);
    points = null;
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    if (raw.length) pattern = raw;
    update();
  };
  pad.addEventListener("pointerup", finish);
  pad.addEventListener("pointercancel", finish);

  update();
  (editing ? cmdList.querySelector(".selected") : cancel)?.focus?.();
}

window.flarefoxRenderGestureList = renderGestureList;
