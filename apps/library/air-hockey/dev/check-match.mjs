// Checks the match rules, saving and the statistics without a browser (Node 22):
//  - first to a target: the match ends on the goal that reaches it, with the right winner, and nothing moves after;
//  - a goal: scored once, the play stops, and the faceoff gives the puck to the player who let the goal in;
//  - timed: the clock runs only while the puck is in play; time up with a lead ends the match; a draw goes to sudden
//    death (the next goal wins) or, with sudden death off, ends as a draw;
//  - practice never ends, has nobody at the far end, and its far half sends the puck back;
//  - a serve never lands on a mallet: wherever the mallets stand when a goal goes in, on every table, with the big
//    mallet too, the puck goes down on its serve line clear of them, no mallet moves, and nothing strikes the puck
//    until a player moves; a finger held still on the spot where the puck is served scores no goal but its first push
//    (it used to send the puck into a goal at every serve, without end); with nothing in the way the puck lands where
//    it always did;
//  - the comeback table widens the goal of whoever leads, one step a point, up to its widest;
//  - two pucks: both go back into play after a goal, one in each half;
//  - pause and resume: a match saved as JSON at any moment (in play, during a goal, in sudden death, against the
//    computer, with two pucks) comes back and goes on exactly as the original, step for step;
//  - a rally is the run of mallet hits that alternate between the two ends in one point: a player who never moves
//    has none longer than the computer's one hit, a player who only serves none longer than two, a mallet's second
//    touch in a row adds nothing, and two computers' long exchanges are counted;
//  - damaged saves come back as nothing; the statistics count wins, losses and draws by level, streaks, goals, the
//    fastest shot (the player's own), the longest rally, practice and two-player matches, and survive bad values.
// Run: node dev/check-match.mjs

import * as T from "../package/js/game/table.mjs";
import * as M from "../package/js/game/match.mjs";
import { placeMallet } from "../package/js/game/physics.mjs";
import { normSettings, normStats, recordMatch, matchOptions, kmh } from "../package/js/ui/records.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

/** Shoots the puck at a goal at once: `into` "far" (the near player scores) or "near". */
function shoot(m, into) {
  const p = m.world.pucks[0];
  p.x = T.W / 2;
  p.y = into === "far" ? 200 : T.H - 200;
  p.vx = 0;
  p.vy = into === "far" ? -2000 : 2000;
  for (const x of m.world.mallets) {
    x.x = x.tx = 40;
    x.y = x.ty = x.side > 0 ? T.H - 60 : 60;
  }
}

/** Steps until the phase changes or `n` steps have passed; returns the events. */
function run(m, n = 600) {
  const events = [];
  const start = m.phase;
  for (let i = 0; i < n && m.phase === start; i++) {
    M.stepMatch(m, { near: { x: 40, y: T.H - 60 }, far: { x: 40, y: 60 } });
    events.push(...M.drainEvents(m));
  }
  return events;
}

