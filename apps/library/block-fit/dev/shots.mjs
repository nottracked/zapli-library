// Screenshots of the page in a headless Chromium (Playwright's cached headless shell, or any Chrome named in CHROME),
// driven over the DevTools protocol with nothing but Node: the start screen, play with a piece in hand and its
// shadow, a challenge, the end of a game, the calendar, statistics, settings and How to play, in light and dark, at
// 100 % and 200 % text, upright and sideways, in English, Slovak and Czech. It reports script errors and any element wider
// than the screen, and always closes the browser. Not a check: the integrator's device check is the real test.
// The games on show are made here from fictional boards and seeds.
//
// With --film it films the moving moments instead: each one a run of frames (the page's clock is stood in for, so a
// frame lands at an exact time after the move) in <dir>/<moment>/, to lay out as one contact sheet a moment.
// Run: node dev/shots.mjs --out <dir> [--only <name,name>] [--film]

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../package/js/game/game.mjs";
import { rowsOf } from "../package/js/game/board.mjs";
import { findFullPlacement } from "../package/js/game/dealer.mjs";
import { makeDaily } from "../package/js/game/daily.mjs";
import { hashText } from "../package/js/core/rng.mjs";

const option = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const PKG = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", "package"));
const OUT = resolve(option("--out") || join(tmpdir(), "block-fit-shots"));
const ONLY = option("--only") ? option("--only").split(",") : null;
const FILM = process.argv.includes("--film");
const CACHED = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);
const CHROME = process.env.CHROME || (existsSync(CACHED) ? CACHED : null);
if (!CHROME) {
  console.error("No Chromium: set CHROME to a Chrome or headless shell.");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const file = normalize(join(PKG, path === "/" ? "index.html" : path));
  if (!file.startsWith(PKG) || !existsSync(file)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

// ---- fictional games

/** A board from rows of text: "." empty, a digit the colour of a block. */
function board(rows) {
  return rows
    .join("")
    .split("")
    .map((ch) => (ch === "." ? 0 : Number(ch) + 1));
}

// Mid-game on 10 × 10: the line of three in hand completes row 7 and column 5 at once.
function showcase() {
  const g = G.newGame({ mode: "classic", n: 10, seed: 20261205 });
  g.cells = board([
    "....2.....",
    "....2...5.",
    "1...3..55.",
    "11..3...6.",
    "6...0.0066",
    "64..1.0.33",
    "222...1133",
    "5.4404.12.",
    "55.4410.2.",
    "3305506.21",
  ]);
  g.hand = [
    { s: "bar3", o: 0 },
    { s: "corner", o: 0 },
    { s: "square", o: 0 },
  ];
  Object.assign(g, { score: 2480, chain: 2, since: 1, placed: 61, blocks: 214, lines: 17, bestLines: 2, bestChain: 3 });
  return g;
}

// A game a greedy player has played for a while, for the dark and sideways pictures.
function played(n, seed, moves) {
  const g = G.newGame({ mode: "classic", n, seed });
  for (let i = 0; i < moves && !g.over; i++) {
    const path = findFullPlacement(rowsOf(g), g.n, g.hand, false, 2);
    if (!path) break;
    G.place(g, path[0].slot, path[0].r, path[0].c);
  }
  return g;
}

// One move from the end: a single block fits, the big square does not, and nothing will after the block.
function lastMove() {
  const g = G.newGame({ mode: "classic", n: 10, seed: 31 });
  const cells = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      const hole = c === (r * 3) % 10 || c === (r * 3 + 5) % 10;
      cells.push(hole ? 0 : 1 + ((r * 7 + c * 3 + ((r * c) % 5)) % 7));
    }
  }
  g.cells = cells;
  g.hand = [{ s: "dot", o: 0 }, { s: "block", o: 0 }, null];
  Object.assign(g, { score: 3760, placed: 140, blocks: 470, lines: 38 });
  return g;
}

