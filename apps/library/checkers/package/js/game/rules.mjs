// The rules of the three games of draughts the app plays, with no drawing, so the checks run them in Node.
//
// A board is an Int8Array of n × n cells, row 0 at the top: 0 empty, 1 a light man, 2 a light king, -1 a dark man,
// -2 a dark king. Only the dark squares are played on, those where row + column is odd, so the corner at the lower
// left is a dark square. Light starts at the bottom and moves up; dark starts at the top and moves down.
//
// A move is { from, to, path: [from, landing, landing, …], caps: [squares jumped], crown, king }: `king` says a king
// made it (for the rule that a king's capture comes first), `crown` that a man ends on the far row and is crowned.
// Captured pieces stay on the board until the whole capture ends, so no piece is jumped twice and a jumped piece
// still blocks the way; the moving piece has left its square, so it may cross or land on it again.

export const LIGHT = 1;
export const DARK = -1;

/**
 * The rule sets. `first`: the colour that moves first. `menBack`: men capture backwards too. `flying`: kings move
 * and capture over any distance. `kingFirst`: when a king can capture, a king must. `most`: the capture that takes
 * the most pieces is compulsory. `crown`: "stop" (a man crowned in a capture ends its move there) or "end" (a man
 * is crowned only when its move ends on the far row; passing over it, it goes on as a man). `quiet`: moves by each
 * side without a capture and without a man moving that end the game drawn. `few`: the endings with few pieces
 * that end drawn after so many moves each. `notation`: square numbers ("num") or letters and numbers ("alg").
 */
export const RULESETS = {
  english: {
    id: "english",
    n: 8,
    rows: 3,
    first: DARK,
    menBack: false,
    flying: false,
    kingFirst: false,
    most: false,
    crown: "stop",
    quiet: 40,
    few: false,
    notation: "num",
  },
  dama: {
    id: "dama",
    n: 8,
    rows: 3,
    first: LIGHT,
    menBack: false,
    flying: true,
    kingFirst: true,
    most: false,
    crown: "stop",
    quiet: 30,
    few: false,
    notation: "alg",
  },
  international: {
    id: "international",
    n: 10,
    rows: 4,
    first: LIGHT,
    menBack: true,
    flying: true,
    kingFirst: false,
    most: true,
    crown: "end",
    quiet: 25,
    few: true,
    notation: "num",
  },
};

export const RULE_IDS = Object.keys(RULESETS);

export function ruleset(id) {
  return RULESETS[id] || RULESETS.english;
}

// ---- the board's geometry

// Directions: 0 up-left, 1 up-right, 2 down-left, 3 down-right. Light men go up (0, 1), dark men down (2, 3).
const DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const FORWARD = { 1: [0, 1], "-1": [2, 3] };
const ALL = [0, 1, 2, 3];
const geometries = {};

/** The dark squares of an n × n board in numbering order, each square's number and its four rays of squares. */
export function geometry(n) {
  if (geometries[n]) return geometries[n];
  const squares = [];
  const number = new Int16Array(n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if ((r + c) % 2 === 1) {
        squares.push(r * n + c);
        number[r * n + c] = squares.length;
      }
    }
  }
  const rays = [];
  for (let sq = 0; sq < n * n; sq++) {
    const r0 = Math.floor(sq / n);
    const c0 = sq % n;
    rays.push(
      DIRS.map(([dr, dc]) => {
        const ray = [];
        for (let r = r0 + dr, c = c0 + dc; r >= 0 && r < n && c >= 0 && c < n; r += dr, c += dc) ray.push(r * n + c);
        return ray;
      }),
    );
  }
  const geo = { n, squares, number, rays };
  geometries[n] = geo;
  return geo;
}

export const rowOf = (sq, n) => Math.floor(sq / n);
export const colOf = (sq, n) => sq % n;
export const isDark = (sq, n) => (rowOf(sq, n) + colOf(sq, n)) % 2 === 1;
const farRow = (sq, side, n) => (side > 0 ? sq < n : sq >= n * (n - 1));

/** The start of a game: each side's men on the dark squares of its first rows, the first colour to move. */
export function initial(rules) {
  const n = rules.n;
  const b = new Int8Array(n * n);
  for (const sq of geometry(n).squares) {
    const r = rowOf(sq, n);
    if (r < rules.rows) b[sq] = DARK;
    else if (r >= n - rules.rows) b[sq] = LIGHT;
  }
  return { b, side: rules.first };
}

