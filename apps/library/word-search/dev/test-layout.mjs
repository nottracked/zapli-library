// Run with playwright-core and a local Chromium browser. CHROME may point at a custom executable.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const pageSource = readFileSync(new URL("../package/index.html", import.meta.url), "utf8");
const header = pageSource.slice(pageSource.indexOf('<div class="status"'), pageSource.indexOf('<div class="board-wrap"'));
const css = readFileSync(new URL("../package/css/app.css", import.meta.url), "utf8");
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const width of [412, 416, 420, 424, 428, 432, 436, 440, 444, 448, 452, 456, 360, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    // Android text zoom can double the glyphs even when em-based sizes have been reduced.
    await page.setContent(
      '<!doctype html><html lang="sk"><style>' + css +
      ':root{--tz:2} .mode{font-size:19px} #btn-switch{font-size:17px;padding-inline:12px} .progress{font-size:26px}</style>' +
      '<div class="play">' + header + '</div></html>',
    );
    const metrics = await page.evaluate(() => {
      const byId = id => document.getElementById(id);
      byId("theme-name").textContent = "More";
      const field = byId("mode-label");
      field.textContent = "Osemsmerovka 1 · 7 × 7";
      byId("progress").textContent = "0/7";
      byId("btn-switch").textContent = "Dnešná osemsmerovka";
      return { reserve: field.clientWidth, text: field.scrollWidth, page: document.body.scrollWidth };
    });
    assert.ok(metrics.text <= metrics.reserve + 1, "The Slovak puzzle name runs into the score at " + width);
    assert.ok(metrics.page <= width + 1);
    await page.close();
  }
} finally {
  await browser.close();
}
