// Development only (not shipped): checks the app's logic in Node, without a browser.
//
//   node dev/check-logic.mjs
//
// The money maths on many bills (even and uneven splits, items with shared dishes, tax in the bill and on top, the
// tip before and after tax, every rounding rule, currencies with 0, 2 and 3 decimals, and thousands of random bills
// whose parts must always add up to the total), the number pad's rules, the region defaults, money formats, drafts
// and saved bills, the share text, and the store: saving, deleting and restoring bills, remembered names, the bill on
// the screen across a restart, inside Zapli (a stand-in for its data bridge) and in a plain browser.

import assert from "node:assert/strict";
import { allocate, computeBill, HUNDRED, mulDiv, roundUp, stepOptions, stepUnits, taxOf } from "./src/js/bill.mjs";
import { billRecord, compute, decimalText, fitText, newDraft, normalize, readBill, toInput } from "./src/js/draft.mjs";
import { currencyDigits, formatMoney, formatPercent } from "./src/js/format.mjs";
import { fitPlan } from "./src/js/fit.mjs";
import { display, fromUnits, press, toUnits } from "./src/js/pad.mjs";
import { currencyOfRegion, regionOf, tipDefaults } from "./src/js/regions.mjs";
import { sampleBills, sampleDrafts } from "./src/js/sample.mjs";
import { Store, seed } from "./src/js/store.mjs";
import { summaryText } from "./src/js/summary.mjs";
import { parsePresets } from "./src/js/screens/settings.mjs";
import { translator, pickLanguage } from "./src/js/i18n.mjs";

let checks = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    checks++;
  } catch (error) {
    failures.push(name + ": " + (error && error.message));
  }
}
async function checkAsync(name, fn) {
  try {
    await fn();
    checks++;
  } catch (error) {
    failures.push(name + ": " + (error && error.message));
  }
}

const pct = (n) => Math.round(n * 1000);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const people = (n, extra = () => ({})) =>
  Array.from({ length: n }, (_, i) => ({ id: "p" + (i + 1), shares: 1, amount: null, ...extra(i) }));
const bill = (over) =>
  computeBill({
    digits: 2,
    amount: 0,
    tip: { kind: "percent", value: 0 },
    tipOn: "beforeTax",
    rounding: { mode: "none", step: 100 },
    split: "even",
    people: people(1),
    items: [],
    payer: null,
    ...over,
  });
const pays = (r) => r.parts.map((p) => p.pays);

// ---------------------------------------------------------------- whole-number helpers

check("mulDiv rounds half up", () => {
  assert.equal(mulDiv(8640, 10000, HUNDRED), 864);
  assert.equal(mulDiv(2370, 5000, HUNDRED), 119); // 118.5 → 119
  assert.equal(mulDiv(5000, 8875, HUNDRED), 444); // 443.75 → 444
  assert.equal(mulDiv(1, 1, 0), 0);
  assert.equal(mulDiv(9007199254740, 100000, 100000), 9007199254740);
});

check("roundUp to a step", () => {
  assert.equal(roundUp(9504, 100), 9600);
  assert.equal(roundUp(9600, 100), 9600);
  assert.equal(roundUp(9504, 1), 9504);
  assert.equal(roundUp(0, 500), 0);
  assert.equal(roundUp(9504, 10), 9510);
});

check("allocate shares out every unit, the largest remainders first, earlier people on a tie", () => {
  assert.deepEqual(allocate(10000, [1, 1, 1]).parts, [3334, 3333, 3333]);
  assert.deepEqual(allocate(10000, [1, 1, 1]).extra, [true, false, false]);
  assert.deepEqual(allocate(10001, [1, 1, 1]).parts, [3334, 3334, 3333]);
  assert.deepEqual(allocate(100, [0, 1]).parts, [0, 100]);
  assert.deepEqual(allocate(100, [0, 0]).parts, [50, 50]);
  assert.deepEqual(allocate(7, [2, 1, 2, 1]).parts, [3, 1, 2, 1]);
  assert.deepEqual(allocate(0, [1, 2]).parts, [0, 0]);
  assert.deepEqual(allocate(5, []).parts, []);
});

check("tax in the bill and on top", () => {
  assert.deepEqual(taxOf(12000, { kind: "percent", value: pct(20), included: true }), {
    tax: 2000,
    preTax: 10000,
    added: false,
  });
  assert.deepEqual(taxOf(5000, { kind: "percent", value: pct(8.875), included: false }), {
    tax: 444,
    preTax: 5000,
    added: true,
  });
  assert.deepEqual(taxOf(4000, { kind: "amount", value: 350, included: false }), {
    tax: 350,
    preTax: 4000,
    added: true,
  });
  assert.deepEqual(taxOf(300, { kind: "amount", value: 500, included: true }), { tax: 300, preTax: 0, added: false });
  assert.deepEqual(taxOf(1000, { kind: "none", value: 0 }), { tax: 0, preTax: 1000, added: false });
});

check("rounding steps for 0, 2 and 3 decimals", () => {
  assert.deepEqual(stepOptions(2), ["0.1", "0.5", "1", "5", "10"]);
  assert.deepEqual(stepOptions(0), ["10", "50", "100", "500", "1000"]);
  assert.equal(stepUnits("0.5", 2), 50);
  assert.equal(stepUnits("1", 2), 100);
  assert.equal(stepUnits("10", 2), 1000);
  assert.equal(stepUnits("1", 3), 1000);
  assert.equal(stepUnits("0.1", 3), 100);
  assert.equal(stepUnits("100", 0), 100);
  assert.equal(stepUnits("0.5", 0), 100); // a step yen cannot use: the usual one
  assert.equal(stepUnits("1000", 2), 100);
});

