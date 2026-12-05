// The daily challenge of a date: a set board, a fixed run of hands and a target, the same for everyone. Made from the
// date alone, on the phone, in a few hundred milliseconds at most:
//
//  1. Old blocks, in mirror pairs, so the board looks laid out by hand, with no full line.
//  2. Four hands (on 8 × 8) or five (on 10 × 10) of three pieces, as they are (no turning in a challenge).
//  3. A search (solver.mjs) plays the hands, clearing as many old blocks as it can.
//  4. The target comes from what the search did: either stars on old blocks that its play cleared, or a number of
//     lines a little below what it cleared. So every challenge is solvable by construction: the search's own moves
//     reach the target, and dev/check-daily.mjs replays them through the game's rules for every day of a year and
//     also has a second search find a way on its own.
//
// "par" is how many pieces the search needed; reaching the target within par gives three stars, within par + 3 two.

import { rngFor, pick, shuffled } from "../core/rng.mjs";
import { DRAW, DRAW_TOTAL, pieceInfo } from "./pieces.mjs";
import { emptyBoard, placeOn, rowsOf, maskCount } from "./board.mjs";
import { playHands } from "./solver.mjs";

export const KINDS = ["stars", "lines"];

function drawWith(rng) {
  let x = rng() * DRAW_TOTAL;
  for (const d of DRAW) {
    x -= d.w;
    if (x < 0) return { s: d.s, o: d.o };
  }
  return { s: DRAW[0].s, o: DRAW[0].o };
}

/** Old blocks in mirror pairs (left and right), with no full row or column. */
function oldBlocks(rng, n) {
  const board = emptyBoard(n);
  const goal = Math.round(n * n * (0.3 + rng() * 0.1));
  let filled = 0;
  for (let tries = 0; filled < goal && tries < 500; tries++) {
    const p = drawWith(rng);
    const info = pieceInfo(p);
    if (info.size > 5) continue;
    const r = pick(rng, n - info.h + 1);
    const c = pick(rng, n - info.w + 1);
    const cells = new Set();
    for (const [dr, dc] of info.cells) {
      cells.add((r + dr) * n + c + dc);
      cells.add((r + dr) * n + (n - 1 - (c + dc)));
    }
    if (Array.from(cells).some((i) => board.cells[i])) continue;
    const before = board.cells.slice();
    for (const i of cells) board.cells[i] = info.colour + 1;
    let full = false;
    for (let y = 0; y < n && !full; y++) full = board.cells.slice(y * n, y * n + n).every(Boolean);
    for (let x = 0; x < n && !full; x++) {
      let all = true;
      for (let y = 0; y < n && all; y++) all = Boolean(board.cells[y * n + x]);
      full = all;
    }
    if (full) board.cells = before;
    else filled += cells.size;
  }
  return board;
}

/** Replays moves on a copy of the board and tells, for each old block, at which placement (0, 1, …) it cleared. */
function clearTimes(board, hands, moves) {
  const b = { n: board.n, cells: board.cells.slice(), marks: board.marks.slice() };
  const when = new Map();
  moves.forEach((m, k) => {
    const p = hands[m.hand][m.slot];
    const info = pieceInfo(p);
    const res = placeOn(b, info, m.r, m.c, info.colour);
    for (const x of res.cleared) if (board.cells[x.i] && !when.has(x.i)) when.set(x.i, k);
  });
  return when;
}

/** Picks `count` cells, keeping them apart where it can (no two side by side). */
function spread(rng, n, cells, count) {
  const out = [];
  const near = (a, b) => Math.abs(Math.floor(a / n) - Math.floor(b / n)) + Math.abs((a % n) - (b % n)) <= 1;
  const order = shuffled(cells, rng);
  for (const i of order) if (out.length < count && !out.some((j) => near(i, j))) out.push(i);
  for (const i of order) if (out.length < count && !out.includes(i)) out.push(i);
  return out;
}

