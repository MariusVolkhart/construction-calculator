// @ts-check
// Unit tables for the eleven conversion categories and convert().
//
// Every unit converts to and from its category's base unit through toBase/fromBase functions, so
// scale-factor units, affine units (degF, degC) and non-linear units (pitch, percent grade) share
// one shape. Base units: length in, area in^2, volume in^3, pressure Pa, force N, torque N*m, density kg/m^3,
// temperature K, flow m^3/s, velocity m/s, angle rad.
//
// Exact definitions used: 1 in = 25.4 mm, 1 ft = 0.3048 m, 1 yd = 0.9144 m,
// 1 lb = 0.45359237 kg, standard gravity g = 9.80665 m/s^2, 1 US gal = 231 in^3 = 4 US qt,
// 1 board foot = 144 in^3, 1 yd^3 = 27 ft^3, 1 psf = 1/144 psi, 1 acre = 43 560 ft^2
// (international foot), 1 square = 100 ft^2.
//
// Torque: 1 ft*lbf = 0.3048 m x 4.4482216152605 N = 1.3558179483314004 N*m, and 1 in*lbf is
// 1 ft*lbf / 12 (written as a division so 12 in*lb is exactly 1 ft*lb).
//
// Weight vs mass: the force/weight category treats pounds, ounces, tons, kilograms and tonnes as
// weights through standard gravity, so 1 lb is the same as 1 lbf and 1 kg is 9.80665 N.
//
// Non-exact pressure factors, from NIST SP 811, Appendix B.8 (conversion factors, pressure):
// https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b8
//   inch of water, conventional = 2.490 889 E+02 Pa
//   inch of mercury, conventional = 3.386 389 E+03 Pa
// "Conventional" means the conventional reference conditions: water density 1000 kg/m^3, mercury
// density 13 595.1 kg/m^3, and standard gravity 9.80665 m/s^2. NIST also lists temperature-referenced
// variants (inHg at 32 degF = 3.386 38 E+03 Pa, inH2O at 39.2 degF = 2.490 82 E+02 Pa); those are
// deliberately not used here.

import { ok, err } from './types.js';
import { parseDms, formatDms, TAN_LIMIT } from './angle.js';

/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').UnitCategory} UnitCategory */
/** @typedef {import('./types.js').Dimension} Dimension */
/** @template T @typedef {import('./types.js').Result<T>} Result */

const IN_M = 0.0254;
const FT_M = 0.3048;
const YD_M = 0.9144;
const LB_KG = 0.45359237;
const G = 9.80665;
const LBF_N = LB_KG * G;
/** N*m per ft*lbf */
const FTLBF_NM = LBF_N * FT_M;
/** m^2 per in^2 and m^3 per in^3 */
const IN2_M2 = IN_M * IN_M;
const IN3_M3 = IN_M * IN_M * IN_M;
const PI = Math.PI;

/** @type {readonly UnitCategory[]} */
export const CATEGORIES = Object.freeze(
  /** @type {UnitCategory[]} */ ([
    'length',
    'area',
    'volume',
    'pressure',
    'force',
    'torque',
    'density',
    'temperature',
    'flow',
    'velocity',
    'angle',
  ]),
);

/** @type {Readonly<Record<UnitCategory, string>>} */
export const CATEGORY_LABELS = Object.freeze({
  length: 'Length',
  area: 'Area',
  volume: 'Volume',
  pressure: 'Pressure / stress',
  force: 'Force / weight',
  torque: 'Torque',
  density: 'Density',
  temperature: 'Temperature',
  flow: 'Flow',
  velocity: 'Velocity',
  angle: 'Angle / slope',
});

/**
 * A unit that is `num / den` base units: toBase(v) = v x num / den. Writing metric lengths as a
 * division keeps 25.4 mm exactly 1 in.
 * @param {string} id
 * @param {string} symbol
 * @param {string} name
 * @param {UnitCategory} category
 * @param {number} num
 * @param {number} [den]
 * @param {Dimension} [dim]
 * @returns {Unit}
 */
function ratio(id, symbol, name, category, num, den = 1, dim) {
  const base = { id, symbol, name, category, toBase: (/** @type {number} */ v) => (v * num) / den };
  const unit = { ...base, fromBase: (/** @type {number} */ v) => (v * den) / num };
  return dim === undefined ? unit : { ...unit, dim };
}

/**
 * @param {number} rad
 * @param {number} perUnit tangent multiplier: 12 for pitch (x/12), 100 for percent grade
 * @returns {number} NaN at or beyond a right angle, where the slope is undefined
 */
function slopeFromAngle(rad, perUnit) {
  return Math.abs(rad) >= TAN_LIMIT ? NaN : perUnit * Math.tan(rad);
}

