// Checks the wheel without a browser (Node 22):
//  - reading typed and pasted lists: list marks, weights in every written form, a weight column with a heading row,
//    quotes, limits; the import samples of import-samples/; writing a list back gives the same options;
//  - slices: they fill the circle in order, each as wide as its weight, options taken out leave none;
//  - landing: for any number of options (1 to 200), any weights, options taken out, any starting turn, both
//    directions, a tap or a flick and every spin length, the spin ends with the pointer inside the slice that was
//    drawn, after at least the promised whole turns, turning one way only;
//  - over many full spins, how often each option wins follows its weight;
//  - ticks: the slice edges passed during a spin are counted right;
//  - neighbouring slices never share a colour, also across the top;
//  - taking each winner out and spinning again never repeats one and ends with every option drawn once;
//  - starter wheels follow the language with their counts, weights and order drawn, until their words are changed.
// Run: node dev/check-wheel.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { fair } from "../package/js/core/fair.mjs";
import {
  MAX_OPTIONS,
  PALETTES,
  chances,
  colourIndexes,
  edgesPassed,
  landingRotation,
  optionsText,
  parseOptions,
  planSpin,
  rotationAt,
  sliceAt,
  slicesOf,
  wantsLightText,
} from "../package/js/tools/wheel.mjs";
import { STARTERS, followEntry, followLanguage, starterOf } from "../package/js/tools/starters.mjs";
import { starterWheel } from "../package/js/tools/saved.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const TAU = Math.PI * 2;
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond && problems.length < 60) problems.push(what);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const opts = (text) => parseOptions(text).options.map((o) => [o.label, o.weight, o.out]);

