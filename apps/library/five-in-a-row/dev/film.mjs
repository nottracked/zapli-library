// Development only (not shipped): filmstrips of the moving moments in a headless Chromium, frame by frame on a
// clock the script moves, so each frame shows an exact moment.
//
//   CHROME=<chrome or chrome-headless-shell> node dev/film.mjs --out <dir> [--only name,name]
//
// Before the page loads, a script replaces the page's clock (performance.now, timers and animation frames) with one
// that runs on by itself until a moment starts, then moves only when this script says; CSS animations are held to
// the same clock. Each moment writes <name>-<k>.png; `node tools/kit/img.mjs sheet` makes a contact sheet of them.
// Saved values are written into localStorage before the page loads, as dev/shots.mjs does. The browser is closed
// at the end, also after an error.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../package/js/game/match.mjs";
import * as R from "../package/js/game/rules.mjs";
import { answer } from "../package/js/game/ai.mjs";

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : null;
};
const PKG = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", "package"));
const CACHED = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);
const CHROME = process.env.CHROME || (existsSync(CACHED) ? CACHED : null);
const OUT = option("--out");
const ONLY = option("--only") ? option("--only").split(",") : null;
if (!CHROME || !OUT) {
  console.error("usage: CHROME=<chromium> node dev/film.mjs --out <dir> [--only a,b]");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- games for the moments, made with the game's own code
function played(o, plies, levels = [1, 1]) {
  const g = M.createGame(Object.assign({ started: 1000 }, o));
  for (let k = 0; k < plies && !g.result; k++) M.play(g, answer(M.aiRequest(g, levels[k % 2], 50 + k)).move);
  return g;
}
const mid = played({ mode: "ai", level: 1, n: 15, human: 1 }, 18);
if (M.actor(mid) !== "human") M.play(mid, answer(M.aiRequest(mid, 1, 9)).move);
const at = (x, y) => y * 15 + x;
function gameWith(o, moves) {
  const g = M.createGame(Object.assign({ started: 1000 }, o));
  for (const i of moves) if (!M.play(g, i).ok) throw new Error(`setup move ${i} refused`);
  return g;
}
// Black (the player) is one stone from five on row 8; the winning point is H8.
const nearWin = gameWith({ mode: "ai", level: 0, n: 15, human: R.BLACK }, [
  at(3, 7),
  at(4, 9),
  at(4, 7),
  at(6, 9),
  at(5, 7),
  at(9, 4),
  at(6, 7),
  at(10, 10),
  at(8, 5),
  at(5, 5),
  at(6, 6),
  at(8, 8),
]);
// The computer (White) wins with its next move: a game the strong side won, without its last stone.
function lossAhead() {
  for (let seed = 0; seed < 60; seed++) {
    const g = played({ mode: "ai", level: 0, n: 15, human: R.BLACK, started: 3000 + seed }, 140, [0, 3]);
    if (g.result && g.result.winner === R.WHITE) {
      const back = M.createGame({ mode: "ai", level: 3, n: 15, human: R.BLACK, started: 3000 + seed });
      g.moves.slice(0, -1).forEach((i) => M.play(back, i));
      return back;
    }
  }
  return mid;
}
const lose = lossAhead();
const won = (() => {
  const g = gameWith({ mode: "ai", level: 0, n: 15, human: R.BLACK }, nearWin.moves);
  M.play(g, at(7, 7));
  return g;
})();
const recent = { list: [{ at: Date.now() - 86400000, snap: M.snapshot(won), winner: 1 }] };

// Each moment: the page to open, what to do, and the frames: [what to run first, milliseconds to move the clock].
const tap = (i) => `document.getElementById("cells").children[${i}].click()`;
const MOMENTS = [
  {
    name: "drop",
    look: "light",
    hash: "#/play",
    game: mid,
    first: `(() => { const c = document.getElementById("cells").children; for (const i of [161, 160, 146, 176, 145]) if (/empty/.test(c[i].getAttribute("aria-label"))) { c[i].click(); return; } })()`,
    frames: [
      [null, 60],
      [null, 180],
      ["document.getElementById('btn-place').click()", 0],
      [null, 45],
      [null, 45],
      [null, 30],
      [null, 40],
      [null, 60],
      [null, 90],
      [null, 120],
    ],
  },
  {
    name: "reply",
    look: "dark",
    hash: "#/play",
    game: mid,
    settings: { confirm: false },
    first: `(() => { const c = document.getElementById("cells").children; for (const i of [161, 160, 146, 176, 145]) if (/empty/.test(c[i].getAttribute("aria-label"))) { c[i].click(); return; } })()`,
    realWait: 900,
    frames: [
      [null, 130],
      [null, 70],
      [null, 70],
      [null, 70],
      [null, 60],
      [null, 50],
      [null, 50],
      [null, 70],
      [null, 150],
    ],
  },
  {
    // The same reply on light wood, where the computer's glance is painted on with a ring closing on its point.
    name: "reply-light",
    look: "light",
    hash: "#/play",
    game: mid,
    settings: { confirm: false },
    first: `(() => { const c = document.getElementById("cells").children; for (const i of [161, 160, 146, 176, 145]) if (/empty/.test(c[i].getAttribute("aria-label"))) { c[i].click(); return; } })()`,
    realWait: 900,
    frames: [
      [null, 130],
      [null, 70],
      [null, 70],
      [null, 70],
      [null, 60],
      [null, 50],
      [null, 50],
      [null, 70],
      [null, 150],
    ],
  },
  {
    name: "win",
    look: "light",
    hash: "#/play",
    game: nearWin,
    settings: { confirm: false },
    first: tap(at(7, 7)),
    frames: [
      [null, 90],
      [null, 200],
      [null, 150],
      [null, 150],
      [null, 150],
      [null, 160],
      [null, 120],
      [null, 80],
      [null, 240],
      [null, 400],
    ],
  },
  {
    name: "win-dark",
    look: "dark",
    hash: "#/play",
    game: nearWin,
    settings: { confirm: false },
    first: tap(at(7, 7)),
    frames: [
      [null, 300],
      [null, 250],
      [null, 250],
      [null, 120],
      [null, 240],
      [null, 500],
    ],
  },
  {
    name: "lose",
    look: "light",
    hash: "#/play",
    game: lose,
    held: true,
    realWait: 1200,
    frames: [
      [null, 300],
      [null, 300],
      [null, 200],
      [null, 200],
      [null, 200],
      [null, 250],
      [null, 500],
    ],
  },
  {
    name: "undo",
    look: "light",
    hash: "#/play",
    game: won,
    first: "document.getElementById('btn-undo').click()",
    frames: [
      [null, 0],
      [null, 60],
      [null, 70],
      [null, 80],
      [null, 100],
      [null, 150],
    ],
  },
  {
    name: "replay",
    look: "dark",
    hash: "#/replay/0",
    recent,
    first:
      "(() => { const s = document.getElementById('rp-scrub'); s.value = '9'; s.dispatchEvent(new Event('input')); })()",
    frames: [
      [null, 40],
      [null, 60],
      [null, 70],
      [null, 90],
      [null, 120],
      [null, 200],
      [
        "(() => { const s = document.getElementById('rp-scrub'); s.value = '3'; s.dispatchEvent(new Event('input')); })()",
        60,
      ],
      [null, 80],
      [null, 200],
    ],
  },
  {
    name: "home",
    look: "light",
    hash: "#/",
    settings: { seen: true },
    held: true,
    frames: [
      [null, 200],
      [null, 350],
      [null, 350],
      [null, 350],
      [null, 400],
      [null, 450],
      [null, 350],
      [null, 400],
      [null, 1200],
    ],
  },
  {
    name: "home-dark",
    look: "dark",
    hash: "#/",
    settings: { seen: true },
    held: true,
    frames: [
      [null, 1300],
      [null, 500],
      [null, 400],
      [null, 500],
      [null, 1500],
    ],
  },
  {
    name: "sheet",
    look: "dark",
    hash: "#/",
    settings: { seen: true },
    first: "document.getElementById('btn-settings').click()",
    frames: [
      [null, 0],
      [null, 60],
      [null, 80],
      [null, 100],
      [null, 140],
      [null, 300],
    ],
  },
];

// ---- the clock put into the page before its own code runs
const CLOCK = `(() => {
  const real = { now: performance.now.bind(performance), raf: window.requestAnimationFrame.bind(window) };
  let vt = 0, held = Boolean(window.__filmHeld), last = real.now(), id = 0, frames = [];
  const timers = [];
  performance.now = () => vt;
  window.setTimeout = (fn, ms = 0, ...args) => { timers.push({ id: ++id, at: vt + Math.max(0, Number(ms) || 0), fn, args }); return id; };
  window.clearTimeout = (x) => { const k = timers.findIndex((t) => t.id === x); if (k >= 0) timers.splice(k, 1); };
  window.requestAnimationFrame = (fn) => { frames.push(fn); return ++id; };
  function hold() {
    for (const a of document.getAnimations()) {
      if (a.__t0 === undefined) { a.__t0 = vt - (a.currentTime || 0); a.pause(); }
      a.currentTime = Math.max(0, vt - a.__t0);
    }
  }
  function tick(dt) {
    vt += dt;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > vt) break;
      timers.shift();
      try { typeof t.fn === "function" && t.fn(...t.args); } catch (e) { console.error(e); }
    }
    const run = frames; frames = [];
    for (const f of run) { try { f(vt); } catch (e) { console.error(e); } }
    if (held) hold();
  }
  function loop() { const n = real.now(); if (!held) tick(Math.min(50, n - last)); last = n; real.raf(loop); }
  real.raf(loop);
  window.__film = { hold() { held = true; hold(); }, step(ms) { const k = Math.max(1, Math.ceil(ms / 16)); for (let i = 0; i < k; i++) tick(ms / k); } };
})();`;

// ---- the package, served as it is
const TYPES = { ".html": "text/html", ".css": "text/css", ".mjs": "text/javascript", ".json": "application/json" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const file = normalize(join(PKG, path === "/" ? "index.html" : path));
  if (!file.startsWith(PKG) || !existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] || "application/octet-stream",
    "cache-control": "no-store",
  });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const profile = mkdtempSync(join(tmpdir(), "five-film-"));
