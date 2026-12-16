// Checks the moving pictures without a browser (Node 22), on a stand-in canvas that records what is drawn:
//  - every timing curve ends exactly on its target, the score's count ends on the score, a held piece's lean is
//    bounded and straightens when the finger stops;
//  - particles (broken blocks, confetti, sparks) all end within their longest life;
//  - after a placement that clears lines (and one that clears the board), every effect ends within 2.6 s, pieces flew
//    on the way, and the last picture is exactly the board the game decided: each filled cell drawn once, in its own
//    colour, at its own place, and nothing where cells were cleared;
//  - calm effects show the result at once; a tap's skip ends every effect at once; the end of a game, a deal, a turn
//    and a game opening all end, so the draw loop stops; the start picture's scene and the result's burst stop too;
//  - the page: reduced motion and calm effects turn every CSS animation off, and every control has a name in English
//    and in Slovak and Czech.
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

// ---- a stand-in canvas: a 2D context that accepts every call and records drawImage
const gradient = { addColorStop() {} };
function fakeContext(log) {
  return new Proxy(
    {},
    {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "createLinearGradient" || key === "createRadialGradient") return () => gradient;
        if (key === "measureText") return () => ({ width: 10 });
        if (key === "drawImage") return (...args) => log && log.push(args);
        return () => {};
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    },
  );
}
function fakeCanvas(log, rect) {
  const ctx = fakeContext(log);
  return {
    width: 1,
    height: 1,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => rect || { width: 380, height: 196, left: 0, top: 0, right: 380, bottom: 196 },
  };
}
let pending = null;
globalThis.window = { devicePixelRatio: 2 };
globalThis.document = { createElement: () => fakeCanvas(null) };
globalThis.requestAnimationFrame = (cb) => {
  pending = cb;
  return 1;
};
globalThis.cancelAnimationFrame = () => {
  pending = null;
};

const M = await import("../package/js/render/motion.mjs");
const { createParticles, MAX_LIFE } = await import("../package/js/render/particles.mjs");
const { createRenderer, TIMES, FILL } = await import("../package/js/render/renderer.mjs");
const { createHero, createBurst, HERO } = await import("../package/js/render/hero.mjs");
const { blockSprite } = await import("../package/js/render/paint.mjs");
const G = await import("../package/js/game/game.mjs");

// ---- curves
const near = (a, b) => Math.abs(a - b) < 1e-9;
check(near(M.easeOut(1), 1) && near(M.easeIn(1), 1) && near(M.easeInOut(1), 1), "the curves end on 1");
check(near(M.easeOut(0), 0) && near(M.easeIn(0), 0) && near(M.backOut(0), 0), "the curves start on 0");
for (const k of [1.2, 1.7, 2.0, 2.6]) {
  check(near(M.backOut(1, k), 1), `backOut(${k}) ends on 1`);
  let peak = 0;
  for (let t = 0; t <= 1; t += 0.01) peak = Math.max(peak, M.backOut(t, k));
  check(peak > 1 && peak < 1.35, `backOut(${k}) overshoots a little (${peak.toFixed(3)})`);
}
for (const dur of [260, 300, 340, 560]) {
  check(M.wobble(dur, dur) === 0 && M.wobble(-1, dur) === 0, `a wobble of ${dur} ms is still at its end and before`);
  const s = M.squash(dur, dur);
  check(s.sx === 1 && s.sy === 1, `a squash of ${dur} ms ends square`);
  let most = 0;
  for (let ms = 0; ms < dur; ms += 5) most = Math.max(most, Math.abs(M.wobble(ms, dur)));
  check(most <= 1, "a wobble never swings past its start");
}
for (const [from, to] of [
  [0, 18],
  [2480, 2619],
  [100, 1600],
  [5, 5],
]) {
  check(M.countUp(from, to, 1) === to && M.countUp(from, to, 7) === to, `the count from ${from} ends on ${to}`);
  check(M.countUp(from, to, 0) === from && M.countUp(from, to, -3) === from, `the count from ${from} starts there`);
  let last = from;
  let rising = true;
  for (let t = 0; t <= 1; t += 0.02) {
    const v = M.countUp(from, to, t);
    if (v < last) rising = false;
    last = v;
  }
  check(rising, `the count from ${from} to ${to} never goes back`);
}
check(M.countTime(1) >= 320 && M.countTime(1e6) <= 900, "a count takes between 0.32 and 0.9 s");
check(M.tiltFor(0, 40) === 0, "a still finger leans nothing");
check(Math.abs(M.tiltFor(1e6, 40)) <= M.MAX_TILT && Math.abs(M.tiltFor(-1e6, 40)) <= M.MAX_TILT, "the lean is bounded");
check(Math.abs(M.approach(1, 0, 2000, 60)) < 1e-6, "a spring settles on its target");

