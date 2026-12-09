// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatQuantity, availableFormats, nextFormat, keyCycle, nextKeyFormat } from '../js/core/format.js';
import { PRECISIONS } from '../js/core/fraction.js';
import { evaluateText } from '../js/core/evaluate.js';
import { value } from './helpers.js';

/** @typedef {import('../js/core/types.js').DisplayFormat} DisplayFormat */
/** @typedef {import('../js/core/types.js').FractionPrecision} FractionPrecision */

const MINUS = '−';

/**
 * @param {number} v
 * @param {number} dim
 * @param {DisplayFormat} f
 * @param {FractionPrecision} [p]
 */
function fmt(v, dim, f, p = 16) {
  return formatQuantity({ value: v, dim }, f, p);
}

describe('length in ft-in-frac', () => {
  it('feet, inches and fraction', () => {
    assert.deepEqual(fmt(151.375, 1, 'ftInFrac'), { text: `12' 7 3/8"`, error: null });
    assert.deepEqual(fmt(144, 1, 'ftInFrac'), { text: `12' 0"`, error: null });
    assert.deepEqual(fmt(12.375, 1, 'ftInFrac'), { text: `1' 0 3/8"`, error: null });
  });
  it('under a foot omits the feet', () => {
    assert.deepEqual(fmt(7.5, 1, 'ftInFrac'), { text: '7 1/2"', error: null });
    assert.deepEqual(fmt(0.0625, 1, 'ftInFrac'), { text: '1/16"', error: null });
    assert.deepEqual(fmt(0, 1, 'ftInFrac'), { text: '0"', error: null });
  });
  it('11.99" at 1/16 carries to 1\' 0"', () => {
    assert.deepEqual(fmt(11.99, 1, 'ftInFrac'), { text: `1' 0"`, error: MINUS + '1/64"' });
    assert.deepEqual(fmt(143.99, 1, 'ftInFrac'), { text: `12' 0"`, error: MINUS + '1/64"' });
  });
  it('7.96875" at 1/16 is 7 15/16" with +1/32"', () => {
    assert.deepEqual(fmt(7.96875, 1, 'ftInFrac'), { text: '7 15/16"', error: '+1/32"' });
  });
  it('7.512 and 7.505 at 1/16', () => {
    assert.deepEqual(fmt(7.512, 1, 'ftInFrac'), { text: '7 1/2"', error: '+1/64"' });
    assert.deepEqual(fmt(7.505, 1, 'ftInFrac'), { text: '7 1/2"', error: '+<1/64"' });
  });
  it('negative lengths', () => {
    assert.deepEqual(fmt(-151.375, 1, 'ftInFrac'), { text: MINUS + `12' 7 3/8"`, error: null });
    assert.deepEqual(fmt(-0.001, 1, 'ftInFrac'), { text: '0"', error: MINUS + '<1/64"' });
  });
  it('input 5/11" displays as a power-of-two rounding with its error', () => {
    const q = value(evaluateText('5/11"'));
    const f = formatQuantity(q, 'ftInFrac', 16);
    assert.deepEqual(f, { text: '7/16"', error: '+1/64"' });
  });
  it('a 3-4-5 hypotenuse has no error', () => {
    assert.deepEqual(fmt(Math.hypot(3, 4), 1, 'ftInFrac'), { text: '5"', error: null });
  });
  it('honours precision', () => {
    assert.deepEqual(fmt(7.96875, 1, 'ftInFrac', 2), { text: '8"', error: MINUS + '<1/8"' });
    assert.deepEqual(fmt(7.96875, 1, 'ftInFrac', 32), { text: '7 31/32"', error: null });
    assert.deepEqual(fmt(7.2, 1, 'ftInFrac', 4), { text: '7 1/4"', error: MINUS + '1/16"' });
  });
  it('every precision shows only the reduced power-of-two denominators it allows', () => {
    for (const p of PRECISIONS) {
      for (let n = 0; n <= p; n++) {
        const text = fmt(3 + n / p, 1, 'inFrac', p).text;
        const m = /\d+\/(\d+)/.exec(text);
        if (m) {
          const den = Number(m[1]);
          assert.ok(den <= p && (den & (den - 1)) === 0, `${text}@${p}`);
        }
      }
    }
  });
});

