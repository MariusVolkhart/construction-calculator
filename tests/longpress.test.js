// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createLongPress, createClickSwallow, watchLongPress, LONG_PRESS_MS } from '../js/ui/longpress.js';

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

describe('onFire', () => {
  it('is called once, when the hold time elapses and before any release', () => {
    const t = fakeTimers();
    let fired = 0;
    const lp = createLongPress(t.timers, () => fired++);
    lp.press();
    assert.equal(fired, 0);
    t.fire();
    assert.equal(fired, 1);
    lp.release();
    assert.equal(fired, 1);
  });

  it('is not called when the press is released first', () => {
    const t = fakeTimers();
    let fired = 0;
    const lp = createLongPress(t.timers, () => fired++);
    lp.press();
    lp.release();
    assert.equal(t.pending(), 0);
    assert.equal(fired, 0);
  });

  it('is not called twice when a second press replaces the first timer', () => {
    const t = fakeTimers();
    let fired = 0;
    const lp = createLongPress(t.timers, () => fired++);
    lp.press();
    lp.press();
    t.fire();
    assert.equal(fired, 1);
    assert.equal(t.pending(), 0);
  });

  it('still lets consumeClick report the long press, so the existing wiring is unchanged', () => {
    const t = fakeTimers();
    const lp = createLongPress(t.timers, () => {});
    lp.press();
    t.fire();
    assert.equal(lp.consumeClick(), true);
  });

  it('is optional', () => {
    const t = fakeTimers();
    createLongPress(t.timers).press();
    t.fire();
  });
});

describe('click swallow', () => {
  /**
   * A target with a bubble-phase click listener standing in for whatever the click would have hit.
   * @returns {{ target: EventTarget, swallow: ReturnType<typeof createClickSwallow>, clicks: () => number, click: () => boolean, down: () => void }}
   */
  function setup() {
    const target = new EventTarget();
    const swallow = createClickSwallow(target);
    let clicks = 0;
    target.addEventListener('click', () => clicks++);
    return {
      target,
      swallow,
      clicks: () => clicks,
      click: () => target.dispatchEvent(new Event('click', { cancelable: true })),
      down: () => void target.dispatchEvent(new Event('pointerdown')),
    };
  }

  it('lets clicks through until armed', () => {
    const w = setup();
    w.click();
    assert.equal(w.clicks(), 1);
  });

  it('swallows the next click once armed, and only that one', () => {
    const w = setup();
    w.swallow.arm();
    assert.equal(w.click(), false, 'default prevented');
    assert.equal(w.clicks(), 0);
    w.click();
    assert.equal(w.clicks(), 1);
  });

  it('is reset by the next pointerdown, since a long press may end without a click', () => {
    const w = setup();
    w.swallow.arm();
    w.down();
    w.click();
    assert.equal(w.clicks(), 1);
  });

  it('is reset by a keydown, since keyboard input means the press is over and Enter must not lose its click', () => {
    const w = setup();
    w.swallow.arm();
    w.target.dispatchEvent(new Event('keydown'));
    assert.equal(w.click(), true, 'default not prevented');
    assert.equal(w.clicks(), 1);
  });

  it('can be armed again after it was reset or used', () => {
    const w = setup();
    w.swallow.arm();
    w.down();
    w.swallow.arm();
    w.click();
    assert.equal(w.clicks(), 0);
    w.swallow.arm();
    w.click();
    assert.equal(w.clicks(), 0);
  });

  it('can be disarmed by the caller', () => {
    const w = setup();
    w.swallow.arm();
    w.swallow.disarm();
    w.click();
    assert.equal(w.clicks(), 1);
  });

  it('works end to end with a tracker: onFire arms it, so the release click is swallowed', () => {
    const w = setup();
    const t = fakeTimers();
    const lp = createLongPress(t.timers, () => w.swallow.arm());
    w.down();
    lp.press();
    t.fire();
    lp.release();
    w.click();
    assert.equal(w.clicks(), 0);
    w.down();
    lp.press();
    lp.release();
    w.click();
    assert.equal(w.clicks(), 1);
  });
});

describe('watchLongPress release', () => {
  /**
   * @returns {{ root: EventTarget, elsewhere: EventTarget, t: ReturnType<typeof fakeTimers>, fired: () => number, down: () => void, up: (type?: string) => void }}
   */
  function setup() {
    const root = new EventTarget();
    const elsewhere = new EventTarget();
    const t = fakeTimers();
    let fired = 0;
    watchLongPress(/** @type {HTMLElement} */ (root), undefined, () => fired++, { timers: t.timers, release: elsewhere });
    return {
      root,
      elsewhere,
      t,
      fired: () => fired,
      down: () => void root.dispatchEvent(new Event('pointerdown')),
      up: (type = 'pointerup') => void elsewhere.dispatchEvent(new Event(type)),
    };
  }

  it('fires when the hold time elapses with the pointer still down', () => {
    const w = setup();
    w.down();
    w.t.fire();
    assert.equal(w.fired(), 1);
  });

  it('never fires when the pointer is released outside the watched element before the timer', () => {
    const w = setup();
    w.down();
    w.up();
    assert.equal(w.t.pending(), 0);
  });

  it('never fires when the press is cancelled outside the watched element', () => {
    const w = setup();
    w.down();
    w.up('pointercancel');
    assert.equal(w.t.pending(), 0);
    assert.equal(w.fired(), 0);
  });
});
