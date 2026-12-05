// Checks the rules without a browser (Node 22):
//  - five in a row wins across, down and along both diagonals, at the board's edges and corners, on every size;
//  - four does not, and a line that runs off one edge and on at the other is no line;
//  - overlines (six or more) by the rule: they win under "free", never under "exact", only for White under renju;
//  - renju's forbidden points for Black: two open threes, two fours (also two in one line), an overline; a three
//    blocked at one end is no open three; four-three is allowed; a stone that makes exactly five always is;
//  - a full board without a winner is a draw;
//  - the openings' rules for the first stones, and the names of points.
// Run: node dev/check-rules.mjs
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";

const problems = [];
let count = 0;
const check = (cond, what) => {
  count++;
  if (!cond) problems.push(what);
};

const at = (n, x, y) => y * n + x;
function boardWith(n, black, white = []) {
  const cells = new Uint8Array(n * n);
  for (const [x, y] of black) cells[at(n, x, y)] = R.BLACK;
  for (const [x, y] of white) cells[at(n, x, y)] = R.WHITE;
  return cells;
}
const line = (x, y, dx, dy, len) => Array.from({ length: len }, (_, k) => [x + k * dx, y + k * dy]);

// ---- five wins, four does not, on every size and at the edges
for (const n of R.SIZES) {
  const m = Math.floor(n / 2);
  const shapes = [
    ["across", line(m - 2, m, 1, 0, 5)],
    ["down", line(m, m - 2, 0, 1, 5)],
    ["diagonal", line(m - 2, m - 2, 1, 1, 5)],
    ["other diagonal", line(m - 2, m + 2, 1, -1, 5)],
    ["top edge", line(0, 0, 1, 0, 5)],
    ["right edge", line(n - 1, n - 5, 0, 1, 5)],
    ["into the corner", line(n - 5, n - 5, 1, 1, 5)],
    ["from the bottom-left corner", line(0, n - 1, 1, -1, 5)],
  ];
  for (const [name, stones] of shapes) {
    for (const rule of R.RULES) {
      for (const c of [R.BLACK, R.WHITE]) {
        const cells = c === R.BLACK ? boardWith(n, stones) : boardWith(n, [], stones);
        const last = at(n, ...stones[2]);
        const won = R.winningLine(cells, n, last, c, rule);
        check(won && won.length === 5, `${n}×${n} ${rule}: five ${name} for colour ${c} does not win`);
        const four = c === R.BLACK ? boardWith(n, stones.slice(0, 4)) : boardWith(n, [], stones.slice(0, 4));
        check(!R.winningLine(four, n, at(n, ...stones[1]), c, rule), `${n}×${n} ${rule}: four ${name} wins`);
        const empty = c === R.BLACK ? boardWith(n, stones.slice(1)) : boardWith(n, [], stones.slice(1));
        const before = empty.join();
        check(R.makesFive(empty, n, at(n, ...stones[0]), c, rule), `${n}×${n}: makesFive misses ${name}`);
        check(empty.join() === before, "makesFive changed the board");
      }
    }
  }
  // Consecutive cells that wrap from one row to the next are no line.
  const wrap = boardWith(n, [
    [n - 2, 3],
    [n - 1, 3],
    [0, 4],
    [1, 4],
    [2, 4],
  ]);
  check(!R.winningLine(wrap, n, at(n, 0, 4), R.BLACK, "free"), `${n}×${n}: a line across the edge wins`);
  const wrapDiag = boardWith(n, [
    [n - 2, 1],
    [n - 1, 2],
    [0, 3],
    [1, 4],
    [2, 5],
  ]);
  check(!R.winningLine(wrapDiag, n, at(n, 0, 3), R.BLACK, "free"), `${n}×${n}: a diagonal across the edge wins`);
}

// ---- overlines by the rule
{
  const n = 15;
  const six = line(3, 7, 1, 0, 6);
  const b = boardWith(n, six);
  const w = boardWith(n, [], six);
  const i = at(n, 5, 7);
  check(R.winningLine(b, n, i, R.BLACK, "free")?.length === 6, "free: six in a row does not win");
  check(!R.winningLine(b, n, i, R.BLACK, "exact"), "exact: six in a row wins for Black");
  check(!R.winningLine(w, n, i, R.WHITE, "exact"), "exact: six in a row wins for White");
  check(!R.winningLine(b, n, i, R.BLACK, "renju"), "renju: six in a row wins for Black");
  check(R.winningLine(w, n, i, R.WHITE, "renju"), "renju: six in a row does not win for White");
  // Exactly five next to a gap and another stone is still five.
  const gap = boardWith(n, [...line(3, 7, 1, 0, 5), [9, 7]]);
  check(R.winningLine(gap, n, at(n, 4, 7), R.BLACK, "exact"), "exact: five beside a gap does not win");
}

