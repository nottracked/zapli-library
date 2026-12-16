// Development only (not shipped): checks the bill's motion and sound in Node, on the stand-in page of fake-dom.mjs.
//
//   node dev/check-motion.mjs
//
// A rolling number always reads as its final text; with "reduce motion" nothing rolls or moves; every entrance and
// pulse is short, finite and ends with the piece at rest; keyed pieces glide from their old place and new ones play
// their entrance; a tap ends every running animation but the endless caret; nothing draws frame by frame; the strips
// are as long as their shares and the extra cents' coins fall on exactly those who pay them, one after another;
// sound is silent without Web Audio or when switched off; and every control of every screen has a name, in English
// Czech and Slovak.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { installFakeDom } from "./fake-dom.mjs";

const dom = installFakeDom();
const here = dirname(fileURLToPath(import.meta.url));
const motion = await import("./src/js/motion.mjs");
const receipt = await import("./src/js/receipt.mjs");
const sound = await import("./src/js/sound.mjs");
const { computeBill } = await import("./src/js/bill.mjs");
const { formatMoney } = await import("./src/js/format.mjs");
const { ctx } = await import("./src/js/ui.mjs");
const { translator, STRINGS } = await import("./src/js/i18n.mjs");
const { Store } = await import("./src/js/store.mjs");
const { sampleDrafts } = await import("./src/js/sample.mjs");

let checks = 0;
const failures = [];
async function check(name, fn) {
  try {
    await fn();
    checks++;
  } catch (error) {
    failures.push(name + ": " + (error && error.message));
  }
}

const textOf = (nodes) => nodes.map((n) => (typeof n === "string" ? n : n.textContent)).join("");
const tick = () => new Promise((r) => setTimeout(r, 5));

// A small deterministic random source, so a failure can be repeated.
let seed = 4242;
const rnd = (n) => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed % n;
};

// ---------------------------------------------------------------- rolling digits

await check("a rolling number always reads as its final text, rolling the way the number went", () => {
  const locales = ["en-US", "sk-SK", "cs-CZ", "de-CH", "en-IN"];
  for (let k = 0; k < 600; k++) {
    const locale = locales[k % locales.length];
    const a = formatMoney(rnd(2000000), "EUR", locale, 2);
    const b = formatMoney(rnd(2000000), "EUR", locale, 2);
    const key = "check:" + k;
    assert.deepEqual(motion.rolling(key, a), [a], "the first time a number shows, nothing rolls");
    const nodes = motion.rolling(key, b);
    assert.equal(textOf(nodes), b);
    const plan = motion.rollPlan(a, b, "right");
    const rolls = nodes.filter((n) => typeof n !== "string");
    assert.equal(rolls.length, plan.filter((p) => p.changed && p.ch.trim()).length);
    const dir = motion.rises(a, b) ? "up" : "down";
    for (const span of rolls) assert.ok(span.classList.contains(dir), `${a} → ${b} rolls ${dir}`);
    assert.deepEqual(motion.rolling(key, b), [b], "the same number again does not roll");
  }
  // Typed text grows at the end: only the new digit rolls in, from nothing.
  motion.rolling("typed", "86.4", { align: "left" });
  const typed = motion.rolling("typed", "86.40", { align: "left" });
  assert.equal(textOf(typed), "86.40");
  assert.deepEqual(
    typed.filter((n) => typeof n !== "string").map((s) => [s.textContent, s.getAttribute("data-from")]),
    [["0", ""]],
  );
  // From nothing: every digit rolls in, after the given delay.
  const fresh = motion.rolling("fresh", "€24.00", { from: "", delay: 160 });
  assert.equal(textOf(fresh), "€24.00");
  assert.ok(fresh.every((n) => typeof n !== "string" && /--d:160ms/.test(n.getAttribute("style"))));
});

