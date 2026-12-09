// @ts-check
// The only module that touches localStorage. Every access is in try/catch; missing, corrupt,
// newer-schema or unavailable storage all load as empty state. Each slice is stored under its own
// key as { v: <schema version>, data }.

import { DEFAULT_SETTINGS } from './reducer.js';
import { isFractionPrecision } from '../core/fraction.js';
import { CATEGORIES } from '../core/units.js';
import { ok, err } from '../core/types.js';

/** @typedef {import('./actions.js').State} State */
/** @typedef {import('./actions.js').Data} Data */
/** @typedef {import('./actions.js').Settings} Settings */
/** @typedef {import('./actions.js').HistoryEntry} HistoryEntry */
/** @typedef {import('./actions.js').Register} Register */
/** @template T @typedef {import('../core/types.js').Result<T>} Result */
/** @typedef {Pick<Storage, 'getItem' | 'setItem'>} KeyValueStore */
/** @typedef {'settings' | 'history' | 'registers'} SliceName */

const FORMATS = ['ftInFrac', 'inFrac', 'decFt', 'decIn', 'metric'];
const ANGLES = ['deg', 'dms', 'pitch'];

/**
 * Settings v1 -> v2: the converter remembers its category.
 * @param {unknown} data
 * @returns {unknown}
 */
function addConvertCategory(data) {
  return isObject(data) ? { ...data, convertCategory: DEFAULT_SETTINGS.convertCategory } : data;
}

/**
 * Per slice: storage key, current schema version, and `steps` where steps[n - 1] upgrades stored
 * data from version n to n + 1. Add a step here whenever a slice's stored shape changes.
 * @type {Record<SliceName, { key: string, version: number, steps: ReadonlyArray<(data: unknown) => unknown> }>}
 */
const SLICES = {
  settings: { key: 'cc.settings', version: 2, steps: [addConvertCategory] },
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
    convertCategory: oneOf(d.convertCategory, CATEGORIES)
      ? /** @type {Settings['convertCategory']} */ (d.convertCategory)
      : DEFAULT_SETTINGS.convertCategory,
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
 * @param {unknown} data stored at schema version `from`
 * @param {number} from
 * @param {number} version current schema version
 * @param {ReadonlyArray<(data: unknown) => unknown>} steps steps[n - 1] upgrades version n to n + 1
 * @returns {unknown} data at `version`
 */
function migrate(data, from, version, steps) {
  let upgraded = data;
  for (let v = from; v < version; v++) upgraded = steps[v - 1](upgraded);
  return upgraded;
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
    return clean(migrate(stored.data, /** @type {number} */ (stored.v), version, steps));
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

const SLICE_NAMES = /** @type {SliceName[]} */ (Object.keys(SLICES));
const CLEANERS = { settings: cleanSettings, history: cleanHistory, registers: cleanRegisters };

/**
 * The export file: every slice as stored plus the schema version of each, so a later app version
 * can migrate it on import.
 * @param {Data} data
 * @returns {string} JSON text
 */
export function serializeExport(data) {
  const schema = Object.fromEntries(SLICE_NAMES.map((n) => [n, SLICES[n].version]));
  const { settings, history, registers } = data;
  return JSON.stringify({ app: 'construction-calculator', schema, settings, history, registers }, null, 2);
}

/**
 * Validates an export file: it must carry all three slices and a schema version for each that this
 * code knows; each slice is then migrated and cleaned like stored data. Nothing throws.
 * @param {string} text contents of the chosen file
 * @returns {Result<Data>}
 */
export function parseImport(text) {
  /** @type {unknown} */
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return err('This file is not valid JSON');
  }
  if (!isObject(file) || !isObject(file.schema)) return err('This is not a calculator export file (no schema version)');
  /** @type {Partial<Data>} */
  const out = {};
  try {
    for (const name of SLICE_NAMES) {
      const { version, steps } = SLICES[name];
      const from = file.schema[name];
      if (!(name in file)) return err(`This export has no ${name}`);
      if (typeof from !== 'number' || !Number.isInteger(from) || from < 1) return err(`This export has no schema version for ${name}`);
      if (from > version) return err(`The ${name} in this file are from a newer version of the app`);
      Object.assign(out, { [name]: CLEANERS[name](migrate(file[name], from, version, steps)) });
    }
  } catch {
    return err('This export could not be upgraded to the current format');
  }
  return ok(/** @type {Data} */ (out));
}
