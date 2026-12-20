import assert from "node:assert/strict";
import { page } from "./page.mjs";
for (const [locale, language, session, exit, pause, story, find] of [
  ["en-GB", "en", "Daily session", "Exit", "Settings", "The Last Train", "Find my level"],
  ["sk-SK", "sk", "Denný tréning", "Ukončiť", "Nastavenia", "Posledný vlak", "Zistiť moju úroveň"],
  ["cs-CZ", "cs", "Denní trénink", "Ukončit", "Nastavení", "Poslední vlak", "Zjistit mou úroveň"],
  ["de", "en", "Daily session", "Exit", "Settings", "The Last Train", "Find my level"],
]) {
  const { tap, main, document, sheet } = await page(locale);
  tap("game-sums");
  assert.ok(sheet.innerHTML.includes(find));
  tap("levels");
  assert.ok(sheet.innerHTML.includes(find));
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
