// Checks the arena without a browser (Node 22), over many seeded rounds played to the end of the clock by the
// autopilot as the player:
//  - a computer snake never makes an illegal move (back into its neck, a jump) and never crashes into a wall, a rock
//    or itself while another way was open;
//  - each temperament behaves as named, measured: hunters stay closest to other heads, cowards furthest, hoarders keep
//    the most food around them, wanderers cover the most ground;
//  - the field never deadlocks: snakes keep moving, the cut-off come back, food never runs out, every round reaches
//    its end;
//  - the simple scripted player reaches the top of the table in most rounds.
// Run: node dev/check-arena.mjs [--rounds n]

import { createGame, step, player, rankOf } from "../package/js/game/engine.mjs";
import { autoDir, choices } from "../package/js/game/bots.mjs";
import { arenaCfg, ARENA } from "../package/js/game/modes.mjs";
import { nextCell, opposite, distance } from "../package/js/game/board.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const ri = process.argv.indexOf("--rounds");
const ROUNDS = ri > 0 ? Number(process.argv[ri + 1]) : 12;
const metric = {};
const add = (t, k, v) => {
  metric[t] = metric[t] || { near: 0, food: 0, cells: 0, n: 0, lives: 0, kills: 0 };
  metric[t][k] += v;
};
let tops = 0; // rounds in which the scripted player was the longest snake on the field
let topsAtEnd = 0; // … and still first when the clock ran out
let illegal = 0;
let avoidable = 0;
let ended = 0;
for (let r = 0; r < ROUNDS; r++) {
  const cfg = arenaCfg(1000 + r * 17);
  const g = createGame(cfg);
  const visited = new Map(); // bot id → set of cells this life
  let wasTop = false;
  let minFood = Infinity;
  let minAlive = Infinity;
  while (!g.over && g.tick < 3000) {
    const me = player(g);
    const d = autoDir(g, me);
    me.queue = d === me.dir ? [] : [d];
    const before = new Map();
    for (const s of g.snakes) {
      if (s.id === 0 || !s.alive) continue;
      before.set(s.id, { head: s.body[0], moved: s.moved, choices: choices(g, s) });
    }
    const ev = step(g);
    for (const [id, b] of before) {
      const s = g.snakes[id];
      const d2 = s.dir;
      if (d2 === opposite(b.moved)) illegal++;
      if (s.alive) {
        if (nextCell(g, b.head, d2) !== s.body[0]) illegal++;
      } else {
        const crash = ev.find((e) => e.t === "crash" && e.id === id);
        const chosen = b.choices.find((c) => c.d === d2);
        if (
          crash &&
          ["wall", "self", "hazard"].includes(crash.why) &&
          chosen &&
          chosen.deadly &&
          b.choices.some((c) => !c.deadly)
        )
          avoidable++;
        visited.delete(id);
        add(s.kind, "lives", 1);
      }
    }
    // Measures of the temperaments.
    const heads = g.snakes.filter((s) => s.alive).map((s) => [s.id, s.body[0]]);
    for (const s of g.snakes) {
      if (s.id === 0 || !s.alive) continue;
      const h = s.body[0];
      let near = Infinity;
      for (const [id, oh] of heads) if (id !== s.id) near = Math.min(near, distance(g, h, oh));
      add(s.kind, "near", Math.min(near, 30));
      let food = 0;
      for (const f of g.food) if (distance(g, f.cell, h) <= 4) food++;
      add(s.kind, "food", food);
      // Ground: the different 6 × 6 patches of the field a snake has been to in each stretch of 60 steps.
      if (!visited.has(s.id) || g.tick % 60 === 0) visited.set(s.id, new Set());
      const set = visited.get(s.id);
      const patch = `${Math.floor((h % g.cfg.w) / 6)},${Math.floor(h / g.cfg.w / 6)}`;
      if (!set.has(patch)) {
        set.add(patch);
        add(s.kind, "cells", 1);
      }
      add(s.kind, "n", 1);
    }
    minFood = Math.min(minFood, g.food.length);
    minAlive = Math.min(minAlive, g.snakes.filter((s) => s.alive).length);
    if (
      me.alive &&
      me.body.length > 8 &&
      g.snakes.every((s) => s.id === 0 || !s.alive || s.body.length < me.body.length)
    )
      wasTop = true;
  }
  if (g.over && (g.reason === "time" || !player(g).alive)) ended++;
  if (wasTop) tops++;
  if (g.won && rankOf(g) === 1) topsAtEnd++;
  for (const s of g.snakes) if (s.id) add(s.kind, "kills", s.kills);
  check(minFood >= ARENA.food / 2, `round ${r}: food ran low (${minFood})`);
  check(minAlive >= 4, `round ${r}: only ${minAlive} snakes were left at one moment`);
}
check(illegal === 0, `computer snakes made ${illegal} illegal moves`);
check(avoidable === 0, `computer snakes crashed ${avoidable} times while another way was open`);
check(ended === ROUNDS, `${ROUNDS - ended} rounds never ended`);
const per = (t, k) => metric[t][k] / metric[t].n;
const T = ["hunter", "coward", "hoarder", "wanderer"];
const table = T.map(
  (t) =>
    `${t}: near ${per(t, "near").toFixed(1)}, food ${per(t, "food").toFixed(2)}, ground ${(per(t, "cells") * 100).toFixed(1)}%, kills ${metric[t].kills}, deaths ${metric[t].lives}`,
).join("\n");
const best = (k, sign) => T.slice().sort((a, b) => sign * (per(b, k) - per(a, k)))[0];
check(best("near", -1) === "hunter", `hunters are not the closest to other heads\n${table}`);
check(best("near", 1) === "coward", `cowards are not the furthest from other heads\n${table}`);
check(best("food", 1) === "hoarder", `hoarders do not keep the most food around them\n${table}`);
check(best("cells", 1) === "wanderer", `wanderers do not cover the most ground\n${table}`);
check(tops >= Math.ceil(ROUNDS * 0.75), `the scripted player topped the table in only ${tops} of ${ROUNDS} rounds`);
check(topsAtEnd >= 1, `the scripted player never finished a round first`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  `arena: ok (${checks} checks; ${ROUNDS} rounds; the scripted player reached the top in ${tops}, finished first in ${topsAtEnd})\n${table}`,
);
