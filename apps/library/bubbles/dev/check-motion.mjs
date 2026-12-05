// Checks the motion without a browser (Node 22), on a stand-in canvas that draws nothing:
//  - the timing (js/ui/motion.mjs): ambient motion runs for its window after a touch, slows to a stop and is then
//    still; a result's figures count up and end exactly on the decided figure; its stars arrive within 1.5 s;
//  - the renderer: every effect ends (a big moment with its slow motion and sweep, a clear with the shots left raining
//    down, a lost game), so the loop can stop; calm effects have no slow motion and no arrival; a tap ends the slow
//    motion and the arrival at once; drawing never changes the game;
//  - the backdrops: every world, the daily level and endless play have a scene in light and dark, and each draws;
//  - the start screen's picture: every shot it plays pops a group of three or more, and it comes to rest between plays.
// Run: node dev/check-motion.mjs

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

// A canvas that takes every call and draws nothing.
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
  c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 380, bottom: 230, width: 380, height: 230 });
  return c;
}
globalThis.document = { createElement: () => stubCanvas() };
globalThis.window = { devicePixelRatio: 2 };

const M = await import("../package/js/ui/motion.mjs");
const { createRenderer, BIG, SLOW_TIME, slowRate } = await import("../package/js/render/renderer.mjs");
const { createBackdrop, SCENES } = await import("../package/js/render/backdrop.mjs");
const { createHero, createWindow, groupOf, CYCLE, TARGETS } = await import("../package/js/render/hero.mjs");
const G = await import("../package/js/game/game.mjs");
const H = await import("../package/js/game/hex.mjs");
const { WORLDS, levelById } = await import("../package/js/game/levels.mjs");
const { choose } = await import("./bot.mjs");

// ---- timing
check(M.ambientRate(0, M.AMBIENT_MS) === 1, "ambient motion runs at full speed after a touch");
check(M.ambientRate(M.AMBIENT_MS - M.EASE_MS / 2, M.AMBIENT_MS) === 0.5, "it slows over the window's last part");
check(M.ambientRate(M.AMBIENT_MS, M.AMBIENT_MS) === 0, "and stops when the window ends");
check(M.ambientRate(M.AMBIENT_MS + 1, M.AMBIENT_MS) === 0, "and stays stopped");
check(M.AMBIENT_MS <= 6000, "ambient motion runs at most six seconds after a touch");
for (const target of [0, 1, 7, 163, 4260, 18420, 999999]) {
  let last = -1;
  let rising = true;
  for (let t = -0.2; t < M.COUNT_TIME + 0.2; t += 1 / 60) {
    const v = M.countAt(target, t);
    if (v < last || v > target) rising = false;
    last = v;
  }
  check(rising, `the count to ${target} only rises and never passes it`);
  check(M.countAt(target, M.COUNT_TIME) === target, `the count ends exactly on ${target}`);
  check(M.countAt(target, 0) === 0, `the count of ${target} starts at nothing`);
}
check(
  M.STAR_AT.length === 3 && M.STAR_AT.every((s, i) => s > 0 && (i === 0 || s > M.STAR_AT[i - 1])),
  "the stars arrive one after another",
);
check(M.STAR_AT[2] + 0.5 <= 1.5 && M.COUNT_FROM + M.COUNT_TIME <= 1.5, "a result has shown everything within 1.5 s");

// ---- the renderer
check(slowRate(-0.1) === 1 && slowRate(SLOW_TIME) === 1 && slowRate(0.3) < 0.5, "slow motion slows, then ends");
let prev = 1;
let smooth = true;
for (let t = 0; t < SLOW_TIME; t += 0.005) {
  const r = slowRate(t);
  if (Math.abs(r - prev) > 0.1) smooth = false;
  prev = r;
}
check(smooth, "slow motion eases in and out without a jump");
check(SLOW_TIME <= 1, "the slow-motion beat lasts at most a second");

const OPTS = { angle: Math.PI / 2, aiming: false, cancel: false, fullGuide: true, font: "sans-serif", fontScale: 1 };

/** Plays a game's shot by shot through the renderer, as the page does; returns the frames until all is still. */
function settleFrames(r, g, limit = 60 * 8) {
  let n = 0;
  while (r.busy() && n < limit) {
    r.draw(g, 1 / 60, { ...OPTS, ambient: n / 60 });
    n++;
  }
  return n;
}

function freshRenderer(calm) {
  const r = createRenderer(stubCanvas());
  r.resize(400, 682, 2);
  r.setCalm(calm);
  r.setTint("lagoon");
  return r;
}

/** A level played by the bot until the shot that pops and drops at least `min`; returns the game before it. */
function before(id, test) {
  const g = G.createGame({ mode: "level", def: levelById(id) });
  for (let i = 0; i < 200 && g.phase === "play"; i++) {
    const copy = G.restoreGame({ mode: "level", def: levelById(id) }, G.snapshot(g));
    const pick = choose(copy);
    if (pick.swap) G.swap(copy);
    G.fireNow(copy, pick.angle);
    const evs = G.drainEvents(copy);
    if (test(evs, copy)) return { g, pick };
    if (pick.swap) G.swap(g);
    G.fireNow(g, pick.angle);
    G.drainEvents(g);
  }
  return null;
}

