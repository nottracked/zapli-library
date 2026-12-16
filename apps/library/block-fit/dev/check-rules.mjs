// Checks the rules without a browser (Node 22):
//  - the piece set: seventeen shapes, their orientations distinct and in place, four turns back to the start, mirror
//    shapes apart, row masks that match the cells;
//  - placing: inside the board only, never on a block;
//  - clearing: a row, a column, a row and a column at once (the block where they meet counts once), two rows at once,
//    stars going with their blocks; the row-mask form (used by the dealer and the searches) agrees with the cells
//    form on 4,000 random placements;
//  - points: lines at once, the run of clears with its window and cap, the clean board, played through the game;
//  - "does any piece fit" (the dealer's and the game's) against brute force, cell by cell, on 3,000 random boards,
//    with and without turning;
//  - undo: on random games of every mode, undo after each placement gives back exactly the state before it, also
//    after the game ended;
//  - turning: only in turning games and never in a challenge; a turned piece's fit follows its new shape;
//  - saving: a game written to JSON and read back goes on exactly as the original; damaged saves are refused;
//  - the end: a classic game ends when no piece fits, with that reason; a relaxed game never ends.
// Run: node dev/check-rules.mjs

import { SHAPES, ORDER, DRAW, MAX_SPAN, pieceInfo, turned, turnCells, isPiece } from "../package/js/game/pieces.mjs";
import * as B from "../package/js/game/board.mjs";
import { anyFits, pieceFits } from "../package/js/game/dealer.mjs";
import * as G from "../package/js/game/game.mjs";
import { makeDaily } from "../package/js/game/daily.mjs";
import { makeRng } from "../package/js/core/rng.mjs";
import { bruteFitsAt, brutePlaces, bruteAnyFits, brutePlace, randomMove } from "./bot.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rnd = makeRng(20261201);

// ---- the piece set

check(ORDER.length === 17, `${ORDER.length} shapes`);
check(MAX_SPAN === 5, "the longest piece is five blocks");
for (const key of ORDER) {
  const turns = SHAPES[key].turns;
  const seen = new Set(turns.map((t) => JSON.stringify(t.cells)));
  check(seen.size === turns.length, `${key}: two orientations alike`);
  for (const t of turns) {
    check(
      Math.min(...t.cells.map((p) => p[0])) === 0 && Math.min(...t.cells.map((p) => p[1])) === 0,
      `${key}: not at its corner`,
    );
    let back = t.cells;
    for (let i = 0; i < 4; i++) back = turnCells(back);
    check(eq(back, t.cells), `${key}: four turns do not come back`);
    const rm = new Array(t.h).fill(0);
    for (const [r, c] of t.cells) rm[r] |= 1 << c;
    check(eq(rm, t.rm), `${key}: row masks`);
    check(t.colour >= 0 && t.colour < 7, `${key}: colour`);
  }
  let p = { s: key, o: 0 };
  for (let i = 0; i < turns.length; i++) p = turned(p);
  check(p.o === 0, `${key}: turning cycles through its orientations`);
}
const sameUnderTurns = (a, b) => SHAPES[a].turns.some((t) => SHAPES[b].turns.some((u) => eq(t.cells, u.cells)));
check(!sameUnderTurns("ell", "jay") && !sameUnderTurns("ess", "zed"), "mirror shapes turn into each other");
check(
  DRAW.every((d) => isPiece(d)),
  "the dealer draws real pieces",
);
check(!isPiece({ s: "dot", o: 1 }) && !isPiece({ s: "nope", o: 0 }) && !isPiece(null), "isPiece refuses");

// ---- placing and clearing

