// Development only (not shipped): makes package/js/game/puzzles.mjs. The computer plays games against itself on
// 15 × 15 (a few random stones near the centre to start, the easy and medium levels), and every position where the
// side to move can win by fours alone becomes a candidate: every move of the winner makes four in a row, so every
// answer is forced, until five. A position is kept when the side to move has no five already, the other side
// threatens none, and its shortest win needs the number of fours still wanted (1 to 4). dev/check-ai.mjs proves
// every puzzle again.
// Run: node dev/make-puzzles.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { chooseMove, solveFours } from "../package/js/game/ai.mjs";
import * as R from "../package/js/game/rules.mjs";
import { makeRng } from "../package/js/core/rng.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const n = 15;
const WANT = { 1: 10, 2: 16, 3: 14, 4: 8 };
const found = { 1: [], 2: [], 3: [], 4: [] };
const seen = new Set();
const complete = () => Object.keys(WANT).every((d) => found[d].length >= WANT[d]);
const fives = (cells, c) => {
  let k = 0;
  for (let i = 0; i < n * n; i++) if (R.makesFive(cells, n, i, c, "free")) k++;
  return k;
};

let games = 0;
for (let game = 0; game < 2000 && !complete(); game++) {
  games++;
  const rng = makeRng(5000 + game);
  const cells = new Uint8Array(n * n);
  let toMove = R.BLACK;
  const start = 2 + Math.floor(rng() * 3);
  for (let k = 0; k < start; k++) {
    let i;
    do i = (5 + Math.floor(rng() * 5)) * n + 5 + Math.floor(rng() * 5);
    while (cells[i]);
    cells[i] = toMove;
    toMove = 3 - toMove;
  }
  const levels = [rng() < 0.6 ? 0 : 1, rng() < 0.5 ? 0 : 1];
  for (let ply = 0; ply < 150; ply++) {
    let stones = 0;
    for (const c of cells) if (c) stones++;
    if (stones >= 10 && !fives(cells, toMove) && !fives(cells, 3 - toMove)) {
      const r = solveFours(n, "free", cells, toMove, 4, 4000);
      if (r && found[r.depth] && found[r.depth].length < WANT[r.depth]) {
        const key = cells.join("");
        if (!seen.has(key)) {
          seen.add(key);
          found[r.depth].push({ cells: cells.slice(), toMove, fours: r.depth, stones });
        }
      }
    }
    const m = chooseMove({
      n,
      rule: "free",
      cells: Array.from(cells),
      toMove,
      level: levels[ply % 2],
      seed: game * 131 + ply,
    });
    if (m.move < 0) break;
    cells[m.move] = toMove;
    if (R.winningLine(cells, n, m.move, toMove, "free")) break;
    toMove = 3 - toMove;
  }
}

const list = [];
for (const d of Object.keys(WANT)) list.push(...found[d].sort((a, b) => a.stones - b.stones));
const names = (cells, c) => {
  const out = [];
  for (let i = 0; i < n * n; i++) if (cells[i] === c) out.push(R.coord(n, i).toLowerCase());
  return out.join(" ");
};
const lines = list.map(
  (p) =>
    `  { b: "${names(p.cells, R.BLACK)}", w: "${names(p.cells, R.WHITE)}", move: "${p.toMove === R.BLACK ? "b" : "w"}", fours: ${p.fours} },`,
);
const text = `// Puzzles: in each position the side to move ("b" Black, "w" White) wins by fours alone. Every winning move makes
// four in a row with one point left to fill, so every answer is forced, until five. \`fours\` is how many fours the
// shortest win needs before the five. Made by dev/make-puzzles.mjs from games the computer played against itself;
// dev/check-ai.mjs proves each one again.

export const PUZZLE_SIZE = ${n};

export const PUZZLES = [
${lines.join("\n")}
];
`;
writeFileSync(join(here, "..", "package", "js", "game", "puzzles.mjs"), text);
console.log(
  `${list.length} puzzles from ${games} games: ${Object.keys(WANT)
    .map((d) => `${found[d].length} with ${d} fours`)
    .join(", ")}`,
);
