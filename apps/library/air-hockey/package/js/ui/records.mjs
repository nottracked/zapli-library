// The player's settings and statistics as plain values: every saved value is read through these, so a damaged or
// older value never breaks the page. Statistics change only through recordMatch, which the checks run.

import { TABLES, UNITS_PER_M } from "../game/table.mjs";
import { TARGETS, MINUTES, MODES } from "../game/match.mjs";

export const LEVEL_KEYS = ["easy", "medium", "hard", "expert"];

const bool = (v, d) => (typeof v === "boolean" ? v : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const count = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function normSettings(v) {
  const x = v && typeof v === "object" ? v : {};
  return {
    sound: bool(x.sound, true),
    vibration: bool(x.vibration, true),
    replays: bool(x.replays, true),
    effects: pick(x.effects, ["auto", "full", "calm"], "auto"),
    theme: pick(x.theme, ["device", "light", "dark"], "device"),
    ui: pick(x.ui, ["auto", "en", "sk", "cs"], "auto"),
    leftHanded: bool(x.leftHanded, false),
    bigMallet: bool(x.bigMallet, false),
    opponent: pick(x.opponent, ["computer", "human"], "computer"),
    level: Number.isInteger(x.level) && x.level >= 0 && x.level <= 3 ? x.level : 1,
    mode: pick(x.mode, MODES, "target"),
    target: pick(x.target, TARGETS, 7),
    minutes: pick(x.minutes, MINUTES, 3),
    suddenDeath: bool(x.suddenDeath, true),
    table: pick(
      x.table,
      TABLES.map((t) => t.key),
      "classic",
    ),
    seenHelp: bool(x.seenHelp, false),
  };
}

/** The options of the match the settings describe. */
export function matchOptions(s, seed) {
  return {
    mode: s.mode,
    target: s.target,
    seconds: s.minutes * 60,
    suddenDeath: s.suddenDeath,
    table: s.table,
    opponent: s.mode === "practice" ? "none" : s.opponent,
    level: s.level,
    bigNear: s.bigMallet,
    seed,
  };
}

const perLevel = (v) => [0, 1, 2, 3].map((i) => count(Array.isArray(v) ? v[i] : 0));

export function normStats(v) {
  const x = v && typeof v === "object" ? v : {};
  const tables = {};
  for (const t of TABLES) tables[t.key] = count(x.tables && x.tables[t.key]);
  return {
    matches: count(x.matches),
    wins: perLevel(x.wins),
    losses: perLevel(x.losses),
    draws: perLevel(x.draws),
    twoPlayer: count(x.twoPlayer),
    practice: count(x.practice),
    practiceGoals: count(x.practiceGoals),
    goalsFor: count(x.goalsFor),
    goalsAgainst: count(x.goalsAgainst),
    fastest: Number.isFinite(x.fastest) && x.fastest > 0 ? Math.min(x.fastest, 5000) : 0,
    longestRally: count(x.longestRally),
    seconds: count(x.seconds),
    streak: count(x.streak),
    bestStreak: count(x.bestStreak),
    tables,
  };
}

/**
 * The statistics after a match (or a practice session) ended: `opts` are the match's options, `sum` its summary
 * (match.mjs). Against the computer only the player's own shots count for the fastest shot.
 */
export function recordMatch(stats, opts, sum) {
  const s = normStats(stats);
  s.seconds += count(sum.seconds);
  if (s.tables[opts.table] !== undefined) s.tables[opts.table]++;
  s.longestRally = Math.max(s.longestRally, count(sum.longest));
  if (opts.mode === "practice") {
    s.practice++;
    s.practiceGoals += count(sum.score.near);
    s.fastest = Math.max(s.fastest, sum.fastest.near || 0);
    return s;
  }
  s.matches++;
  if (opts.opponent === "human") {
    s.twoPlayer++;
    s.fastest = Math.max(s.fastest, sum.fastest.near || 0, sum.fastest.far || 0);
    return s;
  }
  const lvl = Math.max(0, Math.min(3, opts.level | 0));
  s.goalsFor += count(sum.score.near);
  s.goalsAgainst += count(sum.score.far);
  s.fastest = Math.max(s.fastest, sum.fastest.near || 0);
  if (sum.winner === "near") {
    s.wins[lvl]++;
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
  } else if (sum.winner === "far") {
    s.losses[lvl]++;
    s.streak = 0;
  } else s.draws[lvl]++;
  return s;
}

/** A speed in table units a second as km/h, rounded. */
export function kmh(unitsPerSecond) {
  return Math.round(((unitsPerSecond || 0) / UNITS_PER_M) * 3.6);
}
