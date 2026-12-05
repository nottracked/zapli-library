// Development only (not shipped): screenshots of the main screens in a headless Chromium, for looking at the layout
// in light and dark, at 200 % text and turned.
//
//   CHROME=<chrome or chrome-headless-shell> node dev/shots.mjs --out <dir> [--only name,name]
//
// Without CHROME it uses Playwright's cached headless shell, if there is one. Nothing but Node 22 is needed: the
// package is served from a small local web server and the browser is driven over the DevTools protocol. Every shot
// starts from saved values written into localStorage before the page loads (games made with the game's own code),
// so the app itself has no way in. The browser is closed at the end, also after an error.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../package/js/game/match.mjs";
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
  console.error("usage: CHROME=<chromium> node dev/shots.mjs --out <dir> [--only a,b]");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- saved games for the shots
function played(o, plies, levels = [1, 1]) {
  const g = M.createGame(Object.assign({ started: 1000 }, o));
  for (let k = 0; k < plies && !g.result; k++) {
    const r = answer(M.aiRequest(g, levels[k % 2], 50 + k));
    M.play(g, r.move);
  }
  return g;
}
const mid = played({ mode: "ai", level: 1, n: 15, human: 1 }, 18);
if (M.actor(mid) !== "human") M.play(mid, answer(M.aiRequest(mid, 1, 9)).move);
const big = played({ mode: "duo", n: 19, rule: "renju" }, 26);
function finished() {
  for (let seed = 0; seed < 40; seed++) {
    const g = played({ mode: "ai", level: 0, n: 15, human: 1, started: 2000 + seed }, 120, [2, 0]);
    if (g.result && g.result.winner === 1) return g;
  }
  return mid;
}
const won = finished();
const stats = {
  levels: [
    { played: 6, won: 5, lost: 1, drawn: 0, streak: 3, best: 4, fastest: 9, clean: 3 },
    { played: 12, won: 7, lost: 4, drawn: 1, streak: 1, best: 3, fastest: 11, clean: 2 },
    { played: 3, won: 1, lost: 2, drawn: 0, streak: 0, best: 1, fastest: 17, clean: 0 },
    {},
  ],
  duo: { played: 4, black: 2, white: 1, drawn: 1 },
};
const recent = { list: [{ at: Date.now() - 86400000, snap: M.snapshot(won), winner: 1 }] };

const SHOTS = [
  { name: "home-light", look: "light", hash: "#/", wait: 4200 },
  { name: "home-dark-sk", look: "dark", hash: "#/", settings: { ui: "sk", seen: true }, game: mid },
  { name: "play-light", look: "light", hash: "#/play", game: mid, settings: { seen: true, zoomTold: true } },
  { name: "play-preview", look: "light", hash: "#/play", game: mid, settings: { seen: true }, tap: true },
  {
    name: "play-paper-dark",
    look: "dark",
    hash: "#/play",
    game: big,
    settings: { style: "paper", seen: true, zoomTold: true },
  },
  { name: "win-light", look: "light", hash: "#/play", game: won, settings: { seen: true }, wait: 1800 },
  { name: "win-dark", look: "dark", hash: "#/play", game: won, settings: { seen: true }, wait: 1800 },
  { name: "play-dark", look: "dark", hash: "#/play", game: mid, settings: { seen: true, zoomTold: true } },
  { name: "home-dark", look: "dark", hash: "#/", settings: { seen: true }, wait: 4200 },
  { name: "play-paper-light", look: "light", hash: "#/play", game: mid, settings: { style: "paper", seen: true } },
  { name: "newgame-light", look: "light", hash: "#/", click: "btn-options", settings: { seen: true } },
  { name: "settings-dark", look: "dark", hash: "#/", click: "btn-settings", settings: { seen: true } },
  { name: "settings-light", look: "light", hash: "#/", click: "btn-settings", settings: { seen: true } },
  {
    name: "settings-text200-dark",
    look: "dark",
    hash: "#/",
    click: "btn-settings",
    text: 200,
    settings: { seen: true },
  },
  { name: "stats-light", look: "light", hash: "#/", click: "btn-stats", settings: { seen: true }, stats, recent },
  { name: "puzzle-light", look: "light", hash: "#/puzzle/7", settings: { seen: true } },
  { name: "puzzles-dark", look: "dark", hash: "#/puzzles", settings: { seen: true } },
  { name: "help-light", look: "light", hash: "#/", click: "btn-help", text: 200 },
  { name: "home-text200", look: "light", hash: "#/", text: 200, game: mid },
  { name: "play-text200", look: "light", hash: "#/play", game: mid, text: 200, settings: { seen: true }, tap: true },
  { name: "newgame-text200-sk", look: "light", hash: "#/", click: "btn-options", text: 200, settings: { ui: "sk" } },
  {
    name: "play-landscape",
    look: "light",
    hash: "#/play",
    game: mid,
    size: [915, 412],
    settings: { seen: true, zoomTold: true },
  },
  {
    name: "play-landscape-dark",
    look: "dark",
    hash: "#/play",
    game: big,
    size: [915, 412],
    settings: { seen: true, zoomTold: true },
  },
];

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

