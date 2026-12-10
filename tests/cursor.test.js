// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reduce, initialState } from '../js/state/reducer.js';
import { textToTokens, tokensToText } from '../js/core/tokens.js';
import { must, value } from './helpers.js';

/** @typedef {import('../js/state/reducer.js').State} State */
/** @typedef {import('../js/state/actions.js').Action} Action */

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

/** @param {number} index @returns {Action} */
const move = (index) => ({ type: 'calc/moveCursor', index });

/** @param {State} s @returns {string} */
const shown = (s) => tokensToText(s.calc.tokens);

const EQ = /** @type {Action} */ ({ type: 'calc/evaluate', id: 'h1', timestamp: 1000 });
const BACK = /** @type {Action} */ ({ type: 'calc/backspace' });
const SQRT = /** @type {Action} */ ({ type: 'calc/func', f: 'sqrt' });
const RECIP = /** @type {Action} */ ({ type: 'calc/func', f: 'recip' });
const NEG = /** @type {Action} */ ({ type: 'calc/neg' });

const fresh = () => initialState();

/**
 * @param {string} text expression typed at the end
 * @param {number} at where the cursor is moved to
 * @returns {State}
 */
const typedAt = (text, at) => send(type(fresh(), text), move(at));

describe('the cursor is state (E1)', () => {
  it('starts at 0, and typing moves it to the end of what was typed', () => {
    assert.equal(fresh().calc.cursor, 0);
    const s = type(fresh(), '12 + 5');
    assert.equal(s.calc.cursor, s.calc.tokens.length);
    assert.equal(s.calc.cursor, 4);
  });

  it('is at the end after =, after clear, after an import, and after an applied unit', () => {
    const done = send(type(fresh(), '12 + 5'), move(1), EQ);
    assert.equal(done.calc.cursor, done.calc.tokens.length);
    assert.equal(reduce(done, { type: 'calc/clear' }).calc.cursor, 0);
    const imported = reduce(done, {
      type: 'data/import',
      data: { settings: done.settings, history: [], registers: [] },
    });
    assert.equal(imported.calc.cursor, 0);
    const unit = send(type(fresh(), '2 * 3'), EQ, { type: 'calc/input', tokens: [{ t: 'unit', u: 'ft' }] });
    assert.equal(unit.calc.tokens.length, 1);
    assert.equal(unit.calc.cursor, 1);
  });

  it('is part of every undo snapshot', () => {
    const edited = type(typedAt('12 + 5', 1), '9');
    assert.equal(edited.calc.cursor, 2);
    const undone = reduce(edited, BACK);
    assert.equal(shown(undone), '12 + 5');
    assert.equal(undone.calc.cursor, 1);
  });
});

