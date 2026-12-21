// Measures what the game costs to paint, so a change to its look can be judged by numbers and not by a fast
// computer's frame rate. A computer's graphics chip draws a page's tiles and hides the cost; a phone's web view draws
// them on one processor core, inside its frame. So this script runs a package in headless Chrome with GPU
// rasterization off and one raster thread, at a phone's size (412 × 915 CSS pixels at device scale 2.625), with
// touch input, and records a trace of each interaction. Per interaction it prints the frames drawn, the raster time
// (tiles drawn on the processor), the tiles drawn and the main thread's paint and layer work, in milliseconds on
// this computer (the median of several runs).
//
// Run: node dev/measure-paint.mjs [--pkg <package folder>] [--label <name>] [--theme light|dark] [--runs 3]
//                                  [--only start,play,timer,swipe,found,finish,pulse,title] [--off grain,shadow,...]
//                                  [--reduced] [--layers] [--json <file>]
//   --pkg      the package to measure (default: this app's package/); an older copy of the game works too
//   --off      turns parts of the look off, to rank their cost: grain, shadow (box and text shadows), filter, bg
//              (background images and gradients), anim (animations and transitions)
//   --css      adds a style sheet of its own (text), to try a change before making it
//   --layers   lists the play screen's compositor layers and an estimate of their memory
//   --by-layer prints, per interaction, the layers that took the most raster time
//              (watching the layers makes Chrome repaint more: use it to find a cause, and a plain run for numbers)
//   --partial  lets Chrome redraw only the changed part of a tile; by default every changed tile is redrawn whole,
//              in tiles of --tile device pixels (384, what Chrome picks for a 1080 × 2340 phone screen), which is
//              closer to a phone's web view, where one small change was measured to cost a large repaint
//   CHROME     the Chrome binary (default: Google Chrome's usual place on macOS)
//
// The interactions: start (one small text change per frame on the start screen), play (the same on the play
// screen), timer (the clock ticking on an idle play screen, per tick), swipe (a finger drawing a word over the
// letters), found (the word found and its effect), finish (the last word and the solved crossword's finish), pulse
// (the pulsing Next wheel), title (Continue and the new wheel's title). An older copy without a start screen skips
// what it does not have.

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, extname, resolve, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const PKG = resolve(opt("pkg", join(here, "..", "package")));
const LABEL = opt("label", PKG);
const THEME = opt("theme", "light");
const RUNS = Number(opt("runs", "3"));
const ONLY = (opt("only", "") || "").split(",").filter(Boolean);
const OFF = (opt("off", "") || "").split(",").filter(Boolean);
const REDUCED = flag("reduced");
const LAYERS = flag("layers");
const JSON_OUT = opt("json", "");
const BY_LAYER = flag("by-layer");

const PARTIAL = flag("partial");
const TILE = Number(opt("tile", "384"));
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const W = 412;
const H = 915;
const DPR = 2.625;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wanted = (k) => !ONLY.length || ONLY.includes(k);

// ---- a puzzle from this app's own generator, the same for every copy measured
async function makePuzzles() {
  const gen = await import(pathToFileURL(join(here, "..", "package", "js", "wheel", "generator.mjs")).href);
  const wl = await import(pathToFileURL(join(here, "..", "package", "js", "core", "wordlist.mjs")).href);
  const text = readFileSync(join(here, "..", "package", "data", "words-en.txt"), "utf8");
  const index = gen.buildIndex("en", wl.parseWordList(text));
  const puzzle = gen.endlessWheel(index, 7, 12).puzzle;
  const key = (w, k) => `${w.r + (w.d === "v" ? k : 0)},${w.c + (w.d === "h" ? k : 0)}`;
  const cells = (w) => w.t.map((_, k) => key(w, k));
  // The word left for the finish: the longest with a square no other word shares (else it would count as found).
  const byLength = puzzle.words.slice().sort((a, b) => b.t.length - a.t.length);
  const last = byLength.find((w) => {
    const others = new Set(puzzle.words.filter((o) => o !== w).flatMap(cells));
    return cells(w).some((c) => !others.has(c));
  });
  return { puzzle, first: byLength[0], last };
}

// ---- a static server for the package
function serve(root) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".txt": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
  };
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    const file = join(root, path === "/" ? "index.html" : path);
    if (!file.startsWith(root) || !existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(file));
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

