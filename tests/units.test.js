// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  UNITS,
  CATEGORIES,
  CATEGORY_LABELS,
  unitsIn,
  getUnit,
  convert,
  baseUnitIdForDim,
  prefillFor,
} from '../js/core/units.js';
import { value, message, closeRel, closeTo, must } from './helpers.js';

/**
 * Converted value, asserted equal to `expected` within a relative tolerance.
 * @param {number} v
 * @param {string} from
 * @param {string} to
 * @param {number} expected
 * @param {number} [tol]
 */
function expectConv(v, from, to, expected, tol = 1e-12) {
  closeRel(value(convert(v, from, to)), expected, tol, `${v} ${from} -> ${to}`);
}

describe('unit tables cover every required category and unit', () => {
  /** @type {Record<string, string[]>} */
  const expected = {
    length: ['in', 'ft', 'yd', 'mi', 'mm', 'cm', 'm', 'km'],
    area: ['in2', 'ft2', 'yd2', 'acre', 'sq', 'm2', 'ha'],
    volume: ['in3', 'ft3', 'yd3', 'bf', 'gal', 'qt', 'L', 'm3'],
    pressure: ['psi', 'psf', 'ksi', 'Pa', 'kPa', 'MPa', 'bar', 'inH2O', 'inHg'],
    force: ['lbf', 'kip', 'N', 'kN', 'oz', 'lb', 'ton', 'kg', 'tonne'],
    torque: ['inlb', 'ftlb', 'Nm'],
    density: ['lbft3', 'lbyd3', 'tonyd3', 'kgm3'],
    temperature: ['degF', 'degC', 'K'],
    flow: ['gpm', 'cfm', 'Ls', 'm3h'],
    velocity: ['fts', 'ftmin', 'mph', 'ms', 'kmh'],
    angle: ['deg', 'dms', 'rad', 'pitch', 'grade'],
  };
  it('has the eleven categories in spec order', () => {
    assert.deepEqual([...CATEGORIES], Object.keys(expected));
  });
  for (const [category, ids] of Object.entries(expected)) {
    it(`${category}: ${ids.join(', ')}`, () => {
      assert.deepEqual(
        unitsIn(/** @type {import('../js/core/types.js').UnitCategory} */ (category)).map((u) => u.id),
        ids,
      );
    });
  }
  it('ids are unique and every unit is labelled for VoiceOver', () => {
    assert.equal(new Set(UNITS.map((u) => u.id)).size, UNITS.length);
    for (const u of UNITS) {
      assert.ok(u.symbol.length > 0 && u.name.length > 0, u.id);
      assert.equal(getUnit(u.id), u);
      assert.ok(CATEGORY_LABELS[u.category].length > 0);
    }
  });
  it('symbols and names for a few units', () => {
    assert.equal(getUnit('ft2')?.symbol, 'ft²');
    assert.equal(getUnit('inH2O')?.symbol, 'inH₂O');
    assert.equal(getUnit('ft2')?.name, 'square feet');
    assert.equal(getUnit('dms')?.symbol, 'D°M′S″');
    assert.equal(getUnit('sq')?.name, 'roofing squares');
    assert.equal(getUnit('degF')?.symbol, '°F');
  });
  it('dim is set for length, area and volume only', () => {
    for (const u of UNITS) {
      const dim = { length: 1, area: 2, volume: 3 }[/** @type {'length'} */ (u.category)];
      assert.equal(u.dim, dim, u.id);
    }
  });
  it('unknown ids are undefined', () => {
    assert.equal(getUnit('furlong'), undefined);
  });
  it('baseUnitIdForDim maps a Quantity dimension to its base unit', () => {
    assert.equal(baseUnitIdForDim(1), 'in');
    assert.equal(baseUnitIdForDim(2), 'in2');
    assert.equal(baseUnitIdForDim(3), 'in3');
    assert.equal(baseUnitIdForDim(0), null);
    assert.equal(baseUnitIdForDim(4), null);
    assert.equal(baseUnitIdForDim(-1), null);
  });
});

