// Run with playwright-core and CHROME pointing to a local Chromium executable.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const failures = [];
try {
  const page = await browser.newPage();
  for (const game of ["word-wheel", "hidden-word", "word-search"]) {
    const dir = new URL("../apps/library/" + game + "/package/", import.meta.url);
    const read = (file) => readFileSync(new URL(file, dir), "utf8");
    const header = read("index.html").match(/<header[^]*?<\/header>/)[0];
    const css = read("css/app.css");
    for (const width of [320, 350, 360, 368, 369, 375, 390, 402, 405, 412, 430, 568, 667, 844]) {
      await page.setViewportSize({ width, height: width < 500 ? 750 : 365 });
      for (const scale of [1, 2]) {
        await page.setContent(`<!doctype html><style>${css}:root{--tz:${scale}}</style>
          <div class="app">${header}</div>`);
        const issues = await page.evaluate((scale) => {
          const top = document.querySelector("header");
          const lang = top.querySelector("#btn-lang");
          lang.querySelector("span").textContent = "EN";
          lang.style.fontSize = parseFloat(getComputedStyle(lang).fontSize) * scale + "px";
          const exit = top.querySelector("[data-zapli-exit]");
          exit.hidden = false;
          const errors = [];
          if (top.offsetHeight > 52) errors.push(top.offsetHeight + "px bar");
          if (top.querySelector("h1").offsetWidth > 1) errors.push("visible title");
          if (exit.offsetWidth < 48 || lang.offsetWidth < 48) errors.push("missing action");
          if (lang.scrollWidth > lang.clientWidth + 1) errors.push("language overflow");
          const bar = top.getBoundingClientRect();
          let end = bar.left;
          for (const item of top.querySelectorAll("button")) {
            const box = item.getBoundingClientRect();
            if (!box.width) continue;
            if (box.width < 48 || box.height < 48 || box.left < end || box.right > bar.right + 0.1)
              errors.push((item.id || "Exit") + " outside row or too small");
            end = box.right;
          }
          return errors;
        }, scale);
        if (issues.length) failures.push([game, width, scale, ...issues].join(" "));
      }
    }
    // Load the game too. A wrapped puzzle selector must not paint over the board.
    for (const [width, height, locale, scale] of [
      [320, 568, "sk", 1],
      [360, 660, "sk", 2],
      [568, 320, "en", 1],
      [740, 350, "cs", 2],
    ]) {
      const phone = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, locale });
      await phone.route("**/*", (route) => {
        const url = new URL(route.request().url());
        const file = new URL(url.pathname.slice(1), dir);
        if (url.host !== "game.invalid" || !file.href.startsWith(dir.href)) return route.abort();
        if (url.pathname === "/index.html") {
          const style = "<style>html{-webkit-text-size-adjust:" + 100 * scale + "%}</style>";
          return route.fulfill({
            contentType: "text/html",
            body: read("index.html").replace("</head>", style + "</head>"),
          });
        }
        return route.fulfill({
          body: readFileSync(file),
          contentType: file.pathname.endsWith(".mjs")
            ? "text/javascript"
            : file.pathname.endsWith(".css")
              ? "text/css"
              : "text/plain",
        });
      });
      await phone.addInitScript(() => {
        window.zapli = {
          ready: Promise.resolve(),
          supports: (id) => id === "app.close",
          app: { locale: () => navigator.language, info: async () => ({}), close: async () => {} },
          data: { kv: { get: async () => null, set: async () => {} } },
        };
      });
      await phone.goto("https://game.invalid/index.html");
      await phone.locator(".top [data-zapli-exit]").waitFor({ state: "visible" });
      await phone.waitForFunction(() => document.querySelector("#btn-switch").textContent.length > 0);
      await phone.locator("#loading").waitFor({ state: "hidden" });
      const issues = await phone.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = (selector) => document.querySelector(selector)?.getBoundingClientRect();
        const problems = [];
        const status = document.querySelector(".status");
        if (status.scrollHeight > status.clientHeight + 1 || status.scrollWidth > status.clientWidth + 1)
          problems.push("overlapping puzzle information");
        if (box(".wheel")?.bottom > innerHeight || box(".keys")?.bottom > innerHeight)
          problems.push("controls below screen");
        if (box("#empty-text")?.top < box("#log")?.top) problems.push("missing first instruction");
        if (box(".below")?.height < 38) problems.push("missing word list");
        if (innerWidth > innerHeight && box(".board-wrap")?.height < innerHeight * 0.75) problems.push("small board");
        return problems;
      });
      if (issues.length) failures.push([game, width, scale, ...issues].join(" "));
      await phone.close();
    }
  }
} finally {
  await browser.close();
}
assert.equal(failures.length, 0, failures.join("\n"));
