import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const { en, sk } = runInNewContext("(" + html.match(/const STRINGS = (\{[\s\S]+?\n            \});/)[1] + ")");
assert.deepEqual(Object.keys(sk).sort(), Object.keys(en).sort());
const page = html.slice(html.indexOf("const locale ="));
for (const key of Object.keys(en)) {
  assert.equal(typeof en[key], typeof sk[key], key);
  assert.ok(en[key] && sk[key], key);
  assert.ok(page.includes('"' + key + '"') || html.includes('data-tab="' + key + '"'), "Unused text " + key);
}
for (const [, key] of page.matchAll(/\b(?:t|tn)\("([^"]+)"/g)) {
  assert.ok(en[key] && sk[key], "Missing text " + key);
}
console.log("Music Player translations checked", Object.keys(en).length);
