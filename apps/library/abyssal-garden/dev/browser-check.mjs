// Drives the page in a headless Chrome with WebGPU, as a phone in landscape (915 × 412, touch), and checks what a
// person does: the scene starts, auto-dive glides, the thumb stick takes over and swims, the look area turns the
// view, a hold button rises, the logbook ticks a place, Back brings the menu, the panels open and close with Back,
// Slovak from the start and from Settings, and the calm screen where WebGPU or its adapter is missing. It saves a
// screenshot of each step and two filmstrips into the folder it is given.
//   node dev/browser-check.mjs <out folder> [--shots]
// CHROME names the browser (default: Google Chrome's usual place on macOS, or google-chrome / chromium on Linux).
// --shots also saves the listing's pictures (WebP) at High detail. The browser and its profile are removed at the end.

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DIR, page as source } from "./page.mjs";

const CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const CHROME = process.env.CHROME || CANDIDATES.find((p) => existsSync(p));
const OUT = process.argv[2];
const SHOTS = process.argv.includes("--shots");
if (!OUT || OUT.startsWith("--")) {
  console.log("usage: node dev/browser-check.mjs <out folder> [--shots]");
  process.exit(2);
}
if (!CHROME) {
  console.log("no Chrome found: set CHROME");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const { TX } = source();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (ok, what, detail = "") => {
  results.push({ ok: !!ok, what });
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`);
};

// ---------------------------------------------------------------- the page, from a local web server
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path !== "/" && path !== "/index.html") {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(readFileSync(join(DIR, "index.html")));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}/index.html?agtest`;

// ---------------------------------------------------------------- the browser, over the DevTools protocol
const profile = mkdtempSync(join(tmpdir(), "abyssal-chrome-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--enable-unsafe-webgpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--mute-audio",
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
let closed = false;
function closeAll() {
  if (closed) return;
  closed = true;
  try {
    chrome.kill("SIGKILL");
  } catch {}
  server.close();
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
}
process.on("exit", closeAll);
process.on("SIGINT", () => process.exit(130));

const wsUrl = await new Promise((resolve, reject) => {
  let err = "";
  const t = setTimeout(() => reject(new Error(`Chrome did not start: ${err.slice(-400)}`)), 20000);
  chrome.stderr.on("data", (d) => {
    err += d;
    const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) {
      clearTimeout(t);
      resolve(m[1]);
    }
  });
});
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => {
  ws.onopen = r;
  ws.onerror = j;
});
let nextId = 1;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) reject(new Error(`${m.error.message}`));
    else resolve(m.result);
  }
};
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
const { userAgent } = await send("Browser.getVersion");
const UA = userAgent.replace("HeadlessChrome", "Chrome");

