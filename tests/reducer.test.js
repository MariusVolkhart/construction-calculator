// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reduce, initialState, valueText, DEFAULT_SETTINGS, ribbonEntries, lastRegister, displayQuantity } from '../js/state/reducer.js';
import { textToTokens, tokensToText } from '../js/core/tokens.js';
import { formatQuantity } from '../js/core/format.js';
import { must, value } from './helpers.js';

/** @typedef {import('../js/state/reducer.js').State} State */
/** @typedef {import('../js/state/actions.js').Action} Action */
/** @typedef {import('../js/core/types.js').StoredValue} StoredValue */

/**
 * @param {State} state
 * @param {...Action} actions
 * @returns {State}
 */
function send(state, ...actions) {
  return actions.reduce(reduce, state);
}

/**
 * @param {State} state
 * @param {string} text keyboard-style text, entered as one input action
 * @returns {State}
 */
function type(state, text) {
  return reduce(state, { type: 'calc/input', tokens: value(textToTokens(text)) });
}

/** @type {Action} */
const EQ = { type: 'calc/evaluate', id: 'h1', timestamp: 1000 };

/** @param {number} v @param {number} dim @returns {StoredValue} */
const quantity = (v, dim) => ({ kind: 'quantity', q: { value: v, dim }, format: 'ftInFrac' });

const fresh = () => initialState();

