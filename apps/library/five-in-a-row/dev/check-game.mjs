// Checks a game's state without a browser (Node 22): who moves, Undo against the computer and for two players,
// replay (the board after any move), saving and reading back (also damaged saves), and the swap opening.
// Run: node dev/check-game.mjs
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";

const problems = [];
let count = 0;
const check = (cond, what) => {
  count++;
  if (!cond) problems.push(what);
};
const at = (n, x, y) => y * n + x;
const roundTrip = (g) => M.normGame(JSON.parse(JSON.stringify(M.snapshot(g))));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- two players: one move back at a time
{
  const g = M.createGame({ mode: "duo", n: 15 });
  for (const i of [112, 113, 127]) check(M.play(g, i).ok, "duo: a move refused");
  check(M.toMove(g) === R.WHITE && M.actor(g) === "human", "duo: White's turn after three moves");
  check(M.undo(g) === 1 && g.moves.length === 2 && M.toMove(g) === R.BLACK, "duo: Undo takes one move");
  M.undo(g);
  M.undo(g);
  check(!M.canUndo(g) && M.undo(g) === 0, "duo: Undo on an empty board");
  check(M.play(g, 112).ok && !M.play(g, 112).ok, "duo: a taken point is allowed");
}

// ---- against the computer: Undo takes the player's move and the answers after it
{
  const g = M.createGame({ mode: "ai", n: 15, human: R.BLACK });
  check(M.actor(g) === "human", "the player with Black does not start");
  const moves = [112, 113, 98, 99];
  moves.forEach((i, k) => {
    check(M.actor(g) === (k % 2 ? "ai" : "human"), `move ${k}: the wrong side acts`);
    M.play(g, i);
  });
  check(M.undo(g) === 2 && g.moves.length === 2 && M.actor(g) === "human", "Undo did not take back two moves");
  check(M.undo(g) === 2 && g.moves.length === 0 && !M.canUndo(g), "Undo did not go back to the start");
  check(g.undos === 2, "Undo is not counted");

  const w = M.createGame({ mode: "ai", n: 15, human: R.WHITE });
  check(M.actor(w) === "ai", "the computer with Black does not start");
  M.play(w, 112);
  check(!M.canUndo(w), "Undo can take back the computer's first stone");
  M.play(w, 113);
  M.play(w, 128);
  check(M.undo(w) === 2 && w.moves.length === 1 && M.actor(w) === "human", "Undo as White");

  // The player's winning move undone: the game goes on, and stays counted.
  const v = M.createGame({ mode: "ai", n: 15, human: R.BLACK });
  for (const i of [at(15, 3, 7), at(15, 3, 9), at(15, 4, 7), at(15, 4, 9), at(15, 5, 7), at(15, 5, 9)]) M.play(v, i);
  M.play(v, at(15, 6, 7));
  M.play(v, at(15, 12, 12));
  const r = M.play(v, at(15, 7, 7));
  check(r.ok && v.result && v.result.winner === R.BLACK && v.result.line.length === 5, "the five does not win");
  check(M.phase(v) === "over" && !M.play(v, 0).ok, "a move after the end is allowed");
  v.counted = true;
  check(M.undo(v) === 1 && !v.result && v.counted, "Undo after a win");
}

// ---- replay: the board after each move
{
  const g = M.createGame({ mode: "duo", n: 11 });
  const seq = [60, 61, 49, 71, 38, 27, 50, 72];
  const boards = [];
  for (const i of seq) {
    boards.push(Array.from(M.cellsOf(g)).join(""));
    M.play(g, i);
  }
  boards.push(Array.from(M.cellsOf(g)).join(""));
  let ok = true;
  for (let k = 0; k <= seq.length; k++) if (Array.from(M.cellsOf(g, k)).join("") !== boards[k]) ok = false;
  check(ok, "replay: the board after a move differs from the board when it was played");
}

