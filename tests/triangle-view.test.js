// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { straighten } from '../js/ui/triangle-view.js';
import { textToTokens } from '../js/core/tokens.js';
import { evaluateTokens } from '../js/core/evaluate.js';
import { parseAngle } from '../js/core/angle.js';
import { value } from './helpers.js';

describe('straighten: the triangle boxes\' text normaliser', () => {
  it('turns typographic quotes back into straight ones and trims', () => {
    assert.equal(straighten(` 12’ 7 3/8” `), `12' 7 3/8"`);
    assert.equal(straighten('‘3“'), `'3"`);
  });

  it('reads a comma as the decimal separator', () => {
    assert.equal(straighten('12,5'), '12.5');
    assert.equal(straighten(`3,5'`), `3.5'`);
    assert.equal(straighten('36,87°'), '36.87°');
  });

  it('makes comma entries parse as the same lengths and angles as dot entries', () => {
    const length = (/** @type {string} */ text) => value(evaluateTokens(value(textToTokens(straighten(text))))).value;
    assert.equal(length(`3,5'`), length(`3.5'`));
    assert.equal(length(`3,5'`), 42);
    assert.equal(value(parseAngle(straighten('36,87°'))), value(parseAngle('36.87°')));
  });
});
