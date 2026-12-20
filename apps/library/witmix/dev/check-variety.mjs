// Variety, labels and wording: small levels have enough different puzzles, each rule label
// names what arrives on its level, time targets are within reach, and saved questions
// from earlier versions still open and can be answered.
import { gameModules, html } from "./page.mjs";

const window = gameModules();
const { PipTraining: T, PipGames: G } = window;
const languages = ["en", "sk", "cs"];
const tFor =
  (language) =>
  (...labels) =>
    labels[languages.indexOf(language)];
const seedOf = (k) => ((Math.imul(k, 2654435761) >>> 0) % 2147483646) + 1;
const odd = (from = 1, to = 29) => Array.from({ length: (to - from) / 2 + 1 }, (_, i) => from + 2 * i);
function context(id, language, rank, seed, round, extra = {}) {
  return T.context(
    { id, seed, initial: rank, rating: rank, answers: Array(round), seen: [], ...extra },
    tFor(language),
  );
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
// Distinct puzzles over many sets on one level.
function distinct(id, rank, key, seeds = 1500) {
  const keys = new Set();
  for (let k = 1; k <= seeds; k++)
    for (let round = 0; round < G[id].rounds; round++) keys.add(key(make(id, "en", rank, seedOf(k), round)));
  return keys.size;
}
const label = (id, level) => T.rules(id).find(([start]) => start === level)?.[1] ?? "";

// Enough different puzzles on the first levels.
for (const rank of odd())
  expect(distinct("ratio", rank, (p) => [p.from, p.to, p.base].join()) >= 40, `ratio level ${rank}: few recipes`);
expect(distinct("echo", 1, (p) => p.answer.join()) >= 40, "echo levels 1–2: few melodies");
expect(distinct("echo", 3, (p) => p.answer.join()) >= 80, "echo levels 3–4: few melodies");
const sums = (p) => JSON.stringify([p.weights, p.equations, p.target]);
expect(distinct("balance", 1, sums) >= 10, "balance levels 1–2: few scales");
for (const rank of [13, 25])
  expect(distinct("fold", rank, (p) => p.answer.join(), 700) >= 120, `fold level ${rank}: few answers`);
const order = (p) => p.items.join() + p.answer.join() + p.used.map((c) => c.text).join();
expect(distinct("clues", 1, order) >= 60, "clues levels 1–2: few puzzles");
const symbols = new Set();
for (const rank of odd(1, 15))
  for (let k = 1; k <= 50; k++) make("clues", "en", rank, seedOf(k), 0).items.forEach((item) => symbols.add(item));
expect(symbols.size === 5, `clues: only ${symbols.size} symbols appear before level 17`);

// A set remembers its last 30 items. The word grid, whose rounds use two words each,
// remembers 60, so a word comes back only after about 30 rounds.
for (const id of T.ids) {
  const state = T.profile("en");
  const run = T.start(state, id, id);
  const ctx = T.context(run, tFor("en"));
  for (let i = 0; i < 150; i++) ctx.seen.add("item-" + i);
  T.assess(state, run, ctx, true, 5);
  const size = id === "weave" ? 60 : 30;
  expect(run.seen.length === size, `seen: ${id} keeps ${run.seen.length} items, not ${size}`);
}
for (const level of [21, 29]) {
  const state = T.profile("en");
  const last = new Map();
  let soonest = Infinity,
    round = 0;
  for (let set = 0; set < 12; set++) {
    state.skills.weave.rating = level;
    const run = T.start(state, "weave", "weave");
    run.seed = seedOf(set + 1);
    while (run.answers.length < G.weave.rounds) {
      const ctx = T.context(run, tFor("en"));
      for (const { word } of G.weave.createPuzzle(ctx).targets) {
        if (last.has(word)) soonest = Math.min(soonest, round - last.get(word));
        last.set(word, round);
      }
      T.assess(state, run, ctx, true, 5);
      round++;
    }
    T.record(state, "weave", 21000 + set);
  }
  expect(soonest >= 30, `weave level ${level}: a word returns after ${soonest} rounds`);
}

// Wording.
expect(html.includes('t("B", "H", "H")'), "echo: the Slovak note B is H");
const lines = window.PipLines.map((line) => line[1]);
expect(
  lines.includes("Hodiny patria do modrej izby.") && !lines.some((l) => l.startsWith("Hodiny patrí")),
  "relay: Hodiny patria",
);
for (const rank of odd(1, 7))
  for (let k = 1; k <= 2000; k++)
    for (let round = 0; round < G.scale.rounds; round++) {
      const p = make("scale", "en", rank, seedOf(k), round);
      for (const side of [p.a, p.b]) expect(!/^0 \+ /.test(side.label), `scale level ${rank}: "${side.label}"`);
    }
const shapes = html.match(/\["Kosoštvorec"[^\]]+\]\s*,\s*\["Kosočtverec"[^\]]+\]/)[0];
expect(!/Šípk|Šipk/.test(shapes), "lattice: the chevrons share their name with the arrows");
expect(!html.includes("SÔL|"), "weave: SÔL is not a word");