// ---------------------------------------------------------------- bills worked out by hand

check("even: 86.40 for 4 with 10 % before tax", () => {
  const r = bill({ amount: 8640, tip: { kind: "percent", value: pct(10) }, people: people(4) });
  assert.equal(r.tip, 864);
  assert.equal(r.total, 9504);
  assert.deepEqual(pays(r), [2376, 2376, 2376, 2376]);
  assert.equal(r.each, 2376);
  assert.equal(r.effectiveTipRate, pct(10));
  assert.equal(r.extraCount, 0);
});

check("even with pennies: 100.00 for 3", () => {
  const r = bill({ amount: 10000, people: people(3) });
  assert.deepEqual(pays(r), [3334, 3333, 3333]);
  assert.equal(r.each, null);
  assert.equal(r.low, 3333);
  assert.equal(r.high, 3334);
  assert.equal(r.extraCount, 1);
});

check("tax in the bill, tip on the amount before tax", () => {
  const r = bill({
    amount: 12000,
    tax: { kind: "percent", value: pct(20), included: true },
    tip: { kind: "percent", value: pct(10) },
  });
  assert.equal(r.preTax, 10000);
  assert.equal(r.tax, 2000);
  assert.equal(r.tip, 1000);
  assert.equal(r.total, 13000);
});

check("tax in the bill, tip on the amount with tax", () => {
  const r = bill({
    amount: 12000,
    tax: { kind: "percent", value: pct(20), included: true },
    tip: { kind: "percent", value: pct(10) },
    tipOn: "afterTax",
  });
  assert.equal(r.tipBase, 12000);
  assert.equal(r.tip, 1200);
  assert.equal(r.total, 13200);
});

check("sales tax on top at 8.875 %, 20 % tip before tax, 2 people", () => {
  const r = bill({
    amount: 5000,
    tax: { kind: "percent", value: 8875, included: false },
    tip: { kind: "percent", value: pct(20) },
    people: people(2),
  });
  assert.equal(r.tax, 444);
  assert.equal(r.taxAdded, true);
  assert.equal(r.tip, 1000);
  assert.equal(r.total, 6444);
  assert.deepEqual(pays(r), [3222, 3222]);
});

check("sales tax on top, tip after tax", () => {
  const r = bill({
    amount: 5000,
    tax: { kind: "percent", value: 8875, included: false },
    tip: { kind: "percent", value: pct(20) },
    tipOn: "afterTax",
  });
  assert.equal(r.tipBase, 5444);
  assert.equal(r.tip, 1089); // 1088.8
  assert.equal(r.total, 6533);
});

check("tax as an amount on top", () => {
  const r = bill({ amount: 4000, tax: { kind: "amount", value: 350, included: false } });
  assert.equal(r.beforeTip, 4350);
  assert.equal(r.total, 4350);
});

check("service charge on the amount before tax, added on top", () => {
  const r = bill({
    amount: 12000,
    tax: { kind: "percent", value: pct(20), included: true },
    service: { kind: "percent", value: pct(10) },
    tip: { kind: "percent", value: pct(10) },
  });
  assert.equal(r.service, 1000);
  assert.equal(r.tip, 1000);
  assert.equal(r.total, 14000);
  const fixed = bill({ amount: 5000, service: { kind: "amount", value: 250 } });
  assert.equal(fixed.total, 5250);
});

check("tip as an amount", () => {
  const r = bill({ amount: 4210, tip: { kind: "amount", value: 500 }, people: people(2) });
  assert.equal(r.tip, 500);
  assert.equal(r.total, 4710);
  assert.equal(r.effectiveTipRate, mulDiv(500, HUNDRED, 4210));
});

check("round each share up to 1", () => {
  const r = bill({
    amount: 8640,
    tip: { kind: "percent", value: pct(10) },
    people: people(4),
    rounding: { mode: "each", step: 100 },
  });
  assert.deepEqual(pays(r), [2400, 2400, 2400, 2400]);
  assert.equal(r.total, 9600);
  assert.equal(r.roundingExtra, 96);
  assert.equal(r.effectiveTip, 960);
  assert.equal(r.effectiveTipRate, 11111);
});

check("round the total up to 5", () => {
  const r = bill({
    amount: 8640,
    tip: { kind: "percent", value: pct(10) },
    people: people(4),
    rounding: { mode: "total", step: 500 },
  });
  assert.equal(r.total, 10000);
  assert.deepEqual(pays(r), [2500, 2500, 2500, 2500]);
});

check("round the total up to 0.10, pennies shared fairly", () => {
  const r = bill({
    amount: 8640,
    tip: { kind: "percent", value: pct(10) },
    people: people(4),
    rounding: { mode: "total", step: 10 },
  });
  assert.equal(r.total, 9510);
  assert.deepEqual(pays(r), [2378, 2378, 2377, 2377]);
  assert.equal(r.extraCount, 2);
});

check("a total already on the step is not raised", () => {
  const r = bill({ amount: 9000, tip: { kind: "percent", value: pct(10) }, rounding: { mode: "total", step: 100 } });
  assert.equal(r.total, 9900);
  assert.equal(r.roundingExtra, 0);
});

