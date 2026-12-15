// What a player keeps between games: settings, records per mode, lifetime statistics, the daily challenge's days,
// missions with the rank they build, achievements, and the skins, trails and board themes earned by play. Every value
// read from storage goes through a norm… function, so damaged or older values never break the page. recordGame()
// takes a finished game's summary and returns what it earned, for the result card.

import { isDay, streaks } from "../core/dates.mjs";
import { LEVEL_COUNT, PER_CHAPTER, CHAPTERS, levelId } from "./levels.mjs";
import { PUZZLES } from "./data.mjs";

const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const int = (x, min = 0) => (Number.isFinite(x) ? Math.max(min, Math.floor(x)) : min);

// ---- settings

export const CONTROLS = ["swipe", "pad", "relative"];
export const DEFAULT_SETTINGS = {
  sound: true,
  vibration: true,
  controls: "swipe",
  grace: true,
  effects: "auto",
  theme: "device",
  ui: "auto",
  skin: "meadow",
  trail: "none",
  board: "garden",
};

export function normSettings(s) {
  const x = obj(s);
  const out = { ...DEFAULT_SETTINGS };
  for (const k of ["sound", "vibration", "grace"]) if (typeof x[k] === "boolean") out[k] = x[k];
  if (CONTROLS.includes(x.controls)) out.controls = x.controls;
  if (["auto", "full", "calm"].includes(x.effects)) out.effects = x.effects;
  if (["device", "light", "dark"].includes(x.theme)) out.theme = x.theme;
  if (["auto", "en", "sk", "cs"].includes(x.ui)) out.ui = x.ui;
  if (SKINS.some((c) => c.key === x.skin)) out.skin = x.skin;
  if (TRAILS.some((c) => c.key === x.trail)) out.trail = x.trail;
  if (BOARDS.some((c) => c.key === x.board)) out.board = x.board;
  if (x.classic) out.classic = x.classic;
  return out;
}

// ---- cosmetics: each is open from the start, at a rank, or by an achievement

export const SKINS = [
  { key: "meadow" },
  { key: "moss", rank: 2 },
  { key: "coral", ach: "hundred" },
  { key: "saffron", rank: 4 },
  { key: "ink", ach: "puzzle10" },
  { key: "ember", ach: "long60" },
  { key: "tide", ach: "cut25" },
  { key: "sunset", ach: "rush1000" },
  { key: "opal", ach: "daily7" },
  { key: "aurora", ach: "journeyAll" },
];
export const TRAILS = [
  { key: "none" },
  { key: "dust", rank: 3 },
  { key: "petals", ach: "long30" },
  { key: "sparks", ach: "puzzleMin" },
  { key: "embers", ach: "cut1" },
  { key: "ribbons", ach: "combo8" },
];
export const BOARDS = [
  { key: "garden" },
  { key: "pond", rank: 5 },
  { key: "dunes", ach: "chapter2" },
  { key: "frost", ach: "stars100" },
  { key: "dusk", ach: "allPuzzles" },
  { key: "canyon", ach: "arenaTop" },
];
export const COSMETICS = { skin: SKINS, trail: TRAILS, board: BOARDS };

export function isOpen(item, prog) {
  if (item.rank) return rankOf(prog) >= item.rank;
  if (item.ach) return Boolean(prog.achievements[item.ach]);
  return true;
}

// ---- records and statistics

export function normRecords(r) {
  const x = obj(r);
  const classic = {};
  for (const [k, v] of Object.entries(obj(x.classic))) classic[k] = int(v);
  const journey = {};
  for (const [k, v] of Object.entries(obj(x.journey))) {
    const o = obj(v);
    journey[k] = { stars: Math.min(3, int(o.stars)), best: int(o.best), cleared: Boolean(o.cleared) };
  }
  const puzzle = {};
  for (const [k, v] of Object.entries(obj(x.puzzle))) {
    const o = obj(v);
    puzzle[k] = { stars: Math.min(3, int(o.stars)), best: int(o.best), solved: Boolean(o.solved) };
  }
  const a = obj(x.arena);
  const r2 = obj(x.rush);
  return {
    classic,
    journey,
    puzzle,
    arena: { best: int(a.best), bestRank: int(a.bestRank), wins: int(a.wins), games: int(a.games) },
    rush: { best: int(r2.best), bestCombo: int(r2.bestCombo) },
  };
}