// ---- moves

function captures(b, from, rules, geo, out) {
  const piece = b[from];
  const side = piece > 0 ? 1 : -1;
  const startKing = piece === 2 || piece === -2;
  const n = rules.n;
  const taken = new Uint8Array(b.length);
  const caps = [];
  const path = [from];
  b[from] = 0;

  function emit(crown) {
    out.push({
      from,
      to: path[path.length - 1],
      path: path.slice(),
      caps: caps.slice(),
      crown,
      king: startKing,
    });
  }

  // Returns whether a capture went on from `at`.
  function step(at, king) {
    let went = false;
    const dirs = king || rules.menBack ? ALL : FORWARD[side];
    const rays = geo.rays[at];
    for (let d = 0; d < dirs.length; d++) {
      const ray = rays[dirs[d]];
      if (king && rules.flying) {
        let k = 0;
        while (k < ray.length && b[ray[k]] === 0) k++;
        if (k >= ray.length - 1) continue;
        const over = ray[k];
        if (b[over] * side > 0 || taken[over]) continue;
        for (let j = k + 1; j < ray.length && b[ray[j]] === 0; j++) {
          went = true;
          taken[over] = 1;
          caps.push(over);
          path.push(ray[j]);
          if (!step(ray[j], true)) emit(false);
          path.pop();
          caps.pop();
          taken[over] = 0;
        }
      } else {
        if (ray.length < 2) continue;
        const over = ray[0];
        const land = ray[1];
        if (b[over] * side >= 0 || taken[over] || b[land] !== 0) continue;
        went = true;
        taken[over] = 1;
        caps.push(over);
        path.push(land);
        const reaches = !king && farRow(land, side, n);
        if (reaches && rules.crown === "stop") emit(true);
        else if (!step(land, king)) emit(reaches);
        path.pop();
        caps.pop();
        taken[over] = 0;
      }
    }
    return went;
  }

  step(from, startKing);
  b[from] = piece;
}

/** The same capture reached by another path: the same start, end and pieces taken. */
export function moveKey(m) {
  return `${m.from}-${m.to}:${m.caps
    .slice()
    .sort((a, b) => a - b)
    .join(",")}`;
}

/** Every capture the side to move could make before the rules pick among them. */
export function allCaptures(pos, rules) {
  const { b, side } = pos;
  const geo = geometry(rules.n);
  const out = [];
  for (const sq of geo.squares) if (b[sq] * side > 0) captures(b, sq, rules, geo, out);
  return out;
}

/** The capture rules on a list of captures: the most pieces, then a king's capture first, as the set says. */
export function pickCaptures(list, rules) {
  let caps = list;
  if (rules.most && caps.length) {
    let max = 0;
    for (const m of caps) if (m.caps.length > max) max = m.caps.length;
    caps = caps.filter((m) => m.caps.length === max);
  }
  if (rules.kingFirst && caps.some((m) => m.king)) caps = caps.filter((m) => m.king);
  return caps;
}

/**
 * The legal moves of the side to move. With `paths`, captures that end alike by different paths are all kept (a
 * player may take either way); without, each is listed once, as the counts of positions do.
 */
export function legalMoves(pos, rules, paths = false) {
  const caps = pickCaptures(allCaptures(pos, rules), rules);
  if (caps.length) {
    if (paths) return caps;
    const seen = new Set();
    const out = [];
    for (const m of caps) {
      const k = moveKey(m);
      if (!seen.has(k)) {
        seen.add(k);
        out.push(m);
      }
    }
    return out;
  }
  const { b, side } = pos;
  const n = rules.n;
  const geo = geometry(n);
  const out = [];
  for (const sq of geo.squares) {
    const p = b[sq];
    if (p * side <= 0) continue;
    const king = p === 2 || p === -2;
    const dirs = king ? ALL : FORWARD[side];
    for (const d of dirs) {
      const ray = geo.rays[sq][d];
      for (let k = 0; k < ray.length && b[ray[k]] === 0; k++) {
        out.push({ from: sq, to: ray[k], path: [sq, ray[k]], caps: [], crown: !king && farRow(ray[k], side, n), king });
        if (!(king && rules.flying)) break;
      }
    }
  }
  return out;
}

/** The position after a move (a new board). */
export function play(pos, m) {
  const b = pos.b.slice();
  const p = b[m.from];
  b[m.from] = 0;
  for (const c of m.caps) b[c] = 0;
  b[m.to] = m.crown ? (p > 0 ? 2 : -2) : p;
  return { b, side: -pos.side };
}

