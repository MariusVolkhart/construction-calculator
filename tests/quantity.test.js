// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  qty,
  scalar,
  add,
  sub,
  mul,
  div,
  sq,
  sqrt,
  recip,
  neg,
  percent,
  addPercent,
  dimName,
} from '../js/core/quantity.js';
import { value, message, closeRel } from './helpers.js';

describe('construction', () => {
  it('qty keeps value and dim', () => {
    assert.deepEqual(value(qty(12, 1)), { value: 12, dim: 1 });
  });
  it('scalar is dim 0', () => {
    assert.deepEqual(scalar(3), { value: 3, dim: 0 });
  });
  it('rejects NaN and Infinity', () => {
    assert.match(message(qty(NaN, 1)), /number/i);
    assert.match(message(qty(Infinity, 1)), /too large/i);
    assert.match(message(qty(-Infinity, 0)), /too large/i);
  });
  it('normalises negative zero', () => {
    assert.equal(Object.is(value(qty(-0, 1)).value, 0), true);
  });
});

describe('dimName', () => {
  it('names dimensions', () => {
    assert.equal(dimName(0), 'number');
    assert.equal(dimName(1), 'length');
    assert.equal(dimName(2), 'area');
    assert.equal(dimName(3), 'volume');
    assert.equal(dimName(-1), '1/length');
    assert.equal(dimName(-2), '1/area');
    assert.equal(dimName(4), 'length^4');
    assert.equal(dimName(-4), 'length^-4');
  });
});

describe('addition and subtraction need equal dimensions', () => {
  it('adds same dims', () => {
    assert.deepEqual(value(add({ value: 12, dim: 1 }, { value: 7, dim: 1 })), { value: 19, dim: 1 });
    assert.deepEqual(value(add({ value: 2, dim: 2 }, { value: 3, dim: 2 })), { value: 5, dim: 2 });
    assert.deepEqual(value(add(scalar(1), scalar(2))), { value: 3, dim: 0 });
  });
  it('subtracts same dims', () => {
    assert.deepEqual(value(sub({ value: 12, dim: 3 }, { value: 7, dim: 3 })), { value: 5, dim: 3 });
  });
  it('rejects length + area', () => {
    assert.equal(message(add({ value: 1, dim: 1 }, { value: 1, dim: 2 })), "Can't add length and area");
  });
  it('rejects area - volume', () => {
    assert.equal(message(sub({ value: 1, dim: 2 }, { value: 1, dim: 3 })), "Can't subtract area and volume");
  });
  it('length + bare number reads the number as inches', () => {
    assert.deepEqual(value(add({ value: 144, dim: 1 }, scalar(7))), { value: 151, dim: 1 });
    assert.deepEqual(value(add(scalar(7), { value: 144, dim: 1 })), { value: 151, dim: 1 });
  });
  it('length - bare number and bare number - length read the number as inches', () => {
    assert.deepEqual(value(sub({ value: 144, dim: 1 }, scalar(7))), { value: 137, dim: 1 });
    assert.deepEqual(value(sub(scalar(7), { value: 144, dim: 1 })), { value: -137, dim: 1 });
  });
  it('area + bare number has no unit-mark hint', () => {
    assert.equal(message(add({ value: 1, dim: 2 }, scalar(1))), "Can't add area and number");
  });
  it('overflow is an error, not Infinity', () => {
    assert.match(message(add(scalar(Number.MAX_VALUE), scalar(Number.MAX_VALUE))), /too large/i);
  });
});

describe('dimension algebra for mul and div', () => {
  /** @type {Array<[string, number, number, number]>} */
  const table = [
    ['length x length = area', 1, 1, 2],
    ['area x length = volume', 2, 1, 3],
    ['length x area = volume', 1, 2, 3],
    ['volume / length = area', 3, 1, 2],
    ['area / length = length', 2, 1, 1],
    ['length / length = number', 1, 1, 0],
    ['number x length = length', 0, 1, 1],
    ['length / number = length', 1, 0, 1],
    ['number / length = 1/length', 0, 1, -1],
  ];
  for (const [name, da, db, expected] of table) {
    it(name, () => {
      const isMul = name.includes(' x ');
      const a = { value: 6, dim: da };
      const b = { value: 3, dim: db };
      const r = value(isMul ? mul(a, b) : div(a, b));
      assert.equal(r.dim, expected);
      assert.equal(r.value, isMul ? 18 : 2);
    });
  }
  it('multiplies values', () => {
    assert.deepEqual(value(mul({ value: 12, dim: 1 }, { value: 24, dim: 1 })), { value: 288, dim: 2 });
  });
  it('division by zero is an error for any dim', () => {
    assert.equal(message(div({ value: 5, dim: 1 }, scalar(0))), "Can't divide by zero");
    assert.equal(message(div(scalar(5), { value: 0, dim: 1 })), "Can't divide by zero");
  });
  it('0 / x is 0', () => {
    assert.deepEqual(value(div(scalar(0), scalar(5))), { value: 0, dim: 0 });
  });
  it('overflow on multiplication is an error', () => {
    assert.match(message(mul(scalar(1e200), scalar(1e200))), /too large/i);
  });
});

