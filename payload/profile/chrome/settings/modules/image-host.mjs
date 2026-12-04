/* Flarefox image backend: every image the user "uploads" in Flarefox goes to a public image host and only its direct
 * link is stored / synced — nothing is kept as a local-only file (DECISIONS #25).
 *
 * Provider: basepic.com (no key, no account, original bytes kept, per-IP limits 300 / hour, 1500 / day, 16 MB per
 * form upload). Kept behind PROVIDERS so another host can be swapped in at one place.
 * Each upload's delete key is remembered on THIS device (pref flarefox.images.local.v1, not synced), so an image
 * Flarefox uploaded can be deleted again when it is replaced.
 *
 * Use from a privileged page (needs fetch / FormData; the host refuses CORS from ordinary web pages):
 *   const { url } = await uploadImage(file);           // File / Blob
 *   await releaseImage(oldUrl);                         // delete it if we uploaded it (caller checks it is unused)
 */

export const IMAGES_LOCAL_PREF = "flarefox.images.local.v1";
export const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
const MAX_RECORDS = 300;

const PROVIDERS = {
  basepic: {
    label: "basepic.com",
    async upload(blob, filename) {
      const form = new FormData();
      form.append("image", blob, filename);
      const res = await fetch("https://basepic.com/api/v1/images", { method: "POST", body: form, credentials: "omit" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.image_url) throw new Error(json?.error?.message || json?.error || json?.message || "HTTP " + res.status);
      return { url: json.image_url, id: json.id, deleteKey: json.delete_key };
    },
    async remove({ id, deleteKey }) {
      const res = await fetch("https://basepic.com/api/v1/images/" + encodeURIComponent(id), {
        method: "DELETE",
        headers: { "X-Delete-Key": deleteKey },
        credentials: "omit",
      });
      if (!res.ok && res.status !== 404) throw new Error("HTTP " + res.status);
    },
  },
};
export const DEFAULT_PROVIDER = "basepic";
export const providerLabel = (name = DEFAULT_PROVIDER) => PROVIDERS[name]?.label || name;

// ---------- upload records (this device only) ----------

function readRecords() {
  try {
    const raw = JSON.parse(Services.prefs.getStringPref(IMAGES_LOCAL_PREF, "{}"));
    return raw && typeof raw.uploads === "object" && raw.uploads ? raw.uploads : {};
  } catch {
    return {};
  }
}

function writeRecords(uploads) {
  const entries = Object.entries(uploads).sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(0, MAX_RECORDS);
  Services.prefs.setStringPref(IMAGES_LOCAL_PREF, JSON.stringify({ uploads: Object.fromEntries(entries) }));
}

/** True when `url` is an image Flarefox uploaded from this device. */
export function isOwnUpload(url) {
  return !!(url && readRecords()[url]);
}

function extFor(type) {
  return { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "image/avif": ".avif", "image/bmp": ".bmp" }[type] || "";
}

/**
 * Upload an image; resolves to { url, provider }. Throws with a readable message (too big, not an image, network…).
 * @param {Blob|File} blob
 */
export async function uploadImage(blob, { provider = DEFAULT_PROVIDER } = {}) {
  if (!blob || !/^image\//.test(blob.type || "")) throw new Error("not an image");
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error(`image larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
  const p = PROVIDERS[provider];
  const filename = blob.name || "image" + extFor(blob.type);
  const r = await p.upload(blob, filename);
  const uploads = readRecords();
  uploads[r.url] = { provider, id: r.id, deleteKey: r.deleteKey, t: Date.now() };
  writeRecords(uploads);
  return { url: r.url, provider };
}

/**
 * Delete an image Flarefox uploaded from this device (no-op for any other URL). Never throws.
 * The CALLER must make sure nothing else still uses the URL.
 */
export async function releaseImage(url) {
  const uploads = readRecords();
  const rec = url && uploads[url];
  if (!rec) return false;
  try {
    await PROVIDERS[rec.provider]?.remove(rec);
    delete uploads[url];
    writeRecords(uploads);
    return true;
  } catch (e) {
    console.warn("[image-host] delete failed", url, e);
    return false;
  }
}