describe('converter prefill rule', () => {
  it('a dimensionless result prefills the value only, in any category', () => {
    for (const c of CATEGORIES) assert.deepEqual(prefillFor(0, c), { from: null }, c);
  });
  it('a length, area or volume prefills the value and From when the remembered category matches', () => {
    assert.deepEqual(prefillFor(1, 'length'), { from: 'in' });
    assert.deepEqual(prefillFor(2, 'area'), { from: 'in2' });
    assert.deepEqual(prefillFor(3, 'volume'), { from: 'in3' });
  });
  it('a length, area or volume prefills nothing when the category differs', () => {
    assert.equal(prefillFor(1, 'torque'), null);
    assert.equal(prefillFor(1, 'area'), null);
    assert.equal(prefillFor(2, 'length'), null);
    assert.equal(prefillFor(3, 'pressure'), null);
  });
  it('another dimension prefills nothing', () => {
    assert.equal(prefillFor(4, 'length'), null);
    assert.equal(prefillFor(-1, 'length'), null);
  });
});

describe('length', () => {
  it('exact definitions', () => {
    expectConv(1, 'ft', 'in', 12);
    expectConv(1, 'yd', 'ft', 3);
    expectConv(1, 'mi', 'ft', 5280);
    expectConv(1, 'in', 'mm', 25.4);
    expectConv(1, 'in', 'cm', 2.54);
    expectConv(1, 'in', 'm', 0.0254);
    expectConv(1, 'km', 'm', 1000);
    expectConv(1, 'mi', 'km', 1.609344);
    expectConv(1, 'm', 'in', 39.37007874015748);
  });
  it('25.4 mm is exactly 1 in', () => {
    assert.equal(value(convert(25.4, 'mm', 'in')), 1);
    assert.equal(value(convert(1, 'in', 'mm')), 25.4);
  });
});

describe('area', () => {
  it('exact definitions', () => {
    expectConv(1, 'ft2', 'in2', 144);
    expectConv(1, 'yd2', 'ft2', 9);
    expectConv(1, 'acre', 'ft2', 43560);
    expectConv(1, 'sq', 'ft2', 100);
    expectConv(1, 'ha', 'm2', 10000);
  });
  it('metric', () => {
    expectConv(1, 'm2', 'ft2', 1 / 0.3048 ** 2);
    expectConv(1, 'acre', 'm2', 4046.8564224);
    expectConv(1, 'ha', 'acre', 10000 / 4046.8564224);
  });
});

describe('volume', () => {
  it('27 ft3 = 1 yd3', () => {
    expectConv(27, 'ft3', 'yd3', 1);
    expectConv(1, 'yd3', 'ft3', 27);
  });
  it('1 board foot = 144 in3', () => {
    expectConv(1, 'bf', 'in3', 144);
    expectConv(144, 'in3', 'bf', 1);
    expectConv(12, 'bf', 'ft3', 1);
  });
  it('1 US gal = 231 in3 = 4 qt', () => {
    expectConv(1, 'gal', 'in3', 231);
    expectConv(1, 'gal', 'qt', 4);
  });
  it('metric', () => {
    expectConv(1, 'gal', 'L', 3.785411784);
    expectConv(1, 'm3', 'L', 1000);
    expectConv(1, 'ft3', 'L', 28.316846592);
  });
});

describe('pressure', () => {
  it('144 psf = 1 psi', () => {
    expectConv(144, 'psf', 'psi', 1);
    expectConv(1, 'psi', 'psf', 144);
  });
  it('1 ksi = 1000 psi', () => expectConv(1, 'ksi', 'psi', 1000));
  it('1 psi = 6894.757293168361 Pa', () => expectConv(1, 'psi', 'Pa', 6894.757293168361));
  it('SI multiples', () => {
    expectConv(1, 'kPa', 'Pa', 1000);
    expectConv(1, 'MPa', 'kPa', 1000);
    expectConv(1, 'bar', 'kPa', 100);
    expectConv(1, 'bar', 'psi', 14.503773773022);
  });
  it('NIST conventional inH2O and inHg', () => {
    expectConv(1, 'inH2O', 'Pa', 249.0889);
    expectConv(1, 'inHg', 'Pa', 3386.389);
    expectConv(1, 'inHg', 'psi', 3386.389 / 6894.757293168361);
  });
});

