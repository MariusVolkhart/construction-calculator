// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { solveTriangle, solveRight } from '../js/core/triangle.js';
import { degToRad, radToDeg, parseAngle } from '../js/core/angle.js';
import { roundInches, roundingError } from '../js/core/fraction.js';
import { value, message, closeTo, closeRel } from './helpers.js';

/** @typedef {import('../js/core/types.js').Triangle} Triangle */
/** @typedef {import('../js/core/types.js').TriangleInput} TriangleInput */

const D = Math.PI / 180;

/**
 * Structural checks every solved triangle must satisfy.
 * @param {Triangle} t
 * @param {string} [what]
 */
function assertConsistent(t, what = '') {
  for (const k of /** @type {const} */ (['a', 'b', 'c', 'A', 'B', 'C', 'area', 'perimeter'])) {
    assert.ok(Number.isFinite(t[k]) && t[k] > 0, `${what} ${k}=${t[k]}`);
  }
  closeTo(t.A + t.B + t.C, Math.PI, 1e-9, `${what} angle sum`);
  const k = t.a / Math.sin(t.A);
  closeRel(t.b / Math.sin(t.B), k, 1e-9, `${what} law of sines b`);
  closeRel(t.c / Math.sin(t.C), k, 1e-9, `${what} law of sines c`);
  // Same identity as the law of cosines, without cancellation for tiny angles.
  closeRel(t.c * t.c, (t.a - t.b) ** 2 + 4 * t.a * t.b * Math.sin(t.C / 2) ** 2, 1e-9, `${what} law of cosines`);
  const s = t.perimeter / 2;
  closeRel(t.area, Math.sqrt(s * (s - t.a) * (s - t.b) * (s - t.c)), 1e-7, `${what} Heron`);
  closeRel(t.perimeter, t.a + t.b + t.c, 1e-12, `${what} perimeter`);
}

/**
 * @param {Triangle} t
 * @param {Partial<Triangle>} expected sides in inches, angles in degrees keyed A B C as given in `degrees`
 * @param {{ A?: number, B?: number, C?: number }} [degrees]
 */
function assertTriangle(t, expected, degrees = {}) {
  for (const k of /** @type {const} */ (['a', 'b', 'c', 'area', 'perimeter'])) {
    const want = expected[k];
    if (want !== undefined) closeTo(t[k], want, 1e-9, k);
  }
  for (const k of /** @type {const} */ (['A', 'B', 'C'])) {
    const want = degrees[k];
    if (want !== undefined) closeTo(radToDeg(t[k]), want, 1e-9, k);
  }
}

/**
 * @param {TriangleInput} input
 * @returns {Triangle[]}
 */
function solutions(input) {
  const r = solveTriangle(input);
  const list = value(r);
  for (const t of list) assertConsistent(t, JSON.stringify(input));
  return list;
}

describe('SSS', () => {
  it('3-4-5 is a right triangle with area 6 and perimeter 12', () => {
    const [t, ...rest] = solutions({ a: 3, b: 4, c: 5 });
    assert.equal(rest.length, 0);
    assertTriangle(t, { a: 3, b: 4, c: 5, area: 6, perimeter: 12 }, { A: 36.86989764584402, B: 53.13010235415598, C: 90 });
  });
  it('equilateral', () => {
    const [t] = solutions({ a: 1, b: 1, c: 1 });
    assertTriangle(t, { area: Math.sqrt(3) / 4 }, { A: 60, B: 60, C: 60 });
  });
  it('7-8-9 matches hand-checked angles', () => {
    const [t] = solutions({ a: 7, b: 8, c: 9 });
    closeTo(radToDeg(t.A), 48.18968510422140, 1e-9);
    closeTo(radToDeg(t.B), 58.41186449479820, 1e-9);
    closeTo(radToDeg(t.C), 73.39845040098040, 1e-9);
    closeTo(t.area, Math.sqrt(720), 1e-9);
  });
  it('is independent of which sides are named', () => {
    const [t] = solutions({ b: 3, c: 4, a: 5 });
    assertTriangle(t, { a: 5, b: 3, c: 4 }, { A: 90 });
  });
  it('the solver-derived 3-4-5 hypotenuse shows no rounding error', () => {
    const [t] = solutions({ a: 3, b: 4, C: Math.PI / 2 });
    const shown = roundInches(t.c, 16);
    assert.equal(shown.shown, 5);
    assert.equal(roundingError(t.c, shown.shown, 16), null);
  });
  it('degenerate: a + b = c', () => {
    for (const input of [{ a: 1, b: 2, c: 3 }, { a: 3, b: 4, c: 7 }, { a: 7, b: 3, c: 4 }]) {
      assert.match(message(solveTriangle(input)), /^Degenerate triangle: [abc] \+ [abc] = [abc]/);
    }
  });
  it('triangle inequality violation names the sides', () => {
    assert.match(message(solveTriangle({ a: 1, b: 1, c: 3 })), /Triangle inequality: a \+ b must be longer than c/);
    assert.match(message(solveTriangle({ a: 10, b: 2, c: 3 })), /Triangle inequality: b \+ c must be longer than a/);
    assert.match(message(solveTriangle({ a: 2, b: 10, c: 3 })), /Triangle inequality: a \+ c must be longer than b/);
  });
});

