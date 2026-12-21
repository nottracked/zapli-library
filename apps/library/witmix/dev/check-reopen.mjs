import assert from "node:assert/strict";
import { gameModules, page } from "./page.mjs";

// A page that goes away in the middle of a set opens again at that set's question: the phone closes a page that
// listens when it leaves the screen, the app may be ended, and a rotation or a theme change reloads the page. The
// real boot code runs on the stand-in page, with the profile it finds after such a visit.
const { PipTraining: T, PipGames: G } = gameModules();
const t = (en) => en;
const clone = (value) => JSON.parse(JSON.stringify(value));
const tick = async (n = 4) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve));
};
const day = T.today();

// A profile with a set of `id` in `slot`, `answered` questions in and some time on the clock. `onScreen` names the
// set whose question was on screen when the page went away.
function profile(id, { slot = id, practice = 0, answered = 1, onScreen = slot, sing = false } = {}) {
  const state = T.profile("en");
  Object.assign(state, { guides: false, sing });
  T.daily(state, day);
  const run = T.start(state, slot, id, practice);
  while (run.answers.length < answered) T.assess(state, run, T.context(run, t), true, 5);
  run.elapsed += 4200;
  state.onScreen = onScreen;
  return state;
}
// Records the clock each question gets (a reopened question pays what leaving costs) and the context it mounts with.
function watch(window) {
  const seen = { resumed: [], ctx: null };
  const clock = window.PipPerformance.clock;
  window.PipPerformance.clock = (id, elapsed, resumed) => (seen.resumed.push(resumed), clock(id, elapsed, resumed));
  for (const game of Object.values(window.PipGames)) {
    const mount = game.mount;
    game.mount = function (ctx) {
      seen.ctx = ctx;
      return mount.call(this, ctx);
    };
  }
  return seen;
}
const onQuestion = (p, id, number) => {
  assert.equal(p.location.hash, "#/game", id);
  assert.match(p.main.innerHTML, new RegExp(`<main class="game-shell" data-game="${id}"`), id);
  assert.ok(p.main.innerHTML.includes(`<span>${number}/${G[id].rounds}</span>`), `${id}: not question ${number}`);
  assert.ok(!p.sheet.open, `${id}: a sheet covers the question`);
  assert.ok(!p.document.querySelector(".game-shell").classList.contains("paused"), `${id}: paused`);
};
const onHome = (p, label) => {
  assert.ok(p.main.innerHTML.includes("Daily session"), label);
  assert.ok(!p.main.innerHTML.includes("game-shell"), label);
};

// Every game, on a page without a microphone: the second question of the set, running as Resume leaves it, its clock
// marked as reopened, and no history entry added without a tap.
for (const id of T.ids) {
  let seen;
  const p = await page("en", true, profile(id), { hash: "#/game", before: (w) => (seen = watch(w)) });
  onQuestion(p, id, 2);
  assert.equal(p.entries.length, 0, `${id}: an entry was added at start`);
  assert.deepEqual(seen.resumed, [true], `${id}: the reopened question is not marked`);
  assert.equal(seen.ctx.voice, null, `${id}: a microphone is offered where none can be opened`);
  await tick();
  const stored = p.stored();
  // Opened afresh, the question has no way home behind it. Until the player touches it, it is not kept: leaving
  // untouched and opening the app again starts on the home, with the set among the saved ones.
  assert.equal(stored.onScreen, null, `${id}: an untouched reopened question is kept`);
  assert.equal(stored.active[id].answers.length, 1, `${id}: the set changed`);
  p.tap("pause");
  await tick();
  assert.equal(p.stored().onScreen, id, `${id}: the first tap does not keep the question`);
}

// The daily session's set and a practice set open the same way; a practice set starts no search for a level.
{
  const daily = profile("words", { slot: "daily" });
  const p = await page("en", true, daily);
  onQuestion(p, "words", 2);
  const practice = profile("sums", { practice: 7 });
  const q = await page("en", true, practice);
  onQuestion(q, "sums", 2);
  assert.ok(q.main.innerHTML.includes("Practice · Level 7"));
  await tick();
  assert.equal(q.stored().skills.sums.placement, practice.skills.sums.placement);
}

