// One run of the game, with no drawing and no sound, so the checks in dev/ can play it. Everything happens in fixed
// steps of 1/60 s (step); the same options, seed and inputs always give the same run, and a run saves to plain JSON
// (snapshot) and goes on exactly the same after restoreRun. What happens is reported as events (drainEvents) for
// the page to draw and sound; the drawing never changes the run.
//
// Fairness is built in: enemy shots start only inside the upper field, never close to the ship and never faster
// than MAX_SHOT_SPEED; lanes of light warn before they burn; walls of shots leave a gap; a hit is followed by time
// without harm and clears the shots close by.

import {
  W,
  H,
  DT,
  SHIP_R,
  SHIP_SPEED,
  SHIP_MIN_X,
  SHIP_MAX_X,
  SHIP_MIN_Y,
  SHIP_MAX_Y,
  SHIP_START,
  INVULN_HIT,
  INVULN_WARD,
  INVULN_TIDE,
  MIN_FIRE_DIST,
  FIRE_ZONE_Y,
  MAX_SHOT_SPEED,
  LANE_MAX_COVER,
  WALL_MAX_SHIFT,
  BUDGET,
  DIFFS,
  WEAPONS,
  MAX_LEVEL,
  MAX_WISPS,
  TIDE_FULL,
  INTRO_TIME,
  WARN_TIME,
  BOSS_ENTER,
  OUTRO_TIME,
} from "./consts.mjs";
import { PATHS, onField } from "./paths.mjs";
import { ENEMIES, SHOT_R } from "./enemies.mjs";
import { BOSSES, bossMove } from "./bosses.mjs";
import { SECTORS, SECTOR_KEYS } from "./sectors.mjs";
import { endlessWave, endlessBoss, endlessHeat, dailyPlan } from "./gen.mjs";
import { effects } from "./upgrades.mjs";

const TAU = Math.PI * 2;
const HIST = 90; // frames of a boss's track kept for the parts that follow it

// ---- pools: fixed arrays that never grow; a dead object swaps with the last live one

function makePool(cap) {
  const items = new Array(cap);
  for (let i = 0; i < cap; i++) items[i] = {};
  return { items, n: 0, cap };
}
function take(pl) {
  return pl.n < pl.cap ? pl.items[pl.n++] : null;
}
function drop(pl, i) {
  const last = pl.n - 1;
  if (i !== last) {
    const o = pl.items[i];
    pl.items[i] = pl.items[last];
    pl.items[last] = o;
  }
  pl.n--;
}
const POOLS = ["enemies", "shots", "bolts", "pickups", "rocks", "lanes"];

// ---- repeatable randomness kept in the run itself (mulberry32 on sim.rs)