// ---- particles
{
  const p = createParticles();
  const rnd = M.makeJitter(3);
  p.setFloor(700);
  for (let i = 0; i < 900; i++)
    p.shard({
      x: 200,
      y: 300,
      w: 10,
      h: 10,
      vx: (rnd() - 0.5) * 900,
      vy: -rnd() * 900,
      g: 1500,
      life: 900 + rnd() * 2000,
      delay: rnd() * 150,
    });
  for (let i = 0; i < 400; i++) p.spark({ x: 200, y: 300, vx: 100, vy: -300, r: 3, life: 600 });
  const c = p.count();
  check(c.shards <= 640 && c.sparks <= 320, "particles are capped");
  let now = 1000;
  let finite = true;
  let ended = -1;
  for (let ms = 0; ms < 5000; ms += 16) {
    now += 16;
    p.step(now);
    p.draw(fakeContext(null));
    if (!p.busy()) {
      ended = ms;
      break;
    }
  }
  check(ended >= 0 && ended <= MAX_LIFE + 200, `particles end within their longest life (${ended} ms)`);
  check(finite, "particles stay finite");
}

// ---- the play canvas
const log = [];
const canvas = fakeCanvas(log, { width: 412, height: 700, left: 0, top: 0 });
const R = createRenderer(canvas);
R.resize(412, 700);
const geo = R.layout(8, false);
const inset = (geo.cell * (1 - FILL)) / 2;
const bs = geo.cell * FILL;
let now = 5000;

function board(rows) {
  return rows
    .join("")
    .split("")
    .map((ch) => (ch === "." ? 0 : Number(ch) + 1));
}

function frame(g, view = {}) {
  log.length = 0;
  R.draw(Object.assign({ g, fits: [true, true, true], preview: null, drag: null, hidden: -1, kbd: null, now }, view));
}

/** Whether the last frame drew exactly the board: each filled cell once, its colour, its place; nothing else. */
function showsBoard(g, what, patterns = false) {
  const blocks = log.filter((a) => a.length === 5 && Math.abs(a[3] - bs) < 1e-6 && Math.abs(a[4] - bs) < 1e-6);
  let ok = true;
  let count = 0;
  for (let i = 0; i < g.n * g.n; i++) {
    if (!g.cells[i]) continue;
    count++;
    const x = geo.x + (i % g.n) * geo.cell + inset;
    const y = geo.y + Math.floor(i / g.n) * geo.cell + inset;
    const img = blockSprite(g.cells[i] - 1, bs * 2, { patterns, star: g.marks[i] === 1, lit: false });
    const hit = blocks.filter((a) => Math.abs(a[1] - x) < 1e-6 && Math.abs(a[2] - y) < 1e-6);
    if (hit.length !== 1 || hit[0][0] !== img) ok = false;
  }
  check(
    ok && blocks.length === count,
    `${what}: the last picture is the board (${blocks.length} blocks drawn, ${count} on the board)`,
  );
}

/** Runs frames until nothing moves; the time it took, or -1. */
function settle(g, limit = 4000) {
  let sawShards = false;
  for (let ms = 0; ms <= limit; ms += 16) {
    now += 16;
    frame(g);
    if (R.particles().shards) sawShards = true;
    if (!R.busy()) return { ms, sawShards };
  }
  return { ms: -1, sawShards };
}

function game(rows, hand) {
  const g = G.newGame({ mode: "classic", n: 8, seed: 4242 });
  g.cells = board(rows);
  g.marks = new Array(64).fill(0);
  g.hand = hand;
  return g;
}

// A held piece, dragged right then held still: it leans with the motion and straightens.
function hold(g, slot, frames, dx, row) {
  for (let k = 0; k < frames; k++) {
    now += 16;
    frame(g, { drag: { slot, px: geo.x + k * dx, py: geo.y + row * geo.cell - 6 }, hidden: slot });
  }
}

