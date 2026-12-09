// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, getUnit, valueInputMode } from '../js/core/units.js';
import { readValue } from '../js/ui/convert.js';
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
