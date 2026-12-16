// Run with node --test dev/check-saves.mjs. Use the same storage code the game boots.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const storeCode = html.slice(html.indexOf("const SAVE_KEY ="), html.indexOf("let S = Store.data.settings"));
const key = "gridfire.save";
const game = (games, savedAt) => ({
  v: 1,
  savedAt,
  settings: { volume: games / 10 },
  progress: { games, unlocked: games, best: { 0: games * 10 } },
  meta: { v: 1, xp: games * 100 },
  snapshot: { si: 0, wave: 1, score: games * 10, at: games * 100 },
});

async function load(local, remote, fail = {}) {
  const values = { local, remote, writes: [], active: 0, peak: 0 };
  const kv = {
    async get(name) {
      assert.equal(name, key);
      if (fail.readRemote) throw new Error("unavailable");
      return values.remote;
    },
    async set(name, value) {
      assert.equal(name, key);
      if (fail.write) throw new Error("out of space");
      values.peak = Math.max(values.peak, ++values.active);
      if (fail.delay && values.active === 1) await new Promise((resolve) => setTimeout(resolve, 10));
      values.remote = value;
      values.writes.push(value);
      values.active--;
    },
  };
  const localStorage = {
    getItem(name) {
      if (fail.readLocal) throw new Error("unavailable");
      if (name === key && fail.malformed) return "{";
      return name === key && values.local ? JSON.stringify(values.local) : null;
    },
    setItem(name, text) {
      if (name !== key) return;
      if (fail.write || fail.writeLocal) throw new Error("out of space");
      values.local = JSON.parse(text);
    },
    removeItem() {},
  };
  const store = runInNewContext(storeCode + "\nStore", {
    host: fail.offline ? null : { data: { kv } },
    localStorage,
    avail: () => true,
    withTimeout: (promise) => promise,
    Date: { now: () => 1000 },
  });
  await store.init();
  return { store, values };
}

test("a legacy device run survives a stale app save, two launches and a reversible switch", async () => {
  const { store, values } = await load(game(7), { ...game(1), snapshot: null });
  assert.equal(store.data.progress.games, 7);
  assert.equal(store.data.snapshot.score, 70);
  assert.equal(store.data.meta.xp, 700);
  assert.equal(store.data.settings.volume, 0.7);
  assert.equal(await store.save(), true);
  const reopened = await load(values.local, values.remote);
  assert.equal(reopened.store.data.progress.games, 7);
  assert.equal(reopened.store.alternate.progress.games, 1);
  assert.equal(await reopened.store.switchSave(), true);
  const switched = await load(reopened.values.local, reopened.values.remote);
  assert.equal(switched.store.data.progress.games, 1);
  assert.equal(switched.store.data.snapshot, null);
  assert.equal(switched.store.alternate.snapshot.score, 70);
  assert.equal(await switched.store.switchSave(), true);
  assert.equal(switched.store.data.progress.games, 7);
});

test("read a whole save by date in either direction, including a cleared run", async () => {
  const newer = { ...game(2, 200), snapshot: null };
  for (const pair of [
    [game(8, 100), newer],
    [newer, game(8, 100)],
  ]) {
    const { store } = await load(...pair);
    assert.equal(store.data.progress.games, 2);
    assert.equal(store.data.snapshot, null);
    assert.equal(store.alternate, null);
    await store.save();
  }
});

test("no extra save for identical progress, but keep both sides of a tie or a missing date", async () => {
  assert.equal((await load(game(2), game(2))).store.alternate, null);
  for (const stamp of [undefined, 250, Number.MAX_SAFE_INTEGER]) {
    const { store, values } = await load(game(2, 250), game(7, stamp));
    assert.equal(store.data.progress.games, 2);
    assert.equal(store.alternate.progress.games, 7);
    assert.equal(store.stamp, 1000);
    await store.save();
    assert.equal(values.local.savedAt, 1001);
  }
});

test("a missing or malformed copy falls back to the other, even when it has no timestamp", async () => {
  const a = await load(null, game(3), { malformed: true });
  assert.equal(a.store.data.progress.games, 3);
  const b = await load(game(4), { savedAt: 500, progress: [] });
  assert.equal(b.store.data.progress.games, 4);
  const c = await load(game(5), null, { offline: true });
  assert.equal(c.store.data.progress.games, 5);
  assert.equal(await c.store.save(), true);
});