describe('typing inserts at the cursor (E2)', () => {
  it('a digit lands between 1 and 2 and the cursor moves past it', () => {
    const s = type(typedAt('12 + 5', 1), '3');
    assert.equal(shown(s), '132 + 5');
    assert.equal(s.calc.cursor, 2);
    assert.deepEqual(s.calc.q, { value: 137, dim: 0 });
  });

  it('an operator at the start and one in the middle', () => {
    const start = type(typedAt('12', 0), '(');
    assert.equal(shown(start), '(12');
    assert.equal(start.calc.cursor, 1);
    const mid = type(typedAt('12', 1), '+');
    assert.equal(shown(mid), '1 + 2');
    assert.equal(mid.calc.cursor, 2);
  });

  it('a unit, a postfix and a fraction bar go in at the cursor', () => {
    const unit = type(typedAt('12 + 5', 2), `'`);
    assert.equal(shown(unit), `12' + 5`);
    assert.equal(unit.calc.cursor, 3);
    const post = type(typedAt('12 + 5', 2), '²');
    assert.equal(shown(post), '12² + 5');
    const frac = type(typedAt('38', 1), '/');
    assert.equal(shown(frac), '3/8');
    assert.equal(frac.calc.cursor, 2);
  });

  it('a space after a digit is kept, and the next digit follows it', () => {
    const s = type(typedAt('53/8', 1), ' ');
    assert.equal(shown(s), '5 3/8');
    assert.equal(s.calc.cursor, 2);
    assert.deepEqual(s.calc.q, { value: 5.375, dim: 0 });
  });

  it('a space after anything but a digit is dropped and changes nothing', () => {
    const before = typedAt('1 + 2', 2);
    const s = type(before, ' ');
    assert.deepEqual(s.calc.tokens, before.calc.tokens);
    assert.equal(s.calc.cursor, 2);
    assert.equal(s.calc.undo.length, before.calc.undo.length);
  });

  it('a space left of the cursor is dropped when a non-digit follows it', () => {
    const s = type(typedAt('5 3', 2), '+');
    assert.equal(shown(s), '5 + 3');
    assert.deepEqual(
      s.calc.tokens.map((t) => t.t),
      ['digit', 'op', 'digit'],
    );
    assert.equal(s.calc.cursor, 2);
  });

  it('a recalled register, an inserted history result and a sent value go in at the cursor', () => {
    const reg = /** @type {const} */ ({ kind: 'quantity', q: { value: 24, dim: 1 }, format: 'ftInFrac' });
    const withReg = reduce(typedAt('1 + 2', 1), { type: 'registers/add', id: 'r1', label: 'Wall', value: reg });
    const recalled = reduce(withReg, { type: 'calc/insertRegister', id: 'r1' });
    assert.equal(shown(recalled), '1Wall + 2');
    assert.equal(recalled.calc.cursor, 2);
    const last = reduce(withReg, { type: 'calc/recallLast' });
    assert.equal(shown(last), '1Wall + 2');

    const done = send(type(fresh(), '6 / 3'), EQ);
    const withHistory = { ...done, calc: typedAt('1 + 2', 2).calc };
    const history = reduce(withHistory, { type: 'calc/insertHistory', id: 'h1' });
    assert.equal(shown(history), '1 + 22');
    assert.equal(history.calc.tokens[2].t, 'value');
    assert.equal(history.calc.cursor, 3);

    const sent = reduce(typedAt('1 + 2', 2), { type: 'calc/insertValue', value: reg });
    assert.equal(sent.calc.tokens[2].t, 'value');
    assert.equal(sent.calc.cursor, 3);
  });

  it('after = with no tap, the stored cursor is ignored: continuing appends to the result, a digit starts over', () => {
    const done = send(type(fresh(), '12 + 5'), EQ);
    const odd = { ...done, calc: { ...done.calc, cursor: 0 } };
    const continued = type(odd, '+');
    assert.equal(continued.calc.tokens.length, 2);
    assert.equal(continued.calc.tokens[0].t, 'value');
    assert.equal(continued.calc.cursor, 2);
    const started = type(odd, '7');
    assert.equal(shown(started), '7');
    assert.equal(started.calc.cursor, 1);
  });

  it('a √ typed in front of a ( leaves the cursor after the (, never between them', () => {
    const open = type(typedAt('(2)', 0), '√');
    assert.equal(open.calc.cursor, 2);
  });
});

