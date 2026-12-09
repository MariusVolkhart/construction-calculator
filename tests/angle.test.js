// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  degToRad,
  radToDeg,
  parseAngle,
  parseAngleTokens,
  parseDms,
  formatDegrees,
  formatDms,
  formatPitch,
  formatGrade,
  formatAngle,
} from '../js/core/angle.js';
import { textToTokens } from '../js/core/tokens.js';
import { value, message, closeTo } from './helpers.js';

const MINUS = '−';

/**
 * @param {string} text
 * @returns {number} degrees
 */
function deg(text) {
  return radToDeg(value(parseAngle(text)));
}

describe('conversion helpers', () => {
  it('degToRad and radToDeg', () => {
    closeTo(degToRad(180), Math.PI);
    closeTo(radToDeg(Math.PI / 2), 90);
    closeTo(radToDeg(degToRad(36.8699)), 36.8699, 1e-12);
  });
});

describe('parsing angles for triangle fields', () => {
  it('a bare number is decimal degrees', () => {
    closeTo(deg('45'), 45);
    closeTo(deg('36.8699'), 36.8699);
    closeTo(deg('.5'), 0.5);
    closeTo(deg('0'), 0);
    closeTo(deg(' 30 '), 30);
  });
  it('decimal degrees with a degree mark', () => {
    closeTo(deg('45°'), 45);
    closeTo(deg('30.5°'), 30.5);
    closeTo(deg('30 deg'), 30);
  });
  it('degrees, minutes, seconds', () => {
    closeTo(deg('36° 52′ 12″'), 36 + 52 / 60 + 12 / 3600);
    closeTo(deg(`36°52'12"`), 36 + 52 / 60 + 12 / 3600);
    closeTo(deg("36° 52'"), 36 + 52 / 60);
    closeTo(deg('90° 0′ 0″'), 90);
    closeTo(deg('0° 30′'), 0.5);
    closeTo(deg('12° 15.5′'), 12 + 15.5 / 60);
  });
  it('pitch is rise per 12 of run', () => {
    closeTo(deg('12 pitch'), 45);
    closeTo(deg('6 pitch'), Math.atan(0.5) * (180 / Math.PI));
    closeTo(deg('9 pitch'), 36.86989764584402, 1e-9);
    closeTo(deg('0 pitch'), 0);
    closeTo(deg('4.5pitch'), Math.atan(4.5 / 12) * (180 / Math.PI));
    closeTo(value(parseAngle('12 pitch')), Math.PI / 4);
  });
  it('parses tokens too', () => {
    const t = value(textToTokens('45°', 'angle'));
    closeTo(value(parseAngleTokens(t)), Math.PI / 4);
  });
  it('rejects minutes or seconds of 60 or more', () => {
    assert.match(message(parseAngle('10° 60′')), /minutes/i);
    assert.match(message(parseAngle('10° 30′ 60″')), /seconds/i);
  });
  it('rejects marks without a degree value, wrong order and trailing junk', () => {
    assert.match(message(parseAngle('15′')), /degrees/i);
    assert.match(message(parseAngle('15″')), /degrees/i);
    assert.match(message(parseAngle('10° 20″')), /minutes/i);
    assert.match(message(parseAngle('10° 20′ 30′')), /seconds/i);
    assert.match(message(parseAngle('10° 20′ 30″ 5')), /Unexpected/);
    assert.match(message(parseAngle('10 pitch 5')), /Unexpected/);
    assert.match(message(parseAngle('10° pitch')), /Expected a number/);
  });
  it('rejects empty, negative, fractions and non-numbers with a message', () => {
    assert.equal(message(parseAngle('')), 'Enter an angle');
    assert.equal(message(parseAngle('   ')), 'Enter an angle');
    assert.match(message(parseAngle('-5')), /positive/i);
    assert.match(message(parseAngle('1/2')), /Unexpected/);
    assert.match(message(parseAngle('abc')), /Unexpected character/);
    assert.match(message(parseAngle('.')), /Incomplete/);
    assert.match(message(parseAngle('5.')), /Incomplete/);
    assert.match(message(parseAngle('°')), /Expected a number/);
    assert.match(message(parseAngle('1.2.3')), /Unexpected/);
  });
  it('never returns NaN or Infinity', () => {
    assert.match(message(parseAngle('9'.repeat(400))), /too large/i);
    assert.equal(parseAngle('9'.repeat(300)).ok, true);
  });
});

describe('parseDms (unit parser, decimal degrees)', () => {
  it('returns degrees or null', () => {
    closeTo(/** @type {number} */ (parseDms('36° 52′ 12″')), 36.87, 1e-9);
    assert.equal(parseDms('nonsense'), null);
    assert.equal(parseDms('10° 61′'), null);
  });
});

describe('formatting angles', () => {
  it('decimal degrees', () => {
    assert.equal(formatDegrees(45), '45°');
    assert.equal(formatDegrees(36.86989764584402), '36.8699°');
    assert.equal(formatDegrees(-5), MINUS + '5°');
    assert.equal(formatDegrees(0), '0°');
  });
  it('degrees minutes seconds with whole seconds', () => {
    assert.equal(formatDms(36.86989764584402), '36° 52′ 12″');
    assert.equal(formatDms(30), '30° 0′ 0″');
    assert.equal(formatDms(0.5), '0° 30′ 0″');
    assert.equal(formatDms(-5.5), MINUS + '5° 30′ 0″');
  });
  it('dms carries seconds into minutes and minutes into degrees', () => {
    assert.equal(formatDms(29.99999999), '30° 0′ 0″');
    assert.equal(formatDms(10 + 59 / 60 + 59.9 / 3600), '11° 0′ 0″');
  });
  it('pitch is x/12, up to two decimals', () => {
    assert.equal(formatPitch(Math.atan(9 / 12)), '9/12');
    assert.equal(formatPitch(Math.atan(0.5)), '6/12');
    assert.equal(formatPitch(Math.PI / 4), '12/12');
    assert.equal(formatPitch(Math.atan(4.5 / 12)), '4.5/12');
    assert.equal(formatPitch(0), '0/12');
  });
  it('pitch is undefined at 90 degrees or more', () => {
    assert.equal(formatPitch(Math.PI / 2), null);
    assert.equal(formatPitch(Math.PI), null);
  });
  it('percent grade', () => {
    assert.equal(formatGrade(Math.PI / 4), '100%');
    assert.equal(formatGrade(Math.atan(0.0208)), '2.08%');
    assert.equal(formatGrade(Math.PI / 2), null);
  });
  it('formatAngle follows the setting and falls back to degrees where pitch is undefined', () => {
    const r = Math.atan(9 / 12);
    assert.equal(formatAngle(r, 'deg'), '36.8699°');
    assert.equal(formatAngle(r, 'dms'), '36° 52′ 12″');
    assert.equal(formatAngle(r, 'pitch'), '9/12');
    assert.equal(formatAngle(Math.PI / 2, 'pitch'), '90°');
  });
  it('parse and format round trip', () => {
    const r = value(parseAngle(formatDms(36.8699)));
    closeTo(radToDeg(r), 36.8699, 1 / 3600);
  });
});
