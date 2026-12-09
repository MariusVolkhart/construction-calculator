// @ts-check
// Triangle solver view: two modes (general, right), fields filled by typing, by the entry keys or
// from a register (the general mode's six boxes sit around a fixed sketch, and the solver fills the
// ones the user left empty), live solving with the pure solvers, a solution picker for the ambiguous case, a
// to-scale SVG drawing whose labels select fields, and send / save actions for every solved value.

import { solveTriangle, solveRight } from '../core/triangle.js';
import { BOX_KEYS, enteredKeys, boxStates } from '../core/triangle-entry.js';
import { textToTokens } from '../core/tokens.js';
import { evaluateTokens } from '../core/evaluate.js';
import { parseAngle, formatAngle, formatDegrees, formatDms, radToDeg, TAN_LIMIT } from '../core/angle.js';
import { formatQuantity, formatDecimal } from '../core/format.js';
import { dimName } from '../core/quantity.js';
import { ok, err } from '../core/types.js';
import { valueText } from '../state/reducer.js';
import { query, hit, cloneTemplate, newId } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').Register} Register */
/** @typedef {import('../core/types.js').Triangle} Triangle */
/** @typedef {import('../core/types.js').StoredValue} StoredValue */
/** @typedef {import('./name-register.js').NameRegister} NameRegister */
/** @typedef {import('../core/triangle-entry.js').BoxKey} BoxKey */
/** @typedef {import('../core/triangle-entry.js').BoxState} BoxState */
/** @template T @typedef {import('../core/types.js').Result<T>} Result */
/** @typedef {'general' | 'right'} Mode */
/** @typedef {{ key: string, label: string, kind: 'length' | 'angle' | 'pitch' }} Field */
/** @typedef {{ label: string, text: string, error: string | null, value: StoredValue }} Row */

/** @type {Readonly<Record<Mode, readonly Field[]>>} */
const FIELDS = {
  general: [
    { key: 'a', label: 'Side a', kind: 'length' },
    { key: 'b', label: 'Side b', kind: 'length' },
    { key: 'c', label: 'Side c', kind: 'length' },
    { key: 'A', label: 'Angle A', kind: 'angle' },
    { key: 'B', label: 'Angle B', kind: 'angle' },
    { key: 'C', label: 'Angle C', kind: 'angle' },
  ],
  right: [
    { key: 'rise', label: 'Rise', kind: 'length' },
    { key: 'run', label: 'Run', kind: 'length' },
    { key: 'hyp', label: 'Hypotenuse', kind: 'length' },
    { key: 'angle', label: 'Angle', kind: 'angle' },
    { key: 'pitch', label: 'Pitch (rise per 12)', kind: 'pitch' },
  ],
};

/** The solver's side a, b, c and angle A are the right triangle's rise, run, hypotenuse and angle. */
const RIGHT_FIELD_OF = /** @type {const} */ ({ a: 'rise', b: 'run', c: 'hyp', A: 'angle' });

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 320;
const H = 240;
const MARGIN = 46;
const RIGHT_ANGLE = Math.PI / 2;

/** @type {ReadonlyArray<readonly [text: string, name: string]>} */
const MARKS = [
  ["'", 'Feet mark'],
  ['"', 'Inches mark'],
  ['/', 'Fraction bar'],
  ['°', 'Degrees mark'],
  ['′', 'Minutes mark'],
  ['″', 'Seconds mark'],
  ['pitch', 'Pitch word'],
];

/**
 * Typed text with typographic quotes (iOS smart punctuation) turned back into ' and ", and a comma
 * read as the decimal point.
 * @param {string} text
 * @returns {string}
 */
export const straighten = (text) => text.trim().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/,/g, '.');

/**
 * @param {string} name
 * @param {Record<string, string>} [attrs]
 * @param {...(Element | string)} kids
 * @returns {SVGElement}
 */
function svgEl(name, attrs = {}, ...kids) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return /** @type {SVGElement} */ (el);
}

/** @param {number} n @returns {string} */
const px = (n) => n.toFixed(1);

/**
 * Screen positions of the vertices, fitted into the viewBox with one uniform scale. C is the corner
 * at the left; for a right triangle the run lies along the bottom and the rise stands up.
 * @param {Triangle} t
 * @returns {{ A: Point, B: Point, C: Point }}
 */
