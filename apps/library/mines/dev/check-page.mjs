// Run the game's actual tap, dialog and lifecycle handlers against one controllable clock.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = html.split("<script>")[1].split("</script>")[0];
const exitTag = html.match(/<button\b[^>]*\bdata-zapli-exit\b[^>]*>/)?.[0];

test("the play toolbar reserves its space for the level and four actions", () => {
  const toolbar = html.match(/<header class="top">([\s\S]*?)<\/header>/)[1];
  assert.match(toolbar, /<h1 class="vh" data-t="appName">Mines<\/h1>/);
  assert.deepEqual(
    Array.from(toolbar.matchAll(/<button\b[^>]*\bid="([^"]+)"/g), (match) => match[1]),
    ["levelBtn", "statsBtn", "helpBtn", "settingsBtn", "exitBtn"],
  );
  assert.match(html, /--target:\s*48px/);
});

test("status text has its own space and zoom buttons use the same target as other icons", () => {
  assert.match(html, /\.status\s*\{[^}]*flex:\s*none;/);
  assert.doesNotMatch(html, /\.zoom \.icon-btn\s*\{[^}]*\bwidth:\s*44px/);
});

class Element {
  dataset = {};
  attrs = {};
  classList = { toggle() {} };
  style = { setProperty() {} };
  handlers = {};
  clientWidth = 328;
  clientHeight = 390;
  addEventListener(type, fn) {
    this.handlers[type] = fn;
  }
  emit(type, target = this) {
    return this.handlers[type]?.({ target, preventDefault() {} });
  }
  setAttribute(name, value) {
    this.attrs[name] = value;
  }
  getAttribute(name) {
    return this.attrs[name] ?? null;
  }
  removeAttribute(name) {
    delete this.attrs[name];
  }
  appendChild() {}
  querySelector() {
    return null;
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    queueMicrotask(() => this.emit("close"));
  }
}

function page({ lang = "en", data = new Map(), zapli, hash = "" } = {}) {
  const elements = new Map();
  for (const [tag, id] of html.matchAll(/<[^<>]+\bid="([^"]+)"[^>]*>/g)) {
    assert(!elements.has(id), "unique id " + id);
    const el = new Element();
    el.hidden = /\bhidden\b/.test(tag);
    el.dataset.tLabel = tag.match(/data-t-label="([^"]+)"/)?.[1];
    elements.set(id, el);
  }
  const get = (id) => {
    assert(elements.has(id), "element " + id);
    return elements.get(id);
  };
  const doc = Object.assign(new Element(), {
    documentElement: new Element(),
    visibilityState: "visible",
    getElementById: get,
    createElement: () => new Element(),
    createDocumentFragment: () => new Element(),
    querySelectorAll: (selector) =>
      selector === "[data-t-label]" ? [...elements.values()].filter((el) => el.dataset.tLabel) : [],
  });
  const window = Object.assign(new Element(), {
    zapli,
    confirmToolExit: async () => true,
    localStorage: {
      getItem: (key) => data.get(key),
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
    crypto: { getRandomValues: (a) => a.fill(123) },
  });
  let now = 0;
  let timer;
  const location = { hash };
  const history = {
    pushState(state, _, route) {
      this.state = state;
      location.hash = route;
    },
    back() {
      this.state = null;
      location.hash = "";
      window.emit("popstate");
    },
  };
  runInNewContext(script, {
    document: doc,
    window,
    navigator: { language: lang },
    location,
    history,
    getComputedStyle: () => ({ fontSize: "16px" }),
    performance: { now: () => now },
    setTimeout() {},
    setInterval(fn) {
      assert(!timer, "only one clock");
      timer = fn;
      return 1;
    },
    clearInterval() {
      timer = null;
    },
  });
  return {
    get,
    data,
    history,
    window,
    tap: (id) => get(id).emit("click"),
    move: () => get("board").emit("click", { closest: () => ({ dataset: { i: "40" } }) }),
    saved: () => JSON.parse(data.get("mines.game")),
    visible(show) {
      doc.visibilityState = show ? "visible" : "hidden";
      doc.emit("visibilitychange");
    },
    advance(ms) {
      now += ms;
      timer?.();
      return get("clock").textContent;
    },
    ticking: () => Boolean(timer),
  };
}

for (const name of ["new", "help", "stats", "settings"]) {
  test(name + " pauses an active field, including the fraction of a second", async () => {
    const p = page();
    p.move();
    assert.equal(p.advance(3250), "0:03");
    p.tap(name + "Btn");
    assert(p.get(name + "Panel").open);
    assert.equal(p.advance(4000), "0:03");
    assert.equal(p.ticking(), false);
    assert.equal(p.saved().elapsed, 3250);
    p.get(name + "Panel").close();
    await Promise.resolve();
    assert.equal(p.advance(750), "0:04");
  });
}

test("replacing one panel with another never restarts the clock between them", async () => {
  const handlers = {};
  const p = page({ zapli: { app: { on: (name, cb) => (handlers[name] = cb) } } });
  p.move();
  p.advance(2250);
  handlers.route("stats");
  handlers.route({ route: "help" });
  await Promise.resolve();
  assert.equal(p.advance(8000), "0:02");
  assert.equal(p.ticking(), false);
  p.get("helpPanel").close();
  await Promise.resolve();
  assert.equal(p.advance(750), "0:03");
});

test("a new field starts at zero and waits for a move", async () => {
  const p = page();
  p.move();
  p.advance(3000);
  p.tap("newBtn");
  p.advance(7000);
  p.get("newForm").emit("submit");
  await Promise.resolve();
  assert.equal(p.advance(5000), "0:00");
  assert.equal(p.ticking(), false);
  p.move();
  assert.equal(p.advance(1000), "0:01");
});

