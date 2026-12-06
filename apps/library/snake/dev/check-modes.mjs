// Checks each mode's scoring and records without a browser (Node 22):
//  - Classic: points by speed, one record per size, edges, speed and pick-ups (its key reads back), walls or wrap;
//  - Rush: eating within two seconds raises the combo and the multiplier (up to ×8), every two seconds without food
//    takes one step off it, the clock ends the run after a minute of game time, honey adds three seconds;
//  - Arena: the clock ends the round, the table is sorted by length, the result's rank;
//  - stars of Journey levels and puzzles; records only ever improve;
//  - missions: three at hand, each reachable by play, replaced by the next when done, building the rank;
//  - achievements and every skin, trail and board theme unlocked by play (nothing bought, nothing waited for);
//  - the daily challenge: the same for a date everywhere, different across dates, drawn from three modes, its streak.
// Run: node dev/check-modes.mjs

import * as E from "../package/js/game/engine.mjs";
import * as M from "../package/js/game/modes.mjs";
import * as P from "../package/js/game/progress.mjs";
import { buildLevel, LEVEL_COUNT, levelId, journeyStars } from "../package/js/game/levels.mjs";
import { PUZZLES } from "../package/js/game/data.mjs";
import { addDays } from "../package/js/core/dates.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

// ---- Classic
for (const [speed, pts] of [["relaxed", 10], ["steady", 15], ["swift", 20]]) {
  const o = { size: "small", edges: "walls", speed, extras: false };
  const cfg = M.classicCfg(o, 3);
  const g = E.createGame(cfg);
  g.food = [{ cell: E.player(g).body[0] - cfg.w, kind: "plum", n: 0, born: 0 }];
  E.step(g);
  check(g.score === pts, `classic ${speed}: a plum gives ${g.score}, not ${pts}`);
  check(M.parseClassicKey(M.classicKey(o)).speed === speed, "a classic key reads back");
  check(cfg.interval === M.CLASSIC_SPEEDS[speed], "the speed sets the pace");
}
check(M.classicCfg({ ...M.DEFAULT_CLASSIC, edges: "wrap" }, 1).wrap === true, "wrap-around");
check(M.parseClassicKey("huge-walls-steady-x") === null, "an unknown classic key is refused");
check(JSON.stringify(M.normClassic({ size: "x" })) === JSON.stringify(M.DEFAULT_CLASSIC), "classic options fall back");

// ---- Rush
{
  const cfg = M.rushCfg(5);
  const g = E.createGame(cfg);
  const me = E.player(g);
  const feed = () => {
    g.food = g.food.filter((f) => f.cell !== E.nextCell?.(g, me.body[0], me.dir));
    const c = (me.body[0] - cfg.w + cfg.w * cfg.h) % (cfg.w * cfg.h);
    g.food.push({ cell: c, kind: "plum", n: 0, born: g.time });
  };
  const mults = [];
  for (let i = 0; i < 10; i++) {
    feed();
    E.step(g);
    mults.push(g.mult);
  }
  check(mults.join() === "1,2,3,4,5,6,7,8,8,8", `quick eating raises the multiplier to 8 (${mults})`);
  check(g.combo === 10 && g.bestCombo === 10, `the combo counts quick eats (${g.combo})`);
  const before = g.score;
  feed();
  E.step(g);
  check(g.score - before === 80, `at ×8 a plum gives 80 (${g.score - before})`);
  // Two seconds without food: one step off.
  g.food = [];
  let steps = 0;
  while (g.mult === 8 && steps < 100) {
    E.step(g);
    steps++;
  }
  const t1 = g.time;
  check(g.mult === 7 && Math.abs(steps * cfg.interval - E.DECAY_MS) <= cfg.interval, `the multiplier drops after two seconds (${steps} steps)`);
  while (g.mult === 7) E.step(g);
  check(g.mult === 6 && g.time - t1 <= E.DECAY_MS + cfg.interval, "and again two seconds later");
  check(g.combo === 0, "dawdling ends the combo");
}
{
  const g = E.createGame(M.rushCfg(6));
  let n = 0;
  while (!g.over && n < 2000) {
    const s = E.player(g);
    s.queue = [n % 30 < 15 ? 1 : 3];
    g.food = [];
    E.step(g);
    n++;
  }
  check(g.over && g.won && g.reason === "time" && Math.abs(g.time - M.RUSH.ms) <= M.RUSH.interval * 1.6, `rush ends after a minute (${g.time})`);
  const g2 = E.createGame(M.rushCfg(6));
  const me = E.player(g2);
  g2.food.push({ cell: me.body[0] - g2.cfg.w, kind: "honey", n: 0, born: 0 });
  E.step(g2);
  check(E.timeLeft(g2) === M.RUSH.ms + M.RUSH.honeyTime - g2.time, "honey adds three seconds in a rush");
}

