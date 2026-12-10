// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hitBoundary, caretAnchor } from '../js/ui/expr-hit.js';

/** @typedef {import('../js/ui/expr-hit.js').TokenBox} TokenBox */

/**
 * @param {number} token
 * @param {number} left
 * @param {number} right
 * @param {number} top
 * @returns {TokenBox}
 */
const box = (token, left, right, top) => ({ token, left, right, top, bottom: top + 20 });

/** Tokens 0-2 on the first line at x 100..130, tokens 3-4 on the second at x 110..130. */
const wrapped = [box(0, 100, 110, 0), box(1, 110, 120, 0), box(2, 120, 130, 0), box(3, 110, 120, 20), box(4, 120, 130, 20)];

describe('hitBoundary picks a token boundary from a point', () => {
  it('the left half of a box is the boundary before it, the right half the boundary after it', () => {
    assert.equal(hitBoundary(wrapped, 111, 10), 1);
    assert.equal(hitBoundary(wrapped, 119, 10), 2);
    assert.equal(hitBoundary(wrapped, 124, 30), 4);
    assert.equal(hitBoundary(wrapped, 126, 30), 5);
  });

  it('the exact middle of a box goes to the boundary after it', () => {
    assert.equal(hitBoundary(wrapped, 115, 10), 2);
  });

  it('left of the first box of a line is the boundary before its first token', () => {
    assert.equal(hitBoundary(wrapped, 40, 10), 0);
    assert.equal(hitBoundary(wrapped, 40, 30), 3);
  });

  it('right of the last box of a line is the boundary after its last token', () => {
    assert.equal(hitBoundary(wrapped, 300, 10), 3);
    assert.equal(hitBoundary(wrapped, 300, 30), 5);
  });

  it('a point above every line uses the first line, below every line the last', () => {
    assert.equal(hitBoundary(wrapped, 111, -40), 1);
    assert.equal(hitBoundary(wrapped, 111, 400), 3);
    assert.equal(hitBoundary(wrapped, 300, 400), 5);
    assert.equal(hitBoundary(wrapped, 0, -40), 0);
  });

  it('a point in a gap between lines uses the nearer line', () => {
    const gappy = [box(0, 0, 10, 0), box(1, 0, 10, 40)];
    assert.equal(hitBoundary(gappy, 8, 24), 1);
    assert.equal(hitBoundary(gappy, 8, 36), 2);
  });

  it('skips zero-width tokens', () => {
    const boxes = [box(0, 0, 10, 0), box(1, 10, 10, 0), box(2, 10, 20, 0)];
    assert.equal(hitBoundary(boxes, 12, 5), 2);
    assert.equal(hitBoundary(boxes, 8, 5), 1);
    assert.equal(hitBoundary([box(0, 0, 0, 0), box(1, 0, 10, 0)], 2, 5), 1);
  });

  it('a token broken over two lines counts on both', () => {
    const broken = [box(0, 100, 110, 0), box(1, 110, 130, 0), box(1, 100, 120, 20), box(2, 120, 130, 20)];
    assert.equal(hitBoundary(broken, 112, 10), 1);
    assert.equal(hitBoundary(broken, 128, 10), 2);
    assert.equal(hitBoundary(broken, 102, 30), 1);
    assert.equal(hitBoundary(broken, 118, 30), 2);
    assert.equal(hitBoundary(broken, 300, 30), 3);
  });

  it('works whatever the order the boxes are given in', () => {
    assert.equal(hitBoundary([...wrapped].reverse(), 111, 10), 1);
  });

  it('is 0 when there is nothing to hit', () => {
    assert.equal(hitBoundary([], 5, 5), 0);
    assert.equal(hitBoundary([box(0, 5, 5, 0)], 5, 5), 0);
  });
});

describe('caretAnchor picks the span the caret is drawn on', () => {
  it('goes after the token before the cursor', () => {
    assert.deepEqual(caretAnchor(['1', '2', ' + ', '5'], 2), { token: 1, side: 'after' });
    assert.deepEqual(caretAnchor(['1', '2', ' + ', '5'], 4), { token: 3, side: 'after' });
  });

  it('goes before the first token at the start of the expression', () => {
    assert.deepEqual(caretAnchor(['1', '2'], 0), { token: 0, side: 'before' });
  });

  it('skips tokens that show no text, looking back first and then forward', () => {
    assert.deepEqual(caretAnchor(['5', '', '', '3'], 3), { token: 0, side: 'after' });
    assert.deepEqual(caretAnchor(['', '', '3'], 1), { token: 2, side: 'before' });
  });

  it('is null when no token shows text', () => {
    assert.equal(caretAnchor([], 0), null);
    assert.equal(caretAnchor(['', ''], 1), null);
  });
});

describe('caretAnchor with a pending space', () => {
  it('draws the caret after the gap span, which shows a no-break space', () => {
    assert.deepEqual(caretAnchor(['5', '\u00a0'], 2), { token: 1, side: 'after' });
    assert.deepEqual(caretAnchor(['1', '\u00a0', ' + ', '5'], 2), { token: 1, side: 'after' });
  });
});
