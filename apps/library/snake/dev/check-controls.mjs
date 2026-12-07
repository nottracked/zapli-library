// Checks the touch controls without a browser (Node 22): scripted finger paths, one pointer move a frame as a phone's
// browser delivers them (at 60 and at 120 frames a second), read by the swipe reader (js/ui/swipe.mjs) and turned in
// running games (Classic and the arena) through the game clock, as the page does; then the turns the game took:
//  - one turn per swipe: a slow drift, a thumb's arc, a curl as the finger lifts and a wobble never turn twice;
//  - a clear bend turns again: an L (sharp, rounded or leaning on) turns twice, a staircase zigzag four times;
//  - a diagonal turns nothing until its direction is clear; a slanted swipe up to 30° turns; a short flick turns, a
//    small slip does not;
//  - early turns: the same swipe at every moment of a step; those that turn in the first third of a step turn from
//    the cell the head is leaving, at once, and the rest wait for the next step as before.
// Run: node dev/check-controls.mjs (--verbose prints what each path did)

import * as E from "../package/js/game/engine.mjs";
import * as C from "../package/js/game/clock.mjs";
import { classicCfg, arenaCfg } from "../package/js/game/modes.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const verbose = process.argv.includes("--verbose");

let S = null;
try {
  S = await import("../package/js/ui/swipe.mjs");
} catch (e) {
  check(false, `no swipe reader (js/ui/swipe.mjs: ${e.message})`);
}

// ---- finger paths: points relative to where the finger lands, screen y downwards
const deg = Math.PI / 180;
function dense(points) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}
/** The path as the browser reports it: one point a frame, at an even speed along the path. */
function frames(pts, ms, hz) {
  const d = [0];
  for (let i = 1; i < pts.length; i++)
    d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = d[d.length - 1];
  const n = Math.max(1, Math.round((ms * hz) / 1000));
  const out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = (total * k) / n;
    while (j < pts.length - 2 && d[j + 1] < s) j++;
    const t = (s - d[j]) / (d[j + 1] - d[j] || 1);
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t]);
  }
  return out;
}
const arc = (cx, cy, r, a0, a1) =>
  Array.from({ length: 25 }, (_, k) => [
    cx + r * Math.cos(a0 + ((a1 - a0) * k) / 24),
    cy + r * Math.sin(a0 + ((a1 - a0) * k) / 24),
  ]);
function bending(len, angleAt) {
  const pts = [[0, 0]];
  let x = 0;
  let y = 0;
  for (let s = 1; s <= len; s++) {
    x += Math.cos(angleAt(s / len));
    y += Math.sin(angleAt(s / len));
    pts.push([x, y]);
  }
  return pts;
}
const flick = (a, len) =>
  dense([
    [0, 0],
    [len * Math.cos(a * deg), -len * Math.sin(a * deg)],
  ]);

// [what the finger does, its points, its time in ms, the turns the player means (the snake goes up)]
const PATHS = [
  [
    "long swipe right, 30 px drift down",
    dense([
      [0, 0],
      [180, 30],
    ]),
    220,
    "R",
  ],
  ["long swipe right, thumb arc curling up to 60°", bending(200, (t) => -60 * deg * t * t), 240, "R"],
  [
    "swipe right, 25 px hook down at the end",
    dense([
      [0, 0],
      [150, 0],
      [158, 25],
    ]),
    220,
    "R",
  ],
  [
    "swipe right, thumb lifts with a 30 px curl down",
    dense([
      [0, 0],
      [140, 0],
      [152, 8],
      [156, 30],
    ]),
    200,
    "R",
  ],
  [
    "fast flick right 120 px, curl up 20 px",
    dense([
      [0, 0],
      [110, -4],
      [120, -20],
    ]),
    90,
    "R",
  ],
  [
    "slow swipe right 150 px, 35 px drift up",
    dense([
      [0, 0],
      [150, -35],
    ]),
    500,
    "R",
  ],
  [
    "swipe right, wobbling ±10 px",
    dense(Array.from({ length: 201 }, (_, x) => [x, 10 * Math.sin((2 * Math.PI * x) / 60)])),
    260,
    "R",
  ],
  [
    "L: right 80, then up 80",
    dense([
      [0, 0],
      [80, 0],
      [80, -80],
    ]),
    240,
    "RU",
  ],
  [
    "rounded L: right, a 30 px bend, up",
    dense([[0, 0], [50, 0], ...arc(50, -30, 30, Math.PI / 2, 0), [80, -80]]),
    260,
    "RU",
  ],
  [
    "L leaning on: right 80, then up at 70°",
    dense([
      [0, 0],
      [80, 0],
      [80 + 80 * Math.cos(70 * deg), -80 * Math.sin(70 * deg)],
    ]),
    240,
    "RU",
  ],
  [
    "zigzag staircase: R, U, R, U (45 px legs)",
    dense([
      [0, 0],
      [45, 0],
      [45, -45],
      [90, -45],
      [90, -90],
    ]),
    280,
    "RURU",
  ],
  ["diagonal flick at 45°", flick(45, 100), 120, ""],
  ["diagonal flick at 40°", flick(40, 100), 120, ""],
  ["slanted flick at 30°", flick(30, 100), 120, "R"],
  ["slanted flick at 20°", flick(20, 100), 120, "R"],
  ["short flick right, 24 px", flick(0, 24), 60, "R"],
  ["slip of 16 px", flick(0, 16), 80, ""],
];
const LETTER = "URDL";
const BOARDS = [
  ["Classic", () => classicCfg({ size: "medium", edges: "walls", speed: "steady", extras: true }, 5)],
  ["Arena", () => arenaCfg(5)],
];