describe('evaluate and history', () => {
  it('appends a history entry with expression, result, format, timestamp', () => {
    const s = send(type(fresh(), `12' 7 3/8" + 3/8"`), EQ);
    assert.equal(s.history.length, 1);
    const e = s.history[0];
    assert.equal(e.id, 'h1');
    assert.equal(e.expression, `12' 7 3/8" + 3/8"`);
    assert.deepEqual(e.result, { value: 151.75, dim: 1 });
    assert.equal(e.format, 'ftInFrac');
    assert.equal(e.resultText, `12' 7 3/4"`);
    assert.equal(e.timestamp, 1000);
    assert.equal(s.calc.committed, true);
    assert.deepEqual(s.calc.q, e.result);
  });

  it("10' × 8' is an area; the history entry keeps its dimension", () => {
    const s = send(type(fresh(), `10' * 8'`), EQ);
    assert.deepEqual(s.history[0].result, { value: 11520, dim: 2 });
    assert.equal(s.history[0].resultText, '80 ft²');
  });

  it('newest entry comes first', () => {
    const t = send(
      type(fresh(), '1 + 1'),
      EQ,
      { type: 'calc/clear' },
      { type: 'calc/input', tokens: value(textToTokens('3 + 3')) },
      { type: 'calc/evaluate', id: 'h2', timestamp: 2000 },
    );
    assert.deepEqual(
      t.history.map((e) => e.id),
      ['h2', 'h1'],
    );
  });

  it("5' + 3'×2' is a dimension error, adds no history, and clears on the next key", () => {
    const s = send(type(fresh(), `5' + 3' * 2'`), EQ);
    assert.equal(s.history.length, 0);
    assert.match(must(s.calc.error), /length and area/i);
    const t = type(s, '1');
    assert.equal(t.calc.error, null);
  });

  it('= on an empty or already evaluated expression changes nothing', () => {
    const s0 = fresh();
    assert.equal(reduce(s0, EQ), s0);
    const s1 = send(type(s0, '1 + 1'), EQ);
    assert.equal(reduce(s1, { type: 'calc/evaluate', id: 'h2', timestamp: 2 }), s1);
  });

  it('missing parentheses are closed in the stored expression', () => {
    const s = send(type(fresh(), '2 * (3 + 4'), EQ);
    assert.equal(s.history[0].expression, '2 × (3 + 4)');
    assert.equal(s.history[0].result.value, 14);
  });

  it('typing after = starts over; an operator continues from the result', () => {
    const done = send(type(fresh(), `2' + 2'`), EQ);
    const fresh1 = type(done, '7');
    assert.equal(tokensToText(fresh1.calc.tokens), '7');
    assert.equal(fresh1.calc.committed, false);
    const cont = type(done, ' + 1\'');
    assert.equal(tokensToText(cont.calc.tokens), `4' 0" + 1'`);
    assert.deepEqual(cont.calc.q, { value: 60, dim: 1 });
  });

  it('delete removes one entry, clear removes all', () => {
    let s = send(type(fresh(), '1 + 1'), EQ, { type: 'calc/clear' });
    s = send(type(s, '2 + 2'), { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    s = reduce(s, { type: 'history/delete', id: 'h1' });
    assert.deepEqual(
      s.history.map((e) => e.id),
      ['h2'],
    );
    assert.equal(reduce(s, { type: 'history/delete', id: 'nope' }), s);
    assert.deepEqual(reduce(s, { type: 'history/clear' }).history, []);
  });
});

describe('format cycle', () => {
  it('re-formats only: same quantity, tokens and history', () => {
    const done = send(type(fresh(), `12' 7 3/8"`), EQ);
    const cycled = reduce(done, { type: 'calc/cycleFormat' });
    assert.equal(cycled.calc.q, done.calc.q);
    assert.equal(cycled.calc.tokens, done.calc.tokens);
    assert.equal(cycled.history, done.history);
    assert.equal(cycled.calc.format, 'inFrac');
    const order = [];
    let s = done;
    for (let i = 0; i < 5; i++) {
      s = reduce(s, { type: 'calc/cycleFormat' });
      order.push(s.calc.format);
    }
    assert.deepEqual(order, ['inFrac', 'decFt', 'decIn', 'metric', 'ftInFrac']);
  });

  it('works on the live result before =, and does nothing without a result', () => {
    const live = type(fresh(), `5'`);
    assert.equal(reduce(live, { type: 'calc/cycleFormat' }).calc.format, 'inFrac');
    const empty = fresh();
    assert.equal(reduce(empty, { type: 'calc/cycleFormat' }), empty);
  });

  it('a result cycled before = is recorded in the format shown', () => {
    const s = send(type(fresh(), `5'`), { type: 'calc/cycleFormat' }, EQ);
    assert.equal(s.history[0].format, 'inFrac');
    assert.equal(s.history[0].resultText, '60"');
  });
});

describe('entry', () => {
  it('space after a foot mark is ignored', () => {
    const s = type(fresh(), `12' 7`);
    assert.equal(s.calc.tokens.some((t) => t.t === 'space'), false);
    assert.deepEqual(s.calc.q, { value: 151, dim: 1 });
  });

  it('√ wraps the current operand, or opens √( when there is none', () => {
    const wrapped = reduce(type(fresh(), '3 + 16'), { type: 'calc/func', f: 'sqrt' });
    assert.equal(tokensToText(wrapped.calc.tokens), '3 + √(16)');
    assert.deepEqual(wrapped.calc.q, { value: 7, dim: 0 });
    const open = reduce(type(fresh(), '3 + '), { type: 'calc/func', f: 'sqrt' });
    assert.equal(tokensToText(open.calc.tokens), '3 + √(');
    const recip = reduce(type(fresh(), '4'), { type: 'calc/func', f: 'recip' });
    assert.equal(tokensToText(recip.calc.tokens), '1/x(4)');
    assert.equal(recip.calc.q?.value, 0.25);
  });

  it('√ wraps a whole ft-in operand and a parenthesised group', () => {
    const s = reduce(type(fresh(), `2' * 2' + 9' 9"`), { type: 'calc/func', f: 'sqrt' });
    assert.equal(tokensToText(s.calc.tokens), `2' × 2' + √(9' 9")`);
    const g = reduce(type(fresh(), '(1 + 3)'), { type: 'calc/func', f: 'sqrt' });
    assert.equal(tokensToText(g.calc.tokens), '√((1 + 3))');
  });

  it('± toggles a unary minus on the current operand', () => {
    const neg = reduce(type(fresh(), '2 + 5'), { type: 'calc/neg' });
    assert.equal(tokensToText(neg.calc.tokens), '2 + −5');
    assert.equal(neg.calc.q?.value, -3);
    const back = reduce(neg, { type: 'calc/neg' });
    assert.equal(tokensToText(back.calc.tokens), '2 + 5');
    const pending = reduce(type(fresh(), '2 × '), { type: 'calc/neg' });
    assert.equal(tokensToText(pending.calc.tokens), '2 × −');
  });

  it('backspace removes one whole token and un-commits a result', () => {
    const s = reduce(type(type(fresh(), `12'`), '7'), { type: 'calc/backspace' });
    assert.equal(tokensToText(s.calc.tokens), `12'`);
    const done = send(type(fresh(), '1 + 1'), EQ);
    const edited = reduce(done, { type: 'calc/backspace' });
    assert.equal(tokensToText(edited.calc.tokens), '1 +');
    assert.equal(edited.calc.committed, false);
    const empty = fresh();
    assert.equal(reduce(empty, { type: 'calc/backspace' }), empty);
  });

  it('clear resets the expression but keeps history', () => {
    const s = send(type(fresh(), '1 + 1'), EQ, { type: 'calc/clear' });
    assert.deepEqual(s.calc.tokens, []);
    assert.equal(s.calc.q, null);
    assert.equal(s.calc.committed, false);
    assert.equal(s.history.length, 1);
  });
});

const BACK = /** @type {Action} */ ({ type: 'calc/backspace' });
const SQRT = /** @type {Action} */ ({ type: 'calc/func', f: 'sqrt' });
const RECIP = /** @type {Action} */ ({ type: 'calc/func', f: 'recip' });
const NEG = /** @type {Action} */ ({ type: 'calc/neg' });
const CLEAR = /** @type {Action} */ ({ type: 'calc/clear' });

/** @param {string} d @returns {Action} */
const digit = (d) => ({ type: 'calc/input', tokens: [{ t: 'digit', d }] });

/** @param {State} s @returns {string} */
const shown = (s) => tokensToText(s.calc.tokens);

describe('backspace undoes the last edit', () => {
  it('1/x then backspace restores the prior expression (5 + 16)', () => {
    const before = type(fresh(), '5 + 16');
    const s = send(before, RECIP, BACK);
    assert.equal(shown(s), '5 + 16');
    assert.deepEqual(s.calc.tokens, before.calc.tokens);
    assert.deepEqual(s.calc.q, before.calc.q);
    assert.equal(s.calc.committed, false);
  });

  it('√ and ± are undone in one press each', () => {
    const base = type(fresh(), '3 + 16');
    assert.equal(shown(send(base, SQRT, BACK)), '3 + 16');
    assert.equal(shown(send(base, NEG, BACK)), '3 + 16');
    assert.equal(shown(send(base, NEG, NEG, BACK)), '3 + −16');
  });

  it('a multi-token input (a space and a fraction typed as one action) is undone in one press', () => {
    const base = type(fresh(), `3' 6`);
    const withFrac = type(base, ' 3/8');
    assert.equal(shown(withFrac), `3' 6 3/8`);
    assert.equal(shown(reduce(withFrac, BACK)), `3' 6`);
  });

  it('a digit is removed by backspace, one at a time', () => {
    const s = send(fresh(), digit('1'), digit('2'), digit('3'));
    assert.equal(shown(send(s, BACK)), '12');
    assert.equal(shown(send(s, BACK, BACK)), '1');
    const empty = send(s, BACK, BACK, BACK);
    assert.deepEqual(empty.calc.tokens, []);
    assert.equal(empty.calc.q, null);
  });

  it('inserting a history result, a register or a value is undone', () => {
    const done = send(type(fresh(), '2 + 2'), EQ, CLEAR, digit('9'));
    const withReg = send(done, { type: 'registers/add', id: 'r1', label: 'W', value: quantity(24, 1) });
    for (const action of /** @type {Action[]} */ ([
      { type: 'calc/insertHistory', id: 'h1' },
      { type: 'calc/insertRegister', id: 'r1' },
      { type: 'calc/insertValue', value: quantity(36, 1) },
    ])) {
      const inserted = send(withReg, { type: 'calc/input', tokens: [{ t: 'op', op: '+' }] }, action);
      assert.notEqual(shown(inserted), shown(withReg));
      assert.equal(shown(send(inserted, BACK)), '9 +');
      assert.equal(shown(send(inserted, BACK, BACK)), '9');
    }
  });

  it('inserting after = is undone back to the committed result, which token removal cannot do', () => {
    const done = send(type(fresh(), '2 + 2'), EQ);
    const inserted = send(done, { type: 'calc/insertHistory', id: 'h1' });
    assert.equal(inserted.calc.committed, false);
    const undone = reduce(inserted, BACK);
    assert.equal(undone.calc.committed, true);
    assert.equal(shown(undone), shown(done));
    assert.deepEqual(undone.calc.q, done.calc.q);
  });

  it('an edit that leaves the token list unchanged adds no undo step', () => {
    const base = type(fresh(), '5 +');
    const spaced = reduce(base, { type: 'calc/input', tokens: [{ t: 'space' }] });
    assert.equal(spaced.calc.undo.length, base.calc.undo.length);
    assert.equal(shown(send(base, digit('7'), BACK)), '5 +');
  });

  it('after = the first press is undone back to the committed result, and = adds no history entry', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    const continued = send(done, { type: 'calc/input', tokens: [{ t: 'op', op: '+' }] });
    assert.equal(continued.calc.committed, false);
    const undone = reduce(continued, BACK);
    assert.equal(undone.calc.committed, true);
    assert.deepEqual(undone.calc.q, done.calc.q);
    assert.deepEqual(undone.calc.tokens, done.calc.tokens);
    assert.equal(undone.calc.format, done.calc.format);
    const again = reduce(undone, { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    assert.equal(again.history.length, 1);
    assert.equal(again, undone);
  });

  it('after = a digit that started a new expression is undone back to the committed result', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    const undone = send(done, digit('7'), BACK);
    assert.equal(undone.calc.committed, true);
    assert.equal(undone.calc.q?.value, 2);
  });

  it('after = and a ⌫ that undid the first press, the next ⌫ falls back to token removal', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    const s = send(done, digit('7'), BACK, BACK);
    assert.equal(shown(s), '1 +');
    assert.equal(s.calc.committed, false);
  });

  it('a successful = resets the undo history', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    assert.deepEqual(done.calc.undo, []);
  });

  it('clear resets the undo history', () => {
    const s = send(type(fresh(), '1 + 1'), CLEAR);
    assert.deepEqual(s.calc.undo, []);
    assert.equal(reduce(s, BACK), s);
  });

  it('a failed = keeps the undo history: 0 1/x = ⌫ gives 0', () => {
    const failed = send(fresh(), digit('0'), RECIP, EQ);
    assert.match(must(failed.calc.error), /divide by zero/i);
    assert.equal(failed.history.length, 0);
    const s = reduce(failed, BACK);
    assert.equal(shown(s), '0');
    assert.equal(s.calc.error, null);
    assert.equal(shown(reduce(s, BACK)), '');
  });

  it('with no undo history backspace removes one token, as before', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    assert.equal(done.calc.undo.length, 0);
    const s = reduce(done, BACK);
    assert.equal(shown(s), '1 +');
    assert.equal(s.calc.committed, false);
    assert.equal(s.calc.undo.length, 0);
  });

  it('the undo history is not part of what is persisted: it lives only in calc', () => {
    const s = send(fresh(), digit('1'), digit('2'));
    assert.equal(s.calc.undo.length, 2);
    assert.deepEqual(Object.keys(s).sort(), ['calc', 'history', 'registers', 'settings']);
  });

  it('format cycling does not add an undo step', () => {
    const s = send(type(fresh(), `5'`), { type: 'calc/cycleFormat' });
    assert.equal(s.calc.undo.length, 1);
  });
});

