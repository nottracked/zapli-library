// One match, in fixed steps of 1/120 s, with no drawing and no sound so the checks can run it. It keeps the score
// and the rules (first to a target, a timed match with sudden death on a draw, or free practice), steps the table's
// physics, drives the computer's mallet, records the last moments for the replay of a goal, and reports what
// happens as events. It saves to plain JSON and comes back from it exactly (`snapshot`, `restoreMatch`).
//
// Phases: "play" (the puck is live), "goal" (a goal was scored; the page shows it and its replay, then calls
// faceoff), "over" (the match has a result).

import { W, H, MID, PUCK_R, MALLET_R, BIG_MALLET_R, tableByKey, goalHalves, wallDepth } from "./table.mjs";
import { createWorld, stepWorld, setGoals, placePuck, placeMallet, separate } from "./physics.mjs";
import { createAI, aiTarget, aiSnapshot, restoreAI, LEVELS } from "./ai.mjs";
import { makeRng } from "../core/rng.mjs";

export const STEP = 1 / 120;
/** How many steps before a goal the replay holds (1.25 s). */
export const REPLAY_STEPS = 150;
/**
 * A player's own mallet follows the finger at up to this speed, units a second (8 m/s, a hard swing): under the
 * finger, but for the fastest flicks. It stays below the puck's cap, so a struck puck always gets away from the
 * mallet that struck it.
 */
export const HAND_VMAX = 2400;
/** Where a served puck is put: this far from the centre line, in the middle of the receiving half. */
export const SERVE_OFF = 130;
/** The room a served puck keeps from every mallet, beyond touching, in table units (4 cm). */
export const SERVE_GAP = 12;
export const MODES = ["target", "timed", "practice"];
export const TARGETS = [3, 5, 7, 9, 11, 15];
export const MINUTES = [1, 2, 3, 5];
/**
 * A mallet slower than this, in units a second (0.2 m/s) and averaged over about 25 ms, is held still: a puck that
 * bounces off it is no hit of a rally. The average keeps a finger's uneven touch events from reading as a stop.
 */
export const RALLY_PACE = 60;
const PACE_KEEP = Math.exp(-STEP / 0.025);

const SIDES = { near: 1, far: -1 };

/** Options with every value in range: what a saved or hand-made value may hold is never trusted. */
export function normOpts(o) {
  const x = o && typeof o === "object" ? o : {};
  const mode = MODES.includes(x.mode) ? x.mode : "target";
  const lvl = (v) => (Number.isInteger(v) && v >= 0 && v <= 3 ? v : null);
  return {
    mode,
    target: TARGETS.includes(x.target) ? x.target : 7,
    seconds: Number.isInteger(x.seconds) && x.seconds >= 30 && x.seconds <= 900 ? x.seconds : 180,
    suddenDeath: x.suddenDeath !== false,
    table: tableByKey(x.table).key,
    // Who plays the far end: "human" (a second player) or "computer". Practice has nobody there.
    opponent: mode === "practice" ? "none" : x.opponent === "human" ? "human" : "computer",
    level: lvl(x.level) ?? 1,
    // Only the checks let the computer play the near end too.
    nearLevel: lvl(x.nearLevel),
    bigNear: Boolean(x.bigNear),
    seed: Number.isInteger(x.seed) ? x.seed >>> 0 : 1,
  };
}

export function createMatch(o) {
  const opts = normOpts(o);
  const table = tableByKey(opts.table);
  const score = { near: 0, far: 0 };
  const mallets = [{ side: 1, r: opts.bigNear ? BIG_MALLET_R : MALLET_R, vmax: HAND_VMAX }];
  if (opts.opponent !== "none") mallets.push({ side: -1, r: MALLET_R, vmax: HAND_VMAX });
  const world = createWorld(table, {
    goals: goalHalves(table, score),
    mallets,
    pucks: table.pucks,
    practice: opts.mode === "practice",
  });
  const m = {
    opts,
    rng: makeRng(opts.seed),
    world,
    score,
    phase: "play",
    clock: opts.mode === "timed" ? opts.seconds * 1000 : 0,
    played: 0,
    steps: 0,
    sudden: false,
    winner: null,
    serve: "near",
    // The rally: hits that alternate between the ends in this point, the end of the last one, each mallet's pace.
    rally: 0,
    rallyBy: null,
    pace: { near: 0, far: 0 },
    longest: 0,
    fastest: { near: 0, far: 0 },
    shots: { near: 0, far: 0 },
    touched: { near: -99, far: -99 },
    lastGoal: null,
    ai: { near: null, far: null },
    events: [],
    rec: { buf: new Float32Array(REPLAY_STEPS * frameSize(world)), n: 0, head: 0 },
  };
  if (opts.opponent === "computer") {
    m.ai.far = createAI(opts.level, -1, STEP);
    m.world.mallets[1].vmax = aiVmax(opts.level);
  }
  if (opts.nearLevel !== null) {
    m.ai.near = createAI(opts.nearLevel, 1, STEP);
    m.world.mallets[0].vmax = aiVmax(opts.nearLevel);
  }
  // Two players toss for the first puck; against the computer or in practice the player has it.
  if (opts.opponent === "human") m.serve = m.rng() < 0.5 ? "near" : "far";
  serve(m);
  return m;
}

