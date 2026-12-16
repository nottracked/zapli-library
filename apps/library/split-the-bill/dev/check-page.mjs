// Development only (not shipped): checks the page's texts, ids and build in Node, without a browser.
//
//   node dev/check-page.mjs
//
// Every text in English, Czech and Slovak (the same keys, the same placeholders, the plural forms each language needs),
// every text the code asks for exists and none is left unused, every id the code looks up or points at exists in
// the page, index.html is what dev/src builds and carries the same manifest, the manifest's purposes fit, the
// listing agrees with the app and carries the sample bills, every input, switch and icon-only button has a name a
// screen reader says, and the code has no network calls, no code from strings and no HTML from strings.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { STRINGS } from "./src/js/i18n.mjs";
import { SPLITS } from "./src/js/draft.mjs";
import { sampleBills, samplePeople } from "./src/js/sample.mjs";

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
  path: relative(SRC, path),
  text: readFileSync(path, "utf8"),
}));
const code = sources.map((s) => s.text).join("\n");
const built = readFileSync(join(APP, "index.html"), "utf8");
const manifest = JSON.parse(readFileSync(join(SRC, "manifest.json"), "utf8"));
const listing = JSON.parse(readFileSync(join(APP, "listing.json"), "utf8"));
const { en } = STRINGS;

// Texts the code builds from a prefix and a value.
const NOTE_KINDS = ["itemsOver", "amountsOver", "itemsRest", "amountsRest", "amountsShort", "noShares"];
const dynamic = new Set([...SPLITS.map((s) => "help_" + s), ...NOTE_KINDS.map((k) => "note_" + k)]);