// ---- reading lists
{
  check(
    same(opts("Pizza\n\n  Soup  \r\nSalad"), [
      ["Pizza", 1, false],
      ["Soup", 1, false],
      ["Salad", 1, false],
    ]),
    "plain lines",
  );
  check(
    same(opts("- Pizza\n* Soup\n• Salad\n1. Curry\n2) Noodles\n[ ] Tea\n[x] Cake\n+ Rice"), [
      ["Pizza", 1, false],
      ["Soup", 1, false],
      ["Salad", 1, false],
      ["Curry", 1, false],
      ["Noodles", 1, false],
      ["Tea", 1, false],
      ["Cake", 1, false],
      ["Rice", 1, false],
    ]),
    `list marks: ${JSON.stringify(opts("- Pizza\n* Soup\n• Salad\n1. Curry\n2) Noodles\n[ ] Tea\n[x] Cake\n+ Rice"))}`,
  );
  check(
    same(opts("3 friends\n10 pins down"), [
      ["3 friends", 1, false],
      ["10 pins down", 1, false],
    ]),
    "a number that starts a name stays",
  );
  check(
    same(opts("Pizza ×3\nSoup*2\nSalad x4\nBox3\nTea X 2"), [
      ["Pizza", 3, false],
      ["Soup", 2, false],
      ["Salad", 4, false],
      ["Box3", 1, false],
      ["Tea", 2, false],
    ]),
    `weights: ${JSON.stringify(opts("Pizza ×3\nSoup*2\nSalad x4\nBox3\nTea X 2"))}`,
  );
  check(
    same(opts("Option,Weight\nPizza,3\nSoup;2\nSalad\t5\nCake, 1.6\nTea,0"), [
      ["Pizza", 3, false],
      ["Soup", 2, false],
      ["Salad", 5, false],
      ["Cake", 2, false],
      ["Tea", 1, true],
    ]),
    `a weight column: ${JSON.stringify(opts("Option,Weight\nPizza,3\nSoup;2\nSalad\t5\nCake, 1.6\nTea,0"))}`,
  );
  check(
    same(opts('"Salt, pepper",2\n"Say ""hi"""'), [
      ["Salt, pepper", 2, false],
      ['Say "hi"', 1, false],
    ]),
    "quotes",
  );
  check(
    same(opts("Salt, pepper\nRoom, 12b"), [
      ["Salt, pepper", 1, false],
      ["Room, 12b", 1, false],
    ]),
    "a comma inside a name",
  );
  check(same(opts("Pizza ×500"), [["Pizza", 100, false]]), "a weight above 100 is cut to 100");
  const long = "x".repeat(200);
  check(parseOptions(long).options[0].label.length === 80, "a long label is cut to 80 characters");
  const many = Array.from({ length: 230 }, (_, i) => `Option ${i + 1}`).join("\n");
  const r = parseOptions(many);
  check(
    r.options.length === MAX_OPTIONS && r.dropped === 30,
    `230 options: ${r.options.length} kept, ${r.dropped} dropped`,
  );
  check(
    parseOptions("").options.length === 0 && parseOptions("\n \n").options.length === 0,
    "an empty text has no options",
  );

  const sample = (f) => readFileSync(join(here, "..", "import-samples", f), "utf8");
  check(
    same(opts(sample("options-plain.txt")), [
      ["Pizza", 1, false],
      ["Soup", 1, false],
      ["Salad", 1, false],
      ["Noodles", 1, false],
      ["Pancakes", 1, false],
      ["Something new", 2, false],
      ["Curry", 1, false],
    ]),
    `import-samples/options-plain.txt: ${JSON.stringify(opts(sample("options-plain.txt")))}`,
  );
  check(
    same(opts(sample("options-weights.csv")), [
      ["Salt, pepper and chips", 2, false],
      ["Pizza", 3, false],
      ["Soup", 1, false],
      ["Salad", 1, true],
      ["Noodles", 2, false],
    ]),
    `import-samples/options-weights.csv: ${JSON.stringify(opts(sample("options-weights.csv")))}`,
  );
  check(
    same(opts(sample("options-semicolon.csv")), [
      ["Pizza", 3, false],
      ["Soup", 1, false],
      ["Salad", 2, false],
    ]),
    `import-samples/options-semicolon.csv: ${JSON.stringify(opts(sample("options-semicolon.csv")))}`,
  );

  // Writing a list back and reading it again keeps every label and weight.
  const words = [
    "Pizza",
    "Box x2",
    "Room, 3",
    "Salt, pepper",
    "Tea*",
    "A ×",
    "Café au lait",
    "3 friends",
    "x5",
    "Ďalší",
  ];
  for (let k = 0; k < 500; k++) {
    const list = [];
    const n = 1 + fair.below(12);
    for (let i = 0; i < n; i++) {
      list.push({
        label: `${words[fair.below(words.length)]}${fair.below(3) ? "" : ` ${i}`}`,
        weight: 1 + fair.below(100),
        out: false,
      });
    }
    const back = parseOptions(optionsText(list)).options;
    check(
      same(
        back.map((o) => [o.label, o.weight]),
        list.map((o) => [o.label, o.weight]),
      ),
      `round trip: ${JSON.stringify(list)} came back as ${JSON.stringify(back)}`,
    );
  }
}

// ---- random wheels
function randomWheel(n) {
  const options = [];
  const style = fair.below(3); // even, light weights, wild weights
  for (let i = 0; i < n; i++) {
    const weight = style === 0 ? 1 : style === 1 ? 1 + fair.below(4) : 1 + fair.below(100);
    options.push({ label: `O${i}`, weight, out: n > 1 && fair.below(6) === 0 });
  }
  if (options.every((o) => o.out)) options[0].out = false;
  return options;
}

