// Checks the computer without a browser (Node 22), each rule set in a thread of its own:
//  - legal moves only: thousands of games of the computer against itself (most at the first strength, some at the
//    second), every answer checked against the rules' own list of legal moves, every game played to its end;
//  - each strength beats the one below it over a short match (openings varied, colours swapped), at fixed counts of
//    positions so the result does not depend on this computer's speed; the strongest is given far fewer positions
//    than it searches on a phone in its two seconds, so a phone's is stronger still;
//  - every strength answers within its time on busy middle-game positions;
//  - every practice position has exactly its stated solution: no capture to make at the start, exactly one first
//    move that wins the stated number of pieces within the stated number of moves against the best defence (every
//    other first move wins fewer), and the stated line replays legally to the win with the computer's defence.
// Run: node dev/check-ai.mjs [--full]   (--full: three times the games and longer matches)
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";
import { answer, defend, gainsByMove, lead, rng, LEVELS } from "../package/js/game/ai.mjs";
import { PRACTICE } from "../package/js/game/practice.mjs";

const FULL = process.argv.includes("--full");

function findLegal(g, r) {
  if (!r || !r.path) return null;
  return (
    M.legal(g).find(
      (m) =>
        m.path.length === r.path.length && m.path.every((s, i) => s === r.path[i]) && m.caps.length === r.caps.length,
    ) || null
  );
}

/** A game of the computer against itself; every answer must be one of the rules' legal moves. */
function selfPlay(id, levels, seed, opening, nodes) {
  const rules = R.ruleset(id);
  let pos = R.initial(rules);
  const positions = [pos];
  const moves = [];
  const r = rng(seed);
  let result = null;
  for (let ply = 0; ply < 400 && !result; ply++) {
    const legal = R.legalMoves(pos, rules, true);
    let m;
    if (ply < opening) m = legal[Math.floor(r() * legal.length)];
    else {
      const side = pos.side;
      const req = {
        b: Array.from(pos.b),
        side,
        rules: id,
        level: levels[side > 0 ? 0 : 1],
        seed: seed * 1009 + ply,
        ignoreTime: true,
      };
      if (nodes) req.nodes = nodes[side > 0 ? 0 : 1];
      const a = answer(req);
      m =
        a && a.path
          ? legal.find(
              (x) =>
                x.path.length === a.path.length &&
                x.path.every((s, i) => s === a.path[i]) &&
                x.caps.length === a.caps.length,
            )
          : null;
      if (!m) return { illegal: `${id} seed ${seed} move ${ply + 1}: ${JSON.stringify(a && a.path)} is not legal` };
    }
    pos = R.play(pos, m);
    positions.push(pos);
    moves.push(m);
    result = R.outcome(positions, moves, rules);
  }
  return { result, plies: moves.length };
}

