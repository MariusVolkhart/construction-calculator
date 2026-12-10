// @ts-check
// Token helpers: keyboard text <-> tokens, display text, and the fraction-bar-vs-division rule.
// Used by the keyboard module, the keypad and the tests.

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
 * The text a token emits before the expression is normalised.
 * @param {readonly Token[]} tokens
 * @param {number} i
 * @returns {string}
 */
function rawText(tokens, i) {
  const tok = tokens[i];
  switch (tok.t) {
    case 'digit':
      return tok.d;
    case 'dot':
      return '.';
    case 'space':
      return ' ';
    case 'frac':
      return '/';
    case 'unit': {
      if (tok.u !== 'ft' && tok.u !== 'in') return ` ${tok.u}`;
      const next = tokens[i + 1];
      return (tok.u === 'ft' ? "'" : '"') + (next && (next.t === 'digit' || next.t === 'dot') ? ' ' : '');
    }
    case 'angle':
      return { deg: '°', amin: '′', asec: '″', pitch: ' pitch' }[tok.u];
    case 'op':
      return ` ${{ '+': '+', '-': MINUS, '*': TIMES, '/': DIVIDE }[tok.op]} `;
    case 'lparen':
      return '(';
    case 'rparen':
      return ')';
    case 'neg':
      return MINUS;
    case 'post':
      return tok.f === 'sq' ? '²' : '%';
    case 'func':
      return tok.f === 'sqrt' ? SQRT : '1/x';
    case 'value':
      return tok.label;
  }
}

/**
 * Display text of each token; joined they are the expression's text. A run of spaces shrinks to its
 * first space, which stays with the token that emitted it, and leading and trailing whitespace is
 * dropped from the first and last tokens. So a token's string can be shorter than what it emits, or empty.
 * @param {readonly Token[]} tokens
 * @returns {string[]}
 */
export function tokenTexts(tokens) {
  const raw = tokens.map((_, i) => rawText(tokens, i));
  /** @type {{ ch: string, owner: number }[]} */
  const kept = [];
  raw.forEach((text, owner) => {
    for (const ch of text) {
      if (ch === ' ' && kept.at(-1)?.ch === ' ') continue;
      kept.push({ ch, owner });
    }
  });
  while (kept.length > 0 && kept[0].ch.trim() === '') kept.shift();
  while (kept.length > 0 && kept[kept.length - 1].ch.trim() === '') kept.pop();
  const texts = tokens.map(() => '');
  for (const { ch, owner } of kept) texts[owner] += ch;
  return texts;
}

/**
 * What the expression line shows, one string per token. A `space` token (the calculator keeps one only
 * where it separates a whole number from its fraction, or is pending right of the cursor) shows as a
 * no-break space, so it has a width of its own, also next to an operator's padding. Every other token
 * shows what `tokenTexts` gives it in the list with the space tokens left out.
 * @param {readonly Token[]} tokens
 * @returns {string[]}
 */
export function displayTexts(tokens) {
  const rest = tokenTexts(tokens.filter((t) => t.t !== 'space'));
  let next = 0;
  return tokens.map((t) => (t.t === 'space' ? '\u00a0' : rest[next++]));
}

/**
 * Display text for an expression.
 * @param {readonly Token[]} tokens
 * @returns {string}
 */
export function tokensToText(tokens) {
  return tokenTexts(tokens).join('');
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
