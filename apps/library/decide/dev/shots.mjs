// Development only (not shipped): screenshots of the main screens in a headless Chromium, for looking at the layout
// in light and dark, at 200 % text and turned, and for the listing; with --film, frames across a spin, a throw and
// a flip instead.
//
//   CHROME=<chrome or chrome-headless-shell> node dev/shots.mjs --out <dir> [--only name,name] [--film]
//     [--shelf <dir>]
//
// Without CHROME it uses Playwright's cached headless shell, if there is one. Nothing but Node 22 is needed: the
// package is served from a small local web server and the browser is driven over the DevTools protocol. Every shot
// starts from saved values written into localStorage before the page loads (fictional wheels, names and results), so
// the app itself has no way in. WebGL runs on the browser's software renderer. --shelf names a folder holding the
// library shelf's files as <name>@<version>/<file> (three@0.160.0/build/three.min.js): the page's request for the
// shelf address is answered from there, so the shots need no network; without it the browser loads the address.
// A film runs the page on a clock of its own (animation frames and performance.now), stepped to each frame's time,
// so every frame shows the moment asked for however slowly the software renderer draws. The browser is closed at
// the end, also after an error.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { STARTERS } from "../package/js/tools/starters.mjs";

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
const SHELF = option("--shelf");
const FILM = process.argv.includes("--film");
if (!CHROME || !OUT) {
  console.error("usage: CHROME=<chromium> node dev/shots.mjs --out <dir> [--only a,b]");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- fictional saved values
const wheel = (id, s, extra = {}) =>
  Object.assign(
    { id, name: s.name, palette: s.palette, auto: false, wins: {}, drawn: [] },
    { options: s.options.map((label) => ({ label, weight: 1, out: false })) },
    extra,
  );
function wheelsFor(lang) {
  const [yes, eat, first, chores] = STARTERS[lang];
  const movie =
    lang === "sk"
      ? {
          name: "Filmový večer",
          palette: 0,
          options: ["Komédia", "Detektívka", "Dokument", "Animák", "Starý film", "Niečo nové", "Muzikál"],
        }
      : {
          name: "Movie night",
          palette: 0,
          options: ["Comedy", "Thriller", "Documentary", "Animated", "An old classic", "Something new", "Musical"],
        };
  const m = wheel("wmovie", movie, { wins: { [movie.options[0]]: 3, [movie.options[3]]: 2 } });
  m.options[0].weight = 2;
  return {
    list: [m, wheel("weat", eat), wheel("wyes", yes), wheel("wfirst", first), wheel("wchores", chores)],
    current: "wmovie",
  };
}
const NAMES = ["Ana", "Boris", "Cyril", "Dana", "Emil", "Filip", "Gréta", "Hana", "Ivan", "Jana"];
const names = {
  lists: [
    { id: "wbook", name: "Book club", names: NAMES },
    { id: "wkids", name: "Kids", names: ["Mia", "Leo", "Ema"] },
  ],
  current: "wbook",
};
const namesSk = { lists: [{ id: "wbook", name: "Knižný klub", names: NAMES }], current: "wbook" };
const now = Date.now();
const H = 3600000;
const history = {
  list: [
    { at: now - 0.2 * H, tool: "wheel", title: "Movie night", text: "Comedy", detail: "" },
    {
      at: now - 0.5 * H,
      tool: "teams",
      title: "Book club",
      text: "3 teams",
      detail: "Team 1: Ana, Emil, Jana, Cyril\nTeam 2: Boris, Hana, Filip\nTeam 3: Dana, Gréta, Ivan",
    },
    { at: now - 1 * H, tool: "dice", title: "2d6", text: "9", detail: "4 + 5" },
    { at: now - 1.2 * H, tool: "coin", title: "Coin", text: "Heads", detail: "" },
    { at: now - 26 * H, tool: "wheel", title: "Movie night", text: "Animated", detail: "" },
    { at: now - 27 * H, tool: "wheel", title: "Movie night", text: "Comedy", detail: "" },
    { at: now - 28 * H, tool: "number", title: "1–100", text: "42", detail: "" },
    { at: now - 29 * H, tool: "pick", title: "Book club", text: "Hana", detail: "" },
  ],
};
const tools = {
  dice: { count: 3, sides: 6, add: 0, values: [6, 3, 5], held: [true, false, false], sums: [14, 9, 11, 7] },
  coin: { heads: 7, tails: 5, last: "heads", streak: 3 },
  number: { min: 1, max: 100, count: 1, unique: true, last: [] },
  names: { mode: "teams", pick: 1, hat: false, picked: [], hatList: "", by: "count", teams: 3, size: 3 },
};
const base = (lang = "en") => ({
  settings: { starters: true, seen: true, spin: "short", ui: lang === "sk" ? "sk" : "auto" },
  wheels: wheelsFor(lang),
  names: lang === "sk" ? namesSk : names,
  tools,
  history,
});

const SPIN = `document.getElementById("btn-spin").click()`;
const SHOTS = [
  { name: "wheel-light", look: "light", hash: "#/", run: SPIN, wait: 3900 },
  { name: "wheel-dark", look: "dark", hash: "#/", run: SPIN, wait: 3900 },
  { name: "wheel-first-light", look: "light", hash: "#/", values: { settings: { starters: true, seen: false } } },
  { name: "wheel-dark-sk", look: "dark", hash: "#/", lang: "sk", run: SPIN, wait: 3900 },
  { name: "editor-light", look: "light", hash: "#/", run: `document.getElementById("btn-edit-wheel").click()` },
  { name: "wheels-dark", look: "dark", hash: "#/", run: `document.getElementById("btn-wheels").click()` },
  { name: "dice-light", look: "light", hash: "#/dice", wait: 1500 },
  {
    name: "dice-dark",
    look: "dark",
    hash: "#/dice",
    run: `document.querySelectorAll("#dice-sides .chip")[5].click(); document.getElementById("btn-roll").click()`,
    wait: 2400,
  },
  { name: "coin-light", look: "light", hash: "#/coin", wait: 1500 },
  {
    name: "coin-flip-dark",
    look: "dark",
    hash: "#/coin",
    run: `setTimeout(() => document.getElementById("btn-flip").click(), 900)`,
    wait: 1350,
  },
  {
    name: "number-dark",
    look: "dark",
    hash: "#/number",
    run: `document.getElementById("btn-draw-number").click()`,
    wait: 1200,
  },
  {
    name: "names-light",
    look: "light",
    hash: "#/names",
    run: `document.getElementById("btn-names-go").click()`,
    wait: 2000,
  },
  // Mid-way through the reveals that run on the page's own animations.
  {
    name: "number-rolling",
    look: "light",
    hash: "#/number",
    values: { tools: Object.assign({}, tools, { number: { min: 1, max: 1000, count: 3, unique: true, last: [] } }) },
    run: `document.getElementById("btn-draw-number").click()`,
    wait: 380,
  },
  {
    name: "names-dealing",
    look: "light",
    hash: "#/names",
    run: `document.getElementById("btn-names-go").click()`,
    wait: 520,
  },
  {
    name: "names-pick-dark-sk",
    look: "dark",
    hash: "#/names",
    lang: "sk",
    run: `document.querySelector('input[name="namesMode"][value="pick"]').click(); document.getElementById("btn-names-go").click()`,
    wait: 1500,
  },
  { name: "history-light", look: "light", hash: "#/history" },
  {
    name: "big-light",
    look: "light",
    hash: "#/",
    run: SPIN,
    wait: 3900,
    after: `document.getElementById("wheel-result-main").click()`,
  },
  { name: "settings-dark", look: "dark", hash: "#/", run: `document.querySelector(".js-settings").click()` },
  { name: "help-light", look: "light", hash: "#/", run: `document.getElementById("btn-first-help").click()` },
  { name: "wheel-text200", look: "light", hash: "#/", text: 200, run: SPIN, wait: 3900 },
  { name: "dice-text200", look: "light", hash: "#/dice", text: 200, wait: 1500 },
  {
    name: "names-text200-sk",
    look: "light",
    hash: "#/names",
    text: 200,
    lang: "sk",
    run: `document.getElementById("btn-names-go").click()`,
    wait: 2000,
  },
  {
    name: "editor-text200",
    look: "dark",
    hash: "#/",
    text: 200,
    run: `document.getElementById("btn-edit-wheel").click()`,
  },
  { name: "wheel-landscape", look: "light", hash: "#/", size: [915, 412], run: SPIN, wait: 3900 },
  { name: "dice-landscape-dark", look: "dark", hash: "#/dice", size: [915, 412], wait: 1500 },
  // Films: frames at the times given (ms after the action), cut to the elements named.
  {
    name: "film-wheel",
    look: "light",
    hash: "#/",
    film: {
      run: SPIN,
      at: [0, 200, 600, 1300, 2100, 2700, 3050, 3350],
      clip: ["#wheel-stage", "#wheel-result"],
    },
  },
  {
    name: "film-dice",
    look: "light",
    hash: "#/dice",
    film: {
      run: `document.getElementById("btn-roll").click()`,
      at: [0, 140, 300, 470, 650, 860, 1100, 1450],
      clip: ["#dice-stage", "#dice-sum"],
    },
  },
  {
    name: "film-dice20-dark",
    look: "dark",
    hash: "#/dice",
    values: {
      tools: Object.assign({}, tools, { dice: { count: 4, sides: 20, add: 0, values: [], held: [], sums: [] } }),
    },
    film: {
      run: `document.getElementById("btn-roll").click()`,
      at: [0, 150, 320, 500, 700, 950, 1200, 1500],
      clip: ["#dice-stage", "#dice-sum"],
    },
  },
  {
    name: "film-coin",
    look: "light",
    hash: "#/coin",
    film: {
      run: `document.getElementById("btn-flip").click()`,
      at: [0, 120, 300, 480, 680, 860, 1050, 1450],
      clip: ["#coin-stage", "#coin-result"],
    },
  },
];

/** The page's own clock for a film: frames run only when the film steps it. */
const FILM_CLOCK = `(() => {
  let now = 0;
  let queue = [];
  performance.now = () => now;
  window.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
  window.cancelAnimationFrame = () => {};
  window.__film = {
    advance(ms) {
      const end = now + ms;
      while (now < end - 0.01) {
        now = Math.min(end, now + 1000 / 60);
        const run = queue;
        queue = [];
        for (const f of run) f(now);
      }
      return now;
    },
  };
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

// ---- a minimal DevTools protocol client
const profile = mkdtempSync(join(tmpdir(), "decide-shots-"));
const proc = spawn(
  CHROME,
  [
    "--headless",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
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
try {
  for (const shot of SHOTS) {
    if (ONLY && !ONLY.includes(shot.name)) continue;
    if (Boolean(shot.film) !== FILM) continue;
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
    if (SHELF) {
      // Answer the shelf address from the local folder.
      events.push(async (msg) => {
        if (msg.sessionId !== sessionId || msg.method !== "Fetch.requestPaused") return;
        const { requestId, request } = msg.params;
        const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/(.+)$/.exec(request.url);
        const file = m ? normalize(join(resolve(SHELF), m[1])) : null;
        if (!file || !file.startsWith(resolve(SHELF)) || !existsSync(file)) {
          await call("Fetch.failRequest", { requestId, errorReason: "Failed" });
          return;
        }
        await call("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          // The page asks with crossorigin="anonymous" (it checks the file's integrity), so the answer allows it.
          responseHeaders: [
            { name: "content-type", value: "text/javascript" },
            { name: "access-control-allow-origin", value: "*" },
          ],
          body: readFileSync(file).toString("base64"),
        });
      });
      await call("Fetch.enable", { patterns: [{ urlPattern: "https://cdn.jsdelivr.net/*" }] });
    }
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
    await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: shot.look }] });
    const values = Object.assign(base(shot.lang), shot.values || {});
    const sets = Object.entries(values)
      .map(
        ([k, v]) =>
          `localStorage.setItem("decide/${k}", ${JSON.stringify(JSON.stringify(Object.assign({ at: 1 }, v)))});`,
      )
      .join("");
    const text = shot.text || 100;
    await call("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { localStorage.clear(); ${sets} } catch (e) {}
new MutationObserver((m, o) => { if (!document.head) return; o.disconnect(); const s = document.createElement("style"); s.textContent = ":root{-webkit-text-size-adjust:${text}% !important}"; document.head.prepend(s); }).observe(document, { childList: true, subtree: true });
${shot.film ? FILM_CLOCK : ""}`,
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
    if (shot.film) {
      // Let the page settle on its clock (three.js loads, the 3D stages appear), then step through the moment.
      await sleep(1500);
      await run(`__film.advance(400)`);
      await sleep(300);
      await run(`__film.advance(100)`);
      const box = await run(`(() => {
        const r = ${JSON.stringify(shot.film.clip)}.map((s) => document.querySelector(s).getBoundingClientRect());
        const x = Math.max(0, Math.min(...r.map((b) => b.left)) - 8);
        const y = Math.max(0, Math.min(...r.map((b) => b.top)) - 8);
        return { x, y, width: Math.max(...r.map((b) => b.right)) + 8 - x, height: Math.max(...r.map((b) => b.bottom)) + 8 - y, scale: 1 };
      })()`);
      const clip = box.result.value;
      await run(shot.film.run);
      let at = 0;
      for (let i = 0; i < shot.film.at.length; i++) {
        await run(`__film.advance(${shot.film.at[i] - at})`);
        at = shot.film.at[i];
        await sleep(120);
        const r = await call("Page.captureScreenshot", { format: "png", clip });
        writeFileSync(
          join(OUT, `${shot.name}-${String(i + 1).padStart(2, "0")}-${at}ms.png`),
          Buffer.from(r.data, "base64"),
        );
      }
      await send("Target.closeTarget", { targetId });
      continue;
    }
    if (shot.run) await run(shot.run);
    await sleep(shot.wait || 400);
    if (shot.after) {
      await run(shot.after);
      await sleep(400);
    }
    const r = await call("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, `${shot.name}.png`), Buffer.from(r.data, "base64"));
    await send("Target.closeTarget", { targetId });
  }
} finally {
  await shutdown();
}
if (errors.length) console.error(errors.join("\n"));
console.log(`shots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
