// Waves made from a seed: endless play and the daily run. Each wave is put together from the same group makers the
// sectors use, from creatures of a depth (the sector whose creatures it may use), so dev/check-waves can prove the
// waves fair as it proves the sectors'. Only whole-number randomness (js/core/rng) and + − × ÷ go into a wave, so the
// daily run of a date is the same on every phone.

import { makeRng, hashText } from "../core/rng.mjs";
import { ENEMIES } from "./enemies.mjs";
import { BOSS_KEYS } from "./bosses.mjs";
import { SECTOR_KEYS } from "./sectors.mjs";

const POOLS = [
  { small: ["glintfin"], mid: ["jelly"], big: ["puffball"] },
  { small: ["glintfin"], mid: ["eel", "jelly"], big: ["sporepod", "puffball"] },
  { small: ["glintfin"], mid: ["eel"], big: ["thornback", "shellback"] },
  { small: ["glintfin"], mid: ["veilray", "eel"], big: ["lampjaw", "thornback"] },
  { small: ["ribling"], mid: ["veilray", "eel"], big: ["siphon", "lampjaw"] },
];

const pickOf = (rng, list) => list[Math.floor(rng() * list.length)];
const frac = (rng, a, b) => Math.round((a + (b - a) * rng()) * 100) / 100;

/** One wave of creatures from the pool of `depth` (0 to 4), with `heat` 0 and up for how busy it is. */
export function makeWave(rng, depth, heat) {
  const pool = POOLS[Math.max(0, Math.min(4, depth))];
  const kind = Math.floor(rng() * 6);
  const extra = Math.min(3, Math.floor(heat / 3));
  const groups = [];
  const haz = [];
  const small = pickOf(rng, pool.small);
  const mid = pickOf(rng, pool.mid);
  const big = pickOf(rng, pool.big);
  if (kind === 0) {
    const x = frac(rng, 0.15, 0.35);
    groups.push({
      e: small,
      n: 5 + extra,
      gap: 0.26,
      at: 0,
      path: "swoop",
      p: { x, y: -0.05, v: 190, depth: 200, R: 80, turn: Math.PI * 0.9, dir: 1 },
    });
    groups.push({
      e: small,
      n: 5 + extra,
      gap: 0.26,
      at: 0.8,
      path: "swoop",
      p: { x: 1 - x, y: -0.05, v: 190, depth: 200, R: 80, turn: Math.PI * 0.9, dir: -1 },
    });
  } else if (kind === 1) {
    const xs = rng() < 0.5 ? [0.3, 0.7] : [0.2, 0.5, 0.8];
    xs.forEach((x, i) =>
      groups.push({
        e: mid,
        n: 1,
        gap: 0,
        at: i * 0.35,
        path: "hover",
        p: { x, y: -0.06, stop: frac(rng, 0.16, 0.28), hold: 5, sway: 24, per: 4, tin: 1.8, out: 70 },
      }),
    );
  } else if (kind === 2) {
    groups.push({
      e: big,
      n: 1,
      gap: 0,
      at: 0,
      path: "hover",
      p: { x: frac(rng, 0.35, 0.65), y: -0.06, stop: 0.2, hold: 5.5, sway: 30, per: 4, tin: 1.8, out: 70 },
    });
    groups.push({
      e: small,
      n: 5 + extra,
      gap: 0.3,
      at: 1,
      path: "sine",
      p: { x: frac(rng, 0.2, 0.8), y: -0.05, v: 110, amp: 80, per: 3.2 },
    });
  } else if (kind === 3) {
    const y = frac(rng, 0.14, 0.3);
    groups.push({
      e: ENEMIES[mid].hp > 9 ? small : mid,
      n: 4 + extra,
      gap: 0.34,
      at: 0,
      path: "cross",
      p: { x: -0.06, y, v: 140, dir: 1, amp: 14, per: 2.6 },
    });
    groups.push({
      e: small,
      n: 4 + extra,
      gap: 0.34,
      at: 1.2,
      path: "cross",
      p: { x: 1.06, y: y + 0.12, v: 140, dir: -1, amp: 14, per: 2.6 },
    });
  } else if (kind === 4) {
    [0.2, 0.5, 0.8].forEach((x, i) =>
      groups.push({
        e: small,
        n: 3 + Math.min(2, extra),
        gap: 0.4,
        at: i * 0.5,
        path: "dive",
        p: { x, y: -0.05, v: 170 },
      }),
    );
  } else {
    groups.push({
      e: mid,
      n: 3,
      gap: 0.6,
      at: 0,
      path: "sine",
      p: { x: frac(rng, 0.3, 0.7), y: -0.05, v: 90, amp: 70, per: 3.2 },
    });
    groups.push({
      e: big,
      n: 1,
      gap: 0,
      at: 1.2,
      path: "hover",
      p: { x: rng() < 0.5 ? 0.25 : 0.75, y: -0.06, stop: 0.2, hold: 5, sway: 20, per: 4, tin: 1.8, out: 70 },
    });
  }
  const h = rng();
  if (depth >= 2 && h < 0.3)
    haz.push({
      k: "rock",
      at: frac(rng, 0.5, 3),
      x: frac(rng, 0.1, 0.9),
      y: -0.06,
      r: 18 + Math.floor(rng() * 12),
      v: 60 + Math.floor(rng() * 40),
      vx: 0,
    });
  else if (depth >= 3 && h < 0.5)
    haz.push({ k: "lane", at: frac(rng, 2, 4), x: frac(rng, 0.15, 0.85), w: 44, warn: 1.1, live: 0.6 });
  else if (depth >= 1 && h < 0.62)
    haz.push({ k: "current", at: 0, y0: 0.38, y1: 0.6, fx: rng() < 0.5 ? 40 : -40, dur: 6 });
  const r = rng();
  const reward =
    r < 0.22 ? "weapon" : r < 0.3 ? "ward" : r < 0.36 ? "mend" : r < 0.42 ? "charge" : r < 0.45 ? "wisp" : null;
  return { groups, next: 6 + Math.floor(rng() * 3), reward, haz };
}

/** Endless play: wave `i` of a run with `seed`. The depth rises every 8 waves; a boss comes after every 8th. */
export function endlessWave(seed, i) {
  const rng = makeRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  return makeWave(rng, Math.floor(i / 8) % 5, i);
}

/** The boss after wave `i` of endless play (i + 1 a multiple of 8): the sectors' bosses in turn, stronger each round. */
export function endlessBoss(i) {
  const n = Math.floor((i + 1) / 8) - 1;
  return { key: BOSS_KEYS[n % BOSS_KEYS.length], hpMul: 1 + 0.35 * Math.floor(n / BOSS_KEYS.length) };
}

/** How hard endless play is at wave `i`: shots come faster and creatures last longer, up to a limit. */
export function endlessHeat(i) {
  return { rate: Math.min(1.5, 1 + i * 0.012), hp: Math.min(3, 1 + i * 0.03) };
}

/** The daily run of a date ("2026-12-05"): the same for everyone. Twelve waves rising through the depths, a boss. */
export function dailyPlan(day) {
  const rng = makeRng(hashText(`star-shooter/daily/${day}`));
  const look = SECTOR_KEYS[Math.floor(rng() * SECTOR_KEYS.length)];
  const waves = [];
  for (let i = 0; i < 12; i++) waves.push(makeWave(rng, Math.floor(i / 3) + (rng() < 0.3 ? 1 : 0), i));
  const boss = BOSS_KEYS[Math.floor(rng() * BOSS_KEYS.length)];
  return { look, waves, boss };
}
