// The computer opponent: an alpha-beta search that goes deeper while its time and its count of positions last, with
// a table of positions already seen, captures searched to their end, and a judgement of a position by its pieces,
// how far the men have come, the back row they guard and the centre they hold. The weaker strengths look less far
// and sometimes pick a worse move on purpose; the strongest looks as far as its time allows. Each answer is decided
// by its seed, so a game can be played again move for move.
//
// It also proves practice positions: a search of the pieces won or lost alone, by both sides' best play.
import { legalMoves, make, unmake, ruleset, count, geometry, rowOf, colOf } from "./rules.mjs";

/** The four strengths: how deep, how many positions and how long they may look, and how often they slip. */
export const LEVELS = [
  { depth: 2, nodes: 4000, ms: 250, slip: 0.35, margin: 90 },
  { depth: 4, nodes: 30000, ms: 450, slip: 0.08, margin: 30 },
  { depth: 5, nodes: 50000, ms: 500, slip: 0, margin: 0 },
  { depth: 64, nodes: 3000000, ms: 1800, slip: 0, margin: 0 },
];

export const WIN = 100000;

/** Repeatable randomness from a seed (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- judging a position

const tables = {};
function weights(rules) {
  if (tables[rules.id]) return tables[rules.id];
  const n = rules.n;
  const geo = geometry(n);
  const king = rules.flying ? (n === 10 ? 320 : 300) : 165;
  // Per square, for a light man (a dark man reads the square turned round): how far it has come, its place.
  const man = new Int16Array(n * n);
  const kingAt = new Int16Array(n * n);
  for (const sq of geo.squares) {
    const r = rowOf(sq, n);
    const c = colOf(sq, n);
    const advance = n - 1 - r; // 0 on the light back row
    let v = advance * 3 + (advance >= n - 3 ? (advance - (n - 4)) * 6 : 0);
    if (c >= 2 && c <= n - 3 && r >= 2 && r <= n - 3) v += 4;
    if (c === 0 || c === n - 1) v -= 3;
    man[sq] = v;
    const cd = Math.abs(c - (n - 1) / 2) + Math.abs(r - (n - 1) / 2);
    kingAt[sq] = Math.round(10 - cd * 2);
  }
  tables[rules.id] = { king, man, kingAt, geo };
  return tables[rules.id];
}

/** The position judged for the side to move, in hundredths of a man. */
export function evaluate(b, side, rules) {
  const n = rules.n;
  const w = weights(rules);
  const sqs = w.geo.squares;
  let light = 0;
  let dark = 0;
  let lp = 0;
  let dp = 0;
  let lBack = 0;
  let dBack = 0;
  let lk = 0;
  let dk = 0;
  const last = n * n - 1;
  for (let i = 0; i < sqs.length; i++) {
    const sq = sqs[i];
    const p = b[sq];
    if (!p) continue;
    if (p === 1) {
      light += 100 + w.man[sq];
      lp++;
      if (sq >= n * (n - 1)) lBack++;
    } else if (p === -1) {
      dark += 100 + w.man[last - sq];
      dp++;
      if (sq < n) dBack++;
    } else if (p === 2) {
      light += w.king + w.kingAt[sq];
      lp++;
      lk++;
    } else {
      dark += w.king + w.kingAt[sq];
      dp++;
      dk++;
    }
  }
  const pieces = lp + dp;
  // The back row guards against crowning while the board is full.
  if (pieces > 10) {
    light += lBack * 7;
    dark += dBack * 7;
  }
  let score = light - dark;
  // Ahead, trade down: the lead counts for more as the board empties.
  const start = rules.rows * (n / 2) * 2;
  if (score > 60) score += Math.round(((start - pieces) * Math.min(score, 600)) / 60);
  else if (score < -60) score -= Math.round(((start - pieces) * Math.min(-score, 600)) / 60);
  // In the ending the side with more kings closes in on the other side's pieces.
  if (pieces <= 8 && lk + dk && Math.abs(lp - dp) >= 1) {
    const strong = lp > dp ? 1 : -1;
    let near = 0;
    for (let i = 0; i < sqs.length; i++) {
      const s = sqs[i];
      if (b[s] !== 2 * strong) continue;
      for (let j = 0; j < sqs.length; j++) {
        const t = sqs[j];
        if (b[t] * strong < 0) {
          const d = Math.max(Math.abs(rowOf(s, n) - rowOf(t, n)), Math.abs(colOf(s, n) - colOf(t, n)));
          near += 14 - d * 2;
        }
      }
    }
    score += strong * near;
  }
  return side > 0 ? score : -score;
}

// ---- hashing positions

const ZOBRIST = (() => {
  const r = rng(0x5eed1234);
  const z = { a: [], b: [] };
  for (let k = 0; k < 4 * 100 + 1; k++) {
    z.a.push((r() * 4294967296) | 0);
    z.b.push((r() * 4294967296) | 0);
  }
  return z;
})();
const PIECE_INDEX = { 1: 0, 2: 1, "-1": 2, "-2": 3 };

