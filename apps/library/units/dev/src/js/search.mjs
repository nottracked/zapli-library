// Finding units by name or symbol in English, Slovak and Czech: "ft", "lyzica", "lzice" (accents and case do not
// matter). Every word typed must match a symbol, a name or one of the unit's search words; exact symbols and names
// come first, then names that start with the words, then the rest.

import { CATEGORIES } from "./units.mjs";

/** Lower case, no accents, plain digits for ² and ³, µ as u, no degree sign or middle dot. */
export function fold(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/µ|μ/g, "u")
    .replace(/²|₂/g, "2")
    .replace(/³/g, "3")
    .replace(/[°·]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words that ask for money: the app converts no currencies and says why. */
const CURRENCY = new Set(
  [
    "currency",
    "currencies",
    "exchange",
    "exchange rate",
    "money",
    "euro",
    "euros",
    "eur",
    "dollar",
    "dollars",
    "usd",
    "gbp",
    "czk",
    "chf",
    "huf",
    "pln",
    "jpy",
    "sterling",
    "pound sterling",
    "koruna",
    "koruny",
    "korun",
    "Kč",
    "peníze",
    "dolary",
    "dolarů",
    "směna",
    "mena",
    "meny",
    "kurz",
    "kurzy",
    "kurzu",
    "peniaze",
    "dolar",
    "dolare",
    "forint",
    "zloty",
    "jen",
    "bitcoin",
  ].map(fold),
);
const CURRENCY_SIGNS = /[€$£¥₿₽₹₩]/;

export function asksForCurrency(query) {
  const raw = String(query || "").trim();
  if (!raw) return false;
  if (CURRENCY_SIGNS.test(raw)) return true;
  const f = fold(raw);
  return CURRENCY.has(f) || f.split(" ").some((w) => (w.length > 2 || w === "kc") && CURRENCY.has(w) && w !== "pound");
}

let index = null;

function buildIndex() {
  const out = [];
  CATEGORIES.forEach((cat, ci) => {
    cat.units.forEach((u, ui) => {
      const names = [fold(u.en), fold(u.sk), fold(u.cs)];
      const words = new Set();
      for (const text of [u.en, u.sk, u.cs, u.a || ""])
        for (const w of fold(text).split(/[\s,()+-]+/)) if (w) words.add(w);
      out.push({ cat, unit: u, sym: fold(u.sym), symRaw: u.sym, names, words: [...words], order: ci * 100 + ui });
    });
  });
  return out;
}

/** How well one typed word fits an entry (0: not at all). */
function wordScore(entry, word) {
  if (entry.sym === word) return 100;
  if (entry.sym.replace(/\s/g, "") === word.replace(/\s/g, "")) return 96;
  let best = 0;
  for (const w of entry.words) {
    if (w === word) best = Math.max(best, 80);
    else if (w.startsWith(word)) best = Math.max(best, 60);
    else if (word.length >= 3 && w.includes(word)) best = Math.max(best, 30);
  }
  if (entry.sym.startsWith(word)) best = Math.max(best, 50);
  return best;
}

/**
 * The units that fit `query`, best first: [{cat, unit, score}], at most `limit`. Whole names and symbols typed as
 * they are ("kilowatt-hour", "fl oz US") rank above single matching words.
 */
export function searchUnits(query, limit = 40) {
  const q = fold(query);
  if (!q) return [];
  if (!index) index = buildIndex();
  const words = q.split(" ").filter(Boolean);
  const found = [];
  for (const entry of index) {
    let score = 0;
    if (entry.sym === q || entry.symRaw === String(query).trim()) score = 200;
    else if (entry.names.includes(q)) score = 150;
    else if (entry.names.some((n) => n.startsWith(q))) score = 120;
    let least = Infinity;
    for (const w of words) least = Math.min(least, wordScore(entry, w));
    if (least === 0 && score === 0) continue;
    score = Math.max(score, least === Infinity ? 0 : least);
    if (score > 0)
      found.push({ cat: entry.cat, unit: entry.unit, score: score + (entry.unit.common ? 5 : 0), order: entry.order });
  }
  found.sort((a, b) => b.score - a.score || a.order - b.order);
  return found.slice(0, limit).map(({ cat, unit, score }) => ({ cat, unit, score }));
}

/** The categories whose name starts with the query or one of its words ("tepl" → Temperature). */
export function searchCategories(query) {
  const q = fold(query);
  if (q.length < 2) return [];
  return CATEGORIES.filter((c) =>
    [c.en, c.sk, c.cs].some(
      (name) =>
        fold(name).startsWith(q) ||
        fold(name)
          .split(" ")
          .some((w) => w.startsWith(q)),
    ),
  );
}
