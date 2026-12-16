// One game in play, as plain JSON, with no drawing and no sound, so the checks can run it:
//
//   classic   pieces three at a time; the game ends when none of the pieces left fits anywhere.
//   relaxed   the same, but it never ends: when none of the pieces left fits, they are swapped for pieces that do.
//   daily     a set board, a fixed run of hands and a target (daily.mjs); it ends when the target is met, the pieces
//             run out or none of the pieces left fits.
//
// place() changes the game and returns what happened (an event the page turns into pictures and sound). Before each
// placement the game keeps a copy of itself, so undo() puts back exactly the state before the last placement.

import { SHAPES, isPiece, pieceInfo, turned } from "./pieces.mjs";
import {
  SIZES,
  CHAIN_WINDOW,
  canPlace,
  placeOn,
  rowsOf,
  blockCount,
  markCount,
  moveScore,
  linesIfPlaced,
} from "./board.mjs";
import { dealHand, buildPieces, anyFits, pieceFits } from "./dealer.mjs";
import { KINDS } from "./daily.mjs";

export const MODES = ["classic", "relaxed", "daily"];
const VERSION = 1;

const copyPiece = (p) => (p ? { s: p.s, o: p.o } : null);

/** A new game. `seed` is any 32-bit number; `daily` a challenge from makeDaily() for the daily mode. */
export function newGame({ mode, n, turning, seed, daily }) {
  const isDaily = mode === "daily";
  const size = isDaily ? daily.n : n;
  const g = {
    v: VERSION,
    mode,
    n: size,
    turning: !isDaily && turning === true,
    usedTurning: !isDaily && turning === true,
    seed: seed >>> 0,
    rng: seed >>> 0,
    cells: isDaily ? daily.cells.slice() : new Array(size * size).fill(0),
    marks: isDaily ? daily.marks.slice() : new Array(size * size).fill(0),
    hand: [null, null, null],
    score: 0,
    chain: 0,
    since: 0,
    placed: 0,
    blocks: 0,
    lines: 0,
    bestLines: 0,
    bestChain: 0,
    cleans: 0,
    deals: 0,
    built: 0,
    refits: 0,
    over: false,
    won: false,
    reason: "",
    day: isDaily ? daily.day : null,
    hands: isDaily ? daily.hands.map((h) => h.map(copyPiece)) : null,
    handIndex: 0,
    target: isDaily ? { kind: daily.target.kind, n: daily.target.n } : null,
    par: isDaily ? daily.par : 0,
    undo: null,
  };
  nextHand(g);
  settle(g, null);
  return g;
}

const boardOf = (g) => ({ n: g.n, cells: g.cells, marks: g.marks });

function nextHand(g) {
  if (g.mode === "daily") {
    if (g.handIndex < g.hands.length) {
      g.hand = g.hands[g.handIndex].map(copyPiece);
      g.handIndex++;
    }
    return;
  }
  const d = dealHand(g, rowsOf(boardOf(g)), g.n, g.turning);
  g.hand = d.hand;
  g.deals++;
  if (d.built) g.built++;
}

/** Whether the daily target is met. */
export function targetMet(g) {
  if (!g.target) return false;
  if (g.target.kind === "stars") return markCount(boardOf(g)) === 0;
  return g.lines >= g.target.n;
}

/** How far the daily target is: { done, of } (stars cleared or lines made, out of the target). */
export function targetProgress(g) {
  if (!g.target) return { done: 0, of: 0 };
  if (g.target.kind === "stars") return { done: g.target.n - markCount(boardOf(g)), of: g.target.n };
  return { done: Math.min(g.lines, g.target.n), of: g.target.n };
}

/** The pieces still to come in a daily challenge, the hand on show included. */
export function piecesLeft(g) {
  if (g.mode !== "daily") return null;
  const inHand = g.hand.filter(Boolean).length;
  return inHand + (g.hands.length - g.handIndex) * 3;
}