function hashOf(b, side, sqs) {
  let h1 = side > 0 ? ZOBRIST.a[400] : 0;
  let h2 = side > 0 ? ZOBRIST.b[400] : 0;
  for (let i = 0; i < sqs.length; i++) {
    const p = b[sqs[i]];
    if (p) {
      const k = PIECE_INDEX[p] * 100 + sqs[i];
      h1 ^= ZOBRIST.a[k];
      h2 ^= ZOBRIST.b[k];
    }
  }
  return [h1 >>> 0, h2 | 0];
}

const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS;
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;

function createTable() {
  return {
    check: new Int32Array(TT_SIZE),
    depth: new Int8Array(TT_SIZE).fill(-1),
    flag: new Uint8Array(TT_SIZE),
    score: new Int32Array(TT_SIZE),
    best: new Int16Array(TT_SIZE).fill(-1),
  };
}

class Stop extends Error {}

// ---- the search

/**
 * Searches a position: { move (an entry of legalMoves), score, depth (the last depth searched in full), nodes,
 * scores (per move at the root, for the weaker strengths) }.
 * opts: { depth, nodes, ms, all (score every root move), now (a clock) }.
 */
export function search(pos, rules, opts) {
  const b = Int8Array.from(pos.b);
  const sqs = geometry(rules.n).squares;
  const now = opts.now || (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const t0 = now();
  const limitNodes = opts.nodes || 1e9;
  const limitMs = opts.ms || 1e9;
  const tt = createTable();
  const killers = [];
  const historyScore = new Int32Array(100 * 100);
  let nodes = 0;

  function tick() {
    nodes++;
    if (nodes > limitNodes) throw new Stop();
    if ((nodes & 255) === 0 && now() - t0 > limitMs * 0.96) throw new Stop();
  }

  function order(moves, ttBest, ply) {
    const k = killers[ply];
    const keyed = moves.map((m, i) => {
      let s = 0;
      if (i === ttBest) s = 1e9;
      else if (m.caps.length) s = 1e6 + m.caps.length * 1000;
      else {
        if (k && k.from === m.from && k.to === m.to) s = 5e5;
        s += historyScore[m.from * 100 + m.to];
        if (m.crown) s += 4e5;
      }
      return { m, i, s };
    });
    keyed.sort((x, y) => y.s - x.s);
    return keyed;
  }

  function negamax(side, depth, alpha, beta, ply) {
    tick();
    const moves = legalMoves({ b, side }, rules);
    if (!moves.length) return -WIN + ply;
    const forced = moves[0].caps.length > 0;
    if (depth <= 0 && !forced) return evaluate(b, side, rules);
    if (ply > 120) return evaluate(b, side, rules);
    const [h1, h2] = hashOf(b, side, sqs);
    const slot = h1 & (TT_SIZE - 1);
    let ttBest = -1;
    if (tt.check[slot] === h2 && tt.depth[slot] >= 0) {
      ttBest = tt.best[slot];
      if (tt.depth[slot] >= depth && ttBest < moves.length) {
        const s = tt.score[slot];
        const f = tt.flag[slot];
        if (f === EXACT) return s;
        if (f === LOWER && s >= beta) return s;
        if (f === UPPER && s <= alpha) return s;
      }
    }
    // A single legal move or a capture costs no depth, so forced lines are seen to their end.
    const next = moves.length === 1 || forced ? depth - (depth > 0 && forced && moves.length > 1 ? 1 : 0) : depth - 1;
    const a0 = alpha;
    let best = -Infinity;
    let bestIndex = 0;
    for (const { m, i } of order(moves, ttBest, ply)) {
      const u = make(b, m);
      const s = -negamax(-side, next, -beta, -alpha, ply + 1);
      unmake(b, m, u);
      if (s > best) {
        best = s;
        bestIndex = i;
      }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (!m.caps.length) {
          killers[ply] = m;
          historyScore[m.from * 100 + m.to] += depth * depth;
        }
        break;
      }
    }
    tt.check[slot] = h2;
    tt.depth[slot] = Math.max(0, Math.min(100, depth));
    tt.score[slot] = best;
    tt.best[slot] = bestIndex;
    tt.flag[slot] = best <= a0 ? UPPER : best >= beta ? LOWER : EXACT;
    return best;
  }

  const rootMoves = legalMoves({ b, side: pos.side }, rules);
  if (!rootMoves.length) return { move: null, score: -WIN, depth: 0, nodes: 0, scores: [] };
  if (rootMoves.length === 1 && !opts.all) return { move: rootMoves[0], score: 0, depth: 0, nodes: 0, scores: [0] };
  let bestMove = rootMoves[0];
  let bestScore = 0;
  let done = 0;
  let scores = rootMoves.map(() => 0);
  const maxDepth = opts.depth || 64;
  try {
    for (let d = 1; d <= maxDepth; d++) {
      let alpha = -Infinity;
      const ordered = rootMoves
        .map((m, i) => ({ m, i }))
        .sort((x, y) => (x.m === bestMove ? -1 : y.m === bestMove ? 1 : scores[y.i] - scores[x.i]));
      const these = rootMoves.map(() => -Infinity);
      let iterBest = null;
      let iterScore = -Infinity;
      for (const { m, i } of ordered) {
        const u = make(b, m);
        // With `all`, each move gets its true score; else a move only has to beat the best so far.
        const s = -negamax(-pos.side, d - 1, opts.all ? -Infinity : -Infinity, opts.all ? Infinity : -alpha, 1);
        unmake(b, m, u);
        these[i] = s;
        if (s > iterScore) {
          iterScore = s;
          iterBest = m;
        }
        if (s > alpha) alpha = s;
      }
      bestMove = iterBest;
      bestScore = iterScore;
      scores = these;
      done = d;
      if (Math.abs(bestScore) > WIN - 500) break;
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
  }
  return { move: bestMove, score: bestScore, depth: done, nodes, scores };
}

/**
 * The computer's answer to a request from the page (or the worker): { b (an array), side, rules (an id), level,
 * seed } gives { path, caps, score, depth, nodes, ms }; with `quick`, a hint's shorter look.
 */
export function answer(req) {
  if (!req || !req.b) return { error: "no position" };
  const rules = ruleset(req.rules);
  const pos = { b: Int8Array.from(req.b), side: req.side };
  const level = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, req.level | 0))];
  const t0 = Date.now();
  const opts = { depth: level.depth, nodes: level.nodes, ms: req.ignoreTime ? 1e9 : req.ms || level.ms };
  if (req.nodes) opts.nodes = req.nodes;
  const weak = level.slip > 0 || level.margin > 0;
  const r = search(pos, rules, Object.assign(opts, { all: weak }));
  if (!r.move) return { path: null, caps: null, score: r.score, depth: 0, nodes: r.nodes, ms: Date.now() - t0 };
  let move = r.move;
  if (weak) {
    const moves = legalMoves(pos, rules);
    const rand = rng((req.seed >>> 0) + 17);
    if (rand() < level.slip) move = moves[Math.floor(rand() * moves.length)];
    else {
      const best = Math.max(...r.scores);
      // A won position is never thrown away on purpose: the margin applies only to ordinary scores.
      const near = moves.filter((m, i) => r.scores[i] >= best - (Math.abs(best) > WIN - 500 ? 0 : level.margin));
      move = near[Math.floor(rand() * near.length)] || r.move;
    }
  }
  return { path: move.path, caps: move.caps, score: r.score, depth: r.depth, nodes: r.nodes, ms: Date.now() - t0 };
}

