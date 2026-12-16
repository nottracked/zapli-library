// Check the copies that go to phones and exercise the dialog without a browser.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = (file) => readFileSync(file, "utf8");
const root = new URL("../apps/library/", import.meta.url);
const missing = [];
let pages = 0;
for (const name of readdirSync(root)) {
  const dir = new URL(name + "/", root);
  if (existsSync(new URL("app.json", dir))) continue;
  const isPackage = existsSync(new URL("package/manifest.json", dir));
  const folder = isPackage ? new URL("package/", dir) : dir;
  const html = read(new URL("index.html", folder));
  const code = [html];
  if (isPackage) {
    const { web } = JSON.parse(read(new URL("manifest.json", folder)));
    for (const file of Object.keys(web.files)) {
      if (/\.m?js$/.test(file)) code.push(read(new URL(file, folder)));
    }
  }
  const exits = code.filter((file) => file.includes(".app.close()"));
  if (!html.includes("data-exit-dialog") || !exits.length ||
      exits.some((file) => !file.includes("window.confirmToolExit("))) missing.push(name);
  pages++;
}
assert.deepEqual(missing, [], "Missing Exit confirmation");
assert.ok(pages > 0);
const guide = read(new URL("../guide/prompt.txt", import.meta.url));
for (const part of ["Exit this tool?", "Stay", "confirmation", "zapli.app.close()"]) assert.ok(guide.includes(part));
const helper = read(new URL("exit-dialog.js", import.meta.url));
for (const [lang, text, stayText, leaveText] of [
  ["en", "Exit this tool?", "Stay", "Exit"],
  ["sk-SK", "Ukončiť nástroj?", "Zostať", "Ukončiť"],
  ["cs", "Ukončit nástroj?", "Zůstat", "Ukončit"],
  ["de", "Exit this tool?", "Stay", "Exit"],
]) {
  const window = new EventTarget();
  let dialog;
  const document = Object.assign(new EventTarget(), {
    documentElement: { lang },
    body: { append(node) { assert.ok(!dialog); dialog = node; } },
    createElement(tag) {
      const children = [];
      const attributes = new Set();
      return Object.assign(new EventTarget(), {
        setAttribute(name) { attributes.add(name); },
        append(...nodes) { children.push(...nodes); },
        querySelector(key) {
          if (key === tag || attributes.has(key.slice(1, -1))) return this;
          for (const child of children) {
            const found = child.querySelector(key);
            if (found) return found;
          }
        },
        showModal() { this.open = true; },
        close() { this.open = false; this.dispatchEvent(new Event("close")); },
        remove() { dialog = undefined; },
      });
    },
  });
  runInNewContext(helper, { window, document });
  for (const action of ["stay", "cancel", "hide", "leave"]) {
    const answer = window.confirmToolExit();
    assert.equal(dialog.open, true);
    assert.equal(dialog.querySelector("h2").textContent, text);
    assert.equal(dialog.querySelector("[data-stay]").textContent, stayText);
    assert.equal(dialog.querySelector("[data-leave]").textContent, leaveText);
    assert.equal(await window.confirmToolExit(), false);
    if (action === "hide") window.dispatchEvent(new Event("pagehide"));
    else if (action === "cancel") dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    else dialog.querySelector("[data-" + action + "]").dispatchEvent(new Event("click"));
    assert.equal(await answer, action === "leave");
    assert.equal(dialog, undefined);
  }
}
console.log(pages + " web tools. Stay, cancel, leaving the page, repeated taps and Exit passed.");
