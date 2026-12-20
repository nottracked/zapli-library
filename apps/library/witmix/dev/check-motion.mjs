import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { html, ui } from "./page.mjs";

// Exercise the same pause sheet opened before Exit and on backgrounding.
const jobs = ui.slice(ui.indexOf("  function timer(job)"), ui.indexOf("  function workout()"));
const calls = [];
let clock = 0;
const play = {
  run: { id: "pulse", elapsed: 0 },
  paused: false,
  start: 0,
  jobs: new Set(),
  narration: { pause: () => calls.push("pause"), resume: () => calls.push("resume") },
};
const timers = new Map();
const shell = new Set();
const context = {
  play,
  detail: null,
  performance: { now: () => clock },
  setTimeout(fn, delay) {
    timers.set(fn, delay);
    return fn;
  },
  clearTimeout(fn) {
    timers.delete(fn);
  },
  $: (selector) =>
    selector === ".game-shell" ? { classList: { add: (c) => shell.add(c), remove: (c) => shell.delete(c) } } : null,
  save: () => calls.push("save"),
  modal: (title) => calls.push(title),
  t: (a) => a,
  name: () => "",
  window: { PipExample: () => "" },
  instructions: () => "",
  // The pause sheet says what leaving this game costs, which can depend on the microphone.
  G: { pulse: { hidesTask: true } },
  T: { unpaced: () => true, group: () => "memory" },
  state: { mic: false },
  micReady: () => false,
  next: () => "",
  btn: () => "",
  exitButton: () => "",
};
runInNewContext(jobs, context);
context.after(() => calls.push("audio cue"), 900);
clock = 350;
context.pause();
assert.equal(play.run.elapsed, 350);
assert.equal(timers.size, 0);
// The puzzle hides while the clock is stopped.
assert.ok(shell.has("paused"));
assert.ok(/\.game-shell\.paused #board \{\s*visibility: hidden;/.test(html));
clock += 60000;
context.pause();
context.resume();
assert.ok(!shell.has("paused"));
assert.equal(play.run.elapsed, 350);
assert.equal(play.start, clock);
assert.deepEqual([...timers.values()], [550]);
[...timers.keys()][0]();
assert.equal(play.jobs.size, 0);
assert.deepEqual(calls, ["pause", "save", "Paused", "resume", "audio cue"]);
assert.ok(html.includes("if (progress < 1) requestAnimationFrame(draw)"));
assert.ok(html.includes("let progress = reduced ? 1"));
assert.ok(html.includes('stage.classList.remove("ear-playing")'));
console.log("Passed paused cues, game clock, resume and reduced motion.");
