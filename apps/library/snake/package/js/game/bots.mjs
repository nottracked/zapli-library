// The computer snakes of the arena, each with a temperament, and the autopilot that plays the start screen's picture
// and the checks' games. Every choice is one of the three ways a snake can go (never back into its neck); a computer
// snake never takes a way that crashes at once while another way is open, and avoids ways that would shut it in.
//
//   hunter    goes for the space just ahead of another snake's head, to cut it off;
//   coward    keeps away from other heads and grazes where nobody is;
//   hoarder   heads for the richest patch of food and stays around it;
//   wanderer  roams the whole field to far-off places and eats what it passes;
//   straight  never turns (the practice board's sleepy snake).

import {
  nextCell,
  solid,
  hazardAt,
  opposite,
  leftOf,
  rightOf,
  shortestWay,
  room,
  bodyAfter,
  freeTimes,
  distance,
  hazardForecast,
  stoneNext,
  rand,
} from "./board.mjs";

export const TEMPERS = ["hunter", "coward", "hoarder", "wanderer"];
const SIGHT = 9; // how far a computer snake sees food

/** Whether snake `s` stepping onto `c` crashes this very step (other tails that are about to move are free). */
function deadlyNow(g, s, c) {
  if (c < 0 || solid(g, c) || hazardAt(g, c)) return true;
  for (const hz of g.hazards) if (stoneNext(g, hz) === c) return true;
  for (const o of g.snakes) {
    if (!o.alive) continue;
    const L = o.body.length;
    for (let i = 0; i < L; i++) {
      if (o.body[i] !== c) continue;
      if (i === L - 1 && o.grow === 0 && o.body.indexOf(c) === i) continue;
      return true;
    }
  }
  return false;
}

/** Another head that could also step onto `c` this step and is at least as long (a head-on it would lose). */
function headRisk(g, s, c) {
  for (const o of g.snakes) {
    if (!o.alive || o === s) continue;
    if (distance(g, o.body[0], c) === 1 && o.body.length >= s.body.length) return true;
  }
  return false;
}

/** The three ways a snake can go, each with whether it crashes, risks a head-on, and how much room lies beyond. */
export function choices(g, s) {
  const out = [];
  const len = s.body.length;
  for (const d of [s.moved, leftOf(s.moved), rightOf(s.moved)]) {
    const c = nextCell(g, s.body[0], d);
    const deadly = deadlyNow(g, s, c);
    const item = { d, c, deadly, risky: false, room: 0 };
    if (!deadly) {
      item.risky = headRisk(g, s, c);
      item.room = room(g, c, [c].concat(s.body.slice(0, -1)), len * 2 + 12, null, s);
    }
    out.push(item);
  }
  return out;
}

function foodCells(g, filter) {
  const out = new Set();
  for (const f of g.food) if ((!f.n || f.n === g.orderNext) && (!filter || filter(f))) out.add(f.cell);
  return out;
}

/** The best of the choices: the wanted way when it is open and roomy, else the roomiest safe way. */
function pick(g, s, cs, want) {
  const len = s.body.length;
  const safe = cs.filter((c) => !c.deadly);
  if (!safe.length) return s.moved;
  const roomy = safe.filter((c) => c.room >= Math.min(len + 4, 40));
  const calm = roomy.filter((c) => !c.risky);
  const pool = calm.length ? calm : roomy.length ? roomy : safe;
  const wanted = pool.find((c) => c.d === want);
  if (wanted) return wanted.d;
  let best = pool[0];
  for (const c of pool) if (c.room > best.room) best = c;
  return best.d;
}

/** A computer snake's next direction. */
export function botDir(g, s) {
  if (s.kind === "straight") {
    const ahead = nextCell(g, s.body[0], s.moved);
    if (!deadlyNow(g, s, ahead) || s.kind === "straight") return s.moved;
  }
  const cs = choices(g, s);
  let want = -1;
  if (s.kind === "hunter") want = hunt(g, s);
  else if (s.kind === "coward") want = flee(g, s, cs);
  else if (s.kind === "hoarder") want = hoard(g, s);
  else want = wander(g, s);
  // Now and then a computer snake hesitates: it is beatable on purpose.
  if (rand(g) < 0.06) want = cs[Math.floor(rand(g) * 3)].d;
  return pick(g, s, cs, want);
}

function graze(g, s, limit, filter) {
  const goals = foodCells(g, filter);
  if (!goals.size) return -1;
  const way = shortestWay(g, s, (c) => goals.has(c), { limit });
  return way ? way.dir : -1;
}

function hunt(g, s) {
  // The prey: the nearest head within reach of a snake shorter than the hunter; the target: three steps ahead of it.
  // With no shorter snake near, it trails the nearest one closely, waiting for its chance.
  let prey = null;
  let best = Infinity;
  for (const o of g.snakes) {
    if (!o.alive || o === s) continue;
    const d = distance(g, s.body[0], o.body[0]) + (o.body.length >= s.body.length ? 12 : 0);
    if (d < best && d < 30) {
      best = d;
      prey = o;
    }
  }
  if (prey && s.body.length >= 6 && prey.body.length >= s.body.length) {
    const tail = prey.body[prey.body.length - 1];
    const way = shortestWay(g, s, (c) => distance(g, c, tail) <= 1, { limit: 20 });
    if (way) return way.dir;
  } else if (prey && s.body.length >= 6) {
    let t = prey.body[0];
    for (let i = 0; i < 3; i++) {
      const n = nextCell(g, t, prey.moved);
      if (n < 0 || solid(g, n)) break;
      t = n;
    }
    const target = t;
    const way = shortestWay(g, s, (c) => c === target || distance(g, c, target) <= 1, { limit: 18 });
    if (way) return way.dir;
  }
  return graze(g, s, SIGHT);
}

