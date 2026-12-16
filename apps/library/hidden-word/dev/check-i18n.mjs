// Checks the game's texts (Node 22): English, Czech and Slovak have the same keys, the same {placeholders} and the plural
// forms each language needs; every text the page names (data-t, data-t-label, t("…") and tn("…") in the code)
// exists, and every text exists for a reason; How to play starts with its 15-second version; the app's name stays
// Hidden Word. The manifest's own texts (install purposes) are checked the same way.
// Run: node dev/check-i18n.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createI18n, pickLang, SUPPORTED } from "../package/js/core/i18n.mjs";
import { STRINGS } from "../package/js/game/strings.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const holes = (text) =>
  Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])
    .sort()
    .join(",");
const NEEDS = { en: ["one", "other"], sk: ["one", "few", "many", "other"], cs: ["one", "few", "many", "other"] };

const html = readFileSync(join(pkg, "index.html"), "utf8");
const en = STRINGS.en;
for (const lang of Object.keys(NEEDS)) {
  const table = STRINGS[lang];
  if (!table || !SUPPORTED.includes(lang)) {
    problems.push(`Missing language ${lang}`);
    continue;
  }
  for (const key of new Set([...Object.keys(en), ...Object.keys(table)])) {
    if (!(key in en) || !(key in table)) {
      problems.push(`"${key}" missing in ${key in en ? lang : "en"}`);
      continue;
    }
    const a = en[key];
    const b = table[key];
    if (typeof a !== typeof b) problems.push(`"${key}" is a ${typeof a} in English and a ${typeof b} in ${lang}`);
    else if (typeof a === "string") {
      if (holes(a) !== holes(b)) problems.push(`"${key}" (${lang}) has placeholders {${holes(a)}} and {${holes(b)}}`);
      if (!b.trim()) problems.push(`"${key}" is empty in ${lang}`);
    } else {
      for (const need of NEEDS[lang]) if (!(need in b)) problems.push(`"${key}" (${lang}) lacks the ${need} form`);
      for (const [form, text] of Object.entries(b)) {
        if (!text.includes("#") && !(form === "one" && /(^|\s)(one|první|prvý|jeden|jednou)(\s|$)/i.test(text))) {
          problems.push(`"${key}" (${lang}, ${form}) does not show the number`);
        }
      }
    }
  }
  if (table.appName !== "Hidden Word" || !table.shareHead?.startsWith("Hidden Word")) {
    problems.push(`The app name must stay Hidden Word in ${lang}`);
  }
}
for (const [choice, locale, expected] of [
  [null, "cs-CZ", "cs"],
  [null, "CS_cz", "cs"],
  ["sk", "cs", "sk"],
  ["cs", "en", "cs"],
  [null, "fr-FR", "en"],
]) {
  if (pickLang(choice, locale) !== expected) problems.push(`bad locale selection for ${choice}, ${locale}`);
}
const i18n = createI18n(STRINGS);
i18n.setLang("cs");
for (const [n, expected] of [
  [1, "1 písmeno"],
  [4, "4 písmena"],
  [5, "5 písmen"],
]) {
  if (i18n.tn("letters", n) !== expected) problems.push(`bad Czech plural for ${n}`);
}

// How to play starts with the short version (goal, the marks, using them, the hint, one tip), then the details.
const helpOrder = Array.from(html.matchAll(/data-t="(tldr\w*|helpDetails|helpMarks)"/g), (m) => m[1]);
if (helpOrder.join(" ") !== "tldrTitle tldr1 tldr2 tldr3 tldr4 tldr5 helpDetails helpMarks") {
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
      for (const m of code.matchAll(/(?:pill|switched): "(\w+)"/g)) used.add(m[1]);
      // Keys picked by a condition, t(x ? "a" : "b"): counted when they are texts.
      for (const m of code.matchAll(/\? "(\w+)" : "(\w+)"/g)) {
        for (const k of [m[1], m[2]]) if (k in en) used.add(k);
      }
    }
  }
}
walk(join(pkg, "js"));
for (const key of used) if (!(key in en)) problems.push(`the page uses "${key}", which has no text`);
const unused = Object.keys(en).filter((k) => !used.has(k));
if (unused.length) problems.push(`texts no code names: ${unused.join(", ")}`);

// The manifest's texts: all languages, and an install purpose of 10 to 140 characters.
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
for (const [key, value] of Object.entries(manifest.i18n.strings)) {
  for (const lang of Object.keys(NEEDS)) {
    const text = value[lang];
    if (!text) problems.push(`manifest text "${key}" has no ${lang}`);
    else if (text.length < 10 || text.length > 140)
      problems.push(`manifest text "${key}" (${lang}) is ${text.length} long`);
  }
}

console.log(`${Object.keys(en).length} texts in English, Czech and Slovak, ${used.size} used by the page`);
if (problems.length) {
  for (const p of problems) console.error(`  ${p}`);
  process.exitCode = 1;
} else console.log("all checks passed");
