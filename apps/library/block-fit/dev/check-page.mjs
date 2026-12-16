// Checks the page and saving without a browser (Node 22):
//  - every id the code looks up ($("…"), getElementById) and every class it queries exists in index.html, and no id
//    is there twice;
//  - every checkbox and radio covers its whole settings row or choice chip (at least 48 px high), so a tap and a
//    screen reader find the control itself, and carries its own name;
//  - the version in js/main.mjs is the manifest's, the manifest declares no network and carries the licence, and the
//    code reaches for no network;
//  - saving: values go to Zapli's store (zapli.data.kv) and to localStorage, come back from either, the newer copy
//    wins, damaged or missing values read as nothing, and a store that fails leaves the local copy working;
//  - a game in progress (with its undo), saved through the store as the page saves it, restores on a new page and goes
//    on exactly as before, undo included.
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
  // Ids made from a name: $(`screen-${s}`), $(`tray-${i}`), $(`size-${n}`).
  for (const [prefix, names] of [
    ["screen", ["home", "play"]],
    ["tray", ["0", "1", "2"]],
    ["size", ["10", "8"]],
    ["size-radio", ["10", "8"]],
    ["note", ["10", "8"]],
  ]) {
    if (src.includes(`$(\`${prefix}-\${`))
      for (const s of names) check(idSet.has(`${prefix}-${s}`), `no id "${prefix}-${s}"`);
  }
  for (const m of src.matchAll(/querySelector(?:All)?\(\s*"\.([a-z-]+)/g)) {
    lookups++;
    check(classes.has(m[1]), `${path.slice(pkg.length + 1)} queries class "${m[1]}", which index.html does not have`);
  }
}
check(lookups > 80, `only ${lookups} lookups found: the pattern no longer matches the code`);

// ---- checkboxes and radios: each covers its row or chip and is named on itself
{
  const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
  const rule = (selector) => {
    const at = css.indexOf(`\n${selector} {`);
    return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
  };
  const covers = (body) => /inset:\s*0;/.test(body) && /width:\s*100%;/.test(body) && /height:\s*100%;/.test(body);
  const tall = (body) => Number((body.match(/min-height:\s*(\d+)px/) || [])[1] || 0) >= 48;
  check(covers(rule('.opt > input[type="checkbox"]')), "a settings checkbox covers its whole row");
  check(covers(rule(".seg input")), "a choice's radio covers its whole chip");
  check(covers(rule(".size-pick input")), "a board size's radio covers its whole chip");
  check(
    /position:\s*relative/.test(rule(".opt")) && /position:\s*relative/.test(rule(".seg label")),
    "rows and chips hold their input",
  );
  check(/display:\s*inline-flex/.test(rule(".seg label")), "a choice's label is as large as its chip");
  for (const selector of [".opt", ".opt.compact", ".seg span", ".size-opt"])
    check(tall(rule(selector)), `${selector} is at least 48 px high`);
  let inputs = 0;
  for (const m of html.matchAll(/<input\b([^>]*)>/g)) {
    const type = (m[1].match(/type="([^"]+)"/) || [])[1];
    const before = html.slice(0, m.index);
    const label = before.slice(before.lastIndexOf("<label"));
    const box = before.slice(
      Math.max(before.lastIndexOf('<div class="seg">'), before.lastIndexOf('<fieldset class="size-pick">')),
    );
    const id = (m[1].match(/\sid="([^"]+)"/) || [])[1] || m[1].slice(0, 40);
    inputs++;
    if (type === "checkbox") {
      check(/^<label class="opt\b/.test(label), `the checkbox ${id} is not in a settings row`);
      check(
        /^\s*<span class="switch" aria-hidden="true"><\/span/.test(html.slice(m.index + m[0].length)),
        `the checkbox ${id} has no switch after it`,
      );
    } else if (type === "radio") {
      check(!/<\/(div|fieldset)>/.test(box) && box.length > 0, `the radio ${id} is not in a choice row`);
    }
    check(/data-t-aria="|aria-label="|id="size-radio-/.test(m[1]), `the input ${id} carries no name of its own`);
  }
  check(inputs >= 15, `only ${inputs} inputs found: the pattern no longer matches the page`);
  check(
    /\$\(`size-radio-\$\{size\}`\)\.setAttribute\("aria-label"/.test(readFileSync(join(pkg, "js", "main.mjs"), "utf8")),
    "the board size radios get their names",
  );
}

// ---- version and manifest
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
const version = (main.match(/export const VERSION = "([^"]+)"/) || [])[1];
check(version === manifest.app.version, `main.mjs says ${version}, the manifest ${manifest.app.version}`);
check(manifest.app.license === "GPL-3.0-or-later", "the licence");
check(manifest.app.id === "library/block-fit" && manifest.app.name === "Block Fit", "the id and name");
check(!manifest.permissions["net.http"], "the app declares a network host");
check(
  !/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(code.map(([, s]) => s).join("\n")),
  "the code reaches for the network",
);
for (const hash of Object.values(manifest.web.routes)) {
  check(/^#\/(play\/(classic|relaxed|daily))?$/.test(hash), `route ${hash} is not one the page knows`);
}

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
const P = await import("../package/js/ui/progress.mjs");
const { makeRng } = await import("../package/js/core/rng.mjs");
const { randomMove } = await import("./bot.mjs");

// Starting without a preference always disables rotation. The current setting also wins over a saved game.
check(!P.normSettings(null).turning && !P.normSettings({ turning: "true" }).turning, "turning defaults to off");
const openPlay = main.slice(main.indexOf("function openPlay("), main.indexOf("function saveSession("));
check(
  openPlay.includes("G.restoreGame(entry.game, settings.turning)") &&
    !openPlay.includes("G.restoreGame(entry.game)"),
  "Play and Continue must pass the current switch when restoring a board",
);
{
  const settings = P.normSettings({ turning: false });
  const a = G.newGame({ mode: "classic", n: 10, turning: true, seed: 123456 });
  a.score = 123;
  const off = G.restoreGame(G.snapshot(a), settings.turning);
  check(!off.turning, "the saved rule cannot override the switch");
  const best = P.normBest(null);
  P.countGame(P.normStats(null), best, G.restoreGame(G.snapshot(off)), true);
  check(best["10"] === 0 && best["10t"] === 123, "a game with turning never takes a regular best score");
  const regular = G.newGame({ mode: "classic", n: 10, turning: false, seed: 35 });
  regular.score = 456;
  P.countGame(P.normStats(null), best, G.restoreGame(G.snapshot(regular), false), true);
  check(best["10"] === 456 && best["10t"] === 123, "regular and turning records remain independent");
}

const NAMES = ["settings", "best", "stats", "daily", "saved"];

{
  const kv = fakeKv(false);
  const a = createStore("block-fit", NAMES);
  a.loadLocal();
  await a.loadKv(kv.host);
  a.set("settings", { sound: false, ui: "sk" });
  a.set("best", { 10: 4210 }, true);
  await settle();
  check(kv.data.has("block-fit/best"), "a value saved at once reaches Zapli's store");
  check(!kv.data.has("block-fit/settings"), "a value saved later waits a moment");
  a.flush();
  await settle();
  check(kv.data.get("block-fit/settings").ui === "sk", "flush sends the waiting value");
  check(
    JSON.parse(win.localStorage.getItem("block-fit/settings")).sound === false,
    "the local copy is written at once",
  );

  // A new page with an empty localStorage (another phone after a restore) reads Zapli's copy.
  win.localStorage.clear();
  const b = createStore("block-fit", NAMES);
  b.loadLocal();
  check(b.get("settings") === null, "nothing local after the clear");
  const changed = await b.loadKv(kv.host);
  check(changed && b.get("settings").ui === "sk", "Zapli's copy comes back");
  check(P.normBest(b.get("best"))["10"] === 4210, "best scores come back");

  // The newer copy wins.
  win.localStorage.setItem("block-fit/settings", JSON.stringify({ ui: "en", at: Date.now() + 100000 }));
  kv.data.set("block-fit/best", { 10: 5000, at: Date.now() + 200000 });
  const c = createStore("block-fit", NAMES);
  c.loadLocal();
  await c.loadKv(kv.host);
  await settle();
  check(c.get("settings").ui === "en" && kv.data.get("block-fit/settings").ui === "en", "a newer local value wins");
  check(c.get("best")["10"] === 5000, "a newer value in Zapli's store wins");

  // Damaged values read as nothing, and the normalisers give sound defaults.
  win.localStorage.setItem("block-fit/saved", "{not json");
  const d = createStore("block-fit", NAMES);
  d.loadLocal();
  check(d.get("saved") === null, "a damaged value reads as nothing");
  const s = P.normSettings({ size: 9, theme: "neon", sound: "yes" });
  check(s.size === 10 && s.theme === "device" && s.sound === true, "damaged settings read as the defaults");
  const st = P.normStats({
    games: -3,
    recent: [
      { score: 5, n: 7 },
      { score: 120, n: 8, seed: 4 },
    ],
  });
  check(st.games === 0 && st.recent.length === 1 && st.recent[0].score === 120, "damaged statistics are cleaned");
}
{
  // A store that fails: the local copy keeps the game going.
  win.localStorage.clear();
  const kv = fakeKv(true);
  const s = createStore("block-fit", NAMES);
  s.loadLocal();
  const changed = await s.loadKv(kv.host);
  s.set("settings", { patterns: true }, true);
  await settle();
  check(!changed && s.get("settings").patterns === true, "with a failing store the value lives locally");
}
{
  // A game in progress saved as the page saves it, then restored on a new page: it goes on the same, undo included.
  win.localStorage.clear();
  const kv = fakeKv(false);
  const rnd = makeRng(99);
  const a = G.newGame({ mode: "classic", n: 10, turning: true, seed: 123456 });
  for (let i = 0; i < 25 && !a.over; i++) {
    const m = randomMove(a, rnd, false);
    if (m) G.place(a, m.slot, m.r, m.c);
  }
  const s1 = createStore("block-fit", NAMES);
  s1.loadLocal();
  await s1.loadKv(kv.host);
  s1.set("saved", { classic10: { game: G.snapshot(a), counted: false } }, true);
  await settle();
  win.localStorage.clear();
  const s2 = createStore("block-fit", NAMES);
  s2.loadLocal();
  await s2.loadKv(kv.host);
  const back = s2.get("saved");
  const b = back && back.classic10 ? G.restoreGame(back.classic10.game) : null;
  check(Boolean(b), "the saved game restores from Zapli's store");
  if (b) {
    check(JSON.stringify(G.snapshot(a)) === JSON.stringify(G.snapshot(b)), "the restored game is the saved one");
    check(
      G.undo(a) === G.undo(b) && JSON.stringify(G.snapshot(a)) === JSON.stringify(G.snapshot(b)),
      "undo after restoring",
    );
    const r1 = makeRng(5);
    const r2 = makeRng(5);
    for (let i = 0; i < 20; i++) {
      const m1 = randomMove(a, r1, false);
      const m2 = randomMove(b, r2, false);
      if (m1) G.place(a, m1.slot, m1.r, m1.c);
      if (m2) G.place(b, m2.slot, m2.r, m2.c);
    }
    check(JSON.stringify(G.snapshot(a)) === JSON.stringify(G.snapshot(b)), "the restored game goes on the same");
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`page: ok (${checks} checks, ${lookups} ids and classes looked up)`);