// ---- slices
for (let k = 0; k < 400; k++) {
  const options = randomWheel(1 + fair.below(MAX_OPTIONS));
  const slices = slicesOf(options);
  const live = options.filter((o) => !o.out);
  const total = live.reduce((a, o) => a + o.weight, 0);
  check(slices.length === live.length, "one slice for each option on the wheel");
  check(slices[0].start === 0 && slices[slices.length - 1].end === 1, "the slices do not fill the circle");
  for (let s = 0; s < slices.length; s++) {
    if (s > 0) check(slices[s].start === slices[s - 1].end, "a gap or an overlap between slices");
    const want = options[slices[s].i].weight / total;
    check(Math.abs(slices[s].end - slices[s].start - want) < 1e-9, "a slice is not as wide as its weight");
    check(!options[slices[s].i].out, "an option taken out has a slice");
  }
  const ch = chances(options);
  check(
    Math.abs(ch.filter((x) => x !== null).reduce((a, b) => a + b, 0) - 100) < 1e-9,
    "the chances do not add up to 100 %",
  );
}

// ---- landing on the option drawn
let spins = 0;
const counts = { even: 0 };
for (let n = 1; n <= MAX_OPTIONS; n += n < 30 ? 1 : 7) {
  for (let rep = 0; rep < 12; rep++) {
    const options = randomWheel(n);
    const slices = slicesOf(options);
    for (let d = 0; d < 6; d++) {
      const k = fair.weighted(slices.map((s) => options[s.i].weight));
      const f = [0.12, 0.88][d] ?? 0.12 + 0.76 * fair.fraction();
      const from = (fair.fraction() - 0.5) * 2000;
      const dir = fair.below(2) ? 1 : -1;
      const base = [1.2, 3, 5, 8][fair.below(4)];
      const speed = fair.below(2) ? 0 : 3 + fair.fraction() * 37;
      const minTurns = fair.below(2) ? 1 : 2;
      const plan = planSpin({ from, slice: slices[k], f, base, speed, dir, minTurns });
      spins++;
      const end = rotationAt(plan, plan.duration);
      check(end === plan.to, "the spin does not end exactly at its planned turn");
      check(
        sliceAt(slices, end) === k,
        `${n} options: the spin stopped on slice ${sliceAt(slices, end)}, drawn was ${k}`,
      );
      check(sliceAt(slices, rotationAt(plan, plan.duration + 500)) === k, "the wheel moves after its spin");
      check(Math.sign(plan.to - plan.from) === dir, "the spin turns the wrong way");
      check(
        Math.abs(plan.to - plan.from) >= minTurns * TAU - 1e-9,
        "the spin turns less than the whole turns promised",
      );
      check(rotationAt(plan, 0) === from, "the spin does not start where the wheel stands");
      if (speed > 0) {
        check(
          plan.duration >= base * 550 - 1 && plan.duration <= base * 1700 + 1,
          `a flick's spin lasts ${plan.duration} ms`,
        );
      } else check(plan.duration === Math.round(base * 1000), "a tap's spin does not last the chosen length");
      let prev = from;
      for (let s = 1; s <= 40; s++) {
        const r = rotationAt(plan, (plan.duration * s) / 40);
        check((r - prev) * dir >= -1e-9, "the wheel turns back during a spin");
        prev = r;
      }
    }
  }
}
// Edges of the tiniest slice, and a turn landing exactly on a boundary of the circle.
{
  const options = Array.from({ length: MAX_OPTIONS }, (_, i) => ({
    label: `O${i}`,
    weight: i === 77 ? 1 : 100,
    out: false,
  }));
  const slices = slicesOf(options);
  const k = slices.findIndex((s) => s.i === 77);
  for (const f of [0.12, 0.5, 0.88]) {
    for (const from of [0, -0, 1e-12, TAU, -TAU * 3, 123.456]) {
      for (const dir of [1, -1]) {
        const to = landingRotation(from, slices[k], f, 3, dir);
        check(sliceAt(slices, to) === k, `the tiniest slice missed at f ${f}, from ${from}, direction ${dir}`);
      }
    }
  }
}

