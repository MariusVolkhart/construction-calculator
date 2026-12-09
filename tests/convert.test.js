// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNITS, getUnit, valueInputMode, convert } from '../js/core/units.js';
import { readValue, convertedValue, convertedText } from '../js/ui/convert.js';
import { must, value, message } from './helpers.js';

/** @param {string} id @returns {import('../js/core/types.js').Unit} */
const unit = (id) => must(getUnit(id));

describe('valueInputMode: which keyboard the Convert value field asks for', () => {
  it('is the decimal keyboard for ordinary units', () => {
    for (const id of ['in', 'ft', 'mph', 'psi', 'K', 'deg', 'pitch', 'gpm']) {
      assert.equal(valueInputMode(unit(id)), 'decimal', id);
    }
  });

  it('is the text keyboard for degrees F and C (a minus sign) and degrees-minutes-seconds (° ′ ″)', () => {
    for (const id of ['degF', 'degC', 'dms']) assert.equal(valueInputMode(unit(id)), 'text', id);
  });

  it('is decimal for every other unit', () => {
    const text = UNITS.filter((u) => valueInputMode(u) === 'text').map((u) => u.id);
    assert.deepEqual(text.sort(), ['degC', 'degF', 'dms']);
  });
});

describe('readValue: Convert value text in a unit\'s own terms', () => {
  it('reads a plain decimal number', () => {
    assert.equal(value(readValue('25.5', unit('mph'))), 25.5);
    assert.equal(value(readValue(' -3 ', unit('degC'))), -3);
  });

  it('accepts a comma as the decimal separator', () => {
    assert.equal(value(readValue('25,5', unit('mph'))), 25.5);
    assert.equal(value(readValue(',5', unit('in'))), 0.5);
    assert.equal(value(readValue('3,', unit('in'))), 3);
  });

  it('accepts a comma in a degrees-minutes-seconds value too', () => {
    assert.equal(value(readValue('36,87', unit('dms'))), value(readValue('36.87', unit('dms'))));
  });

  it('still rejects text that is not a number, and names what was typed', () => {
    assert.match(message(readValue('1,2,3', unit('in'))), /'1,2,3' is not a number/);
    assert.match(message(readValue('abc', unit('in'))), /'abc' is not a number/);
    assert.equal(message(readValue('', unit('in'))), 'Enter a value');
  });
});

/**
 * A finished conversion, as the view keeps it after a successful render.
 * @param {number} input
 * @param {string} from
 * @param {string} to
 * @returns {{ from: import('../js/core/types.js').Unit, to: import('../js/core/types.js').Unit, input: number, value: number }}
 */
function converted(input, from, to) {
  return { from: unit(from), to: unit(to), input, value: value(convert(input, from, to)) };
}

describe('convertedValue: what "Use in calculator" and "Save to register" both hand over', () => {
  it('is a length in inches for a length result: 10 ft to m is 120 in', () => {
    assert.deepEqual(convertedValue(converted(10, 'ft', 'm'), 'ftInFrac'), { kind: 'quantity', q: { value: 120, dim: 1 }, format: 'ftInFrac' });
  });

  it('is an area in square inches for an area result: 2 ft2 to m2 is 288 in2', () => {
    assert.deepEqual(convertedValue(converted(2, 'ft2', 'm2'), 'decIn'), { kind: 'quantity', q: { value: 288, dim: 2 }, format: 'decIn' });
  });

  it('is the bare converted number for a unit with no dimension: 60 mph to m/s is 26.8224', () => {
    const v = convertedValue(converted(60, 'mph', 'ms'), 'ftInFrac');
    assert.equal(v.kind, 'quantity');
    assert.equal(v.kind === 'quantity' && v.q.dim, 0);
    assert.ok(v.kind === 'quantity' && Math.abs(v.q.value - 26.8224) < 1e-9);
  });

  it('is the bare number in the target unit for a temperature: 100 C to F is 212', () => {
    const v = convertedValue(converted(100, 'degC', 'degF'), 'ftInFrac');
    assert.ok(v.kind === 'quantity' && v.q.dim === 0 && Math.abs(v.q.value - 212) < 1e-9);
  });

  it('carries the display format it was given', () => {
    assert.equal(convertedValue(converted(10, 'ft', 'm'), 'metric').format, 'metric');
  });
});

describe('convertedText: the result as shown, and the register label', () => {
  it('is the value and the unit symbol: 60 mph to m/s reads 26.8224 m/s', () => {
    const r = converted(60, 'mph', 'ms');
    assert.equal(convertedText(r.to, r.value), '26.8224 m/s');
  });

  it('uses the unit\'s own formatting for degrees-minutes-seconds', () => {
    const r = converted(36.87, 'deg', 'dms');
    assert.match(convertedText(r.to, r.value), /^36°.*D°M′S″$/);
  });

  it('rounds binary noise away: 3 ft to in is 36 in', () => {
    const r = converted(3, 'ft', 'in');
    assert.equal(convertedText(r.to, r.value), '36 in');
  });
});

describe('index.html Convert save button', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const src = readFileSync(join(root, 'js/ui/convert.js'), 'utf8');

  it('has "Save to register" right after "Use in calculator", disabled at load', () => {
    assert.match(html, /<button type="button" id="cv-send" class="action" disabled>Use in calculator<\/button>\s*<button type="button" id="cv-save" class="action" disabled>Save to register<\/button>/);
  });

  it('has a status line for the save confirmation', () => {
    assert.match(html, /<p id="cv-note" class="hint" role="status"><\/p>/);
  });

  it('is disabled exactly when "Use in calculator" is, and the confirmation is cleared on the next render', () => {
    assert.match(src, /send\.disabled = result === null;\s*save\.disabled = result === null;/);
    assert.match(src, /note\.textContent = '';/);
  });

  it('builds the value for both buttons from convertedValue', () => {
    assert.equal([...src.matchAll(/convertedValue\(/g)].length >= 3, true, 'definition, send and save');
  });
});
