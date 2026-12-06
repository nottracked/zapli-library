// Plays a run with a bot, for the checks: steps until the run ends, a cleared sector leading on to the next. With
// `avoid` it keeps a snapshot every 0.1 s and judges every hit: avoidable when, from the state 0.5 s before it, a
// straight flight at 300 units a second (well under the ship's top speed) to some point within 150 units keeps the
// ship unharmed until 0.25 s after the hit. The candidates: staying put, and 24 directions at 45, 90 and 150 units.

import { DT } from "../package/js/game/consts.mjs";
import { createRun, step, drainEvents, snapshot, restoreRun, nextSector } from "../package/js/game/sim.mjs";

export const AVOID_BACK = 30; // frames: 0.5 s
export const AVOID_AFTER = 15; // frames: 0.25 s
export const AVOID_SPEED = 300;
const RADII = [45, 90, 150];

/** Whether the hit at `hitFrame` could have been avoided from the latest snapshot at least 0.5 s before it. */
export function avoidable(ring, hitFrame) {
  let base = null;
  for (const [f, snap] of ring) if (f <= hitFrame - AVOID_BACK) base = snap;
  if (!base) base = ring.length ? ring[0][1] : null;
  if (!base) return true;
  const cands = [[0, 0]];
  for (const r of RADII)
    for (let d = 0; d < 24; d++) cands.push([Math.cos((d * Math.PI) / 12) * r, Math.sin((d * Math.PI) / 12) * r]);
  for (const [ox, oy] of cands) {
    const sim = restoreRun(base);
    const gx = sim.ship.x + ox;
    const gy = sim.ship.y + oy;
    const f = [sim.ship.x, sim.ship.y];
    let hit = false;
    while (sim.frame < hitFrame + AVOID_AFTER && !hit) {
      const dx = gx - f[0];
      const dy = gy - f[1];
      const d = Math.hypot(dx, dy);
      const st = AVOID_SPEED * DT;
      if (d > st) {
        f[0] += (dx / d) * st;
        f[1] += (dy / d) * st;
      } else {
        f[0] = gx;
        f[1] = gy;
      }
      step(sim, { active: true, x: f[0], y: f[1], cap: AVOID_SPEED });
      for (const ev of drainEvents(sim)) if (ev.type === "hit") hit = true;
      if (sim.phase === "over") hit = true;
    }
    if (!hit) return true;
  }
  return false;
}

/**
 * Plays opts with the bot until the run ends or maxT seconds. Returns the run and a record: hits (frame, cause,
 * sector), unavoidable hits, sectors cleared (with their time), the end ("done", "over" or "time").
 */
export function play(opts, bot, { maxT = 1200, avoid = false, onEvent = null, until = null } = {}) {
  const sim = createRun(opts);
  const ring = [];
  const rec = { hits: [], unavoidable: [], cleared: [], end: "time", bosses: 0, bossTimes: [] };
  let bossIn = 0;
  let sectorStart = 0;
  while (sim.t < maxT) {
    if (avoid && sim.frame % 6 === 0) {
      ring.push([sim.frame, snapshot(sim)]);
      if (ring.length > 14) ring.shift();
    }
    step(sim, bot(sim));
    for (const ev of drainEvents(sim)) {
      if (onEvent) onEvent(ev, sim);
      if (ev.type === "hit") {
        const h = {
          frame: ev.frame,
          t: Math.round(sim.t * 10) / 10,
          cause: ev.cause,
          sector: sim.sector,
          phase: sim.phase,
          ward: ev.ward,
        };
        rec.hits.push(h);
        if (avoid && !avoidable(ring, ev.frame)) rec.unavoidable.push(h);
      }
      if (ev.type === "bossReady") bossIn = sim.t;
      if (ev.type === "bossDown") {
        rec.bosses++;
        rec.bossTimes.push(Math.round(sim.t - bossIn));
      }
      if (ev.type === "clear" || ev.type === "done") {
        rec.cleared.push({ sector: sim.sector, t: Math.round((sim.t - sectorStart) * 10) / 10 });
        sectorStart = sim.t;
      }
    }
    if (sim.phase === "clear") {
      nextSector(sim);
      ring.length = 0;
    }
    if (sim.phase === "over" || sim.phase === "done") {
      rec.end = sim.phase;
      break;
    }
    if (until && until(sim)) {
      rec.end = "until";
      break;
    }
  }
  return { sim, rec };
}