function rnd(sim) {
  const a = (sim.rs = (sim.rs + 0x6d2b79f5) >>> 0);
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const dailyCache = new Map();
const endlessCache = new Map();

/** The plan of a daily run, made once per date. */
export function dailyOf(day) {
  if (!dailyCache.has(day)) dailyCache.set(day, dailyPlan(day));
  return dailyCache.get(day);
}

function waveAt(sim, i) {
  if (sim.mode === "campaign") return SECTORS[sim.sector].waves[i];
  if (sim.mode === "daily") return dailyOf(sim.day).waves[i];
  const k = `${sim.seed}:${i}`;
  if (!endlessCache.has(k)) {
    if (endlessCache.size > 64) endlessCache.clear();
    endlessCache.set(k, endlessWave(sim.seed, i));
  }
  return endlessCache.get(k);
}

/** How many waves come before the next boss. */
function waveCount(sim) {
  if (sim.mode === "campaign") return SECTORS[sim.sector].waves.length;
  if (sim.mode === "daily") return dailyOf(sim.day).waves.length;
  return sim.waveLimit;
}

function bossOf(sim) {
  if (sim.mode === "campaign") return { key: SECTORS[sim.sector].boss, hpMul: 1 };
  if (sim.mode === "daily") return { key: dailyOf(sim.day).boss, hpMul: 1 };
  return endlessBoss(sim.waveLimit - 1);
}

function heatOf(sim, waveI) {
  return sim.mode === "endless" ? endlessHeat(waveI) : { rate: 1, hp: 1 };
}

// ---- a new run

/**
 * opts: mode ("campaign", "endless" or "daily"), diff ("easy", "normal", "hard"), seed (a whole number), sector (the
 * campaign's first sector, 0 to 4), day (the daily run's date) and upgrades (levels of js/game/upgrades).
 */
export function createRun(opts = {}) {
  const mode = ["campaign", "endless", "daily"].includes(opts.mode) ? opts.mode : "campaign";
  const diff = DIFFS[opts.diff] ? opts.diff : "normal";
  const up = effects(opts.upgrades);
  const sector = mode === "campaign" ? Math.max(0, Math.min(SECTORS.length - 1, opts.sector | 0)) : 0;
  const seed = opts.seed >>> 0 || 1;
  const D = DIFFS[diff];
  const sim = {
    v: 1,
    mode,
    diff,
    day: mode === "daily" ? String(opts.day || "2026-01-01") : null,
    seed,
    rs: seed,
    up,
    sector,
    startSector: sector,
    look: mode === "daily" ? dailyOf(String(opts.day || "2026-01-01")).look : SECTOR_KEYS[sector],
    frame: 0,
    t: 0,
    phase: "intro",
    pt: 0,
    waveI: 0,
    waveClock: 0,
    waveLimit: 8,
    waves: [],
    ship: {
      x: SHIP_START[0],
      y: SHIP_START[1],
      tx: SHIP_START[0],
      ty: SHIP_START[1],
      hull: D.hull + up.hull,
      maxHull: D.hull + up.hull,
      weapon: "needle",
      level: Math.min(MAX_LEVEL, up.startLevel + (mode === "campaign" ? sector : 0)),
      wisps: up.startWisps,
      wx: [SHIP_START[0] - 30, SHIP_START[0] + 30],
      wy: [SHIP_START[1] + 14, SHIP_START[1] + 14],
      ward: up.startWard,
      inv: 0,
      charge: 0,
      fireT: 0,
      wispT: 0,
      beamY: -1,
      beamHit: 0,
      vx: 0,
    },
    enemies: makePool(BUDGET.enemies),
    shots: makePool(BUDGET.shots),
    bolts: makePool(BUDGET.bolts),
    pickups: makePool(BUDGET.pickups),
    rocks: makePool(BUDGET.rocks),
    lanes: makePool(BUDGET.lanes),
    currents: [],
    boss: null,
    wallX: W / 2,
    score: 0,
    chain: 0,
    chainT: 0,
    shardsRun: 0,
    run: { kills: 0, bosses: 0, hits: 0, specials: 0, bestChain: 0, sectors: 0, cancels: 0, time: 0, pickups: 0 },
    met: {},
    nextId: 1,
    events: [],
  };
  return sim;
}

// ---- saving

/** The run as plain JSON (without its events). */
export function snapshot(sim) {
  const out = {};
  for (const [k, v] of Object.entries(sim)) {
    if (k === "events") continue;
    out[k] = POOLS.includes(k) ? { n: v.n, items: v.items.slice(0, v.n) } : v;
  }
  return JSON.parse(JSON.stringify(out));
}

/** A run from its snapshot; it goes on exactly as the saved one would have. Null when the snapshot is unusable. */
export function restoreRun(snap) {
  if (!snap || snap.v !== 1 || !snap.ship || !POOLS.every((k) => snap[k] && Array.isArray(snap[k].items))) return null;
  const sim = createRun({ mode: snap.mode, diff: snap.diff, seed: snap.seed, sector: snap.sector, day: snap.day });
  for (const [k, v] of Object.entries(snap)) {
    if (POOLS.includes(k)) {
      const pl = sim[k];
      pl.n = Math.min(pl.cap, v.items.length);
      for (let i = 0; i < pl.n; i++) pl.items[i] = JSON.parse(JSON.stringify(v.items[i]));
    } else sim[k] = JSON.parse(JSON.stringify(v));
  }
  sim.events = [];
  return sim;
}

export function drainEvents(sim) {
  const e = sim.events;
  sim.events = [];
  return e;
}

// ---- small helpers

export const multOf = (chain) => 1 + Math.min(7, Math.floor(chain / 12));
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const active = (sim) => sim.phase === "waves" || sim.phase === "warn" || sim.phase === "boss" || sim.phase === "outro";

function meet(sim, key) {
  if (!sim.met[key]) {
    sim.met[key] = true;
    sim.events.push({ type: "meet", key });
  }
}

/** Whether an enemy may fire from (x, y) now: inside the upper field and far enough from the ship. */
export function canFire(sim, x, y) {
  if (sim.phase !== "waves" && sim.phase !== "warn" && sim.phase !== "boss") return false;
  if (x < 6 || x > W - 6 || y < 6 || y > FIRE_ZONE_Y) return false;
  return dist2(x, y, sim.ship.x, sim.ship.y) >= MIN_FIRE_DIST * MIN_FIRE_DIST;
}

function addShot(sim, x, y, a, v, look) {
  const s = take(sim.shots);
  if (!s) return;
  s.x = x;
  s.y = y;
  s.vx = Math.cos(a) * v;
  s.vy = Math.sin(a) * v;
  s.r = SHOT_R[look] || 5;
  s.look = look;
}

/** One volley of pattern f from (x, y); st keeps the turning angle of rings and spirals. */
function emit(sim, x, y, f, st, rate = 1) {
  if (!canFire(sim, x, y)) return;
  const D = DIFFS[sim.diff];
  const v = Math.min(MAX_SHOT_SPEED, f.v * D.shot * Math.min(1.15, rate));
  const look = f.look || "orb";
  if (f.p === "aimed" || f.p === "down") {
    const base = f.p === "aimed" ? Math.atan2(sim.ship.y - y, sim.ship.x - x) : Math.PI / 2;
    const n = f.n || 1;
    for (let k = 0; k < n; k++) {
      const a = n === 1 ? base : base - f.spread / 2 + (f.spread * k) / (n - 1);
      addShot(sim, x, y, a, v, look);
    }
  } else if (f.p === "ring") {
    for (let k = 0; k < f.n; k++) addShot(sim, x, y, st.a + (TAU * k) / f.n, v, look);
    st.a += f.turn || 0;
  } else if (f.p === "spiral") {
    for (let k = 0; k < f.arms; k++) addShot(sim, x, y, st.a + (TAU * k) / f.arms, v, look);
    st.a += f.turn || 0;
  }
  sim.events.push({ type: "volley", x, y, look });
}

// ---- the ship

function updateShip(sim, input) {
  const s = sim.ship;
  if (input && input.active) {
    s.tx = clamp(input.x, SHIP_MIN_X, SHIP_MAX_X);
    s.ty = clamp(input.y, SHIP_MIN_Y, SHIP_MAX_Y);
  }
  const speed = input && input.cap ? Math.min(SHIP_SPEED, input.cap) : SHIP_SPEED;
  const dx = s.tx - s.x;
  const dy = s.ty - s.y;
  const d = Math.hypot(dx, dy);
  const stepLen = speed * DT;
  const ox = s.x;
  if (d <= stepLen) {
    s.x = s.tx;
    s.y = s.ty;
  } else {
    s.x += (dx / d) * stepLen;
    s.y += (dy / d) * stepLen;
  }
  for (const c of sim.currents) {
    if (s.y >= c.y0 && s.y <= c.y1) s.x += c.fx * DT;
  }
  s.x = clamp(s.x, SHIP_MIN_X, SHIP_MAX_X);
  s.y = clamp(s.y, SHIP_MIN_Y, SHIP_MAX_Y);
  s.vx = (s.x - ox) / DT;
  if (s.inv > 0) s.inv = Math.max(0, s.inv - DT);
  // The wisps follow the ship at its sides, a little behind.
  for (let i = 0; i < 2; i++) {
    const gx = s.x + (i ? 30 : -30);
    const gy = s.y + 14;
    s.wx[i] += (gx - s.wx[i]) * Math.min(1, DT * 12);
    s.wy[i] += (gy - s.wy[i]) * Math.min(1, DT * 12);
  }
}

function addBolt(sim, x, y, a, v, dmg, kind) {
  const b = take(sim.bolts);
  if (!b) return;
  b.x = x;
  b.y = y;
  b.vx = Math.cos(a) * v;
  b.vy = Math.sin(a) * v;
  b.dmg = dmg;
  b.kind = kind;
  b.tgt = 0;
  b.life = kind === "seeker" ? 2.2 : 1.2;
  b.rt = 0;
}

const UP = -Math.PI / 2;
const NEEDLE = [
  [-6, 6],
  [-9, 0, 9],
  [-12, -4, 4, 12],
  [-14, -7, 0, 7, 14],
  [-15, -8, 0, 8, 15],
];

function fireWeapon(sim) {
  const s = sim.ship;
  const L = s.level;
  s.fireT -= DT;
  s.wispT -= DT;
  if (s.wisps > 0 && s.wispT <= 0) {
    s.wispT = 0.18;
    for (let i = 0; i < s.wisps; i++) addBolt(sim, s.wx[i], s.wy[i] - 8, UP, 860, 0.7, "wisp");
  }
  if (s.weapon === "lance") {
    fireLance(sim);
    return;
  }
  s.beamY = -1;
  if (s.fireT > 0) return;
  if (s.weapon === "needle") {
    s.fireT += L >= 5 ? 0.085 : 0.1;
    const xs = NEEDLE[L - 1];
    for (const ox of xs) addBolt(sim, s.x + ox, s.y - 14, UP + (L >= 4 ? ox * 0.004 : 0), 900, 1, "needle");
  } else if (s.weapon === "fan") {
    s.fireT += 0.13;
    const n = [3, 5, 5, 7, 9][L - 1];
    const spread = [0.22, 0.36, 0.44, 0.58, 0.72][L - 1];
    for (let k = 0; k < n; k++) addBolt(sim, s.x, s.y - 12, UP - spread / 2 + (spread * k) / (n - 1), 820, 0.85, "fan");
  } else {
    s.fireT += L >= 4 ? 0.2 : 0.24;
    const n = [2, 2, 3, 3, 4][L - 1];
    for (let k = 0; k < n; k++)
      addBolt(sim, s.x + (k - (n - 1) / 2) * 10, s.y - 8, UP + (k - (n - 1) / 2) * 0.5, 560, 1.7, "seeker");
  }
}

/** The lance: a beam straight up that burns the first thing in its way. */
function fireLance(sim) {
  const s = sim.ship;
  const w = 10 + 3 * s.level;
  const dps = 20 + 8 * s.level;
  let best = null;
  let bestY = -40;
  for (let i = 0; i < sim.rocks.n; i++) {
    const r = sim.rocks.items[i];
    if (Math.abs(r.x - s.x) < w / 2 + r.r && r.y < s.y && r.y + r.r > bestY) {
      bestY = r.y + r.r;
      best = { rock: true };
    }
  }
  for (let i = 0; i < sim.enemies.n; i++) {
    const e = sim.enemies.items[i];
    if (!e.seen) continue;
    if (Math.abs(e.x - s.x) < w / 2 + e.r && e.y < s.y && e.y + e.r > bestY) {
      bestY = e.y + e.r * 0.6;
      best = { e };
    }
  }
  const b = sim.boss;
  if (b && !b.entering) {
    const def = BOSSES[b.key];
    def.parts.forEach((p, i) => {
      if (b.broken[p.id]) return;
      const [px, py] = b.pos[i];
      if (Math.abs(px - s.x) < w / 2 + p.r * 0.8 && py < s.y && py + p.r * 0.6 > bestY) {
        bestY = py + p.r * 0.6;
        best = { part: p };
      }
    });
  }
  s.beamY = Math.max(-20, bestY);
  s.beamHit = best && !best.rock ? 1 : 0;
  if (!best || best.rock) return;
  if (best.e) hurtEnemy(sim, best.e, dps * DT);
  else hurtBoss(sim, best.part, dps * DT);
}

function findTarget(sim, b) {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < sim.enemies.n; i++) {
    const e = sim.enemies.items[i];
    if (!e.seen || e.y > b.y) continue;
    const d = dist2(e.x, e.y, b.x, b.y);
    if (d < bd) {
      bd = d;
      best = e.id;
    }
  }
  if (!best && sim.boss && !sim.boss.entering) best = -1; // the boss's most tender part
  return best;
}

