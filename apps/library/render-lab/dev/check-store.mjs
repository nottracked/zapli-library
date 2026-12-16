import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const storeSource = html.slice(html.indexOf("const store ="), html.indexOf("// opts holds"));

function open(host = true) {
  const local = new Map();
  const native = new Map();
  const kv = {
    get: async (key) => native.get(key),
    set: async (key, value) => native.set(key, value),
  };
  const store = vm.runInNewContext(storeSource + "\nstore", {
    localStorage: { getItem: (key) => local.get(key), setItem: (key, value) => local.set(key, value) },
    window: host ? { zapli: { data: { kv } } } : { zapli: { app: {} } },
  });
  return { store, local, native };
}

test("a previous local copy can be opened without replacing either set of results", async () => {
  const { store, native, local } = open();
  native.set("settings", '{"quality":"eco"}');
  local.set("render-lab:settings", '{"quality":"max"}');
  local.set("render-lab:bench", '[{"date":3}]');
  assert.equal((await store.get("settings", {})).quality, "eco");
  assert.equal(store.hasEarlierCopy(), true);
  store.selectLocal(true);
  assert.equal((await store.get("settings", {})).quality, "max");
  assert.equal((await store.get("bench", []))[0].date, 3);
  await store.set("settings", { quality: "high" });
  store.selectLocal(false);
  assert.equal((await store.get("settings", {})).quality, "eco");
  assert.equal((await store.get("bench", [])).length, 0);
  assert.equal(JSON.parse(local.get("render-lab:settings")).quality, "high");
});

test("no switch when there is no previous copy or only Exit is available", async () => {
  assert.equal(open().store.hasEarlierCopy(), false);
  const { store, local } = open(false);
  await store.set("bench", [{ date: 2 }]);
  assert.equal(store.hasEarlierCopy(), false);
  assert.equal(JSON.parse(local.get("render-lab:bench"))[0].date, 2);
});

test("the home page has an opt-in Exit control", () => {
  assert.ok(html.includes("data-zapli-exit"));
  assert.ok(html.includes('can("app.close")'));
  assert.ok(html.includes("Z.app.close()"));
});
