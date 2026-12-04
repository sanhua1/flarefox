/* Flarefox: pure helpers for the full-URL view of the address bar (FlarefoxUrlbarFull.sys.mjs).
 * No DOM, no privileges — unit-tested in tools/tests/urlbar-url-logic.test.mjs.
 *
 * The raw text is never re-encoded: tokens / params keep the exact characters typed in the address bar,
 * so joining the tokens always gives back the input string.
 */

// scheme://host… or — as Firefox shows it with the scheme trimmed — host.tld/… (a dot-separated host with a 2+ letter
// last label, or localhost; no spaces)
const URL_RE = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#\s]*)([^?#\s]*)(\?[^#\s]*)?(#\S*)?$/i;
const BARE_RE = /^()((?:[\w-]+\.)+[a-z][a-z\d-]+(?::\d+)?|localhost(?::\d+)?)(\/[^?#\s]*)?(\?[^#\s]*)?(#\S*)?$/i;

function matchUrl(s) {
  return s.match(URL_RE) || s.match(BARE_RE);
}

/**
 * Split an address-bar value into display tokens: [{ text, kind }]
 * kind: "scheme" | "host" | "path" | "qmark" | "key" | "eq" | "value" | "amp" | "hash" | "plain".
 * Anything that is not a scheme://… URL (or a scheme-less host.tld/… as Firefox displays it) is a single "plain" token. tokens.map(t => t.text).join("") === value.
 */
export function tokenizeUrl(value) {
  const s = String(value ?? "");
  if (!s) return [];
  const m = matchUrl(s);
  if (!m) return [{ text: s, kind: "plain" }];
  const [, scheme, host, path = "", query, hash] = m;
  const out = [];
  const push = (text, kind) => text && out.push({ text, kind });
  push(scheme, "scheme");
  push(host, "host");
  push(path, "path");
  if (query) {
    push("?", "qmark");
    const parts = query.slice(1).split("&");
    parts.forEach((part, i) => {
      if (i > 0) push("&", "amp");
      const eq = part.indexOf("=");
      if (eq < 0) push(part, "key");
      else {
        push(part.slice(0, eq), "key");
        push("=", "eq");
        push(part.slice(eq + 1), "value");
      }
    });
  }
  push(hash, "hash");
  return out;
}

/**
 * Parse an http(s)/ftp/file… URL into { base, params: [{ key, value, raw }], hash } — or null if `value` is not a
 * scheme://… URL. `base` = everything before "?", `raw` = the param exactly as written ("a=b"), `hash` includes "#".
 */
export function parseUrlParams(value) {
  const s = String(value ?? "");
  const m = matchUrl(s);
  if (!m) return null;
  const [, scheme, host, path = "", query = "", hash = ""] = m;
  const params = [];
  if (query.length > 1) {
    for (const raw of query.slice(1).split("&")) {
      if (!raw) continue;
      const eq = raw.indexOf("=");
      const key = eq < 0 ? raw : raw.slice(0, eq);
      const value = eq < 0 ? "" : raw.slice(eq + 1);
      params.push({ key, value, raw });
    }
  }
  return { base: scheme + host + path, params, hash };
}

/** Rebuild the URL from a parsed object, leaving out params whose index is in `removed` (Set<number>). */
export function buildUrl(parsed, removed = new Set()) {
  if (!parsed) return "";
  const kept = parsed.params.filter((_, i) => !removed.has(i)).map((p) => p.raw);
  return parsed.base + (kept.length ? "?" + kept.join("&") : "") + parsed.hash;
}

/** Percent-decoded text for display (falls back to the raw text on malformed escapes). "+" stays "+". */
export function decodeForDisplay(text) {
  try {
    return decodeURIComponent(String(text));
  } catch {
    return String(text);
  }
}

// Marketing / click-tracking parameters that never change what page is shown.
const TRACKING_EXACT = new Set([
  "fbclid", "gclid", "gclsrc", "gbraid", "wbraid", "dclid", "msclkid", "yclid", "twclid", "ttclid", "li_fat_id",
  "igshid", "igsh", "mc_cid", "mc_eid", "_hsenc", "_hsmi", "mkt_tok", "oly_anon_id", "oly_enc_id", "vero_id",
  "ref", "ref_src", "ref_url", "referrer", "spm", "scm", "spm_id_from", "from_spmid", "vd_source", "share_source",
  "share_medium", "share_plat", "share_session_id", "share_tag", "share_from", "unique_k", "si", "s_cid",
]);
const TRACKING_PREFIX = ["utm_", "pk_", "mtm_", "hsa_", "__hs", "_ga", "_gl"];

/** True for well-known tracking parameters (utm_*, fbclid, gclid, spm, vd_source …). */
export function isTrackingParam(key) {
  const k = String(key || "").toLowerCase();
  if (!k) return false;
  return TRACKING_EXACT.has(k) || TRACKING_PREFIX.some((p) => k.startsWith(p));
}

/** Index set of the tracking params in parsed.params. */
export function trackingIndexes(parsed) {
  const out = new Set();
  parsed?.params.forEach((p, i) => isTrackingParam(p.key) && out.add(i));
  return out;
}

/** Word boundaries around offset `i` for double-click selection: [start, end). URL separators split words. */
export function wordRangeAt(value, i) {
  const s = String(value ?? "");
  const isWord = (c) => /[\p{L}\p{N}_\-%.~]/u.test(c);
  let start = Math.max(0, Math.min(i, s.length));
  let end = start;
  if (!isWord(s[start] ?? "") && start > 0 && isWord(s[start - 1])) start--, end--;
  if (!isWord(s[start] ?? "")) return [start, Math.min(s.length, start + 1)];
  while (start > 0 && isWord(s[start - 1])) start--;
  while (end < s.length && isWord(s[end])) end++;
  return [start, end];
}
