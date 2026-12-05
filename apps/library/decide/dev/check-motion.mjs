// Checks the motion without a browser (Node 22): that the dice, the coin and the wheel only show results drawn
// before they move, and that nothing keeps drawing once it stands still.
//  - dice solids: every die has its number of faces, each value once, opposite faces adding up to sides + 1, flat
//    kites on the ten-sided die, a rounded picture whose every triangle faces outwards, and for every pair of values
//    a turn of the solid onto itself that takes one value's place to the other's;
//  - throws: for every die and every count from one to six, throws (some with dice kept) end within the time
//    budget, with every die lying flat on a face, on the floor, inside the tray and apart from the others; kept dice
//    never move; the setting down at the end stays small; and for every die and every value, the die's picture
//    turned by its symmetry shows exactly that value on top;
//  - the coin: every flip, from either side to either side, ends flat on the side drawn, within its time budget,
//    never sinks into the dish and never jumps between two moments a millisecond apart; a calm flip does not move;
//  - the wheel: its rock-back ends exactly on the planned point, never leaves the slice drawn and stays within the
//    plan's time; the pointer flap stays within its swing and comes to rest when the wheel stands;
//  - the draw loop asks for no frame once its picture stands still;
//  - on the stand-in page (dev/fake-dom.mjs): with less motion asked for, numbers and names show at once and the
//    wheel fades to its result instead of turning; and after a spin the wheel's loop stops asking for frames.
// Run: node dev/check-motion.mjs
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dieShape, meshData, symmetry, topOf } from "../package/js/tools/dice-geometry.mjs";
import { THROW_BUDGET_MS, planThrow, restLayout, traySize, upness } from "../package/js/tools/dice-physics.mjs";
import { COIN, FLIP_BUDGET_MS, planFlip } from "../package/js/tools/coin-motion.mjs";
import { POINTER, stepPointer, wheelMotion } from "../package/js/tools/wheel-motion.mjs";
import { planSpin, pointerAt, sliceAt, slicesOf } from "../package/js/tools/wheel.mjs";
import { add, cross, dot, len, qAngle, qConj, qMul, qRotate, sub } from "../package/js/tools/vec.mjs";
import { createLoop } from "../package/js/ui/loop.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const scenario = process.argv[2];
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond && problems.length < 60) problems.push(what);
};
const SIDES = [4, 6, 8, 10, 12, 20];
const TAU = Math.PI * 2;

if (scenario === "calm" || scenario === "loop") {
  await pageScenario(scenario);
  process.exit(problems.length ? 1 : 0);
}

// ---- dice solids
for (const s of SIDES) {
  const sh = dieShape(s);
  check(sh.faces.length === s, `d${s} has ${sh.faces.length} faces`);
  check(sh.readDirs.length === s && sh.readDirs.every(Boolean), `d${s} lacks a value's direction`);
  if (sh.mode === "face") {
    const values = sh.faces.map((f) => f.value).sort((a, b) => a - b);
    check(values.join() === Array.from({ length: s }, (_, i) => i + 1).join(), `d${s} values ${values}`);
    for (const f of sh.faces) {
      const opp = sh.faces.find((g) => dot(g.normal, f.normal) < -0.999999);
      check(opp && opp.value + f.value === s + 1, `d${s}: ${f.value} is not opposite ${s + 1 - f.value}`);
    }
  }
  if (s === 10)
    check(
      sh.faces.every((f) => f.verts.length === 4),
      "the ten-sided die's faces are not flat kites",
    );
  const md = meshData(sh);
  const p = md.positions;
  const n = md.normals;
  let inward = 0;
  for (let i = 0; i < p.length; i += 9) {
    const a = [p[i], p[i + 1], p[i + 2]];
    const b = [p[i + 3], p[i + 4], p[i + 5]];
    const c = [p[i + 6], p[i + 7], p[i + 8]];
    const g = cross(sub(b, a), sub(c, a));
    const vn = [n[i] + n[i + 3] + n[i + 6], n[i + 1] + n[i + 4] + n[i + 7], n[i + 2] + n[i + 5] + n[i + 8]];
    if (len(g) > 1e-9 && dot(g, vn) < 0) inward++;
    if (dot(add(add(a, b), c), vn) < 0) inward++;
  }
  check(inward === 0, `d${s}: ${inward} triangles of the picture face inwards`);
  check(
    md.uvs.every((u) => u >= 0 && u <= 1),
    `d${s}: a texture place outside the sheet`,
  );
  for (let v = 1; v <= s; v++) {
    for (let t = 1; t <= s; t++) {
      const q = symmetry(sh, v, t);
      const moved = qRotate(q, sh.readDirs[v - 1]);
      check(len(sub(moved, sh.readDirs[t - 1])) < 1e-7, `d${s}: the symmetry from ${v} to ${t} misses`);
      const onto = sh.vertices.every((x) => sh.vertices.some((y) => len(sub(qRotate(q, x), y)) < 1e-6));
      check(onto, `d${s}: the turn from ${v} to ${t} does not take the die onto itself`);
    }
  }
}

