// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (/** @type {string} */ f) => readFileSync(join(root, f), 'utf8');
const html = read('index.html');
const settingsView = /<section id="view-settings"[\s\S]*?<\/section>/.exec(html)?.[0] ?? assert.fail('#view-settings exists');

const URL_TEXT = 'https://mariusvolkhart.github.io/construction-calculator/';

describe('Settings QR code', () => {
  const svg = /<svg\b[^>]*\bclass="qr"[^>]*>[\s\S]*?<\/svg>/.exec(settingsView)?.[0] ?? assert.fail('an inline svg.qr in Settings');
  const open = /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
  const viewBox = /viewBox="0 0 (\d+) (\d+)"/.exec(open) ?? assert.fail('a viewBox starting at 0 0');

  it('is an inline image with an accessible name that holds the URL', () => {
    assert.match(open, /role="img"/);
    assert.match(open, new RegExp(`aria-label="[^"]*${URL_TEXT}[^"]*"`));
  });

  it('has a square viewBox: modules plus a 4-module quiet zone on each side', () => {
    assert.equal(viewBox[1], viewBox[2]);
    const side = Number(viewBox[1]);
    const modules = side - 8;
    assert.ok([21, 25, 29, 33, 37, 41, 45, 49, 53].includes(modules), `${modules} is a QR version size (21 + 4n)`);
  });

  it('draws dark modules (#000) on a light (#fff) rect in both colour schemes, never theme tokens', () => {
    assert.match(svg, /<rect\b[^>]*width="\d+"[^>]*height="\d+"[^>]*fill="#fff"|<rect\b[^>]*fill="#fff"/);
    assert.match(svg, /<path\b[^>]*fill="#000"/);
    assert.ok(!/var\(--|currentColor/.test(svg));
  });

  it('keeps every dark module inside the viewBox with the quiet zone clear', () => {
    const side = Number(viewBox[1]);
    const d = /<path\b[^>]*\bd="([^"]+)"/.exec(svg)?.[1] ?? assert.fail('path data');
    let minX = Infinity;
    let minY = Infinity;
    let maxX = 0;
    let maxY = 0;
    for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      const [x, y, run] = [Number(m[1]), Number(m[2]), Number(m[3])];
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + run);
      maxY = Math.max(maxY, y + 1);
    }
    assert.ok(minX >= 4 && minY >= 4, `modules start at ${minX},${minY}`);
    assert.ok(maxX <= side - 4 && maxY <= side - 4, `modules end at ${maxX},${maxY} of ${side}`);
    assert.equal(maxX, side - 4, 'the symbol reaches the right edge');
    assert.equal(maxY, side - 4, 'the symbol reaches the bottom edge');
  });

  it('is a square of at most 14rem, centred, so the quiet zone is not stretched by the pane', () => {
    const rule = /\.qr\s*{([^}]*)}/.exec(read('css/components.css'))?.[1] ?? assert.fail('a .qr rule');
    assert.match(rule, /width:\s*min\(100%, 14rem\);/);
    assert.match(rule, /aspect-ratio:\s*1;/);
    assert.match(rule, /justify-self:\s*center;/);
  });

  it('shows the URL as text beside the code', () => {
    assert.match(settingsView, new RegExp(`<p class="hint">${URL_TEXT}</p>`));
  });

  it('has no runtime encoder, no new asset and no network use', () => {
    assert.ok(!/qrcode|https:\/\/api\.|chart\.googleapis/i.test(read('js/ui/settings.js')));
    assert.ok(!/<img\b/.test(settingsView));
  });
});

describe('Settings install guidance', () => {
  it('adds no install banner, prompt or instructions: iOS Safari has none to offer', () => {
    for (const f of ['index.html', 'js/ui/app.js', 'js/ui/settings.js']) {
      assert.ok(!/beforeinstallprompt|apple-itunes-app|Add to Home Screen/i.test(read(f)), f);
    }
  });
});

describe('Settings Clear history', () => {
  const src = read('js/ui/settings.js');

  it('is a button in the Data fieldset', () => {
    const data = /<fieldset class="data">[\s\S]*?<\/fieldset>/.exec(settingsView)?.[0] ?? '';
    assert.match(data, /<button type="button" id="st-clear-history" class="action danger">Clear history<\/button>/);
  });

  it('opens the existing confirmation and clears the history only on its Clear', () => {
    assert.match(src, /#st-clear-history/);
    assert.match(src, /#clear-dialog/);
    assert.match(src, /clearDialog\.returnValue = '';/);
    assert.match(src, /clearDialog\.showModal\(\)/);
    assert.match(src, /clearDialog\.returnValue === 'clear'/);
    assert.match(src, /type: 'history\/clear'/);
  });

  it('left the sidebar and the history module', () => {
    assert.ok(!read('js/ui/history.js').includes('clear-dialog'));
    assert.match(html, /<dialog id="clear-dialog" class="alert"/);
  });
});
