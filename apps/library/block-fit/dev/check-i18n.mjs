// Checks the English, Slovak and Czech texts without a browser (Node 22):
//  - all three languages have exactly the same keys, none empty;
//  - plurals have the forms each language needs (English one and other; Slovak and Czech one, few, many and other), each with
//    its "#";
//  - every {placeholder} of an English text is in each translation, and the other way round;
//  - every key the page and the code use exists: data-t and data-t-label in index.html, t("…") and tn("…") in the
//    modules, any quoted key named in the code (the result card's buttons), and the keys made from names (piece_…,
//    colour_…, mark_…);
//  - every text is used;
//  - the game's name is never translated;
//  - number-and-sign groups never break across lines: no plain space beside "×" ("8 × 8" keeps no-break spaces)
//    and none before a "·" separator, in the texts, in index.html and in the texts js/main.mjs puts together;
//  - every capability's purpose in the manifest has a text in each language.
// Run: node dev/check-i18n.mjs

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pickLang, createI18n, SUPPORTED } from "../package/js/core/i18n.mjs";
import { normSettings } from "../package/js/ui/progress.mjs";
import { STRINGS } from "../package/js/ui/strings.mjs";
import { ORDER } from "../package/js/game/pieces.mjs";
import { PALETTE } from "../package/js/render/paint.mjs";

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
  if (table.appName !== "Block Fit") problems.push("the game's name is translated");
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
if (i18n.t("exitTool") !== "Ukončit") problems.push("Czech Exit is missing");
if (!i18n.t("turningNote").includes("uložené hry") || !i18n.t("helpTurning1").includes("uložené hry"))
  problems.push("Czech turning instructions must cover saved games");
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
for (const m of html.matchAll(/data-t(?:-label|-aria)?="([^"]+)"/g)) used.add(m[1]);
let named = 0;
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".mjs") && entry.name !== "strings.mjs") {
      const code = readFileSync(path, "utf8");
      for (const m of code.matchAll(/\btn?\(\s*"([A-Za-z0-9_]+)"/g)) {
        used.add(m[1]);
        named++;
      }
      // Keys named as plain quoted words, such as the result card's buttons: ["playAgain", restartSession].
      for (const m of code.matchAll(/"([A-Za-z][A-Za-z0-9_]*)"/g)) if (m[1] in en) used.add(m[1]);
    }
  }
};
walk(join(pkg, "js"));
for (const s of ORDER) used.add(`piece_${s}`);
for (const c of PALETTE) used.add(`colour_${c.name}`).add(`mark_${c.mark}`);
for (const k of used) if (!(k in en)) problems.push(`the code uses "${k}", which the texts do not have`);
for (const k of Object.keys(en)) if (!used.has(k)) problems.push(`"${k}" is in the texts, but nothing uses it`);
if (named < 100) problems.push(`only ${named} t() calls found: the pattern no longer matches the code`);

// Number-and-sign groups: a plain space beside "×" or before "·" lets a line break there ("8" | "× 8").
const loose = /[ \t]×|×[ \t]|[ \t]·/;
let groups = 0;
for (const [lang, table] of Object.entries(STRINGS)) {
  for (const [key, value] of Object.entries(table)) {
    for (const text of typeof value === "object" ? Object.values(value) : [value]) {
      if (/[×·]/.test(text)) groups++;
      if (loose.test(text)) problems.push(`${lang}.${key}: a plain space beside "×" or before "·" (use \\u00a0)`);
    }
  }
}
const pageText = html.replace(/<!--[\s\S]*?-->/g, "").replace(/&nbsp;/g, " ");
for (const line of pageText.split("\n")) {
  if (/[×·]/.test(line)) groups++;
  if (loose.test(line))
    problems.push(`index.html: a plain space beside "×" or before "·": ${line.trim().slice(0, 70)}`);
}
const mainCode = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
for (const line of mainCode.split("\n")) {
  if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
  if (/[×·]/.test(line)) groups++;
  if (loose.test(line))
    problems.push(`js/main.mjs: a plain space beside "×" or before "·": ${line.trim().slice(0, 70)}`);
}
if (groups < 20) problems.push(`only ${groups} texts with "×" or "·" found: the pattern no longer matches`);

// The manifest's own texts: every capability's purpose is a key of the manifest's strings, so Zapli's install screen
// shows it in the phone's language, with a text in each language of 10 to 140 characters.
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
console.log(`texts: ok (${Object.keys(en).length} keys in each language, ${used.size} used by the page and code)`);
