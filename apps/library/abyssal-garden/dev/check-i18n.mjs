// Every text in English, Slovak and Czech, none empty, every key the page names exists and every key is used; the app's
// name is never translated; number groups keep no-break spaces.
//   node dev/check-i18n.mjs

import { page, report } from "./page.mjs";

const { TX, markup, script } = page();
const problems = [];
const langs = Object.keys(TX);
if (langs.join() !== "en,sk,cs") problems.push(`languages are ${langs.join(", ")}, expected en, sk, cs`);
const keys = Object.keys(TX.en);
for (const lang of langs) {
  for (const k of keys) if (!(k in TX[lang])) problems.push(`"${k}" has no ${lang} text`);
  for (const k of Object.keys(TX[lang])) if (!(k in TX.en)) problems.push(`"${k}" has no English text`);
  for (const [k, v] of Object.entries(TX[lang])) {
    if (typeof v !== "string" || !v.trim()) problems.push(`${lang} "${k}" is empty`);
    else if (/\d [×x·] ?\d|\d ?[×x·] \d/.test(v)) problems.push(`${lang} "${k}" has a plain space in a number group`);
  }
}
// The calm screen's Try again, the quiet wait before that screen, and the hint for a GPU that did not answer, which
// speaks of reopening the app, never of computers or other phones (they would be wrong on a phone that has WebGPU).
for (const k of ["retry", "starting", "fbReopen"]) {
  for (const lang of langs) if (!(k in TX[lang])) problems.push(`${lang} "${k}" is missing`);
}
for (const lang of langs) {
  if (/computer|Android|počítač/i.test(TX[lang].fbReopen || ""))
    problems.push(`${lang} "fbReopen" talks about devices instead of reopening the app`);
}
// The name stays "Abyssal Garden" in every language.
for (const lang of langs) {
  if (!TX[lang].fbGpu.includes("Abyssal Garden"))
    problems.push(`${lang} "fbGpu" does not name Abyssal Garden as it is`);
}
// ▲, ▼ and » stay on one line with their words: a no-break space after each, never a plain one.
for (const lang of langs) {
  for (const k of ["tipBtns"]) {
    const v = TX[lang][k] || "";
    for (const sym of ["▲", "▼", "»"]) {
      if (v.includes(`${sym} `))
        problems.push(`${lang} "${k}": a plain space after ${sym}, so it can wrap from its word`);
    }
  }
}
// Translations use the reader's language: only short shared words may be the same.
const SAME = new Set(["auto", "menu"]);
for (const k of keys) {
  for (const lang of ["sk", "cs"]) {
    if (TX.en[k] === TX[lang][k] && !SAME.has(k) && TX.en[k].length > 4)
      problems.push(`"${k}" is the same in English and ${lang}`);
  }
}

// keys the page names
const named = new Set();
for (const m of markup.matchAll(/data-[ta]=([A-Za-z_]+)/g)) named.add(m[1]);
for (const m of script.matchAll(/txt\('([^']+)'\)/g)) named.add(m[1]);
for (const k of named) if (!(k in TX.en)) problems.push(`the page names "${k}", which has no text`);

// every key used: named in the markup, written as a string in the script, or a logbook place of LOG
const places = new Set([...script.matchAll(/\['([a-z]+)', -?[\d.]+, -?[\d.]+, [\d.]+\]/g)].map((m) => m[1]));
for (const k of keys) {
  const used =
    named.has(k) ||
    script.includes(`'${k}'`) ||
    script.includes(`"${k}"`) ||
    (k.startsWith("lg_") && places.has(k.slice(3)));
  if (!used) problems.push(`"${k}" is never used`);
}
if (places.size !== 9) problems.push(`the logbook has ${places.size} places, expected 9`);
for (const p of places) if (!(`lg_${p}` in TX.en)) problems.push(`logbook place "${p}" has no name`);

report("check-i18n", problems, `${keys.length} keys in ${langs.length} languages, ${places.size} logbook places`);
