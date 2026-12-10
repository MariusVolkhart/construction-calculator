// @ts-check
// Expression line, live result, rounding error and error message. The result is formatted from
// displayQuantity (state.calc.q, or the expression without its unfinished tail); cycling the format
// never re-evaluates (see reducer). The display scrolls its ribbon of past calculations, whose rest
// position is the bottom (css/components.css); after a calc or history change the current line is
// scrolled back into view. The expression is one span per token, so a tap can be turned into a token
// boundary (js/ui/expr-hit.js) and the caret can sit on the span next to the cursor.

import { displayTexts } from '../core/tokens.js';
import { formatQuantity } from '../core/format.js';
import { displayQuantity } from '../state/reducer.js';
import { query } from './dom.js';
import { caretAnchor, hitBoundary } from './expr-hit.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */

/**
 * @param {AppStore} store
 * @param {HTMLElement} root the display section
 */
export function mountDisplay(store, root) {
  const exprBox = query('.expr-box', HTMLElement, root);
  const expr = query('#expr', HTMLElement, root);
  const result = query('.result', HTMLElement, root);
  const res = query('#res', HTMLElement, root);
  const err = query('#err', HTMLElement, root);
  const msg = query('#msg', HTMLElement, root);

  /** @param {State} state */
  const renderExpression = ({ calc }) => {
    const texts = displayTexts(calc.tokens);
    const spans = texts.map((text) => Object.assign(document.createElement('span'), { textContent: text }));
    const anchor = calc.committed ? null : caretAnchor(texts, calc.cursor);
    if (anchor) spans[anchor.token].dataset.caret = anchor.side;
    expr.replaceChildren(...spans);
  };

  /** @param {State} state */
  const render = (state) => {
    const { calc, settings } = state;
    const q = displayQuantity(state);
    const shown = q ? formatQuantity(q, calc.format ?? settings.defaultFormat, settings.precision) : null;
    renderExpression(state);
    res.textContent = shown ? shown.text : '0';
    err.textContent = shown?.error ?? '';
    msg.textContent = calc.error ?? '';
    root.dataset.state = calc.error ? 'error' : calc.committed ? 'done' : q ? 'live' : 'empty';
  };
  render(store.getState());
  store.subscribe((s, prev) => {
    if (s.calc !== prev.calc || s.settings !== prev.settings || s.history !== prev.history) render(s);
    if (s.calc !== prev.calc || s.history !== prev.history) {
      expr.querySelector('[data-caret]')?.scrollIntoView({ block: 'nearest' });
      (s.calc.error ? msg : result).scrollIntoView({ block: 'end' });
    }
  });

  exprBox.addEventListener('click', (e) => {
    /** @type {import('./expr-hit.js').TokenBox[]} */
    const boxes = [];
    [...expr.children].forEach((span, token) => {
      for (const { left, right, top, bottom } of span.getClientRects()) boxes.push({ token, left, right, top, bottom });
    });
    store.dispatch({ type: 'calc/moveCursor', index: hitBoundary(boxes, e.clientX, e.clientY) });
  });
}