function targetPos(sim, id) {
  if (id === -1) {
    const b = sim.boss;
    if (!b || b.entering) return null;
    const def = BOSSES[b.key];
    let bi = -1;
    def.parts.forEach((p, i) => {
      if (!b.broken[p.id] && (bi < 0 || p.mult > def.parts[bi].mult)) bi = i;
    });
    return bi >= 0 ? b.pos[bi] : null;
  }
  for (let i = 0; i < sim.enemies.n; i++) {
    const e = sim.enemies.items[i];
    if (e.id === id) return [e.x, e.y];
  }
  return null;
}

function updateBolts(sim) {
  const pl = sim.bolts;
  for (let i = pl.n - 1; i >= 0; i--) {
    const b = pl.items[i];
    b.life -= DT;
    if (b.kind === "seeker") {
      b.rt -= DT;
      let tp = b.tgt ? targetPos(sim, b.tgt) : null;
      if (!tp && b.rt <= 0) {
        b.tgt = findTarget(sim, b);
        b.rt = 0.15;
        tp = b.tgt ? targetPos(sim, b.tgt) : null;
      }
      if (tp) {
        const want = Math.atan2(tp[1] - b.y, tp[0] - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        let da = want - cur;
        while (da > Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        const turn = clamp(da, -6 * DT, 6 * DT);
        const v = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(cur + turn) * v;
        b.vy = Math.sin(cur + turn) * v;
      }
    }
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    if (b.life <= 0 || b.y < -30 || b.y > H + 30 || b.x < -30 || b.x > W + 30) {
      drop(pl, i);
      continue;
    }
    if (hitWithBolt(sim, b)) drop(pl, i);
  }
}

/** A bolt against rocks, creatures and the boss: true when it struck something. */
function hitWithBolt(sim, b) {
  for (let j = 0; j < sim.rocks.n; j++) {
    const r = sim.rocks.items[j];
    if (dist2(b.x, b.y, r.x, r.y) < r.r * r.r) {
      sim.events.push({ type: "spark", x: b.x, y: b.y, rock: true });
      return true;
    }
  }
  for (let j = 0; j < sim.enemies.n; j++) {
    const e = sim.enemies.items[j];
    if (!e.seen) continue;
    const rr = e.r + 4;
    if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
      hurtEnemy(sim, e, b.dmg);
      return true;
    }
  }
  const bo = sim.boss;
  if (bo) {
    const def = BOSSES[bo.key];
    for (let j = 0; j < def.parts.length; j++) {
      const p = def.parts[j];
      if (bo.broken[p.id]) continue;
      const [px, py] = bo.pos[j];
      const rr = p.r + 3;
      if (dist2(b.x, b.y, px, py) < rr * rr) {
        if (!bo.entering) hurtBoss(sim, p, b.dmg);
        if (bo.sparkT <= 0) {
          sim.events.push({ type: "spark", x: b.x, y: b.y, mult: p.mult });
          bo.sparkT = 0.05;
        }
        return true;
      }
    }
  }
  return false;
}

// ---- creatures

function spawnEnemy(sim, g, k, w) {
  const def = ENEMIES[g.e];
  const e = take(sim.enemies);
  if (!e) {
    if (w) w.lost++;
    return;
  }
  const heat = heatOf(sim, w ? w.i : sim.waveI);
  const D = DIFFS[sim.diff];
  const p = Object.assign({}, g.p);
  p.x0 = (g.p.x + (g.p.dx || 0) * k) * W;
  p.y0 = (g.p.y === undefined ? -0.05 : g.p.y) * H;
  for (const key of Object.keys(e)) delete e[key];
  Object.assign(e, {
    id: ++sim.nextId,
    type: g.e,
    r: def.r,
    wave: w ? w.id : 0,
    path: g.path,
    p,
    age: 0,
    hp: def.hp * D.hp * heat.hp,
    max: def.hp * D.hp * heat.hp,
    x: p.x0,
    y: p.y0,
    flash: 0,
    seen: false,
    fireT: def.fire ? def.fire.first : 0,
    rate: D.rate * heat.rate,
    st: { a: 0 },
    burstLeft: 0,
    burstT: 0,
    spinLeft: 0,
    spinT: 0,
  });
  if (w) w.alive++;
}

function removeEnemy(sim, i, killed) {
  const e = sim.enemies.items[i];
  const w = e.wave ? sim.waves.find((x) => x.id === e.wave) : null;
  if (w) {
    w.alive--;
    if (killed) w.killed++;
    else w.escaped++;
    if (killed && w.killed === w.total && w.reward) dropReward(sim, w.reward, e.x, e.y);
  }
  drop(sim.enemies, i);
}

function hurtEnemy(sim, e, dmg) {
  e.hp -= dmg;
  e.flash = 0.06;
  if (e.hp <= 0 && !e.dead) {
    e.dead = true;
    killEnemy(sim, e);
  }
}

function killEnemy(sim, e) {
  const def = ENEMIES[e.type];
  const D = DIFFS[sim.diff];
  sim.chain++;
  sim.chainT = 1.4;
  const mult = multOf(sim.chain);
  const pts = Math.round(def.score * mult * D.score);
  sim.score += pts;
  sim.ship.charge = Math.min(TIDE_FULL, sim.ship.charge + (def.score / 40) * sim.up.charge);
  dropShards(sim, e.x, e.y, def.shards, 4);
  sim.run.kills++;
  sim.run.bestChain = Math.max(sim.run.bestChain, sim.chain);
  sim.events.push({ type: "kill", x: e.x, y: e.y, key: e.type, pts, mult, r: def.r });
}

function updateEnemies(sim) {
  const pl = sim.enemies;
  for (let i = pl.n - 1; i >= 0; i--) {
    const e = pl.items[i];
    if (e.dead) {
      removeEnemy(sim, i, true);
      continue;
    }
    const def = ENEMIES[e.type];
    e.age += DT;
    const [x, y] = PATHS[e.path](e.age, e.p);
    e.x = x;
    e.y = y;
    if (e.flash > 0) e.flash -= DT;
    if (!e.seen && x >= 0 && x <= W && y >= 0 && y <= H) {
      e.seen = true;
      meet(sim, e.type);
    }
    if (e.age > 1 && !onField(x, y, e.r + 50)) {
      removeEnemy(sim, i, false);
      continue;
    }
    if (!e.seen) continue;
    const f = def.fire;
    if (f) {
      e.fireT -= DT * e.rate;
      if (e.fireT <= 0) {
        e.fireT += f.every;
        if (f.p === "spiral") {
          e.spinLeft = f.dur;
          e.spinT = 0;
        } else {
          emit(sim, x, y, f, e.st, e.rate);
          if (f.burst) {
            e.burstLeft = f.burst - 1;
            e.burstT = f.burstGap;
          }
        }
      }
      if (e.burstLeft > 0) {
        e.burstT -= DT;
        if (e.burstT <= 0) {
          e.burstT += f.burstGap;
          e.burstLeft--;
          emit(sim, x, y, f, e.st, e.rate);
        }
      }
      if (e.spinLeft > 0) {
        e.spinLeft -= DT;
        e.spinT -= DT;
        if (e.spinT <= 0) {
          e.spinT += f.rate;
          emit(sim, x, y, f, e.st, e.rate);
        }
      }
    }
    if (def.burst && e.age >= def.burst.at + (e.p.hold && e.path === "hover" ? 1.8 : 0)) {
      // A spore pod bursts where it is, into a ring of slow spores, and is spent.
      emit(sim, x, y, def.burst, e.st, 1);
      sim.events.push({ type: "pod", x, y });
      removeEnemy(sim, i, false);
    }
  }
}

function updateShots(sim) {
  const pl = sim.shots;
  for (let i = pl.n - 1; i >= 0; i--) {
    const s = pl.items[i];
    s.x += s.vx * DT;
    s.y += s.vy * DT;
    if (s.y > H + 20 || s.y < -30 || s.x < -20 || s.x > W + 20) drop(pl, i);
  }
}

/** Every enemy shot turns to light: points for each, and the places for the page's sparkle. */
function cancelShots(sim, why) {
  const pl = sim.shots;
  const at = [];
  for (let i = 0; i < pl.n; i++) {
    const s = pl.items[i];
    if (at.length < 240) at.push(Math.round(s.x), Math.round(s.y));
  }
  sim.score += pl.n * 10;
  sim.run.cancels += pl.n;
  if (pl.n) sim.events.push({ type: "cancel", at, why });
  pl.n = 0;
}

/** Clears the shots within r of the ship (after a hit, so the next moment is fair). */
function clearNear(sim, r) {
  const pl = sim.shots;
  const s = sim.ship;
  const at = [];
  for (let i = pl.n - 1; i >= 0; i--) {
    const o = pl.items[i];
    if (dist2(o.x, o.y, s.x, s.y) < r * r) {
      at.push(Math.round(o.x), Math.round(o.y));
      drop(pl, i);
    }
  }
  if (at.length) sim.events.push({ type: "cancel", at, why: "mercy" });
}

// ---- hazards

function spawnHazard(sim, h) {
  if (h.k === "rock") {
    const r = take(sim.rocks);
    if (!r) return;
    r.x = h.x * W;
    r.y = (h.y === undefined ? -0.06 : h.y) * H;
    r.vx = h.vx || 0;
    r.vy = h.v;
    r.r = h.r;
    r.a = rnd(sim) * TAU;
    r.va = (rnd(sim) - 0.5) * 0.8;
    meet(sim, "rock");
  } else if (h.k === "lane") addLane(sim, h.x * W, h.w, h.warn, h.live);
  else if (h.k === "current") {
    if (sim.currents.length >= BUDGET.currents) return;
    sim.currents.push({ y0: h.y0 * H, y1: h.y1 * H, fx: h.fx, t: 0, dur: h.dur });
    meet(sim, "current");
  }
}

function addLane(sim, x, w, warn, live) {
  let cover = 0;
  for (let i = 0; i < sim.lanes.n; i++) cover += sim.lanes.items[i].w;
  if (cover + w > LANE_MAX_COVER) return;
  const l = take(sim.lanes);
  if (!l) return;
  l.x = clamp(x, w / 2, W - w / 2);
  l.w = w;
  l.t = 0;
  l.warn = warn;
  l.live = live;
  meet(sim, "lane");
  sim.events.push({ type: "lane", x: l.x });
}

function updateHazards(sim) {
  const rocks = sim.rocks;
  for (let i = rocks.n - 1; i >= 0; i--) {
    const r = rocks.items[i];
    r.x += r.vx * DT;
    r.y += r.vy * DT;
    r.a += r.va * DT;
    if (r.y > H + r.r + 10 || r.x < -r.r - 20 || r.x > W + r.r + 20) drop(rocks, i);
  }
  const lanes = sim.lanes;
  for (let i = lanes.n - 1; i >= 0; i--) {
    const l = lanes.items[i];
    const was = l.t;
    l.t += DT;
    if (was < l.warn && l.t >= l.warn) sim.events.push({ type: "burn", x: l.x });
    if (l.t >= l.warn + l.live) drop(lanes, i);
  }
  for (let i = sim.currents.length - 1; i >= 0; i--) {
    const c = sim.currents[i];
    c.t += DT;
    if (c.t >= c.dur) sim.currents.splice(i, 1);
  }
}

// ---- pick-ups

function dropShards(sim, x, y, base, most) {
  const D = DIFFS[sim.diff];
  const value = Math.max(1, Math.round(base * D.shards * sim.up.shardMul));
  const pieces = Math.min(value, most);
  for (let k = 0; k < pieces; k++) {
    const p = take(sim.pickups);
    if (!p) {
      sim.shardsRun += Math.floor(value / pieces); // a full pool banks the shards at once
      continue;
    }
    p.kind = "shard";
    p.value = Math.floor(value / pieces) + (k < value % pieces ? 1 : 0);
    p.x = x;
    p.y = y;
    p.vx = (rnd(sim) - 0.5) * 120;
    p.vy = -30 - rnd(sim) * 60;
    p.age = 0;
    p.a = null;
    p.b = null;
  }
}

function dropReward(sim, kind, x, y) {
  const p = take(sim.pickups);
  if (!p) return;
  p.kind = kind;
  p.value = 0;
  p.x = clamp(x, 20, W - 20);
  p.y = clamp(y, 20, H * 0.6);
  p.vx = 0;
  p.vy = -40;
  p.age = 0;
  p.a = null;
  p.b = null;
  if (kind === "weapon") {
    // A capsule that offers two weapons in turn; it gives the one it shows when caught.
    const a = Math.floor(rnd(sim) * WEAPONS.length);
    const b = (a + 1 + Math.floor(rnd(sim) * (WEAPONS.length - 1))) % WEAPONS.length;
    p.a = WEAPONS[a];
    p.b = WEAPONS[b];
  }
  sim.events.push({ type: "reward", kind, x: p.x, y: p.y });
}

/** What a weapon capsule offers at its age. */
export const capsuleOffer = (p) => (Math.floor(p.age / 2.2) % 2 === 0 ? p.a : p.b);

/** The effect of catching a pick-up: the arithmetic the checks prove. */
export function applyPickup(sim, p) {
  const s = sim.ship;
  let kind = p.kind;
  let extra = 0;
  if (kind === "shard") {
    sim.shardsRun += p.value;
    s.charge = Math.min(TIDE_FULL, s.charge + 0.4 * sim.up.charge);
  } else if (kind === "weapon") {
    kind = capsuleOffer(p);
    if (kind === s.weapon) {
      if (s.level < MAX_LEVEL) s.level++;
      else extra = 1000;
    } else s.weapon = kind;
  } else if (kind === "ward") {
    if (s.ward) extra = 500;
    else s.ward = true;
  } else if (kind === "wisp") {
    if (s.wisps < MAX_WISPS) s.wisps++;
    else extra = 500;
  } else if (kind === "mend") {
    if (s.hull < s.maxHull) s.hull++;
    else extra = 500;
  } else if (kind === "charge") s.charge = Math.min(TIDE_FULL, s.charge + 50);
  sim.score += extra;
  if (p.kind !== "shard") sim.run.pickups++;
  meet(sim, p.kind === "weapon" ? kind : p.kind);
  sim.events.push({ type: "pickup", kind, x: p.x, y: p.y, value: p.value, extra, level: s.level });
}

function updatePickups(sim) {
  const pl = sim.pickups;
  const s = sim.ship;
  const R = sim.up.magnet;
  const all = sim.phase === "outro" || sim.phase === "clear";
  for (let i = pl.n - 1; i >= 0; i--) {
    const p = pl.items[i];
    p.age += DT;
    const d2 = dist2(p.x, p.y, s.x, s.y);
    if (d2 < 20 * 20) {
      applyPickup(sim, p);
      drop(pl, i);
      continue;
    }
    // Shards come to the ship by themselves after a moment (sooner with the lodestone), or at once within its reach.
    const homing = p.kind === "shard" && (d2 < R * R || p.age > sim.up.home);
    if (all || homing || (p.kind !== "shard" && d2 < 30 * 30)) {
      const d = Math.sqrt(d2);
      const v = all ? 620 : 520;
      p.vx += ((s.x - p.x) / d) * v * DT * 8;
      p.vy += ((s.y - p.y) / d) * v * DT * 8;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > v) {
        p.vx *= v / sp;
        p.vy *= v / sp;
      }
    } else {
      p.vx *= 1 - DT * 2;
      p.vy += (55 - p.vy) * DT * 2;
    }
    p.x = clamp(p.x + p.vx * DT, 8, W - 8);
    p.y += p.vy * DT;
    if (p.y > H + 20) drop(pl, i);
  }
}

