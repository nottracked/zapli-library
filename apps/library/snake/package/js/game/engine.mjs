// One game of Snake in play, for every mode: the board, the snakes (the player's first, then any computer snakes),
// food and pick-ups, gates and keys, portals, rolling stones, the exit, the clock, the score and the goal. The game
// moves in steps: step() moves every snake one cell, and stepMs() says how long a step lasts in game time. Everything
// random comes from the game's own seed, so the same seed and the same turns always give the same game. The game
// reports what happened in each step as events (eat, crash, burst …) for the page's drawing, sound and records, and
// saves to plain JSON (snapshot, restoreGame).

import {
  prepare,
  nextCell,
  stepRaw,
  solid,
  gateAt,
  hazardAt,
  opposite,
  leftOf,
  rightOf,
  dirInto,
  rand,
  rollStone,
  DX,
  DY,
} from "./board.mjs";
import { botDir } from "./bots.mjs";

/** Food: how much a snake grows and the points before multipliers. Honey and morsels fade after `ttl` ms. */
export const FOOD = {
  plum: { grow: 1, points: 10 },
  honey: { grow: 2, points: 50, ttl: 9000 },
  morsel: { grow: 1, points: 5, ttl: 30000 },
};

/** Pick-ups, their weight when one appears, and how long the effect lasts (ms of game time; 0 = at once). */
export const PICKUPS = {
  sand: { weight: 3, ms: 8000 }, // time runs slower
  feather: { weight: 2, ms: 0 }, // pass through yourself once
  lodestone: { weight: 3, ms: 8000 }, // food two cells away flies to you
  moult: { weight: 2, ms: 0 }, // shed three tail segments
  sunburst: { weight: 3, ms: 10000 }, // double points
  chili: { weight: 2, ms: 6000 }, // faster, double points (risky)
  egg: { weight: 2, ms: 0 }, // one of the others at random, or a turnabout (risky)
};
export const PICKUP_KINDS = Object.keys(PICKUPS);
export const EGG_OUTCOMES = ["sunburst", "sand", "feather", "lodestone", "moult", "chili", "turnabout"];
export const PICKUP_TTL = 12000;
export const COMBO_MS = 2000; // eat again within this and the multiplier rises
export const DECAY_MS = 2000; // the multiplier drops one step for each of these without eating
export const MULT_MAX = 8;
export const RESPAWN_MS = 3000;
export const MAGNET_REACH = 2;

export { rand };
const randInt = (g, n) => Math.floor(rand(g) * n);

function makeSnake(id, def, kind) {
  return {
    id,
    kind, // "player" or a temperament: hunter, coward, hoarder, wanderer, straight
    name: def.name || "",
    body: def.body.slice(),
    prev: def.body.slice(),
    dir: def.dir,
    moved: def.dir,
    queue: [],
    grow: 0,
    alive: true,
    held: false,
    ghost: 0,
    eaten: 0,
    kills: 0,
    longest: def.body.length,
    deadAt: 0,
    home: def.body[0],
    goal: -1,
    goalUntil: 0,
  };
}

/**
 * A new game from a definition (all plain JSON):
 *   w, h, wrap, walls[], portals[[a, b]], keys[{cell, colour}], gates[{cell, colour}], hazards[{path[], every}],
 *   exit, snake {body[], dir}, bots[{body[], dir, temper, name}], food {count, spots[], fixed[{cell, kind, n}]},
 *   goal {kind: eat|exit|survive|order|all|time, n, steps}, extras (pick-ups), honey, interval (ms a step), seed,
 *   timeLimit (ms), turnBased, moveLimit, grace, pointScale.
 */
