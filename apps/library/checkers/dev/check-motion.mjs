// Checks the motion without a browser (Node 22):
//  - every move's plan (moves of every kind from many games in every rule set: steps, flying kings, captures of
//    one to many pieces, crownings), full and calm, ends exactly on the position after the move: the moving piece
//    on its last square at rest, every captured piece lying in its tray slot, the crown on, the camera back at rest;
//  - each captured piece is hit while the jumping piece passes over it, and its tray slot is the next free one;
//  - the moving piece never goes below the board, all values stay finite, the sounds fall inside the motion (one
//    capture sound per piece taken, a crown sound only for a crowning);
//  - a move never takes long: the full plan ends within 2.3 s (the part the player waits for within 1.6 s), the
//    calm one within 0.3 s, with no arc and no camera move;
//  - the board on a stand-in page (dev/fake-dom.mjs): a move's motion resolves, the drawing loop stops asking for
//    frames once nothing moves, a tap during the motion finishes it at once, and with less motion asked for the
//    board is flat and calm;
//  - turning the board for the next player: a short beat after the move, then a quick turn, finished by a tap and
//    shown at once with less motion;
//  - taps: a tap counts on the board as it was when the finger went down (and just before, when the board has just
//    moved: a new size or a new drawing), and a tap that misses lands on the nearest square that does something;
//  - the stylesheet: no animation runs for ever, and less motion turns every animation and transition off.
// Run: node dev/check-motion.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as R from "../package/js/game/rules.mjs";
import * as Mo from "../package/js/ui/motion.mjs";
import { rng } from "../package/js/game/ai.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const near = (a, b) => Math.abs(a - b) < 1e-6;

let plans = 0;
let longest = 0;
let longestBusy = 0;
const kinds = { step: 0, capture: 0, multi: 0, crown: 0, flying: 0 };
for (const id of R.RULE_IDS) {
  const rules = R.ruleset(id);
  const max = rules.rows * (rules.n / 2);
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed * 31 + id.length);
    let pos = R.initial(rules);
    const trays = { 1: 0, "-1": 0 };
    for (let ply = 0; ply < 160; ply++) {
      const legal = R.legalMoves(pos, rules);
      if (!legal.length) break;
      const m = legal[Math.floor(r() * legal.length)];
      const flying =
        rules.flying &&
        (pos.b[m.from] === 2 || pos.b[m.from] === -2) &&
        Math.abs((m.path[1] % rules.n) - (m.from % rules.n)) > (m.caps.length ? 2 : 1);
      kinds[m.caps.length ? (m.caps.length > 1 ? "multi" : "capture") : "step"]++;
      if (m.crown) kinds.crown++;
      if (flying) kinds.flying++;
      for (const calm of [false, true]) {
        const o = {
          n: rules.n,
          calm,
          side: pos.side,
          crown: m.crown,
          trayStart: trays[pos.side],
          tray: (s, k) => Mo.traySlot(s, k, rules.n, max),
        };
        const plan = Mo.planMove(m, o);
        plans++;
        const end = plan.end;
        if (!calm) {
          longest = Math.max(longest, end);
          longestBusy = Math.max(longestBusy, plan.busyUntil);
        }
        const mv = Mo.moverAt(plan, end);
        const [tx, tz] = Mo.squareXZ(m.to, rules.n);
        check(
          near(mv.x, tx) && near(mv.z, tz) && mv.y === 0 && mv.sy === 1,
          `${id}: the moving piece ends on its square at rest`,
        );
        plan.flights.forEach((f, i) => {
          const at = Mo.flightAt(plan, i, end);
          const slot = Mo.traySlot(pos.side, trays[pos.side] + i, rules.n, max);
          check(
            at.inTray && near(at.x, slot[0]) && near(at.z, slot[1]) && at.y === 0 && at.opacity === 1,
            `${id}: captured piece ${i + 1} ends in its tray slot`,
          );
          if (!calm) {
            const hop = plan.hops.find((h) => f.t0 >= h.t0 - 1e-6 && f.t0 <= h.t1 + 1e-6);
            check(Boolean(hop), `${id}: a captured piece is hit while the jumper is in the air`);
          }
        });
        check(plan.flights.length === m.caps.length, `${id}: one flight per captured piece`);
        const crown = Mo.crownAt(plan, end);
        check(
          crown.visible === Boolean(m.crown) && crown.y === 0 && !crown.glow,
          `${id}: the crown is on exactly when the man is crowned`,
        );
        check(Mo.beatAt(plan, end).k === 0, `${id}: the camera is back at rest`);
        let ok = true;
        for (let t = 0; t <= end; t += 16) {
          const a = Mo.moverAt(plan, t);
          if (!Number.isFinite(a.x + a.y + a.z + a.sy + a.sxz) || a.y < -1e-9) ok = false;
          if (calm && a.y !== 0) ok = false;
          for (let i = 0; i < plan.flights.length; i++) {
            const f = Mo.flightAt(plan, i, t);
            if (!Number.isFinite(f.x + f.y + f.z + f.rx + f.rz)) ok = false;
          }
          const b = Mo.beatAt(plan, t);
          if (calm && b.k) ok = false;
        }
        check(ok, `${id}: the motion stays finite and above the board (calm: flat)`);
        const sounds = plan.sounds;
        check(
          sounds.every((s) => s.t >= 0 && s.t <= end),
          `${id}: sounds fall inside the motion`,
        );
        if (!calm) {
          check(
            sounds.filter((s) => s.kind === "capture").length === m.caps.length,
            `${id}: one capture sound per piece taken`,
          );
          check(
            sounds.some((s) => s.kind === "crown") === Boolean(m.crown),
            `${id}: a crown sound only for a crowning`,
          );
        }
        if (calm) check(end <= 300, `${id}: the calm motion takes ${end} ms`);
      }
      trays[pos.side] += m.caps.length;
      pos = R.play(pos, m);
    }
  }
}
check(longest <= 2300, `the longest move takes ${Math.round(longest)} ms`);
check(longestBusy <= 1600, `a move keeps the player waiting ${Math.round(longestBusy)} ms`);
for (const [k, n] of Object.entries(kinds)) check(n > 0, `no move of the kind "${k}" was tried`);