function attempt(day, k) {
  const rng = rngFor(`block-fit/daily/${day}/${k}`);
  const n = rng() < 0.5 ? 8 : 10;
  const handCount = n === 8 ? 4 : 5;
  const board = oldBlocks(rng, n);
  const hands = [];
  for (let h = 0; h < handCount; h++) hands.push([drawWith(rng), drawWith(rng), drawWith(rng)]);
  const rows = rowsOf(board);
  const oldCount = maskCount(rows);
  const start = { n, rows, marks: new Array(n).fill(0), old: rows.slice() };
  const run = playHands(start, hands, {
    width: 12,
    value: (s) => (oldCount - maskCount(s.old)) * 30 + s.lines * 12,
  });
  const limit = handCount * 3;
  const kind = rng() < 0.32 ? "lines" : "stars";
  if (kind === "lines") {
    if (run.lines < 4) return null;
    const goal = Math.max(3, Math.round(run.lines * 0.7));
    const par = run.log.findIndex((e) => e.lines >= goal) + 1;
    return findable({
      day,
      n,
      cells: board.cells,
      marks: board.marks,
      hands,
      target: { kind, n: goal },
      par,
      limit,
      solution: run.moves.slice(0, par),
    });
  }
  // Stars on old blocks that the search cleared, preferring the ones it cleared early, which leaves room to spare.
  const when = clearTimes(board, hands, run.moves);
  const count = (n === 8 ? 4 : 5) + pick(rng, 3);
  const cleared = Array.from(when.keys());
  const early = cleared.filter((i) => when.get(i) < Math.round(limit * 0.6));
  const sooner = cleared.filter((i) => when.get(i) < limit - 3);
  const pool = early.length >= count ? early : sooner.length >= count ? sooner : cleared;
  if (pool.length < 4) return null;
  const chosen = spread(rng, n, pool, Math.min(pool.length, count));
  const marks = board.marks.slice();
  for (const i of chosen) marks[i] = 1;
  const par = Math.max(...chosen.map((i) => when.get(i))) + 1;
  return findable({
    day,
    n,
    cells: board.cells,
    marks,
    hands,
    target: { kind, n: chosen.length },
    par,
    limit,
    solution: run.moves.slice(0, par),
  });
}

/**
 * Keeps a challenge only when a second search, aimed at its target from the start, also meets it: a target that only
 * a wide search stumbles on would be too hard to see. When that search needs fewer pieces, its moves become the
 * solution and par.
 */
function findable(d) {
  const rows = rowsOf(d);
  const start = { n: d.n, rows, marks: rowsOf({ n: d.n, cells: d.marks }), old: rows.slice() };
  const stars = d.target.kind === "stars";
  const met = (s) => (stars ? maskCount(s.marks) === 0 : s.lines >= d.target.n);
  const run = playHands(start, d.hands, {
    width: 10,
    value: (s) => (stars ? (d.target.n - maskCount(s.marks)) * 200 : 0) + s.lines * (stars ? 15 : 200),
    done: met,
  });
  if (!met(run)) return null;
  if (run.placed < d.par) return Object.assign({}, d, { par: run.placed, solution: run.moves });
  return d;
}

const cache = new Map();

/** The challenge of a date ("YYYY-MM-DD"). */
export function makeDaily(day) {
  if (cache.has(day)) return cache.get(day);
  let made = null;
  for (let k = 0; k < 20 && !made; k++) made = attempt(day, k);
  if (!made) made = fallback(day);
  if (cache.size > 8) cache.clear();
  cache.set(day, made);
  return made;
}

/** Stars for a cleared challenge: three within par, two within par + 3, else one. */
export function starsFor(daily, used) {
  if (used <= daily.par) return 3;
  if (used <= daily.par + 3) return 2;
  return 1;
}

/** Never needed in the checked years: a plain board with two lines of four to clear. */
function fallback(day) {
  const n = 8;
  const board = emptyBoard(n);
  const hands = [
    [
      { s: "bar4", o: 0 },
      { s: "bar4", o: 0 },
      { s: "bar4", o: 0 },
    ],
    [
      { s: "bar4", o: 0 },
      { s: "dot", o: 0 },
      { s: "dot", o: 0 },
    ],
  ];
  return {
    day,
    n,
    cells: board.cells,
    marks: board.marks,
    hands,
    target: { kind: "lines", n: 2 },
    par: 4,
    limit: 6,
    solution: [
      { hand: 0, slot: 0, r: 0, c: 0 },
      { hand: 0, slot: 1, r: 0, c: 4 },
      { hand: 0, slot: 2, r: 1, c: 0 },
      { hand: 1, slot: 0, r: 1, c: 4 },
    ],
  };
}
