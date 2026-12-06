// The modes as game definitions: Classic (board size, walls or wrap-around, speed, pick-ups), Journey (levels.mjs),
// Arena (a large field shared with computer snakes), Puzzle (turn-based boards from data.mjs), Rush (a minute against
// the clock with a multiplier), the daily challenge (one of Classic, Rush or Arena from the date's seed, the same for
// everyone) and the short practice boards of How to play. Plus the star rules and the keys records are kept under.

import { hashText, makeRng } from "../core/rng.mjs";
import { PUZZLES } from "./data.mjs";
import { buildLevel, indexOf as levelIndex } from "./levels.mjs";
import { TEMPERS } from "./bots.mjs";

export const MODES = ["classic", "journey", "arena", "puzzle", "rush"];

export const CLASSIC_SIZES = { small: [11, 17], medium: [14, 22], large: [18, 28] };
export const CLASSIC_SPEEDS = { relaxed: 170, steady: 125, swift: 90 };
export const SPEED_POINTS = { relaxed: 1, steady: 1.5, swift: 2 };
export const EDGES = ["walls", "wrap"];
export const DEFAULT_CLASSIC = { size: "medium", edges: "walls", speed: "steady", extras: true };

export function normClassic(o) {
  const x = o && typeof o === "object" ? o : {};
  return {
    size: x.size in CLASSIC_SIZES ? x.size : DEFAULT_CLASSIC.size,
    edges: EDGES.includes(x.edges) ? x.edges : DEFAULT_CLASSIC.edges,
    speed: x.speed in CLASSIC_SPEEDS ? x.speed : DEFAULT_CLASSIC.speed,
    extras: typeof x.extras === "boolean" ? x.extras : DEFAULT_CLASSIC.extras,
  };
}

/** The key a Classic record is kept under: one record per size, edges, speed and pick-ups. */
export const classicKey = (o) => `${o.size}-${o.edges}-${o.speed}-${o.extras ? "x" : "p"}`;
export function parseClassicKey(key) {
  const [size, edges, speed, x] = String(key).split("-");
  if (!(size in CLASSIC_SIZES) || !EDGES.includes(edges) || !(speed in CLASSIC_SPEEDS) || !["x", "p"].includes(x))
    return null;
  return { size, edges, speed, extras: x === "x" };
}

function straightSnake(w, x, y, len, dir) {
  // A snake of `len` cells with its head at (x, y), its body trailing behind the way it faces.
  const back = [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
  ][dir];
  const body = [];
  for (let i = 0; i < len; i++) body.push((y + back[1] * i) * w + x + back[0] * i);
  return body;
}

export function classicCfg(o, seed) {
  const [w, h] = CLASSIC_SIZES[o.size];
  const x = (w / 2) | 0;
  return {
    mode: "classic",
    w,
    h,
    wrap: o.edges === "wrap",
    walls: [],
    snake: { body: straightSnake(w, x, h - 5, 3, 0), dir: 0 },
    food: { count: 1 },
    goal: {},
    extras: o.extras,
    honey: o.extras,
    interval: CLASSIC_SPEEDS[o.speed],
    pointScale: SPEED_POINTS[o.speed],
    seed,
    grace: true,
  };
}

export const RUSH = { w: 13, h: 21, ms: 60000, honeyTime: 3000, interval: 115 };
export function rushCfg(seed) {
  const { w, h } = RUSH;
  return {
    mode: "rush",
    w,
    h,
    wrap: true,
    walls: [],
    snake: { body: straightSnake(w, (w / 2) | 0, h - 5, 4, 0), dir: 0 },
    food: { count: 3 },
    goal: {},
    extras: true,
    honey: true,
    honeyTime: RUSH.honeyTime,
    combo: true,
    interval: RUSH.interval,
    timeLimit: RUSH.ms,
    seed,
    grace: true,
  };
}