// The clean board: a row of three completes the bottom row and the first column, and nothing else is left.
function cleanBoard() {
  const g = G.newGame({ mode: "classic", n: 10, seed: 77 });
  g.cells = board([
    "4.........",
    "4.........",
    "4.........",
    "4.........",
    "4.........",
    "4.........",
    "4.........",
    "4.........",
    "4.........",
    "...2052136",
  ]);
  g.hand = [
    { s: "bar3", o: 0 },
    { s: "corner", o: 0 },
    { s: "dot", o: 0 },
  ];
  Object.assign(g, { score: 1840, chain: 1, since: 0, placed: 44, blocks: 160, lines: 11 });
  return g;
}

// A daily challenge one move from a star: the row of three completes row 3, which holds a starred block.
function dailyStar() {
  const day = "2026-12-04";
  const g = G.newGame({ mode: "daily", daily: makeDaily(day), seed: hashText(day) });
  g.cells = board([
    "..........",
    ".33....33.",
    ".3......3.",
    "...5601563",
    "..........",
    ".55....55.",
    ".5......5.",
    "....44....",
    "....44....",
    "..........",
  ]).slice(0, g.n * g.n);
  g.marks = new Array(g.n * g.n).fill(0);
  g.marks[3 * g.n + 6] = 1;
  g.marks[1 * g.n + 1] = 1;
  g.hand = [{ s: "bar3", o: 0 }, null, { s: "dot", o: 0 }];
  g.target = { kind: "stars", n: 2 };
  return g;
}

