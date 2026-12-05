// Checks the motion without a browser (Node 22), on the stand-in of dev/fake-dom.mjs:
//  - the curves: a dropped stone starts high, falls, bounces a little and rests; a stone taken back rises and fades
//    out; the win lights its stones in turn, draws the line after them and is over before the result card comes,
//    within the time the page's checks allow; a loss or a draw settles before it too; the shake and the sparks end;
//  - the surfaces: the same pixels for the same arguments, with grain (not one flat colour), in every look;
//  - the board: a stone put on is named on its point at once, while it still falls; every effect (a drop, a stone
//    taken back, the computer's glance, the win, a glide of the zoom) ends and the drawing stops; less motion draws
//    each of them in one frame; a touch on the board finishes the ending at once and says so;
//  - the start screen's picture stops after its game, and draws once for less motion;
//  - the page (scenarios in their own processes): the result card comes after the win has played, at once after a
//    touch on the board, and quickly for less motion; the win is counted the moment the stone is placed; the
//    computer's stone comes no later than before (its least thinking time).
// Run: node dev/check-motion.mjs
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const scenario = process.argv[2];
const problems = [];
const check = (cond, what) => {
  if (!cond) problems.push(what);
};
process.on("uncaughtException", (e) => {
  console.error(`exception: ${e && e.stack}`);
  process.exit(1);
});

const { install, advance, loadPage, doc, FakeEvent } = await import("./fake-dom.mjs");

