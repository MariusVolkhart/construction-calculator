// @ts-check
import assert from 'node:assert/strict';

/**
 * @typedef {import('../js/core/types.js').Quantity} Quantity
 */

/**
 * Unwrap a Result, failing the test with the error message if it is not ok.
 * @template T
 * @param {import('../js/core/types.js').Result<T>} r
 * @returns {T}
 */
export function value(r) {
  if (!r.ok) {
    assert.fail(`expected ok result, got error: ${r.error}`);
  }
  return r.value;
}

/**
 * Unwrap the error message of a Result, failing the test if it is ok.
 * @param {import('../js/core/types.js').Result<unknown>} r
 * @returns {string}
 */
export function message(r) {
  if (r.ok) {
    assert.fail(`expected error result, got value: ${JSON.stringify(r.value)}`);
  }
  return r.error;
}

/**
 * @param {number} actual
 * @param {number} expected
 * @param {number} [tolerance] absolute tolerance, default 1e-9
 * @param {string} [what]
 */
export function closeTo(actual, expected, tolerance = 1e-9, what = '') {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${what} expected ${expected} +/- ${tolerance}, got ${actual}`,
  );
}

/**
 * @param {number} actual
 * @param {number} expected
 * @param {number} [relative] relative tolerance, default 1e-12
 * @param {string} [what]
 */
export function closeRel(actual, expected, relative = 1e-12, what = '') {
  const scale = Math.max(Math.abs(expected), Number.MIN_VALUE);
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= relative * scale,
    `${what} expected ${expected} (rel ${relative}), got ${actual}`,
  );
}

/**
 * Fail the test unless the value is neither null nor undefined.
 * @template T
 * @param {T | null | undefined} v
 * @returns {T}
 */
export function must(v) {
  if (v === null || v === undefined) {
    assert.fail('expected a value, got ' + String(v));
  }
  return v;
}
