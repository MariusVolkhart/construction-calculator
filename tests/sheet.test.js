// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');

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

describe('index.html dialogs', () => {
  it('has one sheet, the registers list, now that Convert, Triangle and Settings are views', () => {
    const ids = [...html.matchAll(/<dialog id="([^"]+)" class="sheet"/g)].map((m) => m[1]);
    assert.deepEqual(ids, ['sheet']);
  });

  it('has the four alert dialogs: import, clear history, clear registers and the register name box', () => {
    const ids = [...html.matchAll(/<dialog id="([^"]+)" class="alert"/g)].map((m) => m[1]);
    assert.deepEqual(ids, ['import-dialog', 'clear-dialog', 'clear-registers-dialog', 'name-dialog']);
  });

  it('has the entry menu as a sixth dialog and no other', () => {
    const ids = [...html.matchAll(/<dialog id="([^"]+)" class="menu"/g)].map((m) => m[1]);
    assert.deepEqual(ids, ['entry-menu']);
    assert.equal([...html.matchAll(/<dialog\b/g)].length, 6);
  });

  describe('#sheet', () => {
    it('is exactly one surface wrapper', () => {
      assert.notEqual(wrapperContents(dialogInner('sheet')), undefined);
    });

    it('has the grabber inside the wrapper, before the content', () => {
      const body = wrapperContents(dialogInner('sheet')) ?? '';
      assert.equal([...body.matchAll(/class="grabber"/g)].length, 1);
      assert.match(body.trim(), /^<form method="dialog"><button class="grabber" aria-label="[^"]+"><\/button><\/form>/);
    });
  });
});
