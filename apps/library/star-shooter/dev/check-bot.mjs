// Proves the game fair and beatable with bots that only steer (dev/bot.mjs; the ship fires by itself):
//  - normal: the steady bot plays the whole campaign, all five sectors and their bosses, in one run, and every hit it
//    takes was avoidable (dev/play.mjs says what that means: a safe place within reach 0.5 s before);
//  - normal: each sector on its own, started there, cleared without an unavoidable hit;
//  - easy: the clumsy bot clears the whole campaign;
//  - endless: the steady bot lives at least ENDLESS_MIN seconds on normal;
//  - the upgrade economy: an average run (the clumsy bot on normal from the first sector) brings home enough shards
//    for the cheapest upgrade, and all upgrades take at most RUNS_MAX average runs.
// Run: node dev/check-bot.mjs [--quick] [--verbose]

import { makeBot } from "./bot.mjs";
import { play, avoidable } from "./play.mjs";
import { TOTAL_COST, UPGRADES } from "../package/js/game/upgrades.mjs";
import { createRun, step, drainEvents, snapshot } from "../package/js/game/sim.mjs";

export const ENDLESS_MIN = 180;
export const RUNS_MAX = 14;

const VERBOSE = process.argv.includes("--verbose");
const QUICK = process.argv.includes("--quick");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const log = (...a) => VERBOSE && console.log(...a);
const t0 = Date.now();

// The judge of avoidable hits judges: a ship that never moves is hit, and each of those hits was avoidable; a ship
// closed in by a ring of shots at close range (which the game itself never fires) was not able to avoid it.
{
  const sim = createRun({ mode: "campaign", diff: "normal", seed: 2, sector: 2 });
  const ring = [];
  const judged = [];
  while (sim.t < 200 && judged.length < 6 && sim.phase !== "over") {
    if (sim.frame % 6 === 0) {
      ring.push([sim.frame, snapshot(sim)]);
      if (ring.length > 14) ring.shift();
    }
    step(sim, { active: true, x: 180, y: 560 });
    for (const ev of drainEvents(sim)) if (ev.type === "hit") judged.push(avoidable(ring, ev.frame));
  }
  check(judged.length >= 2, `a still ship was hit only ${judged.length} times`);
  check(judged.every(Boolean), `a still ship's hits judged unavoidable: ${JSON.stringify(judged)}`);
  const trap = createRun({ mode: "campaign", diff: "normal", seed: 2 });
  for (let i = 0; i < 140; i++) step(trap, { active: true, x: 180, y: 500 });
  drainEvents(trap);
  for (let k = 0; k < 48; k++) {
    const a = (Math.PI * 2 * k) / 48;
    const s = trap.shots.items[trap.shots.n++];
    Object.assign(s, {
      x: 180 + Math.cos(a) * 70,
      y: 500 + Math.sin(a) * 70,
      vx: -Math.cos(a) * 200,
      vy: -Math.sin(a) * 200,
      r: 6,
      look: "orb",
    });
  }
  const trapRing = [[trap.frame, snapshot(trap)]];
  let trapHit = -1;
  for (let i = 0; i < 60 && trapHit < 0; i++) {
    step(trap, { active: true, x: 180, y: 500 });
    for (const ev of drainEvents(trap)) if (ev.type === "hit") trapHit = ev.frame;
  }
  check(trapHit > 0 && !avoidable(trapRing, trapHit), "a ship closed in by a ring of shots was judged able to escape");
}

