// @ts-check
// Shared domain types for the pure math core (see PLAN.md section 2), plus the two Result helpers.

/** Integer exponent of length. 0 scalar, 1 length, 2 area, 3 volume; negatives come from 1/x. */
/** @typedef {number} Dimension */

/**
 * Value is stored in inches^dim. Inches as base keeps tape-measure fractions exact in binary
 * floating point (7 31/32 = 7.96875 exactly); metric entry is converted on input.
 * @typedef {{ readonly value: number, readonly dim: Dimension }} Quantity
 */

/** @typedef {'length'|'area'|'volume'|'pressure'|'force'|'density'|'temperature'|'flow'|'velocity'|'angle'} UnitCategory */

/**
 * Base units: length in, area in^2, volume in^3 (same base as Quantity), pressure Pa, force N,
 * density kg/m^3, temperature K, flow m^3/s, velocity m/s, angle rad.
 * toBase/fromBase are functions so affine (degF, degC) and non-linear (pitch, % grade) units fit
 * the same shape.
 * @typedef {{
 *   readonly id: string,
 *   readonly symbol: string,
 *   readonly name: string,
 *   readonly category: UnitCategory,
 *   readonly dim?: Dimension,
 *   readonly toBase: (v: number) => number,
 *   readonly fromBase: (v: number) => number,
 *   readonly parse?: (text: string) => number | null,
 *   readonly format?: (v: number) => string,
 * }} Unit
 */

/** @typedef {'ftInFrac'|'inFrac'|'decFt'|'decIn'|'metric'} DisplayFormat */
/** @typedef {2|4|8|16|32|64} FractionPrecision */
/** @typedef {'deg'|'dms'|'pitch'} AngleFormat */

/**
 * A stored value keeps its dimension and display unit. Angles come from the triangle solver.
 * @typedef {{ readonly kind: 'quantity', readonly q: Quantity, readonly format: DisplayFormat }
 *   | { readonly kind: 'angle', readonly rad: number, readonly format: AngleFormat }} StoredValue
 */

/**
 * Expression is kept as tokens, not a string, so backspace removes whole units/values and
 * inserted history/register values keep full precision instead of being re-parsed from text.
 * @typedef {{ t: 'digit', d: string } | { t: 'dot' } | { t: 'space' } | { t: 'frac' }
 *   | { t: 'unit', u: 'ft'|'in'|'yd'|'mm'|'cm'|'m' }
 *   | { t: 'angle', u: 'deg'|'amin'|'asec'|'pitch' }
 *   | { t: 'op', op: BinaryOp } | { t: 'lparen' } | { t: 'rparen' }
 *   | { t: 'neg' } | { t: 'post', f: 'sq'|'pct' } | { t: 'func', f: 'sqrt'|'recip' }
 *   | { t: 'value', v: StoredValue, label: string }} Token
 */

/** @typedef {'+'|'-'|'*'|'/'} BinaryOp */

/** @template T @typedef {{ ok: true, value: T } | { ok: false, error: string }} Result */

/**
 * A length rounded to 1/precision inch. inches = whole + num/den with num < den; num = 0 means no
 * fraction (den = 1). `shown` is the signed value the text represents.
 * @typedef {{
 *   readonly negative: boolean,
 *   readonly whole: number,
 *   readonly num: number,
 *   readonly den: number,
 *   readonly shown: number,
 * }} RoundedInches
 */

/**
 * Difference actual - shown as a signed fraction of an inch. lessThan means the error is non-zero
 * but smaller than num/den, so it is displayed as "<num/den".
 * @typedef {{
 *   readonly negative: boolean,
 *   readonly lessThan: boolean,
 *   readonly num: number,
 *   readonly den: number,
 * }} RoundingError
 */

/**
 * A formatted quantity. `error` is the rounding-error text (e.g. `+1/32"`) or null when there is none.
 * @typedef {{ readonly text: string, readonly error: string | null }} FormattedValue
 */

/**
 * Parsed expression tree. Measures are already resolved to inches^dim.
 * @typedef {{ readonly k: 'q', readonly q: Quantity }
 *   | { readonly k: 'neg', readonly e: Node }
 *   | { readonly k: 'group', readonly e: Node }
 *   | { readonly k: 'bin', readonly op: BinaryOp, readonly l: Node, readonly r: Node }
 *   | { readonly k: 'post', readonly f: 'sq'|'pct', readonly e: Node }
 *   | { readonly k: 'func', readonly f: 'sqrt'|'recip', readonly e: Node }} Node
 */

/** @typedef {{ a?: number, b?: number, c?: number, A?: number, B?: number, C?: number }} TriangleInput */
/** @typedef {{ a: number, b: number, c: number, A: number, B: number, C: number, area: number, perimeter: number }} Triangle */
/** @typedef {{ rise?: number, run?: number, hyp?: number, angle?: number }} RightInput */

/**
 * @template T
 * @param {T} value
 * @returns {Result<T>}
 */
export function ok(value) {
  return { ok: true, value };
}

/**
 * @param {string} error
 * @returns {Result<never>}
 */
export function err(error) {
  return { ok: false, error };
}