function runSet(id) {
  const out = { id, problems: [], notes: [], checks: 0 };
  const check = (cond, what) => {
    out.checks++;
    if (!cond) out.problems.push(what);
  };
  // Legal moves in many games.
  // Most games give the first strength a small search, so thousands fit in a check; every 25th plays the first two
  // strengths as they are.
  const games = (FULL ? 3 : 1) * (id === "international" ? 1000 : 2000);
  let ended = 0;
  let plies = 0;
  for (let k = 0; k < games; k++) {
    const full = k % 25 === 0;
    const r = selfPlay(id, full ? [1, 0] : [0, 0], 1000 + k, 2, full ? null : [80, 80]);
    if (r.illegal) {
      check(false, r.illegal);
      break;
    }
    if (r.result) ended++;
    plies += r.plies;
  }
  check(ended === games, `${id}: ${games - ended} of ${games} games did not end within 400 moves`);
  out.notes.push(`${id}: ${games} games, ${plies} moves, all legal`);
  // The ladder.
  const ladder = [
    [1, 0, FULL ? 16 : 6, null],
    [2, 1, FULL ? 16 : 6, null],
    [3, 2, FULL ? 12 : 6, [40000, LEVELS[2].nodes]],
  ];
  for (const [strong, weak, n, nodes] of ladder) {
    let s = 0;
    let w = 0;
    let d = 0;
    for (let k = 0; k < n; k++) {
      const swap = k % 2 === 1;
      const levels = swap ? [weak, strong] : [strong, weak];
      const ns = nodes ? (swap ? [nodes[1], nodes[0]] : nodes) : null;
      const r = selfPlay(id, levels, 500 + k * 13 + strong, 4, ns);
      if (r.illegal) {
        check(false, r.illegal);
        continue;
      }
      const strongSide = swap ? R.DARK : R.LIGHT;
      if (!r.result || r.result.winner === 0) d++;
      else if (r.result.winner === strongSide) s++;
      else w++;
    }
    check(
      s + d / 2 > w + d / 2,
      `${id}: strength ${strong} did not beat strength ${weak}: ${s} won, ${w} lost, ${d} drawn`,
    );
    out.notes.push(`${id}: ${LEVELS[strong] ? `level ${strong}` : ""} against level ${weak}: ${s}-${w}, ${d} drawn`);
  }
  // Time budgets on middle-game positions.
  for (let level = 0; level < LEVELS.length; level++) {
    let worst = 0;
    for (let k = 0; k < 3; k++) {
      const g = M.createGame({ rules: id, mode: "duo" });
      const r = rng(70 + k);
      for (let ply = 0; ply < 14 && !g.result; ply++) {
        const legal = M.legal(g);
        M.play(g, legal[Math.floor(r() * legal.length)]);
      }
      if (g.result) continue;
      const t0 = Date.now();
      const a = answer(M.aiRequest(g, level, k));
      worst = Math.max(worst, Date.now() - t0);
      check(Boolean(findLegal(g, a)), `${id}: level ${level} answered a legal move in time`);
    }
    check(
      worst <= LEVELS[level].ms + 300,
      `${id}: level ${level} took ${worst} ms (its time is ${LEVELS[level].ms} ms)`,
    );
    out.notes.push(`${id}: level ${level} answers within ${worst} ms (allowed ${LEVELS[level].ms})`);
  }
  // Practice positions.
  for (const p of PRACTICE.filter((x) => x.rules === id)) {
    const rules = R.ruleset(id);
    const b = R.boardFromText(p.board.join("\n"), rules.n);
    const pos = { b, side: p.side };
    const legal = R.legalMoves(pos, rules);
    check(legal.length >= 3 && !legal[0].caps.length, `practice ${p.id}: starts without a capture and with a choice`);
    const gains = gainsByMove(pos, rules, p.depth);
    const winners = gains.filter((x) => x.gain >= p.goal);
    check(winners.length === 1, `practice ${p.id}: ${winners.length} first moves win ${p.goal} (exactly one must)`);
    if (winners.length === 1)
      check(
        R.moveName(winners[0].move, rules) === p.key,
        `practice ${p.id}: the winning move is ${R.moveName(winners[0].move, rules)}, stated ${p.key}`,
      );
    // The stated line: legal, the defence as the computer plays it, ending with the pieces won.
    let q = pos;
    const start = lead(b, p.side);
    let ok = true;
    p.line.forEach((name, i) => {
      if (!ok) return;
      const m = R.parseMove(q, rules, name);
      if (!m) {
        ok = false;
        check(false, `practice ${p.id}: move ${i + 1} of the line (${name}) is not legal`);
        return;
      }
      if (q.side !== p.side) {
        const d = defend({
          b: Array.from(q.b),
          side: q.side,
          rules: id,
          solver: p.side,
          start,
          goal: p.goal,
          depth: p.depth - i,
        });
        check(
          d.holds &&
            R.moveKey(R.parseMove(q, rules, R.moveName(m, rules))) ===
              R.moveKey(R.legalMoves(q, rules, true).find((x) => x.path.join() === d.reply.path.join())),
          `practice ${p.id}: move ${i + 1} is the computer's defence`,
        );
      }
      q = R.play(q, m);
    });
    const after = R.legalMoves(q, rules);
    check(
      ok && lead(q.b, p.side) - start >= p.goal && (!after.length || !after[0].caps.length),
      `practice ${p.id}: the line wins ${p.goal} pieces`,
    );
  }
  return out;
}

if (!isMainThread) {
  parentPort.postMessage(runSet(workerData.id));
} else {
  const t0 = Date.now();
  const results = await Promise.all(
    R.RULE_IDS.map(
      (id) =>
        new Promise((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), { workerData: { id }, argv: process.argv.slice(2) });
          w.once("message", resolve);
          w.once("error", reject);
        }),
    ),
  );
  const problems = results.flatMap((r) => r.problems);
  for (const r of results) for (const n of r.notes) console.log(n);
  check0(PRACTICE.length >= 12, `only ${PRACTICE.length} practice positions`);
  function check0(c, what) {
    if (!c) problems.push(what);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  const checks = results.reduce((s, r) => s + r.checks, 0);
  console.log(
    `ai: ok (${checks} checks, ${PRACTICE.length} practice positions proved, ${Math.round((Date.now() - t0) / 1000)} s)`,
  );
}
