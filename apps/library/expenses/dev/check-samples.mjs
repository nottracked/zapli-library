// The preview, listing and CSV examples use the same generic names for these payees.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sampleData } from "../package/js/sample.mjs";
import { keyOf } from "../package/js/subs.mjs";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const examples = [
  ["Weekly shop", "Local grocer"],
  ["Cloud storage", "File storage"],
  ["Gym", "Local gym"],
];
for (const data of [sampleData("2026-11-03"), JSON.parse(read("listing.json")).sampleData]) {
  for (const [note, payee] of examples) {
    const matches = data.expense.filter((item) => item.note === note);
    assert.ok(matches.length > 0, note);
    for (const item of matches) assert.equal(item.payee, payee, note);
  }
  const gym = data.recurring.find((item) => item.id === "rec-gym");
  assert.equal(gym.payee, "Local gym");
  assert.equal(gym.matchKey, keyOf(gym.payee));
}
assert.match(read("import-samples/type-column-semicolon.csv"), /;Local grocer;/);
assert.match(read("import-samples/this-app-export-v4.csv"), /,"Local grocer","Weekly shop",/);
console.log("The preview, listing and imports agree on the example payees.");