describe('inserting values', () => {
  it('a history result is inserted as a full-precision value token', () => {
    const done = send(type(fresh(), `7' 3/8" * 1`), EQ);
    const s = send(done, { type: 'calc/clear' }, { type: 'calc/insertHistory', id: 'h1' });
    const tok = s.calc.tokens[0];
    assert.equal(tok.t, 'value');
    assert.deepEqual(s.calc.q, { value: 84.375, dim: 1 });
    const sum = type(s, ` + 1'`);
    assert.deepEqual(sum.calc.q, { value: 96.375, dim: 1 });
  });

  it('inserting a history result after = replaces the shown result', () => {
    const s = send(type(fresh(), '2 + 2'), EQ, { type: 'calc/insertHistory', id: 'h1' });
    assert.equal(s.calc.committed, false);
    assert.equal(s.calc.tokens.length, 1);
  });

  it('an unknown id changes nothing', () => {
    const s = fresh();
    assert.equal(reduce(s, { type: 'calc/insertHistory', id: 'x' }), s);
    assert.equal(reduce(s, { type: 'calc/insertRegister', id: 'x' }), s);
  });
});

describe('registers', () => {
  /** @param {string} id @param {string} label @param {StoredValue} v @returns {Action} */
  const add = (id, label, v) => ({ type: 'registers/add', id, label, value: v });
  const three = () =>
    send(fresh(), add('r1', 'Wall', quantity(120, 1)), add('r2', '', quantity(48, 1)), add('r3', 'Stud', quantity(16, 1)));

  it('store-new appends a register with value, dimension and format', () => {
    const s = three();
    assert.deepEqual(
      s.registers.map((r) => r.id),
      ['r1', 'r2', 'r3'],
    );
    assert.deepEqual(s.registers[0], { id: 'r1', label: 'Wall', value: quantity(120, 1) });
  });

  it('overwrite replaces the value and keeps id, label and position', () => {
    const s = reduce(three(), { type: 'registers/overwrite', id: 'r1', value: quantity(144, 2) });
    assert.deepEqual(s.registers[0], { id: 'r1', label: 'Wall', value: quantity(144, 2) });
    assert.equal(s.registers.length, 3);
  });

  it('rename sets or clears the label', () => {
    let s = reduce(three(), { type: 'registers/rename', id: 'r2', label: 'Header' });
    assert.equal(s.registers[1].label, 'Header');
    s = reduce(s, { type: 'registers/rename', id: 'r2', label: '' });
    assert.equal(s.registers[1].label, '');
  });

  it('reorder moves up or down and stops at the ends', () => {
    const s = three();
    const down = reduce(s, { type: 'registers/move', id: 'r1', delta: 1 });
    assert.deepEqual(
      down.registers.map((r) => r.id),
      ['r2', 'r1', 'r3'],
    );
    const up = reduce(down, { type: 'registers/move', id: 'r3', delta: -1 });
    assert.deepEqual(
      up.registers.map((r) => r.id),
      ['r2', 'r3', 'r1'],
    );
    assert.equal(reduce(s, { type: 'registers/move', id: 'r1', delta: -1 }), s);
    assert.equal(reduce(s, { type: 'registers/move', id: 'r3', delta: 1 }), s);
  });

  it('delete removes only that register', () => {
    const s = reduce(three(), { type: 'registers/delete', id: 'r2' });
    assert.deepEqual(
      s.registers.map((r) => r.id),
      ['r1', 'r3'],
    );
  });

  it('inserted as an operand a register keeps its dimension', () => {
    const base = send(fresh(), add('r1', 'Wall', quantity(120, 1)), add('r2', '', quantity(96, 1)));
    const area = send(
      base,
      { type: 'calc/insertRegister', id: 'r1' },
      { type: 'calc/input', tokens: [{ t: 'op', op: '*' }] },
      { type: 'calc/insertRegister', id: 'r2' },
      EQ,
    );
    assert.deepEqual(area.history[0].result, { value: 11520, dim: 2 });
    assert.equal(area.history[0].expression, `Wall × 8' 0"`);
    const sum = send(
      base,
      { type: 'calc/insertRegister', id: 'r1' },
      { type: 'calc/input', tokens: [{ t: 'op', op: '+' }] },
      { type: 'calc/insertRegister', id: 'r2' },
    );
    assert.deepEqual(sum.calc.q, { value: 216, dim: 1 });
  });

  it('a length register plus a bare number reads the number as inches', () => {
    const s = send(
      fresh(),
      add('r1', '', quantity(120, 1)),
      { type: 'calc/insertRegister', id: 'r1' },
      { type: 'calc/input', tokens: value(textToTokens('+ 5')) },
      EQ,
    );
    assert.equal(s.calc.error, null);
    assert.deepEqual(s.calc.q, { value: 125, dim: 1 });
  });

  it('an angle register enters as dimensionless decimal degrees', () => {
    const s = send(
      fresh(),
      add('a1', 'Pitch', { kind: 'angle', rad: Math.PI / 4, format: 'deg' }),
      { type: 'calc/insertRegister', id: 'a1' },
    );
    assert.equal(s.calc.q?.dim, 0);
    assert.ok(Math.abs(must(s.calc.q).value - 45) < 1e-9);
  });
});

