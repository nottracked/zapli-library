// The wallet must keep the phone's card records separate from a previous browser copy.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sampleCards } from "./src/js/sample.mjs";
import { translator } from "./src/js/i18n.mjs";
import * as ui from "./src/js/ui.mjs";

const key = "loyalty-cards-preview-v3";
const fresh = async () => (await import("./src/js/store.mjs?case=" + ++opened)).store;
let opened = 0;
const card = { id: "p100", store: "Mountain Market", number: "0012345", format: "code128", archived: true };
const front = { type: "image/jpeg", b64: "/9j/2Q==" };
const back = { type: "image/jpeg", b64: "/9j/jw==" };

function local(raw) {
  globalThis.localStorage = {
    getItem(name) {
      assert.equal(name, key);
      return raw;
    },
    setItem() {
      assert.fail("Reading a previous wallet must not change it");
    },
  };
}

function bridge(close = async () => {}) {
  return {
    ready: Promise.resolve({}),
    supports: (name) => name === "app.close",
    app: { close },
  };
}

function stubElement() {
  const events = {};
  return {
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    addEventListener(event, callback) {
      events[event] = callback;
    },
    appendChild() {},
    click() {
      return events.click({ currentTarget: this });
    },
  };
}

async function setup(host, lang = "en") {
  const store = await fresh();
  local(null);
  globalThis.window = { zapli: host, confirmToolExit: async () => true };
  globalThis.document = { createElement: stubElement, createElementNS: stubElement, getElementById: () => null };
  await store.open();
  Object.assign(ui.ctx, { store, zapli: host, lang, t: translator(lang) });
  return store;
}

test("an Exit-only host offers Exit after ready and still reads local cards", async () => {
  const host = bridge();
  let ready = false;
  host.ready = {
    then(done) {
      ready = true;
      done();
    },
  };
  host.supports = (name) => ready && name === "app.close";
  const store = await setup(host);
  assert.equal(store.canExit, true);
  assert.equal(store.live, false);
  assert.deepEqual(store.cards, sampleCards());
});

test("no button in a plain browser or on an older host, including one without a close method", async () => {
  const old = bridge();
  old.supports = () => false;
  for (const host of [undefined, old, { ...bridge(), app: {} }]) {
    const store = await setup(host);
    assert.equal(store.canExit, false);
    assert.equal(ui.exitButton(), null);
  }
});

test("opening Settings on an Exit-only host avoids asking for unsupported app info", async () => {
  const host = bridge();
  let requests = 0;
  host.app.info = async () => {
    requests++;
    throw new Error("unsupported");
  };
  await setup(host);
  const settings = await import("./src/js/screens/settings.mjs");
  settings.render({ name: "settings" });
  assert.equal(requests, 0);
});

test("a failed handshake offers no Exit", async () => {
  const host = bridge();
  host.ready = {
    then(_, reject) {
      reject(new Error("not ready"));
    },
  };
  assert.equal((await setup(host)).canExit, false);
});

for (const [lang, label] of [
  ["en", "Exit"],
  ["sk", "Ukončiť"],
  ["cs", "Ukončit"],
]) {
  test(label + " allows Stay, requires confirmation on retry and ignores double taps", async () => {
    let calls = 0;
    const store = await setup(
      bridge(async () => {
        if (++calls === 1) throw new Error("cancelled");
      }),
      lang,
    );
    const before = JSON.stringify(store.cards);
    const exit = ui.exitButton();
    assert.equal(exit.attributes["aria-label"], label);
    assert.equal(exit.attributes["data-zapli-exit"], "");
    assert.equal(calls, 0);
    window.confirmToolExit = async () => false;
    await exit.click();
    assert.equal(calls, 0, "Stay keeps the wallet open");
    let prompts = 0;
    window.confirmToolExit = async () => {
      prompts++;
      return true;
    };
    const first = exit.click();
    assert.equal(calls, 0);
    exit.click();
    await first;
    assert.equal(prompts, 1);
    assert.equal(calls, 1);
    await exit.click();
    assert.equal(calls, 2);
    assert.equal(prompts, 2);
    assert.equal(JSON.stringify(store.cards), before);
  });
}