// Without the marker, with an old profile that has no such field, or with a set that is gone, the page starts on
// the home as before.
{
  const without = profile("sums", { onScreen: null });
  onHome(await page("en", true, without), "no marker");
  const old = profile("sums");
  delete old.onScreen;
  old.contentVersion = "2.5";
  onHome(await page("en", true, old), "an old profile");
  const gone = profile("sums");
  gone.onScreen = "lake";
  onHome(await page("en", true, gone), "a set that is gone");
  const daily = profile("sums", { onScreen: "daily" });
  onHome(await page("en", true, daily), "no daily set");
}

// A question shown is remembered, from the sheet's Play and from the daily session.
{
  const p = await page("en", true, profile("sums", { onScreen: null }));
  p.tap("game-sums");
  p.tap("begin");
  await tick();
  assert.equal(p.stored().onScreen, "sums");
  const q = await page("en", true, profile("sums", { onScreen: null }));
  q.tap("playdaily");
  await tick();
  assert.equal(q.stored().onScreen, "daily");
}

// Back. A page opened afresh has no way home behind the question, and nothing is added at start. The player's first
// tap puts the home under it, so Back leads there as it did before. A reload that kept its history keeps its way
// home and gets nothing more.
{
  const p = await page("en", true, profile("sums"), { hash: "#/game" });
  assert.equal(p.entries.length, 0);
  p.tap("pause");
  assert.deepEqual(p.entries, ["#/play"]);
  assert.equal(p.location.hash, "#/game");
  p.tap("resume");
  assert.equal(p.entries.length, 1, "a second tap added another entry");
  p.history.back();
  onHome(p, "Back after the first tap");
  await tick();
  assert.equal(p.stored().onScreen, null, "Back leaves the marker");

  const kept = await page("en", true, profile("sums"), { hash: "#/game", state: { returnHome: true }, entries: ["#/play"] });
  await tick();
  assert.equal(kept.stored().onScreen, "sums", "a reload that kept its way home keeps the question too");
  onQuestion(kept, "sums", 2);
  kept.tap("pause");
  assert.deepEqual(kept.entries, ["#/play"]);
  kept.history.back();
  onHome(kept, "Back after a reload that kept its history");
  await tick();
  assert.equal(kept.stored().onScreen, null);
}

// Each way of leaving clears the marker: Back to games, the end of the set and its result screen, and Exit.
{
  const p = await page("en", true, profile("sums"));
  p.tap("pause");
  p.tap("play");
  onHome(p, "Back to games");
  await tick();
  assert.equal(p.stored().onScreen, null, "Back to games leaves the marker");

  let seen;
  const last = await page("en", true, profile("sums", { answered: G.sums.rounds - 1 }), { before: (w) => (seen = watch(w)) });
  onQuestion(last, "sums", G.sums.rounds);
  seen.ctx.finish(true, "Right");
  await tick();
  assert.equal(last.stored().onScreen, null, "a finished set leaves the marker");
  last.tap("advance");
  assert.ok(last.main.innerHTML.includes("pt-result"));

  let closed = 0;
  const exit = await page("en", true, profile("sums"), {
    before(w) {
      w.confirmToolExit = async () => true;
      w.zapli.app.close = async () => closed++;
    },
  });
  exit.tap("pause");
  exit.tap("exit");
  await tick(12);
  assert.equal(closed, 1);
  assert.equal(exit.stored().onScreen, null, "Exit leaves the marker");
}

// Where a microphone can be opened, only Pitch Match gets one, and a reopened Pitch Match sung back waits for a tap
// on Sing it back: nothing asks for the microphone at start, in it or in a speaking game.
{
  let asks = 0;
  const navigator = {
    userActivation: { isActive: true },
    mediaDevices: { getUserMedia: async () => (asks++, { getTracks: () => [] }) },
  };
  for (const id of ["echo", "brief", "recall"]) {
    let seen;
    const p = await page("en", true, profile(id, { sing: true }), { navigator, AudioContext: function () {}, before: (w) => (seen = watch(w)) });
    onQuestion(p, id, 2);
    await tick();
    assert.equal(!!seen.ctx.voice, id === "echo", `${id}: the microphone is offered`);
    assert.equal(seen.ctx.sing, true, id);
  }
  assert.equal(asks, 0, "a reopened question asks for the microphone before a tap");
}
console.log(
  `Passed reopening for all ${T.ids.length} games at their question, daily and practice sets, old profiles, Back without an entry at start and the marker cleared by each way out.`,
);