// ---- Arena
{
  const g = E.createGame(M.arenaCfg(9));
  const table = E.standings(g);
  check(table.length === 8 && table.every((r, i) => i === 0 || table[i - 1].len >= r.len), "the arena's table is sorted by length");
  g.time = M.ARENA.ms - 10;
  E.step(g);
  check(g.over && g.won === E.player(g).alive && g.reason === "time", "the arena ends with the clock");
  check(E.rankOf(g) >= 1 && E.rankOf(g) <= 8, "a rank in the table");
}

// ---- stars
{
  const level = buildLevel(0);
  const fake = (tick, won = true) => ({ won, tick, eaten: 0 });
  check(journeyStars(level, fake(level.par[1])) === 3, "a level at its three-star target earns three");
  check(journeyStars(level, fake(level.par[1] + 1)) === 2, "one move over earns two");
  check(journeyStars(level, fake(level.par[0] + 1)) === 1, "over the two-star target earns one");
  check(journeyStars(level, fake(10, false)) === 0, "a level not cleared earns none");
  const surv = buildLevel(31);
  check(surv.cfg.goal.kind === "survive" && journeyStars(surv, { won: true, tick: 999, eaten: surv.par[1] }) === 3, "holding on: stars by plums");
  const p = PUZZLES[0];
  check(M.puzzleStars(p, p.min, true) === 3 && M.puzzleStars(p, p.min + 1, true) === 2 && M.puzzleStars(p, M.puzzleLimit(p), true) === 1 && M.puzzleStars(p, p.min, false) === 0, "puzzle stars");
}

// ---- records, missions, achievements, unlocks
function fresh() {
  return { records: P.normRecords(null), stats: P.normStats(null), progress: P.normProgress(null), daily: P.normDaily(null) };
}
{
  const st = fresh();
  check(st.progress.active.length === 3 && P.rankOf(st.progress) === 1, "three missions at hand, rank 1");
  const r1 = P.recordGame(st, { mode: "classic", key: "medium-walls-steady-x", score: 120, length: 12, eaten: 8 }, "2026-12-01");
  check(st.records.classic["medium-walls-steady-x"] === 120 && r1.record, "a classic record");
  P.recordGame(st, { mode: "classic", key: "medium-walls-steady-x", score: 90, length: 10, eaten: 6 }, "2026-12-01");
  check(st.records.classic["medium-walls-steady-x"] === 120, "a lower score keeps the record");
  const r2 = P.recordGame(st, { mode: "journey", key: "1-1", won: true, stars: 2, best: 70 }, "2026-12-01");
  check(r2.newStars === 2 && st.records.journey["1-1"].cleared, "journey stars and clearing");
  P.recordGame(st, { mode: "journey", key: "1-1", won: true, stars: 1, best: 90 }, "2026-12-01");
  check(st.records.journey["1-1"].stars === 2 && st.records.journey["1-1"].best === 70, "journey records only improve");
  check(P.levelOpen(st.records, 1, false) && !P.levelOpen(st.records, 2, false), "the next level opens after a clear");
}
{
  // Every mission template, played until it is done, then replaced.
  for (const [i, tpl] of P.MISSION_TEMPLATES.entries()) {
    const st = fresh();
    st.progress.active = [{ i, base: 0 }];
    st.progress.next = 100;
    const def = P.missionAt(i);
    const summaries = {
      eat: { mode: "classic", key: "small-walls-steady-x", eaten: 50, score: 10 },
      classicScore: { mode: "classic", key: "small-walls-steady-x", score: def.n },
      stars: { mode: "journey", key: "1-1", won: true, stars: 3, best: 50 },
      cut: { mode: "arena", kills: 3, length: 10, won: false, rank: 4 },
      puzzles: { mode: "puzzle", key: "1-1", won: true, stars: 1, moves: 20 },
      rushScore: { mode: "rush", score: def.n, combo: 3 },
      pickups: { mode: "rush", score: 10, pickups: 5 },
      length: { mode: "classic", key: "small-walls-steady-x", length: def.n, score: 10 },
      combo: { mode: "rush", score: 10, combo: def.n },
      dailies: { mode: "rush", daily: "2026-12-01", score: 10 },
      arenaTop: { mode: "arena", won: true, rank: 1, length: 30 },
      honey: { mode: "classic", key: "small-walls-steady-x", honey: 2, score: 100 },
    };
    let done = false;
    for (let k = 0; k < 12 && !done; k++) {
      const sum = Object.assign({}, summaries[tpl.key]);
      if (sum.key === "1-1" && sum.mode === "journey") sum.key = levelId(k);
      if (sum.key === "1-1" && sum.mode === "puzzle") sum.key = PUZZLES[k].id;
      if (sum.daily) sum.daily = addDays("2026-12-01", k);
      done = P.recordGame(st, sum, sum.daily || "2026-12-01").missions.some((m) => m.i === i);
    }
    check(done, `mission ${tpl.key} cannot be finished by play`);
    check(st.progress.active.length === 1 && st.progress.active[0].i !== i && st.progress.done === 1, `mission ${tpl.key} is not replaced`);
  }
  const st = fresh();
  st.progress.done = 11;
  check(P.rankOf(st.progress) === 4, "three missions make a rank");
  check(P.missionAt(P.MISSION_TEMPLATES.length).n > P.missionAt(0).n, "missions get harder on the next round");
}
{
  // A long season of play earns every achievement and opens every cosmetic.
  const st = fresh();
  const today = "2026-12-01";
  for (let i = 0; i < LEVEL_COUNT; i++) P.recordGame(st, { mode: "journey", key: levelId(i), won: true, stars: 3, best: 50, eaten: 10, length: 12 }, today);
  for (const p of PUZZLES) P.recordGame(st, { mode: "puzzle", key: p.id, won: true, stars: 3, moves: p.min, minimal: true }, today);
  for (let d = 0; d < 7; d++) P.recordGame(st, { mode: "rush", daily: addDays(today, d), score: 1200, combo: 8, pickups: 2, phased: 1 }, addDays(today, d));
  P.recordGame(st, { mode: "rush", score: 1200, combo: 8 }, today);
  for (let k = 0; k < 9; k++) P.recordGame(st, { mode: "arena", won: true, rank: 1, kills: 3, length: 64 }, today);
  P.recordGame(st, { mode: "classic", key: "large-walls-swift-x", speed: "swift", score: 400, eaten: 900, length: 61 }, today);
  for (let k = 0; k < 40; k++) P.recordGame(st, { mode: "classic", key: "small-wrap-steady-x", score: 50, eaten: 5 }, today);
  // Months of mixed play finish missions, and the rank they build opens the rest.
  for (let k = 0; k < 60; k++) {
    const day = addDays("2027-01-01", k);
    P.recordGame(st, { mode: "rush", daily: day, score: 600 + 60 * k, combo: 5 + (k % 9), pickups: 6, honey: 3 }, day);
    P.recordGame(st, { mode: "arena", won: true, rank: 1, kills: 4, length: 20 + k, eaten: 40 }, day);
    P.recordGame(st, { mode: "classic", key: "medium-walls-steady-x", score: 150 + 40 * k, length: 15 + k, eaten: 30 }, day);
    P.recordGame(st, { mode: "puzzle", key: PUZZLES[k % PUZZLES.length].id, won: true, stars: 3, moves: 9 }, day);
    P.recordGame(st, { mode: "journey", key: levelId(k % LEVEL_COUNT), won: true, stars: 3, best: 40 }, day);
  }
  check(P.rankOf(st.progress) >= 6, `rank ${P.rankOf(st.progress)} after months of play`);
  const missing = P.ACHIEVEMENTS.filter((a) => !st.progress.achievements[a]);
  check(!missing.length, `achievements never earned: ${missing}`);
  const open = P.openCosmetics(st.progress);
  for (const [kind, list] of Object.entries(P.COSMETICS))
    for (const item of list) check(open.has(`${kind}:${item.key}`), `${kind} ${item.key} is never unlocked by play`);
  check(P.SKINS.length >= 8 && P.TRAILS.length >= 5 && P.BOARDS.length >= 5, "enough skins, trails and boards");
  const fresh2 = P.openCosmetics(P.normProgress(null));
  check(fresh2.has("skin:meadow") && fresh2.has("trail:none") && fresh2.has("board:garden") && fresh2.size === 3, "a new player starts with one of each");
}

