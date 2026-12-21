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
// The microphone switch starts on. Turned off and on again where the microphone is refused, it stays off and its
// sentence says where to allow it, without a menu path that differs between phones.
const refused = {
  mediaDevices: {
    getUserMedia: async () => {
      throw Object.assign(new Error("refused"), { name: "NotAllowedError" });
    },
  },
};
for (const [locale, where] of [
  ["en-GB", "To use it, allow the microphone for Witmix in Zapli’s permissions for this tool."],
  ["sk-SK", "Ak ho chceš používať, povoľ mikrofón pre Witmix v povoleniach tohto nástroja v Zapli."],
  ["cs-CZ", "Pokud ho chceš používat, povol mikrofon pro Witmix v oprávněních tohoto nástroje v Zapli."],
]) {
  const { tap, sheet } = await page(locale, true, null, { navigator: refused, AudioContext: function () {} });
  tap("settings");
  assert.match(sheet.innerHTML, /<button data-action="mic" role="switch" aria-checked="true" class="toggle">/);
  tap("mic");
  tap("settings");
  assert.match(sheet.innerHTML, /<button data-action="mic" role="switch" aria-checked="false" class="toggle">/);
  tap("mic");
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve));
  tap("settings");
  assert.match(sheet.innerHTML, /<button data-action="mic" role="switch" aria-checked="false" class="toggle">/);
  assert.ok(sheet.innerHTML.includes(where), locale);
}
console.log("Passed English, Slovak, Czech, English fallback and where to allow a refused microphone.");
