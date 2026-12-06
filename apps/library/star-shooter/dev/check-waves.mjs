// Proves the waves and bosses fair as data, without playing them (Node 22):
//  - every sector has at least ten waves and a boss that exists; every creature lives in some sector;
//  - every group spawns off the field, in the entry band above it or beside it (never inside the visible field, never
//    far away), shows on the field within 3 s and leaves it within 30 s, so every wave has an end (at most 45 s);
//  - every hazard is within its limits: rocks of a size and speed, lanes that warn at least LANE_MIN_WARN, currents
//    under CURRENT_MAX; rewards are known;
//  - creatures' shots are under MAX_SHOT_SPEED even on hard, and come at most every second;
//  - every boss: phases end at falling health down to 0, each phase fires, every pattern's part exists and is not
//    broken off by then, walls leave a gap of WALL_MIN_HOLE, lanes warn; every part stays on the field and above
//    BOSS_FLOOR through three rounds of each phase's movement;
//  - the same holds for 200 endless waves of three seeds and the daily runs of a whole year, which are the same for
//    the same date and differ between dates.
// Run: node dev/check-waves.mjs

import {
  W,
  H,
  DIFFS,
  MAX_SHOT_SPEED,
  LANE_MIN_WARN,
  CURRENT_MAX,
  WALL_MIN_HOLE,
  BOSS_FLOOR,
} from "../package/js/game/consts.mjs";
import { PATHS, pathSpan } from "../package/js/game/paths.mjs";
import { ENEMIES, ROCK } from "../package/js/game/enemies.mjs";
import { BOSSES, bossMove } from "../package/js/game/bosses.mjs";
import { SECTORS, REWARDS } from "../package/js/game/sectors.mjs";
import { endlessWave, dailyPlan } from "../package/js/game/gen.mjs";
import { addDays } from "../package/js/core/dates.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
let groupsSeen = 0;
let longest = 0;

function checkWave(wv, where) {
  check(Array.isArray(wv.groups) && wv.groups.length >= 1, `${where}: no groups`);
  check(wv.next >= 2 && wv.next <= 14, `${where}: next ${wv.next}`);
  check(wv.reward === null || REWARDS.includes(wv.reward), `${where}: reward ${wv.reward}`);
  let end = 0;
  wv.groups.forEach((g, gi) => {
    groupsSeen++;
    const w = `${where} group ${gi + 1} (${g.e})`;
    const def = ENEMIES[g.e];
    check(Boolean(def), `${w}: no such creature`);
    check(Boolean(PATHS[g.path]), `${w}: no path ${g.path}`);
    check(Number.isInteger(g.n) && g.n >= 1 && g.n <= 16, `${w}: n ${g.n}`);
    check(g.n === 1 || g.gap >= 0.1, `${w}: gap ${g.gap}`);
    check(g.at >= 0 && g.at <= 8, `${w}: at ${g.at}`);
    if (!def || !PATHS[g.path]) return;
    for (let k = 0; k < g.n; k++) {
      const p = Object.assign({}, g.p, {
        x0: (g.p.x + (g.p.dx || 0) * k) * W,
        y0: (g.p.y === undefined ? -0.05 : g.p.y) * H,
      });
      const inside = p.x0 > 0 && p.x0 < W && p.y0 > 0 && p.y0 < H;
      const band = p.x0 >= -0.08 * W && p.x0 <= 1.08 * W && p.y0 >= -0.1 * H && p.y0 <= 0.45 * H;
      check(
        !inside && band,
        `${w} member ${k + 1}: spawns at ${Math.round(p.x0)}, ${Math.round(p.y0)}, outside the entry band`,
      );
      const span = pathSpan(g.path, p, def.r);
      check(!span.broken, `${w}: the path gives no position`);
      check(span.enter <= 3, `${w} member ${k + 1}: shows on the field after ${span.enter} s`);
      check(span.exit <= 30, `${w} member ${k + 1}: never leaves the field (${span.exit})`);
      end = Math.max(end, g.at + k * g.gap + span.exit);
    }
  });
  for (const h of wv.haz || []) {
    const w = `${where} hazard ${h.k}`;
    check(h.at >= 0 && h.at <= 10, `${w}: at ${h.at}`);
    if (h.k === "rock") {
      check(h.r >= ROCK.minR && h.r <= ROCK.maxR, `${w}: size ${h.r}`);
      check(h.v > 20 && Math.hypot(h.v, h.vx || 0) <= ROCK.maxV, `${w}: speed ${h.v}`);
      check(h.x >= 0.05 && h.x <= 0.95 && h.y < 0, `${w}: starts at ${h.x}, ${h.y}`);
    } else if (h.k === "lane") {
      check(h.warn >= LANE_MIN_WARN && h.live <= 1 && h.w <= 60 && h.x > 0 && h.x < 1, `${w}: ${JSON.stringify(h)}`);
    } else if (h.k === "current") {
      check(
        Math.abs(h.fx) <= CURRENT_MAX && h.dur <= 10 && h.y0 >= 0.2 && h.y1 <= 0.8 && h.y0 < h.y1,
        `${w}: ${JSON.stringify(h)}`,
      );
    } else check(false, `${w}: unknown hazard`);
  }
  check(end <= 45, `${where}: lasts ${Math.round(end)} s`);
  longest = Math.max(longest, end);
}

