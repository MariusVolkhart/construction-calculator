// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  textToTokens,
  tokensToText,
  isFractionBar,
  quickFractionTokens,
} from '../js/core/tokens.js';
import { parse } from '../js/core/parser.js';
import { evaluateText, evaluateTokens, evaluateNode } from '../js/core/evaluate.js';
import { value, message, closeRel } from './helpers.js';

/** @typedef {import('../js/core/types.js').Token} Token */

/**
 * @param {string} text
 * @returns {Token[]}
 */
function toks(text) {
  return value(textToTokens(text));
}

/**
 * Evaluate text and return value and dim.
 * @param {string} text
 */
function ev(text) {
  return value(evaluateText(text));
}

/**
 * @param {string} text
 * @param {number} inches
 * @param {number} dim
 */
function expectQty(text, inches, dim) {
  const q = ev(text);
  closeRel(q.value, inches, 1e-12, text);
  assert.equal(q.dim, dim, `${text}: dim`);
}

describe('textToTokens', () => {
  it('maps characters to tokens', () => {
    assert.deepEqual(toks(`12' 7 3/8"`), [
      { t: 'digit', d: '1' },
      { t: 'digit', d: '2' },
      { t: 'unit', u: 'ft' },
      { t: 'space' },
      { t: 'digit', d: '7' },
      { t: 'space' },
      { t: 'digit', d: '3' },
      { t: 'frac' },
      { t: 'digit', d: '8' },
      { t: 'unit', u: 'in' },
    ]);
  });
  it('keyboard / is the fraction bar and the division sign is the operator', () => {
    assert.deepEqual(toks('6/4'), [{ t: 'digit', d: '6' }, { t: 'frac' }, { t: 'digit', d: '4' }]);
    assert.deepEqual(toks('6÷4'), [{ t: 'digit', d: '6' }, { t: 'op', op: '/' }, { t: 'digit', d: '4' }]);
  });
  it('accepts both ASCII and typographic operators and marks', () => {
    assert.deepEqual(toks('1+2-3*4'), toks('1+2−3×4'));
    assert.deepEqual(toks('12′'), toks("12'"));
    assert.deepEqual(toks('7″'), toks('7"'));
  });
  it('postfix, functions, parentheses', () => {
    assert.deepEqual(toks('(3²%)'), [
      { t: 'lparen' },
      { t: 'digit', d: '3' },
      { t: 'post', f: 'sq' },
      { t: 'post', f: 'pct' },
      { t: 'rparen' },
    ]);
    assert.deepEqual(toks('√(4)')[0], { t: 'func', f: 'sqrt' });
    assert.deepEqual(toks('1/x(4)')[0], { t: 'func', f: 'recip' });
    assert.match(message(textToTokens('11/x(4)')), /Unexpected character 'x'/);
  });
  it('unit words', () => {
    assert.deepEqual(toks('1 ft 2 in 3yd 4mm 5cm 6m').filter((t) => t.t === 'unit'), [
      { t: 'unit', u: 'ft' },
      { t: 'unit', u: 'in' },
      { t: 'unit', u: 'yd' },
      { t: 'unit', u: 'mm' },
      { t: 'unit', u: 'cm' },
      { t: 'unit', u: 'm' },
    ]);
  });
  it('angle mode maps marks to angle tokens', () => {
    assert.deepEqual(value(textToTokens(`30° 15' 10"`, 'angle')).filter((t) => t.t === 'angle'), [
      { t: 'angle', u: 'deg' },
      { t: 'angle', u: 'amin' },
      { t: 'angle', u: 'asec' },
    ]);
    assert.deepEqual(value(textToTokens('6 pitch', 'angle')).at(-1), { t: 'angle', u: 'pitch' });
  });
  it('rejects unknown characters with a message', () => {
    assert.match(message(textToTokens('3 $ 4')), /Unexpected character '\$'/);
    assert.match(message(textToTokens('3 q')), /Unexpected/);
    assert.match(message(textToTokens('6 pitch')), /Unexpected/);
  });
  it('empty text gives no tokens', () => {
    assert.deepEqual(toks(''), []);
  });
});

