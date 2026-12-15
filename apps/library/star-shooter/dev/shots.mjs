// Screenshots of the page in a headless Chromium (Playwright's cached headless shell, or any Chrome named in CHROME),
// driven over the DevTools protocol with nothing but Node: the start screen, sectors, hangar, almanac, play mid-wave
// and mid-boss, pause, a result, settings and How to play, in light and dark, at 100 % and 200 % text, upright and
// sideways, in English, Slovak and Czech. It reports script errors, anything wider than the screen, switches and choices
// under 48 × 48 px and button labels on more than two lines, and always closes the browser. Not a check: the device
// run is the real test.
//
// With --film it films the moments that move instead, a folder of frames each: a great creature breaking apart (full
// and calm), the tide, a busy wave. The runs come from the bot (dev/bot.mjs) as a saved run the page resumes, and the
// page's clock runs slower (only in this script) so the frames spread across the moment.
// Run: node dev/shots.mjs --out <dir> [--only <name,name>] [--film]

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRun, step, drainEvents, snapshot, nextSector } from "../package/js/game/sim.mjs";
import { makeBot } from "./bot.mjs";

const option = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const PKG = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", "package"));
const OUT = resolve(option("--out") || join(tmpdir(), "star-shooter-shots"));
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

// ---- fictional progress and saved runs from the bot

const now = new Date();
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysBack = (n) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
const ALM = [
  "wisp",
  "glintfin",
  "jelly",
  "puffball",
  "eel",
  "sporepod",
  "thornback",
  "shellback",
  "bellmother",
  "coilwyrm",
  "fan",
  "lance",
  "seeker",
  "ward",
  "mend",
  "charge",
  "shard",
  "rock",
  "current",
];
const SEED = {
  progress: {
    bank: 1340,
    levels: { hull: 1, magnet: 1, charge: 0, power: 0, ward: 1, wisp: 0, prospect: 0 },
    reached: 2,
    sectors: [
      { cleared: true, best: 48210 },
      { cleared: true, best: 61390 },
      { cleared: false, best: 0 },
      { cleared: false, best: 0 },
      { cleared: false, best: 0 },
    ],
    best: {
      campaign: { easy: 0, normal: 96450, hard: 0 },
      endless: { easy: 0, normal: 74210, hard: 0 },
      endlessTime: { easy: 0, normal: 412, hard: 0 },
      daily: 58300,
    },
    days: { [daysBack(1)]: { best: 58300, runs: 3, done: true }, [daysBack(2)]: { best: 41120, runs: 1, done: false } },
    almanac: Object.fromEntries(ALM.map((k, i) => [k, { n: 3 + i * 7, at: daysBack(9 - (i % 9)) }])),
    campaigns: 0,
  },
  stats: {
    runs: 17,
    seconds: 9420,
    kills: 2318,
    bosses: 6,
    shards: 3110,
    hits: 41,
    tides: 22,
    bestChain: 64,
    sectors: 7,
    pickups: 96,
    cancels: 1840,
  },
};

/** A run played by the bot until test(sim) holds: its snapshot. */
function moment(opts, test, limit = 60 * 900) {
  const sim = createRun(opts);
  const bot = makeBot({ seed: 3 });
  for (let i = 0; i < limit; i++) {
    if (sim.phase === "clear") nextSector(sim);
    if (test(sim)) return snapshot(sim);
    step(sim, bot(sim));
    drainEvents(sim);
  }
  throw new Error("no such moment");
}
/** The run 0.5 s before a boss falls. */
function beforeBossDown(opts) {
  const sim = createRun(opts);
  const bot = makeBot({ seed: 3 });
  const ring = [];
  for (let i = 0; i < 60 * 900; i++) {
    if (sim.phase === "clear") nextSector(sim);
    if (i % 6 === 0) {
      ring.push(snapshot(sim));
      if (ring.length > 6) ring.shift();
    }
    step(sim, bot(sim));
    if (drainEvents(sim).some((e) => e.type === "bossDown")) return ring[1];
  }
  throw new Error("the boss never fell");
}
const up = { hull: 1, magnet: 1, ward: 1 };
let cache = {};
const saved = (key, make) => {
  if (!cache[key]) cache[key] = make();
  return cache[key];
};
const midWave = () =>
  saved("wave", () =>
    moment(
      { mode: "campaign", diff: "normal", seed: 7, sector: 1, upgrades: up },
      (s) => s.phase === "waves" && s.waveI >= 5 && s.enemies.n >= 5 && s.shots.n >= 8,
    ),
  );