export const STAT_KEYS = [
  "games",
  "eaten",
  "honey",
  "pickups",
  "phased",
  "longest",
  "kills",
  "crashes",
  "seconds",
  "puzzlesSolved",
  "starsEarned",
  "dailies",
  "bestCombo",
];
export function normStats(s) {
  const x = obj(s);
  const out = {};
  for (const k of STAT_KEYS) out[k] = int(x[k]);
  out.byMode = {};
  for (const m of ["classic", "journey", "arena", "puzzle", "rush", "daily"]) out.byMode[m] = int(obj(x.byMode)[m]);
  return out;
}

export function normDaily(d) {
  const x = obj(d);
  const days = {};
  for (const [k, v] of Object.entries(obj(x.days))) {
    if (!isDay(k)) continue;
    const o = obj(v);
    days[k] = { best: int(o.best), mode: String(o.mode || ""), done: Boolean(o.done) };
  }
  return { days };
}

export function dailyStreak(daily, today) {
  const done = new Set(Object.keys(daily.days).filter((d) => daily.days[d].done));
  return streaks(done, today);
}

// ---- missions: always three at hand; each finished one is replaced by the next, a little harder

export const MISSION_TEMPLATES = [
  { key: "eat", kind: "count", stat: "eaten", n: (t) => 30 + 25 * t },
  { key: "classicScore", kind: "feat", feat: "classicScore", n: (t) => 150 + 120 * t },
  { key: "stars", kind: "count", stat: "starsEarned", n: (t) => 4 + 3 * t },
  { key: "cut", kind: "count", stat: "kills", n: (t) => 2 + 2 * t },
  { key: "puzzles", kind: "count", stat: "puzzlesSolved", n: (t) => 2 + t },
  { key: "rushScore", kind: "feat", feat: "rushScore", n: (t) => 400 + 300 * t },
  { key: "pickups", kind: "count", stat: "pickups", n: (t) => 4 + 3 * t },
  { key: "length", kind: "feat", feat: "length", n: (t) => 15 + 5 * t },
  { key: "combo", kind: "feat", feat: "rushCombo", n: (t) => 5 + t },
  { key: "dailies", kind: "count", stat: "dailies", n: (t) => 1 + t },
  { key: "arenaTop", kind: "rank", feat: "arenaRank", n: (t) => Math.max(1, 4 - t) },
  { key: "honey", kind: "count", stat: "honey", n: (t) => 2 + 2 * t },
];

export function missionAt(i) {
  const T = MISSION_TEMPLATES.length;
  const tpl = MISSION_TEMPLATES[i % T];
  const tier = Math.floor(i / T);
  return { i, key: tpl.key, kind: tpl.kind, stat: tpl.stat, feat: tpl.feat, n: tpl.n(tier) };
}

export const ACHIEVEMENTS = [
  "firstBite",
  "hundred",
  "thousand",
  "long30",
  "long60",
  "chapter2",
  "journeyAll",
  "stars100",
  "puzzle10",
  "puzzleMin",
  "allPuzzles",
  "cut1",
  "cut25",
  "arenaTop",
  "combo8",
  "rush1000",
  "daily7",
  "phase",
  "swift300",
];

export function normProgress(p) {
  const x = obj(p);
  const active = Array.isArray(x.active)
    ? x.active.filter((m) => m && Number.isInteger(m.i) && m.i >= 0).map((m) => ({ i: m.i, base: int(m.base) }))
    : [];
  const achievements = {};
  for (const k of ACHIEVEMENTS) if (obj(x.achievements)[k]) achievements[k] = true;
  const out = { next: int(x.next), done: int(x.done), active, achievements, seen: obj(x.seen) };
  if (!out.active.length) {
    out.active = [0, 1, 2].map((i) => ({ i, base: 0 }));
    out.next = 3;
  }
  return out;
}

export const rankOf = (prog) => 1 + Math.floor(prog.done / 3);
export const rankProgress = (prog) => prog.done % 3;