describe('tokensToText', () => {
  it('renders expression text with display operators', () => {
    assert.equal(tokensToText(toks(`12' 7 3/8" + 2 yd`)), `12' 7 3/8" + 2 yd`);
    assert.equal(tokensToText(toks('6*4-2')), '6 × 4 − 2');
    assert.equal(tokensToText(toks('6÷4')), '6 ÷ 4');
    assert.equal(tokensToText(toks('√(4)²%')), '√(4)²%');
  });
  it('keypad entry (no space tokens) still reads as mixed inches', () => {
    const keypad = /** @type {Token[]} */ ([
      { t: 'digit', d: '7' },
      { t: 'unit', u: 'in' },
      { t: 'digit', d: '3' },
      { t: 'frac' },
      { t: 'digit', d: '8' },
    ]);
    assert.equal(tokensToText(keypad), '7" 3/8');
  });
  it('neg and value tokens', () => {
    const t = /** @type {Token[]} */ ([
      { t: 'neg' },
      { t: 'value', v: { kind: 'quantity', q: { value: 96, dim: 1 }, format: 'ftInFrac' }, label: "8' 0\"" },
    ]);
    assert.equal(tokensToText(t), "−8' 0\"");
  });
  it('text round-trips through tokens for neg-free expressions', () => {
    for (const s of [`12' 7 3/8"`, '10 ÷ 2.5', '(2 + 3) × 4', '1/x(4)', '3/8"', '.5"']) {
      assert.equal(tokensToText(toks(s)), s);
    }
  });
});

describe('frac-vs-division rule (isFractionBar)', () => {
  /**
   * @param {string} text
   * @returns {boolean[]} one entry per frac token in order
   */
  function bars(text) {
    const t = toks(text);
    /** @type {boolean[]} */
    const out = [];
    t.forEach((tok, i) => {
      if (tok.t === 'frac') out.push(isFractionBar(t, i));
    });
    return out;
  }
  it('is a fraction bar in 3/8", 7" 3/8, 7 3/8, 6/4, 12\' 3/8', () => {
    assert.deepEqual(bars('3/8"'), [true]);
    assert.deepEqual(bars('7" 3/8'), [true]);
    assert.deepEqual(bars('7 3/8"'), [true]);
    assert.deepEqual(bars('6/4'), [true]);
    assert.deepEqual(bars("12' 3/8"), [true]);
    assert.deepEqual(bars("12' 7 3/8"), [true]);
    assert.deepEqual(bars('3/8 + 1/4'), [true, true]);
    assert.deepEqual(bars('(3/8)'), [true]);
  });
  it('is division in 10 / 2.5, 10/(2+3), 12\'/4, 12/3\'', () => {
    assert.deepEqual(bars('10 / 2.5'), [false]);
    assert.deepEqual(bars('10/2.5'), [false]);
    assert.deepEqual(bars('10/(2+3)'), [false]);
    assert.deepEqual(bars("12'/4"), [false]);
    assert.deepEqual(bars("12/3'"), [false]);
  });
  it('is division when the left or right side has a decimal point or other attached mark', () => {
    assert.deepEqual(bars('2.5/8'), [false]);
    assert.deepEqual(bars('.5/8'), [false]);
    assert.deepEqual(bars('10/4mm'), [false]);
    assert.deepEqual(bars('10/4²'), [false]);
    assert.deepEqual(bars('3²/8'), [false]);
    assert.deepEqual(bars('10 / 2'), [false]);
  });
  it('a denominator is never the left side of another bar', () => {
    assert.deepEqual(bars('1/2/3'), [false, false]);
    assert.deepEqual(bars('6/3/2'), [false, false]);
  });
  it('is division when a side is missing', () => {
    assert.deepEqual(bars('/4'), [false]);
    assert.deepEqual(bars('4/'), [false]);
    assert.deepEqual(bars('(4)/2'), [false]);
  });
  it('returns false for a non-frac token', () => {
    assert.equal(isFractionBar(toks('12'), 0), false);
    assert.equal(isFractionBar(toks('12'), 5), false);
  });
});

