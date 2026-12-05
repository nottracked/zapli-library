// The rules of the field, on a board { rows, shift, top } (game/hex.mjs): which bubbles match, which sparks burst and
// which bubbles fall once nothing holds them to the ceiling. The game, the checks and the bot in dev/ share them.
//
// Kinds in the field: a colour 0 to 5, a pebble (never matches; it falls when cut loose) or a spark (it bursts when a
// bubble next to it pops, and takes every neighbour with it). Kinds that are only ever shot: a prism (takes the colour
// of the bubble it touches) and a ripple (pops everything within two steps of where it lands).

import { COLS, key, neighbours, within } from "./hex.mjs";

export const COLOURS = 6;
export const PEBBLE = 10;
export const SPARK = 11;
export const PRISM = 20;
export const RIPPLE = 21;

/** The smallest group of one colour that pops. */
export const MATCH = 3;

export const isColour = (k) => Number.isInteger(k) && k >= 0 && k < COLOURS;
export const isFieldKind = (k) => isColour(k) || k === PEBBLE || k === SPARK;
export const isShotKind = (k) => isColour(k) || k === PRISM || k === RIPPLE;

export function at(board, r, c) {
  const row = board.rows[r];
  const k = row ? row[c] : null;
  return k === undefined ? null : k;
}

export function put(board, r, c, kind) {
  while (board.rows.length <= r) board.rows.push(new Array(COLS).fill(null));
  board.rows[r][c] = kind;
}

export function cloneBoard(board) {
  return { rows: board.rows.map((row) => row.slice()), shift: board.shift, top: board.top };
}

/** Every filled cell: [[r, c, kind], …]. */
export function cells(board) {
  const out = [];
  board.rows.forEach((row, r) => {
    row.forEach((k, c) => {
      if (k !== null && k !== undefined) out.push([r, c, k]);
    });
  });
  return out;
}

export function countCells(board) {
  let n = 0;
  for (const row of board.rows) for (const k of row) if (k !== null && k !== undefined) n++;
  return n;
}

/** The colours still in the field, in order. */
export function presentColours(board) {
  const seen = new Set();
  for (const row of board.rows) for (const k of row) if (isColour(k)) seen.add(k);
  return Array.from(seen).sort((a, b) => a - b);
}

/** The lowest row that holds a bubble, or -1 for an empty field. */
export function lowestRow(board) {
  for (let r = board.rows.length - 1; r >= 0; r--) {
    if (board.rows[r].some((k) => k !== null && k !== undefined)) return r;
  }
  return -1;
}

/** Drops empty rows at the bottom. */
export function trim(board) {
  while (board.rows.length && board.rows[board.rows.length - 1].every((k) => k === null || k === undefined)) {
    board.rows.pop();
  }
}

/** The group of one colour that holds a cell, each with its distance from it: [{r, c, d}, …]. */
export function group(board, r, c, colour) {
  const seen = new Set([key(r, c)]);
  const out = [{ r, c, d: 0 }];
  for (let i = 0; i < out.length; i++) {
    const p = out[i];
    for (const [nr, nc] of neighbours(board.shift, p.r, p.c)) {
      const k = key(nr, nc);
      if (seen.has(k) || at(board, nr, nc) !== colour) continue;
      seen.add(k);
      out.push({ r: nr, c: nc, d: p.d + 1 });
    }
  }
  return out;
}

/** The bubbles nothing holds to the ceiling: [[r, c], …]. */
export function floating(board) {
  const seen = new Set();
  const todo = [];
  const top = board.rows[0] || [];
  top.forEach((k, c) => {
    if (k !== null && k !== undefined) {
      seen.add(key(0, c));
      todo.push([0, c]);
    }
  });
  for (let i = 0; i < todo.length; i++) {
    const [r, c] = todo[i];
    for (const [nr, nc] of neighbours(board.shift, r, c)) {
      const k = key(nr, nc);
      if (seen.has(k) || at(board, nr, nc) === null) continue;
      seen.add(k);
      todo.push([nr, nc]);
    }
  }
  return cells(board)
    .filter(([r, c]) => !seen.has(key(r, c)))
    .map(([r, c]) => [r, c]);
}

/**
 * The colour a prism takes when it settles at (r, c): the colour of the bubble it hit; else (it hit the ceiling, a
 * pebble or a spark) the most common colour around it; else the first colour still in the field.
 */
export function prismColour(board, r, c, hit) {
  const hitKind = hit ? at(board, hit[0], hit[1]) : null;
  if (isColour(hitKind)) return hitKind;
  const counts = new Map();
  for (const [nr, nc] of neighbours(board.shift, r, c)) {
    const k = at(board, nr, nc);
    if (isColour(k)) counts.set(k, (counts.get(k) || 0) + 1);
  }
  let best = null;
  for (const [k, n] of counts)
    if (best === null || n > counts.get(best) || (n === counts.get(best) && k < best)) best = k;
  if (best !== null) return best;
  const present = presentColours(board);
  return present.length ? present[0] : 0;
}

/**
 * Settles a shot of `kind` in the empty cell (r, c), next to `hit` (or under the ceiling for null), and changes the
 * board: a colour (or a prism, with the colour it takes) joins the field and pops with its group when the group has
 * MATCH or more; a ripple pops everything within two steps and leaves nothing behind. Sparks next to anything that
 * pops burst and pop all their neighbours, and so on. Then whatever nothing holds falls.
 *
 * Returns { colour, popped: [{r, c, kind, d}], bursts: [{r, c, d}], fell: [{r, c, kind}] }, where d is how many steps
 * from the shot a bubble is (the page pops near ones first).
 */
export function settle(board, r, c, kind, hit) {
  const popped = new Map();
  let colour = null;
  if (kind === RIPPLE) {
    for (const [nr, nc, d] of within(board.shift, r, c, 2)) {
      const k = at(board, nr, nc);
      if (k !== null) popped.set(key(nr, nc), { r: nr, c: nc, kind: k, d });
    }
  } else {
    colour = kind === PRISM ? prismColour(board, r, c, hit) : kind;
    put(board, r, c, colour);
    const g = group(board, r, c, colour);
    if (g.length >= MATCH) for (const p of g) popped.set(key(p.r, p.c), { r: p.r, c: p.c, kind: colour, d: p.d });
  }
  // Sparks: one next to anything that pops bursts; a bursting spark pops all its neighbours.
  const bursts = [];
  const todo = Array.from(popped.values());
  for (let i = 0; i < todo.length; i++) {
    const p = todo[i];
    const spark = p.kind === SPARK;
    if (spark) bursts.push({ r: p.r, c: p.c, d: p.d });
    for (const [nr, nc] of neighbours(board.shift, p.r, p.c)) {
      const k = at(board, nr, nc);
      const nk = key(nr, nc);
      if (k === null || popped.has(nk)) continue;
      if (k === SPARK || spark) {
        const e = { r: nr, c: nc, kind: k, d: p.d + 1 };
        popped.set(nk, e);
        todo.push(e);
      }
    }
  }
  for (const p of popped.values()) board.rows[p.r][p.c] = null;
  const fell = floating(board).map(([fr, fc]) => {
    const k = board.rows[fr][fc];
    board.rows[fr][fc] = null;
    return { r: fr, c: fc, kind: k };
  });
  trim(board);
  return { colour, popped: Array.from(popped.values()), bursts, fell };
}
