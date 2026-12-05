// The board and its rules, with no drawing: n × n cells (10 or 8), each empty (0) or holding a block of colour k
// (stored as k + 1). A daily challenge also marks some blocks with a star (marks, 1 for a starred block).
//
// Placing a piece fills its cells. Then every full row and every full column clears at once, so a block where a full
// row meets a full column clears once and counts once.
//
// Two forms of the same board: the cells (what the game keeps and the page draws) and row masks (bit c of rows[r] set
// when row r, column c holds a block), which the dealer and the search use because they test thousands of placements.

export const SIZES = [10, 8];

// ---- scoring

/** How many placements after a clearing one may pass before the run of clears ends (the next clear must come by then). */
export const CHAIN_WINDOW = 3;
/** The run multiplies line points up to this. */
export const MAX_CHAIN = 8;
/** Points for clearing the whole board. */
export const CLEAN_BONUS = 300;

/** Points for lines cleared at once: 10, 30, 60, 100, … (10 × 1, 10 × (1 + 2), 10 × (1 + 2 + 3), …). */
export function linePoints(lines) {
  return (10 * lines * (lines + 1)) / 2;
}

/** The points of one placement: a point a block, line points times the run, and the clean-board bonus. */
export function moveScore(blocks, lines, chain, clean) {
  return blocks + linePoints(lines) * Math.min(Math.max(chain, 1), MAX_CHAIN) + (clean ? CLEAN_BONUS : 0);
}

// ---- cells

export function emptyBoard(n) {
  return { n, cells: new Array(n * n).fill(0), marks: new Array(n * n).fill(0) };
}

/** Whether a piece (its info from pieces.mjs) fits with its top-left at row r, column c. */
export function canPlace(board, info, r, c) {
  const n = board.n;
  if (r < 0 || c < 0 || r + info.h > n || c + info.w > n) return false;
  for (const [dr, dc] of info.cells) if (board.cells[(r + dr) * n + c + dc]) return false;
  return true;
}

/** The rows and columns that would be full after placing the piece at (r, c), which must fit. */
export function linesIfPlaced(board, info, r, c) {
  const n = board.n;
  const filled = new Set(info.cells.map(([dr, dc]) => (r + dr) * n + c + dc));
  const full = (i) => board.cells[i] || filled.has(i);
  const rows = [];
  const cols = [];
  for (let y = 0; y < n; y++) {
    let ok = true;
    for (let x = 0; x < n && ok; x++) ok = full(y * n + x);
    if (ok) rows.push(y);
  }
  for (let x = 0; x < n; x++) {
    let ok = true;
    for (let y = 0; y < n && ok; y++) ok = full(y * n + x);
    if (ok) cols.push(x);
  }
  return { rows, cols };
}

/**
 * Places a piece of colour k at (r, c), which must fit, and clears the full lines. Changes the board and returns what
 * happened: the cells filled, the rows and columns cleared, and every cleared cell with its colour and star.
 */
export function placeOn(board, info, r, c, colour) {
  const n = board.n;
  const filled = [];
  for (const [dr, dc] of info.cells) {
    const i = (r + dr) * n + c + dc;
    board.cells[i] = colour + 1;
    filled.push(i);
  }
  const { rows, cols } = linesIfPlaced(board, info, r, c);
  const gone = new Set();
  for (const y of rows) for (let x = 0; x < n; x++) gone.add(y * n + x);
  for (const x of cols) for (let y = 0; y < n; y++) gone.add(y * n + x);
  const cleared = [];
  for (const i of gone) {
    cleared.push({ i, colour: board.cells[i] - 1, mark: board.marks[i] });
    board.cells[i] = 0;
    board.marks[i] = 0;
  }
  cleared.sort((a, b) => a.i - b.i);
  return { filled, rows, cols, lines: rows.length + cols.length, cleared };
}

export function blockCount(board) {
  return board.cells.reduce((a, v) => a + (v ? 1 : 0), 0);
}

