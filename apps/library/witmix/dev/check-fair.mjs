// Fair answers: no question grades a reading the player can defend, no wording gives the
// answer away, help that shows the answer again never raises the level, and a question
// reopened after leaving costs only what reopening gives away.
import { games as dom, mount } from "./dom.mjs";
import { gameModules, html } from "./page.mjs";

const W = gameModules();
const { PipTraining: T, PipGames: G } = W;
const languages = ["en", "sk", "cs"];
const tFor =
  (language) =>
  (...labels) =>
    labels[languages.indexOf(language)];
const seedOf = (k) => ((Math.imul(k, 2654435761) >>> 0) % 2147483646) + 1;
const odd = (from = 1, to = 29) => Array.from({ length: (to - from) / 2 + 1 }, (_, i) => from + 2 * i);
function context(id, language, rank, seed, round, seen = []) {
  return T.context({ id, seed, initial: rank, rating: rank, answers: Array(round), seen }, tFor(language));
}
const make = (id, ...args) => G[id].createPuzzle(context(id, ...args));
const failures = [];
// The first problem of each kind, and how many more of that kind there are.
function summary(list) {
  const kinds = Map.groupBy(list, (message) => message.replace(/ (level|seed) .*| \d+ .*/, ""));
  return [...kinds.values()].map((all) => all[0] + (all.length > 1 ? ` (and ${all.length - 1} more)` : "")).join("\n");
}
function expect(ok, message) {
  if (!ok) failures.push(message);
}

// Proofreader: a marked form that is right in what the player sees is never graded as the error.
// Each entry: language, passage, right form, wrong form, and what must be visible to rule the wrong form out.
const both = (p) => p.parts.length === 13;
const visible = (pattern) => (p) => pattern.test(p.parts.map((x) => (typeof x === "string" ? x : x.correct)).join(""));
const ambiguous = [
  [1, 30, "máme", "má", visible(/my dvaja/)],
  [1, 6, "patria", "patrí", visible(/tie rukavice/)],
  [0, 34, "woman", "women", visible(/has just called/)],
  [1, 8, "jazdí", "jazdia", both],
  [1, 15, "mojom", "mojej", both],
  [2, 15, "mém", "mé", both],
  [1, 23, "Mohla", "Mohli", both],
  [2, 23, "Mohla", "Mohli", both],
  [1, 24, "Jej", "Jeho", both],
  [0, 30, "sent", "send", both],
  [1, 16, "jednu", "jeden", both],
  [2, 16, "jednu", "jeden", both],
];
function forcedGuess(p, li) {
  return ambiguous.some(
    ([language, topic, correct, wrong, clear]) =>
      language === li &&
      p.topic === topic &&
      !clear(p) &&
      p.marks.some((m) => m.miss && m.correct === correct && m.wrong === wrong),
  );
}
const reproductions = [
  [1, 28251330, 0],
  [1, 221889788, 3],
  [1, 1429432473, 1],
  [1, 1577358998, 3],
  [1, 711381297, 2],
  [1, 968192293, 4],
  [0, 1742746127, 1],
  [0, 1816709390, 2],
];
for (const [li, seed, round] of reproductions)
  expect(
    !forcedGuess(make("proof", languages[li], 1, seed, round), li),
    `proof ${languages[li]} seed ${seed} round ${round}`,
  );
for (const [li, language] of languages.entries()) {
  let forced = 0,
    total = 0;
  for (let k = 1; k <= 3000; k++)
    for (const rank of [1, 3, 5, 7, 13, 23])
      for (let round = 0; round < 5; round++) {
        forced += forcedGuess(make("proof", language, rank, seedOf(k), round), li);
        total++;
      }
  expect(forced === 0, `proof ${language}: ${forced} of ${total} puzzles grade a defensible form as the error`);
}