const placeholders = (message) => {
  const all = typeof message === "object" ? Object.values(message).join(" ") : message;
  return [...new Set([...String(all).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
};

check("English, Czech and Slovak have the same keys, none empty", () => {
  assert.deepEqual(Object.keys(STRINGS).sort(), ["cs", "en", "sk"]);
  for (const [lang, table] of Object.entries(STRINGS)) {
    assert.deepEqual(Object.keys(table).sort(), Object.keys(en).sort(), lang);
    for (const [key, message] of Object.entries(table)) {
      const texts = typeof message === "object" ? Object.values(message) : [message];
      assert.ok(
        texts.every((x) => typeof x === "string" && x.trim()),
        `${lang}.${key} is empty`,
      );
    }
  }
});

check("the same placeholders in all three languages, and the plural forms each needs", () => {
  for (const lang of ["cs", "sk"]) {
    for (const key of Object.keys(en)) {
      const msg = STRINGS[lang][key];
      assert.deepEqual(placeholders(msg), placeholders(en[key]), `placeholders of ${lang}.${key}`);
      if (typeof en[key] === "object") {
        assert.ok(en[key].one && en[key].other, `en.${key} needs one and other`);
        assert.ok(
          typeof msg === "object" && msg.one && msg.few && msg.many && msg.other,
          `${lang}.${key} needs all forms`,
        );
      }
    }
  }
});

check("the app's name is never translated", () => {
  for (const t of Object.values(STRINGS)) {
    assert.equal(t.appName, "Split the bill");
    assert.ok(t.versionLine.startsWith("Split the bill"));
  }
});

check("every text the code asks for exists", () => {
  const used = new Set();
  for (const m of code.matchAll(/\bt\(\s*"([A-Za-z_]+)"/g)) if (!m[1].endsWith("_")) used.add(m[1]);
  const unknown = [...used].filter((k) => !(k in en));
  assert.deepEqual(unknown, []);
  for (const key of dynamic) assert.ok(key in en, `${key} (built from a prefix) is missing`);
});

check("no text is left unused", () => {
  const unused = Object.keys(en).filter((k) => !dynamic.has(k) && !code.includes(`"${k}"`));
  assert.deepEqual(unused, []);
});

const ids = new Set([...built.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const m of code.matchAll(/\bid:\s*"([^"]+)"/g)) ids.add(m[1]);

check("every id the code looks up is in the page", () => {
  const wanted = [...code.matchAll(/getElementById\(\s*"([^"]+)"\s*\)/g)].map((m) => m[1]);
  assert.ok(wanted.length >= 3, "the code looks up the main element, the message bar and the manifest");
  for (const id of wanted) assert.ok(ids.has(id), `#${id} is not in the page`);
  for (const m of code.matchAll(/querySelector(?:All)?\(\s*"#([\w-]+)/g))
    assert.ok(ids.has(m[1]), `#${m[1]} is not in the page`);
});

check("every label and description points at an id that exists", () => {
  const refs = [...code.matchAll(/(?:\bfor|"aria-labelledby"|"aria-describedby"):\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length > 5);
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

check("purposes and flows fit in English, Czech and Slovak", () => {
  const strings = manifest.i18n.strings;
  const texts = [
    ...Object.values(manifest.permissions).map((p) => p.purpose),
    ...manifest.dataFlows.map((f) => f.purpose),
  ];
  for (const text of texts) {
    assert.ok(text.startsWith("@"), text + " should be a text key");
    const entry = strings[text.slice(1)];
    for (const lang of Object.keys(STRINGS)) {
      assert.ok(entry && entry[lang], `${text} has no ${lang}`);
      assert.ok(entry[lang].length >= 10 && entry[lang].length <= 140, `${text} (${lang}) is not 10 to 140 characters`);
    }
  }
});

check("the listing agrees with the app", () => {
  assert.equal(listing.id, manifest.app.id);
  assert.equal(listing.category, manifest.app.category);
  assert.equal(listing.license, "GPL-3.0-or-later");
  assert.equal(manifest.app.license, "GPL-3.0-or-later");
  assert.equal(listing.title, manifest.app.name);
  assert.ok(listing.summary.length <= 80);
  assert.ok(listing.description.length <= 4000);
  assert.match(manifest.app.version, /^\d+\.\d+\.\d+$/);
});

check("the listing's sample data is the app's sample bills and names", () => {
  assert.deepEqual(listing.sampleData.bill, sampleBills());
  assert.deepEqual(listing.sampleData.person, samplePeople());
  for (const bill of listing.sampleData.bill) {
    for (const key of Object.keys(bill)) assert.ok(key === "id" || key in manifest.entities.bill.fields, "bill." + key);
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

// ---------------------------------------------------------------- the first screen, the paper and the action row

const css = readFileSync(join(SRC, "css", "app.css"), "utf8");

/** The declarations of the rule whose selector list is exactly `selector`. */
function rule(selector) {
  const at = css.indexOf("\n" + selector + " {");
  assert.ok(at >= 0, "no rule " + JSON.stringify(selector));
  return css.slice(at, css.indexOf("}", at));
}

check("the page draws its first screen before its code runs", () => {
  const main = /<main id="main"[^>]*>([\s\S]*?)<\/main>/.exec(built);
  assert.ok(main, "no main element");
  assert.match(main[1], /class="screen calc shell" aria-hidden="true"/);
  assert.ok(main[1].includes(">" + en.appName + "<"), "the app's name, the same in every language");
  assert.match(main[1], /class="receipt paper"/);
  assert.match(main[1], /id="shell-status"[^>]*role="status"/);
  assert.ok(built.indexOf('<main id="main"') < built.indexOf('<script type="module">'), "the shell comes first");
});

check("nothing on the bill's paper is masked or filtered, so a moving piece is only moved", () => {
  for (const selector of [
    ".paper",
    ".strips",
    ".strip",
    ".strip::after",
    ".slip",
    ".bill-row",
    ".owes.card,\n.extras.card",
  ])
    assert.doesNotMatch(rule(selector), /mask|\bfilter\s*:/, selector);
  assert.doesNotMatch(css, /drop-shadow/, "a drop-shadow filter draws what it covers again on every frame");
});

check("the table button's label is never squeezed: Share and Save move to a line of their own first", () => {
  assert.match(rule(".hero-actions"), /flex-wrap:\s*wrap/);
  assert.match(rule(".hero-actions .btn"), /flex:\s*1 1 auto;/, "the button is as wide as its label on one line");
  assert.match(rule(".chip,\n.btn"), /overflow-wrap:\s*normal/, "words are never broken");
});

check("vibration is optional, so a phone without it still installs the app", () => {
  assert.equal(manifest.permissions["device.ux"].optional, true);
});

// ---------------------------------------------------------------- names for screen readers

/** The text between the bracket at `open` and its partner, past strings and line comments. */
function inside(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
    } else if (c === "/" && text[i + 1] === "/") {
      i = text.indexOf("\n", i);
      if (i < 0) break;
    } else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c) && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error("no closing bracket after: " + text.slice(open, open + 60));
}

/** The arguments of a call, split at its own commas. */
function argsOf(text) {
  const out = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`" || "([{".includes(c)) {
      i = c === '"' || c === "'" || c === "`" ? skipString(text, i) : i + inside(text, i).length + 1;
    } else if (c === ",") {
      out.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  const last = text.slice(from).trim();
  if (last) out.push(last);
  return out;
}

function skipString(text, at) {
  let i = at + 1;
  for (; i < text.length && text[i] !== text[at]; i++) if (text[i] === "\\") i++;
  return i;
}

/** Each call `name(…)` in the code, as its argument text (a definition `function name(` is left out). */
function callsOf(text, name) {
  const re = new RegExp(`(?<![\\w.$"])(?<!function )${name}\\(`, "g");
  return [...text.matchAll(re)].map((m) => inside(text, m.index + m[0].length - 1));
}

const NAMED_BY_ATTRIBUTE = /"aria-label(?:ledby)?":/;

/**
 * The controls in `text` a screen reader would find no name for: inputs, text areas and selects without an
 * aria-label or a <label for> pointing at their id; buttons and switches with neither an aria-label nor text;
 * icon-only buttons (`button(label, …, "icon")` and the pad's keys) without a written label.
 */
function unnamedControls(text) {
  const problems = [];
  const fors = new Set([...text.matchAll(/\bfor:\s*("[^"]+"|\w+)/g)].map((m) => m[1]));
  const counts = { fields: 0, buttons: 0, iconButtons: 0, switches: 0 };
  for (const m of text.matchAll(/\bh\(\s*"(input|textarea|select|button)"\s*,/g)) {
    const args = argsOf(inside(text, text.indexOf("(", m.index)));
    const attrs = args[1] && args[1].startsWith("{") ? args[1] : "";
    const children = args.slice(2);
    const where = `${m[1]} with ${attrs.replace(/\s+/g, " ").slice(0, 70)}`;
    if (m[1] === "button") {
      counts.buttons++;
      if (/role:\s*"switch"/.test(attrs)) counts.switches++;
      const named =
        NAMED_BY_ATTRIBUTE.test(attrs) ||
        /\btext:/.test(attrs) ||
        children.some((child) => /^(?:"[^"]+"|t\()/.test(child) || /\btext:/.test(child));
      if (!named) problems.push(where);
    } else {
      counts.fields++;
      const id = /\bid(?:\s*:\s*("[^"]+"|\w+)|\s*,)/.exec(attrs);
      const named = NAMED_BY_ATTRIBUTE.test(attrs) || (id && fors.has(id[1] || "id"));
      if (!named) problems.push(where);
    }
  }
  for (const call of callsOf(text, "button")) {
    const args = argsOf(call);
    if (args[2] !== '"icon"') continue;
    counts.iconButtons++;
    if (!/^t\(\s*"\w+"/.test(args[0])) problems.push("icon button labelled " + args[0]);
  }
  for (const call of callsOf(text, "k")) {
    if (!/\biconName:/.test(call)) continue;
    counts.iconButtons++;
    if (!/\blabel:\s*t\(\s*"\w+"/.test(call)) problems.push("pad key without a label: k(" + call + ")");
  }
  return { problems, counts };
}

check("every input, switch and icon-only button has a name a screen reader says", () => {
  // The check finds what it should.
  const bad = [
    'h("input", { type: "text", placeholder: "Item 1" })',
    'h("button", { type: "button" }, icon("close"))',
    'h("button", { type: "button", role: "switch" }, h("span", { class: "switch" }))',
    'button(label, go, "icon", { iconName: "close" })',
    'k("back", "", { iconName: "backspace" })',
  ];
  for (const snippet of bad) assert.equal(unnamedControls(snippet).problems.length, 1, snippet);
  const good = [
    'h("input", { type: "text", "aria-label": t("nameOfItem") })',
    'h("label", { for: "x" }), h("input", { id: "x", type: "date" })',
    'h("button", { role: "switch" }, h("span", { text: label }))',
    'button(t("back"), go, "icon", { iconName: "back" })',
  ];
  for (const snippet of good) assert.deepEqual(unnamedControls(snippet).problems, [], snippet);
  // The app's own code.
  const { problems, counts } = unnamedControls(code);
  assert.deepEqual(problems, []);
  assert.ok(counts.fields >= 6, `only ${counts.fields} inputs found`);
  assert.ok(counts.iconButtons >= 12, `only ${counts.iconButtons} icon-only buttons found`);
  assert.ok(counts.switches >= 1, "no switch found");
  // The helpers name what they draw: an icon-only button by its label, and the switch row by its text.
  assert.match(code, /"aria-label": iconOnly \? label : null/);
  assert.doesNotMatch(code, /type: "checkbox"/, "a checkbox, which the whole row should be instead");
});

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`check-page: ${failures.length} of ${checks + failures.length} checks failed`);
  process.exit(1);
}
console.log(`check-page: ${checks} checks passed (${Object.keys(en).length} texts in English, Czech and Slovak)`);