// ---- harm to the ship

function hurtShip(sim, cause) {
  const s = sim.ship;
  if (s.inv > 0 || !active(sim)) return;
  if (sim.boss) sim.boss.noHit = false;
  sim.run.hits++;
  if (s.ward) {
    s.ward = false;
    s.inv = INVULN_WARD;
    clearNear(sim, 80);
    sim.events.push({ type: "hit", ward: true, cause, x: s.x, y: s.y, frame: sim.frame });
    return;
  }
  s.hull--;
  s.level = Math.max(1, s.level - 1);
  sim.chain = 0;
  s.inv = INVULN_HIT;
  clearNear(sim, 100);
  sim.events.push({ type: "hit", ward: false, cause, x: s.x, y: s.y, frame: sim.frame, hull: s.hull });
  if (s.hull <= 0) {
    sim.phase = "over";
    sim.pt = 0;
    sim.events.push({ type: "over", x: s.x, y: s.y });
  }
}

function collideShip(sim) {
  const s = sim.ship;
  if (s.inv > 0 || !active(sim)) return;
  const shots = sim.shots;
  for (let i = shots.n - 1; i >= 0; i--) {
    const o = shots.items[i];
    const rr = o.r + SHIP_R;
    if (dist2(o.x, o.y, s.x, s.y) < rr * rr) {
      drop(shots, i);
      hurtShip(sim, "shot");
      return;
    }
  }
  for (let i = 0; i < sim.enemies.n; i++) {
    const e = sim.enemies.items[i];
    const rr = e.r * 0.8 + SHIP_R;
    if (e.seen && dist2(e.x, e.y, s.x, s.y) < rr * rr) {
      hurtEnemy(sim, e, 6);
      hurtShip(sim, "body");
      return;
    }
  }
  for (let i = 0; i < sim.rocks.n; i++) {
    const r = sim.rocks.items[i];
    const rr = r.r * 0.85 + SHIP_R;
    if (dist2(r.x, r.y, s.x, s.y) < rr * rr) {
      hurtShip(sim, "rock");
      return;
    }
  }
  for (let i = 0; i < sim.lanes.n; i++) {
    const l = sim.lanes.items[i];
    if (l.t >= l.warn && Math.abs(s.x - l.x) < l.w / 2 + SHIP_R) {
      hurtShip(sim, "lane");
      return;
    }
  }
  const b = sim.boss;
  if (b) {
    const def = BOSSES[b.key];
    for (let j = 0; j < def.parts.length; j++) {
      const p = def.parts[j];
      if (b.broken[p.id]) continue;
      const rr = p.r * 0.8 + SHIP_R;
      if (dist2(b.pos[j][0], b.pos[j][1], s.x, s.y) < rr * rr) {
        hurtShip(sim, "boss");
        return;
      }
    }
  }
}