// Link Logic: a link that also reads naturally at a gap is never offered there as a wrong option.
const linkTexts = {
  r: ["As a result,", "Preto", "Proto"],
  a: ["Instead,", "Namiesto toho", "Místo toho"],
  d: ["Specifically,", "Presnejšie", "Přesněji"],
  c: ["However,", "Avšak", "Avšak", "Napriek tomu", "Přesto"],
  f: ["In addition,", "Okrem toho", "Navíc"],
  l: ["Later,", "Neskôr", "Později"],
};
const alsoFits = {
  "The lift was out": { 0: "r" },
  "The kitchen needs repairs": { 0: "d" },
  "The shop advertised a sale": { 2: "r" },
  "The play could not run outside": { 0: "r" },
  "The printer broke": { 0: "a" },
  "The tram is unavailable": { 0: "r" },
  "I needed a room": { 2: "r" },
  "The bridge closed": { 2: "r" },
  "The sky was clear at dawn": { 0: "c", 1: "f" },
};
const textsOf = (code, li) => (li ? linkTexts[code].slice(1) : [linkTexts[code][0]]);
for (const [li, language] of languages.entries()) {
  let offered = 0,
    rounds = 0;
  for (const rank of odd(3)) {
    for (let k = 1; k <= 300; k++)
      for (let round = 0; round < 5; round++) {
        const story = make("bridge", "en", rank, seedOf(k), round).line[0];
        const p = make("bridge", language, rank, seedOf(k), round);
        rounds++;
        for (const [gap, code] of Object.entries(alsoFits[story] ?? {}))
          if (p.options[gap]?.some((option) => textsOf(code, li).includes(option))) offered++;
      }
  }
  expect(offered === 0, `bridge ${language}: a fitting link is offered as wrong in ${offered} of ${rounds} rounds`);
}
const contrast = html.match(/c: \["However,", "([^"]+)", "Contrast", "Protiklad", "([^"]+)"/);
expect(
  contrast && contrast[1] !== "Napriek tomu" && contrast[2] !== "Přesto",
  "bridge: Slovak and Czech need a plain contrast link",
);
for (const line of ["|značky sa zmenili|", "|za obed si priplatíte", "|nájom sa za rok zdvojnásobil|"])
  expect(!html.includes(line), "bridge: Slovak clitic after the link in " + line);

// Inference: the claim's wording alone predicts the answer no better than the bound per level.
// Levels 1 and 2 have no exclusions yet, so a claim about a missing letter is always false there.
for (const rank of odd()) {
  const table = {};
  for (let k = 1; k <= 300; k++)
    for (let round = 0; round < 5; round++) {
      const p = make("premise", "en", rank, seedOf(k), round);
      (table[p.query[0]] ??= [0, 0, 0])[p.correct]++;
    }
  const counts = Object.values(table);
  const best = counts.reduce((s, c) => s + Math.max(...c), 0) / counts.reduce((s, c) => s + c[0] + c[1] + c[2], 0);
  expect(best <= (rank < 3 ? 0.7 : 0.42), `premise level ${rank}: the claim's form gives ${(100 * best).toFixed(0)} %`);
}
// The verdict agrees with an independent search over every set of cards.
function consistent(n, facts) {
  const has = (c, i) => ((c >> i) & 1) === 1;
  const allowed = [];
  for (let c = 0; c < 1 << n; c++)
    if (facts.every(([k, x, y]) => !(k === 0 && has(c, x) && !has(c, y)) && !(k === 1 && has(c, x) && has(c, y))))
      allowed.push(c);
  return facts.every(([k, x, y]) => k < 2 || allowed.some((c) => has(c, x) && has(c, y) === (k === 2)));
}
for (const rank of odd())
  for (let k = 1; k <= 60; k++)
    for (let round = 0; round < 5; round++) {
      const p = make("premise", "en", rank, seedOf(k), round);
      const n = p.marks.length;
      const yes = consistent(n, [...p.facts, p.query]);
      const no = consistent(n, [...p.facts, [3 - p.query[0], p.query[1], p.query[2]]]);
      expect(yes || no, `premise level ${rank}: rules contradict each other`);
      expect((!no ? 0 : !yes ? 1 : 2) === p.correct, `premise level ${rank} seed ${seedOf(k)}: wrong verdict`);
    }

// Data Ledger: the right answer sits at each place among the four sorted options about equally often.
for (const rank of odd()) {
  const places = [0, 0, 0, 0];
  let n = 0;
  for (let k = 1; k <= 400; k++)
    for (let round = 0; round < 5; round++) {
      const p = make("ledger", "en", rank, seedOf(k), round);
      const numbers = p.options.map(parseFloat).sort((a, b) => a - b);
      places[numbers.indexOf(parseFloat(p.options[p.correct]))]++;
      n++;
    }
  const shares = places.map((x) => x / n);
  expect(
    Math.min(...shares) >= 0.15 && Math.max(...shares) <= 0.35,
    `ledger level ${rank}: places ${shares.map((s) => (100 * s).toFixed(0)).join("/")} %`,
  );
}

// Estimation: the accepted band is a share of the answer, whatever tick size the scale got.
for (const rank of odd()) {
  let low = Infinity,
    high = 0,
    broken = 0;
  for (let k = 1; k <= 1500; k++)
    for (let round = 0; round < 5; round++) {
      const p = make("estimate", "en", rank, seedOf(k), round);
      let accepted = 0;
      for (let i = 0; i <= 100; i++) if (Math.abs(p.answer - (p.min + i * p.step)) <= p.tolerance) accepted++;
      if (!accepted || Math.abs(p.answer - (p.min + 50 * p.step)) <= p.tolerance) broken++;
      low = Math.min(low, p.tolerance / p.answer);
      high = Math.max(high, p.tolerance / p.answer);
    }
  expect(broken === 0, `estimate level ${rank}: ${broken} scales accept the centre or nothing`);
  expect(high / low <= 3, `estimate level ${rank}: the band varies ${(high / low).toFixed(1)} times by chance`);
  if (rank === 1) expect(low >= 0.07, `estimate level 1: the band can shrink to ${(100 * low).toFixed(0)} %`);
}

// Introductions: a name question can be about a face whose name has no look-alike.
const pairs = JSON.parse(html.match(/const namePairs = (\[[\s\S]*?\]);/)[1].replace(/,\s*\]$/, "]"));
const partner = new Map(pairs.flatMap((pair) => [pair.split(" "), pair.split(" ").reverse()]));
for (const rank of odd(3, 27)) {
  let asked = 0,
    plain = 0,
    possible = 0;
  for (let k = 1; k <= 600; k++)
    for (let round = 0; round < G.crew.rounds; round++) {
      const p = make("crew", "en", rank, seedOf(k), round);
      if (p.keys.join() !== "name") continue;
      const names = p.study.map((face) => face.name);
      const lone = (name) => !names.includes(partner.get(name));
      asked++;
      plain += lone(p.people[p.correct].name);
      possible += names.some(lone);
    }
  if (possible)
    expect(
      plain >= 0.1 * asked,
      `crew level ${rank}: ${plain} of ${asked} name questions target a face without a look-alike`,
    );
}

