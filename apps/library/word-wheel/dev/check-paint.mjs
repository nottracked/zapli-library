// Checks that the look stays cheap to paint on a phone, whose web view draws the page's tiles on one processor core
// (dev/measure-paint.mjs measures it; this keeps what the measurements showed):
//  - no noise filter (feTurbulence) and no SVG filter anywhere in the package: the paper grain is a small picture
//    (css/grain-*.png, made by dev/make-grain.mjs);
//  - CSS filters only on the start screen's pictures, which are painted once (FILTER_OK), and no backdrop filter;
//  - the page's light and grain are drawn by body::before on a layer of their own, and body itself paints one colour;
//  - what changes during play has its layer (LAYERS), and the layers stay few;
//  - animations move transform and opacity only (and the few colour and dash changes in KEYFRAME_OK, each inside a
//    small layer); transitions never animate a shadow, a filter, a background picture or a size.
// Run: node dev/check-paint.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];

// Selectors that may carry a CSS filter: pictures of the start screen, painted once when it shows.
const FILTER_OK = new Set([".brand-art", ".play-orb .ico", ".entry .ico", ".art-arc"]);
// Selectors that must make a compositor layer (will-change), so a change repaints only them.
const LAYERS = ["body::before", ".progress", ".clock", ".segs", ".board", ".line", ".wheel svg.lines", ".corner"];
// Nine for play (above), six for effects that live a second (flying letters, the burst, the title card).
const MAX_WILL_CHANGE = 16;
// Keyframes that may change more than transform and opacity, and what.
const KEYFRAME_OK = { tick: ["color"], "linger-tile": ["color"], beads: ["stroke-dashoffset"] };

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}

// ---- no noise filter, no SVG filter
for (const file of files(pkg)) {
  if (!/\.(css|html|mjs|json|svg)$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  const name = file.slice(pkg.length + 1);
  if (/feTurbulence/i.test(text)) problems.push(`${name} has a feTurbulence noise filter`);
  if (/<filter[\s>]/i.test(text) || /createElementNS\([^)]*["']filter["']/.test(text))
    problems.push(`${name} has an SVG filter`);
  if (/\.style\.filter\b|setProperty\(\s*["']filter["']/.test(text)) problems.push(`${name} sets a CSS filter`);
}

// ---- the style sheet's rules: [selectors, declarations] of each innermost block
const css = readFileSync(join(pkg, "css", "app.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [];
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selectors = m[1]
    .trim()
    .split(",")
    .map((s) => s.trim().replace(/\s+/g, " "));
  const decls = new Map();
  for (const d of m[2].split(";")) {
    const i = d.indexOf(":");
    if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
  }
  rules.push({ selectors, decls });
}
const keyframes = new Map();
for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) {
  const props = new Set();
  for (const b of m[2].matchAll(/\{([^{}]*)\}/g))
    for (const d of b[1].split(";")) if (d.includes(":")) props.add(d.slice(0, d.indexOf(":")).trim());
  keyframes.set(m[1], props);
}

for (const { selectors, decls } of rules) {
  // Blocks inside @keyframes ("from", "35%") are checked with their keyframes.
  if (selectors.every((s) => /^(from|to|[\d.]+%)$/.test(s))) continue;
  const where = selectors.join(", ");
  if (decls.has("filter") && decls.get("filter") !== "none" && !selectors.every((s) => FILTER_OK.has(s)))
    problems.push(`${where}: filter ${decls.get("filter")} (only the start screen's pictures may have one)`);
  if (decls.has("backdrop-filter") || decls.has("-webkit-backdrop-filter")) problems.push(`${where}: backdrop filter`);
  const transition = decls.get("transition") || decls.get("transition-property") || "";
  for (const bad of ["box-shadow", "filter", "background ", "background-image", "width", "height", "all"]) {
    if (` ${transition} `.replace(/,/g, " , ").includes(` ${bad.trim()} `))
      problems.push(`${where}: transition of ${bad.trim()}`);
  }
  if (selectors.includes("body") && /url\(|gradient\(/.test(decls.get("background") || decls.get("background-image") || ""))
    problems.push("body paints a picture or a gradient: the page's light belongs to body::before, on its own layer");
}

// ---- keyframes: transform and opacity
for (const [name, props] of keyframes) {
  for (const p of props) {
    if (p === "transform" || p === "opacity") continue;
    if ((KEYFRAME_OK[name] || []).includes(p)) continue;
    problems.push(`@keyframes ${name} animates ${p}: animate transform and opacity only`);
  }
}

// ---- layers
const willChange = rules.filter((r) => r.decls.has("will-change"));
for (const sel of LAYERS) {
  if (!willChange.some((r) => r.selectors.includes(sel))) problems.push(`${sel} has no layer of its own (will-change)`);
}
const before = rules.find((r) => r.selectors.includes("body::before"));
if (!before || !/var\(--grain\)/.test(before.decls.get("background") || "")) problems.push("body::before does not draw the grain");
if (!before || before.decls.get("position") !== "fixed") problems.push("body::before is not fixed to the screen");
const count = willChange.reduce((n, r) => n + r.selectors.length, 0);
if (count > MAX_WILL_CHANGE) problems.push(`${count} selectors ask for a layer of their own; at most ${MAX_WILL_CHANGE}`);

// ---- the grain: small pictures the style sheet names
for (const name of ["grain-light.png", "grain-dark.png"]) {
  if (!new RegExp(`url\\("${name.replace(".", "\\.")}"\\)`).test(css)) problems.push(`app.css does not use ${name}`);
  let png;
  try {
    png = readFileSync(join(pkg, "css", name));
  } catch {
    problems.push(`package/css/${name} is missing (node dev/make-grain.mjs)`);
    continue;
  }
  if (png.readUInt32BE(0) !== 0x89504e47) problems.push(`${name} is not a PNG`);
  if (png.length > 12 * 1024) problems.push(`${name} is ${png.length} bytes; keep the grain under 12 KB`);
}

if (problems.length) {
  for (const p of problems) console.error(`  ${p}`);
  process.exitCode = 1;
} else {
  console.log(
    `paint: no noise filter, filters only on ${FILTER_OK.size} start-screen pictures, ${count} layer selectors, ` +
      `${keyframes.size} keyframes on transform and opacity, grain pictures in place`,
  );
}