// Each rule label names what arrives on its level.
function first(id, test, ranks = odd()) {
  return ranks.find((rank) => {
    for (let k = 1; k <= 40; k++)
      for (let round = 0; round < G[id].rounds; round++) if (test(make(id, "en", rank, seedOf(k), round))) return true;
    return false;
  });
}
expect(first("ratio", (p) => p.den === 7) === 21 && /seventh/i.test(label("ratio", 21)), "ratio: sevenths at 21");
expect(first("ratio", (p) => p.den === 10) === 27 && /tenth/i.test(label("ratio", 27)), "ratio: tenths at 27");
expect(
  first("clues", (p) => p.used.some((c) => c.kind === "G")) === 15 && /gap/i.test(label("clues", 15)),
  "clues: gaps at 15",
);
expect(
  first("clues", (p) => p.items.length === 5) === 17 && /five/i.test(label("clues", 17)),
  "clues: five symbols at 17",
);
expect(
  first("market", (p) => p.lines.length === 3) === 15 && /three items/i.test(label("market", 15)),
  "market: three items at 15",
);
expect(/coupon/i.test(label("market", 17)) && /verb/i.test(label("register", 17)), "market and register labels at 17");
expect(html.includes("[0, 1, 3, 3, 5, 6, 7, 9,"), "weave: more decoys at 11");
expect(make("planner", "en", 27, 7, 0).before === 2, "planner: an extended buffer at 27");
// Arrows start where most boards cannot be finished by elimination alone: a cell with
// one possible symbol, or a symbol with one possible cell in a row or column.
function needsArrows({ given, n }) {
  const board = given.slice();
  const cells = Array.from({ length: n }, (_, i) => i);
  const units = cells.flatMap((i) => [cells.map((j) => n * i + j), cells.map((j) => n * j + i)]);
  const fits = (c) => cells.filter((v) => units.every((u) => !u.includes(c) || u.every((x) => board[x] !== v)));
  for (let changed = true; changed;) {
    changed = false;
    for (let c = 0; c < n * n; c++) if (board[c] < 0 && fits(c).length === 1) [board[c], changed] = [fits(c)[0], true];
    for (const u of units)
      for (const v of cells) {
        const spots = u.filter((x) => board[x] < 0 && fits(x).includes(v));
        if (!u.some((x) => board[x] === v) && spots.length === 1) [board[spots[0]], changed] = [v, true];
      }
  }
  return board.includes(-1);
}
const boards = (rank) => Array.from({ length: 100 }, (_, k) => make("lattice", "en", rank, seedOf(k + 1), 0));
expect(
  boards(5).every((p) => !p.links.length && !needsArrows(p)),
  "lattice level 5: arrows that add nothing",
);
const needed = boards(7).filter((p) => p.links.length && needsArrows(p)).length;
expect(needed >= 50 && /arrow/i.test(label("lattice", 7)), `lattice level 7: arrows matter in ${needed} of 100 boards`);

// Time targets a practised adult can meet.
expect(G.premise.demand({ rank: 1 }) >= 10 && G.premise.demand({ rank: 29 }) >= 40, "premise: time targets");
expect(G.cipher.demand({ rank: 27 }) >= 100, "cipher: time target for five-symbol codes");
for (const language of languages) {
  const pace = (rank) => {
    const counts = [];
    for (let k = 1; k <= 100; k++)
      for (let round = 0; round < 5; round++) {
        const p = make("notes", language, rank, seedOf(k), round);
        counts.push((p.story + " " + p.question + " " + p.choices.join(" ")).split(/\s+/).length);
      }
    counts.sort((a, b) => a - b);
    return (counts[counts.length >> 1] * 60) / (G.notes.demand({ rank }) - 3);
  };
  const levels = odd(3).map(pace);
  expect(pace(1) <= Math.max(...levels), `notes ${language}: level 1 asks the fastest reading`);
}