/** Makes a move on the board in place and returns what `unmake` needs. */
export function make(b, m) {
  const p = b[m.from];
  const taken = new Int8Array(m.caps.length);
  for (let i = 0; i < m.caps.length; i++) {
    taken[i] = b[m.caps[i]];
    b[m.caps[i]] = 0;
  }
  b[m.from] = 0;
  b[m.to] = m.crown ? (p > 0 ? 2 : -2) : p;
  return { p, taken };
}

export function unmake(b, m, u) {
  b[m.to] = 0;
  for (let i = 0; i < m.caps.length; i++) b[m.caps[i]] = u.taken[i];
  b[m.from] = u.p;
}

/** Counts the move sequences of a given length (perft), the standard test of a move generator. */
export function perft(pos, rules, depth) {
  const moves = legalMoves(pos, rules);
  if (depth <= 1) return depth === 1 ? moves.length : 1;
  let total = 0;
  const b = pos.b;
  for (const m of moves) {
    const u = make(b, m);
    total += perft({ b, side: -pos.side }, rules, depth - 1);
    unmake(b, m, u);
  }
  return total;
}

/** The pieces on the board: { men: [light, dark], kings: [light, dark] }. */
export function count(b) {
  let lm = 0;
  let lk = 0;
  let dm = 0;
  let dk = 0;
  for (let i = 0; i < b.length; i++) {
    const p = b[i];
    if (p === 1) lm++;
    else if (p === 2) lk++;
    else if (p === -1) dm++;
    else if (p === -2) dk++;
  }
  return { lm, lk, dm, dk, light: lm + lk, dark: dm + dk };
}

/** A key for repetition: the board and the side to move. */
export function positionKey(pos) {
  let s = pos.side > 0 ? "L" : "D";
  for (let i = 0; i < pos.b.length; i++) s += "0abcd"[pos.b[i] < 0 ? 2 - pos.b[i] : pos.b[i]] || "0";
  return s;
}

// ---- names of squares and moves

/** A square's name: its number (1 to 32 or 50) or its letter and row (a1 to h8, a1 at the lower left). */
export function squareName(sq, rules) {
  const n = rules.n;
  if (rules.notation === "alg") return `${"abcdefghij"[colOf(sq, n)]}${n - rowOf(sq, n)}`;
  return String(geometry(n).number[sq]);
}

/** A move written as players write it: 11-15 for a step, 22x15x6 for a capture with every landing. */
export function moveName(m, rules) {
  const names = m.path.map((sq) => squareName(sq, rules));
  return m.caps.length ? names.join("x") : names.join("-");
}

/** Reads a move name back for the given position (the first legal move whose path it names). */
export function parseMove(pos, rules, text) {
  const parts = String(text).trim().toLowerCase().split(/[-x:]/);
  const list = legalMoves(pos, rules, true);
  return (
    list.find((m) => m.path.length === parts.length && m.path.every((sq, i) => squareName(sq, rules) === parts[i])) ||
    null
  );
}

/** A square from its name, or -1. */
export function squareFromName(name, rules) {
  const n = rules.n;
  for (const sq of geometry(n).squares) if (squareName(sq, rules) === String(name).toLowerCase()) return sq;
  return -1;
}

// ---- why a move is refused

/**
 * Why the side to move may not move from `from` (to `to`, when given), in terms a player can be told:
 *   { why: "mustCapture", pieces } a capture elsewhere is compulsory;
 *   { why: "kingFirst", pieces } a king can capture, so a king must;
 *   { why: "most", count, pieces } a capture of more pieces is compulsory;
 *   { why: "continue", pieces } a capture must go on while it can;
 *   { why: "forward" } men step forwards only; { why: "short" } kings step one square (short kings);
 *   { why: "notYours" }, { why: "empty" }, { why: "blocked" }, { why: "far" } other refusals;
 *   null when the move is legal.
 * `pieces` are the squares that may move.
 */