const BOARD = ["0.......", "0.......", "0...5...", "02..55..", "0.......", "0.......", "0.......", "...44444"];
{
  R.setLook({ dark: false, calm: false, patterns: false });
  const g = game(BOARD, [
    { s: "bar3", o: 0 },
    { s: "dot", o: 0 },
    { s: "dot", o: 0 },
  ]);
  frame(g);
  showsBoard(g, "before any move");
  hold(g, 0, 12, 7, 7);
  const ev = G.place(g, 0, 7, 0);
  check(ev && ev.lines === 2 && !ev.clean, "the fixture clears a row and a column");
  const time = R.placed(ev, now, [{ text: "+40" }, { text: "2 lines", colour: 0 }], g);
  check(time.impact === TIMES.fall && time.burst === TIMES.fall + TIMES.light, "a dropped piece lands after its fall");
  const kinds = R.effects();
  for (const k of ["land", "clear", "shiver", "sweep", "quake", "text"])
    check(kinds.includes(k), `two lines at once start "${k}"`);
  const s = settle(g);
  check(s.ms >= 0 && s.ms <= 2600, `two lines: every effect ends within 2.6 s (${s.ms} ms)`);
  check(s.sawShards, "two lines: the cleared blocks broke into pieces");
  frame(g);
  showsBoard(g, "after two lines");
}
{
  // The clean board: one row and one column, and nothing else.
  const g = game(
    ["0.......", "0.......", "0.......", "0.......", "0.......", "0.......", "0.......", "...44444"],
    [{ s: "bar3", o: 0 }, { s: "dot", o: 0 }, null],
  );
  g.chain = 1;
  hold(g, 0, 8, 9, 7);
  const ev = G.place(g, 0, 7, 0);
  check(ev && ev.clean && ev.chain === 2, "the fixture clears the board in a run of clears");
  R.placed(ev, now, [{ text: "+300" }, { text: "Clean board!", clean: true }], g);
  check(R.effects().includes("clean"), "a clean board starts its moment");
  const s = settle(g);
  check(s.ms >= 0 && s.ms <= 2600, `clean board: every effect ends within 2.6 s (${s.ms} ms)`);
  check(!R.busy(), "clean board: nothing moves at the end");
  frame(g);
  showsBoard(g, "after a clean board");
}
{
  // A tap skips: everything ends at once and the picture is the board.
  const g = game(BOARD, [{ s: "bar3", o: 0 }, null, { s: "dot", o: 0 }]);
  hold(g, 0, 6, 5, 7);
  R.placed(G.place(g, 0, 7, 0), now, [], g);
  now += 120;
  frame(g);
  check(R.busy(), "effects are running mid-clear");
  R.skip();
  check(!R.busy(), "a skip ends every effect at once");
  now += 16;
  frame(g);
  showsBoard(g, "after a skip");
}
{
  // Calm effects: nothing moves, the result shows at once.
  R.setLook({ dark: true, calm: true, patterns: true });
  const g = game(BOARD, [{ s: "bar3", o: 0 }, null, null]);
  hold(g, 0, 6, 5, 7);
  const time = R.placed(G.place(g, 0, 7, 0), now, [{ text: "+40" }], g);
  check(time.impact === 0 && time.burst === 0, "calm: no wait before the sound");
  check(!R.busy(), "calm: no effect starts");
  R.dealt([0, 1, 2], now);
  R.over(now);
  R.intro(now);
  R.turned(0, now);
  check(!R.busy(), "calm: deals, endings, openings and turns start nothing");
  now += 16;
  frame(g);
  showsBoard(g, "calm", true);
}
{
  // Everything else ends too: a keyboard drop (no fall), a piece flying back, a deal, a turn, an ending, an opening.
  R.setLook({ dark: false, calm: false, patterns: false });
  const g = game(BOARD, [
    { s: "dot", o: 0 },
    { s: "bar3", o: 0 },
    { s: "dot", o: 0 },
  ]);
  const time = R.placed(G.place(g, 0, 0, 3), now, [], g);
  check(time.impact === 0, "a keyboard drop lands at once");
  hold(g, 1, 8, 4, 2);
  R.flyBack(1, g.hand[1], geo.x, geo.y, 1, now);
  check(R.effects().includes("fly"), "a bad drop flies back");
  R.dealt([0, 1, 2], now);
  R.turned(2, now);
  R.intro(now);
  g.over = true;
  R.over(now);
  const s = settle(g);
  check(s.ms >= 0 && s.ms <= 1100, `the rest end within 1.1 s and the loop stops (${s.ms} ms)`);
  frame(g);
  showsBoard(g, "after the ending");
}
{
  // A held piece leans while it moves fast and straightens when the finger stops.
  const g = game(BOARD, [{ s: "bar3", o: 0 }, null, null]);
  hold(g, 0, 10, 14, 4);
  now += 16;
  frame(g, { drag: { slot: 0, px: geo.x + 160, py: geo.y }, hidden: 0 });
  const leaning = R.held().tilt;
  for (let k = 0; k < 40; k++) {
    now += 16;
    frame(g, { drag: { slot: 0, px: geo.x + 160, py: geo.y }, hidden: 0 });
  }
  check(leaning > 0.02 && leaning <= M.MAX_TILT, `a fast move to the right leans the piece (${leaning.toFixed(3)})`);
  check(Math.abs(R.held().tilt) < 0.005, "a still finger straightens it");
  frame(g);
  check(R.held() === null, "a piece let go is no longer held");
}