/** Ends the game, or (relaxed) swaps stuck pieces, after a move or at the start. */
function settle(g, ev) {
  const rows = rowsOf(boardOf(g));
  if (g.mode === "daily") {
    if (targetMet(g)) {
      g.over = true;
      g.won = true;
      g.reason = "won";
    } else if (!g.hand.some(Boolean)) {
      g.over = true;
      g.reason = "pieces";
    } else if (!anyFits(rows, g.n, g.hand, false)) {
      g.over = true;
      g.reason = "noFit";
    }
  } else if (!anyFits(rows, g.n, g.hand, g.turning)) {
    if (g.mode === "relaxed") {
      const slots = [0, 1, 2].filter((i) => g.hand[i]);
      const fresh = buildPieces(g, rows, g.n, g.turning, slots.length);
      slots.forEach((slot, k) => {
        g.hand[slot] = fresh[k];
      });
      g.refits++;
      if (ev) ev.refit = slots;
    } else {
      g.over = true;
      g.reason = "noFit";
    }
  }
  if (ev) {
    ev.over = g.over;
    ev.won = g.won;
  }
}

/** Whether the piece in a slot fits at (r, c) as it lies. */
export function canDrop(g, slot, r, c) {
  const p = g.hand[slot];
  return Boolean(p && !g.over && canPlace(boardOf(g), pieceInfo(p), r, c));
}

/** The rows and columns a drop at (r, c) would clear (it must fit). */
export function previewLines(g, slot, r, c) {
  return linesIfPlaced(boardOf(g), pieceInfo(g.hand[slot]), r, c);
}

/** For each slot, whether its piece fits anywhere (with turning, in any orientation); false for an empty slot. */
export function slotFits(g) {
  const rows = rowsOf(boardOf(g));
  return g.hand.map((p) => Boolean(p && pieceFits(rows, g.n, p, g.turning)));
}

/** A deep copy of the game as plain JSON; without its undo copy when `withUndo` is false. */
export function snapshot(g, withUndo = true) {
  const out = JSON.parse(JSON.stringify(Object.assign({}, g, { undo: null })));
  if (withUndo && g.undo) out.undo = JSON.parse(JSON.stringify(g.undo));
  return out;
}

/**
 * Places the piece of a slot at (r, c). Returns null when it does not fit, else what happened: { slot, piece, r, c,
 * filled (cell indexes), rows, cols, lines, cleared ([{ i, colour, mark }]), points, chain, chainEnded, clean, dealt,
 * refit, over, won }.
 */
export function place(g, slot, r, c) {
  if (!canDrop(g, slot, r, c)) return null;
  const before = snapshot(g, false);
  const p = g.hand[slot];
  const info = pieceInfo(p);
  const board = boardOf(g);
  const res = placeOn(board, info, r, c, info.colour);
  g.hand[slot] = null;
  g.placed++;
  g.blocks += info.size;
  let chainEnded = false;
  if (res.lines) {
    g.chain = g.chain > 0 ? g.chain + 1 : 1;
    g.since = 0;
  } else if (g.chain > 0) {
    g.since++;
    if (g.since >= CHAIN_WINDOW) {
      g.chain = 0;
      g.since = 0;
      chainEnded = true;
    }
  }
  const clean = res.lines > 0 && blockCount(board) === 0;
  const points = moveScore(info.size, res.lines, g.chain, clean);
  g.score += points;
  g.lines += res.lines;
  g.bestLines = Math.max(g.bestLines, res.lines);
  g.bestChain = Math.max(g.bestChain, res.lines ? g.chain : 0);
  if (clean) g.cleans++;
  const ev = Object.assign({ slot, piece: copyPiece(p), r, c, colour: info.colour }, res, {
    points,
    chain: res.lines ? g.chain : 0,
    chainEnded,
    clean,
    dealt: false,
    refit: [],
    over: false,
    won: false,
  });
  if (!g.hand.some(Boolean) && !(g.mode === "daily" && targetMet(g))) {
    nextHand(g);
    ev.dealt = g.hand.some(Boolean);
  }
  settle(g, ev);
  g.undo = before;
  return ev;
}

/** Puts back the state before the last placement. Returns false when there is nothing to undo. */
export function undo(g) {
  if (!g.undo) return false;
  const prev = restoreGame(g.undo, g.turning);
  if (!prev) return false;
  prev.usedTurning ||= g.usedTurning;
  for (const k of Object.keys(g)) delete g[k];
  Object.assign(g, prev, { undo: null });
  return true;
}

