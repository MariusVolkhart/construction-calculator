// @ts-check
// Pure (state, action) -> state. A handler that changes nothing returns the same state object, so
// the store and the persister can skip work by reference.

import { evaluateTokens } from '../core/evaluate.js';
import { tokensToText } from '../core/tokens.js';
import { formatQuantity, nextFormat, nextKeyFormat } from '../core/format.js';
import { CATEGORIES } from '../core/units.js';
import { formatAngle } from '../core/angle.js';

/** @typedef {import('./actions.js').State} State */
/** @typedef {import('./actions.js').Action} Action */
/** @typedef {import('./actions.js').Calc} Calc */
/** @typedef {import('./actions.js').CalcSnapshot} CalcSnapshot */
/** @typedef {import('./actions.js').Data} Data */
/** @typedef {import('./actions.js').Settings} Settings */
/** @typedef {import('../core/types.js').Token} Token */
/** @typedef {import('../core/types.js').Quantity} Quantity */
/** @typedef {import('../core/types.js').StoredValue} StoredValue */
/** @typedef {import('../core/types.js').DisplayFormat} DisplayFormat */

/** @type {Settings} */
export const DEFAULT_SETTINGS = Object.freeze({
  precision: 16,
  defaultFormat: 'ftInFrac',
  angleFormat: 'deg',
  convertCategory: 'length',
});

/** @type {Calc} */
const EMPTY_CALC = Object.freeze({ tokens: [], q: null, error: null, committed: false, format: null, undo: [] });

/** Token types that can be part of the operand a function key or ± acts on. */
const OPERAND = new Set(['digit', 'dot', 'space', 'frac', 'unit', 'post', 'value', 'neg']);

/**
 * @param {Partial<Data>} [loaded]
 * @returns {State}
 */
export function initialState(loaded = {}) {
  return {
    settings: loaded.settings ?? DEFAULT_SETTINGS,
    history: loaded.history ?? [],
    registers: loaded.registers ?? [],
    calc: EMPTY_CALC,
  };
}

/**
 * Display text of a stored value, as shown in the register list and in the expression.
 * @param {StoredValue} v
 * @param {Settings} settings
 * @returns {string}
 */
export function valueText(v, settings) {
  return v.kind === 'quantity' ? formatQuantity(v.q, v.format, settings.precision).text : formatAngle(v.rad, v.format);
}

/**
 * Index where the operand at the end of the expression starts; equals tokens.length when the
 * expression ends in an operator, an open parenthesis, or nothing.
 * @param {readonly Token[]} tokens
 * @returns {number}
 */
function operandStart(tokens) {
  let i = tokens.length;
  while (i > 0) {
    const t = tokens[i - 1];
    if (t.t === 'rparen') {
      let depth = 0;
      let j = i;
      while (j > 0) {
        j--;
        const u = tokens[j].t;
        if (u === 'rparen') depth++;
        else if (u === 'lparen' && --depth === 0) break;
      }
      if (depth !== 0) break;
      i = tokens[j - 1]?.t === 'func' ? j - 1 : j;
    } else if (OPERAND.has(t.t)) i--;
    else break;
  }
  return i;
}

/**
 * Appends tokens. A space only matters right after a digit (whole number before a fraction), so it
 * is dropped anywhere else, and a trailing space is removed when something other than a digit follows.
 * @param {readonly Token[]} base
 * @param {readonly Token[]} add
 * @returns {Token[]}
 */
function append(base, add) {
  const out = [...base];
  for (const t of add) {
    if (t.t !== 'digit' && out[out.length - 1]?.t === 'space') out.pop();
    if (t.t !== 'space' || out[out.length - 1]?.t === 'digit') out.push(t);
  }
  return out;
}

/** @param {State} state @returns {DisplayFormat} */
const formatOf = (state) => state.calc.format ?? state.settings.defaultFormat;

/**
 * The current result as a storable value (for "store in register"), or null when there is none.
 * @param {State} state
 * @returns {StoredValue | null}
 */
export function currentValue(state) {
  return state.calc.q ? { kind: 'quantity', q: state.calc.q, format: formatOf(state) } : null;
}

/** Token types that leave an expression unfinished when it ends in one of them. */
const UNFINISHED = new Set(['op', 'frac', 'dot', 'lparen', 'func', 'neg', 'space']);