check("yen (0 decimals): 4580 for 3 with 10 %, then each up to 100", () => {
  const r = bill({ digits: 0, amount: 4580, tip: { kind: "percent", value: pct(10) }, people: people(3) });
  assert.equal(r.tip, 458);
  assert.equal(r.total, 5038);
  assert.deepEqual(pays(r), [1680, 1679, 1679]);
  const up = bill({
    digits: 0,
    amount: 4580,
    tip: { kind: "percent", value: pct(10) },
    people: people(3),
    rounding: { mode: "each", step: stepUnits("100", 0) },
  });
  assert.deepEqual(pays(up), [1700, 1700, 1700]);
});

check("dinar (3 decimals): 12.345 for 2 with 15 %, then the total up to 1", () => {
  const r = bill({ digits: 3, amount: 12345, tip: { kind: "percent", value: pct(15) }, people: people(2) });
  assert.equal(r.tip, 1852);
  assert.equal(r.total, 14197);
  assert.deepEqual(pays(r), [7099, 7098]);
  const up = bill({
    digits: 3,
    amount: 12345,
    tip: { kind: "percent", value: pct(15) },
    people: people(2),
    rounding: { mode: "total", step: stepUnits("1", 3) },
  });
  assert.equal(up.total, 15000);
  assert.deepEqual(pays(up), [7500, 7500]);
});

check("by shares: 2, 1, 2, 1 shares pay twice as much, give or take the smallest coin", () => {
  const r = bill({
    amount: 21460,
    tip: { kind: "percent", value: pct(10) },
    split: "shares",
    people: people(4, (i) => ({ shares: [2, 1, 2, 1][i] })),
  });
  assert.equal(r.total, 23606);
  assert.deepEqual(pays(r), [7869, 3934, 7869, 3934]);
  const none = bill({ amount: 1000, split: "shares", people: people(2, () => ({ shares: 0 })) });
  assert.deepEqual(pays(none), [500, 500]);
  assert.equal(none.notes[0].kind, "noShares");
  const zero = bill({ amount: 1000, split: "shares", people: people(3, (i) => ({ shares: i === 1 ? 0 : 1 })) });
  assert.deepEqual(pays(zero), [500, 0, 500]);
});

check("by amounts: whoever has no amount shares the rest", () => {
  const r = bill({
    amount: 10000,
    tip: { kind: "percent", value: pct(10) },
    split: "amounts",
    people: people(4, (i) => ({ amount: [3000, 2000, null, null][i] })),
  });
  assert.deepEqual(
    r.parts.map((p) => p.base),
    [3000, 2000, 2500, 2500],
  );
  assert.deepEqual(pays(r), [3300, 2200, 2750, 2750]);
  assert.equal(r.notes[0].kind, "amountsRest");
  assert.equal(r.notes[0].by, 5000);
});

check("by amounts: amounts over the bill count, with a note", () => {
  const r = bill({ amount: 4000, split: "amounts", people: people(2, (i) => ({ amount: [3000, 2000][i] })) });
  assert.equal(r.amount, 5000);
  assert.equal(r.notes[0].kind, "amountsOver");
  assert.equal(r.notes[0].by, 1000);
  assert.deepEqual(pays(r), [3000, 2000]);
});

check("by amounts: amounts short of the bill, everyone shares the rest", () => {
  const r = bill({ amount: 10000, split: "amounts", people: people(2, (i) => ({ amount: [3000, 2000][i] })) });
  assert.deepEqual(pays(r), [5500, 4500]);
  assert.equal(r.notes[0].kind, "amountsShort");
});

check("by amounts with no bill amount: the amounts are the bill", () => {
  const r = bill({
    amount: 0,
    split: "amounts",
    tip: { kind: "percent", value: pct(10) },
    people: people(2, (i) => ({ amount: [1250, 830][i] })),
  });
  assert.equal(r.amount, 2080);
  assert.deepEqual(pays(r), [1375, 913]);
  assert.equal(r.notes.length, 0);
});

const lakeItems = [
  { id: "i1", price: 420, who: ["p1"] },
  { id: "i2", price: 1390, who: ["p2"] },
  { id: "i3", price: 1050, who: ["p3"] },
  { id: "i4", price: 1800, who: ["p1", "p2", "p3"] },
  { id: "i5", price: 300, who: [] },
];

check("by items: shared dishes split between those who had them", () => {
  const r = bill({
    amount: 0,
    split: "items",
    items: lakeItems,
    tip: { kind: "percent", value: pct(10) },
    people: people(3),
  });
  assert.deepEqual(
    r.parts.map((p) => p.base),
    [1120, 2090, 1750],
  );
  assert.equal(r.amount, 4960);
  assert.equal(r.total, 5456);
  assert.deepEqual(pays(r), [1232, 2299, 1925]);
});

check("by items: the rest of a larger bill is shared by everyone", () => {
  const r = bill({ amount: 6000, split: "items", items: lakeItems, people: people(3) });
  assert.equal(r.notes[0].kind, "itemsRest");
  assert.equal(r.notes[0].by, 1040);
  assert.deepEqual(
    r.parts.map((p) => p.base),
    [1120 + 347, 2090 + 347, 1750 + 346],
  );
  assert.equal(sum(pays(r)), 6000);
});

