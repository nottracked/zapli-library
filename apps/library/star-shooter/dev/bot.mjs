// Bots that play the game in the checks. Both only steer the ship (it fires by itself) and set off the tide when it
// is charged and they are in trouble.
//
// The steady bot looks ahead: every other step it tries 49 places within its reach (still, or 16 directions at three
// distances), follows each at its own top speed of 380 units a second through the next 0.7 s of creatures, shots,
// rocks, lanes and the boss as they will move (js/game/sim threatsAt), and flies to the safest one that keeps it under
// its target. The clumsy bot plans five times a second, sees 0.4 s ahead, tries 17 places, flies at 230 units a
// second and wanders instead of aiming.

import {
  W,
  H,
  DT,
  SHIP_R,
  SHIP_MIN_X,
  SHIP_MAX_X,
  SHIP_MIN_Y,
  SHIP_MAX_Y,
  TIDE_FULL,
} from "../package/js/game/consts.mjs";
import { threatsAt } from "../package/js/game/sim.mjs";
import { BOSSES } from "../package/js/game/bosses.mjs";
import { makeRng } from "../package/js/core/rng.mjs";

const STEADY = {
  every: 2,
  speed: 380,
  horizon: [0.05, 0.1, 0.16, 0.23, 0.3, 0.38, 0.47, 0.57, 0.7],
  dirs: 16,
  rings: [26, 60, 110],
  margin: 3,
};
const CLUMSY = { every: 12, speed: 230, horizon: [0.1, 0.2, 0.3, 0.4], dirs: 8, rings: [45, 90], margin: 0.5 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** A bot: a function from the run to the step's input. */
export function makeBot({ clumsy = false, seed = 7 } = {}) {
  const cfg = clumsy ? CLUMSY : STEADY;
  const rng = makeRng(seed);
  const T = cfg.horizon.map(() => []);
  const L = cfg.horizon.map(() => []);
  const near = cfg.horizon.map(() => []);
  let finger = null;
  let goal = null;
  let n = 0;
  let wander = W / 2;
  let danger = false;

  function aimX(sim) {
    const s = sim.ship;
    if (clumsy) {
      wander = clamp(wander + (rng() - 0.5) * 90, 40, W - 40);
      return wander;
    }
    const b = sim.boss;
    if (b && !b.entering) {
      const def = BOSSES[b.key];
      let bi = -1;
      def.parts.forEach((p, i) => {
        if (!b.broken[p.id] && (bi < 0 || p.mult > def.parts[bi].mult)) bi = i;
      });
      if (bi >= 0) return b.pos[bi][0];
    }
    // A capsule close by first; else the creature lowest on the field above the ship.
    let best = null;
    for (let i = 0; i < sim.pickups.n; i++) {
      const p = sim.pickups.items[i];
      if (p.kind !== "shard" && p.y > H * 0.25 && Math.abs(p.x - s.x) < 200) return p.x;
    }
    for (let i = 0; i < sim.enemies.n; i++) {
      const e = sim.enemies.items[i];
      if (!e.seen || e.y > s.y - 60) continue;
      if (!best || e.y > best.y) best = e;
    }
    return best ? best.x : W / 2;
  }

  function plan(sim) {
    const s = sim.ship;
    const sx = s.x;
    const sy = s.y;
    cfg.horizon.forEach((tau, k) => {
      threatsAt(sim, tau, T[k], L[k]);
      const out = near[k];
      out.length = 0;
      const t = T[k];
      for (let j = 0; j < t.length; j += 3) {
        if (Math.abs(t[j] - sx) < 200 && Math.abs(t[j + 1] - sy) < 200) out.push(t[j], t[j + 1], t[j + 2]);
      }
    });
    const prefX = aimX(sim);
    const prefY = H * 0.8;
    let best = null;
    let bestScore = -Infinity;
    let bestHit = false;
    const cands = [[sx, sy]];
    for (const r of cfg.rings) {
      for (let d = 0; d < cfg.dirs; d++) {
        const a = (Math.PI * 2 * d) / cfg.dirs;
        cands.push([
          clamp(sx + Math.cos(a) * r, SHIP_MIN_X, SHIP_MAX_X),
          clamp(sy + Math.sin(a) * r, SHIP_MIN_Y + 40, SHIP_MAX_Y),
        ]);
      }
    }
    for (const [cx, cy] of cands) {
      const dx = cx - sx;
      const dy = cy - sy;
      const dist = Math.hypot(dx, dy) || 1;
      let worst = Infinity;
      let hitAt = -1;
      let px = sx;
      let py = sy;
      for (let k = 0; k < cfg.horizon.length; k++) {
        const travel = Math.min(dist, cfg.speed * cfg.horizon[k]);
        px = sx + (dx / dist) * travel;
        py = sy + (dy / dist) * travel;
        const t = near[k];
        for (let j = 0; j < t.length; j += 3) {
          const d = Math.hypot(px - t[j], py - t[j + 1]) - t[j + 2] - SHIP_R;
          if (d < worst) worst = d;
        }
        const l = L[k];
        for (let j = 0; j < l.length; j += 2) {
          const d = Math.abs(px - l[j]) - l[j + 1] / 2 - SHIP_R;
          if (d < worst) worst = d;
        }
        if (worst < cfg.margin) {
          hitAt = k;
          break;
        }
      }
      let score;
      if (hitAt >= 0) score = -1e6 + hitAt * 1e4 + worst;
      else {
        score = Math.min(worst, 34) * 3 - Math.abs(px - prefX) * 0.55 - Math.abs(py - prefY) * 0.35;
        if (px < 30 || px > W - 30) score -= 20;
      }
      if (score > bestScore) {
        bestScore = score;
        best = [cx, cy];
        bestHit = hitAt >= 0;
      }
    }
    danger = bestHit;
    return best;
  }

  return function decide(sim) {
    const s = sim.ship;
    if (!finger) finger = [s.x, s.y];
    if (n++ % cfg.every === 0) goal = plan(sim);
    // The finger moves toward the goal at the bot's own speed; the ship follows the finger.
    finger[0] = s.x;
    finger[1] = s.y;
    const dx = goal[0] - finger[0];
    const dy = goal[1] - finger[1];
    const d = Math.hypot(dx, dy);
    const stepLen = cfg.speed * DT;
    if (d > stepLen) {
      finger[0] += (dx / d) * stepLen;
      finger[1] += (dy / d) * stepLen;
    } else {
      finger[0] = goal[0];
      finger[1] = goal[1];
    }
    const tide = s.charge >= TIDE_FULL && danger;
    return { active: true, x: finger[0], y: finger[1], tide };
  };
}
