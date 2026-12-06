// Checks the motion without a browser (Node 22), on a stand-in canvas that draws nothing:
//  - the timing (js/ui/motion.mjs): the goal's jolt rings down to nothing; the replay runs from the start of the
//    recording to the goal exactly, slowing toward the goal; the moment before the replay and a calm goal each last
//    under a second and a half; the puck's drop is short; a result's count ends on its figure;
//  - the renderer: on every table, light and dark, every effect ends by itself (a goal with its spray, ring, flash,
//    lamp and sinking puck, hard hits, walls, posts, bumpers, two pucks meeting, the goals widening), so the loop can
//    stop; calm effects make no chips, rings or spray; a tap (skip) ends every effect at once; drawing never changes
//    the match;
//  - the goal is decided before anything moves: the score event arrives with the score already counted, and the
//    replay's last picture is the puck crossing the line;
//  - the stylesheet has no endless animation, and calm effects switch every CSS animation and transition off.
// Run: node dev/check-motion.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

function stubCanvas() {
  const c = { width: 300, height: 150, style: {} };
  c.getContext = () =>
    new Proxy(
      { canvas: c },
      {
        get(t, k) {
          if (k in t) return t[k];
          if (k === "measureText") return (s) => ({ width: String(s).length * 8 });
          if (/^create\w*(Gradient|Pattern)$/.test(k)) return () => ({ addColorStop() {} });
          return () => {};
        },
        set(t, k, v) {
          t[k] = v;
          return true;
        },
      },
    );
  return c;
}
globalThis.document = { createElement: () => stubCanvas() };
globalThis.window = { devicePixelRatio: 2 };

const MO = await import("../package/js/ui/motion.mjs");
const { createRenderer } = await import("../package/js/render/renderer.mjs");
const T = await import("../package/js/game/table.mjs");
const M = await import("../package/js/game/match.mjs");

// ---- timing
check(
  MO.shakeAt(0) === 0 && MO.shakeAt(MO.SHAKE_TIME) === 0 && MO.shakeAt(MO.SHAKE_TIME + 1) === 0,
  "the jolt starts and ends still",
);
let shakeMax = 0;
for (let t = 0; t < MO.SHAKE_TIME; t += 0.005) shakeMax = Math.max(shakeMax, Math.abs(MO.shakeAt(t)));
check(shakeMax <= 1 && shakeMax > 0.3, `the jolt stays within its size (${shakeMax.toFixed(2)})`);
check(MO.SHAKE_TIME <= MO.GOAL_BEAT, "the jolt is over before the replay starts");
check(
  MO.replayAt(0) === 0 && MO.replayAt(MO.REPLAY_TIME) === 1 && MO.replayAt(MO.REPLAY_TIME + 5) === 1,
  "the replay runs from the start of the recording to the goal",
);
let prev = -1;
let rising = true;
for (let t = 0; t <= MO.REPLAY_TIME; t += 0.01) {
  const f = MO.replayAt(t);
  if (f < prev) rising = false;
  prev = f;
}
check(rising, "the replay never runs backwards");
const early = (MO.replayAt(0.05) - MO.replayAt(0)) / 0.05;
const late = (MO.replayAt(MO.REPLAY_TIME) - MO.replayAt(MO.REPLAY_TIME - 0.05)) / 0.05;
check(late < early / 3, `the replay slows toward the goal (${early.toFixed(2)} to ${late.toFixed(2)})`);
// Real speed at the end: the recording is REPLAY_STEPS steps long at most.
const endSpeed = (late * M.REPLAY_STEPS * M.STEP) / 1;
check(endSpeed < 0.4, `the replay ends in slow motion (${(endSpeed * 100).toFixed(0)} % of real speed)`);
check(
  MO.GOAL_BEAT <= 1.5 && MO.CALM_GOAL <= 1.5,
  "the goal's moment before the replay lasts under a second and a half",
);
check(
  MO.GOAL_BEAT + MO.REPLAY_TIME + MO.REPLAY_HOLD <= 3,
  "a goal with its replay lasts three seconds at most (a tap ends it)",
);
check(MO.DROP_TIME <= 0.5, "the puck drops in half a second at most");
check(MO.AMBIENT_MS <= 6000 && MO.ambientRate(MO.AMBIENT_MS + 1, MO.AMBIENT_MS) === 0, "ambient motion stops");
for (const target of [0, 3, 7, 31, 999]) {
  check(
    MO.countAt(target, MO.COUNT_TIME) === target && MO.countAt(target, 0) === 0,
    `the count of ${target} ends on it`,
  );
}