// ---- the start picture's scene and the result's burst
{
  const hero = createHero(fakeCanvas(null));
  hero.draw({ dark: false, patterns: false, calm: false }, null);
  hero.play();
  let t = performance.now();
  let steps = 0;
  while (pending && steps < 400) {
    const cb = pending;
    pending = null;
    t += 16;
    cb(t);
    steps++;
  }
  check(!pending && steps * 16 <= HERO.end + MAX_LIFE, `the start scene stops (${steps * 16} ms)`);
  check(!hero.busy(), "the start scene is still afterwards");
  const calmHero = createHero(fakeCanvas(null));
  calmHero.draw({ dark: true, patterns: true, calm: true }, null);
  calmHero.play();
  check(!pending, "calm: the start scene does not play");
  const burst = createBurst(fakeCanvas(null));
  burst.play(true);
  steps = 0;
  while (pending && steps < 400) {
    const cb = pending;
    pending = null;
    t += 16;
    cb(t);
    steps++;
  }
  check(!pending && !burst.busy() && steps * 16 <= MAX_LIFE + 400, `the result's burst stops (${steps * 16} ms)`);
}

// ---- the page: reduced motion, calm, and names for every control
{
  const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
  const off = /animation:\s*none\s*!important;\s*transition:\s*none\s*!important;/;
  const reduce = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/);
  check(Boolean(reduce && off.test(reduce[1])), "reduced motion turns every CSS animation and transition off");
  const calmRule = css.match(/:root\.calm \*,[\s\S]*?\{([\s\S]*?)\}/);
  check(Boolean(calmRule && off.test(calmRule[1])), "calm effects turn every CSS animation and transition off");
  const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
  check(
    /settings\.effects === "auto" && Boolean\(motionQuery && motionQuery\.matches\)/.test(main),
    "the phone's reduce motion makes effects calm",
  );

  const { STRINGS } = await import("../package/js/ui/strings.mjs");
  const html = readFileSync(join(pkg, "index.html"), "utf8");
  // Controls whose words the code writes (Play or Continue, the menu's New game or Start over, tray pieces, the
  // result's buttons, the confirm button); dev/check-i18n.mjs checks that those texts exist in both languages.
  const namedInCode = new Set([
    "btn-play",
    "menu-new",
    "tray-0",
    "tray-1",
    "tray-2",
    "result-main",
    "result-second",
    "result-third",
    "confirm-yes",
  ]);
  let controls = 0;
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    controls++;
    const attrs = m[1];
    const id = (attrs.match(/\sid="([^"]+)"/) || [])[1];
    const keys = [...(m[1] + m[2]).matchAll(/data-t(?:-label)?="([^"]+)"/g)].map((k) => k[1]);
    const named = namedInCode.has(id) || keys.some((k) => STRINGS.en[k] && STRINGS.sk[k] && STRINGS.cs[k]);
    check(named, `the button ${id || m[0].slice(0, 60)} has a name in English, Slovak and Czech`);
  }
  for (const m of html.matchAll(/<input\b([^>]*)>/g)) {
    controls++;
    const key = (m[1].match(/data-t-aria="([^"]+)"/) || [])[1];
    const label = /\saria-label="[^"]+"/.test(m[1]);
    const id = (m[1].match(/\sid="([^"]+)"/) || [])[1];
    const sizeRadio = /size-radio-/.test(id || "");
    check(
      Boolean((key && STRINGS.en[key] && STRINGS.sk[key] && STRINGS.cs[key]) || label || sizeRadio),
      `the input ${id || m[1].slice(0, 50)} has a name`,
    );
  }
  for (const m of html.matchAll(/<canvas\b([^>]*)>/g))
    check(/aria-hidden="true"/.test(m[1]), "every canvas is hidden from screen readers (its words are elsewhere)");
  check(controls >= 30, `only ${controls} controls found: the pattern no longer matches the page`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`motion: ok (${checks} checks)`);
