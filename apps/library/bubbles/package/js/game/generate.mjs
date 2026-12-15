// Fields made from a seed: the hand-shaped levels (levels.mjs gives each its shape and difficulty), the daily level of
// a date and the rows that come in during endless play. The same seed gives the same field on every phone: shapes use
// only + − × ÷ and square roots, whose results are the same everywhere.

import { COLS, R, W, ROW_H, LINE_Y, cellX, cellY, colsIn, key, neighbours } from "./hex.mjs";
import { PEBBLE, SPARK, COLOURS } from "./rules.mjs";
import { rngFor, pick, shuffled, hashText } from "../core/rng.mjs";

const HALF = W / 2 - R; // from the middle to the centre of an outermost bubble
const tri = (x) => {
  const f = x - Math.floor(x);
  return f < 0.5 ? 2 * f : 2 - 2 * f; // 0 → 1 → 0 over one period
};
const len = (a, b) => Math.sqrt(a * a + b * b);
const between = (rng, lo, hi) => lo + rng() * (hi - lo);

/**
 * The shapes a field can take. `has(u, v, r, c, p)` says whether a bubble sits at a cell: u runs from −1 (the left
 * wall) to 1 (the right), v from 0 (the top row) to 1 (the bottom row); `p` holds the shape's own random choices.
 * Whatever a shape leaves hanging in the air is cut away before the level starts. `sym` shapes are mirrored, colours
 * and all.
 */
