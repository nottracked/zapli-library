// Journey: 48 levels in eight chapters of six. Each chapter brings in one new thing, in this order: walls, the exit,
// portals, keys and gates, rolling stones, holding on (survive), fruit in order, and everything together. A level is
// built from its number and a salt by the same seeded steps on every phone: a wall pattern, the chapter's elements,
// the snake's start at the bottom and a list of spots where food appears. The salts and the star targets (in
// data.mjs) come from dev/make-data.mjs, whose bot completes every level; dev/check-journey.mjs proves it again.

import { rngFor } from "../core/rng.mjs";
import { JOURNEY_DATA } from "./data.mjs";

export const CHAPTERS = [
  { key: "meadow", goal: "eat", news: "walls" },
  { key: "gate", goal: "exit", news: "exit" },
  { key: "portal", goal: "eatOrExit", news: "portals" },
  { key: "vault", goal: "exit", news: "keys" },
  { key: "quarry", goal: "eat", news: "stones" },
  { key: "storm", goal: "survive", news: "survive" },
  { key: "orchard", goal: "order", news: "order" },
  { key: "summit", goal: "exit", news: "all" },
];
export const PER_CHAPTER = 6;
export const LEVEL_COUNT = CHAPTERS.length * PER_CHAPTER;

const PATTERNS = ["open", "pillars", "bars", "cross", "islands", "rooms", "ring", "comb", "zigzag", "frame", "split"];

// Boards are taller than wide, as a phone held upright is.
function sizeFor(ch) {
  if (ch < 2) return [11, 17];
  if (ch < 7) return [13, 20];
  return [14, 22];
}

/** The level's id as people see it: "3-4" is chapter 3, level 4. */
export const levelId = (index) => `${Math.floor(index / PER_CHAPTER) + 1}-${(index % PER_CHAPTER) + 1}`;
export function indexOf(id) {
  const m = /^(\d+)-(\d+)$/.exec(String(id));
  if (!m) return -1;
  const i = (Number(m[1]) - 1) * PER_CHAPTER + Number(m[2]) - 1;
  return i >= 0 && i < LEVEL_COUNT && Number(m[2]) <= PER_CHAPTER ? i : -1;
}

