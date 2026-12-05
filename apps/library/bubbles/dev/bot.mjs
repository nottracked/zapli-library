// A bot that plays Bubbles with the game's own code, to prove that every level can be cleared with the shots it
// gives. Each turn it traces shots at angles every 0.8° (the same path the aim line draws), settles each distinct
// landing on a copy of the field with the bubble ready and with the next one (a swap), and takes the best by a simple
// score: bubbles popped and dropped first, then a bubble beside its own colour, never a bubble past the line.

import * as G from "../package/js/game/game.mjs";
import * as H from "../package/js/game/hex.mjs";
import * as Rl from "../package/js/game/rules.mjs";

const ANGLES = [];
for (let d = 8; d <= 172.001; d += 0.8) ANGLES.push((d * Math.PI) / 180);

function value(g, path, kind) {
  const b = Rl.cloneBoard(g);
  const [r, c] = path.cell;
  const res = Rl.settle(b, r, c, kind, path.hit);
  const n = res.popped.length;
  const m = res.fell.length;
  let s = n * 10 + m * 18;
  if (!n && Rl.isColour(kind)) {
    let same = 0;
    let other = 0;
    for (const [nr, nc] of H.neighbours(b.shift, r, c)) {
      const k = Rl.at(b, nr, nc);
      if (k === kind) same++;
      else if (k !== null) other++;
    }
    s += same * 6 - other;
  }
  if (!n && !Rl.isColour(kind)) s -= 40; // a prism or ripple that pops nothing is wasted
  const low = Rl.lowestRow(b);
  if (low < 0) return s + 10000;
  const bottom = H.cellY(b.top, low) + H.R;
  const drop = !n && g.ceilEvery && g.misses + 1 >= g.ceilEvery ? H.ROW_H : 0;
  const push = g.mode === "endless" && g.endless.left <= 1 ? H.ROW_H : 0;
  if (bottom + drop + push > H.LINE_Y) s -= 5000;
  s -= Math.max(0, r - 5) * 0.6;
  return s;
}

/** The best shot now: { angle, swap }. */
export function choose(g) {
  const landings = new Map();
  for (const a of ANGLES) {
    const path = H.trace(g, a);
    const k = `${path.cell}|${path.hit}`;
    if (!landings.has(k)) landings.set(k, { angle: a, path });
  }
  const kinds = g.queue[0] === g.queue[1] ? [g.queue[0]] : [g.queue[0], g.queue[1]];
  let best = null;
  for (const { angle, path } of landings.values()) {
    kinds.forEach((kind, i) => {
      const s = value(g, path, kind) - i * 0.5;
      if (!best || s > best.s) best = { s, angle, swap: i === 1 };
    });
  }
  return best;
}

/** Plays until the game ends or `limit` shots; returns the game. */
export function play(g, limit = 500) {
  for (let i = 0; i < limit && g.phase === "play"; i++) {
    const pick = choose(g);
    if (pick.swap) G.swap(g);
    G.fireNow(g, pick.angle);
    G.drainEvents(g);
  }
  return g;
}
