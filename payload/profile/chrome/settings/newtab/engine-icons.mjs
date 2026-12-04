/* Flarefox new tab: line-style (outline) icons for search engines (pure, no DOM).
 *
 * The glyphs are <symbol id="ei-…"> entries in newtab.html's sprite, drawn with the page's stroke style
 * (currentColor, so they follow the search box / menu text colour). Most are Tabler Icons outline brands
 * (MIT, https://tabler.io/icons); ei-duckduckgo and ei-perplexity are drawn for Flarefox (Tabler has none).
 * Engines without a glyph keep their own favicon.
 */

/** [symbol id, test on the engine's search host] — first match wins. */
const RULES = [
  ["ei-google", (h) => /(^|\.)google\.[a-z.]+$/.test(h)],
  ["ei-bing", (h) => /(^|\.)bing\.com$/.test(h)],
  ["ei-baidu", (h) => /(^|\.)baidu\.com$/.test(h)],
  ["ei-wikipedia", (h) => /(^|\.)wikipedia\.org$/.test(h)],
  ["ei-duckduckgo", (h) => /(^|\.)duckduckgo\.com$/.test(h)],
  ["ei-perplexity", (h) => /(^|\.)perplexity\.ai$/.test(h)],
  ["ei-yandex", (h) => /(^|\.)yandex\.[a-z.]+$/.test(h)],
  ["ei-youtube", (h) => /(^|\.)youtube\.com$/.test(h)],
  ["ei-github", (h) => /(^|\.)github\.com$/.test(h)],
  ["ei-amazon", (h) => /(^|\.)amazon\.[a-z.]+$/.test(h)],
  ["ei-bilibili", (h) => /(^|\.)bilibili\.com$/.test(h)],
  ["ei-zhihu", (h) => /(^|\.)zhihu\.com$/.test(h)],
  ["ei-douban", (h) => /(^|\.)douban\.com$/.test(h)],
  ["ei-taobao", (h) => /(^|\.)(taobao|tmall)\.com$/.test(h)],
  ["ei-openai", (h) => /(^|\.)(chatgpt|openai)\.com$/.test(h)],
  ["ei-reddit", (h) => /(^|\.)reddit\.com$/.test(h)],
  ["ei-x", (h) => /(^|\.)(x|twitter)\.com$/.test(h)],
  ["ei-stackoverflow", (h) => /(^|\.)stackoverflow\.com$/.test(h)],
  ["ei-yahoo", (h) => /(^|\.)yahoo\.(com|co\.jp)$/.test(h)],
  ["ei-weibo", (h) => /(^|\.)weibo\.(com|cn)$/.test(h)],
];

/** Every glyph id the sprite must provide (checked by the unit test). */
export const ENGINE_GLYPHS = RULES.map(([id]) => id);

/** Host of an engine's search URL ("" if unknown). */
export function engineHost(engine) {
  const raw = engine?.searchUrlDomain || "";
  if (raw) return String(raw).toLowerCase();
  try {
    return new URL(engine.getSubmission("x").uri.spec).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Symbol id of the line glyph for a search host, or "" when there is none. */
export function glyphForHost(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!h) return "";
  for (const [id, test] of RULES) if (test(h)) return id;
  return "";
}
