// Screenshots of the page in a headless Chromium (Playwright's cached headless shell, or any Chrome named in CHROME),
// driven over the DevTools protocol with nothing but Node: the start screen, the level picker, play with the aim line,
// a game in progress, the calendar, a result, settings and How to play, in light and dark, at 100 % and 200 % text,
// upright and sideways, in English, Slovak and Czech. It reports script errors, any element wider than the screen, switches
// and choices under 48 × 48 px and button labels on more than two lines, and always closes the browser. Not a check:
// the integrator's device check is the real test.
//
// With --film it films the moments that move instead, a folder of frames each: the start screen's picture, a level
// starting, a big shot (many bubbles at once), clearing a level with its stars, losing one, and switching worlds in
// the level picker. The game states come from the bot (dev/bot.mjs) as a saved game the page resumes, and the page's
// clock runs slower (only in this script) so the frames spread across the moment.
// Run: node dev/shots.mjs --out <dir> [--only <name,name>] [--film]

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../package/js/game/game.mjs";
import * as H from "../package/js/game/hex.mjs";
import * as Rl from "../package/js/game/rules.mjs";
import { levelById } from "../package/js/game/levels.mjs";
import { choose } from "./bot.mjs";

const option = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const PKG = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", "package"));
const OUT = resolve(option("--out") || join(tmpdir(), "bubbles-shots"));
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