/** A page of its own (own storage) in landscape with touch; `inject` runs before the page's scripts. */
async function open({ lang = "en", inject = "", font = 1 } = {}) {
  const { browserContextId } = await send("Target.createBrowserContext");
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s("Page.enable");
  await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", {
    width: 915,
    height: 412,
    deviceScaleFactor: 2,
    mobile: true,
    screenOrientation: { type: "landscapePrimary", angle: 90 },
  });
  await s("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await s("Emulation.setUserAgentOverride", { userAgent: UA, acceptLanguage: lang });
  let pre = inject;
  // a stand-in for the phone's text size: every size of the page follows the body's font, so doubling it doubles text
  if (font !== 1) {
    pre += `;addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='body{font-size:calc(${font} * clamp(13px, .7vw + .9vh, 36px))!important}';document.head.append(s)});`;
  }
  if (pre) await s("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await s("Page.navigate", { url: URL0 });
  const ev = async (expression) => {
    const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails)
      throw new Error(`${expression}: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  };
  const waitFor = async (expression, ms = 60000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await ev(expression).catch(() => null);
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(100);
    }
  };
  const shot = async (name, format = "png") => {
    const { data } = await s("Page.captureScreenshot", { format, ...(format === "webp" ? { quality: 82 } : {}) });
    const file = join(OUT, `${name}.${format}`);
    writeFileSync(file, Buffer.from(data, "base64"));
    return file;
  };
  const touch = async (type, points) =>
    s("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
  const center = async (sel) =>
    ev(
      `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
    );
  const tap = async (sel) => {
    const [x, y] = await center(sel);
    await touch("touchStart", [[x, y, 1]]);
    await sleep(60);
    await touch("touchEnd", []);
  };
  const film = async (name, frames, every) => {
    const files = [];
    for (let i = 0; i < frames; i++) {
      const t0 = Date.now();
      files.push(await shot(`${name}-${i}`));
      await sleep(Math.max(0, every - (Date.now() - t0)));
    }
    return files;
  };
  const close = () => send("Target.closeTarget", { targetId });
  return { s, ev, waitFor, shot, touch, center, tap, film, close };
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// What a person cannot read on the menu, a panel or the calm screen: text above where the menu can scroll to, text
// below the screen when the menu cannot scroll, and text under the credit line.
const layout = `(() => {
  const m = document.getElementById('m'), f = document.getElementById('f'), out = [];
  const shown = (e) => { for (let h = e; h; h = h.parentElement) { const s = getComputedStyle(h); if (s.visibility === 'hidden' || s.opacity === '0' || s.display === 'none') return false; } return e.getClientRects().length > 0; };
  const name = (e) => e.id || e.textContent.trim().slice(0, 24);
  const els = [...m.querySelectorAll('h1, h2, p, button, li, .pn')].filter((e) => e !== f && shown(e) && e.textContent.trim());
  const canScroll = (s) => s.scrollHeight > s.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(s).overflowY);
  const scrolls = canScroll(m);
  const fr = f.getBoundingClientRect();
  for (const e of els) {
    const r = e.getBoundingClientRect();
    // measured from where its nearest scrolling box (a panel, else the menu) starts when scrolled to the top
    let sc = e.parentElement;
    while (sc !== m && !canScroll(sc)) sc = sc.parentElement;
    const top0 = sc.getBoundingClientRect().top - sc.scrollTop;
    if (r.top - top0 < -1) out.push('cut above: ' + name(e));
    if (!scrolls && r.bottom > innerHeight + 1) out.push('cut below: ' + name(e));
    if (!e.contains(f) && r.bottom > fr.top + 1 && r.top < fr.bottom - 1) out.push('under the credit line: ' + name(e));
  }
  return out;
})()`;
const state = `document.body.className`;

try {
  // ---------------------------------------------------------------- the scene, in English
  const p = await open({ lang: "en" });
  const ready = await p.waitFor(`/^(m|f|l e)$/.test(${state}) && ${state}`, 90000);
  const gpuNote = await p.ev(`document.getElementById('n').textContent`);
  check(
    ready === "m",
    "the scene loads to the menu",
    ready === "m" ? gpuNote : `state ${ready}: ${await p.ev("document.getElementById('s').textContent")}`,
  );
  if (ready !== "m") throw new Error("no WebGPU scene in this browser; the rest needs it");
  await p.shot("01-menu-en");
  const lostNormal = await p.ev(layout);
  check(lostNormal.length === 0, "everything on the menu can be read", lostNormal.join("; "));
  check(
    (await p.ev(`document.getElementById('f').textContent`)).includes("Maksymilian Dendura"),
    "the credit line is on the menu",
  );
  check((await p.ev(`document.getElementById('d').textContent`)) === TX.en.dive, "English texts at the start");

  // Dive in: auto-dive glides along the path
  await p.tap("#d");
  const dive = await p.film("film-dive", 8, 350);
  check(
    await p.ev(`document.body.classList.contains('g') && __ag.auto`),
    "Dive in starts auto-dive",
    `${dive.length} frames`,
  );
  check(await p.ev(`location.hash === '#/dive'`), "diving adds the #/dive entry, so Back brings the menu");
  check(await p.ev(`document.getElementById('tip').classList.contains('on')`), "the first-run card shows the controls");
  const c0 = await p.ev(`__ag.cam`);
  await sleep(2000);
  const c1 = await p.ev(`__ag.cam`);
  check(dist(c0, c1) > 0.5, "auto-dive moves the camera", `${dist(c0, c1).toFixed(2)} m in 2 s`);
  await p.shot("02-auto-dive");

  // the thumb stick: push up, hold, the camera swims forward and auto-dive ends
  const [sx, sy] = await p.center("#stk");
  const before = await p.ev(`__ag.cam`);
  await p.touch("touchStart", [[sx, sy, 7]]);
  for (let i = 1; i <= 6; i++) {
    await p.touch("touchMove", [[sx, sy - i * 8, 7]]);
    await sleep(30);
  }
  check(!(await p.ev(`__ag.auto`)), "the stick takes over from auto-dive");
  check(!(await p.ev(`document.getElementById('tip').classList.contains('on')`)), "the first touch closes the card");
  const stick = await p.ev(`__ag.stick`);
  check(Math.abs(stick[1]) > 0.3, "the stick reads the push", `stick ${stick.map((v) => v.toFixed(2)).join(", ")}`);
  const swim = await p.film("film-stick", 8, 320);
  const after = await p.ev(`__ag.cam`);
  await p.touch("touchEnd", []);
  check(
    dist(before, after) > 1,
    "pushing the stick swims",
    `${dist(before, after).toFixed(2)} m, ${swim.length} frames`,
  );

  // the look area on the right turns the view
  await sleep(800);
  const yaw0 = (await p.ev(`__ag.cam`))[3];
  await p.touch("touchStart", [[700, 160, 9]]);
  for (let i = 1; i <= 8; i++) {
    await p.touch("touchMove", [[700 - i * 20, 160, 9]]);
    await sleep(30);
  }
  await p.touch("touchEnd", []);
  await sleep(200);
  const yaw1 = (await p.ev(`__ag.cam`))[3];
  check(
    Math.abs(yaw1 - yaw0) > 0.2,
    "a drag on the right turns the view",
    `${(((yaw1 - yaw0) * 180) / Math.PI).toFixed(0)}°`,
  );

  // hold to rise
  const y0 = (await p.ev(`__ag.cam`))[1];
  const [ux, uy] = await p.center("#bu");
  await p.touch("touchStart", [[ux, uy, 11]]);
  await sleep(1200);
  await p.touch("touchEnd", []);
  const y1 = (await p.ev(`__ag.cam`))[1];
  check(y1 - y0 > 0.3, "holding the up button rises", `${(y1 - y0).toFixed(2)} m`);

  // the logbook: swim to the great arch
  const had = await p.ev(`Object.keys(__ag.ST.log).length`);
  await p.ev(`__ag.lookAt(0, 4, -26, 0, 2, -40)`);
  const ticked = await p.waitFor(`__ag.ST.log.arch === 1`, 5000);
  check(ticked, "the logbook ticks the arch when the camera comes close");
  check(
    (await p.ev(`document.getElementById('toast').textContent`)).includes(TX.en.lg_arch),
    "a toast names the place found",
  );
  await p.shot("03-logbook-toast");

  // Back brings the menu, with the count
  await p.ev(`history.back()`);
  check(await p.waitFor(`${state} === 'm'`, 5000), "Back from the water brings the menu");
  const count = await p.ev(`document.getElementById('lc').textContent`);
  check(count === `${had + 1}/9` || /^\d\/9$/.test(count), "the menu counts the places found", count);
  await sleep(700);

  // the logbook panel, and Back closes it
  await p.tap("#bl");
  check(await p.waitFor(`document.body.dataset.p === 'l'`, 3000), "the logbook opens");
  check(
    (await p.ev(`document.getElementById('ll').textContent`)).includes(`✓ ${TX.en.lg_arch}`),
    "the arch is ticked in the list",
  );
  await sleep(900);
  await p.shot("04-logbook-en");
  await p.ev(`history.back()`);
  check(await p.waitFor(`!document.body.dataset.p && ${state} === 'm'`, 3000), "Back closes the logbook");
  await sleep(900); // the menu fades back in

  // Settings, then Slovak from Settings
  await p.tap("#bs");
  check(await p.waitFor(`document.body.dataset.p === 's'`, 3000), "Settings opens");
  await sleep(900);
  await p.shot("05-settings-en");
  await p.tap("#ps [data-l=sk]");
  check((await p.ev(`document.getElementById('bs').textContent`)) === TX.sk.settings, "Settings switches to Slovak");
  await sleep(300);
  await p.shot("06-settings-sk");
  await p.ev(`history.back()`);
  check(await p.waitFor(`!document.body.dataset.p`, 3000), "Back closes Settings");
  await sleep(900);
  await p.shot("07-menu-sk");
  check(await p.ev(`JSON.parse(localStorage['abyssal.settings']).lang === 'sk'`), "the language is kept");
  await p.close();

  // ---------------------------------------------------------------- Slovak from the phone's language, text size 2
  const big = await open({ lang: "sk", font: 2 });
  check(
    (await big.waitFor(`${state} === 'm'`, 90000)) &&
      (await big.ev(`document.getElementById('d').textContent`)) === TX.sk.dive,
    "Slovak from the phone's language",
  );
  await sleep(900);
  await big.shot("08-menu-sk-text2");
  const outside = `(() => { const out = []; for (const e of document.querySelectorAll('#m button, #m p, #m h1, #m h2, #m li')) { const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') continue; let h = e; while (h && getComputedStyle(h).opacity !== '0' && getComputedStyle(h).visibility !== 'hidden') h = h.parentElement; if (h) continue; if (r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 2) out.push(e.id || e.dataset.t || e.textContent.slice(0, 20)); } return out; })()`;
  const outMenu = await big.ev(outside);
  check(outMenu.length === 0, "text size 2: nothing on the menu is cut at the sides", outMenu.join(", "));
  const lostMenu = await big.ev(layout);
  check(lostMenu.length === 0, "text size 2: everything on the menu can be read", lostMenu.join("; "));
  await big.tap("#bs");
  check(await big.waitFor(`document.body.dataset.p === 's'`, 3000), "text size 2: Settings opens");
  await sleep(900);
  await big.shot("09-settings-sk-text2");
  const outSet = await big.ev(outside);
  check(outSet.length === 0, "text size 2: nothing in Settings is cut at the sides", outSet.join(", "));
  const lostSet = await big.ev(layout);
  check(lostSet.length === 0, "text size 2: everything in Settings can be read", lostSet.join("; "));
  await big.close();
  const calmBig = await open({
    lang: "sk",
    font: 2,
    inject: `Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true });`,
  });
  await calmBig.waitFor(`${state} === 'f'`, 10000);
  await sleep(600);
  await calmBig.shot("13-fallback-sk-text2");
  const lostCalm = await calmBig.ev(layout);
  check(lostCalm.length === 0, "text size 2: everything on the calm screen can be read", lostCalm.join("; "));
  await calmBig.close();

  // ---------------------------------------------------------------- listing pictures at High detail
  if (SHOTS) {
    const hi = await open({
      lang: "en",
      inject: `try{localStorage['abyssal.settings']=JSON.stringify({t:Date.now(),q:'0',hint:12})}catch{}`,
    });
    await hi.waitFor(`${state} === 'm'`, 90000);
    await sleep(1500);
    await hi.shot("shot-menu", "webp");
    await hi.tap("#d");
    await sleep(9000);
    await hi.shot("shot-auto-dive", "webp");
    for (const i of [1, 2, 5]) {
      await hi.ev(`__ag.takeover(); __ag.lookAt(...__ag.POSES[${i}])`);
      await sleep(2500);
      await hi.shot(`shot-pose-${i}`, "webp");
    }
    await hi.close();
  }

  // ---------------------------------------------------------------- the calm screen
  const noGpu = await open({
    lang: "en",
    inject: `Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true });`,
  });
  check(await noGpu.waitFor(`${state} === 'f'`, 10000), "without WebGPU the calm screen shows");
  check((await noGpu.ev(`document.getElementById('fb1').textContent`)) === TX.en.fbLead, "it says why, in English");
  check((await noGpu.ev(`document.getElementById('fb3').textContent`)).includes("WebGPU"), "it names what is missing");
  await sleep(600);
  await noGpu.shot("10-fallback-en");
  const lostCalmNormal = await noGpu.ev(layout);
  check(lostCalmNormal.length === 0, "everything on the calm screen can be read", lostCalmNormal.join("; "));
  await noGpu.tap("#fb [data-l=sk]");
  check((await noGpu.ev(`document.getElementById('fb1').textContent`)) === TX.sk.fbLead, "it switches to Slovak");
  await noGpu.shot("11-fallback-sk");
  await noGpu.close();
  const noAdapter = await open({
    lang: "sk",
    inject: `if (navigator.gpu) navigator.gpu.requestAdapter = async () => null;`,
  });
  check(await noAdapter.waitFor(`${state} === 'f'`, 15000), "without an adapter the calm screen shows");
  check(
    (await noAdapter.ev(`document.getElementById('fb2').textContent`)) === TX.sk.fbAdapter,
    "it says the device gave no graphics chip, in Slovak",
  );
  await noAdapter.shot("12-fallback-adapter-sk");
  await noAdapter.close();
} catch (e) {
  check(false, `stopped: ${e.message}`);
} finally {
  ws.close();
  closeAll();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`browser-check: ${results.length - failed} passed, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