export function createGame(cfg) {
  const g = {
    v: 1,
    cfg,
    tick: 0,
    time: 0,
    rng: cfg.seed >>> 0 || 1,
    snakes: [],
    food: [],
    pickups: [],
    fx: {}, // effect → game time it ends
    gates: (cfg.gates || []).map((x) => ({ cell: x.cell, colour: x.colour })),
    keys: (cfg.keys || []).map((x) => ({ cell: x.cell, colour: x.colour })),
    hazards: (cfg.hazards || []).map((hz) => {
      const i = hz.start || 0;
      return { path: hz.path, every: hz.every || 2, i, d: 1, wait: hz.every || 2, cell: hz.path[i], prev: hz.path[i] };
    }),
    spot: 0,
    score: 0,
    eaten: 0,
    combo: 0,
    bestCombo: 0,
    mult: 1,
    lastEat: -1e9,
    multAt: 0,
    orderNext: 1,
    exitOpen: cfg.exit != null && !(cfg.goal && cfg.goal.kind === "exit" && cfg.goal.n > 0),
    kills: 0,
    pickupsUsed: 0,
    phased: 0,
    graceUsed: 0,
    nextPickupAt: 5000,
    nextHoneyAt: 15000,
    bonusTime: 0,
    over: false,
    won: false,
    reason: "",
    events: [],
  };
  prepare(g);
  g.hazards.forEach((hz) => {
    hz.wait = hz.every;
  });
  g.snakes.push(makeSnake(0, cfg.snake, "player"));
  (cfg.bots || []).forEach((b, i) => g.snakes.push(makeSnake(i + 1, b, b.temper || "wanderer")));
  const f = cfg.food || {};
  if (f.fixed) for (const x of f.fixed) g.food.push({ cell: x.cell, kind: x.kind || "plum", n: x.n || 0, born: 0 });
  fillFood(g, []);
  return g;
}

/** A game saved as plain JSON (everything but the definition and the static facts of the board). */
export function snapshot(g) {
  const { cfg, k, events, ...rest } = g;
  return JSON.parse(JSON.stringify(rest));
}

export function restoreGame(cfg, snap) {
  const g = Object.assign({}, JSON.parse(JSON.stringify(snap)), { cfg, events: [] });
  return prepare(g);
}

export const player = (g) => g.snakes[0];

/** How long the next step lasts, in ms of game time: slow sand stretches it, chili shortens it. */
export function stepMs(g) {
  let ms = g.cfg.interval || 125;
  if (g.fx.sand > g.time) ms *= 1.6;
  if (g.fx.chili > g.time) ms *= 0.72;
  return Math.round(ms);
}

/** The direction the player's snake will face after the turns already waiting. */
export function queuedDir(g) {
  const s = player(g);
  return s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
}

/**
 * A turn of the player's snake. At most two turns wait for the next steps, in order. A turn into the way the snake
 * already faces, or straight back into its neck, is ignored, so two quick turns can never fold the snake onto itself.
 */
export function turn(g, d) {
  const s = player(g);
  if (g.over || !s.alive) return false;
  const ref = queuedDir(g);
  if (d === ref || d === opposite(ref)) return false;
  if (s.queue.length >= 2) return false;
  s.queue.push(d);
  return true;
}

/**
 * One move of a turn-based game (a puzzle): the snake steps the way of the swipe, or straight on for a swipe the way
 * it faces. A swipe back into its neck does nothing. Returns the step's events, or null when nothing moved.
 */
export function move(g, d) {
  const s = player(g);
  if (g.over || !s.alive || d === opposite(s.moved)) return null;
  s.queue = [d];
  return step(g);
}

/** The direction of a turn to the snake's left (-1) or right (+1), relative to where it will face. */
export function relativeDir(g, side) {
  const ref = queuedDir(g);
  return side < 0 ? leftOf(ref) : rightOf(ref);
}

/** A turn to the snake's left (-1) or right (+1), relative to where it will face. */
export function turnRelative(g, side) {
  return turn(g, relativeDir(g, side));
}

/**
 * Takes the step just taken again with a turn of the player's snake that came early in it, as if the turn had come
 * just before the step: the game goes back to `before` (its snapshot from just before that step), the snake turns
 * from the cell its head was leaving, and every computer snake makes the same move it made. `shown` is what that
 * step reported. Only a step in which the snake went straight on with no turn waiting is taken again, and only when
 * the step taken again still reports all that was shown and the snake can go that way: it does not crash, need the
 * grace step, pass through itself, or jump over an edge or through a portal. A turn the way the snake went or back
 * into its neck is no turn. Changes the game and returns the events the step adds to what was shown, or returns null
 * and changes nothing.
 */
