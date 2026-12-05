// The flight of the coin, worked out before it moves: it leaps from the dish, turns over end on end, lands a little
// tilted, hops once, and wobbles faster and faster as it settles flat, with the side drawn beforehand
// (js/tools/draws.mjs) on top. Nothing here draws; the checks in dev/ follow it to the end.
//
// The coin's own axis is y: heads faces +y, tails -y. Its turn at any moment is yaw · tilt · flip, where flip turns
// it end over end about x, tilt leans it about a level axis that goes round as it wobbles, and yaw turns it about
// the upright.

import { mulberry32, qAxisAngle, qMul } from "./vec.mjs";

export const COIN = { radius: 1, thickness: 0.13 };
export const FLIP_BUDGET_MS = 1450;

const UP = [0, 1, 0];
const X = [1, 0, 0];
const flipOf = (side) => (side === "tails" ? Math.PI : 0);

/** How high the centre is when the coin leans by `a` on its rim. */
export function groundHeight(a) {
  return COIN.radius * Math.sin(Math.abs(a)) + (COIN.thickness / 2) * Math.cos(a);
}

/** The coin lying still with `side` up, turned by `yaw`. */
export function restingCoin(side, yaw = 0) {
  return { pos: [0, COIN.thickness / 2, 0], quat: qMul(qAxisAngle(UP, yaw), qAxisAngle(X, flipOf(side))) };
}

/**
 * A flip from the side now up (`from`) to `side`. Returns { duration (ms), at(ms) → { pos, quat }, impacts [{ t,
 * strength }], side }. With `calm` it does not move at all: the view shows the side at once.
 */
export function planFlip({ side, from = "heads", seed = 1, calm = false, yaw = 0 }) {
  if (calm) {
    const rest = restingCoin(side, yaw);
    return { duration: 0, calm: true, side, impacts: [], at: () => rest, yaw };
  }
  const rnd = mulberry32(seed);
  const turns = 4 + Math.floor(rnd() * 2);
  const tAir = 0.74 + rnd() * 0.08;
  const tSettle = 0.56;
  const height = 1.75 + rnd() * 0.3;
  const lean = (0.32 + rnd() * 0.22) * (rnd() < 0.5 ? 1 : -1);
  const theta0 = flipOf(from);
  const thetaEnd = Math.PI * 2 * turns + flipOf(side);
  const drift = [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.35];
  const spinYaw = (rnd() - 0.5) * 1.6;
  const wobbleRate = (8 + rnd() * 3) * (rnd() < 0.5 ? 1 : -1);
  const P = 1.6; // how fast the lean dies away
  const E = 1 - P / 2; // the wobble speeds up as the lean shrinks (as a spun coin does)
  const total = tAir + tSettle;

  function at(ms) {
    const t = Math.max(0, Math.min(total, ms / 1000));
    const yawNow = yaw + spinYaw * (1 - Math.pow(1 - t / total, 2));
    if (t < tAir) {
      const u = t / tAir;
      const theta = theta0 + (thetaEnd + lean - theta0) * (1 - Math.pow(1 - u, 1.25));
      const lift = 4 * height * u * (1 - u);
      // Its lowest point never goes below the dish however it is turned.
      const base = COIN.radius * Math.abs(Math.sin(theta)) + (COIN.thickness / 2) * Math.abs(Math.cos(theta));
      const along = Math.sin(u * Math.PI);
      return {
        pos: [drift[0] * along, base + lift, drift[1] * along],
        quat: qMul(qAxisAngle(UP, yawNow), qAxisAngle(X, theta)),
      };
    }
    const s = Math.min(1, (t - tAir) / tSettle);
    const a = lean * Math.pow(1 - s, P);
    const phi = (wobbleRate * tSettle * (1 - Math.pow(1 - s, E))) / E;
    const axis = [Math.cos(phi), 0, Math.sin(phi)];
    const hop = s < 0.28 ? 0.32 * Math.sin((s / 0.28) * Math.PI) * (1 - s) : 0;
    return {
      pos: [0, groundHeight(a) + hop, 0],
      quat: qMul(qMul(qAxisAngle(UP, yawNow), qAxisAngle(axis, a)), qAxisAngle(X, thetaEnd)),
    };
  }

  // Sounds: the landing, the hop, the rim tapping the dish as it wobbles (faster, softer), the last settle.
  const impacts = [{ t: tAir * 1000, strength: 1 }];
  impacts.push({ t: (tAir + 0.28 * tSettle) * 1000, strength: 0.55 });
  let last = 0;
  for (let i = 1; i < 400; i++) {
    const s = 0.3 + (0.66 * i) / 400;
    const phi = Math.abs((wobbleRate * tSettle * (1 - Math.pow(1 - s, E))) / E);
    const k = Math.floor(phi / Math.PI);
    if (k > last) {
      last = k;
      impacts.push({ t: (tAir + s * tSettle) * 1000, strength: 0.4 * Math.pow(1 - s, 0.8) + 0.08 });
    }
  }
  impacts.push({ t: total * 1000, strength: 0.25 });
  return { duration: total * 1000, calm: false, side, impacts, at, yaw: yaw + spinYaw };
}