export const SHAPES = {
  curtain: { name: { en: "Curtain", sk: "Záves", cs: "Závěs" }, sym: true, has: () => true },
  funnel: { name: { en: "Funnel", sk: "Lievik", cs: "Trychtýř" }, sym: true, has: (u, v) => Math.abs(u) <= 1.08 - 0.82 * v },
  arch: { name: { en: "Arch", sk: "Oblúk", cs: "Oblouk" }, sym: true, has: (u, v) => Math.abs(u) >= 0.4 || v <= 0.36 },
  pillars: {
    name: { en: "Pillars", sk: "Stĺpy", cs: "Sloupy" },
    sym: true,
    has: (u, v) => Math.abs(Math.abs(u) - 0.58) <= 0.3 || v <= 0.22,
  },
  swallow: {
    name: { en: "Swallow", sk: "Lastovička", cs: "Vlaštovka" },
    sym: true,
    has: (u, v) => v <= 0.2 || Math.abs(Math.abs(u) - (1 - v)) <= 0.3,
  },
  waves: {
    name: { en: "Waves", sk: "Vlny", cs: "Vlny" },
    sym: true,
    has: (u, v) => v <= 0.42 + 0.5 * tri(Math.abs(u) * 1.5 + 0.25),
  },
  moon: {
    name: { en: "Moon", sk: "Mesiac", cs: "Měsíc" },
    sym: true,
    has: (u, v) => {
      const d = len(u / 0.78, (v - 0.56) / 0.44);
      return (d >= 0.48 && d <= 1) || (Math.abs(u) <= 0.14 && v <= 0.2);
    },
  },
  hourglass: {
    name: { en: "Hourglass", sk: "Presýpacie hodiny", cs: "Přesýpací hodiny" },
    sym: true,
    has: (u, v) => Math.abs(u) <= 0.2 + 0.85 * Math.abs(2 * v - 1),
  },
  chimes: {
    name: { en: "Chimes", sk: "Zvonkohra", cs: "Zvonkohra" },
    sym: true,
    prep: (rng) => {
      const side = between(rng, 0.55, 0.85);
      return { stems: [-0.64, 0, 0.64], depth: [side, between(rng, 0.45, 0.9), side] };
    },
    has: (u, v, r, c, p) =>
      v <= 0.08 ||
      p.stems.some(
        (s, i) => (Math.abs(u - s) <= 0.1 && v <= p.depth[i]) || len((u - s) / 0.3, (v - p.depth[i]) / 0.24) <= 1,
      ),
  },
  zigzag: {
    name: { en: "Zigzag", sk: "Cikcak", cs: "Cikcak" },
    sym: false,
    has: (u, v) => v <= 0.1 || Math.abs(v - (0.22 + 0.56 * tri(u * 1.25 + 0.5))) <= 0.22,
  },
  heart: {
    name: { en: "Heart", sk: "Srdce", cs: "Srdce" },
    sym: true,
    has: (u, v) => {
      const a = Math.abs(u);
      const lobe = len((a - 0.42) / 0.44, (v - 0.3) / 0.3) <= 1;
      const point = v >= 0.3 && a <= 0.86 * (1 - (v - 0.3) / 0.7);
      return lobe || point;
    },
  },
  gate: { name: { en: "Gate", sk: "Brána", cs: "Brána" }, sym: true, has: (u, v) => Math.abs(u) >= 0.56 || v <= 0.3 },
  clouds: {
    name: { en: "Clouds", sk: "Oblaky", cs: "Mraky" },
    sym: false,
    prep: (rng) => ({
      blobs: Array.from({ length: 4 }, () => ({
        x: between(rng, -0.75, 0.75),
        y: between(rng, 0.15, 0.85),
        rx: between(rng, 0.3, 0.5),
        ry: between(rng, 0.14, 0.26),
      })),
    }),
    has: (u, v, r, c, p) => v <= 0.12 || p.blobs.some((b) => len((u - b.x) / b.rx, (v - b.y) / b.ry) <= 1),
  },
  stairs: { name: { en: "Stairs", sk: "Schody", cs: "Schody" }, sym: false, has: (u, v) => v <= 0.18 + 0.82 * ((u + 1) / 2) },
  cross: {
    name: { en: "Cross", sk: "Kríž", cs: "Kříž" },
    sym: true,
    has: (u, v) => Math.abs(u) <= 0.24 || Math.abs(v - 0.42) <= 0.15,
  },
  icicles: {
    name: { en: "Icicles", sk: "Cencúle", cs: "Rampouchy" },
    sym: true,
    prep: (rng) => {
      const half = Array.from({ length: 6 }, () => between(rng, 0.25, 1));
      return { len: [...half, ...half.slice(0, 5).reverse()] };
    },
    has: (u, v, r, c, p) => v <= p.len[Math.max(0, Math.min(10, Math.round((u + 1) * 5)))],
  },
  comb: {
    name: { en: "Honeycomb", sk: "Plást", cs: "Plástev" },
    sym: false,
    has: (u, v, r, c) => r < 1 || !(r % 3 === 2 && c % 3 === 1),
  },
  wings: {
    name: { en: "Wings", sk: "Krídla", cs: "Křídla" },
    sym: true,
    has: (u, v) => {
      const a = Math.abs(u);
      if (a <= 0.12) return v <= 0.86;
      return len((a - 0.52) / 0.44, (v - 0.3) / 0.3) <= 1 || len((a - 0.4) / 0.3, (v - 0.74) / 0.22) <= 1;
    },
  },
  bridge: {
    name: { en: "Bridge", sk: "Most", cs: "Most" },
    sym: true,
    has: (u, v) => Math.abs(u) >= 0.6 || Math.abs(v - 0.78) <= 0.14 || v <= 0.12,
  },
  lace: { name: { en: "Lace", sk: "Čipka", cs: "Krajka" }, sym: false, has: (u, v, r, c) => r < 1 || (r + 2 * c) % 4 !== 3 },
  kite: {
    name: { en: "Kite", sk: "Šarkan", cs: "Drak" },
    sym: true,
    has: (u, v) => Math.abs(u) / 0.86 + Math.abs(v - 0.55) / 0.46 <= 1 || (Math.abs(u) <= 0.12 && v <= 0.2),
  },
  shelves: {
    name: { en: "Shelves", sk: "Police", cs: "Police" },
    sym: true,
    has: (u, v) => Math.floor(v * 4.99) % 2 === 0 || Math.abs(u) >= 0.8,
  },
  lanterns: {
    name: { en: "Lanterns", sk: "Lampióny", cs: "Lampiony" },
    sym: true,
    prep: (rng) => ({ depth: between(rng, 0.62, 0.82) }),
    has: (u, v, r, c, p) => {
      const a = Math.abs(u);
      return (
        v <= 0.08 || (Math.abs(a - 0.5) <= 0.1 && v <= p.depth) || len((a - 0.5) / 0.36, (v - p.depth) / 0.28) <= 1
      );
    },
  },
  crown: { name: { en: "Crown", sk: "Koruna", cs: "Koruna" }, sym: true, has: (u, v) => v <= 0.34 + 0.62 * tri(Math.abs(u) * 2) },
};

export const SHAPE_KEYS = Object.keys(SHAPES);

/** The mirror image of a cell across the middle of the field. */
const mirror = (shift, r, c) => [r, colsIn(shift, r) - 1 - c];

