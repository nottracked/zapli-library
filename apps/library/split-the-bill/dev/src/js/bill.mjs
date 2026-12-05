// The money maths of a bill. Amounts are whole minor units (cents, yen, fils), percentages are thousandths of a
// percent (12.5 % is 12500, 8.875 % is 8875), and every division is done exactly with BigInt and rounded half up, so
// nothing drifts. The parts of a split always add up to the total: the units a division leaves over go one each to
// the people whose exact share was cut the most (the earlier person first on a tie), and the result says who.

/** 100 % in thousandths of a percent. */
export const HUNDRED = 100000;

/** a × b ÷ c for whole numbers ≥ 0, rounded half up; 0 when c is 0. */
export function mulDiv(a, b, c) {
  if (!c) return 0;
  const n = BigInt(a) * BigInt(b);
  const d = BigInt(c);
  let q = n / d;
  if ((n % d) * 2n >= d) q += 1n;
  return Number(q);
}

/** A whole number ≥ 0 rounded up to a multiple of `step` (a step of 1 or less changes nothing). */
export function roundUp(value, step) {
  if (!step || step <= 1 || value <= 0) return value;
  const r = value % step;
  return r === 0 ? value : value + step - r;
}

/**
 * Shares `total` units out in proportion to `weights` (whole numbers ≥ 0): {parts, extra}. Each part is its exact
 * share rounded down; the units left over go one each to the largest remainders, the earlier person first on a tie,
 * and `extra[i]` is true for those who got one. A weight of 0 never gets a unit. All weights 0: shared equally.
 */
export function allocate(total, weights) {
  const n = weights.length;
  if (n === 0) return { parts: [], extra: [] };
  let w = weights.map((x) => BigInt(Math.max(0, Math.trunc(Number(x) || 0))));
  let sum = w.reduce((a, b) => a + b, 0n);
  if (sum === 0n) {
    w = weights.map(() => 1n);
    sum = BigInt(n);
  }
  const all = BigInt(Math.max(0, total));
  const parts = [];
  const rems = [];
  let given = 0n;
  for (let i = 0; i < n; i++) {
    const exact = all * w[i];
    parts.push(exact / sum);
    rems.push(exact % sum);
    given += exact / sum;
  }
  const left = Number(all - given);
  const order = rems.map((_, i) => i).sort((a, b) => (rems[b] > rems[a] ? 1 : rems[b] < rems[a] ? -1 : a - b));
  const extra = new Array(n).fill(false);
  for (let k = 0; k < left; k++) {
    parts[order[k]] += 1n;
    extra[order[k]] = true;
  }
  return { parts: parts.map(Number), extra };
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, Math.trunc(Number(value) || 0)));

/** The tax of the typed amount: {tax, preTax, added}. Included tax is taken out of the amount; added tax comes on top. */
export function taxOf(amount, tax) {
  if (!tax || tax.kind === "none" || !tax.value) return { tax: 0, preTax: amount, added: false };
  const included = tax.included !== false;
  if (tax.kind === "percent") {
    const rate = clamp(tax.value, 0, HUNDRED);
    if (included) {
      const preTax = mulDiv(amount, HUNDRED, HUNDRED + rate);
      return { tax: amount - preTax, preTax, added: false };
    }
    return { tax: mulDiv(amount, rate, HUNDRED), preTax: amount, added: true };
  }
  const value = Math.max(0, Math.trunc(tax.value));
  if (included) {
    const part = Math.min(value, amount);
    return { tax: part, preTax: amount - part, added: false };
  }
  return { tax: value, preTax: amount, added: true };
}

/** The steps a total or a share can be rounded up to, in the currency's major units, for its number of decimals. */
export function stepOptions(digits) {
  return digits === 0 ? ["10", "50", "100", "500", "1000"] : ["0.1", "0.5", "1", "5", "10"];
}

/** A rounding step ("0.5", "1", "100") in minor units; a step the currency cannot use falls back to its usual one. */
export function stepUnits(step, digits) {
  const options = stepOptions(digits);
  const chosen = options.includes(String(step)) ? String(step) : digits === 0 ? "100" : "1";
  const [whole, fraction = ""] = chosen.split(".");
  return Number(whole) * 10 ** digits + Number((fraction + "000").slice(0, digits) || 0);
}

/**
 * Works out a bill. `input`:
 *   digits    the currency's decimals (0, 2 or 3)
 *   amount    the bill as typed, in minor units
 *   tax       {kind: "none" | "percent" | "amount", value, included}   (percent in thousandths of a percent)
 *   service   {kind: "none" | "percent" | "amount", value}             (added on top, on the amount before tax)
 *   tip       {kind: "percent" | "amount", value}
 *   tipOn     "beforeTax" | "afterTax"
 *   rounding  {mode: "none" | "each" | "total", step}                  (step in minor units)
 *   split     "even" | "shares" | "amounts" | "items"
 *   people    [{id, shares, amount}]     (amount: their part in "amounts", null when not given)
 *   items     [{id, price, who: [person id]}]   (nobody ticked: shared by everyone)
 *   payer     a person's id or null
 * Returns the lines of the bill, each person's part and the notes the screen shows.
 */
