// Timing curves and the small physics every moving picture of the game shares. They are pure functions of time, so
// the checks run them without a browser: each one ends exactly on its target, and nothing here keeps state.

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;

/** Fast start, soft landing. */
export const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
/** Slow start, gathering speed: something falling. */
export const easeIn = (t) => {
  const u = clamp(t);
  return u * u;
};
export const easeInOut = (t) => {
  const u = clamp(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
/** Runs past the target and settles back on it; `k` sets how far (1.7 is about a tenth). Exactly 1 at the end. */
export const backOut = (t, k = 1.7) => {
  const u = clamp(t) - 1;
  return 1 + (k + 1) * u * u * u + k * u * u;
};

/**
 * A damped swing: 1 at `ms` 0, then smaller swings either side of 0, `cycles` of them over `dur`; 0 before the start
 * and from `dur` on, so whatever it bends is exactly straight again when it ends.
 */
export function wobble(ms, dur, cycles = 1.5) {
  if (ms < 0 || ms >= dur) return 0;
  const t = ms / dur;
  return Math.exp(-4 * t) * Math.cos(2 * Math.PI * cycles * t) * (1 - t);
}

/** The squash of a piece that lands: wider and lower at the touch, then a little taller, then exactly square. */
export function squash(ms, dur, amount = 1) {
  const w = wobble(ms, dur, 1.25) * amount;
  return { sx: 1 + 0.1 * w, sy: 1 - 0.15 * w };
}

/** Moves `cur` toward `target` as a spring with no overshoot would, in `dt` ms with time constant `tau` ms. */
export function approach(cur, target, dt, tau) {
  return target + (cur - target) * Math.exp(-Math.max(0, dt) / Math.max(1, tau));
}

/** The most a held piece leans, in radians (about 8 degrees). */
export const MAX_TILT = 0.14;

/** How far a held piece leans for the finger's speed across the screen (`vx` in pixels a second). */
export function tiltFor(vx, cell) {
  return clamp(vx / Math.max(1, cell * 32), -1, 1) * MAX_TILT;
}

/** A number counting up from `from` to `to`; `t` runs from 0 to 1 and gives exactly `to` at 1 and after. */
export function countUp(from, to, t) {
  if (t >= 1) return to;
  return Math.round(lerp(from, to, easeOut(t)));
}

/** How long a score counts up for a gain of `points`: a little longer for a bigger gain, never past 0.9 s. */
export function countTime(points) {
  return Math.round(clamp(320 + Math.sqrt(Math.max(0, points)) * 22, 320, 900));
}

/** A tiny repeatable random number source (for where the pieces of a broken block fly). */
export function makeJitter(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
