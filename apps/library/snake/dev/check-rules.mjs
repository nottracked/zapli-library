// Checks the game's rules without a browser (Node 22):
//  - the same seed and the same turns give the same game, step for step, in every mode;
//  - food and pick-ups never appear on a snake, a wall, a gate, a key, a portal, the exit or a stone's track;
//  - the turn queue: two quick turns run in order on the next two steps, a turn back into the neck or the way the snake
//    already faces is ignored, a third waiting turn is dropped, relative turns, a turn on the wrap-around edge, and no
//    sequence of turns ever folds the snake onto itself (random turn storms);
//  - the grace step: a crash waits one step, a turn then saves the snake, without one the next step crashes;
//  - every pick-up's effect and its end: slow sand, feather, lodestone, moult, sunburst, chili, the egg's outcomes and
//    the turnabout;
//  - portals, keys and gates, rolling stones (they turn back at snakes; a head that meets one crashes), the exit;
//  - heads meeting: the shorter snake loses; a snake cut off bursts into morsels and its cutter gets the credit;
//  - saving and resuming mid-game in every mode goes on exactly as the game would have;
//  - a resumed run waits for the player: in every real-time mode no time passes and nothing moves (the countdown,
//    pick-ups, effects, rivals, stones) between the hold and the first input, which then moves the snake at once from
//    where it held, and the game goes on exactly as it would have without the pause.
// Run: node dev/check-rules.mjs

import * as E from "../package/js/game/engine.mjs";
import {
  classicCfg,
  rushCfg,
  arenaCfg,
  puzzleCfg,
  practiceCfg,
  dailyCfg,
  dailyPlan,
} from "../package/js/game/modes.mjs";
import { buildLevel } from "../package/js/game/levels.mjs";
import { PUZZLES } from "../package/js/game/data.mjs";
import { autoDir } from "../package/js/game/bots.mjs";
import { opposite, nextCell } from "../package/js/game/board.mjs";
import { makeRng } from "../package/js/core/rng.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const W = 10;
const at = (x, y) => y * W + x;
function mk(extra = {}) {
  return Object.assign(
    {
      mode: "test",
      w: W,
      h: 10,
      wrap: false,
      walls: [],
      snake: { body: [at(5, 5), at(5, 6), at(5, 7)], dir: 0 },
      food: { count: 0, fixed: [] },
      goal: {},
      interval: 100,
      seed: 7,
      grace: false,
    },
    extra,
  );
}
const head = (g) => E.player(g).body[0];

// ---- determinism: a game played with seeded random turns, twice
const allCfgs = () => [
  ["classic", classicCfg({ size: "medium", edges: "wrap", speed: "steady", extras: true }, 11)],
  ["classic walls", classicCfg({ size: "small", edges: "walls", speed: "swift", extras: true }, 12)],
  ["journey", buildLevel(27).cfg],
  ["journey portals", buildLevel(14).cfg],
  ["arena", arenaCfg(13)],
  ["rush", rushCfg(14)],
  ["puzzle", puzzleCfg(PUZZLES[12])],
  ["daily", dailyCfg(dailyPlan("2026-12-05"))],
  ["practice arena", practiceCfg("arena")],
];
function playScripted(cfg, steps, rngSeed, snapAt = -1) {
  let g = E.createGame(cfg);
  const rng = makeRng(rngSeed);
  const trace = [];
  for (let i = 0; i < steps && !g.over; i++) {
    if (i === snapAt) g = E.restoreGame(cfg, JSON.parse(JSON.stringify(E.snapshot(g))));
    // Mostly the autopilot, now and then a random turn.
    const s = E.player(g);
    const r = rng();
    if (r < 0.15) E.turn(g, Math.floor(rng() * 4));
    else if (r < 0.2) E.turnRelative(g, rng() < 0.5 ? -1 : 1);
    else {
      const d = autoDir(g, s);
      if (d !== s.dir) E.turn(g, d);
    }
    if (cfg.turnBased) E.move(g, E.queuedDir(g));
    else E.step(g);
    trace.push(JSON.stringify([g.tick, g.score, g.snakes.map((x) => x.body[0]), g.food.length, g.rng]));
  }
  return { g, trace };
}
for (const [name, cfg] of allCfgs()) {
  const a = playScripted(cfg, 600, 99);
  const b = playScripted(cfg, 600, 99);
  check(JSON.stringify(a.trace) === JSON.stringify(b.trace), `${name}: the same seed and turns give another game`);
  check(JSON.stringify(E.snapshot(a.g)) === JSON.stringify(E.snapshot(b.g)), `${name}: the end states differ`);
  // Saving and resuming in the middle goes on exactly the same.
  const mid = Math.max(1, Math.min(150, a.trace.length >> 1));
  const c = playScripted(cfg, 600, 99, mid);
  check(
    JSON.stringify(a.trace) === JSON.stringify(c.trace),
    `${name}: a game saved and resumed at step ${mid} goes on differently`,
  );
  const other = playScripted(Object.assign({}, cfg, { seed: (cfg.seed || 1) + 1 }), 600, 99);
  if (!cfg.turnBased && cfg.mode !== "journey" && cfg.mode !== "practice")
    check(JSON.stringify(other.trace) !== JSON.stringify(a.trace), `${name}: another seed gives the same game`);
}