describe('SAS', () => {
  it('a=3, b=4, C=90 gives c=5', () => {
    const [t] = solutions({ a: 3, b: 4, C: Math.PI / 2 });
    assertTriangle(t, { c: 5, area: 6 }, { A: 36.86989764584402, B: 53.13010235415598 });
  });
  it('the included angle may be A or B too', () => {
    const [t1] = solutions({ b: 4, c: 5, A: degToRad(36.86989764584402) });
    assertTriangle(t1, { a: 3 }, { C: 90 });
    const [t2] = solutions({ a: 3, c: 5, B: degToRad(53.13010235415598) });
    assertTriangle(t2, { b: 4 }, { C: 90 });
  });
  it('obtuse included angle', () => {
    const [t] = solutions({ a: 5, b: 8, C: degToRad(120) });
    closeTo(t.c, Math.sqrt(129), 1e-9);
    assert.ok(t.C > Math.PI / 2);
  });
  it('a tiny included angle', () => {
    const [t] = solutions({ a: 10, b: 10, C: degToRad(0.001) });
    closeTo(t.c, 2 * 10 * Math.sin(degToRad(0.001) / 2), 1e-12);
  });
});

describe('ASA and AAS', () => {
  it('ASA: A=30, c=10, B=60', () => {
    const [t, ...rest] = solutions({ A: 30 * D, B: 60 * D, c: 10 });
    assert.equal(rest.length, 0);
    assertTriangle(t, { a: 5, b: Math.sqrt(75), c: 10 }, { C: 90 });
  });
  it('AAS: A=45, B=45, a=7.0710678', () => {
    const [t] = solutions({ A: 45 * D, B: 45 * D, a: 5 * Math.SQRT2 });
    assertTriangle(t, { b: 5 * Math.SQRT2, c: 10 }, { C: 90 });
  });
  it('the unknown angle is 180 minus the other two', () => {
    const [t] = solutions({ B: 20 * D, C: 35 * D, b: 4 });
    closeTo(radToDeg(t.A), 125, 1e-9);
  });
});