// ---- the tide: the charged special

/** Sets off the tide when it is charged: every enemy shot turns to light and everything on the field takes harm. */
export function tide(sim) {
  const s = sim.ship;
  if (s.charge < TIDE_FULL || !active(sim) || sim.phase === "outro") return false;
  s.charge = 0;
  s.inv = Math.max(s.inv, INVULN_TIDE);
  sim.run.specials++;
  sim.events.push({ type: "tide", x: s.x, y: s.y });
  cancelShots(sim, "tide");
  sim.lanes.n = 0;
  for (let i = 0; i < sim.enemies.n; i++) {
    const e = sim.enemies.items[i];
    if (e.seen) hurtEnemy(sim, e, 25);
  }
  const b = sim.boss;
  if (b && !b.entering) {
    const def = BOSSES[b.key];
    const core = def.parts.find((p) => !b.broken[p.id] && p.mult >= 1) || def.parts[0];
    hurtBoss(sim, core, (b.max * 0.04) / core.mult);
  }
  return true;
}

// ---- the boss

function startBoss(sim) {
  const { key, hpMul } = bossOf(sim);
  const def = BOSSES[key];
  const D = DIFFS[sim.diff];
  const hp = Math.round(def.hp * D.hp * hpMul);
  sim.boss = {
    key,
    hp,
    max: hp,
    ph: 0,
    pt: 0,
    t: 0,
    x: W / 2,
    y: -150,
    entering: true,
    from: [W / 2, -150],
    blend: 1,
    broken: {},
    pat: def.phases[0].patterns.map((p) => ({ t: p.first, a: 0, left: 0, bt: 0 })),
    hist: [],
    pos: def.parts.map((p) => [W / 2 + p.x, -150 + p.y]),
    flash: 0,
    sparkT: 0,
    noHit: true,
  };
  meet(sim, key);
  sim.events.push({ type: "bossIn", key });
}

