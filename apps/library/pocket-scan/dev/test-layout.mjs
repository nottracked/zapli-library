// Run with playwright-core and a local Chromium browser. CHROME may point at a custom executable.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
    for (const [width, height, scale, locale] of [[402, 811, 100, "en"], [360, 740, 100, "en"], [320, 640, 200, "sk"], [740, 360, 100, "en"]]) {
        const page = await browser.newPage({ viewport: { width, height }, locale, isMobile: true, hasTouch: true });
        await page.addInitScript(lang => {
            window.zapli = {
                ready: Promise.resolve(), supports: () => true,
                app: { locale: () => lang, on() {}, close() {} },
            };
        }, locale);
        await page.goto(new URL("../index.html", import.meta.url).href);
        await page.addStyleTag({ content: "html {font-size: " + scale + "% !important}" });
        await page.waitForSelector(".empty p", { timeout: 5000 });
        const dock = page.locator(".dock");
        const actions = await dock.boundingBox();
        const text = page.locator(".empty p");
        const available = await text.evaluate(el => {
            let parent = el.parentElement;
            while (parent.parentElement && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) {
                parent = parent.parentElement;
            }
            return parent.getBoundingClientRect().bottom;
        });
        assert.ok(available <= actions.y + 1, "The camera covers the scrollable instructions at " + width);
        assert.ok(actions.y + actions.height <= height + 1);
        await text.evaluate(el => el.scrollIntoView({ block: "end" }));
        const end = await text.boundingBox();
        assert.ok(end.y + end.height <= actions.y + 1, "Last line is behind the camera");
        assert.deepEqual(await dock.boundingBox(), actions);
        await page.close();
    }
    console.log("Pocket Scan keeps instructions above the camera in all four layouts.");
} finally {
    await browser.close();
}
