/* Flarefox: pure settings-sync merge logic (no Firefox APIs; unit-tested in tools/tests).
 *
 * 模型：按字段的“最后写入者胜”寄存器集合（LWW register map）。
 *   key   = "<组>/<字段>"（对象型设置）或 "<组>"（整体型设置，如数组）
 *   entry = { v: 值的 JSON 字符串, t: 逻辑时间戳(ms), d: 设备 ID }
 *
 * 同步信封（唯一参与 Firefox 同步的 pref）：{ v: 1, e: { key: [值, t, d] } }
 *
 * 本机状态（不同步）：
 *   clock  已发出 / 见过的最大时间戳（混合逻辑时钟，抵御设备间时钟偏差）
 *   entries 已知的每个字段的胜出记录（含对方发来、本机暂不认识的字段 → 版本演进时不丢）
 *   lv     本机上次观察到的字段值（判断“用户在本机改了什么”，避免把同步写入误判为修改）
 */

export const ENVELOPE_VERSION = 1;

/** a 是否优于 b（时间戳大者胜；相同则按设备 ID 字典序决出，保证各设备结果一致）。 */
export function isNewer(a, b) {
  if (!a) return false;
  if (!b) return true;
  if (a.t !== b.t) return a.t > b.t;
  return String(a.d) > String(b.d);
}

/** 混合逻辑时钟：新时间戳 = max(当前时间, 已见最大时间戳 + 1)。 */
export function tick(state, now) {
  const t = Math.max(Math.floor(now), (state.clock || 0) + 1);
  state.clock = t;
  return t;
}

export function emptyState() {
  return { clock: 0, entries: {}, lv: {} };
}

/**
 * 把一个 pref 的原始值展开成字段表 { key: json }。
 * spec.mode: "object" → 每个顶层字段一项；"whole" → 整体一项。
 * raw 为 undefined（pref 不存在）时返回 {}：不存在 = 默认，不参与竞争。
 */
export function flattenPref(spec, raw) {
  const out = {};
  if (raw === undefined) return out;
  if (spec.mode === "whole") {
    out[spec.group] = JSON.stringify(raw);
    return out;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const k of Object.keys(raw)) {
    if (raw[k] === undefined) continue;
    out[`${spec.group}/${k}`] = JSON.stringify(raw[k]);
  }
  return out;
}

/** 把字段 key 拆回 { group, field }（整体型 field 为 ""）。 */
export function splitKey(key) {
  const i = key.indexOf("/");
  return i < 0 ? { group: key, field: "" } : { group: key.slice(0, i), field: key.slice(i + 1) };
}

/** 解析信封；格式不对返回空表（视为“没有远端信息”，绝不据此删除本机数据）。 */
export function parseEnvelope(text) {
  const entries = {};
  if (!text) return entries;
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (_) {
    return entries;
  }
  if (!obj || typeof obj !== "object" || !obj.e || typeof obj.e !== "object") return entries;
  for (const [key, val] of Object.entries(obj.e)) {
    if (!Array.isArray(val) || val.length < 3) continue;
    const t = Number(val[1]);
    if (!Number.isFinite(t) || t <= 0) continue;
    entries[key] = { v: JSON.stringify(val[0]), t, d: String(val[2]) };
  }
  return entries;
}

/** 生成信封文本（键排序，保证内容相同则文本相同，避免无意义的同步上传）。时间戳 0 的默认值不写入。 */
export function buildEnvelope(entries) {
  const e = {};
  for (const key of Object.keys(entries).sort()) {
    const en = entries[key];
    if (!en || !(en.t > 0)) continue;
    e[key] = [JSON.parse(en.v), en.t, en.d];
  }
  return JSON.stringify({ v: ENVELOPE_VERSION, e });
}

/** 信封（文本或解析后的 entries）里是否至少包含一条有效非默认条目。 */
export function envelopeHasEntries(envelopeOrEntries) {
  if (!envelopeOrEntries) return false;
  if (typeof envelopeOrEntries === "string") {
    return Object.keys(parseEnvelope(envelopeOrEntries)).length > 0;
  }
  if (typeof envelopeOrEntries === "object") {
    return Object.values(envelopeOrEntries).some((en) => en && en.t > 0);
  }
  return false;
}

/**
 * 判断本机同步启动时的初始状态（纯函数，用于防止新装 / 卸载重装用空壳信封覆盖云端）。
 *
 * - 已有同步记录的老设备（已标记 hydrated、有 pushed 摘要、已有非空信封或 state 里有 t>0 条目）：
 *   直接视为 hydrated = true，不重置 Firefox 的 prefs.lastSync。
 * - 全新安装或卸载重装的设备：
 *   hydrated = false（进入“等待首次云端拉取”状态）；若 Firefox 之前已经同步过 prefs（lastSync != 0），
 *   说明服务器上的旧信封之前被忽略或已被本机游标跳过，需要重置 prefs.lastSync = "0" 强制重新拉取。
 */