export const ARENA = { w: 34, h: 46, bots: 7, food: 26, interval: 135, ms: 120000 };
const BOT_NAMES = ["Bramble", "Pip", "Juniper", "Sorrel", "Fennel", "Clover", "Thistle", "Nettle", "Saffron", "Wren"];
const ARENA_TEMPERS = ["hunter", "coward", "hoarder", "wanderer", "hunter", "hoarder", "coward"];

export function arenaCfg(seed) {
  const { w, h } = ARENA;
  const rng = makeRng(seed ^ 0x5bd1e995);
  const pick = (n) => Math.floor(rng() * n);
  const names = BOT_NAMES.slice();
  for (let i = names.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [names[i], names[j]] = [names[j], names[i]];
  }
  const keep = new Set();
  // The player starts low in the middle with open ground ahead: the computer snakes' lanes end half way up.
  const player = straightSnake(w, (w / 2) | 0, h - 6, 4, 0);
  for (let y = h - 22; y < h; y++) for (let x = (w >> 1) - 2; x <= (w >> 1) + 2; x++) keep.add(y * w + x);
  // The computer snakes start in lanes across the upper field, each facing along its lane.
  const bots = [];
  for (let i = 0; i < ARENA.bots; i++) {
    const y = 3 + i * 3;
    const dir = i % 2 ? 3 : 1;
    const x = dir === 1 ? 6 + pick(8) : w - 7 - pick(8);
    const body = straightSnake(w, x, y, 5, dir);
    for (let k = -2; k <= 7; k++) for (const c of [y * w + x + (dir === 1 ? -k : k)]) keep.add(c);
    bots.push({ body, dir, temper: ARENA_TEMPERS[i % ARENA_TEMPERS.length], name: names[i] });
  }
  // Rocks: a few small clusters, never in a lane or near the player's start.
  const walls = new Set();
  for (let n = 0; n < 9; n++) {
    const x = 3 + pick(w - 6);
    const y = 3 + pick(h - 6);
    const shape = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 0],
      [0, 2],
    ].slice(0, 2 + pick(4));
    const cells = shape.map(([dx, dy]) => (y + dy) * w + x + dx);
    if (cells.some((c) => keep.has(c) || keep.has(c - 1) || keep.has(c + 1) || keep.has(c - w) || keep.has(c + w)))
      continue;
    for (const c of cells) walls.add(c);
  }
  return {
    mode: "arena",
    w,
    h,
    wrap: false,
    walls: Array.from(walls).sort((a, b) => a - b),
    snake: { body: player, dir: 0 },
    bots,
    food: { count: ARENA.food },
    goal: { kind: "time" },
    extras: true,
    honey: true,
    respawn: true,
    interval: ARENA.interval,
    timeLimit: ARENA.ms,
    seed,
    grace: true,
  };
}

// ---- Puzzle

export const PUZZLE_PACKS = 3;
export const puzzleById = (id) => PUZZLES.find((p) => p.id === id) || null;
/** The moves a puzzle allows: its minimum plus some room. */
export const puzzleLimit = (p) => p.min + Math.max(3, Math.round(p.min * 0.25));
export function puzzleStars(p, moves, solved) {
  if (!solved) return 0;
  if (moves <= p.min) return 3;
  return moves <= p.min + Math.ceil((puzzleLimit(p) - p.min) / 2) ? 2 : 1;
}

export function puzzleCfg(p) {
  return {
    mode: "puzzle",
    w: p.w,
    h: p.h,
    wrap: false,
    walls: p.walls.slice(),
    snake: { body: p.body.slice(), dir: p.dir },
    food: { count: 0, fixed: p.food.map((c) => ({ cell: c, kind: "plum" })) },
    goal: { kind: "all" },
    turnBased: true,
    moveLimit: puzzleLimit(p),
    seed: hashText(p.id),
    grace: false,
  };
}

// ---- the daily challenge

export const DAILY_MODES = ["classic", "rush", "arena"];