// ---- first to a target
{
  const m = M.createMatch({ mode: "target", target: 3, opponent: "human", seed: 5 });
  const goals = [];
  for (let g = 0; g < 3; g++) {
    if (m.phase === "goal") M.faceoff(m);
    shoot(m, "far");
    const ev = run(m);
    goals.push(ev.filter((e) => e.type === "score").length);
  }
  check(
    goals.every((n) => n === 1),
    `each goal was scored once (${goals})`,
  );
  check(m.phase === "over" && m.winner === "near" && m.score.near === 3, "first to 3 ends on the third goal");
  const snap = JSON.stringify(M.snapshot(m));
  for (let i = 0; i < 100; i++) M.stepMatch(m, { near: { x: 200, y: 400 } });
  check(JSON.stringify(M.snapshot(m)) === snap, "nothing moves after the match ended");
  check(!M.faceoff(m), "no faceoff after the end");
}
// ---- a goal and the faceoff
{
  const m = M.createMatch({ mode: "target", target: 7, opponent: "computer", level: 0, seed: 8 });
  check(m.world.pucks[0].y > T.MID, "against the computer the player has the first puck");
  shoot(m, "near");
  const ev = run(m);
  check(m.phase === "goal" && m.score.far === 1, "a goal into the near goal counts for the far player");
  check(ev.filter((e) => e.type === "goal").length === 1, "one goal event");
  const frozen = JSON.stringify(m.world.pucks);
  for (let i = 0; i < 60; i++) M.stepMatch(m, null);
  check(JSON.stringify(m.world.pucks) === frozen, "the play stops while the goal is shown");
  const frames = M.replayFrames(m);
  check(
    frames.length >= Math.min(45, m.steps) && frames.length <= M.REPLAY_STEPS,
    "the moments before the goal are kept for the replay",
  );
  check(frames[frames.length - 1].pucks[0].y > T.H - 30, "the replay ends at the goal");
  M.faceoff(m);
  check(m.phase === "play" && m.world.pucks[0].y > T.MID, "the player who let the goal in gets the puck");
  check(Math.hypot(m.world.pucks[0].vx, m.world.pucks[0].vy) === 0, "the served puck lies still");
  shoot(m, "far");
  run(m);
  M.faceoff(m);
  check(m.world.pucks[0].y < T.MID, "then the computer gets it after letting one in");
}
{
  const seeds = new Set();
  for (let s = 1; s < 40; s++) seeds.add(M.createMatch({ opponent: "human", seed: s }).serve);
  check(seeds.size === 2, "two players toss for the first puck");
}
// ---- timed
{
  const m = M.createMatch({ mode: "timed", seconds: 30, opponent: "human", seed: 2 });
  shoot(m, "far");
  run(m);
  const clock = m.clock;
  for (let i = 0; i < 200; i++) M.stepMatch(m, null);
  check(m.clock === clock, "the clock stops during a goal");
  M.faceoff(m);
  for (let i = 0; i < 120 && m.phase === "play"; i++) M.stepMatch(m, null);
  check(Math.abs(clock - m.clock - 1000) < 1, `a second of play takes a second off the clock (${clock - m.clock})`);
  m.clock = 5;
  M.stepMatch(m, null);
  check(m.phase === "over" && m.winner === "near", "time up with a lead ends the match");
}
for (const sudden of [true, false]) {
  const m = M.createMatch({ mode: "timed", seconds: 30, opponent: "computer", suddenDeath: sudden, seed: 4 });
  m.clock = 5;
  M.stepMatch(m, null);
  const ev = M.drainEvents(m);
  if (sudden) {
    check(
      m.phase === "play" && m.sudden && ev.some((e) => e.type === "sudden"),
      "a draw at time up goes to sudden death",
    );
    for (let i = 0; i < 600; i++) M.stepMatch(m, null);
    check(m.clock === 0 && m.phase === "play", "sudden death has no clock");
    shoot(m, "near");
    run(m);
    check(m.phase === "over" && m.winner === "far", "the next goal wins in sudden death");
  } else check(m.phase === "over" && m.winner === "draw", "without sudden death a draw at time up stands");
}
// ---- practice
{
  const m = M.createMatch({ mode: "practice", opponent: "computer", seed: 3 });
  check(m.world.mallets.length === 1 && m.opts.opponent === "none", "practice has nobody at the far end");
  for (let g = 0; g < 20; g++) {
    if (m.phase === "goal") M.faceoff(m);
    shoot(m, g % 4 === 3 ? "near" : "far");
    run(m);
  }
  check(m.phase === "goal" && m.score.near === 15 && m.score.far === 5, "practice keeps counting and never ends");
  M.faceoff(m);
  check(m.world.pucks[0].y > T.MID, "in practice the puck always comes back to the player");
  const p = m.world.pucks[0];
  p.x = 120;
  p.y = 150;
  p.vx = 0;
  p.vy = 0;
  for (let i = 0; i < 120 * 8 && p.y < T.MID; i++) M.stepMatch(m, null);
  check(p.y > T.MID, "a puck left in the empty far half slides back to the player");
}
// ---- the serve
{
  // A finger held still on the serve spot, or near it, for 30 s of practice: its first push may score, then nothing.
  for (const table of T.TABLES) {
    for (const [dx, dy] of [
      [0, 0],
      [0, -10],
      [10, 12],
      [-24, 6],
      [30, -20],
    ]) {
      const m = M.createMatch({ mode: "practice", table: table.key, seed: 3 });
      const at = { x: T.W / 2 + dx, y: T.MID + M.SERVE_OFF + dy };
      let goals = 0;
      for (let i = 0; i < 120 * 30; i++) {
        if (m.phase === "goal") M.faceoff(m);
        M.stepMatch(m, { near: at });
        goals += M.drainEvents(m).filter((e) => e.type === "score").length;
      }
      check(goals <= 1, `${table.key}: a finger held at the serve spot (${dx}, ${dy}) scored ${goals} goals in 30 s`);
    }
  }
}
{
  // Every place a mallet can stand when a goal goes in (a grid over its half; the other mallet mirrored), on every
  // table, for practice and two players, with the big mallet too.
  const found = { moved: 0, onMallet: 0, inWall: 0, onPuck: 0, offLine: 0, struck: 0 };
  let serves = 0;
  const kinds = [
    { mode: "practice" },
    { mode: "practice", bigNear: true },
    { opponent: "human" },
    { opponent: "human", bigNear: true },
  ];
  for (const table of T.TABLES) {
    for (const kind of kinds) {
      const m = M.createMatch({ ...kind, table: table.key, seed: 9 });
      for (const who of kind.mode === "practice" ? ["near"] : ["near", "far"]) {
        for (let gx = 0; gx <= T.W; gx += 9) {
          for (let gy = 0; gy <= T.MID; gy += 9) {
            // The match as a goal leaves it, with the mallets where they were when it went in.
            m.phase = "goal";
            m.serve = who;
            for (const p of m.world.pucks) p.live = false;
            for (const x of m.world.mallets)
              placeMallet(m.world, x, x.side > 0 ? gx : T.W - gx, x.side > 0 ? T.MID + gy : T.MID - gy);
            const before = m.world.mallets.map((x) => `${x.x},${x.y}`).join(" ");
            M.faceoff(m);
            serves++;
            if (m.world.mallets.map((x) => `${x.x},${x.y}`).join(" ") !== before) found.moved++;
            const pucks = m.world.pucks;
            for (const p of pucks) {
              const gap = Math.min(...m.world.mallets.map((x) => Math.hypot(p.x - x.x, p.y - x.y) - T.PUCK_R - x.r));
              if (!(gap >= M.SERVE_GAP - 1e-9)) found.onMallet++;
              if (T.wallDepth(m.world, m.world.bumpers, p.x, p.y, T.PUCK_R) > 1e-9) found.inWall++;
              if (Math.abs(Math.abs(p.y - T.MID) - M.SERVE_OFF) > 1e-9) found.offLine++;
            }
            if (pucks.length > 1 && Math.hypot(pucks[0].x - pucks[1].x, pucks[0].y - pucks[1].y) < 2 * T.PUCK_R - 1e-6)
              found.onPuck++;
            // A coarser grid also plays on with each finger held still where its mallet stands.
            if (gx % 27 === 0 && gy % 27 === 0) {
              const held = Object.fromEntries(
                m.world.mallets.map((x) => [x.side > 0 ? "near" : "far", { x: x.x, y: x.y }]),
              );
              const still = JSON.stringify(pucks.map((p) => [p.x, p.y]));
              let struck = false;
              for (let i = 0; i < 60; i++) {
                M.stepMatch(m, held);
                if (M.drainEvents(m).some((e) => e.type === "hit" || e.type === "goal")) struck = true;
              }
              if (struck || JSON.stringify(pucks.map((p) => [p.x, p.y])) !== still) found.struck++;
            }
          }
        }
      }
    }
  }
  check(
    Object.values(found).every((n) => n === 0),
    `of ${serves} serves: ${Object.entries(found)
      .map(([k, n]) => `${k} ${n}`)
      .join(", ")}`,
  );
  // With nothing in the way the puck lands where it always did: the middle of the serve line, or for two pucks in
  // one half, side by side across the middle.
  const one = M.createMatch({ mode: "practice", seed: 2 });
  check(one.world.pucks[0].x === T.W / 2 && one.world.pucks[0].y === T.MID + M.SERVE_OFF, "the serve spot");
  const two = M.createMatch({ mode: "practice", table: "twin", seed: 2 });
  check(
    two.world.pucks.map((p) => `${p.x},${p.y}`).join(" ") ===
      `${T.W / 2 + T.PUCK_R},${T.MID + M.SERVE_OFF} ${T.W / 2 - T.PUCK_R},${T.MID + M.SERVE_OFF}`,
    `two pucks in practice lie side by side (${two.world.pucks.map((p) => `${p.x},${p.y}`).join(" ")})`,
  );
}
// ---- the comeback table
{
  const table = T.tableByKey("comeback");
  const m = M.createMatch({ mode: "target", target: 15, opponent: "human", table: "comeback", seed: 1 });
  check(m.world.goals.near === table.goal && m.world.goals.far === table.goal, "the comeback goals start narrow");
  const widths = [];
  for (let g = 0; g < 6; g++) {
    if (m.phase === "goal") M.faceoff(m);
    shoot(m, "far");
    run(m);
    const next = M.nextGoals(m);
    M.faceoff(m);
    check(next.near === m.world.goals.near, "the goal widths drawn during a goal are the ones the faceoff sets");
    widths.push(m.world.goals.near);
    check(m.world.goals.far === table.goal, "the trailing player's goal stays narrow");
  }
  check(
    widths.join(",") === [1, 2, 3, 4, 5, 6].map((k) => Math.min(table.maxGoal, table.goal + table.widen * k)).join(","),
    `the leader's goal widens a step a point up to its widest (${widths})`,
  );
  check(
    T.goalHalves(table, { near: 2, far: 5 }).far === table.goal + 3 * table.widen,
    "the far player's goal widens when the far player leads",
  );
  check(T.goalHalves(T.tableByKey("classic"), { near: 9, far: 0 }).near === 66, "other tables keep their goals");
}
// ---- two pucks
{
  const m = M.createMatch({ mode: "target", target: 7, opponent: "human", table: "twin", seed: 6 });
  check(m.world.pucks.length === 2, "the two-puck table has two pucks");
  check(
    m.world.pucks.some((p) => p.y > T.MID) && m.world.pucks.some((p) => p.y < T.MID),
    "one puck in each half at the start",
  );
  shoot(m, "far");
  run(m);
  check(m.phase === "goal" && m.score.near === 1, "a goal with either puck counts once");
  M.faceoff(m);
  check(
    m.world.pucks.every((p) => p.live),
    "both pucks come back after a goal",
  );
  check(
    m.world.pucks.some((p) => p.y > T.MID) && m.world.pucks.some((p) => p.y < T.MID),
    "one in each half after a goal",
  );
}

