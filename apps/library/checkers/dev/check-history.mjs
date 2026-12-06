// Checks the page's history without a browser (Node 22), running js/main.mjs on the stand-in page
// (dev/fake-dom.mjs), whose history keeps entries as a browser does. The rules, from what the phone's WebView
// taught: an entry the page adds without a tap is skipped by the Back button, so
//  - a new entry is added only from a tap (or within the moment after it), never by itself (a game's end, the
//    computer's move, a result, a saved game resumed, a link that cannot open);
//  - on the start screen the page stands on the first entry, so one Back leaves the app: right after it opens,
//    after a game left by Back, after the practice list and a position, after Play again, and after opening at a
//    link to a game that is not there;
//  - Back from a practice position goes to the list, then to the start screen.
// Run: node dev/check-history.mjs
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const scenario = process.argv[2];

if (!scenario) {
  let failed = 0;
  let total = 0;
  for (const s of ["fresh", "link"]) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), s], {
      encoding: "utf8",
      cwd: join(here, ".."),
    });
    const out = (r.stdout || "") + (r.stderr || "");
    const m = /checks (\d+)/.exec(out);
    total += m ? Number(m[1]) : 0;
    if (r.status !== 0) {
      failed++;
      console.error(`${s}:\n${out}`);
    }
  }
  if (failed) process.exit(1);
  console.log(`history: ok (${total} checks in 2 scenarios)`);
  process.exit(0);
}

const dom = await import("./fake-dom.mjs");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const env = dom.install();
dom.loadPage(join(here, "..", "package", "index.html"));
if (scenario === "link") env.win.history.replaceState(null, "", "#/play");

// Taps: a push counts as tapped until the clock moves on, as a browser's user activation lasts a moment.
let tapped = false;
let untapped = 0;
const click = dom.FakeElement.prototype.click;
dom.FakeElement.prototype.click = function () {
  tapped = true;
  return click.call(this);
};
const push = env.win.history.pushState.bind(env.win.history);
env.win.history.pushState = (...a) => {
  if (!tapped) untapped++;
  push(...a);
};
const advance = async (ms) => {
  await dom.advance(ms);
  tapped = false;
};
const $ = (id) => document.getElementById(id);
const atFirst = () => env.win.history.state && env.win.history.state.d === 0;
const shown = () => ["home", "practice", "play"].find((s) => !$(`screen-${s}`).hidden);
const back = async () => {
  env.win.history.back();
  await advance(50);
};

await import("../package/js/main.mjs");
await advance(400);
check(shown() === "home" && atFirst(), `opens on the start screen on the first entry (${shown()}, ${location.hash})`);
if (scenario === "link")
  check(
    location.hash === "#/",
    `a link to a game that is not there lands on the start screen's address (${location.hash})`,
  );

$("btn-play").click();
await advance(3000);
check(shown() === "play" && location.hash === "#/play", "Play opens the game");
await back();
check(shown() === "home" && atFirst(), "Back from the game returns to the first entry");

$("btn-practice").click();
await advance(100);
check(shown() === "practice", "Practice opens the list");
const tile = $("practice-list").children.find((c) => c.tagName === "DIV").children[0];
tile.click();
await advance(1500);
check(shown() === "play" && /#\/practice\/\d+/.test(location.hash), "a position opens");
await back();
check(shown() === "practice", "Back from a position returns to the list");
await back();
check(shown() === "home" && atFirst(), "Back from the list returns to the first entry");

$("btn-continue").click();
await advance(3000);
check(shown() === "play", "Continue opens the game");
$("btn-menu").click();
$("btn-menu-resign").click();
await advance(10);
$("confirm-yes").click();
await advance(3000);
check($("dlg-result").open, "the result shows after resigning");
$("btn-again").click();
await advance(3000);
check(shown() === "play" && !$("dlg-result").open, "Play again starts a new game on the same screen");
await back();
check(shown() === "home" && atFirst(), "after Play again, Back returns to the first entry");
check(untapped === 0, `${untapped} history entries were added without a tap`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`checks ${checks}`);
process.exit(0);
