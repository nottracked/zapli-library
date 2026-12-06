// Writes package/js/game/data.mjs: for each Journey level the first salt whose level the bot completes and the
// level's star targets from the bot's own run, and the Puzzle boards: generated from seeds, solved by search, kept
// only when the plain greedy way fails or is longer than the minimum, never two alike, in three packs from easy to
// hard. Run from the app's folder: node dev/make-data.mjs (a minute or two). The checks prove all of it again.

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildLevel, LEVEL_COUNT, levelShape } from "../package/js/game/levels.mjs";
import { autoplay } from "./bot.mjs";
import { solve, greedy, canonical } from "./solver.mjs";
import { makeRng, hashText } from "../package/js/core/rng.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "package", "js", "game", "data.mjs");

export function journeyPars(level, g) {
  if (level.cfg.goal.kind === "survive") {
    const three = Math.max(2, Math.floor(g.eaten * 0.6));
    return [Math.max(1, Math.floor(g.eaten * 0.3)), three];
  }
  const three = Math.ceil(g.tick * 1.25 + 6);
  return [Math.ceil(g.tick * 1.8 + 14), three];
}

const journey = [];
const shapes = new Set();
for (let i = 0; i < LEVEL_COUNT; i++) {
  let found = null;
  for (let salt = 0; salt < 200 && !found; salt++) {
    const level = buildLevel(i, salt);
    const shape = levelShape(level);
    if (shapes.has(shape)) continue;
    const g = autoplay(level.cfg, 3000);
    if (!g.won) continue;
    if (level.cfg.goal.kind !== "survive" && g.tick < 25) continue;
    shapes.add(shape);
    found = { salt, par: journeyPars(level, g), bot: level.cfg.goal.kind === "survive" ? g.eaten : g.tick };
  }
  if (!found) throw new Error(`level ${i + 1}: no salt works`);
  journey.push(found);
  process.stdout.write(`level ${i + 1}: salt ${found.salt}, bot ${found.bot}, par ${found.par}\n`);
}

// Puzzles.
const SPECS = [
  { w: 6, h: 6, food: 3, walls: [3, 6], len: 3, min: [8, 16] },
  { w: 6, h: 7, food: 4, walls: [4, 8], len: 3, min: [12, 22] },
  { w: 7, h: 7, food: 5, walls: [5, 10], len: 3, min: [16, 34] },
];
const puzzles = [];
const seenPuzzles = new Set();
for (let pack = 0; pack < 3; pack++) {
  const spec = SPECS[pack];
  const found = [];
  for (let seed = 0; found.length < 10 && seed < 20000; seed++) {
    const rng = makeRng(hashText(`snake-puzzle-${pack}-${seed}`));
    const pick = (n) => Math.floor(rng() * n);
    const { w, h } = spec;
    const walls = new Set();
    const nWalls = spec.walls[0] + pick(spec.walls[1] - spec.walls[0] + 1);
    while (walls.size < nWalls) walls.add(pick(w * h));
    // The snake: three cells in a straight line, facing a free cell.
    const x = 1 + pick(w - 2);
    const y = 2 + pick(h - 3);
    const body = [y * w + x, (y + 1) * w + x];
    if (y + 2 < h) body.push((y + 2) * w + x);
    else continue;
    if (body.some((c) => walls.has(c)) || walls.has((y - 1) * w + x)) continue;
    const free = [];
    for (let c = 0; c < w * h; c++) if (!walls.has(c) && !body.includes(c)) free.push(c);
    const food = [];
    while (food.length < spec.food) {
      const c = free.splice(pick(free.length), 1)[0];
      food.push(c);
    }
    const p = { w, h, walls: Array.from(walls).sort((a, b) => a - b), body, dir: 0, food: food.sort((a, b) => a - b) };
    const canon = canonical(p);
    if (seenPuzzles.has(canon)) continue;
    const r = solve(p, { maxDepth: spec.min[1], maxStates: 600000 });
    if (!r || r.min < spec.min[0]) continue;
    const gr = greedy(p);
    if (gr !== -1 && gr <= r.min) continue; // the plain greedy way already solves it at its best: no puzzle
    seenPuzzles.add(canon);
    found.push(Object.assign(p, { min: r.min, solution: r.solution, greedy: gr }));
  }
  found.sort((a, b) => a.min - b.min);
  found.forEach((p, i) => {
    p.id = `${pack + 1}-${i + 1}`;
    puzzles.push(p);
    process.stdout.write(`puzzle ${p.id}: ${p.w}×${p.h}, min ${p.min}, greedy ${p.greedy}\n`);
  });
}

const text =
  `// Written by dev/make-data.mjs; dev/check-journey.mjs and dev/check-puzzles.mjs prove every entry again.\n` +
  `// Journey: for each level, the salt its layout is built with and its star targets [two stars, three stars]\n` +
  `// (moves, or plums eaten for the levels where the snake holds on).\n` +
  `export const JOURNEY_DATA = [\n${journey.map((j) => `  { salt: ${j.salt}, par: [${j.par.join(", ")}] },`).join("\n")}\n];\n\n` +
  `// Puzzle boards: walls, the snake (head first), the plums, the fewest moves that eat them all and one such way\n` +
  `// (u, r, d, l), which the hint follows.\n` +
  `export const PUZZLES = [\n${puzzles
    .map(
      (p) =>
        `  { id: "${p.id}", w: ${p.w}, h: ${p.h}, walls: [${p.walls.join(", ")}], body: [${p.body.join(", ")}], dir: ${p.dir}, food: [${p.food.join(", ")}], min: ${p.min}, solution: "${p.solution}" },`,
    )
    .join("\n")}\n];\n`;
writeFileSync(out, text);
console.log(`wrote ${out}: ${journey.length} levels, ${puzzles.length} puzzles`);