test("opening without one store never makes an untouched, older game the newest", async () => {
  const local = game(5, 200);
  const remote = game(1, 100);
  const unavailable = await load(local, remote, { readLocal: true });
  await unavailable.store.save({ unchanged: true });
  const restored = await load(unavailable.values.local, unavailable.values.remote);
  assert.equal(restored.store.data.progress.games, 5);
});

test("an unreadable store is never overwritten", async () => {
  const a = await load(game(8), game(1), { readLocal: true });
  await a.store.save();
  assert.equal(a.values.local.progress.games, 8);
  const b = await load(game(2), game(6), { readRemote: true });
  await b.store.save();
  assert.equal(b.values.remote.progress.games, 6);
});

test("the other pilot survives a full local store on the first launch", async () => {
  const { store, values } = await load(game(7), game(2), { writeLocal: true });
  assert.equal(await store.save({ unchanged: true }), true);
  const reopened = await load(values.local, values.remote);
  assert.equal(reopened.store.data.progress.games, 7);
  assert.equal(reopened.store.alternate?.progress.games, 2);
});

test("a failed save leaves the original pair and the selected run intact", async () => {
  const { store, values } = await load(game(7), game(2), { write: true });
  assert.equal(await store.save(), false);
  assert.equal(await store.switchSave(), false);
  assert.equal(store.data.progress.games, 7);
  assert.equal(values.local.progress.games, 7);
  assert.equal(values.remote.progress.games, 2);
});

test("switching saves never exposes the second run to the previous game's writes", async () => {
  const { store, values } = await load(game(7), game(2), { delay: true });
  const previous = store.data;
  const switchPromise = store.switchSave();
  assert.equal(store.data, previous);
  assert.equal(await store.switchSave(), false);
  assert.equal(await store.save(), false);
  assert.equal(await switchPromise, true);
  assert.equal(store.data.progress.games, 2);
  assert.equal(values.local.alternate.progress.games, 7);
  assert.equal(values.remote.alternate.progress.games, 7);
});

test("a slow app write cannot land last, even when saves share a millisecond", async () => {
  const { store, values } = await load(game(1), null, { delay: true });
  const first = store.save();
  store.data.progress.games = 3;
  const second = store.save();
  await Promise.all([first, second]);
  assert.equal(values.peak, 1);
  assert.equal(values.remote.progress.games, 3);
  assert.deepEqual(values.local, JSON.parse(JSON.stringify(values.remote)));
  assert.ok(values.remote.savedAt > 1000);
});

test("every language distinguishes returning to sectors from closing Litadlo and explains both saves", () => {
  const section = html.slice(html.indexOf("const STRINGS ="), html.indexOf("const lang = (() =>"));
  const text = runInNewContext(section + "\nSTRINGS");
  for (const [lang, exit] of Object.entries({ en: "Exit", sk: "Ukončiť", cs: "Ukončit" })) {
    const t = text[lang];
    assert.equal(t.exit, exit);
    assert.match(t.saveExit, /sector|sektor/i);
    assert.ok(t.exitWarning && t.switchDetail && t.saveHint && t.eraseBoth);
    assert.match(t.otherSave({ sectors: 2, total: 8, xp: 123 }), /2.*8.*123/);
  }
});

test("the pause screen stays open until a successful save and an explicit Exit", async () => {
  const section = html.slice(html.indexOf("let leaving = false;"), html.indexOf("function wirePlatform()"));
  const events = [];
  const pause = { open: true, close() { events.push("dismiss pause"); } };
  let leave = false;
  const exit = runInNewContext(section + "\nexitGame", {
    document: { hidden: false },
    $: () => pause,
    Store: { save: async () => events.push("save") },
    withTimeout: (promise) => promise,
    window: {
      confirmToolExit: async () => {
        events.push("ask");
        return leave;
      },
      zapli: { app: { close: async () => events.push("close") } },
    },
  });
  const button = { currentTarget: { getClientRects: () => [{}] } };
  await exit(button);
  assert.deepEqual(events, ["save", "ask"]);
  leave = true;
  await exit(button);
  assert.deepEqual(events.slice(2), ["save", "ask", "dismiss pause", "close"]);
});
