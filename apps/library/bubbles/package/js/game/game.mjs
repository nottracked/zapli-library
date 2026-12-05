// One game in play: a level, the daily level or an endless run. It holds the field, the two bubbles waiting to be
// shot, the shot in the air, the score and the counters, and reports what happens as events the page turns into
// pictures, sounds and vibration. It draws nothing and plays nothing, so the checks and the bot in dev/ can run it.
//
//   levels and the daily level: a fixed number of shots; clear every bubble to win. Every `ceilEvery` shots that pop
//     nothing bring the ceiling down a row. A bubble past the line, or no shots left, ends the try.
//   endless: no shot limit; a new row comes in at the top every few shots, sooner as the waves go by. A bubble past
//     the line ends the run.
// Popping and dropping bubbles fills a charge; a full charge turns the next bubble into a prism or a ripple.

import * as H from "./hex.mjs";
import * as Rl from "./rules.mjs";
import { endlessRow } from "./generate.mjs";

export const SPEED = 1500; // a shot's speed in arena units a second
export const CHARGE_FULL = 40;
export const ENDLESS_START_ROWS = 6;
export const ROWS_PER_WAVE = 8;

/** Repeatable randomness kept in the game itself (mulberry32), so a saved game goes on exactly as it would have. */
function rand(g) {
  g.rng = (g.rng + 0x6d2b79f5) >>> 0;
  let t = g.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function emit(g, type, data) {
  g.events.push(Object.assign({ type }, data));
}

export function drainEvents(g) {
  const out = g.events;
  g.events = [];
  return out;
}

/** A colour for the next bubble: one still in the field (any of the game's colours once the field is empty). */
function drawShot(g) {
  const present = Rl.presentColours(g).filter((c) => g.palette.includes(c));
  const pool = present.length ? present : g.palette;
  return pool[Math.floor(rand(g) * pool.length)];
}

export function endlessPalette(wave) {
  return wave >= 5 ? [0, 1, 2, 3, 4, 5] : wave >= 3 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3];
}

export function pushEvery(wave) {
  return Math.max(3, 9 - wave);
}

/**
 * opts: { mode: "level" | "daily" | "endless", def (a level's or day's field, generate.mjs), seed (endless: the run's
 * seed), score (a score carried in) }.
 */
export function createGame(opts) {
  const mode = opts.mode || "level";
  const def = mode === "endless" ? null : opts.def;
  const g = {
    mode,
    rows: def ? def.rows.map((row) => row.slice()) : [],
    shift: def ? def.shift || 0 : 0,
    top: 0,
    drops: 0,
    misses: 0,
    shots: 0,
    budget: def ? def.budget : 0,
    ceilEvery: def ? def.ceilEvery : 0,
    chargeOn: def ? def.charge !== false : true,
    charge: 0,
    awards: 0,
    palette: def ? def.palette.slice() : endlessPalette(1),
    stars: def ? def.stars.slice() : [0, 0],
    queue: [],
    rng: (opts.seed !== undefined ? opts.seed : def ? def.seed : 1) >>> 0,
    score: opts.score || 0,
    streak: 0,
    phase: "play",
    reason: "",
    starsWon: 0,
    bonus: 0,
    popped: 0,
    fell: 0,
    bestDrop: 0,
    bestRun: 0,
    flight: null,
    events: [],
    endless: null,
  };
  if (mode === "endless") {
    g.endless = { wave: 1, rows: 0, every: pushEvery(1), left: pushEvery(1) };
    for (let i = 0; i < ENDLESS_START_ROWS; i++) pushRow(g, false);
    g.endless.rows = 0;
  }
  g.queue = [drawShot(g), drawShot(g)];
  return g;
}

export function shotsLeft(g) {
  return g.mode === "endless" ? Infinity : Math.max(0, g.budget - g.shots);
}

/** The path a shot fired now at `angle` would take, and where it would settle. */
export function aimPath(g, angle) {
  return H.trace(g, angle);
}

/** Swaps the bubble ready to shoot and the next one. */
export function swap(g) {
  if (g.phase !== "play" || g.queue[0] === g.queue[1]) return false;
  g.queue = [g.queue[1], g.queue[0]];
  emit(g, "swap", {});
  return true;
}

/** Fires the ready bubble at `angle`; it flies until `update` brings it to its place. */
export function fire(g, angle) {
  if (g.phase !== "play" || shotsLeft(g) <= 0) return false;
  const path = H.trace(g, angle);
  const kind = g.queue[0];
  g.queue = [g.queue[1], drawShot(g)];
  g.shots += 1;
  g.flight = { path, kind, d: 0, len: H.pathLength(path.points), bounced: 0 };
  g.phase = "flight";
  emit(g, "shoot", { kind });
  return true;
}