if (!scenario) {
  const A = await import("../package/js/ui/art.mjs");

  // ---- the curves
  check(A.dropHeight(0) === 1, "a dropped stone does not start high");
  let falling = true;
  for (let ms = 10; ms <= A.DROP_FALL; ms += 10) if (A.dropHeight(ms) > A.dropHeight(ms - 10)) falling = false;
  check(falling, "a dropped stone rises while it falls");
  let bounce = 0;
  for (let ms = A.DROP_FALL; ms < A.DROP_MS; ms += 5) bounce = Math.max(bounce, A.dropHeight(ms));
  check(bounce > 0.02 && bounce < 0.2, `the bounce is ${bounce.toFixed(3)} high`);
  check(A.dropHeight(A.DROP_MS) === 0 && A.dropHeight(5000) === 0, "a dropped stone does not come to rest");
  check(A.liftOf(0).alpha === 1 && A.liftOf(A.LIFT_MS).alpha === 0, "a stone taken back does not fade out");
  for (let count = 5; count <= 9; count++) {
    const T = A.winTimeline(count);
    let inTurn = true;
    for (let k = 1; k < count; k++) if (!(T.lit(k) > T.lit(k - 1))) inTurn = false;
    check(inTurn, `the ${count} stones of a win do not light up in turn`);
    check(
      T.lit(count - 1) < T.lineStart && T.lineStart < T.lineEnd,
      `the line of ${count} is not drawn after its stones`,
    );
    check(T.lineEnd < A.RESULT_MS, `the line of ${count} is still being drawn when the result comes`);
    check(T.shake < A.RESULT_MS && T.sparks < A.RESULT_MS, `the win of ${count} shakes or sparks after the result`);
  }
  check(A.RESULT_MS <= 1200, `the result comes ${A.RESULT_MS} ms after the stone: the page's checks allow 1300`);
  check(A.QUIET_RESULT_MS <= 300, "less motion waits long for the result");
  check(A.QUIET.lineEnd < A.RESULT_MS && A.QUIET.end <= A.RESULT_MS, "a loss is still settling when its result comes");
  const [sx, sy] = A.shakeAt(400, 6);
  check(sx === 0 && sy === 0 && A.shakeAt(-1, 6)[0] === 0, "the shake does not end");
  const sparks = A.makeSparks([[1, 1]], 1, 10, () => 0.5);
  check(sparks.length === 10 && sparks.every((sp) => A.sparkAt(sp, sp.life + 1) === null), "the sparks do not go out");
  check(A.hopHeight(A.HOP_MS) === 0 && A.hopHeight(A.HOP_MS / 2) > 0.2, "the stones of a win do not hop and land");

  // ---- the computer's glance: light added to slate and night paper; on light wood and paper, light added would all
  // but vanish, so it is painted on there, with a ring that stands out 3:1 from the board's lightest and darkest wood.
  const lum = (hex) => {
    const ch = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
    const [r, g, b] = ch.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
  for (const style of ["stones", "paper"]) {
    for (const dark of [false, true]) {
      const L = A.lookOf(style, dark);
      const where = `${style}, ${dark ? "dark" : "light"}`;
      check(Array.isArray(L.tellRgb) && L.tellRgb.length === 3, `${where}: the glance has no colour`);
      if (dark) {
        check(L.tellBlend === "lighter", `${where}: the glance is not light added to the board`);
        continue;
      }
      check(L.tellBlend === "source-over", `${where}: the glance is light added to a light board, which hides it`);
      for (const plain of [L.plainA, L.plainB]) {
        const r = L.tellRing ? ratio(L.tellRing, plain) : 0;
        check(r >= 3, `${where}: the glance's ring is ${r.toFixed(2)}:1 on ${plain}`);
      }
    }
  }

  // ---- the surfaces
  for (const kind of Object.keys(A.SURFACE_SIZE)) {
    const a = A.surfacePixels(kind, 48, 48);
    const b = A.surfacePixels(kind, 48, 48);
    let same = a.length === b.length;
    for (let k = 0; same && k < a.length; k++) if (a[k] !== b[k]) same = false;
    let lo = 255;
    let hi = 0;
    for (let k = 0; k < a.length; k += 4) {
      lo = Math.min(lo, a[k]);
      hi = Math.max(hi, a[k]);
    }
    check(same, `the ${kind} surface differs between two runs`);
    check(hi - lo >= 6, `the ${kind} surface is one flat colour (${lo} to ${hi})`);
  }

  // ---- the board on the stand-in
  install();
  const { createBoard } = await import("../package/js/ui/board.mjs");
  const wrap = doc.createElement("div");
  wrap.box = { left: 0, top: 0, width: 390, height: 480 };
  const canvas = doc.createElement("canvas");
  canvas.box = wrap.box;
  const grid = doc.createElement("div");
  let skipped = 0;
  const board = createBoard({
    wrap,
    canvas,
    grid,
    onTap: () => {},
    labelFor: (i, info) => `${i}:${info.stone}`,
    onSkip: () => skipped++,
  });
  const stones = new Uint8Array(225);
  const settle = async (ms) => {
    await advance(ms);
    return !board.animating();
  };
  board.setSize(15);
  board.setLook({ style: "stones", dark: false, coords: true, numbers: false, calm: false });
  check(await settle(100), "the board keeps drawing with nothing moving");

  stones[112] = 1;
  board.setState({ stones: stones.slice(), last: 112 });
  board.placed(112);
  check(grid.children[112].getAttribute("aria-label") === "112:1", "a falling stone is not on its point yet");
  await advance(50);
  check(board.animating(), "a dropped stone does not move");
  check(await settle(A.DROP_MS + A.RIPPLE_MS + 200), "the drawing goes on after a stone has landed");

  stones[113] = 2;
  stones[114] = 1;
  board.setState({ stones: stones.slice() }, "animate");
  stones[113] = 0;
  stones[114] = 0;
  board.setState({ stones: stones.slice() }, "animate");
  await advance(30);
  check(board.animating(), "stones taken back do not rise");
  check(await settle(1200), "the drawing goes on after stones were taken back");

  board.tell(130, 200, 2);
  await advance(30);
  check(board.animating(), "the computer's glance does not move");
  check(await settle(800), "the drawing goes on after the computer's glance");

  for (const k of [96, 97, 98, 99, 100]) stones[k] = 1;
  board.setState({ stones: stones.slice(), last: 100, line: [96, 97, 98, 99, 100], ending: "win" });
  board.placed(100);
  board.celebrate("win");
  await advance(200);
  check(board.animating(), "the win does not play");
  wrap.dispatchEvent(new FakeEvent("pointerdown", { pointerId: 1, clientX: 5, clientY: 5, button: 0 }));
  wrap.dispatchEvent(new FakeEvent("pointerup", { pointerId: 1, clientX: 5, clientY: 5, button: 0 }));
  check(skipped === 1, "a touch on the board during the win does not finish it");
  check(await settle(40), "the win goes on after a touch on the board");
  board.celebrate("win");
  check(await settle(A.winTimeline(5).end + 200), "the win does not end by itself");
  board.celebrate("lose");
  check(await settle(A.QUIET.end + 100), "a loss does not settle");

  board.zoomIn();
  check(board.zoomed(), "the zoom does not know where it is going");
  await advance(50);
  check(board.animating(), "the zoom does not glide");
  check(await settle(400), "the zoom glides on");
  board.zoomFit();
  check(await settle(400), "the zoom back glides on");

  // Less motion: each change is drawn in one frame, and nothing goes on.
  board.setLook({ calm: true });
  stones[150] = 2;
  board.setState({ stones: stones.slice(), last: 150 });
  board.placed(150);
  board.tell(151, 200, 2);
  board.celebrate("win");
  board.zoomIn();
  check(await settle(40), "less motion still moves the board");

  // The start screen's picture.
  const { createHero } = await import("../package/js/ui/hero.mjs");
  const hc = doc.createElement("canvas");
  hc.box = { left: 0, top: 0, width: 360, height: 198 };
  const hero = createHero(hc);
  hero.setLook({ style: "stones", dark: false, calm: false });
  hero.play("intro");
  await advance(500);
  check(hero.animating(), "the picture's game does not play");
  await advance(6000);
  check(!hero.animating(), "the picture keeps drawing after its game");
  hero.setLook({ calm: true });
  hero.play("glint");
  await advance(40);
  check(!hero.animating(), "the picture moves for less motion");

  console.log("curves, surfaces, board and picture: checked");
  for (const s of ["ending", "skip", "calm", "reply"]) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), s], { encoding: "utf8" });
    if (r.status !== 0) problems.push(`scenario ${s} failed:\n${(r.stdout + r.stderr).trim()}`);
    else console.log(`scenario ${s}: ok`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("motion: ok");
  process.exit(0);
}

