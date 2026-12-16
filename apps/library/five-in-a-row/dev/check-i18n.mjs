// Checks the English, Slovak and Czech texts without a browser (Node 22):
//  - all languages have exactly the same keys, none empty;
//  - plurals have the forms each language needs (English one and other; Slovak and Czech one, few, many and other), each with
//    its "#";
//  - every {placeholder} of an English text appears in every translation and vice versa;
//  - every key the page and the code use exists: data-t and data-t-label in index.html, t("…") and tn("…") in the
//    modules, keys picked in a condition or set as a message ({ key: "…" }), and the keys made from names (level0
//    to level3, rule_…, opening_…, forbidden_…);
//  - every key is used;
//  - the game's name is never translated, and no text uses a word reserved for Zapli's own screens;
//  - every capability's purpose in the manifest has a text in every language.
// Run: node dev/check-i18n.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pickLang, SUPPORTED } from "../package/js/core/i18n.mjs";
import { STRINGS } from "../package/js/ui/strings.mjs";
import { RULES, OPENINGS } from "../package/js/game/rules.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const { en } = STRINGS;
if (
  pickLang("auto", "cs-CZ") !== "cs" ||
  pickLang("auto", "CS_cz") !== "cs" ||
  pickLang("cs", "en-US") !== "cs" ||
  pickLang("sk", "cs-CZ") !== "sk" ||
  pickLang("auto", "de-AT") !== "en"
)
  problems.push("phone and chosen languages");
if (SUPPORTED.some((code) => !STRINGS[code])) problems.push("missing language table");

const FORMS = { en: ["one", "other"], sk: ["one", "few", "many", "other"], cs: ["one", "few", "many", "other"] };
const holes = (text) =>
  Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])
    .sort()
    .join(",");

for (const [lang, table] of Object.entries(STRINGS)) {
  for (const [key, value] of Object.entries(table)) {
    if (!(key in en)) problems.push(`${lang} has "${key}", missing in English`);
    if (typeof value === "object") {
      const forms = Object.keys(value).sort().join(",");
      if (forms !== FORMS[lang].slice().sort().join(",")) problems.push(`${lang}.${key}: plural forms ${forms}`);
      for (const [form, text] of Object.entries(value)) {
        if (!text.includes("#")) problems.push(`${lang}.${key}.${form} has no "#"`);
      }
    } else if (!String(value).trim()) problems.push(`${lang}.${key} is empty`);
    const texts = typeof value === "object" ? Object.values(value) : [value];
    for (const text of texts) {
      if (/\b(Zapli|anyApp|Allow|Don't allow)\b/.test(text)) problems.push(`${lang}.${key} uses a reserved word`);
    }
  }
}
for (const [lang, table] of Object.entries(STRINGS)) {
  for (const [key, source] of Object.entries(en)) {
    if (!(key in table) || typeof source !== typeof table[key]) {
      problems.push(`${lang} has a missing or mismatched "${key}"`);
      continue;
    }
    const forms = (value) => (typeof value === "object" ? Object.values(value) : [value]);
    if (new Set([...forms(source), ...forms(table[key])].map(holes)).size > 1)
      problems.push(`${lang}.${key}: placeholders differ between forms or languages`);
  }
  if (table.appName !== "Five in a Row" || !table.version?.startsWith("Five in a Row "))
    problems.push(`${lang}: name or version line is translated`);
}

// Keys the page and the code use.
const used = new Set();
const html = readFileSync(join(pkg, "index.html"), "utf8");
for (const m of html.matchAll(/data-t(?:-label)?="([^"]+)"/g)) used.add(m[1]);
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".mjs") && entry.name !== "strings.mjs") {
      const code = readFileSync(path, "utf8");
      for (const m of code.matchAll(/\btn?\(\s*"([A-Za-z0-9_]+)"/g)) used.add(m[1]);
      for (const m of code.matchAll(/\bkey:\s*"([A-Za-z0-9_]+)"/g)) used.add(m[1]);
      // Keys picked in a condition or kept in a variable: t(won ? "youWin" : "youLose"), verdict = "…".
      for (const m of code.matchAll(/(?:[?:=]|\[)\s*"([A-Za-z0-9_]+)"/g)) if (m[1] in en) used.add(m[1]);
    }
  }
};
walk(join(pkg, "js"));
for (let k = 0; k < 4; k++) used.add(`level${k}`);
for (const r of RULES) used.add(`rule_${r}`);
for (const o of OPENINGS) used.add(`opening_${o}`);
for (const f of ["threeThree", "fourFour", "overline"]) used.add(`forbidden_${f}`);
for (const k of used) if (!(k in en)) problems.push(`the code uses "${k}", which the texts do not have`);
for (const k of Object.keys(en)) if (!used.has(k)) problems.push(`"${k}" is in the texts, but nothing uses it`);

// The manifest's own texts: every capability's purpose is a key of the manifest's strings, so Zapli's install screen
// shows it in the phone's language, with a text in every language of 10 to 140 characters.
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const manifestStrings = (manifest.i18n && manifest.i18n.strings) || {};
for (const [id, perm] of Object.entries(manifest.permissions || {})) {
  const key = (/^@(\w+)$/.exec(String(perm.purpose)) || [])[1];
  const entry = key && manifestStrings[key];
  if (!entry) {
    problems.push(`the purpose of ${id} is not a key of the manifest's strings, so it shows in one language only`);
    continue;
  }
  for (const lang of SUPPORTED) {
    const text = String(entry[lang] || "").trim();
    if (text.length < 10 || text.length > 140)
      problems.push(`the ${lang} purpose of ${id} is ${text.length} characters long`);
  }
  if (entry.en === entry.sk || entry.en === entry.cs) problems.push(`the purpose of ${id} is not translated`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`texts: ok (${Object.keys(en).length} keys in English, Slovak and Czech, ${used.size} used)`);
