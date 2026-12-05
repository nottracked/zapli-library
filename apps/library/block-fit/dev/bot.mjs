// Helpers for the checks, written apart from the game's own code so that they test it rather than repeat it:
//  - brute force: whether a piece fits, cell by cell, with no row masks;
//  - fullyPlaceable: an exhaustive search, cell by cell, of every order and every place of a hand's pieces;
//  - solveDaily: a second search for a daily challenge, aimed at its target, with its own board code; it never looks
//    at the solution the challenge carries;
//  - randomMove: a legal placement chosen at random (for random games).

import { SHAPES, waysOf } from "../package/js/game/pieces.mjs";

/** Whether a piece (cells) fits at (r, c), checked cell by cell. */
export function bruteFitsAt(cells, n, info, r, c) {
  for (const [dr, dc] of info.cells) {
    const y = r + dr;
    const x = c + dc;
    if (y < 0 || x < 0 || y >= n || x >= n || cells[y * n + x]) return false;
  }
  return true;
}

/** Every place a piece fits, cell by cell, over every corner of the board (also ones that would hang off it). */
export function brutePlaces(cells, n, info) {
  const out = [];
  for (let r = -2; r < n + 2; r++)
    for (let c = -2; c < n + 2; c++) if (bruteFitsAt(cells, n, info, r, c)) out.push([r, c]);
  return out;
}

/** Whether any piece of a hand fits anywhere (with turning, any orientation), cell by cell. */
export function bruteAnyFits(cells, n, hand, turning) {
  return hand.some((p) => p && waysOf(p, turning).some((info) => brutePlaces(cells, n, info).length > 0));
}

/** Places a piece on a copy of the cells and clears full lines, cell by cell. */
export function brutePlace(cells, n, info, r, c) {
  const out = cells.slice();
  for (const [dr, dc] of info.cells) out[(r + dr) * n + c + dc] = 1;
  const rows = [];
  const cols = [];
  for (let y = 0; y < n; y++) {
    let full = true;
    for (let x = 0; x < n; x++) if (!out[y * n + x]) full = false;
    if (full) rows.push(y);
  }
  for (let x = 0; x < n; x++) {
    let full = true;
    for (let y = 0; y < n; y++) if (!out[y * n + x]) full = false;
    if (full) cols.push(x);
  }
  for (const y of rows) for (let x = 0; x < n; x++) out[y * n + x] = 0;
  for (const x of cols) for (let y = 0; y < n; y++) out[y * n + x] = 0;
  return { cells: out, lines: rows.length + cols.length };
}

/** Whether every piece of a hand can be placed, in some order, each after the one before cleared its lines. */
export function fullyPlaceable(cells, n, hand, turning) {
  const pieces = hand.filter(Boolean);
  const rec = (cur, left) => {
    if (!left.length) return true;
    for (let k = 0; k < left.length; k++) {
      const rest = left.slice(0, k).concat(left.slice(k + 1));
      for (const info of waysOf(left[k], turning)) {
        for (const [r, c] of brutePlaces(cur, n, info)) {
          if (!rest.length) return true;
          if (rec(brutePlace(cur, n, info, r, c).cells, rest)) return true;
        }
      }
    }
    return false;
  };
  return rec(
    cells.map((v) => (v ? 1 : 0)),
    pieces,
  );
}

/** A legal placement at random: { slot, r, c, o } (o the orientation to turn to), or null when nothing fits. */
export function randomMove(g, rnd, turning) {
  const options = [];
  g.hand.forEach((p, slot) => {
    if (!p) return;
    for (const info of waysOf(p, turning)) {
      for (const [r, c] of brutePlaces(g.cells, g.n, info)) options.push({ slot, r, c, o: info.o });
    }
  });
  return options.length ? options[Math.floor(rnd() * options.length)] : null;
}

// ---- a second search for daily challenges

function countBits(x) {
  let v = x;
  let k = 0;
  while (v) {
    k += v & 1;
    v >>>= 1;
  }
  return k;
}

/** The board as row masks, built from the cells. */
function masks(values, n) {
  const rows = new Array(n).fill(0);
  values.forEach((v, i) => {
    if (v) rows[Math.floor(i / n)] |= 1 << (i % n);
  });
  return rows;
}