function boardWith(n, filled) {
  const b = B.emptyBoard(n);
  for (const i of filled) b.cells[i] = 3;
  return b;
}
const dot = pieceInfo({ s: "dot", o: 0 });
const bar3 = pieceInfo({ s: "bar3", o: 0 });
{
  const b = B.emptyBoard(10);
  check(B.canPlace(b, bar3, 0, 7) && !B.canPlace(b, bar3, 0, 8), "a piece may not hang off the right");
  check(!B.canPlace(b, bar3, -1, 0) && !B.canPlace(b, bar3, 10, 0), "nor off the top or bottom");
  b.cells[5] = 1;
  check(!B.canPlace(b, bar3, 0, 3) && B.canPlace(b, bar3, 0, 6), "a piece may not cover a block");
}
{
  // A row: row 4 full but for column 9.
  const b = boardWith(
    10,
    Array.from({ length: 9 }, (_, x) => 40 + x),
  );
  const res = B.placeOn(b, dot, 4, 9, 2);
  check(eq(res.rows, [4]) && res.cols.length === 0 && res.lines === 1 && res.cleared.length === 10, "a row clears");
  check(B.blockCount(b) === 0, "and leaves the board empty");
}
{
  // A column: column 2 full but for row 0.
  const b = boardWith(
    8,
    Array.from({ length: 7 }, (_, y) => (y + 1) * 8 + 2),
  );
  const res = B.placeOn(b, dot, 0, 2, 2);
  check(eq(res.cols, [2]) && res.rows.length === 0 && res.cleared.length === 8, "a column clears");
}
{
  // Both at once: row 3 and column 6 full but for their meeting cell; plus a block that stays.
  const filled = [];
  for (let x = 0; x < 10; x++) if (x !== 6) filled.push(30 + x);
  for (let y = 0; y < 10; y++) if (y !== 3) filled.push(y * 10 + 6);
  filled.push(0);
  const b = boardWith(10, filled);
  b.marks[36 + 10] = 1; // a star in the column
  const res = B.placeOn(b, dot, 3, 6, 4);
  check(
    res.lines === 2 && res.cleared.length === 19,
    `a row and a column at once clear 19 blocks (got ${res.cleared.length})`,
  );
  check(res.cleared.some((x) => x.i === 46 && x.mark === 1) && b.marks[46] === 0, "a star goes with its block");
  check(B.blockCount(b) === 1 && b.cells[0] === 3, "the rest stays");
}
{
  // Two rows at once with a vertical bar.
  const filled = [];
  for (let x = 0; x < 8; x++) if (x !== 5) filled.push(8 + x, 16 + x);
  const b = boardWith(8, filled);
  const res = B.placeOn(b, pieceInfo({ s: "pair", o: 1 }), 1, 5, 1);
  check(eq(res.rows, [1, 2]) && res.lines === 2, "two rows at once");
}
// The row-mask form agrees with the cells form.
for (let k = 0; k < 4000; k++) {
  const n = rnd() < 0.5 ? 8 : 10;
  const b = B.emptyBoard(n);
  const density = 0.2 + rnd() * 0.7;
  for (let i = 0; i < n * n; i++) if (rnd() < density) b.cells[i] = 1 + Math.floor(rnd() * 7);
  const d = DRAW[Math.floor(rnd() * DRAW.length)];
  const info = pieceInfo(d);
  const places = B.placesFor(B.rowsOf(b), n, info);
  check(eq(places, brutePlaces(b.cells, n, info)), "placesFor differs from brute force");
  if (!places.length) continue;
  const [r, c] = places[Math.floor(rnd() * places.length)];
  const rows = B.rowsOf(b);
  const fast = B.dropRows(rows, n, info, r, c);
  const slow = brutePlace(b.cells, n, info, r, c);
  const copy = { n, cells: b.cells.slice(), marks: b.marks.slice() };
  const res = B.placeOn(copy, info, r, c, info.colour);
  check(
    eq(fast.rows, B.rowsOf({ n, cells: slow.cells })) && fast.lines === slow.lines,
    "dropRows differs from brute force",
  );
  check(eq(B.rowsOf(copy), fast.rows) && res.lines === fast.lines, "placeOn differs from dropRows");
  const lp = B.linesIfPlaced(b, info, r, c);
  check(lp.rows.length + lp.cols.length === res.lines, "the preview of lines differs from the clear");
}

// ---- points