function partPos(sim, b, def) {
  def.parts.forEach((p, i) => {
    if (p.lag) {
      const back = Math.round(p.lag / DT);
      const k = Math.max(0, b.hist.length / 2 - 1 - back);
      b.pos[i][0] = b.hist[k * 2];
      b.pos[i][1] = b.hist[k * 2 + 1];
    } else {
      b.pos[i][0] = b.x + p.x;
      b.pos[i][1] = b.y + p.y;
    }
  });
}

function updateBoss(sim) {
  const b = sim.boss;
  const def = BOSSES[b.key];
  b.t += DT;
  if (b.flash > 0) b.flash -= DT;
  if (b.sparkT > 0) b.sparkT -= DT;
  if (b.entering) {
    const u = Math.min(1, b.t / BOSS_ENTER);
    const e = 1 - (1 - u) * (1 - u) * (1 - u);
    b.x = W / 2;
    b.y = -150 + (def.y + 150) * e;
    if (u >= 1) {
      b.entering = false;
      b.pt = 0;
      sim.events.push({ type: "bossReady", key: b.key });
    }
  } else {
    b.pt += DT;
    const ph = def.phases[b.ph];
    const [mx, my] = bossMove(ph.move, b.pt, def.y);
    if (b.blend < 1) {
      b.blend = Math.min(1, b.blend + DT / 0.9);
      const k = b.blend * b.blend * (3 - 2 * b.blend);
      b.x = b.from[0] + (mx - b.from[0]) * k;
      b.y = b.from[1] + (my - b.from[1]) * k;
    } else {
      b.x = mx;
      b.y = my;
    }
  }
  b.hist.push(b.x, b.y);
  if (b.hist.length > HIST * 2) b.hist.splice(0, 2);
  partPos(sim, b, def);
  if (b.entering) return;
  const ph = def.phases[b.ph];
  const D = DIFFS[sim.diff];
  ph.patterns.forEach((f, i) => {
    const st = b.pat[i];
    const pi = f.from ? def.parts.findIndex((p) => p.id === f.from) : -1;
    if (pi >= 0 && b.broken[f.from]) return;
    const [ox, oy] = pi >= 0 ? b.pos[pi] : [b.x, b.y];
    st.t -= DT * D.rate;
    if (st.t <= 0) {
      st.t += f.every;
      bossVolley(sim, f, st, ox, oy);
      if (f.burst) {
        st.left = f.burst - 1;
        st.bt = f.burstGap;
      }
    }
    if (st.left > 0) {
      st.bt -= DT;
      if (st.bt <= 0) {
        st.bt += f.burstGap;
        st.left--;
        emit(sim, ox, oy, f, st, 1);
      }
    }
  });
}