function pieceRows(info) {
  const rows = new Array(info.h).fill(0);
  for (const [r, c] of info.cells) rows[r] |= 1 << c;
  return rows;
}

/** Plays a daily challenge on its own, aiming at its target: returns the moves, or null when it finds no way. */
export function solveDaily(d, width = 24) {
  const n = d.n;
  const full = (1 << n) - 1;
  const goal = d.target;
  const start = {
    rows: masks(d.cells, n),
    stars: masks(d.marks, n),
    lines: 0,
    hand: 0,
    left: [0, 1, 2],
    moves: [],
  };
  const met = (s) => (goal.kind === "stars" ? s.stars.every((v) => v === 0) : s.lines >= goal.n);
  // A state's worth: the target reached so far, then how close the lines are to full (for stars, the lines through a
  // star), then an open, tidy board.
  const worth = (s) => {
    const done = goal.kind === "stars" ? goal.n - s.stars.reduce((a, v) => a + countBits(v), 0) : s.lines;
    let empty = 0;
    let ragged = 0;
    const colCount = new Array(n).fill(0);
    for (let y = 0; y < n; y++) {
      empty += n - countBits(s.rows[y]);
      ragged += countBits((s.rows[y] ^ (s.rows[y] >> 1)) & (full >> 1));
      if (y + 1 < n) ragged += countBits(s.rows[y] ^ s.rows[y + 1]);
      for (let x = 0; x < n; x++) if (s.rows[y] & (1 << x)) colCount[x]++;
    }
    let close = 0;
    for (let y = 0; y < n; y++) {
      const rowFill = countBits(s.rows[y]) / n;
      if (goal.kind === "lines") close += rowFill * rowFill;
      for (let x = 0; x < n; x++) {
        if (goal.kind === "lines" && y === 0) close += (colCount[x] / n) ** 2;
        if (goal.kind === "stars" && s.stars[y] & (1 << x)) close += Math.max(rowFill, colCount[x] / n) ** 2;
      }
    }
    return done * 200 + close * 30 + s.lines * 10 + empty * 0.5 - ragged;
  };
  let beam = [start];
  while (beam.length) {
    const next = [];
    const seen = new Set();
    for (const s of beam) {
      if (s.hand >= d.hands.length) continue;
      for (const slot of s.left) {
        const p = d.hands[s.hand][slot];
        const info = SHAPES[p.s].turns[p.o];
        const pr = pieceRows(info);
        for (let r = 0; r + info.h <= n; r++) {
          for (let c = 0; c + info.w <= n; c++) {
            let ok = true;
            for (let i = 0; i < info.h && ok; i++) if (s.rows[r + i] & (pr[i] << c)) ok = false;
            if (!ok) continue;
            const rows = s.rows.slice();
            for (let i = 0; i < info.h; i++) rows[r + i] |= pr[i] << c;
            let colFull = full;
            let rowFull = 0;
            for (let y = 0; y < n; y++) {
              colFull &= rows[y];
              if (rows[y] === full) rowFull |= 1 << y;
            }
            const stars = s.stars.slice();
            for (let y = 0; y < n; y++) {
              if (rowFull & (1 << y)) {
                rows[y] = 0;
                stars[y] = 0;
              } else {
                rows[y] &= ~colFull;
                stars[y] &= ~colFull;
              }
            }
            let left = s.left.filter((x) => x !== slot);
            let hand = s.hand;
            if (!left.length) {
              hand++;
              left = [0, 1, 2];
            }
            const lines = s.lines + countBits(rowFull) + countBits(colFull);
            const key = `${rows}|${stars}|${hand}|${left}|${lines}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const child = {
              rows,
              stars,
              lines,
              hand,
              left,
              moves: s.moves.concat([{ slot, r, c }]),
            };
            if (met(child)) return child.moves;
            child.worth = worth(child);
            next.push(child);
          }
        }
      }
    }
    next.sort((a, b) => b.worth - a.worth);
    beam = next.slice(0, width);
  }
  return null;
}
