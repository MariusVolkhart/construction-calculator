// @ts-check
// Token helpers: keyboard text <-> tokens, display text, the fraction-bar-vs-division rule, and the
// quick-fraction entry rule. Used by the keyboard module, the keypad and the tests.

import { ok, err } from './types.js';

/** @typedef {import('./types.js').Token} Token */
/** @template T @typedef {import('./types.js').Result<T>} Result */

const MINUS = '−';
const TIMES = '×';
const DIVIDE = '÷';
const SQRT = '√';

/**
 * Unit words accepted as text, longest first so "mm" and "cm" win over "m".
 * @type {ReadonlyArray<readonly [string, Token]>}
 */
const LENGTH_WORDS = [
  ['ft', { t: 'unit', u: 'ft' }],
  ['in', { t: 'unit', u: 'in' }],
  ['yd', { t: 'unit', u: 'yd' }],
  ['mm', { t: 'unit', u: 'mm' }],
  ['cm', { t: 'unit', u: 'cm' }],
  ['m', { t: 'unit', u: 'm' }],
];

/** @type {ReadonlyArray<readonly [string, Token]>} */
const ANGLE_WORDS = [
  ['pitch', { t: 'angle', u: 'pitch' }],
  ['deg', { t: 'angle', u: 'deg' }],
];

/**
 * Convert typed text into tokens. In 'length' mode (default) text is an expression; in 'angle' mode
 * the marks degree, prime, double prime and the word "pitch" become angle tokens. Spaces are kept as
 * tokens; the parser decides which are meaningful.
 * `/` is the fraction bar (whether it divides is decided by the parser); the division sign is
 * always division.
 * @param {string} text
 * @param {'length' | 'angle'} [mode]
 * @returns {Result<Token[]>}
 */
export function textToTokens(text, mode = 'length') {
  /** @type {Token[]} */
  const out = [];
  const words = mode === 'angle' ? ANGLE_WORDS : LENGTH_WORDS;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch >= '0' && ch <= '9') {
      const prevIsNumber = i > 0 && /[0-9.]/.test(text[i - 1]);
      if (ch === '1' && text.startsWith('1/x', i) && !prevIsNumber) {
        out.push({ t: 'func', f: 'recip' });
        i += 3;
        continue;
      }
      out.push({ t: 'digit', d: ch });
      i++;
      continue;
    }
    /** @type {Token | null} */
    let simple = null;
    switch (ch) {
      case '.':
        simple = { t: 'dot' };
        break;
      case ' ':
        simple = { t: 'space' };
        break;
      case '/':
        simple = { t: 'frac' };
        break;
      case '+':
        simple = { t: 'op', op: '+' };
        break;
      case '-':
      case MINUS:
      case '–':
        simple = { t: 'op', op: '-' };
        break;
      case '*':
      case TIMES:
        simple = { t: 'op', op: '*' };
        break;
      case DIVIDE:
        simple = { t: 'op', op: '/' };
        break;
      case '(':
        simple = { t: 'lparen' };
        break;
      case ')':
        simple = { t: 'rparen' };
        break;
      case '²':
        simple = { t: 'post', f: 'sq' };
        break;
      case '%':
        simple = { t: 'post', f: 'pct' };
        break;
      case SQRT:
        simple = { t: 'func', f: 'sqrt' };
        break;
      case "'":
      case '′':
        simple = mode === 'angle' ? { t: 'angle', u: 'amin' } : { t: 'unit', u: 'ft' };
        break;
      case '"':
      case '″':
        simple = mode === 'angle' ? { t: 'angle', u: 'asec' } : { t: 'unit', u: 'in' };
        break;
      case '°':
        simple = mode === 'angle' ? { t: 'angle', u: 'deg' } : null;
        break;
      default:
        break;
    }
    if (simple) {
      out.push(simple);
      i++;
      continue;
    }
    const word = words.find(([w]) => text.startsWith(w, i));
    if (word) {
      out.push(word[1]);
      i += word[0].length;
      continue;
    }
    return err(`Unexpected character '${ch}'`);
  }
  return ok(out);
}

/**
 * Display text for an expression.
 * @param {readonly Token[]} tokens
 * @returns {string}
 */