/** Turns the piece of a slot a quarter clockwise (turning games only). */
export function turnPiece(g, slot) {
  const p = g.hand[slot];
  if (!g.turning || !p || g.over || SHAPES[p.s].turns.length < 2) return false;
  g.hand[slot] = turned(p);
  return true;
}

// ---- restoring a saved game

const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 1e12;

function okDaily(o) {
  if (!Array.isArray(o.hands) || !o.hands.length || o.hands.length > 8) return false;
  if (!o.hands.every((h) => Array.isArray(h) && h.length === 3 && h.every(isPiece))) return false;
  if (!Number.isInteger(o.handIndex) || o.handIndex < 0 || o.handIndex > o.hands.length) return false;
  const t = o.target;
  if (!t || !KINDS.includes(t.kind) || !isCount(t.n) || t.n < 1) return false;
  return typeof o.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.day) && isCount(o.par);
}

// An old hand may have only one legal move, and that move may have required a turn. In that case
// alone, show one piece already facing a playable way. Keep its shape, the other slots and the deal.
function keepPlayable(g) {
  const rows = rowsOf(boardOf(g));
  if (anyFits(rows, g.n, g.hand, false)) return;
  for (const p of g.hand) {
    if (!p) continue;
    const fit = SHAPES[p.s].turns.find(({ o }) => pieceFits(rows, g.n, { s: p.s, o }, false));
    if (fit) {
      p.o = fit.o;
      return;
    }
  }
}

/** Resume with the player's current switch, including on undo. Older saves only recorded the active rule. */
export function restoreGame(o, turning = o?.turning === true) {
  return readGame(o, turning, true);
}

function readGame(o, turning, withUndo) {
  if (!o || typeof o !== "object" || o.v !== VERSION || !MODES.includes(o.mode) || !SIZES.includes(o.n)) return null;
  const n = o.n;
  if (!Array.isArray(o.cells) || o.cells.length !== n * n) return null;
  if (!o.cells.every((v) => Number.isInteger(v) && v >= 0 && v <= 7)) return null;
  if (!Array.isArray(o.marks) || o.marks.length !== n * n) return null;
  if (!o.marks.every((v, i) => v === 0 || (v === 1 && o.cells[i]))) return null;
  if (!Array.isArray(o.hand) || o.hand.length !== 3 || !o.hand.every((p) => p === null || isPiece(p))) return null;
  for (const k of ["score", "chain", "since", "placed", "blocks", "lines", "bestLines", "bestChain", "cleans"])
    if (!isCount(o[k])) return null;
  for (const k of ["deals", "built", "refits", "seed", "rng"]) if (!isCount(o[k])) return null;
  if (o.rng > 0xffffffff || o.seed > 0xffffffff) return null;
  if (o.mode === "daily" && !okDaily(o)) return null;
  const g = {
    v: VERSION,
    mode: o.mode,
    n,
    turning: o.mode !== "daily" && turning === true,
    usedTurning: o.mode !== "daily" && (turning === true || o.turning === true || o.usedTurning === true),
    seed: o.seed,
    rng: o.rng,
    cells: o.cells.slice(),
    marks: o.marks.slice(),
    hand: o.hand.map(copyPiece),
    score: o.score,
    chain: o.chain,
    since: o.since,
    placed: o.placed,
    blocks: o.blocks,
    lines: o.lines,
    bestLines: o.bestLines,
    bestChain: o.bestChain,
    cleans: o.cleans,
    deals: o.deals,
    built: o.built,
    refits: o.refits,
    over: Boolean(o.over),
    won: Boolean(o.won),
    reason: ["", "won", "pieces", "noFit"].includes(o.reason) ? o.reason : "",
    day: o.mode === "daily" ? o.day : null,
    hands: o.mode === "daily" ? o.hands.map((h) => h.map(copyPiece)) : null,
    handIndex: o.mode === "daily" ? o.handIndex : 0,
    target: o.mode === "daily" ? { kind: o.target.kind, n: o.target.n } : null,
    par: o.mode === "daily" ? o.par : 0,
    undo: null,
  };
  if (!g.over && !g.turning && g.usedTurning && o.turning === true) keepPlayable(g);
  if (o.undo && withUndo) {
    const u = readGame(o.undo, g.turning, false);
    if (u && u.mode === g.mode && u.n === g.n) g.undo = snapshot(u, false);
  }
  return g;
}