export function whyNot(pos, rules, from, to = -1, legal = null) {
  const list = legal || legalMoves(pos, rules, true);
  const n = rules.n;
  const piece = pos.b[from];
  if (!piece) return { why: "empty" };
  if (piece * pos.side < 0) return { why: "notYours" };
  const mine = list.filter((m) => m.from === from);
  if (to >= 0 && mine.some((m) => m.path[1] === to || m.to === to)) return null;
  if (to < 0 && mine.length) return null;
  const pieces = Array.from(new Set(list.map((m) => m.from)));
  if (list.length && list[0].caps.length) {
    const all = allCaptures(pos, rules);
    const own = all.filter((m) => m.from === from);
    if (own.length && rules.kingFirst && !own[0].king && list[0].king) return { why: "kingFirst", pieces };
    if (own.length && rules.most) return { why: "most", count: list[0].caps.length, pieces };
    if (!own.length || !mine.length) return { why: "mustCapture", pieces };
    return { why: "mustCapture", pieces: [from] };
  }
  if (to >= 0) {
    const king = piece === 2 || piece === -2;
    const dr = rowOf(to, n) - rowOf(from, n);
    const dc = colOf(to, n) - colOf(from, n);
    if (Math.abs(dr) !== Math.abs(dc) || dr === 0) return { why: "far" };
    if (!king && Math.sign(dr) === pos.side) return { why: "forward" };
    if (king && !rules.flying && Math.abs(dr) > 1) return { why: "short" };
    if (!king && Math.abs(dr) > 1) return { why: "far" };
  }
  return { why: "blocked", pieces };
}

// ---- the end of a game

/**
 * The few-pieces endings of the international rules: 16 moves each for three kings, two kings and a man, or a king
 * and two men against a lone king; 5 moves each for two kings, a king and a man, or a king against a lone king.
 * Returns the moves each side has, or 0 when the position is none of these.
 */
export function fewLimit(b) {
  const c = count(b);
  const lone = (k, m) => k === 1 && m === 0;
  for (const [ak, am, bk, bm] of [
    [c.lk, c.lm, c.dk, c.dm],
    [c.dk, c.dm, c.lk, c.lm],
  ]) {
    if (!lone(bk, bm) || ak < 1) continue;
    const total = ak + am;
    if (total === 3) return 16;
    if (total <= 2) return 5;
  }
  return 0;
}

/**
 * Whether a game has ended after its positions so far (`positions` from the start, the last the current one) and
 * the moves between them: { winner: 1 | -1, why: "noMoves" } when the side to move cannot move (it has no pieces
 * or every piece is blocked), { winner: 0, why: "repetition" | "quiet" | "few" } for the draws, else null.
 */
export function outcome(positions, moves, rules) {
  const pos = positions[positions.length - 1];
  if (!legalMoves(pos, rules).length) return { winner: -pos.side, why: "noMoves" };
  const key = positionKey(pos);
  let seen = 0;
  for (const p of positions) if (positionKey(p) === key) seen++;
  if (seen >= 3) return { winner: 0, why: "repetition" };
  if (rules.few) {
    // A lone king against a lone king is drawn at once.
    const c = count(pos.b);
    if (!c.lm && !c.dm && c.lk === 1 && c.dk === 1) return { winner: 0, why: "few" };
  }
  let quiet = 0;
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i];
    const p = positions[i].b[m.from];
    if (m.caps.length || p === 1 || p === -1) break;
    quiet++;
  }
  if (quiet >= rules.quiet * 2) return { winner: 0, why: "quiet" };
  if (rules.few) {
    const limit = fewLimit(pos.b);
    if (limit) {
      // Counted from the move that made the ending: its piece count and kind stay the same since.
      let since = 0;
      for (let i = positions.length - 2; i >= 0; i--) {
        if (
          fewLimit(positions[i].b) !== limit ||
          count(positions[i].b).light + count(positions[i].b).dark !== count(pos.b).light + count(pos.b).dark
        )
          break;
        since++;
      }
      if (since >= limit * 2) return { winner: 0, why: "few" };
    }
  }
  return null;
}

/** A board from a short text: rows from the top, "." or " " empty, "w"/"W" light man/king, "b"/"B" dark man/king. */
export function boardFromText(text, n) {
  const rows = String(text)
    .split("\n")
    .map((r) => r.replace(/\s+$/, ""))
    .filter((r) => r.length);
  const b = new Int8Array(n * n);
  rows.forEach((row, r) => {
    for (let c = 0; c < n && c < row.length; c++) {
      const ch = row[c];
      const v = ch === "w" ? 1 : ch === "W" ? 2 : ch === "b" ? -1 : ch === "B" ? -2 : 0;
      if (v && !isDark(r * n + c, n)) throw new Error(`a piece on a light square at row ${r}, column ${c}`);
      b[r * n + c] = v;
    }
  });
  return b;
}
