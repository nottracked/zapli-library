// Checks the computer player without a browser (Node 22), in seeded matches of computer against computer:
//  - it never crosses the centre line and never moves its mallet faster than its level's top speed, on every table;
//  - it reacts with a human delay: for its reaction time after the puck changes course, it moves exactly as if the
//    puck had not changed;
//  - each strength wins more matches than the one below it, over many seeded matches with the sides swapped half
//    the time;
//  - it can be beaten: a simple scripted player (it waits in front of its goal and, when the puck comes to its half,
//    gets behind it and strikes it off a side wall) scores against the strongest level and wins some matches;
//  - matches between computers end on every table (nobody stalls the puck for good).
// Run: node dev/check-ai.mjs [--quick] [--verbose]

import * as T from "../package/js/game/table.mjs";
import * as M from "../package/js/game/match.mjs";
import { LEVELS, createAI, aiTarget, foldX } from "../package/js/game/ai.mjs";
import { makeRng } from "../package/js/core/rng.mjs";
import * as P from "../package/js/game/physics.mjs";

const QUICK = process.argv.includes("--quick");
const VERBOSE = process.argv.includes("--verbose");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond && problems.length < 30) problems.push(what);
};
const LIMIT = 120 * 60 * 15; // fifteen minutes of play at most

/** Plays a match to its end; `near` is a level or a function giving the near mallet's target each step. */
function play({ near, far, seed, table = "classic", target = 7, watch = null }) {
  const m = M.createMatch({
    mode: "target",
    target,
    opponent: "computer",
    level: far,
    nearLevel: typeof near === "number" ? near : null,
    seed,
    table,
  });
  const drive = typeof near === "function" ? near : null;
  for (let i = 0; i < LIMIT && m.phase !== "over"; i++) {
    const before = m.world.mallets.map((x) => [x.x, x.y]);
    M.stepMatch(m, drive ? { near: drive(m) } : null);
    M.drainEvents(m);
    if (watch) watch(m, before);
    if (m.phase === "goal") M.faceoff(m);
  }
  return m;
}

// ---- 1. its own half and its top speed, on every table
let worstSpeed = 0;
let pushed = 0;
for (const table of T.TABLES) {
  for (const [a, b] of [
    [3, 0],
    [1, 2],
  ]) {
    const m = play({
      near: a,
      far: b,
      seed: 77,
      table: table.key,
      target: QUICK ? 3 : 5,
      watch: (mm, before) => {
        if (mm.phase === "goal") return;
        mm.world.mallets.forEach((x, i) => {
          const lvl = x.side > 0 ? a : b;
          // Its own motion each step (a puck it pins against a wall may still push it back a little).
          const moved = Math.hypot(x.mvx, x.mvy) * M.STEP;
          const limit = LEVELS[lvl].vmax * M.STEP;
          worstSpeed = Math.max(worstSpeed, moved / limit);
          pushed = Math.max(pushed, Math.hypot(x.x - before[i][0], x.y - before[i][1]) - limit);
          check(
            moved <= limit * (1 + 1e-9),
            `${table.key}: the ${LEVELS[lvl].key} computer moved ${moved.toFixed(2)} units in a step (limit ${limit.toFixed(2)})`,
          );
          check(
            x.side > 0 ? x.y >= T.MID + x.r - 1e-9 : x.y <= T.MID - x.r + 1e-9,
            `${table.key}: the computer crossed the centre line`,
          );
        });
      },
    });
    check(
      m.phase === "over",
      `${table.key}: ${LEVELS[a].key} against ${LEVELS[b].key} never ended (${m.score.near}:${m.score.far})`,
    );
  }
}

// ---- 2. reaction time: a puck that changes course is seen late
for (let lvl = 0; lvl < LEVELS.length; lvl++) {
  const make = (turn) => {
    const w = P.createWorld(T.TABLES[0], {
      goals: { near: 64, far: 64 },
      mallets: [{ side: -1, r: T.MALLET_R, vmax: LEVELS[lvl].vmax }],
      pucks: 1,
    });
    const p = w.pucks[0];
    P.placePuck(w, p, 120, 420);
    p.vx = 300;
    p.vy = -900;
    const ai = createAI(lvl, -1, M.STEP);
    const rng = makeRng(9);
    const out = [];
    for (let s = 0; s < 60; s++) {
      if (s === 20 && turn) {
        p.vx = -800;
        p.vy = -400;
      }
      const t = aiTarget(ai, w, rng, M.STEP);
      out.push(`${t.x.toFixed(4)},${t.y.toFixed(4)}`);
      w.mallets[0].tx = t.x;
      w.mallets[0].ty = t.y;
      P.stepWorld(w, M.STEP, []);
    }
    return out;
  };
  const a = make(false);
  const b = make(true);
  const lag = Math.round(LEVELS[lvl].delay / M.STEP);
  const firstDiff = a.findIndex((v, i) => v !== b[i]);
  check(
    firstDiff >= 20 + lag - 1,
    `the ${LEVELS[lvl].key} computer reacted after ${firstDiff - 20} steps, sooner than its ${lag}`,
  );
  check(firstDiff >= 0 && firstDiff <= 20 + lag + 2, `the ${LEVELS[lvl].key} computer never reacted to the turn`);
}

