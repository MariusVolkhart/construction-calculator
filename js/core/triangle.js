// @ts-check
// Triangle solvers. Lengths are inches, angles are radians. Side a is opposite angle A, b opposite B,
// c opposite C. Nothing here throws, and no NaN or Infinity is ever returned as a value.

import { ok, err } from './types.js';

/** @typedef {import('./types.js').Triangle} Triangle */
/** @typedef {import('./types.js').TriangleInput} TriangleInput */
/** @typedef {import('./types.js').RightInput} RightInput */
/** @template T @typedef {import('./types.js').Result<T>} Result */

/** Relative tolerance for treating two lengths or a sine as equal (absorbs float noise). */
const EPS = 1e-9;
const HALF_PI = Math.PI / 2;
const OUT_OF_RANGE = 'Values are out of range';

const SIDE_KEYS = /** @type {const} */ (['a', 'b', 'c']);
const ANGLE_KEYS = /** @type {const} */ (['A', 'B', 'C']);

/**
 * @param {number[]} sides a, b, c
 * @param {number[]} angles A, B, C
 * @returns {Result<Triangle>}
 */
function build(sides, angles) {
  const [a, b, c] = sides;
  const [A, B, C] = angles;
  const area = 0.5 * a * b * Math.sin(C);
  const perimeter = a + b + c;
  const t = { a, b, c, A, B, C, area, perimeter };
  for (const v of Object.values(t)) {
    if (!Number.isFinite(v) || v <= 0) return err(OUT_OF_RANGE);
  }
  return ok(t);
}

/**
 * @param {Array<number | undefined>} sides
 * @returns {Result<Triangle[]>}
 */
function solveSss(sides) {
  const [a, b, c] = /** @type {number[]} */ (sides);
  const longest = a >= b && a >= c ? 0 : b >= c ? 1 : 2;
  const [x, y] = [0, 1, 2].filter((i) => i !== longest);
  const gap = /** @type {number[]} */ (sides)[x] + /** @type {number[]} */ (sides)[y] - /** @type {number[]} */ (sides)[longest];
  const [nx, ny, nl] = [SIDE_KEYS[x], SIDE_KEYS[y], SIDE_KEYS[longest]];
  const scale = /** @type {number[]} */ (sides)[longest];
  if (Math.abs(gap) <= EPS * scale) {
    return err(`Degenerate triangle: ${nx} + ${ny} = ${nl}, so the sides lie flat`);
  }
  if (gap < 0) return err(`Triangle inequality: ${nx} + ${ny} must be longer than ${nl}`);
  /** @param {number} p @param {number} q @param {number} r opposite p */
  const angle = (p, q, r) => Math.acos(Math.max(-1, Math.min(1, (q * q + r * r - p * p) / (2 * q * r))));
  const A = angle(a, b, c);
  const B = angle(b, a, c);
  const t = build([a, b, c], [A, B, Math.PI - A - B]);
  return t.ok ? ok([t.value]) : t;
}

/**
 * Two known sides (indexes i, j) around the known angle at index k.
 * @param {Array<number | undefined>} sides
 * @param {number} k index of the given angle, which is opposite the unknown side
 * @param {number} angleK
 * @returns {Result<Triangle[]>}
 */
function solveSas(sides, k, angleK) {
  const [i, j] = [0, 1, 2].filter((n) => n !== k);
  const si = /** @type {number} */ (sides[i]);
  const sj = /** @type {number} */ (sides[j]);
  // (si - sj)^2 + 4 si sj sin^2(K/2) equals the law of cosines but does not cancel for tiny angles.
  const sk = Math.sqrt((si - sj) ** 2 + 4 * si * sj * Math.sin(angleK / 2) ** 2);
  const angleI = Math.atan2(si * Math.sin(angleK), sj - si * Math.cos(angleK));
  const angleJ = Math.PI - angleI - angleK;
  const s = [0, 0, 0];
  const a = [0, 0, 0];
  [s[i], s[j], s[k]] = [si, sj, sk];
  [a[i], a[j], a[k]] = [angleI, angleJ, angleK];
  const t = build(s, a);
  return t.ok ? ok([t.value]) : t;
}

