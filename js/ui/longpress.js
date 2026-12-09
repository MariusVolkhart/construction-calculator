// @ts-check
// The one long-press timer in the app (verification command V2 allows timers in this file only).
// History rows and the RCL key share it. The timer only records that the press was long; whatever a
// long press opens is opened by the click that ends it, because a popover or dialog opened while the
// pointer is still down is dismissed by that same pointerup.

import { hit } from './dom.js';

export const LONG_PRESS_MS = 500;

/**
 * @typedef {object} Timers
 * @property {(fn: () => void, ms: number) => unknown} set
 * @property {(handle: unknown) => void} clear
 */

/** @type {Timers} */
const DEFAULT_TIMERS = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(/** @type {ReturnType<typeof setTimeout>} */ (handle)),
};

/**
 * @typedef {object} LongPress
 * @property {() => void} press the pointer went down on a target: start timing
 * @property {() => void} release the pointer went up or was cancelled: stop timing
 * @property {() => boolean} consumeClick whether the click now arriving ends a long press; true once per press
 */

/**
 * @param {Timers} [timers] injected by tests
 * @returns {LongPress}
 */
export function createLongPress(timers = DEFAULT_TIMERS) {
  /** @type {unknown} */
  let handle;
  let held = false;
  return {
    press() {
      timers.clear(handle);
      held = false;
      handle = timers.set(() => {
        held = true;
      }, LONG_PRESS_MS);
    },
    release() {
      timers.clear(handle);
    },
    consumeClick() {
      const was = held;
      held = false;
      return was;
    },
  };
}

/**
 * Tracks long presses on `root`'s descendants matching `selector` (any press on `root` when omitted).
 * @param {HTMLElement} root
 * @param {string} [selector]
 * @returns {LongPress}
 */
export function watchLongPress(root, selector) {
  const tracker = createLongPress();
  root.addEventListener('pointerdown', (e) => {
    tracker.press();
    if (selector && !hit(e, selector)) tracker.release();
  });
  root.addEventListener('pointerup', tracker.release);
  root.addEventListener('pointercancel', tracker.release);
  return tracker;
}
