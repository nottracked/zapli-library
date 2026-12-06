// Proves the rules of a run without a browser (Node 22):
//  - the same seed and the same inputs give the same run, frame by frame; another seed gives another endless run;
//  - a run saved mid-wave and mid-boss (in the campaign, endless play and a daily run) and restored from its JSON goes
//    on exactly as the one that was not saved, also into the next sector;
//  - collisions: a shot at the ship hits, one a hair further does not; time without harm after a hit; a ward takes
//    the first hit; a lane harms only once it burns; rocks and creatures harm on touch; the boss's parts too;
//  - fairness by construction: no shot starts near the ship, low on the field or outside it;
//  - scoring: a creature's points times the streak's multiplier and the difficulty; a hit ends the streak; the tide
//    turns every shot to ten points and charges again from nothing;
//  - pick-ups: weapon capsules raise the level or switch weapon, past the top they give points; wards, wisps,
//    mending and charge; shards add to the run's haul;
//  - upgrades: costs, buying, what levels do, the total;
//  - the pools never pass their budgets, in heavy play and under a flood of shots.
// Run: node dev/check-sim.mjs

import * as S from "../package/js/game/sim.mjs";
import {
  W,
  H,
  DT,
  SHIP_R,
  MIN_FIRE_DIST,
  FIRE_ZONE_Y,
  BUDGET,
  DIFFS,
  INVULN_HIT,
  MAX_LEVEL,
  TIDE_FULL,
} from "../package/js/game/consts.mjs";
import { ENEMIES } from "../package/js/game/enemies.mjs";
import { UPGRADES, TOTAL_COST, buy, nextCost, effects, normLevels } from "../package/js/game/upgrades.mjs";
import { makeBot } from "./bot.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const same = (a, b) => JSON.stringify(S.snapshot(a)) === JSON.stringify(S.snapshot(b));

/** Plays `frames` steps with a bot, recording its inputs. */
function record(opts, frames, botOpts = {}) {
  const sim = S.createRun(opts);
  const bot = makeBot(botOpts);
  const inputs = [];
  for (let i = 0; i < frames && !["over", "done"].includes(sim.phase); i++) {
    if (sim.phase === "clear") S.nextSector(sim);
    const inp = bot(sim);
    inputs.push(inp);
    S.step(sim, inp);
    S.drainEvents(sim);
  }
  return { sim, inputs };
}
function replay(sim, inputs, from = 0) {
  for (let i = from; i < inputs.length; i++) {
    if (sim.phase === "clear") S.nextSector(sim);
    S.step(sim, inputs[i]);
    S.drainEvents(sim);
  }
  return sim;
}

// ---- the same seed and inputs, the same run
{
  const opts = { mode: "campaign", diff: "normal", seed: 4 };
  const { sim, inputs } = record(opts, 7000);
  check(same(sim, replay(S.createRun(opts), inputs)), "the same seed and inputs gave another campaign run");
  const e = record({ mode: "endless", diff: "normal", seed: 8 }, 4000);
  check(
    same(e.sim, replay(S.createRun({ mode: "endless", diff: "normal", seed: 8 }), e.inputs)),
    "endless: the same seed and inputs gave another run",
  );
  const other = replay(S.createRun({ mode: "endless", diff: "normal", seed: 9 }), e.inputs);
  check(!same(e.sim, other), "endless: another seed gave the same run");
}