function aiVmax(level) {
  return LEVELS[level].vmax;
}

function frameSize(world) {
  return world.pucks.length * 3 + world.mallets.length * 2;
}

function malletOf(m, who) {
  return m.world.mallets.find((x) => x.side === SIDES[who]) || null;
}

/**
 * Puts the puck (or pucks) down for the player who receives it. Every mallet stops where it stands, and each puck
 * goes on its serve line at the spot nearest the usual one that keeps SERVE_GAP from every mallet and is clear of the
 * walls, the bumpers and the other puck. So a serve never lands on a mallet, and nothing strikes the puck until a
 * player moves: a mallet held on the serve spot would otherwise be pushed aside, come back to the finger and send
 * the puck into a goal, again at every serve.
 */
function serve(m) {
  const w = m.world;
  const line = (who) => (who === "near" ? MID + SERVE_OFF : MID - SERVE_OFF);
  const ends = [m.serve];
  if (w.pucks.length > 1) ends.push(m.opts.opponent === "none" ? m.serve : m.serve === "near" ? "far" : "near");
  // Two pucks in one half lie side by side, touching, across the middle of the line.
  const pair = ends.length > 1 && ends[0] === ends[1] ? PUCK_R : 0;
  for (const x of w.mallets) {
    x.tx = x.x;
    x.ty = x.y;
  }
  for (const p of w.pucks) p.live = false;
  w.pucks.forEach((p, i) => {
    const y = line(ends[i]);
    placePuck(w, p, serveSpot(w, W / 2 + (i === 0 ? pair : -pair), y), y);
  });
  m.rec.n = 0;
  m.rec.head = 0;
  for (const ai of [m.ai.near, m.ai.far]) if (ai) ai.seen = [];
}

/**
 * The x on serve line `y` nearest `x0` where a puck keeps SERVE_GAP from every mallet and touches no wall, bumper or
 * puck already down; at the same distance, the side away from the nearest mallet.
 */
function serveSpot(w, x0, y) {
  const clear = (x) =>
    wallDepth(w, w.bumpers, x, y, PUCK_R) <= 0 &&
    w.mallets.every((k) => Math.hypot(x - k.x, y - k.y) >= PUCK_R + k.r + SERVE_GAP) &&
    w.pucks.every((q) => !q.live || Math.hypot(x - q.x, y - q.y) >= 2 * PUCK_R);
  let near = w.mallets[0];
  for (const k of w.mallets) if (Math.hypot(k.x - x0, k.y - y) < Math.hypot(near.x - x0, near.y - y)) near = k;
  const away = near.x > x0 ? -1 : 1;
  for (let d = 0; d <= W; d++) {
    for (const x of d ? [x0 + away * d, x0 - away * d] : [x0]) {
      if (x >= PUCK_R && x <= W - PUCK_R && clear(x)) return x;
    }
  }
  return x0;
}

/** Starts a new match's first serve with the mallets at home (a rematch keeps the options). */
export function homeMallets(m) {
  for (const x of m.world.mallets) placeMallet(m.world, x, W / 2, x.side > 0 ? H - 70 : 70);
  separate(m.world);
}

/**
 * One step. `input` holds the players' targets in table units: { near: {x, y} | null, far: {x, y} | null }; null
 * leaves that mallet heading where it was. The computer's sides ignore input.
 */
export function stepMatch(m, input) {
  if (m.phase !== "play") return;
  const w = m.world;
  for (const who of ["near", "far"]) {
    const mallet = malletOf(m, who);
    if (!mallet) continue;
    const ai = m.ai[who];
    const t = ai ? aiTarget(ai, w, m.rng, STEP) : input && input[who];
    if (t) {
      mallet.tx = t.x;
      mallet.ty = t.y;
    }
  }
  const evs = [];
  stepWorld(w, STEP, evs);
  record(m);
  m.steps++;
  m.played += STEP * 1000;
  for (const who of ["near", "far"]) {
    const x = malletOf(m, who);
    if (x) m.pace[who] = m.pace[who] * PACE_KEEP + Math.hypot(x.vx, x.vy) * (1 - PACE_KEEP);
  }
  for (const e of evs) {
    if (e.type === "hit") {
      const who = e.side > 0 ? "near" : "far";
      // A touch is one hit however many contacts it makes (a squeezed puck rattles many times in a step).
      if (m.steps - m.touched[who] > 12) m.shots[who]++;
      m.touched[who] = m.steps;
      // The rally goes on only when the other end strikes back: a second touch in a row adds nothing, nor does a
      // puck bouncing off a mallet held still.
      if (m.rallyBy !== who && m.pace[who] >= RALLY_PACE) {
        m.rally++;
        m.rallyBy = who;
      }
      if (e.speed > m.fastest[who]) m.fastest[who] = e.speed;
      w.driftSide = -e.side; // a puck left on the line goes to the one who did not touch it last
    }
    m.events.push(e);
    if (e.type === "goal" && m.phase === "play") goal(m, e);
  }
  if (m.phase === "play" && m.opts.mode === "timed" && !m.sudden) {
    m.clock = Math.max(0, m.clock - STEP * 1000);
    if (m.clock === 0) timeUp(m);
  }
}