describe('length in other formats', () => {
  it('in-frac', () => {
    assert.deepEqual(fmt(151.375, 1, 'inFrac'), { text: '151 3/8"', error: null });
    assert.deepEqual(fmt(0.0625, 1, 'inFrac'), { text: '1/16"', error: null });
    assert.deepEqual(fmt(7.96875, 1, 'inFrac'), { text: '7 15/16"', error: '+1/32"' });
    assert.deepEqual(fmt(-7.5, 1, 'inFrac'), { text: MINUS + '7 1/2"', error: null });
  });
  it('decimal feet and inches never show a fraction error', () => {
    assert.deepEqual(fmt(151.375, 1, 'decFt'), { text: '12.6146 ft', error: null });
    assert.deepEqual(fmt(144, 1, 'decFt'), { text: '12 ft', error: null });
    assert.deepEqual(fmt(7.5, 1, 'decIn'), { text: '7.5 in', error: null });
    assert.deepEqual(fmt(5 / 11, 1, 'decIn'), { text: '0.4545 in', error: null });
    assert.deepEqual(fmt(-7.5, 1, 'decIn'), { text: MINUS + '7.5 in', error: null });
  });
  it('metric is millimetres', () => {
    assert.deepEqual(fmt(1, 1, 'metric'), { text: '25.4 mm', error: null });
    assert.deepEqual(fmt(7.5, 1, 'metric'), { text: '190.5 mm', error: null });
    assert.deepEqual(fmt(1 / 64, 1, 'metric'), { text: '0.4 mm', error: null });
    assert.deepEqual(fmt(144, 1, 'metric'), { text: '3657.6 mm', error: null });
  });
  it('decimal formats ignore the precision setting', () => {
    for (const p of PRECISIONS) {
      assert.deepEqual(fmt(7.2, 1, 'decIn', p), { text: '7.2 in', error: null });
    }
  });
  it('a value that rounds to zero decimals has no minus sign', () => {
    assert.equal(fmt(-0.00001, 1, 'decIn').text, '0 in');
  });
});

describe('area and volume, dims 2 and 3', () => {
  it('area: ft-in-frac and dec ft show ft2, in-frac and dec in show in2, metric shows m2', () => {
    assert.deepEqual(fmt(144, 2, 'ftInFrac'), { text: '1 ft²', error: null });
    assert.deepEqual(fmt(144, 2, 'decFt'), { text: '1 ft²', error: null });
    assert.deepEqual(fmt(216, 2, 'decFt'), { text: '1.5 ft²', error: null });
    assert.deepEqual(fmt(144, 2, 'inFrac'), { text: '144 in²', error: null });
    assert.deepEqual(fmt(144.5, 2, 'decIn'), { text: '144.5 in²', error: null });
    assert.deepEqual(fmt(1 / 0.0254 ** 2, 2, 'metric'), { text: '1 m²', error: null });
  });
  it('volume', () => {
    assert.deepEqual(fmt(1728, 3, 'ftInFrac'), { text: '1 ft³', error: null });
    assert.deepEqual(fmt(1728 * 27, 3, 'decFt'), { text: '27 ft³', error: null });
    assert.deepEqual(fmt(1728, 3, 'inFrac'), { text: '1728 in³', error: null });
    assert.deepEqual(fmt(1 / 0.0254 ** 3, 3, 'metric'), { text: '1 m³', error: null });
  });
  it('12 ft x 12 ft from the evaluator is 144 ft2', () => {
    const q = value(evaluateText(`12' × 12'`));
    assert.deepEqual(formatQuantity(q, 'ftInFrac', 16), { text: '144 ft²', error: null });
  });
  it('other dimensions get a superscript exponent', () => {
    assert.deepEqual(fmt(0.25, -1, 'inFrac'), { text: '0.25 in⁻¹', error: null });
    assert.deepEqual(fmt(0.25, -1, 'ftInFrac'), { text: '3 ft⁻¹', error: null });
    assert.deepEqual(fmt(20736, 4, 'inFrac'), { text: '20736 in⁴', error: null });
  });
});

