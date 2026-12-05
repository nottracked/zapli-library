// Checks every level without a browser (Node 22):
//  - each of the 60 levels: a well-formed field that hangs from the ceiling, no pebble in the top row, room above the
//    line, a shot budget and star marks that make sense, and the bot clears it with the shots it gives, starting from
//    the level's own seed (the same bubbles a player gets);
//  - the daily level of every day of a year (--quick: 60 days) is well formed and cleared by the bot;
//  - endless play: the bot lasts at least the first wave on five runs.
// It prints, per world, the shots the bot needed against the budget and the stars it earned.
// Run: node dev/check-levels.mjs [--quick] [--verbose]

import * as G from "../package/js/game/game.mjs";
import * as H from "../package/js/game/hex.mjs";
import * as Rl from "../package/js/game/rules.mjs";
import { LEVELS, WORLDS, PER_WORLD } from "../package/js/game/levels.mjs";
import { makeDaily, roomBelow } from "../package/js/game/generate.mjs";
import { addDays, weekday } from "../package/js/core/dates.mjs";
import { play } from "./bot.mjs";

const quick = process.argv.includes("--quick");
const verbose = process.argv.includes("--verbose");
const problems = [];
const fail = (msg) => problems.push(msg);

function checkField(where, def) {
  if (!Array.isArray(def.rows) || !def.rows.length) return fail(`${where}: no rows`);
  def.rows.forEach((row, r) => {
    if (row.length !== H.COLS) fail(`${where}: row ${r} has ${row.length} cells`);
    row.forEach((k, c) => {
      if (k === null) return;
      if (!Rl.isFieldKind(k)) fail(`${where}: cell ${r},${c} holds ${k}`);
      if (c >= H.colsIn(def.shift, r)) fail(`${where}: cell ${r},${c} lies outside a narrow row`);
      if (k === Rl.PEBBLE && r === 0) fail(`${where}: a pebble in the top row can never come down`);
    });
  });
  const board = { rows: def.rows.map((row) => row.slice()), shift: def.shift, top: 0 };
  if (Rl.floating(board).length) fail(`${where}: bubbles hang in the air at the start`);
  if (Rl.countCells(board) !== def.count) fail(`${where}: count ${def.count} is not the field's`);
  if (!roomBelow(def, 3)) fail(`${where}: fewer than three rows between the field and the line`);
  if (!(def.stars[0] >= 1 && def.stars[1] > def.stars[0] && def.stars[1] < def.budget))
    fail(`${where}: star marks ${def.stars} for ${def.budget} shots`);
  if (!def.palette.length || !def.palette.every(Rl.isColour)) fail(`${where}: palette ${def.palette}`);
}

function botClears(where, def, mode) {
  const g = play(G.createGame({ mode, def }), def.budget + 5);
  if (g.phase !== "clear") {
    fail(
      `${where}: the bot did not clear it (${g.reason}, ${Rl.countCells(g)} bubbles left, ${g.shots}/${def.budget} shots)`,
    );
    return null;
  }
  return { used: g.shots, budget: def.budget, stars: g.starsWon, drops: g.drops };
}

// ---- the levels
const report = [];
for (const l of LEVELS) {
  checkField(`level ${l.id}`, l);
  const r = botClears(`level ${l.id}`, l, "level");
  if (r) report.push({ id: l.id, world: l.world, count: l.count, colours: l.palette.length, ...r });
  if (verbose && r)
    console.log(
      `${l.id} ${l.shape} ${l.count} bubbles, ${l.palette.length} colours: ${r.used}/${r.budget} shots, ${r.stars}★, ceiling ${r.drops}`,
    );
}
if (LEVELS.length !== WORLDS.length * PER_WORLD) fail(`${LEVELS.length} levels`);
for (let w = 0; w < WORLDS.length; w++) {
  const rs = report.filter((r) => r.world === w);
  if (!rs.length) continue;
  const used = rs.reduce((s, r) => s + r.used, 0);
  const budget = rs.reduce((s, r) => s + r.budget, 0);
  const stars = [1, 2, 3].map((n) => rs.filter((r) => r.stars === n).length);
  const bubbles = Math.round(rs.reduce((s, r) => s + r.count, 0) / rs.length);
  console.log(
    `world ${w + 1} (${WORLDS[w].key}): cleared ${rs.length}/${PER_WORLD}, ~${bubbles} bubbles, shots ${used}/${budget} (${Math.round((used / budget) * 100)}%), bot stars 1:${stars[0]} 2:${stars[1]} 3:${stars[2]}`,
  );
}

// ---- the daily levels
const start = "2026-12-01";
const days = quick ? 60 : 366;
let dailyCleared = 0;
for (let i = 0; i < days; i++) {
  const day = addDays(start, i);
  const def = makeDaily(day, weekday(day));
  checkField(`daily ${day}`, def);
  if (botClears(`daily ${day}`, def, "daily")) dailyCleared++;
}
console.log(`daily: the bot cleared ${dailyCleared} of ${days} days`);

// ---- endless
const waves = [];
for (let seed = 1; seed <= 5; seed++) {
  const g = play(G.createGame({ mode: "endless", seed: seed * 7919 }), 600);
  waves.push(g.endless.wave);
  if (g.endless.rows < G.ROWS_PER_WAVE) fail(`endless run ${seed}: the bot lasted only ${g.endless.rows} rows`);
}
console.log(`endless: the bot reached waves ${waves.join(", ")} (600 shots at most)`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`levels: ok (${LEVELS.length} levels and ${days} daily levels cleared by the bot)`);