/**
 * The value the result line shows. It is `calc.q` when the expression is complete; while the
 * expression ends in an unfinished tail (an operator, `/`, `.`, `(`, `√(` or a unary minus) it is
 * the value of the expression without that tail, so `8 +` shows 8 and `8 + 3 ×` shows 11. Null (shown
 * as 0) only when nothing evaluates. Display only: `calc.q` stays null for an incomplete expression,
 * so STO, `=` and the Convert prefill are unaffected.
 * @param {State} state
 * @returns {Quantity | null}
 */
export function displayQuantity(state) {
  const { calc } = state;
  if (calc.q) return calc.q;
  let end = calc.tokens.length;
  while (end > 0 && UNFINISHED.has(calc.tokens[end - 1].t)) end--;
  if (end === 0 || end === calc.tokens.length) return null;
  const r = evaluateTokens(calc.tokens.slice(0, end));
  return r.ok ? r.value : null;
}

/**
 * The calculations the ribbon shows above the current entry, oldest first. Right after `=` the newest
 * entry is left out, because the result on the display is that calculation.
 * @param {State} state
 * @returns {readonly import('./actions.js').HistoryEntry[]}
 */
export function ribbonEntries(state) {
  const shown = state.calc.committed ? state.history.slice(1) : state.history;
  return shown.toReversed();
}

/**
 * The register RCL inserts: the last one in the list, which is the most recently stored unless the
 * list was reordered.
 * @param {State} state
 * @returns {import('./actions.js').Register | undefined}
 */
export function lastRegister(state) {
  return state.registers.at(-1);
}

/**
 * STO: the current value (the result, or the live value of the expression) becomes a new register.
 * With no value the calculator shows why, and nothing is stored.
 * @param {State} state
 * @param {string} id
 * @returns {State}
 */
function store(state, id) {
  const value = currentValue(state);
  if (value) return { ...state, registers: [...state.registers, { id, label: '', value }] };
  const { calc } = state;
  const r = evaluateTokens(calc.tokens);
  const error = calc.tokens.length > 0 && !r.ok ? r.error : 'Nothing to store';
  return { ...state, calc: { ...calc, error } };
}

/**
 * Tokens an edit starts from. After `=` the result is kept as a value only when the edit continues
 * the calculation (an operator, a postfix, a function, or a leading `/`); anything else starts a
 * new expression.
 * @param {State} state
 * @param {boolean} continues
 * @returns {readonly Token[]}
 */
function base(state, continues) {
  const { calc, settings } = state;
  if (!calc.committed) return calc.tokens;
  if (!continues || !calc.q) return [];
  const format = formatOf(state);
  const v = /** @type {const} */ ({ kind: 'quantity', q: calc.q, format });
  return [{ t: 'value', v, label: formatQuantity(calc.q, format, settings.precision).text }];
}

/**
 * New expression state with its live result.
 * @param {State} state
 * @param {readonly Token[]} tokens
 * @param {readonly CalcSnapshot[]} undo
 * @returns {State}
 */
function withTokens(state, tokens, undo) {
  const live = evaluateTokens(tokens);
  const { calc } = state;
  const calcNext = { tokens, q: live.ok ? live.value : null, error: null, committed: false, format: calc.committed ? null : calc.format, undo };
  return { ...state, calc: calcNext };
}

/**
 * An edit that replaces the token list. When it changes the list (or leaves a committed result)
 * the calculator as it was becomes the newest undo step.
 * @param {State} state
 * @param {readonly Token[]} tokens
 * @returns {State}
 */
function edit(state, tokens) {
  const { calc } = state;
  const unchanged = !calc.committed && tokens.length === calc.tokens.length && tokens.every((t, i) => t === calc.tokens[i]);
  if (unchanged) return withTokens(state, tokens, calc.undo);
  const { tokens: before, q, committed, format } = calc;
  return withTokens(state, tokens, [...calc.undo, { tokens: before, q, error: null, committed, format }]);
}

/**
 * `ft` or `in` as the only key of an input, else null.
 * @param {readonly Token[]} tokens
 * @returns {'ft' | 'in' | null}
 */
function lengthKey(tokens) {
  const keys = tokens.filter((t) => t.t !== 'space');
  const key = keys[0];
  return keys.length === 1 && key.t === 'unit' && (key.u === 'ft' || key.u === 'in') ? key.u : null;
}

