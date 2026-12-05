// The rules of five in a row, on a square board of n × n points kept as one array (cell i is column i % n, row
// floor(i / n), row 0 at the top). Black moves first. Three rule sets decide what wins:
//   free   five or more in an unbroken line wins, for both sides;
//   exact  exactly five wins; six or more (an overline) does not;
//   renju  exactly five wins for Black, five or more for White, and Black may not make two open threes, two fours
//          or an overline with one stone (a "forbidden point"), unless that stone also makes exactly five.
// Openings decide where the first stones may go:
//   free     anywhere;
//   pro      the first stone in the centre, Black's second at least 3 points from it (both ways counted);
//   longpro  the same, Black's second at least 4 points from the centre;
//   swap     the first player places three stones (black, white, black), then the other player picks a colour.

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;
export const SIZES = [11, 15, 19];
export const RULES = ["free", "exact", "renju"];
export const OPENINGS = ["free", "pro", "longpro", "swap"];
export const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

export const other = (c) => 3 - c;

const inside = (n, x, y) => x >= 0 && y >= 0 && x < n && y < n;

/** How many stones of colour c follow (x, y) in direction (dx, dy), the point itself not counted. */
function run(cells, n, x, y, dx, dy, c) {
  let k = 0;
  x += dx;
  y += dy;
  while (inside(n, x, y) && cells[y * n + x] === c) {
    k++;
    x += dx;
    y += dy;
  }
  return k;
}

/** Whether an unbroken line of `len` stones of colour c wins under the rule. */
export function winsWith(len, c, rule) {
  if (rule === "free") return len >= 5;
  if (rule === "exact") return len === 5;
  return c === BLACK ? len === 5 : len >= 5;
}

/** The winning line through cell i (a stone of colour c stands on it), as its cells in order, or null. */
export function winningLine(cells, n, i, c, rule) {
  const x = i % n;
  const y = Math.floor(i / n);
  for (const [dx, dy] of DIRS) {
    const a = run(cells, n, x, y, -dx, -dy, c);
    const b = run(cells, n, x, y, dx, dy, c);
    if (winsWith(a + b + 1, c, rule)) {
      const line = [];
      for (let k = -a; k <= b; k++) line.push((y + k * dy) * n + (x + k * dx));
      return line;
    }
  }
  return null;
}

/** Whether a stone of colour c on the empty cell i would win. The board is left as it was. */
export function makesFive(cells, n, i, c, rule) {
  if (cells[i] !== EMPTY) return false;
  cells[i] = c;
  const line = winningLine(cells, n, i, c, rule);
  cells[i] = EMPTY;
  return line !== null;
}

// ---- forbidden points (renju, Black only)

/** The run of Black through (x, y) along a direction: stones before, stones after and the length. */
function span(cells, n, x, y, dx, dy) {
  const a = run(cells, n, x, y, -dx, -dy, BLACK);
  const b = run(cells, n, x, y, dx, dy, BLACK);
  return { a, b, len: a + b + 1 };
}

/** The offsets along a direction where one more black stone makes exactly five through (x, y). */
function fivePointsAlong(cells, n, x, y, dx, dy) {
  const out = [];
  for (let k = -4; k <= 4; k++) {
    if (!k) continue;
    const qx = x + k * dx;
    const qy = y + k * dy;
    if (!inside(n, qx, qy) || cells[qy * n + qx] !== EMPTY) continue;
    cells[qy * n + qx] = BLACK;
    const s = span(cells, n, qx, qy, dx, dy);
    if (s.len === 5 && k - s.a <= 0 && k + s.b >= 0) out.push(k);
    cells[qy * n + qx] = EMPTY;
  }
  return out;
}

/** How many fours through (x, y) lie along a direction: 0, 1 or 2 (two in one line, such as X.XXX.X). */
function foursAlong(cells, n, x, y, dx, dy) {
  const p = fivePointsAlong(cells, n, x, y, dx, dy);
  if (p.length === 2 && Math.abs(p[0] - p[1]) === 5) return 1; // a straight four: one four, open at both ends
  return Math.min(2, p.length);
}

/**
 * Whether the stones through (x, y) along a direction form an open three: one more stone, on a point that is not
 * itself forbidden, makes a straight four (four in a row whose both ends would make exactly five).
 */
