// Checks the rules and a game's life without a browser (Node 22): matching (three or more of a colour pop, two do
// not), which bubbles fall, pebbles, sparks, prisms and ripples, the ceiling coming down, endless rows coming in,
// winning and losing (the line, no shots left), stars, the charge, the waiting bubbles, scoring, and saving and
// restoring a game (it goes on exactly as it would have).
// Run: node dev/check-rules.mjs

import * as G from "../package/js/game/game.mjs";
import * as H from "../package/js/game/hex.mjs";
import * as Rl from "../package/js/game/rules.mjs";
import { levelById } from "../package/js/game/levels.mjs";
import { play } from "./bot.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const _ = null;
const P = Rl.PEBBLE;
const S = Rl.SPARK;
/** A board from rows written short (missing cells are empty). */
const board = (rows, shift = 0, top = 0) => ({
  rows: rows.map((row) => Array.from({ length: H.COLS }, (x, i) => (i < row.length ? row[i] : null))),
  shift,
  top,
});
const kinds = (b) =>
  b.rows
    .map((row) =>
      row
        .slice(0, 6)
        .map((k) => (k === null ? "." : k))
        .join(""),
    )
    .join("/");

// ---- matching
{
  const b = board([[0, 0, _, 1]]);
  const res = Rl.settle(b, 0, 2, 0, [0, 1]);
  check(res.popped.length === 3, `three of a colour pop (popped ${res.popped.length})`);
  check(Rl.at(b, 0, 3) === 1, "a bubble of another colour stays");
  const two = board([[0, _, _, 1]]);
  const res2 = Rl.settle(two, 0, 1, 0, [0, 0]);
  check(res2.popped.length === 0 && Rl.at(two, 0, 1) === 0, "two of a colour stay");
  const d = Rl.settle(board([[2, 2, 2, 2, _]]), 0, 4, 2, [0, 3]).popped;
  check(
    d.length === 5 && d.find((p) => p.c === 4).d === 0 && d.find((p) => p.c === 0).d === 4,
    "a group pops with its distances",
  );
}

// ---- falling: what nothing holds falls, what hangs on stays
{
  // Row 0 holds two 1s and a 3; row 1 (narrow) hangs a 2 under the 1s and a 4 under the 3.
  const b = board([
    [1, 1, _, 3],
    [2, _, 4],
  ]);
  const res = Rl.settle(b, 0, 2, 1, [0, 1]);
  check(res.popped.length === 3, "the shot pops the 1s");
  check(
    res.fell.length === 1 && res.fell[0].r === 1 && res.fell[0].c === 0,
    `the 2 below falls (${JSON.stringify(res.fell)})`,
  );
  check(Rl.at(b, 1, 2) === 4 && Rl.at(b, 0, 3) === 3, "the 4 still hangs from the 3");
  check(Rl.floating(board([[_, 1], [_, _], [5]])).length === 1, "a bubble two rows down with nothing above floats");
}

// ---- pebbles never match and fall when cut loose
{
  const b = board([
    [0, 0, _],
    [P, P],
  ]);
  const res = Rl.settle(b, 0, 2, 0, [0, 1]);
  check(res.popped.length === 3 && res.popped.every((p) => p.kind === 0), "pebbles do not pop with a colour");
  check(res.fell.length === 2 && res.fell.every((p) => p.kind === P), "pebbles fall when nothing holds them");
  const b2 = board([[P, P, _, 1]]);
  check(Rl.settle(b2, 0, 2, 1, [0, 3]).popped.length === 0, "pebbles never count toward a group");
}

// ---- sparks burst when a neighbour pops and take every neighbour with them, chains included
{
  // Row 0: 0 0 _ S 4 S 5 ; row 1 (narrow) under them.
  const b = board([
    [0, 0, _, S, 4, S, 5],
    [1, 1, 2, 3, P, 3],
  ]);
  const res = Rl.settle(b, 0, 2, 0, [0, 1]);
  const popped = new Set(res.popped.map((p) => `${p.r},${p.c}`));
  check(popped.has("0,3") && popped.has("0,5"), `both sparks burst in a chain (${[...popped]})`);
  check(popped.has("0,4") && popped.has("0,6") && popped.has("1,4"), "a spark pops colours and pebbles around it");
  check(res.bursts.length === 2, "two bursts reported");
  check(!popped.has("1,0"), "a bubble next to a popped colour but not to a spark stays");
}

