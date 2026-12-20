import assert from "node:assert/strict";
import { html, page } from "./page.mjs";
for (const language of ["en", "sk-SK", "cs-CZ"]) {
  const { main, sheet, tap } = await page(language);
  assert.ok(main.innerHTML.includes("Witmix"));
  assert.ok(main.innerHTML.includes("data-zapli-exit"));
  tap("settings");
  assert.ok(sheet.open);
  assert.ok(sheet.innerHTML.includes("Witmix · 1.2.0"));
  // The microphone switch; this stand-in has no microphone, so it says so in one sentence and stays off.
  assert.match(sheet.innerHTML, /<button data-action="mic" role="switch" aria-checked="false" class="toggle" disabled>/);
  assert.match(sheet.innerHTML, /class="mic-note" role="status">[^<]+</);
  const screens = [main.innerHTML, sheet.innerHTML];
  // The sheet of a new game, with its two ways to start, a speaking game's with its switch, and the help on levels.
  tap("game-lake");
  screens.push(sheet.innerHTML);
  tap("game-brief");
  assert.match(sheet.innerHTML, /class="voice-note"[\s\S]*data-action="mic"/);
  screens.push(sheet.innerHTML);
  tap("levels");
  screens.push(sheet.innerHTML);
  for (const html of screens) {
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/);
    for (const [, attrs, body] of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const label = body.replace(/<svg\b[\s\S]*?<\/svg>|<[^>]+>/g, "").trim();
      assert.ok(label || /aria-label="[^"]+"/.test(attrs), attrs);
    }
    for (const [input] of html.matchAll(/<input\b[^>]*>/g)) assert.match(input, /aria-label="[^"]+"/);
  }
  assert.ok(!(await page(language, false)).main.innerHTML.includes("data-zapli-exit"));
}
assert.match(html, /\.hero-plan i \{ white-space: nowrap; min-width: 2em; min-height: 2em;/);
assert.match(html, /\.st-bar > div \{ order: 4; flex: 1 0 100%;/);
assert.match(html, /\[data-zapli-exit\]\s*\{\s*min-height: 48px; min-width: 48px;/);
console.log("Passed home and settings controls, version, Exit support and readable session numbers.");