export function planBootstrap({ hydrated, hasPushed, envelopeText, stateEntries, prefsLastSync }) {
  const alreadySynced =
    Boolean(hydrated) ||
    Boolean(hasPushed) ||
    envelopeHasEntries(envelopeText) ||
    envelopeHasEntries(stateEntries);
  if (alreadySynced) return { hydrated: true, resetPrefsLastSync: false };
  const last = String(prefsLastSync ?? "").trim();
  const hasPriorPrefsSync = Boolean(last) && last !== "0" && last !== "0.0";
  return { hydrated: false, resetPrefsLastSync: hasPriorPrefsSync };
}

/**
 * 决定一次协调后是否应写入同步信封 pref，以及是否应标记 Firefox prefs 引擎为“需要上传”。
 *
 * 铁律：
 * 1. 未完成首次云端拉取（!hydrated）前，绝不写入信封、绝不标记上传；
 * 2. 即便已拉取完成，若信封里没有任何非默认修改（空信封）且当前也没有现存信封，绝不推送空壳；
 * 3. 只有存在有效条目（或更新既有信封）且与已确认的远端信封不同时，才标脏上传。
 */
export function planSyncWrite({ hydrated, envelope, currentEnvelopeText, isPushed }) {
  if (!hydrated) return { writeEnvelope: false, markNeedsUpload: false };
  const hasEntries = envelopeHasEntries(envelope);
  const current = String(currentEnvelopeText || "");
  if (!hasEntries && !current) return { writeEnvelope: false, markNeedsUpload: false };
  return {
    writeEnvelope: current !== envelope,
    markNeedsUpload: hasEntries && !isPushed,
  };
}

/**
 * 一次完整的协调。会修改并返回 state。
 *
 * @param state   本机同步状态（见文件头）
 * @param local   本机当前字段表 { key: json }
 * @param remote  远端信封解析结果 { key: entry }
 * @param opts.now        当前时间(ms)
 * @param opts.deviceId   本机设备 ID
 * @param opts.isDefault  (key, json, local) => 是否为默认值（首次观察到时据此给时间戳 0）
 * @param opts.ignoreChange (key, local) => 是否忽略该字段的本机变化（如“未启用的颜色”随主题变化）
 * @returns { state, applies: { key: json }, envelope }
 *   applies：需要写回本机的字段（远端胜出且与本机不同）
 */
export function reconcile(state, local, remote, opts) {
  const { now, deviceId } = opts;
  const isDefault = opts.isDefault || (() => false);
  const ignoreChange = opts.ignoreChange || (() => false);
  state.entries ||= {};
  state.lv ||= {};
  state.clock ||= 0;

  // 1) 先检测本机修改（发生在看到本次远端数据之前 → 用合并前的时钟，因果顺序正确）
  for (const [key, json] of Object.entries(local)) {
    const seen = state.lv[key];
    const known = state.entries[key];
    if (seen === undefined) {
      // 首次观察到该字段（新装、首次启用同步、或升级后新增的字段）
      if (!known) {
        state.entries[key] = {
          v: json,
          t: isDefault(key, json, local) ? 0 : tick(state, now),
          d: deviceId,
        };
      } else if (known.t === 0 && known.v !== json && !isDefault(key, json, local)) {
        state.entries[key] = { v: json, t: tick(state, now), d: deviceId };
      }
      // 已有更早的有效记录（例如别的设备设过）→ 不抢，稍后由第 3 步采用胜出值
    } else if (seen !== json && !ignoreChange(key, local)) {
      // 用户在本机改了这个字段
      state.entries[key] = { v: json, t: tick(state, now), d: deviceId };
    }
    state.lv[key] = json;
  }
  // 本机缺失的字段（旧版本不认识 / 被清理）不视为删除：保留记录，不传播“删除”。

  // 2) 合并远端（按字段，后写者胜）
  for (const [key, en] of Object.entries(remote || {})) {
    if (en.t > state.clock) state.clock = en.t;
    if (isNewer(en, state.entries[key])) state.entries[key] = { v: en.v, t: en.t, d: en.d };
  }

  // 3) 远端胜出且与本机不同的字段 → 写回本机
  const applies = {};
  for (const [key, en] of Object.entries(state.entries)) {
    if (!(en.t > 0)) continue;
    if (local[key] !== en.v) {
      applies[key] = en.v;
      state.lv[key] = en.v;
    }
  }

  return { state, applies, envelope: buildEnvelope(state.entries) };
}

/**
 * 把 applies 合并进某个 pref 的原始值，返回新的原始值（不认识的字段原样保留）。
 * 整体型直接替换；对象型逐字段覆盖。
 */
export function applyToRaw(spec, raw, applies) {
  if (spec.mode === "whole") {
    const json = applies[spec.group];
    return json === undefined ? raw : JSON.parse(json);
  }
  const base = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
  let changed = false;
  for (const [key, json] of Object.entries(applies)) {
    const { group, field } = splitKey(key);
    if (group !== spec.group || !field) continue;
    base[field] = JSON.parse(json);
    changed = true;
  }
  return changed ? base : raw;
}
