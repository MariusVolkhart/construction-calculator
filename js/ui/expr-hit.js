// @ts-check
// Which token boundary a tap on the expression line means. Pure geometry over the rectangles of the
// token spans, so Node can test it; display.js reads the rectangles from the DOM. The caret's place is
// decided here too, from the token texts.

/**
 * One rectangle of a token's text. A token that wraps onto a second line has two.
 * @typedef {{ readonly token: number, readonly left: number, readonly right: number, readonly top: number, readonly bottom: number }} TokenBox
 */

/**
 * Groups boxes into visual lines, top to bottom, each line left to right.
 * @param {readonly TokenBox[]} boxes
 * @returns {TokenBox[][]}
 */
function linesOf(boxes) {
  const centre = (/** @type {TokenBox} */ b) => (b.top + b.bottom) / 2;
  const sorted = [...boxes].sort((a, b) => centre(a) - centre(b) || a.left - b.left);
  /** @type {{ top: number, bottom: number, boxes: TokenBox[] }[]} */
  const lines = [];
  for (const b of sorted) {
    const line = lines.at(-1);
    if (line && centre(b) <= line.bottom) {
      line.boxes.push(b);
      line.top = Math.min(line.top, b.top);
      line.bottom = Math.max(line.bottom, b.bottom);
    } else lines.push({ top: b.top, bottom: b.bottom, boxes: [b] });
  }
  return lines.map((l) => l.boxes.sort((a, b) => a.left - b.left));
}

/**
 * The line whose vertical band holds `y`, or else the vertically nearest one.
 * @param {readonly TokenBox[][]} lines
 * @param {number} y
 * @returns {readonly TokenBox[]}
 */
function lineAt(lines, y) {
  const gap = (/** @type {readonly TokenBox[]} */ line) => {
    const top = Math.min(...line.map((b) => b.top));
    const bottom = Math.max(...line.map((b) => b.bottom));
    return y < top ? top - y : y > bottom ? y - bottom : 0;
  };
  return lines.reduce((best, line) => (gap(line) < gap(best) ? line : best));
}

/**
 * The token boundary (0..token count) a point at (x, y) is nearest to. The line is chosen first, by y;
 * on it, a point left of the first box is the boundary before that token, one right of the last box the
 * boundary after it, and inside a box the left half is the boundary before the token and the right
 * half the boundary after it. Zero-width boxes are ignored. With nothing to hit the answer is 0.
 * @param {readonly TokenBox[]} boxes
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export function hitBoundary(boxes, x, y) {
  const lines = linesOf(boxes.filter((b) => b.right > b.left));
  if (lines.length === 0) return 0;
  const line = lineAt(lines, y);
  const first = line[0];
  const last = line[line.length - 1];
  if (x < first.left) return first.token;
  if (x >= last.right) return last.token + 1;
  const near = line.find((b) => x < b.right) ?? last;
  return x < (near.left + near.right) / 2 ? near.token : near.token + 1;
}

/**
 * The token span the caret is drawn on, and which edge of it. The caret goes after the nearest token
 * before the cursor that shows text, so it stays at the end of what was just typed; at the start of
 * the expression it goes before the first token that shows text. Null when nothing shows text.
 * @param {readonly string[]} texts the text of each token (js/core/tokens.js displayTexts)
 * @param {number} cursor
 * @returns {{ token: number, side: 'before' | 'after' } | null}
 */
export function caretAnchor(texts, cursor) {
  for (let i = Math.min(cursor, texts.length) - 1; i >= 0; i--) {
    if (texts[i]) return { token: i, side: 'after' };
  }
  const next = texts.findIndex((text, i) => i >= cursor && text);
  return next < 0 ? null : { token: next, side: 'before' };
}