await check("with reduce motion on, nothing rolls, moves or enters", () => {
  dom.reduce = true;
  dom.animations.length = 0;
  try {
    motion.rolling("calm", "€10.00");
    assert.deepEqual(motion.rolling("calm", "€12.50"), ["€12.50"]);
    assert.equal(motion.canAnimate(), false);
    const root = page([
      ["a", 0],
      ["b", 40],
    ]);
    assert.deepEqual(motion.settle(root, new Map()), []);
    assert.equal(motion.nudge(root, [{ transform: "scale(1)" }], { duration: 100 }), null);
    assert.equal(motion.snapshot(root).size, 0);
    assert.equal(dom.animations.length, 0);
  } finally {
    dom.reduce = false;
  }
});

// ---------------------------------------------------------------- entrances, pulses, settling

/** A connected root with keyed pieces at the given heights; each gets an entrance. */
function page(pieces, enter = "rise") {
  const root = document.createElement("div");
  root.setAttribute("data-frame", "");
  root.rect = { left: 0, top: 0, width: 400, height: 800 };
  for (const [key, top, extra = {}] of pieces) {
    const el = document.createElement("div");
    el.setAttribute("data-flip", key);
    el.setAttribute("data-enter", enter);
    for (const [k, v] of Object.entries(extra)) el.setAttribute(k, v);
    el.rect = { left: 10, top, width: 100, height: 30 };
    root.appendChild(el);
  }
  document.body.appendChild(root);
  return root;
}

const IDENTITY =
  /^(none|((translate[XY]?|rotate|scale[XY]?)\(([-\d.]+(px|rem|%|deg)?)(,\s*[-\d.]+(px|rem|%|deg)?)?\)\s*)+)$/;
function atRest(transform) {
  if (transform === "none") return true;
  assert.match(transform, IDENTITY, "a transform the check can read: " + transform);
  for (const [, fn, args] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const values = args.split(",").map((v) => parseFloat(v));
    const rest = fn.startsWith("scale") ? 1 : 0;
    if (!values.every((v) => v === rest)) return false;
  }
  return true;
}

await check("every entrance and pulse is short and finite and ends with the piece at rest", () => {
  const el = document.createElement("span");
  for (const [table, names] of [
    [motion.ENTER, Object.keys(motion.ENTER)],
    [motion.PULSE, Object.keys(motion.PULSE)],
  ]) {
    for (const name of names) {
      for (const i of [0, 1, 5, 11]) {
        el.setAttribute("data-i", String(i));
        el.setAttribute("data-n", "12");
        const [frames, timing] = table[name](el);
        assert.ok(timing.duration > 0 && timing.duration <= 900, `${name} lasts ${timing.duration} ms`);
        assert.ok(timing.iterations === undefined, `${name} plays once`);
        const last = frames[frames.length - 1];
        // A scrap of paper ends where it fell, invisible; the transform goes when the animation does.
        if ("transform" in last && name !== "shred")
          assert.ok(atRest(last.transform), `${name} ends at ${last.transform}`);
        // A scrap of paper ends invisible, as it rests; everything else ends fully drawn.
        if ("opacity" in last) assert.equal(last.opacity, name === "shred" ? 0 : 1, `${name} ends at opacity`);
        if ("clipPath" in last) assert.equal(last.clipPath, "inset(0 0 0 0)");
        const { moves, looks } = motion.splitFrames(frames);
        if (moves) assert.ok(moves.every((f) => !("opacity" in f) && !("clipPath" in f)));
        if (looks) assert.ok(looks.every((f) => !("transform" in f)));
      }
    }
  }
});