describe('SSA', () => {
  it('two solutions: a=7, b=10, A=30', () => {
    const list = solutions({ a: 7, b: 10, A: 30 * D });
    assert.equal(list.length, 2);
    const [acute, obtuse] = list;
    closeTo(radToDeg(acute.B), 45.58469140280702, 1e-9);
    closeTo(radToDeg(acute.C), 104.415308597193, 1e-9);
    closeTo(acute.c, 13.559233523410743, 1e-9);
    closeTo(radToDeg(obtuse.B), 134.415308597193, 1e-9);
    closeTo(radToDeg(obtuse.C), 15.58469140280702, 1e-9);
    closeTo(obtuse.c, 3.7612745522780293, 1e-9);
    for (const t of list) {
      closeTo(t.a, 7, 1e-12);
      closeTo(t.b, 10, 1e-12);
      closeTo(radToDeg(t.A), 30, 1e-9);
    }
  });
  it('the same ambiguous case with other letters: b, c, B', () => {
    const list = solutions({ b: 7, c: 10, B: 30 * D });
    assert.equal(list.length, 2);
    closeTo(radToDeg(list[0].C), 45.58469140280702, 1e-9);
    closeTo(list[1].a, 3.7612745522780293, 1e-9);
  });
  it('one solution when the given side is not shorter than the other', () => {
    const list = solutions({ a: 10, b: 7, A: 30 * D });
    assert.equal(list.length, 1);
    closeTo(radToDeg(list[0].B), 20.487315114722662, 1e-9);
    closeTo(list[0].c, 15.429674824088671, 1e-9);
  });
  it('one solution at the tangent: a=5, b=10, A=30 gives B=90', () => {
    const list = solutions({ a: 5, b: 10, A: 30 * D });
    assert.equal(list.length, 1);
    closeTo(radToDeg(list[0].B), 90, 1e-6);
    closeTo(list[0].c, Math.sqrt(75), 1e-6);
  });
  it('one solution for a right angle given opposite the hypotenuse', () => {
    const list = solutions({ a: 5, b: 4, A: Math.PI / 2 });
    assert.equal(list.length, 1);
    closeTo(list[0].c, 3, 1e-9);
  });
  it('isosceles: a = b gives one solution', () => {
    const list = solutions({ a: 6, b: 6, A: 50 * D });
    assert.equal(list.length, 1);
    closeTo(radToDeg(list[0].B), 50, 1e-9);
    closeTo(radToDeg(list[0].C), 80, 1e-9);
  });
  it('one solution with an obtuse given angle and the longer side opposite it', () => {
    const list = solutions({ a: 10, b: 5, A: 120 * D });
    assert.equal(list.length, 1);
    assert.ok(list[0].B < Math.PI / 6);
  });
  it('zero solutions: the side is too short to reach (a=3, b=10, A=30)', () => {
    assert.match(message(solveTriangle({ a: 3, b: 10, A: 30 * D })), /^No triangle: side a is too short/);
  });
  it('zero solutions with an obtuse angle and a shorter opposite side', () => {
    assert.match(message(solveTriangle({ a: 5, b: 10, A: 120 * D })), /^No triangle/);
    assert.match(message(solveTriangle({ a: 5, b: 5.5, A: 120 * D })), /^No triangle/);
  });
  it('a right angle opposite a side shorter than the other', () => {
    assert.match(message(solveTriangle({ a: 3, b: 4, A: Math.PI / 2 })), /^No triangle/);
  });
});

describe('every 3-value combination of a known triangle recovers it', () => {
  /** @type {Array<[string, [number, number, number]]>} */
  const knowns = [
    ['7-8-9', [7, 8, 9]],
    ['3-4-5', [3, 4, 5]],
    ['obtuse 4-5-8', [4, 5, 8]],
    ['thin 20-21-1.5', [20, 21, 1.5]],
  ];
  const keys = /** @type {const} */ (['a', 'b', 'c', 'A', 'B', 'C']);
  for (const [name, base] of knowns) {
    it(name, () => {
      const [a, b, c] = base;
      const A = Math.acos((b * b + c * c - a * a) / (2 * b * c));
      const B = Math.acos((a * a + c * c - b * b) / (2 * a * c));
      const known = { a, b, c, A, B, C: Math.PI - A - B };
      let solved = 0;
      let skippedAaa = 0;
      for (let mask = 0; mask < 64; mask++) {
        const picked = keys.filter((_, i) => (mask >> i) & 1);
        if (picked.length !== 3) continue;
        /** @type {TriangleInput} */
        const input = {};
        for (const k of picked) input[k] = known[k];
        const noSide = !picked.some((k) => k === 'a' || k === 'b' || k === 'c');
        if (noSide) {
          assert.match(message(solveTriangle(input)), /at least one side/i);
          skippedAaa++;
          continue;
        }
        const list = solutions(input);
        const match = list.some((t) => keys.every((k) => Math.abs(t[k] - known[k]) < 1e-8 * Math.max(1, known[k])));
        assert.ok(match, `${name} from ${picked.join('')}`);
        assert.ok(list.length <= 2);
        solved++;
      }
      assert.equal(skippedAaa, 1);
      assert.equal(solved, 19);
    });
  }
});

