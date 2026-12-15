// Checks the page and saving without a browser (Node 22):
//  - every id the code looks up exists in index.html, and no id is there twice;
//  - the version in js/main.mjs is the manifest's; the manifest declares no network and carries the licence; no code
//    reaches for the network; no old format names;
//  - saving: values go to Zapli's store (zapli.data.kv) and to localStorage, come back from either, the newer copy
//    wins; a game in progress in every mode, saved as the page saves it and restored on a new page, goes on exactly
//    as it would have;
//  - every switch, radio and icon-only button has its name on the control, in English, Slovak and Czech; switches, choices
//    and looks are at least 48 px; the page names an icon so nothing asks for favicon.ico; a version line;
//  - number groups never break: a level's or a puzzle's number ("2-4") on its tile and in the game's title stays on
//    one line, and the tiles' columns grow with the text (in ch, never in rem);
//  - the draw loop, with the real page script on a stand-in page: the start screen's snake moves for its window after
//    arriving and then rests; a mode's screen holds still; a game waits for the first swipe, moves while it runs,
//    holds still when paused; a resumed run (Resume, Back on the pause card, the app coming back) waits for the
//    player with "Swipe to go on": the loop rests and the saved run is the same until the first swipe or tap; after a
//    crash it shows its result and stops; buttons the page builds all have names;
//  - swipes on the field: a diagonal does nothing, a swipe with a curl at its end turns once, and a swipe early in a
//    step turns from the cell the head is leaving.
// Run: node dev/check-page.mjs

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