// ---- nothing appears where it must not
for (const [name, cfg] of allCfgs()) {
  for (const seed of [1, 2, 3]) {
    const g = E.createGame(Object.assign({}, cfg, { seed }));
    const rng = makeRng(seed * 31);
    let spawns = 0;
    for (let i = 0; i < 1500 && !g.over; i++) {
      const before = new Set();
      for (const s of g.snakes) if (s.alive) for (const c of s.body) before.add(c);
      const s = E.player(g);
      const d = rng() < 0.1 ? Math.floor(rng() * 4) : autoDir(g, s);
      if (d !== s.dir) E.turn(g, d);
      const ev = cfg.turnBased ? E.move(g, E.queuedDir(g)) || [] : E.step(g);
      for (const e of ev) {
        if (e.t !== "spawn") continue;
        spawns++;
        const c = e.cell;
        const bad =
          g.k.wall[c] ||
          g.k.special[c] ||
          g.k.track[c] ||
          g.gates.some((x) => x.cell === c) ||
          g.snakes.some((x) => x.alive && x.body.includes(c)) ||
          g.hazards.some((x) => x.cell === c);
        check(!bad, `${name} seed ${seed}: a ${e.kind} appeared on a taken cell ${c} at step ${g.tick}`);
        check(
          g.food.filter((f) => f.cell === c).length + g.pickups.filter((p) => p.cell === c).length === 1,
          `${name}: two things on cell ${c}`,
        );
      }
    }
    if (!cfg.turnBased && cfg.mode !== "practice") check(spawns > 0, `${name}: nothing ever appeared`);
  }
}

// ---- the turn queue
{
  const g = E.createGame(mk());
  check(E.turn(g, 1) && E.turn(g, 2), "two quick turns are both taken");
  check(!E.turn(g, 3), "a third waiting turn is dropped");
  E.step(g);
  check(head(g) === at(6, 5) && E.player(g).moved === 1, "the first quick turn runs on the next step");
  E.step(g);
  check(head(g) === at(6, 6) && E.player(g).moved === 2, "the second quick turn runs on the step after");
  check(E.player(g).alive, "two quick turns (right, down) keep the snake alive");
}
{
  const g = E.createGame(mk());
  check(!E.turn(g, 2), "a turn back into the neck is ignored");
  check(!E.turn(g, 0), "a turn the way the snake faces is ignored");
  E.turn(g, 3);
  check(!E.turn(g, 1), "after a left turn waits, a right turn (back along it) is ignored");
  E.step(g);
  E.step(g);
  check(head(g) === at(3, 5), "the left turn ran and the snake went on left");
}
{
  // Relative turns follow the waiting direction.
  const g = E.createGame(mk());
  E.turnRelative(g, 1); // up → right
  E.turnRelative(g, 1); // right → down
  E.step(g);
  E.step(g);
  check(head(g) === at(6, 6), "two right-hand turns: right, then down");
}
{
  // A turn on the wrap-around edge: the snake crosses the edge and turns on the far side.
  const g = E.createGame(mk({ wrap: true, snake: { body: [at(5, 0), at(5, 1), at(5, 2)], dir: 0 } }));
  E.turn(g, 3);
  E.step(g);
  check(head(g) === at(4, 0), "a turn left at the top edge goes left along it");
  const g2 = E.createGame(mk({ wrap: true, snake: { body: [at(5, 0), at(5, 1), at(5, 2)], dir: 0 } }));
  E.step(g2);
  check(head(g2) === at(5, 9), "straight on over the top edge comes in at the bottom");
  E.turn(g2, 1);
  E.step(g2);
  check(head(g2) === at(6, 9) && E.player(g2).alive, "a turn right just after the wrap goes right from the bottom row");
  const g3 = E.createGame(mk({ wrap: true, snake: { body: [at(9, 4), at(8, 4), at(7, 4)], dir: 1 } }));
  E.turn(g3, 0);
  E.turn(g3, 3);
  E.step(g3);
  E.step(g3);
  check(head(g3) === at(8, 3) && E.player(g3).alive, "an up-then-left turn at the right edge stays on the board");
}
{
  // Random storms of turns, several per step, never fold the snake onto its neck.
  const rng = makeRng(5);
  let folds = 0;
  for (let trial = 0; trial < 300; trial++) {
    const g = E.createGame(mk({ wrap: true, grace: rng() < 0.5 }));
    for (let i = 0; i < 60 && !g.over; i++) {
      const n = Math.floor(rng() * 4);
      for (let k = 0; k < n; k++) E.turn(g, Math.floor(rng() * 4));
      const s = E.player(g);
      const neck = s.body[1];
      E.step(g);
      if (s.alive && s.body[0] === neck) folds++;
      if (!s.alive && g.reason === "self" && s.target === neck) folds++;
    }
  }
  check(folds === 0, `turns folded the snake back onto its neck ${folds} times`);
}

