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
  const displayHtml = /<section class="display"[^>]*>([\s\S]*?)<\/section>/.exec(calc)?.[1] ?? assert.fail('the display section exists');

  it('has the pad alone in main.calc: the pull-down tape is gone', () => {
    assert.ok(calc.indexOf('class="pad"') >= 0, 'pad');
    for (const gone of ['id="tape"', 'class="tape"', 'id="last"', 'class="last"']) assert.ok(!html.includes(gone), gone);
  });

  it('keeps the display and keypad in the pad, in that order, with no row between them', () => {
    const pad = calc.slice(calc.indexOf('class="pad"'));
    const order = ['class="display"', 'class="keypad"'].map((s) => pad.indexOf(s));
    assert.ok(order.every((i) => i >= 0), 'both are in the pad');
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.match(pad, /<\/section>\s*<div class="keypad"/, 'nothing between the display and the keypad');
  });

  it('has exactly one wrapper in the display, holding the ribbon, the expression, the result and the message in that order', () => {
    const wrapper = /^\s*<div class="paper">([\s\S]*)<\/div>\s*$/.exec(displayHtml) ?? assert.fail('the display is one wrapper div');
    const order = ['<ol id="history-list"', 'class="expr-box"', 'class="result"', 'id="msg"'].map((t) => wrapper[1].indexOf(t));
    assert.ok(order.every((i) => i >= 0), 'all four are in the wrapper');
    assert.deepEqual([...order].sort((a, b) => a - b), order);
  });

  it('has an empty ribbon at load', () => {
    assert.match(displayHtml, /<ol id="history-list" class="ribbon"><\/ol>/);
  });

  it('has a sidebar panel that holds only the registers', () => {
    const panel = html.slice(at('<aside id="panel"'), at('</aside>'));
    assert.ok(panel.includes('class="registers"'));
    assert.ok(!panel.includes('class="history"'));
    assert.ok(!panel.includes('name="tab"'), 'no History | Registers switch');
    assert.ok(!html.includes('No calculations yet'));
    assert.ok(!calc.includes('class="registers"'));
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

describe('ribbon and list CSS', () => {
  const calcRule = /\n  \.calc \{([^]*?)\n  \}\n/.exec(layout)?.[1] ?? assert.fail('a .calc rule in layout.css');
  const displayRule = /\n  \.display \{([^]*?)\n  \}\n/.exec(components)?.[1] ?? assert.fail('a .display rule in components.css');

  it('stops main.calc being a scroller: no snap, reverse column, overflow, tape height or smooth scroll', () => {
    for (const gone of ['column-reverse', 'scroll-snap-type', 'overflow-y', '--tape-h', 'scroll-behavior']) {
      assert.ok(!calcRule.includes(gone), `.calc has ${gone}`);
    }
    assert.ok(!/--tape-h|\.tape\b|scroll-snap-align/.test(layout), 'no tape rule or snap target is left in layout.css');
    assert.ok(!layout.includes('scroll-behavior'));
  });

  it('makes the display the one vertical scroller, a column-reverse flex box so the rest position is the bottom', () => {
    assert.match(displayRule, /overflow-y:\s*auto;/);
    assert.match(displayRule, /flex-direction:\s*column-reverse;/);
    assert.ok(!/justify-content/.test(displayRule), 'no justify-content: the single wrapper rests at the bottom by construction');
    assert.match(displayRule, /scrollbar-width:\s*none;/);
    assert.match(displayRule, /overscroll-behavior:\s*contain;/);
  });

  it('keeps the keypad height declaration, the display rule and the keypad rule unchanged', () => {
    assert.match(layout, /\n    --keypad-h: clamp\(15rem, 58dvh, 34rem\);\n/);
    assert.match(layout, /\n  \.display \{ flex: 1 1 6rem; \}\n/);
    assert.match(layout, /\n  \.keypad \{ flex: none; height: var\(--keypad-h\); \}\n/);
  });

  it('puts the keypad in the second column of the landscape grid, spanning the only row', () => {
    const landscape = layout.slice(layout.indexOf('@media (orientation: landscape)'));
    assert.match(landscape, /grid-template-rows:\s*minmax\(0, 1fr\);/);
    assert.match(landscape, /\.display \{ grid-area: 1 \/ 1; \}/);
    assert.match(landscape, /\.keypad \{ grid-area: 1 \/ 2; height: 100%; \}/);
  });

  it('stops the keypad from panning', () => {
    assert.match(components, /\n  \.keypad\s*{[^}]*touch-action:\s*none/);
  });

  it('keeps list rows at their content height so 40 entries scroll instead of shrinking', () => {
    assert.match(components, /\.list\s*{[^}]*grid-auto-rows:\s*max-content/);
  });

  it('has no grabber pill on the display and no History | Registers switch rules', () => {
    assert.ok(!displayRule.includes('::before'));
    assert.ok(!/position:\s*relative/.test(displayRule));
    assert.ok(!/\.panel\s*{[^}]*:has\(input\[value=/.test(components));
    assert.ok(!components.includes('.history'));
  });

  it('keeps the result at its size and alignment, and still hides the result for the error message', () => {
    assert.match(components, /font-size:\s*clamp\(2\.2rem, 10cqw, 3\.4rem\);/);
    assert.match(components, /align-items:\s*flex-end;\s*width:\s*100%;/);
    assert.match(components, /&\[data-state="error"\] \.result,/);
  });
});

describe('ribbon rows', () => {
  const template = /<template id="history-row">([\s\S]*?)<\/template>/.exec(html)?.[1] ?? assert.fail('the history-row template');

  it('are list items holding one button that inserts the result, with the expression and = result', () => {
    assert.match(template.trim(), /^<li><button type="button" data-a="insert"><span class="what"><\/span><b class="res"><\/b><\/button><\/li>$/);
  });

  it('have no timestamp, "…" button, delete button or swipe wrapper', () => {
    for (const gone of ['<time', 'class="more"', 'class="del"', 'swipe', 'data-a="more"', 'data-a="del"']) assert.ok(!template.includes(gone), gone);
  });

  it('are plain text on the display: no card background, and a pressed line is highlighted while its menu is open', () => {
    const rows = /\.ribbon\s*{([^]*?)\n  }\n/.exec(components)?.[1] ?? assert.fail('a .ribbon rule');
    assert.ok(!/background:\s*var\(--bg-2\)/.test(rows));
    assert.match(rows, /\[data-menu-open\]/);
  });

  it('have a line a finger can hit', () => {
    const rows = /\.ribbon\s*{([^]*?)\n  }\n/.exec(components)?.[1] ?? '';
    assert.match(rows, /min-height:\s*max\(/);
  });
});

describe('keys and touch targets', () => {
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

describe('entry menu', () => {
  const rule = /\n  dialog\.menu\s*{([^]*?)\n  }\n/.exec(components)?.[1] ?? assert.fail('a dialog.menu rule');

  it('uses no CSS anchor positioning, which left the menu off-screen on the phone', () => {
    for (const gone of ['anchor-name', 'position-anchor', 'position-area', 'position-try']) assert.ok(!components.includes(gone), gone);
  });

  it('is centred by the modal dialog rule and .menu margin: auto, with no margin or inset override', () => {
    assert.match(components, /\n  \.menu \{\n    margin: auto;/);
    assert.ok(!/margin:\s*0;/.test(rule));
    assert.ok(!/inset:/.test(rule));
    assert.match(rule, /border:\s*0;/);
    assert.match(rule, /&\[open\]/);
  });

  it('is as tall as its buttons: iOS Safari stretched the modal to the viewport and spread the rows across it', () => {
    const menu = /\n  \.menu \{([^]*?)\n  }\n/.exec(components)?.[1] ?? assert.fail('a .menu rule');
    assert.match(menu, /\n    height: fit-content;/);
    assert.match(menu, /\n    align-content: start;/);
  });

  it('dims the page behind it: the backdrop is the scrim, not transparent', () => {
    assert.match(rule, /&::backdrop\s*{\s*background:\s*var\(--scrim\);\s*}/);
    assert.ok(!/transparent/.test(/&::backdrop\s*{[^}]*}/.exec(rule)?.[0] ?? 'transparent'));
  });

  it('wires long press through onFire and the click swallow, in the RCL key, the history lines and the name box', () => {
    for (const f of ['js/ui/recall.js', 'js/ui/history.js', 'js/ui/name-register.js']) {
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

  it('opens from a long press on a line and from the context menu, and a tap still inserts', () => {
    const src = read('js/ui/history.js');
    assert.match(src, /watchLongPress\(list, '\[data-a="insert"\]'/);
    assert.match(src, /addEventListener\('contextmenu'/);
    assert.match(src, /type: 'calc\/insertHistory'/);
  });

  it('is not the place for Clear history, which lives in Settings', () => {
    assert.ok(!/data-a="clear"/.test(/<dialog id="entry-menu"[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? ''));
    assert.ok(!read('js/ui/history.js').includes('history/clear'));
  });
});

describe('timers', () => {
  it('appear in one file only, the shared long-press helper', () => {
    const files = jsFiles('js').filter((f) => /setInterval|requestAnimationFrame|setTimeout/.test(read(f)));
    assert.deepEqual(files, ['js/ui/longpress.js']);
  });
});
