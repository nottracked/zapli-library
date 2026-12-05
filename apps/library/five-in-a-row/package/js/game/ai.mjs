// The computer opponent. Given a position it answers with a move, within a time limit set by its strength. Plain
// functions on plain data, so the same code runs in a worker, on the page and in the checks of dev/.
//
// How it plays:
//  - every five points in a line (a "window") is worth something to the side that alone has stones in it, more with
//    more stones; an open three lies in three such windows and a closed one in one, so openness counts by itself;
//  - a stone that wins is played at once, and a five the other side threatens is blocked (it is the only choice);
//  - the stronger levels first look for a win by fours alone (every move a four, every answer forced), then search a
//    few moves ahead (alpha-beta, deeper while time allows) among the most promising points near the stones;
//  - the strongest also leaves out moves after which the other side would win by fours.
import { BLACK, WHITE, EMPTY, DIRS, forbiddenAt, makesFive } from "./rules.mjs";
import { makeRng } from "../core/rng.mjs";

/** The four strengths: search depth, how many points it weighs at the root, its time and its look for fours. */
export const STRENGTHS = [
  { id: "easy", depth: 0, width: 6, ms: 60, vcf: 0, guard: 0 },
  { id: "medium", depth: 2, width: 9, ms: 300, vcf: 2, guard: 0 },
  { id: "hard", depth: 6, width: 12, ms: 700, vcf: 10, guard: 0 },
  { id: "master", depth: 12, width: 14, ms: 1500, vcf: 14, guard: 8 },
];

const V = [0, 2, 24, 300, 4000, 200000]; // a window's worth by how many stones of one side it holds
const WIN = 10000000;
const TIMEOUT = { timeout: true };
const now = () => Date.now();

// ---- the board's geometry, made once per size: every window of five, the windows through each point, and each
// point's neighbours up to two steps away

const GEO = new Map();

function geometry(n) {
  if (GEO.has(n)) return GEO.get(n);
  const flat = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      for (const [dx, dy] of DIRS) {
        const ex = x + 4 * dx;
        const ey = y + 4 * dy;
        if (ex < 0 || ex >= n || ey < 0 || ey >= n) continue;
        for (let k = 0; k < 5; k++) flat.push((y + k * dy) * n + x + k * dx);
      }
  const W = flat.length / 5;
  const lists = Array.from({ length: n * n }, () => []);
  for (let w = 0; w < W; w++) for (let k = 0; k < 5; k++) lists[flat[w * 5 + k]].push(w);
  const near = [];
  for (let i = 0; i < n * n; i++) {
    const x = i % n;
    const y = Math.floor(i / n);
    const list = [];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const px = x + dx;
        const py = y + dy;
        if ((dx || dy) && px >= 0 && py >= 0 && px < n && py < n) list.push(py * n + px);
      }
    near.push(Int16Array.from(list));
  }
  const rng = makeRng(n * 7919 + 17);
  const z1 = new Uint32Array(2 * n * n).map(() => Math.floor(rng() * 4294967296));
  const z2 = new Uint32Array(2 * n * n).map(() => Math.floor(rng() * 4294967296));
  const geo = { n, W, wins: Int16Array.from(flat), cellWins: lists.map((l) => Int16Array.from(l)), near, z1, z2 };
  GEO.set(n, geo);
  return geo;
}

// ---- a position the search changes and restores stone by stone, its window counts kept up to date

class Position {
  constructor(n, rule, cells) {
    this.g = geometry(n);
    this.n = n;
    this.rule = rule;
    this.cells = new Uint8Array(n * n);
    this.cnt = [null, new Uint8Array(this.g.W), new Uint8Array(this.g.W)];
    this.score = [0, 0, 0];
    this.fours = [0, 0, 0];
    this.nb = new Uint8Array(n * n);
    this.stones = 0;
    this.h1 = 0;
    this.h2 = 0;
    for (let i = 0; i < n * n; i++) if (cells[i] === BLACK || cells[i] === WHITE) this.put(i, cells[i]);
  }

