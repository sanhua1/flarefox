// Flarefox new tab: shared shortcut tile renderer and add/edit form.
// Used by both about:flarefox-newtab (dialog) and the toolbar quick-add popup (quick-add.html).
// Imported via standard ES import (needs the caller's document).

import { normalizeShortcutUrl, findDuplicateGroups } from "./newtab-config.mjs";
import { matchLibraryIcon } from "./icon-library.mjs";
import { resolveCardIcon, faviconLook, tileTextScale } from "./icon-logic.mjs";
import { S } from "./newtab-strings.mjs";
import { h } from "./newtab-ui.mjs";
import { releaseImage, providerLabel } from "chrome://flarefox/content/modules/image-host.mjs";

const NEW_GROUP_VALUE = "__new__";

/** RGBA of an image scaled to 32×32 (for faviconLook). */
function samplePixels(img) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 32, 32);
  return ctx.getImageData(0, 0, 32, 32).data;
}

/** Tile: starts as the text tile and swaps in an image only after a real one loaded → never a blank tile. */
export function renderTile(item, iconIndex) {
  const icon = resolveCardIcon(item, item.style, iconIndex);
  const tile = h("div", { class: "tile" });
  const text = h("span", { class: "tile-text" }, icon.text);
  text.style.fontSize = `calc(var(--icon-size) * ${tileTextScale(icon.text)})`;
  tile.style.setProperty("--tile-bg", icon.bg);
  tile.append(text);
  const show = (img, fit, bg) => {
    img.alt = "";
    img.draggable = false;
    img.className = fit === "cover" ? "" : fit; // glyph / logo / favicon: sized in newtab.css
    tile.replaceChildren(img);
    tile.style.setProperty("--tile-bg", bg || "transparent");
  };
  let i = 0;
  const next = () => {
    if (i >= icon.images.length) return;
    const cand = icon.images[i++];
    const img = new Image();
    img.onload = () => {
      if (cand.fit !== "favicon") return show(img, cand.fit, cand.bg);
      // page-icon: answers with Firefox's generic 16px globe when nothing is cached → treat as missing
      if (img.naturalWidth <= 16) return next();
      let look = { fit: "favicon", bg: "#ffffff" };
      try {
        look = faviconLook(samplePixels(img), 32, img.naturalWidth);
      } catch {}
      show(img, look.fit, look.bg);
    };
    img.onerror = next;
    img.src = cand.fit === "favicon" ? cand.src + "#size=128" : cand.src;
  };
  next();
  return tile;
}

/**
 * Shared add / edit shortcut form.
 * Returns { nodes, focusEl, submit, cleanup, refresh }.
 */
