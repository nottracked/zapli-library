// Development only (not shipped): screenshots of the screens in a headless Chromium, for looking at the layout in
// light and dark, at 200 % text and turned, for the listing, and filmstrips of the moving picture.
//
//   CHROME=<chrome or chrome-headless-shell> node dev/shots.mjs --out <dir> [--only name,name] [--film]
//
// Without CHROME it uses Playwright's cached headless shell, if there is one. Nothing but Node 22 is needed: index.html
// is served from a small local web server and the browser is driven over the DevTools protocol. Every shot starts
// from saved values written into the browser's storage before the page loads (the made-up favourites and recent
// conversions of sample.mjs, a pair and a typed value). --film also takes frame series of the picture filling and of
// a swap. The browser is closed at the end, also after an error.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sampleFavorites, sampleRecents } from "./src/js/sample.mjs";

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : null;
};
const PAGE = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"));
const CACHED = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);
const CHROME = process.env.CHROME || (existsSync(CACHED) ? CACHED : null);
const OUT = option("--out");
const ONLY = option("--only") ? option("--only").split(",") : null;
const FILM = process.argv.includes("--film");
const PROBE = option("--probe");
if (!CHROME || !OUT) {
  console.error("usage: CHROME=<chromium> node dev/shots.mjs --out <dir> [--only a,b] [--film]");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- saved values: settings, what each kind shows, and the sample favourites and recent conversions
function saved({ lang = "en", system = "metric", cat = "", pair = null, text = "", empty = false } = {}) {
  return {
    settings: { lang, system, numberStyle: "auto", sig: 6, sci: true, vibration: true, sound: false },
    state: { cat, pairs: pair ? { [cat]: pair } : {}, text: pair ? { [cat]: text } : {}, carried: {} },
    favorites: empty ? [] : sampleFavorites(),
    recents: empty ? [] : sampleRecents(),
    next: 100,
  };
}

const click = (selector) => `document.querySelector(${JSON.stringify(selector)}).click()`;
const keys = (list) => list.map((k) => click(`.key[data-key="${k}"]`)).join(";");

const SHOTS = [
  { name: "home-light", look: "light", values: saved() },
  { name: "home-first-light", look: "light", values: saved({ empty: true }) },
  { name: "home-light-cs", look: "light", size: [360, 740], values: saved({ lang: "cs" }) },
  {
    name: "cooking-large-cs",
    look: "dark",
    size: [360, 740],
    text: 200,
    hash: "#/c/cooking",
    values: saved({ lang: "cs", cat: "cooking", pair: ["tbspus", "ml"], text: "2" }),
    run: click(".side.from .unit-btn"),
  },
  { name: "home-dark-sk", look: "dark", values: saved({ lang: "sk" }) },
  { name: "home-us-dark", look: "dark", values: saved({ system: "us" }) },
  {
    name: "temperature-light",
    look: "light",
    hash: "#/c/temperature",
    values: saved({ cat: "temperature", pair: ["f", "c"], text: "70" }),
  },
  {
    name: "length-ftin-light",
    look: "light",
    hash: "#/c/length",
    values: saved({ cat: "length", pair: ["ftin", "cm"], text: "5|11" }),
  },
  {
    name: "cooking-dark",
    look: "dark",
    hash: "#/c/cooking",
    values: saved({ cat: "cooking", pair: ["cupus", "ml"], text: "1.5" }),
  },
  {
    name: "speed-light",
    look: "light",
    hash: "#/c/speed",
    values: saved({ cat: "speed", pair: ["kmh", "mph"], text: "100" }),
  },
  {
    name: "mass-dark-sk",
    look: "dark",
    hash: "#/c/mass",
    values: saved({ lang: "sk", cat: "mass", pair: ["kg", "lb"], text: "72.5" }),
  },
  {
    name: "data-light",
    look: "light",
    hash: "#/c/data",
    values: saved({ cat: "data", pair: ["gb", "gib"], text: "" }),
  },
  {
    name: "fuel-dark",
    look: "dark",
    hash: "#/c/fuel",
    values: saved({ cat: "fuel", pair: ["mpgus", "l100"], text: "34" }),
  },
  {
    name: "angle-light",
    look: "light",
    hash: "#/c/angle",
    values: saved({ cat: "angle", pair: ["deg", "rad"], text: "135" }),
  },
  {
    name: "picker-light",
    look: "light",
    hash: "#/c/length",
    values: saved({ cat: "length", pair: ["cm", "ftin"], text: "180" }),
    run: click(".side.to .unit-btn"),
  },
  {
    name: "all-units-dark",
    look: "dark",
    hash: "#/c/cooking",
    values: saved({ cat: "cooking", pair: ["cupus", "ml"], text: "1" }),
    run: click(".btn.all-units"),
  },
  {
    name: "info-light",
    look: "light",
    hash: "#/c/temperature",
    values: saved({ cat: "temperature", pair: ["f", "c"], text: "70" }),
    run: click(".btn.info"),
  },
  {
    name: "search-dark-sk",
    look: "dark",
    values: saved({ lang: "sk" }),
    run: `const i = document.getElementById("search"); i.value = "lyžica"; i.dispatchEvent(new Event("input"))`,
  },
  { name: "settings-light", look: "light", hash: "#/settings", values: saved() },
  { name: "home-text200", look: "light", text: 200, values: saved() },
  {
    name: "temperature-text200",
    look: "light",
    text: 200,
    hash: "#/c/temperature",
    values: saved({ cat: "temperature", pair: ["f", "c"], text: "70" }),
  },
  {
    name: "picker-text200-sk",
    look: "dark",
    text: 200,
    hash: "#/c/length",
    values: saved({ lang: "sk", cat: "length", pair: ["cm", "ftin"], text: "180" }),
    run: click(".side.from .unit-btn"),
  },
  { name: "home-landscape", look: "light", size: [915, 412], values: saved() },
  {
    name: "speed-landscape-dark",
    look: "dark",
    size: [915, 412],
    hash: "#/c/speed",
    values: saved({ cat: "speed", pair: ["mph", "kmh"], text: "65" }),
  },
  {
    name: "temperature-reduced",
    look: "light",
    reduced: true,
    hash: "#/c/temperature",
    values: saved({ cat: "temperature", pair: ["c", "f"], text: "" }),
    run: keys(["3", "7"]),
  },
];

// Frame series: what runs, then a screenshot every `every` ms (as fast as the browser allows), `count` of them.
const FILMS = [
  {
    name: "film-thermometer",
    look: "light",
    hash: "#/c/temperature",
    values: saved({ cat: "temperature", pair: ["c", "f"], text: "" }),
    steps: [{ run: keys(["clear"]), wait: 900 }, { run: keys(["3"]), wait: 60 }, { run: keys(["7"]) }],
    count: 8,
    every: 70,
  },
  {
    name: "film-jug",
    look: "dark",
    hash: "#/c/cooking",
    values: saved({ cat: "cooking", pair: ["cupus", "ml"], text: "" }),
    steps: [{ run: keys(["clear"]), wait: 900 }, { run: keys(["2"]) }],
    count: 8,
    every: 70,
  },
  {
    name: "film-swap",
    look: "light",
    hash: "#/c/speed",
    values: saved({ cat: "speed", pair: ["kmh", "mph"], text: "100" }),
    steps: [{ run: click(".btn.swap") }],
    count: 7,
    every: 50,
  },
  {
    name: "film-open",
    look: "light",
    values: saved(),
    steps: [{ run: click(".tile.big.kind-temperature") }],
    count: 7,
    every: 50,
  },
];

// ---- index.html, served as it is
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (path !== "/" && path !== "/index.html") {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
  res.end(readFileSync(PAGE));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

// ---- a minimal DevTools protocol client
const profile = mkdtempSync(join(tmpdir(), "units-shots-"));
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

const url = await new Promise((resolveUrl, reject) => {
  let err = "";
  proc.stderr.on("data", (d) => {
    err += d;
    const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolveUrl(m[1]);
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
  new Promise((ok, reject) => {
    waiting.set(++next, { resolve: ok, reject });
    ws.send(JSON.stringify({ id: next, method, params, sessionId }));
  });

const errors = [];

/** A fresh tab with the shot's size, look, text size and saved values, at its address. */
async function open(shot, scale = 2) {
  const [width, height] = shot.size || [412, 915];
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  events.push((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown")
      errors.push(
        `${shot.name}: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`,
      );
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
      errors.push(`${shot.name}: console: ${msg.params.args.map((a) => a.value || a.description).join(" ")}`);
  });
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true });
  await call("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: shot.look },
      { name: "prefers-reduced-motion", value: shot.reduced ? "reduce" : "no-preference" },
    ],
  });
  const text = shot.text || 100;
  await call("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { localStorage.clear(); localStorage.setItem("units-v1", ${JSON.stringify(JSON.stringify(shot.values))}); } catch (e) {}
new MutationObserver((m, o) => { if (!document.head) return; o.disconnect(); const s = document.createElement("style"); s.textContent = ":root{-webkit-text-size-adjust:${text}% !important}"; document.head.prepend(s); }).observe(document, { childList: true, subtree: true });`,
  });
  const loaded = new Promise((done) => {
    const f = (msg) => {
      if (msg.sessionId !== sessionId || msg.method !== "Page.loadEventFired") return;
      events.splice(events.indexOf(f), 1);
      done();
    };
    events.push(f);
  });
  await call("Page.navigate", { url: `${ORIGIN}/index.html${shot.hash || "#/"}` });
  await loaded;
  await sleep(900);
  const run = (expression) => call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  const shoot = async (file) => {
    const r = await call("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, file), Buffer.from(r.data, "base64"));
  };
  return { targetId, run, shoot };
}

try {
  for (const shot of SHOTS) {
    if (ONLY && !ONLY.includes(shot.name)) continue;
    const tab = await open(shot);
    if (shot.run) {
      await tab.run(shot.run);
      await sleep(shot.wait || 900);
    }
    if (PROBE) console.log(shot.name, JSON.stringify((await tab.run(PROBE)).result.value));
    await tab.shoot(`${shot.name}.png`);
    await send("Target.closeTarget", { targetId: tab.targetId });
  }
  if (FILM) {
    for (const film of FILMS) {
      if (ONLY && !ONLY.includes(film.name)) continue;
      const tab = await open(film, 1);
      const started = Date.now();
      const times = [];
      for (const step of film.steps) {
        await tab.run(step.run);
        if (step.wait) await sleep(step.wait);
      }
      const t0 = Date.now();
      for (let i = 0; i < film.count; i++) {
        await tab.shoot(`${film.name}-${i + 1}.png`);
        times.push(Date.now() - t0);
        await sleep(film.every);
      }
      console.log(`${film.name}: frames at ${times.join(", ")} ms after the last step (${Date.now() - started} ms)`);
      await send("Target.closeTarget", { targetId: tab.targetId });
    }
  }
} finally {
  await shutdown();
}
if (errors.length) console.error(errors.join("\n"));
console.log(`shots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