// Saved questions and unfinished sets from earlier versions open and can be answered.
// They may come back as another question of the same level, but never fail.
for (const id of T.ids)
  for (const language of languages)
    for (const rank of [1, 14, 30]) {
      const seen = Array.from(
        { length: 30 },
        (_, i) => ["link.", "d", "edit-0-", "word-1-", "rt.", "copy"][i % 6] + (40 + i),
      );
      for (const kind of [{ stepped: true }, { stepped: false }, { legacy: true, stepped: false }]) {
        const t = tFor(language);
        for (let round = 0; round < G[id].rounds; round++) {
          const entry = { seed: seedOf(rank + round), rank, round, seen, language, entryHelp: rank < 4, ...kind };
          try {
            expect(G[id].createPuzzle(T.reviewContext(id, entry, t)), `${id}: a saved miss came back empty`);
          } catch (error) {
            failures.push(`${id} ${language} level ${rank} round ${round} ${JSON.stringify(kind)}: ${error.message}`);
          }
        }
        const state = T.profile(language);
        state.relaxed = true;
        const run = {
          id,
          practice: false,
          entryHelp: true,
          relaxed: true,
          seed: seedOf(rank),
          initial: rank,
          rating: rank,
          seen,
          answers: [],
          elapsed: 0,
          ...kind,
        };
        state.active[id] = run;
        try {
          while (run.answers.length < G[id].rounds) {
            const ctx = T.context(run, t);
            expect(G[id].createPuzzle(ctx), `${id}: a saved set came back empty`);
            T.assess(state, run, T.context(run, t), run.answers.length % 2 === 0, 5);
          }
          T.record(state, id, T.today(new Date(2026, 11, 15)));
        } catch (error) {
          failures.push(`${id} ${language} saved set at ${rank} ${JSON.stringify(kind)}: ${error.message}`);
        }
      }
    }

// More puzzles on the first levels of Sums, Circuit, Blind Navigator and Pack It.
const sumKey = (p) => p.signs + p.target + "/" + [...p.values].sort((a, b) => a - b).join(",");
expect(distinct("sums", 1, sumKey) >= 200, `sums levels 1–2: ${distinct("sums", 1, sumKey)} puzzles`);
const circuit = (p) => p.turns.map((_, i) => p.maskAt(i).toString(16) + p.turns[i]).join("");
expect(distinct("trail", 1, circuit) >= 50, `trail levels 1–2: ${distinct("trail", 1, circuit)} boards`);
const route = (p) => JSON.stringify(p.route.map((n) => [n.dir, n.turn, n.stride])) + p.answer.join("");
expect(distinct("navigator", 1, route) >= 12, "navigator levels 1–2: few routes");
for (const rank of [3, 5]) expect(distinct("navigator", rank, route) >= 24, `navigator level ${rank}: few routes`);
const outline = (p) => JSON.stringify([p.w, p.h, p.mask, p.pieces.map((x) => JSON.stringify(x.shape)).sort()]);
for (const [rank, least] of [
  [1, 80],
  [3, 115],
  [5, 400],
])
  expect(distinct("parcel", rank, outline) >= least, `parcel level ${rank}: ${distinct("parcel", rank, outline)} outlines`);

// Sums: one subtraction keeps the target positive; Signed arithmetic names where negatives arrive.
for (const rank of odd()) {
  let negative = 0;
  for (let k = 1; k <= 200; k++)
    for (let round = 0; round < G.sums.rounds; round++) negative += make("sums", "en", rank, seedOf(k), round).target <= 0;
  if (rank < 21 || rank >= 23) expect(!negative, `sums level ${rank}: ${negative} targets at or below zero`);
  else expect(negative > 0, `sums level ${rank}: no negative targets`);
}
expect(/Signed/.test(label("sums", 21)) && !label("sums", 19), "sums: Signed arithmetic is not labelled at 21");

// Sums: products grow step by step from Multiply first to the end, with no spike.
{
  const median = (rank) => {
    const targets = [];
    for (let k = 1; k <= 200; k++)
      for (let round = 0; round < G.sums.rounds; round++) targets.push(make("sums", "en", rank, seedOf(k), round).target);
    return targets.sort((a, b) => a - b)[targets.length >> 1];
  };
  const medians = [23, 25, 27, 29].map(median);
  expect(medians.every((m, i) => !i || m > medians[i - 1]), `sums: median targets at 23–29 are ${medians.join(", ")}`);
}

// Blind Navigator: at Avoid a closed junction the closure forces a detour.
for (const rank of [21, 23]) {
  let forced = 0,
    n = 0;
  for (let k = 1; k <= 300; k++)
    for (let round = 0; round < G.navigator.rounds; round++) {
      const p = make("navigator", "en", rank, seedOf(k), round);
      const [end, home] = [p.route.at(-1).pos, p.route[p.target].pos];
      forced += p.answer.length > Math.abs(end[0] - home[0]) + Math.abs(end[1] - home[1]);
      n++;
    }
  expect(forced >= 0.8 * n, `navigator level ${rank}: the closure forces a detour in ${forced} of ${n}`);
}

