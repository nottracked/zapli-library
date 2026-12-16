// Checks the English, Slovak and Czech texts without a browser (Node 22):
//  - all three languages have exactly the same keys, none empty;
//  - plurals have the forms each language needs (English one and other; Slovak and Czech one, few, many and other), each with
//    its "#";
//  - every {placeholder} of an English text is in each translation, and the other way round;
//  - every key the page and the code use exists: data-t and data-t-label in index.html, t("…") and tn("…") in the
//    modules, and the keys made from names (power_…, powerAbout_…, world_…, worldAbout_…, brick_…);
//  - every level has a name in all three languages;
//  - the game's name is never translated.
// Run: node dev/check-i18n.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pickLang, createI18n, SUPPORTED } from "../package/js/core/i18n.mjs";
import { normSettings } from "../package/js/ui/progress.mjs";
import { STRINGS } from "../package/js/ui/strings.mjs";
import { POWERS } from "../package/js/game/game.mjs";
import { WORLDS, LEVELS } from "../package/js/game/levels.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const { en } = STRINGS;

const FORMS = { en: ["one", "other"], sk: ["one", "few", "many", "other"], cs: ["one", "few", "many", "other"] };
const holes = (text) =>
  Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])
    .sort()
    .join(",");

for (const [lang, table] of Object.entries(STRINGS)) {
  for (const key of Object.keys(en)) if (!(key in table)) problems.push(`Missing ${lang}.${key}`);
  for (const [key, value] of Object.entries(table)) {
    if (!(key in en)) problems.push(`Unknown key ${lang}.${key}`);
    const original = en[key];
    if (typeof value !== typeof original) problems.push(`${lang}.${key}: plural mismatch`);
    const expected = holes(typeof original === "object" ? original.other : original);
    for (const text of typeof value === "object" ? Object.values(value) : [value]) {
      if (holes(text) !== expected)
        problems.push(`${lang}.${key}: expected placeholders ${expected}, got ${holes(text)}`);
    }
    if (typeof value === "object") {
      const forms = Object.keys(value).sort().join(",");
      if (forms !== FORMS[lang].slice().sort().join(",")) problems.push(`${lang}.${key}: plural forms ${forms}`);
      for (const [form, text] of Object.entries(value)) {
        if (!text.includes("#")) problems.push(`${lang}.${key}.${form} has no "#"`);
      }
    } else if (!String(value).trim()) problems.push(`${lang}.${key} is empty`);
  }
}
for (const table of Object.values(STRINGS)) {
  if (table.appName !== "Bricks") problems.push("the game's name is translated");
}

// Keys the page and the code use.
const used = new Set();
const html = readFileSync(join(pkg, "index.html"), "utf8");
for (const lang of Object.keys(FORMS)) {
  if (!SUPPORTED.includes(lang) || !STRINGS[lang] || !html.includes(`name="ui" value="${lang}"`))
    problems.push(`missing language choice: ${lang}`);
  if (normSettings({ ui: lang }).ui !== lang) problems.push(`cannot save language: ${lang}`);
}
for (const locale of ["cs", "cs-CZ", "CS_cz"]) {
  if (pickLang(null, locale) !== "cs" || pickLang("sk", locale) !== "sk")
    problems.push(`incorrect language choice for ${locale}`);
}
const i18n = createI18n(STRINGS);
i18n.setLang(pickLang("cs", "sk-SK"));
if (i18n.t("settings") !== "Nastavení") problems.push("Czech settings are missing");
for (const [key, value] of Object.entries(STRINGS.cs)) {
  if (typeof value !== "object") continue;
  for (const [n, form] of [
    [1, "one"],
    [3, "few"],
    [5, "other"],
  ]) {
    if (i18n.tn(key, n) !== value[form]?.replace("#", String(n))) problems.push(`wrong Czech plural for ${n} (${key})`);
  }
}
for (const m of html.matchAll(/data-t(?:-label)?="([^"]+)"/g)) used.add(m[1]);
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".mjs")) {
      const code = readFileSync(path, "utf8");
      for (const m of code.matchAll(/\btn?\(\s*"([A-Za-z0-9_]+)"/g)) used.add(m[1]);
      // Keys picked in a condition: t(cleared ? "dayCleared" : "dayNone").
      for (const m of code.matchAll(/[?:]\s*"([A-Za-z0-9_]+)"/g)) if (m[1] in en) used.add(m[1]);
      for (const m of code.matchAll(/\[\s*"(st[A-Z]\w+|resultScore|resultBest|waveReached|brick_\w+)"/g))
        used.add(m[1]);
    }
  }
};
walk(join(pkg, "js"));
for (const p of POWERS) used.add(`power_${p}`).add(`powerAbout_${p}`);
for (const w of WORLDS) used.add(`world_${w.key}`).add(`worldAbout_${w.key}`);
for (const k of used) if (!(k in en)) problems.push(`the code uses "${k}", which the texts do not have`);
for (const k of Object.keys(en)) if (!used.has(k)) problems.push(`"${k}" is in the texts, but nothing uses it`);

for (const l of LEVELS) {
  if (!l.name || !String(l.name.en || "").trim() || !String(l.name.sk || "").trim() || !String(l.name.cs || "").trim())
    problems.push(`level ${l.id}: a name is missing`);
}

const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const manifestStrings = (manifest.i18n && manifest.i18n.strings) || {};
for (const [id, perm] of Object.entries(manifest.permissions || {})) {
  const key = (/^@(\w+)$/.exec(String(perm.purpose)) || [])[1];
  const entry = key && manifestStrings[key];
  if (!entry) {
    problems.push(`the purpose of ${id} is not a key of the manifest's strings`);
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
console.log(`texts: ok (${Object.keys(en).length} keys in each language, ${used.size} used by the page and code)`);
