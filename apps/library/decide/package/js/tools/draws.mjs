// The draws of the other tools, without drawing anything on screen: dice, a coin, numbers in a range, names from a
// list and teams. Each takes the generator as its first argument (js/core/fair.mjs), so the checks can count them.

export const DIE_SIDES = [4, 6, 8, 10, 12, 20];
export const MAX_DICE = 6;
export const MAX_NUMBERS = 20;
export const RANGE_LIMIT = 999999999;
export const MAX_TEAMS = 50;

/** Dice of `sides` faces: kept values stay (`held[k]` true), the others are rolled. Returns the values. */
export function rollDice(fair, count, sides, values = [], held = []) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const keep = held[k] && Number.isInteger(values[k]) && values[k] >= 1 && values[k] <= sides;
    out.push(keep ? values[k] : 1 + fair.below(sides));
  }
  return out;
}

/** The total of dice values plus a fixed number added to it. */
export function diceSum(values, add = 0) {
  return values.reduce((a, b) => a + b, 0) + add;
}

/** "heads" or "tails", each half the time. */
export function flipCoin(fair) {
  return fair.below(2) === 0 ? "heads" : "tails";
}

/** A range put in order and inside the limits; `count` cut to what a range without repeats can give. */
export function normRange(min, max, count, unique) {
  let a = Math.trunc(Number(min));
  let b = Math.trunc(Number(max));
  if (!Number.isFinite(a)) a = 1;
  if (!Number.isFinite(b)) b = 100;
  a = Math.max(-RANGE_LIMIT, Math.min(RANGE_LIMIT, a));
  b = Math.max(-RANGE_LIMIT, Math.min(RANGE_LIMIT, b));
  if (a > b) [a, b] = [b, a];
  let n = Math.trunc(Number(count));
  if (!Number.isFinite(n) || n < 1) n = 1;
  n = Math.min(MAX_NUMBERS, n);
  if (unique) n = Math.min(n, b - a + 1);
  return { min: a, max: b, count: n, unique: Boolean(unique) };
}

/** `count` whole numbers from min to max; with `unique` no number twice. */
export function drawNumbers(fair, min, max, count, unique) {
  const r = normRange(min, max, count, unique);
  const out = [];
  const seen = new Set();
  while (out.length < r.count) {
    const v = fair.between(r.min, r.max);
    if (r.unique && seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

/** Names from a list: blank lines dropped, spaces tidied, at most 200 of 60 characters. */
export function cleanNames(text) {
  const out = [];
  for (const raw of String(text || "").split(/\r\n|\r|\n/)) {
    const name = Array.from(
      raw
        .replace(/^\s*(?:[-*•·◦‣▪–—+]\s+|\d{1,3}[.)]\s+)/, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
      .slice(0, 60)
      .join("");
    if (name) out.push(name);
    if (out.length >= 200) break;
  }
  return out;
}

/** The places of `k` names drawn from a list without repeats (all of them when the list is shorter). */
export function pickNames(fair, names, k) {
  return fair.sample(
    names.map((n, i) => i),
    k,
  );
}

/** The whole list in a random order. */
export function shuffleNames(fair, names) {
  return fair.shuffle(names);
}

/** Splits names into `k` teams by dealing a shuffled list in turn: team sizes differ by at most one. */
export function makeTeams(fair, names, k) {
  const n = Math.max(1, Math.min(k, names.length || 1, MAX_TEAMS));
  const teams = Array.from({ length: n }, () => []);
  fair.shuffle(names).forEach((name, i) => teams[i % n].push(name));
  return teams;
}

/** How many teams make teams of about `size` people (at least one, never more than people). */
export function teamsForSize(people, size) {
  const s = Math.max(1, Math.trunc(size) || 1);
  return Math.max(1, Math.min(MAX_TEAMS, Math.ceil(people / s)));
}
