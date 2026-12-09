// @ts-check
// Expression line, live result, rounding error and error message. The result is formatted from
// displayQuantity (state.calc.q, or the expression without its unfinished tail); cycling the format
// never re-evaluates (see reducer). The display scrolls its ribbon of past calculations, whose rest
// position is the bottom (css/components.css); after a calc or history change the current line is
// scrolled back into view.

import { tokensToText } from '../core/tokens.js';
import { formatQuantity } from '../core/format.js';
import { displayQuantity } from '../state/reducer.js';
import { query } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */

/**
 * @param {AppStore} store
 * @param {HTMLElement} root the display section
 */
export function mountDisplay(store, root) {
  const expr = query('#expr', HTMLElement, root);
  const result = query('.result', HTMLElement, root);
  const res = query('#res', HTMLElement, root);
  const err = query('#err', HTMLElement, root);
  const msg = query('#msg', HTMLElement, root);

  /** @param {State} state */
  const render = (state) => {
    const { calc, settings } = state;
    const q = displayQuantity(state);
    const shown = q ? formatQuantity(q, calc.format ?? settings.defaultFormat, settings.precision) : null;
    expr.textContent = tokensToText(calc.tokens);
    res.textContent = shown ? shown.text : '0';
    err.textContent = shown?.error ?? '';
    msg.textContent = calc.error ?? '';
    root.dataset.state = calc.error ? 'error' : calc.committed ? 'done' : q ? 'live' : 'empty';
  };
  render(store.getState());
  store.subscribe((s, prev) => {
    if (s.calc !== prev.calc || s.settings !== prev.settings || s.history !== prev.history) render(s);
    if (s.calc !== prev.calc || s.history !== prev.history) (s.calc.error ? msg : result).scrollIntoView({ block: 'end' });
  });
}
