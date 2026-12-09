// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');
const read = (/** @type {string} */ f) => readFileSync(join(root, f), 'utf8');

const TABS = [
  { value: 'calc', name: 'Calculator' },
  { value: 'convert', name: 'Convert' },
  { value: 'triangle', name: 'Triangle' },
  { value: 'settings', name: 'Settings' },
];

const bar = /<nav class="tabbar"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[0] ?? assert.fail('index.html has <nav class="tabbar">');
const radios = [...bar.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]);

describe('index.html tab bar', () => {
  it('has four radios named "view", in order: Calculator, Convert, Triangle, Settings', () => {
    assert.equal(radios.length, 4);
    assert.deepEqual(
      radios.map((r) => /\bvalue="([^"]+)"/.exec(r)?.[1]),
      TABS.map((t) => t.value),
    );
    for (const r of radios) assert.match(r, /\btype="radio"/);
    for (const r of radios) assert.match(r, /\bname="view"/);
  });

  it('gives each radio an accessible name', () => {
    assert.deepEqual(
      radios.map((r) => /\baria-label="([^"]+)"/.exec(r)?.[1]),
      TABS.map((t) => t.name),
    );
  });

  it('starts with Calculator selected, and only that one', () => {
    assert.deepEqual(
      radios.map((r) => /\bchecked\b/.test(r)),
      [true, false, false, false],
    );
  });

  it('is icons only: each label holds one inline svg and no text', () => {
    const labels = [...bar.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)].map((m) => m[1]);
    assert.equal(labels.length, 4);
    for (const inner of labels) {
      assert.equal([...inner.matchAll(/<svg\b/g)].length, 1);
      assert.match(inner, /<svg\b[^>]*aria-hidden="true"/);
      assert.equal(inner.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<input\b[^>]*>/g, '').trim(), '');
    }
  });

  it('replaces the top toolbar and the History button', () => {
    for (const gone of ['class="toolbar"', 'id="sheet-btn"', 'data-dialog=']) assert.ok(!html.includes(gone), gone);
  });
});

describe('index.html views', () => {
  for (const [id, pane, label] of [
    ['view-convert', 'pane convert', 'Convert units'],
    ['view-triangle', 'pane triangle', 'Triangle solver'],
    ['view-settings', 'pane settings', 'Settings'],
  ]) {
    it(`#${id} is a labelled section holding ${pane}, not a dialog`, () => {
      const m = new RegExp(`<section id="${id}" class="view"([^>]*)>`).exec(html) ?? assert.fail(`#${id} exists`);
      assert.match(m[1], new RegExp(`aria-label="${label}"`));
      assert.ok(html.slice(m.index).includes(`<div class="${pane}">`));
    });
  }

  it('Convert, Triangle and Settings are not dialogs any more', () => {
    for (const id of ['convert-dialog', 'triangle-dialog', 'settings-dialog']) assert.ok(!html.includes(`id="${id}"`), id);
  });

  it('Settings has no fraction-key section: only precision, format, angle, data controls and the calculator link', () => {
    const m = /<section id="view-settings"[\s\S]*?<\/section>/.exec(html) ?? assert.fail('#view-settings exists');
    assert.deepEqual([...m[0].matchAll(/<legend>([^<]*)<\/legend>/g)].map((x) => x[1]), ['Data', 'Calculator link']);
    const ids = [...m[0].matchAll(/\bid="(st-[^"]*)"/g)].map((x) => x[1]);
    assert.deepEqual(ids, ['st-precision', 'st-format', 'st-angle', 'st-export', 'st-import', 'st-clear-history', 'st-file', 'st-msg']);
  });

  it('CSS shows a view by the checked tab and hides the calculator behind the others', () => {
    const css = read('css/layout.css') + read('css/components.css');
    for (const v of ['convert', 'triangle', 'settings']) assert.match(css, new RegExp(`input\\[name="view"\\]\\[value="${v}"\\]:checked`));
    assert.match(css, /env\(safe-area-inset-bottom\)/);
  });
});