describe('scalars', () => {
  it('show as fractions under the fraction formats, whole plus fraction, with no inch mark', () => {
    for (const f of /** @type {DisplayFormat[]} */ (['ftInFrac', 'inFrac'])) {
      assert.deepEqual(fmt(0.25, 0, f), { text: '1/4', error: null });
      assert.deepEqual(fmt(2.5, 0, f), { text: '2 1/2', error: null });
      assert.deepEqual(fmt(12, 0, f), { text: '12', error: null });
      assert.deepEqual(fmt(0, 0, f), { text: '0', error: null });
      assert.deepEqual(fmt(-4, 0, f), { text: MINUS + '4', error: null });
      assert.deepEqual(fmt(-2.5, 0, f), { text: MINUS + '2 1/2', error: null });
    }
  });
  it('10 / 3 at 1/16 is 3 5/16 with error +1/64 and no inch mark', () => {
    assert.deepEqual(fmt(10 / 3, 0, 'ftInFrac'), { text: '3 5/16', error: '+1/64' });
    assert.deepEqual(fmt(10 / 3, 0, 'inFrac'), { text: '3 5/16', error: '+1/64' });
  });
  it('the error is always a fraction: a tiny value is 0 with a less-than error', () => {
    assert.deepEqual(fmt(0.001, 0, 'ftInFrac'), { text: '0', error: '+<1/64' });
    assert.deepEqual(fmt(-1 / 3, 0, 'ftInFrac', 8), { text: MINUS + '3/8', error: '+1/32' });
  });
  it('follow the precision and round ties toward zero', () => {
    assert.deepEqual(fmt(0.3, 0, 'ftInFrac', 4), { text: '1/4', error: '+1/16' });
    assert.deepEqual(fmt(0.625, 0, 'ftInFrac', 4), { text: '1/2', error: '+1/8' });
  });
  it('stay decimal under dec ft, dec in and metric', () => {
    for (const f of /** @type {DisplayFormat[]} */ (['decFt', 'decIn', 'metric'])) {
      assert.deepEqual(fmt(2.5, 0, f), { text: '2.5', error: null });
      assert.deepEqual(fmt(1 / 3, 0, f), { text: '0.333333', error: null });
      assert.deepEqual(fmt(-4, 0, f), { text: MINUS + '4', error: null });
    }
  });
});

describe('never NaN or Infinity text', () => {
  it('non-finite input and out-of-range exponents give a message', () => {
    assert.equal(fmt(NaN, 1, 'ftInFrac').text, 'Error');
    assert.equal(fmt(Infinity, 0, 'decIn').text, 'Error');
    assert.equal(fmt(1, -400, 'decFt').text, 'Out of range');
  });
});

