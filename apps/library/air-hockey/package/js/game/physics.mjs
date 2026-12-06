// The table's physics, in fixed steps, with no drawing and no sound so the checks can run it.
//
// - The puck glides on air with almost no friction, loses a little speed at every wall, and never goes faster than
//   VMAX. Every contact (wall, post, bumper, mallet, the other puck) is found at its exact time inside the step by
//   sweeping the circles along their paths, so nothing passes through anything at any speed.
// - A mallet follows its target (a finger, or the computer's plan) at most at its own top speed and stays in its own
//   half, inside the walls and outside the bumpers. It is eight times as heavy as the puck: its speed passes to the
//   puck in the push, and a mallet held still blocks with a dull rebound.
// - The table's air nudges a nearly stopped puck off the centre line (into the half it leans to), so it never rests
//   where neither player reaches it well; in practice the empty far half slopes back to the player.
// - A puck whose centre crosses a goal line (only possible between the posts) is a goal, reported once.

import { W, H, MID, PUCK_R, CORNER_R, VMAX, DRIFT, PRACTICE_DRIFT, buildWalls } from "./table.mjs";

export const E_WALL = 0.9;
export const E_POST = 0.8;
export const E_BUMPER = 0.92;
export const E_MALLET = 0.9;
export const E_PUCKS = 0.94;
export const MALLET_MASS = 8;
/** The share of its speed a puck keeps each second gliding: exp(-FRICTION). */
export const FRICTION = 0.1;
/** The share of its speed along a wall a puck keeps at a bounce. */
export const GRIP = 0.985;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * A world for a table: `goals` are the half-widths { near, far }, `mallets` [{ side: 1 (near, bottom) or -1 (far,
 * top), r, vmax }], `pucks` how many, `practice` whether the far half is empty.
 */
export function createWorld(table, { goals, mallets, pucks, practice = false }) {
  const w = {
    bumpers: table.bumpers.map((b) => ({ x: b.x, y: b.y, r: b.r })),
    goals: { near: goals.near, far: goals.far },
    segs: null,
    posts: null,
    pucks: [],
    mallets: [],
    practice: Boolean(practice),
    driftSide: 1,
  };
  setGoals(w, goals.near, goals.far);
  for (let i = 0; i < pucks; i++)
    w.pucks.push({ x: W / 2, y: MID, vx: 0, vy: 0, px: W / 2, py: MID, a: 0, spin: 0, live: true });
  for (const m of mallets) {
    const y = m.side > 0 ? H - 70 : 70;
    w.mallets.push({
      side: m.side,
      r: m.r,
      vmax: m.vmax,
      x: W / 2,
      y,
      px: W / 2,
      py: y,
      tx: W / 2,
      ty: y,
      vx: 0,
      vy: 0,
    });
  }
  return w;
}

export function setGoals(w, near, far) {
  w.goals = { near, far };
  const walls = buildWalls(near, far);
  w.segs = walls.segs;
  w.posts = walls.posts;
}

/** Where a mallet of `m` may stand: its half, inside the rounded walls, outside the bumpers. */
export function constrainMallet(w, m, x, y) {
  const r = m.r;
  const yLo = m.side > 0 ? MID + r : r;
  const yHi = m.side > 0 ? H - r : MID - r;
  x = clamp(x, r, W - r);
  y = clamp(y, yLo, yHi);
  for (const b of w.bumpers) {
    let dx = x - b.x;
    let dy = y - b.y;
    let d = Math.hypot(dx, dy);
    const lim = b.r + r;
    if (d < lim) {
      if (d < 1e-9) {
        dx = 0;
        dy = m.side;
        d = 1;
      }
      x = b.x + (dx / d) * lim;
      y = b.y + (dy / d) * lim;
    }
  }
  x = clamp(x, r, W - r);
  y = clamp(y, yLo, yHi);
  const cx = x < CORNER_R ? CORNER_R : x > W - CORNER_R ? W - CORNER_R : null;
  const cy = y < CORNER_R ? CORNER_R : y > H - CORNER_R ? H - CORNER_R : null;
  if (cx !== null && cy !== null) {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.hypot(dx, dy);
    const lim = CORNER_R - r;
    if (d > lim) {
      x = cx + (dx / d) * lim;
      y = cy + (dy / d) * lim;
    }
  }
  return [x, y];
}

