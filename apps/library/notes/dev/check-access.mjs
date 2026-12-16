// Each case gets its own page, bridge and storage.
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const runner = fileURLToPath(new URL("./smoke-render.mjs", import.meta.url));
for (const name of [
  "browser",
  "old",
  "throws",
  "only",
  "full",
  "load-error",
  "copy",
  "broken",
  "existing",
  "new",
  "drafts",
  "draft",
  "race",
  "assigned",
  "busy",
  "quota",
  "corrupt",
]) {
  for (const locale of ["only", "copy", "full"].includes(name) ? ["en", "sk", "cs"] : ["en"]) {
    test(name + " " + locale, () => {
      execFileSync(process.execPath, [runner, "access-" + name], {
        env: { ...process.env, SMOKE_LANG: locale },
        stdio: "pipe",
      });
    });
  }
}