// ---- the renderer
function freshRenderer(table, dark, calm) {
  const r = createRenderer(stubCanvas());
  r.resize(412, 915, 2);
  r.fit({ x: 0, y: 100, w: 412, h: 715 });
  r.setLook({ table, dark, calm });
  return r;
}
function settle(r, view, limit = 60 * 6) {
  let n = 0;
  while (r.busy() && n < limit) {
    r.draw(view, 1 / 60, {});
    n++;
  }
  return n;
}
const view = (m) => ({
  pucks: m.world.pucks.map((p) => ({ x: p.x, y: p.y, a: p.a, vx: p.vx, vy: p.vy, live: p.live })),
  mallets: m.world.mallets.map((x) => ({ x: x.x, y: x.y, r: x.r, side: x.side, vx: x.vx, vy: x.vy })),
});
let longest = 0;
for (const table of T.TABLES) {
  for (const dark of [false, true]) {
    for (const calm of [false, true]) {
      const r = freshRenderer(table.key, dark, calm);
      const m = M.createMatch({ table: table.key, opponent: "human", seed: 3 });
      const v = view(m);
      try {
        r.draw(v, 0, {});
        r.event({ type: "hit", side: 1, speed: 2500, x: 180, y: 500 });
        r.event({ type: "wall", speed: 2400, x: T.PUCK_R, y: 300 });
        r.event({ type: "post", speed: 1800, x: 120, y: 17 });
        r.event({ type: "bumper", speed: 1500, x: 96, y: 230, k: 0 });
        r.event({ type: "pucks", speed: 2000, x: 180, y: 320 });
        r.goal("far", 170, 2600, { x: 170, y: -2, vx: 0, vy: -2600, a: 0, index: 0 });
        r.setGoals(78, 66, true);
        const n = settle(r, v);
        longest = Math.max(longest, n);
        check(!r.busy(), `${table.key} (${dark ? "dark" : "light"}${calm ? ", calm" : ""}): the effects never end`);
        check(n <= 60 * 3, `${table.key}: the effects take ${(n / 60).toFixed(1)} s`);
      } catch (e) {
        problems.push(`${table.key} (${dark ? "dark" : "light"}) fails to draw: ${e.message}`);
      }
    }
  }
}
{
  // Calm effects: no chips, rings or spray (only the goal's lamp fades).
  const r = freshRenderer("classic", false, true);
  const m = M.createMatch({ seed: 1 });
  r.goal("near", 180, 2600, null);
  r.event({ type: "hit", side: 1, speed: 2500, x: 180, y: 500 });
  r.draw(view(m), 1 / 60, {});
  const r2 = freshRenderer("classic", false, true);
  r2.event({ type: "hit", side: 1, speed: 2500, x: 180, y: 500 });
  r2.event({ type: "wall", speed: 2400, x: T.PUCK_R, y: 300 });
  // A calm hit leaves only the mallet's brief press: gone within a few frames.
  check(settle(r2, view(m)) <= 8, "calm effects make no chips or rings");
}
{
  // A tap ends every effect at once.
  const r = freshRenderer("bumpers", true, false);
  const m = M.createMatch({ seed: 2 });
  r.goal("far", 180, 2600, { x: 180, y: -2, vx: 0, vy: -2600, a: 0, index: 0 });
  r.setGoals(90, 66, true);
  r.serve();
  r.draw(view(m), 1 / 60, {});
  check(r.busy(), "a goal starts effects");
  r.skip();
  r.draw(view(m), 1 / 60, {});
  check(!r.busy(), "a tap ends every effect at once");
}
{
  // Drawing never changes the match.
  const m = M.createMatch({ table: "twin", opponent: "computer", level: 3, seed: 9 });
  for (let i = 0; i < 300; i++) M.stepMatch(m, null);
  const before = JSON.stringify(M.snapshot(m));
  const r = freshRenderer("twin", false, false);
  for (let i = 0; i < 30; i++) r.draw(view(m), 1 / 60, { shake: { x: 2, y: -3 }, replay: i > 15 });
  check(JSON.stringify(M.snapshot(m)) === before, "drawing leaves the match as it was");
}
{
  // The goal is counted before any effect, and the replay ends on the puck crossing the line.
  const m = M.createMatch({ mode: "practice", seed: 4 });
  for (let i = 0; i < 90; i++) M.stepMatch(m, { near: { x: 180, y: 600 } });
  const p = m.world.pucks[0];
  p.vx = 0;
  p.vy = -2200;
  let scoreEvent = null;
  for (let i = 0; i < 200 && m.phase === "play"; i++) {
    M.stepMatch(m, { near: { x: 180, y: 600 } });
    for (const e of M.drainEvents(m)) if (e.type === "score") scoreEvent = e;
  }
  check(
    scoreEvent && scoreEvent.score.near === 1 && m.score.near === 1,
    "the score event carries the score already counted",
  );
  const frames = M.replayFrames(m);
  const last = frames[frames.length - 1].pucks[0];
  check(last.y < T.PUCK_R * 2, `the replay's last picture is the puck at the goal line (${last.y.toFixed(1)})`);
  const first = frames[0].pucks[0];
  const moving = frames.findIndex(
    (f, i) =>
      i > 0 && Math.hypot(f.pucks[0].x - frames[i - 1].pucks[0].x, f.pucks[0].y - frames[i - 1].pucks[0].y) > 0.05,
  );
  check(
    moving >= 0 && moving <= Math.max(10, 45 - (frames.length - moving)) + 1,
    `the replay starts just before the action (${moving} still pictures first; puck at ${first.y.toFixed(0)})`,
  );
}

// ---- the stylesheet
{
  const css = readFileSync(join(here, "..", "package", "css", "app.css"), "utf8");
  const anims = Array.from(css.matchAll(/animation:\s*([^;]+);/g), (m) => m[1]);
  check(anims.length > 0, "the stylesheet's animations are found");
  for (const a of anims) check(!/infinite/.test(a), `an endless animation: ${a}`);
  check(
    /\.calm \*,[\s\S]*?animation: none !important;[\s\S]*?transition: none !important;/.test(css),
    "calm effects switch CSS motion off",
  );
  check(
    !/user-scalable|maximum-scale/.test(readFileSync(join(here, "..", "package", "index.html"), "utf8")),
    "zoom is never disabled",
  );
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`motion: ${problems.length} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`motion: ok (${checks} checks; the longest effects settle in ${(longest / 60).toFixed(1)} s)`);