/** Moves a mallet at once (a new match, a faceoff), kept where it may stand. */
export function placeMallet(w, m, x, y) {
  const [cx, cy] = constrainMallet(w, m, x, y);
  m.x = m.px = m.tx = cx;
  m.y = m.py = m.ty = cy;
  m.vx = m.vy = 0;
}

/** Puts a puck down at rest, then makes room for it. */
export function placePuck(w, p, x, y) {
  p.x = p.px = x;
  p.y = p.py = y;
  p.vx = p.vy = 0;
  p.spin = 0;
  p.live = true;
  separate(w);
}

/** Time until a point at (dx, dy) from a centre, moving at (vx, vy), comes within R of it; null if not by maxT. */
export function sweepPoint(dx, dy, vx, vy, R, maxT) {
  const b = dx * vx + dy * vy;
  const c = dx * dx + dy * dy - R * R;
  if (c <= 0) return b < 0 ? 0 : null; // touching: a contact only while closing in
  if (b >= 0) return null;
  const a = vx * vx + vy * vy;
  if (a < 1e-12) return null;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= maxT ? t : null;
}

/** Time until puck `p` reaches wall segment `s` from inside the table; null if not by maxT. */
export function sweepSeg(p, s, maxT) {
  const vn = p.vx * s.nx + p.vy * s.ny;
  if (vn >= -1e-9) return null;
  const dist = (p.x - s.ax) * s.nx + (p.y - s.ay) * s.ny;
  if (dist < PUCK_R - 3) return null; // past the wall's face: a puck in a goal mouth meets the posts instead
  const t = dist <= PUCK_R ? 0 : (PUCK_R - dist) / vn;
  if (t > maxT) return null;
  const proj = (p.x + p.vx * t - s.ax) * s.tx + (p.y + p.vy * t - s.ay) * s.ty;
  return proj < 0 || proj > s.len ? null : t;
}

function capSpeed(p) {
  const s = Math.hypot(p.vx, p.vy);
  if (s > VMAX) {
    p.vx *= VMAX / s;
    p.vy *= VMAX / s;
  }
}

/** A bounce off a fixed surface with normal (nx, ny); returns the speed it hit with. */
function bounce(p, nx, ny, e) {
  const vn = p.vx * nx + p.vy * ny;
  if (vn >= 0) return 0;
  const tvx = p.vx - vn * nx;
  const tvy = p.vy - vn * ny;
  p.spin += (tvx * ny - tvy * nx) * 0.004;
  p.vx = tvx * GRIP - e * vn * nx;
  p.vy = tvy * GRIP - e * vn * ny;
  return -vn;
}

/** Pushes a puck back inside the walls and out of posts and bumpers, taking away any speed into them. */
export function keepInside(w, p) {
  for (const s of w.segs) {
    const dist = (p.x - s.ax) * s.nx + (p.y - s.ay) * s.ny;
    if (dist >= PUCK_R || dist < -PUCK_R) continue;
    const proj = (p.x - s.ax) * s.tx + (p.y - s.ay) * s.ty;
    if (proj < 0 || proj > s.len) continue;
    p.x += (PUCK_R - dist) * s.nx;
    p.y += (PUCK_R - dist) * s.ny;
    const vn = p.vx * s.nx + p.vy * s.ny;
    if (vn < 0) {
      p.vx -= vn * s.nx;
      p.vy -= vn * s.ny;
    }
  }
  const round = (cx, cy, R) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    if (d >= R || d < 1e-9) return;
    const nx = dx / d;
    const ny = dy / d;
    p.x = cx + nx * R;
    p.y = cy + ny * R;
    const vn = p.vx * nx + p.vy * ny;
    if (vn < 0) {
      p.vx -= vn * nx;
      p.vy -= vn * ny;
    }
  };
  for (const q of w.posts) round(q.x, q.y, PUCK_R);
  for (const b of w.bumpers) round(b.x, b.y, b.r + PUCK_R);
}