// ---- saving and reading back
{
  const g = M.createGame({ mode: "ai", n: 19, level: 3, rule: "renju", opening: "pro", human: R.WHITE });
  for (const i of [180, 181, at(19, 12, 9), at(19, 10, 10)]) check(M.play(g, i).ok, `save: move ${i} refused`);
  g.hints = 2;
  g.seconds = 95;
  const back = roundTrip(g);
  check(same(M.snapshot(back), M.snapshot(g)), "save: the game reads back different");
  const bad = M.snapshot(g);
  bad.moves = [180, 181, 181, at(19, 3, 3)];
  const cut = M.normGame(bad);
  check(cut && cut.moves.length === 2, "save: a damaged move list is not cut at its first bad move");
  const odd = M.normGame({ moves: [-1, 1e9], n: 7, rule: "?", level: 99, mode: "x" });
  check(odd && odd.n === 15 && odd.rule === "free" && odd.level === 3 && odd.mode === "ai", "save: odd fields");
  check(odd.moves.length === 0, "save: moves off the board kept");
  check(M.normGame(null) === null && M.normGame({}) === null, "save: no game read as one");
  // A finished game reads back finished, with its line.
  const f = M.createGame({ mode: "duo", n: 11 });
  for (const i of [at(11, 1, 1), at(11, 1, 2), at(11, 2, 1), at(11, 2, 2), at(11, 3, 1), at(11, 3, 2)]) M.play(f, i);
  M.play(f, at(11, 4, 1));
  M.play(f, at(11, 4, 2));
  M.play(f, at(11, 5, 1));
  const fb = roundTrip(f);
  check(fb.result && fb.result.winner === R.BLACK && fb.result.line.length === 5, "save: a finished game");
}

// ---- the swap opening
{
  const g = M.createGame({ mode: "ai", n: 15, opening: "swap", human: R.BLACK });
  check(g.opener === "human" && M.phase(g) === "swapPlace", "swap: the player who opens does not place");
  for (const i of [112, 113, 98]) {
    check(M.actor(g) === "human", "swap: the opener does not place all three stones");
    M.play(g, i);
  }
  check(M.phase(g) === "swapChoose" && M.actor(g) === "ai", "swap: the computer does not choose");
  check(!M.play(g, 0).ok, "swap: a stone before the colours are chosen");
  check(M.undo(g) === 1 && M.phase(g) === "swapPlace", "swap: Undo before the choice");
  M.play(g, 98);
  M.chooseColors(g, R.BLACK); // the computer took White
  check(M.phase(g) === "play" && M.actor(g) === "ai", "swap: White (the computer) does not move next");
  M.play(g, 99);
  check(M.actor(g) === "human", "swap: the player's turn");
  M.play(g, 140);
  check(M.undo(g) === 1 && g.moves.length === 4 && M.phase(g) === "play", "swap: Undo of an unanswered move");
  check(!M.canUndo(g), "swap: the settled opening can be taken back");
  const back = roundTrip(g);
  check(same(M.snapshot(back), M.snapshot(g)), "swap: the game reads back different");

  const a = M.createGame({ mode: "ai", n: 15, opening: "swap", human: R.WHITE });
  check(a.opener === "ai" && M.actor(a) === "ai", "swap: the computer does not open");
  for (const i of [112, 113, 98]) M.play(a, i);
  check(M.actor(a) === "human", "swap: the player does not choose");
  M.chooseColors(a, R.WHITE);
  check(M.actor(a) === "human" && M.toMove(a) === R.WHITE, "swap: taking White does not move next");

  const d = M.createGame({ mode: "duo", n: 15, opening: "swap" });
  for (const i of [112, 113, 98]) M.play(d, i);
  check(M.phase(d) === "play", "swap for two: the game does not go on after three stones");
  check(M.undo(d) === 1 && M.phase(d) === "swapPlace", "swap for two: Undo back into the opening");
}

// ---- a puzzle: the position comes first, then the moves
{
  const g = M.createGame({ mode: "puzzle", n: 15, setup: { b: [112, 113], w: [127] }, first: R.WHITE, human: R.WHITE });
  check(M.toMove(g) === R.WHITE && M.actor(g) === "human", "puzzle: White does not move first");
  check(M.cellsOf(g)[113] === R.BLACK && M.cellsOf(g)[127] === R.WHITE, "puzzle: the position");
  M.play(g, 128);
  M.play(g, 129);
  check(M.undo(g) === 2 && g.moves.length === 0, "puzzle: Undo");
  check(!M.play(g, 112).ok, "puzzle: a stone on the position's own");
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`game: ok (${count} checks)`);