check("by items: items over the bill amount count, with a note", () => {
  const r = bill({ amount: 4000, split: "items", items: lakeItems, people: people(3) });
  assert.equal(r.amount, 4960);
  assert.equal(r.notes[0].kind, "itemsOver");
  assert.equal(r.notes[0].by, 960);
});

check("by items: a dish of 10.00 for three, and a person who had nothing", () => {
  const r = bill({
    amount: 0,
    split: "items",
    items: [{ id: "i1", price: 1000, who: ["p1", "p2", "p3"] }],
    people: people(4),
  });
  assert.deepEqual(pays(r), [334, 333, 333, 0]);
});

check("by items, each share rounded up to 0.50", () => {
  const r = bill({
    amount: 0,
    split: "items",
    items: lakeItems,
    tip: { kind: "percent", value: pct(10) },
    people: people(3),
    rounding: { mode: "each", step: 50 },
  });
  assert.deepEqual(pays(r), [1250, 2300, 1950]);
  assert.equal(r.total, 5500);
  assert.equal(r.effectiveTip, 540);
});

check("one person pays, the others pay them back", () => {
  const r = bill({
    amount: 8640,
    tip: { kind: "percent", value: pct(10) },
    people: people(4),
    rounding: { mode: "total", step: 100 },
    payer: "p1",
  });
  assert.equal(r.payer, "p1");
  assert.deepEqual(
    r.payBack.map((x) => [x.from, x.to, x.amount]),
    [
      ["p2", "p1", 2400],
      ["p3", "p1", 2400],
      ["p4", "p1", 2400],
    ],
  );
  assert.equal(r.owedToPayer, 7200);
  const unknown = bill({ amount: 100, people: people(2), payer: "nobody" });
  assert.equal(unknown.payer, null);
});

check("an empty bill pays nothing", () => {
  const r = bill({ amount: 0, people: people(3), tip: { kind: "percent", value: pct(15) } });
  assert.equal(r.total, 0);
  assert.deepEqual(pays(r), [0, 0, 0]);
  assert.equal(r.effectiveTipRate, null);
});

// ---------------------------------------------------------------- random bills: the parts always add up

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

check("4000 random bills: parts add up, rounding holds, nobody is off by more than the smallest coin", () => {
  const rnd = random(20261205);
  const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
  for (let k = 0; k < 4000; k++) {
    const digits = pick([0, 2, 2, 2, 3]);
    const n = 1 + Math.floor(rnd() * 12);
    const split = pick(["even", "shares", "amounts", "items"]);
    const ppl = people(n, () => ({
      shares: Math.floor(rnd() * 4),
      amount: rnd() < 0.5 ? Math.floor(rnd() * 20000) : null,
    }));
    const items = Array.from({ length: Math.floor(rnd() * 8) }, (_, i) => ({
      id: "i" + i,
      price: Math.floor(rnd() * 5000),
      who: ppl.filter(() => rnd() < 0.4).map((p) => p.id),
    }));
    const mode = pick(["none", "each", "total"]);
    const step = stepUnits(pick(stepOptions(digits)), digits);
    const input = {
      digits,
      amount: Math.floor(rnd() * 500000),
      tax: pick([
        { kind: "none" },
        { kind: "percent", value: Math.floor(rnd() * 25000), included: rnd() < 0.5 },
        { kind: "amount", value: Math.floor(rnd() * 3000), included: rnd() < 0.5 },
      ]),
      service: pick([
        { kind: "none" },
        { kind: "percent", value: Math.floor(rnd() * 15000) },
        { kind: "amount", value: Math.floor(rnd() * 1000) },
      ]),
      tip:
        rnd() < 0.8
          ? { kind: "percent", value: Math.floor(rnd() * 30000) }
          : { kind: "amount", value: Math.floor(rnd() * 3000) },
      tipOn: pick(["beforeTax", "afterTax"]),
      rounding: { mode, step },
      split,
      people: ppl,
      items,
      payer: rnd() < 0.3 ? ppl[0].id : null,
    };
    const r = computeBill(input);
    const p = pays(r);
    const where = `bill ${k} (${split}, ${mode}, ${digits} decimals)`;
    assert.equal(sum(p), r.total, where + ": the parts do not add up to the total");
    assert.ok(
      p.every((x) => Number.isInteger(x) && x >= 0),
      where + ": a part is not a whole amount ≥ 0",
    );
    assert.ok(r.total >= r.exact, where + ": rounding lowered the total");
    assert.equal(r.exact, r.preTax + r.tax + r.service + r.tip, where + ": the lines do not add up");
    assert.equal(r.effectiveTip, r.total - r.beforeTip, where + ": the effective tip is wrong");
    if (mode === "none") assert.equal(r.total, r.exact, where);
    if (mode === "total") {
      assert.equal(r.total % step, 0, where + ": the total is not on the step");
      assert.ok(r.total - r.exact < step, where + ": the total went up by a whole step or more");
    }
    if (mode === "each")
      assert.ok(
        p.every((x) => x % step === 0),
        where + ": a share is not on the step",
      );
    if (split === "even" && mode !== "each")
      assert.ok(r.high - r.low <= 1, where + ": an even split differs by more than 1");
    if (split === "shares" && mode !== "each" && r.total > 0) {
      const w = ppl.map((x) => x.shares);
      if (w.some((x) => x > 0)) {
        const W = sum(w);
        p.forEach((x, i) =>
          assert.ok(Math.abs(x - (r.total * w[i]) / W) < 1, where + ": a share is off by a coin or more"),
        );
      }
    }
    if (input.payer) assert.equal(r.owedToPayer, r.total - p[0], where + ": the pay-back is wrong");
  }
});

