// Made-up bills and names for the browser preview and the library's listing. Nobody here is real.

import { billRecord, compute, newDraft } from "./draft.mjs";

const SETTINGS = { currency: "EUR", tip: 10000, tipOn: "afterTax", rounding: "none", step: "1", people: 2 };
const NAMES = ["Ana", "Boris", "Clara", "Dano", "Eva", "Filip"];

function people(names) {
  return names.map((name, i) => ({ id: "p" + (i + 1), name, shares: 1, amount: "" }));
}

/** The four sample bills as drafts, each with its name and date. */
export function sampleDrafts() {
  const pizza = {
    ...newDraft(SETTINGS),
    amount: "86.40",
    tipRate: 10000,
    rounding: "total",
    step: "1",
    people: people(["Ana", "Boris", "Clara", "Dano"]),
    payer: "p1",
  };
  const lake = {
    ...newDraft(SETTINGS),
    amount: "",
    split: "items",
    tipRate: 10000,
    rounding: "each",
    step: "0.5",
    people: people(["Ana", "Boris", "Clara"]),
    items: [
      { id: "i1", name: "Garlic soup", price: "4.20", who: ["p1"] },
      { id: "i2", name: "Trout with potatoes", price: "13.90", who: ["p2"] },
      { id: "i3", name: "Mushroom risotto", price: "10.50", who: ["p3"] },
      { id: "i4", name: "Bottle of white wine", price: "18.00", who: ["p1", "p2", "p3"] },
      { id: "i5", name: "Bread basket", price: "3.00", who: [] },
    ],
  };
  const birthday = {
    ...newDraft(SETTINGS),
    amount: "214.60",
    split: "shares",
    tipRate: 10000,
    people: people(["Eva", "Filip", "Dano", "Clara"]).map((p, i) => ({ ...p, shares: i === 0 || i === 2 ? 2 : 1 })),
  };
  const coffee = {
    ...newDraft(SETTINGS),
    amount: "23.70",
    tipRate: 5000,
    rounding: "total",
    step: "1",
    people: people(["", "", ""]),
  };
  return [
    { draft: pizza, name: "Pizza night", date: "2026-12-04" },
    { draft: lake, name: "Lunch by the lake", date: "2026-11-28" },
    { draft: birthday, name: "Birthday dinner", date: "2026-11-14" },
    { draft: coffee, name: "Coffee and cake", date: "2026-11-02" },
  ];
}

const sampleT = (key, values) => (key === "personN" ? "Person " + values.n : key);

/** The sample bills as stored records, with ids. */
export function sampleBills() {
  return sampleDrafts().map(({ draft, name, date }, i) => ({
    id: "b" + (i + 1),
    ...billRecord(draft, compute(draft, 2), { name, date }, sampleT),
  }));
}

/** Remembered names, as stored records. */
export function samplePeople() {
  const uses = [9, 7, 6, 4, 3, 2];
  return NAMES.map((name, i) => ({
    id: "n" + (i + 1),
    name,
    uses: uses[i],
    lastUsed: i < 4 ? "2026-12-04" : "2026-11-14",
  }));
}
