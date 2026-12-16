// Run the page's actual startup and menu bindings without allocating a reef.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { page } from "./page.mjs";

const { markup, script, TX, css } = page();
const startup = script.slice(script.indexOf("const mob ="), script.indexOf("// Zapli turns the phone"));
const adapterCode = script.slice(script.indexOf("let adapter = null"), script.indexOf("let ambEnd ="));
const untilIdle = () => new Promise((resolve) => setImmediate(resolve));

async function open(zapli, state = "l", confirmToolExit = async () => true) {
  const elements = {};
  const button = markup.match(/<button [^>]*data-zapli-exit[^>]*>/)?.[0];
  const saved = JSON.stringify({ t: 4, log: { whale: 1 }, sens: 1.5 });
  const localStorage = { "abyssal.settings": saved };
  const element = (id) =>
    (elements[id] ??= {
      hidden: true,
      disabled: false,
      dataset: {},
      setAttribute(name, value) {
        this[name] = value;
      },
      addEventListener(name, fn) {
        this["on" + name] = fn;
      },
    });
  const exit = element("exit");
  exit.dataset.a = "exit";
  const document = {
    body: { className: state },
    documentElement: {},
    getElementById: element,
    querySelectorAll: (selector) => (selector === "[data-a]" && button ? [exit] : []),
  };
  const globals = {
    document,
    confirmToolExit,
    navigator: { language: "en" },
    localStorage,
    zapli,
    TX,
    matchMedia: () => ({ matches: true }),
    // Run each deadline at the next turn. Settled bridge promises still win.
    setTimeout: (callback, _ms, ...args) => setImmediate(callback, ...args),
    clearTimeout: clearImmediate,
  };
  globals.window = globals;
  await runInNewContext("(async()=>{\n" + startup + "\n})()", globals);
  await untilIdle();
  return { button, exit, saved, localStorage };
}

function bridge(close, ready = Promise.resolve()) {
  return { ready, supports: (name) => name === "app.close", app: { close, locale: () => "sk-SK" } };
}

test("one initially hidden Exit in the shared menu covers startup, fallback, home and pause", () => {
  assert.match(markup, /<div id=m>\s*<button id=exit [^>]*data-zapli-exit[^>]*hidden[^>]*>/);
  assert.match(css, /#exit\[hidden\]\s*\{\s*display: none/);
  assert.match(css, /\.g #m,[^}]*visibility: hidden/);
  assert.equal(TX.en.exit, "Exit");
  assert.equal(TX.sk.exit, "Ukončiť");
});

test("Stay leaves the Czech menu ready when the host connects late", async () => {
  let connect;
  let calls = 0;
  let questions = 0;
  const host = bridge(() => calls++, new Promise((resolve) => { connect = resolve; }));
  host.app.locale = () => "cs-CZ";
  const { exit } = await open(host, "m", async () => {
    questions++;
    return false;
  });
  connect();
  await untilIdle();
  assert.equal(exit["aria-label"], "Ukončit");
  await exit.onclick({ isTrusted: false });
  assert.equal(questions, 0);
  await exit.onclick({ isTrusted: true });
  assert.equal(questions, 1);
  assert.equal(calls, 0);
  assert.equal(exit.disabled, false);
});

for (const state of ["l", "l w", "f", "m", "l e"]) {
  test("Exit in " + state + " closes after confirmation, tolerates refusal and keeps the logbook", async () => {
    let calls = 0;
    let answer;
    const host = bridge(() => {
      calls++;
      return new Promise((resolve, reject) => {
        answer = calls === 1 ? reject : resolve;
      });
    });
    const { exit, localStorage, saved } = await open(host, state);
    assert.equal(exit.hidden, false);
    assert.equal(exit["aria-label"], "Ukončiť");
    assert.equal(calls, 0);
    await exit.onclick({ isTrusted: false });
    assert.equal(calls, 0);
    const first = exit.onclick({ isTrusted: true });
    await untilIdle();
    assert.equal(calls, 1);
    assert.equal(exit.disabled, true);
    exit.onclick({ isTrusted: true });
    assert.equal(calls, 1);
    answer(new Error("CANCELLED"));
    await first;
    assert.equal(exit.disabled, false);
    const next = exit.onclick({ isTrusted: true });
    await untilIdle();
    assert.equal(calls, 2);
    answer();
    await next;
    assert.equal(localStorage["abyssal.settings"], saved);
  });
}

test("a host that becomes ready after the page's storage wait can still offer Exit", async () => {
  let connect;
  const host = bridge(
    () => {},
    new Promise((resolve) => {
      connect = resolve;
    }),
  );
  const { exit } = await open(host);
  assert.equal(exit.hidden, true);
  connect();
  await untilIdle();
  assert.equal(exit.hidden, false);
});

test("preview, unsupported and failed bridges do not offer Exit", async () => {
  for (const host of [
    undefined,
    { ...bridge(() => {}), supports: () => false },
    bridge(undefined),
    {
      ...bridge(() => {}),
      get ready() {
        return Promise.reject(new Error("unavailable"));
      },
    },
  ]) {
    const { exit } = await open(host);
    assert.equal(exit.hidden, true);
  }
});

async function tryGpu(gpu) {
  let clock = 0;
  const context = {
    navigator: { gpu },
    performance: { now: () => clock },
    setTimeout: (fn, ms) => {
      clock += ms;
      fn();
    },
    $: () => ({}),
    body: {},
    ambEnd: null,
    within: (promise) => Promise.resolve(promise).catch(() => null),
    starting() {},
    txt: (k) => k,
  };
  return runInNewContext("(async()=>{" + adapterCode + "\nreturn askGpu()})()", context);
}

test("a GPU that refuses high performance can still return a normal adapter", async () => {
  let requests = 0;
  const gpu = {
    async requestAdapter(options) {
      requests++;
      return options?.powerPreference ? null : { features: new Set(), requestDevice: async () => ({}) };
    },
  };
  assert.equal(await tryGpu(gpu), true);
  assert.equal(requests, 2);
});

test("a device that cannot time frames can still render the reef", async () => {
  let requests = 0;
  const adapter = {
    features: new Set(["timestamp-query"]),
    async requestDevice({ requiredFeatures }) {
      requests++;
      if (requiredFeatures.length) throw new Error("no frame timings");
      return {};
    },
  };
  assert.equal(await tryGpu({ requestAdapter: async () => adapter }), true);
  assert.equal(requests, 2);
});

test("three quick refusals start the light scene without the full wait", async () => {
  let requests = 0;
  const result = await tryGpu({
    requestAdapter: async () => {
      requests++;
      return null;
    },
  });
  assert.equal(result, false);
  assert.equal(requests, 3);
});

test("an adapter request throwing at once still reaches the light scene", async () => {
  let requests = 0;
  const result = await tryGpu({
    requestAdapter() {
      requests++;
      throw new Error("unavailable");
    },
  });
  assert.equal(result, false);
  assert(requests > 1 && requests < 10);
});
