// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from '../js/state/store.js';
import { reduce, initialState } from '../js/state/reducer.js';
import { formatQuantity } from '../js/core/format.js';
import { tokensToText, textToTokens } from '../js/core/tokens.js';
import { pressKey } from '../js/ui/keypad.js';
import { must, value } from './helpers.js';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * @param {...string} keys keypad key names, in the order pressed
 * @returns {import('../js/state/actions.js').AppStore}
 */
function pressed(...keys) {
  const store = createStore(reduce, initialState());
  for (const k of keys) pressKey(store, k);
  return store;
}

describe('keypad key sequences', () => {
  it("3' 6 ␣ 3/8 + 2' 3/4\" = is 67.125 in, shown as 5' 7 1/8\"", () => {
    const store = pressed('3', 'ft', '6', 'space', '3', 'frac', '8', 'add', '2', 'ft', '3', 'frac', '4', 'in', 'eq');
    const { calc, history, settings } = store.getState();
    assert.equal(calc.error, null);
    assert.deepEqual(calc.q, { value: 67.125, dim: 1 });
    assert.equal(formatQuantity(must(calc.q), 'ftInFrac', settings.precision).text, `5' 7 1/8"`);
    assert.equal(history.length, 1);
    assert.equal(history[0].resultText, `5' 7 1/8"`);
  });

  it("3' 2 1/16 + 5 3/16 = is 43.25 in, shown as 3' 7 1/4\", and is recorded in history", () => {
    const store = pressed('3', 'ft', '2', 'space', '1', 'frac', '1', '6', 'add', '5', 'space', '3', 'frac', '1', '6', 'eq');
    const { calc, history, settings } = store.getState();
    assert.equal(calc.error, null);
    assert.deepEqual(calc.q, { value: 43.25, dim: 1 });
    assert.equal(formatQuantity(must(calc.q), 'ftInFrac', settings.precision).text, `3' 7 1/4"`);
    assert.equal(history.length, 1);
  });

  it('without the space key the digits run together (63/8), which is why the key exists', () => {
    const store = pressed('3', 'ft', '6', '3', 'frac', '8');
    assert.equal(tokensToText(store.getState().calc.tokens), `3' 63/8`);
  });

  it('3 ft 6 in 3 / 8 in evaluates: a trailing inch mark after the fraction is accepted', () => {
    const store = pressed('3', 'ft', '6', 'in', '3', 'frac', '8', 'in', 'eq');
    assert.equal(store.getState().calc.error, null);
    assert.deepEqual(store.getState().calc.q, { value: 42.375, dim: 1 });
  });

  it('5 + 16 1/x ⌫ gives 5 + 16 (keypad and hardware Backspace share the back key)', () => {
    const store = pressed('5', 'add', '1', '6', 'recip');
    assert.equal(tokensToText(store.getState().calc.tokens), '5 + 1/x(16)');
    pressKey(store, 'back');
    assert.equal(tokensToText(store.getState().calc.tokens), '5 + 16');
  });

  it('a quick-fraction key is undone in one press', () => {
    const store = pressed('3', 'ft', '6', 'q3/8');
    assert.equal(tokensToText(store.getState().calc.tokens), `3' 6 3/8`);
    pressKey(store, 'back');
    assert.equal(tokensToText(store.getState().calc.tokens), `3' 6`);
  });
});

