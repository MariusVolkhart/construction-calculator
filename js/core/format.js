// @ts-check
// Quantity -> display text for each DisplayFormat. Formatting never changes the Quantity, so
// cycling a result through the formats is re-formatting only.

import { roundInches, formatRounded, roundingError, formatRoundingError } from './fraction.js';

/** @typedef {import('./types.js').Quantity} Quantity */
/** @typedef {import('./types.js').Dimension} Dimension */
/** @typedef {import('./types.js').DisplayFormat} DisplayFormat */
/** @typedef {import('./types.js').FractionPrecision} FractionPrecision */
/** @typedef {import('./types.js').FormattedValue} FormattedValue */

const MINUS = '−';
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const IN_PER_FT = 12;
const M_PER_IN = 0.0254;

/**
 * Display unit exponent: 2 -> "²", -1 -> "⁻¹", 1 -> "".
 * @param {Dimension} dim
 * @returns {string}
 */
function exponent(dim) {
  if (dim === 1) return '';
  const digits = [...String(Math.abs(dim))].map((d) => SUPERSCRIPT[Number(d)]).join('');
  return (dim < 0 ? '⁻' : '') + digits;
}

/**
 * Fixed decimals with trailing zeros removed and no "-0".
 * @param {number} x finite
 * @param {number} places
 * @returns {string}
 */
export function formatDecimal(x, places) {
  const body = Math.abs(x).toFixed(places);
  const trimmed = body.includes('.') ? body.replace(/0+$/, '').replace(/\.$/, '') : body;
  return (x < 0 && Number(trimmed) !== 0 ? MINUS : '') + trimmed;
}

/**
 * Formats that would show the same text for this dimension are folded into one, so cycling skips
 * them: for area and volume, dec ft equals ft-in-frac (ft^n) and dec in equals in-frac (in^n). A
 * scalar is either a fraction (ft-in-frac, in-frac) or a decimal (dec ft, dec in, metric).
 * @param {Dimension} dim
 * @param {DisplayFormat} format
 * @returns {DisplayFormat}
 */
function canonicalFormat(dim, format) {
  if (dim === 0) return format === 'ftInFrac' || format === 'inFrac' ? 'ftInFrac' : 'decFt';
  if (dim === 1) return format;
  if (format === 'decFt') return 'ftInFrac';
  if (format === 'decIn') return 'inFrac';
  return format;
}

/**
 * The distinct formats a quantity of this dimension can cycle through, in cycle order.
 * @param {Dimension} dim
 * @returns {DisplayFormat[]}
 */
export function availableFormats(dim) {
  if (dim === 0) return ['ftInFrac', 'decFt'];
  if (dim === 1) return ['ftInFrac', 'inFrac', 'decFt', 'decIn', 'metric'];
  return ['ftInFrac', 'inFrac', 'metric'];
}

/**
 * The next format in the cycle for a quantity of this dimension.
 * @param {Dimension} dim
 * @param {DisplayFormat} current
 * @returns {DisplayFormat}
 */
export function nextFormat(dim, current) {
  const list = availableFormats(dim);
  const i = list.indexOf(canonicalFormat(dim, current));
  return list[(i + 1) % list.length];
}

/**
 * The formats the a⇄b key cycles through. A length shows ft-in-fraction, inch-fraction, decimal
 * feet; a scalar fraction or decimal; an area or volume (or any other exponent) ft or in.
 * Tapping the result cycles all of `availableFormats` instead.
 * @param {Dimension} dim
 * @returns {DisplayFormat[]}
 */
export function keyCycle(dim) {
  if (dim === 0) return ['ftInFrac', 'decFt'];
  if (dim === 1) return ['ftInFrac', 'inFrac', 'decFt'];
  return ['ftInFrac', 'inFrac'];
}

/**
 * The next format for the a⇄b key. A format that is not in the key's cycle (after canonicalising
 * the ones that read the same) goes to the first format in the cycle.
 * @param {Dimension} dim
 * @param {DisplayFormat} current
 * @returns {DisplayFormat}
 */
export function nextKeyFormat(dim, current) {
  const list = keyCycle(dim);
  const i = list.indexOf(canonicalFormat(dim, current));
  return list[(i + 1) % list.length];
}

/**
 * Length shown as a fraction: rounds to 1/precision first, so a carry crosses inch and foot
 * boundaries (11.99" at 1/16 is 1' 0").
 * @param {number} inches
 * @param {'ftInFrac' | 'inFrac'} format
 * @param {FractionPrecision} precision
 * @returns {FormattedValue}
 */
function formatFractional(inches, format, precision) {
  const r = roundInches(inches, precision);
  const e = roundingError(inches, r.shown, precision);
  const error = e ? formatRoundingError(e) : null;
  if (format === 'inFrac') return { text: `${formatRounded(r)}"`, error };
  const feet = Math.floor(r.whole / IN_PER_FT);
  if (feet === 0) return { text: `${formatRounded(r)}"`, error };
  const wholeInches = String(r.whole - feet * IN_PER_FT);
  const inchPart = r.num > 0 ? `${wholeInches} ${r.num}/${r.den}` : wholeInches;
  return { text: `${r.negative ? MINUS : ''}${feet}' ${inchPart}"`, error };
}

/**
 * A plain number shown as a fraction: whole plus fraction at the precision, with the rounding
 * error as a fraction. There is no unit, so the text has no inch mark.
 * @param {number} x
 * @param {FractionPrecision} precision
 * @returns {FormattedValue}
 */
function formatScalarFraction(x, precision) {
  const r = roundInches(x, precision);
  const e = roundingError(x, r.shown, precision);
  return { text: formatRounded(r), error: e ? formatRoundingError(e, '') : null };
}

/**
 * Decimal text plus unit, or a message when the exponent pushes the number out of range.
 * @param {number} x
 * @param {number} places
 * @param {string} unit
 * @returns {FormattedValue}
 */
function withUnit(x, places, unit) {
  if (!Number.isFinite(x)) return { text: 'Out of range', error: null };
  return { text: `${formatDecimal(x, places)} ${unit}`, error: null };
}

/**
 * @param {Quantity} q
 * @param {DisplayFormat} format
 * @param {FractionPrecision} precision used by the fraction formats of a length or a scalar
 * @returns {FormattedValue}
 */
export function formatQuantity(q, format, precision) {
  if (!Number.isFinite(q.value)) return { text: 'Error', error: null };
  const f = canonicalFormat(q.dim, format);
  if (q.dim === 0) {
    return f === 'ftInFrac' ? formatScalarFraction(q.value, precision) : { text: formatDecimal(q.value, 6), error: null };
  }
  if (q.dim === 1 && (f === 'ftInFrac' || f === 'inFrac')) {
    return formatFractional(q.value, f, precision);
  }
  const exp = exponent(q.dim);
  switch (f) {
    case 'ftInFrac':
    case 'decFt':
      return withUnit(q.value / IN_PER_FT ** q.dim, 4, `ft${exp}`);
    case 'inFrac':
    case 'decIn':
      return withUnit(q.value, 4, `in${exp}`);
    case 'metric':
      return q.dim === 1
        ? withUnit(q.value * M_PER_IN * 1000, 2, 'mm')
        : withUnit(q.value * M_PER_IN ** q.dim, q.dim === 2 ? 4 : 6, `m${exp}`);
  }
}