describe('√, 1/x and ± act on the operand at the cursor (E3)', () => {
  it('the cursor inside an operand selects it', () => {
    const s = send(typedAt('3 + 16', 3), SQRT);
    assert.equal(shown(s), '3 + √(16)');
    assert.equal(s.calc.cursor, 7);
    assert.deepEqual(s.calc.q, { value: 7, dim: 0 });
  });

  it('the cursor at the start of an operand, and at the end of it, select it', () => {
    const atStart = send(typedAt('3 + 16', 2), SQRT);
    assert.equal(shown(atStart), '3 + √(16)');
    assert.equal(atStart.calc.cursor, 7);
    const atEnd = send(typedAt('16 + 3', 2), RECIP);
    assert.equal(shown(atEnd), '1/x(16) + 3');
    assert.equal(atEnd.calc.cursor, 5);
  });

  it('(2 + 3|) selects 3, and (2 + 3)| selects the group', () => {
    const inner = send(typedAt('(2 + 3)', 4), SQRT);
    assert.equal(shown(inner), '(2 + √(3))');
    assert.equal(inner.calc.cursor, 7);
    const group = send(typedAt('(2 + 3)', 5), SQRT);
    assert.equal(shown(group), '√((2 + 3))');
    assert.equal(group.calc.cursor, 8);
  });

  it('|(2 + 3) and |√(4) select the whole group', () => {
    const group = send(typedAt('(2 + 3)', 0), SQRT);
    assert.equal(shown(group), '√((2 + 3))');
    const func = send(typedAt('√(4) + 1', 0), RECIP);
    assert.equal(shown(func), '1/x(√(4)) + 1');
  });

  it('a func is not consumed forward unless the cursor is at the operand start', () => {
    const s = send(typedAt('2√(3)', 1), SQRT);
    assert.equal(shown(s), '√(2)√(3)');
    assert.equal(s.calc.cursor, 4);
  });

  it('with no operand, √ opens √( at the cursor and the cursor lands after the (', () => {
    const end = send(typedAt('3 + ', 2), SQRT);
    assert.equal(shown(end), '3 + √(');
    assert.equal(end.calc.cursor, 4);
    const inside = send(typedAt('()', 1), SQRT);
    assert.equal(shown(inside), '(√()');
    assert.deepEqual(
      inside.calc.tokens.map((t) => t.t),
      ['lparen', 'func', 'lparen', 'rparen'],
    );
    assert.equal(inside.calc.cursor, 3);
  });

  it('an unbalanced group does not count as an operand', () => {
    const s = send(typedAt('(2 + 3', 0), SQRT);
    assert.deepEqual(
      s.calc.tokens.map((t) => t.t),
      ['func', 'lparen', 'lparen', 'digit', 'op', 'digit'],
    );
    assert.equal(s.calc.cursor, 2);
  });

  it('± inserts a minus before the operand: the cursor keeps its neighbours', () => {
    const s = send(typedAt('2 + 15', 4), NEG);
    assert.equal(shown(s), '2 + −15');
    assert.equal(s.calc.cursor, 5);
    const start = send(typedAt('15', 0), NEG);
    assert.equal(shown(start), '−15');
    assert.equal(start.calc.cursor, 1);
  });

  it('± removes it again: the cursor moves back by one unless it was right before the minus', () => {
    const neg = send(typedAt('2 + 15', 4), NEG);
    const back = reduce(neg, NEG);
    assert.equal(shown(back), '2 + 15');
    assert.equal(back.calc.cursor, 4);
    const before = send(typedAt('2 + 15', 2), NEG, move(2));
    assert.equal(shown(before), '2 + −15');
    const removed = reduce(before, NEG);
    assert.equal(shown(removed), '2 + 15');
    assert.equal(removed.calc.cursor, 2);
  });

  it('± with no operand inserts a minus at the cursor and the cursor follows it', () => {
    const s = send(typedAt('2 × ', 2), NEG);
    assert.equal(shown(s), '2 × −');
    assert.equal(s.calc.cursor, 3);
    const mid = send(typedAt('()', 1), NEG);
    assert.equal(shown(mid), '(−)');
    assert.equal(mid.calc.cursor, 2);
  });

  it('after = the function wraps the result, as before', () => {
    const s = send(type(fresh(), '16'), EQ, SQRT);
    assert.equal(shown(s), '√(16)');
    assert.equal(s.calc.cursor, 4);
    assert.equal(s.calc.committed, false);
  });
});