// ---- 3. each strength beats the one below
const PAIRS = QUICK ? 5 : 30;
const winShare = [];
for (let k = 1; k < LEVELS.length; k++) {
  let wins = 0;
  let games = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  for (let s = 0; s < PAIRS; s++) {
    const a = play({ near: k, far: k - 1, seed: 1000 * k + s });
    const b = play({ near: k - 1, far: k, seed: 5000 * k + s });
    for (const [m, strong] of [
      [a, "near"],
      [b, "far"],
    ]) {
      games++;
      if (m.winner === strong) wins++;
      goalsFor += m.score[strong];
      goalsAgainst += m.score[strong === "near" ? "far" : "near"];
    }
  }
  winShare.push(
    `${LEVELS[k].key} beat ${LEVELS[k - 1].key} in ${wins} of ${games} (goals ${goalsFor}:${goalsAgainst})`,
  );
  check(wins / games >= 0.6, `${LEVELS[k].key} won only ${wins} of ${games} matches against ${LEVELS[k - 1].key}`);
  check(goalsFor > goalsAgainst, `${LEVELS[k].key} scored no more than ${LEVELS[k - 1].key}`);
}

// ---- 4. a scripted player against the strongest level
/**
 * A simple player: it sees everything a fifth of a second late, stands in front of its goal where the puck's line
 * crosses, and strikes a puck in its half at the side of the goal the computer leaves open, or off a side wall.
 */
function scripted() {
  const seen = [];
  let shot = 0;
  let striking = 0;
  return (m) => {
    const w = m.world;
    const me = w.mallets[0];
    seen.push({ pucks: w.pucks.map((p) => [p.x, p.y, p.vx, p.vy, p.live]), keeper: w.mallets[1].x });
    if (seen.length > 24) seen.shift();
    const live = seen[0].pucks.filter((p) => p[4]);
    if (!live.length) return { x: T.W / 2, y: T.H - 70 };
    const [px, py, vx, vy] = live.reduce((a, b) => (b[1] > a[1] ? b : a));
    const R = T.PUCK_R + me.r;
    if (py > T.MID + 10 && vy > -500) {
      // At the open side of the goal, or off the left or right wall (aimed at the goal's mirror image).
      const kind = shot % 3;
      const open = seen[0].keeper < T.W / 2 ? T.W / 2 + 46 : T.W / 2 - 46;
      const ax = kind === 0 ? open : kind === 1 ? 2 * T.PUCK_R - T.W / 2 : 2 * (T.W - T.PUCK_R) - T.W / 2;
      const hx = px + vx * 0.08;
      const hy = py + vy * 0.08;
      let dx = ax - hx;
      let dy = -40 - hy;
      const d = Math.hypot(dx, dy);
      dx /= d;
      dy /= d;
      const bx = hx - dx * (R + 8);
      const by = hy - dy * (R + 8);
      if (striking > 0) {
        striking--;
        return { x: hx + dx * 90, y: hy + dy * 90 };
      }
      if (me.y < hy) return { x: hx + (me.x < hx ? -R - 10 : R + 10), y: hy + R };
      if (Math.hypot(me.x - bx, me.y - by) < 14) {
        striking = 18;
        shot++;
        return { x: hx + dx * 90, y: hy + dy * 90 };
      }
      return { x: bx, y: by };
    }
    striking = 0;
    const x = vy > 40 ? foldX(px + (vx * (T.H - 70 - py)) / vy) : px;
    return { x: Math.max(T.W / 2 - 90, Math.min(T.W / 2 + 90, x)), y: T.H - 70 };
  };
}
let humanGoals = 0;
let humanWins = 0;
let cpuGoals = 0;
const HUMAN_GAMES = 10;
for (let s = 0; s < HUMAN_GAMES; s++) {
  const m = play({ near: scripted(), far: 3, seed: 900 + s });
  humanGoals += m.score.near;
  cpuGoals += m.score.far;
  if (m.winner === "near") humanWins++;
}
check(
  humanGoals >= HUMAN_GAMES,
  `the scripted player scored only ${humanGoals} goals in ${HUMAN_GAMES} matches against the strongest level`,
);
check(humanWins >= 1, `the scripted player never beat the strongest level in ${HUMAN_GAMES} matches`);

const summary = `${winShare.join("; ")}; the scripted player against ${LEVELS[3].key}: ${humanWins} of ${HUMAN_GAMES} won, goals ${humanGoals}:${cpuGoals}; fastest computer step ${(worstSpeed * 100).toFixed(0)} % of its limit (pushed back by a pinned puck at most ${pushed.toFixed(1)} units)`;
if (VERBOSE || problems.length) console.log(summary);
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`ai: ${problems.length} problems in ${checks} checks`);
  process.exit(1);
}
console.log(`ai: ok (${checks} checks; ${summary})`);
