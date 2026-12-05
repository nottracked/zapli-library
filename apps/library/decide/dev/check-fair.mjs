// Checks without a browser (Node 22) that every draw of the app is fair:
//  - the rejection step: a value that would favour small results is drawn again, and n = 1 and n = 2^32 work;
//  - whole numbers below n and in a range, weighted picks (weights respected, weight 0 never drawn), shuffles (every
//    order equally likely, every place equally likely) and samples (no repeats, each entry equally likely);
//  - dice (every face equally likely, sums in range with kept dice and an added number, two dice's sums as
//    expected), the coin, numbers in a range (with and without repeats), picked names and teams (sizes differ by at
//    most one, every name exactly once, each name equally likely in each place).
// Uniform here means: a chi-square test over many draws passes at p = 1e-6, so a fair generator fails it about once
// in a million runs, and a generator off by a few percent fails it every time.
// Run: node dev/check-fair.mjs
import { createFair, fair } from "../package/js/core/fair.mjs";
import {
  DIE_SIDES,
  MAX_DICE,
  MAX_TEAMS,
  diceSum,
  drawNumbers,
  flipCoin,
  makeTeams,
  normRange,
  pickNames,
  rollDice,
  shuffleNames,
  teamsForSize,
} from "../package/js/tools/draws.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

/** The chi-square value above which a fair result has a chance below 1e-6 (Wilson–Hilferty). */
function critical(df) {
  const z = 4.753;
  const a = 2 / (9 * df);
  return df * Math.pow(1 - a + z * Math.sqrt(a), 3);
}

function chiSquare(observed, expected) {
  let x = 0;
  for (let k = 0; k < observed.length; k++) {
    if (expected[k] > 0) x += (observed[k] - expected[k]) ** 2 / expected[k];
  }
  return x;
}

let tests = 0;
function uniform(name, counts, probs) {
  tests++;
  const total = counts.reduce((a, b) => a + b, 0);
  const sumP = probs.reduce((a, b) => a + b, 0);
  const expected = probs.map((p) => (total * p) / sumP);
  const df = expected.filter((e) => e > 0).length - 1;
  const x = chiSquare(counts, expected);
  check(
    df < 1 || x < critical(df),
    `${name}: chi-square ${x.toFixed(1)} over ${df} degrees, limit ${critical(df).toFixed(1)}`,
  );
}

const even = (n) => Array.from({ length: n }, () => 1);

// ---- the rejection step, on a source the check controls
{
  const seq = [0xffffffff, 5];
  let used = 0;
  const f = createFair((words) => {
    words[0] = seq[used++];
    return words;
  });
  check(f.below(3) === 2 && used === 2, "below(3) does not draw again after a value from the uneven top");
  const f2 = createFair((words) => {
    words[0] = 0xfffffffe;
    return words;
  });
  check(f2.below(3) === 0xfffffffe % 3, "below(3) draws again for a value it can use");
  let calls = 0;
  const f3 = createFair((words) => {
    calls++;
    words[0] = 0xffffffff;
    return words;
  });
  check(f3.below(1) === 0 && calls === 0, "below(1) needs no draw");
  check(f3.below(4294967296) === 0xffffffff, "below(2^32) takes every value");
  for (const bad of [0, -1, 1.5, 2 ** 33, NaN]) {
    let threw = false;
    try {
      fair.below(bad);
    } catch (e) {
      threw = true;
    }
    check(threw, `below(${bad}) is refused`);
  }
  check(fair.weighted([0, 0]) === -1, "weighted() of only zeros is -1");
}

// ---- whole numbers
for (const n of [2, 3, 5, 6, 7, 10, 12, 20, 37, 100, 1000]) {
  const counts = new Array(n).fill(0);
  const trials = Math.max(60000, 150 * n);
  for (let k = 0; k < trials; k++) {
    const v = fair.below(n);
    if (!(v >= 0 && v < n && Number.isInteger(v))) {
      problems.push(`below(${n}) gave ${v}`);
      break;
    }
    counts[v]++;
  }
  uniform(`below(${n})`, counts, even(n));
}
{
  const counts = new Array(7).fill(0);
  for (let k = 0; k < 70000; k++) counts[fair.between(-3, 3) + 3]++;
  uniform("between(-3, 3)", counts, even(7));
}
{
  const f = fair.fraction();
  check(f >= 0 && f < 1, "fraction() is in [0, 1)");
  const counts = new Array(10).fill(0);
  for (let k = 0; k < 100000; k++) counts[Math.floor(fair.fraction() * 10)]++;
  uniform("fraction() in tenths", counts, even(10));
}

