// Checks the rules without a browser (Node 22):
//  - move counts from the start position (perft) against the published counts: English checkers to 8 moves
//    (9 with --full), international draughts to 7 (8 with --full); dáma equals English while no king is made;
//  - hand-built positions: flying kings and their landings, a king blocked by two pieces in a row, a king's capture
//    first in dáma (not in English), the free choice of capture against the most-pieces rule, men capturing
//    backwards only in international draughts, crowning in the middle of a capture (English ends there,
//    international goes on as a man and is crowned only at the end), short kings, no piece jumped twice;
//  - why a move is refused, for each refusal;
//  - the end of a game: no move left, no pieces left, the third repetition, the quiet moves of each set
//    (40, 30 and 25 moves each) and international draughts' few-pieces endings (16 and 5 moves each);
//  - the names of squares and moves in each set's notation, read back.
// Run: node dev/check-rules.mjs [--full]
import * as R from "../package/js/game/rules.mjs";
import { rng } from "../package/js/game/ai.mjs";

const FULL = process.argv.includes("--full");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const names = (moves, rules) => moves.map((m) => R.moveName(m, rules)).sort();
const pos = (rows, rules, side) => ({ b: R.boardFromText(rows.join("\n"), R.ruleset(rules).n), side });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- perft

const PUBLISHED = {
  english: [7, 49, 302, 1469, 7361, 36768, 179740, 845931, 3963680],
  international: [9, 81, 658, 4265, 27117, 167140, 1049442, 6483961],
};
const DEPTH = { english: FULL ? 9 : 8, international: FULL ? 8 : 7 };
for (const [id, counts] of Object.entries(PUBLISHED)) {
  const rules = R.ruleset(id);
  const start = R.initial(rules);
  for (let d = 1; d <= DEPTH[id]; d++) {
    const got = R.perft(start, rules, d);
    check(got === counts[d - 1], `${id} perft(${d}) = ${got}, published ${counts[d - 1]}`);
  }
}
{
  const e = R.ruleset("english");
  const d = R.ruleset("dama");
  // Dáma differs from English only once a king is made, which takes longer than six moves; its first move is light's.
  for (let k = 1; k <= 6; k++)
    check(R.perft(R.initial(d), d, k) === PUBLISHED.english[k - 1], `dama perft(${k}) differs before any king`);
  check(
    R.initial(e).side === R.DARK && R.initial(d).side === R.LIGHT,
    "the first colour of English (dark) or dáma (light)",
  );
  check(R.initial(R.ruleset("international")).side === R.LIGHT, "light moves first in international draughts");
  const c = R.count(R.initial(R.ruleset("international")).b);
  check(c.light === 20 && c.dark === 20, "international draughts starts with 20 pieces each");
}

// ---- flying kings

{
  const p = pos(
    ["........", "........", "........", "........", "........", "..b.....", "........", "W......."],
    "dama",
    R.LIGHT,
  );
  const got = names(R.legalMoves(p, R.ruleset("dama")), R.ruleset("dama"));
  check(same(got, ["a1xd4", "a1xe5", "a1xf6", "a1xg7", "a1xh8"]), `a flying king lands on any square beyond: ${got}`);
  const blocked = pos(
    ["........", "........", "........", "........", "...b....", "..b.....", "........", "W......."],
    "dama",
    R.LIGHT,
  );
  check(
    same(names(R.legalMoves(blocked, R.ruleset("dama")), R.ruleset("dama")), ["a1-b2"]),
    "a king cannot jump two pieces in a row",
  );
  const free = pos(
    ["........", "........", "........", "........", "...W....", "........", "........", "........"],
    "dama",
    R.LIGHT,
  );
  check(R.legalMoves(free, R.ruleset("dama")).length === 13, "a flying king on d4 of an empty board has 13 moves");
  check(R.legalMoves(free, R.ruleset("english")).length === 4, "a short king on d4 has 4 moves");
  const far = pos(
    ["........", "........", "........", "........", "........", "..b.....", "........", "W......."],
    "english",
    R.LIGHT,
  );
  check(
    R.legalMoves(far, R.ruleset("english")).every((m) => !m.caps.length),
    "a short king does not capture at a distance",
  );
  // A king on the long diagonal of 10 × 10 takes one piece and lands on any of the seven squares beyond; it never
  // turns back over the same piece.
  const intl = R.ruleset("international");
  const b = new Int8Array(100);
  b[90] = 2;
  b[72] = -1;
  const m = R.legalMoves({ b, side: R.LIGHT }, intl);
  check(
    m.length === 7 && m.every((x) => x.caps.length === 1 && x.caps[0] === 72),
    `a king takes a piece once: ${m.length} moves`,
  );
}

