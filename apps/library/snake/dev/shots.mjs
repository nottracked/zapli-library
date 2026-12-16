// Screenshots of the page in a headless Chromium (Playwright's cached headless shell, or any Chrome named in CHROME),
// driven over the DevTools protocol with nothing but Node: the start screen, each mode's screen, play in every mode,
// a result, settings, looks, statistics and How to play, in light and dark, at 100 % and 200 % text, in English, Slovak
// and Czech. It reports script errors, anything wider than the screen, controls under 48 × 48 px and button labels on
// more than two lines, and always closes the browser. Not a check: the device check is the real test.
//
// With --film it films the moments that move (a bite, a crash, a rival cut off in the arena, a level cleared) as
// folders of frames, from games set up by the game's own code and resumed by the page; the page's clock runs slower
// (only in this script) so the frames spread across the moment.
// Run: node dev/shots.mjs --out <dir> [--only <name,name>] [--film]

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as E from "../package/js/game/engine.mjs";
import * as M from "../package/js/game/modes.mjs";
import { buildLevel } from "../package/js/game/levels.mjs";
import { autoDir } from "../package/js/game/bots.mjs";

const option = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const PKG = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", "package"));
const OUT = resolve(option("--out") || join(tmpdir(), "snake-shots"));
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
const TYPES = {
  ".html": "text/html",
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};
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

// ---- games set up by the game's own code, saved as the page saves them

function play(cfg, steps) {
  const g = E.createGame(cfg);
  for (let i = 0; i < steps && !g.over; i++) {
    const s = E.player(g);
    const d = autoDir(g, s);
    if (d !== s.dir) E.turn(g, d);
    E.step(g);
  }
  return g;
}
const run = (hash, g, seed) => ({ hash, seed, snap: E.snapshot(g), at: Date.now(), score: g.score });
/** A game just before a moment: the first point from which going straight for `ahead` steps makes `want` true. */
function before(cfg, want, ahead = 6, maxSteps = 1500) {
  const g = E.createGame(cfg);
  for (let i = 0; i < maxSteps && !g.over; i++) {
    const snap = E.snapshot(g);
    const trial = E.restoreGame(cfg, snap);
    for (let k = 0; k < ahead && !trial.over; k++) {
      const ev = E.step(trial);
      if (want(ev, trial, k)) return E.restoreGame(cfg, snap);
    }
    const s = E.player(g);
    const d = autoDir(g, s);
    if (d !== s.dir) E.turn(g, d);
    E.step(g);
  }
  return null;
}

const classicKey = "medium-walls-steady-x";
const classicCfg = (seed) => M.classicCfg(M.parseClassicKey(classicKey), seed);
const arenaSeed = 4242;
const SAVES = {
  classic: () => ({ classic: run(`#/play/classic/${classicKey}`, play(classicCfg(77), 170), 77) }),
  arena: () => ({ arena: run("#/play/arena/run", play(M.arenaCfg(arenaSeed), 260), arenaSeed) }),
  journey: () => {
    const lv = buildLevel(13);
    return { journey: run(`#/play/journey/${lv.id}`, play(lv.cfg, 30), 0) };
  },
  rush: () => ({ rush: run("#/play/rush/run", play(M.rushCfg(91), 120), 91) }),
  puzzle: () => {
    const p = M.puzzleById("2-4");
    const g = E.createGame(M.puzzleCfg(p));
    for (const ch of p.solution.slice(0, 4)) E.move(g, "urdl".indexOf(ch));
    return { puzzle: run("#/play/puzzle/2-4", g, 0) };
  },
  crash: () => {
    const cfg = classicCfg(55);
    cfg.grace = false;
    const g = before(
      cfg,
      (ev, tr) => tr.over && ev.some((e) => e.t === "crash" && e.id === 0) && E.player(tr).body.length > 14,
      4,
      4000,
    );
    return g ? { classic: run(`#/play/classic/${classicKey}`, g, 55) } : null;
  },
  eat: () => {
    const g = before(
      classicCfg(56),
      (ev, tr) => ev.some((e) => e.t === "eat" && e.id === 0) && E.player(tr).body.length > 8,
      3,
      2000,
    );
    return g ? { classic: run(`#/play/classic/${classicKey}`, g, 56) } : null;
  },
  burst: () => {
    for (let s = 0; s < 40; s++) {
      const seed = arenaSeed + s;
      const g = before(
        M.arenaCfg(seed),
        (ev, tr) => E.player(tr).alive && ev.some((e) => e.t === "burst" && e.by === 0 && e.len >= 10),
        6,
        900,
      );
      if (g) return { arena: run("#/play/arena/run", g, seed) };
    }
    return null;
  },
  clear: () => {
    const lv = buildLevel(2);
    const g = before(lv.cfg, (ev, tr) => tr.over && tr.won, 3, 2000);
    return g ? { journey: run(`#/play/journey/${lv.id}`, g, 0) } : null;
  },
};

