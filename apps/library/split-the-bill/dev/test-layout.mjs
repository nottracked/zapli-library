// Run with playwright-core and a local Chromium browser. CHROME may point at a custom executable.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const [width, height, font] of [[360, 740, 200], [320, 640, 200], [412, 915, 100], [740, 360, 100]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
    await page.addInitScript(() => {
      window.zapli = {
        ready: Promise.resolve(), supports: m => m === "app.close",
        app: { locale: () => "sk-SK", on() {}, close() { window.exited = true; } },
      };
    });
    const url = new URL("../index.html", import.meta.url);
    await page.route("https://example.invalid/", async route => {
      const css = "<style>html {font-size:" + font + "% !important}</style>";
      await route.fulfill({ contentType: "text/html", body: readFileSync(url, "utf8").replace("</head>", css + "</head>") });
    });
    await page.goto("https://example.invalid/");
    const exit = page.locator("[data-zapli-exit]").first();
    await exit.waitFor({ timeout: 5000 });
    await page.waitForTimeout(600);
    const bounds = await exit.boundingBox();
    const visible = await exit.evaluate(el => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return [[(left+right)/2, top+4], [(left+right)/2, bottom-4], [(left+right)/2,(top+bottom)/2]]
        .every(([x,y]) => el.contains(document.elementFromPoint(x,y)));
    });
    assert.ok(visible && bounds.width >= 48 && bounds.height >= 48, "Keypad overlaps Exit at " + width);
    await exit.tap({ timeout: 2500 });
    await page.locator("#zapli-exit-confirm [data-stay]").tap({ timeout: 2500 });
    assert.ok(await page.evaluate(() => !window.exited));
    await exit.tap({ timeout: 2500 });
    await page.locator("#zapli-exit-confirm [data-leave]").tap({ timeout: 2500 });
    assert.ok(await page.evaluate(() => window.exited));
    await page.close();
  }
} finally {
  await browser.close();
}
