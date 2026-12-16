import assert from "node:assert/strict";
import { html, page } from "./page.mjs";
for (const language of ["en", "sk-SK", "cs-CZ"]) {
  const { main, sheet, tap } = await page(language);
  assert.ok(main.innerHTML.includes("Witmix"));
  assert.ok(main.innerHTML.includes("data-zapli-exit"));
  tap("settings");
  assert.ok(sheet.open);
  assert.ok(sheet.innerHTML.includes("Witmix · 1.0.0"));
  for (const tag of [main, sheet]) {
    assert.doesNotMatch(tag.innerHTML, /undefined|NaN|\[object Object\]/);
    for (const [, attrs, body] of tag.innerHTML.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const label = body.replace(/<svg\b[\s\S]*?<\/svg>|<[^>]+>/g, "").trim();
      assert.ok(label || /aria-label="[^"]+"/.test(attrs), attrs);
    }
  }
  assert.ok(!(await page(language, false)).main.innerHTML.includes("data-zapli-exit"));
}
assert.match(html, /\.hero-plan i \{ white-space: nowrap; min-width: 2em; min-height: 2em;/);
assert.match(html, /\.st-bar > div \{ order: 4; flex: 1 0 100%;/);
assert.match(html, /\[data-zapli-exit\]\s*\{\s*min-height: 48px; min-width: 48px;/);
console.log("Passed home and settings controls, version, Exit support and readable session numbers.");
