// @ts-check
// Angle parsing and formatting: decimal degrees, degrees-minutes-seconds, pitch (x/12), percent grade.
// Angles are radians internally.

import { ok, err } from './types.js';
import { textToTokens, tokensToText } from './tokens.js';
import { formatDecimal } from './format.js';

/** @typedef {import('./types.js').Token} Token */
/** @typedef {import('./types.js').AngleFormat} AngleFormat */
/** @template T @typedef {import('./types.js').Result<T>} Result */

const MINUS = '−';
const DEG = '°';
const MIN = '′';
const SEC = '″';

/** Pitch and grade are undefined at and beyond a right angle. */
export const TAN_LIMIT = Math.PI / 2 - 1e-9;

/**
 * @param {number} deg
 * @returns {number}
 */
export function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * @param {number} rad
 * @returns {number}
 */
export function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

/**
 * @param {Token} tok
 * @returns {string}
 */
function show(tok) {
  return tokensToText([tok]);
}

/**
 * Parse angle-field tokens: `number [deg [number min [number sec]]]`, `number pitch`, or a bare
 * number (decimal degrees). Spaces are ignored. The result is in radians.
 * @param {readonly Token[]} tokens
 * @returns {Result<number>}
 */
export function parseAngleTokens(tokens) {
  const ts = tokens.filter((t) => t.t !== 'space');
  if (ts.length === 0) return err('Enter an angle');
  if (ts[0].t === 'op' && ts[0].op === '-') return err('Angles must be positive');
  let i = 0;

  /** @returns {Result<number>} */
  const readNumber = () => {
    const first = ts[i];
    if (!first) return err('Expected a number');
    if (first.t !== 'digit' && first.t !== 'dot') {
      return err(`Expected a number but found '${show(first)}'`);
    }
    let text = '';
    while (ts[i]?.t === 'digit') text += /** @type {{ d: string }} */ (ts[i++]).d;
    if (ts[i]?.t === 'dot') {
      i++;
      text += '.';
      const start = i;
      while (ts[i]?.t === 'digit') text += /** @type {{ d: string }} */ (ts[i++]).d;
      if (i === start) return err('Incomplete number');
    }
    return ok(Number(text));
  };

  const first = readNumber();
  if (!first.ok) return first;
  let degrees = first.value;
  const mark = ts[i];

  if (mark && mark.t === 'angle') {
    i++;
    if (mark.u === 'pitch') {
      degrees = radToDeg(Math.atan(first.value / 12));
    } else if (mark.u === 'deg') {
      if (i < ts.length) {
        const minutes = readNumber();
        if (!minutes.ok) return minutes;
        if (ts[i]?.t !== 'angle' || /** @type {{ u: string }} */ (ts[i]).u !== 'amin') {
          return err(`Minutes need a ${MIN} mark`);
        }
        i++;
        if (minutes.value >= 60) return err('Minutes must be less than 60');
        degrees += minutes.value / 60;
        if (i < ts.length) {
          const seconds = readNumber();
          if (!seconds.ok) return seconds;
          if (ts[i]?.t !== 'angle' || /** @type {{ u: string }} */ (ts[i]).u !== 'asec') {
            return err(`Seconds need a ${SEC} mark`);
          }
          i++;
          if (seconds.value >= 60) return err('Seconds must be less than 60');
          degrees += seconds.value / 3600;
        }
      }
    } else {
      return err('Minutes and seconds need a degrees value first');
    }
  }

  if (i < ts.length) return err(`Unexpected '${show(ts[i])}'`);
  const rad = degToRad(degrees);
  if (!Number.isFinite(rad)) return err('Angle is too large');
  return ok(rad);
}

/**
 * Parse typed angle text such as `36.87`, `36° 52′ 12″` or `9 pitch`.
 * @param {string} text
 * @returns {Result<number>} radians
 */
export function parseAngle(text) {
  const tokens = textToTokens(text, 'angle');
  return tokens.ok ? parseAngleTokens(tokens.value) : tokens;
}

/**
 * Unit parser for the degrees-minutes-seconds unit: text to decimal degrees, or null.
 * @param {string} text
 * @returns {number | null}
 */
export function parseDms(text) {
  const r = parseAngle(text);
  return r.ok ? radToDeg(r.value) : null;
}

/**
 * @param {number} deg
 * @returns {string} like `36.8699°`
 */
export function formatDegrees(deg) {
  return `${formatDecimal(deg, 4)}${DEG}`;
}

/**
 * Degrees, minutes and whole seconds; seconds carry into minutes and degrees.
 * @param {number} deg
 * @returns {string} like `36° 52′ 12″`
 */
export function formatDms(deg) {
  const total = Math.round(Math.abs(deg) * 3600);
  const d = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${deg < 0 && total > 0 ? MINUS : ''}${d}${DEG} ${m}${MIN} ${s}${SEC}`;
}

/**
 * Rise per 12 of run, up to two decimals, e.g. `9/12`; null at 90 degrees or more.
 * @param {number} rad
 * @returns {string | null}
 */
export function formatPitch(rad) {
  if (Math.abs(rad) >= TAN_LIMIT) return null;
  return `${formatDecimal(12 * Math.tan(rad), 2)}/12`;
}

/**
 * Percent grade, up to two decimals, e.g. `2.08%`; null at 90 degrees or more.
 * @param {number} rad
 * @returns {string | null}
 */
export function formatGrade(rad) {
  if (Math.abs(rad) >= TAN_LIMIT) return null;
  return `${formatDecimal(100 * Math.tan(rad), 2)}%`;
}

/**
 * @param {number} rad
 * @param {AngleFormat} format
 * @returns {string} pitch falls back to decimal degrees where pitch is undefined
 */
export function formatAngle(rad, format) {
  const deg = radToDeg(rad);
  switch (format) {
    case 'dms':
      return formatDms(deg);
    case 'pitch':
      return formatPitch(rad) ?? formatDegrees(deg);
    case 'deg':
      return formatDegrees(deg);
  }
}
