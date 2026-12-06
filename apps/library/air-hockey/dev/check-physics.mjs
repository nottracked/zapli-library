// Checks the table's physics on its own, in fixed steps from fixed seeds, without a browser (Node 22), on every
// table (plain, bumpers, comeback goals, two pucks):
//  - no tunnelling: thousands of pucks sent at the speed cap among mallets driven at full speed, and thousands of
//    mallets driven straight through a puck at the hand's top speed: the puck never passes into or through a wall,
//    post, bumper, mallet or the other puck, and never goes faster than the cap;
//  - pinned: a mallet pushing a puck into a wall, a corner, a post or a bumper never ends inside it;
//  - energy never grows by itself: with no mallet touching it, a puck's energy only falls, except the table's air,
//    which sets a nearly stopped puck by the centre line sliding at DRIFT at most (in practice, the far half at
//    PRACTICE_DRIFT);
//  - the puck always comes back into someone's reach: from any spot of the table, at rest or slow (on the centre
//    line, in corners, behind bumpers, in a goal mouth), the mallet of the half it lies in reaches it within 4 s;
//  - goals: every puck whose centre crosses a goal line makes exactly one goal event, between the posts, and no
//    other puck makes one;
//  - the same seed gives the same table, step for step.
// Run: node dev/check-physics.mjs [--quick]

import { makeRng, hashText } from "../package/js/core/rng.mjs";
import * as T from "../package/js/game/table.mjs";
import * as P from "../package/js/game/physics.mjs";
import { HAND_VMAX } from "../package/js/game/match.mjs";

const QUICK = process.argv.includes("--quick");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond && problems.length < 40) problems.push(what);
};
const DT = 1 / 120;
const TOL = 0.6;

function world(table, { mallets = 2, big = false, practice = false } = {}) {
  const ms = [{ side: 1, r: big ? T.BIG_MALLET_R : T.MALLET_R, vmax: HAND_VMAX }];
  if (mallets > 1) ms.push({ side: -1, r: T.MALLET_R, vmax: HAND_VMAX });
  return P.createWorld(table, {
    goals: { near: table.goal, far: table.goal },
    mallets: mallets ? ms : [],
    pucks: table.pucks,
    practice,
  });
}

/** A random spot where a puck may lie. */
function puckSpot(w, rng) {
  for (;;) {
    const x = T.PUCK_R + rng() * (T.W - 2 * T.PUCK_R);
    const y = T.PUCK_R + rng() * (T.H - 2 * T.PUCK_R);
    if (T.wallDepth(w, w.bumpers, x, y, T.PUCK_R) <= 0 && cornerOk(x, y, T.PUCK_R)) return [x, y];
  }
}

function cornerOk(x, y, r) {
  const C = T.CORNER_R;
  const cx = x < C ? C : x > T.W - C ? T.W - C : null;
  const cy = y < C ? C : y > T.H - C ? T.H - C : null;
  return cx === null || cy === null || Math.hypot(x - cx, y - cy) <= C - r + 0.2;
}

/** Smallest distance between two points moving in straight lines over a step. */
function closest(ax0, ay0, ax1, ay1, bx0, by0, bx1, by1) {
  const dx = ax0 - bx0;
  const dy = ay0 - by0;
  const ex = ax1 - ax0 - (bx1 - bx0);
  const ey = ay1 - ay0 - (by1 - by0);
  const ee = ex * ex + ey * ey;
  const t = ee < 1e-12 ? 0 : Math.max(0, Math.min(1, -(dx * ex + dy * ey) / ee));
  return Math.hypot(dx + ex * t, dy + ey * t);
}

let worstWall = 0;
let worstMallet = 0;
let worstChord = 0;
let worstPucks = 0;
let fastHits = 0;
let maxSpeed = 0;