export function markCount(board) {
  return board.marks.reduce((a, v) => a + (v ? 1 : 0), 0);
}

// ---- row masks

export function rowsOf(board) {
  const n = board.n;
  const rows = new Array(n).fill(0);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (board.cells[y * n + x]) rows[y] |= 1 << x;
  return rows;
}

/** Whether a piece fits at (r, c) on a board of row masks (r and c inside the board). */
export function fitsAt(rows, n, info, r, c) {
  if (r < 0 || c < 0 || r + info.h > n || c + info.w > n) return false;
  for (let i = 0; i < info.h; i++) if (rows[r + i] & (info.rm[i] << c)) return false;
  return true;
}

/** Whether a piece fits anywhere. */
export function fitsSomewhere(rows, n, info) {
  for (let r = 0; r + info.h <= n; r++) {
    for (let c = 0; c + info.w <= n; c++) {
      if (fitsAt(rows, n, info, r, c)) return true;
    }
  }
  return false;
}

/** Every top-left corner where a piece fits, as [r, c]. */
export function placesFor(rows, n, info) {
  const out = [];
  for (let r = 0; r + info.h <= n; r++) {
    for (let c = 0; c + info.w <= n; c++) {
      if (fitsAt(rows, n, info, r, c)) out.push([r, c]);
    }
  }
  return out;
}

function popcount(x) {
  let v = x;
  let k = 0;
  while (v) {
    v &= v - 1;
    k++;
  }
  return k;
}

/**
 * The board of row masks after placing a piece at (r, c), which must fit, and clearing the full lines: { rows, lines,
 * fullRows (a mask of the rows that cleared), fullCols (a mask of the columns) }.
 */
export function dropRows(rows, n, info, r, c) {
  const out = rows.slice();
  for (let i = 0; i < info.h; i++) out[r + i] |= info.rm[i] << c;
  const full = (1 << n) - 1;
  let colMask = full;
  let rowMask = 0;
  for (let y = 0; y < n; y++) {
    colMask &= out[y];
    if (out[y] === full) rowMask |= 1 << y;
  }
  const lines = popcount(rowMask) + popcount(colMask);
  if (lines) {
    for (let y = 0; y < n; y++) out[y] = rowMask & (1 << y) ? 0 : out[y] & ~colMask;
  }
  return { rows: out, lines, fullRows: rowMask, fullCols: colMask };
}

/** Clears the same rows and columns from another mask board (the stars, say). */
export function clearLines(rows, fullRows, fullCols) {
  return rows.map((v, y) => (fullRows & (1 << y) ? 0 : v & ~fullCols));
}

export function maskCount(rows) {
  return rows.reduce((a, v) => a + popcount(v), 0);
}

/**
 * How open a board is, for the searches: empty cells count for it; cells boxed in on all four sides (holes) and the
 * changes between empty and filled along rows and columns (a ragged board) count against it.
 */
export function openness(rows, n) {
  const full = (1 << n) - 1;
  let empty = 0;
  let edges = 0;
  let holes = 0;
  for (let y = 0; y < n; y++) {
    const row = rows[y];
    const gaps = ~row & full;
    empty += popcount(gaps);
    // Changes along the row, counting the walls as filled.
    const withWalls = (row << 1) | 1 | (1 << (n + 1));
    edges += popcount((withWalls ^ (withWalls >> 1)) & ((1 << (n + 1)) - 1));
    // Changes down the columns, to the next row (the floor counts as filled).
    const below = y + 1 < n ? rows[y + 1] : full;
    edges += popcount((row ^ below) & full);
    if (y === 0) edges += popcount(~row & full);
    // Holes: empty, with blocks or walls left, right, above and below.
    const above = y > 0 ? rows[y - 1] : full;
    const left = (row << 1) | 1;
    const right = (row >> 1) | (1 << (n - 1));
    holes += popcount(gaps & above & below & left & right & full);
  }
  return empty - 1.2 * edges - 6 * holes;
}