// Shift Plan: count the plans that solve a puzzle, with or without waits and the order rule.
function plans(p, { waits = true, ordered = p.ordered } = {}) {
  const move = (pos, d) => {
    const [row, col] = [Math.floor(pos / p.n) + [-1, 0, 1, 0, 0][d], (pos % p.n) + [0, 1, 0, -1, 0][d]];
    return row < 0 || col < 0 || row >= p.n || col >= p.n ? -1 : row * p.n + col;
  };
  let states = new Map([[[...p.start, +!p.gate, +!p.meet].join(), 1]]);
  for (let beat = 0; beat < p.beats; beat++) {
    const next = new Map();
    for (const [key, count] of states) {
      const [a, b, opened, handed] = key.split(",").map(Number);
      for (let da = 0; da < (waits ? 5 : 4); da++)
        for (let db = 0; db < (waits ? 5 : 4); db++) {
          const [x, y] = [move(a, da), move(b, db)];
          if (x < 0 || y < 0 || x === y || (x === b && y === a) || p.blocked.includes(x) || p.blocked.includes(y))
            continue;
          let [open, hand] = [opened, handed];
          if (p.gate && !open && [x, y].includes(p.gate[0])) {
            if (![x, y].includes(p.gate[1])) continue;
            open = 1;
          }
          if (p.meet && [x, y].includes(p.meet[0]) && [x, y].includes(p.meet[1])) {
            if (ordered && !open) continue;
            hand = 1;
          }
          next.set([x, y, open, hand].join(), (next.get([x, y, open, hand].join()) || 0) + count);
        }
    }
    states = next;
  }
  return states.get([...p.goals, 1, 1].join()) || 0;
}
for (const rank of [25, 27, 29]) {
  let binds = 0,
    n = 0;
  for (let k = 1; k <= 60; k++)
    for (let round = 0; round < G.shiftplan.rounds; round++) {
      const p = make("shiftplan", "en", rank, seedOf(k), round);
      binds += plans(p) < plans(p, { ordered: false });
      n++;
    }
  expect(binds >= 0.9 * n, `shiftplan level ${rank}: opening first decides in ${binds} of ${n} plans`);
}
{
  let wallsFirst = 0,
    waitsBefore = 0,
    waitsAt = 0;
  for (let k = 1; k <= 100; k++) {
    wallsFirst += make("shiftplan", "en", 1, seedOf(k), 0).blocked.length > 0;
    const early = make("shiftplan", "en", 3, seedOf(k), 0);
    waitsBefore += plans(early) > 0 && !plans(early, { waits: false });
    const later = make("shiftplan", "en", 5, seedOf(k), 0);
    waitsAt += plans(later) > 0 && !plans(later, { waits: false });
  }
  expect(wallsFirst === 100 && /wall/i.test(label("shiftplan", 1)), "shiftplan: walls from level 1 are not named there");
  expect(!waitsBefore && waitsAt > 0 && /Wait/.test(label("shiftplan", 5)), `shiftplan: waits needed before 5 in ${waitsBefore}, at 5 in ${waitsAt}`);
}

// Reverse: each label names the level where its change arrives.
for (const [level, text] of [
  [17, "Four steps"],
  [21, "Six machines"],
  [23, "A second copy machine"],
  [27, "Five steps"],
])
  expect(label("reverse", level) === text, `reverse: "${text}" is not the label of level ${level}`);
{
  const at = (rank) => make("reverse", "en", rank, seedOf(3), 0);
  const copies = (p) => p.tray.filter((m) => m.kind === "copy").length;
  expect(at(16).path.length === 3 && at(17).path.length === 4, "reverse: four steps do not start at 17");
  expect(at(20).tray.length === 5 && at(21).tray.length === 6, "reverse: six machines do not start at 21");
  expect(copies(at(22)) === 1 && copies(at(23)) === 2, "reverse: the second copy machine does not start at 23");
  expect(at(26).path.length === 4 && at(27).path.length === 5, "reverse: five steps do not start at 27");
}

// Standing Orders: no question asks whether 0 € covers a bill; Slovak counts its pieces.
for (const rank of odd())
  for (let k = 1; k <= 150; k++)
    for (let round = 0; round < G.orders.rounds; round++)
      for (const r of make("orders", "en", rank, seedOf(k), round).receipts)
        expect(!/^Will 0 €/.test(r.task.prompt), `orders level ${rank}: "${r.task.prompt}"`);
expect(html.includes('Aspoň ${items} ${items < 5 ? "kusy" : "kusov"}?'), "orders: Slovak kusov after 2 to 4");
expect(!html.includes('t("Pass", "Pauza", "Pauza")') && !html.includes('"Vynechaj", "Vynechat"'), "exchange: two words for a pass");
expect(html.includes("Na ktorú stenu sa dielo zmestí tak, aby zostalo najmenej voľného miesta?"), "museum: Slovak prompt");
expect(!html.includes("The host remembers 30 clues"), "words: the comment on remembered clues");

if (failures.length) {
  console.error(failures.length + " problems:\n" + summary(failures));
  process.exit(1);
}
console.log("Passed variety, labels, wording, time targets and saved questions for all 44 games.");
