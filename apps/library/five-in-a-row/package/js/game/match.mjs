// One game as plain JSON: its settings, the stones placed before it (a puzzle's position), and the moves in order.
// Colours alternate, starting with `first` (Black, except in a puzzle where White is to move). The board is never
// stored: it is rebuilt from the moves, so a saved game can always be checked move by move when it is read back.
//
// Modes: "ai" (against the computer), "duo" (two people on one phone) and "puzzle" (find the win; the computer
// answers each four with the one block it allows).
import {
  BLACK,
  WHITE,
  EMPTY,
  SIZES,
  RULES,
  OPENINGS,
  other,
  winningLine,
  forbiddenAt,
  openingAllows,
} from "./rules.mjs";

export const MODES = ["ai", "duo", "puzzle"];
export const LEVEL_COUNT = 4;

/**
 * A new game. `o`: mode, level (0 to 3), n, rule, opening, human (the player's colour against the computer; with
 * the swap opening the colour they open with), setup ({ b: [cells], w: [cells] } for a puzzle), first, puzzle (its
 * id), started (a time stamp).
 */
export function createGame(o) {
  const mode = MODES.includes(o.mode) ? o.mode : "ai";
  const g = {
    v: 1,
    mode,
    level: Math.max(0, Math.min(LEVEL_COUNT - 1, o.level | 0)),
    n: SIZES.includes(o.n) ? o.n : 15,
    rule: RULES.includes(o.rule) ? o.rule : "free",
    opening: mode === "puzzle" ? "free" : OPENINGS.includes(o.opening) ? o.opening : "free",
    human: o.human === WHITE ? WHITE : BLACK,
    opener: "human",
    chosen: true,
    first: o.first === WHITE ? WHITE : BLACK,
    setup: { b: (o.setup && o.setup.b) || [], w: (o.setup && o.setup.w) || [] },
    puzzle: o.puzzle || null,
    moves: [],
    undos: 0,
    hints: 0,
    result: null,
    counted: false,
    started: o.started || 0,
    seconds: 0,
  };
  if (g.opening === "swap") {
    g.chosen = false;
    g.opener = mode === "ai" && g.human === WHITE ? "ai" : "human";
  }
  return g;
}

/** The colour of move number k. */
export function colorAt(g, k) {
  return k % 2 === 0 ? g.first : other(g.first);
}

/** The colour to move next. */
export function toMove(g) {
  return colorAt(g, g.moves.length);
}

/** The board after the first `upTo` moves (all of them by default). */
export function cellsOf(g, upTo = g.moves.length) {
  const cells = new Uint8Array(g.n * g.n);
  for (const i of g.setup.b) cells[i] = BLACK;
  for (const i of g.setup.w) cells[i] = WHITE;
  for (let k = 0; k < upTo && k < g.moves.length; k++) cells[g.moves[k]] = colorAt(g, k);
  return cells;
}

/** "swapPlace" (the opener places three stones), "swapChoose" (the other side picks a colour), "play" or "over". */
export function phase(g) {
  if (g.result) return "over";
  if (g.opening === "swap" && !g.chosen) return g.moves.length < 3 ? "swapPlace" : "swapChoose";
  return "play";
}

/** Who placed move number k: "human" or "ai" (in a game for two, always "human"). */
export function moverAt(g, k) {
  if (g.mode === "duo") return "human";
  if (g.opening === "swap" && k < 3) return g.opener;
  return colorAt(g, k) === g.human ? "human" : "ai";
}

/** Who acts now: "human" or "ai". */
export function actor(g) {
  if (g.mode === "duo") return "human";
  const p = phase(g);
  if (p === "swapPlace") return g.opener;
  if (p === "swapChoose") return g.opener === "human" ? "ai" : "human";
  return toMove(g) === g.human ? "human" : "ai";
}

/** Settles the colours after a swap opening: the player now plays `humanColor`. */
export function chooseColors(g, humanColor) {
  if (phase(g) !== "swapChoose") return false;
  g.human = humanColor === WHITE ? WHITE : BLACK;
  g.chosen = true;
  return true;
}

/** Why the side to move may not play cell i, or null: "taken", "opening", "overline", "fourFour", "threeThree". */
export function whyNot(g, cells, i) {
  if (!(Number.isInteger(i) && i >= 0 && i < g.n * g.n)) return "outside";
  if (cells[i] !== EMPTY) return "taken";
  if (!openingAllows(g.opening, g.n, g.moves.length, i)) return "opening";
  if (g.rule === "renju" && toMove(g) === BLACK) return forbiddenAt(cells, g.n, i);
  return null;
}

/** Every cell the side to move may play. */
export function legalMoves(g, cells = cellsOf(g)) {
  const out = [];
  for (let i = 0; i < cells.length; i++) if (!whyNot(g, cells, i)) out.push(i);
  return out;
}