// ---- which capture: a king first (dáma), any (English), the most (international)

{
  const rows = ["........", "........", "........", "........", ".b...b..", "..w...W.", "........", "........"];
  const en = R.legalMoves(pos(rows, "english", R.LIGHT), R.ruleset("english"));
  check(
    en.length === 2 && en.some((m) => m.king) && en.some((m) => !m.king),
    "English: a man's and a king's capture are both legal",
  );
  const dm = R.legalMoves(pos(rows, "dama", R.LIGHT), R.ruleset("dama"));
  check(dm.length > 0 && dm.every((m) => m.king), "dáma: when a king can capture, only a king may");
  const why = R.whyNot(pos(rows, "dama", R.LIGHT), R.ruleset("dama"), 42);
  check(
    why && why.why === "kingFirst",
    `dáma: the man is refused because a king's capture comes first (${why && why.why})`,
  );
  // One man can take two pieces, another one: both are legal in dáma, only the two in international draughts.
  const choice = ["........", "........", "........", "....b.b.", ".......w", "..b.....", ".w......", "........"];
  const d2 = R.legalMoves(pos(choice, "dama", R.LIGHT), R.ruleset("dama"));
  check(
    same(d2.map((m) => m.caps.length).sort(), [1, 2]),
    `dáma: a free choice between a capture of 1 and of 2 (${d2.map((m) => m.caps.length)})`,
  );
  const ib = new Int8Array(100);
  for (const [sq, v] of [
    [81, 1],
    [72, -1],
    [54, -1],
    [69, 1],
    [58, -1],
  ])
    ib[sq] = v;
  const ip = { b: ib, side: R.LIGHT };
  const i2 = R.legalMoves(ip, R.ruleset("international"));
  check(
    i2.length === 1 && i2[0].caps.length === 2,
    `international: only the capture of the most pieces (${i2.map((m) => m.caps.length)})`,
  );
  const w = R.whyNot(ip, R.ruleset("international"), 69);
  check(
    w && w.why === "most" && w.count === 2,
    `international: the other man is refused for taking fewer (${w && w.why})`,
  );
}

// ---- men capturing backwards, crowning in a capture

{
  const back = ["........", "........", "........", "....w...", "...b....", "........", "........", "........"];
  const en = R.legalMoves(pos(back, "english", R.LIGHT), R.ruleset("english"));
  check(
    en.every((m) => !m.caps.length),
    "English men do not capture backwards",
  );
  const dm = R.legalMoves(pos(back, "dama", R.LIGHT), R.ruleset("dama"));
  check(
    dm.every((m) => !m.caps.length),
    "dáma men do not capture backwards",
  );
  const ib = new Int8Array(100);
  ib[45] = 1;
  ib[54] = -1;
  const im = R.legalMoves({ b: ib, side: R.LIGHT }, R.ruleset("international"));
  check(im.length === 1 && im[0].caps[0] === 54, "international men capture backwards");
  // English: a man crowned by a capture stops there, though a king could go on.
  const crown = ["........", "....b.b.", "...w....", "........", "........", "........", "........", "........"];
  const ec = R.legalMoves(pos(crown, "english", R.LIGHT), R.ruleset("english"));
  check(
    ec.length === 1 && ec[0].crown && ec[0].caps.length === 1 && ec[0].to === 5,
    `English: crowned in a capture, the move ends (${ec.map((m) => R.moveName(m, R.ruleset("english")))})`,
  );
  // International: a man passing over the far row goes on as a man and is not crowned; ending there, it is.
  const pass = new Int8Array(100);
  pass[21] = 1;
  pass[12] = -1;
  pass[14] = -1;
  const pm = R.legalMoves({ b: pass, side: R.LIGHT }, R.ruleset("international"));
  check(
    pm.length === 1 && !pm[0].crown && pm[0].caps.length === 2 && pm[0].to === 25,
    "international: passing over the far row, a man stays a man",
  );
  const end = new Int8Array(100);
  end[21] = 1;
  end[12] = -1;
  const em = R.legalMoves({ b: end, side: R.LIGHT }, R.ruleset("international"));
  check(em.length === 1 && em[0].crown, "international: ending on the far row, a man is crowned");
  const dc = R.legalMoves(pos(crown, "dama", R.LIGHT), R.ruleset("dama"));
  check(dc.length === 1 && dc[0].crown && dc[0].caps.length === 1, "dáma: crowned in a capture, the move ends");
}

// ---- refusals