// ---- pause and resume: exactly the same match
function scriptedInput(i) {
  const a = i * 0.031;
  return {
    near: { x: T.W / 2 + Math.sin(a) * 140, y: T.H - 120 + Math.cos(a * 1.7) * 90 },
    far: { x: T.W / 2 + Math.cos(a * 0.9) * 140, y: 120 + Math.sin(a * 1.3) * 90 },
  };
}
const CASES = [
  { opts: { mode: "target", target: 9, opponent: "computer", level: 3, seed: 11 }, at: 1700 },
  { opts: { mode: "target", target: 9, opponent: "human", table: "bumpers", seed: 12 }, at: 900 },
  { opts: { mode: "timed", seconds: 40, opponent: "computer", level: 1, table: "twin", seed: 13 }, at: 2500 },
  { opts: { mode: "timed", seconds: 20, opponent: "computer", level: 2, table: "comeback", seed: 14 }, at: 2600 },
  { opts: { mode: "practice", table: "classic", bigNear: true, seed: 15 }, at: 777 },
  { opts: { mode: "target", target: 5, opponent: "computer", level: 0, nearLevel: 3, seed: 16 }, at: 3100 },
];
let restored = 0;
for (const { opts, at } of CASES) {
  const a = M.createMatch(opts);
  const play = (m, from, n) => {
    for (let i = from; i < from + n; i++) {
      if (m.phase === "goal" && i % 97 === 0) M.faceoff(m);
      M.stepMatch(m, scriptedInput(i));
      M.drainEvents(m);
    }
  };
  play(a, 0, at);
  const saved = JSON.parse(JSON.stringify(M.snapshot(a)));
  const b = M.restoreMatch(saved);
  check(Boolean(b), `${opts.table || "classic"} ${opts.mode}: the saved match comes back`);
  if (!b) continue;
  check(JSON.stringify(M.snapshot(b)) === JSON.stringify(saved), `${opts.mode}: the restored match is the saved one`);
  play(a, at, 3000);
  play(b, at, 3000);
  const same = JSON.stringify(M.snapshot(a)) === JSON.stringify(M.snapshot(b));
  check(same, `${opts.table || "classic"} ${opts.mode} (${opts.opponent || ""}): the restored match went another way`);
  if (same) restored++;
}
{
  // Saved during a goal and during sudden death.
  const m = M.createMatch({ mode: "timed", seconds: 30, opponent: "computer", level: 2, seed: 21 });
  m.clock = 3;
  M.stepMatch(m, null);
  check(m.sudden, "sudden death for the save");
  const s1 = M.restoreMatch(JSON.parse(JSON.stringify(M.snapshot(m))));
  check(s1 && s1.sudden && s1.phase === "play" && s1.clock === 0, "a match saved in sudden death comes back in it");
  shoot(m, "far");
  run(m);
  const s2 = M.restoreMatch(JSON.parse(JSON.stringify(M.snapshot(m))));
  check(s2 && s2.phase === "over" && s2.winner === "near", "a match saved at its end comes back ended");
  const g = M.createMatch({ mode: "target", opponent: "human", seed: 22 });
  shoot(g, "near");
  run(g);
  const s3 = M.restoreMatch(JSON.parse(JSON.stringify(M.snapshot(g))));
  check(
    s3 && s3.phase === "goal" && M.faceoff(s3) && s3.phase === "play",
    "a match saved during a goal goes on to the faceoff",
  );
}
for (const bad of [
  null,
  {},
  { v: 2 },
  { v: 1, opts: {}, pucks: [], mallets: [] },
  { v: 1, opts: { table: "twin" }, pucks: [{}], mallets: [] },
]) {
  check(M.restoreMatch(bad) === null, `a damaged save comes back as nothing (${JSON.stringify(bad)})`);
}

