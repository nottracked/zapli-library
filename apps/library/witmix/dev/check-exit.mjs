import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const { app } = JSON.parse(html.match(/<script [^>]+id="zapli-manifest">([\s\S]*?)<\/script>/)[1]);
assert.equal(app.name, "Witmix");
assert.equal(app.id, "library/witmix");
assert.equal(app.license, "GPL-3.0-or-later");
assert.ok(html.includes(')("Witmix");'));
assert.ok(!html.includes("Save and exit"));
assert.ok(html.includes("Back to games"));
assert.ok(html.includes("Witmix · " + app.version));
assert.ok(html.includes("data-zapli-exit"));
assert.ok(html.includes('supports?.("app.close")'));
const code = html.slice(html.indexOf("  function exitButton("), html.indexOf("  function top()"));
assert.ok(code.length > 10);
const events = [];
let answer = false;
let allow = true;
let resolve;
const context = {
  window: {
    confirmToolExit: async () => {
      events.push("ask");
      return answer;
    },
    zapli: {
      app: {
        close: async () => {
          events.push("exit");
          if (!allow) throw Error();
        },
      },
    },
  },
  document: { hidden: false },
  t: (a) => a,
  state: { language: "en" },
  notice: {},
  sheet: { open: false },
  saveError: false,
  readError: false,
  saveQueue: new Promise((done) => {
    resolve = done;
  }),
  save: () => events.push("save"),
  canExit: false,
  warn: () => events.push("warn"),
  $: () => null,
};
runInNewContext(code, context);
assert.equal(context.exitButton(), "");
context.canExit = true;
for (const [i, label] of ["Exit", "Ukončiť", "Ukončit"].entries()) {
  context.t = (...a) => a[i];
  assert.ok(context.exitButton().includes(label));
}
const first = context.requestExit();
await context.requestExit();
assert.deepEqual(events.splice(0), []);
resolve();
await first;
assert.deepEqual(events.splice(0), ["ask"]);
answer = true;
allow = false;
await context.requestExit();
assert.deepEqual(events.splice(0), ["ask", "exit"]);
allow = true;
await context.requestExit();
assert.deepEqual(events.splice(0), ["ask", "exit"]);
context.saveError = true;
await context.requestExit();
assert.deepEqual(events.splice(0), ["save", "warn"]);
context.readError = true;
await context.requestExit();
assert.deepEqual(events.splice(0), ["warn"]);
context.readError = context.saveError = false;
// Exit in the middle of a set: the set on screen is let go and saved first, so the next start opens on the home; a
// close that fails keeps it, since the question is still on screen.
context.state.onScreen = "lake";
allow = false;
await context.requestExit();
assert.deepEqual(events.splice(0), ["ask", "save", "exit", "save"]);
assert.equal(context.state.onScreen, "lake");
allow = true;
await context.requestExit();
assert.deepEqual(events.splice(0), ["ask", "save", "exit"]);
assert.equal(context.state.onScreen, null);
context.document.hidden = true;
await context.requestExit();
assert.deepEqual(events.splice(0), []);
console.log("Exit labels, write barrier, cancellation, retry, the set on screen and hidden screen passed.");
