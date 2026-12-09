// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createLongPress, LONG_PRESS_MS } from '../js/ui/longpress.js';

/**
 * Timers that run only when the test says so.
 * @returns {{ timers: import('../js/ui/longpress.js').Timers, pending: () => number, fire: () => void, delays: number[] }}
 */
function fakeTimers() {
  /** @type {Map<number, () => void>} */
  const queue = new Map();
  /** @type {number[]} */
  const delays = [];
  let next = 1;
  return {
    delays,
    timers: {
      set(fn, ms) {
        delays.push(ms);
        queue.set(next, fn);
        return next++;
      },
      clear(handle) {
        queue.delete(/** @type {number} */ (handle));
      },
    },
    pending: () => queue.size,
    fire() {
      const [id, fn] = [...queue.entries()][0] ?? assert.fail('no timer is pending');
      queue.delete(id);
      fn();
    },
  };
}

describe('long-press tracker', () => {
  it('reports that the click after a held press ended a long press, once', () => {
    const t = fakeTimers();
    const lp = createLongPress(t.timers);
    lp.press();
    t.fire();
    lp.release();
    assert.equal(lp.consumeClick(), true);
    assert.equal(lp.consumeClick(), false);
  });

  it('waits LONG_PRESS_MS before the press counts', () => {
    const t = fakeTimers();
    createLongPress(t.timers).press();
    assert.deepEqual(t.delays, [LONG_PRESS_MS]);
    assert.equal(LONG_PRESS_MS, 500);
  });

  it('does not report a short press: release before the timer cancels it', () => {
    const t = fakeTimers();
    const lp = createLongPress(t.timers);
    lp.press();
    lp.release();
    assert.equal(t.pending(), 0);
    assert.equal(lp.consumeClick(), false);
  });

  it('does not report a click when no press ever started (keyboard activation)', () => {
    assert.equal(createLongPress(fakeTimers().timers).consumeClick(), false);
  });

  it('a new press forgets a long press whose click never came', () => {
    const t = fakeTimers();
    const lp = createLongPress(t.timers);
    lp.press();
    t.fire();
    lp.release();
    lp.press();
    lp.release();
    assert.equal(lp.consumeClick(), false);
  });

  it('a second press replaces the first timer rather than stacking another', () => {
    const t = fakeTimers();
    const lp = createLongPress(t.timers);
    lp.press();
    lp.press();
    assert.equal(t.pending(), 1);
  });

  it('keeps separate state per tracker', () => {
    const t = fakeTimers();
    const a = createLongPress(t.timers);
    const b = createLongPress(t.timers);
    a.press();
    t.fire();
    assert.equal(b.consumeClick(), false);
    assert.equal(a.consumeClick(), true);
  });
});