// ---------------------------------------------------------------- the number pad

check("number pad: digits, the decimal mark and two decimals", () => {
  const type = (keys, opts) => keys.reduce((e, k) => press(e, k, opts), "");
  assert.equal(type(["8", "6", ".", "4"]), "86.4");
  assert.equal(type(["8", "6", ".", "4", "0", "5"]), "86.40");
  assert.equal(type(["."]), "0.");
  assert.equal(type(["0", "0", "7"]), "7");
  assert.equal(type(["00"]), "0");
  assert.equal(type(["5", "00"]), "500");
  assert.equal(type(["5", ".", "00"]), "5.00");
  assert.equal(type(["5", ".", "1", "00"]), "5.10");
  assert.equal(type(["5", ".", "."]), "5.");
  assert.equal(type(["1", "2", "back"]), "1");
  assert.equal(type(["1", "2", "clear"]), "");
  assert.equal(type(["back"]), "");
  assert.equal(type(["1", "2", "3", "4", "5", "6", "7", "8", "9", "1"]), "123456789");
  assert.equal(type(["x"]), "");
});

check("number pad: adding amounts with +", () => {
  const type = (keys, opts) => keys.reduce((e, k) => press(e, k, opts), "");
  assert.equal(type(["4", "0", "+", "4", "6", ".", "4"]), "40+46.4");
  assert.equal(type(["+"]), "");
  assert.equal(type(["4", "+", "+"]), "4+");
  assert.equal(type(["4", ".", "+"]), "4+");
  assert.equal(type(["4", "+", "."]), "4+0.");
  assert.equal(toUnits("40+46.4", 2), 8640);
  assert.equal(toUnits("40+", 2), 4000);
  assert.equal(toUnits("12.", 2), 1200);
  assert.equal(display("40+46.4", ","), "40 + 46,4");
});

check("number pad: currencies without decimals, percentages and limits", () => {
  const type = (keys, opts) => keys.reduce((e, k) => press(e, k, opts), "");
  assert.equal(type(["4", ".", "5"], { decimals: 0 }), "45");
  assert.equal(type(["1", "2", ".", "5", "7", "5", "9"], { decimals: 3, plus: false, whole: 4 }), "12.575");
  assert.equal(type(["1", "+", "2"], { decimals: 3, plus: false, whole: 4 }), "12");
  assert.equal(type(["1", "2", "3", "4", "5"], { decimals: 3, plus: false, whole: 4 }), "1234");
  assert.equal(toUnits("12.5", 3), 12500);
  assert.equal(toUnits("", 2), null);
  assert.equal(toUnits("1.234", 2), null);
  assert.equal(toUnits("abc", 2), null);
  let long = "";
  for (let i = 0; i < 80; i++) long = press(long, i % 10 === 9 ? "+" : "9");
  assert.ok(long.length <= 32);
});

check("pad text from whole units", () => {
  assert.equal(fromUnits(8640, 2), "86.40");
  assert.equal(fromUnits(12500, 3, { trim: true }), "12.5");
  assert.equal(fromUnits(10000, 3, { trim: true }), "10");
  assert.equal(fromUnits(4580, 0), "4580");
  assert.equal(fromUnits(null, 2), "");
  assert.equal(fitText("86.40+3.5", 0), "86+3");
  assert.equal(fitText("12.345", 2), "12.34");
});

// ---------------------------------------------------------------- regions, money formats, settings

check("regions and their defaults", () => {
  assert.equal(regionOf("sk-SK"), "SK");
  assert.equal(regionOf("en_US"), "US");
  assert.equal(regionOf("sr-Latn-RS"), "RS");
  assert.equal(regionOf("en"), "");
  assert.equal(regionOf("es-419"), "");
  assert.equal(currencyOfRegion("US"), "USD");
  assert.equal(currencyOfRegion("SK"), "EUR");
  assert.equal(currencyOfRegion("CZ"), "CZK");
  assert.equal(currencyOfRegion(""), "EUR");
  const sk = tipDefaults("SK");
  assert.deepEqual(sk.presets, [0, 5000, 10000, 15000]);
  assert.equal(sk.tip, 5000);
  assert.equal(sk.rounding.mode, "total");
  const us = tipDefaults("US");
  assert.equal(us.tip, 20000);
  assert.equal(us.tipOn, "beforeTax");
  assert.equal(tipDefaults("JP").tip, 0);
  assert.deepEqual(tipDefaults("GB").presets, [0, 10000, 12500, 15000]);
  assert.equal(tipDefaults("").tip, 10000);
});

check("money in the phone's own style", () => {
  assert.equal(currencyDigits("EUR"), 2);
  assert.equal(currencyDigits("JPY"), 0);
  assert.equal(currencyDigits("KWD"), 3);
  const space = (s) => s.replace(/[  ]/g, " ");
  assert.equal(space(formatMoney(8640, "EUR", "sk-SK", 2)), "86,40 €");
  assert.equal(formatMoney(8640, "EUR", "en-US", 2), "€86.40");
  assert.equal(formatMoney(123456, "USD", "en-US", 2), "$1,234.56");
  assert.equal(formatMoney(4580, "JPY", "en-US", 0), "¥4,580");
  assert.equal(space(formatMoney(12345, "KWD", "en-US", 3)), "KWD 12.345");
  assert.equal(formatMoney(-50, "EUR", "en-US", 2), "−€0.50");
  assert.equal(space(formatPercent(12500, "sk-SK")), "12,5 %");
  assert.equal(formatPercent(10000, "en-US"), "10%");
});