/** @type {readonly Unit[]} */
export const UNITS = Object.freeze([
  ratio('in', 'in', 'inches', 'length', 1, 1, 1),
  ratio('ft', 'ft', 'feet', 'length', 12, 1, 1),
  ratio('yd', 'yd', 'yards', 'length', 36, 1, 1),
  ratio('mi', 'mi', 'miles', 'length', 63360, 1, 1),
  ratio('mm', 'mm', 'millimeters', 'length', 1, 25.4, 1),
  ratio('cm', 'cm', 'centimeters', 'length', 1, 2.54, 1),
  ratio('m', 'm', 'meters', 'length', 1, IN_M, 1),
  ratio('km', 'km', 'kilometers', 'length', 1000, IN_M, 1),

  ratio('in2', 'in²', 'square inches', 'area', 1, 1, 2),
  ratio('ft2', 'ft²', 'square feet', 'area', 144, 1, 2),
  ratio('yd2', 'yd²', 'square yards', 'area', 1296, 1, 2),
  ratio('acre', 'acre', 'acres', 'area', 43560 * 144, 1, 2),
  ratio('sq', 'squares', 'roofing squares', 'area', 100 * 144, 1, 2),
  ratio('m2', 'm²', 'square meters', 'area', 1, IN2_M2, 2),
  ratio('ha', 'ha', 'hectares', 'area', 10000, IN2_M2, 2),

  ratio('in3', 'in³', 'cubic inches', 'volume', 1, 1, 3),
  ratio('ft3', 'ft³', 'cubic feet', 'volume', 1728, 1, 3),
  ratio('yd3', 'yd³', 'cubic yards', 'volume', 46656, 1, 3),
  ratio('bf', 'board ft', 'board feet', 'volume', 144, 1, 3),
  ratio('gal', 'US gal', 'US gallons', 'volume', 231, 1, 3),
  ratio('qt', 'US qt', 'US quarts', 'volume', 231 / 4, 1, 3),
  ratio('L', 'L', 'liters', 'volume', 0.001, IN3_M3, 3),
  ratio('m3', 'm³', 'cubic meters', 'volume', 1, IN3_M3, 3),

  ratio('psi', 'psi', 'pounds per square inch', 'pressure', LBF_N, IN2_M2),
  ratio('psf', 'psf', 'pounds per square foot', 'pressure', LBF_N, 144 * IN2_M2),
  ratio('ksi', 'ksi', 'kips per square inch', 'pressure', 1000 * LBF_N, IN2_M2),
  ratio('Pa', 'Pa', 'pascals', 'pressure', 1),
  ratio('kPa', 'kPa', 'kilopascals', 'pressure', 1e3),
  ratio('MPa', 'MPa', 'megapascals', 'pressure', 1e6),
  ratio('bar', 'bar', 'bar', 'pressure', 1e5),
  ratio('inH2O', 'inH₂O', 'inches of water', 'pressure', 249.0889),
  ratio('inHg', 'inHg', 'inches of mercury', 'pressure', 3386.389),

  ratio('lbf', 'lbf', 'pounds-force', 'force', LBF_N),
  ratio('kip', 'kip', 'kips', 'force', 1000 * LBF_N),
  ratio('N', 'N', 'newtons', 'force', 1),
  ratio('kN', 'kN', 'kilonewtons', 'force', 1000),
  ratio('oz', 'oz', 'ounces', 'force', LBF_N / 16),
  ratio('lb', 'lb', 'pounds', 'force', LBF_N),
  ratio('ton', 'ton', 'short tons', 'force', 2000 * LBF_N),
  ratio('kg', 'kg', 'kilograms', 'force', G),
  ratio('tonne', 'tonne', 'metric tonnes', 'force', 1000 * G),

  ratio('inlb', 'in·lb', 'inch-pounds', 'torque', FTLBF_NM, 12),
  ratio('ftlb', 'ft·lb', 'foot-pounds', 'torque', FTLBF_NM),
  ratio('Nm', 'N·m', 'newton-metres', 'torque', 1),

  ratio('lbft3', 'lb/ft³', 'pounds per cubic foot', 'density', LB_KG, FT_M ** 3),
  ratio('lbyd3', 'lb/yd³', 'pounds per cubic yard', 'density', LB_KG, YD_M ** 3),
  ratio('tonyd3', 'ton/yd³', 'short tons per cubic yard', 'density', 2000 * LB_KG, YD_M ** 3),
  ratio('kgm3', 'kg/m³', 'kilograms per cubic meter', 'density', 1),

  {
    id: 'degF',
    symbol: '°F',
    name: 'degrees Fahrenheit',
    category: 'temperature',
    toBase: (v) => ((v - 32) * 5) / 9 + 273.15,
    fromBase: (k) => ((k - 273.15) * 9) / 5 + 32,
  },
  {
    id: 'degC',
    symbol: '°C',
    name: 'degrees Celsius',
    category: 'temperature',
    toBase: (v) => v + 273.15,
    fromBase: (k) => k - 273.15,
  },
  ratio('K', 'K', 'kelvin', 'temperature', 1),

  ratio('gpm', 'gpm', 'US gallons per minute', 'flow', 231 * IN3_M3, 60),
  ratio('cfm', 'cfm', 'cubic feet per minute', 'flow', 1728 * IN3_M3, 60),
  ratio('Ls', 'L/s', 'liters per second', 'flow', 0.001),
  ratio('m3h', 'm³/h', 'cubic meters per hour', 'flow', 1, 3600),

  ratio('fts', 'ft/s', 'feet per second', 'velocity', FT_M),
  ratio('ftmin', 'ft/min', 'feet per minute', 'velocity', FT_M, 60),
  ratio('mph', 'mph', 'miles per hour', 'velocity', 5280 * FT_M, 3600),
  ratio('ms', 'm/s', 'meters per second', 'velocity', 1),
  ratio('kmh', 'km/h', 'kilometers per hour', 'velocity', 1000, 3600),

  ratio('deg', '°', 'degrees', 'angle', PI, 180),
  {
    ...ratio('dms', 'D°M′S″', 'degrees, minutes, seconds', 'angle', PI, 180),
    parse: parseDms,
    format: formatDms,
  },
  ratio('rad', 'rad', 'radians', 'angle', 1),
  {
    id: 'pitch',
    symbol: 'x/12',
    name: 'pitch, rise per 12 of run',
    category: 'angle',
    toBase: (v) => Math.atan(v / 12),
    fromBase: (rad) => slopeFromAngle(rad, 12),
  },
  {
    id: 'grade',
    symbol: '%',
    name: 'percent grade',
    category: 'angle',
    toBase: (v) => Math.atan(v / 100),
    fromBase: (rad) => slopeFromAngle(rad, 100),
  },
]);