/** Checks one step's result; `where` names the trial. */
function stepChecked(w, events, where) {
  const before = w.pucks.map((p) => [p.x, p.y, p.live]);
  const mBefore = w.mallets.map((m) => [m.x, m.y]);
  P.stepWorld(w, DT, events);
  w.pucks.forEach((p, i) => {
    if (!before[i][2]) return;
    const speed = Math.hypot(p.vx, p.vy);
    maxSpeed = Math.max(maxSpeed, speed);
    check(speed <= T.VMAX + 1e-6, `${where}: a puck at ${speed.toFixed(1)} units a second, over the cap`);
    if (p.live) {
      const depth = T.wallDepth(w, w.bumpers, p.x, p.y, T.PUCK_R);
      worstWall = Math.max(worstWall, depth);
      check(depth <= TOL, `${where}: a puck ${depth.toFixed(2)} units into a wall, post or bumper`);
      check(cornerOk(p.x, p.y, T.PUCK_R - TOL), `${where}: a puck through a rounded corner`);
    }
    w.mallets.forEach((m, k) => {
      const R = T.PUCK_R + m.r;
      if (p.live) {
        const over = R - Math.hypot(p.x - m.x, p.y - m.y);
        worstMallet = Math.max(worstMallet, over);
        check(over <= TOL, `${where}: a puck ${over.toFixed(2)} units inside a mallet after a step`);
      }
      // Through a mallet: the straight path of the step would cut deep into it (a bounce off it cuts a corner of
      // at most about a unit and a half at the cap).
      const d = closest(before[i][0], before[i][1], p.x, p.y, mBefore[k][0], mBefore[k][1], m.x, m.y);
      worstChord = Math.max(worstChord, R - d);
      check(d >= R - 3, `${where}: a puck passed ${(R - d).toFixed(2)} units into a mallet within a step`);
    });
  });
  for (let i = 0; i < w.pucks.length; i++) {
    for (let j = i + 1; j < w.pucks.length; j++) {
      const a = w.pucks[i];
      const b = w.pucks[j];
      if (!a.live || !b.live) continue;
      const over = 2 * T.PUCK_R - Math.hypot(a.x - b.x, a.y - b.y);
      worstPucks = Math.max(worstPucks, over);
      check(over <= TOL, `${where}: the pucks ${over.toFixed(2)} units into each other`);
    }
  }
  for (const m of w.mallets) {
    check(
      m.side > 0 ? m.y >= T.MID + m.r - 1e-9 : m.y <= T.MID - m.r + 1e-9,
      `${where}: a mallet over the centre line`,
    );
  }
  for (const e of events) if (e.type === "hit" && e.speed > T.VMAX * 0.8) fastHits++;
}

// ---- 1. pucks at the speed cap among mallets at full speed
const TRIALS = QUICK ? 150 : 700;
for (const table of T.TABLES) {
  const rng = makeRng(hashText(`cap ${table.key}`));
  for (let n = 0; n < TRIALS; n++) {
    const w = world(table, { big: n % 3 === 0 });
    for (const m of w.mallets) {
      const lo = m.side > 0 ? T.MID + m.r : m.r;
      P.placeMallet(w, m, m.r + rng() * (T.W - 2 * m.r), lo + rng() * (T.MID - 2 * m.r));
    }
    for (const p of w.pucks) {
      const [x, y] = puckSpot(w, rng);
      P.placePuck(w, p, x, y);
      const a = rng() * Math.PI * 2;
      p.vx = Math.cos(a) * T.VMAX;
      p.vy = Math.sin(a) * T.VMAX;
    }
    for (let s = 0; s < 150; s++) {
      if (s % 6 === 0) {
        for (const m of w.mallets) {
          // Mallets lunge at the puck or swing across the table.
          const p = w.pucks[s % w.pucks.length];
          if (rng() < 0.6 && p.live) {
            m.tx = p.x + (rng() - 0.5) * 40;
            m.ty = p.y + (rng() - 0.5) * 40;
          } else {
            m.tx = rng() * T.W;
            m.ty = m.side > 0 ? T.MID + rng() * T.MID : rng() * T.MID;
          }
        }
      }
      stepChecked(w, [], `${table.key} cap trial ${n} step ${s}`);
      if (!w.pucks.some((p) => p.live)) break;
    }
  }
}

// ---- 2. mallets driven straight through a puck at the hand's top speed
const STRIKES = QUICK ? 300 : 1500;
let strikesAhead = 0;
for (const table of T.TABLES) {
  const rng = makeRng(hashText(`strike ${table.key}`));
  for (let n = 0; n < STRIKES; n++) {
    const w = world(table, { mallets: 1, big: n % 2 === 0 });
    const m = w.mallets[0];
    const px = 60 + rng() * (T.W - 120);
    const py = T.MID + 60 + rng() * 180;
    for (const p of w.pucks) P.placePuck(w, p, -500, -500);
    w.pucks.forEach((p, i) => (p.live = i === 0));
    const p = w.pucks[0];
    P.placePuck(w, p, px, py);
    w.pucks.forEach((q, i) => (q.live = i === 0));
    if (T.wallDepth(w, w.bumpers, px, py, T.PUCK_R) > 0) continue;
    const a = rng() * Math.PI * 2;
    const dist = m.r + T.PUCK_R + 40 + rng() * 120;
    P.placeMallet(w, m, px - Math.cos(a) * dist, py - Math.sin(a) * dist);
    m.tx = px + Math.cos(a) * 400;
    m.ty = py + Math.sin(a) * 400;
    const startSide = (p.x - m.x) * Math.cos(a) + (p.y - m.y) * Math.sin(a);
    // A mallet the walls or the centre line held next to the puck makes no clean strike.
    if (Math.hypot(p.x - m.x, p.y - m.y) < m.r + T.PUCK_R + 25) continue;
    let hit = false;
    for (let s = 0; s < 30; s++) {
      const ev = [];
      stepChecked(w, ev, `${table.key} strike ${n} step ${s}`);
      if (ev.some((e) => e.type === "hit")) hit = true;
    }
    // Wherever the puck went, it went ahead of the mallet's line, never behind it.
    if (hit && startSide > 0) {
      strikesAhead++;
      const v = (p.vx * Math.cos(a) + p.vy * Math.sin(a)) / (Math.hypot(p.vx, p.vy) || 1);
      check(
        p.live === false || v > -0.99 || Math.hypot(p.x - m.x, p.y - m.y) >= m.r + T.PUCK_R - TOL,
        `${table.key} strike ${n}: the puck came out behind the mallet`,
      );
    }
  }
}
check(strikesAhead > STRIKES, `only ${strikesAhead} strikes met their puck`);