// ---- weights
for (const weights of [
  [1, 2, 3, 4],
  [100, 1, 50],
  [5, 0, 5, 0, 1],
  [1, 1],
  [7],
  [3, 97, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
]) {
  const counts = new Array(weights.length).fill(0);
  const total = weights.reduce((a, b) => a + b, 0);
  const trials = Math.max(80000, total * 600);
  for (let k = 0; k < trials; k++) counts[fair.weighted(weights)]++;
  weights.forEach((w, i) => {
    if (w === 0) check(counts[i] === 0, `weighted([${weights}]) drew an entry of weight 0`);
  });
  uniform(`weighted([${weights}])`, counts, weights);
}

// ---- shuffles and samples
{
  const perms = new Map();
  for (let k = 0; k < 60000; k++) {
    const key = fair.shuffle(["a", "b", "c"]).join("");
    perms.set(key, (perms.get(key) || 0) + 1);
  }
  check(perms.size === 6, `shuffle of three gave ${perms.size} orders`);
  uniform("shuffle of three: every order", Array.from(perms.values()), even(perms.size));
  const n = 8;
  const at = Array.from({ length: n * n }, () => 0);
  for (let k = 0; k < 64000; k++) fair.shuffle([0, 1, 2, 3, 4, 5, 6, 7]).forEach((v, place) => at[v * n + place]++);
  uniform("shuffle of eight: every entry in every place", at, even(n * n));
  const original = [1, 2, 3];
  fair.shuffle(original);
  check(original.join() === "1,2,3", "shuffle changes the list it was given");
}
{
  const n = 9;
  const k = 4;
  const seen = new Array(n).fill(0);
  const first = new Array(n).fill(0);
  for (let t = 0; t < 54000; t++) {
    const s = fair.sample([0, 1, 2, 3, 4, 5, 6, 7, 8], k);
    check(s.length === k && new Set(s).size === k, "sample() repeats an entry");
    s.forEach((v) => seen[v]++);
    first[s[0]]++;
  }
  uniform("sample(9, 4): every entry equally often", seen, even(n));
  uniform("sample(9, 4): every entry equally often first", first, even(n));
  check(fair.sample([1, 2], 5).length === 2, "sample() of more than the list gives the whole list");
  check(fair.sample([1, 2], 0).length === 0, "sample() of none gives none");
}

// ---- dice
for (const sides of DIE_SIDES) {
  const counts = new Array(sides).fill(0);
  for (let k = 0; k < Math.max(60000, sides * 4000); k++) counts[rollDice(fair, 1, sides)[0] - 1]++;
  uniform(`a die of ${sides} sides`, counts, even(sides));
  for (let count = 1; count <= MAX_DICE; count++) {
    for (const add of [-5, 0, 7]) {
      for (let k = 0; k < 400; k++) {
        const v = rollDice(fair, count, sides);
        const s = diceSum(v, add);
        check(v.length === count, `${count} dice gave ${v.length} values`);
        check(
          v.every((x) => Number.isInteger(x) && x >= 1 && x <= sides),
          `a die of ${sides} gave ${v}`,
        );
        check(s >= count + add && s <= count * sides + add, `${count}d${sides}${add} summed to ${s}, out of range`);
      }
    }
  }
}
{
  const counts = new Array(11).fill(0);
  for (let k = 0; k < 72000; k++) counts[diceSum(rollDice(fair, 2, 6)) - 2]++;
  uniform("two dice of six: the sums 2 to 12", counts, [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]);
  for (let k = 0; k < 2000; k++) {
    const before = rollDice(fair, 4, 8);
    const held = [true, false, true, false];
    const after = rollDice(fair, 4, 8, before, held);
    check(after[0] === before[0] && after[2] === before[2], "a kept die changed on a roll");
  }
  const kept = new Array(6).fill(0);
  for (let k = 0; k < 36000; k++) kept[rollDice(fair, 2, 6, [6, 6], [true, false])[1] - 1]++;
  uniform("the die not kept beside a kept one", kept, even(6));
}

// ---- the coin
{
  const counts = [0, 0];
  for (let k = 0; k < 100000; k++) counts[flipCoin(fair) === "heads" ? 0 : 1]++;
  uniform("the coin", counts, [1, 1]);
}

// ---- numbers in a range
{
  const counts = new Array(10).fill(0);
  for (let k = 0; k < 60000; k++) counts[drawNumbers(fair, 1, 10, 1, false)[0] - 1]++;
  uniform("a number from 1 to 10", counts, even(10));
  const neg = new Array(11).fill(0);
  for (let k = 0; k < 55000; k++) neg[drawNumbers(fair, 5, -5, 1, false)[0] + 5]++;
  uniform("a number from -5 to 5 (given the wrong way round)", neg, even(11));
  for (let k = 0; k < 3000; k++) {
    const v = drawNumbers(fair, 3, 9, 7, true);
    check(v.length === 7 && new Set(v).size === 7 && v.every((x) => x >= 3 && x <= 9), `seven unique of 3..9: ${v}`);
    const w = drawNumbers(fair, 1, 4, 10, true);
    check(w.length === 4 && new Set(w).size === 4, `ten unique of 1..4 should give the four: ${w}`);
    const r = drawNumbers(fair, -999999999, 999999999, 3, false);
    check(
      r.every((x) => Number.isInteger(x) && Math.abs(x) <= 999999999),
      `the widest range gave ${r}`,
    );
  }
  const firsts = new Array(6).fill(0);
  const seconds = new Array(6).fill(0);
  for (let k = 0; k < 60000; k++) {
    const v = drawNumbers(fair, 1, 6, 2, true);
    firsts[v[0] - 1]++;
    seconds[v[1] - 1]++;
  }
  uniform("two unique of 1..6: the first", firsts, even(6));
  uniform("two unique of 1..6: the second", seconds, even(6));
  const r = normRange(" 12 ", "x", 99, true);
  check(r.min === 12 && r.max === 100 && r.count === 20, `normRange of odd input: ${JSON.stringify(r)}`);
  check(normRange(5, 5, 3, true).count === 1, "a range of one number allows one draw without repeats");
}

// ---- names and teams
{
  const names = ["Ana", "Boris", "Cyril", "Dana", "Emil", "Filip", "Gréta"];
  const counts = new Array(names.length).fill(0);
  for (let k = 0; k < 70000; k++) counts[pickNames(fair, names, 1)[0]]++;
  uniform("one name of seven", counts, even(names.length));
  for (let k = 0; k < 2000; k++) {
    const p = pickNames(fair, names, 3);
    check(p.length === 3 && new Set(p).size === 3, "three names picked with a repeat");
  }
  // Each name once, as from a hat: draws never repeat until everyone had a turn.
  for (let round = 0; round < 500; round++) {
    let picked = [];
    while (picked.length < names.length) {
      const left = names.filter((n) => !picked.includes(n));
      const take = 1 + fair.below(3);
      const got = pickNames(fair, left, Math.min(take, left.length)).map((i) => left[i]);
      check(
        got.every((n) => !picked.includes(n)),
        "the hat gave a name twice",
      );
      picked = picked.concat(got);
    }
    check(new Set(picked).size === names.length, "the hat lost a name");
  }
  const order = shuffleNames(fair, names);
  check(order.slice().sort().join() === names.slice().sort().join(), "the order lost or repeated a name");

  for (let k = 0; k < 4000; k++) {
    const n = fair.between(1, 60);
    const want = fair.between(1, 14);
    const list = Array.from({ length: n }, (_, i) => `P${i}`);
    const teams = makeTeams(fair, list, want);
    const sizes = teams.map((t) => t.length);
    check(teams.length === Math.min(want, n), `${n} people in ${want} teams made ${teams.length}`);
    check(Math.max(...sizes) - Math.min(...sizes) <= 1, `team sizes ${sizes} differ by more than one`);
    const all = teams.flat();
    check(
      all.length === n && new Set(all).size === n,
      `teams of ${n} people hold ${all.length} names, ${new Set(all).size} different`,
    );
    const size = fair.between(1, 8);
    const bySize = makeTeams(fair, list, teamsForSize(n, size));
    // At most MAX_TEAMS teams: a crowd in teams of one or two gets bigger teams instead.
    check(
      Math.max(...bySize.map((t) => t.length)) <= Math.max(size, Math.ceil(n / MAX_TEAMS)),
      `teams of about ${size} have ${bySize.map((t) => t.length)}`,
    );
  }
  const inFirst = new Array(7).fill(0);
  for (let k = 0; k < 70000; k++) for (const name of makeTeams(fair, names, 3)[0]) inFirst[names.indexOf(name)]++;
  uniform("seven people in three teams: each as likely in the first team", inFirst, even(7));
  check(makeTeams(fair, [], 3).length === 1, "teams of nobody make one empty team");
}

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  console.error(`${problems.length} problems`);
  process.exit(1);
}
console.log(`fair: ok (${tests} uniformity tests, ${checks} checks)`);
