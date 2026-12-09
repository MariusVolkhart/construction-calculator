// @ts-check
// The one long-press timer in the app (verification command V2 allows timers in this file only).
// When the hold time elapses the timer records that the press was long and calls `onFire`, while the
// finger is still down. The click that ends the press must then not act on whatever it lands on:
// createClickSwallow drops it. History rows and the RCL key still use the older contract (the timer
// only records, and the ending click opens what the long press opens, via consumeClick) until they
// are moved to onFire.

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
 * @param {() => void} [onFire] called once when the hold time elapses with the pointer still down
 * @returns {LongPress}
 */
export function createLongPress(timers = DEFAULT_TIMERS, onFire = () => {}) {
  /** @type {unknown} */
  let handle;
  let held = false;
  return {
    press() {
      timers.clear(handle);
      held = false;
      handle = timers.set(() => {
        held = true;
        onFire();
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
 * @typedef {object} ClickSwallow
 * @property {() => void} arm the next click is dropped; call it from onFire
 * @property {() => void} disarm forget a pending swallow
 */

/**
 * Drops the click that ends a long press: while armed, the next click on `target` is stopped before
 * it reaches any handler and its default action is prevented. A pointerdown or a keydown disarms it,
 * because a long press can end without a click: the next press must not lose its own click, and Enter
 * typed in a box the long press opened must not lose its implicit-submit click.
 * @param {EventTarget} [target] the document by default; tests pass their own
 * @returns {ClickSwallow}
 */
export function createClickSwallow(target = document) {
  let armed = false;
  target.addEventListener(
    'click',
    (e) => {
      if (!armed) return;
      armed = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  for (const type of ['pointerdown', 'keydown']) target.addEventListener(type, () => (armed = false), { capture: true });
  return {
    arm() {
      armed = true;
    },
    disarm() {
      armed = false;
    },
  };
}

/**
 * Tracks long presses on `root`'s descendants matching `selector` (any press on `root` when omitted).
 * The press ends with a release or cancel anywhere in the document: a mouse or trackpad pointer has no
 * implicit capture, so it can leave `root` before the hold time and be released elsewhere.
 * @param {HTMLElement} root
 * @param {string} [selector]
 * @param {() => void} [onFire] see createLongPress
 * @param {{ timers?: Timers, release?: EventTarget }} [options] injected by tests
 * @returns {LongPress}
 */
export function watchLongPress(root, selector, onFire, { timers = DEFAULT_TIMERS, release = document } = {}) {
  const tracker = createLongPress(timers, onFire);
  root.addEventListener('pointerdown', (e) => {
    tracker.press();
    if (selector && !hit(e, selector)) tracker.release();
  });
  release.addEventListener('pointerup', tracker.release, { capture: true });
  release.addEventListener('pointercancel', tracker.release, { capture: true });
  return tracker;
}
