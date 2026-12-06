// One game as plain JSON, so it is saved after every move and read back exactly: the rule set, who plays, the start
// position, the moves made (each its path and the squares it took), the moves taken back that Redo can play again,
// a capture the player has begun but not finished (its squares so far), and the result.
//
// Against the computer, Undo takes back the player's last move together with the computer's answers to it, and
// Redo plays both again; with two players, each Undo and Redo is one move.
import * as R from "./rules.mjs";

export const MODES = ["ai", "duo", "practice"];

function startOf(rules, start) {
  if (start && Array.isArray(start.b) && start.b.length === rules.n * rules.n) {
    return { b: start.b.map((v) => Math.max(-2, Math.min(2, v | 0))), side: start.side === R.DARK ? R.DARK : R.LIGHT };
  }
  const p = R.initial(rules);
  return { b: Array.from(p.b), side: p.side };
}

/** A new game: { rules, mode, level (0–3), human (the colour the player has against the computer), start, … }. */
export function createGame(o = {}) {
  const rules = R.ruleset(o.rules);
  const mode = MODES.includes(o.mode) ? o.mode : "ai";
  return {
    v: 1,
    rules: rules.id,
    mode,
    level: Math.max(0, Math.min(3, o.level | 0)),
    human: o.human === R.DARK ? R.DARK : R.LIGHT,
    started: o.started || Date.now(),
    start: startOf(rules, o.start),
    moves: [],
    redo: [],
    pending: null,
    result: null,
    seconds: 0,
    undos: 0,
    hints: 0,
    offered: -1,
    practice: o.practice || null,
  };
}

// ---- the moves replayed

const lines = new WeakMap();

function sameMove(saved, m) {
  if (saved.path.length !== m.path.length || saved.caps.length !== m.caps.length) return false;
  for (let i = 0; i < m.path.length; i++) if (saved.path[i] !== m.path[i]) return false;
  const a = saved.caps.slice().sort((x, y) => x - y);
  const b = m.caps.slice().sort((x, y) => x - y);
  return a.every((v, i) => v === b[i]);
}

/** The game's positions from the start (one more than its moves) and its moves as full move objects. */
export function line(g) {
  const sig = `${g.rules}|${g.start.side}|${g.start.b.join("")}|${g.moves.map((m) => m.path.join(".")).join("|")}`;
  const cached = lines.get(g);
  if (cached && cached.sig === sig) return cached;
  const rules = R.ruleset(g.rules);
  let pos = { b: Int8Array.from(g.start.b), side: g.start.side };
  const positions = [pos];
  const moves = [];
  for (const saved of g.moves) {
    const m = R.legalMoves(pos, rules, true).find((x) => sameMove(saved, x));
    if (!m) break;
    moves.push(m);
    pos = R.play(pos, m);
    positions.push(pos);
  }
  const out = { sig, positions, moves };
  lines.set(g, out);
  return out;
}

export const rulesOf = (g) => R.ruleset(g.rules);
export const position = (g) => {
  const l = line(g);
  return l.positions[l.positions.length - 1];
};
/** The position after the first k moves. */
export const positionAt = (g, k) => line(g).positions[Math.max(0, Math.min(k, g.moves.length))];
/** The legal moves now, every path of a capture kept. */
export const legal = (g) => R.legalMoves(position(g), rulesOf(g), true);
export const sideToMove = (g) => position(g).side;
/** The colour that made the k-th move (from 0). */
export const moverAt = (g, k) => positionAt(g, k).side;

/** Whose turn it is: "human", "ai" or "none" when the game is over. */
export function actor(g) {
  if (g.result) return "none";
  if (g.mode === "duo") return "human";
  return sideToMove(g) === g.human ? "human" : "ai";
}

/** The moves that go on from the squares of a capture begun (all legal moves when none is begun). */
export function pendingMoves(g) {
  const all = legal(g);
  const p = g.pending;
  if (!p || !p.length) return all;
  return all.filter((m) => p.every((sq, i) => m.path[i] === sq));
}