// ---- 3. a mallet pinning the puck into walls, corners, posts and bumpers
for (const table of T.TABLES) {
  const w0 = world(table, { mallets: 1 });
  const spots = [
    [T.PUCK_R + 1, T.H - 150],
    [T.W - T.PUCK_R - 1, T.MID + 60],
    [30, T.H - 30],
    [T.W - 30, T.H - 30],
    [T.W / 2 - w0.goals.near - 2, T.H - T.PUCK_R - 2],
    [T.W / 2, T.MID + 2],
    ...w0.bumpers.filter((b) => b.y > T.MID).map((b) => [b.x, b.y + b.r + T.PUCK_R + 1]),
  ];
  for (const [x, y] of spots) {
    const w = world(table, { mallets: 1 });
    const p = w.pucks[0];
    w.pucks.forEach((q, i) => (q.live = i === 0));
    P.placePuck(w, p, x, y);
    w.pucks.forEach((q, i) => (q.live = i === 0));
    const m = w.mallets[0];
    P.placeMallet(w, m, T.W / 2, T.H - 200);
    for (let s = 0; s < 120; s++) {
      m.tx = p.x;
      m.ty = p.y;
      stepChecked(w, [], `${table.key} pinned at ${x.toFixed(0)},${y.toFixed(0)} step ${s}`);
      if (!p.live) break;
    }
  }
}

// ---- 4. energy never grows by itself
for (const table of T.TABLES) {
  for (const practice of [false, true]) {
    const rng = makeRng(hashText(`energy ${table.key} ${practice}`));
    const cap = practice ? T.PRACTICE_DRIFT : T.DRIFT;
    let rises = 0;
    for (let n = 0; n < (QUICK ? 60 : 300); n++) {
      const w = world(table, { mallets: 0, practice });
      for (const p of w.pucks) {
        const [x, y] = puckSpot(w, rng);
        P.placePuck(w, p, x, y);
        const a = rng() * Math.PI * 2;
        const sp = rng() < 0.3 ? rng() * 40 : rng() * T.VMAX;
        p.vx = Math.cos(a) * sp;
        p.vy = Math.sin(a) * sp;
      }
      let e = P.energy(w);
      for (let s = 0; s < 360; s++) {
        P.stepWorld(w, DT, []);
        const e2 = P.energy(w);
        // What the air may add: each puck that ends the step at the nudge's speed or slower, from nothing.
        const air = w.pucks.filter((p) => p.live && Math.hypot(p.vx, p.vy) <= cap + 1e-9).length * 0.5 * cap * cap;
        if (e2 > e * (1 + 1e-12) + air + 1e-9) rises++;
        e = e2;
      }
    }
    check(rises === 0, `${table.key}${practice ? " (practice)" : ""}: energy rose by itself ${rises} times`);
  }
}

