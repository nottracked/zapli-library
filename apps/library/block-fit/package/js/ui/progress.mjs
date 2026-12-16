// The player's saved values, each checked when it is read back, so a damaged or older value never breaks the game:
// settings, best scores, statistics and daily challenge results.

import { isDay, streaks } from "../core/dates.mjs";
import { SIZES } from "../game/board.mjs";

const bool = (v, d) => (typeof v === "boolean" ? v : d);
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), 1e12) : 0);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);

export function normSettings(s) {
  const o = s && typeof s === "object" ? s : {};
  return {
    sound: bool(o.sound, true),
    vibration: bool(o.vibration, true),
    turning: bool(o.turning, false),
    patterns: bool(o.patterns, false),
    effects: oneOf(o.effects, ["auto", "full", "calm"], "auto"),
    theme: oneOf(o.theme, ["device", "light", "dark"], "device"),
    ui: oneOf(o.ui, ["auto", "en", "sk", "cs"], "auto"),
    size: oneOf(o.size, SIZES, 10),
    seenHelp: bool(o.seenHelp, false),
  };
}

/** The key of a best score: the board size, and "t" for games with turning. */
export const bestKey = (n, turning) => `${n}${turning ? "t" : ""}`;
export const BEST_KEYS = SIZES.flatMap((n) => [bestKey(n, false), bestKey(n, true)]);

export function normBest(b) {
  const o = b && typeof b === "object" ? b : {};
  const out = {};
  for (const k of BEST_KEYS) out[k] = count(o[k]);
  return out;
}

/** How many recent classic scores the statistics keep for their chart. */
export const RECENT = 20;

export function normStats(s) {
  const o = s && typeof s === "object" ? s : {};
  const recent = Array.isArray(o.recent)
    ? o.recent
        .filter((e) => e && typeof e === "object" && SIZES.includes(e.n))
        .map((e) => ({ score: count(e.score), n: e.n, seed: count(e.seed) }))
        .slice(-RECENT)
    : [];
  return {
    games: count(o.games),
    blocks: count(o.blocks),
    lines: count(o.lines),
    bestLines: count(o.bestLines),
    bestChain: count(o.bestChain),
    cleans: count(o.cleans),
    seconds: count(o.seconds),
    total: count(o.total),
    recent,
  };
}

export function normDaily(d) {
  const o = d && typeof d === "object" && d.days && typeof d.days === "object" ? d.days : {};
  const days = {};
  for (const [day, e] of Object.entries(o)) {
    if (!isDay(day) || !e || typeof e !== "object") continue;
    days[day] = {
      cleared: Boolean(e.cleared),
      stars: Math.min(3, count(e.stars)),
      best: count(e.best),
      used: count(e.used),
      tries: count(e.tries),
    };
  }
  return { days };
}

export function dailyStreaks(daily, today) {
  const cleared = new Set(Object.keys(daily.days).filter((d) => daily.days[d].cleared));
  return Object.assign({ total: cleared.size }, streaks(cleared, today));
}

/** Records a finished (or left) classic game in the statistics and best scores. Returns true for a new best. */
export function countGame(stats, best, g, first) {
  const key = bestKey(g.n, g.usedTurning);
  const newBest = g.score > best[key] && g.score > 0;
  if (newBest) best[key] = g.score;
  if (first) {
    stats.games++;
    stats.total += g.score;
    stats.recent.push({ score: g.score, n: g.n, seed: g.seed });
    if (stats.recent.length > RECENT) stats.recent.shift();
  } else {
    // The same game again, after an undo at its end: its entry takes the new score.
    const e = stats.recent.find((x) => x.seed === g.seed && x.n === g.n);
    if (e) {
      stats.total = Math.max(0, stats.total - e.score + g.score);
      e.score = g.score;
    }
  }
  return newBest;
}
