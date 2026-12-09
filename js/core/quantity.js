// @ts-check
// Quantity algebra: a number plus an integer length exponent, stored in inches^dim.
// Every operation returns a Result; nothing throws and no NaN/Infinity escapes.

import { ok, err } from './types.js';

/** @typedef {import('./types.js').Quantity} Quantity */
/** @typedef {import('./types.js').Dimension} Dimension */
/** @template T @typedef {import('./types.js').Result<T>} Result */

/**
 * @param {Dimension} dim
 * @returns {string}
 */
export function dimName(dim) {
  switch (dim) {
    case 0:
      return 'number';
    case 1:
      return 'length';
    case 2:
      return 'area';
    case 3:
      return 'volume';
    case -1:
      return '1/length';
    case -2:
      return '1/area';
    case -3:
      return '1/volume';
    default:
      return `length^${dim}`;
  }
}

/**
 * @param {number} value
 * @param {Dimension} dim
 * @returns {Result<Quantity>}
 */
export function qty(value, dim) {
  if (Number.isNaN(value)) return err('Not a number');
  if (!Number.isFinite(value)) return err('Result is too large');
  return ok({ value: value + 0, dim });
}

/**
 * Dimensionless quantity from a finite number.
 * @param {number} value
 * @returns {Quantity}
 */
export function scalar(value) {
  return { value: value + 0, dim: 0 };
}

/**
 * Dimension of a sum or difference. A bare number next to a length counts as inches; the stored value
 * is already in inches^dim, so only the dimension needs reading as 1.
 * @param {Quantity} a
 * @param {Quantity} b
 * @returns {number | null} null when the operands cannot be combined
 */
function additiveDim(a, b) {
  if (a.dim === b.dim) return a.dim;
  if (a.dim === 0 && b.dim === 1) return 1;
  if (a.dim === 1 && b.dim === 0) return 1;
  return null;
}

/**
 * @param {Quantity} a
 * @param {Quantity} b
 * @returns {Result<Quantity>}
 */
export function add(a, b) {
  const dim = additiveDim(a, b);
  if (dim === null) return err(`Can't add ${dimName(a.dim)} and ${dimName(b.dim)}`);
  return qty(a.value + b.value, dim);
}

/**
 * @param {Quantity} a
 * @param {Quantity} b
 * @returns {Result<Quantity>}
 */
export function sub(a, b) {
  const dim = additiveDim(a, b);
  if (dim === null) return err(`Can't subtract ${dimName(a.dim)} and ${dimName(b.dim)}`);
  return qty(a.value - b.value, dim);
}

/**
 * @param {Quantity} a
 * @param {Quantity} b
 * @returns {Result<Quantity>}
 */
export function mul(a, b) {
  return qty(a.value * b.value, a.dim + b.dim);
}

/**
 * @param {Quantity} a
 * @param {Quantity} b
 * @returns {Result<Quantity>}
 */
export function div(a, b) {
  if (b.value === 0) return err("Can't divide by zero");
  return qty(a.value / b.value, a.dim - b.dim);
}

/**
 * @param {Quantity} a
 * @returns {Result<Quantity>}
 */
export function sq(a) {
  return qty(a.value * a.value, a.dim * 2);
}

/**
 * Square root; the dimension must be even and is halved (sqrt of an area is a length).
 * @param {Quantity} a
 * @returns {Result<Quantity>}
 */
export function sqrt(a) {
  if (a.dim % 2 !== 0) return err(`Can't take the square root of a ${dimName(a.dim)}`);
  if (a.value < 0) return err("Can't take the square root of a negative number");
  return qty(Math.sqrt(a.value), a.dim / 2);
}

/**
 * @param {Quantity} a
 * @returns {Result<Quantity>}
 */
export function recip(a) {
  if (a.value === 0) return err("Can't divide by zero");
  return qty(1 / a.value, 0 - a.dim);
}

/**
 * @param {Quantity} a
 * @returns {Quantity}
 */
export function neg(a) {
  return { value: -a.value + 0, dim: a.dim };
}

/**
 * `b%` on its own is b / 100. b must be a plain number.
 * @param {Quantity} b
 * @returns {Result<Quantity>}
 */
export function percent(b) {
  if (b.dim !== 0) return err(`Percent needs a plain number, not a ${dimName(b.dim)}`);
  return qty(b.value / 100, 0);
}

/**
 * `a + b%` is a x (1 + b/100); `a - b%` is a x (1 - b/100). b must be a plain number.
 * @param {Quantity} a
 * @param {Quantity} b
 * @param {1 | -1} sign
 * @returns {Result<Quantity>}
 */
export function addPercent(a, b, sign) {
  if (b.dim !== 0) return err(`Percent needs a plain number, not a ${dimName(b.dim)}`);
  return qty(a.value + (sign * a.value * b.value) / 100, a.dim);
}