export function retake(g, before, shown, d) {
  const s = player(g);
  if (!before || g.over || g.cfg.turnBased || !s.alive || s.queue.length || before.tick !== g.tick - 1) return null;
  const b = before.snakes[0];
  if (!b.alive || b.held || b.queue.length || b.moved !== s.moved || s.body[1] !== b.body[0]) return null;
  if (!(d >= 0 && d < 4) || d === s.moved || d === opposite(s.moved)) return null;
  const keep = g.snakes.map((o) => (o.id !== 0 && before.snakes[o.id].alive ? o.dir : -1));
  const alt = restoreGame(g.cfg, before);
  player(alt).queue = [d];
  const ev = step(alt, keep);
  const me = player(alt);
  if (!me.alive || me.held || (alt.over && !alt.won)) return null;
  const left = ev.map((e) => JSON.stringify(e));
  for (const e of shown) {
    const i = left.indexOf(JSON.stringify(e));
    if (i < 0) return null;
    left[i] = null;
  }
  const added = ev.filter((e, i) => left[i] !== null);
  if (added.some((e) => e.id === 0 && (e.t === "phase" || e.t === "wrap" || e.t === "portal"))) return null;
  const k = g.k;
  for (const key of Object.keys(g)) if (key !== "cfg") delete g[key];
  Object.assign(g, alt, { k });
  return added;
}

// ---- what stands where

function foodAt(g, c) {
  for (const f of g.food) if (f.cell === c) return f;
  return null;
}
function pickupAt(g, c) {
  for (const p of g.pickups) if (p.cell === c) return p;
  return null;
}
/** Food a snake eats when its head arrives: in an "in order" level only the next number. */
function edible(g, f) {
  return Boolean(f) && (!f.n || f.n === g.orderNext);
}
function occupied(g, c) {
  for (const s of g.snakes) if (s.alive && s.body.includes(c)) return true;
  return false;
}

/** Cells where nothing may appear: walls, gates, keys, portals, the exit, stone tracks, snakes, food, pick-ups. */
export function freeCells(g, extraBlocked) {
  const N = g.k.n;
  const taken = new Uint8Array(N);
  for (let c = 0; c < N; c++) if (g.k.wall[c] || g.k.special[c] || g.k.track[c]) taken[c] = 1;
  for (const s of g.snakes) if (s.alive) for (const c of s.body) taken[c] = 1;
  for (const f of g.food) taken[f.cell] = 1;
  for (const p of g.pickups) taken[p.cell] = 1;
  for (const hz of g.hazards) taken[hz.cell] = 1;
  if (extraBlocked) for (const c of extraBlocked) taken[c] = 1;
  // Never right in front of a head, so nothing appears where a snake is about to arrive.
  for (const s of g.snakes) {
    if (!s.alive) continue;
    const n = nextCell(g, s.body[0], s.dir);
    if (n >= 0) taken[n] = 1;
  }
  const out = [];
  for (let c = 0; c < N; c++) if (!taken[c]) out.push(c);
  return out;
}

function randomFree(g) {
  const free = freeCells(g);
  return free.length ? free[randInt(g, free.length)] : -1;
}

/** Keeps the board's food at its count: the next free spot of the level's list, or a free cell at random. */
function fillFood(g, ev) {
  const f = g.cfg.food || {};
  const want = f.count || 0;
  let plums = g.food.filter((x) => x.kind === "plum" && !x.n).length;
  let guard = 0;
  while (plums < want && guard++ < 64) {
    let cell = -1;
    if (f.spots && f.spots.length) {
      for (let k = 0; k < f.spots.length; k++) {
        const c = f.spots[(g.spot + k) % f.spots.length];
        if (!occupied(g, c) && !foodAt(g, c) && !pickupAt(g, c) && !hazardAt(g, c)) {
          cell = c;
          g.spot = (g.spot + k + 1) % f.spots.length;
          break;
        }
      }
    } else cell = randomFree(g);
    if (cell < 0) break;
    g.food.push({ cell, kind: "plum", n: 0, born: g.time });
    ev.push({ t: "spawn", kind: "plum", cell });
    plums++;
  }
}

// ---- the step

/**
 * Moves the game on by one step and returns its events. `keep` (for a step taken again) gives each computer snake
 * the move it made the first time; it still decides, so its plans and the game's randomness go on as they did.
 */