// ---- grace
{
  const g = E.createGame(mk({ grace: true, snake: { body: [at(5, 0), at(5, 1), at(5, 2)], dir: 0 } }));
  const ev = E.step(g);
  check(
    ev.some((e) => e.t === "grace") && E.player(g).alive && head(g) === at(5, 0),
    "a crash waits one step with grace on",
  );
  E.turn(g, 1);
  E.step(g);
  check(E.player(g).alive && head(g) === at(6, 0), "a turn during the grace step saves the snake");
  const g2 = E.createGame(mk({ grace: true, snake: { body: [at(5, 0), at(5, 1), at(5, 2)], dir: 0 } }));
  E.step(g2);
  E.step(g2);
  check(!E.player(g2).alive && g2.over && g2.reason === "wall", "without a turn the step after grace crashes");
  const g3 = E.createGame(mk({ grace: false, snake: { body: [at(5, 0), at(5, 1), at(5, 2)], dir: 0 } }));
  E.step(g3);
  check(g3.over, "grace off: the wall crashes at once");
}

// ---- food and growth
{
  const g = E.createGame(
    mk({
      food: {
        count: 0,
        fixed: [
          { cell: at(5, 4), kind: "plum" },
          { cell: at(5, 3), kind: "honey" },
        ],
      },
    }),
  );
  E.step(g);
  check(
    E.player(g).body.length === 4 && g.score === 10 && g.eaten === 1,
    "a plum makes the snake one longer and gives 10",
  );
  E.step(g);
  E.step(g);
  check(
    E.player(g).body.length === 6 && g.score === 60,
    `honey makes it two longer and gives 50 (${E.player(g).body.length}, ${g.score})`,
  );
}
{
  // Moving into the cell the tail leaves is fine; into the tail while eating is not.
  const g = E.createGame(mk({ snake: { body: [at(5, 5), at(6, 5), at(6, 6), at(5, 6)], dir: 3 } }));
  E.turn(g, 2);
  E.step(g);
  check(E.player(g).alive, "the head may follow into the cell the tail leaves");
}

