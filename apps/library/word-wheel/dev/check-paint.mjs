// Checks that the look stays cheap to paint on a phone, whose web view draws the page's tiles on one processor core
// (dev/measure-paint.mjs measures it; this keeps what the measurements showed):
//  - no noise filter (feTurbulence) and no SVG filter anywhere in the package: the paper grain is a small picture
//    (css/grain-*.png, made by dev/make-grain.mjs);
//  - CSS filters only on the start screen's pictures, which are painted once (FILTER_OK), and no backdrop filter;
//  - the page's light and grain are drawn by body::before, painted with the page (absolute, no layer of its own: a
//    full-screen layer under the screens made the phone blend two more screens of pixels in every frame), and body
//    itself paints one colour;
//  - what changes during play has its layer (LAYERS), and the layers stay few: the word line's letter tiles are
//    layers, and a found word's squares are layers from when its letters set off until a moment after they land
//    (js/ui/grid-view.mjs, "fresh"), so neither the word line nor the crossword is painted again for each letter;
//  - a letter of the wheel is a layer, and its lit face (.tile::after, with its own copy of the letter) is another:
//    choosing, lighting and fading letters change transform and opacity only, never a colour, a border or a shadow,
//    so making a word paints nothing (on the phone each such repaint made the next frame wait for the graphics chip,
//    and the frames that followed stayed a frame late);
//  - animations move transform and opacity only (and the dash of the swipe's beads, inside its small layer);
//    transitions never animate a colour on the play screen's buttons, a shadow, a filter, a background picture or a
//    size;
//  - the lit face's fades pass the opacities where its dark letter and the stone's light one cancel out (FADE_BAND)
//    within a frame, so a letter fading back stays readable (a phone showed it gone for about 0.2 s);
//  - the burst's rays are a small canvas drawn once and grown by the animation, not shapes painted at full size;
//  - an empty square of the crossword (and a hint's square, which stays one) is a flat fill and a sharp outline: no
//    blurred inset shadow, no gradient and no filter (a blurred shadow inside every empty square was the dearest thing
//    the crossword painted). A square waiting for its flying letter (.incoming) keeps its glow: it is a layer of its
//    own while it waits (.fresh).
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
const LAYERS = [
  ".progress",
  ".clock",
  ".segs",
  ".board",
  ".board .cell.fresh",
  ".line",
  ".current .cl",
  ".wheel svg.lines",
  ".corner",
  ".tile",
  ".tile::after",
];
// Those of play (above, some in two rules), and those of effects that live a second (flying letters, the burst, the
// title card).
const MAX_WILL_CHANGE = 18;
// Keyframes that may change more than transform and opacity, and what.
const KEYFRAME_OK = { beads: ["stroke-dashoffset"] };
// What the states of a letter may change: its stone moves, its lit face fades (css/app.css, .tile).
const TILE_STATE_OK = new Set(["transform", "animation", "animation-delay", "opacity"]);
// The lit face's opacities at which its letter and the stone's letter under it are about as light as what is around
// them, and the longest a fade may take to pass them (one frame).
const FADE_BAND = [0.4, 0.7];
const FADE_BAND_MS = 16;
// What the letters and the round buttons of the play screen may animate in a transition.
const PLAY_TRANSITION_OK = new Set(["transform", "opacity", "left", "top"]);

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
// Each keyframes' opacity stops, [offset 0 to 1, opacity], in order.
const opacityStops = new Map();
for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) {
  const props = new Set();
  const stops = [];
  for (const b of m[2].matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    for (const d of b[2].split(";")) if (d.includes(":")) props.add(d.slice(0, d.indexOf(":")).trim());
    const o = b[2].match(/(?:^|;)\s*opacity:\s*([\d.]+)/);
    if (!o) continue;
    for (const at of b[1].split(",").map((s) => s.trim()))
      stops.push([at === "from" ? 0 : at === "to" ? 1 : parseFloat(at) / 100, Number(o[1])]);
  }
  keyframes.set(m[1], props);
  opacityStops.set(m[1], stops.sort((a, b) => a[0] - b[0]));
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
    problems.push("body paints a picture or a gradient: the page's light belongs to body::before");
  // A letter's states, its lit face's states aside, move and fade only.
  for (const s of selectors) {
    if (!/\.tile\.|\.tile:not|\.wheel\.\w+ \.tile/.test(s) || /::?(after|before)\b/.test(s) || /:focus/.test(s)) continue;
    for (const p of decls.keys())
      if (!TILE_STATE_OK.has(p)) problems.push(`${s}: sets ${p}; a letter's state may move it or fade its lit face only`);
  }
  if (selectors.some((s) => s === ".tile" || s === ".orb" || s === ".tile::after")) {
    const t = decls.get("transition") || "";
    for (const part of t.replace(/\([^)]*\)/g, "").split(",").map((x) => x.trim().split(/\s+/)[0]).filter(Boolean))
      if (!PLAY_TRANSITION_OK.has(part)) problems.push(`${where}: transition of ${part} (repaints it every frame)`);
  }
}