// ---- save and resume, mid-wave and mid-boss
function saveResume(opts, test, what) {
  const { inputs } = record(opts, 26000);
  const sim = S.createRun(opts);
  let at = -1;
  for (let i = 0; i < inputs.length; i++) {
    if (sim.phase === "clear") S.nextSector(sim);
    if (test(sim)) {
      at = i;
      break;
    }
    S.step(sim, inputs[i]);
    S.drainEvents(sim);
  }
  check(at >= 0, `${what}: the moment never came`);
  if (at < 0) return;
  const saved = JSON.parse(JSON.stringify(S.snapshot(sim)));
  check(JSON.stringify(saved).length < 600000, `${what}: the save is ${JSON.stringify(saved).length} bytes`);
  const back = S.restoreRun(saved);
  check(Boolean(back) && same(sim, back), `${what}: the restored run is not the saved one`);
  if (!back) return;
  const end = Math.min(inputs.length, at + 2400);
  replay(sim, inputs.slice(0, end), at);
  replay(back, inputs.slice(0, end), at);
  check(same(sim, back), `${what}: the restored run went on differently`);
}
const midWave = (s) => s.phase === "waves" && s.waveI >= 3 && s.enemies.n >= 3 && s.shots.n >= 2;
const midBoss = (s) => s.boss && !s.boss.entering && s.boss.ph >= 1 && s.shots.n >= 6;
saveResume({ mode: "campaign", diff: "normal", seed: 31 }, midWave, "campaign mid-wave");
saveResume({ mode: "campaign", diff: "normal", seed: 31 }, midBoss, "campaign mid-boss");
saveResume(
  { mode: "campaign", diff: "normal", seed: 31, sector: 1 },
  (s) => midBoss(s) && s.boss.key === "coilwyrm",
  "the serpent mid-boss (parts that follow)",
);
saveResume(
  { mode: "campaign", diff: "normal", seed: 31 },
  (s) => s.sector === 1 && midWave(s),
  "after a cleared sector, mid-wave",
);
saveResume({ mode: "endless", diff: "normal", seed: 32 }, midWave, "endless mid-wave");
saveResume({ mode: "endless", diff: "normal", seed: 32 }, midBoss, "endless mid-boss");
saveResume({ mode: "daily", diff: "normal", seed: 1, day: "2026-12-05" }, midBoss, "daily mid-boss");
check(
  S.restoreRun(null) === null && S.restoreRun({ v: 2 }) === null && S.restoreRun({ v: 1, ship: {} }) === null,
  "a damaged save restores",
);

// ---- collisions
function fresh(diff = "normal") {
  const sim = S.createRun({ mode: "campaign", diff, seed: 3 });
  sim.phase = "waves";
  sim.waveI = 99; // no waves come
  sim.ship.x = 180;
  sim.ship.y = 500;
  sim.ship.tx = 180;
  sim.ship.ty = 500;
  return sim;
}
const still = { active: true, x: 180, y: 500 };
function shotAt(sim, x, y, r = 5, vx = 0, vy = 0) {
  const s = sim.shots.items[sim.shots.n++];
  Object.assign(s, { x, y, vx, vy, r, look: "orb" });
}
const hitsOf = (sim) => S.drainEvents(sim).filter((e) => e.type === "hit");
{
  const sim = fresh();
  sim.ship.level = 3;
  sim.chain = 30;
  shotAt(sim, 180, 500 - (5 + SHIP_R) + 0.4);
  S.step(sim, still);
  const h = hitsOf(sim);
  check(
    h.length === 1 && sim.ship.hull === 2 && sim.ship.level === 2 && sim.chain === 0,
    "a shot touching the ship hits: a hull lost, a level and the streak",
  );
  check(Math.abs(sim.ship.inv - (INVULN_HIT - 0)) < 0.02, `time without harm after a hit: ${sim.ship.inv}`);
  shotAt(sim, 180, 500);
  S.step(sim, still);
  check(hitsOf(sim).length === 0 && sim.ship.hull === 2, "a second shot during the time without harm hits");
  sim.shots.n = 0;
  for (let i = 0; i < 100; i++) S.step(sim, still);
  shotAt(sim, 180, 500 - (5 + SHIP_R) - 0.4);
  S.step(sim, still);
  check(hitsOf(sim).length === 0, "a shot a hair beyond the hit box hits");
}
{
  const sim = fresh();
  sim.ship.ward = true;
  shotAt(sim, 180, 500);
  S.step(sim, still);
  const h = hitsOf(sim);
  check(h.length === 1 && h[0].ward && sim.ship.hull === 3 && !sim.ship.ward, "a ward takes the first hit");
}
{
  const sim = fresh();
  sim.lanes.n = 1;
  Object.assign(sim.lanes.items[0], { x: 180, w: 40, t: 0, warn: 1, live: 0.6 });
  for (let i = 0; i < 55; i++) S.step(sim, still);
  check(hitsOf(sim).length === 0, "a lane harms while it only warns");
  for (let i = 0; i < 10; i++) S.step(sim, still);
  check(sim.ship.hull === 2, "a burning lane does not harm");
}
{
  const sim = fresh();
  sim.rocks.n = 1;
  Object.assign(sim.rocks.items[0], { x: 180, y: 470, vx: 0, vy: 60, r: 20, a: 0, va: 0 });
  for (let i = 0; i < 30; i++) S.step(sim, still);
  check(sim.ship.hull === 2, "a rock does not harm on touch");
}
{
  const sim = fresh();
  sim.enemies.n = 1;
  Object.assign(sim.enemies.items[0], {
    id: 5,
    type: "jelly",
    r: 14,
    wave: 0,
    path: "dive",
    p: { x0: 180, y0: 490, v: 0 },
    age: 0,
    hp: 50,
    max: 50,
    x: 180,
    y: 490,
    seen: true,
    flash: 0,
    fireT: 9,
    rate: 1,
    st: { a: 0 },
    burstLeft: 0,
    burstT: 0,
    spinLeft: 0,
    spinT: 0,
  });
  S.step(sim, still);
  check(sim.ship.hull === 2 && sim.enemies.items[0].hp < 50, "a creature does not harm on touch, or takes nothing");
}
{
  const sim = S.createRun({ mode: "campaign", diff: "normal", seed: 3 });
  const bot = makeBot();
  let boss = false;
  for (let i = 0; i < 20000 && !boss; i++) {
    S.step(sim, bot(sim));
    S.drainEvents(sim);
    boss = Boolean(sim.boss && !sim.boss.entering);
  }
  sim.ship.inv = 0;
  sim.ship.x = sim.boss.pos[1][0];
  sim.ship.y = sim.boss.pos[1][1];
  S.step(sim, { active: false });
  check(
    hitsOf(sim).some((e) => e.cause === "boss"),
    "the boss does not harm on touch",
  );
}

