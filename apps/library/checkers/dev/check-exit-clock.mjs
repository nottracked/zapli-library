import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../package/js/main.mjs", import.meta.url), "utf8");
const clock = code.slice(code.indexOf("// ---- the clock"), code.indexOf('document.addEventListener("visibilitychange"'));
const offer = code.match(/^function offerExit\(\) \{[\s\S]*?^\}/m)[0];

test("Exit holds the match clock through Stay, a refusal and a hidden page", async () => {
  const button = { addEventListener: (_, click) => (button.click = click), disabled: false };
  let now = 1;
  let answer;
  const game = { seconds: 0 };
  const page = {
    active: () => game,
    clockStart: now,
    Date: { now: () => now },
    document: { hidden: false, querySelectorAll: () => [button] },
    window: { confirmToolExit: () => new Promise((resolve) => (answer = resolve)) },
    host: { supports: () => true, app: { close: async () => { throw new Error("refused"); } } },
    stopReplayTimer() {},
    saveCurrent() {},
    board: { skip() {} },
    store: { flush() {} },
    sound: { suspend() {} },
  };
  vm.runInNewContext(clock + "\n" + offer + "\nofferExit()", page);
  for (const confirm of [false, true]) {
    now += 1000;
    const pending = button.click();
    assert.equal(page.clockStart, 0);
    now += 5000;
    answer(confirm);
    await pending;
    assert.equal(page.clockStart, now);
  }
  assert.equal(game.seconds, 2);
  const pending = button.click();
  page.document.hidden = true;
  answer(false);
  await pending;
  assert.equal(page.clockStart, 0);
});

test("the computer can finish thinking but cannot move during Exit or while hidden", async () => {
  const think = code.match(/^async function think\(\) \{[\s\S]*?^\}/m)[0];
  const game = { started: 1, seconds: 0, moves: [] };
  const page = {
    active: () => game,
    clockStart: 0,
    document: { hidden: false },
    thinking: false,
    thinkToken: 0,
    MIN_THINK: 0,
    performance: { now: () => 1 },
    renderPlay() {},
    M: { actor: () => "ai", aiRequest() {}, rulesOf() {} },
    R: { moveName: () => "move" },
    ask: async () => "reply",
    findMove: (_, move) => move,
    commit: (g, move) => g.moves.push(move),
  };
  vm.runInNewContext(clock + "\n" + think, page);
  const pending = page.think();
  page.pauseForExit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(game.moves, []);
  page.document.hidden = true;
  page.resumeAfterExit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(game.moves, []);
  page.document.hidden = false;
  page.resumeMatch();
  await pending;
  assert.deepEqual(game.moves, ["reply"]);
});
