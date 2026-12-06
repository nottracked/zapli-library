// Flight paths: where a creature is `t` seconds after it appeared, from its group's numbers alone. Nothing here reads
// the ship, so the checks can follow every path to its end and the bot can see where a creature will be.

import { W, H } from "./consts.mjs";

const TAU = Math.PI * 2;

export const PATHS = {
  /** Straight down at v units a second, drifting sideways at vx. */
  dive(t, p) {
    return [p.x0 + (p.vx || 0) * t, p.y0 + p.v * t];
  },
  /** Down at v, weaving amp units each way, one sway every per seconds. */
  sine(t, p) {
    return [p.x0 + p.amp * Math.sin((TAU * t) / p.per + (p.ph || 0)), p.y0 + p.v * t];
  },
  /** Down `depth` units, a turn of `turn` radians toward dir (1 right, -1 left) on a circle of R, then straight on. */
  swoop(t, p) {
    const s = p.v * t;
    const L = p.depth;
    const R = p.R;
    const A = p.turn;
    const d = p.dir;
    if (s <= L) return [p.x0, p.y0 + s];
    const arc = R * A;
    if (s <= L + arc) {
      const f = (s - L) / R;
      return [p.x0 + d * R * (1 - Math.cos(f)), p.y0 + L + R * Math.sin(f)];
    }
    const rest = s - L - arc;
    const x = p.x0 + d * R * (1 - Math.cos(A));
    const y = p.y0 + L + R * Math.sin(A);
    return [x + d * Math.sin(A) * rest, y + Math.cos(A) * rest];
  },
  /** Down to `stop` (a fraction of the field) over tin seconds, a hold of `hold` seconds swaying, then away at out. */
  hover(t, p) {
    const stopY = p.stop * H;
    const tin = p.tin || 1.6;
    if (t < tin) {
      const u = t / tin;
      return [p.x0, p.y0 + (stopY - p.y0) * (1 - (1 - u) * (1 - u))];
    }
    const per = p.per || 4;
    const sway = p.sway || 0;
    if (t < tin + p.hold) {
      const h = t - tin;
      return [p.x0 + sway * Math.sin((TAU * h) / per), stopY + 6 * Math.sin((TAU * h) / (per * 0.5))];
    }
    const tt = t - tin - p.hold;
    const x = p.x0 + sway * Math.sin((TAU * p.hold) / per);
    const y0 = stopY + 6 * Math.sin((TAU * p.hold) / (per * 0.5));
    return [x, y0 + (p.out * tt * tt) / (tt + 0.6)];
  },
  /** Across from one side at v (dir 1 from the left), bobbing amp units. */
  cross(t, p) {
    return [p.x0 + p.dir * p.v * t, p.y0 + (p.amp || 0) * Math.sin((TAU * t) / (p.per || 3))];
  },
  /** Down at v, zigzagging amp units each way, one zig and zag every per seconds. */
  zig(t, p) {
    const u = (t / p.per) % 1;
    const tri = u < 0.5 ? u * 4 - 1 : 3 - u * 4;
    return [p.x0 + p.amp * (tri + 1) * 0.5 * (p.dir || 1), p.y0 + p.v * t];
  },
};

/** Whether a point is on the field, give or take `m` units. */
export function onField(x, y, m = 0) {
  return x >= -m && x <= W + m && y >= -m && y <= H + m;
}

/**
 * Follows a path: when it first shows on the field (fully, for a creature of radius r) and when it has left again.
 * `exit` is Infinity when it never leaves within `limit` seconds.
 */
export function pathSpan(name, p, r = 12, limit = 40) {
  const f = PATHS[name];
  let enter = Infinity;
  let exit = Infinity;
  let lowest = -Infinity;
  for (let t = 0; t <= limit; t += 0.05) {
    const [x, y] = f(t, p);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { enter, exit, lowest, broken: true };
    const inside = x >= r && x <= W - r && y >= r && y <= H - r;
    if (enter === Infinity && inside) enter = t;
    if (enter !== Infinity) lowest = Math.max(lowest, y);
    if (enter !== Infinity && !onField(x, y, r + 40)) {
      exit = t;
      break;
    }
  }
  return { enter, exit, lowest, broken: false };
}
