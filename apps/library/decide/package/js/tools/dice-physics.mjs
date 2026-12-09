// A throw of the dice in their tray, worked out in full before anything moves: the dice fly in from one side,
// bounce off the floor, the walls and each other, and come to rest. The simulation is a small one for rounded
// solids (each die touches through the corners of its flat faces; dice push each other through those points and
// the other's faces), stepped 240 times a second and kept as 60 pictures a second.
//
// The throw only shows a result: the values were drawn before (js/tools/draws.mjs). Which face ends on top here
// decides nothing; the picture of each die is afterwards turned onto itself so that its drawn value lies where
// that face lies (js/tools/dice-geometry.mjs, symmetry). A throw that ends with a die leaning on an edge, on another
// die or outside the floor is thrown again with other starting points before anything is shown.

import { dieShape, restingTurn, settled, topOf } from "./dice-geometry.mjs";
import {
  add,
  cross,
  dot,
  len,
  mulberry32,
  norm,
  qAngle,
  qConj,
  qIntegrate,
  qAxisAngle,
  qMul,
  qRandom,
  qRotate,
  qSlerp,
  scale,
  sub,
} from "./vec.mjs";

export const STEP = 1 / 240;
export const FRAME_MS = 1000 / 60;
/** The longest a throw is simulated; any die still moving then is set down in SNAP_MS. */
export const MAX_THROW_MS = 1180;
export const SNAP_MS = 150;
/** The longest a throw takes from tap to rest (the simulation and the setting down, in whole pictures). */
export const THROW_BUDGET_MS = MAX_THROW_MS + SNAP_MS + 2 * FRAME_MS;

const G = 64;
const BOUNCE = 0.4;
/** Friction against the floor, the walls and another die: low on the walls, so a die slides down and lies flat. */
const FRICTION = { floor: 0.62, wall: 0.18, die: 0.3 };
/** How hard a die on the floor tips towards the face it is falling onto (radians a second², per radian). */
const TIP = 46;
/** Rolling resistance by shape: the rounder dice would otherwise roll on for long. */
const ROLL = { 4: 1, 6: 1, 8: 1.2, 10: 1.6, 12: 3, 20: 2.7 };
const UP = [0, 1, 0];
const FLAT = Math.cos((3 * Math.PI) / 180);

/** The inside of the tray for `count` dice: as wide as the dice need, as deep as the picture allows. */
export function traySize(count, aspect = 0.8) {
  const n = Math.max(1, Math.min(6, count));
  const w = [3.5, 4.3, 4.9, 5.5, 6.1, 6.6];
  const d = Math.max(3.6, Math.min(w[n - 1] * 0.95, w[n - 1] * aspect));
  return { w: w[n - 1], d, wall: 0.6, corner: 0.7 };
}

/** Dice lying in neat rows, each with its value (or its highest) on top. */
export function restLayout(sides, count, tray, values = []) {
  const shape = dieShape(sides);
  const cols = count <= 3 ? count : Math.ceil(count / 2);
  const rows = Math.ceil(count / cols);
  const gap = Math.min(1.9, (tray.w - 0.4) / cols, (tray.d - 0.3) / rows);
  const out = [];
  for (let k = 0; k < count; k++) {
    const col = k % cols;
    const row = Math.floor(k / cols);
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const v = values[k] >= 1 && values[k] <= sides ? values[k] : sides;
    const yaw = (((k * 0.618) % 1) - 0.5) * 0.9;
    out.push({
      pos: [(col - (inRow - 1) / 2) * gap, shape.restHeight[v - 1], (row - (rows - 1) / 2) * gap],
      quat: restingTurn(shape, v, yaw),
    });
  }
  return out;
}

function planes(tray) {
  const hw = tray.w / 2;
  const hd = tray.d / 2;
  return [
    { n: [0, 1, 0], off: 0, floor: true },
    { n: [1, 0, 0], off: -hw },
    { n: [-1, 0, 0], off: -hw },
    { n: [0, 0, 1], off: -hd },
    { n: [0, 0, -1], off: -hd },
  ];
}

/**
 * Simulates one throw. `held[k]` dice stay where `poses[k]` has them; the others are thrown from a corner, with
 * `seed` choosing how. Returns { frames (one Float32Array of x, y, z and the turn's four numbers per die, 60 a
 * second), duration (ms), impacts [{ t (ms), k, strength }], settle (ms at which each die came to rest), tops (the
 * value on top of each die before its picture is turned), problems (dice that ended leaning, raised or still
 * moving), snapAngle (the largest turn the setting down needed, radians) }.
 */