// ---- fairness by construction
{
  const sim = fresh();
  check(!S.canFire(sim, 180, 500 - MIN_FIRE_DIST + 1), "a shot may start close to the ship");
  check(S.canFire(sim, 180, 200), "a shot may not start far above the ship");
  check(
    !S.canFire(sim, 40, FIRE_ZONE_Y + 1) && !S.canFire(sim, -2, 100) && !S.canFire(sim, W + 2, 100),
    "a shot may start low or outside",
  );
  sim.phase = "outro";
  check(!S.canFire(sim, 180, 200), "a shot may start after the boss is down");
}

// ---- scoring
{
  check([0, 11, 12, 24, 84, 500].map(S.multOf).join() === "1,1,2,3,8,8", "the streak's multiplier");
  for (const diff of ["easy", "normal", "hard"]) {
    const sim = fresh(diff);
    sim.chain = 23; // the next kill is the 24th: ×3
    sim.enemies.n = 1;
    Object.assign(sim.enemies.items[0], {
      id: 5,
      type: "puffball",
      r: 15,
      wave: 0,
      path: "dive",
      p: { x0: 180, y0: 200, v: 0 },
      age: 0,
      hp: 0.5,
      max: 9,
      x: 180,
      y: 200,
      seen: true,
      flash: 0,
      fireT: 9,
      rate: 1,
      st: { a: 0 },
      burstLeft: 0,
      burstT: 0,
      spinLeft: 0,
      spinT: 0,
    });
    const before = sim.score;
    for (let i = 0; i < 30; i++) S.step(sim, still);
    const kill = S.drainEvents(sim).find((e) => e.type === "kill");
    const want = Math.round(ENEMIES.puffball.score * 3 * DIFFS[diff].score);
    check(
      kill && kill.pts === want && sim.score - before === want,
      `${diff}: a puffball at a streak of 24 scores ${kill && kill.pts}, not ${want}`,
    );
  }
  const sim = fresh();
  for (let k = 0; k < 30; k++) shotAt(sim, 20 + k * 10, 100, 5, 0, 10);
  sim.ship.charge = TIDE_FULL;
  const before = sim.score;
  S.step(sim, { ...still, tide: true });
  const ev = S.drainEvents(sim);
  check(
    sim.shots.n === 0 && sim.score - before === 300 && sim.ship.charge < 1,
    "the tide turns 30 shots into 300 points and spends its charge",
  );
  check(ev.some((e) => e.type === "tide") && sim.ship.inv > 1, "the tide gives a moment without harm");
  S.step(sim, { ...still, tide: true });
  check(
    S.drainEvents(sim).every((e) => e.type !== "tide"),
    "the tide goes off without its charge",
  );
}