// ---- 5. the puck always comes back into someone's reach
let reached = 0;
for (const table of T.TABLES) {
  const rng = makeRng(hashText(`reach ${table.key}`));
  const tries = QUICK ? 120 : 500;
  for (let n = 0; n < tries; n++) {
    const w = world(table);
    w.pucks.forEach((q, i) => (q.live = i === 0));
    const p = w.pucks[0];
    let x;
    let y;
    if (n % 10 === 0) [x, y] = [T.PUCK_R + rng() * (T.W - 2 * T.PUCK_R), T.MID + (rng() - 0.5) * 6];
    else if (n % 10 === 1)
      [x, y] = [T.W / 2 + (rng() - 0.5) * 2 * (w.goals.near - T.PUCK_R), T.H - T.PUCK_R - rng() * 4];
    else [x, y] = puckSpot(w, rng);
    if (T.wallDepth(w, w.bumpers, x, y, T.PUCK_R) > 0) continue;
    P.placePuck(w, p, x, y);
    w.pucks.forEach((q, i) => (q.live = i === 0));
    const a = rng() * Math.PI * 2;
    const sp = rng() * 25;
    p.vx = Math.cos(a) * sp;
    p.vy = Math.sin(a) * sp;
    // Each mallet starts at its home and goes for the puck whenever it lies in its half.
    let touched = false;
    for (let s = 0; s < 480 && !touched && p.live; s++) {
      for (const m of w.mallets) {
        const mine = m.side > 0 ? p.y > T.MID : p.y < T.MID;
        m.tx = mine ? p.x : T.W / 2;
        m.ty = mine ? p.y : m.side > 0 ? T.H - 70 : 70;
      }
      const ev = [];
      P.stepWorld(w, DT, ev);
      if (ev.some((e) => e.type === "hit")) touched = true;
    }
    if (touched || !p.live) reached++;
    check(touched || !p.live, `${table.key}: a puck at ${x.toFixed(1)},${y.toFixed(1)} was never reached`);
  }
}

// ---- 6. goals: exactly one event for every puck whose centre crosses a goal line, between the posts
let goals = 0;
for (const table of T.TABLES) {
  const rng = makeRng(hashText(`goals ${table.key}`));
  for (let n = 0; n < (QUICK ? 300 : 1500); n++) {
    const w = world(table, { mallets: 0 });
    for (const p of w.pucks) {
      const [x, y] = puckSpot(w, rng);
      P.placePuck(w, p, x, y);
      const toward = rng() < 0.5 ? -1 : 1;
      const gx = T.W / 2 + (rng() - 0.5) * 2 * (table.goal + 30);
      const gy = toward < 0 ? -20 : T.H + 20;
      const d = Math.hypot(gx - x, gy - y);
      const sp = 200 + rng() * (T.VMAX - 200);
      p.vx = ((gx - x) / d) * sp;
      p.vy = ((gy - y) / d) * sp;
    }
    const counts = w.pucks.map(() => 0);
    for (let s = 0; s < 400; s++) {
      const ev = [];
      const was = w.pucks.map((p) => [p.x, p.y]);
      P.stepWorld(w, DT, ev);
      for (const e of ev) {
        if (e.type !== "goal") continue;
        counts[e.puck]++;
        goals++;
        const half = e.into === "far" ? w.goals.far : w.goals.near;
        check(
          Math.abs(e.x - T.W / 2) <= half,
          `${table.key} shot ${n}: a goal at x ${e.x.toFixed(1)}, outside the posts`,
        );
        const [x0, y0] = was[e.puck];
        check(
          e.into === "far" ? y0 >= 0 : y0 <= T.H,
          `${table.key} shot ${n}: a goal from a puck already past the line`,
        );
      }
      w.pucks.forEach((p, i) => {
        if (p.live) check(p.y >= 0 && p.y <= T.H, `${table.key} shot ${n}: a live puck past a goal line`);
        else check(counts[i] === 1, `${table.key} shot ${n}: a puck left play with ${counts[i]} goal events`);
      });
      if (!w.pucks.some((p) => p.live)) break;
    }
    check(
      counts.every((c) => c <= 1),
      `${table.key} shot ${n}: a goal counted twice`,
    );
  }
}
check(goals > 1000, `only ${goals} goals in the goal trials`);

// ---- 7. the same seed, the same table
function run(seed) {
  const rng = makeRng(seed);
  const w = world(T.TABLES[3]);
  for (const p of w.pucks) {
    const [x, y] = puckSpot(w, rng);
    P.placePuck(w, p, x, y);
    p.vx = (rng() - 0.5) * 4000;
    p.vy = (rng() - 0.5) * 4000;
  }
  for (let s = 0; s < 2000; s++) {
    for (const m of w.mallets) {
      if (s % 20 === 0) {
        m.tx = rng() * T.W;
        m.ty = rng() * T.H;
      }
    }
    P.stepWorld(w, DT, []);
  }
  return JSON.stringify(w.pucks.concat(w.mallets));
}
check(run(42) === run(42), "the same seed gave two different tables");

console.log(
  `physics: worst depth into a wall ${worstWall.toFixed(3)}, into a mallet ${worstMallet.toFixed(3)} (path ${worstChord.toFixed(2)}), between pucks ${worstPucks.toFixed(3)}; top speed ${maxSpeed.toFixed(0)}; ${fastHits} hits at over 80 % of the cap; ${reached} pucks reached; ${goals} goals`,
);
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`physics: ${problems.length} problems in ${checks} checks`);
  process.exit(1);
}
console.log(`physics: ok (${checks} checks)`);