export function simulate({ sides, held, poses, tray, seed }) {
  const shape = dieShape(sides);
  const rnd = mulberry32(seed);
  const walls = planes(tray);
  const n = held.length;
  const inv = 1 / shape.inertia;
  const R = shape.radius;
  const bodies = [];
  for (let k = 0; k < n; k++) {
    const fixed = Boolean(held[k]);
    bodies.push({
      k,
      fixed,
      asleep: fixed,
      x: fixed ? poses[k].pos.slice() : [0, 0, 0],
      v: [0, 0, 0],
      q: fixed ? poses[k].quat.slice() : [0, 0, 0, 1],
      w: [0, 0, 0],
      calm: 0,
      ground: false,
      settle: fixed ? 0 : -1,
      lastHit: -1,
    });
  }
  // The throw: in from the near edge, spread across the tray, towards the far wall and a little to one side;
  // a second row starts higher and flies further.
  const side = rnd() < 0.5 ? 1 : -1;
  const movers = bodies.filter((b) => !b.fixed);
  const span = 2 * R + 0.1;
  const edge = tray.w / 2 - R - 0.05;
  const cols = Math.max(1, Math.min(movers.length, Math.floor((2 * edge) / span) + 1));
  movers.forEach((b, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, movers.length - row * cols);
    const x = (col - (inRow - 1) / 2) * span + (row % 2 ? span / 2 : 0) + side * (rnd() * 0.3);
    b.x = [
      Math.max(-edge, Math.min(edge, x)),
      1.5 + R + row * span * 0.95 + rnd() * 0.3,
      tray.d / 2 - R - 0.05 - rnd() * 0.3,
    ];
    // The first row flies to the far wall; the next, from higher up, lands short of it.
    const reach = row ? 1.6 + rnd() * 1.4 : 3.6 + rnd() * 2.4;
    b.v = [side * (0.8 + rnd() * 2.2) + (rnd() - 0.5) * 1.5, 1.6 + rnd() * 2.2, -reach];
    b.q = qRandom(rnd);
    b.w = scale(norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), 11 + rnd() * 9);
    b.pts = [];
  });
  for (const b of bodies) b.pts = shape.points.map((p) => qRotate(b.q, p));

  const frames = [];
  const impacts = [];
  const record = () => {
    const f = new Float32Array(n * 7);
    bodies.forEach((b, k) => {
      f.set(b.x, k * 7);
      f.set(b.q, k * 7 + 3);
    });
    frames.push(f);
  };

  function hit(b, t, j) {
    if (b.fixed || j < 0.9) return;
    const ms = t * 1000;
    if (b.lastHit >= 0 && ms - b.lastHit < 55) return;
    b.lastHit = ms;
    impacts.push({ t: ms, k: b.k, strength: Math.min(1, j / 7) });
  }

  /** A point of body `b` (at `r` from its centre) pressing into something along `nrm`; `o` the other body or null. */
  function contact(b, r, nrm, o, ro, t, first, mu) {
    const vb = add(b.v, cross(b.w, r));
    const vo = o ? add(o.v, cross(o.w, ro)) : [0, 0, 0];
    const rel = sub(vb, vo);
    const vn = dot(rel, nrm);
    if (vn >= 0) return;
    const bFree = !b.fixed && !b.asleep;
    const oFree = o && !o.fixed && !o.asleep;
    const rn = cross(r, nrm);
    let k = bFree ? 1 + inv * dot(rn, rn) : 0;
    let ron = null;
    if (oFree) {
      ron = cross(ro, nrm);
      k += 1 + inv * dot(ron, ron);
    }
    if (k <= 0) return;
    const e = first && vn < -1.2 ? BOUNCE : 0;
    const j = (-(1 + e) * vn) / k;
    if (bFree) {
      b.v = add(b.v, scale(nrm, j));
      b.w = add(b.w, scale(rn, inv * j));
    }
    if (oFree) {
      o.v = sub(o.v, scale(nrm, j));
      o.w = sub(o.w, scale(ron, inv * j));
    }
    if (first) {
      hit(b, t, j);
      if (o) hit(o, t, j);
    }
    // Friction along the surface, at most FRICTION times the push.
    const vb2 = add(b.v, cross(b.w, r));
    const vo2 = o ? add(o.v, cross(o.w, ro)) : [0, 0, 0];
    const rel2 = sub(vb2, vo2);
    const vt = sub(rel2, scale(nrm, dot(rel2, nrm)));
    const s = len(vt);
    if (s < 1e-6) return;
    const tdir = scale(vt, 1 / s);
    const rt = cross(r, tdir);
    let kt = bFree ? 1 + inv * dot(rt, rt) : 0;
    let rot = null;
    if (oFree) {
      rot = cross(ro, tdir);
      kt += 1 + inv * dot(rot, rot);
    }
    const jt = Math.min(s / kt, mu * j);
    if (bFree) {
      b.v = sub(b.v, scale(tdir, jt));
      b.w = sub(b.w, scale(rt, inv * jt));
    }
    if (oFree) {
      o.v = add(o.v, scale(tdir, jt));
      o.w = add(o.w, scale(rot, inv * jt));
    }
  }

  function againstTray(b, t, first) {
    b.ground = false;
    b.leaning = false;
    for (const pl of walls) {
      if (dot(pl.n, b.x) - pl.off > R) continue;
      let deepest = 0;
      for (const r of b.pts) {
        const pen = pl.off - dot(pl.n, add(b.x, r));
        if (pen <= 0) continue;
        if (pl.floor) b.ground = true;
        deepest = Math.max(deepest, pen);
        contact(b, r, pl.n, null, null, t, first, pl.floor ? FRICTION.floor : FRICTION.wall);
      }
      if (deepest > 0 && first) b.x = add(b.x, scale(pl.n, deepest * 0.9));
    }
  }

  /** Points of `a` inside `b` (judged by b's faces): pushes them apart. */
  function into(a, b, t, first) {
    const qi = qConj(b.q);
    let deepest = 0;
    let along = null;
    for (const r of a.pts) {
      const wp = add(a.x, r);
      const rel = sub(wp, b.x);
      if (dot(rel, rel) > R * R) continue;
      const loc = qRotate(qi, rel);
      let best = -Infinity;
      let bn = null;
      for (const f of shape.faces) {
        const s = dot(f.normal, loc) - shape.rIn;
        if (s > 0) {
          bn = null;
          break;
        }
        if (s > best) {
          best = s;
          bn = f.normal;
        }
      }
      if (!bn) continue;
      const nrm = qRotate(b.q, bn);
      a.leaning = true;
      b.leaning = true;
      // A die lying on another slides off it, as its rounded edges would let it.
      if (nrm[1] > 0.45 && !a.fixed && !a.asleep) {
        const off = norm([a.x[0] - b.x[0], 0, a.x[2] - b.x[2]]);
        a.v = add(a.v, scale(off, 30 * STEP));
      }
      // A die at rest wakes when something hits it hard enough.
      if (b.asleep && !b.fixed && dot(sub(add(a.v, cross(a.w, r)), [0, 0, 0]), nrm) < -1.5) {
        b.asleep = false;
        b.settle = -1;
        b.calm = 0;
      }
      contact(a, r, nrm, b, sub(wp, b.x), t, first, FRICTION.die);
      if (-best > deepest) {
        deepest = -best;
        along = nrm;
      }
    }
    if (deepest > 0 && first) {
      const aFree = !a.fixed && !a.asleep;
      const bFree = !b.fixed && !b.asleep;
      const share = aFree && bFree ? 0.5 : 1;
      if (aFree) a.x = add(a.x, scale(along, deepest * 0.8 * share));
      if (bFree) b.x = sub(b.x, scale(along, deepest * 0.8 * share));
    }
  }

  const steps = Math.ceil(MAX_THROW_MS / 1000 / STEP);
  const every = Math.round(1 / 60 / STEP);
  let s = 0;
  for (; s <= steps; s++) {
    const t = s * STEP;
    if (s % every === 0) record();
    if (bodies.every((b) => b.asleep)) break;
    for (const b of bodies) {
      if (b.asleep) continue;
      b.v[1] -= G * STEP;
      b.x = add(b.x, scale(b.v, STEP));
      b.q = qIntegrate(b.q, b.w, STEP);
      b.pts = shape.points.map((p) => qRotate(b.q, p));
    }
    for (let it = 0; it < 3; it++) {
      const first = it === 0;
      for (const b of bodies) if (!b.asleep) againstTray(b, t, first);
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = bodies[i];
          const b = bodies[j];
          if (a.asleep && b.asleep) continue;
          const d = sub(a.x, b.x);
          if (dot(d, d) > 4 * R * R) continue;
          into(a, b, t, first);
          into(b, a, t, first);
        }
      }
    }
    for (const b of bodies) {
      if (b.asleep) continue;
      // Air and rolling resistance. On the floor a die also tips towards the face it is falling onto, a little
      // more as the throw goes on, so that none stays balanced on an edge.
      const late = Math.max(0, t - 0.5);
      const lin = b.ground ? 1 - STEP * (1.2 + 5 * late) : 1 - STEP * 0.05;
      const ang = b.ground ? 1 - STEP * (2.6 + 7 * late) * ROLL[sides] : 1 - STEP * 0.1;
      b.v = scale(b.v, Math.max(0, lin));
      b.w = scale(b.w, Math.max(0, ang));
      if (b.ground || (b.leaning && len(b.v) < 1.5)) {
        const top = qRotate(b.q, shape.readDirs[topOf(shape, b.q).index]);
        b.w = add(b.w, scale(cross(top, UP), (TIP + 160 * late) * STEP));
      }
      const still = b.ground && len(b.v) < 0.4 && len(b.w) < 1.3;
      b.calm = still ? b.calm + STEP : 0;
      if (b.calm > 0.05 && topOf(shape, b.q).up > FLAT) {
        b.asleep = true;
        b.v = [0, 0, 0];
        b.w = [0, 0, 0];
        b.settle = t * 1000;
      }
    }
  }
  if (frames.length * every <= s) record();
  const simMs = (frames.length - 1) * FRAME_MS;

  // Setting down: every die exactly flat, inside the floor and apart from the others.
  let problems = 0;
  let snapAngle = 0;
  const target = bodies.map((b) => {
    if (b.fixed) return { x: b.x, q: b.q };
    const top = topOf(shape, b.q);
    const rest = settled(shape, b.q);
    // A die left on another counts most: setting it down would show as a jump.
    const raised = Math.abs(b.x[1] - rest.y);
    if (raised > 0.3) problems += 5;
    else if (raised > 0.07) problems += 0.5;
    if (top.up < Math.cos((15 * Math.PI) / 180)) problems++;
    if (!b.asleep && (len(b.v) > 1 || len(b.w) > 3)) problems += 0.5;
    snapAngle = Math.max(snapAngle, qAngle(qMul(rest.q, qConj(b.q))));
    return { x: [b.x[0], rest.y, b.x[2]], q: rest.q, ext: footprint(shape, rest.q) };
  });
  const inside = (a) => {
    a.x[0] = Math.max(-tray.w / 2 + a.ext, Math.min(tray.w / 2 - a.ext, a.x[0]));
    a.x[2] = Math.max(-tray.d / 2 + a.ext, Math.min(tray.d / 2 - a.ext, a.x[2]));
  };
  for (let pass = 0; pass < 16; pass++) {
    for (let i = 0; i < n; i++) {
      const a = target[i];
      if (bodies[i].fixed) continue;
      inside(a);
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const b = target[j];
        const dx = a.x[0] - b.x[0];
        const dz = a.x[2] - b.x[2];
        const dist = Math.hypot(dx, dz) || 1e-6;
        const need = (a.ext || shape.radius) * 0.86 + (b.ext || shape.radius) * 0.86;
        if (dist >= need) continue;
        const push = need - dist;
        const share = bodies[j].fixed ? 1 : 0.5;
        a.x[0] += (dx / dist) * push * share;
        a.x[2] += (dz / dist) * push * share;
        if (!bodies[j].fixed) {
          b.x[0] -= (dx / dist) * push * 0.5;
          b.x[2] -= (dz / dist) * push * 0.5;
        }
      }
    }
    target.forEach((a, i) => {
      if (!bodies[i].fixed) inside(a);
    });
  }
  const last = frames[frames.length - 1];
  const moved = bodies.some(
    (b, k) => !b.fixed && (len(sub(target[k].x, b.x)) > 0.004 || qAngle(qMul(target[k].q, qConj(b.q))) > 0.004),
  );
  const snapFrames = moved ? Math.round(SNAP_MS / FRAME_MS) : 0;
  // A die already at rest takes its exact resting place in the last picture.
  if (!moved) target.forEach((tg, k) => last.set([...tg.x, ...tg.q], k * 7));
  for (let i = 1; i <= snapFrames; i++) {
    const u = i / snapFrames;
    const e = u * u * (3 - 2 * u);
    const f = new Float32Array(n * 7);
    for (let k = 0; k < n; k++) {
      const x0 = [last[k * 7], last[k * 7 + 1], last[k * 7 + 2]];
      const q0 = [last[k * 7 + 3], last[k * 7 + 4], last[k * 7 + 5], last[k * 7 + 6]];
      const x = add(x0, scale(sub(target[k].x, x0), e));
      f.set(x, k * 7);
      f.set(qSlerp(q0, target[k].q, e), k * 7 + 3);
    }
    frames.push(f);
  }
  const duration = (frames.length - 1) * FRAME_MS;
  const settle = bodies.map((b) => (b.fixed ? 0 : b.settle >= 0 ? Math.min(b.settle, duration) : duration));
  const tops = target.map((tg) => topOf(shape, tg.q).index + 1);
  return { frames, duration, simMs, impacts, settle, tops, problems, snapAngle, final: target };
}

