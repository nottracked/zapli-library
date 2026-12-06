// The creatures of the void sea, one entry each: hit points, size, score, shards, how they fire, and the sector where
// they live first. `fire.p` is a pattern of js/game/patterns: aimed, ring, spiral, down. `warn` seconds before each
// volley the creature glows (the page draws it), so every volley is announced.

export const ENEMIES = {
  glintfin: { hp: 1.5, r: 9, score: 50, shards: 1, sector: 0, fire: null },
  jelly: {
    hp: 5,
    r: 14,
    score: 120,
    shards: 2,
    sector: 0,
    fire: { p: "aimed", n: 1, spread: 0, v: 115, every: 2.6, first: 1.3, warn: 0.45, look: "orb" },
  },
  puffball: {
    hp: 9,
    r: 15,
    score: 200,
    shards: 3,
    sector: 0,
    fire: { p: "ring", n: 8, v: 92, every: 2.8, first: 1.5, turn: 0.2, warn: 0.6, look: "orb" },
  },
  eel: {
    hp: 7,
    r: 11,
    score: 180,
    shards: 2,
    sector: 1,
    seg: 5,
    lag: 0.09,
    fire: { p: "aimed", n: 3, spread: 0.36, v: 122, every: 2.5, first: 1.4, warn: 0.4, look: "needle" },
  },
  sporepod: {
    hp: 6,
    r: 13,
    score: 150,
    shards: 2,
    sector: 1,
    burst: { at: 2.8, p: "ring", n: 10, v: 78, look: "spore" },
  },
  thornback: {
    hp: 14,
    r: 16,
    score: 300,
    shards: 4,
    sector: 2,
    fire: { p: "ring", n: 10, v: 98, every: 2.3, first: 1.1, turn: 0.16, warn: 0.55, look: "needle" },
  },
  shellback: {
    hp: 22,
    r: 18,
    score: 350,
    shards: 4,
    sector: 2,
    fire: {
      p: "aimed",
      n: 1,
      spread: 0,
      v: 140,
      every: 2.7,
      first: 1.3,
      burst: 3,
      burstGap: 0.16,
      warn: 0.5,
      look: "orb",
    },
  },
  veilray: {
    hp: 8,
    r: 15,
    score: 220,
    shards: 3,
    sector: 3,
    fire: { p: "aimed", n: 2, spread: 0.14, v: 148, every: 1.9, first: 0.9, warn: 0.35, look: "needle" },
  },
  lampjaw: {
    hp: 16,
    r: 17,
    score: 380,
    shards: 4,
    sector: 3,
    fire: { p: "aimed", n: 5, spread: 0.7, v: 118, every: 2.7, first: 1.3, warn: 0.55, look: "orb" },
  },
  ribling: { hp: 3, r: 10, score: 90, shards: 1, sector: 4, fire: null },
  siphon: {
    hp: 18,
    r: 16,
    score: 420,
    shards: 5,
    sector: 4,
    fire: {
      p: "spiral",
      arms: 2,
      v: 108,
      every: 3.4,
      first: 1.3,
      dur: 1.5,
      rate: 0.17,
      turn: 0.42,
      warn: 0.5,
      look: "orb",
    },
  },
};

export const ENEMY_KEYS = Object.keys(ENEMIES);

/** Shots: their radius (the hit circle) by look. Every enemy shot has a bright core, a coloured rim and a dark edge. */
export const SHOT_R = { orb: 5, needle: 4, spore: 6.5 };

/** Drifting rocks of crystal coral: they cannot be broken and stop the ship's shots. */
export const ROCK = { minR: 14, maxR: 32, maxV: 120 };