const now = new Date();
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const back = (n) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
const SEED = {
  best: { 10: 4210, 8: 2960, "10t": 0, "8t": 0 },
  stats: {
    games: 14,
    blocks: 6120,
    lines: 512,
    bestLines: 4,
    bestChain: 7,
    cleans: 2,
    seconds: 15240,
    total: 38120,
    recent: [1840, 2210, 3120, 1460, 2890, 4210, 2050, 3330, 2770, 1980, 3610, 2480, 2960, 3200].map((score, i) => ({
      score,
      n: i % 4 === 3 ? 8 : 10,
      seed: i + 1,
    })),
  },
  daily: {
    days: {
      [back(1)]: { cleared: true, stars: 3, best: 420, used: 6, tries: 1 },
      [back(2)]: { cleared: true, stars: 2, best: 380, used: 9, tries: 2 },
      [back(3)]: { cleared: true, stars: 3, best: 510, used: 7, tries: 1 },
      [back(5)]: { cleared: false, stars: 0, best: 120, used: 0, tries: 1 },
    },
  },
  settings: { seenHelp: true },
};

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "block-fit-shots-"));
  const proc = spawn(
    CHROME,
    ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const url = await new Promise((res, rej) => {
    let err = "";
    proc.stderr.on("data", (d) => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) res(m[1]);
    });
    proc.on("exit", (code) => rej(new Error(`Chromium exited (${code}): ${err}`)));
  });
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let next = 0;
  const waiting = new Map();
  const listeners = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    const w = msg.id && waiting.get(msg.id);
    if (w) {
      waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(JSON.stringify(msg.error)));
      else w.resolve(msg.result);
    } else if (msg.method) listeners.forEach((f) => f(msg));
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((res, rej) => {
      waiting.set(++next, { resolve: res, reject: rej });
      ws.send(JSON.stringify({ id: next, method, params, sessionId }));
    });
  return {
    async page({ width, height, text = 100, look = "light", lang = "en", fresh = false, extra = {}, clock = false }) {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      const call = (method, params) => send(method, params, sessionId);
      const errors = [];
      listeners.push((msg) => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method === "Runtime.exceptionThrown")
          errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
        if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
          errors.push(msg.params.args.map((a) => a.value || a.description).join(" "));
      });
      await call("Page.enable");
      await call("Runtime.enable");
      await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
      await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: look }] });
      const seed = Object.assign({}, fresh ? {} : SEED, extra);
      seed.settings = Object.assign({ ui: lang }, fresh ? {} : SEED.settings, extra.settings || {});
      const put = Object.entries(seed)
        .map(
          ([k, v]) =>
            `localStorage.setItem("block-fit/${k}", ${JSON.stringify(JSON.stringify(Object.assign({ at: 1 }, v)))});`,
        )
        .join("");
      // A stand-in clock: frames run only when the script moves time on, so each picture lands at an exact time.
      const stand = clock
        ? `(() => { let t = 10000; let q = []; performance.now = () => t; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; }; window.cancelAnimationFrame = () => {}; window.__advance = (ms) => { const end = t + ms; while (t < end) { t = Math.min(end, t + 16); const run = q; q = []; for (const cb of run) cb(t); } }; })();`
        : "";
      await call("Page.addScriptToEvaluateOnNewDocument", {
        source: `${stand} try { localStorage.clear(); ${put} } catch (e) {}
new MutationObserver((m, o) => { if (!document.head) return; o.disconnect(); const s = document.createElement("style"); s.textContent = ":root{-webkit-text-size-adjust:${text}% !important}"; document.head.prepend(s); }).observe(document, { childList: true, subtree: true });`,
      });
      const evaluate = async (expression) => {
        const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      return {
        errors,
        evaluate,
        async open(hash, wait = 900) {
          await call("Page.navigate", { url: `${ORIGIN}/index.html${hash}` });
          await sleep(wait);
        },
        async shot(name) {
          const r = await call("Page.captureScreenshot", { format: "png" });
          mkdirSync(dirname(join(OUT, `${name}.png`)), { recursive: true });
          writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.data, "base64"));
          const wide = await evaluate(
            `Array.from(document.querySelectorAll("body *")).filter((e) => { const r = e.getBoundingClientRect(); return r.width && e.offsetParent !== null && r.right > innerWidth + 1 && getComputedStyle(e).position !== "fixed"; }).slice(0, 5).map((e) => e.id || e.className || e.tagName).join(", ")`,
          );
          if (wide) errors.push(`${name}: wider than the screen: ${wide}`);
        },
        close: () => send("Target.closeTarget", { targetId }),
      };
    },
    async close() {
      const gone = new Promise((r) => proc.once("exit", r));
      await send("Browser.close").catch(() => {});
      proc.kill();
      await gone;
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

// In the page: drag the piece of a slot so that it lands with its top-left at (row, col), stopping before the drop
// when `hold` is set. The page tells where its board lies (the stage's data-board: left, top, cell size).
const drag = (slot, row, col, w, h, hold) => `(async () => {
  const st = document.getElementById("stage");
  const sr = st.getBoundingClientRect();
  const ts = document.getElementById("tray-${slot}").getBoundingClientRect();
  const [gx, gy, cell] = st.dataset.board.split(",").map(Number);
  const bx = sr.left + gx;
  const by = sr.top + gy;
  const lift = Math.max(cell * 1.25, 40);
  const tx = bx + ${col} * cell + (${w} * cell) / 2;
  const ty = by + ${row} * cell + lift + ${h} * cell;
  const ev = (type, x, y) => st.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 5, pointerType: "touch", bubbles: true, isPrimary: true, button: 0 }));
  let x = ts.left + ts.width / 2;
  let y = ts.top + ts.height / 2;
  ev("pointerdown", x, y);
  for (let i = 1; i <= 12; i++) {
    ev("pointermove", x + ((tx - x) * i) / 12, y + ((ty - y) * i) / 12);
    await new Promise((r) => setTimeout(r, 16));
  }
  ${hold ? "" : 'ev("pointerup", tx, ty);'}
})()`;

// In the page, for films: a drag of the piece of a slot toward (row, col) in steps the film controls.
const filmDrag = (slot, row, col, w, h) => `window.__fd = (() => {
  const st = document.getElementById("stage");
  const sr = st.getBoundingClientRect();
  const ts = document.getElementById("tray-${slot}").getBoundingClientRect();
  const [gx, gy, cell] = st.dataset.board.split(",").map(Number);
  const lift = Math.max(cell * 1.25, 40);
  const tx = sr.left + gx + ${col} * cell + (${w} * cell) / 2;
  const ty = sr.top + gy + ${row} * cell + lift + ${h} * cell;
  const ev = (type, x, y) => st.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: "touch", bubbles: true, isPrimary: true, button: 0 }));
  const x0 = ts.left + ts.width / 2;
  const y0 = ts.top + ts.height / 2;
  return { down: () => ev("pointerdown", x0, y0), move: (f) => ev("pointermove", x0 + (tx - x0) * f, y0 + (ty - y0) * f), up: () => ev("pointerup", tx, ty), upHere: () => ev("pointerup", x0, y0) };
})(); true`;

const saved = (key, g) => ({ saved: { [key]: { game: G.snapshot(g), counted: false } } });

const SCENES = [
  ["home-200-cs", { width: 360, height: 800, text: 200, lang: "cs" }, (p) => p.open("#/")],
  [
    "home-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/");
      await sleep(3200);
    },
  ],
  [
    "home-dark",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/");
      await sleep(3200);
    },
  ],
  ["home-first", { width: 412, height: 915, fresh: true }, async (p) => p.open("#/")],
  [
    "play-drag-light",
    { width: 412, height: 915, extra: saved("classic10", showcase()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await p.evaluate(drag(0, 5.5, 3.35, 3, 1, true));
      await sleep(200);
    },
  ],
  [
    "play-dark",
    {
      width: 412,
      height: 915,
      look: "dark",
      extra: Object.assign(saved("classic8", played(8, 77, 46)), { settings: { patterns: true, size: 8 } }),
    },
    async (p) => p.open("#/play/classic/8"),
  ],
  [
    "daily-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/play/daily/2026-12-04");
      await sleep(200);
    },
  ],
  [
    "over-light",
    { width: 412, height: 915, extra: saved("classic10", lastMove()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await p.evaluate(drag(0, 0, 0, 1, 1, false));
      await sleep(2800);
    },
  ],
  [
    "calendar-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-calendar").click()`);
      await sleep(1300);
    },
  ],
  [
    "stats-dark",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-stats").click()`);
      await sleep(1500);
    },
  ],
  [
    "settings-200",
    { width: 412, height: 915, text: 200 },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-settings").click()`);
      await sleep(700);
    },
  ],
  [
    "settings-200-cs",
    { width: 360, height: 800, text: 200, lang: "cs" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-settings").click()`);
      await sleep(700);
    },
  ],
  [
    "help-dark",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-help").click()`);
      await sleep(300);
      await p.evaluate(`document.querySelector("#dlg-help .sheet-body").scrollTop = 1300`);
      await sleep(200);
    },
  ],
  [
    "play-landscape",
    { width: 915, height: 412, look: "dark", extra: saved("classic10", played(10, 5, 60)) },
    async (p) => p.open("#/play/classic/10"),
  ],
  [
    "play-turning-relaxed",
    { width: 412, height: 915, extra: { settings: { turning: true } } },
    async (p) => {
      await p.open("#/play/relaxed/8");
      await sleep(300);
    },
  ],
  [
    "play-first-200",
    { width: 412, height: 915, text: 200, fresh: true },
    async (p) => {
      await p.open("#/play/classic/10");
      await sleep(300);
    },
  ],
  ["home-200-sk", { width: 412, height: 915, text: 200, lang: "sk" }, async (p) => p.open("#/")],
  [
    "daily-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk" },
    async (p) => {
      await p.open("#/play/daily");
      await sleep(200);
    },
  ],
  [
    "menu-200",
    { width: 412, height: 915, text: 200, extra: saved("classic10", showcase()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await p.evaluate(`document.getElementById("btn-menu").click()`);
      await sleep(700);
    },
  ],
];

