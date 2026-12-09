// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRECISIONS,
  isFractionPrecision,
  roundInches,
  formatRounded,
  roundingError,
  formatRoundingError,
  parseQuickFraction,
} from '../js/core/fraction.js';
import { must, value, message } from './helpers.js';

/** @typedef {import('../js/core/types.js').FractionPrecision} FractionPrecision */

/**
 * Round and format in one step, returning the displayed text and the error text.
 * @param {number} inches
 * @param {FractionPrecision} precision
 */
function show(inches, precision) {
  const r = roundInches(inches, precision);
  const e = roundingError(inches, r.shown, precision);
  return { text: formatRounded(r), error: e ? formatRoundingError(e) : null };
}

describe('precision set', () => {
  it('is 1/2 through 1/64', () => {
    assert.deepEqual([...PRECISIONS], [2, 4, 8, 16, 32, 64]);
  });
  it('isFractionPrecision accepts only the six precisions', () => {
    for (const p of PRECISIONS) assert.equal(isFractionPrecision(p), true);
    for (const bad of [0, 1, 3, 12, 16.5, 128, -16, NaN, '16', null, undefined]) {
      assert.equal(isFractionPrecision(bad), false, String(bad));
    }
  });
});

describe('rounding at every precision', () => {
  for (const p of PRECISIONS) {
    it(`1/${p}: exact multiples display without error and reduced`, () => {
      for (let n = 0; n <= 3 * p; n++) {
        const inches = n / p;
        const r = roundInches(inches, p);
        assert.equal(r.shown, inches);
        assert.equal(roundingError(inches, r.shown, p), null);
        const whole = Math.floor(n / p);
        const rem = n % p;
        assert.equal(r.whole, whole);
        if (rem === 0) {
          assert.equal(r.num, 0);
          assert.equal(r.den, 1);
        } else {
          assert.equal(r.num * p, rem * r.den, `value ${n}/${p} not preserved`);
          assert.equal(gcd(r.num, r.den), 1, `${r.num}/${r.den} is not reduced`);
        }
      }
    });

    it(`1/${p}: a quarter step above a multiple rounds down, three quarters rounds up`, () => {
      const base = 5;
      const below = roundInches(base + 0.25 / p, p);
      assert.equal(below.shown, base);
      const above = roundInches(base + 0.75 / p, p);
      assert.equal(above.shown, base + 1 / p);
    });

    it(`1/${p}: denominators are powers of two no larger than ${p}`, () => {
      for (let i = 0; i < 2000; i++) {
        const inches = (i * 0.0137) % 200;
        const r = roundInches(inches, p);
        assert.ok(r.den >= 1 && r.den <= p);
        assert.equal(r.den & (r.den - 1), 0, `den ${r.den} for ${inches}@1/${p}`);
        assert.ok(Math.abs(r.shown - inches) <= 0.5 / p + 1e-12);
      }
    });
  }

  it('reduces 8/16 to 1/2, 12/16 to 3/4, 4/64 to 1/16', () => {
    assert.equal(formatRounded(roundInches(0.5, 16)), '1/2');
    assert.equal(formatRounded(roundInches(0.75, 16)), '3/4');
    assert.equal(formatRounded(roundInches(0.0625, 64)), '1/16');
  });
});

describe('spec examples', () => {
  it('0.0625" at 1/16 is 1/16 with no error', () => {
    assert.deepEqual(show(0.0625, 16), { text: '1/16', error: null });
  });
  it('7.96875" at 1/16 is 7 15/16 with +1/32', () => {
    assert.deepEqual(show(7.96875, 16), { text: '7 15/16', error: '+1/32"' });
  });
  it('7.512" at 1/16 is 7 1/2 with +1/64', () => {
    assert.deepEqual(show(7.512, 16), { text: '7 1/2', error: '+1/64"' });
  });
  it('7.505" at 1/16 is 7 1/2 with +<1/64', () => {
    assert.deepEqual(show(7.505, 16), { text: '7 1/2', error: '+<1/64"' });
  });
  it('a negative non-zero error uses a minus sign', () => {
    const e = show(7.488, 16);
    assert.deepEqual(e, { text: '7 1/2', error: '−' + '1/64"' });
    assert.deepEqual(show(7.495, 16), { text: '7 1/2', error: '−<1/64"' });
  });
  it('5/11" never yields an 11th: it displays as a 1/16 rounding', () => {
    const inches = 5 / 11;
    const shown = show(inches, 16);
    assert.equal(shown.text, '7/16');
    assert.ok(!shown.text.includes('11'));
    assert.notEqual(shown.error, null);
  });
  it('a solver-style 3-4-5 hypotenuse of 5 inches shows no error', () => {
    assert.deepEqual(show(Math.hypot(3, 4), 16), { text: '5', error: null });
  });
});