/** How far a die lying with turn `q` reaches from its centre across the floor. */
function footprint(shape, q) {
  let m = 0;
  for (const p of shape.points) {
    const r = qRotate(q, p);
    m = Math.max(m, Math.hypot(r[0], r[2]));
  }
  return m;
}

/**
 * The throw to show: simulated with `seed`, and with the next seeds while one ends with a die leaning, raised or
 * still moving (at most `tries`, and no new try once `budgetMs` of work have passed, so a tap is answered at
 * once); the best one found.
 */
export function planThrow({ sides, held, poses, tray, seed, tries = 5, budgetMs = 0, clock = null }) {
  let best = null;
  const t0 = clock ? clock() : 0;
  for (let i = 0; i < tries; i++) {
    const sim = simulate({ sides, held, poses, tray, seed: (seed + i * 7919) >>> 0 });
    const score = sim.problems * 10 + sim.snapAngle;
    if (!best || score < best.score) best = Object.assign(sim, { score });
    if (sim.problems === 0 && sim.snapAngle < 0.2) break;
    if (budgetMs && clock && clock() - t0 > budgetMs) break;
  }
  return best;
}

/** How long one die takes to tip onto its face in the calm throw, and the longest the last die waits to start. */
export const TIP_MS = 360;
export const TIP_STAGGER_MS = 90;

