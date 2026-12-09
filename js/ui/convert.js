// @ts-check
// Unit converter view: a category picker plus from/to unit pickers. The category is the one the user
// last picked (settings.convertCategory) and is never switched automatically. Selecting the Convert
// tab with a result on the display prefills the value (core/units.js prefillFor decides what else).
// "Use in calculator" and "Save to register" hand over the same value; a long press on Save names the register.

import { CATEGORIES, CATEGORY_LABELS, unitsIn, getUnit, convert, prefillFor, valueInputMode } from '../core/units.js';
import { ok, err } from '../core/types.js';
import { query, newId } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../core/types.js').Unit} Unit */
/** @typedef {import('../core/types.js').UnitCategory} UnitCategory */
/** @typedef {import('../core/types.js').DisplayFormat} DisplayFormat */
/** @typedef {import('../core/types.js').StoredValue} StoredValue */
/** @typedef {import('./name-register.js').NameRegister} NameRegister */
/** @typedef {{ from: Unit, to: Unit, input: number, value: number }} Conversion a finished conversion: `input` in `from`, `value` in `to` */
/** @template T @typedef {import('../core/types.js').Result<T>} Result */

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const RESULT_DIGITS = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 10, useGrouping: false });

/**
 * A number as editable text, without binary noise (120.00000000000001 becomes 120).
 * @param {number} n
 * @returns {string}
 */
function plain(n) {
  return String(Number(n.toPrecision(12)));
}

/**
 * Text in a unit's own terms to a number. A comma is a decimal separator. Degrees-minutes-seconds
 * uses the unit's own parser.
 * @param {string} text
 * @param {Unit} unit
 * @returns {Result<number>}
 */
export function readValue(text, unit) {
  const t = text.trim().replace(/[−–]/g, '-');
  if (t === '') return err('Enter a value');
  const dotted = t.replace(/,/g, '.');
  if (unit.parse) {
    const degrees = unit.parse(dotted);
    return degrees === null ? err('Enter degrees like 36.87 or 36° 52′ 12″') : ok(degrees);
  }
  return NUMBER.test(dotted) ? ok(Number(dotted)) : err(`'${t}' is not a number`);
}

/**
 * @param {Unit} unit
 * @param {number} n in the unit's own terms
 * @returns {string}
 */
function showValue(unit, n) {
  return unit.format ? unit.format(n) : RESULT_DIGITS.format(n);
}

/**
 * @param {Unit} to
 * @param {number} n in the unit's own terms
 * @returns {string} the number and the unit's symbol, as the result line shows it
 */
export function convertedText(to, n) {
  return `${showValue(to, n)} ${to.symbol}`;
}

/**
 * The value "Use in calculator" and "Save to register" hand over. A length, area or volume is an exact
 * quantity in inches^dim; any other category is the bare number in the target unit, because a
 * stored value cannot carry that unit.
 * @param {Conversion} conversion
 * @param {DisplayFormat} format
 * @returns {StoredValue}
 */
export function convertedValue({ from, to, input, value }, format) {
  // Same category, so from.toBase is the quantity's exact base value (in, in^2 or in^3).
  const q = to.dim === undefined ? { value, dim: 0 } : { value: from.toBase(input), dim: to.dim };
  return { kind: 'quantity', q, format };
}

/**
 * @param {HTMLSelectElement} select
 * @param {readonly Unit[]} units
 * @param {string} [placeholder] adds an empty first option with this text
 */
function fillUnits(select, units, placeholder) {
  /** @type {HTMLOptionElement[]} */
  const options = units.map((u) => new Option(`${u.name} (${u.symbol})`, u.id));
  if (placeholder) options.unshift(new Option(placeholder, ''));
  select.replaceChildren(...options);
}

/**
 * @param {AppStore} store
 * @param {HTMLElement} root the Convert view
 * @param {() => void} onSend called after "Use in calculator" has inserted the value
 * @param {NameRegister} nameRegister the register name box a long press on "Save to register" opens
 */
