// Block Fit: what a press on a piece in the tray does.
//
//  - in a game with turning, a short still press is a tap: the piece stays in the tray until it is let go, then
//    turns; it never shows as picked up first;
//  - the piece leaves the tray when the finger moves or rests on it, and from then on letting go places it or sends
//    it back, never turns it;
//  - without turning the piece leaves the tray at once, and a tap never places it;
//  - a press the phone cancels never turns or places a piece;
//  - js/main.mjs draws a piece as held only once it has left the tray, plays the pick sound at that moment, and
//    shows no message for a tap.
//
// Run: node dev/check-press.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { HOLD_MS, TAP_MS, liftsAtOnce, release } from "../package/js/ui/press.mjs";
import { STRINGS } from "../package/js/ui/strings.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

// ---- the rules
check(liftsAtOnce(false) === true, "without turning a pressed piece leaves the tray at once");
check(liftsAtOnce(true) === false, "with turning a pressed piece waits in the tray: the press may be a tap");
check(HOLD_MS >= 150 && HOLD_MS <= 300, `a resting finger lifts the piece after ${HOLD_MS} ms, not 150 to 300`);
check(TAP_MS >= HOLD_MS, "a tap without turning is no shorter than the wait with turning");

const base = { up: false, moved: false, heldMs: 80, fits: false, commit: true };
check(release(base) === "turn", "a piece still in the tray turns when it is let go");
check(release({ ...base, fits: true }) === "turn", "a tap turns even where the piece would fit");
check(release({ ...base, commit: false }) === "none", "a cancelled tap does nothing");
for (const heldMs of [0, 50, HOLD_MS, TAP_MS - 1, TAP_MS, 2000]) {
  for (const moved of [false, true]) {
    for (const fits of [false, true]) {
      for (const commit of [false, true]) {
        const act = release({ up: true, moved, heldMs, fits, commit });
        const where = `(held ${heldMs} ms, moved ${moved}, fits ${fits}, let go ${commit})`;
        check(act !== "turn" && act !== "none", `a piece that left the tray never turns or stays up ${where}`);
        const tap = !moved && heldMs < TAP_MS;
        const want = commit && fits && !tap ? "place" : "back";
        check(act === want, `a piece that left the tray is ${want === "place" ? "placed" : "sent back"} ${where}`);
      }
    }
  }
}

// ---- the page
{
  const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
  const down = (main.match(/addEventListener\("pointerdown"[\s\S]*?\n\}\);/) || [""])[0];
  check(down.length > 0, "js/main.mjs has the stage's pointerdown handler");
  check(!/sound\.play\("pick"\)/.test(down), "pointerdown plays the pick sound itself, before the piece has lifted");
  check(/liftsAtOnce\(/.test(down), "pointerdown asks the rules whether the piece lifts at once");
  check(
    /window\.setTimeout\(\(\) => raise\(d\), HOLD_MS\)/.test(down),
    "pointerdown waits HOLD_MS before a resting finger lifts",
  );
  const raise = (main.match(/function raise\(d\) \{[\s\S]*?\n\}/) || [""])[0];
  check(/d\.up = true/.test(raise) && /sound\.play\("pick"\)/.test(raise), "the lift marks the piece and plays pick");
  check(/session\.drag !== d/.test(raise), "a lift whose press has ended does nothing");
  const paint = (main.match(/function paint\(now\) \{[\s\S]*?\n\}/) || [""])[0];
  check(!/session\.drag/.test(paint) && /held\(\)/.test(paint), "paint draws a piece as held only once it has lifted");
  const finish = (main.match(/function finishDrag\(e, commit\) \{[\s\S]*?\n\}/) || [""])[0];
  check(/release\(\{/.test(finish), "letting go asks the rules what to do");
  check(!/hint\(/.test(finish), "letting go shows a message");
  check(!("tapHint" in STRINGS.en) && !("tapHint" in STRINGS.sk), "the message for a tap is still in the texts");
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`press: ok (${checks} checks)`);
