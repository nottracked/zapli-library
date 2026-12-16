// Run with --write to refresh the offline copies. Otherwise check the source and the finished pages.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = new URL("../apps/library/", import.meta.url);
const helper = readFileSync(new URL("exit-dialog.js", import.meta.url), "utf8").trim();
const write = process.argv.includes("--write");
const names = process.argv.slice(2).filter((name) => name !== "--write");
const files = readdirSync(root).filter((name) => !names.length || names.includes(name));
let count = 0;
for (const name of files) {
  const app = new URL(name + "/", root);
  if (existsSync(new URL("app.json", app))) continue;
  // Some pages put the current screen in document.title. The listing keeps the app name.
  const { title } = JSON.parse(readFileSync(new URL("listing.json", app), "utf8"));
  if (typeof title !== "string" || !title.trim()) throw new Error(name + " needs a listing title");
  const argument = JSON.stringify(title).replaceAll("<", "\\u003c");
  const script = `<script data-exit-dialog>\n(${helper})(${argument});\n</script>`;
  const built = existsSync(new URL("dev/src/index.html", app));
  const pkg = existsSync(new URL("package/manifest.json", app));
  const file = new URL(built ? "dev/src/index.html" : pkg ? "package/index.html" : "index.html", app);
  const old = readFileSync(file, "utf8");
  const marker = /<script data-exit-dialog>[\s\S]*?<\/script>/g;
  const next = old.includes("<script data-exit-dialog>")
    ? old.replace(marker, () => script)
    : old.replace(/^[ \t]*<\/body>/im, (tag) => script + "\n" + tag);
  if (!next.includes(script)) throw new Error(name + " has no insertion point");
  if (write && old !== next) {
    writeFileSync(file, next);
    if (built) execFileSync(process.execPath, ["dev/build.mjs"], { cwd: fileURLToPath(app) });
  }
  for (const page of [file, new URL(pkg ? "package/index.html" : "index.html", app)]) {
    const copies = readFileSync(page, "utf8").match(marker);
    if (copies?.length !== 1 || copies[0] !== script) throw new Error(name + " needs an updated Exit dialog");
  }
  count++;
}
console.log(count + " offline Exit dialogs checked.");