// ---- pick-ups
function withPickup(kind, extra = {}) {
  const g = E.createGame(mk(extra));
  g.pickups.push({ cell: at(5, 4), kind, born: 0 });
  return g;
}
{
  const g = withPickup("sand");
  const before = E.stepMs(g);
  E.step(g);
  check(E.stepMs(g) === Math.round(before * 1.6), "slow sand makes steps longer");
  let ended = false;
  for (let i = 0; i < 200 && !ended; i++) {
    g.snakes[0].queue = [i % 20 < 10 ? 1 : 3];
    const ev = E.step(Object.assign(g, { cfg: Object.assign({}, g.cfg, { wrap: true }) }));
    if (ev.some((e) => e.t === "effectEnd" && e.kind === "sand")) ended = g.time;
  }
  check(ended && E.stepMs(g) === before, "slow sand ends and the pace comes back");
}
{
  // The feather lets the head pass through the body once.
  const body = [at(4, 4), at(5, 4), at(6, 4), at(6, 5), at(5, 5), at(4, 5), at(3, 5)];
  const g = E.createGame(mk({ snake: { body, dir: 3 } }));
  g.snakes[0].ghost = 1;
  E.turn(g, 2);
  const ev = E.step(g);
  check(
    E.player(g).alive && ev.some((e) => e.t === "phase") && E.player(g).ghost === 0,
    "a feather passes through yourself once",
  );
  const g2 = E.createGame(mk({ snake: { body, dir: 3 } }));
  E.turn(g2, 2);
  E.step(g2);
  check(g2.over && g2.reason === "self", "without a feather the same move crashes");
  const g3 = withPickup("feather");
  E.step(g3);
  check(E.player(g3).ghost === 1, "the feather pick-up gives one pass");
}
{
  const g = withPickup("lodestone", {
    food: {
      count: 0,
      fixed: [
        { cell: at(7, 3), kind: "plum" },
        { cell: at(9, 9), kind: "plum" },
      ],
    },
  });
  E.step(g);
  check(g.fx.lodestone > g.time, "the lodestone starts");
  const ev = E.step(g); // head at (5,3): the plum at (7,3) is two away
  check(
    ev.some((e) => e.t === "pull" && e.from === at(7, 3)) && g.eaten === 1,
    "the lodestone pulls food two cells away",
  );
  check(
    g.food.some((f) => f.cell === at(9, 9)),
    "food further away stays",
  );
  for (let i = 0; i < 100 && g.fx.lodestone; i++) {
    g.snakes[0].queue = [i % 6 < 3 ? 1 : 3];
    E.step(Object.assign(g, { cfg: Object.assign({}, g.cfg, { wrap: true }) }));
  }
  check(!g.fx.lodestone, "the lodestone ends");
}
{
  const body = [at(5, 5), at(5, 6), at(5, 7), at(5, 8), at(5, 9), at(6, 9), at(7, 9)];
  const g = E.createGame(mk({ snake: { body, dir: 0 } }));
  g.pickups.push({ cell: at(5, 4), kind: "moult", born: 0 });
  const ev = E.step(g);
  check(
    E.player(g).body.length === 4 && ev.some((e) => e.t === "moult" && e.cells.length === 3),
    "a moult sheds three tail segments",
  );
  const g2 = withPickup("moult");
  E.step(g2);
  check(E.player(g2).body.length === 3, "a short snake never sheds below three");
}
{
  const g = withPickup("sunburst", { food: { count: 0, fixed: [{ cell: at(5, 3), kind: "plum" }] } });
  E.step(g);
  E.step(g);
  check(g.score === 20, `sunburst doubles points (${g.score})`);
}
{
  const g = withPickup("chili", { food: { count: 0, fixed: [{ cell: at(5, 3), kind: "plum" }] } });
  E.step(g);
  check(E.stepMs(g) < 100, "chili makes the snake faster");
  E.step(g);
  check(g.score === 20, "chili doubles points");
  for (let i = 0; i < 100 && g.fx.chili; i++) {
    g.snakes[0].queue = [i % 6 < 3 ? 1 : 3];
    E.step(Object.assign(g, { cfg: Object.assign({}, g.cfg, { wrap: true }) }));
  }
  check(!g.fx.chili && E.stepMs(g) === 100, "chili ends");
}
{
  const outcomes = new Set();
  for (let seed = 1; seed < 300; seed++) {
    const g = withPickup("egg", { seed, wrap: true });
    const ev = E.step(g);
    const h = ev.find((e) => e.t === "hatch");
    if (h) outcomes.add(h.kind);
    if (h && h.kind === "turnabout") {
      check(head(g) === at(5, 6) || E.player(g).body[0] !== at(5, 4), "the turnabout swaps head and tail");
      check(E.player(g).dir !== 0, "after a turnabout the snake heads the other way");
    }
  }
  check(outcomes.size === 7, `the egg hatches every outcome (${[...outcomes]})`);
}

