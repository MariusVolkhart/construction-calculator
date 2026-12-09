// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadState, createPersister, readSlice, getStorage, serializeExport, parseImport } from '../js/state/storage.js';
import { initialState, reduce, DEFAULT_SETTINGS } from '../js/state/reducer.js';
import { value, message } from './helpers.js';

/** @typedef {import('../js/state/storage.js').KeyValueStore} KeyValueStore */

/**
 * In-memory storage that counts writes per key.
 * @param {Record<string, string>} [seed]
 * @returns {KeyValueStore & { data: Map<string, string>, writes: string[] }}
 */
function fakeStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  /** @type {string[]} */
  const writes = [];
  return {
    data,
    writes,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      writes.push(k);
      data.set(k, v);
    },
  };
}

/** @type {KeyValueStore} */
const throwing = {
  getItem() {
    throw new Error('SecurityError');
  },
  setItem() {
    throw new Error('QuotaExceededError');
  },
};

const EMPTY = { settings: DEFAULT_SETTINGS, history: [], registers: [] };

/** @param {unknown} data @param {number} [v] */
const slice = (data, v = 1) => JSON.stringify({ v, data });

const entry = {
  id: 'h1',
  expression: `5'`,
  result: { value: 60, dim: 1 },
  format: 'ftInFrac',
  resultText: `5' 0"`,
  timestamp: 5,
};
/** @type {import('../js/state/actions.js').Register} */
const register = { id: 'r1', label: 'Wall', value: { kind: 'quantity', q: { value: 96, dim: 1 }, format: 'inFrac' } };

describe('loadState', () => {
  it('returns empty state when storage is missing', () => {
    assert.deepEqual(loadState(null), EMPTY);
  });

  it('returns empty state when every access throws', () => {
    assert.deepEqual(loadState(throwing), EMPTY);
  });

  it('returns empty state when storage has nothing', () => {
    assert.deepEqual(loadState(fakeStorage()), EMPTY);
  });

  it('survives corrupt JSON and wrong shapes in each slice', () => {
    const s = fakeStorage({
      'cc.settings': '{not json',
      'cc.history': slice('nope'),
      'cc.registers': '42',
    });
    assert.deepEqual(loadState(s), EMPTY);
  });

  it('repairs invalid fields and drops invalid items, keeping the rest', () => {
    const s = fakeStorage({
      'cc.settings': slice({ precision: 3, defaultFormat: 'decIn', angleFormat: 'bogus' }),
      'cc.history': slice([entry, { ...entry, id: 7 }, { ...entry, result: { value: NaN, dim: 1 } }, null]),
      'cc.registers': slice([register, { id: 'r2', label: '', value: { kind: 'quantity', q: { value: 1 } } }]),
    });
    const loaded = loadState(s);
    assert.deepEqual(loaded.settings, { ...DEFAULT_SETTINGS, defaultFormat: 'decIn' });
    assert.deepEqual(loaded.history, [entry]);
    assert.deepEqual(loaded.registers, [register]);
  });

  it('ignores data written by a newer schema', () => {
    const s = fakeStorage({ 'cc.history': slice([entry], 99) });
    assert.deepEqual(loadState(s).history, []);
  });

  it('does not write while loading', () => {
    const s = fakeStorage();
    loadState(s);
    assert.deepEqual(s.writes, []);
  });

  it('loads settings stored with the removed quickFractions field, ignoring it and rewriting nothing', () => {
    const stored = slice({ precision: 8, defaultFormat: 'decIn', quickFractions: ['1/2', '3/8'], angleFormat: 'dms', convertCategory: 'torque' }, 2);
    const s = fakeStorage({ 'cc.settings': stored });
    const loaded = loadState(s);
    assert.deepEqual(loaded.settings, { precision: 8, defaultFormat: 'decIn', angleFormat: 'dms', convertCategory: 'torque' });
    assert.ok(!('quickFractions' in loaded.settings));
    assert.deepEqual(s.writes, []);
    assert.equal(s.data.get('cc.settings'), stored);
  });
});

