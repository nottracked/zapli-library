// Makes package/js/game/practice.mjs: practice positions found in games the computer plays against itself. A
// position is kept when the side to move has no capture to make, has at least three moves, is not already far ahead,
// and exactly one of its moves wins the stated number of pieces within the stated number of moves against the best
// defence, while every other move wins at least two fewer. dev/check-ai.mjs proves each one again.
//
// Run: node dev/make-practice.mjs   (then node dev/check-ai.mjs)
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";
import { answer, gainsByMove, defend, lead, rng } from "../package/js/game/ai.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const WANT = { english: 6, dama: 6, international: 6 };
const DEPTH = { english: 7, dama: 7, international: 5 };

function boardText(b, n) {
  const rows = [];
  for (let r = 0; r < n; r++) {
    let s = "";
    for (let c = 0; c < n; c++) s += { 0: ".", 1: "w", 2: "W", "-1": "b", "-2": "B" }[b[r * n + c]];
    rows.push(s);
  }
  return rows;
}

/** The winning line: the key move, then the best defence and the first winning move each time, until it is won. */
function solutionLine(pos, rules, goal, depth, key) {
  const names = [R.moveName(key, rules)];
  const solver = pos.side;
  const start = lead(pos.b, solver);
  let p = R.play(pos, key);
  let left = depth - 1;
  for (let guard = 0; guard < 20; guard++) {
    const won = lead(p.b, solver) - start >= goal;
    const moves = R.legalMoves(p, rules);
    if (!moves.length) break;
    if (won && !moves[0].caps.length) break;
    if (p.side !== solver) {
      const d = defend({ b: Array.from(p.b), side: p.side, rules: rules.id, solver, start, goal, depth: left });
      const m = moves.find((x) => x.path.join() === d.reply.path.join());
      names.push(R.moveName(m, rules));
      p = R.play(p, m);
    } else {
      const g = gainsByMove(p, rules, Math.max(1, left)).filter((x) => x.gain + lead(p.b, solver) - start >= goal);
      if (!g.length) return null;
      names.push(R.moveName(g[0].move, rules));
      p = R.play(p, g[0].move);
    }
    left--;
  }
  return names;
}

const out = [];
for (const id of R.RULE_IDS) {
  const rules = R.ruleset(id);
  const found = [];
  const seen = new Set();
  for (let seed = 1; found.length < WANT[id] && seed < 400; seed++) {
    const r = rng(seed * 7919);
    const g = M.createGame({ rules: id, mode: "duo" });
    for (let ply = 0; ply < 140 && !g.result; ply++) {
      const pos = M.position(g);
      const moves = R.legalMoves(pos, rules);
      const c = R.count(pos.b);
      const calm = !moves[0].caps.length && moves.length >= 3 && Math.abs(c.light - c.dark) <= 1;
      if (ply >= 10 && calm && c.light + c.dark >= 8) {
        const key = R.positionKey(pos);
        if (!seen.has(key)) {
          seen.add(key);
          const gains = gainsByMove(pos, rules, DEPTH[id]).sort((a, b) => b.gain - a.gain);
          const best = gains[0].gain;
          if (best >= 2 && best < 99 && gains[1].gain <= best - 2) {
            const goal = Math.min(best, 3);
            const line = solutionLine(pos, rules, goal, DEPTH[id], gains[0].move);
            if (line) {
              found.push({
                rules: id,
                side: pos.side,
                goal,
                depth: DEPTH[id],
                key: R.moveName(gains[0].move, rules),
                line,
                board: boardText(pos.b, rules.n),
              });
              break;
            }
          }
        }
      }
      const req = Object.assign(M.aiRequest(g, 1, seed * 1000 + ply), { ignoreTime: true });
      M.play(g, ply < 4 ? moves[Math.floor(r() * moves.length)] : answer(req));
    }
  }
  console.log(`${id}: ${found.length} positions`);
  out.push(...found);
}
out.forEach((p, i) => (p.id = i + 1));
const text = `// Practice positions, made by dev/make-practice.mjs from games the computer played against itself: in each, the side
// to move wins \`goal\` pieces within \`depth\` moves (both sides counted) with exactly one first move, \`key\`; \`line\` is
// a winning line against the best defence. Rows from the top: "." empty, "w"/"W" a light man/king, "b"/"B" a dark
// man/king. dev/check-ai.mjs proves every one again.

export const PRACTICE = ${JSON.stringify(out, null, 2)};
`;
writeFileSync(join(here, "..", "package", "js", "game", "practice.mjs"), text);
console.log(`wrote ${out.length} positions`);
