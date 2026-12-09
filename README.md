# Construction Calculator

An offline construction calculator for iPhone and iPad: feet-inch-fraction arithmetic, unit conversion, a triangle solver, history and registers. Plain JavaScript as native ES modules, no build step, no runtime dependencies. The files in this repository are the files you deploy.

## Run locally

From the repository root:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/. The service worker works on `localhost` without HTTPS.

## Development checks

Development only; nothing here runs at deploy time.

```
node --test
npx -p typescript tsc --noEmit -p jsconfig.json
```

`tests/deploy.test.js` fails if the precache list in `sw.js` does not match the files on disk.

## Deploy to a static HTTPS host

1. Copy the deploy set to the host: `index.html`, `manifest.webmanifest`, `sw.js`, and the `css/`, `js/` and `icons/` directories. `tests/`, `types/`, `jsconfig.json`, `package.json` and the markdown files are not needed.
2. Serve it over HTTPS. Service workers do not register on plain HTTP (except on `localhost`).
3. Bump the cache name in `sw.js` (`const CACHE = 'cc-v1'`, then `cc-v2`, and so on) on every deploy. The worker serves cache-first, so a deploy that keeps the same name is never picked up. On activation the new worker deletes every other `cc-` cache.
4. If you add, remove or rename a file in the deploy set, update the `ASSETS` list in `sw.js`; `node --test` tells you when it is out of sync.

## Install on iPhone or iPad

1. Open the site in Safari while online.
2. Tap Share, then Add to Home Screen.
3. Launch the app once from the Home Screen icon while still online so the service worker finishes caching every file. After that it starts without a network connection.

## Known limitations

- Not tested on a real iOS or iPadOS device. Layout was checked only in desktop browsers. VoiceOver, the `:active` pressed state of the keys, long-press on history rows, and the share-sheet/file export of settings and history are untested on iOS.
- A trailing `"` or `in` after a fraction that follows an inch mark is rejected: `7" 3/8"` gives "Unexpected '"'". Write `7 3/8"`, `7" 3/8` or `7 in 3/8` instead. A fraction typed with spaces around the bar (`7 in 3 / 8`) is read as division and also fails.
- Triangle length fields reject bare numbers (`5`): they need a unit mark, as in `5'` or `5"` ("Enter a length; add ' for feet or \" for inches"). Angle fields accept a bare number as decimal degrees.
- The labels in the triangle drawing are SVG text with a fixed `font-size: 11px` scaled with the drawing, so they do not follow Dynamic Type. The rest of the interface does.
- History has no size cap. If `localStorage` is full or blocked, the failed write is caught and dropped without any message, and later changes to that data are not saved either until space frees up.
- Conversions in non-length categories (pressure, force, temperature, and so on) work on plain numbers. When sent to the calculator the result is dimensionless; only length, area and volume are tracked dimensionally.
- Size: the files in the deploy set other than `icons/` total 169,549 bytes, 44,980 bytes when gzipped together (`gzip -9`). There is no size limit enforced.