/**
 * One side and two angles; the third angle is whatever is left over.
 * @param {Array<number | undefined>} sides
 * @param {Array<number | undefined>} angles
 * @returns {Result<Triangle[]>}
 */
function solveAsa(sides, angles) {
  const known = angles.filter((v) => v !== undefined).length;
  if (known === 2) {
    const sum = /** @type {number[]} */ (angles.filter((v) => v !== undefined)).reduce((p, q) => p + q, 0);
    if (sum >= Math.PI - EPS) return err('The two angles must add up to less than 180°');
  }
  const missing = angles.findIndex((v) => v === undefined);
  const all = angles.slice();
  all[missing] = Math.PI - /** @type {number[]} */ (angles.filter((v) => v !== undefined)).reduce((p, q) => p + q, 0);
  const full = /** @type {number[]} */ (all);
  const given = sides.findIndex((v) => v !== undefined);
  const k = /** @type {number} */ (sides[given]) / Math.sin(full[given]);
  const t = build(
    full.map((angle) => k * Math.sin(angle)),
    full,
  );
  return t.ok ? ok([t.value]) : t;
}

/**
 * Two sides and an angle opposite one of them: the ambiguous case, with 0, 1 or 2 solutions.
 * @param {Array<number | undefined>} sides
 * @param {number} k index of the given angle; side k is known and opposite it
 * @param {number} angleK
 * @returns {Result<Triangle[]>}
 */
function solveSsa(sides, k, angleK) {
  const j = [0, 1, 2].find((n) => n !== k && sides[n] !== undefined) ?? 0;
  const m = [0, 1, 2].find((n) => n !== k && n !== j) ?? 0;
  const p = /** @type {number} */ (sides[k]);
  const q = /** @type {number} */ (sides[j]);
  const sinQ = (q * Math.sin(angleK)) / p;
  if (sinQ > 1 + EPS) {
    return err(
      `No triangle: side ${SIDE_KEYS[k]} is too short to reach side ${SIDE_KEYS[j]} at angle ${ANGLE_KEYS[k]}`,
    );
  }
  const first = Math.asin(Math.min(1, sinQ));
  const candidates = Math.abs(sinQ - 1) <= EPS ? [HALF_PI] : [first, Math.PI - first];
  /** @type {Triangle[]} */
  const found = [];
  for (const angleJ of candidates) {
    const angleM = Math.PI - angleK - angleJ;
    if (angleM <= EPS) continue;
    const scale = p / Math.sin(angleK);
    const s = [0, 0, 0];
    const a = [0, 0, 0];
    [s[k], s[j], s[m]] = [p, q, scale * Math.sin(angleM)];
    [a[k], a[j], a[m]] = [angleK, angleJ, angleM];
    const t = build(s, a);
    if (!t.ok) return t;
    found.push(t.value);
  }
  if (found.length === 0) {
    return err(`No triangle: angle ${ANGLE_KEYS[k]} is too large for sides ${SIDE_KEYS[k]} and ${SIDE_KEYS[j]}`);
  }
  return ok(found);
}

/**
 * Solve a general triangle from exactly three of a, b, c, A, B, C (at least one a side).
 * SSA can yield two triangles, ordered with the smaller unknown angle first; no solution is an
 * error with a reason.
 * @param {TriangleInput} input lengths in inches, angles in radians; leave unknowns out or undefined
 * @returns {Result<Triangle[]>}
 */