check("tip buttons typed in settings", () => {
  assert.deepEqual(parsePresets("0, 5, 10, 12.5"), [0, 5000, 10000, 12500]);
  assert.deepEqual(parsePresets("0; 5; 10; 12,5"), [0, 5000, 10000, 12500]);
  assert.deepEqual(parsePresets("15 18 20 20"), [15000, 18000, 20000]);
  assert.deepEqual(parsePresets("10%, 5%"), [5000, 10000]);
  assert.equal(parsePresets("5, ten"), null);
  assert.equal(parsePresets("150"), null);
  assert.equal(parsePresets(""), null);
  assert.equal(parsePresets("1, 2, 3, 4, 5, 6, 7"), null);
});

// ---------------------------------------------------------------- drafts and saved bills

check("a new bill from the settings, with the last tip", () => {
  const settings = seed({}, "sk-SK");
  const d = newDraft(settings);
  assert.equal(d.currency, "EUR");
  assert.equal(d.tipRate, 5000);
  assert.equal(d.tipCustom, false);
  assert.equal(d.rounding, "total");
  assert.equal(d.people.length, 2);
  const custom = newDraft({ ...settings, tip: 12500 });
  assert.equal(custom.tipCustom, true);
  assert.equal(custom.tipText, "12.5");
  assert.equal(compute(custom, 2).tip, 0);
});

check("a broken stored draft is made safe", () => {
  const settings = seed({}, "en-US");
  const d = normalize(
    {
      currency: "eur",
      amount: "12a",
      people: [{ id: "x", name: 5, shares: -3 }, null],
      items: [{ price: "4.5", who: ["x", "ghost"] }],
      split: "weird",
      payer: "ghost",
    },
    settings,
  );
  assert.equal(d.currency, "USD");
  assert.equal(d.amount, "");
  assert.equal(d.split, "even");
  assert.equal(d.payer, null);
  assert.equal(d.people[0].name, "");
  assert.equal(d.people[0].shares, 0);
  assert.equal(d.people[1].id, "p2");
  assert.deepEqual(d.items[0].who, ["x"]);
  assert.equal(normalize(null, settings).people.length, 2);
  assert.equal(normalize("nonsense", settings).amount, "");
});

check("a draft read into the maths", () => {
  const d = {
    ...newDraft(seed({}, "en-US")),
    amount: "40+46.40",
    tipCustom: true,
    tipKind: "amount",
    tipText: "5",
    taxKind: "percent",
    taxText: "8.875",
    taxIncluded: false,
  };
  const input = toInput(d, 2);
  assert.equal(input.amount, 8640);
  assert.deepEqual(input.tip, { kind: "amount", value: 500 });
  assert.deepEqual(input.tax, { kind: "percent", value: 8875, included: false });
});

check("saved bills keep their numbers and read back", () => {
  const t = translator("en");
  for (const { draft, name, date } of sampleDrafts()) {
    const result = compute(draft, 2);
    const record = billRecord(draft, result, { name, date }, t);
    assert.equal(record.total, decimalText(result.total, 2));
    const back = readBill({ id: "b1", ...record }, seed({}, "en-GB"));
    assert.equal(back.total, result.total);
    assert.equal(back.name, name);
    assert.equal(back.date, date);
    assert.deepEqual(
      back.parts.map((p) => p.pays),
      result.parts.map((p) => p.pays),
    );
    assert.deepEqual(
      compute(back.draft, 2).parts.map((p) => p.pays),
      result.parts.map((p) => p.pays),
    );
  }
  assert.equal(decimalText(9936, 2), "99.360");
  assert.equal(decimalText(5038, 0), "5038.000");
  assert.equal(decimalText(14197, 3), "14.197");
  const odd = readBill(
    { id: "b9", name: "Old", date: "2026-01-02", currency: "EUR", total: "12.5", details: "{not json" },
    seed({}, "en"),
  );
  assert.equal(odd.total, 1250);
  assert.equal(odd.people, 2);
});

