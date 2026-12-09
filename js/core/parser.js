// @ts-check
// Tokens -> expression tree. Measures (feet-inch-fraction,
// inches, yards, metric, scalars) are resolved to Quantities in inches^dim while parsing.
//
// Space grammar (the lexer keeps a space only between an integer and a following digit):
//   int SPACE int/int     mixed number: 5 3/16 is 5.1875, or 5 3/16" in inches
//   int SPACE rest        the space is an implied foot mark: 5 3 is 5' 3" (63 in). `rest` is what
//                         can follow a foot mark: 3, 3.5, 3", 3 1/2 or 3/8. So 5 3 1/2 is 5' 3 1/2".
//   5.5 3, 5 3', 5" 3, 5 3 6 stay errors: feet must be an integer, and nothing can follow the inches.
// Mixed numbers win over the implied foot mark, so 10 6/2 is 13 and not a length.

import { ok, err } from './types.js';
import { isFractionBar } from './tokens.js';
import { qty, scalar } from './quantity.js';

/** @typedef {import('./types.js').Token} Token */
/** @typedef {import('./types.js').Node} Node */
/** @typedef {import('./types.js').Quantity} Quantity */
/** @typedef {import('./types.js').BinaryOp} BinaryOp */
/** @template T @typedef {import('./types.js').Result<T>} Result */

const MINUS = '−';

/**
 * @typedef {{ k: 'num', text: string, isInt: boolean }
 *   | { k: 'space' }
 *   | { k: 'fbar' }
 *   | { k: 'unit', u: 'ft'|'in'|'yd'|'mm'|'cm'|'m' }
 *   | { k: 'op', op: BinaryOp }
 *   | { k: 'lparen' }
 *   | { k: 'rparen' }
 *   | { k: 'neg' }
 *   | { k: 'post', f: 'sq'|'pct' }
 *   | { k: 'func', f: 'sqrt'|'recip' }
 *   | { k: 'value', q: Quantity }} Lexeme
 */

/**
 * @param {Lexeme} lx
 * @returns {string}
 */
function describe(lx) {
  switch (lx.k) {
    case 'num':
      return `number ${lx.text}`;
    case 'space':
      return 'space';
    case 'fbar':
      return "'/'";
    case 'unit':
      return lx.u === 'ft' ? "'''" : lx.u === 'in' ? "'\"'" : `'${lx.u}'`;
    case 'op':
      return `'${{ '+': '+', '-': MINUS, '*': '×', '/': '÷' }[lx.op]}'`;
    case 'lparen':
      return "'('";
    case 'rparen':
      return "')'";
    case 'neg':
      return `'${MINUS}'`;
    case 'post':
      return lx.f === 'sq' ? "'²'" : "'%'";
    case 'func':
      return lx.f === 'sqrt' ? "'√'" : "'1/x'";
    case 'value':
      return 'value';
  }
}

/**
 * Group digit/dot tokens into numbers, classify each `frac` as fraction bar or division, and keep
 * only the spaces that can separate a whole number from its fraction.
 * @param {readonly Token[]} tokens
 * @returns {Result<Lexeme[]>}
 */