/**
 * ft or in right after `=`: a dimensionless result becomes that many feet or inches, as a new
 * committed value the next operator continues from. The history entry is not touched, and backspace
 * restores the dimensionless result. A result that already has a dimension is left alone.
 * @param {State} state a committed state with a result
 * @param {'ft' | 'in'} unit
 * @returns {State}
 */
function applyUnit(state, unit) {
  const { calc, settings } = state;
  const result = /** @type {Quantity} */ (calc.q);
  if (result.dim !== 0) return state;
  const q = { value: unit === 'ft' ? result.value * 12 : result.value, dim: 1 };
  const format = formatOf(state);
  const v = /** @type {const} */ ({ kind: 'quantity', q, format });
  const label = formatQuantity(q, format, settings.precision).text;
  const { tokens, committed } = calc;
  const before = { tokens, q: result, error: null, committed, format: calc.format };
  return { ...state, calc: { tokens: [{ t: 'value', v, label }], q, error: null, committed: true, format: calc.format, undo: [...calc.undo, before] } };
}

/**
 * Backspace: undoes the last edit, or with nothing to undo removes the last token.
 * @param {State} state
 * @returns {State}
 */
function backspace(state) {
  const { calc } = state;
  const last = calc.undo.at(-1);
  if (last) return { ...state, calc: { ...last, undo: calc.undo.slice(0, -1) } };
  return calc.tokens.length === 0 ? state : withTokens(state, calc.tokens.slice(0, -1), []);
}

/**
 * @param {State} state
 * @param {readonly Token[]} add
 * @param {boolean} continues
 * @returns {State}
 */
function enter(state, add, continues) {
  return edit(state, append(base(state, continues), add));
}

/**
 * @param {State} state
 * @param {StoredValue} v
 * @param {string} label
 * @returns {State}
 */
function enterValue(state, v, label) {
  return enter(state, [{ t: 'value', v, label }], false);
}

/**
 * @param {State} state
 * @param {Extract<Action, { type: 'calc/evaluate' }>} action
 * @returns {State}
 */
function evaluate(state, action) {
  const { calc, settings } = state;
  if (calc.committed || calc.tokens.length === 0) return state;
  const open = calc.tokens.reduce((n, t) => n + (t.t === 'lparen' ? 1 : t.t === 'rparen' ? -1 : 0), 0);
  /** @type {Token[]} */
  const tokens = [...calc.tokens];
  for (let i = 0; i < open; i++) tokens.push({ t: 'rparen' });
  const r = evaluateTokens(tokens);
  if (!r.ok) return { ...state, calc: { ...calc, error: r.error } };
  const format = formatOf(state);
  const entry = {
    id: action.id,
    expression: tokensToText(tokens),
    result: r.value,
    format,
    resultText: formatQuantity(r.value, format, settings.precision).text,
    timestamp: action.timestamp,
  };
  const done = { tokens, q: r.value, error: null, committed: true, format, undo: [] };
  return { ...state, history: [entry, ...state.history], calc: done };
}

/**
 * Wraps the current operand in a function: `3 + 16` becomes `3 + √(16)`; with no operand, opens `√(`.
 * @param {State} state
 * @param {'sqrt' | 'recip'} f
 * @returns {State}
 */
function wrap(state, f) {
  const tokens = base(state, true);
  const i = operandStart(tokens);
  /** @type {Token[]} */
  const open = [{ t: 'func', f }, { t: 'lparen' }];
  /** @type {Token[]} */
  const out = i === tokens.length ? [...tokens, ...open] : [...tokens.slice(0, i), ...open, ...tokens.slice(i), { t: 'rparen' }];
  return edit(state, out);
}

/**
 * Toggles a unary minus in front of the current operand (or starts one when there is no operand).
 * @param {State} state
 * @returns {State}
 */
function toggleNeg(state) {
  const tokens = base(state, true);
  const i = operandStart(tokens);
  /** @type {Token[]} */
  const out =
    tokens[i]?.t === 'neg' ? [...tokens.slice(0, i), ...tokens.slice(i + 1)] : [...tokens.slice(0, i), { t: 'neg' }, ...tokens.slice(i)];
  return edit(state, out);
}

/**
 * @template {{ id: string }} T
 * @param {readonly T[]} list
 * @param {string} id
 * @param {(item: T) => T} change
 * @returns {readonly T[]}
 */
