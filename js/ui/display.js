// @ts-check
// Last calculation, expression line, live result, rounding error and error message. The result is
// formatted from state.calc.q; cycling the format never re-evaluates (see reducer).

import { tokensToText } from '../core/tokens.js';
import { formatQuantity } from '../core/format.js';
import { lastCalculation } from '../state/reducer.js';
import { query } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */

/**
 * @param {AppStore} store
 * @param {HTMLElement} root the display section
 */
export function mountDisplay(store, root) {
  const last = query('#last', HTMLElement, root);
  const expr = query('#expr', HTMLElement, root);
  const res = query('#res', HTMLElement, root);
  const err = query('#err', HTMLElement, root);
  const msg = query('#msg', HTMLElement, root);

  /** @param {State} state */
  const render = (state) => {
    const { calc, settings } = state;
    const shown = calc.q ? formatQuantity(calc.q, calc.format ?? settings.defaultFormat, settings.precision) : null;
    const previous = lastCalculation(state);
    last.textContent = previous ? `${previous.expression} = ${previous.resultText}` : '';
    expr.textContent = tokensToText(calc.tokens);
    res.textContent = shown ? shown.text : '0';
    err.textContent = shown?.error ?? '';
    msg.textContent = calc.error ?? '';
    root.dataset.state = calc.error ? 'error' : calc.committed ? 'done' : calc.q ? 'live' : 'empty';
  };
  render(store.getState());
  store.subscribe((s, prev) => {
    if (s.calc !== prev.calc || s.settings !== prev.settings || s.history !== prev.history) render(s);
  });
}
