// Checks that a shot flies along the aim line the player saw (Node 22, no browser).
//
// A finger rolls as it leaves the glass: the touch point slides in its last moments on the screen and turns the aim
// after the player stopped aiming. js/ui/steady.mjs decides the aim a shot is fired with:
//  - an aim held still and moved only in the last moments before the lift fires as it was held;
//  - an aim still sweeping when the finger lifts fires as it is;
//  - a quick tap fires where it landed;
//  - a slow, careful turn is kept to within a fraction of a degree;
//  - js/main.mjs feeds it every press and move and fires with its answer.
// Run: node dev/check-aim.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createSteady, LIFT_MS, STILL_MS, STILL_RAD } from "../package/js/ui/steady.mjs";
import * as H from "../package/js/game/hex.mjs";
import { makeRng } from "../package/js/core/rng.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const deg = (d) => (d * Math.PI) / 180;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

/** Plays a press: `moves` are [ms after the press, angle]; the finger lifts at `up` ms. */
function fired(press, moves, up) {
  const s = createSteady();
  s.start(1000, press);
  for (const [t, a] of moves) s.add(1000 + t, a);
  return s.settle(1000 + up);
}

check(LIFT_MS >= 50 && LIFT_MS <= 120, `the lift's moments are ${LIFT_MS} ms, not 50 to 120`);
check(STILL_MS >= 80 && STILL_RAD > 0 && STILL_RAD <= deg(1), "held still means under a degree for 80 ms or more");

// Held still, then the finger rolls off: the shot keeps the held aim.
check(
  near(
    fired(
      deg(60),
      [
        [200, deg(72)],
        [400, deg(75)],
        [980, deg(76.5)],
        [990, deg(78)],
      ],
      1000,
    ),
    deg(75),
  ),
  "an aim held still fires as held, whatever the last moments before the lift did",
);
// Held with no move at all for a long while, then a jump as the finger leaves.
check(near(fired(deg(40), [[2990, deg(43)]], 3000), deg(40)), "a long still press fires where it was held");
// A jump just outside the lift's moments is the player's own move.
check(
  near(fired(deg(40), [[1000 - LIFT_MS - 150, deg(55)]], 1000), deg(55)),
  "a move made before the lift's moments counts",
);
// Still sweeping when the finger lifts: the last aim.
{
  const moves = [];
  for (let t = 16; t <= 992; t += 16) moves.push([t, deg(30 + t * 0.06)]);
  check(near(fired(deg(30), moves, 1000), moves[moves.length - 1][1]), "a sweeping aim fires as it is at the lift");
}
// A quick tap: where it landed, not where it slid to.
check(near(fired(deg(100), [[20, deg(103)]], 35), deg(100)), "a quick tap fires where it landed");
check(near(fired(deg(100), [], 10), deg(100)), "a tap with no move fires where it landed");
// A slow, careful turn: what is dropped is too small to see.
{
  const moves = [];
  for (let t = 16; t <= 992; t += 16) moves.push([t, deg(80 + t * 0.002)]);
  const got = fired(deg(80), moves, 1000);
  check(Math.abs(got - moves[moves.length - 1][1]) < deg(0.3), "a slow turn fires within 0.3 degrees of the line");
}
// Times that are no numbers (a page that gives events no time) never break a shot.
{
  const s = createSteady();
  s.start(undefined, deg(50));
  s.add(undefined, deg(52));
  check(Number.isFinite(s.settle(undefined)), "events without a time still fire");
  check(createSteady().settle(5) === null, "nothing pressed: no aim to give");
}

// What it is for: on random fields, a finger that rolls a few pixels at the lift must not change where a shot lands.
{
  const rng = makeRng(20261205);
  let changedBefore = 0;
  let changedNow = 0;
  const shots = 3000;
  for (let i = 0; i < shots; i++) {
    const shift = i & 1;
    const rows = [];
    for (let r = 0; r < 7; r++) {
      const row = new Array(H.COLS).fill(null);
      for (let c = 0; c < H.colsIn(shift, r); c++) if (r < 2 || rng() < 0.55) row[c] = Math.floor(rng() * 4);
      rows.push(row);
    }
    const b = { rows, shift, top: 0 };
    const held = deg(20 + rng() * 140);
    const rolled = H.clampAngle(held + deg((rng() < 0.5 ? -1 : 1) * (0.8 + rng() * 1.6)));
    const seen = H.trace(b, held).cell;
    const raw = H.trace(b, rolled).cell;
    const got = H.trace(
      b,
      fired(
        held,
        [
          [600, held],
          [985, rolled],
        ],
        1000,
      ),
    ).cell;
    if (raw[0] !== seen[0] || raw[1] !== seen[1]) changedBefore++;
    if (got[0] !== seen[0] || got[1] !== seen[1]) changedNow++;
  }
  check(changedBefore > shots / 20, `the test is too easy: a rolling finger moved only ${changedBefore} landings`);
  check(changedNow === 0, `${changedNow} of ${shots} shots landed off the line the player saw`);
}

// ---- the page uses it
{
  const here = dirname(fileURLToPath(import.meta.url));
  const main = readFileSync(join(here, "..", "package", "js", "main.mjs"), "utf8");
  const down = (main.match(/playArea\.addEventListener\("pointerdown"[\s\S]*?\n\}\);/) || [""])[0];
  const move = (main.match(/playArea\.addEventListener\("pointermove"[\s\S]*?\n\}\);/) || [""])[0];
  const end = (main.match(/function endPointer\(e\) \{[\s\S]*?\n\}/) || [""])[0];
  check(/steady\.start\(e\.timeStamp, session\.angle\)/.test(down), "a press starts the steady aim");
  check(/steady\.add\(e\.timeStamp, session\.angle\)/.test(move), "every aiming move reaches the steady aim");
  check(
    /session\.angle = steady\.settle\(e\.timeStamp\) \?\? session\.angle;\s*shoot\(\)/.test(end),
    "the lift fires with the steady aim",
  );
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`aim: ok (${checks} checks)`);