// ---- the daily challenge
{
  const a = M.dailyPlan("2026-12-05");
  const b = M.dailyPlan("2026-12-05");
  check(JSON.stringify(a) === JSON.stringify(b), "a date's challenge is the same every time");
  check(JSON.stringify(E.snapshot(E.createGame(M.dailyCfg(a)))) === JSON.stringify(E.snapshot(E.createGame(M.dailyCfg(b)))), "and starts the same");
  const modes = new Set();
  const seeds = new Set();
  for (let d = 0; d < 60; d++) {
    const p = M.dailyPlan(addDays("2026-12-01", d));
    modes.add(p.mode);
    seeds.add(p.seed);
  }
  check(modes.size === 3 && seeds.size === 60, `the daily is drawn from three modes (${[...modes]}) with its own seed each day`);
  const st = fresh();
  for (const d of ["2026-12-01", "2026-12-02", "2026-12-04"]) P.recordGame(st, { mode: a.mode, daily: d, score: 100 }, d);
  const s = P.dailyStreak(st.daily, "2026-12-04");
  check(s.current === 1 && s.longest === 2, `the daily streak (${JSON.stringify(s)})`);
  check(st.stats.dailies === 3 && st.daily.days["2026-12-01"].done, "daily days are kept");
}

// ---- stored values are cleaned
check(P.normSettings({ controls: "joystick", skin: "nope", sound: "yes" }).controls === "swipe", "settings fall back");
check(P.normRecords({ journey: { "1-1": { stars: 9 } } }).journey["1-1"].stars === 3, "stars are capped");
check(P.normProgress({ active: "x" }).active.length === 3, "damaged missions start again");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`modes: ok (${checks} checks)`);
