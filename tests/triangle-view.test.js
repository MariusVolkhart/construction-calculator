// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { straighten } from '../js/ui/triangle-view.js';
import { textToTokens } from '../js/core/tokens.js';
import { evaluateTokens } from '../js/core/evaluate.js';
import { parseAngle } from '../js/core/angle.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { value } from './helpers.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (/** @type {string} */ f) => readFileSync(join(root, f), 'utf8');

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

describe('triangle Clear', () => {
  const html = read('index.html');
  const src = read('js/ui/triangle-view.js');
  const start = src.indexOf("btn.dataset.a === 'clear'");
  const branch = src.slice(start, src.indexOf("btn.dataset.a === 'reg'", start));

  it('names the general Clear "Clear all boxes"', () => {
    assert.match(html, /<button type="button" data-a="clear" aria-label="Clear all boxes">Clear<\/button>/);
  });

  it('leaves the right-mode per-field Clear named for its field', () => {
    assert.match(src, /'Clear'/);
    assert.match(src, /`\$\{verb\}: \$\{f\.label\}`/);
  });

  it('has a clear branch that is found and focuses nothing', () => {
    assert.ok(branch.length > 20, 'the clear branch');
    assert.ok(!branch.includes('focus('));
    assert.match(branch, /update\(\)/);
  });

  it('empties every general box in general mode and only its own field in right mode', () => {
    assert.match(branch, /mode === 'general' \? BOX_KEYS\.map\(\(k\) => inputOf\('general', k\)\) : \[input\]/);
  });
});

describe('triangle Save to register', () => {
  const src = read('js/ui/triangle-view.js');

  it('is a long-press delegated on the values list, never bound to a button the list will replace', () => {
    assert.match(src, /nameRegister\.watch\(list, '\[data-a="save"\]'/);
  });

  it('prefills the name box with the row label and confirms a named save in the note', () => {
    assert.match(src, /label: row\.label/);
    assert.match(src, /onSaved/);
  });

  it('keeps the tap: one register labelled with the row label', () => {
    assert.match(src, /dispatch\(\{ type: 'registers\/add', id: newId\(\), label: row\.label, value: row\.value \}\)/);
  });
});
