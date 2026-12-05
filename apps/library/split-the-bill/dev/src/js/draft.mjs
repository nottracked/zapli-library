// The bill on the screen (the draft) and the saved bills. Amounts in a draft are kept as the number pad's text, so
// a half-typed "12.50+" survives a rotation; `toInput` reads them into whole units for the maths in bill.mjs.
// A saved bill is a record of the app's own `bill` entity: name, date, currency, total, people and the draft itself
// as JSON text, with the parts each person paid, so a saved bill shows the same numbers in every later version.

import { computeBill, stepOptions, stepUnits } from "./bill.mjs";
import { fromUnits, toUnits } from "./pad.mjs";

export const SPLITS = ["even", "shares", "amounts", "items"];
export const MAX_PEOPLE = 50;
export const MAX_ITEMS = 100;

/** A new id that no entry of `list` has: "p1", "p2", … */
export function nextId(prefix, list) {
  let n = list.length + 1;
  const taken = new Set(list.map((x) => x.id));
  while (taken.has(prefix + n)) n++;
  return prefix + n;
}

export function newPerson(list, name = "") {
  return { id: nextId("p", list), name, shares: 1, amount: "" };
}

/** A fresh bill from the settings: the last currency, tip and rounding, and the usual number of people. */
export function newDraft(settings) {
  const people = [];
  const count = Math.min(MAX_PEOPLE, Math.max(1, settings.people || 2));
  for (let i = 0; i < count; i++) people.push(newPerson(people));
  // The last tip used: one of the tip buttons, or a tip of the user's own when it is none of them.
  const tip = Number.isInteger(settings.tip) ? settings.tip : 10000;
  const presets = Array.isArray(settings.presets) ? settings.presets : [];
  const custom = presets.length > 0 && !presets.includes(tip);
  return {
    v: 1,
    currency: settings.currency || "EUR",
    amount: "",
    tipKind: "percent",
    tipRate: tip,
    tipCustom: custom,
    tipText: custom ? fromUnits(tip, 3, { trim: true }) : "",
    tipOn: settings.tipOn === "afterTax" ? "afterTax" : "beforeTax",
    taxKind: "none",
    taxText: "",
    taxIncluded: true,
    serviceKind: "none",
    serviceText: "",
    rounding: ["each", "total"].includes(settings.rounding) ? settings.rounding : "none",
    step: settings.step || "1",
    split: "even",
    people,
    items: [],
    payer: null,
    name: "",
  };
}

const str = (v, max = 40) => (typeof v === "string" ? v.slice(0, max) : "");
const padText = (v) => (typeof v === "string" && /^[\d.+]{0,32}$/.test(v) ? v : "");

/** A draft read back from storage or a saved bill, with anything missing or broken replaced by a safe value. */
export function normalize(raw, settings) {
  const base = newDraft(settings);
  if (!raw || typeof raw !== "object") return base;
  const people = Array.isArray(raw.people)
    ? raw.people.slice(0, MAX_PEOPLE).map((p, i) => ({
        id: str(p && p.id, 12) || "p" + (i + 1),
        name: str(p && p.name),
        shares: Number.isInteger(p && p.shares) ? Math.min(1000, Math.max(0, p.shares)) : 1,
        amount: padText(p && p.amount),
      }))
    : base.people;
  const ids = new Set(people.map((p) => p.id));
  const items = Array.isArray(raw.items)
    ? raw.items.slice(0, MAX_ITEMS).map((it, i) => ({
        id: str(it && it.id, 12) || "i" + (i + 1),
        name: str(it && it.name, 60),
        price: padText(it && it.price),
        who: Array.isArray(it && it.who) ? it.who.filter((id) => ids.has(id)) : [],
      }))
    : [];
  return {
    ...base,
    currency: /^[A-Z]{3}$/.test(raw.currency) ? raw.currency : base.currency,
    amount: padText(raw.amount),
    tipKind: raw.tipKind === "amount" ? "amount" : "percent",
    tipRate: Number.isInteger(raw.tipRate) ? Math.min(1000000, Math.max(0, raw.tipRate)) : base.tipRate,
    tipCustom: Boolean(raw.tipCustom),
    tipText: padText(raw.tipText),
    tipOn: raw.tipOn === "afterTax" ? "afterTax" : "beforeTax",
    taxKind: ["percent", "amount"].includes(raw.taxKind) ? raw.taxKind : "none",
    taxText: padText(raw.taxText),
    taxIncluded: raw.taxIncluded !== false,
    serviceKind: ["percent", "amount"].includes(raw.serviceKind) ? raw.serviceKind : "none",
    serviceText: padText(raw.serviceText),
    rounding: ["each", "total"].includes(raw.rounding) ? raw.rounding : "none",
    step: typeof raw.step === "string" ? raw.step : base.step,
    split: SPLITS.includes(raw.split) ? raw.split : "even",
    people: people.length ? people : base.people,
    items,
    payer: typeof raw.payer === "string" && ids.has(raw.payer) ? raw.payer : null,
    name: str(raw.name, 80),
  };
}

