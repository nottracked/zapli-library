// Numbered checklist for a native speaker. Flag short words missing from Word Wheel for a closer look.
// Run: node dev/review-sheet.mjs <file.md> [sk|cs|en]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { tileCount } from "../package/js/core/letters.mjs";
import { THEMES as EN } from "../package/js/data/themes-en.mjs";

const [, , out, lang = "sk"] = process.argv;
const names = { sk: "Slovak", cs: "Czech", en: "English" };
if (!out || !Object.hasOwn(names, lang)) {
  console.error("usage: node dev/review-sheet.mjs <file.md> [sk|cs|en]");
  process.exit(2);
}
const { THEMES, MESSAGES } = await import(`../package/js/data/themes-${lang}.mjs`);
const list = new URL(`../../word-wheel/package/data/words-${lang}.txt`, import.meta.url);
const known = new Set(existsSync(list) ? readFileSync(list, "utf8").split(/\s+/) : []);

const lines = [
  `# Word Search in ${names[lang]}`,
  "",
  "Tick each correctly spelled common noun that fits its theme.",
  known.size ? "Check words marked with an asterisk first. They fit a wheel but are missing from Word Wheel." : "",
  "",
];
let n = 0;
let marked = 0;
THEMES.forEach((theme, i) => {
  lines.push(lang === "en" ? `## ${theme.name}` : `## ${theme.name} (${EN[i].name})`, "");
  for (const w of theme.words.split(/\s+/).filter(Boolean)) {
    const star = known.size && tileCount(w, lang) <= 7 && !known.has(w) ? " \\*" : "";
    if (star) marked++;
    lines.push(`${++n}. [ ] ${w}${star}`);
  }
  lines.push("");
});
lines.push("## Hidden messages", "");
for (const m of MESSAGES) lines.push(`${++n}. [ ] ${m}`);
lines.push("");
writeFileSync(out, lines.join("\n"));
console.log(`wrote ${out}: ${n} lines to tick, ${marked} words marked to check first`);