await check("settling: moved pieces glide from their old place, new ones enter, untouched ones stay", () => {
  dom.animations.length = 0;
  const first = page([
    ["a", 0],
    ["b", 40],
    ["c", 80],
  ]);
  const before = motion.snapshot(first);
  assert.deepEqual([...before.keys()], ["a", "b", "c"]);
  first.remove();
  // Drawn again: "a" stayed the same element, "b" moved down 30 px, "c" is gone and "d" is new.
  const again = page([
    ["b", 70],
    ["d", 110, { "data-pulse": "bump" }],
  ]);
  again.childNodes.unshift(before.get("a").el);
  before.get("a").el.parentNode = again;
  const started = motion.settle(again, before);
  const byKey = (k) => dom.animations.filter((a) => a.el.getAttribute("data-flip") === k);
  assert.equal(byKey("a").length, 0, "an element not drawn again does not move");
  const [move] = byKey("b");
  assert.deepEqual(move.frames, [{ transform: "translate(0px, -30px)" }, { transform: "translate(0, 0)" }]);
  // A piece without a transform of its own is moved in place of it, so the compositor can play the move.
  assert.equal(move.timing.composite, "replace");
  const enters = byKey("d");
  assert.ok(enters.length >= 1, "the new piece enters");
  assert.equal(enters.length, 2, "its move and its fade, apart");
  assert.ok(enters.some((a) => a.timing.composite === "replace" && "transform" in a.frames[0]));
  assert.ok(enters.some((a) => a.timing.composite === undefined && a.frames[0].opacity === 0));
  // A piece with a transform of its own keeps it: the move is added to it.
  const plain = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => ({
    transform: el.getAttribute("data-own") ? "matrix(1, 0, 0, 1, 0, 2)" : "none",
  });
  try {
    const tilted = document.createElement("div");
    tilted.setAttribute("data-own", "1");
    assert.equal(motion.compositeFor(tilted), "add");
    assert.equal(motion.compositeFor(document.createElement("div")), "replace");
  } finally {
    globalThis.getComputedStyle = plain;
  }
  assert.equal(again.querySelectorAll("[data-pulse]").length, 0, "a pulse plays once");
  assert.ok(started.length >= 2);
  again.remove();
});

await check("a tap ends every running animation but the endless caret, and the sounds still to come", () => {
  dom.running.length = 0;
  const el = document.createElement("span");
  const short = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 100 });
  const caret = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1100, iterations: Infinity });
  const done = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
  done.playState = "finished";
  assert.equal(motion.skipAll(), 1);
  assert.equal(short.finished, 1);
  assert.equal(caret.finished, 0);
  assert.equal(done.finished, 0);
  dom.running.length = 0;
});

await check(
  "nothing draws frame by frame: no timers that repeat, no frame loop, no endless animation but the caret",
  () => {
    const dir = join(here, "src", "js");
    const files = [];
    const walk = (d) => {
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(join(d, entry.name));
        else if (entry.name.endsWith(".mjs")) files.push(readFileSync(join(d, entry.name), "utf8"));
      }
    };
    walk(dir);
    const code = files.join("\n");
    assert.doesNotMatch(code, /setInterval\(/);
    // A function that hands itself to requestAnimationFrame would draw every frame.
    for (const [, name, body] of code.matchAll(/function (\w+)\([^)]*\)\s*\{([\s\S]*?)\n\}/g))
      assert.doesNotMatch(body, new RegExp(`requestAnimationFrame\\(\\s*${name}\\b`), name + " loops");
    for (const m of code.matchAll(/iterations:\s*([^,}\s]+)/g)) assert.ok(Number(m[1]) <= 2, "iterations " + m[1]);
    const css = readFileSync(join(here, "src", "css", "app.css"), "utf8");
    const endless = [...css.matchAll(/^\s*animation:[^;]*infinite[^;]*;/gm)].map((m) => m[0].trim());
    assert.deepEqual(endless, ["animation: blink 1.1s steps(1) infinite;"]);
    assert.match(
      css,
      /prefers-reduced-motion: reduce\)\s*\{\s*\*\s*\{\s*animation: none !important;\s*transition: none !important;/,
    );
  },
);

// ---------------------------------------------------------------- the strips and the coins