// Edits: from level 11 a single distractor is the subtle one.
const subtle = {
  "at six in the evening at the latest": "at 6 pm",
  "at the same time as sunset": "by sunset",
  "at the hour of noon": "by noon",
  "during the morning tomorrow": "tomorrow",
  "in two hours from now": "within two hours",
  "immediately following the speech": "after the speech",
  "at some point during the coming weekend": "by the weekend",
  "The park will open once again": "The park may reopen",
  "We will make an announcement of the results": "We may announce results",
  "The race is expected to come to an end": "The race will end",
  "We will begin the sale of tickets": "We may sell tickets",
  "The market will cease trading": "The market may close",
};
const shown = new Set();
for (const rank of odd(11, 19))
  for (let k = 1; k <= 400; k++)
    for (let round = 0; round < G.edit.rounds; round++)
      for (const phrase of make("edit", "en", rank, seedOf(k), round).phrases) {
        const [source, ...rest] = phrase.options;
        if (rest.length !== 2 || !(source in subtle)) continue;
        shown.add(source);
        const distractor = rest.find((option) => option !== phrase.goal);
        expect(distractor === subtle[source], `edit level ${rank}: "${source}" tested against "${distractor}"`);
      }
expect(shown.size === Object.keys(subtle).length, `edit: only ${shown.size} of the subtle entries were drawn`);

// Brief Replay: a similar place or condition is really similar.
const similar = [
  ["in Hall A", "in Hall B"],
  ["in Studio 2", "in Studio 3"],
  ["in the courtyard", "in the garden"],
  ["in Room 12", "in Room 21"],
  ["on the terrace", "in the lobby"],
  ["on the main stage", "on the small stage"],
  ["if ten people sign up", "if twelve people sign up"],
  ["if tickets sell out", "if half the tickets sell"],
  ["unless the venue closes", "unless the team cancels"],
  ["if staff are available", "if volunteers are available"],
];
const group = (text) => similar.find((pair) => pair.includes(text));
const field = (text) => (similar.indexOf(group(text)) < 6 ? "venue" : "condition");
for (const rank of [23, 25, 27, 29])
  for (let k = 1; k <= 300; k++)
    for (let round = 0; round < G.brief.rounds; round++) {
      const p = make("brief", "en", rank, seedOf(k), round);
      for (const answer of p.answer.slice(2)) {
        const pair = group(answer);
        if (!pair) continue;
        const trap = p.choices.find(
          (choice) =>
            choice !== answer && group(choice) && field(choice) === field(answer) && !p.answer.includes(choice),
        );
        if (trap) expect(pair.includes(trap), `brief level ${rank}: "${answer}" paired with "${trap}"`);
      }
    }

