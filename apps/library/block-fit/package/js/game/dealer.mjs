// The dealer: three pieces at a time, drawn by weight from the set, and fair. Every hand it deals can be placed in
// full, in some order, on the board as it is when the hand is dealt: it draws a hand, looks for a way to place all
// three (each after the lines the one before cleared), and draws again when it finds none. After a few draws it builds
// a hand that fits by construction: a piece that fits, placed where it suits best, then a piece that fits the board
// that leaves, and a third the same way. A single block always fits somewhere, because a board with no empty cell
// would be all full lines, which clear; so the build never fails.
//
// The dealer's randomness lives in the game's own state (g.rng, a 32-bit number), so a saved game deals on exactly as
// it would have, and the same seed always deals the same pieces.

import { DRAW, DRAW_TOTAL, pieceInfo, waysOf } from "./pieces.mjs";
import { fitsAt, fitsSomewhere, dropRows, placesFor, openness } from "./board.mjs";

/** How many hands the dealer draws before it builds one. */
export const DRAWS = 8;

/** The next number in [0, 1) from the state's generator (mulberry32 on g.rng). */
export function rand(g) {
  g.rng = (g.rng + 0x6d2b79f5) >>> 0;
  let t = g.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** One piece by weight. */
export function drawPiece(g) {
  let x = rand(g) * DRAW_TOTAL;
  for (const d of DRAW) {
    x -= d.w;
    if (x < 0) return { s: d.s, o: d.o };
  }
  const last = DRAW[DRAW.length - 1];
  return { s: last.s, o: last.o };
}

/** How well a placement suits the board: lines it clears first, then how open it leaves the board. */
function placeValue(rows, n, info, r, c) {
  const after = dropRows(rows, n, info, r, c);
  return { after, value: after.lines * 40 + openness(after.rows, n) };
}

/** The best few placements of a piece (all its ways with turning), best first. */
function bestPlaces(rows, n, p, turning, keep) {
  const found = [];
  for (const info of waysOf(p, turning)) {
    for (const [r, c] of placesFor(rows, n, info)) {
      const { after, value } = placeValue(rows, n, info, r, c);
      found.push({ o: info.o, r, c, rows: after.rows, value });
    }
  }
  found.sort((a, b) => b.value - a.value || a.r - b.r || a.c - b.c || a.o - b.o);
  return found.slice(0, keep);
}

/**
 * A way to place every piece of a hand, in some order: [{ slot, o, r, c }] in the order to place them, or null when
 * the search finds none. It tries every order and the best few spots for each piece, so a hand it accepts is placeable
 * for sure; a hand it turns down might still have had a way, which only makes the dealer draw again.
 */
export function findFullPlacement(rows, n, hand, turning, width = 4) {
  const slots = hand.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  const tried = new Set();
  const rec = (cur, left, path) => {
    if (!left.length) return path;
    const seen = new Set();
    for (let k = 0; k < left.length; k++) {
      const slot = left[k];
      const p = hand[slot];
      const id = `${p.s}:${turning ? "" : p.o}`;
      if (seen.has(id)) continue; // the same piece twice: one order is enough
      seen.add(id);
      const rest = left.filter((s) => s !== slot);
      if (!rest.length) {
        for (const info of waysOf(p, turning)) {
          if (fitsSomewhere(cur, n, info)) {
            const [r, c] = placesFor(cur, n, info)[0];
            return path.concat([{ slot, o: info.o, r, c }]);
          }
        }
        continue;
      }
      for (const m of bestPlaces(cur, n, p, turning, width)) {
        const key = `${m.rows.join(",")}|${rest.join(",")}`;
        if (tried.has(key)) continue;
        tried.add(key);
        const done = rec(m.rows, rest, path.concat([{ slot, o: m.o, r: m.r, c: m.c }]));
        if (done) return done;
      }
    }
    return null;
  };
  return rec(rows, slots, []);
}

/** A piece that fits the board: drawn by weight, up to 40 draws, else a single block (which always fits). */
function fittingPiece(g, rows, n, turning) {
  for (let i = 0; i < 40; i++) {
    const p = drawPiece(g);
    const ways = waysOf(p, turning);
    for (const info of ways) {
      if (fitsSomewhere(rows, n, info)) return { s: p.s, o: info.o };
    }
  }
  return { s: "dot", o: 0 };
}

/** Builds `count` pieces that can be placed one after the other, each on the board the one before leaves. */
export function buildPieces(g, rows, n, turning, count) {
  const out = [];
  let cur = rows;
  for (let k = 0; k < count; k++) {
    const p = fittingPiece(g, cur, n, turning);
    out.push(p);
    const best = bestPlaces(cur, n, p, false, 1)[0];
    cur = dropRows(cur, n, pieceInfo(p), best.r, best.c).rows;
  }
  return out;
}

/**
 * A new hand for the board (row masks) of a game: three pieces that can all be placed. Returns { hand, draws, built }:
 * how many hands it drew and whether it had to build one.
 */
export function dealHand(g, rows, n, turning) {
  for (let t = 1; t <= DRAWS; t++) {
    const hand = [drawPiece(g), drawPiece(g), drawPiece(g)];
    if (findFullPlacement(rows, n, hand, turning)) return { hand, draws: t, built: false };
  }
  return { hand: buildPieces(g, rows, n, turning, 3), draws: DRAWS, built: true };
}

/** Whether any piece of a hand fits anywhere (with turning, in any of its orientations). */
export function anyFits(rows, n, hand, turning) {
  for (const p of hand) {
    if (!p) continue;
    for (const info of waysOf(p, turning)) if (fitsSomewhere(rows, n, info)) return true;
  }
  return false;
}

/** Whether one piece fits anywhere. */
export function pieceFits(rows, n, p, turning) {
  return waysOf(p, turning).some((info) => fitsSomewhere(rows, n, info));
}

export { fitsAt };
