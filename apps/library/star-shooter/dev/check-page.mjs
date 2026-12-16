// Checks the page and saving without a browser (Node 22):
//  - every id the code looks up exists in index.html, and no id is there twice;
//  - the version in js/main.mjs is the manifest's; the manifest declares no network and carries the licence;
//  - saving: values go to Zapli's store (zapli.data.kv) and to localStorage and come back from either, the newer copy
//    wins, a damaged value reads as nothing, a store that fails leaves the local copy working;
//  - a finished run adds up: shards to the bank, best scores by mode and difficulty, the daily result, sectors reached;
//  - every switch, radio and icon-only button has a name in English, Slovak and Czech, switches and choices are at least
//    48 px, and the page names an icon so nothing asks for favicon.ico;
//  - the real page script on a stand-in page: the start screen's scene moves for its window after a touch, then the
//    loop stops; the sectors' screen holds still; a sector's card starts a run whose loop runs while it plays; a
//    finger moves the ship; Pause stops the loop and saves the run, Resume starts it again; "Save and leave" keeps the
//    run, and the start screen then offers to resume it, which opens paused where it was.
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
  if (/\$\(`screen-\$\{s\}`\)/.test(src))
    for (const s of ["home", "sectors", "hangar", "almanac", "play"])
      check(idSet.has(`screen-${s}`), `no id "screen-${s}"`);
}
check(lookups > 100, `only ${lookups} lookups found: the pattern no longer matches the code`);

// ---- version and manifest
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
const version = (main.match(/export const VERSION = "([^"]+)"/) || [])[1];
check(version === manifest.app.version, `main.mjs says ${version}, the manifest ${manifest.app.version}`);
check(manifest.app.license === "GPL-3.0-or-later", "the licence");
check(manifest.app.id === "library/star-shooter" && manifest.app.name === "Star Shooter", "the id and name");
check(!manifest.permissions["net.http"], "the app declares a network host");
check(
  !/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(code.map(([, s]) => s).join("\n")),
  "the code reaches for the network",
);

// ---- saving through a stand-in for Zapli's store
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
const NAMES = ["settings", "progress", "stats", "saved"];
{
  const kv = fakeKv(false);
  const a = createStore("star-shooter", NAMES);
  a.loadLocal();
  await a.loadKv(kv.host);
  a.set("settings", { sound: false, ui: "sk" });
  a.set("progress", { bank: 400 }, true);
  await settle();
  check(kv.data.get("star-shooter/progress").bank === 400, "a value saved at once reaches Zapli's store");
  a.flush();
  await settle();
  check(kv.data.get("star-shooter/settings").ui === "sk", "flush sends the waiting value");
  win.localStorage.clear();
  const b = createStore("star-shooter", NAMES);
  b.loadLocal();
  check((await b.loadKv(kv.host)) && b.get("progress").bank === 400, "Zapli's copy comes back to an empty page");
  win.localStorage.setItem("star-shooter/saved", "{not json");
  const d = createStore("star-shooter", NAMES);
  d.loadLocal();
  check(d.get("saved") === null, "a damaged value reads as nothing");
  const f = createStore("star-shooter", NAMES);
  f.loadLocal();
  check(!(await f.loadKv(fakeKv(true).host)), "a failing store changes nothing");
  f.set("settings", { marker: true }, true);
  check(f.get("settings").marker === true, "with a failing store the value lives locally");
}