// ---- the longest rally: mallet hits that alternate between the two ends in one point; a puck that bounces off a
// wall, a post or a mallet held still is no hit of it
{
  const home = { x: T.W / 2, y: T.H - 70 };
  /** Plays to the end (or 10 minutes) against the computer; `player(m, served)` aims the player's mallet. */
  const play = (level, seed, player) => {
    const m = M.createMatch({ mode: "target", target: 7, opponent: "computer", level, seed });
    // Only a puck served to the player is the player's to serve; after the player scores the computer serves.
    let served = m.serve !== "near";
    for (let i = 0; i < 120 * 600 && m.phase !== "over"; i++) {
      if (m.phase === "goal") {
        M.faceoff(m);
        served = m.serve !== "near";
      }
      M.stepMatch(m, { near: player(m, served), far: null });
      for (const e of M.drainEvents(m)) if (e.type === "hit" && e.side > 0) served = true;
    }
    return M.summary(m);
  };
  for (const level of [1, 3]) {
    const still = play(level, 30 + level, () => home);
    check(still.longest <= 1, `a player who never moves: longest rally ${still.longest}, at most 1 (level ${level})`);
    // Strikes the served puck once, goes home and rests there until the next serve.
    const serves = play(level, 40 + level, (m, served) => {
      const p = m.world.pucks[0];
      return !served && p.y > T.MID ? { x: p.x, y: p.y - 40 } : home;
    });
    check(serves.score.far >= 3, `the computer scores against a player who only serves (${serves.score.far})`);
    check(
      serves.longest <= 2,
      `a player who only serves: longest rally ${serves.longest}, at most 2 (the serve and the computer's shot), level ${level}`,
    );
  }
  // Two computers: every point's rally is at most one more than the times the hitting end changed, and long
  // exchanges are counted.
  const m = M.createMatch({ mode: "target", target: 15, opponent: "computer", level: 3, nearLevel: 3, seed: 51 });
  let sides = [];
  let bad = 0;
  let points = 0;
  for (let i = 0; i < 120 * 900 && m.phase !== "over"; i++) {
    if (m.phase === "goal") {
      M.faceoff(m);
      sides = [];
    }
    M.stepMatch(m, null);
    for (const e of M.drainEvents(m)) {
      if (e.type === "hit") sides.push(e.side);
      if (e.type === "score") {
        points++;
        const changes = sides.filter((s, k) => k > 0 && s !== sides[k - 1]).length;
        if (m.lastGoal.rally > changes + 1) bad++;
      }
    }
  }
  check(points >= 10, `two computers played ${points} points`);
  check(bad === 0, `${bad} of ${points} points counted a rally longer than its alternating hits`);
  check(M.summary(m).longest >= 4, `two computers' longest rally ${M.summary(m).longest}, expected an exchange`);
}