/**
 * Resolves what overlaps after a step. The pucks make room for each other; then each mallet gives way to every puck
 * it touches (first back toward the side it came from, so it never ends up through a puck); only where the walls
 * hold a mallet does the puck give way instead.
 */
export function separate(w) {
  for (let pass = 0; pass < 4; pass++) {
    separatePucks(w);
    let left = false;
    for (const m of w.mallets) if (!freeMallet(w, m, pass === 0)) left = true;
    if (!left) return;
    for (const p of w.pucks) {
      if (!p.live) continue;
      for (const m of w.mallets) {
        const R = PUCK_R + m.r;
        let dx = p.x - m.x;
        let dy = p.y - m.y;
        let d = Math.hypot(dx, dy);
        if (d >= R - 1e-6) continue;
        if (d < 1e-9) {
          dx = 0;
          dy = -m.side;
          d = 1;
        }
        p.x = m.x + (dx / d) * R;
        p.y = m.y + (dy / d) * R;
        keepInside(w, p);
      }
    }
  }
}

/** Moves a mallet out of every puck it overlaps; true when it is clear of them all. */
function freeMallet(w, m, firstPass) {
  for (let k = 0; k < 8; k++) {
    let clear = true;
    for (const p of w.pucks) {
      if (!p.live) continue;
      const R = PUCK_R + m.r;
      let dx = p.x - m.x;
      let dy = p.y - m.y;
      let d = Math.hypot(dx, dy);
      if (d >= R - 1e-6) continue;
      clear = false;
      if (firstPass && k === 0) {
        // The side the mallet was on when the step began.
        const bx = p.px - m.px;
        const by = p.py - m.py;
        const bd = Math.hypot(bx, by);
        if (bd > 1e-9) {
          dx = bx;
          dy = by;
          d = bd;
        }
      }
      if (d < 1e-9) {
        dx = 0;
        dy = -m.side;
        d = 1;
      }
      const [mx, my] = constrainMallet(w, m, p.x - (dx / d) * R, p.y - (dy / d) * R);
      m.x = mx;
      m.y = my;
    }
    if (clear) return true;
  }
  return w.pucks.every((p) => !p.live || Math.hypot(p.x - m.x, p.y - m.y) >= PUCK_R + m.r - 1e-6);
}

function separatePucks(w) {
  for (let i = 0; i < w.pucks.length; i++) {
    for (let j = i + 1; j < w.pucks.length; j++) {
      const p = w.pucks[i];
      const q = w.pucks[j];
      if (!p.live || !q.live) continue;
      let dx = p.x - q.x;
      let dy = p.y - q.y;
      let d = Math.hypot(dx, dy);
      if (d >= 2 * PUCK_R - 1e-6) continue;
      if (d < 1e-9) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const push = (2 * PUCK_R - d) / 2;
      p.x += (dx / d) * push;
      p.y += (dy / d) * push;
      q.x -= (dx / d) * push;
      q.y -= (dy / d) * push;
      keepInside(w, p);
      keepInside(w, q);
    }
  }
}

/**
 * One step of `dt` seconds. Mallets move toward their targets (tx, ty); pucks glide and collide. Events go to
 * `events`: { type: "wall" | "post" | "bumper" | "hit" | "pucks" | "goal", ... }.
 */
