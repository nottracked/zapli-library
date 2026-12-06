// Development only (not shipped): a headless Chromium driven over the DevTools protocol, for dev/shots.mjs and
// dev/film.mjs. The package is served from a small local web server; three.js from Zapli's shelf is answered from
// the repository's own copy (web/shelf/lib), as Zapli answers it on a phone, so nothing is fetched. Saved values are
// written into localStorage before the page loads. With `film`, the page's clock is replaced by one the script moves
// (requestAnimationFrame and performance.now), so a motion can be captured frame by frame.
//
//   CHROME=<chrome or chrome-headless-shell> (else Playwright's cached headless shell)
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const PKG = resolve(join(HERE, "..", "package"));
const SHELF = resolve(join(HERE, "..", "..", "..", "..", "..", "web", "shelf", "lib"));
const CACHED = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);
export const CHROME = process.env.CHROME || (existsSync(CACHED) ? CACHED : null);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TYPES = {
  ".html": "text/html",
  ".css": "text/css",
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".json": "application/json",
};

const CLOCK = `(() => {
  let now = 0; let queue = []; let id = 0;
  performance.now = () => now;
  window.requestAnimationFrame = (f) => { queue.push({ id: ++id, f }); return id; };
  window.cancelAnimationFrame = (k) => { queue = queue.filter((q) => q.id !== k); };
  const hop = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  window.__advance = async (ms) => { const end = now + ms; while (now < end) { now = Math.min(end, now + 1000 / 60); const run = queue; queue = []; for (const q of run) q.f(now); await hop(); } return now; };
  window.__frames = () => queue.length;
})();`;

export async function openBrowser() {
  if (!CHROME) throw new Error("no Chromium: set CHROME");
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
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = mkdtempSync(join(tmpdir(), "checkers-chrome-"));
  const proc = spawn(
    CHROME,
    [
      "--headless",
      "--remote-debugging-port=0",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    {
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    const gone = new Promise((r) => proc.once("exit", r));
    proc.kill();
    await Promise.race([gone, sleep(3000)]);
    if (proc.exitCode === null) proc.kill("SIGKILL");
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    server.close();
  }
  process.on("exit", () => {
    if (!closed) proc.kill("SIGKILL");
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
  const listeners = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    const w = msg.id && waiting.get(msg.id);
    if (w) {
      waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(JSON.stringify(msg.error)));
      else w.resolve(msg.result);
    } else if (msg.method) listeners.slice().forEach((f) => f(msg));
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((res, rej) => {
      waiting.set(++next, { resolve: res, reject: rej });
      ws.send(JSON.stringify({ id: next, method, params, sessionId }));
    });

  /** A page: { run(expr), shot() (PNG bytes), advance(ms) (film only), close() }. */
  async function page({
    width = 412,
    height = 915,
    look = "light",
    text = 100,
    reduce = false,
    values = {},
    hash = "#/",
    film = false,
    errors = [],
    name = "",
  }) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (m, p) => send(m, p, sessionId);
    listeners.push((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === "Runtime.exceptionThrown")
        errors.push(
          `${name}: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`,
        );
      if (msg.method === "Fetch.requestPaused") {
        const u = msg.params.request.url;
        const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/(three@0\.160\.0\/build\/three\.min\.js)$/.exec(u);
        if (m && existsSync(join(SHELF, m[1]))) {
          call("Fetch.fulfillRequest", {
            requestId: msg.params.requestId,
            responseCode: 200,
            // The page asks with crossorigin="anonymous" (it checks the file's integrity), so the answer allows it.
            responseHeaders: [
              { name: "content-type", value: "text/javascript" },
              { name: "access-control-allow-origin", value: "*" },
            ],
            body: readFileSync(join(SHELF, m[1])).toString("base64"),
          });
        } else call("Fetch.failRequest", { requestId: msg.params.requestId, errorReason: "BlockedByClient" });
      }
    });
    await call("Fetch.enable", { patterns: [{ urlPattern: "https://*" }] });
    await call("Page.enable");
    await call("Runtime.enable");
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1.5, mobile: true });
    await call("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-color-scheme", value: look },
        { name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" },
      ],
    });
    const sets = Object.entries(values)
      .map(
        ([k, v]) =>
          `localStorage.setItem("checkers/${k}", ${JSON.stringify(JSON.stringify(Object.assign({ at: 1 }, v)))});`,
      )
      .join("");
    await call("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { localStorage.clear(); ${sets} } catch (e) {}
${film ? CLOCK : ""}
new MutationObserver((m, o) => { if (!document.head) return; o.disconnect(); const s = document.createElement("style"); s.textContent = ":root{-webkit-text-size-adjust:${text}% !important}"; document.head.prepend(s); }).observe(document, { childList: true, subtree: true });`,
    });
    const loaded = new Promise((res) => {
      const f = (msg) => {
        if (msg.sessionId !== sessionId || msg.method !== "Page.loadEventFired") return;
        listeners.splice(listeners.indexOf(f), 1);
        res();
      };
      listeners.push(f);
    });
    await call("Page.navigate", { url: `${origin}/index.html${hash}` });
    await loaded;
    const run = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails)
        throw new Error(`${name}: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      return r.result.value;
    };
    return {
      run,
      async shot() {
        const r = await call("Page.captureScreenshot", { format: "png" });
        return Buffer.from(r.data, "base64");
      },
      advance: (ms) => run(`window.__advance(${ms})`),
      close: () => send("Target.closeTarget", { targetId }),
    };
  }
  return { page, close, origin };
}
