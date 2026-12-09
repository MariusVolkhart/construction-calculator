// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerAction } from '../js/ui/name-register.js';
import { reduce, initialState } from '../js/state/reducer.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (/** @type {string} */ f) => readFileSync(join(root, f), 'utf8');
const html = read('index.html');
const components = read('css/components.css');

/** @type {import('../js/core/types.js').StoredValue} */
const VALUE = { kind: 'quantity', q: { value: 42, dim: 1 }, format: 'ftInFrac' };

describe('registerAction: the typed name becomes a register', () => {
  it('trims the name and passes the id and the value through', () => {
    assert.deepEqual(registerAction(VALUE, 'r1', '  beam  '), { type: 'registers/add', id: 'r1', label: 'beam', value: VALUE });
  });

  it('gives an unnamed register for empty or blank text', () => {
    assert.equal(registerAction(VALUE, 'r1', '').label, '');
    assert.equal(registerAction(VALUE, 'r1', ' \t ').label, '');
  });

  it('keeps inner spaces', () => {
    assert.equal(registerAction(VALUE, 'r1', 'north  wall').label, 'north  wall');
  });

  it('is an action the reducer stores as a register with that label', () => {
    const s = reduce(initialState(), registerAction(VALUE, 'r1', ' header '));
    assert.deepEqual(s.registers, [{ id: 'r1', label: 'header', value: VALUE }]);
  });
});

describe('#name-dialog markup', () => {
  const dialog = /<dialog id="name-dialog" class="alert"[^>]*>([\s\S]*?)<\/dialog>/.exec(html) ?? assert.fail('#name-dialog is an alert dialog');

  it('is a form method=dialog with one text input: maxlength 40, autofocus, done key, no autocomplete', () => {
    assert.match(dialog[1], /<form method="dialog">/);
    const inputs = [...dialog[1].matchAll(/<input\b[^>]*>/g)].map((m) => m[0]);
    assert.equal(inputs.length, 1);
    assert.match(inputs[0], /type="text"/);
    assert.match(inputs[0], /maxlength="40"/);
    assert.match(inputs[0], /\bautofocus\b/);
    assert.match(inputs[0], /enterkeyhint="done"/);
    assert.match(inputs[0], /autocomplete="off"/);
    assert.match(inputs[0], /aria-label="[^"]+"/);
  });

  it('has Cancel as a plain button first and Save as the only submit button, so Enter saves', () => {
    const buttons = [...dialog[1].matchAll(/<button\b[^>]*>[^<]*<\/button>/g)].map((m) => m[0]);
    assert.equal(buttons.length, 2);
    assert.match(buttons[0], /type="button"/);
    assert.match(buttons[0], />Cancel</);
    assert.ok(!/type="button"/.test(buttons[1]));
    assert.match(buttons[1], /value="save"/);
    assert.match(buttons[1], />Save</);
  });

  it('is named by its title', () => {
    const tag = /<dialog id="name-dialog"[^>]*>/.exec(html)?.[0] ?? '';
    const id = /aria-labelledby="([^"]+)"/.exec(tag)?.[1] ?? assert.fail('aria-labelledby');
    assert.match(dialog[1], new RegExp(`id="${id}"`));
  });

  it('is top-aligned so the iOS keyboard does not cover it', () => {
    const rule = /#name-dialog\s*{([^}]*)}/.exec(components)?.[1] ?? assert.fail('a #name-dialog rule');
    assert.match(rule, /margin-block-end:\s*auto/);
    assert.match(rule, /margin-block-start:\s*(?!auto)/);
  });
});

describe('js/ui/name-register.js wiring', () => {
  const src = read('js/ui/name-register.js');

  it('opens from onFire with the finger still down and swallows the ending click', () => {
    assert.match(src, /watchLongPress\(/);
    assert.match(src, /createClickSwallow\(\)/);
    assert.match(src, /swallow\.arm\(\)/);
    assert.ok(!src.includes('consumeClick'));
  });

  it('opens the dialog modally, resetting the return value first', () => {
    assert.match(src, /returnValue = ''/);
    assert.match(src, /showModal\(\)/);
  });

  it('stores only when the dialog closes with "save"', () => {
    assert.match(src, /addEventListener\('close'/);
    assert.match(src, /returnValue !== 'save'\) return;/);
    assert.match(src, /registerAction\(/);
  });

  it('focuses the input in the pointerup or touchend that ends the press', () => {
    assert.match(src, /'pointerup'/);
    assert.match(src, /'touchend'/);
    assert.match(src, /\.focus\(\)/);
  });

  it('closes on Cancel with no storing', () => {
    assert.match(src, /close\('cancel'\)/);
  });
});

describe('who uses the name box', () => {
  it('has the keypad, the triangle and the converter register through it, with no dialog of their own', () => {
    for (const f of ['js/ui/keypad.js', 'js/ui/triangle-view.js', 'js/ui/convert.js']) {
      const src = read(f);
      assert.match(src, /name-register\.js/, f);
      assert.match(src, /nameRegister\.watch\(/, f);
      assert.ok(!src.includes('#name-dialog'), f);
    }
    assert.match(read('js/ui/app.js'), /mountNameRegister\(store\)/);
  });

  it('lets STO act on click like the result, so a long press has not stored a register before the box opens', () => {
    const src = read('js/ui/keypad.js');
    assert.match(src, /const ON_CLICK = new Set\(\['fmt', 'sto'\]\);/);
    assert.match(src, /if \(!key \|\| ON_CLICK\.has\(key\.dataset\.k \?\? ''\)\) return;/);
    assert.match(src, /e\.detail === 0 \|\| ON_CLICK\.has\(hit\(e, '\[data-k\]'\)\?\.dataset\.k \?\? ''\)/);
  });
});
