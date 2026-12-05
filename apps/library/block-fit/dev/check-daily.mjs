// Checks the daily challenges without a browser (Node 22), for every day of a year from 2026-12-01 (366 days; --days
// <n> for another count, --quick for 60):
//  - each challenge is well formed: a board of 8 × 8 or 10 × 10 with no full line, stars only on blocks and as many
//    as the target asks, hands of three real pieces, par within the pieces there are;
//  - the moves it carries reach the target when the game's own rules play them (js/game/game.mjs), using exactly par
//    pieces, within its limit;
//  - a second, independent search (dev/bot.mjs, which never looks at those moves) also reaches the target within the
//    limit, and its moves win when the game plays them;
//  - the same date always gives the same challenge (a fresh copy of the module makes it again, byte for byte).
// Run: node dev/check-daily.mjs [--quick] [--days <n>] [--verbose]

import { makeDaily, starsFor, KINDS } from "../package/js/game/daily.mjs";
import * as G from "../package/js/game/game.mjs";
import { isPiece } from "../package/js/game/pieces.mjs";
import { addDays } from "../package/js/core/dates.mjs";
import { solveDaily } from "./bot.mjs";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const DAYS = process.argv.includes("--quick") ? 60 : Number(arg("--days")) || 366;
const VERBOSE = process.argv.includes("--verbose");
const FIRST = "2026-12-01";
const fresh = await import("../package/js/game/daily.mjs?fresh");

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

function play(d, moves) {
  const g = G.newGame({ mode: "daily", daily: d, seed: 1 });
  for (const m of moves) {
    if (g.over) return { g, ok: false };
    if (!G.place(g, m.slot, m.r, m.c)) return { g, ok: false };
  }
  return { g, ok: true };
}

const tally = { kinds: {}, sizes: {}, par: 0, limit: 0, slowest: 0, botPieces: 0, botWidth: {} };
for (let k = 0; k < DAYS; k++) {
  const day = addDays(FIRST, k);
  const t0 = performance.now();
  const d = makeDaily(day);
  tally.slowest = Math.max(tally.slowest, performance.now() - t0);
  const n = d.n;
  const at = `${day}`;
  // well formed
  check([8, 10].includes(n), `${at}: board size ${n}`);
  check(d.cells.length === n * n && d.marks.length === n * n, `${at}: cells`);
  let fullLine = false;
  for (let y = 0; y < n; y++) if (d.cells.slice(y * n, y * n + n).every(Boolean)) fullLine = true;
  for (let x = 0; x < n; x++) {
    let all = true;
    for (let y = 0; y < n; y++) if (!d.cells[y * n + x]) all = false;
    if (all) fullLine = true;
  }
  check(!fullLine, `${at}: a line is full at the start`);
  check(
    d.marks.every((m, i) => m === 0 || (m === 1 && d.cells[i])),
    `${at}: a star on an empty cell`,
  );
  const stars = d.marks.filter(Boolean).length;
  check(KINDS.includes(d.target.kind), `${at}: target kind`);
  if (d.target.kind === "stars")
    check(stars === d.target.n && stars >= 4, `${at}: ${stars} stars for a target of ${d.target.n}`);
  else check(stars === 0 && d.target.n >= 3, `${at}: a lines target with stars, or under three lines`);
  check(
    d.hands.every((h) => h.length === 3 && h.every(isPiece)),
    `${at}: hands`,
  );
  check(d.limit === d.hands.length * 3, `${at}: the limit is not the pieces there are`);
  check(d.par >= 1 && d.par <= d.limit && d.solution.length === d.par, `${at}: par ${d.par} of ${d.limit}`);
  // the carried moves, through the game's rules
  const own = play(d, d.solution);
  check(own.ok && own.g.won && own.g.placed === d.par, `${at}: its own moves do not meet the target`);
  check(starsFor(d, d.par) === 3, `${at}: par does not give three stars`);
  // an independent search
  let moves = null;
  let width = 0;
  for (const w of [24, 64, 160]) {
    moves = solveDaily(d, w);
    width = w;
    if (moves) break;
  }
  check(Boolean(moves), `${at}: the second search found no way`);
  if (moves) {
    const run = play(d, moves);
    check(run.ok && run.g.won && run.g.placed <= d.limit, `${at}: the second search's moves do not win in the game`);
    tally.botPieces += moves.length;
    tally.botWidth[width] = (tally.botWidth[width] || 0) + 1;
  }
  // the same every time
  check(JSON.stringify(fresh.makeDaily(day)) === JSON.stringify(d), `${at}: a second making differs`);
  tally.kinds[d.target.kind] = (tally.kinds[d.target.kind] || 0) + 1;
  tally.sizes[n] = (tally.sizes[n] || 0) + 1;
  tally.par += d.par;
  tally.limit += d.limit;
  if (VERBOSE) console.log(day, n, d.target, `par ${d.par}/${d.limit}`, moves ? `bot ${moves.length}` : "bot none");
}

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  console.error(`${problems.length} problems`);
  process.exit(1);
}
console.log(
  `daily: ok (${DAYS} days from ${FIRST}, ${checks} checks; targets ${JSON.stringify(tally.kinds)}, boards ${JSON.stringify(tally.sizes)}; ` +
    `par ${(tally.par / DAYS).toFixed(1)} of ${(tally.limit / DAYS).toFixed(1)} pieces on average; the second search ` +
    `met every target in ${(tally.botPieces / DAYS).toFixed(1)} pieces on average, widths ${JSON.stringify(tally.botWidth)}; ` +
    `slowest making ${Math.round(tally.slowest)} ms)`,
);