describe('backspace (E4)', () => {
  it('restores the last snapshot, cursor included', () => {
    const s = send(typedAt('12 + 5', 1), SQRT);
    const undone = reduce(s, BACK);
    assert.equal(shown(undone), '12 + 5');
    assert.equal(undone.calc.cursor, 1);
  });

  it('without undo entries deletes the token before the cursor and leaves the cursor there', () => {
    const s = send(typedAt('12 + 5', 1), BACK);
    assert.equal(shown(s), '2 + 5');
    assert.equal(s.calc.cursor, 0);
    assert.deepEqual(s.calc.undo, []);
    assert.deepEqual(s.calc.q, { value: 7, dim: 0 });
    const mid = send(typedAt('123', 2), BACK);
    assert.equal(shown(mid), '13');
    assert.equal(mid.calc.cursor, 1);
  });

  it('at cursor 0 nothing happens', () => {
    const s = typedAt('12 + 5', 0);
    assert.equal(reduce(s, BACK), s);
  });

  it('a ( directly after a func is deleted together with the func', () => {
    const s = send(typedAt('1 + √(4)', 4), BACK);
    assert.equal(shown(s), '1 + 4)');
    assert.equal(s.calc.cursor, 2);
    const lone = send(typedAt('(4)', 1), BACK);
    assert.equal(shown(lone), '4)');
  });

  it('moving the cursor empties the undo stack, so backspace never reverts an edit made elsewhere', () => {
    const edited = type(type(fresh(), '12 + 5'), '9');
    assert.ok(edited.calc.undo.length > 0);
    const moved = reduce(edited, move(1));
    assert.deepEqual(moved.calc.undo, []);
    const s = reduce(moved, BACK);
    assert.equal(shown(s), '2 + 59');
  });
});

describe('moving the cursor (E5)', () => {
  it('is clamped to 0..length', () => {
    assert.equal(typedAt('12 + 5', 99).calc.cursor, 4);
    assert.equal(typedAt('12 + 5', -3).calc.cursor, 0);
    assert.equal(typedAt('12 + 5', 2).calc.cursor, 2);
  });

  it('ignores a non-integer index and does nothing on an empty expression', () => {
    const s = type(fresh(), '12');
    assert.equal(reduce(s, move(0.5)), s);
    assert.equal(reduce(s, move(Number.NaN)), s);
    assert.equal(reduce(s, move(Number.POSITIVE_INFINITY)), s);
    const empty = fresh();
    assert.equal(reduce(empty, move(0)), empty);
    assert.equal(reduce(empty, move(3)), empty);
  });

  it('a move to the current index while not committed is the same state, undo kept', () => {
    const edited = type(type(fresh(), '12'), '3');
    assert.ok(edited.calc.undo.length > 0);
    assert.equal(reduce(edited, move(3)), edited);
  });

  it('any other move changes only the cursor and the undo stack', () => {
    const edited = type(type(fresh(), '12'), '3');
    const moved = reduce(edited, move(1));
    assert.deepEqual(moved, { ...edited, calc: { ...edited.calc, cursor: 1, undo: [] } });
  });

  it('leaves an error message alone', () => {
    const failed = send(type(fresh(), `5' + 3' * 2'`), EQ);
    const message = must(failed.calc.error);
    const moved = reduce(failed, move(2));
    assert.equal(moved.calc.error, message);
    assert.equal(moved.calc.cursor, 2);
  });

  it('never rests between a func and its (', () => {
    const s = typedAt('√(4)', 1);
    assert.equal(s.calc.cursor, 2);
    const typed = type(s, '9');
    assert.equal(shown(typed), '√(94)');
  });
});