describe('the single / key (frac)', () => {
  it('3/16 + 1/16 is 1/4, shown as a fraction', () => {
    const store = pressed('3', 'frac', '1', '6', 'add', '1', 'frac', '1', '6', 'eq');
    const { calc, history, settings } = store.getState();
    assert.equal(calc.error, null);
    assert.deepEqual(calc.q, { value: 0.25, dim: 0 });
    assert.equal(formatQuantity(must(calc.q), 'ftInFrac', settings.precision).text, '1/4');
    assert.equal(history[0].resultText, '1/4');
  });

  it("12' / 4 is 3'", () => {
    const store = pressed('1', '2', 'ft', 'frac', '4', 'eq');
    const { calc, history } = store.getState();
    assert.equal(calc.error, null);
    assert.deepEqual(calc.q, { value: 36, dim: 1 });
    assert.equal(history[0].resultText, `3' 0"`);
  });

  it('10 / 2.5 is 4', () => {
    const store = pressed('1', '0', 'frac', '2', 'dot', '5', 'eq');
    const { calc, history } = store.getState();
    assert.equal(calc.error, null);
    assert.deepEqual(calc.q, { value: 4, dim: 0 });
    assert.equal(history[0].resultText, '4');
  });

  it("after =, / 4 = divides the result: 12' = then / 4 = is 3'", () => {
    const store = pressed('1', '2', 'ft', 'eq', 'frac', '4', 'eq');
    const { calc, history } = store.getState();
    assert.equal(calc.error, null);
    assert.deepEqual(calc.q, { value: 36, dim: 1 });
    assert.equal(history.length, 2);
    assert.equal(history[0].resultText, `3' 0"`);
  });

  it('after =, a leading digit still starts a new expression, so 3/8 is a fraction', () => {
    const store = pressed('1', '2', 'ft', 'eq', '3', 'frac', '8', 'eq');
    assert.deepEqual(store.getState().calc.q, { value: 0.375, dim: 0 });
  });

  it('after a scalar result, / continues too: 10 / 2.5 = then / 8 = is 0.5', () => {
    const store = pressed('1', '0', 'frac', '2', 'dot', '5', 'eq', 'frac', '8', 'eq');
    assert.deepEqual(store.getState().calc.q, { value: 0.5, dim: 0 });
  });
});

describe('feet then inches by space', () => {
  it('5 ␣ 3 + 4 ␣ 6 = is 117 in, shown as 9\' 9"', () => {
    const store = pressed('5', 'space', '3', 'add', '4', 'space', '6', 'eq');
    const { calc, history, settings } = store.getState();
    assert.equal(calc.error, null);
    assert.deepEqual(calc.q, { value: 117, dim: 1 });
    assert.equal(formatQuantity(must(calc.q), 'ftInFrac', settings.precision).text, `9' 9"`);
    assert.equal(history[0].resultText, `9' 9"`);
  });

  it('5 ␣ 3 [1/2] = is 63.5 in: the quick-fraction key appends a space and the fraction', () => {
    const store = pressed('5', 'space', '3', 'q1/2', 'eq');
    assert.equal(tokensToText(store.getState().calc.tokens), '5 3 1/2');
    assert.equal(store.getState().calc.error, null);
    assert.deepEqual(store.getState().calc.q, { value: 63.5, dim: 1 });
  });

  it('5 ␣ 3 ␣ 1 / 2 = (all typed) is 63.5 in, and 5 ␣ 3 / 16 = is still the mixed number 5.1875', () => {
    assert.deepEqual(pressed('5', 'space', '3', 'space', '1', 'frac', '2', 'eq').getState().calc.q, { value: 63.5, dim: 1 });
    assert.deepEqual(pressed('5', 'space', '3', 'frac', '1', '6', 'eq').getState().calc.q, { value: 5.1875, dim: 0 });
  });

  it('the keyboard space and the keypad ␣ give the same result', () => {
    const keyboard = createStore(reduce, initialState());
    keyboard.dispatch({ type: 'calc/input', tokens: value(textToTokens('5 3 + 4 6')) });
    pressKey(keyboard, 'eq');
    const keypad = pressed('5', 'space', '3', 'add', '4', 'space', '6', 'eq');
    assert.deepEqual(keyboard.getState().calc.q, keypad.getState().calc.q);
  });
});