export function stepWorld(w, dt, events) {
  const pucks = w.pucks;
  for (const m of w.mallets) {
    m.px = m.x;
    m.py = m.y;
    let dx = m.tx - m.x;
    let dy = m.ty - m.y;
    const d = Math.hypot(dx, dy);
    const lim = m.vmax * dt;
    if (d > lim) {
      dx *= lim / d;
      dy *= lim / d;
    }
    let [ex, ey] = constrainMallet(w, m, m.x + dx, m.y + dy);
    // Sliding round a bumper must not make the mallet faster than its top speed: take the longest part of the move
    // that stays within it.
    if (Math.hypot(ex - m.x, ey - m.y) > lim * (1 + 1e-9)) {
      let lo = 0;
      let hi = 1;
      let best = [m.x, m.y];
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        const c = constrainMallet(w, m, m.x + dx * mid, m.y + dy * mid);
        if (Math.hypot(c[0] - m.x, c[1] - m.y) <= lim) {
          lo = mid;
          best = c;
        } else hi = mid;
      }
      [ex, ey] = best;
    }
    m.mvx = (ex - m.x) / dt;
    m.mvy = (ey - m.y) / dt;
    m.ex = ex;
    m.ey = ey;
  }
  for (const p of pucks) {
    p.px = p.x;
    p.py = p.y;
  }
  for (const p of pucks) p.contacts = [];
  let t = sweepStep(w, 0, dt, events);
  if (t < dt - 1e-12) {
    // A puck squeezed between a mallet and a wall (or a post, or the other puck) used up its contacts early: like a
    // real puck it squirts out along them, keeping only the part of its speed that leads away from all of them.
    for (const p of pucks) {
      for (const n of p.contacts) {
        const vn = p.vx * n[0] + p.vy * n[1];
        if (vn < 0) {
          p.vx -= vn * n[0];
          p.vy -= vn * n[1];
        }
      }
    }
    t = sweepStep(w, t, dt, events);
  }
  // Still squeezed: the puck stays where it is for the rest of the step rather than moving without checks.
  for (const m of w.mallets) {
    m.x = m.ex;
    m.y = m.ey;
  }
  separate(w);
  const keep = Math.exp(-FRICTION * dt);
  for (const p of pucks) {
    if (!p.live) continue;
    p.vx *= keep;
    p.vy *= keep;
    capSpeed(p);
    drift(w, p, dt);
    p.a += p.spin * dt;
    p.spin *= Math.exp(-0.8 * dt);
    if (p.y < 0 || p.y > H) {
      p.live = false;
      events.push({
        type: "goal",
        into: p.y < 0 ? "far" : "near",
        speed: Math.hypot(p.vx, p.vy),
        x: p.x,
        puck: pucks.indexOf(p),
      });
    }
  }
  for (const m of w.mallets) {
    m.vx = (m.x - m.px) / dt;
    m.vy = (m.y - m.py) / dt;
  }
}

/** Finds and resolves contacts in time order from `t` to the step's end; returns how far it got. */
function sweepStep(w, t, dt, events) {
  const pucks = w.pucks;
  for (let iter = 0; iter < 12 && t < dt - 1e-12; iter++) {
    let best = dt - t;
    let hit = null;
    for (let i = 0; i < pucks.length; i++) {
      const p = pucks[i];
      if (!p.live) continue;
      for (const s of w.segs) {
        const tt = sweepSeg(p, s, best);
        if (tt !== null && tt < best + 1e-15 && (!hit || tt < best)) {
          best = tt;
          hit = { kind: "wall", p, s };
        }
      }
      for (const q of w.posts) {
        const tt = sweepPoint(p.x - q.x, p.y - q.y, p.vx, p.vy, PUCK_R, best);
        if (tt !== null && (!hit || tt < best)) {
          best = tt;
          hit = { kind: "post", p, cx: q.x, cy: q.y };
        }
      }
      for (let k = 0; k < w.bumpers.length; k++) {
        const b = w.bumpers[k];
        const tt = sweepPoint(p.x - b.x, p.y - b.y, p.vx, p.vy, PUCK_R + b.r, best);
        if (tt !== null && (!hit || tt < best)) {
          best = tt;
          hit = { kind: "bumper", p, cx: b.x, cy: b.y, k };
        }
      }
      for (const m of w.mallets) {
        const mx = m.x + m.mvx * t;
        const my = m.y + m.mvy * t;
        const tt = sweepPoint(p.x - mx, p.y - my, p.vx - m.mvx, p.vy - m.mvy, PUCK_R + m.r, best);
        if (tt !== null && (!hit || tt < best)) {
          best = tt;
          hit = { kind: "mallet", p, m };
        }
      }
      for (let j = i + 1; j < pucks.length; j++) {
        const q = pucks[j];
        if (!q.live) continue;
        const tt = sweepPoint(p.x - q.x, p.y - q.y, p.vx - q.vx, p.vy - q.vy, 2 * PUCK_R, best);
        if (tt !== null && (!hit || tt < best)) {
          best = tt;
          hit = { kind: "pucks", p, q };
        }
      }
    }
    for (const p of pucks) {
      if (!p.live) continue;
      p.x += p.vx * best;
      p.y += p.vy * best;
    }
    t += best;
    if (!hit) break;
    resolve(w, hit, t, events);
  }
  return t;
}

