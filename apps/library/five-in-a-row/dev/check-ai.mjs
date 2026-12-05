// Checks the computer opponent and the puzzles without a browser (Node 22):
//  - on every size and at every strength it takes a five at once and blocks the other side's four;
//  - from the second strength up it stops an open three from becoming an open four;
//  - the two strongest find a win by fours in the puzzles, and their first move keeps the win;
//  - games on every size, under every rule and opening, never see an illegal move (renju's forbidden points
//    included), also with the swap opening's three stones and the choice of colour;
//  - every strength answers within its time on a busy 19 × 19 board;
//  - every puzzle is proved again: a sound position, no five on either side, and a win by exactly its fours.
// Run: node dev/check-ai.mjs [--quick]
import { chooseMove, solveFours, STRENGTHS, answer, swapOpening } from "../package/js/game/ai.mjs";
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";
import { PUZZLES, PUZZLE_SIZE } from "../package/js/game/puzzles.mjs";

const quick = process.argv.includes("--quick");
const problems = [];
let count = 0;
const check = (cond, what) => {
  count++;
  if (!cond) problems.push(what);
};
const at = (n, x, y) => y * n + x;
const now = () => performance.now();
function boardWith(n, black, white = []) {
  const cells = new Uint8Array(n * n);
  for (const [x, y] of black) cells[at(n, x, y)] = R.BLACK;
  for (const [x, y] of white) cells[at(n, x, y)] = R.WHITE;
  return cells;
}
const ask = (n, rule, cells, toMove, level, extra = {}) =>
  chooseMove({ n, rule, cells: Array.from(cells), toMove, level, seed: 7, ...extra });

/** Whether side c could make an open four (two points that each make five) with its next stone. */
function openFourNext(cells, n, c, rule) {
  for (let p = 0; p < n * n; p++) {
    if (cells[p]) continue;
    cells[p] = c;
    let k = 0;
    for (let q = 0; q < n * n && k < 2; q++) if (R.makesFive(cells, n, q, c, rule)) k++;
    cells[p] = 0;
    if (k >= 2) return true;
  }
  return false;
}

// ---- a five at once, the other side's four blocked, an open three stopped
for (const n of R.SIZES) {
  for (const rule of R.RULES) {
    for (let level = 0; level < STRENGTHS.length; level++) {
      const name = `${n}×${n} ${rule} ${STRENGTHS[level].id}`;
      // White: four from B5 to E5, A5 blocked; Black has a few loose stones.
      const win = boardWith(
        n,
        [
          [0, 4],
          [3, 6],
          [5, 6],
          [7, 8],
        ],
        [
          [1, 4],
          [2, 4],
          [3, 4],
          [4, 4],
        ],
      );
      check(ask(n, rule, win, R.WHITE, level).move === at(n, 5, 4), `${name}: misses its five`);
      // Black threatens five at F5; White must block there.
      const block = boardWith(
        n,
        [
          [1, 4],
          [2, 4],
          [3, 4],
          [4, 4],
        ],
        [
          [0, 4],
          [3, 6],
          [6, 6],
          [7, 8],
        ],
      );
      check(ask(n, rule, block, R.WHITE, level).move === at(n, 5, 4), `${name}: does not block a four`);
      if (level >= 1) {
        const m = Math.floor(n / 2);
        const three = boardWith(
          n,
          [
            [m - 1, m],
            [m, m],
            [m + 1, m],
          ],
          [
            [m, m + 2],
            [m + 2, m + 3],
          ],
        );
        const r = ask(n, rule, three, R.WHITE, level);
        check(r.move >= 0 && !three[r.move], `${name}: no answer to an open three`);
        three[r.move] = R.WHITE;
        check(!openFourNext(three, n, R.BLACK, rule), `${name}: lets an open three become an open four`);
      }
    }
  }
}