describe('force and weight', () => {
  it('imperial', () => {
    expectConv(1, 'kip', 'lbf', 1000);
    expectConv(1, 'lb', 'oz', 16);
    expectConv(1, 'ton', 'lb', 2000);
    expectConv(1, 'lb', 'lbf', 1);
  });
  it('metric and gravity', () => {
    expectConv(1, 'kN', 'N', 1000);
    expectConv(1, 'kg', 'N', 9.80665);
    expectConv(1, 'tonne', 'kg', 1000);
    expectConv(1, 'lbf', 'N', 4.4482216152605);
    expectConv(1, 'lb', 'kg', 0.45359237);
    expectConv(1, 'kg', 'lb', 2.2046226218487757);
  });
});

describe('density', () => {
  it('lb/ft3 and kg/m3', () => {
    expectConv(1, 'lbft3', 'kgm3', 16.01846337396014);
    expectConv(100, 'kgm3', 'kgm3', 100);
  });
  it('per cubic yard', () => {
    expectConv(27, 'lbft3', 'lbyd3', 27 * 27);
    expectConv(1, 'tonyd3', 'lbyd3', 2000);
    expectConv(1, 'tonyd3', 'kgm3', (2000 * 0.45359237) / 0.9144 ** 3);
  });
  it('concrete: 150 lb/ft3 is about 2403 kg/m3', () => {
    closeTo(value(convert(150, 'lbft3', 'kgm3')), 2402.77, 0.01);
  });
});

describe('temperature is affine', () => {
  it('100 C = 212 F', () => {
    closeTo(value(convert(100, 'degC', 'degF')), 212, 1e-9);
  });
  it('0 C = 32 F = 273.15 K', () => {
    closeTo(value(convert(0, 'degC', 'degF')), 32, 1e-9);
    closeTo(value(convert(0, 'degC', 'K')), 273.15, 1e-9);
    closeTo(value(convert(32, 'degF', 'degC')), 0, 1e-9);
  });
  it('-40 is the same in C and F', () => {
    closeTo(value(convert(-40, 'degC', 'degF')), -40, 1e-9);
    closeTo(value(convert(-40, 'degF', 'degC')), -40, 1e-9);
  });
  it('absolute zero', () => {
    closeTo(value(convert(0, 'K', 'degC')), -273.15, 1e-9);
    closeTo(value(convert(0, 'K', 'degF')), -459.67, 1e-9);
  });
  it('is not a scale factor: doubling the input does not double the output', () => {
    const a = value(convert(10, 'degC', 'degF'));
    const b = value(convert(20, 'degC', 'degF'));
    closeTo(a, 50, 1e-9);
    closeTo(b, 68, 1e-9);
    assert.notEqual(b, 2 * a);
  });
  it('a temperature difference rule: 1 C step is 1.8 F', () => {
    closeTo(value(convert(21, 'degC', 'degF')) - value(convert(20, 'degC', 'degF')), 1.8, 1e-9);
  });
});

describe('flow', () => {
  it('gpm, cfm, L/s, m3/h', () => {
    expectConv(1, 'Ls', 'm3h', 3.6);
    expectConv(1, 'gpm', 'Ls', 3.785411784 / 60);
    expectConv(1, 'cfm', 'Ls', 28.316846592 / 60);
    expectConv(60, 'gpm', 'm3h', 0.22712470704 * 60);
    expectConv(1, 'cfm', 'gpm', 1728 / 231);
  });
});

describe('velocity', () => {
  it('imperial', () => {
    expectConv(1, 'fts', 'ftmin', 60);
    expectConv(60, 'mph', 'fts', 88);
  });
  it('metric', () => {
    expectConv(1, 'mph', 'ms', 0.44704);
    expectConv(1, 'fts', 'ms', 0.3048);
    expectConv(1, 'ms', 'kmh', 3.6);
    expectConv(60, 'mph', 'kmh', 96.56064);
  });
});

