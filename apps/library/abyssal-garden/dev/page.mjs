// Reads ../index.html once for the checks in this folder: the manifest, the listing, the markup of <body>, the main
// script without its text table, the style sheet and the text table itself (English, Slovak and Czech).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

let cached;

export function page() {
  if (cached) return cached;
  const html = readFileSync(join(DIR, "index.html"), "utf8");
  const listing = JSON.parse(readFileSync(join(DIR, "listing.json"), "utf8"));
  const block = html.match(/<script type="application\/zapli\+json" id="zapli-manifest">([\s\S]*?)<\/script>/);
  if (!block) throw new Error("index.html: no manifest block");
  const manifest = JSON.parse(block[1]);
  const css = html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>"));
  const bodyAt = html.indexOf("<body");
  const scriptAt = html.indexOf("<script>", bodyAt);
  const markup = html.slice(bodyAt, scriptAt);
  const fullScript = html.slice(scriptAt + 8, html.indexOf("</script>", scriptAt));
  const txLine = fullScript.split("\n").find((l) => l.startsWith("const TX = "));
  if (!txLine) throw new Error("index.html: no text table (const TX = ...)");
  const TX = JSON.parse(txLine.slice("const TX = ".length).replace(/;\s*$/, ""));
  const script = fullScript.replace(txLine, "");
  const header = html.slice(html.indexOf("<!--"), html.indexOf("-->") + 3);
  cached = { html, listing, manifest, css, markup, script, TX, header };
  return cached;
}

/** Collects problems and ends the process with a summary line: exit 1 when there are any. */
export function report(name, problems, passed) {
  for (const p of problems) console.log(`FAIL ${p}`);
  if (problems.length) {
    console.log(`${name}: ${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log(`${name}: ok (${passed})`);
}
