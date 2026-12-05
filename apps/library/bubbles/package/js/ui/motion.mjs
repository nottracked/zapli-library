// The timing of the page's motion, kept apart from the page so the checks can read it.
//
// Ambient motion (the worlds' backdrops, the start screen's picture, the level picker's window and the gentle glows
// of the screens) runs only while someone is there: for AMBIENT_MS after the last touch or key on the screen on show
// (and after arriving at the start screen), slowing to a stop over the last EASE_MS. Then the page draws nothing until
// the next touch. It never runs while the game is paused, the page is hidden or effects are calm.
//
// A result counts its figures up from nothing, and its stars arrive one by one, each with its own sound; a tap shows
// the end at once.

export const AMBIENT_MS = 5000;
export const EASE_MS = 1000;

/** How fast ambient motion runs at `now` when it lasts until `until` (ms): 1, easing to 0 over the last EASE_MS. */
export function ambientRate(now, until) {
  const left = until - now;
  if (left <= 0) return 0;
  return Math.min(1, left / EASE_MS);
}

/** When each star of a result arrives, in seconds after the card opens. */
export const STAR_AT = [0.3, 0.62, 0.94];
/** The figures count up from COUNT_FROM seconds after the card opens, for COUNT_TIME seconds. */
export const COUNT_FROM = 0.15;
export const COUNT_TIME = 0.9;

/** The figure shown `t` seconds into the count: from 0, fast first and slowing, and exactly `target` at the end. */
export function countAt(target, t) {
  if (t >= COUNT_TIME) return target;
  if (t <= 0) return 0;
  const k = 1 - (1 - t / COUNT_TIME) ** 3;
  return Math.round(target * k);
}