/** Fires and lands at once (the bot and the checks). */
export function fireNow(g, angle) {
  if (!fire(g, angle)) return false;
  land(g);
  return true;
}

/** Moves the shot in the air on by `dt` seconds. */
export function update(g, dt) {
  const f = g.flight;
  if (!f) return;
  f.d += SPEED * dt;
  // A sound for each wall it bounces off.
  let along = 0;
  let n = 0;
  const pts = f.path.points;
  for (let i = 1; i < pts.length; i++) {
    along += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (pts[i].bounce) {
      n++;
      if (n > f.bounced && along <= f.d) {
        f.bounced = n;
        emit(g, "bounce", { x: pts[i].x, y: pts[i].y });
      }
    }
  }
  if (f.d >= f.len) land(g);
}

/** Where the shot in the air is now, or null. */
export function flightPos(g) {
  const f = g.flight;
  return f ? H.pointAt(f.path.points, f.d) : null;
}

function pos(g, e) {
  return Object.assign({}, e, { x: H.cellX(g.shift, e.r, e.c), y: H.cellY(g.top, e.r) });
}

/** Points for a shot: 10 a popped bubble, more for each dropped one the bigger the drop, times the run. */
export function pointsFor(popped, fell, streak) {
  const base = popped * 10 + fell * (20 + 5 * Math.min(fell, 20));
  const mult = Math.min(3, 1 + 0.25 * Math.max(0, streak - 1));
  return Math.round(base * mult);
}

/** Puts the shot in the air in its place, then applies the rules. */
export function land(g) {
  const f = g.flight;
  if (!f) return;
  g.flight = null;
  g.phase = "play";
  const [r, c] = f.path.cell;
  const x = H.cellX(g.shift, r, c);
  const y = H.cellY(g.top, r);
  const res = Rl.settle(g, r, c, f.kind, f.path.hit);
  const n = res.popped.length;
  const m = res.fell.length;
  emit(g, "land", { r, c, x, y, kind: f.kind, colour: res.colour, popped: n, fell: m });
  if (n) {
    g.streak += 1;
    g.bestRun = Math.max(g.bestRun, g.streak);
    emit(g, "pop", {
      x,
      y,
      ripple: f.kind === Rl.RIPPLE,
      cells: res.popped.map((e) => pos(g, e)),
      bursts: res.bursts.map((e) => pos(g, e)),
      streak: g.streak,
    });
  } else {
    g.streak = 0;
    g.misses += 1;
    emit(g, "miss", { x, y });
  }
  if (m) emit(g, "fall", { cells: res.fell.map((e) => pos(g, e)) });
  if (n || m) {
    const pts = pointsFor(n, m, g.streak);
    g.score += pts;
    emit(g, "score", { x, y, points: pts, fell: m, popped: n });
  }
  g.popped += n;
  g.fell += m;
  g.bestDrop = Math.max(g.bestDrop, m);

  // The charge: popped and dropped bubbles fill it; full, the next bubble becomes a prism or a ripple.
  if (g.chargeOn) {
    g.charge += n + Math.floor(m / 2);
    if (g.charge >= CHARGE_FULL && Rl.isColour(g.queue[1])) {
      const kind = g.awards % 2 === 0 ? Rl.PRISM : Rl.RIPPLE;
      g.queue[1] = kind;
      g.awards += 1;
      g.charge -= CHARGE_FULL;
      emit(g, "award", { kind });
    }
    g.charge = Math.min(g.charge, CHARGE_FULL);
  }

  const empty = Rl.lowestRow(g) < 0;
  if (empty && g.mode !== "endless") {
    g.phase = "clear";
    g.bonus = 500 + 60 * shotsLeft(g);
    g.score += g.bonus;
    const left = shotsLeft(g);
    g.starsWon = left >= g.stars[1] ? 3 : left >= g.stars[0] ? 2 : 1;
    emit(g, "clear", { stars: g.starsWon, bonus: g.bonus });
    return;
  }
  if (empty) {
    // Endless: a cleared field earns a bonus and four new rows at once.
    const bonus = 1000 * g.endless.wave;
    g.score += bonus;
    emit(g, "refill", { bonus });
    for (let i = 0; i < 4; i++) pushRow(g, true);
  }
  if (g.mode !== "endless" && !n && g.ceilEvery && g.misses >= g.ceilEvery) {
    g.misses = 0;
    g.drops += 1;
    g.top += H.ROW_H;
    emit(g, "ceiling", { drops: g.drops });
  }
  if (g.mode === "endless" && !empty) {
    g.endless.left -= 1;
    if (g.endless.left <= 0) {
      pushRow(g, true);
      g.endless.left = g.endless.every;
    }
  }
  // The waiting bubbles keep to colours still in the field.
  const present = Rl.presentColours(g);
  for (let i = 0; i < 2; i++) {
    if (Rl.isColour(g.queue[i]) && present.length && !present.includes(g.queue[i])) g.queue[i] = drawShot(g);
  }
  if (overLine(g)) {
    g.phase = "over";
    g.reason = "line";
    emit(g, "over", { reason: "line" });
  } else if (g.mode !== "endless" && shotsLeft(g) <= 0) {
    g.phase = "over";
    g.reason = "shots";
    emit(g, "over", { reason: "shots" });
  }
}

