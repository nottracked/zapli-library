import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const needsLoop = html.match(/function needsLoop\(\) \{[\s\S]*?\n            \}/)[0];
const visible = (shown) => ({ classList: { contains: () => shown } });
for (const playing of [false, true]) {
  for (const hidden of [false, true]) {
    for (const panel of ["now", "mini", "neither"]) {
      const active = runInNewContext(needsLoop + "; needsLoop()", {
        pausedByHost: false,
        isPlaying: () => playing,
        document: { hidden },
        el: { now: visible(panel === "now"), mini: visible(panel === "mini") },
      });
      assert.equal(active, playing && !hidden && panel !== "neither");
    }
  }
}
assert.equal(
  runInNewContext(needsLoop + "; needsLoop()", {
    pausedByHost: true,
    isPlaying: () => true,
    document: { hidden: false },
    el: { now: visible(true), mini: visible(false) },
  }),
  false,
  "A playback event after pause must leave the visual loop stopped",
);

assert.ok(html.includes("prefers-reduced-motion: reduce"));
const loops = html.match(/animation: [^;]*infinite[^;]*;/g) || [];
assert.deepEqual(loops, [], "Animations must settle when the player is idle");
console.log("Music Player idle and reduced motion checked");
