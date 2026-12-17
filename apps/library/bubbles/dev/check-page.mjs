// Checks the page and saving without a browser (Node 22):
//  - every id the code looks up ($("…"), getElementById) and every class it queries exists in index.html, and no id
//    is there twice;
//  - the version in js/main.mjs is the manifest's, the manifest declares no network and carries the licence;
//  - saving: values go to Zapli's store (zapli.data.kv) and to localStorage, come back from either, the newer copy
//    wins, damaged or missing values read as nothing, and a store that fails leaves the local copy working;
//  - a game in progress, saved through the store as the page saves it, restores and goes on exactly as before;
//  - every switch, radio, input and icon-only button has a name (its visible label, in English, Slovak and Czech), switches
//    and choices are at least 48 px tall, and the page names an icon so nothing asks for favicon.ico;
//  - the draw loop, with the real page script on a stand-in for the browser's page: it keeps going while something
//    moves (the start screen's picture, the start banner, a shot), asks for no frame once the scene holds still, and
//    asks for one again on a touch or a key; the still time still counts as time played;
//  - ambient motion: a touch anywhere moves the screen on show for its window only, then the loop stops; paused it
//    never starts; back on the start screen the picture plays its window, finishes its shot and stops.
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

// ---- ids and classes
const html = readFileSync(join(pkg, "index.html"), "utf8");
const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), (m) => m[1]);
const idSet = new Set(ids);
for (const id of ids) check(ids.indexOf(id) === ids.lastIndexOf(id), `id "${id}" is in index.html twice`);
const classes = new Set(Array.from(html.matchAll(/\sclass="([^"]+)"/g)).flatMap((m) => m[1].split(/\s+/)));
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
  for (const m of src.matchAll(/\$\(\s*`([a-z]+)-\$\{/g)) {
    // $(`screen-${s}`): every screen named in the code has its section.
    for (const s of ["home", "levels", "play"]) check(idSet.has(`${m[1]}-${s}`), `no id "${m[1]}-${s}"`);
  }
  for (const m of src.matchAll(/querySelector(?:All)?\(\s*"\.([a-z-]+)/g)) {
    lookups++;
    check(classes.has(m[1]), `${path.slice(pkg.length + 1)} queries class "${m[1]}", which index.html does not have`);
  }
}
check(lookups > 100, `only ${lookups} lookups found: the pattern no longer matches the code`);

// ---- version and manifest
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
const version = (main.match(/export const VERSION = "([^"]+)"/) || [])[1];
check(version === manifest.app.version, `main.mjs says ${version}, the manifest ${manifest.app.version}`);
check(manifest.app.license === "GPL-3.0-or-later", "the licence");
check(manifest.app.id === "library/bubbles" && manifest.app.name === "Bubbles", "the id and name");
check(!manifest.permissions["net.http"], "the app declares a network host");
check(
  !/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(code.map(([, s]) => s).join("\n")),
  "the code reaches for the network",
);

// ---- saving: a stand-in for the browser's window and Zapli's store
function fakeWindow() {
  const data = new Map();
  const timers = new Map();
  let nextTimer = 1;
  return {
    localStorage: {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      clear: () => data.clear(),
      data,
    },
    setTimeout: (fn) => {
      const id = nextTimer++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    runTimers() {
      for (const [id, fn] of Array.from(timers)) {
        timers.delete(id);
        fn();
      }
    },
  };
}
function fakeKv(fail) {
  const data = new Map();
  return {
    data,
    host: {
      ready: Promise.resolve(),
      data: {
        kv: {
          get: async (k) => {
            if (fail) throw new Error("store unavailable");
            return data.has(k) ? JSON.parse(JSON.stringify(data.get(k))) : null;
          },
          set: async (k, v) => {
            if (fail) throw new Error("store unavailable");
            data.set(k, JSON.parse(JSON.stringify(v)));
          },
        },
      },
    },
  };
}
const settle = () => new Promise((r) => setImmediate(r));

const win = fakeWindow();
globalThis.window = win;
const { createStore } = await import("../package/js/core/store.mjs");
const G = await import("../package/js/game/game.mjs");
const { levelById } = await import("../package/js/game/levels.mjs");
const { play } = await import("./bot.mjs");
const NAMES = ["settings", "progress", "saved"];

{
  const kv = fakeKv(false);
  const a = createStore("bubbles", NAMES);
  a.loadLocal();
  await a.loadKv(kv.host);
  a.set("settings", { sound: false, ui: "sk" });
  a.set("progress", { levels: { "1-1": { stars: 3, best: 2400, cleared: true } } }, true);
  await settle();
  check(kv.data.has("bubbles/progress"), "a value saved at once reaches Zapli's store");
  check(!kv.data.has("bubbles/settings"), "a value saved later waits a moment");
  a.flush();
  await settle();
  check(kv.data.get("bubbles/settings").ui === "sk", "flush sends the waiting value");
  check(JSON.parse(win.localStorage.getItem("bubbles/settings")).sound === false, "the local copy is written at once");

  // A new page with an empty localStorage (another phone after a restore) reads Zapli's copy.
  win.localStorage.clear();
  const b = createStore("bubbles", NAMES);
  b.loadLocal();
  check(b.get("settings") === null, "nothing local after the clear");
  const changed = await b.loadKv(kv.host);
  check(changed && b.get("settings").ui === "sk", "Zapli's copy comes back");
  check(b.get("progress").levels["1-1"].stars === 3, "progress comes back");
  check(JSON.parse(win.localStorage.getItem("bubbles/progress")).levels["1-1"].best === 2400, "and is copied locally");

  // The newer copy wins: a newer local value is pushed to Zapli, a newer Zapli value replaces the local one.
  win.localStorage.setItem("bubbles/settings", JSON.stringify({ ui: "en", at: Date.now() + 100000 }));
  kv.data.set("bubbles/progress", { levels: {}, at: Date.now() + 200000 });
  const c = createStore("bubbles", NAMES);
  c.loadLocal();
  await c.loadKv(kv.host);
  await settle();
  check(c.get("settings").ui === "en" && kv.data.get("bubbles/settings").ui === "en", "a newer local value wins");
  check(Object.keys(c.get("progress").levels).length === 0, "a newer value in Zapli's store wins");

  // Damaged values read as nothing.
  win.localStorage.setItem("bubbles/saved", "{not json");
  const d = createStore("bubbles", NAMES);
  d.loadLocal();
  check(d.get("saved") === null, "a damaged value reads as nothing");
}
{
  // A store that fails: the local copy keeps the game going.
  win.localStorage.clear();
  const kv = fakeKv(true);
  const s = createStore("bubbles", NAMES);
  s.loadLocal();
  const changed = await s.loadKv(kv.host);
  s.set("settings", { marks: false }, true);
  await settle();
  check(!changed && s.get("settings").marks === false, "with a failing store the value lives locally");
}
{
  // A game in progress saved as the page saves it, then restored on a new page: it goes on the same.
  win.localStorage.clear();
  const kv = fakeKv(false);
  const opts = { mode: "level", def: levelById("4-5") };
  const a = play(G.createGame(opts), 9);
  const s1 = createStore("bubbles", NAMES);
  s1.loadLocal();
  await s1.loadKv(kv.host);
  s1.set("saved", { level: { id: "4-5", snap: G.snapshot(a) } }, true);
  await settle();
  win.localStorage.clear();
  const s2 = createStore("bubbles", NAMES);
  s2.loadLocal();
  await s2.loadKv(kv.host);
  const back = s2.get("saved");
  const b = back && back.level ? G.restoreGame(opts, back.level.snap) : null;
  check(Boolean(b), "the saved game restores from Zapli's store");
  if (b) {
    play(a, 15);
    play(b, 15);
    check(JSON.stringify(G.snapshot(a)) === JSON.stringify(G.snapshot(b)), "the restored game goes on the same");
  }
}

// ---- names: what a screen reader (and the device check) reads for each control
const { STRINGS } = await import("../package/js/ui/strings.mjs");
const hasKey = (k) => Boolean(k && STRINGS.en[k] && STRINGS.sk[k] && STRINGS.cs[k]);
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
const plain = (s) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
// The name must be on the control itself: a wrapping <label> does not reach the phone's accessibility tree.
const nameOf = (tag) => (hasKey(attr(tag, "data-t-aria")) ? attr(tag, "data-t-aria") : attr(tag, "aria-label") || "");
let named = 0;
for (const m of html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label\s*>/g)) {
  const input = (m[1].match(/<input\b[^>]*>/) || [])[0];
  if (!input) continue;
  named++;
  const what = attr(input, "id") || `${attr(input, "name")}=${attr(input, "value")}`;
  // The visible label: the first translated text in the <label>, or its plain text.
  const key = (m[1].match(/\sdata-t="([^"]+)"/) || [])[1];
  if (key) {
    check(attr(input, "data-t-aria") === key, `input ${what}: its name is not its visible label "${key}"`);
    check(hasKey(key), `input ${what}: "${key}" is missing in English, Slovak or Czech`);
  } else check(attr(input, "aria-label") === plain(m[1]), `input ${what}: its name is not "${plain(m[1])}"`);
}
for (const input of html.match(/<input\b[^>]*>/g) || []) {
  check(nameOf(input), `input ${attr(input, "id") || attr(input, "name")} has no accessible name`);
}
check(named === 17, `${named} labelled switches and choices, expected 17`);
for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/g)) {
  const [, open, inner] = m;
  const text = plain(inner) || /\sdata-t="/.test(m[0]) || /\sid="/.test(inner);
  if (text) continue;
  const id = attr(open, "id");
  const key = attr(open, "data-t-label");
  if (key) check(hasKey(key), `button ${id}: "${key}" is missing in English, Slovak or Czech`);
  else if (/<svg\b/.test(inner)) check(attr(open, "aria-label"), `icon-only button ${id} has no accessible name`);
  // An empty button is filled by the code that looks it up.
  else check(id && main.includes(`"${id}"`), `button ${id} has no text and no name`);
}
check(/<link rel="icon" href="data:,"/.test(html), "the page names no icon, so the browser asks for favicon.ico");
const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
const rule = (sel) => (css.match(new RegExp(`\\n${sel.replace(/[.*]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] || "";
const px = (block, prop) => Number((block.match(new RegExp(`\\n\\s*${prop}: (\\d+)px`)) || [])[1] || 0);
check(px(rule(".switch"), "width") >= 48 && px(rule(".switch"), "height") >= 48, "a switch is smaller than 48 px");
check(/inset: 0/.test(rule(".seg input")), "a choice's radio does not cover its chip");
check(px(rule(".seg span"), "min-height") >= 48 && px(rule(".seg span"), "min-width") >= 48, "a chip under 48 px");

// ---- the draw loop on a stand-in page
const tagOf = new Map();
for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/g)) {
  const id = attr(m[0], "id");
  if (id) tagOf.set(id, [m[1], attr(m[0], "class") || ""]);
}
const created = [];
const SIZES = { stage: [412, 760], "screen-play": [412, 915] };
class El {
  constructor(tag, id = "", cls = "") {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.children = [];
    this.attrs = new Map();
    this.dataset = {};
    this.style = { setProperty() {}, removeProperty() {} };
    this.classes = new Set(cls.split(/\s+/).filter(Boolean));
    this.classList = {
      add: (...c) => c.forEach((x) => this.classes.add(x)),
      remove: (...c) => c.forEach((x) => this.classes.delete(x)),
      contains: (c) => this.classes.has(c),
      toggle: (c, on) => {
        const v = on === undefined ? !this.classes.has(c) : Boolean(on);
        if (v) this.classes.add(c);
        else this.classes.delete(c);
        return v;
      },
    };
    this.listeners = new Map();
    this.text = "";
    this.hidden = false;
    this.checked = false;
    this.open = false;
    this.isConnected = true;
    this.width = 300;
    this.height = 150;
  }
  get className() {
    return [...this.classes].join(" ");
  }
  set className(v) {
    this.classes = new Set(String(v).split(/\s+/).filter(Boolean));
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
    return { left: 0, top: 0, x: 0, y: 0, right: width, bottom: height, width, height };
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
    this.dispatchEvent(Object.assign({ type, target: this, preventDefault() {}, stopPropagation() {} }, props));
  }
  click() {
    this.fire("click");
  }
  focus() {
    fakeDoc.activeElement = this;
  }
  closest() {
    return null;
  }
  querySelector() {
    return null;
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
const byId = new Map(Array.from(tagOf, ([id, [tag, cls]]) => [id, new El(tag, id, cls)]));
const rootEl = new El("html");
const fakeDoc = {
  documentElement: rootEl,
  hidden: false,
  title: "",
  activeElement: rootEl,
  getElementById: (id) => byId.get(id) || null,
  querySelector: (sel) =>
    sel === "dialog[open]" ? [...byId.values()].find((e) => e.tagName === "DIALOG" && e.open) || null : null,
  querySelectorAll: (sel) => (sel === "dialog" ? [...byId.values()].filter((e) => e.tagName === "DIALOG") : []),
  createElement: (tag) => {
    const e = new El(tag);
    created.push(e);
    return e;
  },
  createElementNS: (ns, tag) => new El(tag),
  createTextNode: (s) => Object.assign(new El("#text"), { text: String(s) }),
  addEventListener() {},
};
const winListeners = new Map();
const pending = new Map(); // the animation frames asked for and not given back
let frameNo = 0;
let clockMs = 1000;
const pageStore = new Map();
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
  },
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: (fn) => {
    pending.set(++frameNo, fn);
    return frameNo;
  },
  cancelAnimationFrame: (id) => pending.delete(id),
  window: {
    devicePixelRatio: 2,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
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
// The page's clock is the frames' clock, so a test second is a second of the page.
Object.defineProperty(globalThis, "performance", { value: { now: () => clockMs }, configurable: true });
/** Runs the frames the page asks for, 60 a second, until it asks for none or `limit` have run. */
const runFrames = (limit) => {
  let n = 0;
  while (pending.size && n < limit) {
    const [id, fn] = pending.entries().next().value;
    pending.delete(id);
    clockMs += 1000 / 60;
    fn(clockMs);
    n++;
  }
  return n;
};
const $p = (id) => byId.get(id);
await import("../package/js/main.mjs");
await settle();

check(pending.size === 1, "the start screen asks for a frame");
runFrames(120);
check(pending.size === 1, "the start screen's picture keeps moving");

$p("btn-levels").click();
let n = runFrames(20);
check(pending.size === 0 && n <= 2, `the level picker holds still, yet ${n} frames ran`);
const nameless = created.filter(
  (e) => e.tagName === "BUTTON" && !e.textContent.trim() && !e.getAttribute("aria-label"),
);
check(created.some((e) => e.tagName === "BUTTON") && !nameless.length, "a button the page builds has no name");

$p("level-grid").children[0].children[0].click();
check(location.hash === "#/play/level/1-1" && pending.size === 1, "a level opens and starts the loop");
check($p("hud-title").textContent === "Level 1‑1" && !$p("hud-sub").textContent, "only the level number during play");
check($p("play-hint").hidden, "the first hint stays out of the way of the level banner");
n = runFrames(3000);
check(n >= 140 && n < 400, `the start banner plays out, then the loop stops (${n} frames)`);
check(!$p("play-hint").hidden, "the first hint appears once the banner is gone");
check(pending.size === 0, "no frame is asked for while the field holds still");

// A touch high above the launcher aims there; lifting the finger shoots.
const k = Math.min((412 - 12) / 352, (760 - 12) / 600);
const at = (x, y) => ({
  pointerId: 1,
  pointerType: "touch",
  clientX: parseInt($p("field").style.left, 10) + x * k,
  clientY: parseInt($p("field").style.top, 10) + y * k,
});
const shotsBefore = $p("hud-shots").textContent;
clockMs += 30000; // half a minute of thinking, with no frames
$p("screen-play").fire("pointerdown", at(176, 120));
check(pending.size === 1, "a touch asks for a frame again");
check($p("play-hint").hidden, "aiming ends the first hint");
runFrames(10);
check(pending.size === 1, "the loop keeps going while the finger aims");
$p("screen-play").fire("pointerup", at(176, 120));
n = runFrames(3000);
check(pending.size === 0 && n > 10 && n < 600, `the shot flies, lands and the loop stops again (${n} frames)`);
check($p("hud-shots").textContent !== shotsBefore, "the shot was fired");

$p("btn-pause").click();
check($p("dlg-pause").open, "the pause card opens");
check($p("pause-sub").textContent === "Curtain · Level 1‑1 · Dawn", "the pause card keeps the level and world names");
n = runFrames(50);
check(pending.size === 0 && n <= 3, `paused, the loop stops (${n} frames)`);
const played = JSON.parse(pageStore.get("bubbles/stats") || "{}").seconds || 0;
check(played >= 30 && played < 60, `the still half minute counts as time played (${played} s)`);
$p("pause-resume").click();
n = runFrames(50);
check(!$p("dlg-pause").open && pending.size === 0 && n <= 3, `resumed and still, the loop stops (${n} frames)`);

for (const fn of winListeners.get("keydown") || []) fn({ type: "keydown", key: "ArrowLeft", preventDefault() {} });
check(pending.size === 1, "an arrow key asks for a frame again");
for (const fn of winListeners.get("keyup") || []) fn({ type: "keyup", key: "ArrowLeft" });
n = runFrames(3000);
check(pending.size === 0 && n >= 140 && n < 400, `the aim line shows a moment after the key, then stops (${n} frames)`);

// Ambient motion: a touch anywhere starts it on the screen on show, for its window only.
const winFire = (type) => {
  for (const fn of winListeners.get(type) || []) fn({ type, target: rootEl, preventDefault() {} });
};
const { AMBIENT_MS } = await import("../package/js/ui/motion.mjs");
const windowFrames = (AMBIENT_MS / 1000) * 60;
winFire("pointerdown");
n = runFrames(3000);
check(
  pending.size === 0 && n >= windowFrames - 10 && n <= windowFrames + 10,
  `after a touch the field's backdrop moves for its window, then stops (${n} frames)`,
);
$p("btn-pause").click();
winFire("pointerdown");
n = runFrames(3000);
check(pending.size === 0 && n <= 3, `paused, a touch starts no motion (${n} frames)`);
// Leaving for the start screen: its picture plays for the window, finishes the shot it is playing, and stops.
$p("pause-leave").click();
location.hash = "#/";
for (const fn of winListeners.get("popstate") || []) fn({ type: "popstate" });
check($p("screen-home").hidden === false, "the start screen shows after leaving");
n = runFrames(3000);
check(
  pending.size === 0 && n >= windowFrames - 10 && n <= windowFrames + 4 * 60,
  `the start screen's picture moves for its window and its last shot, then stops (${n} frames)`,
);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`page: ok (${checks} checks, ${lookups} ids and classes looked up, ${named} switches and choices named)`);
process.exit(0);