{
  const { sim, rec } = play({ mode: "campaign", diff: "normal", seed: 1 }, makeBot(), { avoid: true });
  log(
    "normal campaign",
    rec.end,
    "cleared",
    JSON.stringify(rec.cleared),
    "hits",
    rec.hits.length,
    "unavoidable",
    JSON.stringify(rec.unavoidable),
    "hull",
    sim.ship.hull,
    "score",
    sim.score,
    "shards",
    sim.shardsRun,
    "boss fights",
    JSON.stringify(rec.bossTimes),
    "level",
    sim.ship.level,
    sim.ship.weapon,
  );
  check(
    rec.end === "done" && rec.cleared.length === 5 && rec.bosses === 5,
    `normal: the steady bot did not clear the campaign (${rec.end}, ${rec.cleared.length} sectors, hits ${JSON.stringify(rec.hits)})`,
  );
  check(rec.unavoidable.length === 0, `normal: unavoidable hits ${JSON.stringify(rec.unavoidable)}`);
}
if (!QUICK) {
  for (let s = 0; s < 5; s++) {
    const { rec } = play({ mode: "campaign", diff: "normal", seed: 11 + s, sector: s }, makeBot({ seed: s }), {
      avoid: true,
      until: (sim) => sim.sector > s,
    });
    log(
      `normal sector ${s + 1}`,
      rec.end,
      JSON.stringify(rec.cleared),
      "hits",
      rec.hits.length,
      "unavoidable",
      rec.unavoidable.length,
    );
    check(
      rec.cleared.length >= 1,
      `normal: sector ${s + 1} on its own not cleared (${rec.end}, hits ${JSON.stringify(rec.hits)})`,
    );
    check(rec.unavoidable.length === 0, `normal: sector ${s + 1}: unavoidable hits ${JSON.stringify(rec.unavoidable)}`);
  }
}
{
  const { sim, rec } = play({ mode: "campaign", diff: "easy", seed: 3 }, makeBot({ clumsy: true, seed: 3 }));
  log("easy campaign, clumsy", rec.end, JSON.stringify(rec.cleared), "hits", rec.hits.length, "hull", sim.ship.hull);
  check(
    rec.end === "done",
    `easy: the clumsy bot did not clear the campaign (${rec.end} in sector ${sim.sector + 1}, ${rec.hits.length} hits)`,
  );
}
{
  const { sim, rec } = play({ mode: "endless", diff: "normal", seed: 5 }, makeBot({ seed: 5 }), {
    maxT: ENDLESS_MIN + 1,
  });
  log("endless", rec.end, Math.round(sim.t), "s, waves", sim.waveI, "bosses", rec.bosses, "hits", rec.hits.length);
  check(sim.t >= ENDLESS_MIN, `endless: the steady bot lived ${Math.round(sim.t)} s, under ${ENDLESS_MIN}`);
}
{
  // The clumsy bot on normal stands for an average run; every hit it takes must have been avoidable too.
  const runs = [];
  let judged = 0;
  for (const seed of [21, 22, 23]) {
    const { sim, rec } = play({ mode: "campaign", diff: "normal", seed }, makeBot({ clumsy: true, seed }), {
      avoid: true,
    });
    runs.push(sim.shardsRun);
    judged += rec.hits.length;
    log(
      "average run",
      seed,
      rec.end,
      "sector",
      sim.sector + 1,
      "shards",
      sim.shardsRun,
      "hits",
      rec.hits.length,
      "unavoidable",
      JSON.stringify(rec.unavoidable),
    );
    check(
      rec.unavoidable.length === 0,
      `normal, clumsy bot ${seed}: unavoidable hits ${JSON.stringify(rec.unavoidable)}`,
    );
  }
  check(judged >= 6, `the clumsy bot was hit only ${judged} times on normal: too few hits to judge`);
  const avg = runs.reduce((a, b) => a + b, 0) / runs.length;
  const cheapest = Math.min(...UPGRADES.map((u) => u.costs[0]));
  const need = Math.ceil(TOTAL_COST / avg);
  log("economy: average", Math.round(avg), "shards a run; all upgrades", TOTAL_COST, "=", need, "runs");
  check(
    avg >= cheapest,
    `an average run brings ${Math.round(avg)} shards, less than the cheapest upgrade (${cheapest})`,
  );
  check(need <= RUNS_MAX, `all upgrades take ${need} average runs, more than ${RUNS_MAX}`);
  check(need >= 4, `all upgrades take only ${need} average runs: the economy is too quick`);
}

if (!QUICK) {
  const { sim, rec } = play({ mode: "campaign", diff: "hard", seed: 9 }, makeBot({ seed: 9 }), { avoid: true });
  log(
    "hard campaign",
    rec.end,
    "sector",
    sim.sector + 1,
    JSON.stringify(rec.cleared),
    "hits",
    rec.hits.length,
    "unavoidable",
    JSON.stringify(rec.unavoidable),
  );
  check(rec.unavoidable.length === 0, `hard: unavoidable hits ${JSON.stringify(rec.unavoidable)}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`bots: ok (${checks} checks in ${Math.round((Date.now() - t0) / 1000)} s)`);