/** Whether a bubble's lower edge has passed the line. */
export function overLine(g) {
  const low = Rl.lowestRow(g);
  return low >= 0 && H.cellY(g.top, low) + H.R > H.LINE_Y;
}

/** How many rows are left between the lowest bubble and the line. */
export function rowsToLine(g) {
  const low = Rl.lowestRow(g);
  if (low < 0) return Infinity;
  return Math.floor((H.LINE_Y - (H.cellY(g.top, low) + H.R)) / H.ROW_H);
}

/** Endless: a new row at the top; every ROWS_PER_WAVE rows a new wave, with rows coming sooner and more colours. */
function pushRow(g, withEvents) {
  const e = g.endless;
  const shift = g.shift ^ 1;
  const row = endlessRow(() => rand(g), g.palette, H.isNarrow(shift, 0), g.rows[0] || null, e.wave);
  g.rows.unshift(row);
  g.shift = shift;
  e.rows += 1;
  if (!withEvents) return;
  emit(g, "push", { rows: e.rows });
  if (e.rows % ROWS_PER_WAVE === 0) {
    e.wave += 1;
    e.every = pushEvery(e.wave);
    g.palette = endlessPalette(e.wave);
    emit(g, "wave", { wave: e.wave });
  }
}

/** The game as plain JSON, to resume later. A shot still in the air lands first. */
export function snapshot(g) {
  if (g.flight) land(g);
  return {
    v: 1,
    rows: g.rows.map((row) => row.slice()),
    shift: g.shift,
    top: g.top,
    drops: g.drops,
    misses: g.misses,
    shots: g.shots,
    charge: g.charge,
    awards: g.awards,
    palette: g.palette.slice(),
    queue: g.queue.slice(),
    rng: g.rng,
    score: g.score,
    streak: g.streak,
    popped: g.popped,
    fell: g.fell,
    bestDrop: g.bestDrop,
    bestRun: g.bestRun,
    endless: g.endless ? Object.assign({}, g.endless) : null,
  };
}

const int = (v) => Number.isInteger(v) && v >= 0;

/** A game from a snapshot, or null when the snapshot is damaged (the page then starts afresh). */
export function restoreGame(opts, snap) {
  if (!snap || typeof snap !== "object" || snap.v !== 1) return null;
  const rowsOk =
    Array.isArray(snap.rows) &&
    snap.rows.length <= H.MAX_ROWS &&
    snap.rows.every(
      (row) => Array.isArray(row) && row.length === H.COLS && row.every((k) => k === null || Rl.isFieldKind(k)),
    );
  if (!rowsOk || (snap.shift !== 0 && snap.shift !== 1)) return null;
  if (!Array.isArray(snap.queue) || snap.queue.length !== 2 || !snap.queue.every(Rl.isShotKind)) return null;
  if (!Array.isArray(snap.palette) || !snap.palette.length || !snap.palette.every(Rl.isColour)) return null;
  for (const k of ["drops", "misses", "shots", "charge", "awards", "rng", "score", "streak", "popped", "fell"]) {
    if (!int(snap[k])) return null;
  }
  if (!Number.isFinite(snap.top) || snap.top < 0) return null;
  const g = createGame(opts);
  if (g.mode === "endless") {
    const e = snap.endless;
    if (!e || !int(e.wave) || !int(e.rows) || !int(e.every) || !Number.isInteger(e.left)) return null;
    g.endless = { wave: Math.max(1, e.wave), rows: e.rows, every: e.every, left: e.left };
  }
  Object.assign(g, {
    rows: snap.rows.map((row) => row.slice()),
    shift: snap.shift,
    top: snap.top,
    drops: snap.drops,
    misses: snap.misses,
    shots: snap.shots,
    charge: Math.min(CHARGE_FULL, snap.charge),
    awards: snap.awards,
    palette: snap.palette.slice(),
    queue: snap.queue.slice(),
    rng: snap.rng >>> 0,
    score: snap.score,
    streak: snap.streak,
    popped: snap.popped,
    fell: snap.fell,
    bestDrop: int(snap.bestDrop) ? snap.bestDrop : 0,
    bestRun: int(snap.bestRun) ? snap.bestRun : 0,
    phase: "play",
    events: [],
  });
  return g;
}