// ---- renju's forbidden points (Black on 15 × 15 around the centre, p = H8)
{
  const n = 15;
  const p = at(n, 7, 7);
  const cases = [
    [
      "two open threes",
      [
        [5, 7],
        [6, 7],
        [7, 5],
        [7, 6],
      ],
      [],
      "threeThree",
    ],
    [
      "a three blocked at one end and an open three",
      [
        [5, 7],
        [6, 7],
        [7, 5],
        [7, 6],
      ],
      [[8, 7]],
      null,
    ],
    [
      "two diagonal open threes",
      [
        [5, 5],
        [6, 6],
        [9, 5],
        [8, 6],
      ],
      [],
      "threeThree",
    ],
    [
      "split threes (X.X with the stone)",
      [
        [4, 7],
        [6, 7],
        [7, 4],
        [7, 6],
      ],
      [],
      "threeThree",
    ],
    [
      "two fours",
      [
        [4, 7],
        [5, 7],
        [6, 7],
        [7, 4],
        [7, 5],
        [7, 6],
      ],
      [],
      "fourFour",
    ],
    [
      "two fours in one line (X.XXX.X)",
      [
        [3, 7],
        [5, 7],
        [6, 7],
        [9, 7],
      ],
      [],
      "fourFour",
    ],
    [
      "an overline",
      [
        [4, 7],
        [5, 7],
        [6, 7],
        [8, 7],
        [9, 7],
      ],
      [],
      "overline",
    ],
    [
      "four and three",
      [
        [4, 7],
        [5, 7],
        [6, 7],
        [7, 5],
        [7, 6],
      ],
      [],
      null,
    ],
    [
      "five that also makes two fours",
      [
        [3, 7],
        [4, 7],
        [5, 7],
        [6, 7],
        [7, 4],
        [7, 5],
        [7, 6],
      ],
      [],
      null,
    ],
    [
      "one open three",
      [
        [5, 7],
        [6, 7],
      ],
      [],
      null,
    ],
    // The three's only straight four would need an overline point: it is no open three.
    [
      "a three that can only become an overline",
      [
        [5, 7],
        [6, 7],
        [7, 5],
        [7, 6],
        [3, 7],
      ],
      [[9, 7]],
      null,
    ],
  ];
  for (const [name, black, white, want] of cases) {
    const cells = boardWith(n, black, white);
    const got = R.forbiddenAt(cells, n, p);
    check(got === want, `renju, ${name}: ${got}, expected ${want}`);
  }
  // White is never limited, and the game asks only of Black.
  const g = M.createGame({ mode: "duo", n, rule: "renju" });
  const cells = boardWith(n, [
    [5, 7],
    [6, 7],
    [7, 5],
    [7, 6],
  ]);
  check(M.whyNot(g, cells, p) === "threeThree", "the game lets Black play a double three");
  g.first = R.WHITE;
  check(M.whyNot(g, cells, p) === null, "the game stops White on a point forbidden to Black");
  const free = M.createGame({ mode: "duo", n, rule: "free" });
  check(M.whyNot(free, cells, p) === null, "free rule: a double three is refused");
}

// ---- a full board without a winner is a draw
for (const n of R.SIZES) {
  // A pattern with no run longer than two in any direction.
  const colour = (x, y) => (Math.floor((x + 2 * y) / 2) % 2 === 0 ? R.BLACK : R.WHITE);
  const cells = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) cells[at(n, x, y)] = colour(x, y);
  let longest = 0;
  for (let i = 0; i < n * n; i++) {
    for (const rule of R.RULES) if (R.winningLine(cells, n, i, cells[i], rule)) longest = 5;
  }
  check(longest === 0, `${n}×${n}: the draw pattern has a five`);
  const last = at(n, n - 1, n - 1);
  const setup = { b: [], w: [] };
  for (let i = 0; i < n * n; i++) if (i !== last) (cells[i] === R.BLACK ? setup.b : setup.w).push(i);
  const g = M.createGame({ mode: "duo", n, rule: "free", setup, first: cells[last] });
  const r = M.play(g, last);
  check(r.ok && g.result && g.result.winner === R.EMPTY, `${n}×${n}: a full board is no draw`);
}

// ---- openings
for (const n of R.SIZES) {
  const c = (n - 1) / 2;
  const centre = at(n, c, c);
  check(R.openingAllows("pro", n, 0, centre), `${n}: pro refuses the centre`);
  check(!R.openingAllows("pro", n, 0, centre + 1), `${n}: pro allows a first stone off the centre`);
  check(R.openingAllows("pro", n, 1, centre + 1), `${n}: pro limits White's first stone`);
  check(!R.openingAllows("pro", n, 2, at(n, c + 2, c - 2)), `${n}: pro allows Black's second stone 2 away`);
  check(R.openingAllows("pro", n, 2, at(n, c + 3, c)), `${n}: pro refuses Black's second stone 3 away`);
  check(!R.openingAllows("longpro", n, 2, at(n, c + 3, c + 3)), `${n}: long pro allows 3 away`);
  check(R.openingAllows("longpro", n, 2, at(n, c - 4, c + 1)), `${n}: long pro refuses 4 away`);
  check(R.openingAllows("free", n, 0, 0) && R.openingAllows("swap", n, 2, 0), `${n}: free or swap limits a stone`);
  const g = M.createGame({ mode: "duo", n, opening: "pro" });
  check(M.play(g, 0).why === "opening", `${n}: the game lets pro's first stone go off the centre`);
  check(M.play(g, centre).ok && M.play(g, centre + 1).ok, `${n}: pro's first stones refused`);
  check(M.play(g, at(n, c + 1, c + 2)).why === "opening", `${n}: the game lets Black's second stone near`);
}

// ---- names of points
for (const n of R.SIZES) {
  let ok = true;
  for (let i = 0; i < n * n; i++) if (R.parseCoord(n, R.coord(n, i).toLowerCase()) !== i) ok = false;
  check(ok, `${n}: point names do not read back`);
}
check(R.coord(15, at(15, 7, 7)) === "H8", `the centre of 15 × 15 is ${R.coord(15, at(15, 7, 7))}`);
check(R.coord(19, at(19, 0, 0)) === "A19" && R.coord(11, at(11, 10, 10)) === "K1", "corner names");
check(R.parseCoord(15, "z9") === -1 && R.parseCoord(11, "m3") === -1, "a name off the board reads as a point");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`rules: ok (${count} checks)`);