// ---- portals, keys and gates, stones, the exit
{
  const g = E.createGame(mk({ portals: [[at(5, 3), at(1, 8)]] }));
  E.step(g);
  const ev = E.step(g);
  check(head(g) === at(1, 8) && ev.some((e) => e.t === "portal"), "a portal sends the head to its twin");
  E.step(g);
  check(head(g) === at(1, 7), "the snake goes on the same way out of the portal");
}
{
  const walls = [];
  for (let x = 0; x < W; x++) if (x !== 5) walls.push(at(x, 3));
  const g = E.createGame(
    mk({ walls, gates: [{ cell: at(5, 3), colour: "gold" }], keys: [{ cell: at(4, 5), colour: "gold" }] }),
  );
  E.step(g);
  E.step(g);
  check(g.over && g.reason === "wall", "a closed gate is a wall");
  const g2 = E.createGame(
    mk({ walls, gates: [{ cell: at(5, 3), colour: "gold" }], keys: [{ cell: at(5, 4), colour: "gold" }] }),
  );
  const ev = E.step(g2);
  check(ev.some((e) => e.t === "unlock") && g2.gates.length === 0, "the key opens its gate");
  E.step(g2);
  check(E.player(g2).alive && head(g2) === at(5, 3), "the snake goes through the opened gate");
}
{
  // A stone rolls along its track, turns back at a snake, and crashes a head that meets it.
  const g = E.createGame(mk({ hazards: [{ path: [at(2, 2), at(3, 2), at(4, 2), at(5, 2), at(6, 2)], every: 1 }] }));
  const seen = [];
  for (let i = 0; i < 3; i++) {
    E.step(g);
    seen.push(g.hazards[0].cell);
  }
  check(
    JSON.stringify(seen) === JSON.stringify([at(3, 2), at(4, 2), at(5, 2)]),
    `the stone rolls along its track (${seen})`,
  );
  check(g.over && g.reason === "hazard", `a head that meets a stone crashes (${g.reason})`);
  const g2 = E.createGame(
    mk({
      snake: { body: [at(4, 3), at(4, 4), at(4, 5)], dir: 1 },
      hazards: [{ path: [at(4, 1), at(4, 2), at(4, 3), at(4, 4)], every: 1, start: 1 }],
    }),
  );
  E.step(g2);
  check(g2.hazards[0].cell === at(4, 2) && g2.hazards[0].d === -1, "a stone turns back before a snake");
}
{
  const g = E.createGame(
    mk({ exit: at(5, 2), goal: { kind: "exit", n: 1 }, food: { count: 0, fixed: [{ cell: at(9, 9), kind: "plum" }] } }),
  );
  check(!g.exitOpen, "the exit starts closed when food is due first");
  E.step(g);
  E.step(g);
  E.step(g);
  check(!g.over && head(g) === at(5, 2), "a closed exit is crossed without finishing");
  const g2 = E.createGame(
    mk({ exit: at(5, 3), goal: { kind: "exit", n: 1 }, food: { count: 0, fixed: [{ cell: at(5, 4), kind: "plum" }] } }),
  );
  const ev = E.step(g2);
  check(
    ev.some((e) => e.t === "exitOpen"),
    "eating the due food opens the exit",
  );
  E.step(g2);
  check(g2.over && g2.won && g2.reason === "exit", "reaching the open exit wins");
}
{
  // In order: only the next number can be eaten; the others are passed over.
  const g = E.createGame(
    mk({
      food: {
        count: 0,
        fixed: [
          { cell: at(5, 4), kind: "plum", n: 2 },
          { cell: at(5, 2), kind: "plum", n: 1 },
        ],
      },
      goal: { kind: "order", n: 2 },
    }),
  );
  E.step(g);
  check(g.eaten === 0 && g.food.length === 2, "a fruit out of order is not eaten");
  E.step(g);
  E.step(g);
  check(g.eaten === 1 && g.orderNext === 2, "the first in order is eaten");
}