// ---- how often each option wins over whole spins
{
  const options = [
    { label: "A", weight: 1, out: false },
    { label: "B", weight: 3, out: false },
    { label: "C", weight: 1, out: true },
    { label: "D", weight: 6, out: false },
  ];
  const slices = slicesOf(options);
  const wins = [0, 0, 0, 0];
  let rot = 0;
  for (let k = 0; k < 50000; k++) {
    const d = fair.weighted(slices.map((s) => options[s.i].weight));
    const plan = planSpin({ from: rot, slice: slices[d], f: 0.12 + 0.76 * fair.fraction(), base: 3 });
    rot = rotationAt(plan, plan.duration);
    wins[slices[sliceAt(slices, rot)].i]++;
  }
  check(wins[2] === 0, "an option taken out won");
  const expected = [1, 3, 0, 6].map((w) => (50000 * w) / 10);
  let x = 0;
  for (const i of [0, 1, 3]) x += (wins[i] - expected[i]) ** 2 / expected[i];
  check(x < 27.6, `wins over 50,000 spins do not follow the weights: ${wins} (chi-square ${x.toFixed(1)})`);
}

// ---- ticks
{
  const four = slicesOf([1, 1, 1, 1].map((w, i) => ({ label: `${i}`, weight: w, out: false })));
  check(edgesPassed(four, 0.1, 0.1 + TAU) === 4, "a whole turn of four slices passes four edges");
  check(edgesPassed(four, 0.1, 0.1 - TAU) === 4, "a whole turn back passes four edges");
  check(edgesPassed(four, 0.1, 0.2) === 0, "a small turn inside a slice passes no edge");
  check(
    edgesPassed(slicesOf([{ label: "x", weight: 1, out: false }]), 0, 50) === 0,
    "a wheel of one option has no edges",
  );
  for (let k = 0; k < 200; k++) {
    const options = randomWheel(2 + fair.below(40));
    const slices = slicesOf(options);
    const plan = planSpin({ from: fair.fraction() * 10, slice: slices[0], f: 0.5, base: 2 });
    let sum = 0;
    let prev = plan.from;
    for (let s = 1; s <= 300; s++) {
      const r = rotationAt(plan, (plan.duration * s) / 300);
      sum += edgesPassed(slices, prev, r);
      prev = r;
    }
    check(sum === edgesPassed(slices, plan.from, plan.to), "edges counted frame by frame differ from the whole spin's");
  }
}

// ---- colours
for (let n = 2; n <= MAX_OPTIONS; n++) {
  for (const p of PALETTES) {
    const c = colourIndexes(n, p.colors.length);
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      if (n > 2 || i === 0) check(c[i] !== c[next], `${n} options: slices ${i} and ${next} share a colour`);
    }
  }
}
for (const p of PALETTES) for (const c of p.colors) check(typeof wantsLightText(c) === "boolean", `colour ${c}`);

// ---- taking each winner out
for (let round = 0; round < 1500; round++) {
  const n = 1 + fair.below(40);
  const options = Array.from({ length: n }, (_, i) => ({ label: `P${i}`, weight: 1 + fair.below(9), out: false }));
  const drawn = [];
  let rot = fair.fraction() * 100;
  for (;;) {
    const slices = slicesOf(options);
    if (!slices.length) break;
    const k = fair.weighted(slices.map((s) => options[s.i].weight));
    const plan = planSpin({ from: rot, slice: slices[k], f: 0.12 + 0.76 * fair.fraction(), base: 1.2, minTurns: 1 });
    rot = plan.to;
    const i = slices[sliceAt(slices, rot)].i;
    check(!options[i].out, "a winner taken out came up again");
    options[i].out = true;
    drawn.push(i);
  }
  check(drawn.length === n && new Set(drawn).size === n, `drawing an order of ${n} gave ${drawn.length} draws`);
}

