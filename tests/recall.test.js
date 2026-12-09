// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reduce, initialState } from '../js/state/reducer.js';
import { recallFace } from '../js/ui/recall.js';

/** @typedef {import('../js/state/reducer.js').State} State */

/**
 * @param {number} inches
 * @returns {import('../js/core/types.js').StoredValue}
 */
const length = (inches) => ({ kind: 'quantity', q: { value: inches, dim: 1 }, format: 'ftInFrac' });

/**
 * @param {State} state
 * @param {string} id
 * @param {number} inches
 * @returns {State}
 */
const store = (state, id, inches) => reduce(state, { type: 'registers/add', id, label: '', value: length(inches) });

describe('recallFace', () => {
  it('reads "RCL", disabled and named "Recall" when there are no registers', () => {
    assert.deepEqual(recallFace(initialState()), { text: 'RCL', label: 'Recall', disabled: true });
  });

  it('shows the last register and names it, with the value in the accessible name', () => {
    const s = store(store(initialState(), 'a', 24), 'b', 42.375);
    assert.deepEqual(recallFace(s), { text: `3' 6 3/8"`, label: `Recall 3' 6 3/8"`, disabled: false });
  });

  it('ignores a register label: the face is always the value', () => {
    const s = reduce(initialState(), { type: 'registers/add', id: 'a', label: 'beam', value: length(24) });
    assert.deepEqual(recallFace(s), { text: `2' 0"`, label: `Recall 2' 0"`, disabled: false });
  });

  it('follows the list order after a reorder, like RCL itself', () => {
    const s = reduce(store(store(initialState(), 'a', 24), 'b', 36), { type: 'registers/move', id: 'b', delta: -1 });
    assert.deepEqual(recallFace(s), { text: `2' 0"`, label: `Recall 2' 0"`, disabled: false });
  });

  it('formats at the precision setting', () => {
    let s = store(initialState(), 'a', 1.0625);
    assert.equal(recallFace(s).text, `1 1/16"`);
    s = reduce(s, { type: 'settings/update', patch: { precision: 2 } });
    assert.equal(recallFace(s).text, `1"`);
    assert.equal(recallFace(s).label, `Recall 1"`);
  });

  it('reads "RCL" again once the registers are cleared', () => {
    const s = reduce(store(initialState(), 'a', 24), { type: 'registers/clear' });
    assert.deepEqual(recallFace(s), { text: 'RCL', label: 'Recall', disabled: true });
  });
});
