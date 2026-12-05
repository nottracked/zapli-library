// The 60 levels in five worlds of twelve. Each level is a shape (generate.mjs) filled from its own seed, so a level is
// the same on every phone and every try. Difficulty rises inside a world and from world to world: more rows, more
// colours in smaller patches, pebbles, sparks and a ceiling that comes down sooner. dev/check-levels.mjs has a bot
// clear every level with the shots it gives.

import { makeField, shotRate, SHAPES } from "./generate.mjs";

export const WORLDS = [{ key: "dawn" }, { key: "lagoon" }, { key: "meadow" }, { key: "dusk" }, { key: "aurora" }];

export const PER_WORLD = 12;

const ORDER = [
  ["curtain", "funnel", "arch", "pillars", "crown", "swallow", "kite", "gate", "waves", "heart", "lanterns", "shelves"],
  ["moon", "stairs", "cross", "icicles", "chimes", "bridge", "comb", "hourglass", "wings", "zigzag", "lace", "clouds"],
  ["crown", "heart", "waves", "kite", "gate", "lanterns", "pillars", "arch", "swallow", "funnel", "shelves", "curtain"],
  ["wings", "icicles", "moon", "bridge", "hourglass", "chimes", "clouds", "cross", "stairs", "comb", "lace", "zigzag"],
  ["heart", "kite", "crown", "moon", "chimes", "wings", "hourglass", "waves", "bridge", "lanterns", "comb", "curtain"],
];

// A level whose first seed made a field the bot could not clear in time takes the next one (dev/check-levels.mjs
// prints the ones that need it).
const SALT = {};

const lerp = (a, b, t) => a + (b - a) * t;

// The largest patch of one colour in each world, in its first and its second half.
const CAPS = [
  [5, 4],
  [4, 4],
  [4, 3],
  [3, 3],
  [3, 2],
];

function specFor(w, i) {
  const t = i / (PER_WORLD - 1);
  const s = [
    {
      rows: lerp(5, 8, t),
      colours: i < 4 ? 3 : 4,
      patch: lerp(0.74, 0.6, t),
      pebbles: 0,
      sparks: 0,
      ceilEvery: i < 6 ? 0 : 8,
      charge: i >= 2,
    },
    { rows: lerp(7, 9, t), colours: 4, patch: lerp(0.64, 0.54, t), pebbles: lerp(2, 5, t), sparks: 0, ceilEvery: 7 },
    {
      rows: lerp(8, 10, t),
      colours: i < 6 ? 4 : 5,
      patch: lerp(0.6, 0.5, t),
      pebbles: lerp(2, 4, t),
      sparks: lerp(1, 3, t),
      ceilEvery: 7,
    },
    {
      rows: lerp(9, 11, t),
      colours: 5,
      patch: lerp(0.54, 0.46, t),
      pebbles: lerp(3, 6, t),
      sparks: lerp(2, 3, t),
      ceilEvery: 6,
    },
    {
      rows: lerp(10, 12, t),
      colours: i < 6 ? 5 : 6,
      patch: lerp(0.5, 0.42, t),
      pebbles: lerp(4, 7, t),
      sparks: lerp(2, 4, t),
      ceilEvery: i < 6 ? 6 : 5,
    },
  ][w];
  return {
    shape: ORDER[w][i],
    rows: Math.round(s.rows),
    colours: s.colours,
    patch: s.patch,
    cap: CAPS[w][i < 6 ? 0 : 1],
    pebbles: Math.round(s.pebbles),
    sparks: Math.round(s.sparks),
    ceilEvery: s.ceilEvery,
    charge: s.charge !== false,
    per: shotRate(s.colours),
    extra: 6,
  };
}

export const LEVELS = [];
WORLDS.forEach((world, w) => {
  for (let i = 0; i < PER_WORLD; i++) {
    const id = `${w + 1}-${i + 1}`;
    const spec = specFor(w, i);
    const salt = SALT[id] ? `:${SALT[id]}` : "";
    LEVELS.push({
      id,
      world: w,
      shape: spec.shape,
      name: SHAPES[spec.shape].name,
      spec,
      ...makeField(`level:${id}${salt}`, spec),
    });
  }
});

const BY_ID = new Map(LEVELS.map((l) => [l.id, l]));

export function levelById(id) {
  return BY_ID.get(id) || null;
}

export function worldOf(level) {
  return WORLDS[level.world];
}

export function nextLevel(id) {
  const i = LEVELS.findIndex((l) => l.id === id);
  return i >= 0 && i + 1 < LEVELS.length ? LEVELS[i + 1] : null;
}

export function previousLevel(id) {
  const i = LEVELS.findIndex((l) => l.id === id);
  return i > 0 ? LEVELS[i - 1] : null;
}