describe('settings schema v2 (convertCategory)', () => {
  const v1 = { precision: 32, defaultFormat: 'decIn', angleFormat: 'pitch' };

  it('migrates v1 settings by adding the default category and keeping every other field', () => {
    const loaded = loadState(fakeStorage({ 'cc.settings': slice(v1, 1) }));
    assert.deepEqual(loaded.settings, { ...v1, convertCategory: 'length' });
  });

  it('migrates v1 settings that carry the removed quickFractions field, dropping it', () => {
    const loaded = loadState(fakeStorage({ 'cc.settings': slice({ ...v1, quickFractions: ['1/2'] }, 1) }));
    assert.deepEqual(loaded.settings, { ...v1, convertCategory: 'length' });
  });

  it('keeps a stored v2 category', () => {
    const loaded = loadState(fakeStorage({ 'cc.settings': slice({ ...v1, convertCategory: 'torque' }, 2) }));
    assert.equal(loaded.settings.convertCategory, 'torque');
  });

  it('falls back to the default for an unknown or non-string category', () => {
    for (const bad of ['furlongs', 5, null]) {
      const loaded = loadState(fakeStorage({ 'cc.settings': slice({ ...v1, convertCategory: bad }, 2) }));
      assert.equal(loaded.settings.convertCategory, DEFAULT_SETTINGS.convertCategory);
    }
  });

  it('a chosen category is written at v2 and read back', () => {
    const s = fakeStorage();
    const state0 = initialState(loadState(s));
    const persist = createPersister(s, state0);
    persist(reduce(state0, { type: 'settings/setConvertCategory', category: 'torque' }));
    assert.equal(JSON.parse(s.data.get('cc.settings') ?? '').v, 2);
    assert.equal(loadState(s).settings.convertCategory, 'torque');
  });
});

describe('readSlice migration', () => {
  /** @param {unknown} d @returns {number[]} */
  const clean = (d) => (Array.isArray(d) ? d.filter((n) => typeof n === 'number') : []);
  /** v1 stored one number, v2 stored a list, v3 stores a list of doubled numbers */
  const steps = [
    (/** @type {unknown} */ d) => [d],
    (/** @type {unknown} */ d) => (Array.isArray(d) ? d.map((n) => n * 2) : d),
  ];

  it('runs every step from the stored version up to the current one', () => {
    assert.deepEqual(readSlice(fakeStorage({ k: slice(5, 1) }), 'k', 3, steps, clean), [10]);
    assert.deepEqual(readSlice(fakeStorage({ k: slice([5, 6], 2) }), 'k', 3, steps, clean), [10, 12]);
  });

  it('passes current-version data through unchanged', () => {
    assert.deepEqual(readSlice(fakeStorage({ k: slice([5, 6], 3) }), 'k', 3, steps, clean), [5, 6]);
  });

  it('treats a version newer than the code, or a missing version, as empty', () => {
    assert.deepEqual(readSlice(fakeStorage({ k: slice([5], 4) }), 'k', 3, steps, clean), []);
    assert.deepEqual(readSlice(fakeStorage({ k: JSON.stringify({ data: [5] }) }), 'k', 3, steps, clean), []);
  });

  it('treats a throwing migration step as empty', () => {
    const boom = [
      () => {
        throw new Error('bad');
      },
    ];
    assert.deepEqual(readSlice(fakeStorage({ k: slice(1, 1) }), 'k', 2, boom, clean), []);
  });
});

describe('createPersister', () => {
  it('writes each slice as { v, data } under its own key, only when its reference changed', () => {
    const s = fakeStorage();
    const state0 = initialState();
    const persist = createPersister(s, state0);
    persist(state0);
    assert.deepEqual(s.writes, []);

    const state1 = reduce(state0, { type: 'settings/update', patch: { precision: 32 } });
    persist(state1);
    assert.deepEqual(s.writes, ['cc.settings']);
    assert.deepEqual(JSON.parse(s.data.get('cc.settings') ?? ''), { v: 2, data: state1.settings });

    persist(state1);
    assert.deepEqual(s.writes, ['cc.settings']);

    const state2 = reduce(state1, { type: 'registers/add', id: 'r1', label: 'Wall', value: register.value });
    persist(state2);
    assert.deepEqual(s.writes, ['cc.settings', 'cc.registers']);

    const typed = reduce(state2, { type: 'calc/input', tokens: [{ t: 'digit', d: '1' }] });
    persist(typed);
    assert.deepEqual(s.writes, ['cc.settings', 'cc.registers']);
  });

  it('round-trips through loadState', () => {
    const s = fakeStorage();
    const persist = createPersister(s, initialState());
    let state = initialState();
    state = reduce(state, { type: 'settings/update', patch: { precision: 8 } });
    state = reduce(state, { type: 'registers/add', id: 'r1', label: 'Wall', value: register.value });
    state = reduce(state, { type: 'calc/input', tokens: [{ t: 'digit', d: '5' }, { t: 'unit', u: 'ft' }] });
    state = reduce(state, { type: 'calc/evaluate', id: 'h1', timestamp: 5 });
    persist(state);
    const loaded = loadState(s);
    assert.deepEqual(loaded.settings, state.settings);
    assert.deepEqual(loaded.history, state.history);
    assert.deepEqual(loaded.registers, state.registers);
  });

  it('keeps working when every write throws, trying once per changed slice', () => {
    let attempts = 0;
    /** @type {KeyValueStore} */
    const quota = {
      getItem: () => null,
      setItem() {
        attempts++;
        throw new Error('QuotaExceededError');
      },
    };
    const state0 = initialState();
    const persist = createPersister(quota, state0);
    const state1 = reduce(state0, { type: 'settings/update', patch: { precision: 4 } });
    persist(state1);
    persist(state1);
    assert.equal(attempts, 1);
  });

  it('does nothing without storage', () => {
    const state0 = initialState();
    const persist = createPersister(null, state0);
    assert.equal(persist(reduce(state0, { type: 'settings/update', patch: { precision: 4 } })), undefined);
  });
});