export function createShortcutEditor({
  item = null,
  group = null,
  groups = [],
  initialUrl = "",
  initialTitle = "",
  allowGroupSelect = false,
  getIconIndex = () => null,
  Data,
  uploadWithToast,
  pickImageFile = null,
  onColorPickerToggle = null,
  releaseIfUnused,
  toast,
}) {
  const style = { kind: "auto", text: "", bg: "", src: "", ...(item?.style || {}) };
  const startUrl = item ? item.url || "" : initialUrl || "";
  const startTitle = item ? item.title || "" : initialTitle || "";

  const url = h("input", { class: "ctl", type: "url", value: startUrl, placeholder: "https://", "data-field": "url" });
  const title = h("input", { class: "ctl", type: "text", value: startTitle, placeholder: S.titlePh, "data-field": "title" });
  const text = h("input", { class: "ctl", type: "text", value: style.text, placeholder: S.tileTextPh, maxlength: "8", "data-field": "tile-text" });
  const bg = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(style.bg) ? style.bg : "#1677ff", "data-field": "tile-bg" });
  const src = h("input", { class: "ctl", type: "url", value: style.src, placeholder: "https://…png", "data-field": "image-src" });
  const preview = h("div", { class: "preview-row" });
  const dupHint = h("div", { class: "dup-hint", hidden: true });

  // Group selector (used in toolbar quick-add and whenever adding without an active group)
  const showGroupSelect = !item && (allowGroupSelect || !group);
  let groupSelect = null;
  let newGroupInput = null;
  let newGroupRow = null;
  let groupRow = null;
  if (showGroupSelect) {
    groupSelect = h("select", { class: "ctl", "data-field": "group" });
    for (const g of groups) {
      groupSelect.append(h("option", { value: g.guid }, g.title));
    }
    groupSelect.append(h("option", { value: NEW_GROUP_VALUE }, S.newGroupOption));
    const preferred = group?.guid || Data.readLocal().lastGroup || "";
    const defaultGuid = groups.some((g) => g.guid === preferred) ? preferred : groups[0]?.guid || NEW_GROUP_VALUE;
    groupSelect.value = defaultGuid;

    newGroupInput = h("input", {
      class: "ctl",
      type: "text",
      value: groups.length ? "" : S.defaultGroupName,
      placeholder: S.newGroupNamePh,
      "data-field": "new-group",
    });
    newGroupRow = h("label", { class: "field", hidden: defaultGuid !== NEW_GROUP_VALUE }, [
      h("span", {}, S.groupName),
      newGroupInput,
    ]);
    groupSelect.addEventListener("change", () => {
      const isNew = groupSelect.value === NEW_GROUP_VALUE;
      newGroupRow.hidden = !isNew;
      if (isNew) {
        if (!newGroupInput.value.trim() && !groups.length) newGroupInput.value = S.defaultGroupName;
        newGroupInput.focus();
      }
    });
    groupRow = h("label", { class: "field" }, [h("span", {}, S.targetGroup), groupSelect]);
  }

  const kinds = [
    ["auto", S.kindAuto],
    ["text", S.kindText],
    ["image", S.kindImage],
  ];
  const seg = h("div", { class: "seg" });
  const libHint = h("p", { class: "hint" });
  let kind = style.kind;
  let bgTouched = !!style.bg;
  bg.addEventListener("input", () => {
    bgTouched = true;
    refresh();
  });
  if (onColorPickerToggle) {
    bg.addEventListener("mousedown", () => onColorPickerToggle(true));
    bg.addEventListener("change", () => onColorPickerToggle(false));
    bg.addEventListener("blur", () => onColorPickerToggle(false));
  }

  const textRow = h("label", { class: "field" }, [h("span", {}, S.tileText), text]);
  const bgRow = h("div", { class: "row-ctl" }, [h("span", {}, S.tileBg), bg]);

  // Upload image to public image host (DECISIONS #25)
  const file = h("input", { type: "file", accept: "image/*", hidden: true });
  const uploadBtn = h("button", { class: "btn", type: "button" }, S.uploadImage);
  let uploadedHere = ""; // uploaded here and not saved yet → deleted on cancel

  const handleUploadFile = async (f) => {
    if (!f) return;
    uploadBtn.disabled = true;
    try {
      const uploadedUrl = await uploadWithToast(f);
      if (uploadedHere && uploadedHere !== uploadedUrl) releaseImage(uploadedHere);
      uploadedHere = uploadedUrl;
      src.value = uploadedUrl;
      refresh();
    } catch {
    } finally {
      uploadBtn.disabled = false;
    }
  };

  uploadBtn.addEventListener("click", async () => {
    if (pickImageFile) {
      uploadBtn.disabled = true;
      let picked = null;
      try {
        picked = await pickImageFile();
      } catch (e) {
        console.warn("[newtab] file picker failed", e);
      } finally {
        uploadBtn.disabled = false;
      }
      if (picked) await handleUploadFile(picked);
      return;
    }
    file.click();
  });
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    await handleUploadFile(f);
  });

  const srcRow = h("div", { class: "field" }, [
    h("span", {}, S.imageUrl),
    h("div", { class: "src-row" }, [src, uploadBtn, file]),
    h("p", { class: "hint" }, S.imageHint(providerLabel())),
  ]);

  const current = () => ({
    kind,
    text: text.value.trim(),
    bg: bgTouched ? bg.value : "",
    src: src.value.trim(),
  });

  const refreshDup = () => {
    if (item || !groups.length) {
      dupHint.hidden = true;
      return;
    }
    const hits = findDuplicateGroups(groups, url.value);
    if (hits.length) {
      dupHint.textContent = S.alreadyExistsHint(hits);
      dupHint.hidden = false;
    } else {
      dupHint.hidden = true;
    }
  };

  const refresh = () => {
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.kind === kind));
    textRow.hidden = kind === "image";
    srcRow.hidden = kind !== "image";
    const trimmedUrl = url.value.trim();
    const lib = kind === "auto" ? matchLibraryIcon(trimmedUrl, getIconIndex()) : null;
    libHint.textContent = lib
      ? S.libraryHint(lib.source === "simple-icons" ? "Simple Icons" : "dashboard-icons", lib.name)
      : "";
    libHint.hidden = !lib;
    refreshDup();
    const fake = { title: title.value || trimmedUrl, url: trimmedUrl, style: current() };
    preview.replaceChildren(
      renderTile(fake, getIconIndex()),
      h("div", { class: "preview-meta" }, [
        h("div", { class: "preview-title" }, fake.title || "—"),
        h("div", { class: "hint preview-url" }, trimmedUrl),
      ])
    );
  };

  for (const [k, label] of kinds) {
    const b = h("button", { type: "button" }, label);
    b.dataset.kind = k;
    b.addEventListener("click", () => {
      kind = k;
      refresh();
    });
    seg.append(b);
  }

  let debounceTimer = 0;
  const scheduleRefresh = () => {
    refreshDup();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refresh, 160);
  };
  for (const el of [title, text]) el.addEventListener("input", refresh);
  for (const el of [url, src]) {
    el.addEventListener("input", scheduleRefresh);
    el.addEventListener("change", refresh);
  }
  bg.addEventListener("change", refresh);
  refresh();

  const submit = async () => {
    const u = normalizeShortcutUrl(url.value);
    if (!u) {
      if (url.value.trim()) toast?.(S.badUrl);
      url.focus();
      return null;
    }
    let targetGroupGuid = group?.guid || "";
    let targetGroupTitle = group?.title || "";
    if (showGroupSelect) {
      if (groupSelect.value === NEW_GROUP_VALUE) {
        const name = newGroupInput.value.trim();
        if (!name) {
          toast?.(S.groupRequired);
          newGroupInput.focus();
          return null;
        }
        targetGroupGuid = await Data.addGroup(name);
        targetGroupTitle = name;
      } else {
        targetGroupGuid = groupSelect.value;
        targetGroupTitle = groups.find((g) => g.guid === targetGroupGuid)?.title || "";
      }
    }
    const t = title.value.trim() || u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
    const st = current();
    const styleToSave = st.kind === "auto" && !st.text && !st.bg ? null : st;
    const oldSrc = item?.style?.src || "";
    let guid = item?.guid || "";
    if (item) {
      await Data.updateItem(item.guid, { title: t, url: u, style: styleToSave });
    } else {
      guid = await Data.addItem(targetGroupGuid, { title: t, url: u, style: styleToSave });
      Data.saveLocal({ lastGroup: targetGroupGuid });
    }
    const newSrc = styleToSave?.src || "";
    if (oldSrc && oldSrc !== newSrc) releaseIfUnused?.(oldSrc);
    if (uploadedHere && uploadedHere !== newSrc) releaseIfUnused?.(uploadedHere);
    uploadedHere = "";
    return { guid, groupGuid: targetGroupGuid, groupTitle: targetGroupTitle, title: t, url: u };
  };

  const cleanup = () => {
    clearTimeout(debounceTimer);
    if (uploadedHere) {
      releaseIfUnused?.(uploadedHere);
      uploadedHere = "";
    }
  };

  const nodes = [preview];
  if (dupHint) nodes.push(dupHint);
  if (groupRow) nodes.push(groupRow, newGroupRow);
  nodes.push(
    h("label", { class: "field" }, [h("span", {}, S.url), url]),
    h("label", { class: "field" }, [h("span", {}, S.titleLabel), title]),
    h("div", { class: "field" }, [h("span", {}, S.iconKind), seg, libHint]),
    textRow,
    bgRow,
    srcRow
  );

  const focusEl = item ? title : startUrl ? title : url;
  return { nodes, focusEl, submit, cleanup, refresh };
}
