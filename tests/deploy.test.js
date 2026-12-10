// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * Every file under a directory, as paths relative to the repo root with forward slashes.
 * @param {string} dir repo-relative directory
 * @returns {string[]}
 */
function filesUnder(dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(root, path)).isDirectory() ? filesUnder(path) : [path];
  });
}

/** @returns {string[]} the entries of the ASSETS array in sw.js, in source order */
function swAssets() {
  const source = readFileSync(join(root, 'sw.js'), 'utf8');
  const body = /const ASSETS = \[([\s\S]*?)\];/.exec(source);
  if (!body) assert.fail('sw.js must declare `const ASSETS = [...]`');
  return [...body[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

/** Entries as the worker lists them: "./" for the directory URL, "./<path>" for files. */
function expectedAssets() {
  const files = [
    'index.html',
    'manifest.webmanifest',
    ...filesUnder('css'),
    ...filesUnder('js'),
    ...filesUnder('icons'),
  ];
  return ['./', ...files.map((f) => `./${f}`)];
}

describe('service worker precache list', () => {
  it('equals the deploy set on disk, with no missing and no extra entries', () => {
    const listed = swAssets();
    const expected = expectedAssets();
    assert.deepEqual(
      listed.filter((a) => !expected.includes(a)),
      [],
      'entries in sw.js that are not in the deploy set',
    );
    assert.deepEqual(
      expected.filter((a) => !listed.includes(a)),
      [],
      'deploy-set files missing from sw.js',
    );
    assert.equal(new Set(listed).size, listed.length, 'ASSETS has duplicates');
  });

  it('lists the register name box module', () => {
    assert.ok(swAssets().includes('./js/ui/name-register.js'));
  });

  it('lists only paths that exist', () => {
    for (const asset of swAssets()) {
      assert.ok(asset === './' || existsSync(join(root, asset)), `${asset} does not exist`);
    }
  });

  it('has a versioned cache name', () => {
    const source = readFileSync(join(root, 'sw.js'), 'utf8');
    assert.match(source, /const CACHE = 'cc-v\d+';/);
  });

  it('is cc-v8, so clients drop the previous files', () => {
    assert.match(readFileSync(join(root, 'sw.js'), 'utf8'), /const CACHE = 'cc-v8';/);
  });

  it('fetches every precached asset past the HTTP cache, which the host lets hold files for 10 minutes', () => {
    const source = readFileSync(join(root, 'sw.js'), 'utf8');
    assert.match(source, /cache\.addAll\(ASSETS\.map\(\(u\) => new Request\(u, \{ cache: 'reload' \}\)\)\)/);
  });
});

describe('manifest and head', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  const html = readFileSync(join(root, 'index.html'), 'utf8');

  it('is standalone and its icons exist', () => {
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.length >= 3);
    for (const icon of manifest.icons) {
      assert.ok(existsSync(join(root, icon.src)), `${icon.src} does not exist`);
    }
  });

  it('is linked from index.html with an apple-touch-icon', () => {
    assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
    assert.match(html, /<link rel="apple-touch-icon" href="icons\/icon-180\.png">/);
  });
});