describe('getStorage', () => {
  it('returns null when reading localStorage throws', () => {
    const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    try {
      assert.equal(getStorage(), null);
    } finally {
      if (had) Object.defineProperty(globalThis, 'localStorage', had);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });
});

describe('export and import', () => {
  /** @type {import('../js/state/actions.js').Data} */
  const data = {
    settings: { precision: 32, defaultFormat: 'decIn', angleFormat: 'dms', convertCategory: 'torque' },
    history: [
      {
        id: 'h1',
        expression: `3' + 4"`,
        result: { value: 40, dim: 1 },
        format: 'ftInFrac',
        resultText: `3' 4"`,
        timestamp: 5,
      },
    ],
    registers: [
      { id: 'r1', label: 'Wall', value: { kind: 'quantity', q: { value: 96, dim: 1 }, format: 'inFrac' } },
      { id: 'r2', label: 'Rafter', value: { kind: 'angle', rad: 0.5, format: 'pitch' } },
    ],
  };

  /** @param {unknown} x @returns {string} */
  const json = (x) => JSON.stringify(x);

  it('writes settings, history, registers and the schema version of each', () => {
    const file = JSON.parse(serializeExport(data));
    assert.deepEqual(file.schema, { settings: 2, history: 1, registers: 1 });
    assert.deepEqual(file.settings, data.settings);
    assert.deepEqual(file.history, data.history);
    assert.deepEqual(file.registers, data.registers);
  });

  it('round-trips unchanged', () => {
    assert.deepEqual(value(parseImport(serializeExport(data))), data);
  });

  it('does not export the removed quickFractions field', () => {
    const file = JSON.parse(serializeExport({ ...data, settings: initialState().settings }));
    assert.deepEqual(Object.keys(file.settings).sort(), ['angleFormat', 'convertCategory', 'defaultFormat', 'precision']);
  });

  it('imports a file that still has quickFractions, ignoring the field, at v1 and v2', () => {
    for (const version of [1, 2]) {
      const file = JSON.parse(serializeExport(data));
      file.schema.settings = version;
      file.settings.quickFractions = ['1/2', '3/8'];
      const got = value(parseImport(json(file)));
      assert.deepEqual(got.settings, { ...data.settings, convertCategory: version === 1 ? 'length' : 'torque' });
      assert.ok(!('quickFractions' in got.settings));
    }
  });

  it('keeps the converter category through export and import', () => {
    assert.equal(value(parseImport(serializeExport(data))).settings.convertCategory, 'torque');
  });

  it('imports a settings v1 export, adding the default converter category', () => {
    const file = JSON.parse(serializeExport(data));
    file.schema.settings = 1;
    delete file.settings.convertCategory;
    const got = value(parseImport(json(file)));
    assert.equal(got.settings.convertCategory, 'length');
    assert.equal(got.settings.precision, 32);
  });

  it('rejects text that is not JSON', () => {
    assert.match(message(parseImport('not json')), /JSON/);
  });

  it('rejects JSON of another shape and names what is missing', () => {
    assert.match(message(parseImport(json([1, 2]))), /export/i);
    const file = JSON.parse(serializeExport(data));
    delete file.registers;
    assert.match(message(parseImport(json(file))), /registers/);
  });

  it('rejects a file written by a newer schema', () => {
    const file = JSON.parse(serializeExport(data));
    file.schema.history = 99;
    assert.match(message(parseImport(json(file))), /newer/i);
  });

  it('rejects a missing or non-integer schema version', () => {
    const file = JSON.parse(serializeExport(data));
    delete file.schema.settings;
    assert.match(message(parseImport(json(file))), /schema/i);
  });

  it('cleans each slice: malformed entries are dropped, bad settings fall back to defaults', () => {
    const file = JSON.parse(serializeExport(data));
    file.history.push({ id: 5 });
    file.registers.push({ id: 'x', label: 'bad', value: { kind: 'quantity', q: { value: 'NaN', dim: 1 } } });
    file.settings.precision = 5;
    const got = value(parseImport(json(file)));
    assert.equal(got.history.length, 1);
    assert.equal(got.registers.length, 2);
    assert.equal(got.settings.precision, DEFAULT_SETTINGS.precision);
  });
});