export function computeBill(input) {
  const digits = input.digits === 0 || input.digits === 3 ? input.digits : 2;
  const people = input.people && input.people.length ? input.people : [{ id: "p1" }];
  const n = people.length;
  const ids = people.map((p) => p.id);
  const split = ["shares", "amounts", "items"].includes(input.split) ? input.split : "even";
  const typed = Math.max(0, Math.trunc(input.amount || 0));
  const notes = [];

  // Each person's part of the bill as typed (before tax added on top, service and tip): the weights of the split.
  let bases = new Array(n).fill(0);
  // What the total is shared out by: the shares themselves (so 2 shares pay exactly twice 1 share, give or take the
  // smallest coin), or each person's part of the bill in minor units for amounts and items.
  let weights = null;
  let amount = typed;
  let itemsSum = 0;
  let assigned = 0;
  if (split === "items" || split === "amounts") {
    if (split === "items") {
      for (const item of input.items || []) {
        const price = Math.max(0, Math.trunc(item.price || 0));
        if (!price) continue;
        let who = (item.who || []).map((id) => ids.indexOf(id)).filter((i) => i >= 0);
        if (!who.length) who = ids.map((_, i) => i);
        const shares = allocate(
          price,
          who.map(() => 1),
        ).parts;
        who.forEach((i, k) => (bases[i] += shares[k]));
        itemsSum += price;
      }
      assigned = itemsSum;
    } else {
      bases = people.map((p) => (p.amount === null || p.amount === undefined ? 0 : Math.max(0, Math.trunc(p.amount))));
      assigned = bases.reduce((a, b) => a + b, 0);
    }
    if (typed > 0 && assigned > typed)
      notes.push({ kind: split === "items" ? "itemsOver" : "amountsOver", by: assigned - typed });
    amount = Math.max(typed, assigned);
    const rest = amount - assigned;
    if (rest > 0 && assigned > 0) {
      let receivers = ids.map((_, i) => i);
      if (split === "amounts") {
        const unset = people
          .map((p, i) => (p.amount === null || p.amount === undefined ? i : -1))
          .filter((i) => i >= 0);
        if (unset.length) receivers = unset;
      }
      const shares = allocate(
        rest,
        receivers.map(() => 1),
      ).parts;
      receivers.forEach((i, k) => (bases[i] += shares[k]));
      notes.push({
        kind: split === "items" ? "itemsRest" : receivers.length < n ? "amountsRest" : "amountsShort",
        by: rest,
      });
    }
    if (assigned === 0)
      bases = allocate(
        amount,
        ids.map(() => 1),
      ).parts;
    weights = bases.some((b) => b > 0) ? bases : ids.map(() => 1);
  } else {
    weights = split === "shares" ? people.map((p) => clamp(p.shares ?? 1, 0, 1000)) : ids.map(() => 1);
    if (split === "shares" && weights.every((w) => w === 0)) {
      notes.push({ kind: "noShares" });
      weights = ids.map(() => 1);
    }
    bases = allocate(amount, weights).parts;
  }

  // Tax, service, tip.
  const { tax, preTax, added } = taxOf(amount, input.tax);
  const service =
    !input.service || input.service.kind === "none" || !input.service.value
      ? 0
      : input.service.kind === "percent"
        ? mulDiv(preTax, clamp(input.service.value, 0, HUNDRED), HUNDRED)
        : Math.max(0, Math.trunc(input.service.value));
  const tipBase = input.tipOn === "afterTax" ? preTax + tax : preTax;
  const tipInput = input.tip || { kind: "percent", value: 0 };
  const tip =
    tipInput.kind === "amount"
      ? Math.max(0, Math.trunc(tipInput.value || 0))
      : mulDiv(tipBase, clamp(tipInput.value, 0, 10 * HUNDRED), HUNDRED);
  const beforeTip = preTax + tax + service;
  const exact = beforeTip + tip;

  // Rounding, then each person's part.
  const mode = input.rounding && ["each", "total"].includes(input.rounding.mode) ? input.rounding.mode : "none";
  const step = mode === "none" ? 1 : Math.max(1, Math.trunc(input.rounding.step || 1));
  let pays;
  let extra;
  let total;
  if (mode === "each") {
    const exactParts = allocate(exact, weights).parts;
    pays = exactParts.map((p) => roundUp(p, step));
    extra = new Array(n).fill(false);
    total = pays.reduce((a, b) => a + b, 0);
  } else {
    total = mode === "total" ? roundUp(exact, step) : exact;
    ({ parts: pays, extra } = allocate(total, weights));
  }
  const effectiveTip = total - beforeTip;
  const parts = people.map((p, i) => ({ id: p.id, base: bases[i], pays: pays[i], extra: extra[i] }));
  const payerIndex = input.payer ? ids.indexOf(input.payer) : -1;
  const payBack =
    payerIndex >= 0
      ? parts
          .filter((_, i) => i !== payerIndex && pays[i] > 0)
          .map((p) => ({ from: p.id, to: ids[payerIndex], amount: p.pays }))
      : [];
  const low = Math.min(...pays);
  const high = Math.max(...pays);
  return {
    digits,
    split,
    amount,
    typed,
    itemsSum,
    assigned,
    tax,
    taxAdded: added,
    preTax,
    service,
    tipBase,
    tip,
    beforeTip,
    exact,
    rounding: mode,
    step,
    roundingExtra: total - exact,
    total,
    effectiveTip,
    effectiveTipRate: tipBase > 0 ? mulDiv(effectiveTip, HUNDRED, tipBase) : null,
    parts,
    each: low === high ? low : null,
    low,
    high,
    extraCount: extra.filter(Boolean).length,
    payer: payerIndex >= 0 ? ids[payerIndex] : null,
    payBack,
    owedToPayer: payBack.reduce((a, b) => a + b.amount, 0),
    notes,
  };
}