describe('angle and slope', () => {
  it('degrees, radians, D M S', () => {
    expectConv(180, 'deg', 'rad', Math.PI);
    expectConv(Math.PI / 2, 'rad', 'deg', 90);
    expectConv(36.5, 'deg', 'dms', 36.5);
  });
  it('pitch x/12 and percent grade', () => {
    expectConv(45, 'deg', 'pitch', 12, 1e-12);
    expectConv(45, 'deg', 'grade', 100, 1e-12);
    expectConv(12, 'pitch', 'deg', 45);
    expectConv(100, 'grade', 'deg', 45);
    expectConv(6, 'pitch', 'grade', 50);
    expectConv(9, 'pitch', 'deg', 36.86989764584402);
    expectConv(1 / 4, 'pitch', 'grade', (1 / 4 / 12) * 100);
  });
  it('90 degrees has no pitch or grade', () => {
    assert.match(message(convert(90, 'deg', 'pitch')), /90/);
    assert.match(message(convert(90, 'deg', 'grade')), /90/);
    assert.match(message(convert(Math.PI / 2, 'rad', 'pitch')), /undefined/);
  });
  it('dms unit has a text parser and formatter', () => {
    const dms = must(getUnit('dms'));
    closeTo(must(must(dms.parse)('36° 52′ 12″')), 36.87, 1e-9);
    assert.equal(must(dms.format)(36.86989764584402), '36° 52′ 12″');
    assert.equal(getUnit('deg')?.parse, undefined);
  });
});

describe('convert errors', () => {
  it('unknown unit', () => {
    assert.equal(message(convert(1, 'furlong', 'in')), "Unknown unit 'furlong'");
    assert.equal(message(convert(1, 'in', 'cubit')), "Unknown unit 'cubit'");
  });
  it('different categories', () => {
    assert.equal(message(convert(1, 'in', 'psi')), "Can't convert Length to Pressure / stress");
  });
  it('non-finite input', () => {
    assert.match(message(convert(NaN, 'in', 'ft')), /number/i);
    assert.match(message(convert(Infinity, 'in', 'ft')), /number/i);
  });
  it('overflow is an error, not Infinity', () => {
    assert.match(message(convert(1e308, 'mi', 'mm')), /too large/i);
  });
  it('negative zero is normalised', () => {
    assert.equal(Object.is(value(convert(-0, 'in', 'ft')), 0), true);
  });
});

describe('torque', () => {
  it('12 in·lb is 1 ft·lb', () => {
    expectConv(12, 'inlb', 'ftlb', 1);
    expectConv(1, 'ftlb', 'inlb', 12);
  });
  it('1 ft·lb is 0.3048 m x 4.4482216152605 N = 1.3558179483314004 N·m', () => {
    expectConv(1, 'ftlb', 'Nm', 1.3558179483314004);
    expectConv(1.3558179483314004, 'Nm', 'ftlb', 1);
  });
  it('1 in·lb is 0.1129848290276167 N·m', () => {
    expectConv(1, 'inlb', 'Nm', 1.3558179483314004 / 12);
    expectConv(100, 'inlb', 'Nm', 11.29848290276167);
  });
  it('is labelled, with symbols that name the unit', () => {
    assert.equal(CATEGORY_LABELS.torque, 'Torque');
    assert.equal(getUnit('inlb')?.symbol, 'in·lb');
    assert.equal(getUnit('ftlb')?.symbol, 'ft·lb');
    assert.equal(getUnit('Nm')?.symbol, 'N·m');
  });
  it('does not convert to force', () => {
    assert.match(message(convert(1, 'ftlb', 'lbf')), /torque/i);
  });
});

describe('round trips for every unit', () => {
  for (const cat of CATEGORIES) {
    it(cat, () => {
      const units = unitsIn(cat);
      for (const a of units) {
        for (const b of units) {
          const there = value(convert(1.2345, a.id, b.id));
          const back = value(convert(there, b.id, a.id));
          closeRel(back, 1.2345, 1e-9, `${a.id}->${b.id}`);
        }
      }
    });
  }
});