describe('quickFractionTokens', () => {
  /**
   * @param {string} before
   * @param {string} frac
   */
  function entry(before, frac) {
    const t = toks(before);
    return tokensToText([...t, ...value(quickFractionTokens(t, frac))]);
  }
  it('after an integer forms a mixed number', () => {
    assert.equal(entry('7', '1/2'), '7 1/2');
    assert.equal(entry(`12' 7`, '3/8'), `12' 7 3/8`);
    assert.equal(entry('(2+3) × 4', '1/4'), '(2 + 3) × 4 1/4');
  });
  it('after an inch mark or elsewhere emits digits frac digits', () => {
    assert.equal(entry('7"', '3/8'), '7" 3/8');
    assert.equal(entry(`12'`, '1/2'), `12' 1/2`);
    assert.equal(entry('', '1/16'), '1/16');
    assert.equal(entry('3 + ', '1/2'), '3 + 1/2');
    assert.equal(entry('(', '1/2'), '(1/2');
  });
  it('after a decimal, a denominator or a mixed number there is no extra space', () => {
    assert.equal(entry('2.5', '1/2'), '2.51/2');
    assert.equal(entry('1/2', '1/2'), '1/21/2');
    assert.equal(entry('7 3/8', '1/2'), '7 3/81/2');
    assert.equal(entry('2.5 3', '1/2'), '2.5 31/2');
  });
  it('after feet then inches (5 3) it appends a space and the fraction: 5 3 1/2', () => {
    assert.equal(entry('5 3', '1/2'), '5 3 1/2');
    assert.equal(entry('7 3', '1/2'), '7 3 1/2');
    assert.equal(entry('5 3 1', '1/2'), '5 3 11/2');
  });
  it('emits no space token when not after an integer', () => {
    assert.deepEqual(value(quickFractionTokens([], '1/2')).map((t) => t.t), ['digit', 'frac', 'digit']);
    assert.deepEqual(value(quickFractionTokens(toks('7'), '1/2')).map((t) => t.t), [
      'space',
      'digit',
      'frac',
      'digit',
    ]);
  });
  it('multi-digit fractions', () => {
    assert.equal(entry('7', '15/16'), '7 15/16');
  });
  it('rejects malformed fractions', () => {
    assert.match(message(quickFractionTokens([], 'abc')), /fraction/i);
    assert.match(message(quickFractionTokens([], '1/0')), /zero/i);
    assert.match(message(quickFractionTokens([], '1/')), /fraction/i);
  });
  it('a keypad-built mixed number evaluates correctly', () => {
    const t = toks('7');
    const all = [...t, ...value(quickFractionTokens(t, '3/8')), { t: 'unit', u: 'in' }];
    closeRel(value(evaluateTokens(/** @type {Token[]} */ (all))).value, 7.375);
  });
});

describe('measures: every form in the grammar', () => {
  it('feet-inch-fraction', () => {
    expectQty(`12' 7 3/8"`, 151.375, 1);
    expectQty(`12' 7 3/8`, 151.375, 1);
    expectQty(`12'7 3/8"`, 151.375, 1);
    expectQty(`12' 7" 3/8`, 151.375, 1);
    expectQty(`12' 7"`, 151, 1);
    expectQty(`12' 7`, 151, 1);
    expectQty(`12'7`, 151, 1);
    expectQty(`12'`, 144, 1);
    expectQty(`12' 3/8`, 144.375, 1);
    expectQty(`12' 3/8"`, 144.375, 1);
    expectQty(`0' 5"`, 5, 1);
    expectQty(`12' 7.5"`, 151.5, 1);
    expectQty(`12' 7.5`, 151.5, 1);
  });
  it('a trailing inch mark after a fraction is accepted once an inch mark precedes it', () => {
    expectQty('6" 3/8"', 6.375, 1);
    expectQty(`3' 6" 3/8"`, 42.375, 1);
    expectQty(`3' 6" 3/8`, 42.375, 1);
    expectQty('6" 3/8', 6.375, 1);
    expectQty(`3' 6 3/8"`, 42.375, 1);
    expectQty(`3' 6" + 3/8"`, 42.375, 1);
  });
  it('a space after the foot mark is ignored: 12\' 7 === 12\'7', () => {
    assert.deepEqual(ev(`12' 7`), ev(`12'7`));
    assert.deepEqual(ev(`12'   7 3/8"`), ev(`12'7 3/8"`));
  });
  it('inch forms', () => {
    expectQty('7"', 7, 1);
    expectQty('7.5"', 7.5, 1);
    expectQty('.5"', 0.5, 1);
    expectQty('0.5"', 0.5, 1);
    expectQty('7" 3/8', 7.375, 1);
    expectQty('7 3/8"', 7.375, 1);
    expectQty('3/8"', 0.375, 1);
    expectQty('0 3/8"', 0.375, 1);
    expectQty('100 in', 100, 1);
    expectQty('3 ft', 36, 1);
  });
  it('decimal feet', () => {
    expectQty("12.5'", 150, 1);
    expectQty(".25'", 3, 1);
  });
  it('yards', () => {
    expectQty('2 yd', 72, 1);
    expectQty('1.5yd', 54, 1);
  });
  it('metric converts to inches', () => {
    expectQty('25.4 mm', 1, 1);
    expectQty('2.54 cm', 1, 1);
    expectQty('0.0254 m', 1, 1);
    expectQty('1 m', 1 / 0.0254, 1);
    expectQty('300mm', 300 / 25.4, 1);
    assert.equal(ev('25.4 mm').value, 1);
  });
  it('scalars: number, mixed number, fraction', () => {
    expectQty('5', 5, 0);
    expectQty('.5', 0.5, 0);
    expectQty('7 3/8', 7.375, 0);
    expectQty('3/8', 0.375, 0);
    expectQty('6/4', 1.5, 0);
  });
  it('6/4" is a length fraction, not 6 divided by 4 inches', () => {
    expectQty('6/4"', 1.5, 1);
  });
  it('input denominators need not be powers of two', () => {
    expectQty('5/11"', 5 / 11, 1);
    expectQty('1 2/3"', 1 + 2 / 3, 1);
  });
  it('a zero denominator is a clear error', () => {
    assert.equal(message(evaluateText('3/0"')), "Fraction denominator can't be zero");
    assert.equal(message(evaluateText('5 3/0')), "Fraction denominator can't be zero");
    assert.equal(message(evaluateText(`12' 3/0`)), "Fraction denominator can't be zero");
  });
  it('huge numbers are an error, not Infinity', () => {
    assert.match(message(evaluateText('9'.repeat(400))), /too large/i);
  });
});