test("don't leave a local-only wallet while its last save failed", async () => {
  let calls = 0;
  const store = await setup(
    bridge(async () => {
      calls++;
    }),
  );
  localStorage.setItem = () => {
    throw new Error("quota");
  };
  await store.add({ store: card.store, number: card.number });
  const exit = ui.exitButton();
  let prompts = 0;
  window.confirmToolExit = async () => ++prompts > 1;
  await exit.click();
  assert.equal(prompts, 1, "offer Stay even if the last save failed");
  assert.equal(calls, 0);
  await exit.click();
  assert.equal(prompts, 2, "ask again before offering to discard");
  assert.equal(calls, 0, "a failed save still needs explicit permission to discard");
  localStorage.setItem = () => {};
  await store.update(store.cards.at(-1).id, { pinned: true });
  await exit.click();
  assert.equal(calls, 1);
});

test("pending changes require another tap after completion", async () => {
  let calls = 0;
  let finish;
  const store = await setup(
    bridge(async () => {
      calls++;
    }),
  );
  store.live = true;
  store.zapli.data = {
    update: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  };
  const writing = store.update("p100", { pinned: true });
  const exit = ui.exitButton();
  await exit.click();
  assert.equal(calls, 0);
  finish({ ...card, pinned: true });
  await writing;
  assert.equal(calls, 0);
  await exit.click();
  assert.equal(calls, 1);
});

test("no offer for untouched sample cards, use statistics alone, or inaccessible local storage", async () => {
  const store = await fresh();
  store.live = true;
  const cards = sampleCards();
  cards[0].uses++;
  cards[0].lastUsed = cards[0].updatedAt = "2026-11-01T10:00:00Z";
  for (const raw of [null, "{", "{}", '{"cards":"wrong"}', JSON.stringify({ cards })]) {
    local(raw);
    assert.deepEqual(store.earlierCards(), []);
  }
  globalThis.localStorage.getItem = () => {
    throw new Error("blocked");
  };
  assert.deepEqual(store.earlierCards(), []);
});

test("archived cards and edited examples retain their number, metadata and both local photos", async () => {
  const store = await fresh();
  const live = [{ ...card, store: "Main wallet", number: "987654" }];
  store.cards = live;
  store.photoCache.set("photo:face:p100", { b64: "different" });
  const cards = sampleCards();
  cards[0].note = "Earlier note";
  const photos = { "photo:face:p100": front, "photo:back:p100": back, "photo:face:s2": back };
  const source = JSON.stringify({ cards: [...cards, card], photos });
  local(source);
  assert.deepEqual(store.earlierCards(), []);
  store.live = true;
  const copy = store.earlierCards();
  assert.deepEqual(
    copy.map((r) => r.card),
    [cards[0], cards[1], card],
  );
  assert.deepEqual(copy[1].face, back);
  assert.deepEqual(copy[2].face, front);
  assert.deepEqual(copy[2].back, back);
  assert.deepEqual(store.cards, live);
  assert.equal(store.photoCache.get("photo:face:p100").b64, "different");
  assert.equal(localStorage.getItem(key), source);
});

test("a malformed row or non-photo data cannot replace other cards", async () => {
  const store = await fresh();
  store.live = true;
  local(
    JSON.stringify({
      cards: [null, {}, { number: "123" }, card],
      photos: {
        "photo:face:p100": { type: "image/svg+xml", b64: "eHh4" },
        "photo:back:p100": { type: "image/jpeg", b64: "not a picture" },
      },
    }),
  );
  const copy = store.earlierCards();
  assert.equal(copy.length, 1);
  assert.equal(copy[0].card.number, card.number);
  assert.equal(copy[0].face, null);
  assert.equal(copy[0].back, null);
});

test("the built page offers Exit on the wallet and a failed load, and the settings version follows the app", () => {
  const built = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const source = readFileSync(new URL("./src/js/screens/settings.mjs", import.meta.url), "utf8");
  const manifest = JSON.parse(readFileSync(new URL("./src/manifest.json", import.meta.url), "utf8"));
  assert.ok(built.includes("data-zapli-exit") && built.includes(".app.close()"));
  assert.ok((built.match(/exitButton\(\)/g) || []).length >= 3);
  assert.ok(source.includes('"' + manifest.app.version + '"'));
});