{
  const rules = R.ruleset("english");
  const p = pos(
    ["........", "........", "........", "........", "...b....", "..w.....", ".......w", "........"],
    "english",
    R.LIGHT,
  );
  const w1 = R.whyNot(p, rules, 55);
  check(
    w1 && w1.why === "mustCapture" && w1.pieces.includes(42),
    `a piece that cannot capture is refused while another can (${w1 && w1.why})`,
  );
  const q = pos(
    ["........", "........", "........", "........", "........", "..w.....", "........", "........"],
    "english",
    R.LIGHT,
  );
  const w2 = R.whyNot(q, rules, 42, 51);
  check(w2 && w2.why === "forward", `a man moving backwards is refused (${w2 && w2.why})`);
  const k = pos(
    ["........", "........", "........", "........", "...W....", "........", "........", "........"],
    "english",
    R.LIGHT,
  );
  const w3 = R.whyNot(k, rules, 35, 21);
  check(w3 && w3.why === "short", `a short king moving two squares is refused (${w3 && w3.why})`);
  const w4 = R.whyNot(q, rules, 42, 43);
  check(w4 && w4.why === "far", `a move off the diagonal is refused (${w4 && w4.why})`);
  check(R.whyNot(q, rules, 42, 33) === null, "a legal move is not refused");
  const w5 = R.whyNot({ b: q.b, side: R.DARK }, rules, 42);
  check(w5 && w5.why === "notYours", "the other side's piece is refused");
}

// ---- the end of a game

function walk(rules, rows, side, plies, seed) {
  const r = rng(seed);
  let p = pos(rows, rules.id, side);
  const positions = [p];
  const moves = [];
  const seen = new Set([R.positionKey(p)]);
  for (let k = 0; k < plies; k++) {
    const legal = R.legalMoves(p, rules).filter((m) => {
      if (m.caps.length) return false;
      const next = R.play(p, m);
      if (seen.has(R.positionKey(next))) return false;
      const reply = R.legalMoves(next, rules);
      return reply.length && !reply[0].caps.length;
    });
    if (!legal.length) return null;
    const m = legal[Math.floor(r() * legal.length)];
    p = R.play(p, m);
    seen.add(R.positionKey(p));
    positions.push(p);
    moves.push(m);
  }
  return { positions, moves };
}

function quietWalk(id, rows, plies) {
  const rules = R.ruleset(id);
  for (let seed = 1; seed < 200; seed++) {
    const w = walk(rules, rows, R.LIGHT, plies, seed);
    if (w) return w;
  }
  return null;
}

{
  const kings8 = [".B...B..", "........", "........", "........", "........", "........", "........", "W.....W."];
  for (const [id, each] of [
    ["english", 40],
    ["dama", 30],
  ]) {
    const rules = R.ruleset(id);
    const w = quietWalk(id, kings8, each * 2);
    check(Boolean(w), `${id}: a walk of king moves for the quiet rule`);
    if (w) {
      const before = R.outcome(w.positions.slice(0, -1), w.moves.slice(0, -1), rules);
      const after = R.outcome(w.positions, w.moves, rules);
      check(before === null, `${id}: no draw after ${each * 2 - 1} quiet moves (${before && before.why})`);
      check(
        after && after.why === "quiet" && after.winner === 0,
        `${id}: drawn after ${each} quiet moves each (${after && after.why})`,
      );
    }
  }
  const intl = R.ruleset("international");
  const rows10 = [
    ".B.B......",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "W.W.......",
  ];
  const w = quietWalk("international", rows10, 50);
  check(Boolean(w), "international: a walk of king moves for the quiet rule");
  if (w) {
    check(
      R.outcome(w.positions.slice(0, -1), w.moves.slice(0, -1), intl) === null,
      "international: no draw after 49 quiet moves",
    );
    const o = R.outcome(w.positions, w.moves, intl);
    check(o && o.why === "quiet", `international: drawn after 25 king moves each (${o && o.why})`);
  }
  // A man's move resets the count.
  const rules = R.ruleset("english");
  const mixed = [".B...B..", "........", "........", "........", "........", "........", ".w......", "W.....W."];
  const wm = quietWalk("english", mixed, 30);
  if (wm) {
    const manMoved = wm.moves.some((m, i) => Math.abs(wm.positions[i].b[m.from]) === 1);
    if (manMoved) check(R.outcome(wm.positions, wm.moves, rules) === null, "a man's move resets the quiet count");
  }
  // The few-pieces endings: three kings against one, 16 moves each; two against one, 5 moves each.
  const few3 = [
    ".B........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "W.W.W.....",
  ];
  const w3 = quietWalk("international", few3, 32);
  check(Boolean(w3), "international: a walk for the 16-move ending");
  if (w3) {
    check(
      R.outcome(w3.positions.slice(0, -1), w3.moves.slice(0, -1), intl) === null,
      "international: 3 kings against 1, no draw after 31 moves",
    );
    const o = R.outcome(w3.positions, w3.moves, intl);
    check(o && o.why === "few", `international: 3 kings against 1, drawn after 16 moves each (${o && o.why})`);
  }
  const few2 = [
    ".B........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
    "W.W.......",
  ];
  const w2 = quietWalk("international", few2, 10);
  if (w2) {
    check(
      R.outcome(w2.positions.slice(0, -1), w2.moves.slice(0, -1), intl) === null,
      "international: 2 kings against 1, no draw after 9 moves",
    );
    const o = R.outcome(w2.positions, w2.moves, intl);
    check(o && o.why === "few", `international: 2 kings against 1, drawn after 5 moves each (${o && o.why})`);
  }
  check(
    R.fewLimit(R.boardFromText(few3.join("\n"), 10)) === 16 && R.fewLimit(R.boardFromText(few2.join("\n"), 10)) === 5,
    "the few-pieces limits",
  );
  check(!R.ruleset("english").few && !R.ruleset("dama").few, "the few-pieces endings are international draughts' only");
  const lone = R.boardFromText(
    [
      ".B........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "W.........",
    ].join("\n"),
    10,
  );
  const lo = R.outcome([{ b: lone, side: R.LIGHT }], [], intl);
  check(lo && lo.why === "few" && lo.winner === 0, "international: a lone king against a lone king is drawn at once");
}