// ---- snakes meeting
{
  const cfg = mk({
    snake: { body: [at(2, 5), at(1, 5), at(0, 5)], dir: 1 },
    bots: [{ body: [at(4, 5), at(5, 5), at(6, 5), at(7, 5)], dir: 3, temper: "straight" }],
  });
  const g = E.createGame(cfg);
  E.step(g);
  check(g.over && !g.won && g.reason === "head", "heads meeting: the shorter snake (the player) loses");
}
{
  const cfg = mk({
    snake: { body: [at(5, 5), at(5, 6), at(5, 7), at(5, 8)], dir: 0 },
    bots: [{ body: [at(3, 4), at(2, 4), at(1, 4), at(0, 4)], dir: 1, temper: "straight" }],
  });
  const g = E.createGame(cfg);
  E.step(g); // the player moves up to (5,4); the bot to (4,4)
  const ev = E.step(g); // the player moves to (5,3); the bot runs into (5,4): the player's body
  const burst = ev.find((e) => e.t === "burst");
  check(
    burst && burst.by === 0 && g.kills === 1,
    "a snake that runs into the player's body bursts, and the player gets the credit",
  );
  check(
    burst &&
      burst.cells.length >= 1 &&
      burst.cells.every((c) => g.food.some((f) => f.cell === c && f.kind === "morsel")),
    "the burst leaves morsels where it says",
  );
}
{
  // Arena bots respawn after a while.
  const g = E.createGame(Object.assign(arenaCfg(3), {}));
  const bot = g.snakes[1];
  bot.alive = false;
  bot.deadAt = 0;
  let back = null;
  for (let i = 0; i < 40; i++) {
    const d = autoDir(g, E.player(g));
    E.player(g).queue = d === E.player(g).dir ? [] : [d];
    const ev = E.step(g);
    if (!back && ev.some((e) => e.t === "respawn" && e.id === 1)) back = { time: g.time, len: bot.body.length };
  }
  check(
    back && back.time >= 3000 && back.len === 4 && bot.alive,
    "a computer snake that was cut off comes back after a few seconds",
  );
}

// ---- a resumed run waits for the player
{
  let C = null;
  try {
    C = await import("../package/js/game/clock.mjs");
  } catch (e) {
    check(false, `no game clock that holds a resumed run (js/game/clock.mjs: ${e.message})`);
  }
  let proved = 0;
  const frame = 1000 / 60;
  for (const [name, cfg] of C ? allCfgs() : []) {
    // Puzzle moves only on a swipe, and How to play's practice boards are never saved: nothing to hold.
    if (cfg.turnBased || cfg.mode === "practice") continue;
    // A run well under way: its countdown, pick-ups, effects and rivals in play where the mode has them.
    const g = E.createGame(cfg);
    const clock = C.createClock();
    let steps = 0;
    const count = () => steps++;
    for (let i = 0; i < 2400 && !g.over && (steps < 60 || (cfg.extras && !g.pickups.length && steps < 200)); i++) {
      const d = autoDir(g, E.player(g));
      if (d !== E.queuedDir(g)) E.turn(g, d);
      C.advance(clock, g, frame, count);
    }
    if (g.over) {
      check(false, `${name}: the autopilot crashed before the hold`);
      continue;
    }
    C.advance(clock, g, frame * 3, count); // mid-step
    C.hold(clock);
    const before = JSON.stringify(E.snapshot(g));
    const left = E.timeLeft(g);
    steps = 0;
    for (let i = 0; i < 600; i++)
      check(C.advance(clock, g, frame, count) === false, `${name}: a held clock says it runs`);
    check(
      steps === 0 && JSON.stringify(E.snapshot(g)) === before && E.timeLeft(g) === left,
      `${name}: ten seconds of a resumed run waiting for the player took ${steps} steps or changed the game`,
    );
    // The first input lets it go: one step on the very next frame, from the cells where the snake held.
    const heldAt = E.player(g).body.slice();
    const twin = E.restoreGame(cfg, JSON.parse(before));
    const d = autoDir(g, E.player(g));
    if (d !== E.queuedDir(g)) {
      E.turn(g, d);
      E.turn(twin, d);
    }
    C.release(clock, g);
    C.advance(clock, g, frame, count);
    check(
      steps === 1 && JSON.stringify(E.player(g).prev) === JSON.stringify(heldAt),
      `${name}: the first input after the hold does not move the snake at once from where it held (${steps} steps)`,
    );
    E.step(twin);
    while (steps < 40 && !g.over) {
      const dir = autoDir(g, E.player(g));
      if (dir !== E.queuedDir(g)) {
        E.turn(g, dir);
        E.turn(twin, dir);
      }
      const k = steps;
      C.advance(clock, g, frame, count);
      for (let i = k; i < steps; i++) E.step(twin);
    }
    check(
      JSON.stringify(E.snapshot(g)) === JSON.stringify(E.snapshot(twin)),
      `${name}: after the hold the game goes on differently than without it`,
    );
    proved++;
  }
  check(proved === 7, `the hold is proved in ${proved} real-time games, expected 7`);
}

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  process.exit(1);
}
console.log(`rules: ok (${checks} checks)`);
