// The three built-in games embed their text tables and language selection in the page.
// Run with Node 22. No browser, network or storage needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext, Script } from "node:vm";

function checkShape(expected, actual, path) {
  // Litadlo keeps the English sector, enemy and item names in its game rules.
  if (expected === null) return;
  assert.equal(typeof actual, typeof expected, path);
  if (typeof expected === "string") {
    if (expected) assert.ok(actual.trim().length, path);
  } else if (typeof expected === "object") {
    assert.equal(Array.isArray(actual), Array.isArray(expected), path);
    for (const [k, value] of Object.entries(expected)) checkShape(value, actual[k], path + "." + k);
  }
}

for (const [app, key, nouns] of [
  ["mines", "nMines", ["mina", "miny", "min"]],
  ["solitaire", "nCards", ["karta", "karty", "karet"]],
  ["gridfire", "nSeconds", ["sekunda", "sekundy", "sekund"]],
]) {
  const page = readFileSync(new URL("../../" + app + "/index.html", import.meta.url), "utf8");
  for (const [, js] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Script(js);
  const section = (start, end) => {
    const a = page.indexOf(start);
    const b = page.indexOf(end, a);
    assert.ok(a >= 0 && b > a, app + " missing " + start);
    return page.slice(a, b);
  };
  let script = section("const STRINGS =", "function translatePage()");
  if (app === "solitaire") {
    script += section("const isLanguage =", "function setLang(");
    script += section("const SIZES =", "function normProgress(");
    script += "lang = pickLang(normSettings({ lang: choice }).lang); words = STRINGS[lang];\n";
    assert.match(page, /id="lang-cs" value="cs"/);
  }
  const load = (locale, browser = "en", choice = "auto", intl = Intl) =>
    runInNewContext(script + "({ STRINGS, lang, words, t, tn })", {
      window: { zapli: { app: { locale: () => locale } } },
      navigator: { language: browser },
      choice,
      Intl: intl,
    });
  const { STRINGS, words, t, tn } = load("cs-CZ");
  checkShape(STRINGS.en, STRINGS.sk, app + ".sk");
  checkShape(STRINGS.sk, STRINGS.cs, app + ".cs");
  assert.equal(words.appName, STRINGS.en.appName);
  for (const [, k] of page.matchAll(/data-t(?:-label|-keys|-rich)?="([^"]+)"/g)) {
    assert.ok(k in words && typeof t(k) === "string", app + "." + k);
  }
  for (const tag of ["cs", "cs-CZ", "CS_cz"]) {
    assert.equal(load(tag, "sk").lang, "cs");
    assert.equal(load("", tag).lang, "cs");
  }
  assert.equal(load("sk-SK", "cs").lang, "sk");
  assert.equal(load("de-DE", "cs").lang, "en");
  if (app === "solitaire") {
    assert.equal(load("sk", "sk", "cs").lang, "cs");
    assert.equal(load("cs", "cs", "en").lang, "en");
    assert.equal(load("cs", "cs", "invalid").lang, "cs");
    assert.equal(words.card({ s: 2, r: 1, rank: words.ranks[1] }), "křížové eso");
    assert.equal(words.card({ s: 1, r: 13, rank: words.ranks[13] }), "srdcový král");
    assert.equal(words.card({ s: 0, r: 12, rank: words.ranks[12] }), "piková dáma");
  }
  for (const format of [tn, load("cs", "en", "auto", {}).tn]) {
    for (const n of [0, 1, 2, 4, 5, 21]) {
      assert.equal(format(key, n), n + " " + nouns[n === 1 ? 0 : n >= 2 && n <= 4 ? 1 : 2]);
    }
  }
  console.log(app, Object.keys(words).length, "Czech entries, language selection and plurals OK");
}
