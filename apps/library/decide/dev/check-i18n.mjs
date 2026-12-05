// Checks the English and Slovak texts without a browser (Node 22):
//  - both languages have exactly the same keys, none empty;
//  - plurals have the forms each language needs (English one and other; Slovak one, few, many and other), each with
//    its "#";
//  - every {placeholder} of an English text is in the Slovak one, and the other way round;
//  - every key the page and the code use exists (data-t and data-t-label in index.html; t("…"), tn("…") and keys
//    written as text in the modules; the colour sets' names), and every key is used;
//  - the app's name is never translated, and no text uses a word reserved for Zapli's own screens;
//  - the manifest's own texts (purposes) exist in both languages and fit their length.
// Run: node dev/check-i18n.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { STRINGS } from "../package/js/ui/strings.mjs";
import { PALETTES } from "../package/js/tools/wheel.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const { en, sk } = STRINGS;

const FORMS = { en: ["one", "other"], sk: ["one", "few", "many", "other"] };
const holes = (text) =>
  Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])
    .sort()
    .join(",");
const RESERVED = /\b(Zapli|anyApp|Allow|Don't allow|Android|iPhone)\b/;

for (const [lang, table] of Object.entries({ en, sk })) {
  const other = lang === "en" ? sk : en;
  for (const [key, value] of Object.entries(table)) {
    if (!(key in other)) problems.push(`${lang} has "${key}", the other language does not`);
    if (typeof value === "object") {
      const forms = Object.keys(value).sort().join(",");
      if (forms !== FORMS[lang].slice().sort().join(",")) problems.push(`${lang}.${key}: plural forms ${forms}`);
      for (const [form, text] of Object.entries(value)) {
        if (!text.includes("#")) problems.push(`${lang}.${key}.${form} has no "#"`);
      }
    } else if (!String(value).trim()) problems.push(`${lang}.${key} is empty`);
    const texts = typeof value === "object" ? Object.values(value) : [value];
    for (const text of texts) if (RESERVED.test(text)) problems.push(`${lang}.${key} uses a reserved word`);
  }
}
for (const key of Object.keys(en)) {
  if (!(key in sk)) continue;
  const a = typeof en[key] === "object" ? Object.values(en[key]).map(holes) : [holes(en[key])];
  const b = typeof sk[key] === "object" ? Object.values(sk[key]).map(holes) : [holes(sk[key])];
  if (new Set([...a, ...b]).size > 1) problems.push(`"${key}": placeholders differ between the forms or languages`);
}
if (en.appName !== "Decide" || sk.appName !== "Decide") problems.push("the app's name is translated");
if (!/Decide/.test(sk.version)) problems.push("the version line translates the app's name");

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
      for (const m of code.matchAll(/\btn?\(\s*"([A-Za-z0-9_]+)"/g)) {
        used.add(m[1]);
        if (!(m[1] in en)) problems.push(`${entry.name} asks for "${m[1]}", which no language has`);
      }
      // Keys written as text elsewhere: in a condition, a table or a variable ("spinIdle", { pick: "namesIdlePick" }).
      for (const m of code.matchAll(/"([A-Za-z][A-Za-z0-9_]*)"/g)) if (m[1] in en) used.add(m[1]);
    }
  }
};
walk(join(pkg, "js"));
for (const p of PALETTES) used.add(`palette_${p.id}`);
for (const key of used) if (!(key in en)) problems.push(`"${key}" is used but has no text`);
for (const key of Object.keys(en)) if (!used.has(key)) problems.push(`"${key}" is never used`);

// The manifest's texts.
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
for (const [id, perm] of Object.entries(manifest.permissions)) {
  const key = String(perm.purpose).replace(/^@/, "");
  const entry = manifest.i18n.strings[key];
  if (!entry) problems.push(`the purpose of ${id} has no text`);
  else
    for (const lang of ["en", "sk"]) {
      const text = entry[lang] || "";
      if (text.length < 10 || text.length > 140)
        problems.push(`the ${lang} purpose of ${id} is ${text.length} characters long`);
      if (RESERVED.test(text)) problems.push(`the ${lang} purpose of ${id} uses a reserved word`);
    }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`i18n: ok (${Object.keys(en).length} keys in each language, ${used.size} used)`);
