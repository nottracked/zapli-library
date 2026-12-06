// The timing of the page's motion, kept apart from the page so the checks can read it.
//
// A goal: the table jolts toward the goal and settles (SHAKE_TIME), ice chips spray from the goal mouth, the score
// flips; after GOAL_BEAT the last 1.25 s before the goal play again in slow motion over REPLAY_TIME, slowing toward
// the moment the puck goes in, and hold for REPLAY_HOLD. Then the puck drops onto the table for the next serve
// (DROP_TIME, a picture only: the puck is in play at once). A tap skips everything up to the serve. With calm
// effects there is no jolt, no spray and no replay: the score changes and the puck is served after CALM_GOAL.
//
// Ambient motion (the start screen's table, where two computers play) runs only for AMBIENT_MS after the last touch,
// slowing to a stop over EASE_MS; then the page draws nothing until the next touch.
//
// An announcement over the table (sudden death, whose puck it is after a goal) lands with a bounce, stays for
// SUDDEN_MS or SERVE_MS (or until the next touch of the table) and fades over CALLOUT_OUT_MS.

export const AMBIENT_MS = 5000;
export const EASE_MS = 1000;
export const GOAL_BEAT = 0.75;
export const REPLAY_TIME = 1.7;
export const REPLAY_HOLD = 0.3;
export const SHAKE_TIME = 0.42;
export const SHAKE_PX = 7;
export const DROP_TIME = 0.35;
export const CALM_GOAL = 0.6;
export const FLIP_MS = 420;
/** The result's figures count up from nothing over COUNT_TIME seconds. */
export const COUNT_TIME = 0.8;
export const SUDDEN_MS = 2600;
export const SERVE_MS = 2200;
export const CALLOUT_OUT_MS = 320;

/** How fast ambient motion runs at `now` when it lasts until `until` (ms): 1, easing to 0 over the last EASE_MS. */
export function ambientRate(now, until) {
  const left = until - now;
  if (left <= 0) return 0;
  return Math.min(1, left / EASE_MS);
}

/**
 * Which part of the recording (0 = its start, 1 = the goal) shows `t` seconds into the replay: quick at first, then
 * slower and slower toward the goal (a quarter of real speed at the end), and exactly 1 from REPLAY_TIME on.
 */
export function replayAt(t) {
  if (t <= 0) return 0;
  if (t >= REPLAY_TIME) return 1;
  const u = t / REPLAY_TIME;
  return u * (1.7 - 0.7 * u);
}

/** How far the table is jolted `t` seconds after a goal, as a share of SHAKE_PX: a kick that rings down to 0. */
export function shakeAt(t) {
  if (t <= 0 || t >= SHAKE_TIME) return 0;
  const k = 1 - t / SHAKE_TIME;
  return Math.sin(t * 46) * k * k;
}

/** The figure shown `t` seconds into a count: from 0, fast first and slowing, and exactly `target` at the end. */
export function countAt(target, t) {
  if (t >= COUNT_TIME) return target;
  if (t <= 0) return 0;
  return Math.round(target * (1 - (1 - t / COUNT_TIME) ** 3));
}