// ---- practice positions

/** The solver's lead in pieces over the other side. */
export function lead(b, solver) {
  const c = count(b);
  return solver > 0 ? c.light - c.dark : c.dark - c.light;
}

/**
 * How many pieces the solver gains, by both sides' best play, within `depth` moves (captures always played out):
 * the lead at the end minus `start`. A side left without a move counts as a gain of 99 or a loss of 99.
 */
export function gainValue(b, side, rules, solver, start, depth, alpha = -1000, beta = 1000) {
  const moves = legalMoves({ b, side }, rules);
  if (!moves.length) return side === solver ? -99 : 99;
  if ((depth <= 0 && !moves[0].caps.length) || depth < -30) return lead(b, solver) - start;
  const max = side === solver;
  let best = max ? -1000 : 1000;
  for (const m of moves) {
    const u = make(b, m);
    const v = gainValue(b, -side, rules, solver, start, depth - 1, alpha, beta);
    unmake(b, m, u);
    if (max) {
      if (v > best) best = v;
      if (best > alpha) alpha = best;
    } else {
      if (v < best) best = v;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

/** Each legal move's gain for the side to move (the solver), with `depth` moves of both sides after it. */
export function gainsByMove(pos, rules, depth) {
  const b = Int8Array.from(pos.b);
  const start = lead(b, pos.side);
  return legalMoves(pos, rules).map((m) => {
    const u = make(b, m);
    const v = gainValue(b, -pos.side, rules, pos.side, start, depth - 1);
    unmake(b, m, u);
    return { move: m, gain: v };
  });
}

/**
 * A step of a practice position, for the page: after the solver's move, does the win still stand within the moves
 * left, and what is the other side's best defence? Request { b, side (the defender to move), rules, solver, start,
 * goal, depth } gives { holds, reply: { path, caps } | null }.
 */
export function defend(req) {
  const rules = ruleset(req.rules);
  const b = Int8Array.from(req.b);
  const side = req.side;
  const moves = legalMoves({ b, side }, rules);
  const now = lead(b, req.solver) - req.start;
  if (!moves.length) return { holds: true, reply: null };
  let best = null;
  let bestV = Infinity;
  for (const m of moves) {
    const u = make(b, m);
    const v = gainValue(b, -side, rules, req.solver, req.start, Math.max(0, req.depth - 1));
    unmake(b, m, u);
    // The defence that gives away least, and among equals the one that takes most now.
    if (v < bestV || (v === bestV && best && m.caps.length > best.caps.length)) {
      bestV = v;
      best = m;
    }
  }
  return {
    holds: bestV >= req.goal || (now >= req.goal && !moves[0].caps.length),
    value: bestV,
    reply: { path: best.path, caps: best.caps },
  };
}