// Cube Orbit: once faces start to hide, they keep hiding on later levels.
for (const rank of odd(3)) {
  let start = 0,
    end = 0,
    n = 0;
  for (let k = 1; k <= 300; k++)
    for (let round = 0; round < G.orbit.rounds; round++) {
      const p = make("orbit", "en", rank, seedOf(k), round);
      start += p.initial.indexOf(p.answer) >= 3;
      end += p.target >= 3;
      n++;
    }
  expect(start >= 0.3 * n, `orbit level ${rank}: the symbol starts hidden in ${start} of ${n}`);
  if (rank >= 13) expect(end >= 0.3 * n, `orbit level ${rank}: the symbol ends hidden in ${end} of ${n}`);
}

// Help that shows the task or its answer again. The clock marks it; an answer after it earns
// only the base points, moves no level up, sets no record and earns no badge. A miss still counts.
const P = W.PipPerformance;
for (const [reason, shown] of [
  ["replay", true],
  ["clue", true],
  ["reminder", true],
  [undefined, false],
  ["visual", false],
]) {
  const clock = P.clock("lake", () => 0);
  clock.api.assisted(reason);
  expect(!!clock.finish(true, 0).reshown === shown, `help: "${reason ?? "a preview"}" is${shown ? " not" : ""} shown again`);
}
// Reopening a question starts it again. That shows the task again only in the games whose
// question shows something and hides it before the answer: the pattern, cards, faces, motion,
// tiles, layers, rule, route, facts, spoken lines or melody the player must hold in memory.
const hiding = ["lake", "shift", "crew", "drift", "mosaic", "strata", "orders", "navigator", "brief", "relay", "queue", "dispatch", "echo"];
const hides = T.ids.filter((id) => G[id].hidesTask === true);
expect(hides.toSorted().join() === hiding.toSorted().join(), `reopen: the games that hide their task are ${hides.join(", ")}`);
expect((html.match(/\bhidesTask: true,/g) || []).length === hiding.length, "reopen: hidesTask is not a property of each game");
for (const id of T.ids) {
  const reopened = P.clock(id, () => 0, true).finish(true, 0);
  expect(reopened.assisted, `reopen: a reopened ${id} question keeps its speed bonus`);
  expect(!!reopened.reshown === hiding.includes(id), `reopen: a reopened ${id} question is ${reopened.reshown ? "" : "not "}shown again`);
}