export function missionProgress(m, stats) {
  const def = missionAt(m.i);
  if (def.kind === "count") return Math.min(def.n, Math.max(0, stats[def.stat] - m.base));
  return m.base; // feats: 1 when done
}

// ---- totals

export function journeyTotals(records) {
  let stars = 0;
  let cleared = 0;
  for (let i = 0; i < LEVEL_COUNT; i++) {
    const r = records.journey[levelId(i)];
    if (r) {
      stars += r.stars;
      if (r.cleared) cleared++;
    }
  }
  return { stars, cleared, max: LEVEL_COUNT * 3 };
}

export function chapterCleared(records, ch) {
  for (let k = 0; k < PER_CHAPTER; k++)
    if (!(records.journey[levelId(ch * PER_CHAPTER + k)] || {}).cleared) return false;
  return true;
}

/** Whether a level is open: the first one, any cleared one, and the one after a cleared one. */
export function levelOpen(records, index, openAll) {
  if (openAll || index === 0) return true;
  if ((records.journey[levelId(index)] || {}).cleared) return true;
  return Boolean((records.journey[levelId(index - 1)] || {}).cleared);
}

export function puzzleTotals(records) {
  let solved = 0;
  let stars = 0;
  for (const p of PUZZLES) {
    const r = records.puzzle[p.id];
    if (r && r.solved) solved++;
    if (r) stars += r.stars;
  }
  return { solved, stars, count: PUZZLES.length };
}

/**
 * Takes a finished game into the records, statistics, missions and achievements. `sum` holds: mode, key, daily (a
 * date or null), won, score, length, eaten, honey, kills, pickups, phased, combo, rank (arena), stars, best (the
 * figure the level's record keeps), moves, minimal (a puzzle solved in its minimum), speed (classic), seconds.
 * Returns { record, newStars, missions: [done missions], achievements: [new keys], unlocks: [cosmetic items] }.
 */