function flee(g, s, cs) {
  const heads = g.snakes.filter((o) => o.alive && o !== s).map((o) => o.body[0]);
  const near = heads.filter((h) => distance(g, h, s.body[0]) <= 7);
  if (near.length) {
    let best = -1;
    let bestScore = -Infinity;
    for (const c of cs) {
      if (c.deadly) continue;
      const score = Math.min(...near.map((h) => distance(g, h, c.c))) * 4 + Math.min(c.room, 30) / 10;
      if (score > bestScore) {
        bestScore = score;
        best = c.d;
      }
    }
    return best;
  }
  return graze(g, s, SIGHT, (f) => heads.every((h) => distance(g, h, f.cell) > 5));
}

function hoard(g, s) {
  // Every few steps, find the richest patch in sight: the food cell with the most food around it.
  if (g.tick >= s.goalUntil || s.goal < 0 || !g.food.some((f) => distance(g, f.cell, s.goal) <= 3)) {
    let best = -1;
    let bestCount = 0;
    for (const f of g.food) {
      if (distance(g, f.cell, s.body[0]) > 22) continue;
      let count = 0;
      for (const o of g.food) if (distance(g, o.cell, f.cell) <= 3) count += o.kind === "plum" ? 1 : 2;
      if (count > bestCount) {
        bestCount = count;
        best = f.cell;
      }
    }
    s.goal = best;
    s.goalUntil = g.tick + 12;
  }
  if (s.goal >= 0) {
    const goal = s.goal;
    const way = shortestWay(g, s, (c) => g.food.some((f) => f.cell === c && distance(g, c, goal) <= 3), {
      limit: 26,
    });
    if (way) return way.dir;
  }
  return graze(g, s, SIGHT);
}

function wander(g, s) {
  const close = graze(g, s, 1);
  if (close >= 0) return close;
  if (s.goal < 0 || distance(g, s.body[0], s.goal) <= 2 || g.tick >= s.goalUntil || solid(g, s.goal)) {
    // A far-off waypoint: somewhere at least half the field away.
    const { w, h } = g.cfg;
    for (let tries = 0; tries < 30; tries++) {
      const c = Math.floor(rand(g) * w * h);
      if (solid(g, c) || distance(g, c, s.body[0]) < (w + h) / 2) continue;
      s.goal = c;
      break;
    }
    s.goalUntil = g.tick + 50;
  }
  const goal = s.goal;
  const way = shortestWay(g, s, (c) => c === goal || distance(g, c, goal) <= 1, { limit: 60 });
  return way ? way.dir : -1;
}

// ---- the autopilot: safe shortest ways to food, keys and an open exit

/** The cells the player's snake wants: edible food, keys, and the exit once it is open. */
export function wants(g) {
  const out = foodCells(g);
  for (const k of g.keys) out.add(k.cell);
  if (g.cfg.exit != null && g.exitOpen) out.add(g.cfg.exit);
  for (const p of g.pickups) if (p.kind !== "egg" && p.kind !== "chili") out.add(p.cell);
  return out;
}

/** Where a planned head would meet a rolling stone, or another head it would lose to, `t` steps from now. */
function stoneDanger(g, s) {
  const rivals = g.snakes.filter((o) => o.alive && o !== s && o.body.length >= s.body.length).map((o) => o.body[0]);
  if (!g.hazards.length && !rivals.length) return null;
  const now = g.hazards.map((hz) => stoneNext(g, hz));
  return (c, t) => {
    if (t === 1 && rivals.some((h) => distance(g, h, c) === 1)) return true;
    if (!g.hazards.length) return false;
    if (t === 1) return now.includes(c);
    return g.hazards.some(
      (hz) =>
        hazardForecast(g, hz, t) === c || hazardForecast(g, hz, t - 1) === c || hazardForecast(g, hz, t + 1) === c,
    );
  };
}

/**
 * The player's autopilot: the nearest thing it wants by a way after which the snake still has room for its whole
 * body; with nothing safe to aim for, the way with the most room.
 */
export function autoDir(g, s = g.snakes[0], opts = {}) {
  const goals = opts.goals || wants(g);
  const danger = stoneDanger(g, s);
  const free = freeTimes(g, null, s);
  const skip = new Set();
  const finalGoal = g.cfg.exit != null && g.exitOpen ? g.cfg.exit : -1;
  for (let tries = 0; tries < 5 && goals.size; tries++) {
    const way = shortestWay(g, s, (c) => goals.has(c), { free, danger, skip, limit: opts.limit });
    if (!way) break;
    if (way.cell === finalGoal) return way.dir;
    const food = g.food.find((f) => f.cell === way.cell);
    const grows = food ? (food.kind === "honey" ? 2 : 1) : 0;
    const after = bodyAfter(s.body, way.path, grows + s.grow);
    const space = room(g, after[0], after, after.length + 2, null, s);
    if (space >= after.length) return way.dir;
    skip.add(way.cell);
  }
  return safest(g, s, danger);
}

function safest(g, s, danger) {
  const cs = choices(g, s);
  const tail = s.body[s.body.length - 1];
  let best = null;
  for (const c of cs) {
    if (c.deadly || (danger && danger(c.c, 1))) continue;
    const score = c.room * 10 - distance(g, c.c, tail) - (c.risky ? 50 : 0);
    if (!best || score > best.score) best = { d: c.d, score };
  }
  return best ? best.d : s.moved;
}

export { opposite };