describe('editing a finished calculation (E7)', () => {
  const done = send(type(fresh(), '12 + 5'), EQ);

  it('a tap reopens the same tokens with the live result and the cursor at the tapped boundary', () => {
    const s = reduce(done, move(1));
    assert.deepEqual(s.calc.tokens, done.calc.tokens);
    assert.deepEqual(s.calc.q, done.calc.q);
    assert.equal(s.calc.committed, false);
    assert.equal(s.calc.format, null);
    assert.deepEqual(s.calc.undo, []);
    assert.equal(s.calc.cursor, 1);
    assert.equal(s.history, done.history);
  });

  it('a tap at the end reopens too, and drops the result format', () => {
    assert.notEqual(done.calc.format, null);
    const s = reduce(done, move(4));
    assert.equal(s.calc.committed, false);
    assert.equal(s.calc.format, null);
    assert.equal(s.calc.cursor, 4);
  });

  it('typing then lands at the tapped boundary and = adds a new history entry', () => {
    const edited = send(done, move(1), { type: 'calc/input', tokens: [{ t: 'digit', d: '3' }] });
    assert.equal(shown(edited), '132 + 5');
    assert.equal(edited.calc.committed, false);
    const again = reduce(edited, { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    assert.deepEqual(
      again.history.map((h) => h.id),
      ['h2', 'h1'],
    );
    assert.equal(again.history[0].expression, '132 + 5');
    assert.equal(again.history[1].expression, '12 + 5');
  });

  it('= right after the tap adds a second identical entry', () => {
    const again = send(done, move(1), { type: 'calc/evaluate', id: 'h2', timestamp: 2 });
    assert.equal(again.history.length, 2);
    assert.equal(again.history[0].expression, again.history[1].expression);
  });
});

describe('spaces are kept only where they mean something (A9a)', () => {
  /**
   * @param {string} text
   * @param {number} cursor
   * @returns {State}
   */
  const raw = (text, cursor) => ({ ...fresh(), calc: { ...fresh().calc, tokens: value(textToTokens(text)), cursor } });

  /** @param {State} s @returns {string[]} */
  const kinds = (s) => s.calc.tokens.map((t) => t.t);

  it('1 1/2, + after the first 1, a tap before 1/2, then 5 gives 1 + 51/2', () => {
    const plus = type(typedAt('1 1/2', 1), '+');
    assert.deepEqual(kinds(plus), ['digit', 'op', 'digit', 'frac', 'digit']);
    assert.equal(plus.calc.cursor, 2);
    const tapped = reduce(plus, move(2));
    assert.equal(tapped, plus);
    assert.equal(shown(type(tapped, '5')), '1 + 51/2');
  });

  it('a space typed after a digit is kept as a pending space and backspace undoes it: 1, space, backspace gives 1', () => {
    const spaced = type(type(fresh(), '1'), ' ');
    assert.deepEqual(kinds(spaced), ['digit', 'space']);
    assert.equal(spaced.calc.cursor, 2);
    const back = reduce(spaced, BACK);
    assert.deepEqual(kinds(back), ['digit']);
    assert.equal(shown(back), '1');
  });

  it('5, space, a tap right of the gap (the same cursor), then 1/2 gives 5 1/2', () => {
    const spaced = type(type(fresh(), '5'), ' ');
    const tapped = reduce(spaced, move(2));
    assert.equal(tapped, spaced);
    const s = type(tapped, '1/2');
    assert.equal(shown(s), '5 1/2');
    assert.deepEqual(s.calc.q, { value: 5.5, dim: 0 });
  });

  it('5, space, a tap on the right half of the 5 drops the space; backspace then empties the line', () => {
    const spaced = type(type(fresh(), '5'), ' ');
    const tapped = reduce(spaced, move(1));
    assert.deepEqual(kinds(tapped), ['digit']);
    assert.equal(tapped.calc.cursor, 1);
    assert.deepEqual(tapped.calc.q, { value: 5, dim: 0 });
    assert.deepEqual(tapped.calc.undo, []);
    const back = reduce(tapped, BACK);
    assert.deepEqual(back.calc.tokens, []);
    assert.equal(shown(type(back, '41/2')), '41/2');
  });

  it('3 1/2, a tap after 3, then backspace shows 1/2 with no space left', () => {
    const s = send(typedAt('3 1/2', 1), BACK);
    assert.equal(shown(s), '1/2');
    assert.deepEqual(kinds(s), ['digit', 'frac', 'digit']);
    assert.equal(s.calc.cursor, 0);
    assert.equal(shown(type(s, '4')), '41/2');
  });

  it('5, space, space, backspace gives 5 with no gap', () => {
    const once = type(type(fresh(), '5'), ' ');
    const twice = type(once, ' ');
    assert.deepEqual(twice.calc.tokens, once.calc.tokens);
    assert.equal(twice.calc.undo.length, once.calc.undo.length);
    const back = reduce(twice, BACK);
    assert.deepEqual(kinds(back), ['digit']);
  });

  it('5 ␣ ␣ 3 with the cursor elsewhere becomes 5 ␣ 3, not 53', () => {
    const s = reduce(raw('5  3', 0), move(1));
    assert.deepEqual(kinds(s), ['digit', 'space', 'digit']);
    assert.equal(shown(s), '5 3');
    assert.equal(s.calc.cursor, 1);
  });

  it('a space is kept only after a digit and only before a digit or right of the cursor', () => {
    assert.deepEqual(kinds(reduce(raw('5 +', 3), move(3))), ['digit', 'op']);
    assert.deepEqual(kinds(reduce(raw('5 ', 2), move(2))), ['digit', 'space']);
    assert.deepEqual(kinds(reduce(raw('5 ', 2), move(0))), ['digit']);
    assert.deepEqual(kinds(reduce(raw('5 3', 3), move(3))), ['digit', 'space', 'digit']);
  });

  it('the cursor drops by one for each removed space left of it', () => {
    const s = reduce(raw('1 + 2', 4), move(4));
    assert.deepEqual(kinds(s), ['digit', 'op', 'digit']);
    assert.equal(s.calc.cursor, 2);
    const t = reduce(raw('5  3', 4), move(4));
    assert.deepEqual(kinds(t), ['digit', 'space', 'digit']);
    assert.equal(t.calc.cursor, 3);
  });

  it('a move that removes a space recomputes the result and leaves the error alone', () => {
    const base = raw('5 ', 2);
    const moved = reduce({ ...base, calc: { ...base.calc, q: null, error: 'boom' } }, move(0));
    assert.deepEqual(moved.calc.q, { value: 5, dim: 0 });
    assert.equal(moved.calc.error, 'boom');
    assert.deepEqual(moved.calc.undo, []);
  });

  it('the pass is idempotent: moving to the current index returns the same state', () => {
    const s = reduce(raw('5  3', 4), move(4));
    assert.equal(reduce(s, move(s.calc.cursor)), s);
  });

  it('undo restores a snapshot verbatim, pending space included', () => {
    const spaced = type(type(fresh(), '5'), ' ');
    const more = type(spaced, '3');
    assert.equal(shown(more), '5 3');
    const undone = reduce(more, BACK);
    assert.deepEqual(undone.calc.tokens, spaced.calc.tokens);
    assert.equal(undone.calc.cursor, 2);
  });

  it('√ drops the pending space, and ± keeps it while the cursor is still right of it', () => {
    const spaced = type(type(fresh(), '5'), ' ');
    assert.deepEqual(kinds(reduce(spaced, SQRT)), ['func', 'lparen', 'digit', 'rparen']);
    assert.deepEqual(kinds(reduce(spaced, NEG)), ['neg', 'digit', 'space']);
  });

  it('= drops a pending trailing space and leaves the cursor at the end', () => {
    const done = send(type(type(fresh(), '5'), ' '), EQ);
    assert.deepEqual(kinds(done), ['digit']);
    assert.equal(done.calc.cursor, 1);
    assert.equal(done.history[0].expression, '5');
  });

  it('backspace with no undo deletes exactly one token, then normalises', () => {
    const s = send(typedAt('5 3', 2), BACK);
    assert.deepEqual(kinds(s), ['digit', 'digit']);
    assert.equal(s.calc.cursor, 1);
    const t = send(typedAt('53', 1), BACK);
    assert.equal(shown(t), '3');
  });
});