check(eq([1, 2, 3, 4, 5].map(B.linePoints), [10, 30, 60, 100, 150]), "line points");
check(B.moveScore(3, 0, 0, false) === 3, "a placement without lines scores its blocks");
check(B.moveScore(4, 2, 3, false) === 4 + 30 * 3, "lines times the run");
check(B.moveScore(1, 1, 20, false) === 1 + 10 * B.MAX_CHAIN, "the run is capped");
check(B.moveScore(1, 1, 1, true) === 1 + 10 + B.CLEAN_BONUS, "the clean-board bonus");
{
  // Through the game: a run of clears on an 8 × 8 board, each move a single block.
  const g = G.newGame({ mode: "classic", n: 8, seed: 7 });
  const n = 8;
  g.cells.fill(0);
  for (let y = 0; y < 4; y++) for (let x = 1; x < 8; x++) g.cells[y * n + x] = 2;
  g.cells[63] = 5; // keeps the board from coming clean
  const dots = () => {
    g.hand = [
      { s: "dot", o: 0 },
      { s: "dot", o: 0 },
      { s: "dot", o: 0 },
    ];
  };
  const step = (r, c) => {
    if (!g.hand.some(Boolean)) dots();
    const slot = g.hand.findIndex(Boolean);
    return G.place(g, slot, r, c);
  };
  dots();
  const e1 = step(0, 0);
  check(e1 && e1.lines === 1 && e1.chain === 1 && e1.points === 11, "first clear: 1 + 10");
  const e2 = step(1, 0);
  check(e2 && e2.chain === 2 && e2.points === 21, "second in a row: 1 + 10 × 2");
  dots();
  const e3 = step(7, 0);
  check(e3 && e3.lines === 0 && g.chain === 2 && g.since === 1, "a move without a clear keeps the run");
  const e4 = step(2, 0);
  check(e4 && e4.chain === 3 && e4.points === 31, "third clear within the window: 1 + 10 × 3");
  dots();
  step(7, 1);
  step(7, 2);
  const e7 = step(7, 3);
  check(e7 && e7.chainEnded && g.chain === 0, "three moves without a clear end the run");
  dots();
  const e8 = step(3, 0);
  check(e8 && e8.chain === 1 && e8.points === 11, "the next clear starts a new run");
  check(g.score === 11 + 21 + 1 + 31 + 3 + 11, `the score adds up (${g.score})`);
  check(g.bestChain === 3 && g.bestLines === 1 && g.lines === 4, "the game's records");
  // A clean board.
  const h = G.newGame({ mode: "classic", n: 8, seed: 8 });
  h.cells.fill(0);
  for (let x = 1; x < 8; x++) h.cells[x] = 1;
  h.hand = [{ s: "dot", o: 0 }, null, null];
  const ec = G.place(h, 0, 0, 0);
  check(ec && ec.clean && ec.points === 1 + 10 + B.CLEAN_BONUS && h.cleans === 1, "a clean board earns the bonus");
  check(ec && ec.dealt && h.hand.every(Boolean), "an emptied tray gets three new pieces");
}

// ---- does any piece fit: against brute force

for (let k = 0; k < 3000; k++) {
  const n = rnd() < 0.5 ? 8 : 10;
  const cells = new Array(n * n).fill(0);
  const density = 0.3 + rnd() * 0.68;
  for (let i = 0; i < n * n; i++) if (rnd() < density) cells[i] = 1;
  const hand = [0, 1, 2].map(() => (rnd() < 0.15 ? null : { s: DRAW[Math.floor(rnd() * DRAW.length)].s, o: 0 }));
  hand.forEach((p, i) => {
    if (p) hand[i] = { s: p.s, o: Math.floor(rnd() * SHAPES[p.s].turns.length) };
  });
  const rows = B.rowsOf({ n, cells });
  for (const turning of [false, true]) {
    check(
      anyFits(rows, n, hand, turning) === bruteAnyFits(cells, n, hand, turning),
      `anyFits differs (turning ${turning})`,
    );
    for (const p of hand) {
      if (!p) continue;
      check(pieceFits(rows, n, p, turning) === bruteAnyFits(cells, n, [p], turning), "pieceFits differs");
    }
  }
  const g = G.newGame({ mode: "classic", n, seed: k });
  g.cells = cells.map((v) => v * 3);
  g.hand = hand;
  check(
    eq(
      G.slotFits(g),
      hand.map((p) => Boolean(p && bruteAnyFits(cells, n, [p], false))),
    ),
    "slotFits differs",
  );
  const p = hand.find(Boolean);
  if (p) {
    const slot = hand.indexOf(p);
    const r = Math.floor(rnd() * (n + 2)) - 1;
    const c = Math.floor(rnd() * (n + 2)) - 1;
    check(G.canDrop(g, slot, r, c) === bruteFitsAt(cells, n, pieceInfo(p), r, c), "canDrop differs");
  }
}