// ---- a ripple pops everything within two steps and leaves nothing behind
{
  const rows = [];
  for (let r = 0; r < 6; r++) rows.push(new Array(H.colsIn(0, r)).fill(r === 3 ? P : r % 6));
  const b = board(rows);
  b.rows[4][5] = null;
  const res = Rl.settle(b, 4, 5, Rl.RIPPLE, [3, 5]);
  const n = H.within(0, 4, 5, 2).filter(([r, c]) => Rl.at(board(rows), r, c) !== null).length;
  check(res.popped.length === n - 1 || res.popped.length === n, `a ripple pops ${res.popped.length} of ${n}`);
  check(
    res.popped.some((p) => p.kind === P),
    "a ripple pops pebbles",
  );
  check(Rl.at(b, 4, 5) === null && res.colour === null, "a ripple leaves nothing behind");
}

// ---- a prism takes the colour it touches
{
  const b = board([[3, 3, _, 1]]);
  const res = Rl.settle(b, 0, 2, Rl.PRISM, [0, 1]);
  check(res.colour === 3 && res.popped.length === 3, `a prism next to two 3s becomes a 3 and pops (${res.colour})`);
  const b2 = board([
    [P, 2, 2],
    [_, _],
  ]);
  check(Rl.prismColour(b2, 1, 0, [0, 0]) === 2, "a prism that hits a pebble takes the colour most around it");
}

// ---- a game: a straight shot pops, the ceiling comes down after misses, the line and the shots end a try
const def = (rows, extra = {}) =>
  Object.assign(
    {
      rows: board(rows).rows,
      shift: 0,
      palette: [0, 1, 2, 3],
      count: 0,
      budget: 30,
      stars: [3, 8],
      ceilEvery: 0,
      charge: false,
      seed: 7,
    },
    extra,
  );
const up = Math.PI / 2;
{
  const g = G.createGame({ mode: "level", def: def([[1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1]]) });
  g.queue = [0, 1];
  G.fireNow(g, up);
  check(g.phase === "play" && Rl.at(g, 0, 5) === null, "a shot into two 0s pops them");
  check(g.score > 0 && g.popped === 3, "popping scores");
  const ev = G.drainEvents(g).map((e) => e.type);
  check(ev.includes("shoot") && ev.includes("land") && ev.includes("pop") && ev.includes("score"), `events ${ev}`);
}
{
  const g = G.createGame({ mode: "level", def: def([[1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1]], { ceilEvery: 2 }) });
  g.queue = [3, 3];
  G.fireNow(g, up);
  check(g.top === 0 && g.misses === 1, "one miss: the ceiling stays");
  g.queue = [3, 3];
  G.fireNow(g, (80 * Math.PI) / 180);
  check(
    g.top === H.ROW_H && g.drops === 1 && g.misses === 0,
    `two misses: the ceiling comes down a row (top ${g.top})`,
  );
  check(
    G.drainEvents(g).some((e) => e.type === "ceiling"),
    "the ceiling's event",
  );
}
{
  // The lowest bubble one row above the line: a miss below it ends the try.
  const rows = [];
  // The lowest row that still fits above the line: a bubble below it crosses the line.
  let low = 0;
  while (H.cellY(0, low + 1) + H.R <= H.LINE_Y) low++;
  for (let r = 0; r <= low; r++) rows.push(new Array(H.colsIn(0, r)).fill(r % 2 ? 1 : 2));
  const g = G.createGame({ mode: "level", def: def(rows) });
  check(!G.overLine(g), "a field above the line is not over");
  g.queue = [3, 3];
  G.fireNow(g, up);
  check(g.phase === "over" && g.reason === "line", `a bubble past the line ends the try (${g.phase} ${g.reason})`);
}
{
  const g = G.createGame({ mode: "level", def: def([[1, 2, 1, 2, 1, 2]], { budget: 1 }) });
  g.queue = [3, 3];
  G.fireNow(g, up);
  check(g.phase === "over" && g.reason === "shots", "no shots left ends the try");
  check(!G.fire(g, up), "a finished game does not fire");
}
{
  const g = G.createGame({ mode: "level", def: def([[_, _, _, _, 2, 2]], { budget: 20 }) });
  g.queue = [2, 2];
  G.fireNow(g, up);
  check(g.phase === "clear", `clearing the field wins (${g.phase})`);
  check(g.starsWon === 3 && g.bonus === 500 + 60 * 19, `three stars and the bonus (${g.starsWon}, ${g.bonus})`);
  const tight = G.createGame({ mode: "level", def: def([[_, _, _, _, 2, 2]], { budget: 5, stars: [2, 5] }) });
  tight.queue = [2, 2];
  G.fireNow(tight, up);
  check(tight.starsWon === 2, `stars follow the shots left (${tight.starsWon})`);
}

