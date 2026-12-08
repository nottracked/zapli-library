// Checks the motion without a browser (Node 22), with the real renderer on a stand-in canvas:
//  - the body flows between cells: at each fraction of a step the head stands exactly that far from its last cell
//    toward the next, around corners and over a wrap-around edge, and a snake that does not grow keeps its length;
//  - an early turn (the step taken again with the turn) never makes the head jump: it swings round from where it was
//    drawn, never more than twice a frame's straight move a frame, keeps its distance from the cell it is leaving and
//    lands on the new cell at the end of the step;
//  - every effect ends by itself, on what the game decided: a bite's burst and gulp, a crash's ripple and break-up
//    (within the wait before the result), a rival's burst whose morsels land exactly on the cells the game gave them;
//  - a tap (skip) ends every effect at once; calm effects play no break-up, no flying morsels and no shaking;
//  - the result's figures count up to exactly their values; stars arrive in time; the hit-stop and the result's wait
//    stay short; no CSS animation runs for ever and reduced motion turns them off.
// Run: node dev/check-motion.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

// A canvas whose context accepts every call.
const ctx2d = () =>
  new Proxy(
    {},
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
const fakeCanvas = () => ({ width: 300, height: 150, getContext: () => ctx2d() });
globalThis.window = { devicePixelRatio: 2 };
globalThis.document = { createElement: () => fakeCanvas() };

const E = await import("../package/js/game/engine.mjs");
const M = await import("../package/js/game/modes.mjs");
const R = await import("../package/js/render/renderer.mjs");
const Mo = await import("../package/js/ui/motion.mjs");
const { autoDir } = await import("../package/js/game/bots.mjs");

const W = 10;
const at = (x, y) => y * W + x;
const mk = (extra = {}) =>
  Object.assign(
    {
      mode: "test",
      w: W,
      h: 10,
      wrap: false,
      walls: [],
      snake: { body: [at(5, 5), at(5, 6), at(5, 7), at(5, 8)], dir: 0 },
      food: { count: 0, fixed: [] },
      goal: {},
      interval: 100,
      seed: 3,
    },
    extra,
  );
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// ---- the body between cells
{
  const g = E.createGame(mk());
  E.step(g);
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    const head = R.bodyPieces(g, E.player(g), f)[0][0];
    check(near(head[0], 5.5) && near(head[1], 5.5 - f), `straight on: the head at f=${f} is at ${head}`);
    const sm = R.samples(R.bodyPieces(g, E.player(g), f));
    check(
      near(sm[sm.length - 1].d, 3, 1e-6),
      `a snake that does not grow keeps its length (${sm[sm.length - 1].d} at f=${f})`,
    );
  }
  E.turn(g, 1);
  E.step(g);
  const h = R.bodyPieces(g, E.player(g), 0.5)[0][0];
  check(near(h[0], 6) && near(h[1], 4.5), `after a right turn the head is half way to the right at f=0.5 (${h})`);
}
{
  const g = E.createGame(mk({ wrap: true, snake: { body: [at(5, 0), at(5, 1), at(5, 2)], dir: 0 } }));
  E.step(g);
  const pieces = R.bodyPieces(g, E.player(g), 0.5);
  check(pieces.length === 2, `a body crossing the edge is drawn as two pieces (${pieces.length})`);
  check(
    near(pieces[0][0][1], 9.5 + 0.5) && near(pieces[1][0][1], 0.5 - 0.5),
    "the head comes in from the far edge while the neck leaves the near one",
  );
}
{
  // Growing: the tail stays while the head moves on.
  const g = E.createGame(mk({ food: { count: 0, fixed: [{ cell: at(5, 4), kind: "plum" }] } }));
  E.step(g);
  const tail0 = R.bodyPieces(g, E.player(g), 0).flat().at(-1);
  const tail1 = R.bodyPieces(g, E.player(g), 0.9).flat().at(-1);
  check(near(tail0[1], tail1[1]) && near(tail1[1], 8.5), "while it grows the tail stays put");
}
check(R.widthAt(0, 20) > R.widthAt(19.9, 20) && R.widthAt(19.9, 20) > 0, "the body tapers to the tail");
{
  // An early turn: a step up, then a turn right a sixth into the next step.
  const C = await import("../package/js/game/clock.mjs");
  const ms = 100;
  const frame = 1000 / 60;
  for (const late of [0.2, 1, 1.9]) {
    const g = E.createGame(mk());
    const c = C.createClock();
    C.advance(c, g, ms + frame * late, () => {});
    const f0 = c.acc / ms;
    const shown = R.bodyPieces(g, E.player(g), f0)[0][0];
    const r = typeof C.turn === "function" ? C.turn(c, g, 1) : null;
    check(r && r.events, "an early turn is taken");
    if (!(r && r.events)) continue;
    const swing = { from: r.from, at: r.at };
    const s = E.player(g);
    const plain = R.bodyPieces(g, s, f0)[0][0];
    check(Math.hypot(plain[0] - shown[0], plain[1] - shown[1]) > f0 * 1.4, "without the swing the head would jump");
    const at0 = R.bodyPieces(g, s, f0, swing)[0][0];
    check(near(at0[0], shown[0]) && near(at0[1], shown[1]), `the head jumps at an early turn (${at0} after ${shown})`);
    let last = at0;
    let worst = 0;
    let off = 0;
    for (let f = f0 + frame / ms; ; f += frame / ms) {
      const h = R.bodyPieces(g, s, Math.min(1, f), swing)[0][0];
      worst = Math.max(worst, Math.hypot(h[0] - last[0], h[1] - last[1]));
      if (f < 1) off = Math.max(off, Math.abs(Math.hypot(h[0] - 5.5, h[1] - 5.5) - f));
      last = h;
      if (f >= 1) break;
    }
    check(
      worst <= (2 * frame) / ms + 1e-9,
      `after an early turn the head moves ${worst.toFixed(3)} of a cell in a frame`,
    );
    check(off < 1e-9, "the head keeps its distance from the cell it is leaving");
    check(near(last[0], 6.5) && near(last[1], 5.5), `the head ends the step on its new cell (${last})`);
  }
}