describe('the a⇄b and STO keys', () => {
  it("a⇄b cycles a length's format ftInFrac, inFrac, decFt, then back", () => {
    const store = pressed('3', 'ft', '6', 'in', 'eq');
    const format = () => store.getState().calc.format;
    /** @type {(string | null)[]} */
    const seen = [];
    for (let i = 0; i < 4; i++) {
      pressKey(store, 'swap');
      seen.push(format());
    }
    assert.deepEqual(seen, ['inFrac', 'decFt', 'ftInFrac', 'inFrac']);
  });

  it('a⇄b on a dimensionless result toggles fraction and decimal, so 0.25 shows 1/4 then 0.25', () => {
    const store = pressed('3', 'frac', '1', '6', 'add', '1', 'frac', '1', '6', 'eq');
    pressKey(store, 'swap');
    const { calc, settings } = store.getState();
    assert.equal(calc.format, 'decFt');
    assert.equal(formatQuantity(must(calc.q), 'decFt', settings.precision).text, '0.25');
  });

  it('a⇄b with no result changes nothing', () => {
    const store = pressed();
    const before = store.getState();
    pressKey(store, 'swap');
    assert.equal(store.getState(), before);
  });

  it("STO stores the result as a new register: 3' 6\" = STO", () => {
    const store = pressed('3', 'ft', '6', 'in', 'eq', 'sto');
    const { registers } = store.getState();
    assert.equal(registers.length, 1);
    assert.deepEqual(registers[0].value, { kind: 'quantity', q: { value: 42, dim: 1 }, format: 'ftInFrac' });
    assert.ok(registers[0].id.length > 0);
  });

  it('STO twice makes two registers with distinct ids', () => {
    const store = pressed('5', 'eq', 'sto', 'sto');
    const { registers } = store.getState();
    assert.equal(registers.length, 2);
    assert.notEqual(registers[0].id, registers[1].id);
  });

  it('STO with nothing to store sets a message and stores nothing', () => {
    const store = pressed('sto');
    const { registers, calc } = store.getState();
    assert.equal(registers.length, 0);
    assert.notEqual(calc.error, null);
  });
});

describe('index.html keypad', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const pad = /<div class="keypad"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? assert.fail('the keypad div exists');
  // RCL's face is its register's value, so its text is empty in the markup.
  const buttons = [...pad.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)].map((m) => ({ attrs: m[1], text: m[2].replace(/<[^>]*>/g, '') }));

  it('is 6 rows of 5 columns, in the user-chosen order, with = once for the last two rows', () => {
    const rows = [
      ['a⇄b', '(', ')', 'C', '⌫'],
      ['√', 'x²', 'STO', '', '×'],
      ['7', '8', '9', 'ft', '−'],
      ['4', '5', '6', 'in', '+'],
      ['1', '2', '3', '/', '='],
      ['0', '␣', '.', '±'],
    ];
    assert.deepEqual(
      buttons.map((b) => b.text),
      rows.flat(),
    );
  });

  it('has no ÷, 1/x or % key', () => {
    for (const gone of ['div', 'recip', 'pct']) assert.ok(!pad.includes(`data-k="${gone}"`), gone);
    assert.equal(buttons.filter((b) => ['÷', '1/x', '%'].includes(b.text)).length, 0);
  });

  it('gives every key an accessible name: its text or an aria-label', () => {
    for (const b of buttons) assert.ok(/\baria-label="[^"]+"/.test(b.attrs) || /\w/.test(b.text), b.text);
  });

  it('wires swap and sto, and has RCL disabled until there is a register', () => {
    const attrs = (/** @type {string} */ text) => buttons.find((b) => b.text === text)?.attrs ?? assert.fail(text);
    assert.match(attrs('a⇄b'), /data-k="swap"/);
    assert.match(attrs('STO'), /data-k="sto"/);
    assert.match(attrs(''), /\bid="rcl"[^>]*\bdisabled\b|\bdisabled\b[^>]*\bid="rcl"/);
    assert.match(attrs('='), /data-k="eq"/);
  });

  it('has exactly one space key, with an accessible name', () => {
    const buttons = [...html.matchAll(/<button\b[^>]*\bdata-k="space"[^>]*>/g)].map((m) => m[0]);
    assert.equal(buttons.length, 1);
    assert.match(buttons[0], /\baria-label="[^"]+"/);
  });

  it('keeps every other key name unique', () => {
    const keys = [...html.matchAll(/\bdata-k="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(keys).size, keys.length);
  });
});