/**
 * Makes a field from a seed text and a spec:
 *   { shape, rows, colours, patch, pebbles, sparks, ceilEvery, charge, per, extra }
 * patch (0 to 1) is how much bubbles of one colour gather in patches; per is how many bubbles a shot clears on
 * average, from which the number of shots follows.
 * Returns { rows, shift, palette, count, budget, stars: [two, three], ceilEvery, charge, seed }.
 */
export function makeField(seedText, spec) {
  const rng = rngFor(seedText);
  const shape = SHAPES[spec.shape] || SHAPES.curtain;
  const p = shape.prep ? shape.prep(rng) : null;
  const shift = 0;
  const rowsN = Math.max(2, Math.min(13, spec.rows));
  let mask = new Set();
  for (let r = 0; r < rowsN; r++) {
    for (let c = 0; c < colsIn(shift, r); c++) {
      const u = (cellX(shift, r, c) - W / 2) / HALF;
      const v = r / (rowsN - 1);
      if (shape.has(u, v, r, c, p)) mask.add(key(r, c));
    }
  }
  // Keep only what hangs from the top row.
  const hanging = new Set();
  const todo = [];
  for (let c = 0; c < COLS; c++) {
    if (mask.has(key(0, c))) {
      hanging.add(key(0, c));
      todo.push([0, c]);
    }
  }
  for (let i = 0; i < todo.length; i++) {
    const [r, c] = todo[i];
    for (const [nr, nc] of neighbours(shift, r, c)) {
      const k = key(nr, nc);
      if (mask.has(k) && !hanging.has(k)) {
        hanging.add(k);
        todo.push([nr, nc]);
      }
    }
  }
  mask = hanging;
  if (mask.size < 14) {
    mask = new Set();
    for (let r = 0; r < 3; r++) for (let c = 0; c < colsIn(shift, r); c++) mask.add(key(r, c));
  }
  const order = Array.from(mask).sort((a, b) => a - b);
  const at = (k) => [Math.floor(k / 16), k % 16];

  // Colours: a few of the six, in patches.
  const palette = shuffled(
    Array.from({ length: COLOURS }, (_, i) => i),
    rng,
  )
    .slice(0, Math.max(2, Math.min(COLOURS, spec.colours)))
    .sort((a, b) => a - b);
  const colour = new Map();
  for (const k of order) {
    if (colour.has(k)) continue;
    const [r, c] = at(k);
    const near = neighbours(shift, r, c).filter(([nr, nc]) => colour.has(key(nr, nc)));
    // The size the patch of a colour would grow to with this cell in it: patches stay at most `cap` bubbles, so a
    // field takes many shots, as small clusters do.
    const joined = (col, sr = r, sc = c) => {
      const seen = new Set([key(sr, sc)]);
      const todo = [[sr, sc]];
      for (let i = 0; i < todo.length; i++) {
        for (const [nr, nc] of neighbours(shift, todo[i][0], todo[i][1])) {
          const nk = key(nr, nc);
          if (seen.has(nk) || colour.get(nk) !== col) continue;
          seen.add(nk);
          todo.push([nr, nc]);
        }
      }
      return todo.length;
    };
    const cap = spec.cap || 4;
    const room = near.map(([nr, nc]) => colour.get(key(nr, nc))).filter((col) => joined(col) <= cap);
    let col;
    if (room.length && rng() < spec.patch) col = room[pick(rng, room.length)];
    else {
      col = palette[pick(rng, palette.length)];
      for (let tries = 0; tries < 8 && joined(col) > cap; tries++) col = palette[pick(rng, palette.length)];
    }
    colour.set(k, col);
    if (shape.sym) {
      const [mr, mc] = mirror(shift, r, c);
      // The mirror image takes the same colour unless that would join it into a patch over the cap (the two
      // halves meet in the middle).
      if (mask.has(key(mr, mc)) && !colour.has(key(mr, mc))) {
        let mcol = col;
        for (let tries = 0; tries < 8 && joined(mcol, mr, mc) > cap; tries++) mcol = palette[pick(rng, palette.length)];
        colour.set(key(mr, mc), mcol);
      }
    }
  }

  // Pebbles and sparks, never two side by side, pebbles never in the top row (nothing could ever bring one down).
  const placeSpecial = (kind, n, minRow) => {
    const free = order.filter((k) => {
      const [r, c] = at(k);
      if (r < minRow || !Number.isInteger(colour.get(k)) || colour.get(k) >= COLOURS) return false;
      return neighbours(shift, r, c).every(([nr, nc]) => !(colour.get(key(nr, nc)) >= COLOURS));
    });
    for (let i = 0; i < n && free.length; i++) {
      const k = free.splice(pick(rng, free.length), 1)[0];
      const [r, c] = at(k);
      if (neighbours(shift, r, c).some(([nr, nc]) => colour.get(key(nr, nc)) >= COLOURS)) continue;
      colour.set(k, kind);
      if (shape.sym) {
        const [mr, mc] = mirror(shift, r, c);
        const mk = key(mr, mc);
        if (mk !== k && mask.has(mk) && colour.get(mk) < COLOURS) {
          colour.set(mk, kind);
          i++;
        }
      }
    }
  };
  placeSpecial(PEBBLE, spec.pebbles || 0, 1);
  placeSpecial(SPARK, spec.sparks || 0, 0);

  const rows = [];
  for (let r = 0; r < rowsN; r++) {
    const row = new Array(COLS).fill(null);
    for (let c = 0; c < colsIn(shift, r); c++) if (colour.has(key(r, c))) row[c] = colour.get(key(r, c));
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1].every((k) => k === null)) rows.pop();
  const count = mask.size;
  // Shots: the bubbles over the clearing rate, and a margin that grows with the colours (stray bubbles of a colour
  // take shots of their own).
  const budget =
    Math.ceil(count / (spec.per || 2)) +
    (spec.extra === undefined ? 6 : spec.extra) +
    2 * Math.max(0, palette.length - 4);
  return {
    rows,
    shift,
    palette,
    count,
    budget,
    stars: [Math.max(1, Math.round(budget * 0.12)), Math.max(2, Math.round(budget * 0.28))],
    ceilEvery: spec.ceilEvery || 0,
    charge: spec.charge !== false,
    seed: hashText(`${seedText}:shots`),
  };
}