const proc = spawn(CHROME, ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], {
  stdio: ["ignore", "ignore", "pipe"],
});
let closed = false;
async function shutdown() {
  if (closed) return;
  closed = true;
  const gone = new Promise((r) => proc.once("exit", r));
  proc.kill();
  await Promise.race([gone, sleep(3000)]);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  server.close();
}
process.on("uncaughtException", async (e) => {
  console.error(e);
  await shutdown();
  process.exit(1);
});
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
const events = [];
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  const w = msg.id && waiting.get(msg.id);
  if (w) {
    waiting.delete(msg.id);
    if (msg.error) w.reject(new Error(JSON.stringify(msg.error)));
    else w.resolve(msg.result);
  } else if (msg.method) events.forEach((f) => f(msg));
});
const send = (method, params = {}, sessionId) =>
  new Promise((res, rej) => {
    waiting.set(++next, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: next, method, params, sessionId }));
  });

const errors = [];
for (const mo of MOMENTS) {
  if (ONLY && !ONLY.includes(mo.name)) continue;
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  events.push((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown")
      errors.push(
        `${mo.name}: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`,
      );
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
      errors.push(`${mo.name}: console: ${msg.params.args.map((a) => a.description || a.value).join(" ")}`);
  });
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 1.5, mobile: true });
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: mo.look }] });
  const values = {
    settings: Object.assign({ at: 1, seen: true, zoomTold: true }, mo.settings || {}),
    game: { at: 1, g: mo.game ? M.snapshot(mo.game) : null },
    recent: Object.assign({ at: 1 }, mo.recent || { list: [] }),
  };
  const sets = Object.entries(values)
    .map(([k, v]) => `localStorage.setItem("five-in-a-row/${k}", ${JSON.stringify(JSON.stringify(v))});`)
    .join("");
  await call("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { localStorage.clear(); ${sets} } catch (e) {}\n${mo.held ? "window.__filmHeld = true;" : ""}${CLOCK}`,
  });
  const loaded = new Promise((res) => {
    const f = (msg) => {
      if (msg.sessionId !== sessionId || msg.method !== "Page.loadEventFired") return;
      events.splice(events.indexOf(f), 1);
      res();
    };
    events.push(f);
  });
  await call("Page.navigate", { url: `${ORIGIN}/index.html${mo.hash}` });
  await loaded;
  const run = (expression) => call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (mo.held) await sleep(500);
  else {
    await sleep(900);
    await run("window.__film.hold()");
  }
  if (mo.first) await run(mo.first);
  if (mo.realWait) await sleep(mo.realWait);
  let k = 0;
  for (const [js, ms] of mo.frames) {
    if (js) await run(js);
    if (mo.realWait && k === 0) await sleep(mo.realWait);
    if (ms) await run(`window.__film.step(${ms})`);
    await sleep(40);
    const r = await call("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, `${mo.name}-${String(++k).padStart(2, "0")}.png`), Buffer.from(r.data, "base64"));
  }
  await send("Target.closeTarget", { targetId });
}
await shutdown();
if (errors.length) console.error(errors.join("\n"));
console.log(`frames in ${OUT}`);
process.exit(errors.length ? 1 : 0);
