// Flarefox new tab: toolbar quick-add popup page (chrome://flarefox/content/newtab/quick-add.html).
// Reuses shortcut-editor.mjs so every parameter matches the in-page "Add / Edit shortcut" dialog.

import { S } from "./newtab-strings.mjs";
import { toast } from "./newtab-ui.mjs";
import { createShortcutEditor } from "./shortcut-editor.mjs";
import { uploadImage, releaseImage, providerLabel } from "chrome://flarefox/content/modules/image-host.mjs";

const Data = ChromeUtils.importESModule("chrome://flarefox/content/modules/FlarefoxNewTab.sys.mjs");
const SHAPE_RADIUS = { round: "50%", rounded: "22%", square: "8%" };
const MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  ico: "image/x-icon",
};

const $ = (id) => document.getElementById(id);

let host = null;
let editor = null;
let iconIndex = null;
let activeSession = 0;

function imageInUse(url) {
  if (!url) return false;
  if (Data.readConfig().wallpaperUrl === url) return true;
  return Object.entries(Data.readStyles()).some(([, st]) => st?.src === url);
}

function releaseIfUnused(url) {
  if (url && !imageInUse(url)) releaseImage(url);
}

async function uploadWithToast(file) {
  toast(S.uploading(providerLabel()), 60000);
  try {
    const { url } = await uploadImage(file);
    toast(S.uploaded);
    return url;
  } catch (e) {
    console.warn("[newtab-quick-add] upload failed", e);
    toast(S.uploadFailed(String(e?.message || e)), 6000);
    throw e;
  }
}

/** Native nsIFilePicker with panel noautohide lock so picking an image never dismisses the popup. */
async function pickImageFile() {
  host?.lockAutoHide?.(true);
  try {
    const nsIFilePicker = Ci.nsIFilePicker;
    const fp = Cc["@mozilla.org/filepicker;1"].createInstance(nsIFilePicker);
    const bc = window.browsingContext?.topChromeWindow?.browsingContext || window.browsingContext;
    fp.init(bc, S.uploadImage, nsIFilePicker.modeOpen);
    fp.appendFilters(nsIFilePicker.filterImages);
    const rv = await new Promise((resolve) => fp.open(resolve));
    if (rv !== nsIFilePicker.returnOK || !fp.file) return null;
    const bytes = await IOUtils.read(fp.file.path);
    const name = fp.file.leafName || "image.png";
    const ext = name.split(".").pop()?.toLowerCase() || "";
    return new File([bytes], name, { type: MIME_BY_EXT[ext] || "image/png" });
  } finally {
    setTimeout(() => host?.lockAutoHide?.(false), 120);
  }
}

function syncHeight() {
  if (document.readyState !== "complete") return;
  const form = $("qa-form");
  if (!form || !host?.resize) return;
  const h = Math.ceil(form.getBoundingClientRect().height);
  if (h > 40) host.resize(h);
}

function applyTheme(opts) {
  const root = document.documentElement;
  const isDark = typeof opts?.isDark === "boolean" ? opts.isDark : window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = isDark ? "dark" : "light";
  const setVar = (name, val) => {
    if (val) root.style.setProperty(name, val);
    else root.style.removeProperty(name);
  };
  setVar("--qa-bg", opts?.panelBg);
  setVar("--qa-fg", opts?.panelFg);
  setVar("--qa-border", opts?.panelBorder);
  setVar("--accent", opts?.accent);
  setVar("--qa-accent-fg", opts?.accentFg);
  const cfg = Data.readConfig();
  root.style.setProperty("--icon-radius", SHAPE_RADIUS[cfg.iconShape] || "50%");
}

function teardownEditor() {
  editor?.cleanup?.();
  editor = null;
}

async function open(opts = {}) {
  const session = ++activeSession;
  host = opts;
  teardownEditor();
  applyTheme(opts);
  $("qa-title").textContent = S.quickAddTitle;
  $("qa-ok").textContent = S.ok;
  $("qa-cancel").textContent = S.cancel;

  const { groups } = await Data.getGroups();
  if (session !== activeSession) return;

  const lastGuid = Data.readLocal().lastGroup;
  const activeGroup = groups.find((g) => g.guid === lastGuid) || groups[0] || null;

  editor = createShortcutEditor({
    item: null,
    group: activeGroup,
    groups,
    initialUrl: opts.url || "",
    initialTitle: opts.title || "",
    allowGroupSelect: true,
    getIconIndex: () => iconIndex,
    Data,
    uploadWithToast,
    pickImageFile,
    onColorPickerToggle: (locked) => host?.lockAutoHide?.(locked),
    releaseIfUnused,
    toast,
  });

  $("qa-body").replaceChildren(...editor.nodes);
  syncHeight();
  requestAnimationFrame(() => {
    syncHeight();
    editor?.focusEl?.focus();
    editor?.focusEl?.select?.();
  });

  Data.getIconIndex().then((idx) => {
    if (!idx) return;
    iconIndex = idx;
    if (session === activeSession && editor) {
      editor.refresh();
      syncHeight();
    }
  });
}

function onHostHide() {
  activeSession++;
  teardownEditor();
  host?.lockAutoHide?.(false);
}

function init() {
  $("qa-title").textContent = S.quickAddTitle;
  $("qa-ok").textContent = S.ok;
  $("qa-cancel").textContent = S.cancel;

  const close = () => {
    teardownEditor();
    host?.close?.();
  };
  $("qa-close").addEventListener("click", close);
  $("qa-cancel").addEventListener("click", close);

  $("qa-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editor) return;
    const okBtn = $("qa-ok");
    okBtn.disabled = true;
    try {
      const res = await editor.submit();
      if (res) {
        editor = null;
        host?.onAdded?.(res);
        host?.close?.();
      }
    } catch (err) {
      console.error("[newtab-quick-add] submit failed", err);
      toast(String(err?.message || err));
    } finally {
      okBtn.disabled = false;
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  });

  new ResizeObserver(syncHeight).observe($("qa-form"));
  window.addEventListener("load", syncHeight, { once: true });
  window.addEventListener("unload", onHostHide);
  window.flarefoxQuickAdd = {
    open,
    onHostHide,
    close,
    getState: () => ({ hasEditor: !!editor, hasIconIndex: !!iconIndex }),
  };
}

init();