// ---- undo, turning and saving, on random games of every mode

const day = makeDaily("2027-02-14");
let undone = 0;
let saves = 0;
let ends = 0;
for (let k = 0; k < 120; k++) {
  const mode = ["classic", "relaxed", "daily"][k % 3];
  const turning = k % 2 === 1;
  const g =
    mode === "daily"
      ? G.newGame({ mode, daily: day, seed: k })
      : G.newGame({ mode, n: k % 4 < 2 ? 10 : 8, turning, seed: 1000 + k });
  check(mode !== "daily" || !g.turning, "a challenge never turns");
  for (let move = 0; move < 60 && !g.over; move++) {
    const m = randomMove(g, rnd, g.turning);
    if (!m) break;
    while (g.hand[m.slot].o !== m.o) check(G.turnPiece(g, m.slot), "turning a piece");
    const before = G.snapshot(g, false);
    const ev = G.place(g, m.slot, m.r, m.c);
    check(Boolean(ev), "a random legal move is refused");
    if (!ev) break;
    if (rnd() < 0.5) {
      const after = G.snapshot(g, false);
      check(G.undo(g), "undo refused");
      check(eq(G.snapshot(g, false), before), `undo does not give back the state before (${mode})`);
      check(!G.undo(g), "a second undo in a row");
      const again = G.place(g, m.slot, m.r, m.c);
      check(again && eq(G.snapshot(g, false), after), "placing again after undo goes the same way");
      undone++;
    }
    if (rnd() < 0.2) {
      // Save and restore, then both play the same moves.
      const copy = G.restoreGame(JSON.parse(JSON.stringify(G.snapshot(g))));
      check(copy && eq(G.snapshot(copy), G.snapshot(g)), "a restored game differs");
      if (copy) {
        for (let j = 0; j < 6 && !g.over; j++) {
          const mm = randomMove(g, rnd, false);
          if (!mm) break;
          const a = G.place(g, mm.slot, mm.r, mm.c);
          const b = G.place(copy, mm.slot, mm.r, mm.c);
          check(eq(a, b), "a restored game deals or scores differently");
        }
        check(eq(G.snapshot(copy), G.snapshot(g)), "a restored game drifts apart");
        saves++;
      }
    }
  }
  if (g.over && g.undo) {
    const before = JSON.parse(JSON.stringify(g.undo));
    check(G.undo(g) && !g.over && eq(G.snapshot(g, false), before), "undo after the end opens the game again");
    ends++;
  }
}
check(undone > 500 && saves > 50, `undo ${undone} times, saves ${saves}`);

// A resumed board keeps its pieces, progress and score class. The current switch decides how the tray works.
for (const mode of ["classic", "relaxed"]) {
  for (const n of [8, 10]) {
    const g = G.newGame({ mode, n, turning: true, seed: 123456 });
    g.hand[0] = { s: "bar5", o: 0 };
    const saved = G.snapshot(g);
    delete saved.usedTurning; // Previous versions only stored the rule that was active.
    const empty = G.restoreGame(saved, false);
    check(!empty.turning && !G.turnPiece(empty, 0), mode + ": Play before the first move must respect Off");
    check(eq(empty.hand, saved.hand), "a tap with turning off leaves the piece alone");
    const placed = G.place(g, 1, 0, 0);
    const back = G.restoreGame(G.snapshot(g), false);
    check(placed && eq(g.cells, back.cells) && eq(g.hand, back.hand) && back.score === g.score, "keep progress");
    check(!back.turning && !G.turnPiece(back, 0), mode + ": Continue must respect Off");
    check(back.usedTurning, "the current switch cannot erase a turning game's score class");
    check(G.undo(back) && !back.turning && !G.turnPiece(back, 0), "undo cannot re-enable turning");
    const again = G.restoreGame(G.snapshot(back), false);
    check(again.usedTurning && !again.turning && !G.turnPiece(again, 0), "a second resume keeps turning off");
    const fresh = G.newGame({ mode, n, turning: false, seed: 123456 });
    fresh.hand[0] = { s: "bar5", o: 0 };
    const enabled = G.restoreGame(G.snapshot(fresh), true);
    check(enabled.turning && G.turnPiece(enabled, 0), "turning can be enabled on an existing board");
    const invalid = G.restoreGame({ ...saved, turning: "false" });
    check(!invalid.turning && !G.turnPiece(invalid, 0), "a malformed setting cannot enable turning");
  }
}
{
  const challenge = G.newGame({ mode: "daily", daily: makeDaily("2026-12-16"), seed: 4 });
  check(!G.restoreGame(G.snapshot(challenge), true).turning, "the switch never enables daily turning");
}