describe('tie rule: toward zero', () => {
  it('rounds the half step down for positive values', () => {
    assert.equal(roundInches(7.96875, 16).shown, 7.9375);
    assert.equal(roundInches(0.25 + 1 / 32, 16).shown, 0.25);
    assert.equal(roundInches(0.5, 2).shown, 0.5);
  });
  it('rounds the half step up toward zero for negative values', () => {
    const r = roundInches(-7.96875, 16);
    assert.equal(r.shown, -7.9375);
    assert.equal(r.negative, true);
    assert.equal(formatRounded(r), '−' + '7 15/16');
  });
  it('error ties also go toward zero: an error of exactly half of 1/64 shows <', () => {
    const e = must(roundingError(7.5 + 1 / 128, 7.5, 16));
    assert.equal(e.lessThan, true);
    assert.equal(formatRoundingError(e), '+<1/64"');
  });
});

describe('error rule', () => {
  it('uses denominator 4 x precision, reduced', () => {
    assert.equal(formatRoundingError(must(roundingError(7.5 + 3 / 128, 7.5, 32))), '+3/128"');
    assert.equal(formatRoundingError(must(roundingError(1 + 1 / 256, 1, 64))), '+1/256"');
    assert.equal(formatRoundingError(must(roundingError(1 + 3 / 32, 1, 2))), '+1/8"');
  });
  it('ignores float noise below 1e-9', () => {
    assert.equal(roundingError(7.5 + 1e-10, 7.5, 16), null);
    assert.equal(roundingError(7.5 - 1e-10, 7.5, 16), null);
    assert.notEqual(roundingError(7.5 + 1e-6, 7.5, 16), null);
  });
  it('metric division noise (25.4 mm round trip) is not an error', () => {
    const inches = (127 / 25.4) * 1;
    const r = roundInches(inches, 16);
    assert.equal(roundingError(inches, r.shown, 16), null);
  });
});

describe('zero, carry, negatives', () => {
  it('zero', () => {
    const r = roundInches(0, 16);
    assert.deepEqual(r, { negative: false, whole: 0, num: 0, den: 1, shown: 0 });
    assert.equal(formatRounded(r), '0');
  });
  it('a tiny value rounds to 0 with a < error', () => {
    const r = roundInches(0.001, 16);
    assert.equal(formatRounded(r), '0');
    assert.equal(formatRoundingError(must(roundingError(0.001, r.shown, 16))), '+<1/64"');
  });
  it('a tiny negative value rounds to 0 without a minus sign', () => {
    const r = roundInches(-0.001, 16);
    assert.equal(r.negative, false);
    assert.equal(formatRounded(r), '0');
    assert.equal(formatRoundingError(must(roundingError(-0.001, r.shown, 16))), '−<1/64"');
  });
  it('carries into the next whole inch', () => {
    const r = roundInches(11.99, 16);
    assert.equal(r.whole, 12);
    assert.equal(r.num, 0);
    assert.equal(formatRounded(r), '12');
  });
  it('whole-only and fraction-only text', () => {
    assert.equal(formatRounded(roundInches(7, 16)), '7');
    assert.equal(formatRounded(roundInches(0.375, 16)), '3/8');
    assert.equal(formatRounded(roundInches(7.375, 16)), '7 3/8');
  });
  it('large values stay exact', () => {
    assert.equal(formatRounded(roundInches(123456.5, 16)), '123456 1/2');
  });
});

/** @param {number} a @param {number} b @returns {number} */
function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

describe('parseQuickFraction', () => {
  it('accepts a proper fraction with a power-of-two denominator and returns it reduced', () => {
    assert.equal(value(parseQuickFraction('3/8', [])), '3/8');
    assert.equal(value(parseQuickFraction(' 5 / 16 ', [])), '5/16');
    assert.equal(value(parseQuickFraction('4/8', [])), '1/2');
    assert.equal(value(parseQuickFraction('63/64', [])), '63/64');
  });
  it('rejects non-power-of-two denominators', () => {
    assert.match(message(parseQuickFraction('1/3', [])), /power of two/);
    assert.match(message(parseQuickFraction('5/11', [])), /power of two/);
  });
  it('rejects denominators outside 2..64', () => {
    assert.match(message(parseQuickFraction('1/1', [])), /2, 4, 8, 16, 32 or 64/);
    assert.match(message(parseQuickFraction('1/128', [])), /2, 4, 8, 16, 32 or 64/);
  });
  it('rejects improper, zero and malformed fractions', () => {
    assert.match(message(parseQuickFraction('9/8', [])), /smaller/);
    assert.match(message(parseQuickFraction('0/8', [])), /smaller|at least/);
    assert.match(message(parseQuickFraction('3 8', [])), /like 3\/8/);
    assert.match(message(parseQuickFraction('', [])), /like 3\/8/);
    assert.match(message(parseQuickFraction('0.5', [])), /like 3\/8/);
  });
  it('rejects a fraction already in the list, including its unreduced form', () => {
    assert.match(message(parseQuickFraction('1/2', ['1/2', '1/4'])), /already/);
    assert.match(message(parseQuickFraction('2/4', ['1/2'])), /already/);
  });
});
