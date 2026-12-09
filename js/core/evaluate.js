// @ts-check
// Expression tree -> Result<Quantity>, applying the dimension rules in quantity.js.

import { parse } from './parser.js';
import { textToTokens } from './tokens.js';
import { add, sub, mul, div, sq, sqrt, recip, neg, percent, addPercent } from './quantity.js';
import { ok } from './types.js';

/** @typedef {import('./types.js').Token} Token */
/** @typedef {import('./types.js').Node} Node */
/** @typedef {import('./types.js').Quantity} Quantity */
/** @template T @typedef {import('./types.js').Result<T>} Result */

/**
 * `a + b%` and `a - b%` mean a x (1 +/- b/100); anywhere else `b%` is b / 100.
 * @param {Node} node
 * @returns {Result<Quantity>}
 */
export function evaluateNode(node) {
  switch (node.k) {
    case 'q':
      return ok(node.q);
    case 'group':
      return evaluateNode(node.e);
    case 'neg': {
      const e = evaluateNode(node.e);
      return e.ok ? ok(neg(e.value)) : e;
    }
    case 'post': {
      const e = evaluateNode(node.e);
      if (!e.ok) return e;
      return node.f === 'sq' ? sq(e.value) : percent(e.value);
    }
    case 'func': {
      const e = evaluateNode(node.e);
      if (!e.ok) return e;
      return node.f === 'sqrt' ? sqrt(e.value) : recip(e.value);
    }
    case 'bin': {
      const l = evaluateNode(node.l);
      if (!l.ok) return l;
      if ((node.op === '+' || node.op === '-') && node.r.k === 'post' && node.r.f === 'pct') {
        const b = evaluateNode(node.r.e);
        return b.ok ? addPercent(l.value, b.value, node.op === '+' ? 1 : -1) : b;
      }
      const r = evaluateNode(node.r);
      if (!r.ok) return r;
      switch (node.op) {
        case '+':
          return add(l.value, r.value);
        case '-':
          return sub(l.value, r.value);
        case '*':
          return mul(l.value, r.value);
        case '/':
          return div(l.value, r.value);
      }
    }
  }
}

/**
 * @param {readonly Token[]} tokens
 * @returns {Result<Quantity>}
 */
export function evaluateTokens(tokens) {
  const tree = parse(tokens);
  return tree.ok ? evaluateNode(tree.value) : tree;
}

/**
 * Convenience for keyboard-style text such as `12' 7 3/8" + 2 yd`.
 * @param {string} text
 * @returns {Result<Quantity>}
 */
export function evaluateText(text) {
  const tokens = textToTokens(text);
  return tokens.ok ? evaluateTokens(tokens.value) : tokens;
}