export function recordGame(state, sum, today) {
  const { records, stats, progress, daily } = state;
  const out = { record: false, newStars: 0, missions: [], achievements: [], unlocks: [] };
  const openBefore = openCosmetics(progress);
  stats.games++;
  stats.byMode[sum.daily ? "daily" : sum.mode] = (stats.byMode[sum.daily ? "daily" : sum.mode] || 0) + 1;
  stats.eaten += sum.eaten || 0;
  stats.honey += sum.honey || 0;
  stats.pickups += sum.pickups || 0;
  stats.phased += sum.phased || 0;
  stats.kills += sum.kills || 0;
  stats.longest = Math.max(stats.longest, sum.length || 0);
  stats.bestCombo = Math.max(stats.bestCombo, sum.combo || 0);
  if (sum.crashed) stats.crashes++;

  if (sum.mode === "classic" && !sum.daily) {
    if ((sum.score || 0) > (records.classic[sum.key] || 0)) {
      out.record = (records.classic[sum.key] || 0) > 0 || sum.score > 0;
      records.classic[sum.key] = sum.score;
    }
  } else if (sum.mode === "journey") {
    const r = records.journey[sum.key] || { stars: 0, best: 0, cleared: false };
    if (sum.won) {
      const better = !r.cleared || (sum.survive ? sum.best > r.best : sum.best < r.best);
      if (sum.stars > r.stars) {
        out.newStars = sum.stars - r.stars;
        stats.starsEarned += out.newStars;
        r.stars = sum.stars;
      }
      if (better) {
        out.record = r.cleared;
        r.best = sum.best;
      }
      r.cleared = true;
    }
    records.journey[sum.key] = r;
  } else if (sum.mode === "puzzle") {
    const r = records.puzzle[sum.key] || { stars: 0, best: 0, solved: false };
    if (sum.won) {
      stats.puzzlesSolved++;
      if (sum.stars > r.stars) {
        out.newStars = sum.stars - r.stars;
        r.stars = sum.stars;
      }
      if (!r.solved || sum.moves < r.best) {
        out.record = r.solved;
        r.best = sum.moves;
      }
      r.solved = true;
    }
    records.puzzle[sum.key] = r;
  } else if (sum.mode === "arena" && !sum.daily) {
    const a = records.arena;
    a.games++;
    if (sum.length > a.best) {
      out.record = a.best > 0;
      a.best = sum.length;
    }
    // The place counts however the round ended; a first place with the snake alive at the end is a win.
    if (sum.rank && (!a.bestRank || sum.rank < a.bestRank)) a.bestRank = sum.rank;
    if (sum.won && sum.rank === 1) a.wins++;
  } else if (sum.mode === "rush" && !sum.daily) {
    const r = records.rush;
    if (sum.score > r.best) {
      out.record = r.best > 0;
      r.best = sum.score;
    }
    r.bestCombo = Math.max(r.bestCombo, sum.combo || 0);
  }
  if (sum.daily) {
    const d = daily.days[sum.daily] || { best: 0, mode: sum.mode, done: false };
    if (!d.done) stats.dailies++;
    if (sum.score > d.best) {
      out.record = d.best > 0;
      d.best = sum.score;
    }
    d.mode = sum.mode;
    d.done = true;
    daily.days[sum.daily] = d;
  }

  // Feats of this game, for the missions that ask for one.
  const feats = {
    classicScore: sum.mode === "classic" ? sum.score : 0,
    rushScore: sum.mode === "rush" ? sum.score : 0,
    rushCombo: sum.mode === "rush" ? sum.combo || 0 : 0,
    length: sum.length || 0,
    arenaRank: sum.mode === "arena" && sum.rank ? sum.rank : 99,
  };
  for (const m of progress.active.slice()) {
    const def = missionAt(m.i);
    let done = false;
    if (def.kind === "count") done = stats[def.stat] - m.base >= def.n;
    else if (def.kind === "feat") done = feats[def.feat] >= def.n;
    else if (def.kind === "rank") done = feats[def.feat] <= def.n;
    if (!done) continue;
    out.missions.push(def);
    progress.done++;
    const nextDef = missionAt(progress.next);
    const repl = { i: progress.next, base: nextDef.kind === "count" ? stats[nextDef.stat] : 0 };
    progress.next++;
    progress.active[progress.active.indexOf(m)] = repl;
  }

  // Achievements.
  const jt = journeyTotals(records);
  const pt = puzzleTotals(records);
  const streak = dailyStreak(daily, today || sum.daily || "2000-01-01");
  const earned = {
    firstBite: stats.eaten >= 1,
    hundred: stats.eaten >= 100,
    thousand: stats.eaten >= 1000,
    long30: stats.longest >= 30,
    long60: stats.longest >= 60,
    chapter2: chapterCleared(records, 1),
    journeyAll: jt.cleared === LEVEL_COUNT,
    stars100: jt.stars >= 100,
    puzzle10: pt.solved >= 10,
    puzzleMin: Boolean(sum.mode === "puzzle" && sum.won && sum.minimal),
    allPuzzles: pt.solved === PUZZLES.length,
    cut1: stats.kills >= 1,
    cut25: stats.kills >= 25,
    arenaTop: sum.mode === "arena" && sum.won && sum.rank === 1,
    combo8: stats.bestCombo >= 8,
    rush1000: sum.mode === "rush" && sum.score >= 1000,
    daily7: streak.longest >= 7,
    phase: stats.phased >= 1,
    swift300: sum.mode === "classic" && sum.speed === "swift" && sum.score >= 300,
  };
  for (const k of ACHIEVEMENTS) {
    if (earned[k] && !progress.achievements[k]) {
      progress.achievements[k] = true;
      out.achievements.push(k);
    }
  }
  const openAfter = openCosmetics(progress);
  for (const id of openAfter) if (!openBefore.has(id)) out.unlocks.push(id);
  return out;
}

/** Every open cosmetic as "skin:coral", "trail:dust" … */
export function openCosmetics(prog) {
  const out = new Set();
  for (const [kind, list] of Object.entries(COSMETICS))
    for (const item of list) if (isOpen(item, prog)) out.add(`${kind}:${item.key}`);
  return out;
}

export { CHAPTERS, PER_CHAPTER, LEVEL_COUNT };