function openThreeAlong(cells, n, x, y, dx, dy, depth) {
  for (let k = -3; k <= 3; k++) {
    if (!k) continue;
    const qx = x + k * dx;
    const qy = y + k * dy;
    if (!inside(n, qx, qy) || cells[qy * n + qx] !== EMPTY) continue;
    const q = qy * n + qx;
    cells[q] = BLACK;
    let straight = false;
    const s = span(cells, n, x, y, dx, dy);
    if (s.len === 4 && k >= -s.a && k <= s.b) {
      const lx = x - (s.a + 1) * dx;
      const ly = y - (s.a + 1) * dy;
      const rx = x + (s.b + 1) * dx;
      const ry = y + (s.b + 1) * dy;
      const open = (px, py) => inside(n, px, py) && cells[py * n + px] === EMPTY;
      const notBlack = (px, py) => !(inside(n, px, py) && cells[py * n + px] === BLACK);
      straight = open(lx, ly) && open(rx, ry) && notBlack(lx - dx, ly - dy) && notBlack(rx + dx, ry + dy);
    }
    cells[q] = EMPTY;
    if (straight && (depth <= 0 || !forbiddenAt(cells, n, q, depth - 1))) return true;
  }
  return false;
}

/** Whether a black stone on i could be forbidden at all: a quick look at how many black stones are near it. */
function couldBeForbidden(cells, n, i) {
  const x = i % n;
  const y = Math.floor(i / n);
  let lines = 0;
  for (const [dx, dy] of DIRS) {
    let k = 0;
    for (let d = -5; d <= 5; d++) {
      const px = x + d * dx;
      const py = y + d * dy;
      if (d && inside(n, px, py) && cells[py * n + px] === BLACK) k++;
    }
    if (k >= 4) return true; // an overline or two fours in one line
    if (k >= 2) lines++;
  }
  return lines >= 2;
}

/**
 * Why a black stone may not go on the empty cell i under renju: "overline", "fourFour", "threeThree", or null when it
 * may. A stone that makes exactly five is always allowed. `depth` limits how far the check follows threes whose
 * completing point is itself forbidden (two levels are enough for any position met in play).
 */
export function forbiddenAt(cells, n, i, depth = 2) {
  if (cells[i] !== EMPTY || !couldBeForbidden(cells, n, i)) return null;
  const x = i % n;
  const y = Math.floor(i / n);
  cells[i] = BLACK;
  let result = null;
  let five = false;
  let over = false;
  for (const [dx, dy] of DIRS) {
    const len = span(cells, n, x, y, dx, dy).len;
    if (len === 5) five = true;
    else if (len > 5) over = true;
  }
  if (!five) {
    if (over) result = "overline";
    else {
      let fours = 0;
      let threes = 0;
      for (const [dx, dy] of DIRS) {
        const f = foursAlong(cells, n, x, y, dx, dy);
        fours += f;
        if (f === 0 && openThreeAlong(cells, n, x, y, dx, dy, depth)) threes++;
      }
      if (fours >= 2) result = "fourFour";
      else if (threes >= 2) result = "threeThree";
    }
  }
  cells[i] = EMPTY;
  return result;
}

// ---- openings

/** Whether the opening lets move number k (0 for the first stone) go on cell i. */
export function openingAllows(opening, n, k, i) {
  if (opening !== "pro" && opening !== "longpro") return true;
  const c = (n - 1) / 2;
  const x = i % n;
  const y = Math.floor(i / n);
  if (k === 0) return x === c && y === c;
  if (k === 2) return Math.max(Math.abs(x - c), Math.abs(y - c)) >= (opening === "pro" ? 3 : 4);
  return true;
}

/** The distance an opening asks of Black's second stone, or 0. */
export function openingDistance(opening) {
  return opening === "pro" ? 3 : opening === "longpro" ? 4 : 0;
}

// ---- names of points

const LETTERS = "ABCDEFGHIJKLMNOPQRS";

/** A point's name: its column letter and its row counted from the bottom ("H8" is the centre of 15 × 15). */
export function coord(n, i) {
  return LETTERS[i % n] + String(n - Math.floor(i / n));
}

/** The cell a name such as "h8" stands for on an n × n board, or -1. */
export function parseCoord(n, text) {
  const m = /^([a-s])(\d{1,2})$/i.exec(String(text).trim());
  if (!m) return -1;
  const x = LETTERS.indexOf(m[1].toUpperCase());
  const y = n - Number(m[2]);
  return x >= 0 && x < n && y >= 0 && y < n ? y * n + x : -1;
}