{
  // The third time a position comes up with the same side to move, the game is drawn.
  const rules = R.ruleset("english");
  let p = pos(
    [".B......", "........", "........", "........", "........", "........", "........", "......W."],
    "english",
    R.LIGHT,
  );
  const positions = [p];
  const moves = [];
  const cycle = [
    [62, 55],
    [1, 8],
    [55, 62],
    [8, 1],
  ];
  let at = -1;
  for (let k = 0; k < 8; k++) {
    const [from, to] = cycle[k % 4];
    const m = R.legalMoves(p, rules).find((x) => x.from === from && x.to === to);
    p = R.play(p, m);
    positions.push(p);
    moves.push(m);
    const o = R.outcome(positions, moves, rules);
    if (o && at < 0) at = k + 1;
  }
  check(at === 8, `drawn by the third repetition after 8 moves, not before (${at})`);
  const blocked = pos(
    [".b......", "w.w.....", "...w....", "........", "........", "........", "........", "........"],
    "english",
    R.DARK,
  );
  const o = R.outcome([blocked], [], rules);
  check(o && o.winner === R.LIGHT && o.why === "noMoves", "a side whose pieces are all blocked loses");
  const none = pos(
    ["........", "........", "........", "....w...", "........", "........", "........", "........"],
    "english",
    R.DARK,
  );
  const o2 = R.outcome([none], [], rules);
  check(o2 && o2.winner === R.LIGHT, "a side without pieces loses");
}

// ---- names

{
  const e = R.ruleset("english");
  check(
    same(names(R.legalMoves(R.initial(e), e), e), ["10-14", "10-15", "11-15", "11-16", "12-16", "9-13", "9-14"]),
    "English opening moves by square numbers",
  );
  const d = R.ruleset("dama");
  check(
    same(names(R.legalMoves(R.initial(d), d), d), ["a3-b4", "c3-b4", "c3-d4", "e3-d4", "e3-f4", "g3-f4", "g3-h4"]),
    "dáma opening moves by letters and rows",
  );
  const i = R.ruleset("international");
  check(
    same(names(R.legalMoves(R.initial(i), i), i), [
      "31-26",
      "31-27",
      "32-27",
      "32-28",
      "33-28",
      "33-29",
      "34-29",
      "34-30",
      "35-30",
    ]),
    "international opening moves by square numbers",
  );
  for (const rules of [e, d, i]) {
    for (const m of R.legalMoves(R.initial(rules), rules)) {
      const back = R.parseMove(R.initial(rules), rules, R.moveName(m, rules));
      check(back && back.from === m.from && back.to === m.to, `${rules.id}: ${R.moveName(m, rules)} reads back`);
    }
    for (const sq of R.geometry(rules.n).squares)
      check(R.squareFromName(R.squareName(sq, rules), rules) === sq, `${rules.id}: square ${sq} reads back`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`rules: ok (${checks} checks; perft English to ${DEPTH.english}, international to ${DEPTH.international})`);
