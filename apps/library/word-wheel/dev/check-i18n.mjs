// Checks the game's texts (Node 22): English, Czech and Slovak have the same keys, the same {placeholders} and the plural
// forms each language needs, and every text the page names (data-t, data-t-label, t("…") and tn("…") in the code)
// exists. Run: node dev/check-i18n.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LANGS } from "../package/js/core/letters.mjs";
import { createI18n, pickLang } from "../package/js/core/i18n.mjs";
import { STRINGS } from "../package/js/wheel/strings.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const holes = (text) =>
  Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])
    .sort()
    .join(",");
const html = readFileSync(join(pkg, "index.html"), "utf8");
const en = STRINGS.en;
const i18n = createI18n(STRINGS);
for (const lang of LANGS) {
  const local = STRINGS[lang];
  if (pickLang("", lang.toUpperCase() + "-CZ") !== lang || pickLang(lang, "sk") !== lang)
    problems.push(`cannot select ${lang}`);
  i18n.setLang(lang);
  if (local.appName !== "Word Wheel") problems.push("the app's name must stay Word Wheel");
  for (const control of [`data-lang="${lang}"`, `name="words" value="${lang}"`, `name="ui" value="${lang}"`]) {
    if (!html.includes(control)) problems.push(`missing control ${control}`);
  }
  for (const key of new Set([...Object.keys(en), ...Object.keys(local)])) {
    const a = en[key];
    const b = local[key];
    if (typeof a !== typeof b) problems.push(`"${key}" missing or wrong type in ${lang} or English`);
    else if (typeof a === "string") {
      if (!b.trim() || holes(a) !== holes(b)) problems.push(`"${key}" (${lang}) empty or placeholders differ`);
    } else if (key === "langNames") {
      for (const code of LANGS) if (!b[code]) problems.push(`missing name of ${code} in ${lang}`);
    } else {
      for (const need of new Intl.PluralRules(lang).resolvedOptions().pluralCategories) {
        if (!b[need]?.includes("#") || holes(a.other) !== holes(b[need]))
          problems.push(`"${key}" (${lang}) missing or invalid ${need} form`);
      }
    }
  }
  if (lang === "cs" && [1, 2, 5].map((n) => i18n.tn("bookCount", n)).join("/") !== "1 slovo/2 slova/5 slov")
    problems.push("Czech word counts");
}

// How to play starts with the short version (goal, swipe, crossword, jar, one tip), then the details; the first
// wheel shows a one-line instruction until the first word.
const tldr = ["tldrTitle", "tldr1", "tldr2", "tldr3", "tldr4", "tldr5", "helpDetails", "currentEmpty"];
for (const key of tldr) if (!en[key]) problems.push(`the short help needs "${key}"`);
const helpOrder = Array.from(html.matchAll(/data-t="(tldr\w*|helpDetails|helpGoal)"/g), (m) => m[1]);
if (helpOrder.join(" ") !== "tldrTitle tldr1 tldr2 tldr3 tldr4 tldr5 helpDetails helpGoal") {
  problems.push(`How to play must start with the short version, then the details: ${helpOrder.join(" ")}`);
}

// Keys the page and the code use.
const used = new Set();
for (const m of html.matchAll(/data-t(?:-label)?="(\w+)"/g)) used.add(m[1]);
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".mjs")) {
      const code = readFileSync(path, "utf8");
      for (const m of code.matchAll(/\btn?\(\s*"(\w+)"/g)) used.add(m[1]);
    }
  }
}
walk(join(pkg, "js"));
for (const key of used) if (!(key in en)) problems.push(`the page uses "${key}", which has no text`);
const unused = Object.keys(en).filter((k) => !used.has(k) && k !== "langNames");
if (unused.length) console.log(`texts no code names directly (check they are meant): ${unused.join(", ")}`);

console.log(`${Object.keys(en).length} texts in English, Czech and Slovak, ${used.size} used by the page`);
if (problems.length) {
  for (const p of problems) console.error(`  ${p}`);
  process.exitCode = 1;
} else console.log("all checks passed");
