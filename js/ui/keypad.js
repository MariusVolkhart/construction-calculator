// @ts-check
// Keypad: pointerdown on a key dispatches immediately (no click delay). `click` with detail 0 covers
// activation by keyboard or VoiceOver, which sends no pointer event. The result (format cycle) is the
// exception: it acts on click, so a drag that starts on it scrolls the tape instead of cycling.

import { quickFractionTokens } from '../core/tokens.js';
import { query, hit, newId } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../core/types.js').Token} Token */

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
 * Performs a key: a digit, `q<fraction>` for a quick-fraction key, or a name from INPUT / the
 * commands below. Shared by the keypad and the hardware keyboard.
 * @param {AppStore} store
 * @param {string} k
 */
export function pressKey(store, k) {
  const { dispatch, getState } = store;
  if (/^[0-9]$/.test(k)) {
    dispatch({ type: 'calc/input', tokens: [{ t: 'digit', d: k }] });
  } else if (k.startsWith('q')) {
    const { calc } = getState();
    const r = quickFractionTokens(calc.committed ? [] : calc.tokens, k.slice(1));
    if (r.ok) dispatch({ type: 'calc/input', tokens: r.value });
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
 * @param {HTMLElement} root element containing every `[data-k]` control (keys, quick row, result)
 */
export function mountKeypad(store, root) {
  const quick = query('#quick', HTMLElement, root);

  /** @param {Event} e */
  const press = (e) => {
    const key = hit(e, '[data-k]');
    if (key?.dataset.k) pressKey(store, key.dataset.k);
  };
  root.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const key = hit(e, '[data-k]');
    if (!key || key.dataset.k === 'fmt') return;
    e.preventDefault();
    press(e);
  });
  root.addEventListener('click', (e) => {
    if (e.detail === 0 || hit(e, '[data-k]')?.dataset.k === 'fmt') press(e);
  });

  /** @param {readonly string[]} fractions */
  const renderQuick = (fractions) =>
    quick.replaceChildren(
      ...fractions.map((f) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.type = 'button';
        b.dataset.k = `q${f}`;
        b.textContent = f;
        return b;
      }),
    );
  renderQuick(store.getState().settings.quickFractions);
  store.subscribe((s, prev) => {
    if (s.settings.quickFractions !== prev.settings.quickFractions) renderQuick(s.settings.quickFractions);
  });
}