describe('input validation never yields NaN', () => {
  it('wrong number of values', () => {
    assert.match(message(solveTriangle({})), /Enter exactly 3 values/);
    assert.match(message(solveTriangle({ a: 3 })), /Enter exactly 3 values .* you entered 1/);
    assert.match(message(solveTriangle({ a: 3, b: 4 })), /you entered 2/);
    assert.match(message(solveTriangle({ a: 3, b: 4, c: 5, A: 1 })), /you entered 4/);
    assert.match(message(solveTriangle({ a: 3, b: 4, c: 5, A: 1, B: 1, C: 1 })), /you entered 6/);
  });
  it('explicit undefined counts as blank', () => {
    const list = solutions({ a: 3, b: 4, c: 5, A: undefined, B: undefined, C: undefined });
    assert.equal(list.length, 1);
  });
  it('AAA has no size', () => {
    assert.match(message(solveTriangle({ A: 60 * D, B: 60 * D, C: 60 * D })), /at least one side/i);
  });
  it('angle sum of 180 or more', () => {
    assert.match(message(solveTriangle({ A: 100 * D, B: 80 * D, c: 5 })), /less than 180/);
    assert.match(message(solveTriangle({ A: 120 * D, B: 70 * D, a: 5 })), /less than 180/);
    assert.match(message(solveTriangle({ A: 90 * D, C: 90 * D, b: 5 })), /less than 180/);
  });
  it('angles must be inside 0 to 180', () => {
    assert.match(message(solveTriangle({ a: 3, b: 4, C: Math.PI })), /Angle C must be between 0° and 180°/);
    assert.match(message(solveTriangle({ a: 3, b: 4, C: 0 })), /Angle C must be between 0° and 180°/);
    assert.match(message(solveTriangle({ a: 3, b: 4, A: -1 })), /Angle A must be between/);
  });
  it('sides must be positive', () => {
    assert.match(message(solveTriangle({ a: 0, b: 4, c: 5 })), /Side a must be greater than zero/);
    assert.match(message(solveTriangle({ a: 3, b: -4, c: 5 })), /Side b must be greater than zero/);
  });
  it('non-finite values', () => {
    assert.match(message(solveTriangle({ a: NaN, b: 4, c: 5 })), /Side a must be a number/);
    assert.match(message(solveTriangle({ a: 3, b: Infinity, c: 5 })), /Side b must be a number/);
    assert.match(message(solveTriangle({ a: 3, b: 4, C: NaN })), /Angle C must be a number/);
  });
  it('overflow is a message, not Infinity', () => {
    assert.match(message(solveTriangle({ a: 1e308, b: 1e308, C: degToRad(0.0000001) })), /out of range|too large/i);
    assert.match(message(solveTriangle({ A: 1e-300, B: 1e-300, a: 1e300 })), /out of range|too large/i);
  });
  it('a sweep of odd inputs gives finite solutions or a message', () => {
    const vals = [undefined, 0, -1, 1e-9, 0.5, 1, 3, 4, 5, 7, 1e6, Math.PI / 2, Math.PI, 2, 3.1];
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return vals[seed % vals.length];
    };
    for (let n = 0; n < 4000; n++) {
      /** @type {TriangleInput} */
      const input = { a: next(), b: next(), c: next(), A: next(), B: next(), C: next() };
      const r = solveTriangle(input);
      if (r.ok) {
        assert.ok(r.value.length >= 1 && r.value.length <= 2);
        for (const t of r.value) {
          for (const v of Object.values(t)) assert.ok(Number.isFinite(v), JSON.stringify(input));
        }
      } else {
        assert.ok(r.error.length > 0);
        assert.ok(!/NaN|Infinity|undefined/.test(r.error), r.error);
      }
    }
  });
});