function bossVolley(sim, f, st, ox, oy) {
  if (f.p === "wall") {
    if (!canFire(sim, W / 2, oy)) return;
    const D = DIFFS[sim.diff];
    const v = Math.min(MAX_SHOT_SPEED, f.v * D.shot);
    const want = clamp(sim.ship.x + (rnd(sim) - 0.5) * 140, f.hole / 2 + 12, W - f.hole / 2 - 12);
    const hx = clamp(want, sim.wallX - WALL_MAX_SHIFT, sim.wallX + WALL_MAX_SHIFT);
    sim.wallX = hx;
    const r = SHOT_R[f.look] || 5;
    for (let x = f.step / 2; x < W; x += f.step) {
      if (Math.abs(x - hx) < f.hole / 2 + r) continue;
      if (canFire(sim, x, oy)) addShot(sim, x, oy, Math.PI / 2, v, f.look);
    }
    sim.events.push({ type: "volley", x: ox, y: oy, look: f.look, wall: hx });
  } else if (f.p === "lane") {
    addLane(sim, f.aim === "ship" ? sim.ship.x : W / 2, f.w, f.warn, f.live);
  } else if (f.p === "spawn") {
    const dir = rnd(sim) < 0.5 ? 1 : -1;
    const g = {
      e: f.e,
      n: 1,
      gap: 0,
      path: "swoop",
      p: { x: dir > 0 ? 0.15 : 0.85, y: -0.05, v: 190, depth: 200, R: 80, turn: Math.PI * 0.9, dir },
    };
    for (let k = 0; k < f.n; k++) {
      // Spawned one after another, a quarter second apart, by giving each a later start on the same path.
      spawnEnemy(sim, g, 0, null);
      const e = sim.enemies.n ? sim.enemies.items[sim.enemies.n - 1] : null;
      if (e && e.type === f.e && e.age === 0) e.age = -0.26 * k;
    }
  } else emit(sim, ox, oy, f, st, 1);
}

function hurtBoss(sim, part, dmg) {
  const b = sim.boss;
  if (!b || b.entering || b.hp <= 0) return;
  b.hp -= dmg * part.mult;
  b.flash = 0.05;
  sim.ship.charge = Math.min(TIDE_FULL, sim.ship.charge + dmg * 0.03 * sim.up.charge);
  const def = BOSSES[b.key];
  while (b.hp > 0 && b.ph < def.phases.length - 1 && b.hp <= b.max * def.phases[b.ph].until) {
    b.ph++;
    b.pt = 0;
    b.from = [b.x, b.y];
    b.blend = 0;
    b.pat = def.phases[b.ph].patterns.map((p) => ({ t: p.first, a: 0, left: 0, bt: 0 }));
    const parts = [];
    def.parts.forEach((p, i) => {
      if (p.breakAt === b.ph) {
        b.broken[p.id] = true;
        parts.push({ id: p.id, x: b.pos[i][0], y: b.pos[i][1], r: p.r, look: p.look });
      }
    });
    sim.score += Math.round(2000 * DIFFS[sim.diff].score);
    sim.ship.charge = Math.min(TIDE_FULL, sim.ship.charge + 10 * sim.up.charge);
    sim.events.push({ type: "bossPhase", key: b.key, ph: b.ph, parts });
    cancelShots(sim, "phase");
    sim.lanes.n = 0;
  }
  if (b.hp <= 0) bossDown(sim);
}

function bossDown(sim) {
  const b = sim.boss;
  const def = BOSSES[b.key];
  const D = DIFFS[sim.diff];
  const parts = [];
  def.parts.forEach((p, i) => {
    if (!b.broken[p.id]) parts.push({ id: p.id, x: b.pos[i][0], y: b.pos[i][1], r: p.r, look: p.look, mult: p.mult });
  });
  const bonus = b.noHit ? Math.round(10000 * D.score) : 0;
  sim.score += Math.round(def.score * D.score) + bonus;
  sim.run.bosses++;
  sim.events.push({ type: "bossDown", key: b.key, x: b.x, y: b.y, parts, noHit: b.noHit, bonus, ph: b.ph });
  cancelShots(sim, "boss");
  sim.lanes.n = 0;
  // The creatures still about flee.
  for (let i = sim.enemies.n - 1; i >= 0; i--) removeEnemy(sim, i, false);
  const value = Math.round(def.shards * D.shards * sim.up.shardMul);
  const pieces = Math.min(16, value);
  for (let k = 0; k < pieces; k++) {
    const p = take(sim.pickups);
    const v = Math.floor(value / pieces) + (k < value % pieces ? 1 : 0);
    if (!p) {
      sim.shardsRun += v;
      continue;
    }
    const a = (TAU * k) / pieces;
    p.kind = "shard";
    p.value = v;
    p.x = clamp(b.x + Math.cos(a) * 30, 10, W - 10);
    p.y = b.y + Math.sin(a) * 30;
    p.vx = Math.cos(a) * 160;
    p.vy = Math.sin(a) * 160 - 40;
    p.age = 0;
    p.a = null;
    p.b = null;
  }
  sim.boss = null;
  sim.phase = "outro";
  sim.pt = 0;
  sim.ship.inv = Math.max(sim.ship.inv, 1);
}

// ---- waves

function startWave(sim) {
  const def = waveAt(sim, sim.waveI);
  const w = {
    id: ++sim.nextId,
    i: sim.waveI,
    t: 0,
    spawned: def.groups.map(() => 0),
    total: def.groups.reduce((s, g) => s + g.n, 0),
    alive: 0,
    killed: 0,
    escaped: 0,
    lost: 0,
    hz: def.haz.map(() => 0),
    reward: def.reward,
    ended: false,
  };
  sim.waves.push(w);
  sim.waveClock = def.next;
  sim.waveI++;
  sim.events.push({ type: "wave", i: w.i });
}

