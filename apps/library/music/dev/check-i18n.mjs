// Check the self-contained pages' language selection, permissions and translated content.
// Run with Node 22. Neither the device bridge nor WebGL is required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext, Script } from "node:vm";

function checkShape(expected, actual, key) {
  assert.equal(typeof actual, typeof expected, key);
  if (typeof expected === "string" && expected.trim()) assert.ok(actual.trim(), key);
  if (typeof expected === "object") {
    assert.equal(Array.isArray(expected), Array.isArray(actual), key);
    for (const [k, v] of Object.entries(expected)) checkShape(v, actual[k], key + "." + k);
  }
}

for (const app of ["music", "pocket-scan", "render-lab"]) {
  const page = readFileSync(new URL("../../" + app + "/index.html", import.meta.url), "utf8");
  for (const [, js] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Script(js);
  const manifest = JSON.parse(page.match(/<script [^>]+zapli-manifest[^>]*>([\s\S]*?)<\/script>/)[1]);
  for (const { purpose } of [...Object.values(manifest.permissions), ...(manifest.dataFlows || [])]) {
    assert.ok(purpose.startsWith("@"), app + " permission " + purpose);
    const translation = manifest.i18n.strings[purpose.slice(1)];
    assert.ok(translation?.cs?.trim() && translation?.en?.trim(), app + " " + purpose);
  }
  const section = (start, end) => {
    const a = page.indexOf(start),
      b = page.indexOf(end, a);
    assert.ok(a >= 0 && b > a, app + " missing " + start);
    return page.slice(a, b);
  };
  const render = app === "render-lab";
  const music = app === "music";
  let script;
  if (render) {
    script =
      section("const Z = window.zapli;", "const motionQuery =") +
      section("const gpuName =", "async function mountBench(") +
      section("const SCENES =", "function thumbSvg(").replace(/mount: mount\w+/g, "mount: null") +
      "({lang, scenes: SCENES, tests: BENCH_TESTS, scoreText})";
  } else {
    script = section("const STRINGS =", music ? "const fold =" : "/* ---------- icons + illustrations");
    if (music)
      script +=
        section("const DEMO_ALBUMS =", "function zerr(") + section("function sectionOf(", "function buildLibrary(");
    script += music ? "({STRINGS,lang,tn,tracks:DEMO_TRACKS,sectionOf})" : "({STRINGS,lang,tn})";
  }
  function load(locale, browser = "en", intl = Intl) {
    const zapli = { app: { locale: () => locale } };
    return runInNewContext(script, {
      ...(render ? {} : { Z: zapli, anyapp: zapli }),
      window: { zapli },
      document: { documentElement: {}, querySelectorAll: () => [] },
      navigator: { language: browser },
      Intl: intl,
    });
  }
  for (const tag of ["cs", "cs-CZ", "CS_cz"]) {
    assert.equal(load(tag, "en").lang, "cs");
    assert.equal(load("", tag).lang, "cs");
  }
  assert.equal(load("sk-SK", "cs").lang, render ? "en" : "sk");
  assert.equal(load("de-DE", "cs").lang, "en");
  const cs = load("cs-CZ");
  if (render) {
    const en = load("en");
    assert.equal(cs.scenes.length, 8);
    assert.equal(cs.tests.length, 2);
    for (const entry of [...cs.scenes, ...cs.tests]) {
      const english = (entry.run ? en.tests : en.scenes).find((s) => s.id === entry.id);
      for (const field of entry.run ? ["title", "what", "run"] : ["title", "blurb"]) {
        assert.ok(entry[field]?.trim() && entry[field] !== english[field], entry.id + "." + field);
      }
    }
    const result = cs.scoreText({ particles: 65536, gpu: "Unknown" }, null);
    assert.match(result, /65\s536 částic/);
    assert.ok(!result.includes("Unknown"));
    for (const [, attr, value, cz] of section("<body>", "<script>").matchAll(
      /\b(aria-label|alt)="([^"]+)"(?: data-cs-\1="([^"]+)")?/g,
    )) {
      assert.ok(cz?.trim(), attr + " " + value);
    }
    console.log("Render Lab: translated scenes, scores, controls and permissions");
    continue;
  }
  checkShape(cs.STRINGS.en, cs.STRINGS.sk, app + ".sk");
  checkShape(cs.STRINGS.sk, cs.STRINGS.cs, app + ".cs");
  const key = music ? "songCount" : "nPages";
  for (const context of [cs, load("cs", "en", { Collator: Intl.Collator })]) {
    const forms = [1, 3, 5].map((n) => context.tn(key, n));
    assert.deepEqual(forms, music ? ["1 skladba", "3 skladby", "5 skladeb"] : ["1 stránka", "3 stránky", "5 stránek"]);
  }
  if (music) {
    const calls = page.slice(page.indexOf("const locale ="));
    const keys = Object.keys(cs.STRINGS.en).sort();
    for (const [locale, table] of Object.entries(cs.STRINGS)) {
      assert.deepEqual(Object.keys(table).sort(), keys, "Music Player keys in " + locale);
      for (const [, key] of calls.matchAll(/\b(?:t|tn)\("([^"]+)"/g)) {
        assert.ok(table[key], "Missing text " + locale + "." + key);
      }
    }
    for (const key of keys) {
      assert.ok(calls.includes('"' + key + '"') || page.includes('data-tab="' + key + '"'), "Unused text " + key);
    }
    assert.equal(cs.sectionOf("Chata"), "Ch");
    assert.equal(load("en").sectionOf("Chasing"), "C");
    for (const locale of ["en", "sk", "cs"]) {
      const { tracks } = load(locale);
      assert.ok(tracks.length && tracks.every((t) => t.title && t.album && t.duration > 0));
      assert.equal(tracks[0].duration, 214000);
    }
    assert.equal(cs.tracks[1].title, "Světlo lucerny");
  }
  console.log(app + ": " + Object.keys(cs.STRINGS.cs).length + " Czech strings, plurals and permissions");
}