describe('right triangles', () => {
  it('rise and run: 3 and 4 give hypotenuse exactly 5', () => {
    const t = value(solveRight({ rise: 3, run: 4 }));
    assert.equal(t.c, 5);
    assertTriangle(t, { a: 3, b: 4, c: 5, area: 6, perimeter: 12 }, { A: 36.86989764584402, B: 53.13010235415598, C: 90 });
    assertConsistent(t);
  });
  it('rise and hypotenuse', () => {
    const t = value(solveRight({ rise: 3, hyp: 5 }));
    assertTriangle(t, { a: 3, b: 4, c: 5 }, { A: 36.86989764584402, C: 90 });
    assert.equal(t.b, 4);
  });
  it('run and hypotenuse', () => {
    const t = value(solveRight({ run: 4, hyp: 5 }));
    assertTriangle(t, { a: 3, b: 4, c: 5 }, { A: 36.86989764584402, C: 90 });
    assert.equal(t.a, 3);
  });
  it('rise and angle', () => {
    const t = value(solveRight({ rise: 6, angle: Math.atan(0.5) }));
    assertTriangle(t, { a: 6, b: 12, c: Math.sqrt(180) });
    assertConsistent(t);
  });
  it('run and angle', () => {
    const t = value(solveRight({ run: 12, angle: Math.atan(0.5) }));
    assertTriangle(t, { a: 6, b: 12, c: Math.sqrt(180) });
    assertConsistent(t);
  });
  it('hypotenuse and angle', () => {
    const t = value(solveRight({ hyp: 10, angle: 30 * D }));
    assertTriangle(t, { a: 5, b: Math.sqrt(75), c: 10 }, { A: 30, B: 60, C: 90 });
    assertConsistent(t);
  });
  it('pitch comes in as an angle: 6/12 pitch over a 12 ft run', () => {
    const angle = value(parseAngle('6 pitch'));
    const t = value(solveRight({ run: 144, angle }));
    closeTo(t.a, 72, 1e-9);
    closeTo(t.c, Math.sqrt(144 * 144 + 72 * 72), 1e-9);
  });
  it('a solver-derived hypotenuse of a 3-4-5 shows no rounding error', () => {
    const angle = Math.atan2(3, 4);
    for (const input of [{ rise: 3, angle }, { run: 4, angle }]) {
      const t = value(solveRight(input));
      assert.equal(roundingError(t.c, roundInches(t.c, 16).shown, 16), null);
      assert.equal(roundInches(t.c, 16).shown, 5);
    }
  });
  it('hypotenuse must be longer than either leg', () => {
    assert.equal(message(solveRight({ rise: 5, hyp: 5 })), 'Hypotenuse must be longer than the rise');
    assert.equal(message(solveRight({ rise: 5, hyp: 3 })), 'Hypotenuse must be longer than the rise');
    assert.equal(message(solveRight({ run: 5, hyp: 4 })), 'Hypotenuse must be longer than the run');
    assert.equal(message(solveRight({ run: 5, hyp: 5 })), 'Hypotenuse must be longer than the run');
  });
  it('angle must be strictly between 0 and 90 degrees', () => {
    for (const angle of [0, Math.PI / 2, Math.PI, -0.1, 2]) {
      assert.match(message(solveRight({ hyp: 5, angle })), /Angle must be between 0° and 90°/);
    }
  });
  it('exactly two values are needed', () => {
    assert.match(message(solveRight({})), /Enter exactly 2 values/);
    assert.match(message(solveRight({ rise: 3 })), /Enter exactly 2 values .* you entered 1/);
    assert.match(message(solveRight({ rise: 3, run: 4, hyp: 5 })), /you entered 3/);
    assert.match(message(solveRight({ rise: 3, run: 4, hyp: 5, angle: 1 })), /you entered 4/);
  });
  it('sides must be positive numbers', () => {
    assert.match(message(solveRight({ rise: 0, run: 4 })), /Rise must be greater than zero/);
    assert.match(message(solveRight({ rise: 3, run: -4 })), /Run must be greater than zero/);
    assert.match(message(solveRight({ hyp: 0, angle: 1 })), /Hypotenuse must be greater than zero/);
    assert.match(message(solveRight({ rise: NaN, run: 4 })), /Rise must be a number/);
    assert.match(message(solveRight({ rise: 3, angle: NaN })), /Angle must be a number/);
  });
  it('overflow is a message', () => {
    assert.match(message(solveRight({ rise: 1e200, run: 1e200 })), /out of range|too large/i);
  });
  it('a sweep of odd inputs gives finite values or a message', () => {
    const vals = [undefined, 0, -1, 1e-9, 0.5, 1, 3, 4, 5, 1e6, Math.PI / 2, 1.5];
    let seed = 11;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return vals[seed % vals.length];
    };
    for (let n = 0; n < 3000; n++) {
      const r = solveRight({ rise: next(), run: next(), hyp: next(), angle: next() });
      if (r.ok) {
        assertConsistent(r.value, JSON.stringify(r.value));
        closeTo(r.value.C, Math.PI / 2, 1e-12);
      } else {
        assert.ok(r.error.length > 0 && !/NaN|Infinity|undefined/.test(r.error), r.error);
      }
    }
  });
});