/**
 * Plays a path in a running game: the game runs half a second, then the finger lands `delay` frames later and moves
 * one point a frame, each pointer move read before the frame's step, as on the page.
 */
function play(mk, points, hz, delay = 0) {
  const g = E.createGame(mk());
  const c = C.createClock();
  const ms = 1000 / hz;
  for (let i = 0; i < Math.round(hz / 2) + delay; i++) C.advance(c, g, ms, () => {});
  const sw = S.createSwipe();
  const read = [];
  const took = [];
  let firstAt = -1;
  points.forEach(([x, y], i) => {
    const d = i === 0 ? (sw.down(x, y), -1) : sw.move(x, y);
    if (d >= 0) {
      read.push(LETTER[d]);
      const f = c.acc / E.stepMs(g);
      const r = C.turn(c, g, d);
      if (r) {
        took.push(LETTER[d] + (r.events ? "*" : ""));
        if (firstAt < 0) firstAt = r.events ? 0 : (1 - f) * E.stepMs(g);
      }
    }
    C.advance(c, g, ms, () => {});
  });
  sw.up(...points[points.length - 1]);
  return { read: read.join(""), took, firstAt };
}

if (S) {
  // ---- the turns each path makes, on each board, at 60 and 120 points a second
  for (const [board, mk] of BOARDS) {
    for (const hz of [60, 120]) {
      for (const [name, pts, ms, want] of PATHS) {
        const { read, took } = play(mk, frames(pts, ms, hz), hz);
        const turns = took.map((t) => t[0]).join("");
        check(read === want, `${board} at ${hz} Hz, ${name}: read as [${read}], meant [${want}]`);
        check(turns === want, `${board} at ${hz} Hz, ${name}: the game took [${took}], meant [${want}]`);
        if (verbose && hz === 60)
          console.log(`${board.padEnd(8)} ${name.padEnd(48)} read [${read}] took [${took.join(" ")}]`);
      }
    }
  }

  // ---- early turns: a quick swipe right at every moment of a step
  const quick = flick(0, 40);
  for (const [board, mk] of BOARDS) {
    const len = E.stepMs(E.createGame(mk()));
    const per = Math.ceil(len / (1000 / 60)) + 1;
    let early = 0;
    let firstThird = 0;
    let waited = 0;
    let waitSum = 0;
    for (let delay = 0; delay < per * 3; delay++) {
      const g = E.createGame(mk());
      const c = C.createClock();
      for (let i = 0; i < 30 + delay; i++) C.advance(c, g, 1000 / 60, () => {});
      const f = c.acc / E.stepMs(g);
      const r = C.turn(c, g, 1);
      if (f < 1 / 3) firstThird++;
      if (r && r.events) {
        early++;
        check(f < 1 / 3, `${board}: an early turn at ${f.toFixed(2)} of a step, after its first third`);
      } else {
        waited++;
        waitSum += (1 - f) * len;
      }
    }
    if (board === "Classic")
      check(early === firstThird, `Classic: ${early} of ${firstThird} turns in a step's first third were early`);
    else
      check(
        early >= firstThird * 0.7,
        `the arena: only ${early} of ${firstThird} turns in a step's first third were early`,
      );
    const total = early + waited;
    if (verbose)
      console.log(
        `${board}: ${early} of ${total} swipes turned at once from the cell the head was leaving; the others waited ${Math.round(waitSum / Math.max(1, waited))} ms on average (${Math.round(waitSum / total)} ms over all)`,
      );
  }
}

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  process.exit(1);
}
console.log(
  `controls: ok (${checks} checks; ${PATHS.length} finger paths on ${BOARDS.length} boards at 60 and 120 Hz)`,
);