function lex(tokens) {
  /** @type {Lexeme[]} */
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    switch (tok.t) {
      case 'digit':
      case 'dot': {
        let text = '';
        let j = i;
        while (j < tokens.length && tokens[j].t === 'digit') text += /** @type {{ d: string }} */ (tokens[j++]).d;
        let isInt = true;
        if (tokens[j]?.t === 'dot') {
          isInt = false;
          text += '.';
          j++;
          const fracStart = j;
          while (j < tokens.length && tokens[j].t === 'digit') text += /** @type {{ d: string }} */ (tokens[j++]).d;
          if (j === fracStart) return err('Incomplete number');
          if (tokens[j]?.t === 'dot') return err("Unexpected '.'");
        }
        out.push({ k: 'num', text, isInt });
        i = j;
        continue;
      }
      case 'space': {
        const prev = out[out.length - 1];
        if (prev && prev.k === 'num' && prev.isInt && tokens[i + 1]?.t === 'digit') out.push({ k: 'space' });
        break;
      }
      case 'frac':
        out.push(isFractionBar(tokens, i) ? { k: 'fbar' } : { k: 'op', op: '/' });
        break;
      case 'unit':
        out.push({ k: 'unit', u: tok.u });
        break;
      case 'angle':
        return err("Angle marks (° ′ ″ pitch) only work in an angle field");
      case 'op':
        out.push({ k: 'op', op: tok.op });
        break;
      case 'lparen':
        out.push({ k: 'lparen' });
        break;
      case 'rparen':
        out.push({ k: 'rparen' });
        break;
      case 'neg':
        out.push({ k: 'neg' });
        break;
      case 'post':
        out.push({ k: 'post', f: tok.f });
        break;
      case 'func':
        out.push({ k: 'func', f: tok.f });
        break;
      case 'value': {
        const v = tok.v;
        const q = v.kind === 'quantity' ? v.q : scalar((v.rad * 180) / Math.PI);
        out.push({ k: 'value', q });
        break;
      }
    }
    i++;
  }
  return ok(out);
}

/**
 * Parse tokens into an expression tree. Missing closing parentheses at the end are auto-closed.
 * @param {readonly Token[]} tokens
 * @returns {Result<Node>}
 */
