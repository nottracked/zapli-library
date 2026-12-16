import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const games = [
  "air-hockey",
  "block-fit",
  "bricks",
  "bubbles",
  "checkers",
  "decide",
  "five-in-a-row",
  "snake",
  "star-shooter",
  "free-cells",
  "patience",
  "spider",
  "word-search",
  "word-wheel",
  "hidden-word",
];

for (const name of games) {
  const cards = ["free-cells", "patience", "spider"].includes(name);
  const main = cards ? "ui.js" : "main.mjs";
  const code = readFileSync(new URL("../apps/library/" + name + "/package/js/" + main, import.meta.url), "utf8");
  const handler = code.match(/^function offerExit\(\) \{[\s\S]*?^\}/m)?.[0];
  const words = ["word-search", "word-wheel", "hidden-word"].includes(name);
  const saved = cards ? ["persist", "flush"] : words ? ["persist"] : ["pause"];

  test(name + " asks before saving and leaving and recovers if the host refuses", async () => {
    assert.ok(handler);
    const events = [];
    let clockChecks = 0;
    let supported = false;
    let confirm;
    let deny = true;
    const button = {
      disabled: false,
      hidden: true,
      addEventListener(event, callback) {
        assert.equal(event, "click");
        this.click = callback;
      },
    };
    const host = {
      supports: (method) => supported && method === "app.close",
      app: {
        async close() {
          events.push("close");
          if (deny) throw new Error("Close refused");
        },
      },
    };
    const window = {
      confirmToolExit() {
        events.push("ask");
        return new Promise((resolve) => {
          confirm = resolve;
        });
      },
    };
    const document = {
      querySelectorAll: (selector) => (selector === "[data-zapli-exit]" ? [button] : []),
    };
    const offer = vm.runInNewContext(handler + "\nofferExit", {
      host,
      window,
      document,
      pauseForExit: () => true,
      resumeAfterExit: () => {},
      syncClock: () => clockChecks++,
      onBackground: () => events.push("pause"),
      persist: () => events.push("persist"),
      Store: { flush: () => events.push("flush") },
    });
    offer();
    assert.equal(button.hidden, true);
    assert.equal(button.click, undefined);
    supported = true;
    offer();
    assert.equal(button.hidden, false);

    const waiting = button.click();
    assert.deepEqual(events, ["ask"]);
    assert.equal(button.disabled, false);
    if (name === "word-wheel") assert.equal(clockChecks, 1, "pause while the question is open");
    confirm(false);
    await waiting;
    if (name === "word-wheel") assert.equal(clockChecks, 2, "resume on Stay");
    assert.deepEqual(events, ["ask"]);
    assert.equal(button.disabled, false);

    for (const refuse of [true, false]) {
      deny = refuse;
      events.length = 0;
      const leaving = button.click();
      assert.deepEqual(events, ["ask"]);
      confirm(true);
      await leaving;
      assert.deepEqual(events, ["ask", ...saved, "close"]);
      assert.equal(button.disabled, !refuse);
    }
    await button.click();
    assert.deepEqual(events, ["ask", ...saved, "close"]);
  });
}
