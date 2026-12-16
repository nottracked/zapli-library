// What the game keeps between visits, cleaned up when read: settings, progress (the shard bank, upgrades, sectors
// reached, best scores per mode and difficulty, daily results, the almanac) and statistics. finishRun() adds a run
// that ended to all of them: the arithmetic dev/check-page proves.

import { UPGRADES, normLevels } from "../game/upgrades.mjs";
import { ENEMY_KEYS } from "../game/enemies.mjs";
import { BOSS_KEYS } from "../game/bosses.mjs";
import { DIFF_KEYS, WEAPONS } from "../game/consts.mjs";
import { SENSITIVITY } from "./motion.mjs";

const pick = (v, list, d) => (list.includes(v) ? v : d);
const bool = (v, d) => (typeof v === "boolean" ? v : d);
const nat = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function normSettings(s) {
  const o = s && typeof s === "object" ? s : {};
  return {
    sound: bool(o.sound, true),
    vibration: bool(o.vibration, true),
    left: bool(o.left, false),
    sens: pick(o.sens, SENSITIVITY, 1.3),
    marker: bool(o.marker, false),
    effects: pick(o.effects, ["auto", "full", "calm"], "auto"),
    theme: pick(o.theme, ["device", "light", "dark"], "device"),
    ui: pick(o.ui, ["auto", "en", "sk", "cs"], "auto"),
    diff: pick(o.diff, DIFF_KEYS, "normal"),
    openAll: bool(o.openAll, false),
  };
}

const byDiff = (o) => Object.fromEntries(DIFF_KEYS.map((d) => [d, nat(o && o[d])]));

export function normProgress(p) {
  const o = p && typeof p === "object" ? p : {};
  const best = o.best && typeof o.best === "object" ? o.best : {};
  const days = {};
  if (o.days && typeof o.days === "object") {
    for (const [d, v] of Object.entries(o.days))
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && v) days[d] = { best: nat(v.best), runs: nat(v.runs), done: Boolean(v.done) };
  }
  const almanac = {};
  if (o.almanac && typeof o.almanac === "object") {
    for (const [k, v] of Object.entries(o.almanac))
      if (ALMANAC_KEYS.has(k) && v) almanac[k] = { n: nat(v.n), at: typeof v.at === "string" ? v.at : "" };
  }
  const sectors = Array.from({ length: 5 }, (_, i) => {
    const v = Array.isArray(o.sectors) ? o.sectors[i] : null;
    return { cleared: Boolean(v && v.cleared), best: nat(v && v.best) };
  });
  return {
    bank: nat(o.bank),
    levels: normLevels(o.levels),
    reached: Math.max(0, Math.min(4, nat(o.reached))),
    sectors,
    best: {
      campaign: byDiff(best.campaign),
      endless: byDiff(best.endless),
      endlessTime: byDiff(best.endlessTime),
      daily: nat(best.daily),
    },
    days,
    almanac,
    campaigns: nat(o.campaigns),
  };
}

export function normStats(s) {
  const o = s && typeof s === "object" ? s : {};
  const keys = [
    "runs",
    "seconds",
    "kills",
    "bosses",
    "shards",
    "hits",
    "tides",
    "bestChain",
    "sectors",
    "pickups",
    "cancels",
  ];
  return Object.fromEntries(keys.map((k) => [k, nat(o[k])]));
}

// ---- the almanac: what can be met, in its groups

export const ALMANAC = [
  { group: "ships", key: "skiff", look: "skiff" },
  { group: "ships", key: "wisp", look: "wisp" },
  ...ENEMY_KEYS.map((k) => ({ group: "creatures", key: k, look: k })),
  ...BOSS_KEYS.map((k) => ({
    group: "bosses",
    key: k,
    look: { bellmother: "bell", coilwyrm: "wyrmhead", warden: "reef", lanternmaw: "mawhead", leviathan: "skull" }[k],
  })),
  ...WEAPONS.map((k) => ({ group: "finds", key: k, look: `cap_${k}` })),
  ...["ward", "mend", "charge", "shard"].map((k) => ({
    group: "finds",
    key: k,
    look: k === "shard" ? "shard" : `cap_${k}`,
  })),
  ...["rock", "lane", "current"].map((k) => ({ group: "hazards", key: k, look: k === "rock" ? "rock" : `haz_${k}` })),
];
export const ALMANAC_KEYS = new Set(ALMANAC.map((a) => a.key));
export const GROUPS = ["ships", "creatures", "bosses", "finds", "hazards"];

/** Marks something met (with the date) once; returns true when it is new. */
export function meet(progress, key, day) {
  if (!ALMANAC_KEYS.has(key)) return false;
  if (progress.almanac[key]) return false;
  progress.almanac[key] = { n: 0, at: day };
  return true;
}

export function countMet(progress) {
  return ALMANAC.filter((a) => a.key === "skiff" || a.key === "needle" || progress.almanac[a.key]).length;
}

// ---- a run that ended

/**
 * Adds a finished run to progress and statistics: shards to the bank, the furthest sector, best scores of its mode
 * and difficulty, the daily result of its day. Returns what the result card shows.
 */
export function finishRun(progress, stats, sim, today) {
  const mode = sim.mode;
  const diff = sim.diff;
  const shards = Math.max(0, Math.floor(sim.shardsRun));
  progress.bank += shards;
  stats.runs++;
  stats.shards += shards;
  stats.kills += sim.run.kills;
  stats.bosses += sim.run.bosses;
  stats.hits += sim.run.hits;
  stats.tides += sim.run.specials;
  stats.sectors += sim.run.sectors;
  stats.pickups += sim.run.pickups;
  stats.cancels += sim.run.cancels;
  stats.bestChain = Math.max(stats.bestChain, sim.run.bestChain);
  let best = false;
  if (mode === "campaign") {
    const done = sim.phase === "done";
    progress.reached = Math.max(progress.reached, sim.sector);
    if (done) progress.campaigns++;
    if (sim.score > progress.best.campaign[diff]) {
      best = progress.best.campaign[diff] > 0 || sim.score > 0;
      progress.best.campaign[diff] = sim.score;
    }
  } else if (mode === "endless") {
    const secs = Math.floor(sim.run.time);
    if (sim.score > progress.best.endless[diff]) {
      best = true;
      progress.best.endless[diff] = sim.score;
    }
    progress.best.endlessTime[diff] = Math.max(progress.best.endlessTime[diff], secs);
  } else {
    const day = sim.day || today;
    const d = progress.days[day] || { best: 0, runs: 0, done: false };
    d.runs++;
    if (sim.phase === "done") d.done = true;
    if (sim.score > d.best) {
      best = d.runs > 1 || sim.score > 0;
      d.best = sim.score;
    }
    progress.days[day] = d;
    progress.best.daily = Math.max(progress.best.daily, sim.score);
    // Keep a year of daily results.
    const keys = Object.keys(progress.days).sort();
    while (keys.length > 400) delete progress.days[keys.shift()];
  }
  return { score: sim.score, shards, bank: progress.bank, best, kills: sim.run.kills, time: Math.floor(sim.run.time) };
}

/** A sector cleared within a run: it counts as reached and cleared, with its best score. */
export function clearSector(progress, sector, score) {
  const s = progress.sectors[sector];
  s.cleared = true;
  s.best = Math.max(s.best, score);
  progress.reached = Math.max(progress.reached, Math.min(4, sector + 1));
}

export { UPGRADES };
