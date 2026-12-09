// @ts-check
// Rounding of inch values to 1/2..1/64, reduction, and the rounding error.
// Pure functions; no DOM.

import { ok, err } from './types.js';

/** @typedef {import('./types.js').FractionPrecision} FractionPrecision */
/** @template T @typedef {import('./types.js').Result<T>} Result */
/** @typedef {import('./types.js').RoundedInches} RoundedInches */
/** @typedef {import('./types.js').RoundingError} RoundingError */

const MINUS = '−';

/** Errors smaller than this (in inches) are float noise from trig and metric division. */
const NOISE = 1e-9;

/** @type {readonly FractionPrecision[]} */
export const PRECISIONS = Object.freeze(/** @type {FractionPrecision[]} */ ([2, 4, 8, 16, 32, 64]));

/**
 * @param {unknown} n
 * @returns {n is FractionPrecision}
 */
export function isFractionPrecision(n) {
  return typeof n === 'number' && PRECISIONS.some((p) => p === n);
}

/**
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function gcd(a, b) {
  let x = a;
  let y = b;
  while (y !== 0) {
    [x, y] = [y, x % y];
  }
  return x;
}

/**
 * Nearest integer to a non-negative number, ties toward zero.
 * @param {number} x
 * @returns {number}
 */
function nearestTowardZero(x) {
  const n = Math.floor(x);
  return x - n > 0.5 ? n + 1 : n;
}

/**
 * Round to the nearest 1/precision inch (ties toward zero) and reduce the fraction.
 * Whole inches carry, so 11.99" at 1/16 is 12" and not 11 16/16".
 * @param {number} inches finite
 * @param {FractionPrecision} precision
 * @returns {RoundedInches}
 */
export function roundInches(inches, precision) {
  const steps = nearestTowardZero(Math.abs(inches) * precision);
  const whole = Math.floor(steps / precision);
  const rem = steps - whole * precision;
  const g = rem === 0 ? 1 : gcd(rem, precision);
  const num = rem === 0 ? 0 : rem / g;
  const den = rem === 0 ? 1 : precision / g;
  const negative = inches < 0 && steps > 0;
  return { negative, whole, num, den, shown: (negative ? -steps : steps) / precision };
}

/**
 * Text for the rounded length without a unit mark: "7 15/16", "3/8", "12", "0". Negative values
 * are prefixed with a minus sign.
 * @param {RoundedInches} r
 * @returns {string}
 */
export function formatRounded(r) {
  const parts = [];
  if (r.whole > 0 || r.num === 0) parts.push(String(r.whole));
  if (r.num > 0) parts.push(`${r.num}/${r.den}`);
  return (r.negative ? MINUS : '') + parts.join(' ');
}

/**
 * Error = actual - shown, as a signed fraction with denominator 4 x precision, rounded to nearest
 * (ties toward zero) and reduced. Returns null when |error| < 1e-9 (counts as zero). A larger error
 * that rounds to zero is reported as "less than 1/(4 x precision)".
 * @param {number} actual inches
 * @param {number} shown inches, as displayed
 * @param {FractionPrecision} precision
 * @returns {RoundingError | null}
 */
export function roundingError(actual, shown, precision) {
  const error = actual - shown;
  if (Math.abs(error) < NOISE) return null;
  const den = 4 * precision;
  const negative = error < 0;
  const k = nearestTowardZero(Math.abs(error) * den);
  if (k === 0) return { negative, lessThan: true, num: 1, den };
  const g = gcd(k, den);
  return { negative, lessThan: false, num: k / g, den: den / g };
}

/**
 * `+1/32"`, `+<1/64"`, or with a minus sign for negative errors. `mark` is the unit mark that ends
 * the text: an inch mark for a length, empty for a plain number shown as a fraction.
 * @param {RoundingError} e
 * @param {string} [mark]
 * @returns {string}
 */
export function formatRoundingError(e, mark = '"') {
  return `${e.negative ? MINUS : '+'}${e.lessThan ? '<' : ''}${e.num}/${e.den}${mark}`;
}

/**
 * Validates text typed for a quick-fraction key: a proper fraction whose denominator is one of the
 * selectable precisions (2, 4, 8, 16, 32, 64). Returns it reduced.
 * @param {string} text
 * @param {readonly string[]} existing fractions already on the keypad
 * @returns {Result<string>}
 */
export function parseQuickFraction(text, existing) {
  const m = /^(\d+)\s*\/\s*(\d+)$/.exec(text.trim());
  if (!m) return err('Enter a fraction like 3/8');
  const [num, den] = [Number(m[1]), Number(m[2])];
  if (den < 1 || (den & (den - 1)) !== 0) return err('The denominator must be a power of two');
  if (!PRECISIONS.some((p) => p === den)) return err('The denominator must be 2, 4, 8, 16, 32 or 64');
  if (num < 1 || num >= den) return err('The numerator must be at least 1 and smaller than the denominator');
  const g = gcd(num, den);
  const reduced = `${num / g}/${den / g}`;
  return existing.includes(reduced) ? err(`${reduced} is already on the keypad`) : ok(reduced);
}