/** The date's challenge: which mode, with which options and seed; the same on every phone. */
export function dailyPlan(day) {
  const seed = hashText(`snake-daily-${day}`);
  const mode = DAILY_MODES[seed % DAILY_MODES.length];
  const sizes = Object.keys(CLASSIC_SIZES);
  const classic = {
    size: sizes[(seed >>> 4) % sizes.length],
    edges: EDGES[(seed >>> 7) & 1],
    speed: (seed >>> 9) % 3 === 0 ? "swift" : "steady",
    extras: true,
  };
  return { day, mode, seed, classic };
}

export function dailyCfg(plan) {
  const cfg =
    plan.mode === "classic"
      ? classicCfg(plan.classic, plan.seed)
      : plan.mode === "rush"
        ? rushCfg(plan.seed)
        : arenaCfg(plan.seed);
  return Object.assign(cfg, { daily: plan.day });
}

// ---- practice boards of How to play (a few steps each, slow)

export const PRACTICE = ["classic", "journey", "arena", "puzzle", "rush"];
export function practiceCfg(mode) {
  const w = 8;
  const h = 10;
  const at = (x, y) => y * w + x;
  const base = {
    mode: "practice",
    w,
    h,
    wrap: false,
    walls: [],
    snake: { body: straightSnake(w, 3, 7, 3, 0), dir: 0 },
    food: { count: 0, fixed: [] },
    goal: { kind: "all" },
    interval: 300,
    seed: hashText(`snake-practice-${mode}`),
    grace: true,
    practice: mode,
  };
  if (mode === "classic") {
    base.food.fixed = [at(3, 3), at(6, 2), at(1, 5)].map((cell) => ({ cell, kind: "plum" }));
  } else if (mode === "journey") {
    // A wall across with a gold gate; the key below it, the exit above.
    for (let x = 0; x < w; x++) if (x !== 5) base.walls.push(at(x, 3));
    base.gates = [{ cell: at(5, 3), colour: "gold" }];
    base.keys = [{ cell: at(1, 5), colour: "gold" }];
    base.exit = at(5, 1);
    base.goal = { kind: "exit", n: 0 };
  } else if (mode === "arena") {
    // A sleepy snake crawls across and round again; lay your body in its way.
    base.wrap = true;
    base.bots = [{ body: straightSnake(w, 3, 3, 3, 1), dir: 1, temper: "straight", name: "" }];
    base.goal = { kind: "cut", n: 1 };
    base.interval = 340;
  } else if (mode === "puzzle") {
    base.walls = [at(2, 4), at(5, 4), at(2, 5), at(5, 5)];
    base.food.fixed = [at(3, 2), at(6, 6)].map((cell) => ({ cell, kind: "plum" }));
    base.turnBased = true;
    base.grace = false;
    base.moveLimit = 14;
  } else if (mode === "rush") {
    base.wrap = true;
    base.combo = true;
    base.food = { count: 2, spots: [at(3, 4), at(4, 2), at(1, 1), at(6, 5), at(2, 7), at(5, 8)] };
    base.goal = { kind: "eat", n: 4 };
    base.interval = 260;
  }
  return base;
}

// ---- routes into games

/** A game's definition from its mode and key (as in "#/play/<mode>/<key>"), or null when the key is unknown. */
export function cfgFor(mode, key, seed) {
  if (mode === "classic") {
    const o = parseClassicKey(key);
    return o ? classicCfg(o, seed) : null;
  }
  if (mode === "journey") {
    const i = levelIndex(key);
    return i >= 0 ? buildLevel(i).cfg : null;
  }
  if (mode === "puzzle") {
    const p = puzzleById(key);
    return p ? puzzleCfg(p) : null;
  }
  if (mode === "rush") return rushCfg(seed);
  if (mode === "arena") return arenaCfg(seed);
  return null;
}

export { TEMPERS };