// ---- throws
let throws = 0;
let worstSnap = 0;
let slowest = 0;
let worstPlan = 0;
for (const s of SIDES) {
  const sh = dieShape(s);
  for (let count = 1; count <= 6; count++) {
    const tray = traySize(count);
    let poses = restLayout(s, count, tray);
    for (let round = 0; round < 8; round++) {
      // Every other round keeps the first die where the last throw left it.
      const held = poses.map((p, k) => round % 2 === 1 && k === 0 && count > 1);
      const t0 = performance.now();
      const plan = planThrow({ sides: s, held, poses, tray, seed: 77 + s * 1000 + count * 100 + round });
      worstPlan = Math.max(worstPlan, performance.now() - t0);
      throws++;
      const what = `d${s}×${count} throw ${round}`;
      check(plan.duration <= THROW_BUDGET_MS + 1, `${what} takes ${Math.round(plan.duration)} ms`);
      check(plan.problems < 5, `${what} ends with a die left on another`);
      slowest = Math.max(slowest, plan.duration);
      worstSnap = Math.max(worstSnap, plan.snapAngle);
      check(plan.snapAngle < (35 * Math.PI) / 180, `${what}: setting down turns a die by ${plan.snapAngle}`);
      const values = held.map((h, k) => 1 + ((k * 7 + round * 3) % s));
      plan.final.forEach((f, k) => {
        if (held[k]) {
          const same = plan.frames.every(
            (fr) => Math.abs(fr[k * 7] - poses[k].pos[0]) < 1e-5 && Math.abs(fr[k * 7 + 2] - poses[k].pos[2]) < 1e-5,
          );
          check(same, `${what}: a kept die moved`);
          return;
        }
        const top = topOf(sh, f.q);
        check(top.up > 1 - 1e-9, `${what}: die ${k} does not lie flat (${top.up})`);
        check(Math.abs(f.x[1] - sh.restHeight[top.index]) < 1e-9, `${what}: die ${k} is not on the floor`);
        check(
          Math.abs(f.x[0]) + f.ext <= tray.w / 2 + 1e-6 && Math.abs(f.x[2]) + f.ext <= tray.d / 2 + 1e-6,
          `${what}: die ${k} lies outside the tray`,
        );
        for (let j = 0; j < k; j++) {
          const o = plan.final[j];
          check(Math.hypot(f.x[0] - o.x[0], f.x[2] - o.x[2]) > sh.rIn * 1.6, `${what}: dice ${j} and ${k} overlap`);
        }
        // Each value, put on the face that ended on top, shows exactly on top.
        for (let v = 1; v <= s; v++) {
          const shown = qMul(f.q, symmetry(sh, v, plan.tops[k]));
          check(upness(sh, shown, v) > 1 - 1e-9, `${what}: die ${k} would not show ${v}`);
        }
        const last = plan.frames[plan.frames.length - 1];
        const q = [last[k * 7 + 3], last[k * 7 + 4], last[k * 7 + 5], last[k * 7 + 6]];
        check(qAngle(qMul(q, qConj(f.q))) < 1e-3, `${what}: the last picture is not where the die rests`);
      });
      check(
        plan.settle.every((t) => t >= 0 && t <= plan.duration + 1),
        `${what}: a die settles outside the throw (${plan.settle})`,
      );
      poses = plan.final.map((f, k) => ({ pos: f.x, quat: qMul(f.q, symmetry(sh, values[k], plan.tops[k])) }));
    }
  }
}

