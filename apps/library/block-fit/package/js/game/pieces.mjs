// The pieces: shapes of one to six blocks, written as rows of "#" (a block) and "." (a gap). The set is the game's
// own: the plain lines, squares and corners any grid puzzle has, and three of ours, the plus, the cup and the slab.
// A shape's turns are its other orientations. Mirror images are shapes of their own (the ell and the jay, the ess and
// the zed), so turning a piece never flips it.
//
// A piece in play is { s: shape key, o: orientation }. With turning off, every orientation is a piece of its own that
// the dealer draws as it is; with turning on, a tap turns a piece a quarter clockwise.

/** How many block colours there are (js/render/paint.mjs paints them). */
export const COLOURS = 7;

// key, rows, weight (how often the dealer draws the shape, shared by its orientations), colour (0 to 6)
const DEFS = [
  ["dot", ["#"], 2, 4],
  ["pair", ["##"], 5, 1],
  ["bar3", ["###"], 6, 3],
  ["bar4", ["####"], 4, 0],
  ["bar5", ["#####"], 2.4, 6],
  ["square", ["##", "##"], 5, 5],
  ["block", ["###", "###", "###"], 1.5, 2],
  ["corner", ["##", "#."], 6, 6],
  ["ell", ["#.", "#.", "##"], 2.4, 1],
  ["jay", [".#", ".#", "##"], 2.4, 4],
  ["tee", ["###", ".#."], 3, 5],
  ["ess", [".##", "##."], 1.6, 2],
  ["zed", ["##.", ".##"], 1.6, 3],
  ["bend", ["###", "#..", "#.."], 3, 0],
  ["slab", ["###", "###"], 2, 3],
  ["plus", [".#.", "###", ".#."], 0.8, 1],
  ["cup", ["#.#", "###"], 1, 4],
];

function norm(cells) {
  const r0 = Math.min(...cells.map((p) => p[0]));
  const c0 = Math.min(...cells.map((p) => p[1]));
  return cells.map(([r, c]) => [r - r0, c - c0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function parse(rows) {
  const cells = [];
  rows.forEach((row, r) => {
    Array.from(row).forEach((ch, c) => {
      if (ch === "#") cells.push([r, c]);
    });
  });
  return norm(cells);
}

/** A shape's cells turned a quarter clockwise: row r, column c goes to row c, column (height − 1 − r). */
export function turnCells(cells) {
  const h = Math.max(...cells.map((p) => p[0])) + 1;
  return norm(cells.map(([r, c]) => [c, h - 1 - r]));
}

const keyOf = (cells) => cells.map((p) => p.join(",")).join(";");

function info(key, o, cells, colour) {
  const h = Math.max(...cells.map((p) => p[0])) + 1;
  const w = Math.max(...cells.map((p) => p[1])) + 1;
  // Row masks: bit c of rm[r] is the block at row r, column c (the board shifts them to the piece's column).
  const rm = new Array(h).fill(0);
  for (const [r, c] of cells) rm[r] |= 1 << c;
  return Object.freeze({ key, o, cells, h, w, size: cells.length, colour, rm });
}

/** Every shape by key: { key, weight, colour, turns: [piece info per orientation] }. */
export const SHAPES = {};
/** The shape keys in the order above. */
export const ORDER = [];

for (const [key, rows, weight, colour] of DEFS) {
  const turns = [];
  const seen = new Set();
  let cells = parse(rows);
  for (let i = 0; i < 4; i++) {
    const k = keyOf(cells);
    if (!seen.has(k)) {
      seen.add(k);
      turns.push(info(key, turns.length, cells, colour));
    }
    cells = turnCells(cells);
  }
  SHAPES[key] = Object.freeze({ key, weight, colour, turns: Object.freeze(turns) });
  ORDER.push(key);
}

/** What the dealer draws from: every orientation with its share of its shape's weight. */
export const DRAW = Object.freeze(
  ORDER.flatMap((s) =>
    SHAPES[s].turns.map((t) => Object.freeze({ s, o: t.o, w: SHAPES[s].weight / SHAPES[s].turns.length })),
  ),
);
export const DRAW_TOTAL = DRAW.reduce((a, d) => a + d.w, 0);

/** Whether a value is a piece of the set. */
export function isPiece(p) {
  return Boolean(
    p &&
    typeof p === "object" &&
    Object.prototype.hasOwnProperty.call(SHAPES, p.s) &&
    Number.isInteger(p.o) &&
    p.o >= 0 &&
    p.o < SHAPES[p.s].turns.length,
  );
}

/** The cells, size, colour and masks of a piece. */
export function pieceInfo(p) {
  return SHAPES[p.s].turns[p.o];
}

/** The piece turned a quarter clockwise (a shape with one orientation stays as it is). */
export function turned(p) {
  return { s: p.s, o: (p.o + 1) % SHAPES[p.s].turns.length };
}

/** Every way a piece can lie: with turning, all its orientations, else just the one it has. */
export function waysOf(p, turning) {
  return turning ? SHAPES[p.s].turns : [pieceInfo(p)];
}

/** The largest width or height of any piece (the tray makes room for it). */
export const MAX_SPAN = Math.max(...DRAW.map((d) => Math.max(pieceInfo(d).w, pieceInfo(d).h)));