export function parse(tokens) {
  const lexed = lex(tokens);
  if (!lexed.ok) return lexed;
  const lx = lexed.value;
  if (lx.length === 0) return err('Nothing to calculate');
  let i = 0;

  /** @returns {Lexeme | undefined} */
  const peek = () => lx[i];

  /**
   * @param {number} offset
   * @returns {boolean} whether lexeme i+offset is an integer followed by a fraction bar
   */
  const intThenBar = (offset) => {
    const a = lx[i + offset];
    return a !== undefined && a.k === 'num' && a.isInt && lx[i + offset + 1]?.k === 'fbar';
  };

  /**
   * Reads `integer fbar integer` at the cursor.
   * @returns {Result<number>}
   */
  const readFraction = () => {
    const n = /** @type {{ text: string }} */ (lx[i++]);
    i++;
    const d = /** @type {{ text: string }} */ (lx[i++]);
    const den = Number(d.text);
    if (den === 0) return err("Fraction denominator can't be zero");
    return ok(Number(n.text) / den);
  };

  /** Consumes a `"` if present. @returns {boolean} */
  const takeInchMark = () => {
    const t = peek();
    if (t && t.k === 'unit' && t.u === 'in') {
      i++;
      return true;
    }
    return false;
  };

  /**
   * @param {number} inches
   * @returns {Result<Node>}
   */
  const lengthNode = (inches) => nodeOf(qty(inches, 1));

  /**
   * @param {Result<Quantity>} r
   * @returns {Result<Node>}
   */
  const nodeOf = (r) => (r.ok ? ok({ k: 'q', q: r.value }) : r);

  /**
   * The inches that follow a whole number of feet, written with a foot mark (`5' 3"`) or with only
   * a space (`5 3`). The cursor is just past the mark or the space.
   * @param {number} feet
   * @returns {Result<Node>}
   */
  const feetTail = (feet) => {
    let inches = feet * 12;
    const t = peek();
    if (t && t.k === 'num') {
      if (intThenBar(0)) {
        const f = readFraction();
        if (!f.ok) return f;
        inches += f.value;
        takeInchMark();
      } else if (t.isInt && lx[i + 1]?.k === 'space' && intThenBar(2)) {
        const whole = Number(t.text);
        i += 2;
        const f = readFraction();
        if (!f.ok) return f;
        inches += whole + f.value;
        takeInchMark();
      } else {
        i++;
        inches += Number(t.text);
        if (takeInchMark() && intThenBar(0)) {
          const f = readFraction();
          if (!f.ok) return f;
          inches += f.value;
          takeInchMark();
        }
      }
    }
    return lengthNode(inches);
  };

  /** @returns {Result<Node>} */
  const parseMeasure = () => {
    const first = /** @type {{ text: string, isInt: boolean }} */ (lx[i++]);
    const n1 = Number(first.text);
    const next = peek();

    if (next && next.k === 'fbar') {
      i--;
      const f = readFraction();
      if (!f.ok) return f;
      return takeInchMark() ? lengthNode(f.value) : nodeOf(qty(f.value, 0));
    }

    if (next && next.k === 'space') {
      i++;
      if (!intThenBar(0)) return feetTail(n1);
      const f = readFraction();
      if (!f.ok) return f;
      return takeInchMark() ? lengthNode(n1 + f.value) : nodeOf(qty(n1 + f.value, 0));
    }

    if (next && next.k === 'unit') {
      i++;
      switch (next.u) {
        case 'ft':
          return feetTail(n1);
        case 'in': {
          let inches = n1;
          if (intThenBar(0)) {
            const f = readFraction();
            if (!f.ok) return f;
            inches += f.value;
            takeInchMark();
          }
          return lengthNode(inches);
        }
        case 'yd':
          return lengthNode(n1 * 36);
        case 'mm':
          return lengthNode(n1 / 25.4);
        case 'cm':
          return lengthNode(n1 / 2.54);
        case 'm':
          return lengthNode(n1 / 0.0254);
      }
    }

    return nodeOf(qty(n1, 0));
  };

  /**
   * Parses `expr [")"]` after an opening parenthesis; a missing `)` at the end of input is closed.
   * @returns {Result<Node>}
   */
  const parseParenBody = () => {
    const inner = parseExpr();
    if (!inner.ok) return inner;
    const t = peek();
    if (t && t.k === 'rparen') {
      i++;
    } else if (t) {
      return err(`Unexpected ${describe(t)}`);
    }
    return inner;
  };

  /** @returns {Result<Node>} */
  const parsePrimary = () => {
    const t = peek();
    if (!t) return err('Expression is incomplete');
    switch (t.k) {
      case 'num':
        return parseMeasure();
      case 'value':
        i++;
        return ok({ k: 'q', q: t.q });
      case 'lparen': {
        i++;
        const body = parseParenBody();
        return body.ok ? ok({ k: 'group', e: body.value }) : body;
      }
      case 'func': {
        i++;
        const name = t.f === 'sqrt' ? '√' : '1/x';
        if (peek()?.k !== 'lparen') return err(`${name} needs ( ) around its argument`);
        i++;
        const body = parseParenBody();
        return body.ok ? ok({ k: 'func', f: t.f, e: body.value }) : body;
      }
      default:
        return err(`Unexpected ${describe(t)}`);
    }
  };

  /** @returns {Result<Node>} */
  const parsePostfix = () => {
    const base = parsePrimary();
    if (!base.ok) return base;
    let node = base.value;
    for (let t = peek(); t && t.k === 'post'; t = peek()) {
      i++;
      node = { k: 'post', f: t.f, e: node };
    }
    return ok(node);
  };

  /** @returns {Result<Node>} */
  const parseFactor = () => {
    const t = peek();
    if (t && (t.k === 'neg' || (t.k === 'op' && t.op === '-'))) {
      i++;
      const e = parseFactor();
      return e.ok ? ok({ k: 'neg', e: e.value }) : e;
    }
    return parsePostfix();
  };

  /**
   * @param {() => Result<Node>} operand
   * @param {ReadonlyArray<BinaryOp>} ops
   * @returns {Result<Node>}
   */
  const parseBinary = (operand, ops) => {
    const first = operand();
    if (!first.ok) return first;
    let left = first.value;
    for (let t = peek(); t && t.k === 'op' && ops.includes(t.op); t = peek()) {
      i++;
      const right = operand();
      if (!right.ok) return right;
      left = { k: 'bin', op: t.op, l: left, r: right.value };
    }
    return ok(left);
  };

  /** @returns {Result<Node>} */
  const parseTerm = () => parseBinary(parseFactor, ['*', '/']);

  /** @returns {Result<Node>} */
  function parseExpr() {
    return parseBinary(parseTerm, ['+', '-']);
  }

  const tree = parseExpr();
  if (!tree.ok) return tree;
  const rest = peek();
  if (rest) return err(`Unexpected ${describe(rest)}`);
  return tree;
}
