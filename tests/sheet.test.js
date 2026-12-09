// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');

const SHEETS = [
  { id: 'sheet', content: null },
  { id: 'convert-dialog', content: 'pane convert' },
  { id: 'triangle-dialog', content: 'pane triangle' },
  { id: 'settings-dialog', content: 'pane settings' },
];

/**
 * @param {string} id
 * @returns {string} the markup between the opening and closing tag of the dialog
 */
function dialogInner(id) {
  const m = html.match(new RegExp(`<dialog id="${id}" class="sheet"[^>]*>([\\s\\S]*?)</dialog>`));
  if (!m) assert.fail(`dialog #${id} with class "sheet" exists`);
  return m[1];
}

/**
 * @param {string} inner
 * @returns {string | undefined} the markup inside the single top-level wrapper div, if the dialog is exactly that div
 */
function wrapperContents(inner) {
  const trimmed = inner.trim();
  const open = trimmed.match(/^<div class="surface">/);
  if (!open || !trimmed.endsWith('</div>')) return undefined;
  const body = trimmed.slice(open[0].length, -'</div>'.length);
  let depth = 0;
  for (const tag of body.matchAll(/<div\b|<\/div>/g)) {
    depth += tag[0] === '</div>' ? -1 : 1;
    if (depth < 0) return undefined;
  }
  return depth === 0 ? body : undefined;
}

describe('index.html sheets', () => {
  it('has the four sheets and no others', () => {
    const ids = [...html.matchAll(/<dialog id="([^"]+)" class="sheet"/g)].map((m) => m[1]);
    assert.deepEqual(ids, SHEETS.map((s) => s.id));
  });

  for (const { id, content } of SHEETS) {
    describe(`#${id}`, () => {
      it('is exactly one surface wrapper', () => {
        assert.notEqual(wrapperContents(dialogInner(id)), undefined);
      });

      it('has the grabber inside the wrapper, before the content', () => {
        const body = wrapperContents(dialogInner(id)) ?? '';
        assert.equal([...body.matchAll(/class="grabber"/g)].length, 1);
        assert.match(body.trim(), /^<form method="dialog"><button class="grabber" aria-label="[^"]+"><\/button><\/form>/);
      });

      if (content) {
        it('has the content inside the wrapper', () => {
          const body = wrapperContents(dialogInner(id)) ?? '';
          assert.ok(body.includes(`<div class="${content}">`));
        });
      }
    });
  }
});
