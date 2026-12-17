import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const clock = code.match(/\/\/ The clock runs[\s\S]*?function syncTimer\(\) \{[\s\S]*?^                \}/m)[0];
const exit = code.match(/button\.addEventListener\("click", async \(\) => \{\n +if \(button\.disabled[\s\S]*?^                            \}\);/m)[0];

test("Stay and a refused Exit count only time spent playing", async () => {
  let now = 0;
  let answer;
  const button = { addEventListener: (_, click) => (button.click = click), disabled: false };
  const page = {
    game: { started: true, elapsed: 0 },
    runningSince: null,
    ticker: null,
    hostPaused: false,
    Date: { now: () => now },
    button,
    document: { hidden: false },
    window: {
      setInterval: () => 1,
      clearInterval() {},
      confirmToolExit: () => new Promise((resolve) => (answer = resolve)),
    },
    host: { app: { close: async () => { throw new Error("refused"); } } },
    tick() {},
    updateStatus() {},
    persist() {},
    Store: { flush() {} },
  };
  vm.runInNewContext(clock + "\n" + exit + "\nsyncTimer()", page);
  for (const confirm of [false, true]) {
    now += 1000;
    const pending = button.click();
    assert.equal(page.runningSince, null);
    now += 5000;
    answer(confirm);
    await pending;
    assert.equal(page.runningSince, now);
  }
  assert.equal(page.game.elapsed, 2000);
  const pending = button.click();
  page.hostPaused = true;
  answer(false);
  await pending;
  assert.equal(page.runningSince, null, "Stay while backgrounded must not restart the clock");
  page.hostPaused = false;
  page.syncTimer();
  assert.equal(page.runningSince, now);
});

test("The landscape toolbar makes space when Exit wraps without horizontal overflow", () => {
  const fit = code.match(/^( *)function fitBands\(\) \{[\s\S]*?^\1\}/m)[0];
  const classes = new Set();
  const classList = {
    add: (name) => classes.add(name),
    remove: (...names) => names.forEach((name) => classes.delete(name)),
    toggle: (name, flag) => (flag ? classes.add(name) : classes.delete(name)),
  };
  const top = { scrollWidth: 320, clientWidth: 320 };
  const status = { getBoundingClientRect: () => ({ bottom: 40 }) };
  let y = 52;
  const tools = { getBoundingClientRect: () => ({ top: y }) };
  const nodes = { ".top": top, ".toolbar": { scrollWidth: 248, clientWidth: 248 }, ".status": status, ".tools": tools };
  const page = {
    root: { classList },
    document: { querySelector: (selector) => nodes[selector] },
    window: { matchMedia: () => ({ matches: true }) },
  };
  vm.runInNewContext(fit, page);
  page.fitBands();
  assert.ok(classes.has("compact"));
  y = 2;
  page.fitBands();
  assert.ok(!classes.has("compact"));
});
