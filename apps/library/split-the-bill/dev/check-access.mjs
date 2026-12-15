import assert from "node:assert/strict";
import test from "node:test";
import { installFakeDom } from "./fake-dom.mjs";
import { sampleDrafts, sampleBills, samplePeople } from "./src/js/sample.mjs";
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
import { Store } from "./src/js/store.mjs";
import * as ui from "./src/js/ui.mjs";
import { translator } from "./src/js/i18n.mjs";

installFakeDom();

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
  const order = [];
  const btn = ui.exitButton(() => order.push("save"));
  assert.equal(btn.getAttribute("aria-label"), "Exit");
  assert.equal(count, 0);
  btn.click();
  assert.equal(count, 1);
  assert.deepEqual(order, ["save"]);
  await settle();
  btn.click();
  await settle();
  assert.equal(count, 2);
  ui.ctx.t = translator("sk");
  assert.equal(ui.exitButton().getAttribute("aria-label"), "Ukončiť");
  z.supports = () => false;
  assert.equal(ui.exitButton(), null);
});

test("viewing the previous local draft and history never writes to the current copy", () => {
  const s = new Store();
  s.live = true;
  const previous = { draft: sampleDrafts()[0].draft, bills: sampleBills(), people: samplePeople() };
  const old = JSON.stringify(previous);
  s.readEarlier({ getItem: (key) => (key === "split-the-bill-v1" ? old : null) }, "en");
  assert.equal(s.earlier.draft.currency, previous.draft.currency);
  assert.equal(s.earlier.bills.length, previous.bills.length);
  assert.equal(s.earlier.people.length, previous.people.length);
  assert.deepEqual(s.billRecords, []);
  assert.deepEqual(s.people, []);
  assert.equal(s.draft, null);
  s.readEarlier({ getItem: () => "{broken" }, "en");
  assert.equal(s.earlier, null);
  s.readEarlier(
    {
      getItem: () => {
        throw new Error("blocked");
      },
    },
    "en",
  );
  assert.equal(s.earlier, null);
});
