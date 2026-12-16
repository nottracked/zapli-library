import assert from "node:assert/strict";
import { page } from "./page.mjs";
for (const [locale, language, session, exit, pause, story] of [
  ["en-GB", "en", "Daily session", "Exit", "Settings", "The Last Train"],
  ["sk-SK", "sk", "Denný tréning", "Ukončiť", "Nastavenia", "Posledný vlak"],
  ["cs-CZ", "cs", "Denní trénink", "Ukončit", "Nastavení", "Poslední vlak"],
  ["de", "en", "Daily session", "Exit", "Settings", "The Last Train"],
]) {
  const { tap, main, document, sheet } = await page(locale);
  assert.equal(document.documentElement.lang, language);
  assert.ok(main.innerHTML.includes(session));
  assert.ok(main.innerHTML.includes(">" + exit + "</button>"));
  tap("settings");
  assert.ok(sheet.innerHTML.includes(pause));
  tap("stories");
  assert.ok(main.innerHTML.includes(story));
  assert.ok(main.innerHTML.includes(">" + exit + "</button>"));
}
console.log("Passed English, Slovak, Czech and English fallback.");
