import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const source = html.slice(html.indexOf("const phrases ="), html.indexOf("function installExit"));
const markup = html.slice(html.indexOf("<body>"), html.indexOf("</dialog>"));
const controls = new Set([
  ...[...markup.matchAll(/(?:aria-label|title)="([^"]+)"/g)].map(m => m[1]),
  ...[...markup.matchAll(/>([^<>]+)</g)].map(m => m[1].trim()).filter(Boolean),
  ...[...html.matchAll(/\bviews:\s*(\[[^\]]+\])/g)].flatMap(m => JSON.parse(m[1])),
  ...[...html.matchAll(/\babout:\s*"([^"]+)"/g)].map(m => m[1]),
]);
const fixed = new Set(["Still Places", "Still Places 1.0.0", "Granada", "Kyoto", "La Jolla", "Thermae", "Aurelia", "W", "A", "S", "D", "L", "60%"]);
const visibleCode = html.replace(source, "");
for (const [locale, lang, exit] of [["en", "en", "Exit"], ["sk-SK", "sk", "Ukončiť"], ["cs_CZ", "cs", "Ukončit"], ["de", "en", "Exit"]]) {
  test("gallery, walk settings and warnings in " + locale, () => {
    const globals = { navigator: { language: locale, userAgent: "Android" } };
    globals.window = globals;
    const { language, phrases, tr, warning } = runInNewContext(source + "\n({language, phrases, tr, warning})", globals);
    assert.equal(language, lang);
    assert.equal(tr("Exit"), exit);
    for (const key of controls) {
      if (!fixed.has(key)) assert.ok(phrases[key], "Missing " + key);
    }
    for (const [english, pair] of Object.entries(phrases)) {
      assert.equal(pair.length, 2);
      assert.ok(pair.every(word => word.trim()));
      assert.ok(visibleCode.includes(english) || source.slice(source.indexOf("function phoneLanguage")).includes(english), "Unused " + english);
    }
    assert.ok(!warning(Error("shader")).includes("WebGL"));
    assert.match(warning(Error("WebGL 2")), /WebGL 2/);
    assert.doesNotMatch(warning(Error("WebGL 2")), /iPhone/);
    globals.zapli = {};
    assert.doesNotMatch(warning(Error("WebGL 2")), /iPhone/);
    globals.navigator.userAgent = "iPhone";
    assert.equal(warning(Error("WebGL 2")), tr("This walk needs WebGL 2. Your device cannot start 3D graphics here."));
  });
}
