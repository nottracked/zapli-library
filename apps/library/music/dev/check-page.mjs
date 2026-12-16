// Run the inline player with a small stand-in for the page and its native music catalog.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const source = html.match(/<script>([\s\S]+?)<\/script>/)[1];
const exitTag = html.match(/<button\b[^>]*data-zapli-exit[^>]*>/)?.[0];
const cache = "music.songs.v1";

function node() {
  const values = new Set();
  return {
    addEventListener() {},
    append() {},
    classList: {
      add: (v) => values.add(v),
      remove: (v) => values.delete(v),
      contains: (v) => values.has(v),
      toggle: (v, on) => (on ? values.add(v) : values.delete(v)),
    },
    dataset: {},
    firstChild: { style: {} },
    style: { setProperty() {} },
    querySelectorAll: () => [],
    insertAdjacentHTML() {},
    setAttribute(k, v) {
      this[k] = v;
    },
    removeAttribute(k) {
      delete this[k];
    },
    focus() {},
  };
}

function open({
  lang = "en",
  status = "notAsked",
  close = true,
  confirmToolExit = async () => true,
  music = true,
  tracks = [],
  ready = Promise.resolve(),
} = {}) {
  const nodes = new Map();
  const events = {};
  const calls = [];
  const saved = new Map();
  const byId = (id) => {
    if (!nodes.has(id)) nodes.set(id, node());
    return nodes.get(id);
  };
  const exit = byId(exitTag?.match(/id="([^"]+)"/)?.[1]);
  exit.disabled = false;
  exit.hidden = /\bhidden\b/.test(exitTag);
  const api = {
    ready,
    supports(method) {
      calls.push(method);
      return (method === "music.tracks" && music) || (method === "app.close" && close);
    },
    app: {
      locale: () => lang,
      on: (name, fn) => (events[name] = fn),
      close() {
        calls.push("close");
        return Promise.reject({ code: "CANCELLED" });
      },
    },
    music: music && {
      access: async () => status,
      requestAccess() {
        calls.push("request");
        return Promise.resolve((status = "granted"));
      },
      state: async () => null,
      on() {},
      tracks: async () => {
        const songs = await tracks;
        return { version: "library1", tracks: songs, total: songs.length };
      },
    },
    ui: { openSettings: async () => calls.push("settings") },
  };
  const document = {
    createElement: node,
    addEventListener: (event, fn) => (events[event] = fn),
    documentElement: node(),
    body: node(),
    querySelector: (selector) => byId(selector.slice(1)),
    querySelectorAll: () => [],
  };
  const context = {
    Image: node,
    document,
    window: { zapli: api, confirmToolExit, addEventListener() {} },
    history: { state: { d: 0 } },
    navigator: { language: lang },
    location: { hash: "#/" },
    localStorage: {
      getItem: (key) => saved.get(key),
      setItem: (key, value) => saved.set(key, value),
      removeItem: (key) => saved.delete(key),
    },
    requestAnimationFrame() {},
    cancelAnimationFrame() {},
    clearTimeout() {},
    setTimeout() {},
    performance,
  };
  runInNewContext(source, context);
  return {
    calls,
    exit,
    saved,
    body: () => byId("libBody").innerHTML,
    resume(updated) {
      status = updated;
      events.resume();
    },
    tap(act, isTrusted = true) {
      const button = act === "exit" ? exit : node();
      button.dataset.act = act;
      button.closest = () => button;
      events.click({ target: button, isTrusted });
    },
  };
}

