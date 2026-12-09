// @ts-check
// Which of the six general-triangle boxes the user filled in and which the solver fills, decided
// without touching the DOM. A box the solver filled is never solver input; typing into one makes it
// an entered box.

/** @typedef {'a' | 'b' | 'c' | 'A' | 'B' | 'C'} BoxKey */
/** @typedef {{ text: string, solved: boolean }} BoxState */
/** @typedef {{ kind: 'entered' } | { kind: 'solved', value: number } | { kind: 'empty' }} BoxFill */
/** @typedef {import('./types.js').Triangle} Triangle */

/** @type {readonly BoxKey[]} */
export const BOX_KEYS = ['a', 'b', 'c', 'A', 'B', 'C'];

/**
 * The boxes the user filled in: not blank and not filled by the solver.
 * @param {Readonly<Record<BoxKey, BoxState>>} boxes
 * @returns {BoxKey[]} in box order
 */
export function enteredKeys(boxes) {
  return BOX_KEYS.filter((k) => !boxes[k].solved && boxes[k].text.trim() !== '');
}

/**
 * What each box should hold after a solve: entered boxes stay as typed, every other box takes its
 * value from the chosen solution, or is emptied when there is none.
 * @param {Readonly<Record<BoxKey, BoxState>>} boxes
 * @param {Triangle | null} solution lengths in inches, angles in radians
 * @returns {Record<BoxKey, BoxFill>}
 */
export function boxStates(boxes, solution) {
  const entered = new Set(enteredKeys(boxes));
  const states = /** @type {Record<BoxKey, BoxFill>} */ ({});
  for (const k of BOX_KEYS) {
    states[k] = entered.has(k) ? { kind: 'entered' } : solution ? { kind: 'solved', value: solution[k] } : { kind: 'empty' };
  }
  return states;
}