// ---- the page, one scenario per process
const M = await import("../package/js/game/match.mjs");
const R = await import("../package/js/game/rules.mjs");
loadPage(join(pkg, "index.html"));
const calm = scenario === "calm";
const env = install({
  matchMedia: (q) => ({ matches: calm && /reduce/.test(q), addEventListener() {}, removeEventListener() {} }),
});
const $ = (id) => doc.getElementById(id);
$("board-wrap").box = { left: 0, top: 170, width: 390, height: 480 };
const at = (x, y) => y * 15 + x;
const put = (name, value) => env.storage.set(`five-in-a-row/${name}`, JSON.stringify(Object.assign({ at: 5 }, value)));
const saved = (name) => JSON.parse(env.storage.get(`five-in-a-row/${name}`) || "null");
const g = M.createGame({ mode: "ai", level: 0, n: 15, human: R.BLACK, started: 1000 });
const setup =
  scenario === "reply" ? [] : [at(3, 7), at(3, 9), at(4, 7), at(5, 10), at(5, 7), at(9, 3), at(6, 7), at(12, 12)];
for (const i of setup) M.play(g, i);
put("game", { g: M.snapshot(g) });
put("settings", { confirm: false, seen: true, zoomTold: true });
env.win.history.replaceState({ d: 0 }, "", "#/");
env.win.history.pushState({ d: 1 }, "", "#/play");
await import("../package/js/main.mjs");
await advance(300);

if (scenario === "reply") {
  $("cells").children[at(7, 7)].click();
  await advance(300);
  check(saved("game").g.moves.length === 1, "the computer answered before its least thinking time");
  await advance(180);
  check(saved("game").g.moves.length === 2, "the computer's stone comes later than its least thinking time");
} else {
  $("cells").children[at(7, 7)].click();
  check(saved("stats").levels[0].won === 1, "the win is not counted the moment the stone is placed");
  check($("status").textContent === "You win!", "the status does not say the win at once");
  if (scenario === "ending") {
    await advance(900);
    check(!$("dlg-result").open, "the result card covers the win while it plays");
    await advance(300);
    check($("dlg-result").open, "no result card after the win has played");
  }
  if (scenario === "skip") {
    await advance(300);
    check(!$("dlg-result").open, "the result card came early");
    $("board-wrap").dispatchEvent(new FakeEvent("pointerdown", { pointerId: 1, clientX: 40, clientY: 40, button: 0 }));
    $("board-wrap").dispatchEvent(new FakeEvent("pointerup", { pointerId: 1, clientX: 40, clientY: 40, button: 0 }));
    await advance(20);
    check($("dlg-result").open, "a touch on the board does not bring the result at once");
  }
  if (scenario === "calm") {
    await advance(300);
    check($("dlg-result").open, "less motion keeps the result waiting");
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
process.exit(0);