// ---- effects end, on what the game decided
const frames = (r, g, seconds) => {
  let n = 0;
  for (let t = 0; t < seconds * 60; t++) {
    if (!r.draw(g, 1, 1 / 60)) break;
    n++;
  }
  return n;
};
const look = (calm) => ({ dark: false, board: "garden", skin: "meadow", trail: "petals", calm });
{
  const r = R.createRenderer(fakeCanvas());
  r.setLook(look(false));
  const g = E.createGame(mk({ food: { count: 0, fixed: [{ cell: at(5, 4), kind: "plum" }] } }));
  r.setGame(g);
  r.layout(412, 760);
  const ev = E.step(g);
  r.sync(g, ev, {});
  check(r.busy(), "a bite starts its burst");
  const n = frames(r, g, 3);
  check(!r.busy() && n < 90, `a bite's burst ends by itself (${n} frames)`);
}
{
  const r = R.createRenderer(fakeCanvas());
  r.setLook(look(false));
  const g = E.createGame(mk({ snake: { body: [at(5, 0), at(5, 1), at(5, 2), at(5, 3)], dir: 0 } }));
  r.setGame(g);
  r.layout(412, 760);
  const ev = E.step(g);
  r.sync(g, ev, {});
  check(g.over && r.busy(), "a crash starts its ripple");
  const n = frames(r, g, 4);
  check(
    !r.busy() && n <= ((R.CRASH_MS + 1000) / 1000) * 60 + 2,
    `a crash ripples and breaks up, then ends (${n} frames)`,
  );
  check(R.CRASH_MS <= Mo.RESULT_WAIT_MS, "the crash plays within the wait before the result");
}
function burstGame() {
  const cfg = mk({
    snake: { body: [at(5, 5), at(5, 6), at(5, 7), at(5, 8)], dir: 0 },
    bots: [
      {
        body: [
          at(3, 4),
          at(2, 4),
          at(1, 4),
          at(0, 4),
          at(0, 3),
          at(1, 3),
          at(2, 3),
          at(3, 3),
          at(4, 3),
          at(5, 3),
          at(6, 3),
          at(7, 3),
        ],
        dir: 1,
        temper: "straight",
      },
    ],
  });
  const g = E.createGame(cfg);
  E.step(g);
  const ev = E.step(g);
  return { g, ev, burst: ev.find((e) => e.t === "burst") };
}
{
  const { g, ev, burst } = burstGame();
  check(burst && burst.cells.length >= 4, "the stand-in rival bursts");
  const r = R.createRenderer(fakeCanvas());
  r.setLook(look(false));
  r.setGame(g);
  r.layout(412, 760);
  r.sync(g, ev, { cut: "Cut off!" });
  const flying = r.effectsNow().filter((e) => e.kind === "pellet");
  const cells = new Set(burst.cells.map((c) => `${(c % W) + 0.5},${Math.floor(c / W) + 0.5}`));
  check(
    flying.length === burst.cells.length && flying.every((p) => cells.has(`${p.tx},${p.ty}`)),
    "each morsel flies to the very cell the game put it on",
  );
  check(r.arrivingCells().length === burst.cells.length, "morsels in flight are not drawn on the board yet");
  check(
    Math.max(...flying.map((p) => p.ends)) - r.clock <= R.BURST_MS / 1000 + 0.06,
    "the last morsel lands within the burst's time",
  );
  frames(r, g, R.BURST_MS / 1000 + 0.1);
  check(r.arrivingCells().length === 0, "after the burst every morsel lies on its cell");
  const n = frames(r, g, 3);
  check(!r.busy() && n < 120, `the burst ends by itself (${n} more frames)`);
  // A tap ends everything at once.
  const r2 = R.createRenderer(fakeCanvas());
  r2.setLook(look(false));
  r2.setGame(g);
  r2.layout(412, 760);
  r2.sync(g, ev, {});
  r2.skip();
  check(!r2.busy() && r2.arrivingCells().length === 0, "a tap ends the burst at once, every morsel in place");
  // Calm: no flying morsels, no break-up.
  const r3 = R.createRenderer(fakeCanvas());
  r3.setLook(look(true));
  r3.setGame(g);
  r3.layout(412, 760);
  r3.sync(g, ev, {});
  check(
    r3.arrivingCells().length === 0 && !r3.effectsNow().some((e) => e.kind === "pellet"),
    "calm: the morsels are there at once",
  );
}
{
  const r = R.createRenderer(fakeCanvas());
  r.setLook(look(true));
  const g = E.createGame(mk({ snake: { body: [at(5, 0), at(5, 1), at(5, 2), at(5, 3)], dir: 0 } }));
  r.setGame(g);
  r.layout(412, 760);
  r.sync(g, E.step(g), {});
  const kinds = r.effectsNow().map((e) => e.kind);
  check(kinds.join() === "fade", `calm: a crash only fades (${kinds})`);
  const n = frames(r, g, 2);
  check(!r.busy() && n <= 32, `calm: the fade is short (${n} frames)`);
}
{
  // A long autopilot game in each mode: the renderer never stays busy once the game holds still.
  for (const cfg of [M.arenaCfg(5), M.rushCfg(6), M.classicCfg(M.DEFAULT_CLASSIC, 7)]) {
    const r = R.createRenderer(fakeCanvas());
    r.setLook(look(false));
    const g = E.createGame(cfg);
    r.setGame(g);
    r.layout(412, 760);
    for (let i = 0; i < 400 && !g.over; i++) {
      const s = E.player(g);
      const d = autoDir(g, s);
      if (d !== s.dir) E.turn(g, d);
      r.sync(g, E.step(g), {});
      r.draw(g, 0.5, 0.1);
    }
    const n = frames(r, g, 5);
    check(!r.busy(), `${cfg.mode}: the effects end once the game holds still (${n} frames)`);
  }
}
{
  // The renderer takes an early turn's step: its new events and the swing of the head, and draws it.
  const C = await import("../package/js/game/clock.mjs");
  const r = R.createRenderer(fakeCanvas());
  r.setLook(look(false));
  const g = E.createGame(mk({ food: { count: 0, fixed: [{ cell: at(6, 5), kind: "plum" }] } }));
  r.setGame(g);
  r.layout(412, 760);
  const c = C.createClock();
  C.advance(c, g, 100 + 1000 / 60, (ev) => r.sync(g, ev, {}));
  const t = typeof C.turn === "function" ? C.turn(c, g, 1) : null;
  check(typeof r.retake === "function" && t && t.events, "the renderer takes an early turn");
  if (typeof r.retake === "function" && t && t.events) {
    r.retake(g, t.events, {}, t);
    check(r.busy(), "an early turn's bite starts its burst");
    const n = frames(r, g, 3);
    check(!r.busy() && n < 90, `an early turn's effects end by themselves (${n} frames)`);
  }
}