  windowOut(w) {
    const b = this.cnt[1][w];
    const wh = this.cnt[2][w];
    if (wh === 0 && b) {
      this.score[1] -= V[b];
      if (b === 4) this.fours[1]--;
    } else if (b === 0 && wh) {
      this.score[2] -= V[wh];
      if (wh === 4) this.fours[2]--;
    }
  }

  windowIn(w) {
    const b = this.cnt[1][w];
    const wh = this.cnt[2][w];
    if (wh === 0 && b) {
      this.score[1] += V[b];
      if (b === 4) this.fours[1]++;
    } else if (b === 0 && wh) {
      this.score[2] += V[wh];
      if (wh === 4) this.fours[2]++;
    }
  }

  put(i, c) {
    const list = this.g.cellWins[i];
    const cc = this.cnt[c];
    for (let k = 0; k < list.length; k++) {
      const w = list[k];
      this.windowOut(w);
      cc[w]++;
      this.windowIn(w);
    }
    this.cells[i] = c;
    const near = this.g.near[i];
    for (let k = 0; k < near.length; k++) this.nb[near[k]]++;
    this.stones++;
    const z = (c - 1) * this.n * this.n + i;
    this.h1 ^= this.g.z1[z];
    this.h2 ^= this.g.z2[z];
  }

  take(i) {
    const c = this.cells[i];
    const list = this.g.cellWins[i];
    const cc = this.cnt[c];
    for (let k = 0; k < list.length; k++) {
      const w = list[k];
      this.windowOut(w);
      cc[w]--;
      this.windowIn(w);
    }
    this.cells[i] = EMPTY;
    const near = this.g.near[i];
    for (let k = 0; k < near.length; k++) this.nb[near[k]]--;
    this.stones--;
    const z = (c - 1) * this.n * this.n + i;
    this.h1 ^= this.g.z1[z];
    this.h2 ^= this.g.z2[z];
  }

  key() {
    return (this.h1 >>> 0) * 2097152 + ((this.h2 >>> 0) & 0x1fffff);
  }

  /** Whether c on the empty point i wins (under "free" any window of five does; the others need a look). */
  fiveOk(i, c) {
    return this.rule === "free" || makesFive(this.cells, this.n, i, c, this.rule);
  }

  /** Whether c may play the empty point i (Black's forbidden points under renju). */
  legal(i, c) {
    return this.rule !== "renju" || c !== BLACK || !forbiddenAt(this.cells, this.n, i);
  }

  /** Every empty point where c wins now. */
  fivePoints(c) {
    if (this.fours[c] === 0) return [];
    const { W, wins } = this.g;
    const mine = this.cnt[c];
    const theirs = this.cnt[3 - c];
    const out = [];
    for (let w = 0; w < W; w++) {
      if (mine[w] !== 4 || theirs[w] !== 0) continue;
      for (let k = 0; k < 5; k++) {
        const i = wins[w * 5 + k];
        if (this.cells[i] === EMPTY && !out.includes(i) && this.fiveOk(i, c)) out.push(i);
      }
    }
    return out;
  }

  /** Every empty point where c makes a four (a window of four of its own and one empty point). */
  fourMoves(c) {
    const { W, wins } = this.g;
    const mine = this.cnt[c];
    const theirs = this.cnt[3 - c];
    const out = [];
    for (let w = 0; w < W; w++) {
      if (mine[w] !== 3 || theirs[w] !== 0) continue;
      for (let k = 0; k < 5; k++) {
        const i = wins[w * 5 + k];
        if (this.cells[i] === EMPTY && !out.includes(i)) out.push(i);
      }
    }
    return out;
  }