/** How many bubbles one shot clears on average with this many colours: sets the number of shots a level gives. */
export function shotRate(colours) {
  return [3, 3, 3, 2.7, 2.25, 1.95, 1.7][Math.max(0, Math.min(6, colours))];
}

/** The daily level of a date: Monday gentle, harder toward Sunday (weekday 0 to 6). */
export function makeDaily(day, weekday) {
  const rng = rngFor(`daily:${day}`);
  const shape = SHAPE_KEYS[pick(rng, SHAPE_KEYS.length)];
  const colours = weekday < 2 ? 4 : weekday < 5 ? 5 : 6;
  return makeField(`daily:${day}`, {
    shape,
    rows: 8 + Math.floor(weekday / 2),
    colours,
    patch: 0.62 - weekday * 0.03,
    cap: weekday < 2 ? 4 : weekday < 6 ? 3 : 2,
    pebbles: weekday < 1 ? 0 : 1 + Math.floor(weekday / 2),
    sparks: weekday < 2 ? 0 : 1 + Math.floor(weekday / 3),
    ceilEvery: weekday < 3 ? 7 : weekday < 5 ? 6 : 5,
    per: shotRate(colours),
    extra: 8,
  });
}

/**
 * One new row for endless play, at the top of the field: `narrow` says whether it is a narrow row, `below` is the
 * row it will sit on (it takes colours from it in patches), `wave` how far the run has come (pebbles from wave 3,
 * sparks from wave 4).
 */
export function endlessRow(rand, palette, narrow, below, wave) {
  const row = new Array(COLS).fill(null);
  const n = narrow ? COLS - 1 : COLS;
  for (let c = 0; c < n; c++) {
    let col = palette[Math.floor(rand() * palette.length)];
    const roll = rand();
    // The cells below a narrow row's cell c are c and c + 1; below a wide row's, c − 1 and c.
    const under = narrow ? [c, c + 1] : [c - 1, c];
    const fromBelow = below ? under.map((i) => below[i]).filter((k) => Number.isInteger(k) && k < COLOURS) : [];
    if (roll < 0.3 && fromBelow.length) col = fromBelow[Math.floor(rand() * fromBelow.length)];
    else if (roll < 0.45 && c > 0 && Number.isInteger(row[c - 1]) && row[c - 1] < COLOURS) col = row[c - 1];
    const special = rand();
    if (wave >= 3 && special < 0.05) col = PEBBLE;
    else if (wave >= 4 && special > 0.975) col = SPARK;
    row[c] = col;
  }
  return row;
}

/** Whether a field leaves room above the line: its lowest bubble stays `rows` rows clear of it. */
export function roomBelow(field, rows) {
  return cellY(0, field.rows.length - 1) + R + rows * ROW_H <= LINE_Y;
}