function layout(t) {
  const corners = { A: { x: t.b, y: 0 }, B: { x: t.a * Math.cos(t.C), y: t.a * Math.sin(t.C) }, C: { x: 0, y: 0 } };
  const xs = [corners.A.x, corners.B.x, 0];
  const ys = [corners.A.y, corners.B.y, 0];
  const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - minX, Math.max(...ys) - minY];
  const scale = Math.min((W - 2 * MARGIN) / width, (H - 2 * MARGIN) / height);
  const [ox, oy] = [(W - width * scale) / 2, (H - height * scale) / 2];
  /** @param {Point} p @returns {Point} */
  const at = (p) => ({ x: ox + (p.x - minX) * scale, y: H - (oy + (p.y - minY) * scale) });
  return { A: at(corners.A), B: at(corners.B), C: at(corners.C) };
}

/** @typedef {{ x: number, y: number }} Point */

/**
 * @param {Point} from
 * @param {Point} to
 * @param {number} length
 * @returns {Point} offset of `length` from `from` towards `to`
 */
function toward(from, to, length) {
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) / d) * length, y: from.y + ((to.y - from.y) / d) * length };
}

/**
 * @param {AppStore} store
 * @param {HTMLElement} root the Triangle view
 * @param {() => void} onSend called after "Send to calculator" has inserted the value
 * @param {NameRegister} nameRegister the register name box a long press on "Save to register" opens
 */
