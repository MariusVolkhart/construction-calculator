// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from '../js/state/store.js';
import { reduce, initialState } from '../js/state/reducer.js';
import { formatQuantity } from '../js/core/format.js';
import { tokensToText } from '../js/core/tokens.js';
import { pressKey } from '../js/ui/keypad.js';
import { must } from './helpers.js';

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

describe('index.html keypad', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');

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