// ---- statistics
{
  let s = normStats(null);
  const opts = (o) => matchOptions(normSettings(o), 1);
  const sum = (near, far, winner, fastNear = 0, fastFar = 0, longest = 0) => ({
    winner,
    score: { near, far },
    seconds: 90,
    longest,
    fastest: { near: fastNear, far: fastFar },
    shots: { near: 10, far: 9 },
  });
  s = recordMatch(s, opts({ level: 2 }), sum(7, 3, "near", 1500, 2500, 14));
  s = recordMatch(s, opts({ level: 2 }), sum(7, 5, "near", 1800, 2000, 6));
  s = recordMatch(s, opts({ level: 3 }), sum(2, 7, "far", 900, 2600, 9));
  s = recordMatch(s, opts({ level: 3, mode: "timed" }), sum(3, 3, "draw"));
  s = recordMatch(s, opts({ level: 0 }), sum(7, 0, "near"));
  s = recordMatch(s, opts({ opponent: "human", table: "twin" }), sum(4, 7, "far", 1200, 2300, 21));
  s = recordMatch(s, opts({ mode: "practice" }), sum(12, 2, null, 2550));
  check(
    s.matches === 6 && s.twoPlayer === 1 && s.practice === 1,
    `matches ${s.matches}, two-player ${s.twoPlayer}, practice ${s.practice}`,
  );
  check(
    s.wins.join() === "1,0,2,0" && s.losses.join() === "0,0,0,1" && s.draws.join() === "0,0,0,1",
    "wins, losses and draws by level",
  );
  check(s.goalsFor === 26 && s.goalsAgainst === 18, `goals against the computer ${s.goalsFor}:${s.goalsAgainst}`);
  check(s.streak === 1 && s.bestStreak === 2, `streak ${s.streak}, best ${s.bestStreak}`);
  check(s.fastest === 2550, `the fastest shot is the player's own, or either player's in two-player (${s.fastest})`);
  check(s.longestRally === 21, "the longest rally");
  check(s.practiceGoals === 12 && s.seconds === 7 * 90, "practice goals and time played");
  check(s.tables.twin === 1 && s.tables.classic === 6, "matches by table");
  check(kmh(2600) === 31 && kmh(0) === 0, "speeds in km/h");
  const junk = normStats({ matches: -4, wins: "x", fastest: Infinity, tables: { classic: "9" }, streak: 2.7 });
  check(
    junk.matches === 0 && junk.wins.join() === "0,0,0,0" && junk.fastest === 0 && junk.streak === 2,
    "bad values read as nothing",
  );
  const st = normSettings({ target: 8, minutes: 4, mode: "x", table: "moon", level: 9, effects: "loud" });
  check(
    st.target === 7 &&
      st.minutes === 3 &&
      st.mode === "target" &&
      st.table === "classic" &&
      st.level === 1 &&
      st.effects === "auto",
    "bad settings fall back to the defaults",
  );
  const o = matchOptions(normSettings({ mode: "practice", opponent: "human", bigMallet: true, minutes: 5 }), 9);
  check(o.opponent === "none" && o.bigNear && o.seconds === 300, "practice options");
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`match: ${problems.length} problems in ${checks} checks`);
  process.exit(1);
}
console.log(`match: ok (${checks} checks, ${restored} of ${CASES.length} saved matches went on exactly)`);
