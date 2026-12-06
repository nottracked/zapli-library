// The computer's mallet. It plays as a person would: it sees the puck as it was a moment ago (its reaction time),
// moves no faster than its top speed (the table's physics holds it to that and to its own half), misreads fast pucks
// and shots off the side walls now and then, defends the line
// in front of its goal, and when the puck is in its half it gets behind it and strikes it at the goal, straight or
// off a side wall. Stronger levels react sooner, move faster, guess where the puck goes and aim more truly; every
// level can be beaten.
//
// The plan works in the computer's own view of the table: its goal at y = 0 and its half y < MID, whichever end it
// plays. All its randomness comes from the match's generator, so a saved match goes on the same.

import { W, H, MID, PUCK_R } from "./table.mjs";
import { gauss } from "../core/rng.mjs";

/**
 * The four strengths. delay: seconds it sees late; vmax: its mallet's top speed (units a second); noise: how far off
 * its guess of the puck's line is (units, more for a fast puck); read: the chance it works out a bounce off a side
 * wall; aim: how far its shots stray (units at the goal); think: seconds between fresh decisions; bank: the share of
 * shots off a side wall; guard: how far forward of its goal it defends.
 */
export const LEVELS = [
  { key: "easy", delay: 0.3, vmax: 520, noise: 46, read: 0, aim: 90, think: 0.2, bank: 0.15, guard: 64 },
  { key: "medium", delay: 0.22, vmax: 760, noise: 34, read: 0.3, aim: 60, think: 0.13, bank: 0.3, guard: 66 },
  { key: "hard", delay: 0.16, vmax: 1020, noise: 22, read: 0.6, aim: 34, think: 0.09, bank: 0.4, guard: 70 },
  { key: "expert", delay: 0.11, vmax: 1300, noise: 13, read: 0.85, aim: 16, think: 0.06, bank: 0.45, guard: 72 },
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Folds an x position back into the table, as the side walls reflect a puck's line. */
export function foldX(x) {
  const lo = PUCK_R;
  const span = W - 2 * PUCK_R;
  let u = (x - lo) % (2 * span);
  if (u < 0) u += 2 * span;
  return lo + (u > span ? 2 * span - u : u);
}

/** A computer player for `side` (-1: the far end, 1: the near end) at `level` (0 to 3). */
export function createAI(level, side, step) {
  const L = LEVELS[clamp(level | 0, 0, LEVELS.length - 1)];
  return {
    level: LEVELS.indexOf(L),
    side,
    lag: Math.max(1, Math.round(L.delay / step)),
    seen: [],
    think: 0,
    aimX: W / 2,
    guess: 0,
    reads: false,
    strike: 0,
    tries: 0,
    jam: 0,
    back: 0,
  };
}

/** The AI's state as plain data, and back. */
export function aiSnapshot(ai) {
  return JSON.parse(JSON.stringify(ai));
}

export function restoreAI(snap) {
  return snap && Array.isArray(snap.seen) ? JSON.parse(JSON.stringify(snap)) : null;
}

/**
 * The point the computer's mallet heads for this step, in table coordinates. `w` is the world, `rng` the match's
 * generator, `dt` the step.
 */
export function aiTarget(ai, w, rng, dt) {
  const L = LEVELS[ai.level];
  const s = ai.side;
  const ly = (y) => (s < 0 ? y : H - y);
  const lvy = (vy) => (s < 0 ? vy : -vy);
  // What it sees now is what was there `lag` steps ago.
  ai.seen.push(w.pucks.map((p) => [p.x, ly(p.y), p.vx, lvy(p.vy), p.live ? 1 : 0]));
  while (ai.seen.length > ai.lag) ai.seen.shift();
  const view = ai.seen[0];
  const mallet = w.mallets.find((m) => m.side === s);
  const me = { x: mallet.x, y: ly(mallet.y) };
  const R = PUCK_R + mallet.r;
  ai.think -= dt;
  if (ai.think <= 0) {
    ai.think = L.think;
    ai.guess = gauss(rng) * L.noise;
    ai.reads = rng() < L.read;
    if (ai.strike <= 0) {
      // A fresh shot: straight at the goal, or off the left or right wall (aimed at the goal's mirror image).
      const r = rng();
      const jitter = gauss(rng) * L.aim;
      if (r < L.bank / 2) ai.aimX = 2 * PUCK_R - W / 2 + jitter;
      else if (r < L.bank) ai.aimX = 2 * (W - PUCK_R) - W / 2 + jitter;
      else ai.aimX = W / 2 + jitter;
    }
  }
  if (ai.strike > 0) ai.strike -= dt;

  // The puck that matters: of those it sees in play, the one coming at its goal soonest, else the nearest.
  let P = null;
  let best = Infinity;
  for (const v of view) {
    if (!v[4]) continue;
    const coming = v[3] < -30 ? v[1] / -v[3] : 5 + v[1] / 100;
    if (coming < best) {
      best = coming;
      P = { x: v[0], y: v[1], vx: v[2], vy: v[3] };
    }
  }
  let tx = W / 2;
  let ty = L.guard + 26;
  // A puck held against a wall by its own mallet for half a second: it lets go and steps back, as a person would.
  if (P && Math.hypot(P.x - me.x, P.y - me.y) < R + 4) ai.jam += dt;
  else ai.jam = 0;
  if (ai.jam > 0.5) {
    ai.jam = 0;
    ai.back = 0.3;
    ai.strike = 0;
  }
  if (ai.back > 0 && P) {
    ai.back -= dt;
    const d = Math.hypot(me.x - P.x, me.y - P.y) || 1;
    tx = me.x + ((me.x - P.x) / d) * 60 + (W / 2 - me.x) * 0.2;
    ty = me.y + ((me.y - P.y) / d) * 60 + (MID / 2 - me.y) * 0.2;
  } else if (P) {
    const speed = Math.hypot(P.vx, P.vy);
    const mine = P.y < MID + PUCK_R * 0.5;
    const coming = P.vy < -40;
    const guardY = L.guard;
    if (coming && speed > 380 && P.y > guardY) {
      // Defend: stand where the puck will cross the guard line.
      // Where the puck crosses the guard line; a bounce off a side wall is read right only sometimes.
      const tHit = (P.y - guardY) / -P.vy;
      let x = P.x + P.vx * tHit;
      if (x < PUCK_R || x > W - PUCK_R) x = ai.reads ? foldX(x) : clamp(x, PUCK_R, W - PUCK_R);
      tx = clamp(x + ai.guess * (0.5 + speed / 1500), W / 2 - 110, W / 2 + 110);
      ty = guardY;
      ai.strike = 0;
    } else if (mine) {
      [tx, ty] = attack(ai, L, P, me, R, mallet.r, dt);
    } else {
      // The puck is away: wait in front of the goal, leaning toward it.
      tx = W / 2 + (P.x - W / 2) * 0.35;
      ty = L.guard + 26;
      ai.strike = 0;
      ai.tries = 0;
    }
  }
  tx = clamp(tx, mallet.r, W - mallet.r);
  ty = clamp(ty, mallet.r, MID - mallet.r);
  return { x: tx, y: s < 0 ? ty : H - ty };
}

/** Get behind the puck on the line to the aim point, then drive through it. */
function attack(ai, L, P, me, R, mr, dt) {
  // Where the puck will be by the time the mallet gets there.
  let px = P.x;
  let py = P.y;
  for (let k = 0; k < 2; k++) {
    const tau = Math.min(0.5, Math.hypot(px - me.x, py - me.y) / L.vmax);
    px = foldX(P.x + P.vx * tau);
    py = clamp(P.y + P.vy * tau, PUCK_R, MID);
  }
  let dx = ai.aimX - px;
  let dy = H + 40 - py;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d;
  dy /= d;
  let bx = px - dx * (R + 6);
  let by = py - dy * (R + 6);
  if (by < mr + 1 || bx < mr || bx > W - mr) {
    // No room behind it (it lies against a wall): strike it out from the wall, toward the middle of the table.
    const sx = px < W / 2 ? 1 : -1;
    dy = clamp((py - mr - 2) / (R + 6), -0.6, 0.8);
    dx = sx * Math.sqrt(1 - dy * dy);
    bx = px - dx * (R + 6);
    by = py - dy * (R + 6);
  }
  if (ai.strike > 0) return [px + dx * 80, py + dy * 80];
  if (me.y > py + 6) {
    // On the wrong side of the puck: go round it, never through it toward the own goal.
    ai.tries = 0;
    const side = me.x < px ? -1 : 1;
    const gx = px + side * (R + 14);
    return [gx < PUCK_R + 30 || gx > W - PUCK_R - 30 ? px - side * (R + 14) : gx, py - R * 0.6];
  }
  if (Math.hypot(me.x - bx, me.y - by) < 16 || ai.tries > 0.8) {
    ai.strike = 0.22;
    ai.tries = 0;
    return [px + dx * 80, py + dy * 80];
  }
  ai.tries += dt;
  return [bx, by];
}
