// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { solveTriangle } from '../js/core/triangle.js';
import { BOX_KEYS, enteredKeys, boxStates } from '../js/core/triangle-entry.js';
import { value } from './helpers.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const D = Math.PI / 180;

/**
 * Boxes with the given texts; `solved` lists the keys the solver filled.
 * @param {Record<string, string>} texts
 * @param {string[]} [solved]
 * @returns {Record<import('../js/core/triangle-entry.js').BoxKey, { text: string, solved: boolean }>}
 */
function boxes(texts, solved = []) {
  const all = /** @type {Record<string, { text: string, solved: boolean }>} */ ({});
  for (const k of BOX_KEYS) all[k] = { text: texts[k] ?? '', solved: solved.includes(k) };
  return /** @type {any} */ (all);
}

describe('enteredKeys', () => {
  it('lists non-blank boxes the user typed, in box order', () => {
    assert.deepEqual(enteredKeys(boxes({ c: "5'", a: "3'", b: "4'" })), ['a', 'b', 'c']);
  });

  it('skips blank and whitespace-only boxes', () => {
    assert.deepEqual(enteredKeys(boxes({ a: "3'", b: '   ', C: '' })), ['a']);
  });

  it('excludes solver-filled boxes from the solver input', () => {
    const state = boxes({ a: "3'", b: "4'", c: "5'", A: '36.87°', B: '53.13°', C: '90°' }, ['A', 'B', 'C']);
    assert.deepEqual(enteredKeys(state), ['a', 'b', 'c']);
  });

  it('counts a solved box the user typed into as entered once it loses its solved mark', () => {
    const state = boxes({ a: "3'", b: "4'", c: "5'", A: '40°', B: '53.13°', C: '90°' }, ['B', 'C']);
    assert.deepEqual(enteredKeys(state), ['a', 'b', 'c', 'A']);
  });
});

describe('boxStates', () => {
  const t = value(solveTriangle({ a: 36, b: 48, c: 60 }))[0];

  it('keeps entered boxes and fills every other box from the solution', () => {
    const state = boxes({ a: "3'", b: "4'", c: "5'" });
    const states = boxStates(state, t);
    for (const k of /** @type {const} */ (['a', 'b', 'c'])) assert.deepEqual(states[k], { kind: 'entered' });
    assert.deepEqual(states.A, { kind: 'solved', value: t.A });
    assert.deepEqual(states.B, { kind: 'solved', value: t.B });
    assert.deepEqual(states.C, { kind: 'solved', value: t.C });
    assert.ok(Math.abs(t.C - 90 * D) < 1e-9);
  });

  it('refreshes boxes that were solved earlier', () => {
    const state = boxes({ a: "3'", b: "4'", c: "5'", A: 'old', B: 'old', C: 'old' }, ['A', 'B', 'C']);
    const states = boxStates(state, t);
    assert.deepEqual(states.A, { kind: 'solved', value: t.A });
  });

  it('fills sides as lengths in inches and angles in radians', () => {
    const states = boxStates(boxes({ a: "3'", b: "4'", A: '36.87°' }), t);
    assert.deepEqual(states.c, { kind: 'solved', value: t.c });
    assert.deepEqual(states.B, { kind: 'solved', value: t.B });
  });

  it('empties solver-filled boxes when there is no solution, keeping what was typed', () => {
    const state = boxes({ a: "3'", b: "4'", c: "5'", A: '36.87°', B: '53.13°' }, ['A', 'B']);
    const states = boxStates(state, null);
    assert.deepEqual(states.a, { kind: 'entered' });
    assert.deepEqual(states.A, { kind: 'empty' });
    assert.deepEqual(states.B, { kind: 'empty' });
    assert.deepEqual(states.C, { kind: 'empty' });
  });

  it('clears the solved boxes when four are entered, as the solver rejects them', () => {
    const typed = boxes({ a: "3'", b: "4'", c: "5'", A: '40°', B: '53°', C: '90°' }, ['B', 'C']);
    const entered = enteredKeys(typed);
    assert.equal(entered.length, 4);
    const input = { a: 36, b: 48, c: 60, A: 40 * D };
    const r = solveTriangle(input);
    assert.equal(r.ok, false);
    const states = boxStates(typed, null);
    assert.deepEqual(states.B, { kind: 'empty' });
    assert.deepEqual(states.C, { kind: 'empty' });
    assert.deepEqual(states.A, { kind: 'entered' });
  });
});

describe('SSA with two solutions', () => {
  it('fills the solved boxes from the chosen solution', () => {
    const solutions = value(solveTriangle({ a: 8 * 12, b: 10 * 12, A: 40 * D }));
    assert.equal(solutions.length, 2);
    const typed = boxes({ a: "8'", b: "10'", A: '40°' });
    const [first, second] = solutions.map((s) => boxStates(typed, s));
    assert.equal(first.B.kind, 'solved');
    assert.notEqual(first.B.kind === 'solved' && first.B.value, second.B.kind === 'solved' && second.B.value);
  });
});

describe('index.html general triangle schematic', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const general = /<fieldset id="tri-general"[\s\S]*?<\/fieldset>/.exec(html)?.[0] ?? '';

  it('has exactly one text box per key, each with an accessible name', () => {
    const inputs = [...general.matchAll(/<input\b[^>]*\bdata-field="([^"]+)"[^>]*>/g)];
    assert.deepEqual(inputs.map((m) => m[1]).sort(), [...BOX_KEYS].sort());
    for (const m of inputs) assert.match(m[0], /\baria-label="(Side|Angle) [abcABC]"/);
  });

  it('draws a static sketch with a/b/c/A/B/C tags, without foreignObject', () => {
    assert.match(general, /<svg\b[^>]*class="sketch"/);
    const tags = [...general.matchAll(/<text\b[^>]*>([abcABC])<\/text>/g)].map((m) => m[1]);
    assert.deepEqual(tags.sort(), [...BOX_KEYS].sort());
    assert.ok(!/foreignObject/i.test(html));
  });

  it('places boxes with CSS grid areas', () => {
    const css = readFileSync(join(root, 'css/triangle.css'), 'utf8');
    assert.match(css, /grid-template-areas/);
    for (const k of BOX_KEYS) assert.match(css, new RegExp(`data-field="${k}"[^}]*grid-area`));
  });
});