function wallsFor(pattern, w, h, rng, add) {
  const cx = (w / 2) | 0;
  const cy = (h / 2) | 0;
  const pick = (n) => Math.floor(rng() * n);
  if (pattern === "pillars") {
    const ox = 2 + pick(2);
    for (let y = 3; y < h - 4; y += 4) for (let x = ox; x < w - 1; x += 4) add(x, y);
  } else if (pattern === "bars") {
    for (let y = 4, k = 0; y < h - 5; y += 4, k++) {
      const gap = k % 2 === 0 ? 1 + pick(2) : w - 3 - pick(2);
      for (let x = 0; x < w; x++) if (Math.abs(x - gap) > 1) add(x, y);
    }
  } else if (pattern === "cross") {
    for (let x = 2; x < w - 2; x++) if (x !== cx) add(x, cy);
    for (let y = 3; y < h - 5; y++) if (y !== cy) add(cx, y);
  } else if (pattern === "islands") {
    for (let n = 0; n < 6; n++) {
      const x = 1 + pick(w - 3);
      const y = 1 + pick(h - 7);
      add(x, y);
      add(x + 1, y);
      add(x, y + 1);
      add(x + 1, y + 1);
    }
  } else if (pattern === "rooms") {
    for (let y = 0; y < h - 5; y++) if (y !== 2 && y !== 3 && y !== cy + 2) add(cx, y);
    for (let x = 0; x < w; x++) if (x !== 1 && x !== w - 2 && x !== cx) add(x, cy);
  } else if (pattern === "ring") {
    const x0 = 2;
    const x1 = w - 3;
    const y0 = 3;
    const y1 = h - 7;
    for (let x = x0; x <= x1; x++) {
      if (x !== cx) add(x, y0);
      if (x !== cx) add(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      if (y !== (y0 + y1) >> 1) add(x0, y);
      if (y !== (y0 + y1) >> 1) add(x1, y);
    }
  } else if (pattern === "comb") {
    for (let x = 2, k = 0; x < w - 1; x += 3, k++) {
      const len = k % 2 ? 4 : 6;
      for (let y = 0; y < len; y++) add(x, y);
    }
  } else if (pattern === "zigzag") {
    for (let k = 0; k < 4; k++) {
      const y = 2 + k * 3;
      const x0 = k % 2 ? 3 : 1;
      for (let x = x0; x < x0 + w - 5; x++) if (x % 3 !== 0) add(x, y);
    }
  } else if (pattern === "frame") {
    for (let x = 1; x < w - 1; x++) if (Math.abs(x - cx) > 1) (add(x, 1), add(x, h - 6));
    for (let y = 1; y < h - 5; y++) if (Math.abs(y - ((h - 5) >> 1)) > 1) (add(1, y), add(w - 2, y));
  } else if (pattern === "split") {
    // A wall right across: only portals lead to the other side.
    for (let x = 0; x < w; x++) add(x, cy - 1);
  }
}

/** Builds level `index` (0-based) with `salt`; returns a game definition plus the level's own facts. */
export function buildLevel(index, salt) {
  const data = JOURNEY_DATA[index] || { salt: 0, par: [0, 0] };
  if (salt === undefined) salt = data.salt;
  const ch = Math.floor(index / PER_CHAPTER);
  const k = index % PER_CHAPTER;
  const chapter = CHAPTERS[ch];
  const [w, h] = sizeFor(ch);
  const rng = rngFor(`snake-journey-${index}-${salt}`);
  const pick = (n) => Math.floor(rng() * n);
  const cell = (x, y) => y * w + x;
  const cx = (w / 2) | 0;
  const walls = new Set();
  const add = (x, y) => {
    if (x >= 0 && y >= 0 && x < w && y < h) walls.add(cell(x, y));
  };

  // The pattern: the first level of the game is open; then the patterns in a seeded order.
  let pattern = PATTERNS[1 + ((index * 5 + salt * 3 + pick(4)) % (PATTERNS.length - 2))];
  if (index === 0) pattern = "open";
  if (chapter.key === "portal" && k % 2 === 1) pattern = "split";
  wallsFor(pattern, w, h, rng, add);

  // The start: three cells in the bottom middle, heading up, with room ahead.
  const start = [cell(cx, h - 4), cell(cx, h - 3), cell(cx, h - 2)];
  for (let y = h - 9; y < h; y++) for (let x = cx - 1; x <= cx + 1; x++) walls.delete(cell(x, y));

  const used = new Set(start);
  const taken = (c) => walls.has(c) || used.has(c);
  const freeList = () => {
    const out = [];
    for (let c = 0; c < w * h; c++) if (!taken(c)) out.push(c);
    return out;
  };
  const farFree = (minRow, maxRow) => {
    const list = freeList().filter((c) => {
      const y = (c / w) | 0;
      return y >= minRow && y <= maxRow;
    });
    return list.length ? list[pick(list.length)] : -1;
  };

  const cfg = {
    mode: "journey",
    w,
    h,
    wrap: false,
    walls: [],
    portals: [],
    keys: [],
    gates: [],
    hazards: [],
    exit: null,
    snake: { body: start, dir: 0 },
    food: { count: 1, spots: [] },
    goal: { kind: "eat", n: 6 + k * 2 },
    interval: ch < 2 ? 160 : 145,
    seed: (index + 1) * 7919 + salt,
    grace: true,
  };
  const elements = new Set();
  const vault = new Set();
  const wantPortals = chapter.key === "portal" || (chapter.key === "summit" && k % 3 === 0);
  const wantKeys = chapter.key === "vault" || (chapter.key === "summit" && k % 3 === 1);
  const wantStones = chapter.key === "quarry" || chapter.key === "storm" || (chapter.key === "summit" && k % 3 === 2);

  if (wantPortals) {
    elements.add("portals");
    const top = (h >> 1) - 3;
    const pairs = pattern === "split" ? 2 : 1 + (k % 2);
    for (let p = 0; p < pairs; p++) {
      const a = farFree(1, Math.max(1, top));
      if (a >= 0) used.add(a);
      const b = farFree((h >> 1) + 1, h - 6);
      if (b >= 0) used.add(b);
      if (a >= 0 && b >= 0) cfg.portals.push([a, b]);
    }
  }
  if (wantKeys) {
    elements.add("keys");
    // A vault: a box at the top whose doors are gates; the exit (or the food) waits inside.
    const x0 = 1 + pick(Math.max(1, w - 8));
    const x1 = x0 + 5;
    const y1 = 5;
    for (let x = x0; x <= x1; x++) for (let y = 0; y <= y1; y++) (walls.delete(cell(x, y)), vault.add(cell(x, y)));
    for (let x = x0; x <= x1; x++) walls.add(cell(x, y1));
    for (let y = 0; y <= y1; y++) (walls.add(cell(x0, y)), walls.add(cell(x1, y)));
    const door = cell(x0 + 2 + pick(2), y1);
    walls.delete(door);
    cfg.gates.push({ cell: door, colour: "gold" });
    used.add(door);
    if (k >= 3) {
      // A second lock: the door's way in is gated blue too, with its key elsewhere.
      const below = door + w;
      walls.delete(below);
      for (const side of [below - 1, below + 1]) walls.add(side);
      cfg.gates.push({ cell: below, colour: "blue" });
      used.add(below);
    }
    const inside = cell(x0 + 2 + pick(2), 2);
    cfg.exit = inside;
    used.add(inside);
    for (const colour of cfg.gates.map((gt) => gt.colour)) {
      const kc = farFree(8, h - 6);
      if (kc >= 0) {
        cfg.keys.push({ cell: kc, colour });
        used.add(kc);
      }
    }
  }
  if (wantStones) {
    elements.add("stones");
    // Tracks: straight runs of free cells across a row, away from the start.
    const rows = [];
    for (let y = 1; y < h - 8; y++) {
      let run = [];
      for (let x = 0; x <= w; x++) {
        const c = cell(x, y);
        if (x < w && !taken(c)) run.push(c);
        else {
          if (run.length >= 5) rows.push(run);
          run = [];
        }
      }
    }
    const count = Math.min(rows.length, chapter.key === "storm" ? 2 + (k >> 1) : 1 + (k >> 1));
    const chosen = new Set();
    for (let n = 0; n < count; n++) {
      let r = pick(rows.length);
      for (
        let t = 0;
        t < rows.length && (chosen.has(r) || [...chosen].some((o) => Math.abs(rows[o][0] - rows[r][0]) < w * 2));
        t++
      )
        r = (r + 1) % rows.length;
      if (chosen.has(r)) break;
      chosen.add(r);
      const path = rows[r].slice(0, 8);
      for (const c of path) used.add(c);
      cfg.hazards.push({ path, every: ch >= 5 ? 2 : 3, start: pick(path.length) });
    }
  }

  // The goal of the chapter.
  if (chapter.goal === "exit" || (chapter.goal === "eatOrExit" && k % 2 === 0)) {
    if (cfg.exit == null) {
      const e = farFree(0, 2);
      cfg.exit = e;
      used.add(e);
    }
    cfg.goal = { kind: "exit", n: wantKeys ? 2 + (k >> 1) : 4 + k };
    elements.add("exit");
  } else if (chapter.goal === "survive") {
    cfg.goal = { kind: "survive", steps: 140 + k * 25 };
    elements.add("survive");
  } else if (chapter.goal === "order") {
    const n = 4 + k;
    const fixed = [];
    for (let i = 1; i <= n; i++) {
      const c = farFree(0, h - 6);
      if (c < 0) break;
      used.add(c);
      fixed.push({ cell: c, kind: "plum", n: i });
    }
    cfg.food = { count: 0, fixed };
    cfg.goal = { kind: "order", n: fixed.length };
    elements.add("order");
  } else {
    cfg.goal = { kind: "eat", n: 5 + k + (ch > 3 ? 2 : 0) };
  }

  // Where food appears, one after the other: cells the snake can reach, never inside a locked vault.
  if (!cfg.food.fixed) {
    const reach = reachable(w, h, walls, cfg.portals, start[0]);
    const spots = [];
    const free = freeList().filter((c) => !start.includes(c) && !vault.has(c) && reach.has(c));
    for (let n = 0; n < 40 && free.length; n++) {
      const i = pick(free.length);
      spots.push(free[i]);
      free.splice(i, 1);
    }
    cfg.food.spots = spots;
  }

  cfg.walls = Array.from(walls).sort((a, b) => a - b);
  return {
    index,
    id: levelId(index),
    chapter: ch,
    chapterKey: chapter.key,
    news: k === 0 ? chapter.news : null,
    pattern,
    elements: Array.from(elements),
    cfg,
    par: data.par || [0, 0], // [steps or food for two stars, for three stars]
  };
}

/** The cells reachable from `from` over a board's free cells (gates count as open, portals as links). */
function reachable(w, h, walls, portals, from) {
  const twin = new Map();
  for (const [a, b] of portals) twin.set(a, b).set(b, a);
  const seen = new Set([from]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    const x = c % w;
    const y = (c / w) | 0;
    const next = [];
    if (x > 0) next.push(c - 1);
    if (x < w - 1) next.push(c + 1);
    if (y > 0) next.push(c - w);
    if (y < h - 1) next.push(c + w);
    if (twin.has(c)) next.push(twin.get(c));
    for (const n of next) {
      if (walls.has(n) || seen.has(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen;
}

/** Stars for a finished level: one for clearing it, two and three for the level's targets. */
export function journeyStars(level, g) {
  if (!g.won) return 0;
  const [two, three] = level.par;
  if (level.cfg.goal.kind === "survive") return g.eaten >= three ? 3 : g.eaten >= two ? 2 : 1;
  return g.tick <= three ? 3 : g.tick <= two ? 2 : 1;
}

/** A text that is the same for two levels exactly when they are the same level (for the duplicate check). */
export function levelShape(level) {
  const c = level.cfg;
  return JSON.stringify([c.w, c.h, c.walls, c.portals, c.keys, c.gates, c.exit, c.hazards.map((x) => x.path), c.goal]);
}