describe('sq, sqrt, recip, neg', () => {
  it('sq doubles the dim', () => {
    assert.deepEqual(value(sq({ value: 12, dim: 1 })), { value: 144, dim: 2 });
    assert.deepEqual(value(sq({ value: 2, dim: 2 })), { value: 4, dim: 4 });
    assert.deepEqual(value(sq(scalar(-3))), { value: 9, dim: 0 });
  });
  it('sqrt of an area is a length', () => {
    assert.deepEqual(value(sqrt({ value: 144, dim: 2 })), { value: 12, dim: 1 });
  });
  it('sqrt of a scalar and of dim 4', () => {
    assert.deepEqual(value(sqrt(scalar(16))), { value: 4, dim: 0 });
    assert.deepEqual(value(sqrt({ value: 81, dim: 4 })), { value: 9, dim: 2 });
  });
  it('sqrt of zero is zero', () => {
    assert.deepEqual(value(sqrt({ value: 0, dim: 2 })), { value: 0, dim: 1 });
  });
  it('sqrt of an odd dimension is an error', () => {
    assert.equal(message(sqrt({ value: 4, dim: 1 })), "Can't take the square root of a length");
    assert.equal(message(sqrt({ value: 8, dim: 3 })), "Can't take the square root of a volume");
  });
  it('sqrt of a negative is an error', () => {
    assert.equal(message(sqrt(scalar(-4))), "Can't take the square root of a negative number");
  });
  it('recip negates the dim', () => {
    assert.deepEqual(value(recip({ value: 4, dim: 1 })), { value: 0.25, dim: -1 });
    assert.deepEqual(value(recip({ value: 4, dim: -2 })), { value: 0.25, dim: 2 });
    assert.deepEqual(value(recip(scalar(8))), { value: 0.125, dim: 0 });
  });
  it('1/x of zero is an error', () => {
    assert.equal(message(recip(scalar(0))), "Can't divide by zero");
    assert.equal(message(recip({ value: 0, dim: 1 })), "Can't divide by zero");
  });
  it('1/x of a subnormal overflows to an error', () => {
    assert.match(message(recip(scalar(Number.MIN_VALUE))), /too large/i);
  });
  it('neg flips sign and keeps dim', () => {
    assert.deepEqual(neg({ value: 5, dim: 2 }), { value: -5, dim: 2 });
    assert.equal(Object.is(neg(scalar(0)).value, 0), true);
  });
  it('sqrt(sq(x)) round trips for lengths via area', () => {
    const area = value(mul({ value: 30, dim: 1 }, { value: 30, dim: 1 }));
    closeRel(value(sqrt(area)).value, 30);
  });
});

describe('percent', () => {
  it('b% is b/100 for scalars', () => {
    assert.deepEqual(value(percent(scalar(50))), { value: 0.5, dim: 0 });
  });
  it('percent of a length is an error', () => {
    assert.match(message(percent({ value: 5, dim: 1 })), /plain number/i);
  });
  it('a + b% adds b percent of a, keeping a dimension', () => {
    assert.deepEqual(value(addPercent({ value: 100, dim: 1 }, scalar(10), 1)), { value: 110, dim: 1 });
    assert.deepEqual(value(addPercent({ value: 100, dim: 2 }, scalar(25), -1)), { value: 75, dim: 2 });
  });
  it('b must be dimensionless in a + b%', () => {
    assert.match(message(addPercent(scalar(100), { value: 10, dim: 1 }, 1)), /plain number/i);
  });
});