  /**
   * The moves worth a look for side s, best first: { win } when s wins at once; { forced, moves } when the other
   * side threatens five (s must block); else { moves, scores, atts } of at most `width` points. `allowed` (a mask)
   * limits the points, for the opening's rules.
   */
  gen(s, width, allowed) {
    const o = 3 - s;
    const cellWins = this.g.cellWins;
    const mine = this.cnt[s];
    const theirs = this.cnt[o];
    const N = this.n * this.n;
    const idx = [];
    const sc = [];
    const at = [];
    let block = null;
    for (let i = 0; i < N; i++) {
      if (this.cells[i] !== EMPTY) continue;
      if (allowed ? !allowed[i] : !this.nb[i]) continue;
      let att = 0;
      let def = 0;
      let f5 = false;
      let o5 = false;
      const list = cellWins[i];
      for (let k = 0; k < list.length; k++) {
        const w = list[k];
        const a = mine[w];
        const d = theirs[w];
        if (d === 0) {
          att += V[a + 1] - V[a];
          if (a === 4) f5 = true;
        }
        if (a === 0) {
          def += V[d + 1] - V[d];
          if (d === 4) o5 = true;
        }
      }
      if (f5 && this.fiveOk(i, s)) return { win: i, moves: [i] };
      if (o5 && this.fiveOk(i, o)) (block || (block = [])).push(i);
      idx.push(i);
      sc.push(att + def * 0.85);
      at.push(att);
    }
    if (block) return { forced: true, moves: block.filter((i) => this.legal(i, s)) };
    const order = idx.map((_, k) => k).sort((a, b) => sc[b] - sc[a]);
    const moves = [];
    const scores = [];
    const atts = [];
    for (const k of order) {
      if (!this.legal(idx[k], s)) continue;
      moves.push(idx[k]);
      scores.push(sc[k]);
      atts.push(at[k]);
      if (moves.length >= width) break;
    }
    return { moves, scores, atts };
  }

  /** The position's worth to side s, which moves next. */
  evaluate(s) {
    const o = 3 - s;
    if (this.fours[s] > 0) return WIN / 2;
    if (this.fours[o] > 1) return -WIN / 4;
    return this.score[s] * 1.15 - this.score[o];
  }
}

// ---- a win by fours: every move of s makes a four, so every answer is forced

function makeCtx(deadline) {
  return { deadline, nodes: 0, out: false, fail: [null, new Map(), new Map()] };
}

function vcf(pos, s, depth, line, ctx) {
  if (ctx.out) return false;
  if ((++ctx.nodes & 255) === 0 && now() > ctx.deadline) {
    ctx.out = true;
    return false;
  }
  const o = 3 - s;
  const mine = pos.fivePoints(s);
  if (mine.length) {
    line.push(mine[0]);
    return true;
  }
  if (depth <= 0) return false;
  const key = pos.key();
  const known = ctx.fail[s].get(key);
  if (known !== undefined && known >= depth) return false;
  const threats = pos.fivePoints(o);
  if (threats.length > 1) return false;
  const cands = threats.length ? threats : pos.fourMoves(s);
  for (const m of cands) {
    if (!pos.legal(m, s)) continue;
    pos.put(m, s);
    let won = false;
    const pts = pos.fivePoints(s);
    if (pts.length && !pos.fivePoints(o).length) {
      if (pts.length >= 2 || !pos.legal(pts[0], o)) {
        won = true;
        line.push(m);
      } else {
        const b = pts[0];
        pos.put(b, o);
        const sub = [];
        if (vcf(pos, s, depth - 1, sub, ctx)) {
          won = true;
          line.push(m, b, ...sub);
        }
        pos.take(b);
      }
    }
    pos.take(m);
    if (won) return true;
    if (ctx.out) return false;
  }
  ctx.fail[s].set(key, depth);
  return false;
}

/**
 * The shortest win by fours for side s, at most `maxDepth` fours before the five: { depth, line } (the line holds
 * the moves of both sides in turn, the five last, or the four that makes two fives last), or null.
 */
export function solveFours(n, rule, cells, s, maxDepth = 8, ms = 3000) {
  const pos = new Position(n, rule, cells);
  const ctx = makeCtx(now() + ms);
  for (let d = 0; d <= maxDepth; d++) {
    const line = [];
    if (vcf(pos, s, d, line, ctx)) return { depth: d, line };
    if (ctx.out) return null;
  }
  return null;
}