export function step(g, keep) {
  const ev = (g.events = []);
  if (g.over) return ev;
  const ms = stepMs(g);
  g.tick++;
  g.time += ms;
  for (const [kind, until] of Object.entries(g.fx)) {
    if (until <= g.time) {
      delete g.fx[kind];
      ev.push({ t: "effectEnd", kind });
    }
  }
  moveHazards(g);

  const alive = g.snakes.filter((s) => s.alive);
  for (const s of alive) {
    s.prev = s.body.slice();
    let d;
    if (s.id === 0) d = s.queue.length ? s.queue.shift() : s.dir;
    else {
      d = botDir(g, s);
      if (keep && keep[s.id] >= 0) d = keep[s.id];
    }
    if (d === opposite(s.moved)) d = s.moved;
    s.dir = d;
    s.target = nextCell(g, s.body[0], d);
    s.eats = s.target >= 0 && edible(g, foodAt(g, s.target));
    s.stays = s.grow > 0 || s.eats; // the tail stays where it is this step
    s.moves = true;
    s.why = "";
  }

  // The player's grace: a step that would crash waits once, so a late turn still saves the snake.
  const me = player(g);
  if (me.alive && g.cfg.grace && !g.cfg.turnBased) {
    const why = blockedBy(g, me);
    if (why && !(why === "self" && me.ghost > 0)) {
      if (!me.held) {
        me.held = true;
        me.moves = false;
        me.stays = true;
        me.eats = false;
        g.graceUsed++;
        ev.push({ t: "grace", id: 0, cell: me.target });
      }
    }
  }

  // Who crashes, all at once.
  const dying = new Map();
  for (const s of alive) {
    if (!s.moves) continue;
    const why = blockedBy(g, s);
    if (!why) continue;
    if (why === "self" && s.ghost > 0) {
      s.ghost--;
      g.phased++;
      ev.push({ t: "phase", id: s.id, cell: s.target });
      continue;
    }
    dying.set(s, why);
  }
  // Heads meeting: the shorter snake loses; snakes of one length both do.
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i];
      const b = alive[j];
      const meet =
        (a.moves && b.moves && a.target === b.target) ||
        (a.moves && b.moves && a.target === b.body[0] && b.target === a.body[0]);
      if (!meet) continue;
      if (a.body.length <= b.body.length) dying.set(a, "head");
      if (b.body.length <= a.body.length) dying.set(b, "head");
      if (a.body.length < b.body.length) a.killer = b.id;
      if (b.body.length < a.body.length) b.killer = a.id;
    }
  }

  for (const s of alive) {
    if (dying.has(s)) continue;
    if (!s.moves) continue;
    s.held = false;
    const from = s.body[0];
    s.body.unshift(s.target);
    s.foodStay = false;
    if (s.grow > 0) s.grow--;
    else if (s.eats) s.foodStay = true;
    else s.body.pop();
    s.moved = s.dir;
    if (stepRaw(g.cfg.w, g.cfg.h, from, s.dir, false) !== s.target) {
      ev.push({ t: g.k.twin.has(s.target) ? "portal" : "wrap", id: s.id, from, to: s.target });
    }
  }

  for (const [s, why] of dying) crash(g, s, why, ev);

  for (const s of alive) if (s.alive && s.moves) arrive(g, s, ev);

  if (me.alive) {
    me.longest = Math.max(me.longest, me.body.length);
    if (g.cfg.exit != null && g.exitOpen && me.body[0] === g.cfg.exit) finish(g, true, "exit", ev);
  }
  for (const s of g.snakes) if (s.alive) s.longest = Math.max(s.longest, s.body.length);

  respawnBots(g, ev);
  timers(g, ev);
  goals(g, ev);
  return ev;
}

/** Why snake `s` cannot step onto its target: "wall", "hazard", "self", "snake", or "" when it can. */
function blockedBy(g, s) {
  const c = s.target;
  if (c < 0 || solid(g, c)) return "wall";
  if (hazardAt(g, c)) return "hazard";
  for (const o of g.snakes) {
    if (!o.alive) continue;
    const L = o.body.length;
    const tailLeaves = o.moves && !o.stays;
    for (let i = 0; i < L; i++) {
      if (o.body[i] !== c) continue;
      if (i === L - 1 && tailLeaves && o.body.indexOf(c) === i) continue;
      if (o === s) return "self";
      s.killer = o.id;
      return "snake";
    }
  }
  return "";
}