describe('division versus fraction in whole expressions', () => {
  it('10 / 2.5 divides', () => expectQty('10 / 2.5', 4, 0));
  it('10/(2+3) divides', () => expectQty('10/(2+3)', 2, 0));
  it("12'/4 divides", () => expectQty("12'/4", 36, 1));
  it("12/3' divides: a number over a length", () => expectQty("12/3'", 12 / 36, -1));
  it("12' / 3' is a plain number", () => expectQty("12' / 3'", 4, 0));
  it('the keypad division key always divides', () => {
    const t = /** @type {Token[]} */ ([
      { t: 'digit', d: '6' },
      { t: 'op', op: '/' },
      { t: 'digit', d: '4' },
      { t: 'unit', u: 'in' },
    ]);
    const q = value(evaluateTokens(t));
    assert.equal(q.dim, -1);
    closeRel(q.value, 1.5);
  });
  it('1/2/3 divides twice', () => expectQty('1/2/3', 1 / 6, 0));
});

describe('precedence and parentheses', () => {
  it('multiplication before addition', () => {
    expectQty('2 + 3 × 4', 14, 0);
    expectQty('2 * 3 + 4', 10, 0);
  });
  it('parentheses override', () => expectQty('(2 + 3) × 4', 20, 0));
  it('left associative', () => {
    expectQty('10 − 2 − 3', 5, 0);
    expectQty('100 ÷ 10 ÷ 5', 2, 0);
    expectQty('2 × 3 ÷ 4', 1.5, 0);
  });
  it('nested parentheses', () => expectQty('((1 + 2) × (3 + 4)) ÷ 7', 3, 0));
  it('with lengths', () => {
    expectQty(`12' + 6" × 2`, 156, 1);
    expectQty(`(12' + 6") × 2`, 300, 1);
  });
  it('auto-closes missing parentheses', () => {
    expectQty('(2 + 3', 5, 0);
    expectQty('((2 + 3) × 2', 10, 0);
    expectQty('√(16', 4, 0);
  });
  it('an unmatched closing parenthesis is an error', () => {
    assert.equal(message(evaluateText('2 + 3)')), "Unexpected ')'");
  });
});

describe('unary minus and the neg key', () => {
  it('-3^2 is -(3^2)', () => expectQty('−3²', -9, 0));
  it('negative lengths', () => expectQty("−12'", -144, 1));
  it('double sign: 2 - -3', () => {
    expectQty('2 - -3', 5, 0);
    expectQty('2 * -3', -6, 0);
  });
  it('neg token negates the operand', () => {
    const t = /** @type {Token[]} */ ([{ t: 'neg' }, { t: 'digit', d: '3' }]);
    assert.deepEqual(value(evaluateTokens(t)), { value: -3, dim: 0 });
  });
  it('neg of a mixed number', () => expectQty('−7 3/8"', -7.375, 1));
  it('a plus sign is not unary', () => assert.match(message(evaluateText('+3')), /Unexpected '\+'/));
});

