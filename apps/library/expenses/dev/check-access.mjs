// Runs each startup case in a fresh document and storage namespace.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";

const file = fileURLToPath(new URL("./smoke-render.mjs", import.meta.url));
for (const mode of [
  "live",
  "exitOnly",
  "reset",
  "throws",
  "older",
  "browser",
  "recover",
  "malformed",
  "pause",
  "saving",
  "writeFailure",
  "loadingError",
]) {
  for (const language of ["en-GB", "sk-SK", "cs-CZ"]) {
    test(mode + " " + language, () => {
      const result = spawnSync(process.execPath, [file, "access", mode], {
        env: { ...process.env, SMOKE_LANG: language },
        encoding: "utf8",
      });
      assert.equal(result.status, 0, result.stderr);
    });
  }
}