function goal(m, e) {
  const scorer = e.into === "far" ? "near" : "far";
  m.score[scorer]++;
  m.longest = Math.max(m.longest, m.rally);
  m.lastGoal = { scorer, speed: e.speed, x: e.x, into: e.into, rally: m.rally };
  m.rally = 0;
  m.rallyBy = null;
  m.serve = scorer === "near" ? "far" : "near";
  if (m.opts.mode === "practice") m.serve = "near";
  m.phase = "goal";
  for (const p of m.world.pucks) p.live = false;
  m.events.push({ type: "score", scorer, score: { near: m.score.near, far: m.score.far } });
  if (m.opts.mode === "target" && m.score[scorer] >= m.opts.target) finish(m, scorer);
  else if (m.sudden) finish(m, scorer);
}

function timeUp(m) {
  if (m.score.near !== m.score.far) finish(m, m.score.near > m.score.far ? "near" : "far");
  else if (m.opts.suddenDeath) {
    m.sudden = true;
    m.events.push({ type: "sudden" });
  } else finish(m, "draw");
}

function finish(m, winner) {
  m.phase = "over";
  m.winner = winner;
  m.longest = Math.max(m.longest, m.rally);
  m.events.push({ type: "over", winner });
}

/** After a goal: the goals take their new widths and the puck goes to the player who let the goal in. */
export function faceoff(m) {
  if (m.phase !== "goal") return false;
  const g = goalHalves(tableByKey(m.opts.table), m.score);
  setGoals(m.world, g.near, g.far);
  m.phase = "play";
  serve(m);
  m.events.push({ type: "serve", to: m.serve });
  return true;
}

/** The goals' half-widths the next faceoff will set (the page draws them widening during the goal). */
export function nextGoals(m) {
  return goalHalves(tableByKey(m.opts.table), m.score);
}

export function drainEvents(m) {
  const e = m.events;
  m.events = [];
  return e;
}

function record(m) {
  const w = m.world;
  const size = frameSize(w);
  const r = m.rec;
  let o = r.head * size;
  for (const p of w.pucks) {
    r.buf[o++] = p.x;
    r.buf[o++] = p.y;
    r.buf[o++] = p.a;
  }
  for (const x of w.mallets) {
    r.buf[o++] = x.x;
    r.buf[o++] = x.y;
  }
  r.head = (r.head + 1) % REPLAY_STEPS;
  r.n = Math.min(REPLAY_STEPS, r.n + 1);
}

/**
 * The recorded steps before the goal, oldest first: [{ pucks: [{x, y, a}], mallets: [{x, y}] }]. A replay shows the
 * action, so it starts a fifteenth of a second before the table last held still (and at least three eighths of a
 * second before the goal).
 */
export function replayFrames(m) {
  const all = recorded(m);
  let still = -1;
  for (let i = all.length - 2; i >= 0; i--) {
    const a = all[i];
    const b = all[i + 1];
    const moved =
      a.pucks.some((p, k) => Math.hypot(b.pucks[k].x - p.x, b.pucks[k].y - p.y) > 0.05) ||
      a.mallets.some((x, k) => Math.hypot(b.mallets[k].x - x.x, b.mallets[k].y - x.y) > 0.05);
    if (!moved) {
      still = i;
      break;
    }
  }
  const from = Math.max(0, Math.min(still - 8, all.length - 45));
  return all.slice(from);
}

function recorded(m) {
  const w = m.world;
  const size = frameSize(w);
  const r = m.rec;
  const out = [];
  for (let i = 0; i < r.n; i++) {
    const idx = (r.head - r.n + i + REPLAY_STEPS) % REPLAY_STEPS;
    let o = idx * size;
    const pucks = w.pucks.map(() => ({ x: r.buf[o++], y: r.buf[o++], a: r.buf[o++] }));
    const mallets = w.mallets.map(() => ({ x: r.buf[o++], y: r.buf[o++] }));
    out.push({ pucks, mallets });
  }
  return out;
}