// ---- pick-ups
{
  const sim = fresh();
  const cap = (a, b, age = 0) => ({ kind: "weapon", a, b, age, x: 0, y: 0, value: 0 });
  sim.ship.weapon = "needle";
  sim.ship.level = 2;
  S.applyPickup(sim, cap("needle", "fan"));
  check(sim.ship.weapon === "needle" && sim.ship.level === 3, "the same weapon raises the level");
  S.applyPickup(sim, cap("needle", "fan", 2.3));
  check(
    sim.ship.weapon === "fan" && sim.ship.level === 3,
    "a capsule gives what it shows (2.3 s in: the second offer)",
  );
  sim.ship.level = MAX_LEVEL;
  const sc = sim.score;
  S.applyPickup(sim, cap("fan", "lance"));
  check(sim.ship.level === MAX_LEVEL && sim.score - sc === 1000, "past the top level a capsule gives 1,000 points");
  sim.ship.ward = false;
  S.applyPickup(sim, { kind: "ward", x: 0, y: 0, value: 0 });
  const s2 = sim.score;
  S.applyPickup(sim, { kind: "ward", x: 0, y: 0, value: 0 });
  check(sim.ship.ward && sim.score - s2 === 500, "a ward, then a second gives 500 points");
  sim.ship.wisps = 0;
  for (let i = 0; i < 3; i++) S.applyPickup(sim, { kind: "wisp", x: 0, y: 0, value: 0 });
  check(sim.ship.wisps === 2, "at most two wisps");
  sim.ship.hull = 1;
  S.applyPickup(sim, { kind: "mend", x: 0, y: 0, value: 0 });
  check(sim.ship.hull === 2, "mending adds a hull");
  sim.ship.charge = 70;
  S.applyPickup(sim, { kind: "charge", x: 0, y: 0, value: 0 });
  check(sim.ship.charge === TIDE_FULL, "charge fills the tide by half, up to full");
  const sh = sim.shardsRun;
  S.applyPickup(sim, { kind: "shard", x: 0, y: 0, value: 7 });
  check(sim.shardsRun - sh === 7, "shards add to the haul");
}

// ---- upgrades
{
  check(TOTAL_COST === UPGRADES.reduce((s, u) => s + u.costs.reduce((a, b) => a + b, 0), 0), "the total cost");
  const l0 = normLevels(null);
  check(
    Object.values(l0).every((v) => v === 0),
    "no upgrades at first",
  );
  check(nextCost(l0, "hull") === 120 && buy(l0, 119, "hull") === null, "a level costs what it says, and not less");
  const b = buy(l0, 500, "hull");
  check(
    b && b.levels.hull === 1 && b.bank === 380 && l0.hull === 0,
    "buying spends the cost and leaves the old levels alone",
  );
  let lv = l0;
  let bank = TOTAL_COST;
  for (const u of UPGRADES) for (let i = 0; i < u.costs.length; i++) ({ levels: lv, bank } = buy(lv, bank, u.key));
  check(
    bank === 0 && UPGRADES.every((u) => nextCost(lv, u.key) === null && buy(lv, 1e9, u.key) === null),
    "everything bought at the total, then nothing more",
  );
  const e = effects(lv);
  const run = S.createRun({ mode: "campaign", diff: "normal", upgrades: lv });
  check(
    run.ship.hull === DIFFS.normal.hull + 3 && run.ship.level === 3 && run.ship.ward && run.ship.wisps === 1,
    "upgrades shape the ship at the start",
  );
  check(e.magnet > effects(l0).magnet && e.charge === 1.6 && e.shardMul === 1.2, "what the upgrades do");
  check(
    normLevels({ hull: 9, magnet: -1, wisp: 0.5 }).hull === 3 && normLevels({ magnet: -1 }).magnet === 0,
    "levels are cleaned up",
  );
}

// ---- the pools hold their budgets
{
  let worst = "";
  const watch = (sim) => {
    for (const [k, v] of Object.entries(S.poolSizes(sim)))
      if (v.n > v.cap || v.len !== v.cap) worst = `${k}: ${v.n} of ${v.cap}, ${v.len} made`;
  };
  for (const opts of [
    { mode: "campaign", diff: "hard", seed: 41 },
    { mode: "endless", diff: "hard", seed: 42 },
  ]) {
    const sim = S.createRun(opts);
    const bot = makeBot({ seed: 3 });
    for (let i = 0; i < 18000 && !["over", "done"].includes(sim.phase); i++) {
      if (sim.phase === "clear") S.nextSector(sim);
      S.step(sim, bot(sim));
      S.drainEvents(sim);
      watch(sim);
    }
  }
  const sim = fresh();
  for (let i = 0; i < 400; i++) {
    for (let k = 0; k < 30; k++) {
      if (sim.shots.n < sim.shots.cap) shotAt(sim, (k * 12) % W, 30, 5, 0, 20);
    }
    sim.ship.inv = 10;
    S.step(sim, still);
    watch(sim);
  }
  check(!worst, `a pool passed its budget: ${worst}`);
  check(BUDGET.shots >= 300 && BUDGET.enemies >= 40, "the budgets");
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`rules: ok (${checks} checks)`);