await check("the strips are as long as their shares; the extra cents' coins fall on exactly those who pay them", () => {
  for (let k = 0; k < 300; k++) {
    const n = 1 + rnd(12);
    const people = Array.from({ length: n }, (_, i) => ({ id: "p" + (i + 1), shares: 1 + rnd(3) }));
    const r = computeBill({
      digits: 2,
      amount: 100 + rnd(50000),
      tip: { kind: "percent", value: rnd(4) * 5000 },
      rounding: { mode: "none", step: 100 },
      split: k % 2 ? "shares" : "even",
      people,
      items: [],
    });
    const rows = r.parts.map((p, i) => ({
      id: people[i].id,
      name: "P" + i,
      named: true,
      badge: String(i + 1),
      hue: receipt.hueOf(i),
      pays: p.pays,
      extra: p.extra,
      text: String(p.pays),
    }));
    const start = rnd(400);
    const ul = receipt.stripRow(rows, { scope: "k" + k, label: "Parts", start });
    const cols = ul.querySelectorAll(".strip-col");
    assert.equal(cols.length, n);
    const high = Math.max(...r.parts.map((p) => p.pays));
    let lastDrop = -Infinity;
    cols.forEach((col, i) => {
      const strip = col.querySelector(".strip");
      const length = Number(/--k:([\d.]+)/.exec(strip.getAttribute("style"))[1]);
      assert.ok(Math.abs(length - (high ? r.parts[i].pays / high : 1)) < 0.001, "strip length");
      assert.equal(strip.textContent, rows[i].text, "the strip carries its amount");
      const coin = col.querySelector(".coin");
      assert.equal(Boolean(coin), r.parts[i].extra, "a coin only for an extra cent");
      if (coin) {
        const drop = Number(coin.getAttribute("data-delay"));
        assert.ok(drop >= start + 820, "coins fall once the strips are down");
        assert.ok(drop >= lastDrop + 260, "one coin after another");
        lastDrop = drop;
      }
    });
    // An even split differs by one smallest coin at most, so its strips are (almost) the same length.
    if (r.split === "even")
      assert.ok(receipt.stripLengths(r.parts.map((p) => p.pays)).every((x) => x >= 1 - 1 / high - 1e-9));
  }
});

// ---------------------------------------------------------------- sound

await check("sound is silent without Web Audio and when switched off, and stops when asked", () => {
  assert.equal(sound.play("key"), false, "no audio context yet");
  sound.wake();
  assert.equal(sound.play("key"), false, "this page has no Web Audio");
  const made = [];
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  class FakeAudio {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.destination = {};
    }
    resume() {
      this.state = "running";
      return Promise.resolve();
    }
    createGain() {
      return { gain: param(), connect() {} };
    }
    createOscillator() {
      const o = {
        type: "",
        frequency: param(),
        connect() {},
        start() {},
        stopped: 0,
        stop() {
          this.stopped++;
        },
      };
      made.push(o);
      return o;
    }
    createBiquadFilter() {
      return { type: "", frequency: param(), Q: param(), connect() {} };
    }
    createBuffer(ch, length) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      const s = {
        buffer: null,
        connect() {},
        start() {},
        stopped: 0,
        stop() {
          this.stopped++;
        },
      };
      made.push(s);
      return s;
    }
  }
  window.AudioContext = FakeAudio;
  try {
    sound.wake();
    for (const name of sound.SOUND_NAMES) assert.equal(sound.play(name, { at: 0.2 }), true, name);
    assert.ok(made.length >= sound.SOUND_NAMES.length);
    sound.hush();
    assert.ok(
      made.every((s) => s.stopped >= 1),
      "every sound still to come is stopped",
    );
    sound.setSound(false);
    assert.equal(sound.play("key"), false, "switched off in Settings");
  } finally {
    sound.setSound(true);
    delete window.AudioContext;
  }
});

// ---------------------------------------------------------------- names, in three languages

// ---------------------------------------------------------------- vibration and the scraps

