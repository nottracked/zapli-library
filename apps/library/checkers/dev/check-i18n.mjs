// Checks the English and Slovak texts without a browser (Node 22):
//  - both languages have exactly the same keys, none empty;
//  - plurals have the forms each language needs (English one and other; Slovak one, few, many and other), each with
//    its "#";
//  - every {placeholder} of an English text is in the Slovak one, and the other way round;
//  - every key the page and the code use exists: data-t and data-t-label in index.html, t("…") and tn("…") in the
//    modules, keys picked in a condition or set as a message ({ key: "…" }), and the keys made from names (rule_…,
//    ruleShort_…, level0 to level3, why_…, whyRule_…, end_…);
//  - every key is used;
//  - number groups ("8 × 8") use no-break spaces, never a plain space;
//  - the game's name is never translated, and no text uses a word reserved for Zapli's own screens;
//  - every capability's purpose in the manifest has an English and a Slovak text.
// Run: node dev/check-i18n.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { STRINGS } from "../package/js/ui/strings.mjs";
import { RULE_IDS } from "../package/js/game/rules.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const { en, sk } = STRINGS;

const FORMS = { en: ["one", "other"], sk: ["one", "few", "many", "other"] };
const holes = (text) =>
  Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])
    .sort()
    .join(",");

for (const [lang, table] of Object.entries({ en, sk })) {
  const other = lang === "en" ? sk : en;
  for (const [key, value] of Object.entries(table)) {
    if (!(key in other)) problems.push(`${lang} has "${key}", the other language does not`);
    if (typeof value === "object") {
      const forms = Object.keys(value).sort().join(",");
      if (forms !== FORMS[lang].slice().sort().join(",")) problems.push(`${lang}.${key}: plural forms ${forms}`);
      for (const [form, text] of Object.entries(value))
        if (!text.includes("#")) problems.push(`${lang}.${key}.${form} has no "#"`);
    } else if (!String(value).trim()) problems.push(`${lang}.${key} is empty`);
    const texts = typeof value === "object" ? Object.values(value) : [value];
    for (const text of texts) {
      if (/\b(Zapli|Allow|Don't allow)\b/.test(text)) problems.push(`${lang}.${key} uses a reserved word`);
      if (/\d [×x] \d/.test(text)) problems.push(`${lang}.${key} has a plain space inside a number group`);
    }
  }
}
for (const key of Object.keys(en)) {
  if (!(key in sk)) continue;
  const a = typeof en[key] === "object" ? en[key].other : en[key];
  const b = typeof sk[key] === "object" ? sk[key].other : sk[key];
  if (holes(a) !== holes(b)) problems.push(`"${key}": placeholders {${holes(a)}} in English, {${holes(b)}} in Slovak`);
}
if (en.appName !== "Checkers" || sk.appName !== "Checkers") problems.push("the game's name is translated");
if (!/^Checkers /.test(sk.version)) problems.push("the version line translates the game's name");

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
      for (const m of code.matchAll(/(?:[?:=(,]|\[)\s*"([A-Za-z0-9_]+)"/g)) if (m[1] in en) used.add(m[1]);
    }
  }
};
walk(join(pkg, "js"));
for (const id of RULE_IDS) for (const p of ["rule_", "ruleShort_", "whyRule_"]) used.add(p + id);
for (let k = 0; k < 4; k++) used.add(`level${k}`);
for (const w of ["mustCapture", "kingFirst", "most", "continue", "forward", "short", "notYours", "blocked", "far"])
  used.add(`why_${w}`);
for (const e of ["agreed", "repetition", "few"]) used.add(`end_${e}`);
for (const k of used) if (!(k in en)) problems.push(`the code uses "${k}", which the texts do not have`);
for (const k of Object.keys(en)) if (!used.has(k)) problems.push(`"${k}" is in the texts, but nothing uses it`);

const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const manifestStrings = (manifest.i18n && manifest.i18n.strings) || {};
for (const [id, perm] of Object.entries(manifest.permissions || {})) {
  const key = (/^@(\w+)$/.exec(String(perm.purpose)) || [])[1];
  const entry = key && manifestStrings[key];
  if (!entry) {
    problems.push(`the purpose of ${id} is not a key of the manifest's strings`);
    continue;
  }
  for (const lang of ["en", "sk"]) {
    const text = String(entry[lang] || "").trim();
    if (text.length < 10 || text.length > 140)
      problems.push(`the ${lang} purpose of ${id} is ${text.length} characters long`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`texts: ok (${Object.keys(en).length} keys in English and Slovak, ${used.size} used)`);
