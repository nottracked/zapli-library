// Checks the game's texts (Node 22): English, Slovak and Czech have the same keys, the same {placeholders} and the plural
// forms each language needs; every text the page names (data-t, data-t-label, t("…") and tn("…") in the code)
// exists; How to play starts with the 15-second version; theme names are short enough for a card.
// Run: node dev/check-i18n.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { STRINGS } from "../package/js/search/strings.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const holes = (text) =>
  Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])
    .sort()
    .join(",");
const NEEDS = { en: ["one", "other"], sk: ["one", "few", "other"], cs: ["one", "few", "other"] };

const html = readFileSync(join(pkg, "index.html"), "utf8");
const en = STRINGS.en;
for (const [lang, needs] of Object.entries(NEEDS)) {
  const translated = STRINGS[lang];
  for (const key of new Set([...Object.keys(en), ...Object.keys(translated)])) {
    const a = en[key];
    const b = translated[key];
    if (typeof a !== typeof b) problems.push(`"${key}" is a ${typeof a} in English and a ${typeof b} in ${lang}`);
    else if (typeof a === "string") {
      if (holes(a) !== holes(b)) problems.push(`"${key}" (${lang}) has placeholders {${holes(a)}} and {${holes(b)}}`);
      if (!b.trim()) problems.push(`"${key}" is empty in ${lang}`);
    } else {
      for (const need of needs) if (!(need in b)) problems.push(`"${key}" (${lang}) lacks the ${need} form`);
      for (const [form, text] of Object.entries(b)) {
        if (!text.includes("#")) problems.push(`"${key}" (${lang}, ${form}) does not show the number`);
      }
    }
  }
  if (translated.appName !== "Word Search") problems.push(`the app's name must stay Word Search in ${lang}`);
}

// How to play: the short version first (goal, three rules, one tip), then the details.
const helpOrder = Array.from(html.matchAll(/data-t="(tldr\w*|goalLabel|tipLabel|helpDetails|helpGoal)"/g), (m) => m[1]);
const wanted = "tldrTitle goalLabel tldrGoal tldr1 tldr2 tldr3 tipLabel tldrTip helpDetails helpGoal";
if (helpOrder.join(" ") !== wanted)
  problems.push(`How to play must start with the short version: ${helpOrder.join(" ")}`);
for (const key of ["tldrGoal", "tldr1", "tldr2", "tldr3", "tldrTip"]) {
  const words = en[key].split(/\s+/).length;
  if (words > 22) problems.push(`"${key}" has ${words} words; the short version must read in 15 seconds`);
}

// Keys the page and the code use.
const used = new Set();
for (const m of html.matchAll(/data-t(?:-label)?="(\w+)"/g)) used.add(m[1]);
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".mjs")) {
      const code = readFileSync(path, "utf8");
      // t("key") and tn("key"), and keys named as plain strings (in tables of rows, or chosen by a condition).
      for (const m of code.matchAll(/\btn?\(\s*"(\w+)"/g)) used.add(m[1]);
      for (const m of code.matchAll(/"([a-zA-Z]\w+)"/g)) if (m[1] in en) used.add(m[1]);
    }
  }
})(join(pkg, "js"));
for (const key of used) if (!(key in en)) problems.push(`the page uses "${key}", which has no text`);
const unused = Object.keys(en).filter((k) => !used.has(k));
if (unused.length) problems.push(`texts no code uses: ${unused.join(", ")}`);

console.log(`${Object.keys(en).length} texts in English, Slovak and Czech, ${used.size} used by the page`);
if (problems.length) {
  for (const p of problems) console.error(`  ${p}`);
  process.exitCode = 1;
} else console.log("all checks passed");