export function mountConvert(store, root, onSend, nameRegister) {
  const { dispatch, getState } = store;
  const category = query('#cv-category', HTMLSelectElement, root);
  const input = query('#cv-value', HTMLInputElement, root);
  const fromSelect = query('#cv-from', HTMLSelectElement, root);
  const toSelect = query('#cv-to', HTMLSelectElement, root);
  const out = query('#cv-result', HTMLOutputElement, root);
  const msg = query('#cv-msg', HTMLElement, root);
  const send = query('#cv-send', HTMLButtonElement, root);
  const save = query('#cv-save', HTMLButtonElement, root);
  const note = query('#cv-note', HTMLElement, root);

  /**
   * The quantity that was prefilled and its unit, while the value is untouched: changing the source
   * unit then re-expresses the same quantity instead of relabelling the number.
   * @type {{ value: number, unit: string } | null}
   */
  let prefill = null;
  /** @type {Conversion | null} */
  let result = null;

  /** @param {string} id @returns {Unit} */
  const unitOf = (id) => {
    const u = getUnit(id);
    if (!u) throw new Error(`Unknown unit ${id}`);
    return u;
  };

  category.replaceChildren(...CATEGORIES.map((c) => new Option(CATEGORY_LABELS[c], c)));

  /** @param {string} c */
  const setCategory = (c) => {
    category.value = c;
    const units = unitsIn(/** @type {UnitCategory} */ (c));
    fillUnits(fromSelect, units);
    fillUnits(toSelect, units, 'Choose a unit');
  };

  const render = () => {
    const mode = valueInputMode(unitOf(fromSelect.value));
    if (input.getAttribute('inputmode') !== mode) input.setAttribute('inputmode', mode);
    result = null;
    msg.textContent = '';
    note.textContent = '';
    out.textContent = 'Choose a unit to convert to';
    const to = getUnit(toSelect.value);
    if (to) {
      const from = unitOf(fromSelect.value);
      const v = readValue(input.value, from);
      const r = v.ok ? convert(v.value, from.id, to.id) : v;
      if (v.ok && r.ok) {
        result = { from, to, input: v.value, value: r.value };
        out.textContent = convertedText(to, r.value);
      } else if (!r.ok) {
        out.textContent = '';
        msg.textContent = r.error;
      }
    }
    send.disabled = result === null;
    save.disabled = result === null;
  };

  category.addEventListener('change', () => {
    prefill = null;
    setCategory(category.value);
    dispatch({ type: 'settings/setConvertCategory', category: /** @type {UnitCategory} */ (category.value) });
    render();
  });
  fromSelect.addEventListener('change', () => {
    if (prefill) {
      const from = unitOf(fromSelect.value);
      const r = convert(prefill.value, prefill.unit, from.id);
      if (r.ok) input.value = from.format ? from.format(r.value) : plain(r.value);
    }
    render();
  });
  toSelect.addEventListener('change', render);
  input.addEventListener('input', () => {
    prefill = null;
    render();
  });

  query('input[name="view"][value="convert"]', HTMLInputElement).addEventListener('change', () => {
    const { calc, settings } = getState();
    if (category.value !== settings.convertCategory) {
      prefill = null;
      setCategory(settings.convertCategory);
    }
    const plan = calc.q && prefillFor(calc.q.dim, settings.convertCategory);
    if (!calc.q || !plan) {
      render();
      return;
    }
    if (plan.from) {
      fromSelect.value = plan.from;
      toSelect.value = '';
      prefill = { value: calc.q.value, unit: plan.from };
    } else {
      prefill = null;
    }
    input.value = plain(calc.q.value);
    render();
  });

  send.addEventListener('click', () => {
    if (!result) return;
    dispatch({ type: 'calc/insertValue', value: convertedValue(result, getState().settings.defaultFormat) });
    onSend();
  });

  /** @param {string} label */
  const saved = (label) => {
    note.textContent = label ? `Saved ${label} to the registers.` : 'Saved to the registers.';
  };
  save.addEventListener('click', () => {
    if (!result) return;
    const label = convertedText(result.to, result.value);
    dispatch({ type: 'registers/add', id: newId(), label, value: convertedValue(result, getState().settings.defaultFormat) });
    saved(label);
  });
  nameRegister.watch(save, undefined, () =>
    result ? { value: convertedValue(result, getState().settings.defaultFormat), label: convertedText(result.to, result.value), onSaved: saved } : null,
  );

  setCategory(getState().settings.convertCategory);
  render();
}