/**
 * Plays a move (a legal move object, or { path, caps } of one). Keeps Redo when the move is the one Redo would
 * play. Returns the result when the game ended, else null.
 */
export function play(g, move) {
  if (g.result) return g.result;
  const m = legal(g).find((x) => sameMove(move, x));
  if (!m) throw new Error("not a legal move");
  const top = g.redo[g.redo.length - 1];
  if (top && sameMove(top, m)) g.redo.pop();
  else g.redo = [];
  g.moves.push({ path: m.path.slice(), caps: m.caps.slice() });
  g.pending = null;
  const l = line(g);
  g.result = R.outcome(l.positions, l.moves, rulesOf(g));
  return g.result;
}

/**
 * One step of a move the player makes square by square: `path` is the piece's square and the squares it has
 * landed on so far, the last one just tapped. Returns { done: move } when that completes a move (the caller plays
 * it), { more: true } when a capture goes on from there (kept as the game's capture begun), or null when no legal
 * move goes that way. A tap on the last square of a capture plays it at once when only one capture (or captures
 * alike) ends there.
 */
export function stepTo(g, path) {
  const all = legal(g);
  const going = all.filter((m) => m.path.length >= path.length && path.every((sq, i) => m.path[i] === sq));
  if (going.length) {
    const finished = going.find((m) => m.path.length === path.length);
    if (finished) return { done: finished };
    g.pending = path.slice();
    return { more: true };
  }
  const head = path.slice(0, -1);
  const sq = path[path.length - 1];
  const ends = all.filter((m) => m.to === sq && head.every((s, i) => m.path[i] === s));
  if (ends.length && ends.every((m) => R.moveKey(m) === R.moveKey(ends[0]))) return { done: ends[0] };
  return null;
}

/** Undo: a capture begun steps back one square; else a move (with two players) or the player's last move and the
 * computer's answers. Returns whether anything was taken back. */
export function undo(g) {
  if (g.pending && g.pending.length) {
    g.pending = g.pending.length > 2 ? g.pending.slice(0, -1) : null;
    return true;
  }
  if (!g.moves.length) return false;
  if (g.result && g.mode === "ai") return false;
  let k = g.moves.length - 1;
  if (g.mode !== "duo") {
    while (k >= 0 && moverAt(g, k) !== g.human) k--;
    if (k < 0) return false;
  }
  const taken = g.moves.splice(k);
  for (let i = taken.length - 1; i >= 0; i--) g.redo.push(taken[i]);
  g.result = null;
  g.undos++;
  return true;
}

export const canUndo = (g) =>
  Boolean(
    (g.pending && g.pending.length) ||
    (g.moves.length &&
      !(g.result && g.mode === "ai") &&
      (g.mode === "duo" || g.moves.some((m, k) => moverAt(g, k) === g.human))),
  );
export const canRedo = (g) => !g.result && g.redo.length > 0 && !(g.pending && g.pending.length);

/** Redo: the next move taken back, and against the computer its answers too. Returns the moves played. */
export function redo(g) {
  if (!canRedo(g)) return [];
  const played = [];
  const once = () => {
    const m = g.redo[g.redo.length - 1];
    const full = legal(g).find((x) => sameMove(m, x));
    if (!full) {
      g.redo = [];
      return false;
    }
    play(g, full);
    played.push(full);
    return true;
  };
  if (!once()) return played;
  while (g.mode !== "duo" && !g.result && actor(g) === "ai" && g.redo.length) if (!once()) break;
  return played;
}

/** The side gives up: the other side wins. */
export function resign(g, side) {
  if (g.result) return;
  g.pending = null;
  g.result = { winner: -side, why: "resign" };
}

/** Both sides agree to a draw. */
export function agreeDraw(g) {
  if (g.result) return;
  g.pending = null;
  g.result = { winner: 0, why: "agreed" };
}

/** The moves as a list for people: { k (from 0), side, name, caps }. */
export function moveList(g) {
  const rules = rulesOf(g);
  const l = line(g);
  return l.moves.map((m, k) => ({ k, side: l.positions[k].side, name: R.moveName(m, rules), caps: m.caps.length }));
}

