// A search that plays a fixed run of hands (the daily challenge's) as well as it can: a beam search that places one
// piece at a time, keeps the best `width` boards after each placement, and must place every piece of a hand before the
// next hand comes. A board is valued by what the caller cares for (stars cleared, lines, old blocks cleared) and by how
// open it stays. It works on row masks, so it tries thousands of placements in a few milliseconds.

import { SHAPES } from "./pieces.mjs";
import { dropRows, clearLines, maskCount, openness, placesFor } from "./board.mjs";

/**
 * Plays `hands` (arrays of { s, o }) from a start { n, rows, marks, old } (row masks: blocks, starred blocks, blocks
 * that were there at the start). `value(state)` scores a state; `done(state)` stops the search when a state meets the
 * goal. Returns the best state found: { rows, marks, old, lines, placed, moves: [{ hand, slot, r, c }], log }.
 * `log` lists, for each placement, the lines and how many stars and old blocks were left after it.
 */
export function playHands(start, hands, { width = 16, value, done } = {}) {
  const n = start.n;
  const first = {
    rows: start.rows.slice(),
    marks: start.marks.slice(),
    old: start.old.slice(),
    lines: 0,
    placed: 0,
    hand: 0,
    left: hands.length ? [0, 1, 2].filter((i) => hands[0][i]) : [],
    moves: [],
    log: [],
  };
  let beam = [first];
  let best = first;
  let bestValue = value(first);
  const score = (s) => value(s) + openness(s.rows, n);
  while (beam.length) {
    const next = [];
    const seen = new Set();
    for (const s of beam) {
      if (done && done(s)) return s;
      if (s.hand >= hands.length) continue;
      const tried = new Set();
      for (const slot of s.left) {
        const p = hands[s.hand][slot];
        if (tried.has(`${p.s}:${p.o}`)) continue;
        tried.add(`${p.s}:${p.o}`);
        const info = SHAPES[p.s].turns[p.o];
        for (const [r, c] of placesFor(s.rows, n, info)) {
          const after = dropRows(s.rows, n, info, r, c);
          const marks = after.lines ? clearLines(s.marks, after.fullRows, after.fullCols) : s.marks;
          const old = after.lines ? clearLines(s.old, after.fullRows, after.fullCols) : s.old;
          let left = s.left.filter((x) => x !== slot);
          let hand = s.hand;
          if (!left.length) {
            hand++;
            left = hand < hands.length ? [0, 1, 2].filter((i) => hands[hand][i]) : [];
          }
          const key = `${after.rows.join(",")}/${marks.join(",")}/${old.join(",")}/${hand}/${left.join("")}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const lines = s.lines + after.lines;
          const child = {
            rows: after.rows,
            marks,
            old,
            lines,
            placed: s.placed + 1,
            hand,
            left,
            moves: s.moves.concat([{ hand: s.hand, slot, r, c }]),
            log: s.log.concat([{ lines, marks: maskCount(marks), old: maskCount(old) }]),
          };
          child.v = score(child);
          next.push(child);
        }
      }
    }
    next.sort((a, b) => b.v - a.v);
    beam = next.slice(0, width);
    for (const s of beam) {
      if (done && done(s)) return s;
      const v = value(s);
      if (v > bestValue || (v === bestValue && s.placed > best.placed)) {
        best = s;
        bestValue = v;
      }
    }
  }
  return best;
}
