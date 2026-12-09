// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (/** @type {string} */ f) => readFileSync(join(root, f), 'utf8');
const html = read('index.html');
const layout = read('css/layout.css');
const components = read('css/components.css');

/**
 * @param {string} openTag the opening tag text to find, such as `<aside id="panel"`
 * @returns {number} its index in index.html
 */
function at(openTag) {
  const i = html.indexOf(openTag);
  if (i < 0) assert.fail(`index.html has ${openTag}`);
  return i;
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
function jsFiles(dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(root, path)).isDirectory() ? jsFiles(path) : path.endsWith('.js') ? [path] : [];
  });
}

describe('index.html calculator structure', () => {
  const calc = html.slice(at('<main class="calc">'), at('</main>'));

  it('has the pad first and the tape second inside main.calc, so column-reverse puts the tape above', () => {
    assert.ok(calc.indexOf('class="pad"') >= 0, 'pad');
    assert.ok(calc.indexOf('id="tape"') > calc.indexOf('class="pad"'), 'tape after pad');
  });

  it('keeps the display and keypad in the pad, in that order, with no row between them', () => {
    const pad = calc.slice(calc.indexOf('class="pad"'), calc.indexOf('id="tape"'));
    const order = ['class="display"', 'class="keypad"'].map((s) => pad.indexOf(s));
    assert.ok(order.every((i) => i >= 0), 'both are in the pad');
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.match(pad, /<\/section>\s*<div class="keypad"/, 'nothing between the display and the keypad');
  });

  it('has a last-calculation line above the expression, empty at load', () => {
    const display = calc.slice(calc.indexOf('class="display"'), calc.indexOf('class="keypad"'));
    assert.match(display, /<p id="last" class="last"><\/p>/);
    assert.ok(display.indexOf('id="last"') < display.indexOf('id="expr"'));
  });

  it('starts with the history and registers lists in the sidebar panel', () => {
    const panel = html.slice(at('<aside id="panel"'), at('</aside>'));
    assert.ok(panel.includes('class="history"'));
    assert.ok(panel.includes('class="registers"'));
    assert.ok(!calc.includes('class="history"'));
  });

  it('has the RCL key reading "RCL" and disabled at load, named "Recall", with no data-k (it acts on click)', () => {
    const rcl = /<button\b[^>]*\bid="rcl"[^>]*>([\s\S]*?)<\/button>/.exec(html) ?? assert.fail('#rcl exists');
    assert.match(rcl[0], /\bdisabled\b/);
    assert.match(rcl[0], /aria-label="Recall"/);
    assert.ok(!/data-k=/.test(rcl[0]));
    assert.equal(rcl[1].replace(/<\/?span>/g, '').trim(), 'RCL');
  });
});

describe('index.html entry menu and registers', () => {
  it('has the entry menu outside the panel, which is display:none on a narrow layout', () => {
    const panel = html.slice(at('<aside id="panel"'), at('</aside>'));
    assert.ok(!panel.includes('id="entry-menu"'));
    assert.match(html, /<dialog id="entry-menu" class="menu"/);
  });

  it('makes the entry menu a modal dialog, not a popover', () => {
    const tag = /<[a-z]+ id="entry-menu"[^>]*>/.exec(html)?.[0] ?? assert.fail('#entry-menu exists');
    assert.ok(tag.startsWith('<dialog '));
    assert.ok(!/\bpopover\b/.test(tag));
  });

  it('gives the registers section a navigation bar: Clear, the title and a + that stores the result', () => {
    const section = html.slice(at('<section class="registers"'), html.indexOf('</section>', at('<section class="registers"')));
    assert.match(section, /<button type="button" class="danger" data-a="clear">Clear<\/button>/);
    assert.match(section, /<h2>Registers<\/h2>/);
    assert.match(section, /<button type="button" class="plus" data-a="add" aria-label="Store result">\+<\/button>/);
  });

  it('has an alert that confirms clearing registers, with Cancel and a destructive Clear', () => {
    const m = /<dialog id="clear-registers-dialog" class="alert"[^>]*>([\s\S]*?)<\/dialog>/.exec(html) ?? assert.fail('the alert exists');
    assert.match(m[1], /<form method="dialog">/);
    assert.match(m[1], /Clear all registers\?/);
    assert.match(m[1], /<button value="cancel">Cancel<\/button>/);
    assert.match(m[1], /<button value="clear" class="danger">Clear<\/button>/);
  });
});

describe('tape and list CSS', () => {
  it('makes main.calc a column-reverse scroll-snap scroller', () => {
    assert.match(layout, /flex-direction:\s*column-reverse/);
    assert.match(layout, /scroll-snap-type:\s*y mandatory/);
  });

  it('derives the tape height from the keypad height and the pad gap and end padding, nothing else', () => {
    assert.match(layout, /--tape-h:\s*calc\(var\(--keypad-h\) \+ var\(--pad-gap\) \+ var\(--pad-end\)\);/);
    assert.match(layout, /height:\s*var\(--keypad-h\)/);
    assert.match(layout, /height:\s*var\(--tape-h\)/);
  });

  it('leaves the keypad height declaration and the keypad rule unchanged', () => {
    assert.match(layout, /--keypad-h:\s*clamp\(15rem, 58dvh, 34rem\);/);
    assert.match(layout, /\n  \.keypad \{ flex: none; height: var\(--keypad-h\); \}\n/);
  });

  it('puts the keypad in the second column of the landscape grid, spanning the only row', () => {
    const landscape = layout.slice(layout.indexOf('@media (orientation: landscape)'));
    assert.match(landscape, /grid-template-rows:\s*minmax\(0, 1fr\);/);
    assert.match(landscape, /\.display \{ grid-area: 1 \/ 1; \}/);
    assert.match(landscape, /\.keypad \{ grid-area: 1 \/ 2; height: 100%; \}/);
  });

  it('animates the collapse only when motion is allowed', () => {
    assert.match(layout, /@media \(prefers-reduced-motion: no-preference\)\s*{[^}]*scroll-behavior:\s*smooth/);
  });

  it('stops the keypad from panning the tape', () => {
    assert.match(components, /\n  \.keypad\s*{[^}]*touch-action:\s*none/);
  });

  it('keeps list rows at their content height so 40 entries scroll instead of shrinking', () => {
    assert.match(components, /\.list\s*{[^}]*grid-auto-rows:\s*max-content/);
  });
});