// The opening drop ends with every piece on the board.
{
  const rules = R.ruleset("english");
  const sq = R.geometry(8).squares.filter((s) => R.initial(rules).b[s]);
  const s = Mo.planSetup(sq, 8, false);
  check(
    sq.every((x) => Mo.setupY(s, x, s.end) === 0 || Math.abs(Mo.setupY(s, x, s.end)) < 1e-9),
    "the opening drop ends with every piece down",
  );
  check(s.end <= 1200, `the opening drop takes ${s.end} ms`);
  check(Mo.planSetup(sq, 8, true).end === 0, "with less motion the pieces do not drop");
}

// ---- the board on a stand-in page

const dom = await import("./fake-dom.mjs");
const env = dom.install({ devicePixelRatio: 2 });
dom.loadPage(join(here, "..", "package", "index.html"));
const { createBoard } = await import("../package/js/ui/board.mjs");
const wrap = document.getElementById("board-wrap");
wrap.clientWidth = 400;
wrap.clientHeight = 500;
wrap.box = { left: 0, top: 0, width: 400, height: 500 };
const sounds = [];
const taps = [];
let useful = () => true;
const view = createBoard({
  wrap,
  cells: document.getElementById("cells"),
  onTap: (sq) => taps.push(sq),
  canTap: (sq) => useful(sq),
  labelFor: (sq) => String(sq),
  onSound: (k) => sounds.push(k),
  onBuzz: () => {},
});
const rules = R.ruleset("english");
const start = R.initial(rules);
view.show({ n: 8, b: start.b, trays: { 1: [], "-1": [] }, max: 12, flipped: false });
await dom.advance(200);
// A triple capture that crowns.
const TRIPLE = R.boardFromText(
  [".b...b..", "....b...", ".......b", "....b...", "........", "..b...w.", ".w......", "w...w..."].join("\n"),
  8,
);
const tm = R.legalMoves({ b: TRIPLE, side: R.LIGHT }, rules)[0];
check(tm.caps.length === 3 && tm.crown, "the stand-in's capture is a crowning triple");
let done = false;
view.show({ n: 8, b: TRIPLE, trays: { 1: [], "-1": [] }, max: 12, flipped: false });
view
  .move({ before: TRIPLE, move: tm, side: R.LIGHT, trays: { 1: [], "-1": [] }, crown: true })
  .then(() => (done = true));
check(view.busy, "the board is busy while a move plays");
await dom.advance(400);
check(!done, "the motion is still playing after 0.4 s");
await dom.advance(2600);
check(done && !view.busy, "the motion ends by itself");
check(
  sounds.includes("capture") && sounds.includes("crown") && sounds.includes("tray"),
  `the sounds play in step (${sounds.join(",")})`,
);
await dom.advance(1500);
const queued = await countFrames(dom);
check(queued === 0, `the drawing loop stops when nothing moves (${queued} frames asked)`);
// A tap during the motion finishes it at once.
done = false;
view
  .move({ before: TRIPLE, move: tm, side: R.LIGHT, trays: { 1: [], "-1": [] }, crown: true })
  .then(() => (done = true));
await dom.advance(100);
wrap.dispatchEvent(new dom.FakeEvent("pointerdown", { clientX: 10, clientY: 10 }));
await dom.advance(20);
check(done && !view.busy, "a tap finishes the motion at once");
// Turning the board for the player to move: a beat for the landing to be seen, then a quick turn.
view.show({ n: 8, b: start.b, trays: { 1: [], "-1": [] }, max: 12, flipped: false });
await dom.advance(100);
view.face(true, true);
await dom.advance(100);
check(view.angle === 0, `the board holds still for a beat after the move (${view.angle})`);
check(view.busy, "the board counts as busy while it turns");
await dom.advance(500);
check(Math.abs(view.angle - Math.PI) < 1e-9, `the board has turned within 0.6 s (${view.angle})`);
view.face(false, true);
await dom.advance(250);
wrap.dispatchEvent(new dom.FakeEvent("pointerdown", { clientX: 10, clientY: 10 }));
check(view.angle === 0 && !view.busy, "a tap finishes the turn at once");
await dom.advance(500);

