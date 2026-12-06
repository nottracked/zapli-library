// Checks the motion without a browser (Node 22), on a stand-in canvas that draws nothing:
//  - the timing (js/ui/motion.mjs): ambient motion runs for its window after a touch, slows and stops; a result's
//    figures count up and end exactly on the decided figure within 1.5 s; the ship never sits under the thumb;
//  - a great creature breaking apart (each of the five, from a real run): every part bursts once, in order along
//    the hull, then the heart, within about 1.5 s; slow motion comes once and ends; all effects end so the loop can
//    stop; calm effects have no slow motion, no shake and no zoom, and fewer particles; a tap ends it at once;
//  - drawing never changes the run; the particles never pass their budget, and their arrays never grow;
//  - every sector's sea draws; the start screen's scene comes to rest;
//  - no CSS animation runs for ever.
// Run: node dev/check-motion.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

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
  c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 412, bottom: 280, width: 412, height: 280 });
  return c;
}
globalThis.document = { createElement: () => stubCanvas() };
globalThis.window = { devicePixelRatio: 2 };

const M = await import("../package/js/ui/motion.mjs");
const { createRenderer, BREAK, SLOWMO } = await import("../package/js/render/renderer.mjs");
const { FX_BUDGET } = await import("../package/js/render/fx.mjs");
const { createBackdrop, SCENES } = await import("../package/js/render/backdrop.mjs");
const { createHero } = await import("../package/js/render/hero.mjs");
const S = await import("../package/js/game/sim.mjs");
const { BOSS_KEYS } = await import("../package/js/game/bosses.mjs");
const { SECTORS } = await import("../package/js/game/sectors.mjs");
const { makeBot } = await import("./bot.mjs");

// ---- timing
check(
  M.ambientRate(0, M.AMBIENT_MS) === 1 && M.ambientRate(M.AMBIENT_MS, M.AMBIENT_MS) === 0,
  "ambient motion runs, then stops",
);
check(M.ambientRate(M.AMBIENT_MS - M.EASE_MS / 2, M.AMBIENT_MS) === 0.5, "it slows over its last part");
check(M.AMBIENT_MS <= 6000, "ambient motion runs at most six seconds after a touch");
for (const target of [0, 1, 7, 163, 4260, 218420, 9999999]) {
  let last = -1;
  let rising = true;
  for (let t = -0.2; t < M.COUNT_TIME + 0.2; t += 1 / 60) {
    const v = M.countAt(target, t);
    if (v < last || v > target) rising = false;
    last = v;
  }
  check(
    rising && M.countAt(target, M.COUNT_TIME) === target && M.countAt(target, 0) === 0,
    `the count to ${target} rises to exactly it`,
  );
}
check(M.COUNT_FROM + M.COUNT_TIME <= 1.5 && M.RESULT_DELAY <= 1500, "a result shows everything within 1.5 s");
let under = 0;
for (let i = 0; i < 5000; i++) {
  const a = { fx: (i * 37) % 360, fy: 300 + ((i * 53) % 340), sx: (i * 71) % 360, sy: 100 + ((i * 29) % 540) };
  const f = { x: a.fx + ((i % 13) - 6) * 9, y: a.fy + ((i % 7) - 3) * 12 };
  for (const sens of M.SENSITIVITY) {
    const p = M.steer(a, f, sens);
    if (Math.abs(p.x - f.x) < 40 && p.y > f.y - M.OFFSET + 1e-9) under++;
  }
}
check(under === 0, `the ship sat under the thumb ${under} times`);
const st = M.steer({ fx: 100, fy: 500, sx: 180, sy: 300 }, { x: 150, y: 500 }, 1.6);
check(Math.abs(st.x - 260) < 1e-9 && st.y === 300, "the ship moves by the finger's movement times the sensitivity");

