// The headless Chromium that dev/shots.mjs and dev/check-layout.mjs share: Playwright's cached headless shell, or
// any Chrome named in CHROME, driven over the DevTools protocol with nothing but Node 22 (its own WebSocket). Each
// page gets package/ from a small web server of its own (modules load only from a web address), so every page has
// its own origin and its own localStorage, and pages can run side by side.

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PKG = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", "package"));
const CACHED = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);
export const CHROME = process.env.CHROME || (existsSync(CACHED) ? CACHED : null);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TYPES = {
  ".html": "text/html",
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};

async function serve() {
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
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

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
 * Starts the browser. `page(...)` opens a page; `close()` ends the browser and every page's server. The browser's
 * profile is a fresh folder that `close()` deletes, or the folder named in CHROME_PROFILE, which is reused and kept.
 */
export async function launch() {
  if (!CHROME) throw new Error("No Chromium: set CHROME to a Chrome or headless shell.");
  const kept = process.env.CHROME_PROFILE || null;
  const profile = kept || mkdtempSync(join(tmpdir(), "air-hockey-chrome-"));
  const proc = spawn(
    CHROME,
    [
      "--headless",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--disable-component-update",
      "--disable-background-networking",
      "--disable-features=OptimizationGuideModelDownloading,OptimizationHintsFetching,OptimizationTargetPrediction,OnDeviceModel",
      "--autoplay-policy=no-user-gesture-required",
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
  const servers = new Set();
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
    /**
     * A page `width` × `height` CSS px at `text` % text size (text-size-adjust, which scales every font as the
     * phone's text size does), in `look` (light, dark) and `motion` (reduced or no-preference). `values` are the
     * app's stored values (name → object) put into localStorage before the page's scripts run; `slow` runs the page's
     * clock at that fraction of real time.
     */
    async page({ width, height, text = 100, look = "light", motion = "no-preference", values = {}, slow = 1 }) {
      const { server, origin } = await serve();
      servers.add(server);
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
      await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await call("Emulation.setFocusEmulationEnabled", { enabled: true });
      await call("Emulation.setEmulatedMedia", {
        features: [
          { name: "prefers-color-scheme", value: look },
          { name: "prefers-reduced-motion", value: motion },
        ],
      });
      const put = Object.entries(values)
        .map(
          ([k, v]) =>
            `localStorage.setItem("air-hockey/${k}", ${JSON.stringify(JSON.stringify(Object.assign({ at: 1 }, v)))});`,
        )
        .join("");
      await call("Page.addScriptToEvaluateOnNewDocument", {
        source: `try { localStorage.clear(); ${put} } catch (e) {}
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
        async open(hash, wait = 900) {
          await call("Page.navigate", { url: `${origin}/index.html?probe${hash}` });
          await sleep(wait);
        },
        /** The page as a PNG. */
        async png() {
          const r = await call("Page.captureScreenshot", { format: "png" });
          return Buffer.from(r.data, "base64");
        },
        async close() {
          await send("Target.closeTarget", { targetId });
          server.close();
          servers.delete(server);
        },
      };
    },
    async close() {
      const gone = new Promise((r) => proc.once("exit", r));
      await send("Browser.close").catch(() => {});
      proc.kill();
      await gone;
      for (const s of servers) s.close();
      if (!kept) rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}