// ---- headless Chrome and a small DevTools client
async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "measure-paint-"));
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-gpu",
      "--disable-gpu-rasterization",
      "--num-raster-threads=1",
      ...(PARTIAL ? [] : ["--disable-partial-raster", `--default-tile-width=${TILE}`, `--default-tile-height=${TILE}`]),
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--mute-audio",
      "--hide-scrollbars",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const ws = await new Promise((resolveWs, reject) => {
    let err = "";
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${err.slice(-400)}`)), 20000);
    chrome.stderr.on("data", (d) => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolveWs(m[1]);
      }
    });
    chrome.on("exit", () => reject(new Error(`Chrome exited: ${err.slice(-400)}`)));
  });
  const exited = new Promise((r) => chrome.on("exit", r));
  const close = async () => {
    chrome.kill("SIGTERM");
    await Promise.race([exited, sleep(5000)]);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  };
  return { ws, close, port: new URL(ws).port };
}

function connect(url) {
  return new Promise((resolveConn, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const waiting = new Map();
    const handlers = new Set();
    const c = {
      send(method, params = {}) {
        const n = ++id;
        ws.send(JSON.stringify({ id: n, method, params }));
        return new Promise((res, rej) => waiting.set(n, { res, rej, method }));
      },
      on(fn) {
        handlers.add(fn);
        return () => handlers.delete(fn);
      },
      async eval(expression) {
        const r = await c.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(`eval: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
        return r.result.value;
      },
      async waitFor(expression, ms = 30000) {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) {
          try {
            if (await c.eval(`Boolean(${expression})`)) return;
          } catch {}
          await sleep(50);
        }
        throw new Error(`timeout waiting for ${expression}`);
      },
      close: () => ws.close(),
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && waiting.has(msg.id)) {
        const w = waiting.get(msg.id);
        waiting.delete(msg.id);
        if (msg.error) w.rej(new Error(`${w.method}: ${msg.error.message}`));
        else w.res(msg.result);
        return;
      }
      for (const h of handlers) h(msg);
    };
    ws.onerror = (e) => reject(e);
    ws.onopen = () => resolveConn(c);
  });
}

async function openPage(chrome) {
  const browser = await connect(chrome.ws);
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", newWindow: true });
  browser.close();
  const page = await connect(`ws://127.0.0.1:${chrome.port}/devtools/page/${targetId}`);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await page.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: THEME },
      { name: "prefers-reduced-motion", value: REDUCED ? "reduce" : "no-preference" },
    ],
  });
  const css = [];
  if (OFF.includes("shadow")) css.push("*,*::before,*::after{box-shadow:none!important;text-shadow:none!important}");
  if (OFF.includes("filter")) css.push("*,*::before,*::after{filter:none!important}");
  if (OFF.includes("grain")) css.push(":root,:root *{--grain:none!important}");
  if (OFF.includes("bg")) css.push("*,*::before,*::after{background-image:none!important}");
  if (OFF.includes("anim")) css.push("*,*::before,*::after{animation:none!important;transition:none!important}");
  if (opt("css", "")) css.push(opt("css", ""));
  if (css.length) {
    const source = `document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ${JSON.stringify(css.join("\n"))}; document.head.appendChild(s); });`;
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source });
  }
  return page;
}

/** Opens the game with these saved values (localStorage, as in a browser), on a page of the same origin first. */
async function load(page, origin, values) {
  await page.send("Page.navigate", { url: `${origin}/manifest.json` });
  await page.waitFor(`document.readyState === "complete"`);
  await page.eval(`(() => { localStorage.clear(); const v = ${JSON.stringify(values)};
    for (const [k, x] of Object.entries(v)) localStorage.setItem("word-wheel/" + k, JSON.stringify(x)); })()`);
  await page.send("Page.navigate", { url: `${origin}/index.html` });
  await page.waitFor(`document.readyState === "complete"`);
}

const touch = (page, type, x, y) =>
  page.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });

