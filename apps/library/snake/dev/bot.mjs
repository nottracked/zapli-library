// The checks' player: the game's own autopilot (js/game/bots.mjs) steering the player's snake through a whole game.

import { createGame, step, player } from "../package/js/game/engine.mjs";
import { autoDir } from "../package/js/game/bots.mjs";

/** Plays a game to its end (or `maxSteps`) with the autopilot; returns the game. */
export function autoplay(cfg, maxSteps = 4000, onStep) {
  const g = createGame(cfg);
  for (let i = 0; i < maxSteps && !g.over; i++) {
    const s = player(g);
    const d = autoDir(g, s);
    s.queue = d === s.dir ? [] : [d];
    step(g);
    if (onStep) onStep(g);
  }
  return g;
}