// ---- creatures
const living = new Set();
for (const [key, def] of Object.entries(ENEMIES)) {
  const f = def.fire || def.burst;
  if (f) {
    check(f.v * DIFFS.hard.shot <= MAX_SHOT_SPEED, `${key}: shots at ${f.v * DIFFS.hard.shot} on hard`);
    if (def.fire) check(def.fire.every >= 1 && def.fire.first >= 0.8, `${key}: fires too soon or too often`);
  }
  check(def.hp > 0 && def.r >= 8 && def.score > 0 && def.shards >= 1, `${key}: numbers`);
}

// ---- sectors
SECTORS.forEach((s, si) => {
  check(s.waves.length >= 10, `sector ${si + 1}: ${s.waves.length} waves`);
  check(Boolean(BOSSES[s.boss]), `sector ${si + 1}: no boss ${s.boss}`);
  s.waves.forEach((wv, wi) => {
    checkWave(wv, `sector ${si + 1} wave ${wi + 1}`);
    for (const g of wv.groups) living.add(g.e);
  });
});
for (const key of Object.keys(ENEMIES)) check(living.has(key), `${key} lives in no sector`);

// ---- bosses
for (const [key, def] of Object.entries(BOSSES)) {
  check(def.hp > 0 && def.shards > 0 && def.score > 0, `${key}: numbers`);
  let prev = 1;
  def.phases.forEach((ph, pi) => {
    check(ph.until < prev, `${key} phase ${pi + 1}: ends at ${ph.until}, not below ${prev}`);
    prev = ph.until;
    check(ph.patterns.length >= 1, `${key} phase ${pi + 1}: fires nothing`);
    for (const f of ph.patterns) {
      const w = `${key} phase ${pi + 1} ${f.p}`;
      check(f.every >= 0.2 && f.first >= 0.5, `${w}: every ${f.every}, first ${f.first}`);
      if (f.from) {
        const part = def.parts.find((p) => p.id === f.from);
        check(Boolean(part), `${w}: no part ${f.from}`);
        check(!part || part.breakAt === undefined || part.breakAt > pi, `${w}: part ${f.from} is broken off by then`);
      }
      if (f.v) check(f.v * DIFFS.hard.shot <= MAX_SHOT_SPEED, `${w}: shots at ${f.v * DIFFS.hard.shot} on hard`);
      if (f.p === "wall") check(f.hole >= WALL_MIN_HOLE && f.step >= 18, `${w}: gap ${f.hole}`);
      if (f.p === "lane") check(f.warn >= LANE_MIN_WARN && f.w <= 60 && f.live <= 1, `${w}: ${JSON.stringify(f)}`);
      if (f.p === "spawn") check(Boolean(ENEMIES[f.e]) && f.n <= 6 && f.every >= 4, `${w}: ${JSON.stringify(f)}`);
      if (!["aimed", "ring", "spiral", "down", "wall", "lane", "spawn"].includes(f.p))
        check(false, `${w}: unknown pattern`);
    }
    // Movement: every part on the field and above the floor (lagging parts follow the centre's track).
    let worst = "";
    for (let t = 0; t <= ph.move.per * 3; t += 0.05) {
      const [cx, cy] = bossMove(ph.move, t, def.y);
      for (const p of def.parts) {
        const x = cx + p.x;
        const y = cy + p.y;
        if (x - p.r * 0.5 < 0 || x + p.r * 0.5 > W || y + p.r > BOSS_FLOOR || y - p.r < -40)
          worst = `${p.id} at ${Math.round(x)}, ${Math.round(y)}`;
      }
    }
    check(!worst, `${key} phase ${pi + 1}: leaves the space it may use (${worst})`);
  });
  check(prev === 0, `${key}: the last phase does not end at 0`);
}

// ---- endless and daily
for (const seed of [1, 77, 4242])
  for (let i = 0; i < 200; i++) checkWave(endlessWave(seed, i), `endless seed ${seed} wave ${i + 1}`);
const days = new Set();
let day = "2026-01-01";
for (let i = 0; i < 366; i++) {
  const plan = dailyPlan(day);
  check(JSON.stringify(plan) === JSON.stringify(dailyPlan(day)), `daily ${day}: not the same twice`);
  check(
    plan.waves.length === 12 && Boolean(BOSSES[plan.boss]),
    `daily ${day}: ${plan.waves.length} waves, boss ${plan.boss}`,
  );
  plan.waves.forEach((wv, wi) => checkWave(wv, `daily ${day} wave ${wi + 1}`));
  days.add(JSON.stringify(plan));
  day = addDays(day, 1);
}
check(days.size >= 360, `only ${days.size} different daily runs in a year`);

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  if (problems.length > 40) console.error(`… and ${problems.length - 40} more`);
  process.exit(1);
}
console.log(`waves: ok (${checks} checks; ${groupsSeen} groups; the longest wave ${Math.round(longest)} s)`);