describe('inserting a computed value', () => {
  it('a dimensioned quantity keeps its dimension and shows its formatted text', () => {
    const s = reduce(fresh(), { type: 'calc/insertValue', value: quantity(17280, 2) });
    assert.deepEqual(s.calc.q, { value: 17280, dim: 2 });
    const tok = must(s.calc.tokens[0]);
    assert.equal(tok.t, 'value');
    assert.equal(tokensToText(s.calc.tokens), '120 ft²');
  });

  it('an angle enters as dimensionless decimal degrees and keeps the angle format as its label', () => {
    const s = reduce(fresh(), {
      type: 'calc/insertValue',
      value: { kind: 'angle', rad: Math.PI / 4, format: 'dms' },
    });
    assert.equal(s.calc.q?.dim, 0);
    assert.ok(Math.abs(must(s.calc.q).value - 45) < 1e-9);
    assert.equal(tokensToText(s.calc.tokens), '45° 0′ 0″');
  });

  it('continues an expression in progress', () => {
    const typed = type(fresh(), `1' + `);
    const s = reduce(typed, { type: 'calc/insertValue', value: quantity(24, 1) });
    assert.deepEqual(must(s.calc.q), { value: 36, dim: 1 });
  });

  it('after = it starts a new expression instead of appending to the result', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    const s = reduce(done, { type: 'calc/insertValue', value: quantity(24, 1) });
    assert.deepEqual(s.calc.tokens.length, 1);
    assert.equal(s.calc.committed, false);
  });
});