test("Back, a hidden tab, a paused host and a page in the back cache can overlap", async () => {
  const handlers = {};
  const p = page({ zapli: { app: { on: (name, cb) => (handlers[name] = cb) } } });
  p.move();
  assert.equal(p.advance(2000), "0:02");
  p.tap("newBtn");
  p.visible(false);
  handlers.pause();
  p.visible(true);
  assert.equal(p.advance(4000), "0:02");
  p.history.back();
  await Promise.resolve();
  assert.equal(p.advance(5000), "0:02");
  handlers.resume();
  assert.equal(p.advance(1000), "0:03");
  p.window.emit("pagehide");
  assert.equal(p.advance(5000), "0:03");
  p.window.emit("pageshow");
  assert.equal(p.advance(1000), "0:04");
  p.visible(false);
  handlers.pause();
  handlers.resume();
  assert.equal(p.advance(4000), "0:04");
  p.visible(true);
  assert.equal(p.advance(2000), "0:06");
});

test("a restored field waits for a move after the panel closes", async () => {
  const old = page();
  old.move();
  old.advance(3750);
  old.tap("newBtn");
  old.advance(4000);
  old.visible(false);
  const p = page({ data: old.data, hash: "#/new" });
  p.get("newPanel").close();
  await Promise.resolve();
  assert.equal(p.advance(5000), "0:03");
  assert.equal(p.ticking(), false);
  p.move();
  assert.equal(p.advance(250), "0:04");
});

function exitButton(p) {
  assert(exitTag, "the toolbar needs an Exit button");
  return p.get(exitTag.match(/\bid="([^"]+)"/)[1]);
}

test("Settings shows the current version and both language tables cover the page", () => {
  const { app } = JSON.parse(html.match(/<script [^>]+>([\s\S]+?)<\/script>/)[1]);
  const settings = html.split('<dialog id="settingsPanel"')[1].split("</dialog>")[0];
  assert(settings.includes(app.name + " " + app.version));
  const tables = script.split("const STRINGS = ")[1].split(";\n                const lang =")[0];
  const { en, sk } = runInNewContext("(" + tables + ")");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(sk).sort());
  for (const [, key] of html.matchAll(/data-t(?:-label|-keys)?="([^"]+)"/g)) {
    assert(key in en && key in sk, key);
  }
});

test("Stay keeps the field, skips the time spent deciding and resumes the clock", async () => {
  let calls = 0;
  const p = page({
    zapli: {
      supports: (name) => name === "app.close",
      ready: Promise.resolve(),
      app: { close: () => calls++ },
    },
  });
  await new Promise(setImmediate);
  p.move();
  p.advance(1750);
  const before = p.saved().cells;
  const answer = Promise.withResolvers();
  p.window.confirmToolExit = () => answer.promise;
  const exit = exitButton(p);
  const pending = exit.emit("click");
  assert.equal(p.advance(8000), "0:01");
  answer.resolve(false);
  await pending;
  assert.equal(calls, 0);
  assert.equal(exit.disabled, false);
  assert.equal(p.advance(250), "0:02");
  assert.deepEqual(p.saved().cells, before);
});

test("a successful Exit leaves a resumable field and ignores extra taps during the request", async () => {
  const response = Promise.withResolvers();
  let calls = 0;
  const p = page({
    zapli: {
      supports: (name) => name === "app.close",
      ready: Promise.resolve(),
      app: {
        close() {
          calls++;
          return response.promise;
        },
      },
    },
  });
  await new Promise(setImmediate);
  p.move();
  const board = p.saved().cells;
  p.advance(3750);
  const exit = exitButton(p);
  const pending = exit.emit("click");
  await new Promise(setImmediate);
  exit.emit("click");
  assert.equal(calls, 1);
  response.resolve();
  await pending;
  const reopened = page({ data: p.data });
  assert.equal(reopened.advance(9000), "0:03");
  reopened.move();
  assert.equal(reopened.advance(250), "0:04");
  assert.equal(reopened.saved().cells, board);
});

test("Exit stays hidden without a supported, ready close method", async () => {
  for (const zapli of [
    undefined,
    { app: { close() {} }, supports: () => false },
    { app: {}, supports: () => true },
    { app: { close() {} }, ready: Promise.reject(new Error("offline")), supports: () => true },
  ]) {
    const p = page({ zapli });
    await Promise.resolve();
    assert(exitButton(p).hidden);
  }
});

for (const [lang, label] of [
  ["en", "Exit"],
  ["sk", "Ukončiť"],
  ["cs", "Ukončit"],
]) {
  test(label + " saves the field immediately and allows another tap after a refusal", async () => {
    const saves = [];
    const p = page({
      lang,
      zapli: {
        supports: (name) => name === "app.close",
        ready: Promise.resolve(),
        app: {
          close() {
            saves.push(p.saved());
            return Promise.reject(new Error("refused"));
          },
        },
      },
    });
    const exit = exitButton(p);
    assert(exit.hidden);
    await new Promise(setImmediate);
    assert.equal(exit.hidden, false);
    assert.equal(exit.getAttribute("aria-label"), label);
    p.move();
    p.advance(2250);
    const board = p.saved().cells;
    const pending = exit.emit("click");
    await new Promise(setImmediate);
    assert.equal(saves.length, 1, "the call follows confirmation");
    assert.equal(saves[0].elapsed, 2250);
    assert.deepEqual(saves[0].cells, board);
    await pending;
    assert.equal(p.advance(750), "0:03");
    await exit.emit("click");
    assert.equal(saves.length, 2);
    assert.deepEqual(p.saved().cells, board);
  });
}