const midBoss = () =>
  saved("boss", () =>
    moment(
      { mode: "campaign", diff: "normal", seed: 7, sector: 3, upgrades: up },
      (s) => s.boss && !s.boss.entering && s.boss.ph >= 1 && s.shots.n >= 18,
    ),
  );
const tideMoment = () =>
  saved("tide", () => {
    const s = moment(
      { mode: "campaign", diff: "normal", seed: 9, sector: 0, upgrades: up },
      (x) => x.boss && !x.boss.entering && x.boss.ph >= 2 && x.shots.n >= 30,
    );
    s.ship.charge = 100;
    return s;
  });

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "star-shooter-shots-"));
  const proc = spawn(
    CHROME,
    [
      "--headless",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--enable-unsafe-swiftshader",
      "about:blank",
    ],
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
      width,
      height,
      text = 100,
      look = "light",
      lang = "en",
      fresh = false,
      extra = {},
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
      const seed = Object.assign({}, fresh ? {} : SEED, extra);
      const put = Object.entries(seed)
        .map(
          ([k, v]) =>
            `localStorage.setItem("star-shooter/${k}", ${JSON.stringify(JSON.stringify(Object.assign({ at: 1 }, v)))});`,
        )
        .join("");
      const st = JSON.stringify(Object.assign({ ui: lang, at: 1 }, settings));
      await call("Page.addScriptToEvaluateOnNewDocument", {
        source: `try { localStorage.clear(); localStorage.setItem("star-shooter/settings", ${JSON.stringify(st)}); ${put} } catch (e) {}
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
        async open(hash, wait = 900) {
          await call("Page.navigate", { url: `${ORIGIN}/index.html${hash}` });
          await sleep(wait);
        },
        async shot(name) {
          const r = await call("Page.captureScreenshot", { format: "png" });
          writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.data, "base64"));
          const wide = await evaluate(
            `Array.from(document.querySelectorAll("body *")).filter((e) => { const r = e.getBoundingClientRect(); return r.width && e.offsetParent !== null && r.right > innerWidth + 1 && getComputedStyle(e).position !== "fixed" && !e.closest(".hero"); }).slice(0, 5).map((e) => e.id || e.className || e.tagName).join(", ")`,
          );
          if (wide) errors.push(`${name}: wider than the screen: ${wide}`);
          const faults = await evaluate(`(() => {
  const out = [];
  for (const e of document.querySelectorAll("input")) {
    const r = e.getBoundingClientRect();
    if (e.offsetParent !== null && r.width && (r.width < 48 || r.height < 48)) out.push(\`\${e.id || e.name + "=" + e.value} is \${Math.round(r.width)} × \${Math.round(r.height)} px\`);
  }
  for (const b of document.querySelectorAll("button")) {
    const r = b.getBoundingClientRect();
    if (b.offsetParent !== null && r.width && (r.width < 47.5 || r.height < 47.5)) out.push(\`button \${b.id || b.className} is \${Math.round(r.width)} × \${Math.round(r.height)} px\`);
  }
  for (const b of document.querySelectorAll(".btn")) {
    if (b.offsetParent === null) continue;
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

function slowClock(k) {
  return `(() => {
  const k = ${k};
  const now = performance.now.bind(performance);
  const t0 = now();
  performance.now = () => t0 + (now() - t0) * k;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => raf((ts) => fn(t0 + (ts - t0) * k));
  const st = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...a) => st(fn, (ms || 0) / k, ...a);
})();`;
}

const click = (id) => `document.getElementById("${id}").click()`;
const resume = async (p) => {
  await p.evaluate(click("pause-resume"));
  await sleep(300);
};
const withRun = (snap, mode = "campaign") => ({ saved: { [mode]: { snap, day: snap.day } } });

const SCENES = [
  ["home-200-cs", { width: 360, height: 800, text: 200, lang: "cs" }, (p) => p.open("#/")],
  ["home-light", { width: 412, height: 915 }, (p) => p.open("#/", 1400)],
  ["home-dark", { width: 412, height: 915, look: "dark" }, (p) => p.open("#/", 1400)],
  ["home-first", { width: 412, height: 915, fresh: true }, (p) => p.open("#/", 1400)],
  ["sectors-light", { width: 412, height: 915 }, (p) => p.open("#/sectors", 1200)],
  ["hangar-dark", { width: 412, height: 915, look: "dark" }, (p) => p.open("#/hangar", 1200)],
  ["almanac-light", { width: 412, height: 915 }, (p) => p.open("#/almanac", 1200)],
  [
    "play-wave",
    { width: 412, height: 915, extra: withRun(midWave()) },
    async (p) => {
      await p.open("#/play/campaign");
      await resume(p);
      await sleep(700);
    },
  ],
  [
    "play-boss-dark",
    { width: 412, height: 915, look: "dark", extra: withRun(midBoss()) },
    async (p) => {
      await p.open("#/play/campaign");
      await resume(p);
      await sleep(500);
    },
  ],
  [
    "play-marker-lefty",
    { width: 412, height: 915, extra: withRun(midWave()), settings: { marker: true, left: true } },
    async (p) => {
      await p.open("#/play/campaign");
      await resume(p);
      await sleep(400);
    },
  ],
  ["play-start-200", { width: 412, height: 915, text: 200, fresh: true }, (p) => p.open("#/play/campaign/1", 1500)],
  [
    "play-landscape",
    { width: 915, height: 412, look: "dark", extra: withRun(midWave()) },
    async (p) => {
      await p.open("#/play/campaign");
      await resume(p);
      await sleep(400);
    },
  ],
  [
    "pause-200",
    { width: 412, height: 915, text: 200, extra: withRun(midWave()) },
    (p) => p.open("#/play/campaign", 1200),
  ],
  [
    "pause-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark", extra: withRun(midWave()) },
    (p) => p.open("#/play/campaign", 1200),
  ],
  [
    "settings-200",
    { width: 412, height: 915, text: 200 },
    async (p) => {
      await p.open("#/");
      await p.evaluate(click("btn-settings"));
      await sleep(400);
    },
  ],
  [
    "settings-200-cs",
    { width: 360, height: 800, text: 200, lang: "cs" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(click("btn-settings"));
      await sleep(400);
    },
  ],
  [
    "settings-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(click("btn-settings"));
      await sleep(300);
      await p.evaluate(`document.querySelector("#dlg-settings .sheet-body").scrollTop = 700`);
      await sleep(200);
    },
  ],
  [
    "help-dark",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(click("btn-help"));
      await sleep(400);
    },
  ],
  [
    "stats-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/");
      await p.evaluate(click("btn-stats"));
      await sleep(400);
    },
  ],
  ["home-200-sk", { width: 412, height: 915, text: 200, lang: "sk" }, (p) => p.open("#/", 1200)],
  [
    "sectors-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark" },
    (p) => p.open("#/sectors", 1200),
  ],
  ["hangar-200", { width: 412, height: 915, text: 200 }, (p) => p.open("#/hangar", 1200)],
  [
    "almanac-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark" },
    (p) => p.open("#/almanac", 1200),
  ],
  ["home-landscape", { width: 915, height: 412 }, (p) => p.open("#/", 1200)],
];

const bossFilm = (name, look, settings, slow) => [
  name,
  {
    width: 412,
    height: 915,
    look,
    slow,
    extra: withRun(
      saved("down", () => beforeBossDown({ mode: "campaign", diff: "normal", seed: 7, sector: 0, upgrades: up })),
    ),
    settings,
  },
  async (p) => {
    await p.open("#/play/campaign");
    await p.evaluate(click("pause-resume"));
  },
];

const FILMS = FILM
  ? [
      [...bossFilm("film-boss", "dark", {}, 0.3), [8, 260]],
      [...bossFilm("film-boss-calm", "dark", { effects: "calm" }, 0.3), [8, 260]],
      [
        "film-tide",
        { width: 412, height: 915, look: "dark", slow: 0.3, extra: withRun(tideMoment()) },
        async (p) => {
          await p.open("#/play/campaign");
          await p.evaluate(click("pause-resume"));
          await sleep(150);
          await p.evaluate(click("btn-tide"));
        },
        [8, 200],
      ],
      [
        "film-wave",
        { width: 412, height: 915, extra: withRun(midWave()) },
        async (p) => {
          await p.open("#/play/campaign");
          await p.evaluate(click("pause-resume"));
        },
        [8, 160],
      ],
      ["film-home", { width: 412, height: 915 }, (p) => p.open("#/", 300), [8, 300]],
    ]
  : [];

const browser = await launch();
const problems = [];
try {
  for (const [name, opts, run, [n, gap]] of FILMS) {
    if (ONLY && !ONLY.includes(name)) continue;
    const page = await browser.page(opts);
    await run(page);
    await page.film(name, n, gap);
    for (const e of page.errors) problems.push(`${name}: ${e}`);
    await page.close();
  }
  for (const [name, opts, run] of FILM ? [] : SCENES) {
    if (ONLY && !ONLY.includes(name)) continue;
    const page = await browser.page(opts);
    await run(page);
    await page.shot(name);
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
