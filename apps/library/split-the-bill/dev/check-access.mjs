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
  document.body.appendChild(btn);
  assert.equal(btn.getAttribute("aria-label"), "Exit");
  assert.equal(count, 0);
  window.confirmToolExit = async () => {
    order.push("ask");
    return false;
  };
  btn.click();
  await settle();
  assert.equal(count, 0, "Stay keeps the tool open");
  assert.deepEqual(order, ["save", "ask"]);
  window.confirmToolExit = async () => {
    order.push("ask");
    return true;
  };
  btn.click();
  await settle();
  assert.equal(count, 1);
  assert.deepEqual(order, ["save", "ask", "save", "ask"]);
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

test("a slow or failed draft write cannot close the page", async () => {
  const events = [];
  const s = new Store();
  s.live = true;
  let write = Promise.withResolvers();
  ui.ctx.zapli = s.zapli = {
    supports: () => true,
    app: { close: async () => events.push("close") },
    data: { kv: { set: () => write.promise } },
  };
  window.confirmToolExit = async () => {
    events.push("ask");
    return true;
  };
  const btn = ui.exitButton(() => s.saveDraft({ amount: "20" }));
  document.body.appendChild(btn);
  btn.click();
  btn.click();
  await settle();
  assert.deepEqual(events, [], "wait for the bill");
  write.reject(new Error("quota"));
  await settle();
  assert.deepEqual(events, [], "stay on the bill after a failure");
  write = Promise.withResolvers();
  btn.click();
  write.resolve();
  await settle();
  assert.deepEqual(events, ["ask", "close"], "the retry gets its own question");
});

test("a slower earlier save cannot overwrite the final draft", async () => {
  const s = new Store();
  s.live = true;
  const first = Promise.withResolvers();
  const writes = [];
  s.zapli = { data: { kv: {
    async set(_key, bill) {
      if (bill.amount === "2") await first.promise;
      writes.push(bill.amount);
    },
  } } };
  const old = s.saveDraft({ amount: "2" });
  const last = s.saveDraft({ amount: "20" });
  await settle();
  first.resolve();
  await Promise.all([old, last]);
  assert.deepEqual(writes, ["2", "20"]);
});

test("the browser preview reports a full storage instead of losing the bill on exit", async () => {
  const s = new Store();
  s.openPreview({ getItem: () => null, setItem() { throw new Error("quota"); } }, "cs", false);
  assert.equal(await s.saveDraft({ amount: "20" }), false);
  assert.equal(s.draft.amount, "20");
});