function crash(g, s, why, ev) {
  s.alive = false;
  s.deadAt = g.time;
  s.queue = [];
  ev.push({ t: "crash", id: s.id, cell: s.target, why, len: s.body.length });
  if (s.id === 0) {
    finish(g, false, why, ev);
    return;
  }
  // A computer snake that was cut off bursts into morsels along its body.
  const cells = [];
  const seen = new Set();
  s.body.forEach((c, i) => {
    if (i % 2 === 1 || seen.has(c)) return;
    seen.add(c);
    if (solid(g, c) || foodAt(g, c) || pickupAt(g, c)) return;
    if (g.snakes.some((o) => o !== s && o.alive && o.body.includes(c))) return;
    cells.push(c);
  });
  for (const c of cells) g.food.push({ cell: c, kind: "morsel", n: 0, born: g.time });
  const by = s.killer !== undefined && s.killer !== s.id ? s.killer : -1;
  if (by >= 0) {
    g.snakes[by].kills++;
    if (by === 0) g.kills++;
  }
  ev.push({ t: "burst", id: s.id, cells, len: s.body.length, by, body: s.body.slice() });
  delete s.killer;
}

/** What a snake's head meets on arriving: food, pull of the lodestone, pick-ups, keys. */
function arrive(g, s, ev) {
  const head = s.body[0];
  const f = foodAt(g, head);
  if (f && edible(g, f)) eat(g, s, f, head, ev);
  if (s.id !== 0) return;
  if (g.fx.lodestone > g.time) {
    for (const x of g.food.slice()) {
      if (!edible(g, x) || x.cell === head) continue;
      if (reach(g, head, x.cell) <= MAGNET_REACH) {
        ev.push({ t: "pull", id: 0, from: x.cell, to: head });
        eat(g, s, x, x.cell, ev);
      }
    }
  }
  const p = pickupAt(g, head);
  if (p) {
    g.pickups.splice(g.pickups.indexOf(p), 1);
    g.pickupsUsed++;
    ev.push({ t: "pickup", kind: p.kind, cell: head });
    applyPickup(g, s, p.kind, ev);
  }
  for (const k of g.keys.slice()) {
    if (k.cell !== head) continue;
    g.keys.splice(g.keys.indexOf(k), 1);
    const opened = g.gates.filter((gt) => gt.colour === k.colour).map((gt) => gt.cell);
    g.gates = g.gates.filter((gt) => gt.colour !== k.colour);
    ev.push({ t: "unlock", colour: k.colour, cell: head, gates: opened });
  }
}

function reach(g, a, b) {
  const { w, h, wrap } = g.cfg;
  let dx = Math.abs((a % w) - (b % w));
  let dy = Math.abs(((a / w) | 0) - ((b / w) | 0));
  if (wrap) {
    dx = Math.min(dx, w - dx);
    dy = Math.min(dy, h - dy);
  }
  return dx + dy;
}

function eat(g, s, f, cell, ev) {
  g.food.splice(g.food.indexOf(f), 1);
  const kind = FOOD[f.kind] || FOOD.plum;
  // The tail already stayed for one unit of this food when it is the one under the head.
  s.grow += kind.grow - (s.foodStay && cell === s.body[0] ? 1 : 0);
  if (cell === s.body[0]) s.foodStay = false;
  s.eaten++;
  if (f.n) g.orderNext++;
  if (s.id !== 0) {
    ev.push({ t: "eat", id: s.id, cell, kind: f.kind, points: 0 });
    return;
  }
  g.eaten++;
  let mult = 1;
  if (g.cfg.combo) {
    if (g.time - g.lastEat <= COMBO_MS) {
      g.combo++;
      if (g.mult < MULT_MAX) {
        g.mult++;
        ev.push({ t: "mult", mult: g.mult, up: true });
      }
    } else g.combo = 1;
    g.bestCombo = Math.max(g.bestCombo, g.combo);
    g.multAt = g.time;
    mult = g.mult;
  }
  if (g.fx.sunburst > g.time) mult *= 2;
  if (g.fx.chili > g.time) mult *= 2;
  const points = Math.round(kind.points * (g.cfg.pointScale || 1)) * mult;
  g.score += points;
  g.lastEat = g.time;
  if (f.kind === "honey" && g.cfg.timeLimit && g.cfg.honeyTime) g.bonusTime += g.cfg.honeyTime;
  ev.push({ t: "eat", id: 0, cell, kind: f.kind, n: f.n || 0, points, mult, combo: g.combo });
  if (g.cfg.goal && g.cfg.goal.kind === "exit" && !g.exitOpen && g.eaten >= g.cfg.goal.n) {
    g.exitOpen = true;
    ev.push({ t: "exitOpen", cell: g.cfg.exit });
  }
}