// ---- the search

function negamax(pos, s, depth, alpha, beta, ply, st) {
  if ((++st.nodes & 511) === 0 && now() > st.deadline) throw TIMEOUT;
  const gen = pos.gen(s, depth >= 3 ? st.wide : st.narrow);
  if (gen.win !== undefined) return WIN - ply;
  if (!gen.moves.length) return gen.forced ? -(WIN - ply - 1) : 0;
  if ((depth <= 0 && !gen.forced) || ply >= 30) return pos.evaluate(s);
  // A forced block costs no depth, so threats are followed to their end.
  const next = gen.forced ? depth : depth - 1;
  let best = -Infinity;
  for (const m of gen.moves) {
    pos.put(m, s);
    const v = -negamax(pos, 3 - s, next, -beta, -alpha, ply + 1, st);
    pos.take(m);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

/** Searches the candidate moves deeper and deeper until the time is up; returns { move, score, depth, scores }. */
function deepen(pos, s, cands, maxDepth, level, deadline) {
  const st = {
    deadline,
    nodes: 0,
    wide: Math.max(6, level.width - 3),
    narrow: Math.max(5, level.width - 5),
  };
  let best = cands[0];
  let bestScore = -Infinity;
  let reached = 0;
  const scores = new Map();
  const list = cands.slice();
  try {
    for (let d = 1; d <= maxDepth; d++) {
      let alpha = -Infinity;
      let iterBest = list[0];
      let iterScore = -Infinity;
      const iterScores = new Map();
      for (const m of list) {
        pos.put(m, s);
        const v = -negamax(pos, 3 - s, d - 1, -Infinity, -alpha, 1, st);
        pos.take(m);
        iterScores.set(m, v);
        if (v > iterScore) {
          iterScore = v;
          iterBest = m;
        }
        if (v > alpha) alpha = v;
      }
      best = iterBest;
      bestScore = iterScore;
      reached = d;
      for (const [m, v] of iterScores) scores.set(m, v);
      list.sort((a, b) => scores.get(b) - scores.get(a));
      if (Math.abs(iterScore) >= WIN / 2) break; // won or lost either way: no need to look deeper
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
  }
  return { move: best, score: bestScore, depth: reached, scores, nodes: st.nodes };
}

/**
 * The computer's move. `req`: n, rule, cells (the board as an array), toMove (1 Black, 2 White), level (0 to 3),
 * seed (for its small variety), ms (a time limit other than the level's), allowed (the points the opening allows,
 * when it limits them). Returns { move, why, ms, depth }.
 */
export function chooseMove(req) {
  const t0 = now();
  const level = STRENGTHS[req.level] || STRENGTHS[1];
  const deadline = t0 + (req.ms || level.ms);
  const n = req.n;
  const s = req.toMove;
  const pos = new Position(n, req.rule, req.cells);
  const rng = makeRng(((req.seed >>> 0) ^ Math.imul(pos.stones + 1, 2654435761)) >>> 0);
  let allowed = null;
  if (Array.isArray(req.allowed)) {
    allowed = new Uint8Array(n * n);
    for (const i of req.allowed) allowed[i] = 1;
  }
  let depth = 0;
  const done = (move, why) => ({ move, why, ms: Math.round(now() - t0), depth });
  const centre = ((n * n) / 2) | 0;

  if (pos.stones === 0 && (!allowed || allowed[centre])) return done(centre, "centre");
  const gen = pos.gen(s, 40, allowed);
  if (gen.win !== undefined) return done(gen.win, "five");
  if (gen.forced && gen.moves.length) return done(gen.moves[0], "block");
  if (!gen.moves.length) {
    // Nothing near the stones (or every block is forbidden): any point it may play.
    for (let i = 0; i < n * n; i++)
      if (pos.cells[i] === EMPTY && (!allowed || allowed[i]) && pos.legal(i, s)) return done(i, "any");
    return done(-1, "none");
  }

  if (level.vcf) {
    // The shortest win by fours first, so the computer finishes as soon as it can.
    const ctx = makeCtx(t0 + (req.ms || level.ms) * 0.3);
    for (let d = 1; d <= level.vcf && !ctx.out; d++) {
      const line = [];
      if (vcf(pos, s, d, line, ctx)) return done(line[0], "fours");
    }
  }

  if (level.depth === 0) {
    // The easiest level weighs only the next stone, and now and then looks at its own chances alone.
    const k = Math.min(gen.moves.length, level.width);
    if (rng() < 0.3) {
      let bi = 0;
      for (let j = 1; j < k; j++) if (gen.atts[j] > gen.atts[bi]) bi = j;
      return done(gen.moves[bi], "own");
    }
    const weights = [6, 3, 2, 1, 1, 1].slice(0, k);
    let r = rng() * weights.reduce((a, b) => a + b, 0);
    for (let j = 0; j < k; j++) {
      r -= weights[j];
      if (r < 0) return done(gen.moves[j], "pick");
    }
    return done(gen.moves[0], "pick");
  }

  let cands = gen.moves.slice(0, level.width);
  if (level.guard) {
    const safe = [];
    const ctx = makeCtx(t0 + (req.ms || level.ms) * 0.55);
    for (const m of cands) {
      pos.put(m, s);
      const lost = !ctx.out && vcf(pos, 3 - s, level.guard, [], ctx);
      pos.take(m);
      if (!lost) safe.push(m);
    }
    if (safe.length) cands = safe;
  }
  const r = deepen(pos, s, cands, level.depth, level, deadline);
  depth = r.depth;
  let move = r.move;
  if (level.id === "medium" && r.depth >= 1 && Math.abs(r.score) < WIN / 2) {
    // A little variety: any move nearly as good as the best.
    const near = cands.filter((m) => r.scores.has(m) && r.scores.get(m) >= r.score - Math.abs(r.score) * 0.04 - 20);
    if (near.length) move = near[Math.floor(rng() * near.length)];
  }
  return done(move, "search");
}

// ---- the swap opening

const SWAP_SHAPES = [
  [
    [0, 0],
    [1, -1],
    [1, 1],
  ],
  [
    [0, 0],
    [0, -1],
    [2, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [-1, 2],
  ],
  [
    [0, 0],
    [-1, -1],
    [2, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, -2],
  ],
  [
    [0, 0],
    [2, 0],
    [0, 2],
  ],
];

/** Three stones (black, white, black) near the centre for the computer to open a swap game with. */
export function swapOpening(n, seed) {
  const rng = makeRng(seed >>> 0);
  const shape = SWAP_SHAPES[Math.floor(rng() * SWAP_SHAPES.length)];
  const fx = rng() < 0.5 ? -1 : 1;
  const fy = rng() < 0.5 ? -1 : 1;
  const turn = rng() < 0.5;
  const c = (n - 1) / 2;
  return shape.map(([x, y]) => {
    const a = turn ? y * fy : x * fx;
    const b = turn ? x * fx : y * fy;
    return (c + b) * n + (c + a);
  });
}

/** The colour the computer takes after the other side opened a swap game: White when White stands well. */
export function chooseSide(req) {
  const pos = new Position(req.n, req.rule, req.cells);
  const gen = pos.gen(WHITE, 8);
  if (gen.win !== undefined) return WHITE;
  if (!gen.moves.length) return BLACK;
  const r = deepen(pos, WHITE, gen.moves, 2, STRENGTHS[1], now() + 250);
  return r.score >= 0 ? WHITE : BLACK;
}

/** One request of the page: { kind: "move" | "side" | "opening", … }. */
export function answer(req) {
  if (req.kind === "side") return { side: chooseSide(req) };
  if (req.kind === "opening") return { moves: swapOpening(req.n, req.seed) };
  return chooseMove(req);
}