describe('display grabber pill', () => {
  const display = components.slice(components.indexOf('  .display {'), components.indexOf('  .keypad {'));
  const pill = /&::before\s*{([^}]*)(?:}|{[^}]*})/.exec(display)?.[0] ?? assert.fail('the display has a ::before pill');

  it('is a pill that is out of flow, so the display and keypad boxes do not move', () => {
    assert.match(display, /\n    position:\s*relative;/);
    assert.match(pill, /position:\s*absolute/);
    assert.match(pill, /border-radius/);
    assert.match(pill, /pointer-events:\s*none/);
  });

  it('is hidden on the wide layout, where the tape is a sidebar', () => {
    assert.match(pill, /@container app \(width >= 694px\)\s*{\s*display:\s*none;/);
  });

  it('leaves the display rule in layout.css unchanged', () => {
    assert.match(layout, /\n  \.display \{ flex: 1 1 6rem; \}\n/);
  });
});

describe('keys and touch targets', () => {
  it('gives the "…" button a 44 by 44 px target', () => {
    const more = /\.more\s*{([^}]*)}/.exec(components)?.[1] ?? assert.fail('.more rule');
    assert.match(more, /min-width:\s*max\(44px,/);
    assert.match(more, /min-height:\s*max\(44px,/);
  });

  it('keeps the disabled RCL key at full opacity with the same background as STO, and dims only its label', () => {
    assert.match(components, /#rcl:disabled\s*{\s*opacity:\s*1;/);
    assert.match(components, /#rcl:disabled\s*{[^]*?span\s*{\s*color:\s*var\(--label-2\)/);
    assert.ok(!/#rcl[^{]*{[^}]*--key:/.test(components), 'RCL sets no key colour of its own');
  });
});

describe('numeric entry fields', () => {
  const tag = (/** @type {RegExp} */ re) => re.exec(html)?.[0] ?? assert.fail(String(re));

  it('mark the Convert value and every triangle box inputmode="decimal"', () => {
    const fields = [
      tag(/<input id="cv-value"[^>]*>/),
      ...[...html.matchAll(/<input type="text" data-field="[a-zA-Z]+"[^>]*>/g)].map((m) => m[0]),
      tag(/<template id="tri-field">[\s\S]*?<input type="text"[^>]*>/),
    ];
    assert.equal(fields.length, 8, 'cv-value, 6 general boxes, the right-mode template');
    for (const f of fields) assert.match(f, /\binputmode="decimal"/, f);
  });

  it('shows the full text keyboard nowhere', () => {
    assert.ok(!html.includes('inputmode="text"'));
  });
});

describe('entry menu anchoring', () => {
  const rule = /\n  dialog\.menu\s*{([^]*?)\n  }\n/.exec(components)?.[1] ?? assert.fail('a dialog.menu rule');

  it('has the "…" button of the row with data-menu-open take the anchor name', () => {
    assert.match(components, /\[data-menu-open\]\s*\.more\s*{\s*anchor-name:\s*--menu-anchor;/);
  });

  it('anchors the dialog to it with a flip fallback, no margin, no auto inset and no UA border', () => {
    assert.match(rule, /position-anchor:\s*--menu-anchor;/);
    assert.match(rule, /position-area:\s*block-end span-inline-start;/);
    assert.match(rule, /position-try-fallbacks:\s*flip-block;/);
    assert.match(rule, /margin:\s*0;/);
    assert.match(rule, /inset:\s*auto;/);
    assert.match(rule, /border:\s*0;/);
    assert.match(rule, /&\[open\]/);
  });

  it('wires long press through onFire and the click swallow, in both the RCL key and the history rows', () => {
    for (const f of ['js/ui/recall.js', 'js/ui/history.js']) {
      const src = read(f);
      assert.match(src, /createClickSwallow\(\)/, f);
      assert.match(src, /swallow\.arm\(\)/, f);
      assert.ok(!src.includes('consumeClick'), `${f} no longer waits for the ending click`);
    }
  });

  it('opens the entry menu as a modal dialog, guarded by open, and clears the row marker on close', () => {
    const src = read('js/ui/history.js');
    assert.match(src, /\bmenu\.open\) return;/);
    assert.match(src, /menu\.showModal\(\)/);
    assert.match(src, /menu\.close\(\)/);
    assert.match(src, /menu\.addEventListener\('close'/);
    assert.ok(!/showPopover|hidePopover/.test(src));
  });
});

describe('timers', () => {
  it('appear in one file only, the shared long-press helper', () => {
    const files = jsFiles('js').filter((f) => /setInterval|requestAnimationFrame|setTimeout/.test(read(f)));
    assert.deepEqual(files, ['js/ui/longpress.js']);
  });
});
