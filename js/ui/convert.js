// @ts-check
// Unit converter view: a category picker plus from/to unit pickers. The category is the one the user
// last picked (settings.convertCategory) and is never switched automatically. Selecting the Convert
// tab with a result on the display prefills the value (core/units.js prefillFor decides what else).

import { CATEGORIES, CATEGORY_LABELS, unitsIn, getUnit, convert, prefillFor, valueInputMode } from '../core/units.js';
import { ok, err } from '../core/types.js';
import { query } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../core/types.js').Unit} Unit */
/** @typedef {import('../core/types.js').UnitCategory} UnitCategory */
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
 */
export function mountConvert(store, root, onSend) {
  const { dispatch, getState } = store;
  const category = query('#cv-category', HTMLSelectElement, root);
  const input = query('#cv-value', HTMLInputElement, root);
  const fromSelect = query('#cv-from', HTMLSelectElement, root);
  const toSelect = query('#cv-to', HTMLSelectElement, root);
  const out = query('#cv-result', HTMLOutputElement, root);
  const msg = query('#cv-msg', HTMLElement, root);
  const send = query('#cv-send', HTMLButtonElement, root);

  /**
   * The quantity that was prefilled and its unit, while the value is untouched: changing the source
   * unit then re-expresses the same quantity instead of relabelling the number.
   * @type {{ value: number, unit: string } | null}
   */
  let prefill = null;
  /** @type {{ from: Unit, to: Unit, input: number, value: number } | null} */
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
    out.textContent = 'Choose a unit to convert to';
    const to = getUnit(toSelect.value);
    if (to) {
      const from = unitOf(fromSelect.value);
      const v = readValue(input.value, from);
      const r = v.ok ? convert(v.value, from.id, to.id) : v;
      if (v.ok && r.ok) {
        result = { from, to, input: v.value, value: r.value };
        out.textContent = `${showValue(to, r.value)} ${to.symbol}`;
      } else if (!r.ok) {
        out.textContent = '';
        msg.textContent = r.error;
      }
    }
    send.disabled = result === null;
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
    const { from, to } = result;
    // Same category, so from.toBase is the quantity's exact base value (in, in^2 or in^3).
    const q = to.dim === undefined ? { value: result.value, dim: 0 } : { value: from.toBase(result.input), dim: to.dim };
    dispatch({ type: 'calc/insertValue', value: { kind: 'quantity', q, format: getState().settings.defaultFormat } });
    onSend();
  });

  setCategory(getState().settings.convertCategory);
  render();
}
