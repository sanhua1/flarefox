/* Flarefox new tab: clock / date / lunar formatting (pure; uses Intl only).
 *
 * The lunar date comes from ICU's Chinese calendar (`zh-CN-u-ca-chinese`), available in both Firefox and Node,
 * so there is no hand-maintained lunar table. ICU gives the month name ("正月", "闰六月", "十一月", "腊月") and the
 * day as a number; we convert to the traditional "冬月" and "初一…三十".
 */

const DAY_TENS = ["初", "十", "廿", "三"];
const DAY_UNITS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

/** 1..30 → "初一" … "初十", "十一" … "二十", "廿一" … "三十". */
export function lunarDayName(day) {
  const d = Math.trunc(Number(day));
  if (!(d >= 1 && d <= 30)) return "";
  if (d === 10) return "初十";
  if (d === 20) return "二十";
  if (d === 30) return "三十";
  return DAY_TENS[Math.floor(d / 10)] + DAY_UNITS[d % 10];
}

let lunarFormatter = null;

/** Date → { month: "十月", day: "廿五", leap: false, text: "十月廿五" } or null if ICU lacks the calendar. */
export function lunarDate(date) {
  try {
    lunarFormatter ??= new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { month: "long", day: "numeric" });
    const parts = lunarFormatter.formatToParts(date);
    let month = parts.find((p) => p.type === "month")?.value || "";
    const dayNum = parseInt(parts.find((p) => p.type === "day")?.value, 10);
    if (!month || !dayNum) return null;
    const leap = month.startsWith("闰");
    month = month.replace(/^(闰?)十一月$/, "$1冬月");
    const day = lunarDayName(dayNum);
    return { month, day, leap, text: month + day };
  } catch {
    return null;
  }
}

const pad2 = (n) => String(n).padStart(2, "0");

/** Clock text: "15:35:16", "3:35 PM" (12h), etc. */
export function formatClock(date, { hour24 = true, seconds = true } = {}) {
  let h = date.getHours();
  let suffix = "";
  if (!hour24) {
    suffix = h < 12 ? "AM" : "PM";
    h = h % 12 || 12;
  }
  let text = (hour24 ? pad2(h) : String(h)) + ":" + pad2(date.getMinutes());
  if (seconds) text += ":" + pad2(date.getSeconds());
  return { text, suffix };
}

const WEEK_ZH = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

/**
 * Date line under the clock, as a list of segments joined with spaces by the caller:
 *   zh: ["12月3日", "星期四", "十月廿五"]
 *   en: ["December 3", "Thursday"]           (lunar only shown for Chinese UI)
 */
export function formatDateLine(date, { isZh = true, week = true, lunar = true } = {}) {
  const parts = [];
  if (isZh) {
    parts.push(`${date.getMonth() + 1}月${date.getDate()}日`);
    if (week) parts.push(WEEK_ZH[date.getDay()]);
    if (lunar) {
      const l = lunarDate(date);
      if (l) parts.push(l.text);
    }
  } else {
    parts.push(date.toLocaleDateString("en-US", { month: "long", day: "numeric" }));
    if (week) parts.push(date.toLocaleDateString("en-US", { weekday: "long" }));
  }
  return parts;
}

/** Milliseconds until the next visible change (next second, or next minute when seconds are hidden). */
export function msUntilNextTick(date, seconds) {
  const ms = date.getMilliseconds();
  if (seconds) return 1000 - ms + 5;
  return (60 - date.getSeconds()) * 1000 - ms + 5;
}