// ---- a finished run adds up
{
  const P = await import("../package/js/ui/progress.mjs");
  const S = await import("../package/js/game/sim.mjs");
  const progress = P.normProgress(null);
  const stats = P.normStats(null);
  const sim = S.createRun({ mode: "campaign", diff: "hard", seed: 1, sector: 2 });
  sim.shardsRun = 317;
  sim.score = 52000;
  sim.run.kills = 80;
  sim.run.bosses = 1;
  sim.phase = "over";
  const r = P.finishRun(progress, stats, sim, "2026-12-05");
  check(progress.bank === 317 && r.shards === 317 && r.bank === 317, "a run's shards go to the bank");
  check(
    progress.best.campaign.hard === 52000 && progress.best.campaign.normal === 0 && r.best,
    "the best score of its mode and difficulty",
  );
  check(
    progress.reached === 2 && stats.runs === 1 && stats.kills === 80 && stats.bosses === 1,
    "the run's sector and statistics",
  );
  const d = S.createRun({ mode: "daily", seed: 1, day: "2026-12-05" });
  d.score = 9000;
  P.finishRun(progress, stats, d, "2026-12-05");
  d.score = 7000;
  const again = P.finishRun(progress, stats, d, "2026-12-05");
  check(
    progress.days["2026-12-05"].best === 9000 && progress.days["2026-12-05"].runs === 2 && !again.best,
    "the daily keeps its best and counts its tries",
  );
  P.clearSector(progress, 2, 40000);
  check(progress.sectors[2].cleared && progress.reached === 3, "a cleared sector opens the next");
  check(P.normProgress(JSON.parse(JSON.stringify(progress))).bank === 317, "progress reads back the same");
  check(
    P.normProgress({ bank: -5, levels: { hull: 99 }, reached: 12 }).levels.hull === 3,
    "damaged progress is cleaned up",
  );
}