describe('percent', () => {
  it('a + b% adds b percent of a', () => {
    expectQty('200 + 10%', 220, 0);
    expectQty('200 − 10%', 180, 0);
    expectQty(`12' + 10%`, 158.4, 1);
  });
  it('b% alone is b/100', () => {
    expectQty('10%', 0.1, 0);
    expectQty('50% × 200', 100, 0);
    expectQty(`12' × 10%`, 14.4, 1);
  });
  it('a parenthesised percent is just a number', () => {
    expectQty('200 + (10%)', 200.1, 0);
    expectQty('(2 + 3)%', 0.05, 0);
  });
  it('percent of a length is an error', () => {
    assert.match(message(evaluateText(`12'%`)), /plain number/i);
    assert.match(message(evaluateText(`12' + 5'%`)), /plain number/i);
  });
  it('a + b% with b a more complex term', () => expectQty('200 + 10% × 2', 200.2, 0));
});

describe('squares, roots, reciprocals', () => {
  it('x squared', () => {
    expectQty(`12'²`, 144 * 144, 2);
    expectQty('3²', 9, 0);
    expectQty('3²²', 81, 0);
    expectQty(`2'²`, 576, 2);
  });
  it('sqrt of an area is a length', () => {
    expectQty(`√(4' × 9')`, Math.sqrt(48 * 108), 1);
    expectQty(`√(12'²)`, 144, 1);
  });
  it('sqrt of a length is an error', () => {
    assert.equal(message(evaluateText(`√(12')`)), "Can't take the square root of a length");
  });
  it('sqrt needs parentheses', () => {
    assert.match(message(evaluateText('√16')), /needs/i);
  });
  it('1/x', () => {
    expectQty('1/x(4)', 0.25, 0);
    expectQty(`1/x(4')`, 1 / 48, -1);
  });
  it('1/x of zero is an error', () => {
    assert.equal(message(evaluateText('1/x(0)')), "Can't divide by zero");
  });
  it('division by zero is an error', () => {
    assert.equal(message(evaluateText('5 ÷ 0')), "Can't divide by zero");
  });
});

describe('dimension errors surface through evaluation', () => {
  it('length + bare number reads the number as inches', () => expectQty(`12' + 7`, 151, 1));
  it('length - bare number reads the number as inches', () => expectQty(`12' - 7`, 137, 1));
  it('bare number + length and bare number - length', () => {
    expectQty(`5 3/16 + 3'`, 41.1875, 1);
    expectQty(`7 - 12'`, -137, 1);
  });
  it('mixed-number sum with a feet-inch length', () => expectQty(`3' 2 1/16 + 5 3/16`, 43.25, 1));
  it('x and ÷ keep a bare number dimensionless', () => {
    expectQty(`12' × 3`, 432, 1);
    expectQty(`12' ÷ 3`, 48, 1);
  });
  it('two bare numbers stay plain numbers', () => expectQty('5 + 7', 12, 0));
  it('length + percentage is still a percentage', () => expectQty(`12' + 10%`, 158.4, 1));
  it('area + bare number is still an error', () => {
    assert.equal(message(evaluateText(`12' × 12' + 7`)), "Can't add area and number");
  });
  it('length + inches is fine', () => expectQty(`12' + 7"`, 151, 1));
  it('length + area', () => {
    assert.equal(message(evaluateText(`12' + 12'²`)), "Can't add length and area");
  });
  it('length x length = area, area x length = volume, volume / length = area', () => {
    expectQty(`12' × 12'`, 144 * 144, 2);
    expectQty(`12' × 12' × 12'`, 144 ** 3, 3);
    expectQty(`12' × 12' × 12' ÷ 12'`, 144 ** 2, 2);
  });
});

describe('register and history value tokens', () => {
  it('quantity values keep full precision and dim', () => {
    const t = /** @type {Token[]} */ ([
      { t: 'value', v: { kind: 'quantity', q: { value: 36.123456789, dim: 1 }, format: 'inFrac' }, label: 'Wall' },
      { t: 'op', op: '+' },
      { t: 'digit', d: '1' },
      { t: 'digit', d: '2' },
      { t: 'unit', u: 'in' },
    ]);
    const q = value(evaluateTokens(t));
    assert.equal(q.dim, 1);
    closeRel(q.value, 48.123456789);
  });
  it('angle registers become decimal degrees', () => {
    const t = /** @type {Token[]} */ ([
      { t: 'value', v: { kind: 'angle', rad: Math.PI / 2, format: 'deg' }, label: 'Pitch' },
    ]);
    closeRel(value(evaluateTokens(t)).value, 90);
    assert.equal(value(evaluateTokens(t)).dim, 0);
  });
});

