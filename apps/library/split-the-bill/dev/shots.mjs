// Development only (not shipped): screenshots of the main screens in a headless Chromium, and filmstrips of the
// moments that move (frames of one animation, slowed down ten times so each frame lands where it should).
//
//   CHROME=<chrome or chrome-headless-shell> node dev/shots.mjs --out <dir> [--only name,name] [--films]
//
// Without CHROME it uses Playwright's cached headless shell, if there is one. Nothing but Node 22 is needed: the
// built index.html is served from a small local web server and the browser is driven over the DevTools protocol.
// Every shot starts from saved values written into the browser's storage before the page loads (the made-up bills
// and names of sample.mjs), so the app itself has no way in. The browser is closed at the end, also after an error.

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sampleBills, sampleDrafts, samplePeople } from "./src/js/sample.mjs";

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : null;
};
const PAGE = join(dirname(fileURLToPath(import.meta.url)), "..", "index.html");
const CACHED = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);
const CHROME = process.env.CHROME || (existsSync(CACHED) ? CACHED : null);
const OUT = option("--out");
const ONLY = option("--only") ? option("--only").split(",") : null;
const FILMS = process.argv.includes("--films");
// --probe "<js expression>": printed for each shot after it is taken (measuring the layout).
const PROBE = option("--probe");
if (!CHROME || !OUT) {
  console.error("usage: CHROME=<chromium> node dev/shots.mjs --out <dir> [--only a,b] [--films]");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- made-up saved values
const SETTINGS = {
  lang: "auto",
  numberStyle: "auto",
  remember: true,
  people: 4,
  seeded: true,
  region: "SK",
  currency: "EUR",
  presets: [0, 10000, 12500, 15000],
  tip: 10000,
  tipOn: "beforeTax",
  rounding: "total",
  step: "1",
};
const drafts = sampleDrafts().map((d) => d.draft);
const pizza = { ...drafts[0], payer: null };
const pizzaPaid = drafts[0];
const lake = drafts[1];
const birthday = drafts[2];
const fresh = {
  ...pizza,
  amount: "",
  rounding: "none",
  tipRate: 10000,
  people: pizza.people.map((p) => ({ ...p, name: "" })),
};
const cents = { ...fresh, amount: "", tipRate: 0, people: fresh.people.slice(0, 3) };

const state = (draft, extra = {}) => ({
  settings: { ...SETTINGS, ...extra },
  draft,
  bills: sampleBills(),
  people: samplePeople(),
  next: 100,
});

const SHOTS = [
  { name: "01-bill-light", look: "light", draft: pizza, wait: 2600 },
  { name: "02-number-pad-light", look: "light", draft: pizza, run: `tap(".hero-amount")`, wait: 900 },
  {
    name: "03-by-items-light",
    look: "light",
    draft: lake,
    run: `document.querySelectorAll(".item")[2].scrollIntoView({ block: "start" }); scrollBy(0, -70)`,
    wait: 1200,
  },
  { name: "04-table-light", look: "light", draft: pizzaPaid, hash: "#/table", wait: 1750 },
  { name: "05-history-light", look: "light", draft: pizza, hash: "#/history", wait: 1400 },
  { name: "06-bill-dark", look: "dark", draft: pizza, wait: 2600 },
  {
    name: "07-by-shares-dark-sk",
    look: "dark",
    draft: birthday,
    lang: "sk",
    wait: 2600,
  },
  { name: "08-saved-bill-dark", look: "dark", draft: pizza, hash: "#/bill/b1", wait: 1800 },
  { name: "x-bill-text200", look: "light", draft: pizza, text: 200, wait: 2600 },
  { name: "x-pad-text200", look: "light", draft: pizza, text: 200, run: `tap(".hero-amount")`, wait: 900 },
  { name: "x-table-text200", look: "dark", draft: pizzaPaid, hash: "#/table", text: 200, wait: 2600 },
  { name: "x-history-dark", look: "dark", draft: pizza, hash: "#/history", wait: 1400 },
  { name: "x-settings-light", look: "light", draft: pizza, hash: "#/settings", wait: 900 },
  { name: "x-fresh-light", look: "light", draft: fresh, wait: 1200 },
  { name: "x-bill-reduced", look: "light", draft: pizza, reduce: true, wait: 600 },
  { name: "x-table-even-dark", look: "dark", draft: { ...fresh, amount: "86.40" }, hash: "#/table", wait: 1800 },
  { name: "x-landscape", look: "light", draft: pizza, size: [915, 412], wait: 2600 },
];

// Filmstrips: the page is loaded and set up, animations slowed ten times, then `act` runs and a frame is taken at
// each of `at` (ms of the animation's own time).
const FILMS_LIST = [
  {
    name: "film-print",
    look: "light",
    draft: fresh,
    setup: ``,
    act: `key("8")`,
    steps: [`key("6")`, `key(".")`, `key("4")`],
    at: [0, 120, 260],
    clip: [0, 0, 412, 520],
  },
  {
    name: "film-tear",
    look: "light",
    draft: { ...fresh, amount: "86.40" },
    setup: `tap(".hero-amount")`,
    act: `key("done")`,
    at: [0, 90, 180, 290, 420, 560, 720, 1000],
    clip: [0, 40, 412, 560],
  },
  {
    name: "film-tip",
    look: "light",
    draft: pizza,
    act: `chip("15%")`,
    at: [0, 70, 150, 240, 340, 460, 620, 900],
    clip: [0, 40, 412, 560],
  },
  {
    name: "film-pennies",
    look: "dark",
    draft: { ...cents, amount: "50" },
    setup: `tap(".hero-amount")`,
    act: `key("done")`,
    at: [0, 300, 700, 900, 1060, 1200, 1400, 1800],
    clip: [0, 40, 412, 600],
  },
  {
    name: "film-people",
    look: "light",
    draft: pizza,
    act: `tap('[aria-label="One more person"]')`,
    at: [0, 80, 160, 260, 380, 520, 700, 950],
    clip: [0, 40, 412, 760],
  },
  {
    name: "film-table",
    look: "light",
    draft: pizzaPaid,
    hash: "#/table",
    act: ``,
    at: [40, 200, 380, 600, 900, 1150, 1400, 1700],
    clip: [0, 0, 412, 700],
    load: true,
  },
  {
    name: "film-history",
    look: "light",
    draft: pizza,
    hash: "#/history",
    act: ``,
    at: [20, 120, 220, 330, 450, 600, 800],
    clip: [0, 0, 412, 600],
    load: true,
  },
  {
    name: "film-stamp",
    look: "light",
    draft: pizza,
    hash: "#/bill/b1",
    act: ``,
    at: [20, 160, 260, 360, 480, 640, 900, 1300],
    clip: [0, 0, 412, 640],
    load: true,
  },
];

// ---- the page, served as it is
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
const profile = mkdtempSync(join(tmpdir(), "split-shots-"));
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

// Helpers the actions use inside the page: tap a selector, press a pad key, pick a chip by its text.
const HELPERS = `
window.tap = (sel) => document.querySelector(sel).click();
window.key = (name) => {
  const keys = [...document.querySelectorAll(".key")];
  const k = name === "done" ? keys.find((x) => x.classList.contains("done"))
    : name === "." ? keys.find((x) => x.getAttribute("aria-label") === "Decimal mark")
    : keys.find((x) => x.textContent.trim() === name);
  k.click();
};
window.chip = (text) => [...document.querySelectorAll(".chip")].find((c) => c.textContent.trim() === text).click();
`;

const errors = [];

async function open(spec, { dpr = 2.625 } = {}) {
  const [width, height] = spec.size || [412, 915];
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  events.push((msg) => {
    if (msg.sessionId === sessionId && msg.method === "Runtime.exceptionThrown")
      errors.push(
        `${spec.name}: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`,
      );
  });
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Animation.enable");
  await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: true });
  await call("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: spec.look },
      { name: "prefers-reduced-motion", value: spec.reduce ? "reduce" : "no-preference" },
    ],
  });
  const saved = state(spec.draft, spec.lang ? { lang: spec.lang } : {});
  const text = spec.text || 100;
  await call("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { localStorage.clear(); localStorage.setItem("split-the-bill-v1", ${JSON.stringify(JSON.stringify(saved))}); } catch (e) {}
${HELPERS}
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
  const run = (expression) => call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  return {
    call,
    run,
    targetId,
    loaded,
    nav: () => call("Page.navigate", { url: `${ORIGIN}/index.html${spec.hash || "#/"}` }),
  };
}

