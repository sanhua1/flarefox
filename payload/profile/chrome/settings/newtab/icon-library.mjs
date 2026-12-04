/* Flarefox new tab: match a shortcut URL against open-source icon libraries (pure; no network here).
 *
 * Libraries are used by LINK only — nothing is bundled (user decision 2026-12-04, DECISIONS #24):
 *   - Simple Icons (CC0, https://simpleicons.org): brand glyphs + official brand colour → rendered as a white
 *     (or black on light brands) glyph on the brand colour, the iTab look. Matched by the brand's `source` site
 *     domain, then by slug == domain name.
 *   - homarr-labs/dashboard-icons (Apache-2.0): full-colour app logos, strong on self-hosted services.
 *     Matched by icon name == domain name or the left-most sub-domain label (grafana.example.com → grafana).
 * The privileged module fetches the two index files (cached in the profile, refreshed weekly) and calls
 * buildIconIndex(); the page calls matchLibraryIcon() synchronously while rendering.
 */

export const SI_INDEX_URL = "https://cdn.jsdelivr.net/npm/simple-icons@latest/data/simple-icons.json";
export const DI_INDEX_URL = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/tree.json";
export const siIconUrl = (slug, color) => `https://cdn.simpleicons.org/${slug}/${color}`;
export const diIconUrl = (file) => `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/${file.replace(/^.*\./, "")}/${file}`;

/** Sub-domain labels that say nothing about the site (never used as an icon name). */
const GENERIC_LABELS = new Set([
  "www", "m", "mobile", "wap", "web", "app", "apps", "api", "home", "portal", "admin", "my", "i", "en", "cn", "zh",
  "test", "dev", "staging", "beta", "demo", "docs", "doc", "help", "blog", "news", "mail", "login", "account",
  "accounts", "auth", "sso", "id", "static", "cdn", "img", "image", "images", "s", "go", "new", "old", "www2", "w",
  "dash", "dashboard", "panel", "console", "status", "shop", "store", "pay", "buy", "chat", "bbs", "forum", "check",
  "rate", "support", "free", "idc", "cf", "ps", "mp", "platform", "open", "cloud", "user", "member", "vip",
  "music", "video", "videos", "map", "maps", "pan", "drive", "photos", "translate", "search", "live", "game", "games",
]);

/** Name matching (zhihu.com → "zhihu") only on mainstream TLDs: "linux.do" is a forum, not Linux. */
const NAME_TLDS = new Set([
  "com", "net", "org", "io", "cn", "com.cn", "net.cn", "co", "tv", "me", "ai", "jp", "co.jp", "kr", "co.kr",
  "uk", "co.uk", "de", "fr", "ru", "us", "ca", "eu", "gg", "im", "so", "app", "hk", "com.hk", "tw", "com.tw",
]);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** "a.b.zhihu.com" → "zhihu.com"; handles two-part public suffixes such as com.cn / co.uk. Approximate by design. */
export function registrableDomain(host) {
  const labels = String(host || "").toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const [sld, tld] = labels.slice(-2);
  const twoPart = tld.length === 2 && /^(com|net|org|gov|edu|co|ac|or|ne|go|gen|ltd|plc)$/.test(sld);
  return labels.slice(twoPart ? -3 : -2).join(".");
}

function hostOfUrl(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return "";
    return u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return "";
  }
}

/**
 * Compact index from the two raw library indexes.
 * @param {object|Array} siRaw simple-icons.json (array, or { icons: [...] } in old versions)
 * @param {{svg?:string[], png?:string[]}} diRaw dashboard-icons tree.json
 * @returns {{si:{hosts:Object<string,string>, slugs:Object<string,string>}, di:Object<string,string>}}
 *   si.hosts: source host (no www) → slug; si.slugs: slug → hex; di: icon name → file name (svg preferred)
 */
export function buildIconIndex(siRaw, diRaw) {
  const icons = Array.isArray(siRaw) ? siRaw : siRaw?.icons || [];
  const slugs = {};
  const byDomain = {};
  for (const icon of icons) {
    if (!icon?.slug || !/^[0-9a-f]{6}$/i.test(icon.hex || "")) continue;
    slugs[icon.slug] = icon.hex.toUpperCase();
    // a brand's site identifies it by its exact host: zhihu.com, music.163.com (but gym.openai.com ≠ openai.com)
    // (a sub-domain counts only as the site itself, not a page on it: support.google.com/chat/… ≠ support.google.com)
    const host = hostOfUrl(icon.source || "").replace(/^www./, "");
    const rootPage = /^https?:\/\/[^/]+\/?$/i.test(icon.source || "");
    if (host && (host === registrableDomain(host) || rootPage)) (byDomain[host] ||= []).push(icon.slug);
  }
  // a source domain shared by several brands identifies none of them
  const hosts = {};
  for (const [domain, list] of Object.entries(byDomain)) if (list.length === 1) hosts[domain] = list[0];
  const di = {};
  for (const ext of ["png", "svg"]) {
    for (const file of diRaw?.[ext] || []) {
      const name = file.replace(/\.[a-z]+$/, "");
      if (/-(dark|light)$/.test(name)) continue;
      di[name] = file; // svg overrides png
    }
  }
  return { si: { hosts, slugs }, di };
}

/** Relative luminance 0..1 of "#RRGGBB" / "RRGGBB". */
export function luminance(hex) {
  const n = parseInt(String(hex).replace(/^#/, ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/**
 * Library icon for a URL, or null.
 * @returns {null | {src:string, bg:string, fit:"glyph"|"logo", source:"simple-icons"|"dashboard-icons", name:string}}
 */
export function matchLibraryIcon(url, index) {
  if (!index) return null;
  const host = hostOfUrl(url);
  if (!host || IPV4.test(host) || host.includes(":") || !host.includes(".")) return null;
  const domain = registrableDomain(host);
  const tld = domain.slice(domain.indexOf(".") + 1);
  const name = NAME_TLDS.has(tld) && domain.split(".")[0].length >= 3 ? domain.split(".")[0] : "";
  const sub = host.slice(0, Math.max(0, host.length - domain.length - 1)).split(".")[0] || "";
  const si = (slug) => {
    const hex = index.si?.slugs?.[slug];
    if (!hex) return null;
    return { src: siIconUrl(slug, luminance(hex) > 0.6 ? "black" : "white"), bg: "#" + hex, fit: "glyph", source: "simple-icons", name: slug };
  };
  const di = (n) => {
    const file = n && index.di?.[n];
    return file ? { src: diIconUrl(file), bg: "#ffffff", fit: "logo", source: "dashboard-icons", name: n } : null;
  };
  // a self-hosted app on a sub-domain (grafana.example.com) — dashboard-icons only, Simple Icons is too generic there
  const subName = sub.length >= 3 && !GENERIC_LABELS.has(sub) ? sub : "";
  const bare = host.replace(/^www./, "");
  return si(index.si?.hosts?.[bare]) || si(index.si?.hosts?.[domain]) || si(name) || di(name) || di(subName) || null;
}