const bigLand = (evs) => evs.some((e) => e.type === "land" && e.popped + e.fell >= BIG);
for (const calm of [false, true]) {
  const found = before("2-6", bigLand);
  check(Boolean(found), "the bot finds a big shot in level 2-6");
  if (!found) continue;
  const { g, pick } = found;
  const r = freshRenderer(calm);
  if (pick.swap) G.swap(g);
  G.fireNow(g, pick.angle);
  const decided = JSON.stringify(G.snapshot(g));
  for (const ev of G.drainEvents(g)) r.event(ev, g, { run: () => "run", bonus: (n) => `+${n}` });
  check(r.slowed() === !calm, calm ? "calm effects have no slow motion" : "a big shot slows the effects for a beat");
  const n = settleFrames(r, g);
  check(!r.busy() && n < 60 * 4, `a big shot's effects end within four seconds (${n} frames, calm ${calm})`);
  check(JSON.stringify(G.snapshot(g)) === decided, "drawing the effects leaves the game as it was decided");
}
{
  // A tap ends the slow motion and the arrival at once.
  const found = before("2-6", bigLand);
  const r = freshRenderer(false);
  const { g, pick } = found;
  if (pick.swap) G.swap(g);
  G.fireNow(g, pick.angle);
  for (const ev of G.drainEvents(g)) r.event(ev, g, {});
  r.intro();
  r.skip();
  check(!r.slowed(), "a tap ends the slow motion");
}
{
  // The field arrives at the start of a game, and the arrival ends; calm effects skip it.
  const g = G.createGame({ mode: "level", def: levelById("3-5") });
  for (const calm of [false, true]) {
    const r = freshRenderer(calm);
    r.intro();
    check(r.busy() === !calm, calm ? "calm effects show the field at once" : "the field lowers into place");
    const n = settleFrames(r, g);
    check(!r.busy() && n <= 75, `the field's arrival ends within a second and a quarter (${n} frames)`);
  }
}
for (const calm of [false, true]) {
  // A cleared field: the shots left rain down, and everything ends.
  const found = before("1-4", (evs) => evs.some((e) => e.type === "clear"));
  check(Boolean(found), "the bot clears level 1-4");
  if (!found) continue;
  const { g, pick } = found;
  const r = freshRenderer(calm);
  const sounds = [];
  r.setSounder((name) => sounds.push(name));
  if (pick.swap) G.swap(g);
  G.fireNow(g, pick.angle);
  const left = G.shotsLeft(g);
  for (const ev of G.drainEvents(g)) r.event(ev, g, { bonus: (n) => `+${n}` });
  check(g.phase === "clear", "the game decided the clear before any effect");
  const n = settleFrames(r, g);
  check(!r.busy() && n < 60 * 5, `a clear's effects end within five seconds (${n} frames, calm ${calm})`);
  const plinks = sounds.filter((s) => s === "plink").length;
  check(
    plinks === (calm ? 0 : Math.min(16, left)),
    `each shot left splashes down once (${plinks} of ${left}, calm ${calm})`,
  );
}
{
  // A lost game: the field sags and dims, and holds still after it.
  const g = G.createGame({ mode: "level", def: levelById("3-2") });
  g.shots = g.budget - 1;
  const r = freshRenderer(false);
  let a = Math.PI / 2;
  for (let d = 40; d <= 140; d += 2) {
    a = (d * Math.PI) / 180;
    if (!G.aimPath(g, a).cell) continue;
    const copy = G.restoreGame({ mode: "level", def: levelById("3-2") }, G.snapshot(g));
    G.fireNow(copy, a);
    if (copy.phase === "over") break;
  }
  G.fireNow(g, a);
  for (const ev of G.drainEvents(g)) r.event(ev, g, {});
  check(g.phase === "over", "the game decided the loss before any effect");
  const n = settleFrames(r, g);
  check(!r.busy() && n < 60 * 2, `a lost game's effects end within two seconds (${n} frames)`);
}

// ---- the backdrops
for (const w of WORLDS) check(Boolean(SCENES[w.key]), `world ${w.key} has a scene`);
for (const key of ["daily", "endless"]) check(Boolean(SCENES[key]), `${key} has a scene`);
{
  const b = createBackdrop();
  const ctx = stubCanvas().getContext("2d");
  let drew = 0;
  for (const key of Object.keys(SCENES)) {
    for (const dark of [false, true]) {
      const p = SCENES[key][dark ? "dark" : "light"];
      check(
        p && p.sky.length === 3 && p.far && p.near && p.air,
        `scene ${key} (${dark ? "dark" : "light"}) is complete`,
      );
      try {
        for (const t of [0, 3.7, 120])
          b.draw(ctx, { scene: key, dark, w: H.W, h: H.H, px: 2.27, t, energy: 0.5, lean: 0.3 });
        b.draw(ctx, { scene: key, dark, w: 380, h: 150, px: 2, t: 1, calm: true });
        drew++;
      } catch (e) {
        problems.push(`scene ${key} fails to draw: ${e.message}`);
      }
    }
  }
  check(drew === Object.keys(SCENES).length * 2, "every scene draws in light and dark");
}

// ---- the start screen's picture and the level picker's window
for (const [r, c] of TARGETS) {
  check(groupOf(r, c).length >= 3, `the start screen's shot at row ${r}, bubble ${c} pops three or more`);
}
{
  const hero = createHero(stubCanvas(), null);
  hero.layout();
  check(hero.resting(0), "the start screen's picture starts at rest");
  check(!hero.resting(1.1), "it plays its shot");
  check(hero.resting(CYCLE - 0.05), "and comes to rest before the next");
  hero.setCalm(true);
  check(hero.resting(1.1), "with calm effects it always rests");
  for (let t = 0; t < CYCLE * TARGETS.length; t += 0.05) hero.draw(t, t);
  const win = createWindow(stubCanvas());
  win.layout();
  check(
    win.set("lagoon", true, false) === true && win.set("lagoon", true, false) === false,
    "the window knows a new world",
  );
  win.draw(2);
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`motion: ${problems.length} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`motion: ok (${checks} checks)`);
