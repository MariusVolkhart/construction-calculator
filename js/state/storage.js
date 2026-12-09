// @ts-check
// The only module that touches localStorage. Every access is in try/catch; missing, corrupt,
// newer-schema or unavailable storage all load as empty state. Each slice is stored under its own
// key as { v: <schema version>, data }.

import { DEFAULT_SETTINGS } from './reducer.js';
import { isFractionPrecision } from '../core/fraction.js';

/** @typedef {import('./actions.js').State} State */
/** @typedef {import('./actions.js').Data} Data */
/** @typedef {import('./actions.js').Settings} Settings */
/** @typedef {import('./actions.js').HistoryEntry} HistoryEntry */
/** @typedef {import('./actions.js').Register} Register */
/** @typedef {Pick<Storage, 'getItem' | 'setItem'>} KeyValueStore */
/** @typedef {'settings' | 'history' | 'registers'} SliceName */

const FORMATS = ['ftInFrac', 'inFrac', 'decFt', 'decIn', 'metric'];
const ANGLES = ['deg', 'dms', 'pitch'];

/**
 * Per slice: storage key, current schema version, and `steps` where steps[n - 1] upgrades stored
 * data from version n to n + 1. Add a step here whenever a slice's stored shape changes.
 * @type {Record<SliceName, { key: string, version: number, steps: ReadonlyArray<(data: unknown) => unknown> }>}
 */
const SLICES = {
  settings: { key: 'cc.settings', version: 1, steps: [] },
  history: { key: 'cc.history', version: 1, steps: [] },
  registers: { key: 'cc.registers', version: 1, steps: [] },
};

/** @param {unknown} x @returns {x is Record<string, unknown>} */
const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);

/** @param {unknown} x @returns {x is number} */
const isNumber = (x) => typeof x === 'number' && Number.isFinite(x);

/** @param {unknown} x @param {readonly string[]} list */
const oneOf = (x, list) => typeof x === 'string' && list.includes(x);

/** @param {unknown} q */
const isQuantity = (q) => isObject(q) && isNumber(q.value) && Number.isInteger(q.dim);

/** @param {unknown} s @returns {boolean} */
const isFraction = (s) => typeof s === 'string' && /^\d+\/\d+$/.test(s) && Number(s.split('/')[1]) > 0;

/**
 * @param {unknown} data
 * @returns {Settings}
 */
export function cleanSettings(data) {
  const d = isObject(data) ? data : {};
  const fractions = Array.isArray(d.quickFractions) ? d.quickFractions.filter(isFraction) : null;
  return {
    precision: isFractionPrecision(d.precision) ? d.precision : DEFAULT_SETTINGS.precision,
    defaultFormat: oneOf(d.defaultFormat, FORMATS) ? /** @type {Settings['defaultFormat']} */ (d.defaultFormat) : DEFAULT_SETTINGS.defaultFormat,
    quickFractions: fractions ?? DEFAULT_SETTINGS.quickFractions,
    angleFormat: oneOf(d.angleFormat, ANGLES) ? /** @type {Settings['angleFormat']} */ (d.angleFormat) : DEFAULT_SETTINGS.angleFormat,
  };
}

/**
 * @param {unknown} data
 * @returns {HistoryEntry[]}
 */
export function cleanHistory(data) {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (e) =>
      isObject(e) &&
      typeof e.id === 'string' &&
      typeof e.expression === 'string' &&
      typeof e.resultText === 'string' &&
      isNumber(e.timestamp) &&
      isQuantity(e.result) &&
      oneOf(e.format, FORMATS),
  );
}

/**
 * @param {unknown} data
 * @returns {Register[]}
 */
export function cleanRegisters(data) {
  if (!Array.isArray(data)) return [];
  return data.filter((r) => {
    if (!isObject(r) || typeof r.id !== 'string' || typeof r.label !== 'string' || !isObject(r.value)) return false;
    const v = r.value;
    return v.kind === 'quantity' ? isQuantity(v.q) && oneOf(v.format, FORMATS) : v.kind === 'angle' && isNumber(v.rad) && oneOf(v.format, ANGLES);
  });
}

/**
 * Reads one slice: parse, migrate step by step to `version`, then clean. Anything that goes wrong
 * (no storage, throw, bad JSON, no version, version newer than this code, failing step) yields
 * `clean(undefined)`, the empty value.
 * @template T
 * @param {KeyValueStore | null} storage
 * @param {string} key
 * @param {number} version
 * @param {ReadonlyArray<(data: unknown) => unknown>} steps
 * @param {(data: unknown) => T} clean
 * @returns {T}
 */
export function readSlice(storage, key, version, steps, clean) {
  try {
    const raw = storage?.getItem(key);
    if (raw == null) return clean(undefined);
    const stored = JSON.parse(raw);
    if (!isObject(stored) || !Number.isInteger(stored.v) || /** @type {number} */ (stored.v) < 1 || /** @type {number} */ (stored.v) > version) {
      return clean(undefined);
    }
    let data = stored.data;
    for (let v = /** @type {number} */ (stored.v); v < version; v++) data = steps[v - 1](data);
    return clean(data);
  } catch {
    return clean(undefined);
  }
}

/**
 * @param {KeyValueStore | null} storage
 * @returns {Data}
 */
export function loadState(storage) {
  const read = /** @template T @param {SliceName} n @param {(d: unknown) => T} clean */ (n, clean) =>
    readSlice(storage, SLICES[n].key, SLICES[n].version, SLICES[n].steps, clean);
  return { settings: read('settings', cleanSettings), history: read('history', cleanHistory), registers: read('registers', cleanRegisters) };
}

/**
 * localStorage itself can throw on access (blocked storage), so even reading the global is guarded.
 * @returns {KeyValueStore | null}
 */
export function getStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Returns a function to call with each new state: it writes only the slices whose reference differs
 * from the last one seen. A failed write (quota, blocked) is dropped; the app keeps working.
 * @param {KeyValueStore | null} storage
 * @param {State} initial the state that was just loaded, treated as already stored
 * @returns {(state: State) => void}
 */
export function createPersister(storage, initial) {
  const last = { settings: initial.settings, history: initial.history, registers: initial.registers };
  return (state) => {
    for (const name of /** @type {SliceName[]} */ (Object.keys(SLICES))) {
      if (state[name] === last[name]) continue;
      Object.assign(last, { [name]: state[name] });
      try {
        storage?.setItem(SLICES[name].key, JSON.stringify({ v: SLICES[name].version, data: state[name] }));
      } catch {
        // storage full or unavailable: skip this write
      }
    }
  };
}