// ---- the puzzles: each proved again; the strongest levels find their wins
const parse = (n, text) => (text ? text.split(" ").map((t) => R.parseCoord(n, t)) : []);
PUZZLES.forEach((p, k) => {
  const n = PUZZLE_SIZE;
  const name = `puzzle ${k + 1}`;
  const b = parse(n, p.b);
  const w = parse(n, p.w);
  const all = b.concat(w);
  check(all.every((i) => i >= 0) && new Set(all).size === all.length, `${name}: points off the board or twice`);
  const mover = p.move === "b" ? R.BLACK : R.WHITE;
  check(b.length - w.length === (mover === R.BLACK ? 0 : 1), `${name}: the stone counts do not fit the side to move`);
  const cells = new Uint8Array(n * n);
  b.forEach((i) => (cells[i] = R.BLACK));
  w.forEach((i) => (cells[i] = R.WHITE));
  let five = false;
  for (const i of all) if (R.winningLine(cells, n, i, cells[i], "free")) five = true;
  check(!five, `${name}: already has five`);
  let threats = 0;
  for (let i = 0; i < n * n; i++) if (R.makesFive(cells, n, i, 3 - mover, "free")) threats++;
  check(threats === 0, `${name}: the other side threatens five`);
  const r = solveFours(n, "free", cells, mover, p.fours, 5000);
  check(r && r.depth === p.fours && p.fours >= 1, `${name}: no win by exactly ${p.fours} fours (${r && r.depth})`);
  if (quick && k % 4) return;
  for (const level of [2, 3]) {
    const t0 = now();
    const m = ask(n, "free", cells, mover, level).move;
    const ms = now() - t0;
    const after = cells.slice();
    after[m] = mover;
    const fivesAfter = [];
    for (let i = 0; i < n * n; i++) if (R.makesFive(after, n, i, mover, "free")) fivesAfter.push(i);
    let keeps = R.winningLine(after, n, m, mover, "free") !== null || fivesAfter.length >= 2;
    if (!keeps && fivesAfter.length === 1) {
      after[fivesAfter[0]] = 3 - mover;
      keeps = solveFours(n, "free", after, mover, 12, 5000) !== null;
    }
    check(keeps, `${name}: ${STRENGTHS[level].id} plays ${R.coord(n, m)}, which loses the win`);
    check(ms < STRENGTHS[level].ms * 1.25 + 60, `${name}: ${STRENGTHS[level].id} took ${Math.round(ms)} ms`);
  }
});

// ---- whole games: never an illegal move
function playGame(n, rule, opening, levels, maxPlies, seed, ms) {
  const g = M.createGame({ mode: "duo", n, rule, opening });
  const cells = M.cellsOf(g);
  if (opening === "swap") {
    for (const i of swapOpening(n, seed))
      check(M.play(g, i, cells).ok, `${n} ${rule} swap: the opening's stone refused`);
    const side = answer({ kind: "side", n, rule, cells: Array.from(cells) }).side;
    check(side === R.BLACK || side === R.WHITE, "swap: no colour chosen");
  }
  for (let ply = 0; ply < maxPlies && !g.result; ply++) {
    const req = M.aiRequest(g, levels[ply % 2], seed + ply);
    if (ms) req.ms = ms;
    const r = answer(req);
    const why = M.whyNot(g, cells, r.move);
    check(why === null, `${n}×${n} ${rule} ${opening}: move ${g.moves.length + 1} ${R.coord(n, r.move)}: ${why}`);
    if (why) break;
    M.play(g, r.move, cells);
  }
  return g;
}
const games = [];
for (const rule of R.RULES) {
  games.push([11, rule, "free"], [15, rule, "free"], [19, rule, "free"], [15, rule, "pro"], [15, rule, "longpro"]);
  games.push([15, rule, "swap"]);
}
let finished = 0;
games.forEach(([n, rule, opening], k) => {
  const g = playGame(n, rule, opening, [0, 1], quick ? 40 : 160, 100 + k, 60);
  if (g.result) finished++;
});
check(finished >= games.length / 2, `only ${finished} of ${games.length} games ended`);
// The strong levels under renju, Black included, for a while.
playGame(15, "renju", "free", [3, 2], quick ? 10 : 30, 900, 250);
playGame(15, "renju", "pro", [2, 3], quick ? 10 : 30, 901, 250);

// ---- time on a busy 19 × 19 board, every strength, both sides
{
  const g = playGame(19, "free", "free", [1, 1], 40, 77, 60);
  for (let level = 0; level < STRENGTHS.length; level++) {
    for (const side of [0, 1]) {
      const req = M.aiRequest(g, level, 3 + side);
      req.toMove = side ? R.WHITE : R.BLACK;
      const t0 = now();
      const r = answer(req);
      const ms = now() - t0;
      check(!M.cellsOf(g)[r.move], `19×19 ${STRENGTHS[level].id}: plays a taken point`);
      check(ms < STRENGTHS[level].ms * 1.25 + 60, `19×19 ${STRENGTHS[level].id}: took ${Math.round(ms)} ms`);
    }
  }
}

// ---- the swap opening's stones
for (const n of R.SIZES) {
  for (let seed = 0; seed < 12; seed++) {
    const s = swapOpening(n, seed);
    const c = (n - 1) / 2;
    const near = s.every((i) => Math.abs((i % n) - c) <= 2 && Math.abs(Math.floor(i / n) - c) <= 2);
    check(new Set(s).size === 3 && near, `${n}: swap opening ${s.map((i) => R.coord(n, i))}`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`computer and puzzles: ok (${count} checks, ${PUZZLES.length} puzzles)`);
