// The clock of a real-time game: the time of the frames in, the game's steps out. Game time (the countdown, every
// pick-up's and effect's timer, the rivals and the stones) passes only in steps, so a clock that takes no step stops
// all of it.
//
// A run that comes back from a pause (the pause card, Back, the app sent away and back, a run saved earlier) waits
// for the player: `hold` stops the clock, and only the player's next swipe, tap or key (`release`) starts it again.
// The snake then moves on at once, on the very next frame, from the cells where it held, so nothing jumps back.

import { step, stepMs } from "./engine.mjs";

export function createClock() {
  return { acc: 0, held: false };
}

/** The run waits for the player: until `release`, no time passes and nothing moves. */
export function hold(c) {
  c.held = true;
}

/** The player's first input after a hold: the next frame takes a step at once. */
export function release(c, g) {
  if (!c.held) return;
  c.held = false;
  c.acc = stepMs(g);
}

/**
 * Moves the clock on by `ms` of frame time and takes the steps that are due (never more than two at once after a
 * stall), calling `onStep(events)` after each. Returns false when the clock does not run (held, or the game is over).
 */
export function advance(c, g, ms, onStep) {
  if (c.held || g.over) return false;
  c.acc += ms;
  let len = stepMs(g);
  if (c.acc > len * 2) c.acc = len * 2;
  while (c.acc >= len && !g.over) {
    c.acc -= len;
    onStep(step(g));
    len = stepMs(g);
  }
  return true;
}
