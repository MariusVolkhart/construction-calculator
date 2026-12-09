// @ts-check
// Keypad: pointerdown on a key dispatches immediately (no click delay). `click` with detail 0 covers
// activation by keyboard or VoiceOver, which sends no pointer event. The result (format cycle) and STO
// are the exceptions: they act on click. A drag that starts on the result scrolls the ribbon instead of
// cycling, and a long press on STO opens the register name box before anything has been stored.

import { currentValue } from '../state/reducer.js';
import { hit, newId, query } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../core/types.js').Token} Token */
/** @typedef {import('./name-register.js').NameRegister} NameRegister */

/** Keys that act on click, not on pointerdown. */
const ON_CLICK = new Set(['fmt', 'sto']);

/** @type {Record<string, Token>} */
const INPUT = {
  dot: { t: 'dot' },
  space: { t: 'space' },
  frac: { t: 'frac' },
  ft: { t: 'unit', u: 'ft' },
  in: { t: 'unit', u: 'in' },
  add: { t: 'op', op: '+' },
  sub: { t: 'op', op: '-' },
  mul: { t: 'op', op: '*' },
  div: { t: 'op', op: '/' },
  lp: { t: 'lparen' },
  rp: { t: 'rparen' },
  pct: { t: 'post', f: 'pct' },
  sq: { t: 'post', f: 'sq' },
};

/**
 * Performs a key: a digit, or a name from INPUT / the commands below. Shared by the keypad and the hardware keyboard.
 * @param {AppStore} store
 * @param {string} k
 */
export function pressKey(store, k) {
  const { dispatch, getState } = store;
  if (/^[0-9]$/.test(k)) {
    dispatch({ type: 'calc/input', tokens: [{ t: 'digit', d: k }] });
  } else if (k === 'sqrt' || k === 'recip') {
    dispatch({ type: 'calc/func', f: k });
  } else if (k === 'neg') {
    dispatch({ type: 'calc/neg' });
  } else if (k === 'back') {
    dispatch({ type: 'calc/backspace' });
  } else if (k === 'clear') {
    dispatch({ type: 'calc/clear' });
  } else if (k === 'fmt') {
    dispatch({ type: 'calc/cycleFormat' });
  } else if (k === 'swap') {
    dispatch({ type: 'calc/cycleFormat', key: true });
  } else if (k === 'sto') {
    dispatch({ type: 'calc/store', id: newId() });
  } else if (k === 'eq') {
    dispatch({ type: 'calc/evaluate', id: newId(), timestamp: Date.now() });
  } else if (INPUT[k]) {
    dispatch({ type: 'calc/input', tokens: [INPUT[k]] });
  }
}

/**
 * @param {AppStore} store
 * @param {HTMLElement} root element containing every `[data-k]` control (keys, result)
 * @param {NameRegister} nameRegister the register name box a long press on STO opens
 */
export function mountKeypad(store, root, nameRegister) {
  /** @param {Event} e */
  const press = (e) => {
    const key = hit(e, '[data-k]');
    if (key?.dataset.k) pressKey(store, key.dataset.k);
  };
  root.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const key = hit(e, '[data-k]');
    if (!key || ON_CLICK.has(key.dataset.k ?? '')) return;
    e.preventDefault();
    press(e);
  });
  root.addEventListener('click', (e) => {
    if (e.detail === 0 || ON_CLICK.has(hit(e, '[data-k]')?.dataset.k ?? '')) press(e);
  });

  nameRegister.watch(query('[data-k="sto"]', HTMLButtonElement, root), undefined, () => {
    const value = currentValue(store.getState());
    if (value) return { value, label: '' };
    store.dispatch({ type: 'calc/store', id: newId() });
    return null;
  });
}
