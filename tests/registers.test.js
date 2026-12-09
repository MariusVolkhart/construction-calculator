// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reorderOver } from '../js/ui/registers.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (/** @type {string} */ f) => readFileSync(join(root, f), 'utf8');
const html = read('index.html');
const components = read('css/components.css');
const source = read('js/ui/registers.js');

/**
 * @param {string} open the opening of the element, such as `<section class="registers"`
 * @param {string} close its closing tag
 * @returns {string} the markup from the opening through the closing tag
 */
function block(open, close) {
  const start = html.indexOf(open);
  if (start < 0) assert.fail(`index.html has ${open}`);
  return html.slice(start, html.indexOf(close, start) + close.length);
}

describe('registers navigation bar', () => {
  const section = block('<section class="registers"', '</section>');
  const bar = /<div class="navbar">([\s\S]*?)<\/div>/.exec(section)?.[1] ?? assert.fail('the section has a .navbar');
  const buttons = [...bar.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
  const title = /<h2>([^<]*)<\/h2>/.exec(bar)?.[1];

  it('has Clear on the left, the title in the centre and a + button on the right', () => {
    assert.equal(buttons.length, 2);
    assert.ok(buttons[0].index < bar.indexOf('<h2>') && bar.indexOf('<h2>') < buttons[1].index);
    assert.equal(title, 'Registers');
  });

  it('makes Clear a destructive button that opens the existing confirmation', () => {
    assert.match(buttons[0][1], /data-a="clear"/);
    assert.match(buttons[0][1], /class="danger"/);
    assert.equal(buttons[0][2], 'Clear');
    assert.match(html, /<dialog id="clear-registers-dialog"/);
  });

  it('names the + button "Store result" and has it store the result', () => {
    assert.match(buttons[1][1], /data-a="add"/);
    assert.match(buttons[1][1], /aria-label="Store result"/);
    assert.equal(buttons[1][2], '+');
  });

  it('no longer has the Clear all and Store result bar buttons', () => {
    assert.ok(!section.includes('class="bar"'));
    assert.ok(!section.includes('Clear all<'));
    assert.ok(!/>Store result</.test(section));
  });

  it('has a navbar rule that centres the title between the two buttons', () => {
    assert.match(components, /\.navbar\s*{[^}]*grid-template-columns:\s*1fr auto 1fr/);
  });
});

describe('register row template', () => {
  const row = block('<template id="register-row">', '</template>');
  const buttons = [...row.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ attrs: m[1], text: m[2] }));
  const by = (/** @type {string} */ a) => buttons.find((b) => b.attrs.includes(`data-a="${a}"`)) ?? assert.fail(`row has ${a}`);

  it('is a swipe row: a front with the content and a real Delete button after it', () => {
    assert.match(row, /<li class="swipe reg">/);
    assert.ok(row.indexOf('class="front"') >= 0);
    assert.ok(row.indexOf('data-a="del"') > row.indexOf('class="front"'));
    assert.match(by('del').attrs, /class="del"/);
    assert.equal(by('del').text, 'Delete');
  });

  it('has no x button and no visible arrows', () => {
    assert.ok(!row.includes('✕'));
    assert.ok(!row.includes('▲') && !row.includes('▼'));
  });

  it('keeps Move up and Move down as sr-only buttons', () => {
    for (const [a, name] of [['up', 'Move up'], ['down', 'Move down']]) {
      assert.match(by(a).attrs, /class="sr-only"/);
      assert.equal(by(a).text, name);
    }
  });

  it('keeps the value, the Replace button and the name field', () => {
    assert.match(by('insert').attrs, /class="value"/);
    assert.equal(by('over').text, 'Replace');
    assert.match(row, /<input class="name"/);
  });

  it('styles the lifted row through the data-dragging attribute', () => {
    assert.match(components, /\n  \.reg\s*{\s*&\[data-dragging\]\s*{/);
  });
});

describe('reorderOver', () => {
  it('moves a row down into the slot of the row it is over', () => {
    assert.deepEqual(reorderOver(['a', 'b', 'c'], 'a', 'c'), ['b', 'c', 'a']);
    assert.deepEqual(reorderOver(['a', 'b', 'c'], 'a', 'b'), ['b', 'a', 'c']);
  });

  it('moves a row up into the slot of the row it is over', () => {
    assert.deepEqual(reorderOver(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
    assert.deepEqual(reorderOver(['a', 'b', 'c'], 'c', 'b'), ['a', 'c', 'b']);
  });

  it('returns the same array when the row is over itself or an id is unknown', () => {
    const ids = ['a', 'b'];
    assert.equal(reorderOver(ids, 'a', 'a'), ids);
    assert.equal(reorderOver(ids, 'a', 'x'), ids);
    assert.equal(reorderOver(ids, 'x', 'a'), ids);
  });
});

describe('registers.js drag wiring', () => {
  it('reorders DOM nodes with elementFromPoint and insertBefore and commits through registers/moveTo', () => {
    assert.match(source, /elementFromPoint\(/);
    assert.match(source, /insertBefore\(/);
    assert.match(source, /type: 'registers\/moveTo'/);
  });

  it('suppresses scrolling with a non-passive touchmove listener that calls preventDefault', () => {
    assert.match(source, /addEventListener\(\s*'touchmove'[\s\S]*?preventDefault\(\)[\s\S]*?passive: false/);
  });

  it('starts the drag from a long press and swallows the click that ends it', () => {
    assert.match(source, /watchLongPress\(/);
    assert.match(source, /createClickSwallow\(\)/);
    assert.match(source, /swallow\.arm\(\)/);
  });

  it('ignores a pointermove with no button down, so hovering never reorders rows', () => {
    assert.match(source, /addEventListener\('pointermove', \(e\) => \{\s*if \(e\.buttons === 0 && e\.pointerType !== 'touch'\) \{\s*drop\(\);\s*return;/);
  });

  it('marks the lifted row with data-dragging and uses no inline style', () => {
    assert.match(source, /dataset\.dragging/);
    assert.ok(!/\.style\b|classList|attributeStyleMap/.test(source));
  });
});