// Turning: a bar of five fits a tall gap only once turned.
{
  const g = G.newGame({ mode: "classic", n: 8, turning: true, seed: 3 });
  g.cells.fill(1);
  for (let y = 0; y < 5; y++) g.cells[y * 8 + 3] = 0;
  g.cells[63] = 0; // so no line is full and the bar is the only question
  g.hand = [{ s: "bar5", o: 0 }, null, null];
  check(!G.canDrop(g, 0, 0, 3), "a flat bar does not fit the tall gap");
  check(G.slotFits(g)[0], "with turning, the bar counts as fitting");
  const resumed = G.restoreGame(G.snapshot(g), false);
  check(!resumed.turning && G.canDrop(resumed, 0, 0, 3), "switching off must not strand the last piece");
  check(!G.turnPiece(resumed, 0), "that last piece cannot turn on a tap");
  check(G.turnPiece(g, 0) && G.canDrop(g, 0, 0, 3), "turned, it fits");
  const plain = G.newGame({ mode: "classic", n: 8, turning: false, seed: 3 });
  plain.hand = [{ s: "bar5", o: 0 }, null, null];
  check(!G.turnPiece(plain, 0), "a game without turning does not turn");
}

// Damaged saves are refused.
{
  const g = G.newGame({ mode: "classic", n: 10, seed: 5 });
  const good = G.snapshot(g);
  const bad = [
    Object.assign({}, good, { cells: good.cells.slice(1) }),
    Object.assign({}, good, { hand: [{ s: "dot", o: 3 }, null, null] }),
    Object.assign({}, good, { mode: "arcade" }),
    Object.assign({}, good, { n: 9 }),
    Object.assign({}, good, { score: -4 }),
    Object.assign({}, good, { marks: good.marks.map((v, i) => (i === 0 && !good.cells[0] ? 1 : v)) }),
    Object.assign({}, good, { v: 2 }),
    null,
    "game",
  ];
  bad.forEach((b, i) => check(G.restoreGame(b) === null, `damaged save ${i} is accepted`));
  check(G.restoreGame(JSON.parse(JSON.stringify(good))) !== null, "a good save is refused");
}

// ---- the end

{
  const g = G.newGame({ mode: "classic", n: 8, seed: 11 });
  g.cells.fill(0);
  // A checkerboard but for one gap: only a single block fits, once.
  for (let i = 0; i < 64; i++) if ((Math.floor(i / 8) + (i % 8)) % 2 === 0) g.cells[i] = 1;
  g.cells[1] = 1;
  g.hand = [
    { s: "dot", o: 0 },
    { s: "square", o: 0 },
    { s: "bar3", o: 0 },
  ];
  const ev = G.place(g, 0, 0, 3);
  check(ev && ev.over && g.over && g.reason === "noFit", "no piece fits: the game ends with that reason");
  check(G.place(g, 1, 0, 0) === null, "nothing more can be placed");
}
{
  // Relaxed never ends.
  const g = G.newGame({ mode: "relaxed", n: 8, seed: 12 });
  let refits = 0;
  for (let move = 0; move < 1500; move++) {
    const m = randomMove(g, rnd, false);
    check(Boolean(m), "a relaxed game has no move");
    if (!m) break;
    const ev = G.place(g, m.slot, m.r, m.c);
    if (ev.refit.length) refits++;
    check(!ev.over, "a relaxed game ended");
  }
  check(refits > 0, "random play on a relaxed board never needed new pieces");
}

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  console.error(`${problems.length} problems`);
  process.exit(1);
}
console.log(
  `rules: ok (${checks} checks: pieces, placing, clearing, points, 3,000 boards of fit tests against brute force, ` +
    `${undone} undos, ${saves} save and restore runs, ${ends} undos after an end)`,
);
