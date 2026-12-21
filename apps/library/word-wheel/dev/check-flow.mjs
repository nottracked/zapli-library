// Checks the page's flows without a browser (Node 22): the real js/main.mjs runs on a stand-in page (elements that
// take any call, the page's history, timers the check runs by hand, localStorage) with a puzzle worker the check
// answers when it chooses, with the real generator. So a wheel can arrive late, after the player has moved on:
//  - Next wheel tapped twice, or after the player went back while the next wheel was being made, moves on once;
//  - a wheel still being made when the player goes back, or goes back and switches the word language, is dropped,
//    and the start screen, today's wheel and Continue then belong to the language chosen;
//  - the back arrow leads to the start screen while a wheel is being made and after it could not be made;
//  - focus the page moves itself after a touch or the Back key shows no ring; once keys move around the page, it does;
//  - where the worker cannot start, the page makes its wheels and counts the journey itself in short slices: it is
//    never blocked for long, and Continue never waits for the count.
// Run: node dev/check-flow.mjs
import { readFileSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { parseWordList } from "../package/js/core/wordlist.mjs";
import { buildIndex, endlessWheel, endlessPuzzle, dailyPuzzle, journeySize } from "../package/js/wheel/generator.mjs";
import { newState } from "../package/js/wheel/puzzle.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
const ok = (cond, what) => {
  if (!cond) problems.push(what);
};
const eq = (a, b, what) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) problems.push(`${what}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
};

// ---- the real puzzles, as the worker makes them
const indexes = {};
const indexOf = (lang) =>
  (indexes[lang] ||= buildIndex(lang, parseWordList(readFileSync(join(pkg, "data", `words-${lang}.txt`), "utf8"))));
function made(msg) {
  const index = indexOf(msg.lang);
  if (msg.type === "endless") return endlessWheel(index, msg.size, msg.level, msg.cursor, msg.from);
  if (msg.type === "daily") return dailyPuzzle(index, msg.day);
  if (msg.type === "journey") return { key: "check", n: 999 };
  return null;
}
const failing = () => {
  throw new Error("word list 404");
};

// ---- the stand-in page
const NOTHING = function () {};

// `worker: false`: a page where the worker cannot start.
function createPage({ saved = {}, worker: canStart = true } = {}) {
  const els = new Map();
  const listeners = { document: {}, window: {} };
  const timers = [];
  let now = 0;
  let timerId = 0;
  const on = (map, type, fn) => (map[type] || (map[type] = [])).push(fn);
  const fire = (map, type, event = {}) => {
    for (const fn of (map[type] || []).slice()) fn({ type, target: null, preventDefault: NOTHING, ...event });
  };

  // An element: what the checks read is real; any other property is a function that gives another element.
  function element(tag, id = "") {
    const t = { tagName: tag.toUpperCase(), id, hidden: false, disabled: false, open: false, textContent: "", value: "" };
    Object.assign(t, { className: "", dataset: {}, attrs: {}, listeners: {}, classes: new Set(), parts: new Map() });
    t.style = { setProperty() {}, removeProperty() {} };
    const known = {
      classList: {
        add: (...c) => c.forEach((x) => t.classes.add(x)),
        remove: (...c) => c.forEach((x) => t.classes.delete(x)),
        toggle: (c, want = !t.classes.has(c)) => (want ? t.classes.add(c) : t.classes.delete(c), Boolean(want)),
        contains: (c) => t.classes.has(c),
      },
      addEventListener: (type, fn) => on(t.listeners, type, fn),
      removeEventListener() {},
      dispatchEvent: (e) => fire(t.listeners, e.type, e),
      setAttribute: (k, v) => (t.attrs[k] = String(v)),
      getAttribute: (k) => (k in t.attrs ? t.attrs[k] : null),
      removeAttribute: (k) => delete t.attrs[k],
      hasAttribute: (k) => k in t.attrs,
      // Parts inside an element exist, but for the ones whose absence the page tests (a letter chip, a word button).
      querySelector: (sel) => {
        if ([".cl", ".word"].includes(sel)) return null;
        if (!t.parts.has(sel)) t.parts.set(sel, element("div"));
        return t.parts.get(sel);
      },
      querySelectorAll: () => [],
      closest: () => null,
      contains: () => false,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }),
      animate: () => ({ cancel() {}, finish() {}, finished: Promise.resolve(), onfinish: null }),
      showModal: () => (t.open = true),
      close: () => {
        if (!t.open) return;
        t.open = false;
        fire(t.listeners, "close");
      },
      click: () => fire(t.listeners, "click", { target: proxy }),
      focus: () => (document.activeElement = proxy),
      toggleAttribute: (k, on = !(k in t.attrs)) => (on ? (t.attrs[k] = "") : delete t.attrs[k], Boolean(on)),
    };
    const proxy = new Proxy(t, {
      get(target, prop) {
        if (prop in known) return known[prop];
        if (prop in target) return target[prop];
        return anything(prop);
      },
      set(target, prop, v) {
        target[prop] = v;
        return true;
      },
    });
    return proxy;
  }
  // A value of any kind: callable, a number 0 or an empty text where one is needed, and every property another one.
  function anything(prop) {
    if (prop === Symbol.toPrimitive) return (hint) => (hint === "number" ? 0 : "");
    if (prop === Symbol.iterator) return [][Symbol.iterator];
    if (typeof prop === "symbol" || prop === "then") return undefined;
    return new Proxy(NOTHING, { get: (_, p) => anything(p), apply: () => element("div") });
  }
  const byId = (id) => {
    if (!els.has(id)) els.set(id, element(id.startsWith("dlg-") ? "dialog" : "div", id));
    return els.get(id);
  };
  const langRows = ["sk", "en", "cs"].map((lang) => {
    const row = element("button");
    row.dataset.lang = lang;
    return row;
  });
  const openDialogs = () => [...els.values()].filter((e) => e.tagName === "DIALOG" && e.open);

  const storage = new Map(Object.entries(saved).map(([k, v]) => [`word-wheel/${k}`, JSON.stringify({ at: 1, ...v })]));
  const location = { pathname: "/index.html", search: "", hash: "" };
  const entries = [{ state: null, hash: "" }];
  let at = 0;
  let left = false;
  const history = {
    get length() {
      return entries.length;
    },
    get state() {
      return entries[at].state;
    },
    pushState(state, _, url) {
      entries.splice(at + 1);
      entries.push({ state, hash: url.startsWith("#") ? url : "" });
      at++;
      location.hash = entries[at].hash;
    },
    replaceState(state, _, url) {
      entries[at] = { state, hash: url.includes("#") ? url.slice(url.indexOf("#")) : "" };
      location.hash = entries[at].hash;
    },
    back() {
      if (at === 0) {
        left = true;
        return;
      }
      at--;
      location.hash = entries[at].hash;
      timers.push({ id: ++timerId, at: now, fn: () => fire(listeners.window, "popstate") });
    },
  };

  // The puzzle worker: each request waits until the check answers it.
  const requests = [];
  let worker = null;
  class StandInWorker {
    constructor() {
      if (!canStart) throw new Error("no workers here");
      worker = this;
    }
    postMessage(msg) {
      requests.push({ msg, answered: false });
    }
    terminate() {}
  }

  const document = {
    getElementById: byId,
    querySelector: (sel) => (sel === "dialog[open]" ? openDialogs()[0] || null : null),
    querySelectorAll: (sel) => {
      if (sel === ".lang-row") return langRows;
      if (sel === "dialog[open]") return openDialogs();
      const attr = /^\[([\w-]+)\]$/.exec(sel); // elements with an attribute, among those the page knows by id
      return attr ? [...els.values(), ...langRows].filter((e) => e.hasAttribute(attr[1])) : [];
    },
    createElement: (tag) => element(tag),
    createElementNS: (_, tag) => element(tag),
    createDocumentFragment: () => element("fragment"),
    addEventListener: (type, fn) => on(listeners.document, type, fn),
    removeEventListener() {},
    documentElement: element("html"),
    activeElement: element("body"),
    hidden: false,
    title: "",
  };
  const window = {
    document,
    location,
    history,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    innerWidth: 412,
    innerHeight: 915,
    setTimeout: (fn, ms = 0) => (timers.push({ id: ++timerId, at: now + Math.max(0, ms || 0), fn }), timerId),
    clearTimeout: (id) => {
      const i = timers.findIndex((x) => x.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
    setInterval: () => 0,
    clearInterval() {},
    requestAnimationFrame: (fn) => window.setTimeout(() => fn(now), 16),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({}),
    addEventListener: (type, fn) => on(listeners.window, type, fn),
    removeEventListener() {},
  };

  const settle = async () => {
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
  };

  const page = {
    $: byId,
    get left() {
      return left;
    },
    get screen() {
      return byId("app").dataset.screen || "start";
    },
    saved: (name) => (storage.has(`word-wheel/${name}`) ? JSON.parse(storage.get(`word-wheel/${name}`)) : null),
    langRow: (lang) => langRows.find((row) => row.dataset.lang === lang),
    /** A language's saved progress, or an empty one. */
    progress: (lang) => page.saved(`progress-${lang}`) || { open: {} },
    /** The requests the worker has not answered yet. */
    open: () => requests.filter((r) => !r.answered).map((r) => r.msg),
    /** All requests of a type, answered or not. */
    asked: (type) => requests.filter((r) => r.msg.type === type).map((r) => r.msg),
    async start() {
      Object.assign(globalThis, { window, document, localStorage: window.localStorage, Worker: StandInWorker });
      globalThis.fetch = async (url) => {
        try {
          return new Response(readFileSync(join(pkg, String(url)), "utf8"));
        } catch (e) {
          return new Response("", { status: 404 });
        }
      };
      const url = pathToFileURL(join(pkg, "js", "main.mjs"));
      url.search = `?page=${++pages}`; // a page of its own: main.mjs runs again
      await import(url.href);
      await settle();
    },
    /** Runs the next timer, whenever it is due, and lets what it started settle; false when none is left. */
    async step() {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = timers.shift();
      if (!next) return false;
      now = Math.max(now, next.at);
      next.fn();
      await settle();
      return true;
    },
    /** Lets `ms` pass: every timer due runs, in order, and what it started settles. */
    async advance(ms) {
      const until = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        if (!timers.length || timers[0].at > until) break;
        const next = timers.shift();
        now = next.at;
        next.fn();
        await settle();
      }
      now = until;
      await settle();
    },
    /** A tap: the page's capture listeners, then the element's click, and what it started settles. */
    async tap(target, { wait = true } = {}) {
      const el = typeof target === "string" ? byId(target) : target;
      fire(listeners.document, "pointerdown", { target: el });
      fire(listeners.document, "pointerup", { target: el });
      el.click();
      if (wait) await settle();
    },
    /** A key pressed on the element in focus. */
    async key(key) {
      fire(listeners.document, "keydown", { key, target: document.activeElement });
      await settle();
    },
    /** The element in focus. */
    focused: () => document.activeElement,
    /** The phone's Back: back in the page's history, or out of the game from its first entry. */
    async back() {
      history.back();
      await page.advance(0);
    },
    /** Answers the oldest open request that `pick` takes, with what `make(msg)` gives or throws. */
    async answer(make = made, pick = () => true) {
      const r = requests.find((x) => !x.answered && pick(x.msg));
      if (!r) {
        problems.push(`the page asked for no such wheel (open: ${JSON.stringify(page.open().map((m) => m.type))})`);
        return null;
      }
      r.answered = true;
      let data;
      try {
        data = { id: r.msg.id, ok: true, result: make(r.msg) };
      } catch (e) {
        data = { id: r.msg.id, ok: false, error: String(e.message || e) };
      }
      worker.onmessage({ data });
      await settle();
      return r.msg;
    },
  };
  return page;
}
let pages = 0;
const endless = (m) => m.type === "endless";
const daily = (m) => m.type === "daily";
const settings = (words) => ({ ui: "en", words, size: "grow", taught: true });

// A solved endless wheel kept from the last time, at `level`.
function solvedAt(lang, level) {
  const { puzzle } = endlessWheel(indexOf(lang), "grow", level, null);
  const state = { ...newState(puzzle), found: puzzle.words.map((w) => w.w), done: true };
  return { level, endless: { puzzle, state, ms: 60000 }, open: {}, active: "endless" };
}

// ---- Next wheel moves a finished wheel on once
{
  const page = createPage({ saved: { settings: settings("en"), "progress-en": solvedAt("en", 40) } });
  await page.start();
  await page.tap("btn-continue");
  eq([page.screen, page.$("mode-label").textContent], ["play", "Wheel 41"], "Continue shows the solved wheel kept");
  // Two taps at the same moment, as a quick double tap on the wide button gives.
  await page.tap("btn-next", { wait: false });
  await page.tap("btn-next");
  eq(page.asked("endless").map((m) => m.level), [41], "two taps on Next wheel ask for the next wheel once");
  while (page.open().some(endless)) await page.answer(made, endless);
  eq(page.saved("progress-en").level, 41, "two taps on Next wheel move on one wheel");
  eq(page.$("mode-label").textContent, "Wheel 42", "and show the next wheel");
}
{
  // Five quick taps while the next wheel is made (a slow phone): one wheel on. When it cannot be made, Try again
  // makes it, and the wheel after it moves on once too.
  const page = createPage({ saved: { settings: settings("en"), "progress-en": solvedAt("en", 40) } });
  await page.start();
  await page.tap("btn-continue");
  for (let i = 0; i < 5; i++) await page.tap("btn-next");
  eq([page.asked("endless").map((m) => m.level), page.saved("progress-en").level], [[41], 41], "five taps on Next wheel while it is made move on one wheel");
  await page.answer(failing, endless);
  eq(page.$("btn-retry").hidden, false, "a next wheel that cannot be made offers Try again");
  await page.tap("btn-next");
  await page.tap("btn-retry");
  eq(page.open().filter(endless).map((m) => m.level), [41], "Try again asks for the same next wheel");
  await page.answer(made, endless);
  eq([page.saved("progress-en").level, page.$("mode-label").textContent], [41, "Wheel 42"], "and shows it");
}
{
  // A tap on Next wheel, the back arrow before the next wheel shows, then Continue: the solved wheel is behind the
  // player, so Continue brings the next one, and its Next wheel cannot move on a second time.
  const page = createPage({ saved: { settings: settings("en"), "progress-en": solvedAt("en", 40) } });
  await page.start();
  await page.tap("btn-continue");
  await page.tap("btn-next");
  await page.tap("btn-back");
  await page.advance(0);
  eq(page.screen, "start", "the back arrow leaves while the next wheel is made");
  await page.tap("btn-continue");
  await page.tap("btn-next"); // a tap where Next wheel was
  while (page.open().some(endless)) await page.answer(made, endless);
  eq([page.saved("progress-en").level, page.$("mode-label").textContent], [41, "Wheel 42"], "Continue then brings the next wheel, not the solved one");
  ok(page.asked("endless").every((m) => m.level === 41), "and the solved wheel never moves on twice");
}

// ---- a wheel being made when the player goes back, or goes back and switches the word language
{
  const page = createPage({ saved: { settings: settings("en"), "progress-en": { level: 40, open: {}, active: "endless" } } });
  await page.start();
  await page.tap("btn-continue");
  eq(page.open().filter(endless).map((m) => m.lang), ["en"], "Continue asks for the English wheel");
  await page.back();
  eq(page.screen, "start", "Back while the wheel is made returns to the start screen");
  await page.tap("btn-lang");
  await page.tap(page.langRow("sk"));
  eq(page.$("lang-code").textContent, "SK", "the start screen switches to Slovak");
  await page.answer(made, endless); // the English wheel arrives late
  eq([page.screen, page.$("lang-code").textContent], ["start", "SK"], "a late wheel of the language left changes nothing");
  await page.tap("btn-today");
  eq(page.open().filter(daily).map((m) => m.lang), ["sk"], "Play today then opens the Slovak daily wheel");
  await page.answer(made, daily);
  eq([page.screen, Object.keys(page.progress("sk").open).length], ["play", 1], "and plays it");
  ok(!page.progress("en").endless, "the English wheel that arrived late is not kept");
}
{
  // The same with Play today: the English daily arrives after the switch; Continue opens the Slovak journey.
  const page = createPage({ saved: { settings: settings("en"), "progress-en": { level: 40, open: {}, active: "endless" } } });
  await page.start();
  await page.tap("btn-today");
  await page.tap("btn-back");
  await page.advance(0);
  await page.tap(page.langRow("sk"));
  await page.answer(made, daily);
  await page.tap("btn-continue");
  eq(page.open().filter(endless).map((m) => m.lang), ["sk"], "after a late English daily, Continue opens the Slovak journey");
  ok(!Object.keys(page.progress("en").open || {}).length, "the English daily that arrived late is not kept");
}
{
  // The back arrow while the wheel is made, and after it could not be made: the start screen, and nothing that
  // arrives later shows up.
  const page = createPage({ saved: { settings: settings("en"), "progress-en": { level: 40, open: {}, active: "endless" } } });
  await page.start();
  await page.tap("btn-continue");
  await page.advance(200);
  eq(page.$("loading").hidden, false, "a wheel that takes a moment shows the loading panel");
  await page.tap("btn-back");
  await page.advance(0);
  eq(page.screen, "start", "the back arrow works while the wheel is made");
  await page.answer(made, endless);
  eq([page.screen, page.$("mode-label").textContent], ["start", ""], "the wheel that arrives after the back arrow is not drawn");
  await page.tap("btn-continue");
  eq(page.open().filter(endless).length, 1, "Continue asks for the wheel again");
  await page.answer(failing, endless);
  eq([page.$("loading").hidden, page.$("btn-retry").hidden], [false, false], "a wheel that cannot be made offers Try again");
  await page.tap("btn-back");
  await page.advance(0);
  eq(page.screen, "start", "the back arrow works after a failed load");
  await page.tap("btn-continue");
  await page.answer(made, endless);
  eq([page.screen, page.$("mode-label").textContent, page.$("loading").hidden], ["play", "Wheel 41", true], "Continue then plays the wheel");
}

// ---- a save from the release before the growing journey: where it came from is kept, and the page asks for its own
// journey; a save inside wheels 1 to 31, or one this version wrote, is the journey as it is
{
  // Wheel 121 of the earlier release open and solved: its wheels past 31 were 7 letters, each from its own place.
  const earlier = (level) => {
    const puzzle = endlessPuzzle(indexOf("en"), 7, level);
    return { puzzle, state: { ...newState(puzzle), found: puzzle.words.map((w) => w.w), done: true }, ms: 60000 };
  };
  const page = createPage({ saved: { settings: settings("en"), "progress-en": { level: 120, endless: earlier(120), open: {}, active: "endless" } } });
  await page.start();
  eq(page.asked("journey").map((m) => m.from), [121], "the journey's size is asked for the player's own journey");
  await page.tap("btn-continue");
  eq(page.$("mode-label").textContent, "Wheel 121", "Continue shows the wheel kept from the earlier release");
  await page.tap("btn-next");
  eq(page.open().filter(endless).map((m) => [m.level, m.from]), [[121, 121]], "the next wheel is asked for the player's own journey");
  const msg = await page.answer(made, endless);
  const p = page.progress("en");
  eq([p.level, p.from, p.cursor && p.cursor.from], [121, 121, 121], "the save keeps where it came from, and so does its cursor");
  eq(p.endless.puzzle, endlessPuzzle(indexOf("en"), "grow", 121, null, 121), "and the wheel is that journey's");
  ok(msg && msg.cursor === null, "a save from the earlier release has no cursor to give");
}
for (const [what, progress, from] of [
  ["a save inside wheels 1 to 31", { level: 30, endless: null, open: {}, active: "endless" }, 0],
  ["a save this version wrote", { level: 120, open: {}, active: "endless", cursor: { v: 1 }, journey: { key: "k", n: 3 } }, 0],
  ["a save that kept where it came from", { level: 200, open: {}, active: "endless", from: 121 }, 121],
]) {
  const page = createPage({ saved: { settings: settings("en"), "progress-en": progress } });
  await page.start();
  await page.tap("btn-continue");
  eq(page.open().filter(endless).map((m) => m.from), [from], `${what}: its journey begins at ${from || "the journey's own start"}`);
}

// ---- focus the page moves itself: a ring only while keys move around the page
{
  const page = createPage({ saved: { settings: settings("en"), "progress-en": solvedAt("en", 40) } });
  await page.start();
  await page.tap("btn-continue");
  const quiet = (id) => page.$(id).hasAttribute("data-page-focus");
  eq([page.focused().id, quiet("btn-back")], ["btn-back", true], "after a touch, the back arrow the page focuses shows no ring");
  await page.back();
  eq([page.focused().id, quiet("btn-continue")], ["btn-continue", true], "after Back, Continue the page focuses shows no ring");
  await page.key("Tab");
  eq(quiet("btn-continue"), false, "a key that moves around the page brings the ring back");
  await page.key("Enter");
  page.$("btn-continue").click();
  await page.advance(0);
  eq([page.focused().id, quiet("btn-back")], ["btn-back", false], "with keys in use, the back arrow the page focuses shows its ring");
  await page.tap("btn-back");
  await page.advance(0);
  eq([page.focused().id, quiet("btn-continue")], ["btn-continue", true], "a touch again: no ring");
}

// ---- a page whose worker cannot start: English wheel 600 of a save from the earlier release (no cursor, the sets of
// letters it had to find first), while that player's journey is counted on the page
{
  const page = createPage({
    worker: false,
    saved: { settings: settings("en"), "progress-en": { level: 599, open: {}, active: "endless" } },
  });
  const blocked = monitorEventLoopDelay({ resolution: 1 });
  blocked.enable();
  await page.start();
  await page.tap("btn-continue");
  for (let i = 0; i < 100000 && page.$("mode-label").textContent !== "Wheel 600"; i++) if (!(await page.step())) break;
  eq(page.$("mode-label").textContent, "Wheel 600", "without a worker the page makes the wheel itself");
  ok(!page.progress("en").journey, "Continue does not wait for the journey's count");
  for (let i = 0; i < 1000000 && !page.progress("en").journey; i++) if (!(await page.step())) break;
  blocked.disable();
  eq(page.progress("en").journey && page.progress("en").journey.n, journeySize(indexOf("en"), "grow", 599), "the count still arrives");
  const longest = Math.round(blocked.max / 1e6);
  ok(longest < 40, `without a worker the page is never blocked for long: its longest stretch was ${longest} ms`);
  console.log(`without a worker: the page's longest stretch ${longest} ms, 99 % within ${Math.round(blocked.percentile(99) / 1e6)} ms`);
}

if (problems.length) {
  for (const p of problems) console.error(`  ${p}`);
  console.error(`${problems.length} problems`);
  process.exitCode = 1;
} else console.log("flows with late wheels: Next wheel, Back, the word language and a failed load: all checks passed");
