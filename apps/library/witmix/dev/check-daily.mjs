// Daily sessions: a game the player keeps missing comes back often but not every day, and
// the other games of its category still come up. A session already chosen stays as it is.
import { gameModules } from "./page.mjs";

const { PipTraining: T, PipGames: G } = gameModules();
const t = (en) => en;
const failures = [];
function expect(ok, message) {
  if (!ok) failures.push(message);
}

// Half a year of daily sessions: every game flawless but one, answered one time in three.
for (const weak of ["shiftplan", "orders", "navigator", "sums", "lake", "relay"]) {
  const state = T.profile("en");
  state.relaxed = true;
  let first = null,
    shown = 0,
    led = 0,
    inRow = 0,
    ledYesterday = false;
  const later = {};
  for (let d = 0, day = 21000; d < 180; d++, day++) {
    const { legs } = T.daily(state, day);
    const leads = legs[0] === weak;
    led += leads;
    inRow += leads && ledYesterday;
    ledYesterday = leads;
    for (const id of legs) {
      if (id === weak) {
        first ??= d;
        shown++;
      } else if (first !== null) later[id] = (later[id] || 0) + 1;
      const run = T.start(state, "daily", id, 0);
      const hits = id === weak ? Math.ceil(G[id].rounds / 3) : G[id].rounds;
      while (run.answers.length < G[id].rounds)
        T.assess(state, run, T.context(run, t), run.answers.length < hits, 5);
      T.record(state, "daily", day);
    }
  }
  const days = 180 - first;
  expect(shown >= days / 3, `${weak}: a weak game came up on ${shown} of ${days} days`);
  expect(shown < days, `${weak}: a weak game came up every day`);
  expect(inRow === 0, `${weak}: led the session on ${inRow} days in a row (led ${led} of ${days})`);
  const mates = T.categories[T.group(weak)].filter((id) => id !== weak);
  const missing = mates.filter((id) => !later[id]);
  expect(!missing.length, `${weak}: ${missing.join(", ")} never came up after it`);
}

// A session chosen for today, in memory or in a saved profile, is kept.
{
  const state = T.profile("en");
  T.daily(state, 20999);
  const today = { legs: ["shiftplan", "lake", "words"], day: 21000, results: [] };
  state.trek = today;
  expect(T.daily(state, 21000) === today, "daily: today's session was chosen again");
  const restored = T.restore(JSON.parse(JSON.stringify(state)));
  expect(T.daily(restored, 21000).legs.join() === today.legs.join(), "daily: a saved session for today changed");
}

if (failures.length) {
  console.error(failures.length + " daily problems:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("Passed daily sessions over 180 days for six weak games and a saved session.");
