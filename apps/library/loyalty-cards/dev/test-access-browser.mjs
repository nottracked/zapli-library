// Taps on the built wallet with a current card and an earlier local card that happens to have the same id.
import assert from "node:assert/strict";
import { sleep, startBrowser } from "./harness.mjs";

const browser = await startBrowser();
try {
  const seed = [{ id: "p100", store: "My wallet", number: "898932", format: "code128", remind: true }];
  const page = await browser.page({ seed, lang: "sk-SK", text: 200 });
  await page.open();
  const exit = "button[data-zapli-exit]";
  const closes = () => page.eval('window.__calls.filter(([name]) => name === "close")');
  const tap = async (target = exit) => {
    const { x, y } = await page.center(target);
    await page.mouse("mousePressed", x, y);
    await page.mouse("mouseReleased", x, y);
    await sleep(100);
  };
  const key = "loyalty-cards-preview-v3";
  const old = await page.eval(`(() => {
    const canvas = document.createElement("canvas");
    const picture = {type:"image/jpeg", b64:canvas.toDataURL("image/jpeg").split(",")[1]};
    const card = {id:"p100",store:"Mountain <Market>",number:"0012345",format:"code128",archived:true,note:"<b>Private</b>"};
    const copy = JSON.stringify({cards:[card],photos:{"photo:face:p100":picture,"photo:back:p100":picture}});
    localStorage.setItem("${key}", copy);
    return copy;
  })()`);
  const native = await page.eval("JSON.stringify(window.__records)");
  await page.click('.topbar [aria-label="Ponuka"]');
  await page.click(".menu-item:last-child");
  await page.eval(
    `[...document.querySelectorAll("button")].find(b => b.textContent === "Staršia miestna kópia")?.click()`,
  );
  await sleep(300);
  assert.equal(await page.eval('document.querySelectorAll(".earlier-card").length'), 0);
  await page.click(".earlier-wallet summary");
  assert.equal(await page.eval('document.querySelector(".earlier-number").textContent'), "0012345");
  assert.equal(await page.eval('document.querySelectorAll(".earlier-code svg").length'), 1);
  assert.equal(await page.eval('document.querySelectorAll(".earlier-card b").length'), 0);
  assert.equal(
    await page.eval('[...document.querySelectorAll(".earlier-card img")].filter(img=>img.naturalWidth).length'),
    2,
  );
  await page.click(".earlier-wallet button");
  await page.click(".topbar button");
  assert.equal(await page.eval(`localStorage.getItem("${key}")`), old);
  assert.equal(await page.eval("JSON.stringify(window.__records)"), native);
  assert.equal(await page.eval(`document.querySelector("${exit}").getAttribute("aria-label")`), "Ukončiť");
  assert.ok(
    await page.eval(
      `(() => {const r=document.querySelector("${exit}").getBoundingClientRect();return r.width>=48 && r.height>=48 && r.right<=innerWidth})()`,
    ),
  );
  assert.deepEqual(await closes(), []);
  await tap();
  assert.deepEqual(await closes(), []);
  await tap("#zapli-exit-confirm [data-stay]");
  assert.deepEqual(await closes(), []);
  await page.eval("window.__refuseClose = true");
  await tap();
  await tap("#zapli-exit-confirm [data-leave]");
  assert.match(await page.eval('document.querySelector("#snackbar").textContent'), /Ukončiť/);
  assert.deepEqual(await closes(), [["close", true]]);
  await page.eval("window.__refuseClose = false");
  await tap();
  await tap("#zapli-exit-confirm [data-leave]");
  assert.deepEqual(await closes(), [
    ["close", true],
    ["close", true],
  ]);
  assert.deepEqual(page.errors, []);
  await page.close();
  console.log("The earlier cards stay separate and Exit uses a fresh tap.");
} finally {
  await browser.close();
}