function applyPickup(g, s, kind, ev) {
  if (kind === "egg") {
    const out = EGG_OUTCOMES[randInt(g, EGG_OUTCOMES.length)];
    ev.push({ t: "hatch", kind: out });
    kind = out;
  }
  if (kind === "turnabout") {
    turnabout(g, s, ev);
    return;
  }
  if (kind === "feather") {
    s.ghost = 1;
    ev.push({ t: "effect", kind });
    return;
  }
  if (kind === "moult") {
    const n = Math.min(3, s.body.length - 3);
    const cells = n > 0 ? s.body.splice(s.body.length - n, n) : [];
    s.grow = 0;
    ev.push({ t: "moult", cells });
    return;
  }
  const spec = PICKUPS[kind];
  if (spec && spec.ms) {
    g.fx[kind] = g.time + spec.ms;
    ev.push({ t: "effect", kind });
  }
}

/** The risky egg's surprise: head and tail change places, and the snake sets off the way its tail pointed. */
function turnabout(g, s, ev) {
  s.body.reverse();
  s.prev = s.body.slice();
  const [a, b] = s.body;
  let d = dirInto(g, b, a);
  if (d < 0) d = opposite(s.moved);
  s.dir = s.moved = d;
  s.queue = [];
  ev.push({ t: "turnabout", id: s.id });
}

function moveHazards(g) {
  for (const hz of g.hazards) rollStone(g, hz);
}

function respawnBots(g, ev) {
  for (const s of g.snakes) {
    if (s.id === 0 || s.alive || !g.cfg.respawn) continue;
    if (g.time < s.deadAt + RESPAWN_MS) continue;
    const body = spawnPlace(g, 4);
    if (!body) continue;
    s.body = body.cells;
    s.prev = body.cells.slice();
    s.dir = s.moved = body.dir;
    s.alive = true;
    s.grow = 0;
    s.queue = [];
    s.goal = -1;
    ev.push({ t: "respawn", id: s.id, cell: body.cells[0] });
  }
}

/** A straight place for a new snake of `len` cells, away from the player's head. */
export function spawnPlace(g, len) {
  const free = new Set(freeCells(g));
  const me = player(g);
  const cells = Array.from(free);
  for (let tries = 0; tries < 60 && cells.length; tries++) {
    const head = cells[randInt(g, cells.length)];
    if (me.alive && reach(g, head, me.body[0]) < 8) continue;
    const dir = randInt(g, 4);
    const back = opposite(dir);
    const body = [head];
    let c = head;
    for (let i = 1; i < len; i++) {
      c = nextCell(g, c, back);
      if (c < 0 || !free.has(c)) break;
      body.push(c);
    }
    if (body.length < len) continue;
    const ahead = nextCell(g, head, dir);
    if (ahead < 0 || !free.has(ahead)) continue;
    return { cells: body, dir };
  }
  return null;
}