describe('settings', () => {
  it('start at the plan defaults', () => {
    assert.deepEqual(fresh().settings, {
      precision: 16,
      defaultFormat: 'ftInFrac',
      angleFormat: 'deg',
      convertCategory: 'length',
    });
    assert.deepEqual(fresh().settings, DEFAULT_SETTINGS);
  });

  it('update changes only the given fields', () => {
    const s = reduce(fresh(), { type: 'settings/update', patch: { precision: 32 } });
    assert.equal(s.settings.precision, 32);
    assert.equal(s.settings.defaultFormat, 'ftInFrac');
    const t = reduce(s, {
      type: 'settings/update',
      patch: { defaultFormat: 'decIn', angleFormat: 'pitch' },
    });
    assert.deepEqual(t.settings, {
      precision: 32,
      defaultFormat: 'decIn',
      angleFormat: 'pitch',
      convertCategory: 'length',
    });
  });

  it('the converter category is set by its own action, ignores unknown names, and keeps the rest', () => {
    const s = reduce(fresh(), { type: 'settings/setConvertCategory', category: 'torque' });
    assert.equal(s.settings.convertCategory, 'torque');
    assert.equal(s.settings.precision, 16);
    assert.equal(reduce(s, { type: 'settings/setConvertCategory', category: 'torque' }), s);
    assert.equal(reduce(s, { type: 'settings/setConvertCategory', category: /** @type {any} */ ('bogus') }), s);
    assert.equal(reduce(s, { type: 'settings/update', patch: { precision: 8 } }).settings.convertCategory, 'torque');
  });

  it('precision and default format apply to the next result', () => {
    let s = reduce(fresh(), { type: 'settings/update', patch: { precision: 2, defaultFormat: 'decIn' } });
    s = send(type(s, '7 3/8"'), EQ);
    assert.equal(s.history[0].format, 'decIn');
    assert.equal(s.history[0].resultText, '7.375 in');
    assert.equal(reduce(s, { type: 'settings/update', patch: {} }), s);
  });
});

describe('import', () => {
  it('replaces settings, history and registers', () => {
    const before = send(type(fresh(), '1 + 1'), EQ, {
      type: 'registers/add',
      id: 'r1',
      label: 'old',
      value: quantity(1, 1),
    });
    const entry = must(before.history[0]);
    const s = reduce(before, {
      type: 'data/import',
      data: {
        settings: { ...DEFAULT_SETTINGS, precision: 64 },
        history: [{ ...entry, id: 'imp' }],
        registers: [{ id: 'r9', label: 'new', value: quantity(5, 1) }],
      },
    });
    assert.equal(s.settings.precision, 64);
    assert.deepEqual(
      s.history.map((e) => e.id),
      ['imp'],
    );
    assert.deepEqual(
      s.registers.map((r) => r.id),
      ['r9'],
    );
    assert.deepEqual(s.calc.tokens, []);
  });
});

describe('a⇄b format cycle', () => {
  const KEY = /** @type {const} */ ({ type: 'calc/cycleFormat', key: true });

  /** @param {State} s @param {number} n */
  const presses = (s, n) => {
    const seen = [];
    let cur = s;
    for (let i = 0; i < n; i++) {
      cur = reduce(cur, KEY);
      seen.push(cur.calc.format);
    }
    return seen;
  };

  it("a length goes ft-in-fraction, inch-fraction, decimal feet and back; tapping the result still visits all five", () => {
    const done = send(type(fresh(), `12' 7 3/8"`), EQ);
    assert.deepEqual(presses(done, 4), ['inFrac', 'decFt', 'ftInFrac', 'inFrac']);
    const tapped = [];
    let s = done;
    for (let i = 0; i < 5; i++) {
      s = reduce(s, { type: 'calc/cycleFormat' });
      tapped.push(s.calc.format);
    }
    assert.deepEqual(tapped, ['inFrac', 'decFt', 'decIn', 'metric', 'ftInFrac']);
  });

  it('from decIn or metric the key goes to ft-in-fraction', () => {
    const s = send(type(fresh(), `5'`), { type: 'calc/cycleFormat' }, { type: 'calc/cycleFormat' }, { type: 'calc/cycleFormat' });
    assert.equal(s.calc.format, 'decIn');
    assert.equal(reduce(s, KEY).calc.format, 'ftInFrac');
  });

  it('a scalar toggles fraction and decimal, and the shown text follows', () => {
    const done = send(type(fresh(), '0.25'), EQ);
    assert.equal(done.history[0].resultText, '1/4');
    assert.deepEqual(presses(done, 3), ['decFt', 'ftInFrac', 'decFt']);
    const s = send(done, KEY);
    assert.equal(valueText({ kind: 'quantity', q: must(s.calc.q), format: must(s.calc.format) }, s.settings), '0.25');
  });

  it('an area goes ft² to in² and back', () => {
    const done = send(type(fresh(), `10' × 8'`), EQ);
    assert.deepEqual(presses(done, 3), ['inFrac', 'ftInFrac', 'inFrac']);
  });

  it('re-formats only, works before =, and does nothing without a result', () => {
    const live = type(fresh(), `5'`);
    const cycled = reduce(live, KEY);
    assert.equal(cycled.calc.q, live.calc.q);
    assert.equal(cycled.calc.tokens, live.calc.tokens);
    assert.equal(cycled.calc.format, 'inFrac');
    assert.equal(cycled.calc.undo, live.calc.undo);
    const empty = fresh();
    assert.equal(reduce(empty, KEY), empty);
  });
});