const day = T.today(new Date(2026, 11, 15));
const help = { assisted: true, reshown: true, answerMs: 4000, readyMs: 0, studyMs: 0 };
// One set; `answer(i)` gives each round's result and measurement.
function playSet(state, id, answer) {
  const run = T.start(state, id, id);
  const points = [];
  while (run.answers.length < G[id].rounds) {
    const [ok, measurement] = answer(run.answers.length);
    points.push(T.assess(state, run, T.context(run, tFor("en")), ok, 5, measurement && { ...measurement }));
  }
  return { run, points, result: T.record(state, id, day) };
}
function chosen(id, level) {
  const state = T.profile("en");
  T.opening(state, id, "choose", level);
  return state;
}
for (const id of T.ids) {
  const right = playSet(chosen(id, 12), id, () => [true, help]);
  expect(right.points.every((p) => p === 75), `${id}: a right answer after help earns ${right.points[0]} points, not 75`);
  expect(right.result.rank === 12, `${id}: answers after help moved the level to ${right.result.rank}`);
  const wrong = playSet(chosen(id, 12), id, () => [false, help]).result.rank;
  const plain = playSet(chosen(id, 12), id, () => [false, null]).result.rank;
  expect(wrong === plain && wrong < 12, `${id}: misses after help leave level ${wrong}, plain misses ${plain}`);
}
// A flawless set with help is neither a personal best nor a badge.
{
  const state = chosen("sums", 12);
  const first = playSet(state, "sums", () => [true, null]).result;
  const helped = playSet(state, "sums", (i) => [true, i ? null : help]).result;
  const clean = playSet(state, "sums", () => [true, null]).result;
  expect(first.flawless && clean.flawless && !helped.flawless, "badge: a set with help counted as flawless");
  expect(state.skills.sums.perfect === 2, `badge: ${state.skills.sums.perfect} flawless sets counted, not 2`);
  expect(!helped.record && clean.record, "record: a set with help set a personal best");
}
// A question reopened in a game that hides nothing is an ordinary answer without the speed bonus:
// it raises the level, counts for the badge and a personal best, and moves the search for a level.
const reopened = (id) => P.clock(id, () => 4000, true).finish(true, 0);
for (const id of T.ids.filter((id) => !hiding.includes(id))) {
  const back = playSet(chosen(id, 12), id, () => [true, reopened(id)]);
  const bonus = T.unpaced(id) ? 13 : 0;
  expect(back.run.answers.every((a) => a.points === 75 + 5 * a.r + bonus), `${id}: a reopened right answer earns ${back.points[0]} points`);
  expect(back.result.rank > 12, `${id}: reopened right answers leave the level at ${back.result.rank}`);
  expect(back.result.flawless, `${id}: a set of reopened right answers is not flawless`);
}
for (const id of hiding) {
  const back = playSet(chosen(id, 12), id, () => [true, reopened(id)]);
  expect(back.result.rank === 12 && !back.result.flawless, `${id}: a reopened question that shows its task again moved the level to ${back.result.rank}`);
}
// A set of Close Read left and reopened in its third question, all right: a badge, a personal
// best and a higher level, as without leaving.
{
  const state = chosen("notes", 12);
  playSet(state, "notes", (i) => [i === 0, null]);
  const before = T.rank(state.skills.notes.rating);
  const left = playSet(state, "notes", (i) => [true, i === 2 ? reopened("notes") : null]);
  expect(left.result.flawless && state.skills.notes.perfect === 1, "notes: a set reopened once earned no badge");
  expect(left.result.record, "notes: a set reopened once set no personal best");
  expect(left.result.rank > before, `notes: a set reopened once left the level at ${left.result.rank}, from ${before}`);
}
// A personal best needs a set without help: reopening a game that hides its task is help.
{
  const state = chosen("lake", 12);
  playSet(state, "lake", (i) => [i === 0, null]);
  expect(!playSet(state, "lake", (i) => [true, i === 2 ? reopened("lake") : null]).result.record, "lake: a reopened set set a personal best");
}
// Find my level: a reopened question in a game that hides nothing climbs like any answer.
{
  const state = T.profile("en");
  T.opening(state, "sums", "find", 12);
  const run = T.start(state, "sums", "sums");
  const { level } = run.placement;
  T.assess(state, run, T.context(run, tFor("en")), true, 5, reopened("sums"));
  expect(run.placement.level > level, "sums: a reopened right answer did not move the search for a level");
}
// Find my level: a right answer after help keeps the step; a miss after help steps down.
for (const id of ["lake", "drift", "relay", "bridge", "sums"]) {
  const state = T.profile("en");
  T.opening(state, id, "find", 12);
  const run = T.start(state, id, id);
  const { level, step } = run.placement;
  T.assess(state, run, T.context(run, tFor("en")), true, 5, { ...help });
  expect(run.placement.level === level, `${id}: a right answer after help moved the search for a level`);
  T.assess(state, run, T.context(run, tFor("en")), false, 5, { ...help });
  expect(run.placement.step === step / 2, `${id}: a miss after help did not count in the search for a level`);
}
// N-Back rates a whole set: a set that passes only with help leaves the search where it was.
{
  const state = T.profile("en");
  T.opening(state, "shift", "find", 13);
  const run = T.start(state, "shift", "shift");
  const { level } = run.placement;
  while (run.answers.length < G.shift.rounds)
    T.assess(state, run, T.context(run, tFor("en")), true, 5, run.answers.length < 6 ? { ...help } : null);
  expect(run.placement.level === level, `shift: a set passed with help moved the search to ${run.placement.level}`);
}

