// @ts-check
// One store: state lives in this closure, changes only through dispatch(action).

/**
 * @template S, A
 * @typedef {{
 *   getState: () => S,
 *   dispatch: (action: A) => void,
 *   subscribe: (listener: (state: S, prev: S) => void) => () => void,
 * }} Store
 */

/**
 * Listeners run only when the reducer returned a new state object.
 * @template S, A
 * @param {(state: S, action: A) => S} reducer
 * @param {S} init
 * @returns {Store<S, A>}
 */
export function createStore(reducer, init) {
  let state = init;
  /** @type {Set<(state: S, prev: S) => void>} */
  const listeners = new Set();
  return {
    getState: () => state,
    dispatch(action) {
      const prev = state;
      state = reducer(prev, action);
      if (state !== prev) for (const fn of [...listeners]) fn(state, prev);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
