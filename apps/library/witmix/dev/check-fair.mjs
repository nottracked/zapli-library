// Fair answers: no question grades a reading the player can defend, no wording gives the
// answer away, and help that shows the answer again never raises the level.
import { gameModules, html } from "./page.mjs";

const { PipTraining: T, PipGames: G } = gameModules();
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

// Help that shows the task again keeps its points but never raises the level.
const day = T.today(new Date(2026, 11, 15));
const help = { assisted: true, reshown: true, answerMs: 4000, readyMs: 0, studyMs: 0 };
for (const id of ["drift", "mosaic", "strata", "bridge"]) {
  const state = T.profile("en");
  T.opening(state, id, "choose", 12);
  const run = T.start(state, id, id);
  let points = 0;
  while (run.answers.length < G[id].rounds)
    points += T.assess(state, run, T.context(run, tFor("en")), true, 5, { ...help });
  expect(points > 0 && T.record(state, id, day).rank === 12, `${id}: answers after help raised the level`);
  const search = T.profile("en");
  T.opening(search, id, "find");
  const steps = T.start(search, id, id);
  const from = steps.placement.level;
  for (let i = 0; i < G[id].rounds; i++) T.assess(search, steps, T.context(steps, tFor("en")), true, 5, { ...help });
  expect(steps.placement.level === from, `${id}: a right answer after help moved the search for a level`);
}
for (const [reason, count] of [
  ["replay", 2],
  ["clue", 1],
])
  expect(
    (html.match(new RegExp(`perf\\?\\.assisted\\("${reason}"\\)`, "g")) ?? []).length === count,
    `help: ${reason} is not marked`,
  );
expect(
  /Replay or Show clue keeps its points/.test(html),
  "help: the Adaptive training sheet does not say what help costs",
);

if (failures.length) {
  console.error(failures.length + " unfair results:\n" + summary(failures));
  process.exit(1);
}
console.log("Passed fairness checks for 11 games in three languages.");