// Speed: reopening a puzzle or opening a preview never beats the same answer timed. Turning
// speed off, and the games without a clock, keep their documented fixed half bonus.
function scored(id, seconds, { relaxed = false, reason = null, resumed = false } = {}) {
  const state = chosen(id, 10);
  state.relaxed = relaxed;
  const run = T.start(state, id, id);
  const clock = P.clock(id, () => seconds * 1000, resumed);
  if (reason !== null) clock.api.assisted(reason || undefined);
  return T.assess(state, run, T.context(run, tFor("en")), true, seconds, clock.finish(true, 0));
}
for (const id of ["reverse", "sums", "cipher"])
  for (const seconds of [3, 20, 60, 240]) {
    const timed = scored(id, seconds);
    for (const [label, how] of [
      ["reopened", { resumed: true }],
      ["preview", { reason: "" }],
      ["reopened without speed scoring", { resumed: true, relaxed: true }],
      ["preview without speed scoring", { reason: "", relaxed: true }],
    ])
      expect(scored(id, seconds, how) <= timed, `${id} at ${seconds} s: ${label} beats the timed answer`);
    expect(scored(id, seconds, { relaxed: true }) === 138, `${id}: speed scoring off is not the fixed bonus`);
  }
for (const id of ["lake", "orders", "relay"])
  for (const how of [{}, { reason: "" }, { relaxed: true }])
    expect(scored(id, 60, how) === 138, `${id}: an unpaced answer lost its fixed bonus`);
// What a reopened right answer earns at level 10: in a timed game 75 + 5 × 10 without the speed
// bonus, in a game without a clock the same as unopened with its fixed bonus, and 75 where the
// question shows its task again.
for (const id of ["reverse", "sums", "cipher", "notes", "scale"])
  for (const relaxed of [false, true]) expect(scored(id, 20, { resumed: true, relaxed }) === 125, `${id}: a reopened answer is not 125`);
for (const id of ["shiftplan", "register", "recall", "bridge"])
  expect(scored(id, 20, { resumed: true }) === scored(id, 20), `${id}: reopening an unpaced game cost points`);
for (const id of hiding) expect(scored(id, 20, { resumed: true }) === 75, `${id}: a reopened answer is not the base 75`);

// The comparison with the usual pace weighs each level by its own history: two sets with the
// same answer times compare as the usual pace, and a reopened answer never enters it.
{
  const state = chosen("scale", 3);
  const set = (ms, reopenedAt = -1) => {
    T.opening(state, "scale", "choose", 3);
    const run = T.start(state, "scale", "scale");
    while (run.answers.length < G.scale.rounds) {
      const back = run.answers.length === reopenedAt;
      const clock = P.clock("scale", () => (back ? 9000 : ms), back);
      T.assess(state, run, T.context(run, tFor("en")), true, ms / 1000, clock.finish(true, 0));
    }
    const comparison = P.compare(state, run);
    T.record(state, "scale", day);
    return comparison;
  };
  set(420);
  const same = set(420);
  const back = set(420, 2);
  expect(same.samples === 7 && Math.abs(same.delta) === 0, `compare: equal times show ${same.delta} % over ${same.samples} answers`);
  expect(back.samples === 6 && Math.abs(back.delta) === 0, `compare: a reopened answer shows ${back.delta} % over ${back.samples} answers`);
}

