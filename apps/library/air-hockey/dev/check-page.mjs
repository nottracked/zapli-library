// Checks the page and saving without a browser (Node 22):
//  - every id the code looks up ($("…"), getElementById) and every class it queries exists in index.html, no id is
//    there twice, and every table has its picture on the start screen;
//  - the version in js/main.mjs is the manifest's, the version line in Settings shows it, the manifest declares no
//    network and carries the licence, and the code reaches for no network;
//  - saving: values go to Zapli's store (zapli.data.kv) and to localStorage, come back from either, the newer copy
//    wins, damaged values read as nothing, a store that fails leaves the local copy working, and a match saved
//    through the store comes back and goes on exactly as before;
//  - names: every switch, choice and icon-only button has a name in English, Slovak and Czech, on the control itself, and
//    no name comes from text inside aria-hidden (Android's tree then has no name for the control); switches and
//    choices cover their whole row or chip; buttons and chips are at least 48 px; a heading in Settings has the
//    fieldset's space above it; the page names an icon;
//  - the draw loop, with the real page script on a stand-in for the browser's page: the start screen's table moves
//    for its few seconds after a touch and then the page draws nothing; a match draws while the puck drops in, then
//    holds still until a touch; a goal (in practice, at the open goal) plays its moment and replay and then the puck
//    is served and the loop stops again; a tap during a goal ends it at once; a finger that stays on the serve spot
//    scores its push and no more, and the table holds still; the pause card stops the loop; Back pauses, Back again
//    plays on; Leave ends a practice into the statistics and shows the start screen.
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
  for (const m of src.matchAll(/querySelector(?:All)?\(\s*"\.([a-z-]+)/g)) {
    lookups++;
    check(classes.has(m[1]), `${path.slice(pkg.length + 1)} queries class "${m[1]}", which index.html does not have`);
  }
}
check(lookups > 80, `only ${lookups} lookups found: the pattern no longer matches the code`);
const { TABLES } = await import("../package/js/game/table.mjs");
for (const t of TABLES) check(idSet.has(`pic-${t.key}`), `the start screen has no picture of the ${t.key} table`);

// ---- version and manifest
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
const version = (main.match(/export const VERSION = "([^"]+)"/) || [])[1];
check(version === manifest.app.version, `main.mjs says ${version}, the manifest ${manifest.app.version}`);
check(manifest.app.license === "GPL-3.0-or-later", "the licence");
check(manifest.app.id === "library/air-hockey" && manifest.app.name === "Air Hockey", "the id and name");
check(!manifest.permissions["net.http"], "the app declares a network host");
check(
  !/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/.test(code.map(([, s]) => s).join("\n")),
  "the code reaches for the network",
);

// ---- saving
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
function fakeKv(fail) {
  const data = new Map();
  const api = {
    get: async (k) => {
      if (fail) throw new Error("store unavailable");
      return data.has(k) ? JSON.parse(JSON.stringify(data.get(k))) : null;
    },
    set: async (k, v) => {
      if (fail) throw new Error("store unavailable");
      data.set(k, JSON.parse(JSON.stringify(v)));
    },
  };
  return { data, host: { ready: Promise.resolve(), data: { kv: api } } };
}
const settle = () => new Promise((r) => setImmediate(r));
globalThis.window = fakeWindow();
const { createStore } = await import("../package/js/core/store.mjs");
const M = await import("../package/js/game/match.mjs");
const NAMES = ["settings", "stats", "saved"];
{
  const kv = fakeKv(false);
  const a = createStore("air-hockey", NAMES);
  a.loadLocal();
  await a.loadKv(kv.host);
  a.set("settings", { sound: false, ui: "sk" });
  a.set("stats", { matches: 4 }, true);
  await settle();
  check(kv.data.has("air-hockey/stats"), "a value saved at once reaches Zapli's store");
  check(!kv.data.has("air-hockey/settings"), "a value saved later waits a moment");
  a.flush();
  await settle();
  check(kv.data.get("air-hockey/settings").ui === "sk", "flush sends the waiting value");
  window.localStorage.clear();
  const b = createStore("air-hockey", NAMES);
  b.loadLocal();
  check(b.get("settings") === null, "nothing local after the clear");
  const changed = await b.loadKv(kv.host);
  check(changed && b.get("settings").ui === "sk" && b.get("stats").matches === 4, "Zapli's copy comes back");
  window.localStorage.setItem("air-hockey/settings", JSON.stringify({ ui: "en", at: Date.now() + 100000 }));
  kv.data.set("air-hockey/stats", { matches: 9, at: Date.now() + 200000 });
  const c = createStore("air-hockey", NAMES);
  c.loadLocal();
  await c.loadKv(kv.host);
  await settle();
  check(c.get("settings").ui === "en" && kv.data.get("air-hockey/settings").ui === "en", "a newer local value wins");
  check(c.get("stats").matches === 9, "a newer value in Zapli's store wins");
  window.localStorage.setItem("air-hockey/saved", "{not json");
  const d = createStore("air-hockey", NAMES);
  d.loadLocal();
  check(d.get("saved") === null, "a damaged value reads as nothing");
}
{
  window.localStorage.clear();
  const kv = fakeKv(true);
  const s = createStore("air-hockey", NAMES);
  s.loadLocal();
  const changed = await s.loadKv(kv.host);
  s.set("settings", { replays: false }, true);
  await settle();
  check(!changed && s.get("settings").replays === false, "with a failing store the value lives locally");
}
{
  // A match in progress saved as the page saves it, then restored on a new page: it goes on the same.
  window.localStorage.clear();
  const kv = fakeKv(false);
  const opts = { mode: "timed", seconds: 120, opponent: "computer", level: 3, table: "bumpers", seed: 77 };
  const a = M.createMatch(opts);
  const input = (i) => ({ near: { x: 180 + Math.sin(i / 20) * 120, y: 520 + Math.cos(i / 31) * 80 } });
  for (let i = 0; i < 2000; i++) {
    M.stepMatch(a, input(i));
    if (a.phase === "goal") M.faceoff(a);
  }
  const s1 = createStore("air-hockey", NAMES);
  s1.loadLocal();
  await s1.loadKv(kv.host);
  s1.set("saved", { match: M.snapshot(a) }, true);
  await settle();
  window.localStorage.clear();
  const s2 = createStore("air-hockey", NAMES);
  s2.loadLocal();
  await s2.loadKv(kv.host);
  const back = s2.get("saved");
  const b = back && back.match ? M.restoreMatch(back.match) : null;
  check(Boolean(b), "the saved match restores from Zapli's store");
  if (b) {
    for (let i = 2000; i < 5000; i++) {
      for (const m of [a, b]) {
        M.stepMatch(m, input(i));
        if (m.phase === "goal") M.faceoff(m);
      }
    }
    check(JSON.stringify(M.snapshot(a)) === JSON.stringify(M.snapshot(b)), "the restored match goes on the same");
  }
}

// ---- names and targets
const { STRINGS } = await import("../package/js/ui/strings.mjs");
const hasKey = (k) => Boolean(k && STRINGS.en[k] && STRINGS.sk[k] && STRINGS.cs[k]);
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
const keyOfId = new Map(
  Array.from(html.matchAll(/<[a-z0-9]+\b[^>]*\sid="([^"]+)"[^>]*>/g), (m) => [m[1], attr(m[0], "data-t")]),
);
let named = 0;
for (const input of html.match(/<input\b[^>]*>/g) || []) {
  named++;
  const what = attr(input, "id") || `${attr(input, "name")}=${attr(input, "value")}`;
  const aria = attr(input, "data-t-aria");
  const by = attr(input, "aria-labelledby");
  const label = attr(input, "aria-label");
  if (aria) check(hasKey(aria) && label, `input ${what}: its name "${aria}" is missing in English, Slovak or Czech`);
  else if (by)
    check(hasKey(keyOfId.get(by)), `input ${what}: the text it is named by (#${by}) is missing in a language`);
  else check(Boolean(label) && attr(input, "lang"), `input ${what} has no accessible name`);
  const desc = attr(input, "aria-describedby");
  if (desc) check(idSet.has(desc), `input ${what} is described by a missing #${desc}`);
}
check(named === 31, `${named} switches and choices named, expected 31`);
// Text inside aria-hidden="true" (the element or a parent) never names a control: Android's tree then shows the
// control with no name at all, so a screen reader says only "radio button" or "switch".
const hiddenIds = new Set();
{
  const body = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/g, "");
  const VOID = new Set(["input", "img", "br", "hr", "meta", "link", "source", "use", "path", "circle", "rect", "stop"]);
  const stack = [];
  for (const m of body.matchAll(/<(\/?)([a-z][a-z0-9-]*)\b([^>]*?)(\/?)>/g)) {
    const [whole, close, tag, rest, self] = m;
    if (close) {
      const at = stack.map((s) => s.tag).lastIndexOf(tag);
      if (at >= 0) stack.length = at;
      continue;
    }
    const hidden = /\saria-hidden="true"/.test(rest) || Boolean(stack.length && stack[stack.length - 1].hidden);
    const id = attr(whole, "id");
    if (id && hidden) hiddenIds.add(id);
    if (!self && !VOID.has(tag)) stack.push({ tag, hidden });
  }
}
for (const m of html.matchAll(/<[a-z][a-z0-9-]*\b[^>]*\saria-labelledby="([^"]+)"[^>]*>/g)) {
  const what = attr(m[0], "id") || `${attr(m[0], "name")}=${attr(m[0], "value")}`;
  for (const id of m[1].split(/\s+/))
    check(!hiddenIds.has(id), `${what} takes its name from #${id}, which is inside aria-hidden: it has no name`);
}
for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/g)) {
  const [, open, inner] = m;
  const plain = inner.replace(/<[^>]*>/g, "").trim();
  if (plain || /\sdata-t="/.test(m[0]) || /\sid="/.test(inner)) continue;
  const id = attr(open, "id");
  const key = attr(open, "data-t-label");
  if (key) check(hasKey(key), `button ${id}: "${key}" is missing in English, Slovak or Czech`);
  else if (/<svg\b/.test(inner)) problems.push(`icon-only button ${id} has no name`);
  else check(id && main.includes(`"${id}"`), `button ${id} has no text and no name`);
}
check(/<link rel="icon" href="data:,"/.test(html), "the page names no icon, so the browser asks for favicon.ico");
const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
const rule = (sel) => (css.match(new RegExp(`\\n${sel.replace(/[.*()]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] || "";
const px = (block, prop) => Number((block.match(new RegExp(`\\n\\s*${prop}: (\\d+)px`)) || [])[1] || 0);
check(/inset: 0 0 -1px/.test(rule(".switch")), "a switch does not cover its row");
check(/inset: 0/.test(rule(".seg input")), "a choice's radio does not cover its chip");
check(
  /inset: 0/.test(css.match(/\.who-tile input,\n\.table-card input \{([^}]*)\}/)?.[1] || ""),
  "a tile's radio does not cover its tile",
);
check(px(rule(".seg span"), "min-height") >= 48 && px(rule(".seg span"), "min-width") >= 48, "a chip under 48 px");
check(
  px(rule(".icon-btn"), "min-height") >= 48 && px(rule(".icon-btn"), "min-width") >= 48,
  "an icon button under 48 px",
);
check(px(rule(".btn"), "min-height") >= 48, "a button under 48 px");
check(px(rule(".opt"), "min-height") >= 48, "a switch row under 48 px");
// A legend left in a fieldset's border sits on the line above it; floated, it starts below the fieldset's padding,
// as the start screen's headings do.
check(
  /float: left/.test(rule("legend")) &&
    /\nlegend \+ \* \{\s*clear: both;/.test(css) &&
    px(rule("fieldset"), "padding") >= 12,
  "a heading in Settings sits on the line above it (its legend is not floated below the fieldset's padding)",
);
check(/touch-action: none/.test(rule(".stage")), "the table lets the browser scroll or zoom under a finger");

// ---- the draw loop on a stand-in page
const tags = [];
for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/g)) tags.push([m[1], m[0]]);
const SIZES = { stage: [412, 915], "screen-play": [412, 915], table: [412, 915], hero: [380, 214] };
for (const t of TABLES) SIZES[`pic-${t.key}`] = [180, 101];
const all = [];
class El {
  constructor(tag, src = "") {
    this.tagName = tag.toUpperCase();
    this.id = attr(src, "id") || "";
    this.children = [];
    this.attrs = new Map();
    this.dataset = {};
    for (const m of src.matchAll(/\sdata-([a-z-]+)="([^"]*)"/g))
      this.dataset[m[1].replace(/-([a-z])/g, (x, c) => c.toUpperCase())] = m[2];
    this.name = attr(src, "name") || "";
    this.value = attr(src, "value") || "";
    this.type = attr(src, "type") || "";
    this.style = { setProperty() {}, removeProperty() {} };
    this.classes = new Set((attr(src, "class") || "").split(/\s+/).filter(Boolean));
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
    this.hidden = / hidden[ >]/.test(src);
    this.checked = false;
    this.disabled = false;
    this.open = false;
    this.isConnected = true;
    this.width = 300;
    this.height = 150;
    this.offsetWidth = 0;
    this.offsetHeight = 0;
    all.push(this);
  }
  get textContent() {
    return this.text + this.children.map((c) => c.textContent).join("");
  }
  set textContent(v) {
    this.text = String(v);
    this.children = [];
  }
  get className() {
    return [...this.classes].join(" ");
  }
  set className(v) {
    this.classes = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get clientWidth() {
    return (SIZES[this.id] || [0, 0])[0];
  }
  get clientHeight() {
    return (SIZES[this.id] || [0, 0])[1];
  }
  getBoundingClientRect() {
    const [width, height] = this.id === "tz-probe" ? [60, 100] : SIZES[this.id] || [0, 0];
    return { left: 0, top: 0, x: 0, y: 0, right: width, bottom: height, width, height };
  }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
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
      Object.assign({ type, target: this, cancelable: true, preventDefault() {}, stopPropagation() {} }, props),
    );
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
const parsed = tags.map(([tag, src]) => new El(tag, src));
const byId = new Map(parsed.filter((e) => e.id).map((e) => [e.id, e]));
const rootEl = new El("html");
const created = [];
const docListeners = new Map();
function select(sel) {
  const pool = parsed.concat(created);
  let m;
  if (sel === "dialog") return pool.filter((e) => e.tagName === "DIALOG");
  if (sel === "dialog[open]") return pool.filter((e) => e.tagName === "DIALOG" && e.open);
  if ((m = /^\[data-([a-z-]+)\]$/.exec(sel))) {
    const k = m[1].replace(/-([a-z])/g, (x, c) => c.toUpperCase());
    return parsed.filter((e) => k in e.dataset);
  }
  if ((m = /^input\[name="([^"]+)"\]$/.exec(sel))) return pool.filter((e) => e.tagName === "INPUT" && e.name === m[1]);
  return [];
}
const fakeDoc = {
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
const winListeners = new Map();
const pending = new Map();
let frameNo = 0;
let clockMs = 1000;
const pageStore = new Map([
  ["air-hockey/settings", JSON.stringify({ mode: "practice", ui: "en", seenHelp: true, at: 1 })],
]);
const loc = { hash: "", search: "" };
const hist = {
  state: null,
  pushState(state, title, url) {
    this.state = state;
    if (url) loc.hash = url;
  },
  replaceState(state, title, url) {
    this.state = state;
    if (url) loc.hash = url;
  },
  back() {},
  forward() {},
};
Object.assign(globalThis, {
  document: fakeDoc,
  location: loc,
  history: hist,
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: (fn) => {
    pending.set(++frameNo, fn);
    return frameNo;
  },
  cancelAnimationFrame: (id) => pending.delete(id),
  window: {
    devicePixelRatio: 2,
    history: hist,
    location: loc,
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
Object.defineProperty(globalThis, "performance", { value: { now: () => clockMs }, configurable: true });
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
const winFire = (type) => {
  for (const fn of winListeners.get(type) || []) fn({ type, target: rootEl, preventDefault() {} });
};
const $p = (id) => byId.get(id);
const { AMBIENT_MS, GOAL_BEAT, REPLAY_TIME, REPLAY_HOLD } = await import("../package/js/ui/motion.mjs");
await import("../package/js/main.mjs");
await settle();
await settle();

check($p("screen-home").hidden === false && $p("screen-play").hidden === true, "the start screen shows first");
check(
  $p("version-line").textContent === `Air Hockey ${manifest.app.version}`,
  `the version line says "${$p("version-line").textContent}"`,
);
check($p("btn-stats").getAttribute("aria-label") === "Statistics", "icon buttons get their names");
check(
  created.filter((e) => e.tagName === "INPUT").every((e) => e.getAttribute("aria-label")),
  "a choice the page builds has no name",
);
let n = runFrames(60 * 20);
check(pending.size === 0 && n < 60 * 8, `the start screen holds still after its few seconds (${n} frames)`);
winFire("pointerdown");
n = runFrames(60 * 20);
const window_ = (AMBIENT_MS / 1000) * 60;
check(
  pending.size === 0 && n >= window_ - 10 && n <= window_ + 10,
  `a touch moves the start screen's table for its window only (${n} frames)`,
);

// Play: the practice the settings ask for.
$p("btn-play").click();
await settle();
check(loc.hash === "#/play" && $p("screen-play").hidden === false, "Play opens the match");
n = runFrames(60 * 10);
check(pending.size === 0 && n <= 60, `the served puck drops in and the table holds still (${n} frames)`);

// A shot at the open goal: a touch under the puck that drives up through it.
const stage = $p("stage");
const box = { s: Math.min((412 - 8) / 392, (915 - 128) / 672) };
const ox = 4 + (412 - 8 - 392 * box.s) / 2 + 16 * box.s;
const oy = 64 + (915 - 128 - 672 * box.s) / 2 + 16 * box.s;
const at = (x, y, id = 1) => ({
  pointerId: id,
  pointerType: "touch",
  clientX: ox + x * box.s,
  clientY: oy + y * box.s,
});
stage.fire("pointerdown", at(180, 610));
check(pending.size === 1, "a touch asks for a frame");
for (let i = 1; i <= 14; i++) {
  stage.fire("pointermove", at(180, 610 - i * 20));
  runFrames(1);
}
stage.fire("pointerup", at(180, 330));
n = runFrames(60 * 12);
const stats = JSON.parse(pageStore.get("air-hockey/stats") || "null");
const seqFrames = ((GOAL_BEAT + REPLAY_TIME + REPLAY_HOLD) * 60) | 0;
check(
  pending.size === 0 && n > seqFrames && n < seqFrames + 60 * 3,
  `the goal, its replay and the serve play out and the loop stops (${n} frames)`,
);
check($p("score-near").textContent === "1", `the goal counts (${$p("score-near").textContent})`);
check(stats === null || !stats.practice, "a practice is not counted before it ends");

// A second goal, skipped by a tap. The mallet goes round the served puck first, then strikes up through it.
stage.fire("pointerup", at(180, 330));
stage.fire("pointerdown", at(180, 350));
for (const [x, y] of [
  [240, 420],
  [300, 500],
  [300, 560],
  [300, 610],
  [240, 610],
  [180, 610],
  [180, 610],
]) {
  stage.fire("pointermove", at(x, y));
  runFrames(2);
}
for (let i = 1; i <= 14; i++) {
  stage.fire("pointermove", at(180, 610 - i * 20));
  runFrames(1);
}
stage.fire("pointerup", at(180, 330));
let k = 0;
while (pending.size && k < 120 && $p("replay-tag").hidden && $p("score-near").textContent !== "2") k += runFrames(1);
runFrames(6);
stage.fire("pointerdown", at(100, 500, 5));
stage.fire("pointerup", at(100, 500, 5));
n = runFrames(60 * 10);
check(
  $p("replay-tag").hidden && n <= 60 && pending.size === 0,
  `a tap ends the goal at once and the puck is served (${n} frames)`,
);

// A finger that goes round the served puck, drives up to the serve spot and stays there: its push scores, then the
// next serve waits beside the mallet (it used to land on the mallet, which sent the puck into the goal again at
// every serve, without end).
stage.fire("pointerdown", at(180, 350, 9));
for (const [x, y] of [
  [240, 420],
  [300, 500],
  [300, 560],
  [300, 610],
  [240, 610],
  [180, 610],
  [180, 610],
]) {
  stage.fire("pointermove", at(x, y, 9));
  runFrames(2);
}
for (let i = 1; i <= 8; i++) {
  stage.fire("pointermove", at(180, 610 - i * 20, 9));
  runFrames(1);
}
n = runFrames(60 * 15);
check(
  $p("score-near").textContent === "3" && pending.size === 0,
  `a finger held on the serve spot scores its push and no more (score ${$p("score-near").textContent}), and the table holds still (${n} frames)`,
);
stage.fire("pointerup", at(180, 450, 9));

// A few seconds of play with a finger down near the goal: the loop keeps drawing while the finger is there.
stage.fire("pointerdown", at(60, 600, 7));
n = runFrames(60 * 6);
check(pending.size === 1 && n === 60 * 6, "the loop keeps drawing while a finger is on the table");
stage.fire("pointerup", at(60, 600, 7));

// Pause, resume; Back pauses and Back again plays on.
$p("btn-pause").click();
check($p("dlg-pause").open, "the pause card opens");
n = runFrames(60);
check(pending.size === 0 && n <= 3, `paused, the loop stops (${n} frames)`);
$p("pause-resume").click();
runFrames(60);
check(!$p("dlg-pause").open, "Resume closes the card");
loc.hash = "#/";
winFire("popstate");
winFire("hashchange");
check($p("dlg-pause").open && $p("screen-play").hidden === false, "Back pauses the match and keeps it on screen");
$p("dlg-pause").close();
loc.hash = "#/play";
winFire("popstate");
check(!$p("dlg-pause").open, "Back on the pause card plays on");
n = runFrames(60 * 5);
check(pending.size === 0, `the table holds still again (${n} frames)`);

// A hidden page pauses.
fakeDoc.hidden = true;
for (const fn of docListeners.get("visibilitychange") || []) fn({ type: "visibilitychange" });
check($p("dlg-pause").open, "a hidden page pauses the match");
fakeDoc.hidden = false;
for (const fn of docListeners.get("visibilitychange") || []) fn({ type: "visibilitychange" });

// Leave: the practice ends into the statistics and the start screen shows it.
$p("pause-leave").click();
loc.hash = "#/";
winFire("popstate");
await settle();
check($p("screen-home").hidden === false, "Leave shows the start screen");
const after = JSON.parse(pageStore.get("air-hockey/stats") || "{}");
check(
  after.practice === 1 && after.practiceGoals === 3,
  `the practice is counted (${after.practice} sessions, ${after.practiceGoals} goals)`,
);
check(
  /3/.test($p("home-notice").textContent),
  `the start screen says the practice's figures ("${$p("home-notice").textContent}")`,
);
runFrames(60 * 10);
check(pending.size === 0, "the start screen holds still in the end");

// Use a shortcut, leave a real match, then decline to replace it with practice.
check($p("btn-resume").hidden && !$p("btn-play").hidden, "practice leaves no saved match");
$p("quick-duo").click();
await settle();
runFrames(120);
$p("btn-pause").click();
await settle();
$p("pause-leave").click();
loc.hash = "#/";
winFire("popstate");
await settle();
check(!$p("btn-resume").hidden && $p("btn-play").hidden, "Continue replaces Play");
check($p("resume-sub").textContent.includes("Two players"), "Continue describes the saved match");
check($p("play-sub").textContent.includes("Practice"), "the shortcut kept the player's preferred setup");
$p("quick-practice").click();
await settle();
check($p("dlg-confirm").open, "starting practice would replace the match");
$p("confirm-no").click();
await settle();
check(!$p("screen-home").hidden && !$p("btn-resume").hidden, "cancelling keeps Continue available");
$p("btn-resume").click();
await settle();
check(!$p("screen-play").hidden && $p("dlg-pause").open, "the match resumes paused");

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`page: ${problems.length} problems in ${checks} checks`);
  process.exit(1);
}
console.log(`page: ok (${checks} checks, ${lookups} ids and classes looked up, ${named} switches and choices named)`);
process.exit(0);