/** Notes a contact's normal (pointing at the puck) for the squeeze rule. */
function touch(p, nx, ny) {
  if (p.contacts && p.contacts.length < 8) p.contacts.push([nx, ny]);
}

function resolve(w, hit, t, events) {
  const p = hit.p;
  if (hit.kind === "wall") {
    const speed = bounce(p, hit.s.nx, hit.s.ny, E_WALL);
    touch(p, hit.s.nx, hit.s.ny);
    events.push({ type: "wall", speed, x: p.x, y: p.y });
  } else if (hit.kind === "post" || hit.kind === "bumper") {
    let nx = p.x - hit.cx;
    let ny = p.y - hit.cy;
    const d = Math.hypot(nx, ny) || 1;
    nx /= d;
    ny /= d;
    const speed = bounce(p, nx, ny, hit.kind === "post" ? E_POST : E_BUMPER);
    touch(p, nx, ny);
    events.push({ type: hit.kind, speed, x: p.x, y: p.y, k: hit.k });
  } else if (hit.kind === "mallet") {
    const m = hit.m;
    const mx = m.x + m.mvx * t;
    const my = m.y + m.mvy * t;
    let nx = p.x - mx;
    let ny = p.y - my;
    const d = Math.hypot(nx, ny) || 1;
    nx /= d;
    ny /= d;
    const wx = p.vx - m.mvx;
    const wy = p.vy - m.mvy;
    const wn = wx * nx + wy * ny;
    touch(p, nx, ny);
    if (wn < 0) {
      const j = (-(1 + E_MALLET) * wn) / (1 + 1 / MALLET_MASS);
      // The mallet's face drags the puck a little along with it.
      const tx = wx - wn * nx;
      const ty = wy - wn * ny;
      p.vx += j * nx - tx * 0.08;
      p.vy += j * ny - ty * 0.08;
      p.spin += (tx * ny - ty * nx) * 0.006;
      capSpeed(p);
      events.push({
        type: "hit",
        side: m.side,
        speed: Math.hypot(p.vx, p.vy),
        push: j,
        x: p.x - nx * PUCK_R,
        y: p.y - ny * PUCK_R,
      });
    }
  } else {
    const q = hit.q;
    let nx = p.x - q.x;
    let ny = p.y - q.y;
    const d = Math.hypot(nx, ny) || 1;
    nx /= d;
    ny /= d;
    const wn = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
    touch(p, nx, ny);
    touch(q, -nx, -ny);
    if (wn < 0) {
      const j = (-(1 + E_PUCKS) * wn) / 2;
      p.vx += j * nx;
      p.vy += j * ny;
      q.vx -= j * nx;
      q.vy -= j * ny;
      capSpeed(p);
      capSpeed(q);
      events.push({ type: "pucks", speed: -wn, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    }
  }
}

/** The table's air: a nearly stopped puck slides off the centre line; in practice the far half slopes back. */
function drift(w, p, dt) {
  const s = Math.hypot(p.vx, p.vy);
  if (w.practice && p.y < MID + PUCK_R && s < PRACTICE_DRIFT) {
    p.vy += 90 * dt;
    limit(p, Math.max(s, PRACTICE_DRIFT));
    return;
  }
  if (s >= DRIFT || Math.abs(p.y - MID) >= PUCK_R + 4) return;
  const dir = p.y > MID ? 1 : p.y < MID ? -1 : w.driftSide;
  p.vy += dir * 60 * dt;
  limit(p, Math.max(s, DRIFT));
}

function limit(p, top) {
  const s = Math.hypot(p.vx, p.vy);
  if (s > top) {
    p.vx *= top / s;
    p.vy *= top / s;
  }
}

/** The puck's kinetic energy over all live pucks (mass 1), for the checks. */
export function energy(w) {
  let e = 0;
  for (const p of w.pucks) if (p.live) e += 0.5 * (p.vx * p.vx + p.vy * p.vy);
  return e;
}