/** The score and figures of a match for the result card and the statistics. */
export function summary(m) {
  return {
    winner: m.winner,
    score: { near: m.score.near, far: m.score.far },
    seconds: Math.round(m.played / 1000),
    longest: Math.max(m.longest, m.rally),
    fastest: { near: m.fastest.near, far: m.fastest.far },
    shots: { near: m.shots.near, far: m.shots.far },
  };
}

/**
 * The match as plain JSON. Numbers keep full precision, so the restored match goes on exactly as this one would.
 * The replay's recording is not part of it: a match restored during a goal goes straight to the faceoff.
 */
export function snapshot(m) {
  const w = m.world;
  return {
    v: 1,
    opts: m.opts,
    rng: m.rng.state(),
    score: { near: m.score.near, far: m.score.far },
    phase: m.phase,
    clock: m.clock,
    played: m.played,
    steps: m.steps,
    sudden: m.sudden,
    winner: m.winner,
    serve: m.serve,
    rally: m.rally,
    rallyBy: m.rallyBy,
    pace: { near: m.pace.near, far: m.pace.far },
    longest: m.longest,
    fastest: { near: m.fastest.near, far: m.fastest.far },
    shots: { near: m.shots.near, far: m.shots.far },
    touched: { near: m.touched.near, far: m.touched.far },
    lastGoal: m.lastGoal,
    goals: { near: w.goals.near, far: w.goals.far },
    driftSide: w.driftSide,
    pucks: w.pucks.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, a: p.a, spin: p.spin, live: p.live })),
    mallets: w.mallets.map((x) => ({ x: x.x, y: x.y, tx: x.tx, ty: x.ty, vx: x.vx, vy: x.vy })),
    ai: { near: m.ai.near ? aiSnapshot(m.ai.near) : null, far: m.ai.far ? aiSnapshot(m.ai.far) : null },
  };
}

/** A match from a snapshot, or null when the snapshot is damaged or from another table. */
export function restoreMatch(s) {
  try {
    if (!s || s.v !== 1 || !s.opts) return null;
    const m = createMatch(s.opts);
    const w = m.world;
    if (!Array.isArray(s.pucks) || s.pucks.length !== w.pucks.length) return null;
    if (!Array.isArray(s.mallets) || s.mallets.length !== w.mallets.length) return null;
    const num = (v) => typeof v === "number" && Number.isFinite(v);
    m.rng.setState(s.rng >>> 0);
    m.score = { near: s.score.near | 0, far: s.score.far | 0 };
    m.phase = ["play", "goal", "over"].includes(s.phase) ? s.phase : "play";
    m.clock = num(s.clock) ? s.clock : m.clock;
    m.played = num(s.played) ? s.played : 0;
    m.steps = s.steps | 0;
    m.sudden = Boolean(s.sudden);
    m.winner = s.winner || null;
    m.serve = s.serve === "far" ? "far" : "near";
    m.rally = s.rally | 0;
    m.rallyBy = s.rallyBy === "near" || s.rallyBy === "far" ? s.rallyBy : null;
    const pace = s.pace || {};
    m.pace = { near: num(pace.near) ? pace.near : 0, far: num(pace.far) ? pace.far : 0 };
    m.longest = s.longest | 0;
    m.fastest = { near: +s.fastest.near || 0, far: +s.fastest.far || 0 };
    m.shots = { near: s.shots.near | 0, far: s.shots.far | 0 };
    if (s.touched) m.touched = { near: s.touched.near | 0, far: s.touched.far | 0 };
    m.lastGoal = s.lastGoal || null;
    setGoals(w, num(s.goals.near) ? s.goals.near : w.goals.near, num(s.goals.far) ? s.goals.far : w.goals.far);
    w.driftSide = s.driftSide === -1 ? -1 : 1;
    s.pucks.forEach((p, i) => {
      const q = w.pucks[i];
      if (![p.x, p.y, p.vx, p.vy].every(num)) throw new Error("puck");
      Object.assign(q, {
        x: p.x,
        y: p.y,
        px: p.x,
        py: p.y,
        vx: p.vx,
        vy: p.vy,
        a: +p.a || 0,
        spin: +p.spin || 0,
        live: Boolean(p.live),
      });
    });
    s.mallets.forEach((x, i) => {
      const q = w.mallets[i];
      if (![x.x, x.y, x.tx, x.ty].every(num)) throw new Error("mallet");
      Object.assign(q, { x: x.x, y: x.y, px: x.x, py: x.y, tx: x.tx, ty: x.ty, vx: +x.vx || 0, vy: +x.vy || 0 });
    });
    for (const who of ["near", "far"]) {
      if (m.ai[who]) m.ai[who] = restoreAI(s.ai && s.ai[who]) || m.ai[who];
    }
    m.events = [];
    return m;
  } catch (e) {
    return null;
  }
}