function updateItem(list, id, change) {
  return list.some((item) => item.id === id) ? list.map((item) => (item.id === id ? change(item) : item)) : list;
}

/**
 * @param {State} state
 * @param {readonly import('./actions.js').Register[]} registers
 * @returns {State}
 */
const withRegisters = (state, registers) => (registers === state.registers ? state : { ...state, registers });

/**
 * @param {State} state
 * @param {Action} action
 * @returns {State}
 */
export function reduce(state, action) {
  switch (action.type) {
    case 'calc/input': {
      const unit = state.calc.committed && state.calc.q ? lengthKey(action.tokens) : null;
      if (unit) return applyUnit(state, unit);
      const first = action.tokens.find((t) => t.t !== 'space');
      return enter(state, action.tokens, first?.t === 'op' || first?.t === 'post' || first?.t === 'frac');
    }
    case 'calc/func':
      return wrap(state, action.f);
    case 'calc/neg':
      return toggleNeg(state);
    case 'calc/backspace':
      return backspace(state);
    case 'calc/clear':
      return { ...state, calc: EMPTY_CALC };
    case 'calc/evaluate':
      return evaluate(state, action);
    case 'calc/cycleFormat': {
      const { q } = state.calc;
      if (!q) return state;
      const next = action.key ? nextKeyFormat : nextFormat;
      return { ...state, calc: { ...state.calc, format: next(q.dim, formatOf(state)) } };
    }
    case 'calc/store':
      return store(state, action.id);
    case 'calc/recallLast': {
      const r = lastRegister(state);
      return r ? reduce(state, { type: 'calc/insertRegister', id: r.id }) : state;
    }
    case 'calc/insertHistory': {
      const e = state.history.find((h) => h.id === action.id);
      return e ? enterValue(state, { kind: 'quantity', q: e.result, format: e.format }, e.resultText) : state;
    }
    case 'calc/insertRegister': {
      const r = state.registers.find((x) => x.id === action.id);
      return r ? enterValue(state, r.value, r.label || valueText(r.value, state.settings)) : state;
    }
    case 'calc/insertValue':
      return enterValue(state, action.value, valueText(action.value, state.settings));
    case 'history/delete':
      return state.history.some((h) => h.id === action.id) ? { ...state, history: state.history.filter((h) => h.id !== action.id) } : state;
    case 'history/clear':
      return state.history.length === 0 ? state : { ...state, history: [] };
    case 'registers/add':
      return { ...state, registers: [...state.registers, { id: action.id, label: action.label, value: action.value }] };
    case 'registers/overwrite':
      return withRegisters(state, updateItem(state.registers, action.id, (r) => ({ ...r, value: action.value })));
    case 'registers/rename':
      return withRegisters(state, updateItem(state.registers, action.id, (r) => ({ ...r, label: action.label })));
    case 'registers/move': {
      const i = state.registers.findIndex((r) => r.id === action.id);
      const j = i + action.delta;
      if (i < 0 || j < 0 || j >= state.registers.length) return state;
      const next = [...state.registers];
      [next[i], next[j]] = [next[j], next[i]];
      return { ...state, registers: next };
    }
    case 'registers/moveTo': {
      const from = state.registers.findIndex((r) => r.id === action.id);
      if (from < 0 || !Number.isInteger(action.index)) return state;
      const to = Math.min(Math.max(action.index, 0), state.registers.length - 1);
      if (to === from) return state;
      const next = [...state.registers];
      next.splice(to, 0, ...next.splice(from, 1));
      return { ...state, registers: next };
    }
    case 'registers/clear':
      return state.registers.length === 0 ? state : { ...state, registers: [] };
    case 'registers/delete':
      return state.registers.some((r) => r.id === action.id) ? { ...state, registers: state.registers.filter((r) => r.id !== action.id) } : state;
    case 'settings/update': {
      const patch = /** @type {Record<string, unknown>} */ (action.patch);
      const now = /** @type {Record<string, unknown>} */ (state.settings);
      if (Object.keys(patch).every((k) => now[k] === patch[k])) return state;
      return { ...state, settings: { ...state.settings, ...action.patch } };
    }
    case 'settings/setConvertCategory':
      return !CATEGORIES.includes(action.category) || state.settings.convertCategory === action.category
        ? state
        : { ...state, settings: { ...state.settings, convertCategory: action.category } };
    case 'data/import':
      return { ...action.data, calc: EMPTY_CALC };
  }
}