try {
  if (!FILMS) {
    for (const shot of SHOTS) {
      if (ONLY && !ONLY.includes(shot.name)) continue;
      const page = await open(shot);
      await page.nav();
      await page.loaded;
      await sleep(500);
      if (shot.run) await page.run(shot.run);
      await sleep(shot.wait || 400);
      const r = await page.call("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(OUT, `${shot.name}.png`), Buffer.from(r.data, "base64"));
      if (PROBE) console.log(shot.name, JSON.stringify((await page.run(PROBE)).result.value));
      await send("Target.closeTarget", { targetId: page.targetId });
    }
  } else {
    const SLOW = 10;
    for (const film of FILMS_LIST) {
      if (ONLY && !ONLY.includes(film.name)) continue;
      const dir = join(OUT, film.name);
      mkdirSync(dir, { recursive: true });
      const page = await open(film, { dpr: 1.5 });
      const [x, y, w, hgt] = film.clip;
      const clip = { x, y, width: w, height: hgt, scale: 1 };
      const shoot = async (label) => {
        const r = await page.call("Page.captureScreenshot", { format: "png", clip });
        writeFileSync(join(dir, `${label}.png`), Buffer.from(r.data, "base64"));
      };
      if (film.load) {
        // The entrance itself: slow the page's animations before it loads.
        await page.call("Animation.setPlaybackRate", { playbackRate: 1 / SLOW });
        const t0 = Date.now();
        await page.nav();
        await page.loaded;
        for (const [n, t] of film.at.entries()) {
          await sleep(Math.max(0, t0 + 250 + t * SLOW - Date.now()));
          await shoot(`${String(n + 1).padStart(2, "0")}-${t}ms`);
        }
      } else {
        await page.nav();
        await page.loaded;
        await sleep(2600);
        if (film.setup) await page.run(film.setup);
        await sleep(700);
        await page.call("Animation.setPlaybackRate", { playbackRate: 1 / SLOW });
        if (film.steps) {
          // One frame after each key: the receipt printing as it is typed.
          await page.run(film.act);
          await sleep(1200);
          await shoot("01-key-1");
          for (const [n, step] of film.steps.entries()) {
            await page.run(step);
            await sleep(1200);
            await shoot(`${String(n + 2).padStart(2, "0")}-key-${n + 2}`);
          }
        } else {
          const t0 = Date.now();
          await page.run(film.act);
          for (const [n, t] of film.at.entries()) {
            await sleep(Math.max(0, t0 + t * SLOW - Date.now()));
            await shoot(`${String(n + 1).padStart(2, "0")}-${t}ms`);
          }
        }
      }
      await send("Target.closeTarget", { targetId: page.targetId });
    }
  }
} finally {
  await shutdown();
}
if (errors.length) console.error(errors.join("\n"));
console.log(`shots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