async function tap(page, selector) {
  const p = await page.eval(`(() => { const b = document.querySelector(${JSON.stringify(selector)}); if (!b) return null;
    const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!p) throw new Error(`no ${selector}`);
  await touch(page, "touchStart", p.x, p.y);
  await touch(page, "touchEnd", p.x, p.y);
}

/** A finger drawing the word over the wheel's letters at about 60 moves a second; lifts it with `mark` set first. */
async function swipe(page, word, mark) {
  const tiles = await page.eval(`Array.from(document.querySelectorAll("#wheel .tile")).map((b) => {
    const r = b.getBoundingClientRect(); return { i: Number(b.dataset.i), l: b.textContent.toLowerCase(), x: r.left + r.width / 2, y: r.top + r.height / 2 }; })`);
  const used = new Set();
  const path = word.t.map((t) => {
    const hit = tiles.find((x) => x.l === t.toLowerCase() && !used.has(x.i));
    if (!hit) throw new Error(`the wheel cannot spell ${word.w}`);
    used.add(hit.i);
    return hit;
  });
  await touch(page, "touchStart", path[0].x, path[0].y);
  for (let k = 1; k < path.length; k++) {
    for (let s = 1; s <= 8; s++) {
      const a = path[k - 1];
      const b = path[k];
      await touch(page, "touchMove", a.x + ((b.x - a.x) * s) / 8, a.y + ((b.y - a.y) * s) / 8);
      await sleep(16);
    }
  }
  if (mark) await page.eval(`console.timeStamp(${JSON.stringify(mark)})`);
  const end = path[path.length - 1];
  await touch(page, "touchEnd", end.x, end.y);
}

// ---- tracing
const CATEGORIES = [
  "cc",
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
];

async function trace(page, during) {
  const events = [];
  let done;
  const finished = new Promise((r) => (done = r));
  const seen = new Map();
  const off = page.on((msg) => {
    if (msg.method === "Tracing.dataCollected") events.push(...msg.params.value);
    if (msg.method === "Tracing.tracingComplete") done();
    if (msg.method === "LayerTree.layerTreeDidChange" && msg.params.layers)
      for (const l of msg.params.layers) seen.set(String(l.layerId), l);
  });
  if (BY_LAYER) await page.send("LayerTree.enable");
  await page.send("Tracing.start", {
    transferMode: "ReportEvents",
    traceConfig: { includedCategories: CATEGORIES, recordMode: "recordAsMuchAsPossible" },
  });
  await sleep(100);
  await during();
  await page.send("Tracing.end");
  await finished;
  off();
  if (BY_LAYER) {
    await page.send("LayerTree.disable");
    events.layers = seen;
    events.names = new Map();
    for (const [id, l] of seen) {
      if (!l.backendNodeId) continue;
      const r = await page.send("DOM.describeNode", { backendNodeId: l.backendNodeId }).catch(() => null);
      const a = (r && r.node && r.node.attributes) || [];
      const get = (n) => (a.indexOf(n) >= 0 ? a[a.indexOf(n) + 1] : "");
      if (r && r.node) events.names.set(id, `${r.node.localName || r.node.nodeName}${get("id") ? "#" + get("id") : ""}${get("class") ? "." + get("class").trim().split(/\s+/).join(".") : ""}`);
    }
  }
  return events;
}

/** Sums the trace between two timestamps (µs; null for its start or end). */
function summarise(events, from = null, to = null) {
  const threads = new Map();
  for (const e of events) if (e.ph === "M" && e.name === "thread_name") threads.set(`${e.pid}:${e.tid}`, e.args.name);
  const renderers = new Set();
  for (const [k, name] of threads) if (name === "CrRendererMain") renderers.add(Number(k.split(":")[0]));
  const inside = (e) => (from === null || e.ts >= from) && (to === null || e.ts < to);
  const s = { frames: 0, raster: 0, tiles: 0, paint: 0, layer: 0, style: 0, perFrame: new Map(), perLayer: new Map() };
  const t0 = events.reduce((m, e) => (e.ts && (m === null || e.ts < m) ? e.ts : m), null);
  const heavy = new Map();
  for (const e of events) {
    if (!inside(e) || !renderers.has(e.pid)) continue;
    const ms = (e.dur || 0) / 1000;
    if (e.name === "RasterTask" && e.ph === "X") {
      s.raster += ms;
      s.tiles++;
      const f = e.args && e.args.tileData ? e.args.tileData.sourceFrameNumber : -1;
      s.perFrame.set(f, (s.perFrame.get(f) || 0) + ms);
      const lid = e.args && e.args.tileData ? String(e.args.tileData.layerId) : "?";
      s.perLayer.set(lid, (s.perLayer.get(lid) || 0) + ms);
      if (!heavy.has(f)) heavy.set(f, { at: (e.ts - t0) / 1000, layers: new Map() });
      const h = heavy.get(f);
      h.layers.set(lid, (h.layers.get(lid) || 0) + ms);
    } else if (e.name === "DrawFrame") s.frames++;
    else if (e.name === "Paint" && e.ph === "X") s.paint += ms;
    else if ((e.name === "Layerize" || e.name === "PrePaint" || e.name === "Commit") && e.ph === "X") s.layer += ms;
    else if ((e.name === "Layout" || e.name === "UpdateLayoutTree") && e.ph === "X") s.style += ms;
  }
  const commits = [...s.perFrame.values()].sort((a, b) => b - a);
  if (BY_LAYER) {
    for (const [f, h] of heavy) {
      const total = [...h.layers.values()].reduce((a, b) => a + b, 0);
      if (total < 2) continue;
      const parts = [...h.layers].sort((a, b) => b[1] - a[1]).map(([id, ms]) => `${(events.names && events.names.get(id)) || id} ${ms.toFixed(1)}`);
      console.log(`    commit ${f} at ${h.at.toFixed(0)} ms: ${total.toFixed(1)} ms (${parts.slice(0, 4).join(", ")})`);
    }

    const top = [...s.perLayer].sort((a, b) => b[1] - a[1]).slice(0, 6);
    for (const [id, ms] of top) {
      const l = events.layers && events.layers.get(id);
      const size = l ? `${Math.round(l.width)}×${Math.round(l.height)}` : "?";
      console.log(`    layer ${id} ${size} ${(events.names && events.names.get(id)) || ""}: ${ms.toFixed(1)} ms`);
    }
  }
  return {
    frames: s.frames,
    raster: s.raster,
    tiles: s.tiles,
    paint: s.paint,
    layer: s.layer,
    style: s.style,
    worst: commits[0] || 0,
    commits: commits.length,
  };
}

const markAt = (events, message) => {
  const e = events.find((x) => x.name === "TimeStamp" && x.args && x.args.data && x.args.data.message === message);
  return e ? e.ts : null;
};

/** One text change per frame in `selector` (a digit, so nothing moves around it), for `ms`. */
const poke = (page, selector, ms) =>
  page.eval(`(async () => { const host = document.querySelector(${JSON.stringify(selector)}); const el = document.createElement("span");
    el.textContent = " 0"; host.appendChild(el); const t0 = performance.now(); let n = 0;
    while (performance.now() - t0 < ${ms}) { el.textContent = " " + (n++ % 10); await new Promise(requestAnimationFrame); }
    el.remove(); return n; })()`);

// ---- one run of every interaction
async function run(page, origin, puzzles) {
  const { puzzle, first, last } = puzzles;
  const out = {};
  const settings = { ui: "en", words: "en", size: 7, taught: true, timer: true, theme: THEME };
  const fresh = { id: puzzle.id, found: [], extras: [], shown: [], hints: 0, done: false };
  const game = (state) => ({ level: 12, endless: { puzzle, state, ms: 0 }, open: {}, active: "endless" });
  await load(page, origin, { settings, "progress-en": game(fresh) });
  const hasStart = await page.eval(`Boolean(document.getElementById("btn-continue"))`);
  if (!["start", "title", "play", "swipe", "found", "timer"].some(wanted)) {
    // Only the finish: straight to it.
  } else if (hasStart) {
    await page.waitFor(`document.getElementById("cont-title").textContent !== ""`);
    await sleep(1200);
    if (wanted("start")) {
      const ev = await trace(page, () => poke(page, "#cont-meta", 3000));
      out.start = summarise(ev);
    }
    const ev = await trace(page, async () => {
      await tap(page, "#btn-continue");
      await sleep(2600);
    });
    if (wanted("title")) out.title = summarise(ev);
  }
  if (["start", "title", "play", "swipe", "found", "timer"].some(wanted)) {
    await page.waitFor(`document.querySelectorAll("#wheel .tile").length >= 5 && !document.getElementById("play").hidden`);
    await sleep(hasStart ? 600 : 2500);
  }
  if (wanted("play")) out.play = summarise(await trace(page, () => poke(page, "#progress", 3000)));
  if (!["swipe", "found", "timer"].some(wanted)) {
    // Nothing to swipe.
  } else if (wanted("swipe") || wanted("found")) {
    const ev = await trace(page, async () => {
      await swipe(page, first, "lift");
      await sleep(2500);
    });
    const at = markAt(ev, "lift");
    if (wanted("swipe")) out.swipe = summarise(ev, null, at);
    if (wanted("found")) out.found = summarise(ev, at, null);
  } else await swipe(page, first, "");
  if (wanted("timer")) {
    await sleep(3000);
    const clock = () => page.eval(`(document.getElementById("clock") || {}).textContent || ""`);
    const before = await clock();
    let ticks = 0;
    const ev = await trace(page, async () => {
      let was = before;
      const t0 = Date.now();
      while (Date.now() - t0 < 5000) {
        const now = await clock();
        if (now !== was) ticks++;
        was = now;
        await sleep(50);
      }
    });
    out.timer = { ...summarise(ev), ticks };
  }
  if (wanted("finish") || wanted("pulse")) {
    const almost = { ...fresh, found: puzzle.words.filter((w) => w !== last).map((w) => w.w) };
    await load(page, origin, { settings, "progress-en": game(almost) });
    if (hasStart) {
      await page.waitFor(`document.getElementById("cont-title").textContent !== ""`);
      await sleep(600);
      await tap(page, "#btn-continue");
    }
    await page.waitFor(`document.querySelectorAll("#wheel .tile").length >= 5 && !document.getElementById("play").hidden`);
    await sleep(3000);
    const ev = await trace(page, async () => {
      await swipe(page, last, "lift");
      await sleep(2600);
    });
    if (wanted("finish")) out.finish = summarise(ev, markAt(ev, "lift"), null);
    if (wanted("pulse")) {
      const pulses = await page
        .waitFor(`document.querySelector("#btn-next.pulse")`, 4000)
        .then(() => true)
        .catch(() => false);
      if (pulses) {
        await sleep(700);
        out.pulse = summarise(await trace(page, () => sleep(4000)));
      }
    }
  }
  return out;
}

async function layers(page, origin, puzzles) {
  const { puzzle } = puzzles;
  const settings = { ui: "en", words: "en", size: 7, taught: true, timer: true, theme: THEME };
  const state = { id: puzzle.id, found: [puzzles.first.w], extras: [], shown: [], hints: 0, done: false };
  await load(page, origin, { settings, "progress-en": { level: 12, endless: { puzzle, state, ms: 0 }, open: {}, active: "endless" } });
  if (await page.eval(`Boolean(document.getElementById("btn-continue"))`)) {
    await page.waitFor(`document.getElementById("cont-title").textContent !== ""`);
    await tap(page, "#btn-continue");
  }
  await page.waitFor(`document.querySelectorAll("#wheel .tile").length >= 5 && !document.getElementById("play").hidden`);
  await sleep(3500);
  let tree = null;
  const off = page.on((msg) => {
    if (msg.method === "LayerTree.layerTreeDidChange" && msg.params.layers) tree = msg.params.layers;
  });
  await page.send("LayerTree.enable");
  await page.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  await sleep(500);
  off();
  await page.send("LayerTree.disable").catch(() => {});
  const list = [];
  for (const l of tree || []) {
    const reasons = await page
      .send("LayerTree.compositingReasons", { layerId: l.layerId })
      .then((r) => (r.compositingReasonIds || r.compositingReasons || []).join(","))
      .catch(() => "");
    list.push({ id: l.layerId, node: l.backendNodeId || 0, w: Math.round(l.width), h: Math.round(l.height), draws: l.drawsContent, reasons });
  }
  // Names for the layers' elements, where the layer has one.
  await page.send("DOM.getDocument", { depth: 0 });
  for (const l of list) {
    if (!l.node) continue;
    const r = await page.send("DOM.describeNode", { backendNodeId: l.node }).catch(() => null);
    if (r && r.node) {
      const a = r.node.attributes || [];
      const get = (n) => {
        const i = a.indexOf(n);
        return i >= 0 ? a[i + 1] : "";
      };
      l.el = `${r.node.localName || r.node.nodeName}${get("id") ? "#" + get("id") : ""}${get("class") ? "." + get("class").trim().split(/\s+/).join(".") : ""}`;
    }
  }
  const drawn = list.filter((l) => l.draws);
  // Width and height are in CSS pixels; a tile's memory is 4 bytes a device pixel. That is the most the layers can
  // take; Chrome's own count of the tile memory in use (tiles of one colour, transparent ones too, take none) comes
  // from a memory dump.
  const bytes = drawn.reduce((s, l) => s + l.w * l.h * DPR * DPR * 4, 0);
  const dump = [];
  let done;
  const finished = new Promise((r) => (done = r));
  const offDump = page.on((msg) => {
    if (msg.method === "Tracing.dataCollected") dump.push(...msg.params.value);
    if (msg.method === "Tracing.tracingComplete") done();
  });
  await page.send("Tracing.start", {
    transferMode: "ReportEvents",
    traceConfig: { includedCategories: ["disabled-by-default-memory-infra"], memoryDumpConfig: { triggers: [] } },
  });
  await page.send("Tracing.requestMemoryDump", { deterministic: true, levelOfDetail: "detailed" }).catch(() => null);
  await page.send("Tracing.end");
  await finished;
  offDump();
  let tiles = null;
  for (const e of dump) {
    const a = e.args && e.args.dumps && e.args.dumps.allocators;
    const t = a && a["cc/tile_memory"];
    if (t && t.attrs && t.attrs.size) tiles = (tiles || 0) + parseInt(t.attrs.size.value, 16);
  }
  return { count: list.length, drawn: drawn.length, mb: bytes / 1048576, tileMb: tiles === null ? null : tiles / 1048576, list };
}

// ---- main
const median = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
};

const server = await serve(PKG);
const origin = `http://127.0.0.1:${server.address().port}`;
let chrome = null;
const cleanup = async () => {
  if (chrome) await chrome.close();
  chrome = null;
  server.close();
};
process.on("SIGINT", async () => {
  await cleanup();
  process.exit(130);
});
try {
  chrome = await launch();
  const puzzles = await makePuzzles();
  const page = await openPage(chrome);
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await run(page, origin, puzzles));
  const keys = ["start", "play", "timer", "swipe", "found", "finish", "pulse", "title"].filter((k) => runs[0][k]);
  const result = { label: LABEL, theme: THEME, partial: PARTIAL, tile: TILE, off: OFF, reduced: REDUCED, runs: RUNS, rows: {} };
  for (const k of keys) {
    const pick = (f) => median(runs.map((r) => (r[k] ? f(r[k]) : 0)));
    const row = {
      frames: pick((x) => x.frames),
      raster: pick((x) => x.raster),
      perFrame: pick((x) => x.raster / Math.max(1, x.frames)),
      worst: pick((x) => x.worst),
      tiles: pick((x) => x.tiles),
      paint: pick((x) => x.paint),
      layer: pick((x) => x.layer),
    };
    if (k === "timer") {
      row.ticks = pick((x) => x.ticks);
      row.perTick = pick((x) => x.raster / Math.max(1, x.ticks));
    }
    result.rows[k] = row;
  }
  if (LAYERS) result.layers = await layers(page, origin, puzzles);
  page.close();
  const f = (x) => x.toFixed(2).padStart(8);
  const mode = PARTIAL ? "partial raster" : `whole ${TILE} px tiles`;
  console.log(`${LABEL} · ${THEME} · ${mode}${OFF.length ? " · off " + OFF.join(",") : ""}${REDUCED ? " · reduced motion" : ""} · median of ${RUNS}`);
  console.log("interaction   frames  raster ms  per frame  worst commit  tiles   paint ms  layer ms");
  for (const [k, r] of Object.entries(result.rows)) {
    const extra = k === "timer" ? `   (${r.ticks} ticks, ${r.perTick.toFixed(2)} ms raster a tick)` : "";
    console.log(`${k.padEnd(12)} ${String(r.frames).padStart(6)} ${f(r.raster)}   ${f(r.perFrame)}   ${f(r.worst)}  ${String(r.tiles).padStart(6)} ${f(r.paint)} ${f(r.layer)}${extra}`);
  }
  if (result.layers) {
    const L = result.layers;
    const real = L.tileMb === null ? "" : `, ${L.tileMb.toFixed(1)} MB of tiles in use`;
    console.log(`layers on the play screen: ${L.count}, ${L.drawn} drawing content, at most ${L.mb.toFixed(1)} MB${real}`);
    for (const l of L.list) console.log(`  ${l.draws ? "draws" : "     "} ${String(l.w).padStart(5)}×${String(l.h).padEnd(5)} ${l.el || ""} ${l.reasons}`);
  }
  if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(result, null, 2));
} finally {
  await cleanup();
}
