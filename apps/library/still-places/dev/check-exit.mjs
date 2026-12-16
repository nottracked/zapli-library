import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const startup = html.slice(html.indexOf("const phrases ="), html.indexOf("const byId ="));
async function open(zapli) {
  const elements = {
    exit: { hidden: true },
    exitNote: { hidden: true },
    places: { hidden: false },
  };
  const globals = {
    navigator: { language: "en" },
    document: { hidden: false },
    places: elements.places,
    byId: id => elements[id],
    zapli,
    setTimeout,
    translateGallery() {},
    run() {},
  };
  globals.window = globals;
  const source = startup.replace(/function translateGallery\(\) \{[\s\S]*?\n\}/, "");
  await runInNewContext(source + "\nglobalThis.save = comfort.save; prepare()", globals);
  return { ...elements, globals, save: globals.save };
}
test("a visible Exit needs a ready host with close support", async () => {
  assert.match(html, /<button id="exit" data-zapli-exit hidden>Exit<\/button>/);
  for (const host of [undefined, {}, { ready: Promise.reject(new Error("Unavailable")) },
    { supports: () => false, app: { close() {} } }, { supports: () => true }]) {
    const { exit } = await open(host);
    assert.ok(exit.hidden);
  }
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  const result = open({ ready, supports: key => key === "app.close", app: { close() {} } });
  release();
  assert.ok(!(await result).exit.hidden);
});

test("Stay, repeated taps, refusal, retry and leaving the page", async () => {
  let calls = 0, prompts = 0, answer;
  const { globals, exit, exitNote, places } = await open({
    supports: key => key === "app.close",
    app: { locale: () => "cs-CZ", close() { if (++calls === 1) throw Error("Cancelled"); } },
  });
  globals.confirmToolExit = lang => {
    assert.equal(lang, "cs");
    prompts++;
    return new Promise(resolve => { answer = resolve; });
  };
  const stay = exit.onclick();
  await exit.onclick();
  assert.equal(prompts, 1);
  answer(false);
  await stay;
  assert.equal(calls, 0);
  const leaving = exit.onclick();
  globals.document.hidden = true;
  answer(true);
  await leaving;
  globals.document.hidden = false;
  places.hidden = true;
  await exit.onclick();
  places.hidden = false;
  assert.equal(calls, 0);
  const reject = exit.onclick();
  answer(true);
  await reject;
  assert.equal(calls, 1);
  assert.equal(exit.disabled, false);
  assert.equal(exitNote.hidden, false);
  assert.match(exitNote.textContent, /Zkuste/);
  const retry = exit.onclick();
  answer(true);
  await retry;
  assert.equal(calls, 2);
  assert.equal(prompts, 4);
  assert.ok(exitNote.hidden);
});

test("the pending comfort preference is written before the Exit question", async () => {
  let finish;
  const order = [];
  const { globals, exit, save } = await open({
    supports: key => key === "app.close",
    app: { close: () => order.push("exit") },
    data: { kv: { async set() {
      await new Promise(resolve => { finish = resolve; });
      order.push("save");
    } } },
  });
  globals.confirmToolExit = async () => {
    order.push("question");
    return true;
  };
  save({ steps: 47, sway: true });
  const result = exit.onclick();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(order, []);
  finish();
  await result;
  assert.deepEqual(order, ["save", "question", "exit"]);
});