describe('malformed input never throws and never yields NaN', () => {
  /** @type {Array<[string, RegExp]>} */
  const cases = [
    ['', /Nothing to calculate/],
    ['+', /Unexpected '\+'/],
    ['3 +', /incomplete/i],
    ['3 ×', /incomplete/i],
    ['()', /Unexpected '\)'/],
    ['(', /incomplete/i],
    ['.', /Incomplete number/],
    ['12.', /Incomplete number/],
    ['1.2.3', /Unexpected '\.'/],
    ["12''", /Unexpected '/],
    ["12' 7'", /Unexpected '/],
    ['3 3/8 5', /Unexpected/],
    ['5.5 3', /Unexpected/],
    ["5 3'", /Unexpected/],
    ['5" 3', /Unexpected/],
    ['5 3 6', /Unexpected/],
    ['"', /Unexpected/],
    ['√', /needs/i],
    ['3°', /angle/i],
  ];
  for (const [text, pattern] of cases) {
    it(`"${text}"`, () => {
      const t = textToTokens(text, text.includes('°') ? 'angle' : 'length');
      const r = evaluateTokens(value(t));
      assert.match(message(r), pattern);
    });
  }
  it('a sweep of junk is either a finite value or a message', () => {
    const pieces = ["'", '"', '/', '+', '×', '(', ')', '1', '2.5', ' ', '√', '²', '%', 'mm', '0'];
    let seed = 12345;
    for (let n = 0; n < 3000; n++) {
      let s = '';
      const len = 1 + (n % 9);
      for (let k = 0; k < len; k++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        s += pieces[seed % pieces.length];
      }
      const r = evaluateText(s);
      if (r.ok) {
        assert.ok(Number.isFinite(r.value.value), `${s} -> ${r.value.value}`);
      } else {
        assert.ok(r.error.length > 0, s);
      }
    }
  });
});

describe('a space between two bare numbers is feet then inches', () => {
  it('5 3 is 5 ft 3 in', () => {
    expectQty('5 3', 63, 1);
    expectQty('7 3', 87, 1);
    expectQty('12 7', 151, 1);
    expectQty('3 4', 40, 1);
  });
  it('5 3 + 4 6 is the same math as 5\' 3" + 4\' 6"', () => {
    expectQty('5 3 + 4 6', 117, 1);
    assert.deepEqual(ev('5 3 + 4 6'), ev(`5' 3" + 4' 6"`));
  });
  it('inches may carry a decimal, an inch mark, or a fraction', () => {
    expectQty('5 3.5', 63.5, 1);
    expectQty('5 3"', 63, 1);
    expectQty('5 3 1/2', 63.5, 1);
    expectQty('5 3 1/2"', 63.5, 1);
    expectQty('2 3"', 27, 1);
  });
  it('a space followed by a fraction is still a mixed number', () => {
    expectQty('5 3/16', 5.1875, 0);
    expectQty('6" 3/8"', 6.375, 1);
    expectQty('7 3/8"', 7.375, 1);
  });
  it('a quick-fraction after 5 3 builds 5 3 1/2', () => {
    const t = toks('5 3');
    const all = [...t, ...value(quickFractionTokens(t, '1/2'))];
    closeRel(value(evaluateTokens(all)).value, 63.5, 1e-12);
  });
  it('inside parentheses and with operators', () => {
    expectQty('(5 3) × 2', 126, 1);
    expectQty('(5 3) ÷ 3', 21, 1);
  });
});

describe('parse and evaluateNode', () => {
  it('parse returns a tree that evaluateNode evaluates', () => {
    const tree = value(parse(toks('2 + 3 × 4')));
    assert.equal(tree.k, 'bin');
    assert.deepEqual(value(evaluateNode(tree)), { value: 14, dim: 0 });
  });
  it('parse reports an error without evaluating', () => {
    assert.equal(parse(toks('2 +')).ok, false);
  });
  it('angle tokens are rejected in an expression', () => {
    const t = value(textToTokens('30°', 'angle'));
    assert.match(message(parse(t)), /angle/i);
  });
});
