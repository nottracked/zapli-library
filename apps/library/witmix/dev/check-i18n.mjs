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
// Pitch Match's sheet offers singing in each language where a microphone can be opened, with one sentence on what it
// hears. Refused, the choice stays on the keys and one sentence says where to allow the microphone, without a menu
// path that differs between phones. Settings has no microphone row.
const refused = {
  mediaDevices: {
    getUserMedia: async () => {
      throw Object.assign(new Error("refused"), { name: "NotAllowedError" });
    },
  },
};
for (const [locale, keys, voice, hears, where] of [
  [
    "en-GB",
    "Tap the keys",
    "Sing it back",
    "Witmix hears the notes you hum, sing or whistle, in any octave; no sound is saved or sent.",
    "The microphone was not allowed, so you answer with the keys. To sing, allow the microphone for Witmix in Zapli’s permissions for this tool.",
  ],
  [
    "sk-SK",
    "Ťukať na klávesy",
    "Zaspievať",
    "Witmix počuje tóny, ktoré brumkáš, spievaš alebo pískaš, v ľubovoľnej oktáve; žiadny zvuk sa neukladá ani neodosiela.",
    "Mikrofón nebol povolený, preto odpovedáš klávesmi. Ak chceš spievať, povoľ mikrofón pre Witmix v povoleniach tohto nástroja v Zapli.",
  ],
  [
    "cs-CZ",
    "Klepat na klávesy",
    "Zazpívat",
    "Witmix slyší tóny, které broukáš, zpíváš nebo pískáš, v libovolné oktávě; žádný zvuk se neukládá ani neodesílá.",
    "Mikrofon nebyl povolen, proto odpovídáš klávesami. Pokud chceš zpívat, povol mikrofon pro Witmix v oprávněních tohoto nástroje v Zapli.",
  ],
]) {
  const { tap, sheet } = await page(locale, true, null, { navigator: refused, AudioContext: function () {} });
  tap("settings");
  assert.doesNotMatch(sheet.innerHTML, /data-action="mic"/);
  tap("game-echo");
  assert.ok(sheet.innerHTML.includes(`<button data-action="sing-keys" aria-pressed="true">${keys}</button>`), locale);
  assert.ok(sheet.innerHTML.includes(`<button data-action="sing-voice" aria-pressed="false">${voice}</button>`), locale);
  assert.ok(sheet.innerHTML.includes(hears), locale);
  tap("sing-voice");
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve));
  tap("game-echo");
  assert.ok(sheet.innerHTML.includes(`<button data-action="sing-keys" aria-pressed="true">${keys}</button>`), locale);
  assert.ok(sheet.innerHTML.includes(where), locale);
}
console.log("Passed English, Slovak, Czech, English fallback, singing in Pitch Match and where to allow a refused microphone.");