function updateWaves(sim) {
  sim.waveClock -= DT;
  if (sim.waveClock <= 0 && sim.waveI < waveCount(sim) && sim.waves.length < 3) startWave(sim);
  for (const w of sim.waves) {
    w.t += DT;
    const def = waveAt(sim, w.i);
    let all = true;
    def.groups.forEach((g, gi) => {
      while (w.spawned[gi] < g.n && w.t >= g.at + w.spawned[gi] * g.gap) {
        spawnEnemy(sim, g, w.spawned[gi], w);
        w.spawned[gi]++;
      }
      if (w.spawned[gi] < g.n) all = false;
    });
    def.haz.forEach((h, hi) => {
      if (!w.hz[hi] && w.t >= h.at) {
        w.hz[hi] = 1;
        spawnHazard(sim, h);
      }
      if (!w.hz[hi]) all = false;
    });
    if (all && w.alive <= 0 && !w.ended) {
      w.ended = true;
      sim.waveClock = Math.min(sim.waveClock, 0.9);
    }
  }
  for (let i = sim.waves.length - 1; i >= 0; i--) if (sim.waves[i].ended) sim.waves.splice(i, 1);
  if (sim.waveI >= waveCount(sim) && !sim.waves.length && sim.enemies.n === 0) {
    sim.phase = "warn";
    sim.pt = 0;
    sim.events.push({ type: "bossWarn", key: bossOf(sim).key });
  }
}

// ---- the step

/**
 * One step of 1/60 s. input: { active, x, y } (the point the ship flies toward, in field units, while a finger is
 * down), tide (true on the step the special is asked for) and cap (a lower top speed, for the checks).
 */
export function step(sim, input) {
  if (sim.phase === "clear" || sim.phase === "over" || sim.phase === "done") return;
  sim.frame++;
  sim.t += DT;
  sim.pt += DT;
  sim.run.time += DT;
  updateShip(sim, input);
  if (input && input.tide) tide(sim);
  if (sim.phase === "intro" && sim.pt >= INTRO_TIME) {
    sim.phase = "waves";
    sim.pt = 0;
    sim.waveClock = 0;
  }
  if (sim.phase === "waves") updateWaves(sim);
  else if (sim.phase === "warn" && sim.pt >= WARN_TIME) {
    sim.phase = "boss";
    sim.pt = 0;
    startBoss(sim);
  }
  if (sim.phase === "boss" && sim.boss) updateBoss(sim);
  if (sim.phase !== "intro") fireWeapon(sim);
  updateBolts(sim);
  updateEnemies(sim);
  updateShots(sim);
  updateHazards(sim);
  updatePickups(sim);
  collideShip(sim);
  if (sim.chainT > 0) {
    sim.chainT -= DT;
    if (sim.chainT <= 0) sim.chain = 0;
  }
  if (sim.phase === "outro" && sim.pt >= OUTRO_TIME) endOutro(sim);
}

function endOutro(sim) {
  // Shards still in flight are banked.
  const pl = sim.pickups;
  for (let i = pl.n - 1; i >= 0; i--) {
    if (pl.items[i].kind === "shard") sim.shardsRun += pl.items[i].value;
    drop(pl, i);
  }
  if (sim.up.wardAfterBoss) sim.ship.ward = true;
  if (sim.mode === "endless") {
    sim.phase = "waves";
    sim.pt = 0;
    sim.waveLimit += 8;
    sim.waveClock = 0.5;
    return;
  }
  const bonus = Math.round(sim.ship.hull * 1000 * DIFFS[sim.diff].score);
  sim.score += bonus;
  sim.run.sectors++;
  if (sim.mode === "daily" || sim.sector >= SECTORS.length - 1) {
    sim.phase = "done";
    sim.events.push({ type: "done", bonus });
  } else {
    sim.phase = "clear";
    sim.ship.hull = Math.min(sim.ship.maxHull, sim.ship.hull + DIFFS[sim.diff].mend);
    sim.events.push({ type: "clear", sector: sim.sector, bonus });
  }
}

/** After a cleared sector, the next one begins: the ship keeps its hull, weapon and wisps. */
export function nextSector(sim) {
  if (sim.phase !== "clear") return false;
  sim.sector++;
  sim.look = SECTOR_KEYS[sim.sector];
  sim.phase = "intro";
  sim.pt = 0;
  sim.waveI = 0;
  sim.waves = [];
  sim.waveClock = 0;
  for (const k of POOLS) sim[k].n = 0;
  sim.currents = [];
  sim.ship.inv = 0;
  sim.events.push({ type: "sector", sector: sim.sector });
  return true;
}

// ---- what the bot and the checks see ahead

/**
 * The harmful circles `tau` seconds ahead, as if nothing new were fired: flat [x, y, r, …] in out, and the lanes
 * burning then as [x, w, …] in lanes. Creatures follow their paths, shots fly straight, the boss its movement.
 */
export function threatsAt(sim, tau, out, lanes) {
  out.length = 0;
  lanes.length = 0;
  const sh = sim.shots;
  for (let i = 0; i < sh.n; i++) {
    const o = sh.items[i];
    out.push(o.x + o.vx * tau, o.y + o.vy * tau, o.r);
  }
  const en = sim.enemies;
  for (let i = 0; i < en.n; i++) {
    const e = en.items[i];
    const [x, y] = PATHS[e.path](e.age + tau, e.p);
    out.push(x, y, e.r * 0.8);
  }
  const ro = sim.rocks;
  for (let i = 0; i < ro.n; i++) {
    const r = ro.items[i];
    out.push(r.x + r.vx * tau, r.y + r.vy * tau, r.r * 0.85);
  }
  const b = sim.boss;
  if (b) {
    const def = BOSSES[b.key];
    let cx = b.x;
    let cy = b.y;
    if (b.entering) {
      const u = Math.min(1, (b.t + tau) / BOSS_ENTER);
      cy = -150 + (def.y + 150) * (1 - (1 - u) ** 3);
    } else if (b.blend >= 1) [cx, cy] = bossMove(def.phases[b.ph].move, b.pt + tau, def.y);
    def.parts.forEach((p, i) => {
      if (b.broken[p.id]) return;
      if (p.lag) out.push(b.pos[i][0] + (cx - b.x), b.pos[i][1] + (cy - b.y), p.r * 0.8);
      else out.push(cx + p.x, cy + p.y, p.r * 0.8);
    });
  }
  const la = sim.lanes;
  for (let i = 0; i < la.n; i++) {
    const l = la.items[i];
    if (l.t + tau >= l.warn - 0.05 && l.t + tau < l.warn + l.live) lanes.push(l.x, l.w);
  }
}

/** Pool sizes now and their budgets: the checks prove n never passes cap and the arrays never grow. */
export function poolSizes(sim) {
  const out = {};
  for (const k of POOLS) out[k] = { n: sim[k].n, cap: sim[k].cap, len: sim[k].items.length };
  out.currents = { n: sim.currents.length, cap: BUDGET.currents, len: BUDGET.currents };
  return out;
}

export { POOLS };