export function tokensToText(tokens) {
  let s = '';
  tokens.forEach((tok, i) => {
    switch (tok.t) {
      case 'digit':
        s += tok.d;
        break;
      case 'dot':
        s += '.';
        break;
      case 'space':
        s += ' ';
        break;
      case 'frac':
        s += '/';
        break;
      case 'unit': {
        if (tok.u === 'ft' || tok.u === 'in') {
          s += tok.u === 'ft' ? "'" : '"';
          const next = tokens[i + 1];
          if (next && (next.t === 'digit' || next.t === 'dot')) s += ' ';
        } else {
          s += ` ${tok.u}`;
        }
        break;
      }
      case 'angle':
        s += { deg: '°', amin: '′', asec: '″', pitch: ' pitch' }[tok.u];
        break;
      case 'op':
        s += ` ${{ '+': '+', '-': MINUS, '*': TIMES, '/': DIVIDE }[tok.op]} `;
        break;
      case 'lparen':
        s += '(';
        break;
      case 'rparen':
        s += ')';
        break;
      case 'neg':
        s += MINUS;
        break;
      case 'post':
        s += tok.f === 'sq' ? '²' : '%';
        break;
      case 'func':
        s += tok.f === 'sqrt' ? SQRT : '1/x';
        break;
      case 'value':
        s += tok.label;
        break;
    }
  });
  return s.replace(/ {2,}/g, ' ').trim();
}

/**
 * Index of the first token of the digit run that ends at `end` (exclusive), or -1 if there is none.
 * @param {readonly Token[]} tokens
 * @param {number} end
 * @returns {number}
 */
function digitRunStart(tokens, end) {
  let start = end;
  while (start > 0 && tokens[start - 1].t === 'digit') start--;
  return start === end ? -1 : start;
}

/**
 * The fraction-bar-vs-division rule. The `frac` token at index `i` is a fraction
 * bar only when
 *  - the integer on its left has no `.` and no unit mark and is not itself a denominator, and
 *  - the integer on its right is not continued by a `.`, a unit mark other than `"`, a postfix
 *    operator, or another `frac`.
 * Anywhere else it is division. So `3/8"`, `7" 3/8` and `6/4` are fractions, while `10 / 2.5`,
 * `10/(2+3)`, `12'/4` and `12/3'` divide.
 * @param {readonly Token[]} tokens
 * @param {number} i
 * @returns {boolean}
 */
export function isFractionBar(tokens, i) {
  if (i < 0 || i >= tokens.length || tokens[i].t !== 'frac') return false;
  const leftStart = digitRunStart(tokens, i);
  if (leftStart < 0) return false;
  const before = tokens[leftStart - 1];
  if (before && (before.t === 'dot' || before.t === 'frac')) return false;

  let rightEnd = i + 1;
  while (rightEnd < tokens.length && tokens[rightEnd].t === 'digit') rightEnd++;
  if (rightEnd === i + 1) return false;
  const after = tokens[rightEnd];
  if (!after) return true;
  if (after.t === 'dot' || after.t === 'post' || after.t === 'frac') return false;
  if (after.t === 'unit' && after.u !== 'in') return false;
  return true;
}

/**
 * Whether the tokens end in an integer that a quick-fraction key should attach to as a mixed number:
 * a digit run with no `.` before it, that is not a denominator and not already the numerator of a
 * mixed number. After `5 3` (feet then inches by space) the 3 is inches, so a fraction may follow:
 * `5 3 1/2`.
 * @param {readonly Token[]} tokens
 * @returns {boolean}
 */
function endsInMixableInteger(tokens) {
  const start = digitRunStart(tokens, tokens.length);
  if (start < 0) return false;
  const before = tokens[start - 1];
  if (before && (before.t === 'dot' || before.t === 'frac')) return false;
  if (before && before.t === 'space' && tokens[start - 2]?.t === 'digit') {
    const feetStart = digitRunStart(tokens, start - 1);
    const beforeFeet = tokens[feetStart - 1];
    return !(beforeFeet && (beforeFeet.t === 'dot' || beforeFeet.t === 'frac' || beforeFeet.t === 'space'));
  }
  return true;
}

/**
 * Tokens a quick-fraction key appends: `space digits frac digits` right after an integer (forming a
 * mixed number), `digits frac digits` anywhere else.
 * @param {readonly Token[]} tokens current expression
 * @param {string} fraction like "3/8"
 * @returns {Result<Token[]>}
 */
export function quickFractionTokens(tokens, fraction) {
  const m = /^(\d+)\/(\d+)$/.exec(fraction);
  if (!m) return err(`'${fraction}' is not a fraction`);
  if (Number(m[2]) === 0) return err("Fraction denominator can't be zero");
  /** @type {Token[]} */
  const out = [];
  if (endsInMixableInteger(tokens)) out.push({ t: 'space' });
  for (const d of m[1]) out.push({ t: 'digit', d });
  out.push({ t: 'frac' });
  for (const d of m[2]) out.push({ t: 'digit', d });
  return ok(out);
}
