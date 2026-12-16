import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const store = html.slice(html.indexOf("function createComfortStore("), html.indexOf("function installExit("));
const key = "still-places.comfort";
const choice = { steps: 21, sway: false };
const other = { steps: 88, sway: true };

function setup(kv, localStorage = {}) {
  const box = { zapli: { data: { kv } }, localStorage };
  box.window = box;
  return runInNewContext(store + "\ncomfort", box);
}
test("a version line in the settings matches the manifest", () => {
  const version = JSON.parse(html.match(/<script [^>]+id="zapli-manifest">([\s\S]*?)<\/script>/)[1]).app.version;
  const dialog = html.slice(html.indexOf('<dialog id="settings"'), html.indexOf("</dialog>"));
  assert.ok(dialog.includes(">Still Places " + version + "<"));
});
test("preferences follow the app into backups when a store is present", async () => {
  const db = new Map();
  const kv = {
    async set(k, value) { db.set(k, value); },
    async get(k) { return db.get(k); },
  };
  const host = setup(kv);
  assert.equal(await host.save(choice), true);
  assert.deepEqual(db.get(key), choice);
  const reopened = setup(kv);
  assert.deepEqual(await reopened.load(), choice);
});
test("browser and Exit-only imports use browser storage", async () => {
  const db = new Map();
  const browser = {
    getItem: k => db.get(k) ?? null,
    setItem: (k, value) => db.set(k, value),
  };
  const host = setup(null, browser);
  assert.equal(await host.save(choice), true);
  assert.deepEqual(JSON.parse(db.get(key)), choice);
  const reopened = setup(null, browser);
  assert.deepEqual(JSON.parse(JSON.stringify(await reopened.load())), choice);
});
test("denied storage keeps choices for this visit", async () => {
  const host = setup({ get() { throw Error("offline"); }, set() { throw Error("full"); } });
  assert.equal(await host.save(choice), false);
  assert.deepEqual(await host.load(), choice);
});
test("late reads cannot overwrite a change, and writes land in order", async () => {
  let release, finish;
  const writes = [];
  const host = setup({
    get() { return new Promise(resolve => { release = resolve; }); },
    async set(k, value) {
      if (value === choice) await new Promise(resolve => { finish = resolve; });
      writes.push(value);
    },
  });
  const slow = host.load();
  host.save(choice);
  host.save(other);
  release(choice);
  assert.deepEqual(await slow, other);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, []);
  finish();
  await host.pending();
  assert.deepEqual(writes, [choice, other]);
});