// Fictional progress: the first world mostly cleared, a few daily days, some statistics.
const now = new Date();
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const back = (n) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
const SEED = {
  progress: {
    levels: Object.fromEntries(
      [3, 3, 2, 3, 3, 1, 3, 2].map((stars, i) => [
        `1-${i + 1}`,
        { stars, best: 1800 + i * 240, cleared: true, fails: 0 },
      ]),
    ),
  },
  daily: {
    days: {
      [back(1)]: { best: 3120, stars: 2, cleared: true },
      [back(2)]: { best: 2860, stars: 3, cleared: true },
      [back(4)]: { best: 900, stars: 0, cleared: false },
    },
  },
  endless: { best: 18420, bestWave: 4, runs: 3 },
  stats: { popped: 1834, dropped: 912, bestDrop: 23, bestRun: 7, shots: 640, specials: 14, games: 21, seconds: 5400 },
};

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "bubbles-shots-"));
  const proc = spawn(
    CHROME,
    ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"],
    {
      stdio: ["ignore", "ignore", "pipe"],
    },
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
    async page({ width, height, text = 100, look = "light", lang = "en", fresh = false, extra = {}, slow = 1 }) {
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
            `localStorage.setItem("bubbles/${k}", ${JSON.stringify(JSON.stringify(Object.assign({ at: 1 }, v)))});`,
        )
        .join("");
      await call("Page.addScriptToEvaluateOnNewDocument", {
        source: `try { localStorage.clear(); localStorage.setItem("bubbles/settings", JSON.stringify({ ui: "${lang}", at: 1 })); ${put} } catch (e) {}
new MutationObserver((m, o) => { if (!document.head) return; o.disconnect(); const s = document.createElement("style"); s.textContent = ":root{-webkit-text-size-adjust:${text}% !important}"; document.head.prepend(s); }).observe(document, { childList: true, subtree: true });
${slow !== 1 ? slowClock(slow) : ""}`,
      });
      if (slow !== 1) {
        await call("Animation.enable");
        await call("Animation.setPlaybackRate", { playbackRate: slow });
      }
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
        async shot(name) {
          const r = await call("Page.captureScreenshot", { format: "png" });
          writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.data, "base64"));
          // Anything wider than the screen, or a word broken across lines, is a layout fault.
          const wide = await evaluate(
            `Array.from(document.querySelectorAll("body *")).filter((e) => { const r = e.getBoundingClientRect(); return r.width && e.offsetParent !== null && r.right > innerWidth + 1 && getComputedStyle(e).position !== "fixed"; }).slice(0, 5).map((e) => e.id || e.className || e.tagName).join(", ")`,
          );
          if (wide) errors.push(`${name}: wider than the screen: ${wide}`);
          // Every switch and choice is a touch target of at least 48 × 48 px, and no button's label takes more than
          // two lines.
          const faults = await evaluate(`(() => {
  const out = [];
  for (const e of document.querySelectorAll("input")) {
    const r = e.getBoundingClientRect();
    if (e.offsetParent !== null && r.width && (r.width < 48 || r.height < 48))
      out.push(\`\${e.id || e.name + "=" + e.value} is \${Math.round(r.width)} × \${Math.round(r.height)} px\`);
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
        /** `n` frames `gap` ms apart into OUT/<name>/01.png … */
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

// In the page: a touch at arena point (x, y) of the field, as pointer events.
const touch = (steps) => `(async () => {
  const st = document.getElementById("screen-play");
  const r = document.getElementById("field").getBoundingClientRect();
  const at = (x, y) => ({ clientX: r.left + (x * r.width) / 352, clientY: r.top + (y * r.height) / 600, pointerId: 7, pointerType: "touch", bubbles: true, isPrimary: true });
  for (const [type, x, y, wait] of ${JSON.stringify(steps)}) {
    st.dispatchEvent(new PointerEvent(type, at(x, y)));
    await new Promise((res) => setTimeout(res, wait || 30));
  }
})()`;
const shootAt = (x, y, wait = 700) =>
  touch([
    ["pointerdown", x, y, 40],
    ["pointermove", x, y, 40],
    ["pointerup", x, y, wait],
  ]);

const SCENES = [
  ["home-200-cs", { width: 360, height: 800, text: 200, lang: "cs" }, (p) => p.open("#/")],
  ["home-light", { width: 412, height: 915 }, async (p) => p.open("#/")],
  ["home-dark", { width: 412, height: 915, look: "dark" }, async (p) => p.open("#/")],
  ["home-first", { width: 412, height: 915, fresh: true }, async (p) => p.open("#/")],
  ["levels-light", { width: 412, height: 915 }, async (p) => p.open("#/levels/1")],
  [
    "play-aim-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/play/level/1-9");
      await sleep(2600);
      await p.evaluate(
        touch([
          ["pointerdown", 70, 200],
          ["pointermove", 60, 210, 400],
        ]),
      );
    },
  ],
  [
    "play-game-dark",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/play/level/3-8");
      await sleep(2600);
      await p.evaluate(shootAt(176, 120, 600));
      await p.evaluate(shootAt(40, 200, 600));
      await p.evaluate(shootAt(300, 160, 600));
      await p.evaluate(
        touch([
          ["pointerdown", 176, 560],
          ["pointermove", 150, 560, 350],
        ]),
      );
    },
  ],
  [
    "play-endless-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/play/endless");
      await sleep(2600);
      await p.evaluate(shootAt(120, 150, 120));
    },
  ],
  ["play-landscape", { width: 915, height: 412, look: "dark" }, async (p) => p.open("#/play/level/2-5")],
  [
    "calendar-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-calendar").click()`);
      await sleep(300);
    },
  ],
  [
    "result-light",
    {
      width: 412,
      height: 915,
      extra: {
        saved: {
          result: {
            hash: "#/play/level/1-9",
            at: Date.now(),
            info: {
              kind: "clear",
              title: "Field cleared!",
              stars: 3,
              figures: [
                ["resultScore", 4260],
                ["resultShots", 11],
                ["resultBest", 4260],
              ],
              note: "",
              next: "1-10",
            },
          },
        },
      },
    },
    async (p) => {
      await p.open("#/play/level/1-9");
      await sleep(600);
    },
  ],
  [
    "settings-200",
    { width: 412, height: 915, text: 200 },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-settings").click()`);
      await sleep(300);
    },
  ],
  [
    "settings-200-cs",
    { width: 360, height: 800, text: 200, lang: "cs" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-settings").click()`);
      await sleep(300);
    },
  ],
  [
    "help-dark",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-help").click()`);
      await sleep(300);
      await p.evaluate(`document.querySelector("#dlg-help .sheet-body").scrollTop = 900`);
      await sleep(200);
    },
  ],
  [
    "play-first-200",
    { width: 412, height: 915, text: 200, fresh: true },
    async (p) => {
      await p.open("#/play/level/1-1");
      await sleep(2700);
    },
  ],
  [
    "play-cancel",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/play/level/5-3");
      await sleep(2600);
      await p.evaluate(
        touch([
          ["pointerdown", 250, 260],
          ["pointermove", 250, 560, 300],
        ]),
      );
    },
  ],
  ["home-200-sk", { width: 412, height: 915, text: 200, lang: "sk" }, async (p) => p.open("#/")],
  ["levels-200-sk", { width: 412, height: 915, text: 200, lang: "sk" }, async (p) => p.open("#/levels/2")],
  [
    "play-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk" },
    async (p) => {
      await p.open("#/play/level/1-1");
      await sleep(2600);
    },
  ],
  [
    "pause-200",
    { width: 412, height: 915, text: 200 },
    async (p) => {
      await p.open("#/play/level/2-2");
      await sleep(400);
      await p.evaluate(`document.getElementById("btn-pause").click()`);
      await sleep(300);
    },
  ],
  [
    "pause-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark" },
    async (p) => {
      await p.open("#/play/level/2-2");
      await sleep(400);
      await p.evaluate(`document.getElementById("btn-pause").click()`);
      await sleep(300);
    },
  ],
  [
    "settings-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark" },
    async (p) => {
      await p.open("#/");
      await p.evaluate(`document.getElementById("btn-settings").click()`);
      await sleep(300);
      await p.evaluate(`document.querySelector("#dlg-settings .sheet-body").scrollTop = 700`);
      await sleep(200);
    },
  ],
];