export function mountTriangle(store, root, onSend, nameRegister) {
  const { dispatch, getState } = store;
  const msg = query('#tri-msg', HTMLElement, root);
  const hint = query('#tri-hint', HTMLElement, root);
  const note = query('#tri-note', HTMLElement, root);
  const choices = query('#tri-solutions', HTMLElement, root);
  const shapeSvg = query('#tri-svg', SVGSVGElement, root);
  const tagSvg = query('#tri-tags', SVGSVGElement, root);
  const list = query('#tri-values', HTMLUListElement, root);
  const keys = query('#tri-keys', HTMLElement, root);
  const regMenu = query('#tri-regs', HTMLElement, root);

  /** @type {Map<string, HTMLInputElement>} */
  const inputs = new Map();
  /** @type {HTMLInputElement | null} */
  let active = null;
  /** @type {Triangle[]} */
  let solutions = [];
  let chosen = 0;
  /** @type {Mode} */
  let solvedMode = 'general';
  /** @type {Row[]} */
  let rows = [];
  /** @type {{ input: HTMLInputElement, field: Field } | null} */
  let target = null;

  /** @returns {Mode} */
  const modeNow = () => (query('input[name="tri-mode"]:checked', HTMLInputElement, root).value === 'right' ? 'right' : 'general');

  for (const f of FIELDS.general) inputs.set(`general:${f.key}`, query(`#tri-general input[data-field="${f.key}"]`, HTMLInputElement, root));
  query('#tri-right', HTMLElement, root).append(
    ...FIELDS.right.map((f) => {
      const row = cloneTemplate('tri-field');
      query('.name', HTMLElement, row).textContent = f.label;
      const input = query('input', HTMLInputElement, row);
      input.dataset.field = f.key;
      input.placeholder = f.kind === 'length' ? `12' 7 3/8"` : f.kind === 'pitch' ? '9' : '36.87° or 9 pitch';
      for (const btn of row.querySelectorAll('button')) {
        const verb = btn.dataset.a === 'reg' ? 'Fill from a register' : 'Clear';
        btn.setAttribute('aria-label', `${verb}: ${f.label}`);
        btn.dataset.field = f.key;
      }
      inputs.set(`right:${f.key}`, input);
      return row;
    }),
  );
  /** @param {Mode} mode @param {string} key @returns {HTMLInputElement} */
  const inputOf = (mode, key) => {
    const input = inputs.get(`${mode}:${key}`);
    if (!input) throw new Error(`No field ${key}`);
    return input;
  };

  /**
   * @param {HTMLInputElement} input
   * @param {Field} field
   * @returns {Result<number> | null} inches or radians; null when the field is empty
   */
  const readField = (input, field) => {
    const text = straighten(input.value);
    if (text === '') return null;
    if (input.dataset.exact !== undefined && input.dataset.exactText === input.value) return ok(Number(input.dataset.exact));
    if (field.kind === 'angle') return parseAngle(text);
    if (field.kind === 'pitch') return parseAngle(`${text.replace(/\s*pitch$/i, '')} pitch`);
    const tokens = textToTokens(text);
    if (!tokens.ok) return tokens;
    const q = evaluateTokens(tokens.value);
    if (!q.ok) return q;
    return q.value.dim === 1 ? ok(q.value.value) : err(`Enter a length; add ' for feet or " for inches`);
  };

  /** @returns {Record<BoxKey, BoxState>} */
  const generalBoxes = () => {
    const boxes = /** @type {Record<string, BoxState>} */ ({});
    for (const k of BOX_KEYS) {
      const input = inputOf('general', k);
      boxes[k] = { text: input.value, solved: input.dataset.solved !== undefined };
    }
    return /** @type {any} */ (boxes);
  };

  /**
   * Text that reads back as the same entry: feet-inches-fractions for a length, degrees (or
   * degrees-minutes-seconds) for an angle.
   * @param {Field} field
   * @param {number} value inches or radians
   * @returns {string}
   */
  const boxText = (field, value) => {
    const { settings } = getState();
    if (field.kind === 'length') return formatQuantity({ value, dim: 1 }, 'ftInFrac', settings.precision).text;
    const degrees = radToDeg(value);
    return settings.angleFormat === 'dms' ? formatDms(degrees) : formatDegrees(degrees);
  };

  /**
   * Fills the general boxes the user left empty from the chosen solution, or empties the ones the
   * solver filled earlier when there is none. Boxes the user typed in are left alone.
   * @param {Triangle | null} t
   */
  const syncBoxes = (t) => {
    const states = boxStates(generalBoxes(), t);
    for (const f of FIELDS.general) {
      const state = states[/** @type {BoxKey} */ (f.key)];
      if (state.kind === 'entered') continue;
      const input = inputOf('general', f.key);
      delete input.dataset.exact;
      delete input.dataset.exactText;
      if (state.kind === 'solved') {
        input.value = boxText(f, state.value);
        input.dataset.solved = '';
        input.setAttribute('aria-label', `${f.label}, solved`);
      } else {
        input.value = '';
        delete input.dataset.solved;
        input.setAttribute('aria-label', f.label);
      }
    }
  };

  /** @param {HTMLInputElement} input the box the user just changed: it is theirs now, not the solver's */
  const takeOver = (input) => {
    delete input.dataset.solved;
    const field = FIELDS.general.find((f) => f.key === input.dataset.field);
    if (field && input.closest('#tri-general')) input.setAttribute('aria-label', field.label);
  };

  /** @param {HTMLInputElement} input a box to empty: its text, any exact value a register gave it, and the solver's mark */
  const empty = (input) => {
    input.value = '';
    delete input.dataset.exact;
    delete input.dataset.exactText;
    takeOver(input);
  };

  /** @param {string} text */
  const fail = (text) => {
    solutions = [];
    msg.textContent = text;
    hint.textContent = '';
    renderChoices();
    renderSolution();
  };

  const update = () => {
    note.textContent = '';
    const mode = modeNow();
    solvedMode = mode;
    const typed = mode === 'general' ? enteredKeys(generalBoxes()) : null;
    /** @type {Record<string, number>} */
    const values = {};
    for (const f of FIELDS[mode]) {
      const input = inputOf(mode, f.key);
      if (typed && !typed.includes(/** @type {BoxKey} */ (f.key))) continue;
      const r = readField(input, f);
      if (r === null) continue;
      if (!r.ok) return fail(`${f.label}: ${r.error}`);
      values[f.key] = r.value;
    }
    const filled = Object.keys(values).length;
    if (filled === 0) {
      solutions = [];
      msg.textContent = '';
      hint.textContent = mode === 'general' ? 'Enter 3 of the 6 values, at least one side.' : 'Enter 2 of the 5 values.';
      renderChoices();
      renderSolution();
      return;
    }
    hint.textContent = '';
    /** @type {Result<Triangle[]>} */
    let r;
    if (mode === 'general') {
      r = solveTriangle(values);
    } else if (values.angle !== undefined && values.pitch !== undefined) {
      r = err('Angle and pitch describe the same value; fill in only one');
    } else {
      const { rise, run, hyp, angle, pitch } = values;
      const solved = solveRight({ rise, run, hyp, angle: angle ?? pitch });
      r = solved.ok ? ok([solved.value]) : solved;
    }
    const previous = solutions.length;
    solutions = r.ok ? r.value : [];
    msg.textContent = r.ok ? '' : r.error;
    if (solutions.length !== previous) chosen = 0;
    renderChoices();
    renderSolution();
  };

  const renderChoices = () => {
    const { settings } = getState();
    choices.replaceChildren(
      ...solutions.map((t, i) => {
        const label = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'tri-solution';
        radio.value = String(i);
        radio.checked = i === chosen;
        const angles = /** @type {const} */ (['A', 'B', 'C']).map((k) => `${k} ${formatAngle(t[k], settings.angleFormat)}`);
        label.append(radio, ` Solution ${i + 1}: ${angles.join(', ')}`);
        return label;
      }),
    );
  };

  /**
   * @param {Triangle} t
   * @param {Mode} mode
   * @returns {Row[]}
   */
  const rowsFor = (t, mode) => {
    const { settings } = getState();
    /** @param {string} label @param {number} dim @param {number} value @returns {Row} */
    const measure = (label, dim, value) => {
      const q = { value, dim };
      const f = formatQuantity(q, settings.defaultFormat, settings.precision);
      return { label, text: f.text, error: f.error, value: { kind: 'quantity', q, format: settings.defaultFormat } };
    };
    /** @param {string} label @param {number} rad @param {'deg' | 'dms' | 'pitch'} [format] @returns {Row} */
    const angle = (label, rad, format = settings.angleFormat) => ({ label, text: formatAngle(rad, format), error: null, value: { kind: 'angle', rad, format } });
    const tail = [measure('Area', 2, t.area), measure('Perimeter', 1, t.perimeter)];
    if (mode === 'right') {
      return [
        measure('Rise', 1, t.a),
        measure('Run', 1, t.b),
        measure('Hypotenuse', 1, t.c),
        angle('Angle', t.A),
        angle('Other angle', t.B),
        angle('Pitch', t.A, 'pitch'),
        ...tail,
      ];
    }
    return [
      measure('Side a', 1, t.a),
      measure('Side b', 1, t.b),
      measure('Side c', 1, t.c),
      angle('Angle A', t.A),
      angle('Angle B', t.B),
      angle('Angle C', t.C),
      ...tail,
    ];
  };

  const renderSolution = () => {
    const t = solutions[Math.min(chosen, solutions.length - 1)];
    if (solvedMode === 'general') syncBoxes(t ?? null);
    if (!t) {
      rows = [];
      list.replaceChildren();
      shapeSvg.replaceChildren();
      tagSvg.replaceChildren();
      return;
    }
    rows = rowsFor(t, solvedMode);
    list.replaceChildren(
      ...rows.map((r, i) => {
        const li = cloneTemplate('tri-value');
        li.dataset.i = String(i);
        query('.name', HTMLElement, li).textContent = r.label;
        query('.num', HTMLElement, li).textContent = r.text;
        query('.err', HTMLElement, li).textContent = r.error ?? '';
        query('[data-a="send"]', HTMLElement, li).setAttribute('aria-label', `Send ${r.label} to calculator`);
        query('[data-a="save"]', HTMLElement, li).setAttribute('aria-label', `Save ${r.label} to register`);
        return li;
      }),
    );
    draw(t, solvedMode);
  };

  /**
   * @param {Triangle} t
   * @param {Mode} mode
   */
  const draw = (t, mode) => {
    const { settings } = getState();
    const p = layout(t);
    const centre = { x: (p.A.x + p.B.x + p.C.x) / 3, y: (p.A.y + p.B.y + p.C.y) / 3 };
    const side = (/** @type {number} */ v) => formatQuantity({ value: v, dim: 1 }, settings.defaultFormat, settings.precision).text;
    const names = mode === 'right' ? { a: 'rise', b: 'run', c: 'hyp' } : { a: 'a', b: 'b', c: 'c' };
    const spoken = mode === 'right' ? { a: 'Rise', b: 'Run', c: 'Hypotenuse' } : { a: 'Side a', b: 'Side b', c: 'Side c' };
    const shapeKids = [svgEl('polygon', { class: 'shape', points: `${px(p.A.x)},${px(p.A.y)} ${px(p.B.x)},${px(p.B.y)} ${px(p.C.x)},${px(p.C.y)}` })];
    /** @type {SVGElement[]} */
    const tags = [];

    /**
     * A label at (x, y), kept inside the viewBox: a focusable button when it names an input field,
     * plain text in the drawing otherwise.
     * @param {Point} at
     * @param {string} text
     * @param {string} name spoken name
     * @param {string | null} fieldKey
     */
    const label = (at, text, name, fieldKey) => {
      const w = text.length * 6.4 + 10;
      const x = Math.min(Math.max(at.x, w / 2 + 2), W - w / 2 - 2);
      const y = Math.min(Math.max(at.y, 11), H - 11);
      const words = svgEl('text', { x: px(x), y: px(y) }, text);
      if (fieldKey === null) {
        shapeKids.push(svgEl('text', { class: 'plain', x: px(x), y: px(y) }, text));
        return;
      }
      tags.push(
        svgEl(
          'g',
          { class: 'tag', role: 'button', tabindex: '0', 'aria-label': `${name}, select this field`, 'data-field': fieldKey },
          svgEl('rect', { x: px(x - w / 2), y: px(y - 9), width: px(w), height: '18', rx: '6' }),
          words,
        ),
      );
    };

    /** @type {ReadonlyArray<readonly ['a' | 'b' | 'c', Point, Point]>} */
    const edges = [
      ['a', p.B, p.C],
      ['b', p.C, p.A],
      ['c', p.A, p.B],
    ];
    for (const [k, from, to] of edges) {
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      const at = toward(centre, mid, Math.hypot(mid.x - centre.x, mid.y - centre.y) + 15);
      const text = `${names[k]} ${side(t[k])}`;
      label(at, text, `${spoken[k]} ${side(t[k])}`, mode === 'right' ? RIGHT_FIELD_OF[k] : k);
    }
    for (const k of /** @type {const} */ (['A', 'B', 'C'])) {
      const text = `${k} ${formatAngle(t[k], settings.angleFormat)}`;
      const field = mode === 'general' || k === 'A' ? (mode === 'right' ? RIGHT_FIELD_OF.A : k) : null;
      label(toward(p[k], centre, 30), text, `Angle ${k} ${formatAngle(t[k], settings.angleFormat)}`, field);
      if (Math.abs(t[k] - RIGHT_ANGLE) < 1e-6) {
        const u = toward(p[k], k === 'C' ? p.A : k === 'A' ? p.B : p.C, 11);
        const v = toward(p[k], k === 'C' ? p.B : k === 'A' ? p.C : p.A, 11);
        const corner = { x: u.x + v.x - p[k].x, y: u.y + v.y - p[k].y };
        shapeKids.push(svgEl('path', { class: 'square', d: `M${px(u.x)},${px(u.y)} L${px(corner.x)},${px(corner.y)} L${px(v.x)},${px(v.y)}` }));
      }
    }
    const sides = edges.map(([k]) => `${spoken[k]} ${side(t[k])}`).join(', ');
    const angles = /** @type {const} */ (['A', 'B', 'C']).map((k) => `${k} ${formatAngle(t[k], settings.angleFormat)}`).join(', ');
    const summary = `Triangle drawn to scale. ${sides}; angles ${angles}.`;
    shapeSvg.setAttribute('aria-label', summary);
    shapeSvg.replaceChildren(...shapeKids);
    tagSvg.replaceChildren(...tags);
  };

  /** @param {string} fieldKey */
  const selectField = (fieldKey) => {
    const input = inputOf(modeNow(), fieldKey);
    input.focus();
    input.select();
  };

  const onTag = (/** @type {Event} */ e) => {
    const tag = e.target instanceof Element ? e.target.closest('.tag') : null;
    const fieldKey = tag?.getAttribute('data-field');
    if (!fieldKey) return false;
    selectField(fieldKey);
    return true;
  };
  tagSvg.addEventListener('click', onTag);
  tagSvg.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && onTag(e)) e.preventDefault();
  });

  keys.replaceChildren(
    ...MARKS.map(([text, name]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.ins = text;
      b.textContent = text;
      b.setAttribute('aria-label', name);
      return b;
    }),
  );

  /** @param {string} text */
  const insert = (text) => {
    const input = active ?? inputOf(modeNow(), FIELDS[modeNow()][0].key);
    const [start, end] = [input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length];
    const add = text === 'pitch' ? ' pitch' : text;
    input.focus();
    input.setRangeText(add, start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  keys.addEventListener('mousedown', (e) => e.preventDefault());
  keys.addEventListener('click', (e) => {
    const text = hit(e, '[data-ins]')?.dataset.ins;
    if (text) insert(text);
  });

  root.addEventListener('focusin', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.dataset.field) active = e.target;
  });
  root.addEventListener('input', (e) => {
    if (!(e.target instanceof HTMLInputElement) || !e.target.dataset.field) return;
    takeOver(e.target);
    update();
  });
  root.addEventListener('change', (e) => {
    if (!(e.target instanceof HTMLInputElement)) return;
    if (e.target.name === 'tri-mode') update();
    else if (e.target.name === 'tri-solution') {
      chosen = Number(e.target.value);
      renderSolution();
    }
  });

  /** @param {Register} reg @returns {string} */
  const regName = (reg) => (reg.label ? `'${reg.label}'` : 'This register');

  /**
   * Fills a field from a register. The text shown is rounded for display, so the exact stored number
   * rides along in data-* and is used until the text is edited.
   * @param {HTMLInputElement} input
   * @param {Field} field
   * @param {Register} reg
   */
  const fillFrom = (input, field, reg) => {
    const { settings } = getState();
    const v = reg.value;
    /** @type {string} */
    let text;
    /** @type {number} */
    let exact;
    if (field.kind === 'length') {
      if (v.kind !== 'quantity' || v.q.dim !== 1) {
        const what = v.kind === 'angle' ? 'an angle' : `a ${dimName(v.q.dim)}`;
        note.textContent = `${regName(reg)} is ${what}, so it can't fill ${field.label}, which needs a length.`;
        return;
      }
      text = formatQuantity(v.q, 'ftInFrac', settings.precision).text;
      exact = v.q.value;
    } else {
      if (v.kind !== 'angle') {
        note.textContent = `${regName(reg)} is a ${v.q.dim === 0 ? 'number' : dimName(v.q.dim)}, so it can't fill ${field.label}, which needs an angle.`;
        return;
      }
      if (field.kind === 'pitch' && v.rad >= TAN_LIMIT) {
        note.textContent = `${regName(reg)} is too steep to give a pitch.`;
        return;
      }
      const degrees = radToDeg(v.rad);
      text = field.kind === 'pitch' ? formatDecimal(12 * Math.tan(v.rad), 2) : settings.angleFormat === 'dms' ? formatDms(degrees) : formatDegrees(degrees);
      exact = v.rad;
    }
    input.value = text;
    input.dataset.exact = String(exact);
    input.dataset.exactText = text;
    takeOver(input);
    update();
  };

  root.addEventListener('click', (e) => {
    const btn = hit(e, '#tri-right button[data-field], #tri-general .actions button');
    if (!btn) return;
    const mode = modeNow();
    const activeKey = active?.dataset.field;
    const key = btn.dataset.field ?? (activeKey && inputs.get(`${mode}:${activeKey}`) === active ? activeKey : FIELDS[mode][0].key);
    const input = inputOf(mode, key);
    const field = FIELDS[mode].find((f) => f.key === key);
    if (btn.dataset.a === 'clear') {
      for (const box of mode === 'general' ? BOX_KEYS.map((k) => inputOf('general', k)) : [input]) empty(box);
      update();
    } else if (btn.dataset.a === 'reg' && field) {
      target = { input, field };
      const { registers, settings } = getState();
      regMenu.replaceChildren(
        ...(registers.length === 0
          ? [Object.assign(document.createElement('p'), { textContent: 'No registers yet. Store a result in the registers list first.' })]
          : registers.map((r) => {
              const b = document.createElement('button');
              b.type = 'button';
              b.dataset.id = r.id;
              b.textContent = `${r.label || 'Register'}: ${valueText(r.value, settings)}`;
              return b;
            })),
      );
      regMenu.showPopover();
    }
  });
  regMenu.addEventListener('click', (e) => {
    const id = hit(e, '[data-id]')?.dataset.id;
    const reg = getState().registers.find((r) => r.id === id);
    regMenu.hidePopover();
    if (reg && target) fillFrom(target.input, target.field, reg);
  });

  list.addEventListener('click', (e) => {
    const btn = hit(e, '[data-a]');
    const row = rows[Number(hit(e, 'li')?.dataset.i)];
    if (!btn || !row) return;
    if (btn.dataset.a === 'send') {
      dispatch({ type: 'calc/insertValue', value: row.value });
      onSend();
    } else if (btn.dataset.a === 'save') {
      dispatch({ type: 'registers/add', id: newId(), label: row.label, value: row.value });
      note.textContent = `Saved ${row.label} to the registers.`;
    }
  });
  nameRegister.watch(list, '[data-a="save"]', (pressed) => {
    const row = rows[Number(pressed.closest('li')?.dataset.i)];
    if (!row) return null;
    return {
      value: row.value,
      label: row.label,
      onSaved: (label) => {
        note.textContent = label ? `Saved ${label} to the registers.` : 'Saved to the registers.';
      },
    };
  });

  store.subscribe((s, prev) => {
    if (s.settings === prev.settings) return;
    update();
  });
  update();
}