// ---- a great creature breaking apart, from real runs
function downOf(sector) {
  const sim = S.createRun({ mode: "campaign", diff: "normal", seed: 5, sector });
  const bot = makeBot({ seed: 5 });
  for (let i = 0; i < 60 * 400; i++) {
    S.step(sim, bot(sim));
    const evs = S.drainEvents(sim);
    const ev = evs.find((e) => e.type === "bossDown");
    if (ev) return { sim, evs };
  }
  throw new Error(`sector ${sector + 1}: no boss fell`);
}
const DT = 1 / 60;
for (const calm of [false, true]) {
  for (let s = 0; s < SECTORS.length; s++) {
    const { sim, evs } = downOf(s);
    const beats = [];
    const r = createRenderer(stubCanvas(), { beat: (kind, i) => beats.push({ kind, i, t: frames * DT }) });
    r.resize(412, 915, 2, 60, 8);
    r.setCalm(calm);
    let frames = 0;
    const before = JSON.stringify(S.snapshot(sim));
    r.onEvents(evs, sim);
    const down = evs.find((e) => e.type === "bossDown");
    let slowSeen = false;
    let maxZoom = 0;
    let peak = 0;
    while ((r.busy() || r.breaking()) && frames < 60 * 8) {
      r.draw(sim, DT, true);
      frames++;
      if (r.timeScale() < 1) slowSeen = true;
      maxZoom = Math.max(maxZoom, Math.abs(r.fx.cam.zoom), r.fx.cam.shake);
      peak = Math.max(peak, r.fx.counts().particles);
    }
    const what = `${SECTORS[s].boss}${calm ? " (calm)" : ""}`;
    check(JSON.stringify(S.snapshot(sim)) === before, `${what}: drawing changed the run`);
    check(!r.busy() && !r.breaking() && frames < 60 * 6, `${what}: the effects never end (${frames} frames)`);
    const chain = beats.filter((b) => b.kind === "chain");
    const fin = beats.filter((b) => b.kind === "final");
    check(
      chain.length === down.parts.length && fin.length === 1,
      `${what}: ${chain.length} bursts for ${down.parts.length} parts, ${fin.length} finales`,
    );
    check(fin.length === 1 && chain.every((b) => b.t <= fin[0].t), `${what}: the heart bursts last`);
    check(
      fin.length === 1 && fin[0].t <= 1.6,
      `${what}: the heart bursts after ${fin.length && fin[0].t.toFixed(2)} s`,
    );
    if (calm) {
      check(!slowSeen && maxZoom === 0, `${what}: calm, yet slow motion, shake or zoom`);
      check(peak <= FX_BUDGET.calm, `${what}: calm uses ${peak} particles`);
    } else {
      check(slowSeen, `${what}: no slow motion after the heart`);
      check(peak <= FX_BUDGET.full, `${what}: ${peak} particles`);
    }
    check(r.fx.counts().arrays === FX_BUDGET.full, `${what}: the particle arrays grew`);
    // A tap ends the sequence at once.
    const r2 = createRenderer(stubCanvas(), {});
    r2.resize(412, 915, 2, 60, 8);
    r2.onEvents(evs, sim);
    r2.draw(sim, DT, true);
    r2.skip();
    check(!r2.breaking() && r2.timeScale() === 1, `${what}: a tap does not end the sequence`);
    let f2 = 0;
    while (r2.busy() && f2 < 600) {
      r2.draw(sim, DT, true);
      f2++;
    }
    check(f2 < 60 * 3.5, `${what}: after a tap the effects still run ${f2} frames`);
  }
}
check(BREAK.lead + 8 * BREAK.step + BREAK.hold <= 1.6 && SLOWMO.time <= 1 && SLOWMO.rate >= 0.25, "the break's timing");

// ---- a flood of events holds the budget
{
  const r = createRenderer(stubCanvas(), {});
  r.resize(412, 915, 2, 60, 8);
  const sim = S.createRun({ mode: "campaign", diff: "normal", seed: 1 });
  const flood = [];
  for (let i = 0; i < 400; i++)
    flood.push({ type: "kill", x: i % 360, y: 100 + (i % 300), key: "puffball", pts: 200, mult: 3, r: 15 });
  for (let i = 0; i < 40; i++) flood.push({ type: "tide", x: 180, y: 500 });
  r.onEvents(flood, sim);
  let peak = 0;
  for (let i = 0; i < 200; i++) {
    r.draw(sim, DT, true);
    peak = Math.max(peak, r.fx.counts().particles);
  }
  check(
    peak <= FX_BUDGET.full && r.fx.counts().arrays === FX_BUDGET.full,
    `a flood of bursts: ${peak} particles of ${FX_BUDGET.full}`,
  );
  check(r.fx.counts().debris <= FX_BUDGET.debris, "debris over its budget");
}

// ---- every sea draws; the start screen's scene comes to rest
for (const key of Object.keys(SCENES)) {
  const b = createBackdrop();
  b.setScene(key);
  b.resize(412, 915, 1);
  let ok = true;
  try {
    b.draw(stubCanvas().getContext("2d"), 3, 1, 1.1);
  } catch (e) {
    ok = false;
  }
  check(ok && b.key === key, `the sea of ${key} does not draw`);
}
check(Object.keys(SCENES).length === SECTORS.length && SECTORS.every((s) => SCENES[s.key]), "every sector has its sea");
{
  const h = createHero(stubCanvas());
  h.layout();
  for (let t = 0; t < 6; t += DT) h.draw(t);
  let f = 0;
  while (h.busy() && f < 300) {
    h.draw(6 + f * DT);
    f++;
  }
  check(!h.busy() || f < 300, "the start screen's scene never comes to rest");
}
check(BOSS_KEYS.length === 5, "five great creatures");

// ---- no CSS animation runs for ever
const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "package", "css", "app.css"), "utf8");
check(!/infinite/.test(css), "a CSS animation runs for ever");
check(/prefers-reduced-motion: reduce/.test(css) && /\.calm \*/.test(css), "reduced motion and calm stop CSS motion");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`motion: ok (${checks} checks)`);
