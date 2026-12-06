// Checks Puzzle without a browser (Node 22): every board has a solution, and the search finds no shorter one than the
// stated minimum (so it is the true minimum); the stored solution, played through the game itself, eats everything in
// exactly that many moves and earns three stars; the move limit leaves room; the plain greedy way is not already a
// best solution; no board repeats another, also turned or mirrored; the packs get harder.
// Run: node dev/check-puzzles.mjs

import { PUZZLES } from "../package/js/game/data.mjs";
import { puzzleCfg, puzzleLimit, puzzleStars, PUZZLE_PACKS } from "../package/js/game/modes.mjs";
import { createGame, move, player } from "../package/js/game/engine.mjs";
import { solve, greedy, canonical, LETTERS } from "./solver.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
check(PUZZLES.length >= 30, `only ${PUZZLES.length} puzzles`);
const canon = new Map();
const packMin = [];
for (const p of PUZZLES) {
  const r = solve(p, { maxDepth: p.min, maxStates: 3000000 });
  check(r && r.min === p.min, `puzzle ${p.id}: the search finds ${r ? r.min : "no solution"}, the data says ${p.min}`);
  const shorter = solve(p, { maxDepth: p.min - 1, maxStates: 3000000 });
  check(!shorter, `puzzle ${p.id}: a shorter solution exists (${shorter && shorter.min})`);
  // The stored solution, played through the game.
  const g = createGame(puzzleCfg(p));
  for (const ch of p.solution) move(g, LETTERS.indexOf(ch));
  check(g.over && g.won && g.tick === p.min, `puzzle ${p.id}: its solution does not win in ${p.min} moves through the game`);
  check(puzzleStars(p, g.tick, g.won) === 3, `puzzle ${p.id}: the minimum does not earn three stars`);
  check(puzzleStars(p, puzzleLimit(p), true) === 1 && puzzleLimit(p) > p.min + 2, `puzzle ${p.id}: the move limit`);
  // Running out of moves fails.
  const g2 = createGame(puzzleCfg(p));
  for (let i = 0; i < 200 && !g2.over; i++) move(g2, [1, 0, 3, 0][i % 4]);
  check(g2.over && !(g2.won && g2.tick > puzzleLimit(p)), `puzzle ${p.id}: the move limit does not end the game`);
  const gr = greedy(p);
  check(gr === -1 || gr > p.min, `puzzle ${p.id}: the plain greedy way is already a best solution`);
  const c = canonical(p);
  check(!canon.has(c), `puzzle ${p.id} repeats puzzle ${canon.get(c)}`);
  canon.set(c, p.id);
  const pack = Number(p.id.split("-")[0]) - 1;
  packMin[pack] = (packMin[pack] || []).concat(p.min);
  check(p.body.length >= 3 && !p.body.some((b) => p.walls.includes(b)), `puzzle ${p.id}: the snake`);
  check(!p.food.some((f) => p.walls.includes(f) || p.body.includes(f)), `puzzle ${p.id}: a plum on a wall or the snake`);
  void player;
}
check(packMin.length === PUZZLE_PACKS, `${packMin.length} packs`);
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
for (let i = 1; i < packMin.length; i++) check(avg(packMin[i]) > avg(packMin[i - 1]), `pack ${i + 1} is not harder than pack ${i}`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`puzzles: ok (${checks} checks; ${PUZZLES.length} boards, minimums proved by search)`);
