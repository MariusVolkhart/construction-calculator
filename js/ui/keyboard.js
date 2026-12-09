// @ts-check
// Hardware keyboard (iPad): the same key names as the on-screen keypad.

import { pressKey } from './keypad.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */

const KEYS = new Map([
  ['+', 'add'],
  ['-', 'sub'],
  ['−', 'sub'],
  ['*', 'mul'],
  ['×', 'mul'],
  ['÷', 'div'],
  ['/', 'frac'],
  ['(', 'lp'],
  [')', 'rp'],
  ["'", 'ft'],
  ['"', 'in'],
  ['.', 'dot'],
  [' ', 'space'],
  ['%', 'pct'],
  ['=', 'eq'],
  ['Enter', 'eq'],
  ['Backspace', 'back'],
  ['Escape', 'clear'],
]);

/** @param {AppStore} store */
export function mountKeyboard(store) {
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return;
    if (document.querySelector('dialog:modal, :popover-open')) return;
    const k = /^[0-9]$/.test(e.key) ? e.key : KEYS.get(e.key);
    if (!k) return;
    e.preventDefault();
    pressKey(store, k);
  });
}
