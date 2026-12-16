// Run from any directory with Node 22. With an optional folder of local corpus samples (see VOCABULARY.md),
// report coverage as well. Corpus files are for review only. The game and builders never read them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LANGS, tileCount } from "../package/js/core/letters.mjs";
import { parseWordList } from "../package/js/core/wordlist.mjs";
import { parseMeanings } from "../package/js/core/meanings.mjs";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const sampleFolder = process.argv[2];

// Lowercase lemmas only. Preserve file order on ties. The Slovak list is already ranked.
// A lemma can occur under several parts of speech. Combine those counts for the UD samples.
function ranked(lang) {
  const counts = new Map();
  const lines = readFileSync(join(sampleFolder, lang === "sk" ? "sk.lem" : lang + ".conllu"), "utf8");
  for (const line of lines.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const fields = line.split("\t");
    if (lang !== "sk" && (fields.length !== 10 || ["PROPN", "SYM", "X", "PUNCT"].includes(fields[3]))) continue;
    const w = fields[lang === "sk" ? 0 : 2];
    if (w !== w.toLowerCase() || !tileCount(w, lang)) continue;
    counts.set(w, (counts.get(w) || 0) + (lang === "sk" ? Number(fields[1]) : 1));
  }
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
}

const examples = {
  sk: "dom kôň mačka škola stôl dvere chlieb voda človek stať stáť člen prípad pohľad schody získať treba záznam zázrak čau",
  cs: "dům kůň kočka škola stůl dveře chléb voda člověk stát řeka město práce dělat kniha jídlo hájit obličej policie lékař",
  en: "cat cats tree house time food walk walked book school play email website online apps blog selfie",
};
const retired = {
  sk: "ráj peron slepica žluva slánka pareník mýval sysel",
  cs: "hájet stul stoly",
  en: "",
};
const senses = {
  sk: { nit: "kovový", niť: "šitie", levica: "leva", múka: "obilie", pinka: "vták", len: "iba", hasák: "kľúč" },
  cs: { stůl: "nábytku", kos: "pěvec", chléb: "pečivo", řeka: "tok" },
  en: { email: "message", website: "pages" },
};

for (const lang of LANGS) {
  const wheel = parseWordList(read(`../package/data/words-${lang}.txt`));
  const hidden = parseWordList(read(`../../hidden-word/package/data/words-${lang}.txt`));
  const meanings = parseMeanings(read(`../package/data/meanings-${lang}.txt`));
  const all = new Set([...wheel.answers, ...wheel.accepted]);
  const answers = new Set(wheel.answers);
  const guesses = new Set([...hidden.answers, ...hidden.accepted]);
  const fits = (w, min) => {
    const n = tileCount(w, lang);
    return n >= min && n <= 7;
  };
  assert.equal(all.size, wheel.answers.length + wheel.accepted.length);
  assert.equal(guesses.size, hidden.answers.length + hidden.accepted.length);
  for (const w of all) {
    assert.ok(fits(w, 3), `${lang}: invalid wheel word ${w}`);
    if (fits(w, 4)) assert.ok(guesses.has(w), `${lang}: Hidden Word rejects ${w}`);
  }
  for (const w of guesses) {
    if (fits(w, 4)) assert.ok(all.has(w), `${lang}: Word Wheel rejects ${w}`);
  }
  const targets = lang === "en" ? wheel.common : wheel.answers;
  assert.deepEqual(
    hidden.answers,
    targets.filter((w) => fits(w, 4)),
    `${lang}: required words differ between games`,
  );
  for (const w of examples[lang].split(" ")) assert.ok(all.has(w), `${lang}: missing everyday word ${w}`);
  for (const w of retired[lang].split(" ").filter(Boolean)) assert.ok(!all.has(w), `${lang}: unexpected word ${w}`);
  for (const [w, sense] of Object.entries(senses[lang])) {
    assert.ok(meanings.get(w)?.meaning.includes(sense), `${lang}: review the meaning of ${w}`);
  }
  if (lang === "en") {
    for (const [w, sk] of Object.entries({ knit: "pliesť", moss: "mach", rug: "koberček", rapids: "pereje" })) {
      assert.equal(meanings.get(w)?.sk, sk, `review the Slovak translation of ${w}`);
    }
    for (const w of read("en/supplement.txt")
      .split("\n")
      .filter((s) => s && !s.startsWith("#"))) {
      assert.ok(all.has(w) && !answers.has(w) && meanings.has(w), `review English bonus word ${w}`);
    }
  }
  console.log(`${lang}: vocabulary and answer tiers agree across games`);
  if (!sampleFolder) continue;
  const words = ranked(lang);
  for (const [title, min, valid, required] of [
    ["Word Wheel", 3, all, answers],
    ["Hidden Word", 4, guesses, new Set(hidden.answers)],
  ]) {
    const eligible = words.filter((w) => fits(w, min));
    const top = eligible.slice(0, 1000);
    const next = eligible.slice(1000, 2000);
    assert.equal(next.length, 1000, `${lang}: too few reference entries`);
    const missing = top.filter((w) => !valid.has(w));
    const count = top.filter((w) => required.has(w)).length;
    console.log(`${title} (${lang}): accepts ${1000 - missing.length}/1000, ${count} possible targets`);
    console.log("  Review omissions:", missing.join(" ") || "none");
    console.log("  Ranks 1001–2000 accepted:", next.filter((w) => valid.has(w)).length);
  }
}