function timers(g, ev) {
  const cfg = g.cfg;
  if (cfg.combo && g.mult > 1 && g.time - g.multAt >= DECAY_MS) {
    g.mult--;
    g.multAt = g.time;
    ev.push({ t: "mult", mult: g.mult, up: false });
  }
  if (cfg.combo && g.time - g.lastEat > COMBO_MS) g.combo = 0;
  // Honey and morsels fade; pick-ups wait a while, then go.
  for (const f of g.food.slice()) {
    const ttl = (FOOD[f.kind] || {}).ttl;
    if (ttl && g.time - f.born >= ttl) {
      g.food.splice(g.food.indexOf(f), 1);
      ev.push({ t: "expire", kind: f.kind, cell: f.cell });
    }
  }
  for (const p of g.pickups.slice()) {
    if (g.time - p.born >= PICKUP_TTL) {
      g.pickups.splice(g.pickups.indexOf(p), 1);
      ev.push({ t: "expire", kind: p.kind, cell: p.cell });
    }
  }
  if (cfg.extras && !cfg.turnBased && g.pickups.length === 0 && g.time >= g.nextPickupAt) {
    const kind = weightedPickup(g, cfg.pickupKinds);
    const cell = randomFree(g);
    if (cell >= 0) {
      g.pickups.push({ cell, kind, born: g.time });
      ev.push({ t: "spawn", kind, cell });
    }
    g.nextPickupAt = g.time + 9000 + Math.floor(rand(g) * 8000);
  }
  if (cfg.honey && !cfg.turnBased && g.time >= g.nextHoneyAt) {
    if (!g.food.some((f) => f.kind === "honey")) {
      const cell = randomFree(g);
      if (cell >= 0) {
        g.food.push({ cell, kind: "honey", n: 0, born: g.time });
        ev.push({ t: "spawn", kind: "honey", cell });
      }
    }
    g.nextHoneyAt = g.time + 16000 + Math.floor(rand(g) * 10000);
  }
  fillFood(g, ev);
}

function weightedPickup(g, allowed) {
  const kinds = allowed && allowed.length ? allowed : PICKUP_KINDS;
  const total = kinds.reduce((a, k) => a + PICKUPS[k].weight, 0);
  let r = rand(g) * total;
  for (const k of kinds) {
    r -= PICKUPS[k].weight;
    if (r < 0) return k;
  }
  return kinds[kinds.length - 1];
}

/** The time a timed game has left, in ms. */
export function timeLeft(g) {
  return g.cfg.timeLimit ? Math.max(0, g.cfg.timeLimit + g.bonusTime - g.time) : Infinity;
}

function goals(g, ev) {
  if (g.over) return;
  const goal = g.cfg.goal || {};
  const me = player(g);
  if (goal.kind === "eat" && g.eaten >= goal.n) finish(g, true, "goal", ev);
  else if (goal.kind === "order" && g.orderNext > goal.n) finish(g, true, "goal", ev);
  else if (goal.kind === "survive" && g.tick >= goal.steps) finish(g, true, "goal", ev);
  else if (goal.kind === "all" && g.food.length === 0) finish(g, true, "goal", ev);
  else if (goal.kind === "cut" && g.kills >= goal.n) finish(g, true, "goal", ev);
  if (g.over) return;
  if (g.cfg.timeLimit && timeLeft(g) <= 0) finish(g, me.alive, "time", ev);
  else if (g.cfg.moveLimit && g.tick >= g.cfg.moveLimit) finish(g, false, "moves", ev);
  else if (!g.cfg.timeLimit && !goal.kind && freeCells(g).length === 0 && g.food.length === 0)
    finish(g, true, "full", ev);
}

function finish(g, won, reason, ev) {
  if (g.over) return;
  g.over = true;
  g.won = won;
  g.reason = reason;
  ev.push({ t: won ? "win" : "over", reason });
}

/** The table of an arena: every snake by length, longest first (the player before others of the same length). */
export function standings(g) {
  return g.snakes
    .map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      len: s.alive ? s.body.length : 0,
      alive: s.alive,
      kills: s.kills,
    }))
    .sort((a, b) => b.len - a.len || a.id - b.id);
}

export function rankOf(g, id = 0) {
  const s = g.snakes[id];
  const len = s.alive ? s.body.length : s.longest;
  let rank = 1;
  for (const o of g.snakes) if (o.id !== id && o.alive && o.body.length > len) rank++;
  return rank;
}

/** The cell's centre in board units, for drawing; wrap and portal jumps are the drawing's business. */
export function cellXY(g, c) {
  return [c % g.cfg.w, (c / g.cfg.w) | 0];
}

export { DX, DY, gateAt };
