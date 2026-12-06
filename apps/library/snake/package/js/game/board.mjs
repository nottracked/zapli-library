// The board: cells are numbers (y * w + x), directions are 0 up, 1 right, 2 down, 3 left. This module answers what
// the game and its computer players ask of a board: where a step leads (edges, wrap-around, portals), what stands on
// a cell, how soon a cell under a snake is free again, the shortest way to something and how much room there is.
// Nothing here draws or plays sound, so the checks in dev/ run it on Node.

export const UP = 0;
export const RIGHT = 1;
export const DOWN = 2;
export const LEFT = 3;
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const LETTERS = "urdl";
export const opposite = (d) => (d + 2) & 3;
export const leftOf = (d) => (d + 3) & 3;
export const rightOf = (d) => (d + 1) & 3;

/** The cell one step from `c` in direction `d` on a plain w × h grid: -1 off the edge unless it wraps around. */
export function stepRaw(w, h, c, d, wrap) {
  let x = (c % w) + DX[d];
  let y = ((c / w) | 0) + DY[d];
  if (wrap) {
    x = (x + w) % w;
    y = (y + h) % h;
  } else if (x < 0 || y < 0 || x >= w || y >= h) return -1;
  return y * w + x;
}

/** The game's own random numbers (mulberry32 on `g.rng`, so a saved game carries where it is). */
export function rand(g) {
  g.rng = (g.rng + 0x6d2b79f5) >>> 0;
  let t = g.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Whether a stone may roll onto `c`: never over a snake or another stone. */
export function stoneMayEnter(g, hz, c) {
  for (const s of g.snakes) if (s.alive && s.body.includes(c)) return false;
  for (const o of g.hazards) if (o !== hz && o.cell === c) return false;
  return true;
}

/** Moves one rolling stone a step along its track (every `every` steps), turning back at the ends and at snakes. */
export function rollStone(g, hz) {
  hz.prev = hz.cell;
  hz.wait--;
  if (hz.wait > 0) return;
  hz.wait = hz.every;
  const last = hz.path.length - 1;
  let n = hz.i + hz.d;
  if (n < 0 || n > last) {
    hz.d = -hz.d;
    n = hz.i + hz.d;
  }
  if (n < 0 || n > last) return;
  const c = hz.path[n];
  if (!stoneMayEnter(g, hz, c)) {
    hz.d = -hz.d;
    return;
  }
  hz.i = n;
  hz.cell = c;
}

/** Where a stone will be after this step, as rollStone would move it now. */
export function stoneNext(g, hz) {
  const copy = { ...hz };
  rollStone(g, copy);
  return copy.cell;
}

/** The static facts of a board, built from its definition once (walls, portal twins, hazard paths). */
export function prepare(g) {
  const { w, h } = g.cfg;
  const wall = new Uint8Array(w * h);
  for (const c of g.cfg.walls || []) wall[c] = 1;
  const twin = new Map();
  for (const [a, b] of g.cfg.portals || []) {
    twin.set(a, b);
    twin.set(b, a);
  }
  const track = new Uint8Array(w * h);
  for (const hz of g.cfg.hazards || []) for (const c of hz.path) track[c] = 1;
  const special = new Uint8Array(w * h);
  for (const [a, b] of g.cfg.portals || []) special[a] = special[b] = 1;
  if (g.cfg.exit != null) special[g.cfg.exit] = 1;
  for (const k of g.cfg.keys || []) special[k.cell] = 1;
  for (const k of g.cfg.gates || []) special[k.cell] = 1;
  g.k = { wall, twin, track, special, n: w * h };
  return g;
}

/** Where a step from `c` in direction `d` lands: -1 off the board; a portal sends the head on to its twin. */
export function nextCell(g, c, d) {
  const n = stepRaw(g.cfg.w, g.cfg.h, c, d, g.cfg.wrap);
  if (n < 0) return -1;
  const t = g.k.twin.get(n);
  return t === undefined ? n : t;
}

export function gateAt(g, c) {
  for (const gt of g.gates) if (gt.cell === c) return gt;
  return null;
}

/** A wall or a closed gate. */
export function solid(g, c) {
  return c < 0 || g.k.wall[c] === 1 || gateAt(g, c) !== null;
}

export function hazardAt(g, c) {
  for (const hz of g.hazards) if (hz.cell === c) return hz;
  return null;
}

/**
 * For every cell, how many steps until a snake on it has moved off: 0 for a free cell, Infinity for walls and closed
 * gates. A body cell at index i of a snake of length L with G growth still to come frees after L - i + G steps.
 */
export function freeTimes(g, without, self) {
  const t = new Float64Array(g.k.n);
  for (let c = 0; c < g.k.n; c++) if (g.k.wall[c]) t[c] = Infinity;
  for (const gt of g.gates) t[gt.cell] = Infinity;
  for (const s of g.snakes) {
    if (!s.alive || s === without) continue;
    const L = s.body.length;
    // Another snake may eat on its way, so its tail is taken as leaving a step later than its own would.
    const margin = self && s !== self ? 1 : 0;
    for (let i = 0; i < L; i++) {
      const c = s.body[i];
      t[c] = Math.max(t[c], L - i + s.grow + margin);
    }
  }
  return t;
}

/** Where each rolling stone stands `t` steps from now if nothing turns it back (for planning only). */
export function hazardForecast(g, hz, t) {
  const every = hz.every;
  let { i, d, wait } = hz;
  const last = hz.path.length - 1;
  for (let k = 0; k < t; k++) {
    wait--;
    if (wait > 0) continue;
    wait = every;
    let n = i + d;
    if (n < 0 || n > last) {
      d = -d;
      n = i + d;
    }
    if (n >= 0 && n <= last) i = n;
  }
  return hz.path[i];
}

/**
 * The shortest way from snake `s`'s head to the nearest cell for which `isGoal(cell)` holds, never folding back,
 * through cells that are free by the time the head would get there and never where `danger(cell, t)` says. Returns
 * { dir, cell, dist, path } (path from the first step to the goal) or null. `limit` caps the search depth.
 */
export function shortestWay(g, s, isGoal, opts = {}) {
  const { limit = Infinity, danger = null, skip = null } = opts;
  const free = opts.free || freeTimes(g, null, s);
  const N = g.k.n;
  const dist = new Int32Array(N).fill(-1);
  const from = new Int32Array(N).fill(-1);
  const head = s.body[0];
  dist[head] = 0;
  const queue = [head];
  for (let qi = 0; qi < queue.length; qi++) {
    const c = queue[qi];
    const t = dist[c] + 1;
    if (t > limit) break;
    for (let d = 0; d < 4; d++) {
      if (c === head && d === opposite(s.moved)) continue;
      const n = nextCell(g, c, d);
      if (n < 0 || dist[n] >= 0 || n === head) continue;
      if (free[n] > t) continue;
      if (danger && danger(n, t)) continue;
      dist[n] = t;
      from[n] = c;
      if (isGoal(n) && !(skip && skip.has(n))) {
        const path = [n];
        let p = n;
        while (from[p] !== head) {
          p = from[p];
          path.unshift(p);
        }
        return { dir: dirInto(g, head, path[0]), cell: n, dist: t, path };
      }
      queue.push(n);
    }
  }
  return null;
}

/** The direction that steps from `a` into `b` (through an edge or a portal when needed), or -1. */
export function dirInto(g, a, b) {
  for (let d = 0; d < 4; d++) if (nextCell(g, a, d) === b) return d;
  return -1;
}

/**
 * How many cells the head could still reach from `start` with `body` as obstacles (its tail end frees as it moves),
 * counting at most `cap`. Cells in `blocked` (a Uint8Array) never count.
 */
export function room(g, start, body, cap, blocked, self) {
  const N = g.k.n;
  const seen = new Uint8Array(N);
  const L = body.length;
  const at = new Map();
  for (let i = 0; i < L; i++) if (!at.has(body[i])) at.set(body[i], i);
  const free = freeTimes(g, self, self);
  const depth = new Int32Array(N);
  seen[start] = 1;
  const queue = [start];
  let count = 0;
  for (let qi = 0; qi < queue.length && count < cap; qi++) {
    const c = queue[qi];
    count++;
    for (let d = 0; d < 4; d++) {
      const n = nextCell(g, c, d);
      if (n < 0 || seen[n]) continue;
      if (g.k.wall[n] || gateAt(g, n)) continue;
      if (blocked && blocked[n]) continue;
      const t = depth[c] + 1;
      const i = at.get(n);
      if (i !== undefined && L - i > t) continue;
      if (free[n] > t) continue;
      seen[n] = 1;
      depth[n] = t;
      queue.push(n);
    }
  }
  return count;
}

/** The body a snake would have after following `path` (eating `grows` units on the way), head first. */
export function bodyAfter(body, path, grows) {
  const next = path.slice().reverse().concat(body);
  return next.slice(0, Math.max(body.length, body.length + grows));
}

/** Manhattan distance between two cells, the short way round when the board wraps. */
export function distance(g, a, b) {
  const { w, h, wrap } = g.cfg;
  let dx = Math.abs((a % w) - (b % w));
  let dy = Math.abs(((a / w) | 0) - ((b / w) | 0));
  if (wrap) {
    dx = Math.min(dx, w - dx);
    dy = Math.min(dy, h - dy);
  }
  return dx + dy;
}
