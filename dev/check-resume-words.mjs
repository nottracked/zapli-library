// A Czech phone previously started in English. Its first translated menu should still open the existing puzzle.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import test from "node:test";

for (const name of ["word-search", "word-wheel", "hidden-word"]) {
  const script = readFileSync(new URL("../apps/library/" + name + "/package/js/main.mjs", import.meta.url), "utf8");
  const source = script.match(/^function wordsLang\(\) \{[\s\S]+?^\}|^const wordsLang = .+;$/m)[0];
  const choose = (phone, ui, words, saved) => runInNewContext(source + "\nwordsLang()", {
    settings: { ui, words },
    uiLang: () => ui === "auto" ? phone : ui,
    progressOf: (lang) => ({ endless: saved.includes(lang) ? {} : null, open: {}, level: 0 }),
    gamesOf: (lang) => ({ daily: saved.includes(lang) ? { today: {} } : {}, practice: {} }),
  });
  test(name + " keeps the puzzle language separate from the translated menu", () => {
    assert.equal(choose("cs", "auto", null, ["en"]), "en");
    assert.equal(choose("cs", "auto", null, []), "cs");
    assert.equal(choose("cs", "auto", "sk", ["en"]), "sk");
    assert.equal(choose("cs", "auto", "cs", ["en"]), "cs");
    assert.equal(choose("cs", "auto", null, ["en", "cs"]), "cs");
    assert.equal(choose("cs", "cs", null, ["en"]), "cs");
    assert.equal(choose("sk", "auto", null, ["en"]), "sk");
    assert.equal(choose("en", "auto", null, ["cs"]), "en");
  });
}
