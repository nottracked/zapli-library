import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const manifest = JSON.parse(html.match(/<script [^>]+id="zapli-manifest">([\s\S]*?)<\/script>/)[1]);
const script = html.slice(html.indexOf("async function makeRenderer"));

test("an unavailable WebGL 2 context reports the graphics requirement, not a different walk", async () => {
  const renderer = script.slice(0, script.indexOf("const hdr"));
  const invoke = runInNewContext(renderer + "\n} makeRenderer");
  const calls = [];
  await assert.rejects(invoke({ getContext(kind) { calls.push(kind); return null; } }), error => {
    assert.equal(error.message, "WebGL 2");
    return true;
  });
  assert.deepEqual(calls, ["webgl2"]);
  assert.ok(!html.includes("Full speed for Thermae"));
});

test("the library app runs offline in either orientation", () => {
  assert.equal(manifest.app.id, "library/still-places");
  assert.equal(manifest.app.name, "Still Places");
  assert.equal(manifest.app.license, "GPL-3.0-or-later");
  assert.equal(manifest.app.version, "1.0.0");
  assert.deepEqual(manifest.permissions, {});
  assert.equal(manifest.web.orientation, "any");
  assert.ok(Buffer.byteLength(html) <= 10 * 1024 * 1024);
  assert.doesNotMatch(html, /<(?:script|img|link) [^>]*(?:src|href)="(?:https?:|\/\/)/i);
  assert.equal(html.match(/<button id="place-[^"]+"/g).length, 5);
  for (const [, id] of script.matchAll(/byId\("([^"]+)"\)/g)) assert.ok(html.includes('id="' + id + '"') || html.includes('box.id = "' + id + '"'), id);
  for (const [, tag] of html.matchAll(/<(input [^>]+|select [^>]+)>/g)) assert.match(tag, /aria-label=/);
});

test("an idle gallery does not render a hidden scene or poll the gamepad every frame", () => {
  const animation = script.slice(script.indexOf("function animate"), script.indexOf("const dt =", script.indexOf("function animate")));
  assert.ok(animation.includes("document.hidden") && animation.includes("!places.hidden"));
  assert.ok(!animation.includes("requestAnimationFrame"));
  assert.ok(!html.includes("ease-in-out infinite"));
});