check("the share text", () => {
  const t = translator("en");
  const fmt = {
    t,
    money: (u) => formatMoney(u, "EUR", "en-GB", 2),
    percent: (r) => formatPercent(r, "en-GB", 1),
    date: (d) => d,
    units: (x) => toUnits(x, 2) || 0,
  };
  const [pizza, lake, , coffee] = sampleDrafts();
  const text = summaryText(
    { draft: pizza.draft, result: compute(pizza.draft, 2), name: "Pizza night", date: "2026-12-04" },
    fmt,
  );
  assert.match(text, /^Pizza night · 2026-12-04/);
  assert.match(text, /Bill: €86\.40/);
  assert.match(text, /Tip \(11\.1%\): €9\.60/);
  assert.match(text, /Total: €96\.00/);
  assert.match(text, /Ana paid €96\.00\. To pay back:/);
  assert.match(text, /• Boris → Ana: €24\.00/);
  const items = summaryText({ draft: lake.draft, result: compute(lake.draft, 2), name: "", date: "" }, fmt);
  assert.match(items, /^Bill\n/);
  assert.match(items, /• Ana: €12\.50/);
  assert.match(items, /• Bread basket €3\.00 \(everyone\)/);
  assert.match(items, /• Bottle of white wine €18\.00 \(Ana, Boris, Clara\)/);
  const even = summaryText(
    { draft: coffee.draft, result: compute({ ...coffee.draft, rounding: "none" }, 2), name: "", date: "" },
    fmt,
  );
  assert.match(even, /• Person 1: €8\.30/);
  const sk = translator("sk");
  const skText = summaryText(
    { draft: pizza.draft, result: compute(pizza.draft, 2), name: "Pizza", date: "" },
    { ...fmt, t: sk, money: (u) => formatMoney(u, "EUR", "sk-SK", 2) },
  );
  assert.match(skText, /Celý účet 96,00\s€ platí Ana\. Treba vrátiť:/);
});

check("Czech follows the phone or the language choice, with Czech currency and plurals", () => {
  assert.equal(pickLanguage("auto", "cs-CZ"), "cs");
  assert.equal(pickLanguage("auto", "CS_cz"), "cs");
  assert.equal(pickLanguage("cs", "sk-SK"), "cs");
  assert.equal(pickLanguage("en", "cs-CZ"), "en");
  assert.equal(seed({}, "cs-CZ").currency, "CZK");
  const t = translator("cs");
  assert.deepEqual(
    [1, 3, 5].map((count) => t("peopleCount", { count })),
    ["1 osoba", "3 osoby", "5 osob"],
  );
  assert.match(
    t("sharePaid", { amount: formatMoney(12345, "CZK", "cs-CZ", 2), name: "A" }),
    /Celý účet 123,45\sKč platí A/,
  );
});

check("sample bills are what the listing shows", () => {
  const bills = sampleBills();
  assert.equal(bills.length, 4);
  assert.deepEqual(
    bills.map((b) => b.total),
    ["96.000", "55.000", "236.060", "25.000"],
  );
});

// ---------------------------------------------------------------- the store

/** A stand-in for Zapli's data bridge: records with watches, and the key-value store. */
function fakeZapli() {
  const tables = { bill: [], person: [] };
  const kv = new Map();
  const watchers = [];
  let next = 1;
  const notify = (entity) => {
    for (const w of watchers) if (w.entity === entity) w.cb(sorted(entity, w.options));
  };
  const sorted = (entity, options) => {
    const rows = tables[entity].map((r) => ({ ...r }));
    const key = options && options.sort && options.sort[0];
    if (key) {
      const desc = key.startsWith("-");
      const field = key.replace(/^-/, "");
      rows.sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0) * (desc ? -1 : 1));
    }
    return rows;
  };
  return {
    tables,
    kv,
    ready: Promise.resolve(),
    supports: (what) => ["data.entities", "share"].includes(what),
    data: {
      kv: {
        get: async (key) => (kv.has(key) ? JSON.parse(kv.get(key)) : null),
        set: async (key, value) => void kv.set(key, JSON.stringify(value)),
        delete: async (key) => void kv.delete(key),
        keys: async (prefix = "") => [...kv.keys()].filter((k) => k.startsWith(prefix)),
      },
      add: async (entity, values) => {
        const record = { id: "r" + next++, ...values };
        tables[entity].push(record);
        notify(entity);
        return record;
      },
      update: async (entity, id, patch) => {
        const row = tables[entity].find((r) => r.id === id);
        Object.assign(row, patch);
        notify(entity);
        return row;
      },
      remove: async (entity, id) => {
        tables[entity] = tables[entity].filter((r) => r.id !== id);
        notify(entity);
      },
      watch: (entity, options, cb) => {
        const w = { entity, options, cb };
        watchers.push(w);
        cb(sorted(entity, options));
        return () => watchers.splice(watchers.indexOf(w), 1);
      },
    },
  };
}

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

await checkAsync("inside Zapli the bill is ready before the saved bills and names come in", async () => {
  const zapli = fakeZapli();
  const pending = [];
  zapli.data.watch = (entity, options, cb) => {
    pending.push(() => cb([]));
    return () => {};
  };
  const store = new Store();
  await store.open({ zapli, phone: "en-US" });
  assert.ok(store.draft, "the bill on the screen is read");
  assert.equal(store.recordsLoaded, false, "the saved bills have not come in yet");
  assert.equal(pending.length, 2, "both are asked for at once");
  for (const deliver of pending) deliver();
  await store.records;
  assert.equal(store.recordsLoaded, true);
});