// Taps: the square under the finger, on the board as the finger saw it.
const cellRect = (sq) => {
  const el = document.getElementById("cells").children.find((c) => c.dataset.sq === String(sq));
  const s = el.style;
  return {
    x: parseFloat(s.left) + parseFloat(s.width) / 2,
    y: parseFloat(s.top) + parseFloat(s.height) / 2,
    w: parseFloat(s.width),
  };
};
const tapAt = async (x, y, gap = 30) => {
  taps.length = 0;
  wrap.dispatchEvent(new dom.FakeEvent("pointerdown", { clientX: x, clientY: y }));
  await dom.advance(gap);
  wrap.dispatchEvent(new dom.FakeEvent("click", { clientX: x, clientY: y }));
  return taps.slice();
};
const old40 = cellRect(40);
check((await tapAt(old40.x, old40.y)).join() === "40", "a tap on a square's centre names it");
// The finger goes down, the board changes size before it lifts: the tap counts where the finger aimed.
taps.length = 0;
wrap.dispatchEvent(new dom.FakeEvent("pointerdown", { clientX: old40.x, clientY: old40.y }));
wrap.clientWidth = 300;
wrap.box = { left: 0, top: 0, width: 300, height: 500 };
view.layout();
await dom.advance(30);
wrap.dispatchEvent(new dom.FakeEvent("click", { clientX: old40.x, clientY: old40.y }));
check(taps.join() === "40", `a board that changes under the finger keeps the tap where it was aimed (${taps})`);
// Just after a change the finger was still aiming at the board it saw; a while later, at the new one.
wrap.clientWidth = 400;
wrap.box = { left: 0, top: 0, width: 400, height: 500 };
view.layout();

wrap.clientWidth = 300;
wrap.box = { left: 0, top: 0, width: 300, height: 500 };
view.layout();
await dom.advance(80);
check(
  (await tapAt(old40.x, old40.y)).join() === "40",
  "a tap just after the board moved counts on the board as it was",
);
await dom.advance(600);
const now40 = cellRect(40);
check((await tapAt(now40.x, now40.y)).join() === "40", "a later tap counts on the board as it is now");

wrap.clientWidth = 400;
wrap.box = { left: 0, top: 0, width: 400, height: 500 };
view.layout();
await dom.advance(600);
// A tap that misses its square by a little lands on the nearest square that does something.
const c40 = cellRect(40);
useful = (sq) => sq === 40;
check(
  (await tapAt(c40.x + c40.w * 0.62, c40.y)).join() === "40",
  "a tap just beside a square that can be played lands on it",
);
check((await tapAt(c40.x + c40.w * 1.5, c40.y)).join() !== "40", "a tap two squares away does not");
useful = (sq) => sq === 33;
check(
  (await tapAt(c40.x, c40.y)).join() === "40",
  "a tap on the centre of a square keeps that square, even when a neighbour could be played",
);
useful = () => true;

// Less motion: the board is flat, the plan calm and short.
view.setCalm(true);
check(view.kind === "2d", "with less motion the board is flat");
done = false;
view
  .move({ before: TRIPLE, move: tm, side: R.LIGHT, trays: { 1: [], "-1": [] }, crown: true })
  .then(() => (done = true));
await dom.advance(320);
check(done, "the calm motion is over within a third of a second");
view.face(true, true);
check(Math.abs(view.angle - Math.PI) < 1e-9, "with less motion the board turns at once");

async function countFrames(d) {
  // Two quiet frames in a row: if the loop still asked for frames, advancing would keep drawing.
  let asked = 0;
  const raf = globalThis.requestAnimationFrame;
  globalThis.window.requestAnimationFrame = (f) => {
    asked++;
    return raf(f);
  };
  await d.advance(200);
  globalThis.window.requestAnimationFrame = raf;
  return asked;
}

// ---- the stylesheet

const css = readFileSync(join(here, "..", "package", "css", "app.css"), "utf8");
for (const m of css.matchAll(/animation(?:-iteration-count)?\s*:\s*([^;]+);/g))
  check(!/infinite/.test(m[1]), `an animation runs for ever: ${m[1].trim()}`);
const reduce = /@media \(prefers-reduced-motion: reduce\)\s*{([\s\S]*?)\n}/.exec(css);
check(
  reduce && /animation:\s*none !important/.test(reduce[1]) && /transition:\s*none !important/.test(reduce[1]),
  "less motion turns animations and transitions off",
);

if (problems.length) {
  console.error(Array.from(new Set(problems)).slice(0, 40).join("\n"));
  process.exit(1);
}
console.log(
  `motion: ok (${checks} checks, ${plans} plans; longest move ${Math.round(longest)} ms, waiting at most ${Math.round(longestBusy)} ms)`,
);
process.exit(0);