/**
 * The calm throw, for when less motion is asked for: nothing flies. Each die not kept turns over in its place, on
 * the floor, the shortest way from where it lies onto the value drawn (`values`); a die that shows its value
 * already rocks up on an edge and back down, a little turned. The dice start a few hundredths of a second apart.
 * Returns { duration (ms), settle [ms, as each die comes to rest], final [{ pos, quat }], at(k, ms) → { pos, quat
 * } }.
 */
export function planTip({ sides, held, poses, values, seed = 1 }) {
  const shape = dieShape(sides);
  const rnd = mulberry32(seed);
  const n = poses.length;
  const gap = n > 1 ? Math.min(30, TIP_STAGGER_MS / (n - 1)) : 0;
  // The centre's height that keeps the die's lowest point on the floor.
  const onFloor = (q) => Math.max(...shape.points.map((p) => -qRotate(q, p)[1]));
  const dice = poses.map((p, k) => {
    if (held[k]) return null;
    const v = values[k];
    let best = null;
    for (let i = 0; i < 36; i++) {
      const yaw = (i / 36) * Math.PI * 2;
      const q = restingTurn(shape, v, yaw);
      const a = qAngle(qMul(q, qConj(p.quat)));
      if (!best || a < best.a) best = { q, a, yaw };
    }
    const same = best.a < 0.5;
    const to = same ? restingTurn(shape, v, best.yaw + (rnd() < 0.5 ? -1 : 1) * 0.9) : best.q;
    const side = rnd() * Math.PI * 2;
    return {
      delay: k * gap,
      from: p.quat,
      to,
      rock: same ? 0.55 : 0,
      axis: [Math.cos(side), 0, Math.sin(side)],
      x: p.pos[0],
      z: p.pos[2],
      final: { pos: [p.pos[0], shape.restHeight[v - 1], p.pos[2]], quat: to },
    };
  });
  const settle = dice.map((d) => (d ? d.delay + TIP_MS : 0));
  return {
    duration: Math.max(0, ...settle),
    settle,
    final: dice.map((d, k) => (d ? d.final : poses[k])),
    at(k, ms) {
      const d = dice[k];
      if (!d) return poses[k];
      const u = Math.max(0, Math.min(1, (ms - d.delay) / TIP_MS));
      if (u >= 1) return d.final;
      const e = u * u * (3 - 2 * u);
      let q = qSlerp(d.from, d.to, e);
      if (d.rock) q = qMul(qAxisAngle(d.axis, d.rock * Math.sin(Math.PI * e)), q);
      return { pos: [d.x, onFloor(q), d.z], quat: q };
    },
  };
}

/** How straight up value `v` points for the turn `q`: 1 when it is exactly on top. */
export function upness(shape, q, v) {
  return qRotate(q, shape.readDirs[v - 1])[1];
}