// ---- starter wheels follow the language until the person changes their words
{
  const w = starterWheel(fair, STARTERS.en[0]);
  w.wins = Object.assign(Object.create(null), { Yes: 3, No: 1 });
  w.drawn = ["No"];
  w.options[0].weight = 2;
  w.options[1].out = true;
  check(starterOf(w) === 0 && !followLanguage(w, "en"), "an English starter changed in English");
  check(followLanguage(w, "sk") && w.name === "Áno alebo nie", `the starter in Slovak is "${w.name}"`);
  check(
    same(
      w.options.map((o) => [o.label, o.weight, o.out]),
      [
        ["Áno", 2, false],
        ["Nie", 1, true],
      ],
    ),
    `its options in Slovak: ${JSON.stringify(w.options)}`,
  );
  check(same({ ...w.wins }, { Áno: 3, Nie: 1 }) && same(w.drawn, ["Nie"]), "the counts or the order did not follow");
  check(
    followLanguage(w, "cs") &&
      w.name === "Ano, nebo ne" &&
      same({ ...w.wins }, { Ano: 3, Ne: 1 }) &&
      same(w.drawn, ["Ne"]),
    "Czech starter counts and order",
  );
  check(followLanguage(w, "en") && w.name === "Yes or no" && w.options[1].label === "No", "back to English");
  STARTERS.en.forEach((s, k) => {
    const x = starterWheel(fair, s);
    check(followLanguage(x, "cs") && starterOf(x) === k && x.name === STARTERS.cs[k].name, `starter ${k} in Czech`);
    check(followLanguage(x, "sk") && starterOf(x) === k && x.name === STARTERS.sk[k].name, `starter ${k} in Slovak`);
  });
  const edited = starterWheel(fair, STARTERS.en[1]);
  edited.options[2].label = "Sushi";
  check(!followLanguage(edited, "sk") && edited.name === "What to eat", "a wheel with an option changed followed");
  const renamed = starterWheel(fair, STARTERS.en[0]);
  renamed.name = "Coffee?";
  check(!followLanguage(renamed, "sk") && renamed.options[0].label === "Yes", "a renamed wheel followed");
  const added = starterWheel(fair, STARTERS.sk[0]);
  added.options.push({ label: "Možno", weight: 1, out: false });
  check(!followLanguage(added, "en") && added.name === "Áno alebo nie", "a wheel with an option added followed");
}

// ---- history entries of starter wheels follow the language with them, so one wheel is never listed twice
{
  const yes = { at: 1, tool: "wheel", title: "Yes or no", text: "Yes", detail: "" };
  check(
    followEntry(yes, "sk", [starterWheel(fair, STARTERS.sk[0])]) && yes.title === "Áno alebo nie" && yes.text === "Áno",
    `an entry of an unchanged starter in Slovak: ${JSON.stringify(yes)}`,
  );
  check(!followEntry(yes, "sk", []), "an entry already in Slovak changed again");
  check(
    followEntry(yes, "en", [starterWheel(fair, STARTERS.en[0])]) && yes.title === "Yes or no" && yes.text === "Yes",
    `an entry back in English: ${JSON.stringify(yes)}`,
  );
  const edited = starterWheel(fair, STARTERS.en[0]);
  edited.options.push({ label: "Maybe", weight: 1, out: false });
  const kept = { tool: "wheel", title: "Yes or no", text: "No" };
  check(!followEntry(kept, "sk", [edited]) && kept.title === "Yes or no", "an entry of a changed wheel followed");
  const own = { tool: "wheel", title: "Yes or no", text: "Maybe" };
  check(!followEntry(own, "sk", []) && own.text === "Maybe", "an entry with a result the starter lacks followed");
  const dice = { tool: "dice", title: "Yes or no", text: "Yes" };
  check(!followEntry(dice, "sk", []) && dice.title === "Yes or no", "another tool's entry followed");
  const gone = { tool: "wheel", title: "Chores", text: "Dishes" };
  check(followEntry(gone, "sk", []) && gone.title === "Domáce práce" && gone.text === "Riad", "a deleted starter's");
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`wheel: ok (${spins} spins landed, ${checks} checks)`);
