// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { tokenTexts, displayTexts, tokensToText, textToTokens } from '../js/core/tokens.js';
import { value } from './helpers.js';

/** @typedef {import('../js/core/types.js').Token} Token */

/**
 * The display text as it was before tokenTexts existed (commit 7003ad6): every token's text joined,
 * runs of spaces collapsed, then trimmed. It is the oracle tokenTexts must add up to.
 * @param {readonly Token[]} tokens
 * @returns {string}
 */
function oldTokensToText(tokens) {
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
        s += ` ${{ '+': '+', '-': '−', '*': '×', '/': '÷' }[tok.op]} `;
        break;
      case 'lparen':
        s += '(';
        break;
      case 'rparen':
        s += ')';
        break;
      case 'neg':
        s += '−';
        break;
      case 'post':
        s += tok.f === 'sq' ? '²' : '%';
        break;
      case 'func':
        s += tok.f === 'sqrt' ? '√' : '1/x';
        break;
      case 'value':
        s += tok.label;
        break;
    }
  });
  return s.replace(/ {2,}/g, ' ').trim();
}

/** @param {string} label @returns {Token} */
const labelled = (label) => ({ t: 'value', v: { kind: 'quantity', q: { value: 1, dim: 0 }, format: 'decFt' }, label });

/** @param {string} text @returns {Token[]} */
const tokens = (text) => value(textToTokens(text));

describe('tokenTexts', () => {
  it('has one string per token, and they add up to tokensToText', () => {
    const t = tokens(`12' 7 3/8" + 3/8"`);
    const texts = tokenTexts(t);
    assert.equal(texts.length, t.length);
    assert.equal(texts.join(''), tokensToText(t));
    assert.equal(texts.join(''), `12' 7 3/8" + 3/8"`);
  });

  it('gives each token the characters it emitted: an operator owns the spaces around it', () => {
    assert.deepEqual(tokenTexts(tokens('12+5')), ['1', '2', ' + ', '5']);
  });

  it('drops leading and trailing space: the first token loses its leading space, the last its trailing one', () => {
    assert.deepEqual(tokenTexts(tokens('+ 5')), ['+ ', '', '5']);
    assert.deepEqual(tokenTexts([...tokens('5'), ...tokens('+')]), ['5', ' +']);
    assert.deepEqual(tokenTexts(tokens('5 ')), ['5', '']);
  });

  it('keeps the first space of a run and gives the rest to nobody', () => {
    const t = [...tokens('1'), ...tokens('+'), ...tokens(' '), ...tokens('2')];
    assert.deepEqual(tokenTexts(t), ['1', ' + ', '', '2']);
    const unit = [...tokens('5 mm'), ...tokens('+'), ...tokens('2')];
    assert.deepEqual(tokenTexts(tokens('5 +')), ['5', ' ', '+']);
    assert.deepEqual(tokenTexts(unit), ['5', ' ', 'mm', ' + ', '2']);
  });

  it('is empty for no tokens', () => {
    assert.deepEqual(tokenTexts([]), []);
  });

  it('matches the old text for a value label with leading, trailing and doubled spaces', () => {
    const t = [labelled('  12\'  3 '), ...tokens('+'), labelled(' 4  5'), ...tokens('2')];
    assert.equal(tokensToText(t), oldTokensToText(t));
    assert.equal(tokenTexts(t).join(''), oldTokensToText(t));
    const only = [labelled('  7  ')];
    assert.deepEqual(tokenTexts(only), ['7']);
    assert.equal(tokensToText(only), '7');
  });

  it('treats other whitespace like trim does, but collapses only plain spaces', () => {
    const t = [labelled('   8   '), ...tokens('+'), labelled('9')];
    assert.equal(tokensToText(t), oldTokensToText(t));
  });

  it('matches the old text for every random token sequence', () => {
    /** @type {Token[]} */
    const pool = [
      ...tokens(`0123456789./ + - * ÷ ( ) ² % √ 1/x ' " ft in yd mm cm m`),
      { t: 'angle', u: 'pitch' },
      { t: 'angle', u: 'deg' },
      { t: 'neg' },
      labelled('  3 1/2"  '),
      labelled(' '),
      labelled(''),
      labelled('a  b'),
      labelled(' x'),
    ];
    let seed = 20261210;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    for (let n = 0; n < 3000; n++) {
      const len = Math.floor(next() * 10);
      const t = Array.from({ length: len }, () => pool[Math.floor(next() * pool.length)]);
      const old = oldTokensToText(t);
      assert.equal(tokensToText(t), old, JSON.stringify(t));
      const texts = tokenTexts(t);
      assert.equal(texts.length, t.length);
      assert.equal(texts.join(''), old, JSON.stringify(t));
    }
  });
});

describe('displayTexts', () => {
  const NBSP = '\u00a0';

  it('gives a space token a no-break space, so a pending space has a width', () => {
    assert.deepEqual(displayTexts(tokens('5 ')), ['5', NBSP]);
    assert.deepEqual(displayTexts([]), []);
  });

  it('gives every other token what tokenTexts gives it in the list without the spaces', () => {
    const t = [...tokens('1 '), ...tokens('+'), ...tokens('5')];
    assert.deepEqual(displayTexts(t), ['1', NBSP, ' + ', '5']);
    assert.deepEqual(tokenTexts(t), ['1', ' ', '+ ', '5']);
  });

  it('keeps the first space of a run of padding for the operator, not for a pending space', () => {
    const t = [...tokens('1'), ...tokens(' '), ...tokens('+'), ...tokens('2')];
    assert.equal(displayTexts(t).join(''), `1${NBSP} + 2`);
  });

  it('reads as tokensToText with a no-break space for each space when spaces sit between digits', () => {
    const pool = tokens(`0123456789./ + - * ÷ ( ) ² % √ 1/x ' " ft mm`).filter((x) => x.t !== 'space');
    let seed = 8101;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    for (let n = 0; n < 2000; n++) {
      /** @type {Token[]} */
      const t = [];
      const len = Math.floor(next() * 10);
      for (let i = 0; i < len; i++) {
        const pick = pool[Math.floor(next() * pool.length)];
        if (pick.t === 'digit' && t.at(-1)?.t === 'digit' && next() < 0.3) t.push({ t: 'space' });
        t.push(pick);
      }
      const shown = displayTexts(t).join('');
      const withoutSpaces = tokensToText(t.filter((x) => x.t !== 'space'));
      assert.equal(shown.replaceAll(NBSP, ''), withoutSpaces, JSON.stringify(t));
      assert.equal(shown.replaceAll(NBSP, ' '), tokensToText(t), JSON.stringify(t));
    }
  });

  it('leaves tokenTexts and tokensToText as they were', () => {
    const t = tokens(`12' 7 3/8" + 3/8"`);
    assert.equal(tokensToText(t), `12' 7 3/8" + 3/8"`);
  });
});