// ---- the waiting bubbles keep to the colours in the field; a swap swaps them
{
  const g = G.createGame({ mode: "level", def: def([[1, 1, 3, 3, 1, 3, 1, 3]], { palette: [0, 1, 2, 3] }) });
  check(
    g.queue.every((k) => k === 1 || k === 3),
    `only colours in the field wait (${g.queue})`,
  );
  g.queue = [1, 3];
  check(G.swap(g) && g.queue[0] === 3 && g.queue[1] === 1, "a swap");
  for (let i = 0; i < 6; i++) G.fireNow(g, (40 + i * 20) * (Math.PI / 180));
  check(
    g.queue.every((k) => Rl.presentColours(g).includes(k) || !Rl.presentColours(g).length),
    "still only colours in the field",
  );
}

// ---- the charge turns the next bubble into a prism, then a ripple
{
  const g = G.createGame({ mode: "level", def: def([[1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1]], { charge: true }) });
  g.charge = G.CHARGE_FULL - 2;
  g.queue = [0, 1];
  G.fireNow(g, up);
  check(g.queue[0] === Rl.PRISM || g.queue[1] === Rl.PRISM, `a full charge brings a prism (${g.queue})`);
  check(g.awards === 1 && g.charge < G.CHARGE_FULL, "the charge starts over");
}

// ---- scoring: a bigger drop is worth more a bubble, a run multiplies
check(G.pointsFor(3, 0, 1) === 30, "three popped score 30");
check(G.pointsFor(0, 10, 1) / 10 > G.pointsFor(0, 2, 1) / 2, "a big drop is worth more a bubble");
check(G.pointsFor(3, 0, 5) === 60 && G.pointsFor(3, 0, 50) === 90, "a run multiplies, up to three times");

// ---- endless: rows come in at the top and the field keeps its place on the screen
{
  const g = G.createGame({ mode: "endless", seed: 99 });
  check(Rl.lowestRow(g) === G.ENDLESS_START_ROWS - 1, "endless starts with six rows");
  const every = g.endless.every;
  const x0 = H.cellX(g.shift, 0, 0);
  const kind0 = g.rows[0][0];
  for (let i = 0; i < every; i++) {
    g.queue = [0, 0];
    G.fireNow(g, (20 + i * 3) * (Math.PI / 180));
  }
  check(g.endless.rows === 1, `a row came in after ${every} shots (${g.endless.rows})`);
  check(g.rows[1][0] === kind0 || Rl.at(g, 1, 0) === null, "the old top row moved down one");
  check(H.cellX(g.shift, 1, 0) === x0, "and kept its place across");
  check(
    G.drainEvents(g).some((e) => e.type === "push"),
    "the push event",
  );
  const run = play(G.createGame({ mode: "endless", seed: 5 }), 120);
  check(
    run.endless.wave >= 2 && run.endless.every < every,
    `waves come and rows come sooner (wave ${run.endless.wave})`,
  );
  check(run.palette.length >= 4, "endless colours");
}

// ---- saving and restoring: a restored game goes on exactly as the original
for (const id of ["1-3", "3-6", "5-11"]) {
  const l = levelById(id);
  const opts = { mode: "level", def: l };
  const a = play(G.createGame(opts), 6);
  const snap = JSON.parse(JSON.stringify(G.snapshot(a)));
  const b = G.restoreGame(opts, snap);
  check(Boolean(b), `level ${id}: the snapshot restores`);
  if (!b) continue;
  check(kinds(a) === kinds(b) && a.score === b.score && a.shots === b.shots, `level ${id}: the restored field`);
  play(a, 12);
  play(b, 12);
  check(
    JSON.stringify(G.snapshot(a)) === JSON.stringify(G.snapshot(b)),
    `level ${id}: the restored game goes on the same`,
  );
}
{
  const opts = { mode: "endless", seed: 4242 };
  const a = play(G.createGame(opts), 20);
  const b = G.restoreGame(opts, JSON.parse(JSON.stringify(G.snapshot(a))));
  play(a, 15);
  play(b, 15);
  check(JSON.stringify(G.snapshot(a)) === JSON.stringify(G.snapshot(b)), "endless: the restored run goes on the same");
  // A shot in the air lands before the snapshot.
  const c = G.createGame(opts);
  G.fire(c, up);
  const s = G.snapshot(c);
  check(c.flight === null && s.shots === 1, "a shot in the air lands before saving");
}
{
  const opts = { mode: "level", def: levelById("2-2") };
  const good = G.snapshot(G.createGame(opts));
  const bad = [
    null,
    "x",
    { v: 2 },
    Object.assign({}, good, { rows: [[1, 2]] }),
    Object.assign({}, good, { rows: [new Array(H.COLS).fill(99)] }),
    Object.assign({}, good, { queue: [1] }),
    Object.assign({}, good, { score: -5 }),
    Object.assign({}, good, { shift: 2 }),
  ];
  bad.forEach((snap, i) => check(G.restoreGame(opts, snap) === null, `damaged snapshot ${i} is refused`));
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`rules: ok (${checks} checks)`);