// Fictional progress for the screenshots.
const now = new Date();
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const back = (n) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
const journey = {};
[3, 3, 2, 3, 1, 3, 2, 3, 3, 2, 3, 2, 1, 2].forEach((stars, i) => {
  journey[`${Math.floor(i / 6) + 1}-${(i % 6) + 1}`] = { stars, best: 80, cleared: true };
});
const SEED = {
  records: {
    classic: { [classicKey]: 412, "small-wrap-swift-x": 286 },
    journey,
    puzzle: {
      "1-1": { stars: 3, best: 8, solved: true },
      "1-2": { stars: 2, best: 9, solved: true },
      "1-3": { stars: 3, best: 10, solved: true },
    },
    arena: { best: 46, bestRank: 1, wins: 3, games: 9 },
    rush: { best: 1380, bestCombo: 9 },
  },
  stats: {
    games: 64,
    eaten: 1534,
    honey: 21,
    pickups: 88,
    phased: 5,
    longest: 52,
    kills: 17,
    crashes: 41,
    seconds: 15400,
    puzzlesSolved: 3,
    starsEarned: 33,
    dailies: 6,
    bestCombo: 9,
    byMode: {},
  },
  progress: {
    next: 11,
    done: 8,
    active: [
      { i: 8, base: 0 },
      { i: 9, base: 6 },
      { i: 10, base: 0 },
    ],
    achievements: {
      firstBite: true,
      hundred: true,
      thousand: true,
      long30: true,
      chapter2: true,
      cut1: true,
      combo8: true,
      phase: true,
    },
  },
  daily: {
    days: {
      [back(1)]: { best: 640, mode: "rush", done: true },
      [back(2)]: { best: 380, mode: "classic", done: true },
      [back(3)]: { best: 41, mode: "arena", done: true },
    },
  },
};

