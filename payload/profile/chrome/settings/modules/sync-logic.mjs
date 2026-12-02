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