// ---- names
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
check(named === 24, `${named} labelled switches and choices, expected 24`);
for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/g)) {
  const [, open, inner] = m;
  if (plain(inner) || /\sdata-t="/.test(m[0]) || /\sid="/.test(inner)) continue;
  const id = attr(open, "id");
  const key = attr(open, "data-t-label");
  if (key) check(hasKey(key), `button ${id}: "${key}" is missing in English, Slovak or Czech`);
  else check(id && main.includes(`"${id}"`), `button ${id} has no text and no name`);
}
check(/<link rel="icon" href="data:,"/.test(html), "the page names no icon");
const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
const rule = (sel) => (css.match(new RegExp(`\\n${sel.replace(/[.*]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] || "";
const px = (block, prop) => Number((block.match(new RegExp(`\\n\\s*${prop}: (\\d+)px`)) || [])[1] || 0);
check(px(rule(".switch"), "width") >= 48 && px(rule(".switch"), "height") >= 48, "a switch is smaller than 48 px");
check(/inset: 0/.test(rule(".seg input")), "a choice's radio does not cover its chip");
check(px(rule(".seg span"), "min-height") >= 48 && px(rule(".seg span"), "min-width") >= 48, "a chip under 48 px");
check(px(rule(".tide-btn"), "width") >= 64 && px(rule(".tide-btn"), "height") >= 64, "the tide button is small");

// ---- the real page script on a stand-in page
const { standInDocument } = await import("./standin.mjs");
const { byId, root: rootEl, doc: fakeDoc, created, listeners: docListeners } = standInDocument(html);
const winListeners = new Map();
const pending = new Map();
let frameNo = 0;
let clockMs = 1000;
const pageStore = new Map();
const raf = (fn) => {
  pending.set(++frameNo, fn);
  return frameNo;
};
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
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: raf,
  cancelAnimationFrame: (id) => pending.delete(id),
  window: {
    devicePixelRatio: 2,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    requestAnimationFrame: raf,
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
globalThis.window.history = globalThis.history;
globalThis.window.location = globalThis.location;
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
const $p = (id) => byId.get(id);
const winFire = (type, props = {}) => {
  for (const fn of winListeners.get(type) || [])
    fn(Object.assign({ type, target: rootEl, preventDefault() {} }, props));
};
const savedRun = () => {
  const s = JSON.parse(pageStore.get("star-shooter/saved") || "{}");
  return s.campaign && s.campaign.snap;
};

pageStore.set("star-shooter/settings", JSON.stringify({ ui: "en", at: 1 }));
await import("../package/js/main.mjs");
await settle();
const { AMBIENT_MS } = await import("../package/js/ui/motion.mjs");
const windowFrames = (AMBIENT_MS / 1000) * 60;
check($p("screen-home").hidden === false && pending.size === 1, "the start screen shows and asks for a frame");
let n = runFrames(3000);
check(
  pending.size === 0 && n >= windowFrames - 10 && n <= windowFrames + 120,
  `the start screen's scene moves for its window, then stops (${n} frames)`,
);
winFire("pointerdown");
n = runFrames(3000);
check(
  pending.size === 0 && n >= windowFrames - 10 && n <= windowFrames + 120,
  `a touch moves it again for its window (${n} frames)`,
);
check($p("version-line").textContent === `Star Shooter ${version}`, "the version line");

$p("btn-sectors").click();
n = runFrames(200);
check(
  $p("screen-sectors").hidden === false && pending.size === 0 && n <= 12,
  `the sectors' screen holds still (${n} frames)`,
);
const nameless = created.filter(
  (e) => e.tagName === "BUTTON" && !e.textContent.trim() && !e.getAttribute("aria-label"),
);
check(created.some((e) => e.tagName === "BUTTON") && !nameless.length, "a button the page builds has no name");

$p("sector-list").children[0].click();
check(location.hash === "#/play/campaign/1" && $p("screen-play").hidden === false, "a sector's card starts a run");
n = runFrames(900);
check(n === 900 && pending.size === 1, `the loop runs while the run plays (${n} frames)`);
check(/wave/.test($p("hud-sector").textContent), `the HUD shows the wave (${$p("hud-sector").textContent})`);

// A finger: down, then a drag 60 px to the right moves the ship's target 60 / scale × sensitivity units.
const shipX = () => {
  $p("btn-pause").click();
  runFrames(400);
  const x = savedRun().ship.x;
  $p("pause-resume").click();
  return x;
};
const x0 = shipX();
$p("stage").fire("pointerdown", { pointerId: 3, pointerType: "touch", clientX: 200, clientY: 820 });
$p("stage").fire("pointermove", { pointerId: 3, pointerType: "touch", clientX: 260, clientY: 820 });
runFrames(30);
$p("stage").fire("pointerup", { pointerId: 3, pointerType: "touch", clientX: 260, clientY: 820 });
const x1 = shipX();
check(x1 - x0 > 40, `a drag to the right moves the ship (${Math.round(x0)} to ${Math.round(x1)})`);

$p("btn-pause").click();
check($p("dlg-pause").open, "the pause card opens");
n = runFrames(400);
check(pending.size === 0 && n < 300, `paused, the loop stops once the effects end (${n} frames)`);
const snap = savedRun();
check(Boolean(snap) && ["intro", "waves", "warn", "boss"].includes(snap.phase), "pausing saves the run");
$p("pause-resume").click();
check(!$p("dlg-pause").open && pending.size === 1, "Resume starts the loop again");
runFrames(60);

$p("btn-pause").click();
$p("pause-leave").click();
location.hash = "#/sectors";
winFire("popstate");
check($p("screen-sectors").hidden === false, "Save and leave returns to the sectors");
check(Boolean(savedRun()), "the run stays saved after leaving");
const scoreSaved = savedRun().score;
location.hash = "#/";
winFire("popstate");
runFrames(3000);
check(
  $p("play-title").textContent === STRINGS.en.resume,
  `the start screen offers to resume (${$p("play-title").textContent})`,
);
$p("btn-play").click();
check(location.hash === "#/play/campaign" && $p("dlg-pause").open, "the saved run opens paused");
runFrames(5);
check($p("hud-score").textContent === new Intl.NumberFormat("en-GB").format(scoreSaved), "it opens where it was");
fakeDoc.hidden = true;
docListeners.get("visibilitychange")();
check(Boolean(savedRun()), "leaving the app keeps the run saved");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`page: ok (${checks} checks, ${lookups} ids looked up, ${named} switches and choices named)`);
process.exit(0);