await checkAsync("inside Zapli: first start, saving, deleting with Undo, names, and a restart", async () => {
  const zapli = fakeZapli();
  const store = new Store();
  await store.open({ zapli, phone: "sk-SK" });
  assert.equal(store.live, true);
  assert.equal(store.settings.currency, "EUR");
  assert.equal(store.settings.tip, 5000);
  assert.equal(store.settings.rounding, "total");
  assert.equal(store.bills.length, 0);
  assert.ok(JSON.parse(zapli.kv.get("settings")).seeded, "the first start's settings are kept");

  const t = translator("sk");
  const [pizza, lake] = sampleDrafts();
  await store.addBill(billRecord(pizza.draft, compute(pizza.draft, 2), { name: pizza.name, date: pizza.date }, t));
  await store.addBill(billRecord(lake.draft, compute(lake.draft, 2), { name: lake.name, date: lake.date }, t));
  assert.deepEqual(
    store.bills.map((b) => b.name),
    ["Pizza night", "Lunch by the lake"],
  );
  assert.equal(zapli.tables.bill[0].total, "96.000");

  const id = store.bills[0].id;
  const values = await store.removeBill(id);
  assert.deepEqual(
    store.bills.map((b) => b.name),
    ["Lunch by the lake"],
  );
  await store.addBill(values);
  assert.deepEqual(
    store.bills.map((b) => b.name),
    ["Pizza night", "Lunch by the lake"],
  );
  assert.equal(store.bills[0].total, 9600);

  await store.rememberPeople(["Ana", "boris", " Ana ", "", "x".repeat(41)], "2026-12-05");
  await store.rememberPeople(["Ana", "Clara"], "2026-12-06");
  assert.deepEqual(
    store.people.map((p) => [p.name, p.uses]),
    [
      ["Ana", 2],
      ["boris", 1],
      ["Clara", 1],
    ],
  );
  assert.deepEqual(store.suggestions(["ana"]), ["boris", "Clara"]);
  await store.forgetPerson(store.people.find((p) => p.name === "boris").id);
  assert.deepEqual(
    store.people.map((p) => p.name),
    ["Ana", "Clara"],
  );
  await store.saveSettings({ remember: false });
  await store.rememberPeople(["Dora"], "2026-12-06");
  assert.equal(store.people.length, 2);

  const draft = {
    ...store.draft,
    amount: "86.4",
    people: store.draft.people.map((p, i) => ({ ...p, name: ["Ana", "Boris"][i] })),
  };
  await store.saveDraft(draft);
  const again = new Store();
  await again.open({ zapli, phone: "sk-SK" });
  assert.equal(again.draft.amount, "86.4");
  assert.deepEqual(
    again.draft.people.map((p) => p.name),
    ["Ana", "Boris"],
  );
  assert.equal(again.settings.remember, false);
  assert.equal(again.bills.length, 2);

  const old = await again.freshDraft();
  assert.equal(old.amount, "86.4");
  assert.equal(again.draft.amount, "");
  const removed = await again.clearBills();
  assert.equal(removed.length, 2);
  assert.equal(again.bills.length, 0);
  for (const v of removed) await again.addBill(v);
  assert.equal(again.bills.length, 2);
  await again.forgetAllPeople();
  assert.equal(again.people.length, 0);
});

await checkAsync(
  "in a plain browser: sample bills first, kept across a reload, and memory when storage is blocked",
  async () => {
    const storage = fakeStorage();
    const store = new Store();
    await store.open({ storage, phone: "en-US" });
    assert.equal(store.live, false);
    assert.equal(store.settings.currency, "USD");
    assert.equal(store.bills.length, 4);
    assert.equal(store.bills[0].name, "Pizza night");
    const id = await store.addBill({
      name: "Tacos",
      date: "2026-12-05",
      currency: "USD",
      total: "40.000",
      people: 2,
      details: "{}",
    });
    await store.saveDraft({ ...store.draft, amount: "12" });
    const again = new Store();
    await again.open({ storage, phone: "en-US" });
    assert.equal(again.bills.length, 5);
    assert.equal(again.bills[0].id, id);
    assert.equal(again.draft.amount, "12");
    await again.removeBill(id);
    const third = new Store();
    await third.open({ storage, phone: "en-US" });
    assert.equal(third.bills.length, 4);
    const memory = new Store();
    await memory.open({ storage: null, phone: "de-DE" });
    assert.equal(memory.settings.currency, "EUR");
    await memory.addBill({
      name: "Kept in memory",
      date: "2026-12-05",
      currency: "EUR",
      total: "1.000",
      people: 1,
      details: "{}",
    });
    assert.equal(memory.bills.length, 5);
  },
);

check("a big amount too wide for its line shrinks just enough to fit, and one that fits stays as it is", () => {
  assert.equal(fitPlan(300, 280), null);
  assert.equal(fitPlan(300, 300), null);
  assert.equal(fitPlan(0, 280), null);
  assert.equal(fitPlan(300, 0), null);
  // Widths in px of text and line: "$25.92" at twice the text size on a 412 px wide screen, "1,234,567.89" and
  // "1 234 567,89 €" in the table's big amount and its two columns sideways, a width a fraction over the line.
  const cases = [
    [331, 416],
    [331, 1004.5],
    [331, 1171.25],
    [190, 913.7],
    [810, 1388],
    [372, 372.4],
  ];
  for (const [room, need] of cases) {
    const plan = fitPlan(room, need);
    assert.ok(plan && plan.scale > 0 && plan.scale < 1, `${need} in ${room}`);
    assert.ok(need * plan.scale <= room, `${need} in ${room} is drawn ${need * plan.scale} wide`);
    assert.ok(need * plan.scale >= room - need / 10000, `${need} in ${room} shrinks more than it needs`);
    assert.ok(need - plan.pull <= room, `${need} in ${room} keeps a box ${need - plan.pull} wide`);
  }
});

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`check-logic: ${failures.length} of ${checks + failures.length} checks failed`);
  process.exit(1);
}
console.log(`check-logic: ${checks} checks passed (4000 random bills among them)`);