// ---- the coin
for (const from of ["heads", "tails"]) {
  for (const side of ["heads", "tails"]) {
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planFlip({ side, from, seed });
      const what = `a flip from ${from} to ${side} (seed ${seed})`;
      check(plan.duration <= FLIP_BUDGET_MS, `${what} takes ${plan.duration} ms`);
      const end = plan.at(plan.duration);
      const up = qRotate(end.quat, [0, 1, 0])[1];
      check(side === "heads" ? up > 1 - 1e-9 : up < -1 + 1e-9, `${what} ends with ${up} up`);
      check(Math.abs(end.pos[1] - COIN.thickness / 2) < 1e-9, `${what} does not end lying on the dish`);
      let prev = plan.at(0);
      for (let ms = 1; ms <= plan.duration; ms++) {
        const p = plan.at(ms);
        const n = qRotate(p.quat, [0, 1, 0]);
        const tilt = Math.acos(Math.min(1, Math.abs(n[1])));
        const floor = COIN.radius * Math.sin(tilt) + (COIN.thickness / 2) * Math.cos(tilt);
        if (p.pos[1] < floor - 1e-6) {
          check(false, `${what} sinks into the dish at ${ms} ms`);
          break;
        }
        if (len(sub(p.pos, prev.pos)) > 0.08 || qAngle(qMul(p.quat, qConj(prev.quat))) > 0.15) {
          check(false, `${what} jumps at ${ms} ms`);
          break;
        }
        prev = p;
      }
      check(
        plan.impacts.every((h) => h.t >= 0 && h.t <= plan.duration),
        `${what}: a sound outside the flip`,
      );
    }
  }
  const calm = planFlip({ side: from, from: "heads", calm: true });
  check(calm.duration === 0 && calm.calm, "a calm flip moves");
  check(
    qRotate(calm.at(0).quat, [0, 1, 0])[1] * (from === "heads" ? 1 : -1) > 0.999,
    "a calm flip shows the wrong side",
  );
}

// ---- the wheel
let spins = 0;
for (const n of [1, 2, 3, 7, 12, 40, 200]) {
  const options = Array.from({ length: n }, (_, i) => ({ label: `o${i}`, weight: 1 + (i % 4), out: false }));
  const slices = slicesOf(options);
  for (let k = 0; k < Math.min(n, 12); k++) {
    for (const dir of [1, -1]) {
      for (const speed of [0, 9, 30]) {
        const from = (k * 1.37 + n) % TAU;
        const f = 0.12 + 0.76 * ((k * 0.618 + speed) % 1);
        const plan = planSpin({ from, slice: slices[k], f, base: 3 + (k % 3) * 2, speed, dir });
        const m = wheelMotion(plan, slices);
        spins++;
        const what = `a spin of ${n} options to ${k}, dir ${dir}, speed ${speed}`;
        check(m.duration === plan.duration, `${what} takes longer than its plan`);
        check(m.at(m.duration) === plan.to && m.at(m.duration + 400) === plan.to, `${what} does not end on its point`);
        check(Math.abs(m.at(0) - from) < 1e-9, `${what} does not start where the wheel stood`);
        // Once the wheel reaches its planned point it may run on a hair and rock back, never out of the slice.
        let last = from;
        let reached = false;
        for (let i = 1; i <= 800; i++) {
          const t = (m.duration * i) / 800;
          const r = m.at(t);
          if (!reached && (r - plan.to) * dir >= -1e-12) reached = true;
          if (reached) {
            if (sliceAt(slices, r) !== k) {
              check(false, `${what} leaves its slice at ${Math.round(t)} ms (${pointerAt(r)})`);
              break;
            }
            if (Math.abs(r - plan.to) > 0.05 + 1e-9) check(false, `${what} runs on too far at ${t}`);
          } else if ((r - last) * dir < -1e-9) check(false, `${what} turns back before its point at ${t}`);
          last = r;
        }
        check(reached, `${what} never reaches its point`);
      }
    }
  }
}
// The pointer flap: pushed by pegs, never past its swing, and at rest once the wheel stands still.
{
  const slices = slicesOf(Array.from({ length: 12 }, (_, i) => ({ label: `${i}`, weight: 1, out: false })));
  const pegs = slices.map((s) => s.start);
  const g = { peg: 0.944, reach: 0.156, contact: 0.05, release: 0.0185 };
  let p = { a: 0, v: 0 };
  let rot = 0;
  let pushed = 0;
  for (let i = 0; i < 2400; i++) {
    rot += 6 / 240;
    p = stepPointer(p, rot, 1, pegs, g, 1 / 240);
    if (p.pushed) pushed++;
    check(Math.abs(p.a) <= POINTER.max + 1e-9, `the pointer swings past its stop (${p.a})`);
  }
  check(pushed > 0, "the pegs never push the pointer");
  for (let i = 0; i < 480; i++) p = stepPointer(p, rot, 1, pegs, g, 1 / 240);
  const k = sliceAt(slices, rot);
  check(Math.abs(p.a) < 0.02 || k < 0, `the pointer does not come to rest (${p.a})`);
}