// The games: one Replay or Slow per question, the controls off after it, and the help marked.
const D = dom();
function round(id, rank = 9, extra) {
  const run = { id, seed: 77, initial: rank, rating: rank, answers: [], seen: [], stepped: true, entryHelp: true };
  return mount(D.window, D.document, id, run, tFor("en"), extra);
}
const off = (g, ...selectors) => selectors.every((selector) => g.$(selector)?.disabled);
{
  const plain = round("lake");
  plain.flush();
  expect(!off(plain, ".fl-again") && !off(plain, ".fl-slow"), "lake: Replay and Slow are off before any help");
  expect(!plain.measure().reshown, "lake: the first showing counts as help");
  for (const control of [".fl-again", ".fl-slow"]) {
    const g = round("lake");
    g.flush();
    g.$(control).click();
    g.flush();
    expect(off(g, ".fl-again", ".fl-slow"), `lake: ${control} leaves Replay or Slow on`);
    expect(g.measure().reshown, `lake: ${control} is not marked as help`);
  }
  const next = round("lake");
  expect(next.$(".fl-slow").getAttribute("aria-pressed") === "false", "lake: Slow carries over to the next question");
}
for (const id of ["mosaic", "strata"]) {
  const g = round(id);
  g.$(".si-begin").click();
  g.flush();
  expect(!off(g, ".si-replay"), `${id}: Replay is off before any help`);
  g.$(".si-replay").click();
  g.flush();
  expect(off(g, ".si-replay") && g.measure().reshown, `${id}: Replay can be used twice or is not marked`);
}
{
  const g = round("drift");
  g.$(".si-begin").click();
  g.flush();
  expect(!off(g, ".si-replay") && !g.measure().reshown, "drift: a plain first run counts as help");
  const r = round("drift");
  r.$(".si-begin").click();
  r.flush();
  r.$(".si-replay").click();
  expect(off(r, ".si-walk"), "drift: Step by step is offered after a Replay");
  r.$(".si-begin").click();
  r.flush();
  expect(off(r, ".si-replay") && r.measure().reshown, "drift: Replay can be used twice or is not marked");
  const w = round("drift");
  w.$(".si-walk").click();
  for (let i = 0; i < 99 && !w.$(".si-replay"); i++) {
    w.$(".si-step")?.click();
    w.flush();
  }
  expect(off(w, ".si-replay") && w.measure().reshown, "drift: Step by step is not the question's help");
}
for (const id of ["relay", "queue", "dispatch", "echo"]) {
  const plain = round(id);
  plain.$(".ear-hear").click();
  plain.flush();
  expect(!off(plain, ".ear-hear") && !plain.measure().reshown, `${id}: the first play counts as help`);
  const g = round(id);
  g.$(".ear-hear").click();
  g.flush();
  g.$(".ear-hear").click();
  g.flush();
  expect(off(g, ".ear-hear", ".ear-text", ".ear-speed"), `${id}: a second replay is possible`);
  expect(g.measure().reshown, `${id}: Replay is not marked as help`);
  const slow = round(id);
  slow.$(".ear-speed").click();
  slow.$(".ear-hear").click();
  slow.flush();
  expect(off(slow, ".ear-hear", ".ear-text") && slow.measure().reshown, `${id}: a slow play is not the help`);
  // Stopping the play that used the help opens the answers instead of a dead end.
  const stop = round(id);
  for (let i = 0; i < 4; i++) stop.$(".ear-hear").click();
  stop.flush();
  expect(!stop.$(".ear-body").hidden && stop.measure().reshown, `${id}: stopping the replay leaves no answers`);
}
{
  const orders = round("orders", 2);
  orders.$(".fd-continue").click();
  orders.$(".fd-help").click();
  expect(orders.measure().reshown, "orders: the flag rule reminder is not marked as help");
  const city = round("navigator", 2);
  for (let i = 0; i < 20 && city.$(".fd-walk"); i++) city.$(".fd-walk").click();
  city.$(".fd-help").click();
  expect(city.measure().reshown, "navigator: the map reminder is not marked as help");
  const brief = round("brief");
  brief.$(".vo-start").click();
  brief.$(".vo-reset").click();
  expect(brief.measure().reshown, "brief: Start over shows the facts again unmarked");
  const bridge = round("bridge");
  bridge.$(".vo-start").click();
  bridge.$(".vo-help").click();
  expect(bridge.measure().reshown, "bridge: Show clue is not marked as help");
}
// Restarting a set keeps the items it showed, so they do not come back at once.
{
  const state = T.profile("en");
  const run = T.start(state, "weave", "weave");
  run.seen = [...run.seen, "shown-1", "shown-2"];
  T.keepSeen(state, run);
  expect(state.skills.weave.seen.includes("shown-2"), "restart: the items a cleared set showed are forgotten");
  expect(/case "confirm": \{[^}]*T\.keepSeen/.test(html), "restart: Restart this game does not keep what was shown");
}
expect(
  /Replay, Slow, Step by step, Show clue/.test(html) && /base 75 points/.test(html),
  "help: the Adaptive training sheet does not say what help costs",
);
expect(
  /a puzzle that hides what you must remember/.test(html) && /Any other puzzle you leave and reopen/.test(html),
  "reopen: the Adaptive training sheet does not say what reopening costs",
);
expect(/G\[id\]\.hidesTask\s*\?/.test(html), "reopen: the pause sheet does not say what leaving this game costs");

if (failures.length) {
  console.error(failures.length + " unfair results:\n" + summary(failures));
  process.exit(1);
}
console.log(
  "Passed fairness checks for 11 games, the price of help in all 44 and of a reopened question in each, in three languages.",
);