/** @type {ReadonlyMap<string, Unit>} */
const BY_ID = new Map(UNITS.map((u) => [u.id, u]));

/**
 * @param {string} id
 * @returns {Unit | undefined}
 */
export function getUnit(id) {
  return BY_ID.get(id);
}

/**
 * @param {UnitCategory} category
 * @returns {Unit[]} in display order
 */
export function unitsIn(category) {
  return UNITS.filter((u) => u.category === category);
}

/**
 * Unit id of a Quantity's stored base for its dimension (inches, square inches, cubic inches), or
 * null when the dimension is not a length, area or volume.
 * @param {Dimension} dim
 * @returns {string | null}
 */
export function baseUnitIdForDim(dim) {
  return dim === 1 ? 'in' : dim === 2 ? 'in2' : dim === 3 ? 'in3' : null;
}

/**
 * What the converter prefills from the calculator's result when the Convert tab is selected. A
 * dimensionless result prefills the value in any category. A length, area or volume prefills the
 * value and the From unit only when the remembered category is that dimension's own; the category
 * itself is never changed.
 * @param {number} dim dimension of the calculator's result
 * @param {UnitCategory} category the converter's remembered category
 * @returns {{ from: string | null } | null} `from` is the unit to select, null for the value alone; null when nothing is prefilled
 */
export function prefillFor(dim, category) {
  if (dim === 0) return { from: null };
  const base = baseUnitIdForDim(dim);
  return base !== null && BY_ID.get(base)?.category === category ? { from: base } : null;
}

/**
 * Convert a number between two units of the same category.
 * @param {number} value
 * @param {string} fromUnitId
 * @param {string} toUnitId
 * @returns {Result<number>}
 */
export function convert(value, fromUnitId, toUnitId) {
  const from = BY_ID.get(fromUnitId);
  if (!from) return err(`Unknown unit '${fromUnitId}'`);
  const to = BY_ID.get(toUnitId);
  if (!to) return err(`Unknown unit '${toUnitId}'`);
  if (from.category !== to.category) {
    return err(`Can't convert ${CATEGORY_LABELS[from.category]} to ${CATEGORY_LABELS[to.category]}`);
  }
  if (!Number.isFinite(value)) return err('Not a number');
  const result = to.fromBase(from.toBase(value));
  if (!Number.isFinite(result)) {
    return err(
      to.category === 'angle'
        ? 'Pitch and grade are undefined at 90° or more'
        : 'Result is too large',
    );
  }
  return ok(result + 0);
}

/** Units whose values can be negative (degrees F and C) or need marks (D°M′S″), so the decimal keypad cannot enter them. */
const TEXT_ENTRY_IDS = new Set(['degF', 'degC']);

/**
 * The `inputmode` for the Convert value field when `unit` is the source unit: `decimal` (the iOS
 * number pad) for plain numbers, `text` for the units that need a minus sign or ° ′ ″.
 * @param {Unit} unit
 * @returns {'decimal' | 'text'}
 */
export function valueInputMode(unit) {
  return unit.parse || TEXT_ENTRY_IDS.has(unit.id) ? 'text' : 'decimal';
}