// ---- the draw loop stops when nothing moves
{
  const queue = [];
  let frames = 0;
  let moving = 30;
  const loop = createLoop(
    () => {
      frames++;
      return --moving > 0;
    },
    (fn) => queue.push(fn),
  );
  loop.wake();
  loop.wake();
  for (let i = 0; i < 100 && queue.length; i++) queue.shift()(i * 16);
  check(frames === 30, `the loop drew ${frames} frames for 30 of motion`);
  check(!loop.running && queue.length === 0, "the loop still asks for frames after the motion ended");
}

for (const s of ["calm", "loop"]) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), s], { encoding: "utf8" });
  if (r.status !== 0) problems.push(`page scenario ${s} failed:\n${(r.stdout + r.stderr).trim()}`);
  else checks++;
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  `motion: ok (${throws} throws, slowest ${Math.round(slowest)} ms, largest setting down ${Math.round(
    (worstSnap * 180) / Math.PI,
  )}°, longest plan ${Math.round(worstPlan)} ms here; ${spins} spins; ${checks} checks)`,
);

// ---- the page on the stand-in browser
async function pageScenario(name) {
  process.on("uncaughtException", (e) => {
    console.error(`exception: ${e && e.stack}`);
    process.exit(1);
  });
  const { loadPage, install, advance, doc } = await import("./fake-dom.mjs");
  loadPage(join(here, "..", "package", "index.html"));
  const $ = (id) => doc.getElementById(id);
  const calm = name === "calm";
  const media = (q) => ({
    matches: calm && /reduced-motion/.test(String(q)),
    addEventListener() {},
    removeEventListener() {},
  });
  const env = install({ matchMedia: media });
  let asked = 0;
  const raf = env.win.requestAnimationFrame;
  env.win.requestAnimationFrame = (fn) => {
    asked++;
    return raf(fn);
  };
  globalThis.requestAnimationFrame = env.win.requestAnimationFrame;
  for (const id of ["wheel-stage", "wheel"]) $(id).box = { left: 0, top: 80, width: 360, height: 360 };
  await import("../package/js/main.mjs");
  await advance(300);
  const saved = (k) => JSON.parse(env.storage.get(`decide/${k}`) || "null");
  if (calm) {
    $("btn-spin").click();
    await advance(400);
    check(($("wheel-result-text").textContent || "") !== "Spinning…", "a calm spin still turns after 0.4 s");
    $("tab-number").click();
    await advance(50);
    $("btn-draw-number").click();
    await advance(20);
    const last = (saved("tools") || {}).number;
    check(last && last.last.length === 1, "a calm draw is not shown at once");
    check(!$("number-result").classList.contains("rolling"), "a calm draw rolls its digits");
    $("tab-names").click();
    await advance(50);
    $("btn-names-go").click();
    await advance(20);
    check(!$("names-result").classList.contains("dealing"), "calm names are dealt like cards");
  } else {
    $("btn-spin").click();
    await advance(9000);
    check(
      /\S/.test($("wheel-result-text").textContent) && $("wheel-result-text").textContent !== "Spinning…",
      "no result",
    );
    await advance(2500); // the winner's glow and confetti end
    const before = asked;
    await advance(2000);
    check(asked === before, `the wheel still asks for frames when it stands still (${asked - before} in 2 s)`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`${name}: ok`);
}