/** Pieces captured so far by each side: { light, dark } (light's taken pieces are dark ones). */
export function capturedSoFar(g, k = g.moves.length) {
  const rules = rulesOf(g);
  const total = R.count(Int8Array.from(g.start.b));
  const now = R.count(positionAt(g, k).b);
  void rules;
  return { light: total.dark - now.dark, dark: total.light - now.light };
}

// ---- saving

function cleanMove(m, size) {
  if (!m || !Array.isArray(m.path) || !Array.isArray(m.caps)) return null;
  const ok = (v) => Number.isInteger(v) && v >= 0 && v < size;
  if (m.path.length < 2 || !m.path.every(ok) || !m.caps.every(ok)) return null;
  return { path: m.path.slice(), caps: m.caps.slice() };
}

/** A saved game read back with care: anything that does not fit is dropped, an unreadable game is null. */
export function normGame(raw) {
  if (!raw || typeof raw !== "object" || !R.RULESETS[raw.rules]) return null;
  const rules = R.ruleset(raw.rules);
  const size = rules.n * rules.n;
  const g = createGame({
    rules: rules.id,
    mode: raw.mode,
    level: raw.level,
    human: raw.human,
    started: Number(raw.started) || Date.now(),
    start: raw.start,
    practice: raw.practice && typeof raw.practice === "object" ? raw.practice : null,
  });
  const moves = Array.isArray(raw.moves) ? raw.moves.map((m) => cleanMove(m, size)) : [];
  // Moves that no longer replay are cut off where the first one fails.
  for (const m of moves) {
    if (!m) break;
    const full = legal(g).find((x) => sameMove(m, x));
    if (!full) break;
    g.moves.push(m);
    if (R.outcome(line(g).positions, line(g).moves, rules)) break;
  }
  const redo = Array.isArray(raw.redo) ? raw.redo.map((m) => cleanMove(m, size)).filter(Boolean) : [];
  g.redo = redo.slice(-400);
  g.seconds = Math.max(0, Number(raw.seconds) || 0);
  g.undos = Math.max(0, raw.undos | 0);
  g.hints = Math.max(0, raw.hints | 0);
  g.offered = Number.isInteger(raw.offered) ? raw.offered : -1;
  const l = line(g);
  const natural = R.outcome(l.positions, l.moves, rules);
  if (natural) g.result = natural;
  else if (
    raw.result &&
    (raw.result.why === "resign" ||
      raw.result.why === "agreed" ||
      raw.result.why === "solved" ||
      raw.result.why === "missed")
  ) {
    g.result = { winner: [1, -1, 0].includes(raw.result.winner) ? raw.result.winner : 0, why: raw.result.why };
  }
  if (Array.isArray(raw.pending) && raw.pending.length >= 2 && !g.result) {
    const p = raw.pending.filter((v) => Number.isInteger(v));
    if (legal(g).some((m) => m.caps.length && m.path.length > p.length && p.every((sq, i) => m.path[i] === sq)))
      g.pending = p;
  }
  return g;
}

/** The game as JSON-ready data (what the store keeps). */
export function snapshot(g) {
  return {
    v: 1,
    rules: g.rules,
    mode: g.mode,
    level: g.level,
    human: g.human,
    started: g.started,
    start: { b: g.start.b.slice(), side: g.start.side },
    moves: g.moves.map((m) => ({ path: m.path.slice(), caps: m.caps.slice() })),
    redo: g.redo.map((m) => ({ path: m.path.slice(), caps: m.caps.slice() })),
    pending: g.pending ? g.pending.slice() : null,
    result: g.result ? Object.assign({}, g.result) : null,
    seconds: Math.round(g.seconds),
    undos: g.undos,
    hints: g.hints,
    offered: g.offered,
    practice: g.practice ? Object.assign({}, g.practice) : null,
  };
}

/** What the computer needs to answer (a request for the worker). */
export function aiRequest(g, level, seed) {
  const pos = position(g);
  return { b: Array.from(pos.b), side: pos.side, rules: g.rules, level, seed };
}
