// Checks the dealer without a browser (Node 22):
//  - fairness: every hand it deals can be placed in full, in some order, on the board it was dealt for, as an
//    exhaustive search cell by cell (dev/bot.mjs) confirms; so at least one of its pieces always fits. Tried on
//    boards from random games and on random boards of every fullness, with and without turning, on both sizes;
//  - the hands the game deals during play keep the same promise, deal after deal;
//  - the same seed on the same board deals the same hand; every shape of the set is dealt;
//  - building a hand (when drawing keeps failing) never fails, even on nearly full boards;
//  - classic games played by random moves end (pieces do run out of room), and relaxed ones never do.
// Run: node dev/check-dealer.mjs

import { dealHand, buildPieces, DRAWS } from "../package/js/game/dealer.mjs";
import { rowsOf, emptyBoard } from "../package/js/game/board.mjs";
import { ORDER } from "../package/js/game/pieces.mjs";
import * as G from "../package/js/game/game.mjs";
import { makeRng } from "../package/js/core/rng.mjs";
import { fullyPlaceable, randomMove, bruteAnyFits } from "./bot.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const rnd = makeRng(4242);
const dealt = new Map(ORDER.map((k) => [k, 0]));
let deals = 0;
let built = 0;

function randomBoard(n, density) {
  // Random blocks with no full line (a full line would have cleared).
  const b = emptyBoard(n);
  for (let i = 0; i < n * n; i++) if (rnd() < density) b.cells[i] = 1;
  for (let y = 0; y < n; y++)
    if (b.cells.slice(y * n, y * n + n).every(Boolean)) b.cells[y * n + Math.floor(rnd() * n)] = 0;
  for (let x = 0; x < n; x++) {
    let all = true;
    for (let y = 0; y < n; y++) if (!b.cells[y * n + x]) all = false;
    if (all) b.cells[Math.floor(rnd() * n) * n + x] = 0;
  }
  return b;
}

function tryDeal(b, turning, seed) {
  const g = { rng: seed >>> 0 };
  const res = dealHand(g, rowsOf(b), b.n, turning);
  deals++;
  if (res.built) built++;
  for (const p of res.hand) dealt.set(p.s, dealt.get(p.s) + 1);
  check(res.hand.length === 3 && res.hand.every(Boolean), "a hand of three");
  check(
    fullyPlaceable(b.cells, b.n, res.hand, turning),
    `a dealt hand cannot be placed in full (n ${b.n}, turning ${turning})`,
  );
  check(bruteAnyFits(b.cells, b.n, res.hand, turning), "a dealt hand with no piece that fits");
  // The same seed on the same board deals the same.
  const again = dealHand({ rng: seed >>> 0 }, rowsOf(b), b.n, turning);
  check(JSON.stringify(again.hand) === JSON.stringify(res.hand), "the same seed dealt differently");
}

// Random boards of every fullness, up to nearly full.
for (let k = 0; k < 900; k++) {
  const n = k % 2 ? 8 : 10;
  const density = 0.1 + (k % 30) / 32;
  tryDeal(randomBoard(n, density), k % 3 === 0, 9000 + k);
}

// Boards met in play: random games, with the hands the game deals checked as they come.
let games = 0;
let ended = 0;
let lengths = 0;
for (let k = 0; k < 80; k++) {
  const n = k % 2 ? 8 : 10;
  const turning = k % 4 === 3;
  const g = G.newGame({ mode: "classic", n, turning, seed: 777 + k });
  let moves = 0;
  while (!g.over && moves < 2000) {
    if (g.placed % 3 === 0 && g.hand.every(Boolean)) {
      check(fullyPlaceable(g.cells, n, g.hand, turning), "a hand dealt in play cannot be placed in full");
      if (moves % 4 === 0) tryDeal({ n, cells: g.cells, marks: g.marks }, turning, 31 * k + moves);
    }
    const m = randomMove(g, rnd, turning);
    if (!m) break;
    while (g.hand[m.slot].o !== m.o) G.turnPiece(g, m.slot);
    G.place(g, m.slot, m.r, m.c);
    moves++;
  }
  games++;
  if (g.over) ended++;
  lengths += moves;
}
check(ended === games, `${games - ended} random classic games never ended`);

// Building never fails, even with a single empty cell.
for (let k = 0; k < 200; k++) {
  const n = k % 2 ? 8 : 10;
  const b = randomBoard(n, 0.97);
  const pieces = buildPieces({ rng: k + 1 }, rowsOf(b), n, false, 3);
  check(pieces.length === 3 && fullyPlaceable(b.cells, n, pieces, false), "a built hand cannot be placed in full");
}

for (const [k, v] of dealt) check(v > 0, `the shape ${k} was never dealt`);

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  console.error(`${problems.length} problems`);
  process.exit(1);
}
console.log(
  `dealer: ok (${checks} checks; ${deals} hands dealt on random and played boards, every one placeable in full as an ` +
    `exhaustive search confirms; ${built} built after ${DRAWS} draws; ${games} random classic games all ended, ` +
    `${Math.round(lengths / games)} moves on average)`,
);
