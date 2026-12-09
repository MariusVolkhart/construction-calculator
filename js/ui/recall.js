// @ts-check
// RCL: inserts the most recently stored register; its face shows that value. A long press opens the
// registers list (a sheet on a narrow layout, the sidebar's Registers segment on a wide one).

import { lastRegister, valueText } from '../state/reducer.js';
import { query } from './dom.js';
import { createClickSwallow, watchLongPress } from './longpress.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */

/**
 * @param {State} state
 * @returns {{ text: string, label: string, disabled: boolean }} the key face, its accessible name,
 *   and whether it is unavailable; with no registers it reads "RCL" and is disabled, and the
 *   stylesheet dims the label of a disabled key
 */
export function recallFace(state) {
  const register = lastRegister(state);
  if (!register) return { text: 'RCL', label: 'Recall', disabled: true };
  const text = valueText(register.value, state.settings);
  return { text, label: `Recall ${text}`, disabled: false };
}

/**
 * @param {AppStore} store
 * @param {HTMLButtonElement} button
 * @param {() => void} openRegisters
 */
export function mountRecall(store, button, openRegisters) {
  const face = query('span', HTMLElement, button);

  /** @param {State} s */
  const render = (s) => {
    const { text, label, disabled } = recallFace(s);
    face.textContent = text;
    button.setAttribute('aria-label', label);
    button.disabled = disabled;
  };
  render(store.getState());
  store.subscribe((s, prev) => {
    if (s.registers !== prev.registers || s.settings !== prev.settings) render(s);
  });

  const swallow = createClickSwallow();
  watchLongPress(button, undefined, () => {
    openRegisters();
    swallow.arm();
  });
  button.addEventListener('click', () => store.dispatch({ type: 'calc/recallLast' }));
}