const haptics = await import("./src/js/haptics.mjs");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await check("keys and the tear buzz through the phone's haptics, never when switched off or not offered", async () => {
  dom.reduce = false;
  const asked = [];
  const host = {
    haptics: { impact: async (kind) => void asked.push(kind) },
    supports: (what) => what === "haptics.impact",
  };
  assert.equal(haptics.detectVibration({ supports: () => false }), false, "a phone without haptics");
  assert.equal(haptics.canVibrate(), false, "so the switch is not shown");
  assert.equal(haptics.buzz("light", 1000), false);
  assert.equal(haptics.detectVibration(host), true);
  haptics.setVibration(true);
  assert.equal(haptics.buzz("light", 2000), true);
  assert.equal(haptics.buzz("light", 2020), false, "two keys 20 ms apart are one buzz");
  assert.equal(haptics.buzz("light", 2100), true);
  haptics.setVibration(false);
  assert.equal(haptics.buzz("light", 3000), false, "switched off in Settings");
  haptics.setVibration(true);
  assert.deepEqual(asked, ["light", "light"]);
  // The tear's buzz comes with the first strip's move; a tap that ends the motion ends it too.
  asked.length = 0;
  let root = page([["torn", 0, { "data-buzz": "medium", "data-delay": "10" }]], "tear");
  motion.settle(root, new Map());
  await wait(60);
  assert.deepEqual(asked, ["medium"]);
  root.remove();
  root = page([["torn2", 0, { "data-buzz": "medium", "data-delay": "10" }]], "tear");
  motion.settle(root, new Map());
  motion.skipAll();
  await wait(60);
  assert.deepEqual(asked, ["medium"], "a tap ended the tear before its buzz");
  root.remove();
  // Only the first strip of a bill buzzes, and the tear throws off a few scraps, not a cloud.
  const rows = [0, 1, 2, 3].map((i) => ({
    id: "p" + (i + 1),
    name: "Person " + (i + 1),
    named: false,
    badge: String(i + 1),
    hue: "0",
    pays: 1000,
    extra: false,
    text: "10.00",
  }));
  const ul = receipt.stripRow(rows, { scope: "buzz", label: "Parts" });
  assert.equal(ul.querySelectorAll("[data-buzz]").length, 1);
  assert.ok(receipt.SHREDS <= 6, `${receipt.SHREDS} scraps`);
  assert.equal(ul.querySelectorAll(".shred").length, receipt.SHREDS);
});

const KEY_LIKE = /^[a-z]+[A-Z]\w*$/;

/** The controls of `root` without a name a screen reader says (or named by a text key that was never translated). */
function unnamed(root) {
  const bad = [];
  const labels = new Map(root.querySelectorAll("label").map((l) => [l.getAttribute("for"), l.textContent.trim()]));
  for (const el of root.descendants()) {
    if (!["BUTTON", "INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) continue;
    const name = (el.getAttribute("aria-label") || labels.get(el.id) || el.textContent || "").trim();
    if (!name || KEY_LIKE.test(name)) bad.push(`${el.tagName.toLowerCase()}.${el.className} "${name}"`);
  }
  return bad;
}

await check("every control of every screen has a name, in English Czech and Slovak", async () => {
  const memory = new Map();
  const storage = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
  const store = new Store();
  await store.open({ zapli: null, storage, phone: "en-US" });
  store.draft = { ...sampleDrafts()[0].draft };
  const screens = {
    calc: await import("./src/js/screens/calc.mjs"),
    table: await import("./src/js/screens/table.mjs"),
    history: await import("./src/js/screens/history.mjs"),
    settings: await import("./src/js/screens/settings.mjs"),
  };
  for (const [lang, locale] of Object.entries({ en: "en-US", sk: "sk-SK", cs: "cs-CZ" })) {
    Object.assign(ctx, {
      lang,
      locale,
      numberLocale: locale,
      t: translator(lang),
      store,
      go() {},
      back() {},
      home() {},
    });
    const drawn = [
      ["the bill", screens.calc.render()],
      ["the table card", screens.table.render()],
      ["the history", screens.history.render({ name: "history" })],
      ["a saved bill", screens.history.render({ name: "bill", id: store.bills[0].id })],
      ["the settings", screens.settings.render()],
    ];
    for (const [what, root] of drawn) {
      document.body.appendChild(root);
      assert.deepEqual(unnamed(root), [], `${what} (${lang})`);
      root.remove();
    }
    // The strips, the stamp and the switch have their words in this language.
    const words = STRINGS[lang];
    for (const key of ["eachPart", "savedStamp", "sounds", "soundsHelp", "vibration", "vibrationHelp"])
      assert.ok(words[key], `${lang}.${key}`);
  }
  await tick();
});

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`check-motion: ${failures.length} of ${checks + failures.length} checks failed`);
  process.exit(1);
}
console.log(`check-motion: ${checks} checks passed`);
process.exit(0);
