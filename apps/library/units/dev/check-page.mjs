// Development only (not shipped): checks the page's texts, ids and build in Node, without a browser.
//
//   node dev/check-page.mjs
//
// Every text in English, Slovak and Czech (the same keys, the same placeholders, the plural forms each language needs),
// every text the code asks for exists and none is left unused, every unit and kind named in all languages and every
// kind with its icon, every id the code looks up or points at exists in the page, index.html is what dev/src builds
// and carries the same manifest, the manifest's purposes fit, the listing agrees with the app and carries the sample
// favourites and recent conversions, and the code has no network calls, no code from strings and no HTML from strings.
//
// Then the screens themselves, rendered by the app's own code in a stand-in browser (dev/stand-in-dom.mjs) and tapped
// like a person would: the start screen shows the kinds first, the convert screen has one way to change a unit, the
// keypad shows the keys each kind needs and no others, every control has a name in English, Slovak and Czech (and no
// English is left on translated screens), the details sheet says what it should, and five everyday tasks take no
// more taps than they did before the redesign. At large text sizes a unit button stays one row, chips wrap rather
// than cut their sentence, the picture lies down or shrinks to the room it has, and no animation runs for ever.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { STRINGS } from "./src/js/i18n.mjs";
import { CATEGORIES, unitOf } from "./src/js/units.mjs";
import { ICON_NAMES } from "./src/js/icons.mjs";
import { PAIRS } from "./src/js/regions.mjs";
import { sampleFavorites, sampleRecents } from "./src/js/sample.mjs";
import { convert, readInput } from "./src/js/convert.mjs";
import { q } from "./src/js/exact.mjs";
import { formatIn } from "./src/js/format.mjs";
import { install, settle } from "./stand-in-dom.mjs";
import { ctx } from "./src/js/ui.mjs";
import { Store } from "./src/js/store.mjs";
import { detect } from "./src/js/feedback.mjs";
import { translator } from "./src/js/i18n.mjs";
import { kindOrder, openingPair } from "./src/js/regions.mjs";
import { extraKey, wideKind } from "./src/js/pad.mjs";
import { fitPicture, pictureFor } from "./src/js/picture.mjs";
import { SOURCES, category } from "./src/js/units.mjs";
import * as homeScreen from "./src/js/screens/home.mjs";
import * as convertScreen from "./src/js/screens/convert.mjs";
import * as settingsScreen from "./src/js/screens/settings.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "src");
const APP = join(here, "..");

let checks = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    checks++;
  } catch (error) {
    failures.push(name + ": " + (error && error.message));
  }
}

function files(dir, ext) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...files(path, ext));
    else if (entry.name.endsWith(ext)) out.push(path);
  }
  return out;
}

const sources = files(join(SRC, "js"), ".mjs").map((path) => ({
  // With forward slashes on every system, so the checks below find a file by its path.
  path: relative(SRC, path).split(sep).join("/"),
  text: readFileSync(path, "utf8"),
}));
const code = sources.map((s) => s.text).join("\n");
const built = readFileSync(join(APP, "index.html"), "utf8");
const manifest = JSON.parse(readFileSync(join(SRC, "manifest.json"), "utf8"));
const listing = JSON.parse(readFileSync(join(APP, "listing.json"), "utf8"));
const { en, sk, cs } = STRINGS;

// Texts the code builds from a prefix and a value.
const dynamic = new Set(Object.keys(PAIRS).map((s) => "system_" + s));

