import assert from "node:assert/strict";
import { page } from "./page.mjs";

const { entries, tap, history, location, main } = await page("en");
assert.equal(entries.length, 0);
tap("stories");
assert.equal(entries.length, 1);
assert.ok(main.innerHTML.includes("The Last Train"));
tap("badges");
assert.equal(entries.length, 1);
assert.equal(location.hash, "#/badges");
history.back();
assert.equal(entries.length, 0);
assert.ok(main.innerHTML.includes("Daily session"));
tap("stories");
tap("play");
assert.equal(entries.length, 0);
assert.ok(main.innerHTML.includes("Daily session"));
console.log("Passed first screen, tab changes and return to daily session.");
