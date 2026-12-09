// How the wheel moves on top of its spin plan (js/tools/wheel.mjs): the plan's slow, ever slower last turn carries
// the wheel a hair past its stop, still inside the slice drawn, and it then eases back onto the planned point, as a
// heavy wheel rocks back against its axle; all within the plan's own time. And the pointer: a springy flap that the
// pegs push aside and let go. Nothing here draws, so the checks in dev/ follow both.

import { pointerAt, rotationAt, sliceAt } from "./wheel.mjs";

const TAU = Math.PI * 2;
export const SETTLE_MS = 340;

/**
 * The wheel's turn over time for `plan` landing in `slices`: { duration (ms), to, at(ms) }. The way back never
 * leaves the slice the plan lands in: it reaches at most 40 % of the way to that slice's next edge, and 0.05 radians.
 */
export function wheelMotion(plan, slices) {
  if (!plan.duration) return { duration: 0, to: plan.to, at: () => plan.to };
  const dir = plan.to >= plan.from ? 1 : -1;
  const k = sliceAt(slices, plan.to);
  let over = 0;
  if (k >= 0 && slices.length > 1) {
    const s = slices[k];
    const p = pointerAt(plan.to);
    // Turning on clockwise (dir 1) moves the pointer towards the slice's start, the other way towards its end.
    const room = (dir > 0 ? p - s.start : s.end - p) * TAU;
    over = Math.max(0, Math.min(0.05, room * 0.4));
  }
  const back = over > 0 ? Math.min(SETTLE_MS, plan.duration * 0.2) : 0;
  const ahead = { from: plan.from, to: plan.to + dir * over, duration: plan.duration - back };
  return {
    duration: plan.duration,
    to: plan.to,
    at(ms) {
      if (ms >= plan.duration) return plan.to;
      if (ms <= ahead.duration) return rotationAt(ahead, ms);
      const u = (ms - ahead.duration) / back;
      const e = u * u * (3 - 2 * u);
      return plan.to + dir * over * (1 - e);
    },
  };
}

/** The calm turn's length, its largest arc (radians) and how long the picture before it takes to fade out. */
export const CALM_TURN = { ms: 360, arc: 0.6, fade: 160 };

/**
 * The calm turn, for when less motion is asked for: no spin. The wheel eases onto the planned point `to` over at
 * most CALM_TURN.arc, slowing to a stop. When the point is farther from where the wheel stands (`from`), the turn
 * starts that arc before it, and the picture of the wheel as it stood fades out over the first CALM_TURN.fade ms.
 * Returns { duration (ms), to, start, at(ms) (the turn), fade(ms) (0 to 1: how far the turning picture has faded
 * in over the old one; always 1 when it starts where the wheel stands) }.
 */
export function calmWheelMotion(from, to) {
  const arc = Math.min(Math.abs(to - from), CALM_TURN.arc);
  const start = to - (to >= from ? 1 : -1) * arc;
  const jumps = Math.abs(start - from) > 1e-9;
  const ms = CALM_TURN.ms;
  return {
    duration: ms,
    to,
    start,
    at(t) {
      if (t >= ms) return to;
      const u = Math.max(0, t) / ms;
      return start + (to - start) * Math.sin((u * Math.PI) / 2);
    },
    fade: (t) => (jumps ? Math.min(1, Math.max(0, t) / CALM_TURN.fade) : 1),
  };
}

/** The pointer's spring: about seven swings a second, losing a fifth of each swing. */
export const POINTER = { stiffness: 1900, damping: 17, max: 0.62 };

/**
 * One step of the pointer flap hanging over the wheel: `p` its state { a (radians, positive swings the tip left),
 * v }, `rot` the wheel's turn now, `dir` the way it turns, `pegs` the edges' places (fractions of a turn), `g` the
 * sizes { peg (radius of the peg's circle, from the centre), reach (distance from pin to where the flap crosses that
 * circle), contact (half the flap's width there plus a peg's radius), release (how far past the top a peg lets go,
 * radians) }. A peg pushes the flap aside until it passes `release`; then the spring swings it back.
 */
export function stepPointer(p, rot, dir, pegs, g, dt) {
  let bound = dir >= 0 ? Infinity : -Infinity;
  for (const e of pegs) {
    let d = (e * TAU + rot) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    if (Math.abs(d) > 0.6) continue;
    const x = g.peg * Math.sin(d);
    if (dir >= 0 && d <= g.release) {
      // Pegs move right: one left of the flap's tip pushes it right (a negative swing).
      bound = Math.min(bound, -Math.asin(Math.max(-1, Math.min(1, (x + g.contact) / g.reach))));
    } else if (dir < 0 && d >= -g.release) {
      bound = Math.max(bound, Math.asin(Math.max(-1, Math.min(1, (g.contact - x) / g.reach))));
    }
  }
  let { a, v } = p;
  if (Number.isFinite(bound)) {
    const limit = Math.max(-POINTER.max, Math.min(POINTER.max, bound));
    if ((dir >= 0 && a > limit) || (dir < 0 && a < limit)) {
      v = (limit - a) / dt;
      a = limit;
      return { a, v: Math.max(-25, Math.min(25, v)), pushed: true };
    }
  }
  v += (-POINTER.stiffness * a - POINTER.damping * v) * dt;
  a += v * dt;
  if (Math.abs(a) > POINTER.max) {
    // The flap's stop: it knocks against it and bounces back a little.
    a = Math.sign(a) * POINTER.max;
    v = -v * 0.3;
  }
  return { a, v, pushed: false };
}