export function solveTriangle(input) {
  for (const key of SIDE_KEYS) {
    const v = input[key];
    if (v === undefined) continue;
    if (!Number.isFinite(v)) return err(`Side ${key} must be a number`);
    if (v <= 0) return err(`Side ${key} must be greater than zero`);
  }
  for (const key of ANGLE_KEYS) {
    const v = input[key];
    if (v === undefined) continue;
    if (!Number.isFinite(v)) return err(`Angle ${key} must be a number`);
    if (v <= 0 || v >= Math.PI) return err(`Angle ${key} must be between 0° and 180°`);
  }
  const sides = SIDE_KEYS.map((k) => input[k]);
  const angles = ANGLE_KEYS.map((k) => input[k]);
  const sideCount = sides.filter((v) => v !== undefined).length;
  const angleCount = angles.filter((v) => v !== undefined).length;
  if (sideCount + angleCount !== 3) {
    return err(`Enter exactly 3 values (at least one side); you entered ${sideCount + angleCount}`);
  }
  if (sideCount === 0) {
    return err('Three angles only give the shape, not the size. Enter at least one side');
  }
  if (sideCount === 3) return solveSss(sides);
  if (sideCount === 1) return solveAsa(sides, angles);
  const k = angles.findIndex((v) => v !== undefined);
  const angleK = /** @type {number} */ (angles[k]);
  return sides[k] === undefined ? solveSas(sides, k, angleK) : solveSsa(sides, k, angleK);
}

/**
 * Right triangle from exactly two of rise, run, hypotenuse and angle. Rise is side a, run is side b,
 * the hypotenuse is side c and the angle is A (between run and hypotenuse). Pitch converts to an
 * angle with angle.js before it gets here.
 * @param {RightInput} input lengths in inches, angle in radians
 * @returns {Result<Triangle>}
 */
export function solveRight(input) {
  /** @type {ReadonlyArray<readonly ['rise' | 'run' | 'hyp', string]>} */
  const sideFields = [
    ['rise', 'Rise'],
    ['run', 'Run'],
    ['hyp', 'Hypotenuse'],
  ];
  for (const [key, label] of sideFields) {
    const v = input[key];
    if (v === undefined) continue;
    if (!Number.isFinite(v)) return err(`${label} must be a number`);
    if (v <= 0) return err(`${label} must be greater than zero`);
  }
  if (input.angle !== undefined) {
    if (!Number.isFinite(input.angle)) return err('Angle must be a number');
    if (input.angle <= 0 || input.angle >= HALF_PI) {
      return err('Angle must be between 0° and 90° for a right triangle');
    }
  }
  const count = [input.rise, input.run, input.hyp, input.angle].filter((v) => v !== undefined).length;
  if (count !== 2) return err(`Enter exactly 2 values of rise, run, hypotenuse and angle; you entered ${count}`);

  const { rise, run, hyp, angle } = input;
  /** @type {number} */
  let a;
  /** @type {number} */
  let b;
  if (rise !== undefined && run !== undefined) {
    [a, b] = [rise, run];
  } else if (hyp !== undefined && (rise !== undefined || run !== undefined)) {
    const leg = /** @type {number} */ (rise ?? run);
    if (hyp <= leg) return err(`Hypotenuse must be longer than the ${rise !== undefined ? 'rise' : 'run'}`);
    const other = Math.sqrt((hyp - leg) * (hyp + leg));
    [a, b] = rise !== undefined ? [rise, other] : [other, /** @type {number} */ (run)];
  } else if (angle !== undefined && rise !== undefined) {
    [a, b] = [rise, rise / Math.tan(angle)];
  } else if (angle !== undefined && run !== undefined) {
    [a, b] = [run * Math.tan(angle), run];
  } else {
    const h = /** @type {number} */ (hyp);
    const ang = /** @type {number} */ (angle);
    [a, b] = [h * Math.sin(ang), h * Math.cos(ang)];
  }
  const c = hyp ?? Math.hypot(a, b);
  const A = angle ?? Math.atan2(a, b);
  const t = build([a, b, c], [A, HALF_PI - A, HALF_PI]);
  if (!t.ok) return t;
  return ok({ ...t.value, area: (a * b) / 2 });
}