// ---- an empty square: a flat fill and a sharp outline
{
  // The parts of a box-shadow list, and the lengths of one part (offset x and y, blur, spread).
  const parts = (value) => {
    const out = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i < value.length; i++) {
      if (value[i] === "(") depth++;
      else if (value[i] === ")") depth--;
      else if (value[i] === "," && depth === 0) out.push(value.slice(from, i)), (from = i + 1);
    }
    return [...out, value.slice(from)].map((p) => p.trim()).filter(Boolean);
  };
  const lengths = (part) =>
    part
      .replace(/\w[\w-]*\([^()]*(?:\([^()]*\)[^()]*)*\)/g, " ")
      .split(/\s+/)
      .filter((t) => /^-?[\d.]+(px|em|rem)?$/.test(t))
      .map(parseFloat);
  for (const sel of [".cell", ".cell.shown.hinted"]) {
    const own = rules.filter((r) => r.selectors.includes(sel));
    if (!own.some((r) => r.decls.has("box-shadow") || r.decls.has("border")))
      problems.push(`${sel}: no outline found (a box-shadow ring or a border)`);
    for (const { decls } of own) {
      for (const part of parts(decls.get("box-shadow") || ""))
        if (/\binset\b/.test(part) && (lengths(part)[2] || 0) > 0)
          problems.push(`${sel}: blurred inset shadow "${part}"; an empty square is a flat fill and a sharp outline`);
      if (/gradient\(/.test(decls.get("background") || decls.get("background-image") || ""))
        problems.push(`${sel}: a gradient fill; an empty square is one flat colour`);
      if (decls.has("filter")) problems.push(`${sel}: filter ${decls.get("filter")}`);
    }
  }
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
if (!before || before.decls.get("position") !== "absolute")
  problems.push("body::before is not absolute: fixed, it becomes a full-screen layer of its own");
for (const r of rules.filter((r) => r.selectors.includes("body::before")))
  if (r.decls.has("will-change")) problems.push("body::before asks for a layer of its own: paint the page's light with the page");
// ---- the lit face of a letter: its own copy of the letter, set by the wheel
const face = rules.find((r) => r.selectors.includes(".tile::after"));
if (!face || face.decls.get("content") !== "attr(data-l)") problems.push(".tile::after does not show the letter (attr(data-l))");
if (!face || face.decls.get("opacity") !== "0") problems.push(".tile::after is not hidden until the letter is chosen");
if (!/\.dataset\.l\s*=/.test(readFileSync(join(pkg, "js", "ui", "wheel-view.mjs"), "utf8")))
  problems.push("js/ui/wheel-view.mjs does not give each letter its data-l");
// Its fades: every step of an animation of the lit face that has opacities inside FADE_BAND lasts one frame at most.
let faceFades = 0;
for (const { selectors, decls } of rules) {
  if (!selectors.some((s) => /\.tile\b[^ ]*::after$/.test(s)) || !decls.has("animation")) continue;
  const [name, duration] = decls.get("animation").split(/\s+/);
  const ms = duration.endsWith("ms") ? parseFloat(duration) : parseFloat(duration) * 1000;
  const stops = opacityStops.get(name) || [];
  faceFades++;
  for (let i = 1; i < stops.length; i++) {
    const [[t0, a], [t1, b]] = [stops[i - 1], stops[i]];
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    if (lo === hi || hi <= FADE_BAND[0] || lo >= FADE_BAND[1]) continue;
    const took = (t1 - t0) * ms;
    if (took > FADE_BAND_MS)
      problems.push(
        `${selectors.join(", ")}: @keyframes ${name} fades the lit face from ${a} to ${b} over ${Math.round(took)} ms; ` +
          `between ${FADE_BAND[0]} and ${FADE_BAND[1]} its letter and the stone's cancel out, pass them within ${FADE_BAND_MS} ms`,
      );
  }
}
if (faceFades < 2) problems.push(`only ${faceFades} fades of the lit face found (the tried word's and the lingering word's)`);
// ---- a found word's squares: layers while their letters land, back in the crossword's layer afterwards
const gridView = readFileSync(join(pkg, "js", "ui", "grid-view.mjs"), "utf8");
if (!/function hold\([^)]*\)\s*\{[^}]*classList\.add\([^)]*"fresh"/.test(gridView))
  problems.push("js/ui/grid-view.mjs: hold() does not make the square a layer of its own (fresh)");
if (!/classList\.remove\("fresh"\)/.test(gridView) || !/settle\(\)/.test(gridView))
  problems.push("js/ui/grid-view.mjs: the found squares never rejoin the crossword's layer (fresh stays)");
// ---- the burst's rays: a canvas drawn once
const fx = readFileSync(join(pkg, "js", "ui", "fx.mjs"), "utf8");
if (!/createElement\("canvas"\)/.test(fx) || /setAttribute\("class", "rays"\)/.test(fx))
  problems.push("js/ui/fx.mjs: the burst's rays are not a canvas drawn once");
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
      `${keyframes.size} keyframes on transform and opacity, letters that change by transform and opacity only, ` +
      `empty squares a flat fill and a sharp outline, ` +
      `the page's light painted with the page, the rays a canvas, grain pictures in place`,
  );
}