/** Pad text cut to the decimals a currency allows (after switching from euros to yen "86.40" becomes "86"). */
export function fitText(text, decimals) {
  return String(text || "")
    .split("+")
    .map((term) => {
      const [w, f] = term.split(".");
      if (f === undefined) return term;
      return decimals === 0 ? w : w + "." + f.slice(0, decimals);
    })
    .join("+");
}

/** The draft as the input of computeBill. */
export function toInput(draft, digits) {
  const money = (text) => toUnits(text, digits) || 0;
  const rate = (text) => toUnits(text, 3) || 0;
  const valueOf = (kind, text) => (kind === "percent" ? rate(text) : money(text));
  let tip;
  if (!draft.tipCustom) tip = { kind: "percent", value: draft.tipRate };
  else if (draft.tipKind === "amount") tip = { kind: "amount", value: money(draft.tipText) };
  else tip = { kind: "percent", value: rate(draft.tipText) };
  return {
    digits,
    amount: money(draft.amount),
    tax: { kind: draft.taxKind, value: valueOf(draft.taxKind, draft.taxText), included: draft.taxIncluded },
    service: { kind: draft.serviceKind, value: valueOf(draft.serviceKind, draft.serviceText) },
    tip,
    tipOn: draft.tipOn,
    rounding: { mode: draft.rounding, step: stepUnits(draft.step, digits) },
    split: draft.split,
    people: draft.people.map((p) => ({
      id: p.id,
      shares: p.shares,
      amount: p.amount === "" ? null : money(p.amount),
    })),
    items: draft.items.map((it) => ({ id: it.id, price: money(it.price), who: it.who })),
    payer: draft.payer,
  };
}

/** The draft worked out. */
export function compute(draft, digits) {
  return computeBill(toInput(draft, digits));
}

/** The rounding step a draft can use with its currency (the usual one when the saved step does not fit). */
export function fitStep(step, digits) {
  const options = stepOptions(digits);
  return options.includes(step) ? step : digits === 0 ? "100" : "1";
}

/** A name for a person who has none: "Person 3" in the app's language. */
export function personName(person, index, t) {
  return person.name && person.name.trim() ? person.name.trim() : t("personN", { n: index + 1 });
}

/** Whole units as the store's decimal text with three places (99.36 € → "99.360", 1200 ¥ → "1200.000"). */
export function decimalText(units, digits) {
  const thousandths = units * 10 ** (3 - digits);
  return Math.floor(thousandths / 1000) + "." + String(thousandths % 1000).padStart(3, "0");
}

/** The stored values of a bill record for a draft, its result and a name and date. */
export function billRecord(draft, result, { name, date }, t) {
  const details = {
    v: 1,
    draft: { ...draft, name: name || "" },
    digits: result.digits,
    total: result.total,
    tip: result.effectiveTip,
    parts: result.parts.map((p, i) => ({ id: p.id, name: personName(draft.people[i], i, t), pays: p.pays })),
  };
  return {
    name: (name || "").slice(0, 80),
    date,
    currency: draft.currency,
    total: decimalText(result.total, result.digits),
    people: draft.people.length,
    details: JSON.stringify(details),
  };
}

/** A bill record read back for the history: {id, name, date, currency, total, people, digits, parts, draft}. */
export function readBill(record, settings) {
  let details = null;
  try {
    details = JSON.parse(record.details || "null");
  } catch {
    details = null;
  }
  const draft = normalize(details && details.draft, settings);
  if (/^[A-Z]{3}$/.test(record.currency || "")) draft.currency = record.currency;
  const digits = details && [0, 2, 3].includes(details.digits) ? details.digits : 2;
  const totalText = String(record.total ?? "0");
  const [w, f = ""] = totalText.split(".");
  const total =
    details && Number.isInteger(details.total)
      ? details.total
      : Number(w || 0) * 10 ** digits + Number((f + "000").slice(0, digits) || 0);
  const parts =
    details && Array.isArray(details.parts)
      ? details.parts.map((p) => ({
          id: str(p.id, 12),
          name: str(p.name),
          pays: Number.isInteger(p.pays) ? p.pays : 0,
        }))
      : [];
  return {
    id: record.id,
    name: str(record.name, 80),
    date: String(record.date || "").slice(0, 10),
    currency: draft.currency,
    total,
    tip: details && Number.isInteger(details.tip) ? details.tip : null,
    people: Number.isInteger(record.people) ? record.people : draft.people.length,
    digits,
    parts,
    draft,
  };
}