describe('cycling formats', () => {
  it('a length cycles through all five in order and wraps', () => {
    assert.deepEqual(availableFormats(1), ['ftInFrac', 'inFrac', 'decFt', 'decIn', 'metric']);
    /** @type {DisplayFormat} */
    let f = 'ftInFrac';
    /** @type {DisplayFormat[]} */
    const seen = [f];
    for (let i = 0; i < 5; i++) {
      f = nextFormat(1, f);
      seen.push(f);
    }
    assert.deepEqual(seen, ['ftInFrac', 'inFrac', 'decFt', 'decIn', 'metric', 'ftInFrac']);
  });
  it('area and volume skip formats that would repeat', () => {
    for (const dim of [2, 3]) {
      assert.deepEqual(availableFormats(dim), ['ftInFrac', 'inFrac', 'metric']);
      assert.equal(nextFormat(dim, 'ftInFrac'), 'inFrac');
      assert.equal(nextFormat(dim, 'inFrac'), 'metric');
      assert.equal(nextFormat(dim, 'metric'), 'ftInFrac');
    }
  });
  it('a default of dec ft or dec in on an area joins the cycle at its equivalent', () => {
    assert.equal(nextFormat(2, 'decFt'), 'inFrac');
    assert.equal(nextFormat(2, 'decIn'), 'metric');
  });
  it('scalars toggle between fraction and decimal', () => {
    assert.deepEqual(availableFormats(0), ['ftInFrac', 'decFt']);
    assert.equal(nextFormat(0, 'ftInFrac'), 'decFt');
    assert.equal(nextFormat(0, 'decFt'), 'ftInFrac');
  });
  it('a scalar in inFrac, decIn or metric joins the toggle at its equivalent', () => {
    assert.equal(nextFormat(0, 'inFrac'), 'decFt');
    assert.equal(nextFormat(0, 'decIn'), 'ftInFrac');
    assert.equal(nextFormat(0, 'metric'), 'ftInFrac');
  });
  it('the two scalar formats read differently', () => {
    const texts = availableFormats(0).map((f) => formatQuantity({ value: 0.25, dim: 0 }, f, 16).text);
    assert.deepEqual(texts, ['1/4', '0.25']);
  });
  it('each cycled text is distinct for areas', () => {
    const q = { value: 1000, dim: 2 };
    const texts = availableFormats(2).map((f) => formatQuantity(q, f, 16).text);
    assert.equal(new Set(texts).size, texts.length);
  });
  it('cycling is re-formatting only: the quantity is untouched and every format reads the same value', () => {
    const q = Object.freeze({ value: 150, dim: 1 });
    const texts = availableFormats(q.dim).map((f) => formatQuantity(q, f, 16).text);
    assert.deepEqual(texts, [`12' 6"`, '150"', '12.5 ft', '150 in', '3810 mm']);
    assert.deepEqual(q, { value: 150, dim: 1 });
  });
});

describe('the a⇄b key cycle', () => {
  it('a length goes ft-in-fraction, inch-fraction, decimal feet, back', () => {
    assert.deepEqual(keyCycle(1), ['ftInFrac', 'inFrac', 'decFt']);
    assert.equal(nextKeyFormat(1, 'ftInFrac'), 'inFrac');
    assert.equal(nextKeyFormat(1, 'inFrac'), 'decFt');
    assert.equal(nextKeyFormat(1, 'decFt'), 'ftInFrac');
  });
  it('a length in a format outside the cycle goes to the first', () => {
    assert.equal(nextKeyFormat(1, 'decIn'), 'ftInFrac');
    assert.equal(nextKeyFormat(1, 'metric'), 'ftInFrac');
  });
  it('a scalar toggles fraction and decimal', () => {
    assert.deepEqual(keyCycle(0), ['ftInFrac', 'decFt']);
    assert.equal(nextKeyFormat(0, 'ftInFrac'), 'decFt');
    assert.equal(nextKeyFormat(0, 'decFt'), 'ftInFrac');
    assert.equal(nextKeyFormat(0, 'metric'), 'ftInFrac');
  });
  it('an area or volume goes ft to in and back (ft² to in², ft³ to in³)', () => {
    for (const dim of [2, 3]) {
      assert.deepEqual(keyCycle(dim), ['ftInFrac', 'inFrac']);
      assert.equal(nextKeyFormat(dim, 'ftInFrac'), 'inFrac');
      assert.equal(nextKeyFormat(dim, 'inFrac'), 'ftInFrac');
      assert.equal(nextKeyFormat(dim, 'metric'), 'ftInFrac');
    }
  });
  it('an area whose default is dec ft or dec in joins at the equivalent, so the press always changes the text', () => {
    assert.equal(nextKeyFormat(2, 'decFt'), 'inFrac');
    assert.equal(nextKeyFormat(2, 'decIn'), 'ftInFrac');
  });
  it('every format in a key cycle is one of the dimension’s available formats', () => {
    for (const dim of [-1, 0, 1, 2, 3, 4]) {
      for (const f of keyCycle(dim)) assert.ok(availableFormats(dim).includes(f), `${dim} ${f}`);
    }
  });
});