function hasRoom(g, cells) {
  for (let i = 0; i < cells.length; i++) if (cells[i] === EMPTY && !whyNot(g, cells, i)) return true;
  return false;
}

/**
 * Places the next stone on cell i. Returns { ok, why, color, result }. The game ends with a winning line, or in a
 * draw when the side to move has nowhere left to play.
 */
export function play(g, i, cells = cellsOf(g)) {
  if (g.result) return { ok: false, why: "over" };
  if (phase(g) === "swapChoose") return { ok: false, why: "choose" };
  const why = whyNot(g, cells, i);
  if (why) return { ok: false, why };
  const c = toMove(g);
  cells[i] = c;
  g.moves.push(i);
  const line = winningLine(cells, g.n, i, c, g.rule);
  if (line) g.result = { winner: c, line };
  else if (!hasRoom(g, cells)) g.result = { winner: EMPTY, line: null };
  // Two people on one phone settle the colours between them; the game goes on with White.
  if (g.opening === "swap" && g.mode === "duo" && g.moves.length >= 3) g.chosen = true;
  return { ok: true, color: c, result: g.result };
}

/** The first move that may never be taken back: the stones of a settled swap opening stay. */
function undoFloor(g) {
  return g.opening === "swap" && g.mode === "ai" && g.chosen ? 3 : 0;
}

/** Whether Undo has a move of the player's to take back. */
export function canUndo(g) {
  const floor = undoFloor(g);
  for (let k = g.moves.length - 1; k >= floor; k--) if (moverAt(g, k) === "human") return true;
  return false;
}

/**
 * Takes back the player's last move, and the computer's answers after it, so it is the player's turn again. In a
 * game for two it takes back one move. Returns how many moves went.
 */
export function undo(g) {
  if (!canUndo(g)) return 0;
  const floor = undoFloor(g);
  let taken = 0;
  if (g.mode === "duo") {
    g.moves.pop();
    taken = 1;
  } else {
    while (g.moves.length > floor && moverAt(g, g.moves.length - 1) === "ai") {
      g.moves.pop();
      taken++;
    }
    if (g.moves.length > floor) {
      g.moves.pop();
      taken++;
    }
  }
  if (g.opening === "swap" && g.moves.length < 3) g.chosen = false;
  g.result = null;
  g.undos++;
  return taken;
}

/**
 * A saved game read back: every field checked, the moves replayed one by one and cut at the first that does not
 * fit. Returns null when nothing usable is left.
 */
export function normGame(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.moves)) return null;
  const n = SIZES.includes(raw.n) ? raw.n : 15;
  const cellsOk = (list) => (Array.isArray(list) ? list.filter((i) => Number.isInteger(i) && i >= 0 && i < n * n) : []);
  const g = createGame({
    mode: raw.mode,
    level: raw.level,
    n,
    rule: raw.rule,
    opening: raw.opening,
    human: raw.opening === "swap" && raw.mode === "ai" ? (raw.opener === "ai" ? WHITE : BLACK) : raw.human,
    first: raw.first,
    setup: { b: cellsOk(raw.setup && raw.setup.b), w: cellsOk(raw.setup && raw.setup.w) },
    puzzle: typeof raw.puzzle === "string" || typeof raw.puzzle === "number" ? raw.puzzle : null,
    started: Number.isFinite(raw.started) ? raw.started : 0,
  });
  const cells = cellsOf(g);
  for (const i of raw.moves) {
    if (phase(g) === "swapChoose") {
      if (!raw.chosen) break;
      chooseColors(g, raw.human === WHITE ? WHITE : BLACK);
    }
    if (g.result || !play(g, i, cells).ok) break;
  }
  if (phase(g) === "swapChoose" && raw.chosen) chooseColors(g, raw.human === WHITE ? WHITE : BLACK);
  g.undos = Number.isInteger(raw.undos) && raw.undos > 0 ? raw.undos : 0;
  g.hints = Number.isInteger(raw.hints) && raw.hints > 0 ? raw.hints : 0;
  g.counted = Boolean(raw.counted);
  g.seconds = Number.isFinite(raw.seconds) && raw.seconds > 0 ? Math.floor(raw.seconds) : 0;
  return g;
}

/**
 * What the computer is asked for its move: the board, the side to move and its strength, and the points the
 * opening allows while it limits them.
 */
export function aiRequest(g, level, seed) {
  const cells = cellsOf(g);
  const limited = (g.opening === "pro" || g.opening === "longpro") && g.moves.length < 3;
  return {
    kind: "move",
    n: g.n,
    rule: g.rule,
    cells: Array.from(cells),
    toMove: toMove(g),
    level,
    seed: seed >>> 0,
    allowed: limited ? legalMoves(g, cells) : null,
  };
}

/** The game as plain JSON for saving. */
export function snapshot(g) {
  return JSON.parse(JSON.stringify(g));
}