describe('ribbonEntries: the calculations shown above the current entry', () => {
  it('is empty before any calculation', () => {
    assert.deepEqual(ribbonEntries(fresh()), []);
  });

  it('leaves out the calculation just evaluated, so it never shows twice', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    assert.deepEqual(ribbonEntries(done), []);
  });

  it('lists history oldest first, the newest last', () => {
    let s = send(type(fresh(), '1 + 1'), EQ);
    s = send(type(s, '7'), { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    s = type(send(s, { type: 'calc/clear' }), '9');
    assert.deepEqual(
      ribbonEntries(s).map((e) => e.id),
      ['h1', 'h2'],
    );
    assert.equal(ribbonEntries(s).at(-1)?.expression, '7');
  });

  it('holds back only the newest entry while the result on the display is that calculation', () => {
    let s = send(type(fresh(), '1 + 1'), EQ);
    s = send(type(s, '7'), { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    assert.equal(s.calc.committed, true);
    assert.deepEqual(
      ribbonEntries(s).map((e) => e.id),
      ['h1'],
    );
    s = send(s, { type: 'calc/clear' });
    assert.deepEqual(
      ribbonEntries(s).map((e) => e.id),
      ['h1', 'h2'],
    );
  });

  it('after an operator continues from the result, shows the entry again until the next =', () => {
    const done = send(type(fresh(), '1 + 1'), EQ);
    const cont = type(done, ' + 1');
    assert.equal(cont.calc.committed, false);
    assert.deepEqual(
      ribbonEntries(cont).map((e) => e.id),
      ['h1'],
    );
  });

  it('does not reorder or change the stored history, which stays newest first', () => {
    let s = send(type(fresh(), '1 + 1'), EQ);
    s = send(type(s, '7'), { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    const before = s.history.map((e) => e.id);
    ribbonEntries(s);
    assert.deepEqual(s.history.map((e) => e.id), before);
    assert.deepEqual(before, ['h2', 'h1']);
  });
});

describe('STO, RCL and clearing registers', () => {
  const STO = /** @type {const} */ ({ type: 'calc/store', id: 'r1' });
  const RCL = /** @type {const} */ ({ type: 'calc/recallLast' });

  it("stores the committed result as a new register in the format shown", () => {
    const done = send(type(fresh(), `3' + 6"`), { type: 'calc/cycleFormat' }, EQ);
    const s = reduce(done, STO);
    assert.deepEqual(s.registers, [{ id: 'r1', label: '', value: { kind: 'quantity', q: { value: 42, dim: 1 }, format: 'inFrac' } }]);
    assert.equal(s.calc, done.calc);
  });

  it('stores the evaluated current expression when no result is committed yet', () => {
    const s = reduce(type(fresh(), `3' + 6"`), STO);
    assert.deepEqual(must(s.registers[0]).value, { kind: 'quantity', q: { value: 42, dim: 1 }, format: 'ftInFrac' });
    assert.equal(s.calc.error, null);
    assert.equal(s.history.length, 0);
  });

  it('appends: each STO adds one register at the end', () => {
    let s = reduce(type(fresh(), '1 + 1'), STO);
    s = reduce(type(reduce(s, { type: 'calc/clear' }), '5'), { type: 'calc/store', id: 'r2' });
    assert.deepEqual(
      s.registers.map((r) => r.id),
      ['r1', 'r2'],
    );
  });

  it('with no value it sets calc.error and stores nothing', () => {
    const empty = reduce(fresh(), STO);
    assert.equal(empty.registers.length, 0);
    assert.equal(empty.calc.error, 'Nothing to store');
    const incomplete = reduce(type(fresh(), '5 +'), STO);
    assert.equal(incomplete.registers.length, 0);
    assert.notEqual(incomplete.calc.error, null);
    assert.equal(tokensToText(incomplete.calc.tokens), '5 +');
  });

  it('the STO error clears on the next key', () => {
    const s = type(reduce(fresh(), STO), '4');
    assert.equal(s.calc.error, null);
  });

  it('RCL inserts the last register in the list as a value', () => {
    let s = send(fresh(), { type: 'registers/add', id: 'a', label: '', value: quantity(36, 1) }, { type: 'registers/add', id: 'b', label: 'wall', value: quantity(60, 1) });
    assert.equal(lastRegister(s)?.id, 'b');
    s = reduce(s, RCL);
    assert.deepEqual(s.calc.q, { value: 60, dim: 1 });
    assert.equal(tokensToText(s.calc.tokens), 'wall');
  });

  it('RCL follows list order after a reorder', () => {
    let s = send(fresh(), { type: 'registers/add', id: 'a', label: '', value: quantity(36, 1) }, { type: 'registers/add', id: 'b', label: '', value: quantity(60, 1) });
    s = reduce(s, { type: 'registers/move', id: 'b', delta: -1 });
    assert.equal(lastRegister(s)?.id, 'a');
    assert.deepEqual(reduce(s, RCL).calc.q, { value: 36, dim: 1 });
  });

  it('RCL continues an expression in progress and is undone in one step', () => {
    const s = send(type(fresh(), '1 + '), { type: 'registers/add', id: 'a', label: '', value: quantity(36, 1) });
    const r = reduce(s, RCL);
    assert.equal(r.calc.tokens.length, s.calc.tokens.length + 1);
    assert.equal(tokensToText(reduce(r, { type: 'calc/backspace' }).calc.tokens), tokensToText(s.calc.tokens));
  });

  it('RCL with no registers changes nothing', () => {
    const s = fresh();
    assert.equal(lastRegister(s), undefined);
    assert.equal(reduce(s, RCL), s);
  });

  it('clear-all removes every register, keeps history and the calculator, and is a no-op when empty', () => {
    let s = send(type(fresh(), '2 + 2'), EQ, { type: 'registers/add', id: 'a', label: '', value: quantity(36, 1) }, { type: 'registers/add', id: 'b', label: '', value: quantity(60, 1) });
    const cleared = reduce(s, { type: 'registers/clear' });
    assert.deepEqual(cleared.registers, []);
    assert.equal(cleared.history, s.history);
    assert.equal(cleared.calc, s.calc);
    assert.equal(reduce(cleared, { type: 'registers/clear' }), cleared);
  });
});

describe('ft and in after = on a dimensionless result', () => {
  const FT = /** @type {Action} */ ({ type: 'calc/input', tokens: [{ t: 'unit', u: 'ft' }] });
  const IN = /** @type {Action} */ ({ type: 'calc/input', tokens: [{ t: 'unit', u: 'in' }] });
  const PLUS = /** @type {Action} */ ({ type: 'calc/input', tokens: [{ t: 'op', op: '+' }] });
  const eight = () => send(type(fresh(), '5 + 3'), EQ);

  it('5 + 3 = then ft is 8 feet: 96 in, a length, still committed', () => {
    const s = reduce(eight(), FT);
    assert.deepEqual(s.calc.q, { value: 96, dim: 1 });
    assert.equal(s.calc.committed, true);
    assert.equal(s.calc.error, null);
    assert.equal(formatQuantity(must(s.calc.q), s.calc.format ?? s.settings.defaultFormat, s.settings.precision).text, `8' 0"`);
    assert.equal(shown(s), `8' 0"`);
  });

  it('5 + 3 = then in is 8 inches', () => {
    const s = reduce(eight(), IN);
    assert.deepEqual(s.calc.q, { value: 8, dim: 1 });
    assert.equal(s.calc.committed, true);
  });

  it("the hardware ' and \" keys, which dispatch the same input, match", () => {
    assert.deepEqual(type(eight(), "'").calc.q, { value: 96, dim: 1 });
    assert.deepEqual(type(eight(), '"').calc.q, { value: 8, dim: 1 });
  });

  it('adds no history entry and leaves the recorded one alone', () => {
    const done = eight();
    const s = reduce(done, FT);
    assert.equal(s.history, done.history);
    assert.equal(s.history[0].resultText, '8');
    assert.deepEqual(s.history[0].result, { value: 8, dim: 0 });
  });

  it('the next operator continues from the new value', () => {
    const s = send(eight(), FT, PLUS, digit('4'), { type: 'calc/input', tokens: [{ t: 'unit', u: 'ft' }] });
    assert.deepEqual(s.calc.q, { value: 144, dim: 1 });
    assert.equal(s.calc.committed, false);
  });

  it('a result that is committed again after ft evaluates like a new value', () => {
    const s = send(eight(), FT, { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    assert.equal(s.history.length, 1);
    assert.deepEqual(s.calc.q, { value: 96, dim: 1 });
  });

  it('backspace restores the dimensionless result, as after any first press', () => {
    const done = eight();
    const undone = send(done, FT, BACK);
    assert.equal(undone.calc.committed, true);
    assert.deepEqual(undone.calc.q, { value: 8, dim: 0 });
    assert.deepEqual(undone.calc.tokens, done.calc.tokens);
    assert.equal(undone.calc.format, done.calc.format);
  });

  it('ft then in does nothing the second time: the result is a length now', () => {
    const once = reduce(eight(), FT);
    assert.equal(reduce(once, IN), once);
  });

  it('after a length result, ft and in return the same state object', () => {
    const done = send(type(fresh(), `3' + 4'`), EQ);
    assert.equal(reduce(done, FT), done);
    assert.equal(reduce(done, IN), done);
  });

  it('after an area result, ft and in return the same state object', () => {
    const area = send(type(fresh(), `10' * 8'`), EQ);
    assert.equal(area.calc.q?.dim, 2);
    assert.equal(reduce(area, FT), area);
    assert.equal(reduce(area, IN), area);
  });

  it('applies only after =: 5 ft before = still builds an expression', () => {
    const s = send(type(fresh(), '5'), FT);
    assert.deepEqual(s.calc.q, { value: 60, dim: 1 });
    assert.equal(s.calc.committed, false);
  });

  it('with an empty calculator a unit key still starts an expression, as before', () => {
    const s = reduce(fresh(), FT);
    assert.equal(s.calc.committed, false);
    assert.equal(shown(s), "'");
  });
});

describe('displayQuantity: the result line while an expression is unfinished', () => {
  /** @param {State} s @returns {number | null} inches^dim, or null when the display shows 0 */
  const val = (s) => displayQuantity(s)?.value ?? null;

  it('8 + shows 8, and the state keeps q null', () => {
    const s = type(fresh(), '8 +');
    assert.equal(s.calc.q, null);
    assert.deepEqual(displayQuantity(s), { value: 8, dim: 0 });
  });

  it('5 + 3 = then + shows 8, the same line and expression as typing 8 + from scratch', () => {
    const continued = send(type(fresh(), '5 + 3'), EQ, { type: 'calc/input', tokens: [{ t: 'op', op: '+' }] });
    const scratch = type(fresh(), '8 +');
    assert.equal(continued.calc.q, null);
    assert.deepEqual(displayQuantity(continued), displayQuantity(scratch));
    assert.equal(shown(continued), shown(scratch));
    assert.equal(val(continued), 8);
  });

  it('8 + 3 × shows 11', () => {
    assert.equal(val(type(fresh(), '8 + 3 *')), 11);
  });

  it('a trailing division bar, decimal point, parenthesis, square root or minus is dropped too', () => {
    assert.equal(val(type(fresh(), '8 + 3 ÷')), 11);
    assert.equal(val(type(fresh(), '8 + (')), 8);
    assert.equal(val(send(type(fresh(), '8 +'), SQRT)), 8);
    assert.equal(val(send(type(fresh(), '8 +'), NEG)), 8);
    assert.equal(val(type(fresh(), '8 + 3 .')), 11);
  });

  it('a length keeps its unit: 3 ft + shows 3 ft', () => {
    assert.deepEqual(displayQuantity(type(fresh(), `3' +`)), { value: 36, dim: 1 });
  });

  it('a complete expression shows its own result', () => {
    const s = type(fresh(), '8 + 3');
    assert.equal(displayQuantity(s), s.calc.q);
    const done = send(s, EQ);
    assert.equal(displayQuantity(done), done.calc.q);
  });

  it('is null (shown as 0) only when nothing evaluates', () => {
    assert.equal(displayQuantity(fresh()), null);
    assert.equal(displayQuantity(type(fresh(), '+')), null);
    assert.equal(displayQuantity(type(fresh(), '(')), null);
    assert.equal(displayQuantity(send(fresh(), SQRT)), null);
    assert.equal(displayQuantity(send(fresh(), NEG)), null);
    assert.equal(displayQuantity(type(fresh(), '1 ÷ 0 +')), null);
  });

  it('does not change what STO stores or = does', () => {
    const s = type(fresh(), '8 +');
    assert.equal(reduce(s, { type: 'calc/store', id: 'x' }).registers.length, 0);
    assert.notEqual(reduce(s, EQ).calc.error, null);
  });
});

describe('registers/moveTo', () => {
  /** @param {string} id @returns {Action} */
  const add = (id) => ({ type: 'registers/add', id, label: '', value: quantity(1, 1) });
  const four = () => send(fresh(), add('a'), add('b'), add('c'), add('d'));
  /** @param {State} s @returns {string} */
  const order = (s) => s.registers.map((r) => r.id).join('');

  it('moves a register to the index, shifting the ones in between', () => {
    assert.equal(order(reduce(four(), { type: 'registers/moveTo', id: 'a', index: 2 })), 'bcad');
    assert.equal(order(reduce(four(), { type: 'registers/moveTo', id: 'd', index: 0 })), 'dabc');
    assert.equal(order(reduce(four(), { type: 'registers/moveTo', id: 'b', index: 3 })), 'acdb');
    assert.equal(order(reduce(four(), { type: 'registers/moveTo', id: 'c', index: 1 })), 'acbd');
  });

  it('keeps every register unchanged', () => {
    const s = four();
    const moved = reduce(s, { type: 'registers/moveTo', id: 'a', index: 3 });
    assert.deepEqual(moved.registers.find((r) => r.id === 'a'), s.registers[0]);
  });

  it('returns the same state when the register is already there, is unknown, or the index is not usable', () => {
    const s = four();
    assert.equal(reduce(s, { type: 'registers/moveTo', id: 'b', index: 1 }), s);
    assert.equal(reduce(s, { type: 'registers/moveTo', id: 'zzz', index: 1 }), s);
    assert.equal(reduce(s, { type: 'registers/moveTo', id: 'a', index: 1.5 }), s);
    assert.equal(reduce(s, { type: 'registers/moveTo', id: 'a', index: NaN }), s);
  });

  it('clamps an index past either end', () => {
    assert.equal(order(reduce(four(), { type: 'registers/moveTo', id: 'b', index: 99 })), 'acdb');
    assert.equal(order(reduce(four(), { type: 'registers/moveTo', id: 'c', index: -4 })), 'cabd');
  });

  it('RCL follows the new order', () => {
    const s = reduce(four(), { type: 'registers/moveTo', id: 'd', index: 0 });
    assert.equal(lastRegister(s)?.id, 'c');
  });
});
