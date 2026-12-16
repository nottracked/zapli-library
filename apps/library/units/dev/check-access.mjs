import assert from "node:assert/strict";
import test from "node:test";
import { install, settle } from "./stand-in-dom.mjs";
import { Store } from "./src/js/store.mjs";
import * as ui from "./src/js/ui.mjs";
import { translator } from "./src/js/i18n.mjs";

install();

test("the top bar offers Exit only after the host advertises it", async () => {
  ui.ctx.t = translator("en");
  ui.ctx.zapli = null;
  assert.equal(ui.exitButton(), null);
  let count = 0;
  let ready = false;
  const z = {
    ready: Promise.resolve().then(() => {
      ready = true;
    }),
    supports: (key) => ready && key === "app.close",
    app: {
      close: async () => {
        count++;
        throw new Error("cancelled");
      },
    },
  };
  ui.ctx.zapli = z;
  assert.equal(ui.exitButton(), null);
  await z.ready;
  const btn = ui.exitButton();
  assert.equal(btn.getAttribute("aria-label"), "Exit");
  assert.equal(count, 0);
  window.confirmToolExit = async () => false;
  btn.click();
  await settle();
  assert.equal(count, 0, "Stay keeps the tool open");
  window.confirmToolExit = async () => true;
  btn.click();
  await settle();
  assert.equal(count, 1);
  await settle();
  btn.click();
  await settle();
  assert.equal(count, 2);
  ui.ctx.t = translator("sk");
  assert.equal(ui.exitButton().getAttribute("aria-label"), "Ukončiť");
  ui.ctx.t = translator("cs");
  assert.equal(ui.exitButton().getAttribute("aria-label"), "Ukončit");
  z.supports = () => false;
  assert.equal(ui.exitButton(), null);
});

test("older favourites, inputs and conversion history are separate from live data", () => {
  const store = new Store();
  store.live = true;
  const record = { category: "length", fromUnit: "m", toUnit: "km" };
  const previous = {
    favorites: [record],
    recents: [{ ...record, input: "28" }],
    state: { pairs: { length: ["km", "m"] }, text: { length: "7" } },
  };
  store.readEarlier({ getItem: (key) => (key === "units-v1" ? JSON.stringify(previous) : null) });
  assert.equal(store.earlier.favorites.length, 1);
  assert.equal(store.earlier.recents[0].input, "28");
  assert.equal(store.earlier.inputs[0].input, "7");
  assert.deepEqual(store.favorites, []);
  assert.deepEqual(store.recents, []);
  assert.equal(store.preview, null);
  store.readEarlier({ getItem: () => "{broken" });
  assert.equal(store.earlier, null);
  store.readEarlier({
    getItem: () => {
      throw new Error("blocked");
    },
  });
  assert.equal(store.earlier, null);
});