const placeholders = (message) => {
  const all = typeof message === "object" ? Object.values(message).join(" ") : message;
  return [...new Set([...String(all).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
};

check("English, Slovak and Czech have the same keys, none empty", () => {
  for (const [lang, table] of Object.entries(STRINGS)) {
    assert.deepEqual(Object.keys(table).sort(), Object.keys(en).sort(), lang + " keys");
    for (const [key, message] of Object.entries(table)) {
      const texts = typeof message === "object" ? Object.values(message) : [message];
      assert.ok(
        texts.every((x) => typeof x === "string" && x.trim()),
        `${lang}.${key} is empty`,
      );
    }
  }
});

check("the same placeholders in all languages, and the plural forms each needs", () => {
  for (const [lang, table] of Object.entries(STRINGS)) {
    for (const key of Object.keys(en)) {
      assert.deepEqual(placeholders(table[key]), placeholders(en[key]), `placeholders of ${lang}.${key}`);
      if (typeof en[key] === "object") {
        for (const form of new Intl.PluralRules(lang).resolvedOptions().pluralCategories) {
          assert.ok(table[key][form], `${lang}.${key} needs ${form}`);
        }
      }
    }
  }
});

check("the app's name is never translated", () => {
  for (const table of [en, sk, cs]) {
    assert.equal(table.appName, "Units");
    assert.ok(table.versionLine.startsWith("Units"));
  }
  assert.equal(manifest.app.name, "Units");
});

check("every text the code asks for exists", () => {
  const used = new Set();
  for (const m of code.matchAll(/\bt\(\s*"([A-Za-z_0-9]+)"/g)) if (!m[1].endsWith("_")) used.add(m[1]);
  assert.deepEqual(
    [...used].filter((k) => !(k in en)),
    [],
  );
  for (const key of dynamic) assert.ok(key in en, `${key} (built from a prefix) is missing`);
});

check("no text is left unused", () => {
  assert.deepEqual(
    Object.keys(en).filter((k) => !dynamic.has(k) && !code.includes(`"${k}"`)),
    [],
  );
});

check("every unit and kind is named in English, Slovak and Czech, and every kind has its icon", () => {
  for (const cat of CATEGORIES) {
    assert.ok(ICON_NAMES.includes(cat.id), `no icon for ${cat.id}`);
    for (const u of cat.units) assert.ok(u.en.trim() && u.sk.trim() && u.cs.trim(), `${cat.id}/${u.id}`);
  }
});

const ids = new Set([...built.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const m of code.matchAll(/\bid:\s*"([^"]+)"/g)) ids.add(m[1]);
for (const m of code.matchAll(/switchRow\(\s*"([^"]+)"/g)) ids.add(m[1]);

check("every id the code looks up is in the page", () => {
  const wanted = [...code.matchAll(/getElementById\(\s*"([^"]+)"\s*\)/g)].map((m) => m[1]);
  assert.ok(wanted.length >= 3, "the code looks up the main element, the message bar and the manifest");
  for (const id of wanted) assert.ok(ids.has(id), `#${id} is not in the page`);
  for (const m of code.matchAll(/querySelector(?:All)?\(\s*"#([\w-]+)/g))
    assert.ok(ids.has(m[1]), `#${m[1]} is not in the page`);
});

check("every label and description points at an id that exists", () => {
  const refs = [...code.matchAll(/(?:\bfor|"aria-labelledby"|"aria-describedby"):\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 2);
  for (const id of refs) assert.ok(ids.has(id), `nothing has the id ${id}`);
});

check("index.html is what dev/src builds", () => {
  execFileSync(process.execPath, [join(here, "build.mjs"), "--check"], { stdio: "pipe" });
});

check("the page carries the manifest of dev/src", () => {
  const block = /<script type="application\/zapli\+json" id="zapli-manifest">([\s\S]*?)<\/script>/.exec(built);
  assert.ok(block, "no manifest element");
  assert.deepEqual(JSON.parse(block[1]), manifest);
  assert.equal((built.match(/id="zapli-manifest"/g) || []).length, 1);
});

check("purposes and flows fit in English, Slovak and Czech; copying stays optional", () => {
  const strings = manifest.i18n.strings;
  const texts = [
    ...Object.values(manifest.permissions).map((p) => p.purpose),
    ...manifest.dataFlows.map((f) => f.purpose),
  ];
  for (const text of texts) {
    assert.ok(text.startsWith("@"), text + " should be a text key");
    const entry = strings[text.slice(1)];
    for (const lang of ["en", "sk", "cs"]) {
      assert.ok(entry && entry[lang], `${text} has no ${lang}`);
      assert.ok(entry[lang].length >= 10 && entry[lang].length <= 140, `${text} (${lang}) is not 10 to 140 characters`);
    }
  }
  assert.equal(manifest.permissions.clipboard.optional, true);
  assert.ok(!manifest.permissions["net.http"], "the app reaches no network");
});

check("the listing agrees with the app", () => {
  assert.equal(listing.id, manifest.app.id);
  assert.equal(listing.category, manifest.app.category);
  assert.equal(listing.license, "GPL-3.0-or-later");
  assert.equal(manifest.app.license, "GPL-3.0-or-later");
  assert.equal(listing.title, manifest.app.name);
  assert.ok(listing.summary.length <= 80, `summary is ${listing.summary.length} characters`);
  assert.ok(listing.description.length <= 4000);
  assert.match(manifest.app.version, /^\d+\.\d+\.\d+$/);
});

check("the listing's sample data is the app's sample favourites and recent conversions, all of known units", () => {
  assert.deepEqual(listing.sampleData.favorite, sampleFavorites());
  assert.deepEqual(listing.sampleData.recent, sampleRecents());
  for (const r of [...sampleFavorites(), ...sampleRecents()]) {
    const from = unitOf(r.category, r.fromUnit);
    assert.ok(from && unitOf(r.category, r.toUnit), `${r.category}: ${r.fromUnit} → ${r.toUnit}`);
    if (r.input !== undefined) assert.ok(readInput(r.input, from) !== null, `${r.id}: "${r.input}" is not a value`);
  }
});

check("no network, no code from strings, no HTML from strings, no old format names", () => {
  for (const { path, text } of sources) {
    assert.doesNotMatch(text, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/, path + " reaches the network");
    assert.doesNotMatch(text, /\beval\(|new Function|setTimeout\(\s*["'`]/, path + " runs code from a string");
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML/, path + " builds HTML from a string");
    assert.doesNotMatch(text, /\banyapp\b/i, path + " uses an old format name");
  }
  const page = built.replaceAll('"http://www.w3.org/2000/svg"', "");
  assert.doesNotMatch(page, /<iframe|<object|<embed|https?:\/\//i, "index.html has a frame or a web address");
});

// ---------------------------------------------------------------- the screens, rendered and tapped

async function checkAsync(name, fn) {
  try {
    await fn();
    checks++;
  } catch (error) {
    failures.push(name + ": " + (error && error.message));
  }
}

const { main } = install();
let route = "#/";
ctx.go = (hash) => (route = hash);
ctx.back = () => (route = "#/");
ctx.refresh = () => {};

/** A fresh store (made-up favourites and recent conversions unless `empty`) in a language and a region. */
async function fresh({ lang = "en", system = "metric", empty = false } = {}) {
  convertScreen.leave();
  for (const d of document.querySelectorAll("dialog")) d.remove();
  const store = new Store();
  await store.open({ storage: null, sample: !empty });
  await store.saveSettings({ system });
  ctx.store = store;
  ctx.lang = lang;
  ctx.phone = { sk: "sk-SK", en: "en-GB", cs: "cs-CZ" }[lang];
  ctx.numberLocale = ctx.phone;
  ctx.t = translator(lang);
  detect();
  route = "#/";
  return store;
}

const show = (node) => {
  main.textContent = "";
  main.appendChild(node);
  return node;
};
const home = () => show(homeScreen.render());
const kind = (id) => {
  convertScreen.leave();
  return show(convertScreen.render({ id }));
};
const sheet = () => document.querySelector("dialog[open]");
const labelOf = (el) => {
  const label = el.id ? document.querySelector(`label[for="${el.id}"]`) : null;
  return label ? label.textContent : "";
};
const nameOf = (el) => (el.getAttribute("aria-label") || labelOf(el) || el.textContent || "").trim();
const controls = (root) => root.querySelectorAll("button, input, output");
const symOfSide = (screen, side) => screen.querySelector(`.side.${side} .unit-btn-sym`).textContent;
const result = (screen) => screen.querySelector(".result-digits").textContent;

/** Every screen and sheet the app has, rendered in `lang`: [{where, root}]. */
async function everySurface(lang) {
  await fresh({ lang });
  const out = [{ where: "start", root: home() }];
  const search = out[0].root.querySelector("#search");
  search.value = "ft";
  search.dispatchEvent({ type: "input", target: search });
  out.push({ where: "search", root: main.querySelector(".results") });
  for (const cat of CATEGORIES) out.push({ where: cat.id, root: kind(cat.id) });
  const screen = kind("temperature");
  for (const [selector, where] of [
    [".side.from .unit-btn", "picker"],
    [".btn.all-units", "all units"],
    [".btn.info", "details"],
  ]) {
    screen.querySelector(selector).click();
    out.push({ where, root: sheet() });
    sheet().close();
    await settle();
  }
  out.push({ where: "settings", root: show(settingsScreen.render()) });
  return out;
}

await checkAsync("every control has a name, in English, Slovak and Czech, without English fallback", async () => {
  for (const lang of ["en", "sk", "cs"]) {
    const leaks = new Set(
      Object.keys(en)
        .filter((k) => typeof en[k] === "string" && en[k] !== STRINGS[lang][k] && !en[k].includes("{"))
        .map((k) => en[k]),
    );
    for (const { where, root } of await everySurface(lang)) {
      for (const el of controls(root)) {
        const name = nameOf(el);
        assert.ok(name, `${lang} ${where}: a ${el.tagName.toLowerCase()} (${el.className}) has no name`);
        assert.doesNotMatch(name, /\{\w+\}|^[a-z]+[A-Z]\w*$/, `${lang} ${where}: "${name}" is a text key`);
        if (el.tagName === "INPUT")
          assert.ok(el.getAttribute("aria-label") || labelOf(el), `${lang} ${where}: an input has no label`);
        if (lang !== "en") assert.ok(!leaks.has(name), `${lang} ${where}: "${name}" is English`);
      }
    }
  }
});

await checkAsync(
  "the search, the unit filter and the star carry their names on the control in all languages",
  async () => {
    for (const lang of ["en", "sk", "cs"]) {
      await fresh({ lang });
      const t = translator(lang);
      assert.equal(home().querySelector("#search").getAttribute("aria-label"), t("searchUnits"), `${lang} search`);
      const screen = kind("temperature");
      const star = screen.querySelector(".btn.star").getAttribute("aria-label");
      assert.ok([t("favoriteAdd"), t("favoriteRemove")].includes(star), `${lang} star: ${star}`);
      screen.querySelector(".side.from .unit-btn").click();
      assert.equal(
        sheet().querySelector(".pick-filter").getAttribute("aria-label"),
        t("filterUnits"),
        `${lang} filter`,
      );
      sheet().close();
      await settle();
    }
  },
);

await checkAsync("Czech is selectable and Czech names work in the unit picker", async () => {
  const store = await fresh();
  show(settingsScreen.render())
    .querySelectorAll(".chip")
    .find((chip) => chip.textContent === "Čeština")
    .click();
  await settle();
  assert.equal(store.settings.lang, "cs");
  await fresh({ lang: "cs" });
  assert.equal(home().querySelector(".kinds-title").textContent, "Co chcete převést?");
  kind("cooking").querySelector(".side.from .unit-btn").click();
  const filter = sheet().querySelector(".pick-filter");
  filter.value = "lzicka";
  filter.dispatchEvent({ type: "input", target: filter });
  assert.deepEqual(
    sheet()
      .querySelectorAll(".pick-name")
      .map((el) => el.textContent)
      .sort(),
    ["Americká čajová lžička", "Britská čajová lžička", "Metrická čajová lžička"],
  );
  sheet().close();
  await settle();
});

await checkAsync(
  "the start screen: search, then the kinds; six large with pictures in the region's order",
  async () => {
    await fresh({ empty: true });
    const screen = home();
    assert.equal(screen.querySelectorAll(".strip").length, 0, "no empty favourites or recent rows");
    const blocks = screen.querySelector(".home-rest").children.map((c) => c.className);
    assert.deepEqual(blocks.slice(0, 2), ["kinds", "kinds"], "the kinds come first on a first start");
    assert.equal(screen.querySelector(".kinds-title").textContent, en.pickKind);
    const big = screen.querySelectorAll(".tile.big");
    assert.equal(big.length, 6);
    assert.equal(screen.querySelectorAll(".tile").length, CATEGORIES.length, "every kind has a tile");
    for (const tile of big) assert.ok(tile.querySelector("svg.pic"), "a large tile has its picture");
    for (const system of ["metric", "us", "uk"]) {
      await fresh({ empty: true, system });
      const ids = home()
        .querySelectorAll(".tile.big")
        .map((b) => b.className.match(/kind-(\w+)/)[1]);
      assert.deepEqual(ids, kindOrder(system).everyday, system);
    }
    await fresh();
    const rows = home().querySelectorAll(".strip");
    assert.equal(rows.length, 2, "favourites and recent conversions, one row each");
    assert.equal(rows[0].querySelectorAll(".chip-pair").length, sampleFavorites().length);
    assert.equal(rows[1].querySelectorAll(".chip-pair").length, sampleRecents().length);
  },
);

await checkAsync(
  "one way to change a unit: the two unit buttons open the picker; All units is a sheet of its own",
  async () => {
    const source = sources.find((s) => s.path.endsWith("screens/convert.mjs")).text;
    assert.equal((source.match(/\bpickUnit\(/g) || []).length, 1, "convert.mjs opens the picker from one place");
    await fresh();
    for (const cat of CATEGORIES) {
      const screen = kind(cat.id);
      assert.equal(screen.querySelectorAll(".unit-btn").length, 2, cat.id);
      for (const gone of [".unit-row", ".row-more", ".tag", ".unit-list", ".pad-fab", ".fact"])
        assert.equal(screen.querySelectorAll(gone).length, 0, `${cat.id}: ${gone} is gone`);
      const top = screen.querySelector(".topbar").querySelectorAll("button");
      assert.deepEqual(
        top.map((b) => b.className.includes("star") || nameOf(b) === en.back),
        [true, true],
        `${cat.id}: the top bar has Back and the star only`,
      );
    }
    const screen = kind("length");
    screen.querySelector(".side.to .unit-btn").click();
    const groups = sheet()
      .querySelectorAll(".pick-group")
      .map((g) => g.textContent);
    assert.deepEqual(groups, [en.commonUnits, en.otherUnits], "common units first");
    assert.ok(sheet().querySelector("input.pick-filter"), "the picker has a search line");
    assert.equal(sheet().querySelectorAll(".pick-row").length, category("length").units.length);
    sheet()
      .querySelectorAll(".pick-row")
      .find((b) => b.querySelector(".pick-sym").textContent === "mi")
      .click();
    await settle();
    assert.equal(symOfSide(main, "to"), "mi", "the picked unit is the 'to' unit");
    main.querySelector(".btn.all-units").click();
    const rows = sheet().querySelectorAll(".all-row");
    assert.equal(rows.length, category("length").units.length - 1, "every unit but the one typed in");
    assert.equal(sheet().querySelectorAll(".tag, .btn.icon.row-more").length, 0, "no badges and no menus");
    rows.find((b) => b.querySelector(".all-sym").textContent === "m").click();
    await settle();
    assert.equal(sheet(), null, "the sheet closes");
    assert.equal(symOfSide(main, "to"), "m", "a row becomes the 'to' unit");
  },
);

await checkAsync(
  "the keypad: digits, mark, Delete and Clear always; one more key only where the kind needs it",
  async () => {
    const always = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ".", "back", "clear"];
    const wide = CATEGORIES.filter(wideKind).map((c) => c.id);
    assert.deepEqual(wide, ["length", "time", "data", "energy"], "powers of ten where units span ten trillion times");
    for (const system of ["metric", "us", "uk"]) {
      await fresh({ system });
      for (const cat of CATEGORIES) {
        const screen = kind(cat.id);
        const keys = screen.querySelectorAll(".key").map((k) => k.getAttribute("data-key"));
        for (const k of always) assert.ok(keys.includes(k), `${cat.id}: no ${k} key`);
        const from = unitOf(cat.id, openingPair(cat, system)[0]);
        const extra = keys.filter((k) => !always.includes(k));
        const want = from.parts ? ["next"] : cat.signed ? ["neg"] : wide.includes(cat.id) ? ["exp"] : [];
        assert.deepEqual(extra, want, `${system} ${cat.id} (${from.id})`);
        assert.equal(extraKey(cat, from, "1e"), from.parts ? "next" : "neg", "a minus while a power of ten is typed");
      }
    }
  },
);

check("keys are a thumb high, and the keypad has no hide arrow", () => {
  const css = readFileSync(join(SRC, "css", "app.css"), "utf8");
  const block = /\n\.key \{([^}]*)\}/.exec(css);
  assert.ok(block && /min-height: 48px/.test(block[1]), ".key is at least 48 px high");
  assert.doesNotMatch(code, /"hide"|hidePad|showPad/, "no collapse arrow");
});

check("each kind's picture", () => {
  const want = {
    temperature: "thermo",
    volume: "jug",
    cooking: "jug",
    speed: "dial",
    mass: "dial",
    pressure: "dial",
    fuel: "dial",
    angle: "protractor",
  };
  for (const cat of CATEGORIES) {
    const [a, b] = openingPair(cat, "metric");
    assert.equal(pictureFor(cat, unitOf(cat.id, a), unitOf(cat.id, b)), want[cat.id] || "tape", cat.id);
  }
  const speed = category("speed");
  assert.equal(pictureFor(speed, unitOf("speed", "pacekm"), unitOf("speed", "kmh")), null, "no picture for pace");
});

check("the picture fits the room between the pair and the keypad, also at large text", () => {
  const own = (kind, font) => ({ kind, font, tight: false });
  for (const k of ["thermo", "jug", "dial", "protractor", "tape"])
    assert.deepEqual(fitPicture(k, 380, 200, 13), own(k, 13), `${k} at text size 1`);
  // At text size 2 about 100 px are left and the numbers are 19 px: the thermometer stays, the upright ones lie down.
  assert.deepEqual(fitPicture("thermo", 380, 100, 19), own("thermo", 19), "thermometer at text size 2");
  for (const k of ["jug", "dial", "protractor", "tape"])
    assert.deepEqual(fitPicture(k, 380, 100, 19), own("tape", 19), `${k} at text size 2`);
  assert.deepEqual(fitPicture("thermo", 380, 80, 19), own("thermo", 13), "smaller numbers before giving up");
  assert.deepEqual(fitPicture("dial", 380, 62, 19), { kind: "tape", font: 11, tight: true }, "a tight bar last");
  assert.equal(fitPicture("thermo", 380, 50, 19), null, "too low for any picture");
  assert.equal(fitPicture("thermo", 200, 300, 13), null, "too narrow for any picture");
});

check("at large text a unit button stays one row, chips are never cut, and nothing animates for ever", () => {
  const css = readFileSync(join(SRC, "css", "app.css"), "utf8");
  const rule = (sel) => {
    const m = new RegExp("\\n" + sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " \\{([^}]*)\\}").exec(css);
    assert.ok(m, `${sel} has a rule`);
    return m[1];
  };
  assert.doesNotMatch(rule(".unit-btn"), /flex-wrap:\s*wrap/, "the unit button never puts its arrow on a row alone");
  for (const sel of [".unit-btn-sym", ".unit-btn-chevron"]) assert.match(rule(sel), /flex: none/, sel);
  assert.match(rule(".unit-btn-name"), /min-width: 0/, "a long unit name wraps inside the button");
  const chip = rule(".chip-pair");
  assert.doesNotMatch(chip, /white-space:\s*nowrap/, "a chip wider than the screen wraps its sentence");
  // A length in rem does not grow with the phone's text size while the text does, so a chip capped in rem cuts it.
  assert.doesNotMatch(chip, /max-width:\s*[\d.]+rem/, "a chip is not capped in rem");
  assert.doesNotMatch(rule(".chip-text"), /ellipsis|overflow:\s*hidden/, "a chip's sentence is never cut");
  assert.doesNotMatch(css, /\binfinite\b/, "no animation runs for ever, so a page left alone draws nothing");
  assert.match(
    rule(".caret"),
    /animation: blink [\d.]+s steps\(1\) \d+;/,
    "the caret blinks a few times, then stays lit",
  );
});

await checkAsync(
  "the details sheet: the sentence, the exact value, the fraction, the formula, the sources, Copy",
  async () => {
    for (const lang of ["en", "sk", "cs"]) {
      const store = await fresh({ lang });
      await store.saveState({ pairs: { temperature: ["f", "c"] }, text: { temperature: "70" } });
      kind("temperature").querySelector(".btn.info").click();
      const s = sheet();
      const t = translator(lang);
      const mark = lang === "en" ? "." : ",";
      assert.equal(s.querySelector(".exact-big").textContent, `70 °F = 21${mark}1111 °C`);
      assert.deepEqual(
        s.querySelectorAll(".sub-title").map((x) => x.textContent),
        [t("exactValue"), t("howWorked"), t("sourcesTitle")],
      );
      assert.equal(s.querySelector(".exact-digits").textContent, `21${mark}1`);
      assert.equal(s.querySelector(".repeat").textContent, "1", "the repeating 1 under its line");
      assert.equal(s.querySelector(".exact-fraction").textContent, t("asFraction", { fraction: "190/9" }));
      assert.equal(s.querySelector(".exact-fact").textContent, `°C = (°F − 32) × 5/9`);
      const listed = s.querySelectorAll(".sources li").map((li) => li.textContent);
      assert.deepEqual(listed, [SOURCES.sp811[lang], SOURCES.si[lang]]);
      assert.ok(
        s.querySelectorAll("button").some((b) => nameOf(b) === t("copy")),
        "Copy",
      );
      s.close();
      await settle();
    }
  },
);

// The same five tasks counted on the screens before the redesign (1.0.0): its start screen offered the region's
// everyday pairs as one-tap chips, a pair opened with 1 typed in, and its keypad had a key for the second part.
const BEFORE = {
  metric: { kgToLb: 3, fToC: 4, ftInToCm: 6, cupToMl: 1, changeTo: 2 },
  us: { kgToLb: 4, fToC: 3, ftInToCm: 5, cupToMl: 1, changeTo: 2 },
};

check("“about” before a result only where the rounding matters", () => {
  const c = unitOf("temperature", "c");
  const v = convert(q(70), unitOf("temperature", "f"), c);
  const shown = (sig) => formatIn(c, v, { sig, sci: true, locale: "en" });
  assert.equal(convertScreen.roundingMatters(c, v, shown(6)), false, "21.1111 is shown plainly");
  assert.equal(convertScreen.roundingMatters(c, v, shown(3)), true, "21.1 is about 21.1");
  const cm = unitOf("length", "cm");
  const inch = convert(q(1), unitOf("length", "in"), cm);
  const exactShown = formatIn(cm, inch, { sig: 3, sci: true, locale: "en" });
  assert.equal(convertScreen.roundingMatters(cm, inch, exactShown), false, "2.54 cm is exact, never about");
});

const taskCounts = {};

await checkAsync("five everyday tasks from a cold start take no more taps than before", async () => {
  for (const system of ["metric", "us"]) {
    const counts = {};
    const run = async (name, fn) => {
      await fresh({ system, empty: true });
      let taps = 0;
      let screen = home();
      const tap = async (el) => {
        assert.ok(el, `${system} ${name}: nothing to tap at step ${taps + 1}`);
        taps++;
        el.click();
        await settle();
        const m = /^#\/c\/(\w+)$/.exec(route);
        if (m && !main.querySelector(".screen.convert")) screen = kind(m[1]);
        else screen = main.firstChild;
      };
      const key = (k) => tap(screen.querySelector(`.key[data-key="${k}"]`));
      const tile = (id) => tap(screen.querySelector(`.tile.kind-${id}`));
      await fn({ tap, key, tile, screen: () => screen });
      counts[name] = taps;
      return screen;
    };
    let s = await run("kgToLb", async ({ tile, tap, key, screen }) => {
      await tile("mass");
      if (symOfSide(screen(), "from") !== "kg") await tap(screen().querySelector(".btn.swap"));
      await key("7");
      await key("0");
    });
    assert.deepEqual([symOfSide(s, "from"), result(s), symOfSide(s, "to")], ["kg", "154.324", "lb"]);
    s = await run("fToC", async ({ tile, tap, key, screen }) => {
      await tile("temperature");
      if (symOfSide(screen(), "from") !== "°F") await tap(screen().querySelector(".btn.swap"));
      await key("7");
      await key("0");
    });
    assert.deepEqual([symOfSide(s, "from"), result(s), symOfSide(s, "to")], ["°F", "21.1111", "°C"]);
    s = await run("ftInToCm", async ({ tile, tap, key, screen }) => {
      await tile("length");
      if (symOfSide(screen(), "from") !== "ft + in") await tap(screen().querySelector(".btn.swap"));
      for (const k of ["5", "next", "1", "1"]) await key(k);
    });
    assert.deepEqual([symOfSide(s, "from"), result(s), symOfSide(s, "to")], ["ft + in", "180.34", "cm"]);
    s = await run("cupToMl", async ({ tile }) => {
      await tile("cooking");
    });
    assert.deepEqual([symOfSide(s, "from"), result(s), symOfSide(s, "to")], ["cup US", "236.588", "ml"]);
    s = await run("changeTo", async ({ tile, tap, screen }) => {
      await tile("length");
      await tap(screen().querySelector(".side.to .unit-btn"));
      await tap(
        sheet()
          .querySelectorAll(".pick-row")
          .find((b) => b.querySelector(".pick-sym").textContent === "mi"),
      );
    });
    counts.changeTo -= 1;
    assert.equal(symOfSide(s, "to"), "mi");
    for (const [task, n] of Object.entries(counts))
      assert.ok(n <= BEFORE[system][task], `${system} ${task}: ${n} taps, ${BEFORE[system][task]} before`);
    taskCounts[system] = counts;
  }
});

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`check-page: ${failures.length} of ${checks + failures.length} checks failed`);
  process.exit(1);
}
console.log(`check-page: ${checks} checks passed (${Object.keys(en).length} texts in English, Slovak and Czech)`);
for (const [system, counts] of Object.entries(taskCounts))
  console.log(
    `  taps (${system}): ` +
      Object.entries(counts)
        .map(([task, n]) => `${task} ${n} (before ${BEFORE[system][task]})`)
        .join(", "),
  );