// ---- films: each takes its own frames, at exact times on the stand-in clock
const at = (p, ms) => p.evaluate(`window.__advance(${ms}); true`);
async function dragFilm(p, name, slot, row, col, w, h, frames) {
  await p.evaluate(filmDrag(slot, row, col, w, h));
  await p.evaluate("__fd.down(); true");
  let k = 0;
  const shot = (label) => p.shot(`${name}/${String(++k).padStart(2, "0")}-${label}`);
  for (const f of frames) {
    if (f.move != null) await p.evaluate(`__fd.move(${f.move}); true`);
    if (f.up) await p.evaluate("__fd.up(); true");
    if (f.real) await sleep(f.real);
    await at(p, f.ms);
    if (f.label) await shot(f.label);
  }
}

const FILMS = [
  [
    // A tap with turning on: the piece turns where it lies and is never drawn as picked up.
    "film-tap-turn",
    { width: 412, height: 915, clock: true, extra: { settings: { turning: true } } },
    async (p) => {
      await p.open("#/play/relaxed/8");
      await at(p, 900);
      let k = 0;
      const shot = (label) => p.shot(`film-tap-turn/${String(++k).padStart(2, "0")}-${label}`);
      await shot("before");
      for (const slot of [0, 1, 2]) {
        await p.evaluate(filmDrag(slot, 0, 0, 1, 1));
        await p.evaluate("__fd.down(); true");
        await at(p, 60);
        await p.evaluate("__fd.upHere(); true");
        await at(p, 16);
        await shot(`slot${slot}-let-go-16ms`);
        await at(p, 90);
        await shot(`slot${slot}-turning-106ms`);
        await at(p, 200);
        await shot(`slot${slot}-turned-306ms`);
      }
    },
  ],
  [
    "film-lift-land",
    { width: 412, height: 915, clock: true, extra: saved("classic10", showcase()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await at(p, 900);
      await dragFilm(p, "film-lift-land", 0, 6, 3, 3, 1, [
        { ms: 16, label: "pick-16ms" },
        { ms: 60, label: "rising-76ms" },
        { move: 0.25, ms: 32 },
        { move: 0.45, ms: 32, label: "moving-fast-140ms" },
        { move: 0.7, ms: 32, label: "leaning-172ms" },
        { move: 1, ms: 32 },
        { ms: 400, label: "held-still-604ms" },
        { up: true, ms: 48, label: "falling-48ms" },
        { ms: 64, label: "touch-down-112ms" },
        { ms: 48, label: "squash-160ms" },
      ]);
    },
  ],
  [
    "film-clear",
    { width: 412, height: 915, clock: true, extra: saved("classic10", showcase()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await at(p, 900);
      await dragFilm(p, "film-clear", 0, 6, 3, 3, 1, [
        { move: 0.5, ms: 48 },
        { move: 1, ms: 300, label: "held-lines-lit" },
        { up: true, ms: 170, label: "light-runs-170ms" },
        { ms: 70, label: "first-break-240ms" },
        { ms: 80, label: "pieces-fly-320ms" },
        { ms: 110, label: "sweep-430ms" },
        { ms: 150, label: "falling-580ms" },
        { ms: 220, label: "shards-low-800ms" },
        { ms: 400, label: "settled-1200ms" },
      ]);
    },
  ],
  [
    "film-clean",
    { width: 412, height: 915, clock: true, look: "dark", extra: saved("classic10", cleanBoard()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await at(p, 900);
      await dragFilm(p, "film-clean", 0, 9, 0, 3, 1, [
        { move: 0.5, ms: 48 },
        { move: 1, ms: 250, label: "held" },
        { up: true, ms: 200, label: "light-200ms" },
        { ms: 160, label: "break-360ms" },
        { ms: 140, label: "flash-ring-500ms" },
        { ms: 150, label: "confetti-650ms" },
        { ms: 250, label: "banner-900ms" },
        { ms: 400, label: "falling-1300ms" },
        { ms: 1300, label: "clean-2600ms" },
      ]);
    },
  ],
  [
    "film-spring-back",
    { width: 412, height: 915, clock: true, extra: saved("classic10", lastMove()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await at(p, 900);
      await dragFilm(p, "film-spring-back", 1, 4, 4, 3, 3, [
        { move: 0.5, ms: 48 },
        { move: 1, ms: 200, label: "held-no-place" },
        { up: true, ms: 16, label: "let-go-16ms" },
        { ms: 64, label: "flying-80ms" },
        { ms: 80, label: "flying-160ms" },
        { ms: 90, label: "overshoot-250ms" },
        { ms: 100, label: "settling-350ms" },
        { ms: 200, label: "home-550ms" },
      ]);
    },
  ],
  [
    "film-game-over",
    { width: 412, height: 915, clock: true, extra: saved("classic10", lastMove()) },
    async (p) => {
      await p.open("#/play/classic/10");
      await at(p, 900);
      await dragFilm(p, "film-game-over", 0, 0, 0, 1, 1, [
        { move: 1, ms: 200, label: "last-piece" },
        { up: true, ms: 200, label: "dim-200ms" },
        { ms: 200, label: "dim-400ms" },
        { ms: 250, label: "shake-650ms" },
        { ms: 350, label: "dimmed-1000ms" },
        { real: 1250, ms: 16, label: "result-card" },
        { real: 600, ms: 16, label: "result-settled" },
      ]);
    },
  ],
  [
    "film-deal",
    {
      width: 412,
      height: 915,
      clock: true,
      extra: saved("classic10", Object.assign(showcase(), { hand: [{ s: "dot", o: 0 }, null, null] })),
    },
    async (p) => {
      await p.open("#/play/classic/10");
      await at(p, 900);
      await dragFilm(p, "film-deal", 0, 0, 0, 1, 1, [
        { move: 1, ms: 100 },
        { up: true, ms: 200, label: "landed-200ms" },
        { ms: 100, label: "first-flies-in-300ms" },
        { ms: 100, label: "second-400ms" },
        { ms: 100, label: "third-500ms" },
        { ms: 120, label: "overshoot-620ms" },
        { ms: 150, label: "settling-770ms" },
        { ms: 300, label: "dealt-1070ms" },
      ]);
    },
  ],
  [
    "film-daily-star",
    {
      width: 412,
      height: 915,
      clock: true,
      extra: { saved: { daily: { game: G.snapshot(dailyStar()), counted: false } } },
    },
    async (p) => {
      await p.open("#/play/daily/2026-12-04");
      await at(p, 900);
      await dragFilm(p, "film-daily-star", 0, 3, 0, 3, 1, [
        { move: 1, ms: 250, label: "held" },
        { up: true, ms: 260, label: "light-260ms" },
        { ms: 120, label: "star-lifts-380ms" },
        { ms: 140, label: "star-flies-520ms" },
        { ms: 140, label: "star-arrives-660ms" },
        { real: 750, ms: 200, label: "counter-860ms" },
        { ms: 600, label: "after-1460ms" },
      ]);
    },
  ],
  [
    "film-home",
    { width: 412, height: 915, clock: false },
    async (p) => {
      const t0 = Date.now();
      await p.open("#/", 120);
      for (let k = 1; k <= 9; k++) {
        await p.shot(`film-home/${String(k).padStart(2, "0")}-${Date.now() - t0}ms`);
        await sleep(k < 4 ? 80 : 380);
      }
    },
  ],
  [
    "film-stats",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/");
      await sleep(2600);
      const t0 = Date.now();
      await p.evaluate(`document.getElementById("btn-stats").click(); true`);
      for (let k = 1; k <= 7; k++) {
        await p.shot(`film-stats/${String(k).padStart(2, "0")}-${Date.now() - t0}ms`);
        await sleep(90);
      }
    },
  ],
];

const browser = await launch();
const problems = [];
try {
  for (const [name, opts, run] of FILM ? FILMS : SCENES) {
    if (ONLY && !ONLY.includes(name)) continue;
    const page = await browser.page(opts);
    await run(page);
    if (!FILM) await page.shot(name);
    for (const e of page.errors) problems.push(`${name}: ${e}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`shots in ${OUT}`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