for (const lang of ["en", "sk", "cs"]) {
  test(lang + " · an empty library explains local, playable songs on either phone", async () => {
    const page = open({ lang, status: "granted" });
    await setImmediate();
    assert.match(page.body(), /data-act="retry"/);
    assert.doesNotMatch(page.body(), /Music folder|priečinka Music|cable|káblom|kabelem/);
    assert.match(page.body(), lang === "en" ? /protected/i : /chrán[eě]n/i);
  });

  test(lang + " · denied access leads to the correct settings without a platform-specific path", async () => {
    for (const status of ["osDenied", "denied"]) {
      const page = open({ lang, status });
      await setImmediate();
      assert.match(page.body(), /data-act="settings"/);
      assert.doesNotMatch(page.body(), /Music and audio|Hudba a zvuk|Permissions|Povolenia|Oprávnění/);
      page.tap("settings");
      assert.ok(page.calls.includes("settings"));
      page.resume("granted");
      await setImmediate();
      assert.match(page.body(), /data-act="retry"/);
    }
  });

  test(lang + " · Exit needs a tap and stays usable after a refusal", async () => {
    assert.ok(exitTag && /\bdata-act="exit"/.test(exitTag));
    assert.match(exitTag, /\bhidden\b/);
    let questions = 0;
    const page = open({ lang, music: false, confirmToolExit: async () => ++questions > 1 });
    await setImmediate();
    assert.equal(page.exit.hidden, false);
    assert.equal(page.exit.textContent, ({ en: "Exit", sk: "Ukončiť", cs: "Ukončit" })[lang]);
    assert.equal(page.exit["aria-label"], page.exit.textContent);
    page.tap("exit", false);
    assert.ok(!page.calls.includes("close"));
    assert.equal(questions, 0);
    page.tap("exit");
    await setImmediate();
    assert.equal(questions, 1);
    assert.ok(!page.calls.includes("close"));
    assert.equal(page.exit.disabled, false);
    page.tap("exit");
    await setImmediate();
    assert.equal(page.calls.at(-1), "close");
    await setImmediate();
    page.tap("exit");
    await setImmediate();
    assert.equal(page.calls.filter((v) => v === "close").length, 2);
    assert.equal(page.exit.hidden, false);
  });
}

test("Exit waits for readiness and stays hidden on an older host", async () => {
  let finish;
  const ready = new Promise((resolve) => (finish = resolve));
  const page = open({ ready, close: false });
  assert.equal(page.exit.hidden, true);
  assert.deepEqual(page.calls, []);
  finish();
  await setImmediate();
  assert.equal(page.exit.hidden, true);
  page.tap("exit");
  assert.ok(!page.calls.includes("close"));
});

test("request access only on a tap, hide cached songs when access is revoked", async () => {
  const page = open({ tracks: [{ id: "blue", title: "Blue sky" }] });
  await setImmediate();
  assert.match(page.body(), /data-act="find"/);
  assert.ok(!page.calls.includes("request"));
  page.tap("find");
  assert.equal(page.calls.at(-1), "request");
  await setImmediate();
  assert.match(page.saved.get(cache), /Blue sky/);
  page.resume("osDenied");
  await setImmediate();
  assert.match(page.body(), /data-act="settings"/);
  assert.ok(!page.saved.has(cache));
});

test("an exit-only host can run the demo without writing a catalog into the phone cache", async () => {
  const page = open({ music: false });
  await setImmediate();
  assert.match(page.body(), /data-act="demo"/);
  const message = page.body();
  page.tap("demo");
  await setImmediate();
  assert.ok(!page.saved.has(cache));
  assert.doesNotMatch(message, /Update Zapli/);
});

test("a delayed catalog cannot reappear after access is revoked", async () => {
  let release;
  const tracks = new Promise((resolve) => (release = resolve));
  const page = open({ tracks, status: "granted" });
  await setImmediate();
  page.resume("osDenied");
  await setImmediate();
  release([{ id: "blue", title: "Blue sky" }]);
  await setImmediate();
  assert.match(page.body(), /data-act="settings"/);
  assert.ok(!page.saved.has(cache));
});

test("large text never gives the entire page the style of an action button", () => {
  assert.equal(/^\s*\.big(?:\b|:)/m.test(html), false);
});

test("demo songs left by an earlier version never appear while loading the real library", async () => {
  let release;
  const tracks = new Promise((resolve) => (release = resolve));
  const page = open({ tracks, status: "granted" });
  page.saved.set(
    cache,
    JSON.stringify({
      version: "demolibraryversion0001",
      tracks: [{ id: "demosong00000000000001", title: "Blue sky" }],
    }),
  );
  await setImmediate();
  assert.match(page.body(), /aria-busy="true"/);
  release([]);
  await setImmediate();
  assert.ok(!page.saved.has(cache));
});
