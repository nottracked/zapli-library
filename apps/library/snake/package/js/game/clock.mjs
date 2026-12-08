// The clock of a real-time game: the time of the frames in, the game's steps out. Game time (the countdown, every
// pick-up's and effect's timer, the rivals and the stones) passes only in steps, so a clock that takes no step stops
// all of it.
//
// A run that comes back from a pause (the pause card, Back, the app sent away and back, a run saved earlier) waits
// for the player: `hold` stops the clock, and only the player's next swipe, tap or key (`release`) starts it again.
// The snake then moves on at once, on the very next frame, from the cells where it held, so nothing jumps back.
//
// Turns go through the clock (`turn`): the drawing shows the head sliding into the cell a step has just put it in,
// so a turn that comes early in a step, while the head is still near the cell it is leaving, is taken from that cell
// at once (the engine takes the step again with it) instead of a cell later. The clock keeps the game as it was
// before its last step, and what that step reported, for that.

import { step, stepMs, snapshot, player, retake, turn as waitingTurn } from "./engine.mjs";

/** How far into a step a turn is still taken from the cell the head is leaving. */
export const EARLY = 1 / 3;

export function createClock() {
  return { acc: 0, held: false, before: null, shown: null };
}

/** The run waits for the player: until `release`, no time passes and nothing moves. */
export function hold(c) {
  c.held = true;
  c.before = null;
}

/** The player's first input after a hold: the next frame takes a step at once. */
export function release(c, g) {
  if (!c.held) return;
  c.held = false;
  c.before = null;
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
    const me = player(g);
    c.before = me.alive && !me.queue.length ? snapshot(g) : null;
    const ev = step(g);
    c.shown = ev;
    onStep(ev);
    len = stepMs(g);
  }
  return true;
}

/**
 * A turn of the player's snake (0 up, 1 right, 2 down, 3 left). In the first third of a step, after a step in which
 * the snake went straight on, the turn is taken from the cell the head is leaving, when the engine may (retake).
 * Otherwise it waits for the next step, like every turn before (the engine's turn: at most two wait, never one back
 * into the neck). Returns the step taken again ({ events it adds, from: the way the head was going, at: how far the
 * step had gone, 0 to 1 }), or whether the turn waits (true) or is ignored (false).
 */
export function turn(c, g, d) {
  const len = stepMs(g);
  if (!c.held && c.before && c.acc < len * EARLY) {
    const from = player(g).moved;
    const events = retake(g, c.before, c.shown || [], d);
    if (events) {
      c.before = null;
      c.shown = null;
      return { events, from, at: c.acc / len };
    }
  }
  return waitingTurn(g, d);
}