// ---- ids
const html = readFileSync(join(pkg, "index.html"), "utf8");
const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), (m) => m[1]);
const idSet = new Set(ids);
for (const id of ids) check(ids.indexOf(id) === ids.lastIndexOf(id), `id "${id}" is in index.html twice`);
const code = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".mjs")) code.push([p, readFileSync(p, "utf8")]);
  }
};
walk(join(pkg, "js"));
let lookups = 0;
for (const [path, src] of code) {
  for (const m of src.matchAll(/(?:\$|getElementById)\(\s*"([^"]+)"\s*\)/g)) {
    lookups++;
    check(idSet.has(m[1]), `${path.slice(pkg.length + 1)} looks up id "${m[1]}", which index.html does not have`);
  }
  for (const m of src.matchAll(/\$\(`([a-z]+)-\$\{/g)) {
    const names =
      m[1] === "screen"
        ? ["home", "mode", "play"]
        : m[1] === "panel" || m[1] === "mode"
          ? ["classic", "journey", "arena", "puzzle", "rush"]
          : m[1] === "looks"
            ? ["skin", "trail", "board"]
            : m[1] === "help"
              ? ["1", "2", "3"]
              : m[1] === "result"
                ? ["main", "second", "third"]
                : [];
    check(names.length > 0, `an id made from "${m[1]}-" is not known to this check`);
    for (const s of names) check(idSet.has(`${m[1]}-${s}`), `no id "${m[1]}-${s}"`);
  }
}
check(lookups > 120, `only ${lookups} lookups found: the pattern no longer matches the code`);

// ---- version, manifest, network, names
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
const version = (main.match(/export const VERSION = "([^"]+)"/) || [])[1];
check(version === manifest.app.version, `main.mjs says ${version}, the manifest ${manifest.app.version}`);
check(manifest.app.license === "GPL-3.0-or-later", "the licence");
check(manifest.app.id === "library/snake" && manifest.app.name === "Snake", "the id and name");
check(!manifest.permissions["net.http"], "the app declares a network host");
const all = code.map(([, s]) => s).join("\n") + html;
check(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(all), "the code reaches for the network");

check(!/\beval\(|new Function/.test(all), "code from strings");
check(
  code.filter(([p, s]) => /localStorage/.test(s) && !p.endsWith("store.mjs")).length === 0,
  "localStorage outside the store",
);

// ---- saving, and resuming a game in every mode
function fakeWindow() {
  const data = new Map();
  const timers = new Map();
  let nextTimer = 1;
  return {
    localStorage: {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      clear: () => data.clear(),
    },
    setTimeout: (fn) => {
      const id = nextTimer++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  };
}
function fakeKv() {
  const data = new Map();
  return {
    data,
    host: {
      ready: Promise.resolve(),
      data: {
        kv: {
          get: async (k) => (data.has(k) ? JSON.parse(JSON.stringify(data.get(k))) : null),
          set: async (k, v) => data.set(k, JSON.parse(JSON.stringify(v))),
        },
      },
    },
  };
}
const settle = () => new Promise((r) => setImmediate(r));
const win = fakeWindow();
globalThis.window = win;
const { createStore } = await import("../package/js/core/store.mjs");
const E = await import("../package/js/game/engine.mjs");
const Mo = await import("../package/js/game/modes.mjs");
const { buildLevel } = await import("../package/js/game/levels.mjs");
const { autoDir } = await import("../package/js/game/bots.mjs");
const NAMES = ["settings", "records", "stats", "progress", "daily", "saved"];
{
  const kv = fakeKv();
  const a = createStore("snake", NAMES);
  a.loadLocal();
  await a.loadKv(kv.host);
  a.set("settings", { sound: false, ui: "sk" });
  a.set("records", { rush: { best: 900 } }, true);
  await settle();
  check(
    kv.data.has("snake/records") && !kv.data.has("snake/settings"),
    "a value saved at once reaches Zapli's store, a later one waits",
  );
  a.flush();
  await settle();
  check(kv.data.get("snake/settings").ui === "sk", "flush sends the waiting value");
  win.localStorage.clear();
  const b = createStore("snake", NAMES);
  b.loadLocal();
  const changed = await b.loadKv(kv.host);
  check(changed && b.get("records").rush.best === 900, "Zapli's copy comes back on a page with no local copy");
}
const autoplay = (g, n) => {
  for (let i = 0; i < n && !g.over; i++) {
    const s = E.player(g);
    if (g.cfg.turnBased) {
      E.move(g, autoDir(g, s));
      continue;
    }
    const d = autoDir(g, s);
    if (d !== s.dir) E.turn(g, d);
    E.step(g);
  }
  return g;
};
const p0 = Mo.puzzleById("2-1");
for (const [mode, hash, cfg] of [
  ["classic", "#/play/classic/medium-wrap-swift-x", Mo.classicCfg(Mo.parseClassicKey("medium-wrap-swift-x"), 31)],
  ["journey", "#/play/journey/5-2", buildLevel(25).cfg],
  ["arena", "#/play/arena/run", Mo.arenaCfg(32)],
  ["puzzle", "#/play/puzzle/2-1", Mo.puzzleCfg(p0)],
  ["rush", "#/play/rush/run", Mo.rushCfg(33)],
  ["daily", "#/play/daily/2026-12-05", Mo.dailyCfg(Mo.dailyPlan("2026-12-05"))],
]) {
  win.localStorage.clear();
  const kv = fakeKv();
  const a = autoplay(E.createGame(cfg), mode === "puzzle" ? 3 : 60);
  const s1 = createStore("snake", NAMES);
  s1.loadLocal();
  await s1.loadKv(kv.host);
  s1.set("saved", { runs: { [mode]: { hash, seed: cfg.seed, snap: E.snapshot(a), at: 1, score: a.score } } }, true);
  await settle();
  win.localStorage.clear();
  const s2 = createStore("snake", NAMES);
  s2.loadLocal();
  await s2.loadKv(kv.host);
  const run = s2.get("saved").runs[mode];
  const b = E.restoreGame(cfg, run.snap);
  autoplay(a, 60);
  autoplay(b, 60);
  check(
    run.hash === hash && JSON.stringify(E.snapshot(a)) === JSON.stringify(E.snapshot(b)),
    `${mode}: a game resumed from the store goes on the same`,
  );
}

// ---- names on the controls
const { STRINGS } = await import("../package/js/ui/strings.mjs");
const hasKey = (k) => Boolean(k && STRINGS.en[k] && STRINGS.sk[k] && STRINGS.cs[k]);
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
const plain = (s) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
let named = 0;
for (const m of html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label\s*>/g)) {
  const input = (m[1].match(/<input\b[^>]*>/) || [])[0];
  if (!input) continue;
  named++;
  const what = attr(input, "id") || `${attr(input, "name")}=${attr(input, "value")}`;
  const key = (m[1].match(/\sdata-t="([^"]+)"/) || [])[1];
  if (key) {
    check(attr(input, "data-t-aria") === key, `input ${what}: its name is not its visible label "${key}"`);
    check(hasKey(key), `input ${what}: "${key}" is missing in English, Slovak or Czech`);
  } else check(attr(input, "aria-label") === plain(m[1]), `input ${what}: its name is not "${plain(m[1])}"`);
}
for (const input of html.match(/<input\b[^>]*>/g) || [])
  check(
    attr(input, "data-t-aria") || attr(input, "aria-label"),
    `input ${attr(input, "id") || attr(input, "name")} has no name`,
  );
check(named === 28, `${named} labelled switches and choices, expected 28`);
for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/g)) {
  const [, open, inner] = m;
  if (plain(inner) || /\sdata-t="/.test(m[0]) || /\sid="/.test(inner)) continue;
  const id = attr(open, "id");
  const key = attr(open, "data-t-label");
  if (key) check(hasKey(key), `button ${id}: "${key}" is missing in English, Slovak or Czech`);
  else check(id && main.includes(`"${id}"`), `button ${id} has no text and no name`);
}
check(/<canvas id="field" role="img" data-t-label="playField"/.test(html), "the playing field has no name");
check(/<link rel="icon" href="data:,"/.test(html), "the page names no icon");
check(/id="version-line"/.test(html), "no version line");
const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
const rule = (sel) => (css.match(new RegExp(`\\n${sel.replace(/[.*]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] || "";
const px = (block, prop) => Number((block.match(new RegExp(`\\n\\s*${prop}: (\\d+)px`)) || [])[1] || 0);
check(px(rule(".switch"), "width") >= 48 && px(rule(".switch"), "height") >= 48, "a switch is smaller than 48 px");
check(
  /inset: 0/.test(rule(".seg input")) && /inset: 0/.test(rule(".look input")),
  "a choice's radio does not cover its chip",
);
check(px(rule(".seg span"), "min-height") >= 48 && px(rule(".look"), "min-height") >= 48, "a chip under 48 px");
check(px(rule(".pad-btn"), "min-width") >= 48 && px(rule(".icon-btn"), "min-height") >= 48, "a button under 48 px");

// ---- the draw loop on a stand-in page
const tags = [];
for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b((?:[^>"]|"[^"]*")*)>/g)) tags.push([m[1], m[2]]);
const SIZES = {
  stage: [412, 700],
  field: [412, 700],
  hero: [380, 238],
  practice: [380, 470],
  "look-preview": [380, 152],
  "arena-art": [380, 190],
  "rush-art": [380, 190],
  "practice-stage": [380, 470],
};
const created = [];
let fakeDoc;
class El {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.attrs = new Map(Object.entries(attrs));
    this.id = attrs.id || "";
    this.children = [];
    this.dataset = {};
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith("data-")) this.dataset[k.slice(5).replace(/-([a-z])/g, (a, c) => c.toUpperCase())] = v;
    }
    this.style = {};
    this.classes = new Set(
      String(attrs.class || "")
        .split(/\s+/)
        .filter(Boolean),
    );
    this.classList = {
      add: (...c) => c.forEach((x) => this.classes.add(x)),
      remove: (...c) => c.forEach((x) => this.classes.delete(x)),
      contains: (c) => this.classes.has(c),
      toggle: (c, on) => (
        (on ?? !this.classes.has(c)) ? this.classes.add(c) : this.classes.delete(c),
        this.classes.has(c)
      ),
    };
    this.listeners = new Map();
    this.text = "";
    this.hidden = "hidden" in attrs;
    this.checked = false;
    this.disabled = false;
    this.open = false;
    this.isConnected = true;
    this.name = attrs.name || "";
    this.value = attrs.value || "";
    this.type = attrs.type || "";
    this.width = 300;
    this.height = 150;
  }
  set className(v) {
    this.classes = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get className() {
    return [...this.classes].join(" ");
  }
  get textContent() {
    return this.text + this.children.map((c) => c.textContent).join("");
  }
  set textContent(v) {
    this.text = String(v);
    this.children = [];
  }
  get clientWidth() {
    return (SIZES[this.id] || [0, 0])[0];
  }
  get clientHeight() {
    return (SIZES[this.id] || [0, 0])[1];
  }
  getBoundingClientRect() {
    const [width, height] = SIZES[this.id] || [0, 0];
    return { left: 0, top: 0, right: width, bottom: height, width, height };
  }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
    if (k === "class") this.className = v;
  }
  getAttribute(k) {
    return this.attrs.has(k) ? this.attrs.get(k) : null;
  }
  removeAttribute(k) {
    this.attrs.delete(k);
  }
  appendChild(c) {
    this.children.push(c);
    return c;
  }
  append(...cs) {
    cs.forEach((c) => this.appendChild(c));
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener() {}
  dispatchEvent(e) {
    for (const fn of this.listeners.get(e.type) || []) fn.call(this, e);
    return true;
  }
  fire(type, props) {
    this.dispatchEvent(
      Object.assign({ type, target: this, detail: 1, preventDefault() {}, stopPropagation() {} }, props),
    );
  }
  click() {
    this.fire("click");
  }
  focus() {
    fakeDoc.activeElement = this;
  }
  showModal() {
    this.open = true;
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.fire("close");
  }
  setPointerCapture() {}
  getContext() {
    return new Proxy(
      { canvas: this },
      {
        get(t, k) {
          if (k in t) return t[k];
          if (k === "measureText") return (s) => ({ width: String(s).length * 8 });
          if (/^create\w*(Gradient|Pattern)$/.test(k)) return () => ({ addColorStop() {} });
          return () => {};
        },
        set(t, k, v) {
          t[k] = v;
          return true;
        },
      },
    );
  }
}
const elements = tags.map(([tag, rest]) => {
  const attrs = {};
  for (const m of rest.matchAll(/([a-zA-Z-:]+)(?:="([^"]*)")?/g)) attrs[m[1]] = m[2] ?? "";
  return new El(tag, attrs);
});
const byId = new Map(elements.filter((e) => e.id).map((e) => [e.id, e]));
const rootEl = new El("html");
const select = (sel) => {
  if (sel === "dialog") return elements.filter((e) => e.tagName === "DIALOG");
  if (sel === "dialog[open]") return elements.filter((e) => e.tagName === "DIALOG" && e.open);
  const data = /^\[data-([a-z-]+)\]$/.exec(sel);
  if (data) return elements.filter((e) => e.attrs.has(`data-${data[1]}`));
  const named = /^input\[name="([^"]+)"\]$/.exec(sel);
  if (named) return elements.filter((e) => e.tagName === "INPUT" && e.name === named[1]);
  problems.push(`the stand-in page does not know the selector ${sel}`);
  return [];
};
const docListeners = new Map();
fakeDoc = {
  documentElement: rootEl,
  hidden: false,
  title: "",
  activeElement: rootEl,
  getElementById: (id) => byId.get(id) || null,
  querySelector: (sel) => select(sel)[0] || null,
  querySelectorAll: (sel) => select(sel),
  createElement: (tag) => {
    const e = new El(tag);
    created.push(e);
    return e;
  },
  createElementNS: (ns, tag) => new El(tag),
  createTextNode: (s) => Object.assign(new El("#text"), { text: String(s) }),
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, []);
    docListeners.get(type).push(fn);
  },
};
const fireDoc = (type) => (docListeners.get(type) || []).forEach((fn) => fn({ type }));
const winListeners = new Map();
const pending = new Map();
let frameNo = 0;
let clockMs = 1000;
const pageStore = new Map();
const timers = [];
Object.assign(globalThis, {
  document: fakeDoc,
  location: { hash: "#/" },
  history: {
    state: null,
    pushState(state, title, url) {
      this.state = state;
      if (url) globalThis.location.hash = url;
    },
    replaceState(state, title, url) {
      this.pushState(state, title, url);
    },
    back() {},
    forward() {},
  },
  requestAnimationFrame: (fn) => {
    pending.set(++frameNo, fn);
    return frameNo;
  },
  cancelAnimationFrame: (id) => pending.delete(id),
  window: {
    get history() {
      return globalThis.history;
    },
    get location() {
      return globalThis.location;
    },
    devicePixelRatio: 2,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn, ms) => {
      timers.push({ fn, at: clockMs + (ms || 0) });
      return timers.length;
    },
    clearTimeout: () => {},
    localStorage: {
      getItem: (k) => (pageStore.has(k) ? pageStore.get(k) : null),
      setItem: (k, v) => pageStore.set(k, String(v)),
      removeItem: (k) => pageStore.delete(k),
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
  },
});
Object.defineProperty(globalThis, "performance", { value: { now: () => clockMs }, configurable: true });
const runFrames = (limit) => {
  let n = 0;
  while (pending.size && n < limit) {
    const [id, fn] = pending.entries().next().value;
    pending.delete(id);
    clockMs += 1000 / 60;
    for (const tm of timers.splice(0)) {
      if (tm.at <= clockMs) tm.fn();
      else timers.push(tm);
    }
    fn(clockMs);
    n++;
  }
  return n;
};
const $p = (id) => byId.get(id);
await import("../package/js/main.mjs");
await new Promise((r) => setTimeout(r, 2700)); // the host check gives up after 2.5 s in a page without Zapli

check(
  $p("version-line").textContent === `Snake ${manifest.app.version}`,
  `the version line says "${$p("version-line").textContent}"`,
);
check(!$p("screen-home").hidden, "the start screen shows first");
check(!$p("quick-classic").hidden && $p("btn-continue").hidden, "Classic leads on a first visit");
// The store above left Slovak as the saved language, so either language's words pass.
const inEither = (id, key) => [STRINGS.en[key], STRINGS.sk[key]].some((s) => $p(id).textContent.includes(s));
check(inEither("quick-sub", "edges_walls"), "the quick start names the edge rule");
check(inEither("other-names", "mode_arena"), "the collapsed list advertises Arena");
const { AMBIENT_MS } = await import("../package/js/ui/motion.mjs");
const windowFrames = (AMBIENT_MS / 1000) * 60;
let n = runFrames(3000);
check(
  pending.size === 0 && n >= windowFrames - 20 && n <= windowFrames + 60,
  `the start screen's snake moves for its window, then rests (${n} frames)`,
);

// Number groups never break: a level's or a puzzle's number ("2-4") stays on one line at any text size, and its tile
// grows with the text: the grid's least column width is in ch, which follows the phone's text size (rem does not).
const breakable = (s) => /\d[-\s/]\d/.test(s); // a hyphen-minus, a plain space or a slash between digits
const unbroken = (el) =>
  Boolean(el) && (!breakable(el.textContent) || [...el.classes].some((c) => /white-space: nowrap/.test(rule(`.${c}`))));
const tilesOf = {};
for (const mode of ["journey", "puzzle"]) {
  const from = created.length;
  $p(`mode-${mode}`).click();
  const tiles = created.slice(from).filter((e) => e.tagName === "BUTTON" && e.classes.has("level"));
  tilesOf[mode] = tiles;
  const bad = tiles.filter((b) => !unbroken(b.children[0]));
  check(
    tiles.length >= 24 && !bad.length,
    `${mode}: ${bad.length} of ${tiles.length} tiles' numbers can break over two lines (${bad.length ? `"${bad[0].children[0].textContent}"` : ""})`,
  );
}
const cols = (rule(".level-grid").match(/grid-template-columns:([^;]+);/) || [])[1] || "";
check(/\d(?:\.\d+)?ch\b/.test(cols), `the level tiles' columns do not grow with the text (${cols.trim()})`);
check(
  !/\n\s*(?:min-|max-)?(?:width|height):[^;]*rem/.test(rule(".level") + rule(".level-grid")),
  "a level tile is sized in rem",
);
tilesOf.journey[0].click();
check(
  !$p("screen-play").hidden && !breakable($p("hud-title").textContent),
  `a level's title can break inside its number ("${$p("hud-title").textContent}")`,
);

$p("mode-classic").click();
check(!$p("screen-mode").hidden && $p("panel-classic").hidden === false, "a mode's screen opens");
n = runFrames(100);
check(pending.size === 0 && n <= 3, `a mode's screen holds still (${n} frames)`);

$p("btn-classic-play").click();
check(!$p("screen-play").hidden && !$p("banner").hidden, "a game opens with its banner");
n = runFrames(100);
check(pending.size === 0 && n <= 3, `a game holds still until the first swipe (${n} frames)`);
const stage = $p("stage");
const field = $p("field");
const swipeOn = (id, points) => {
  const [x0, y0] = points[0];
  stage.fire("pointerdown", { target: field, pointerId: id, clientX: x0, clientY: y0 });
  for (const [x, y] of points.slice(1))
    stage.fire("pointermove", { target: field, pointerId: id, clientX: x, clientY: y });
  const [x1, y1] = points[points.length - 1];
  stage.fire("pointerup", { target: field, pointerId: id, clientX: x1, clientY: y1 });
};
// A swipe along a diagonal says no clear direction: it neither turns the snake nor starts the game.
swipeOn(11, [
  [200, 400],
  [220, 380],
  [240, 360],
  [260, 340],
  [270, 330],
]);
check(!$p("banner").hidden, "a diagonal swipe started the game: it has no clear direction and should do nothing");
// The first swipe starts the game and turns right once; the thumb's curl as it lifts (25 px down) turns nothing.
swipeOn(1, [
  [200, 400],
  [230, 400],
  [260, 400],
  [272, 406],
  [276, 428],
]);
check($p("banner").hidden, "the first swipe starts the game");
n = runFrames(20);
check(pending.size === 1 && n === 20, "the game keeps drawing while it runs");
$p("btn-pause").click();
check($p("dlg-pause").open, "the pause card opens");
n = runFrames(100);
check(pending.size === 0 && n <= 30, `paused, the loop stops (${n} frames)`);
const saved = JSON.parse(pageStore.get("snake/saved") || "{}");
check(saved.runs && saved.runs.classic && saved.runs.classic.snap, "pausing saves the game");
{
  const me = saved.runs && saved.runs.classic ? saved.runs.classic.snap.snakes[0] : null;
  check(
    me && me.moved === 1 && !me.queue.length && Math.floor(me.body[0] / 14) === 17,
    `one swipe right with a curl at its end turned more than once (facing ${me && me.moved}, waiting ${me && me.queue}, head on row ${me && Math.floor(me.body[0] / 14)})`,
  );
}
// A resumed run waits for the player: the snake holds still, the clock stands and the loop rests until the first
// swipe or tap. Pausing again saves the run as it stands, so the saved run proves nothing moved.
const snapNow = () => {
  const runs = JSON.parse(pageStore.get("snake/saved") || "{}").runs || {};
  return JSON.stringify(runs.classic ? runs.classic.snap : null);
};
const goOn = [STRINGS.en.goOnSwipe, STRINGS.sk.goOnSwipe];
function expectHeld(how, pausedAt) {
  check(!$p("dlg-pause").open, `${how} closes the pause card`);
  check(
    !$p("banner").hidden && goOn.includes($p("banner-start").textContent),
    `${how}: the run does not say "${goOn[0]}" while it waits ("${$p("banner-start").textContent}")`,
  );
  const k = runFrames(600);
  check(pending.size === 0 && k <= 30, `${how}: the loop does not rest while the run waits (${k} frames)`);
  $p("btn-pause").click();
  check(snapNow() === pausedAt, `${how}: time passed or the snake moved before the first input`);
}
let pausedAt = snapNow();
$p("pause-resume").click();
expectHeld("Resume", pausedAt);
$p("dlg-pause").close(); // the phone's Back on the pause card closes the dialog
expectHeld("Back on the pause card", pausedAt);
$p("pause-resume").click();
stage.fire("pointerdown", { target: field, pointerId: 2, clientX: 200, clientY: 400 });
stage.fire("pointerup", { target: field, pointerId: 2, clientX: 200, clientY: 400 });
n = runFrames(20);
check($p("banner").hidden && pending.size === 1, "a tap lets the waiting run go on");
// The app sent away mid-run and brought back: the pause card waits, and Resume waits for the player again.
fakeDoc.hidden = true;
fireDoc("visibilitychange");
check($p("dlg-pause").open, "the app sent away mid-run shows the pause card");
pausedAt = snapNow();
check(pausedAt !== "null" && pausedAt !== saved.runs.classic.snap, "the run sent away is saved as it stands");
fakeDoc.hidden = false;
fireDoc("visibilitychange");
runFrames(100);
$p("pause-resume").click();
expectHeld("Resume after the app came back", pausedAt);
$p("pause-resume").click();
// A swipe early in a step turns from the cell the head is still leaving, not a cell later: a tap lets the run go on
// with a step at once, and a swipe up just after it moves the head up from the cell it was leaving.
stage.fire("pointerdown", { target: field, pointerId: 4, clientX: 200, clientY: 400 });
stage.fire("pointerup", { target: field, pointerId: 4, clientX: 200, clientY: 400 });
runFrames(1);
swipeOn(5, [
  [200, 400],
  [200, 380],
  [200, 360],
]);
$p("btn-pause").click();
runFrames(100);
{
  const runs = JSON.parse(pageStore.get("snake/saved") || "{}").runs || {};
  const me = runs.classic ? runs.classic.snap.snakes[0] : null;
  check(
    me && me.moved === 0 && !me.queue.length && me.body[0] === me.body[1] - 14,
    `a swipe up early in a step did not turn from the cell the head was leaving (facing ${me && me.moved}, waiting ${me && me.queue}, head ${me && me.body[0]} after ${me && me.body[1]})`,
  );
}
$p("pause-resume").click();
// The first swipe (to the right of the way the snake goes) lets it go: it runs right into the wall, the crash plays,
// the result shows, the loop rests.
stage.fire("pointerdown", { target: field, pointerId: 3, clientX: 200, clientY: 400 });
stage.fire("pointermove", { target: field, pointerId: 3, clientX: 260, clientY: 400 });
stage.fire("pointerup", { target: field, pointerId: 3, clientX: 260, clientY: 400 });
check($p("banner").hidden, "the first swipe lets the waiting run go on");
n = runFrames(60 * 12);
check($p("dlg-result").open, "after the crash the result card shows");
n = runFrames(600);
check(pending.size === 0, `after the result the loop stops (${n} frames)`);
const records = JSON.parse(pageStore.get("snake/stats") || "{}");
check(records.games === 1, `the finished game is counted (${records.games})`);
const nameless = created.filter(
  (e) => e.tagName === "BUTTON" && !e.textContent.trim() && !e.getAttribute("aria-label"),
);
check(!nameless.length, "a button the page builds has no name");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`page: ok (${checks} checks, ${lookups} ids looked up, ${named} switches and choices named)`);
process.exit(0);