// ---- the result card and timings
for (const v of [0, 7, 120, 4580]) {
  check(Mo.countAt(v, Mo.COUNT_TIME) === v && Mo.countAt(v, 0) === 0, `the count ends on ${v}`);
  let last = 0;
  for (let t = 0; t <= Mo.COUNT_TIME; t += 0.05) {
    const x = Mo.countAt(v, t);
    check(x >= last && x <= v, "the count only rises, never past its figure");
    last = x;
  }
}
check(
  Mo.STAR_AT.every((s, i) => i === 0 || s > Mo.STAR_AT[i - 1]) && Mo.STAR_AT.at(-1) < 1.5,
  "stars arrive one by one within a second and a half",
);
check(Mo.HIT_STOP_MS <= 300, "the hit-stop is short");
check(Mo.RESULT_WAIT_MS <= 1500, "nothing holds the result back for more than a second and a half");
check(
  Mo.stepFraction(50, 100) === 0.5 && Mo.stepFraction(250, 100) === 1 && Mo.stepFraction(-1, 100) === 0,
  "the step fraction",
);
const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
check(!/\binfinite\b/.test(css), "a CSS animation runs for ever");
check(
  /prefers-reduced-motion: reduce\)[\s\S]*?animation: none !important/.test(css),
  "reduced motion does not turn the CSS animations off",
);
check(/data-calm="1"\][\s\S]*?animation: none !important/.test(css), "calm effects do not turn the CSS animations off");
for (const m of css.matchAll(/animation:\s*\w+\s+([\d.]+)s/g))
  check(Number(m[1]) <= 0.4, `a CSS animation of ${m[1]} s`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`motion: ok (${checks} checks)`);