function slowClock(k) {
  return `(() => { const real = performance.now.bind(performance); const t0 = real(); performance.now = () => t0 + (real() - t0) * ${k};
  const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf((ts) => cb(t0 + (ts - t0) * ${k}));
  const st = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / ${k}, ...a); })();`;
}

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "snake-shots-"));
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
    async page({
      width = 412,
      height = 915,
      text = 100,
      look = "light",
      lang = "en",
      fresh = false,
      runs = {},
      slow = 1,
      settings = {},
    }) {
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
      const seed = Object.assign({}, fresh ? {} : SEED, { saved: { runs } });
      const put = Object.entries(seed)
        .map(
          ([k, v]) =>
            `localStorage.setItem("snake/${k}", ${JSON.stringify(JSON.stringify(Object.assign({ at: 1 }, v)))});`,
        )
        .join("");
      const st = JSON.stringify(JSON.stringify(Object.assign({ ui: lang, at: 1 }, settings)));
      await call("Page.addScriptToEvaluateOnNewDocument", {
        source: `try { localStorage.clear(); localStorage.setItem("snake/settings", ${st}); ${put} } catch (e) {}
new MutationObserver((m, o) => { if (!document.head) return; o.disconnect(); const s = document.createElement("style"); s.textContent = ":root{-webkit-text-size-adjust:${text}% !important}"; document.head.prepend(s); }).observe(document, { childList: true, subtree: true });
${slow !== 1 ? slowClock(slow) : ""}`,
      });
      const evaluate = async (expression) => {
        const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      return {
        errors,
        evaluate,
        async open(hash) {
          await call("Page.navigate", { url: `${ORIGIN}/index.html${hash}` });
          await sleep(900);
        },
        click: (id) => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`),
        async shot(name) {
          const r = await call("Page.captureScreenshot", { format: "png" });
          writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.data, "base64"));
          const wide = await evaluate(
            `Array.from(document.querySelectorAll("body *")).filter((e) => { const r = e.getBoundingClientRect(); return r.width && e.offsetParent !== null && r.right > innerWidth + 1 && getComputedStyle(e).position !== "fixed"; }).slice(0, 5).map((e) => e.id || e.className || e.tagName).join(", ")`,
          );
          if (wide) errors.push(`${name}: wider than the screen: ${wide}`);
          const faults = await evaluate(`(() => {
  const out = [];
  for (const e of document.querySelectorAll("input")) {
    const r = e.getBoundingClientRect();
    if (e.offsetParent !== null && r.width && (r.width < 47.5 || r.height < 47.5)) out.push(\`\${e.id || e.name + "=" + e.value} is \${Math.round(r.width)} × \${Math.round(r.height)} px\`);
  }
  for (const b of document.querySelectorAll(".btn, .mode-card, .level, .pad-btn, .icon-btn, .help-tab")) {
    const r = b.getBoundingClientRect();
    if (b.offsetParent !== null && r.width && (r.width < 47.5 || r.height < 47.5)) out.push(\`\${b.id || b.className} is \${Math.round(r.width)} × \${Math.round(r.height)} px\`);
    if (!b.classList.contains("btn")) continue;
    const tops = new Set();
    const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) tops.add(Math.round(r.top));
    }
    if (tops.size > 2) out.push(\`"\${b.textContent.trim()}" takes \${tops.size} lines\`);
  }
  return out.join(", ");
})()`);
          if (faults) errors.push(`${name}: ${faults}`);
        },
        async film(name, n, gap) {
          const dir = join(OUT, name);
          mkdirSync(dir, { recursive: true });
          for (let i = 0; i < n; i++) {
            const r = await call("Page.captureScreenshot", { format: "png" });
            writeFileSync(join(dir, `${String(i + 1).padStart(2, "0")}.png`), Buffer.from(r.data, "base64"));
            await sleep(gap);
          }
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

// A resumed run waits for the player: Resume, then a tap on the field lets it go on.
const tapField = `(() => { const f = document.getElementById("field"); const r = f.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
 const ev = (type) => f.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 4, pointerType: "touch", bubbles: true, isPrimary: true }));
 ev("pointerdown"); ev("pointerup"); })()`;
const resume = async (p, wait = 120) => {
  await p.click("pause-resume");
  await p.evaluate(tapField);
  await sleep(wait);
};
const swipeJs = (
  dx,
  dy,
) => `(() => { const st = document.getElementById("practice-stage"); const r = st.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
 const ev = (type, px, py) => st.dispatchEvent(new PointerEvent(type, { clientX: px, clientY: py, pointerId: 3, pointerType: "touch", bubbles: true, isPrimary: true }));
 ev("pointerdown", x, y); ev("pointermove", x + ${dx}, y + ${dy}); ev("pointerup", x + ${dx}, y + ${dy}); })()`;

const PLAY_C = `#/play/classic/${classicKey}`;
const SCENES = [
  ["home-200-cs", { width: 360, height: 800, text: 200, lang: "cs" }, (p) => p.open("#/")],
  ["home-light", {}, (p) => p.open("#/")],
  ["home-dark", { look: "dark" }, (p) => p.open("#/")],
  ["home-sk", { lang: "sk" }, (p) => p.open("#/")],
  ["home-text2", { text: 200 }, (p) => p.open("#/")],
  ["home-first", { fresh: true }, (p) => p.open("#/")],
  ["mode-classic", {}, (p) => p.open("#/mode/classic")],
  ["mode-classic-text2", { text: 200, lang: "sk" }, (p) => p.open("#/mode/classic")],
  ["mode-journey", { look: "dark" }, (p) => p.open("#/mode/journey")],
  ["mode-journey-text2", { text: 200 }, (p) => p.open("#/mode/journey")],
  ["mode-puzzle", {}, (p) => p.open("#/mode/puzzle")],
  ["mode-arena", {}, (p) => p.open("#/mode/arena")],
  ["mode-rush", { look: "dark" }, (p) => p.open("#/mode/rush")],
  ["play-classic", { save: "classic" }, async (p) => (await p.open(PLAY_C), resume(p, 60))],
  [
    "play-classic-dark",
    { look: "dark", save: "classic", settings: { skin: "coral", board: "dunes" } },
    async (p) => (await p.open(PLAY_C), resume(p, 60)),
  ],
  ["play-arena", { save: "arena" }, async (p) => (await p.open("#/play/arena/run"), resume(p, 60))],
  ["play-arena-dark", { look: "dark", save: "arena" }, async (p) => (await p.open("#/play/arena/run"), resume(p, 60))],
  ["play-journey", { save: "journey" }, async (p) => (await p.open("#/play/journey/3-2"), resume(p, 60))],
  ["play-journey-new", {}, (p) => p.open("#/play/journey/4-1")],
  [
    "play-puzzle",
    { save: "puzzle", settings: { controls: "pad" } },
    async (p) => (await p.open("#/play/puzzle/2-4"), resume(p, 60)),
  ],
  ["play-rush", { look: "dark", save: "rush" }, async (p) => (await p.open("#/play/rush/run"), resume(p, 60))],
  ["play-start", { text: 200 }, (p) => p.open("#/play/classic/small-wrap-swift-x")],
  ["play-paused", { save: "classic" }, (p) => p.open(PLAY_C)],
  ["play-waiting", { save: "classic" }, async (p) => (await p.open(PLAY_C), p.click("pause-resume"))],
  [
    "play-waiting-dark-text2",
    { look: "dark", save: "arena", text: 200, lang: "sk" },
    async (p) => (await p.open("#/play/arena/run"), p.click("pause-resume")),
  ],
  ["result-crash", { save: "crash" }, async (p) => (await p.open(PLAY_C), resume(p, 2600))],
  [
    "result-clear-dark",
    { look: "dark", save: "clear" },
    async (p) => (await p.open("#/play/journey/1-3"), resume(p, 3200)),
  ],
  ["settings", {}, async (p) => (await p.open("#/"), await p.click("btn-settings"), sleep(400))],
  [
    "settings-text2-sk",
    { text: 200, lang: "sk" },
    async (p) => (await p.open("#/"), await p.click("btn-settings"), sleep(400)),
  ],
  [
    "settings-200-cs",
    { text: 200, lang: "cs" },
    async (p) => (await p.open("#/"), await p.click("btn-settings"), sleep(400)),
  ],
  ["looks", {}, async (p) => (await p.open("#/"), await p.click("btn-collection"), sleep(400))],
  ["stats-dark", { look: "dark" }, async (p) => (await p.open("#/"), await p.click("btn-stats"), sleep(400))],
  ["help", {}, async (p) => (await p.open("#/"), await p.click("btn-help"), sleep(500))],
  [
    "help-arena-practice",
    { look: "dark" },
    async (p) => {
      await p.open("#/mode/arena");
      await p.click("btn-mode-help");
      await sleep(300);
      await p.evaluate(swipeJs(-40, 0));
      await sleep(1600);
    },
  ],
];
const FILMS = [
  ["film-eat", { save: "eat", slow: 0.5 }, PLAY_C, 8, 120],
  ["film-crash", { save: "crash", slow: 0.5, settings: { grace: false } }, PLAY_C, 8, 420],
  ["film-burst", { save: "burst", slow: 0.5 }, "#/play/arena/run", 8, 330],
  ["film-clear", { look: "dark", save: "clear", slow: 0.5 }, "#/play/journey/1-3", 8, 450],
];

const browser = await launch();
let failed = 0;
try {
  for (const item of FILM ? FILMS : SCENES) {
    const [name, o] = item;
    if (ONLY && !ONLY.includes(name)) continue;
    const runs = o.save ? SAVES[o.save]() : {};
    if (o.save && !runs) {
      console.log(`${name}: no game found for the moment`);
      continue;
    }
    const p = await browser.page(Object.assign({}, o, { runs }));
    try {
      if (FILM) {
        await p.open(item[2]);
        await p.click("pause-resume");
        await p.evaluate(tapField);
        await p.film(name, item[3], item[4]);
      } else {
        await item[2](p);
        await sleep(250);
        await p.shot(name);
      }
    } catch (e) {
      p.errors.push(String(e && e.message));
    }
    if (p.errors.length) {
      failed++;
      console.log(`${name}: ${p.errors.slice(0, 6).join(" | ")}`);
    } else console.log(`${name}: ok`);
    await p.close();
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