/** In the page, before its scripts: its clock (frames, performance.now and timers) runs at `k` of real time. */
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

/**
 * Plays level `id` with the bot until `test(result, board, game)` holds for the shot it is about to take; returns the
 * saved game just before that shot and the shot: { id, snap, angle, swap, popped, fell }.
 */
function moment(id, test) {
  const g = G.createGame({ mode: "level", def: levelById(id) });
  for (let i = 0; i < 300 && g.phase === "play"; i++) {
    const pick = choose(g);
    const kind = pick.swap ? g.queue[1] : g.queue[0];
    const b = Rl.cloneBoard(g);
    const path = H.trace(g, pick.angle);
    const res = Rl.settle(b, path.cell[0], path.cell[1], kind, path.hit);
    if (test(res, b, g)) {
      return {
        id,
        snap: G.snapshot(g),
        angle: pick.angle,
        swap: pick.swap,
        popped: res.popped.length,
        fell: res.fell.length,
      };
    }
    if (pick.swap) G.swap(g);
    G.fireNow(g, pick.angle);
    G.drainEvents(g);
  }
  throw new Error(`no such moment in level ${id}`);
}

/** Level `id` after a few of the bot's shots, down to its last shot, and a shot that pops nothing. */
function lastShot(id) {
  const g = G.createGame({ mode: "level", def: levelById(id) });
  for (let i = 0; i < 4; i++) {
    const pick = choose(g);
    if (pick.swap) G.swap(g);
    G.fireNow(g, pick.angle);
    G.drainEvents(g);
  }
  g.shots = g.budget - 1;
  for (let d = 40; d <= 140; d += 2) {
    const angle = (d * Math.PI) / 180;
    const path = H.trace(g, angle);
    const res = Rl.settle(Rl.cloneBoard(g), path.cell[0], path.cell[1], g.queue[0], path.hit);
    if (!res.popped.length) return { id, snap: G.snapshot(g), angle, swap: false };
  }
  throw new Error(`no losing shot in level ${id}`);
}

/** Opens a saved game, plays on, and takes the shot: a touch far along the shot's angle, lifted. */
async function takeShot(p, m) {
  await p.open(`#/play/level/${m.id}`);
  await p.evaluate(`document.getElementById("pause-resume").click()`);
  await sleep(400);
  if (m.swap) await p.evaluate(`document.getElementById("btn-swap").click()`);
  const x = H.SHOOT_X + Math.cos(m.angle) * 300;
  const y = H.SHOOT_Y - Math.sin(m.angle) * 300;
  await p.evaluate(
    touch([
      ["pointerdown", x, y, 60],
      ["pointermove", x, y, 60],
      ["pointerup", x, y, 1],
    ]),
  );
  // The shot is in the air until the score changes or a card opens: the film starts as it lands.
  await p.evaluate(`new Promise((done) => {
  const score = document.getElementById("hud-score").getAttribute("aria-label");
  const t0 = Date.now();
  const look = () => {
    const now = document.getElementById("hud-score").getAttribute("aria-label");
    if (now !== score || Date.now() - t0 > 20000 || document.querySelector("dialog[open]")) done();
    else setTimeout(look, 15);
  };
  look();
})`);
}

const saved = (m) => ({ saved: { level: { id: m.id, snap: m.snap } } });

const FILMS = FILM
  ? [
      ["film-home", { width: 412, height: 915 }, async (p) => p.open("#/"), [9, 330]],
      [
        "film-start",
        { width: 412, height: 915, look: "dark", slow: 0.3, extra: { settings: { ui: "en", openAll: true } } },
        async (p) => {
          await p.open("#/levels/4");
          await p.evaluate(`document.querySelector("#level-grid button").click()`);
        },
        [8, 200],
      ],
      (() => {
        const m = moment("2-6", (res) => res.popped.length + res.fell.length >= 14);
        return [
          "film-big",
          { width: 412, height: 915, look: "dark", extra: saved(m) },
          async (p) => {
            await takeShot(p, m);
          },
          [10, 220],
        ];
      })(),
      (() => {
        const m = moment("1-4", (res, b) => Rl.lowestRow(b) < 0);
        return [
          "film-clear",
          { width: 412, height: 915, extra: saved(m) },
          async (p) => {
            await takeShot(p, m);
          },
          [10, 380],
        ];
      })(),
      (() => {
        // A game down to its last shot, which pops nothing.
        const m = lastShot("3-2");
        return [
          "film-lose",
          { width: 412, height: 915, look: "dark", slow: 0.4, extra: saved(m) },
          async (p) => {
            await takeShot(p, m);
          },
          [7, 450],
        ];
      })(),
      [
        "film-worlds",
        { width: 412, height: 915, slow: 0.3 },
        async (p) => {
          await p.open("#/levels/1");
          await p.evaluate(
            `(() => { const b = document.querySelectorAll(".world-tab")[1]; b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); b.click(); })()`,
          );
        },
        [7, 220],
      ],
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
