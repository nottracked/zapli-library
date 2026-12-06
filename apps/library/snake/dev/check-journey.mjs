// Checks Journey without a browser (Node 22): every one of the 48 levels, built with its salt from data.mjs, is
// completed by the bot (the game's autopilot) and the bot earns its three stars, so the stated targets are reachable;
// the two-star target is easier than the three-star one; no level is a duplicate of another; each chapter brings in
// one new thing and its levels use nothing that has not been introduced yet; the start is free with room ahead;
// food spots, keys, the exit and numbered fruit are on free cells. --verbose prints each level as a picture.
// Run: node dev/check-journey.mjs [--verbose]

import { buildLevel, LEVEL_COUNT, levelShape, journeyStars, CHAPTERS, PER_CHAPTER } from "../package/js/game/levels.mjs";
import { JOURNEY_DATA } from "../package/js/game/data.mjs";
import { autoplay } from "./bot.mjs";

const verbose = process.argv.includes("--verbose");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const ORDER = ["walls", "exit", "portals", "keys", "stones", "survive", "order", "all"];
check(JOURNEY_DATA.length === LEVEL_COUNT && LEVEL_COUNT >= 40, `${JOURNEY_DATA.length} levels with data, ${LEVEL_COUNT} levels`);
const shapes = new Map();
let total = 0;
for (let i = 0; i < LEVEL_COUNT; i++) {
  const level = buildLevel(i);
  const c = level.cfg;
  const id = level.id;
  const shape = levelShape(level);
  check(!shapes.has(shape), `level ${id} is the same as level ${shapes.get(shape)}`);
  shapes.set(shape, id);
  const [two, three] = level.par;
  const survive = c.goal.kind === "survive";
  check(survive ? three > two && two >= 1 : three < two && three > 0, `level ${id}: star targets ${two}, ${three}`);
  const wall = new Set(c.walls);
  for (const s of c.snake.body) check(!wall.has(s), `level ${id}: the start is on a wall`);
  check(!wall.has(c.snake.body[0] - c.w) && !wall.has(c.snake.body[0] - 2 * c.w), `level ${id}: no room ahead of the start`);
  const things = [
    ...(c.food.spots || []),
    ...(c.food.fixed || []).map((f) => f.cell),
    ...c.keys.map((k) => k.cell),
    ...(c.exit != null ? [c.exit] : []),
    ...c.portals.flat(),
  ];
  for (const t of things) check(t >= 0 && t < c.w * c.h && !wall.has(t), `level ${id}: something on a wall or off the board (${t})`);
  // What the level uses must have been introduced by its chapter or an earlier one.
  const ch = level.chapter;
  const allowed = new Set(ORDER.slice(0, ch + 1));
  if (ch === 7) for (const k of ORDER) allowed.add(k);
  for (const e of level.elements) check(allowed.has(e), `level ${id} uses ${e} before its chapter`);
  if (i % PER_CHAPTER === 0) check(level.news === CHAPTERS[ch].news, `level ${id} does not introduce its chapter's ${CHAPTERS[ch].news}`);
  if (ch >= 1 && ch <= 6) check(level.elements.includes(ORDER[ch]), `level ${id} lacks its chapter's ${ORDER[ch]}`);

  const g = autoplay(c, 4000);
  check(g.won, `level ${id}: the bot did not complete it (${g.reason} after ${g.tick} steps)`);
  const stars = journeyStars(level, g);
  check(stars === 3, `level ${id}: the bot earned ${stars} stars (${survive ? `${g.eaten} plums` : `${g.tick} moves`}; target ${three})`);
  total += g.tick;
  if (verbose) {
    const rows = [];
    for (let y = 0; y < c.h; y++) {
      let row = "";
      for (let x = 0; x < c.w; x++) {
        const k = y * c.w + x;
        row += wall.has(k)
          ? "#"
          : c.snake.body[0] === k
            ? "S"
            : c.snake.body.includes(k)
              ? "s"
              : c.exit === k
                ? "E"
                : c.keys.some((q) => q.cell === k)
                  ? "k"
                  : c.gates.some((q) => q.cell === k)
                    ? "G"
                    : c.portals.flat().includes(k)
                      ? "O"
                      : c.hazards.some((hz) => hz.path.includes(k))
                        ? "-"
                        : (c.food.fixed || []).some((f) => f.cell === k)
                          ? String((c.food.fixed || []).find((f) => f.cell === k).n)
                          : ".";
      }
      rows.push(row);
    }
    console.log(`${id} ${level.pattern} ${c.goal.kind} ${JSON.stringify(c.goal)} bot ${g.tick} stars ${two}/${three}\n${rows.join("\n")}`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`journey: ok (${checks} checks; ${LEVEL_COUNT} levels completed by the bot with three stars, ${total} moves in all)`);