// ---- a minimal DevTools protocol client
const profile = mkdtempSync(join(tmpdir(), "five-shots-"));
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

const url = await new Promise((resolve, reject) => {
  let err = "";
  proc.stderr.on("data", (d) => {
    err += d;
    const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  proc.on("exit", (code) => reject(new Error(`Chromium exited (${code}): ${err}`)));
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
  new Promise((resolve, reject) => {
    waiting.set(++next, { resolve, reject });
    ws.send(JSON.stringify({ id: next, method, params, sessionId }));
  });

const errors = [];
for (const shot of SHOTS) {
  if (ONLY && !ONLY.includes(shot.name)) continue;
  const [width, height] = shot.size || [412, 915];
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  events.push((msg) => {
    if (msg.sessionId === sessionId && msg.method === "Runtime.exceptionThrown")
      errors.push(
        `${shot.name}: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`,
      );
  });
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1.5, mobile: true });
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: shot.look }] });
  const values = {
    settings: Object.assign({ at: 1 }, shot.settings || {}),
    game: { at: 1, g: shot.game ? M.snapshot(shot.game) : null },
    stats: Object.assign({ at: 1 }, shot.stats || {}),
    recent: Object.assign({ at: 1 }, shot.recent || { list: [] }),
  };
  const sets = Object.entries(values)
    .map(([k, v]) => `localStorage.setItem("five-in-a-row/${k}", ${JSON.stringify(JSON.stringify(v))});`)
    .join("");
  const text = shot.text || 100;
  await call("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { localStorage.clear(); ${sets} } catch (e) {}
new MutationObserver((m, o) => { if (!document.head) return; o.disconnect(); const s = document.createElement("style"); s.textContent = ":root{-webkit-text-size-adjust:${text}% !important}"; document.head.prepend(s); }).observe(document, { childList: true, subtree: true });`,
  });
  const loaded = new Promise((resolve) => {
    const f = (msg) => {
      if (msg.sessionId !== sessionId || msg.method !== "Page.loadEventFired") return;
      events.splice(events.indexOf(f), 1);
      resolve();
    };
    events.push(f);
  });
  await call("Page.navigate", { url: `${ORIGIN}/index.html${shot.hash}` });
  await loaded;
  await sleep(700);
  const run = (expression) => call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (shot.click) {
    await run(`document.getElementById(${JSON.stringify(shot.click)}).click()`);
    await sleep(400);
  }
  if (shot.tap) {
    // A preview on an empty point near the middle, through the board's own grid of buttons.
    await run(`(() => { const cells = document.getElementById("cells").children; const n = Math.round(Math.sqrt(cells.length));
      for (const d of [0, 1, 2, 3]) { const i = (Math.floor(n / 2) + d) * n + Math.floor(n / 2) + d; if (/empty/.test(cells[i].getAttribute("aria-label"))) { cells[i].click(); return; } } })()`);
    await sleep(400);
  }
  await sleep(shot.wait || 300);
  const r = await call("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, `${shot.name}.png`), Buffer.from(r.data, "base64"));
  await send("Target.closeTarget", { targetId });
}
await shutdown();
if (errors.length) console.error(errors.join("\n"));
console.log(`shots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
