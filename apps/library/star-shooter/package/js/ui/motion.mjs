// The timing of the page's motion, kept apart from the page so the checks can read it.
//
// Ambient motion (the start screen's scene) runs only while someone is there: for AMBIENT_MS after the last touch or
// key (and after arriving at the start screen), slowing to a stop over the last EASE_MS. Then the page draws nothing
// until the next touch. It never runs while the page is hidden or effects are calm.
//
// Play draws every frame while the run moves; paused, the loop stops once the last effect has ended. A result's
// figures count up from nothing and end on the decided figure; a tap shows the end at once. The result card comes
// RESULT_DELAY after a run ends, once the boss's break has played (a tap skips it).

export const AMBIENT_MS = 5000;
export const EASE_MS = 1000;
export const RESULT_DELAY = 1100;
export const BANNER_MS = 2400;
/** How far above the finger the ship keeps (field units), so the thumb never hides it. */
export const OFFSET = 64;
export const SENSITIVITY = [1, 1.3, 1.6, 2];

export function ambientRate(now, until) {
  const left = until - now;
  if (left <= 0) return 0;
  return Math.min(1, left / EASE_MS);
}

export const COUNT_FROM = 0.15;
export const COUNT_TIME = 0.9;

/** The figure shown `t` seconds into the count: from 0, fast first and slowing, and exactly `target` at the end. */
export function countAt(target, t) {
  if (t >= COUNT_TIME) return target;
  if (t <= 0) return 0;
  const k = 1 - (1 - t / COUNT_TIME) ** 3;
  return Math.round(target * k);
}

/**
 * Where the ship should go for a finger: it moves by the finger's movement (times the sensitivity) from where it
 * was when the finger came down, and never sits under the thumb: within 40 units to the side of the finger it stays
 * at least OFFSET above it.
 */
export function steer(anchor, finger, sens) {
  let x = anchor.sx + (finger.x - anchor.fx) * sens;
  let y = anchor.sy + (finger.y - anchor.fy) * sens;
  if (Math.abs(x - finger.x) < 40 && y > finger.y - OFFSET) y = finger.y - OFFSET;
  return { x, y };
}
