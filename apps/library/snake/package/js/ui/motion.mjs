// The timing of the page's motion, kept apart from the page so the checks can read it.
//
// Ambient motion (the start screen's snake, the glow of the screens) runs only while someone is there: for AMBIENT_MS
// after the last touch or key (and after arriving at the start screen), then the page draws nothing until the next
// touch. It never runs while a game is paused, the page is hidden or effects are calm.
//
// A finished game shows its result card once the crash or the cleared level has played out: at most RESULT_WAIT_MS
// after the game ended, at once on a tap. Its figures count up and its stars arrive one by one; a tap shows the end.

export const AMBIENT_MS = 5000;
/** When the player cuts off a big rival, the game holds still this long while the body bursts. */
export const HIT_STOP_MS = 260;
export const RESULT_WAIT_MS = 1400;
export const STAR_AT = [0.3, 0.6, 0.9];
export const COUNT_FROM = 0.15;
export const COUNT_TIME = 0.8;

/** The figure shown `t` seconds into the count: from 0, fast first and slowing, and exactly `target` at the end. */
export function countAt(target, t) {
  if (t >= COUNT_TIME) return target;
  if (t <= 0) return 0;
  const k = 1 - (1 - t / COUNT_TIME) ** 3;
  return Math.round(target * k);
}

/** How far a step has gone for drawing: the time banked since the last step over the step's length, at most 1. */
export function stepFraction(acc, ms) {
  return ms > 0 ? Math.max(0, Math.min(1, acc / ms)) : 1;
}
