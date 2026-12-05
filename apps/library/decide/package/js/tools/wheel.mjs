// The wheel without drawing: reading a typed or pasted list of options, the slices their weights give, which option
// sits under the pointer at a given turn, where a spin must stop to land on the option drawn, how it slows down, and
// the slice edges the pointer passes (each one a tick).
//
// Angles are in radians. The pointer stands at the top; a turn of the wheel by `rotation` moves the wheel clockwise.
// A slice is a part of the circle measured clockwise from the wheel's own zero mark, as fractions of a whole turn.

export const MAX_OPTIONS = 200;
export const MAX_LABEL = 80;
export const MAX_WEIGHT = 100;
const TAU = Math.PI * 2;

/** How fast a spin slows: the turn so far is 1 - (1 - u)^EASE of the whole, u the share of the time gone by. */
export const EASE = 2.6;

/** The colour sets a wheel can take: each eight colours in the order slices get them. Written for this app. */
export const PALETTES = [
  { id: "garden", colors: ["#2f9e77", "#f2b134", "#e86f51", "#4a7bd0", "#9b6bc9", "#36b5c2", "#d9577f", "#8dbf4b"] },
  { id: "harbour", colors: ["#1f5f8b", "#f4a259", "#3a8fb7", "#e07a5f", "#69b7c9", "#3d5a80", "#f2cc8f", "#81b29a"] },
  { id: "spice", colors: ["#d35400", "#e6a23c", "#a0522d", "#6b8e23", "#8e44ad", "#c2185b", "#d4a017", "#5d6d7e"] },
  { id: "pastel", colors: ["#f6bd60", "#f28482", "#84a59d", "#f5cac3", "#9ad1d4", "#cdb4db", "#b8e0d2", "#ffd6a5"] },
];

const mod = (a, m) => ((a % m) + m) % m;

/** Every option's colour index in a list of n: neighbours differ, also the last and the first around the circle. */
export function colourIndexes(n, size = 8) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(i % size);
  if (n > 2 && out[n - 1] === out[0]) out[n - 1] = (n + 1) % size;
  return out;
}

/** Whether a text is dark enough for white letters on it (relative luminance below the middle). */
export function wantsLightText(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex));
  if (!m) return true;
  const v = parseInt(m[1], 16);
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const L = 0.2126 * lin((v >> 16) & 255) + 0.7152 * lin((v >> 8) & 255) + 0.0722 * lin(v & 255);
  return L < 0.33;
}

// ---- reading a list

const BULLET = /^(?:[-*•·◦‣▪–—+]\s+|\d{1,3}[.)]\s+|\[[ xX]?\]\s+|[☐☑✓✔]\s*)/;
const MARK_WEIGHT = /^(.*?\S)\s*[×*]\s*(\d{1,4})$/; // "Pizza ×3", "Pizza*3"
const X_WEIGHT = /^(.*?\S)\s+[xX]\s?(\d{1,4})$/; // "Pizza x3" (a space before the x, so "Box3" stays a name)
const FIELD_WEIGHT = /^(.*?)\s*[\t;,]\s*(-?\d+(?:[.,]\d+)?)\s*$/; // "Pizza,3", "Pizza;3", "Pizza<tab>3"

function unquote(text) {
  const s = text.trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/""/g, '"').trim();
  return s;
}

function cleanLabel(text) {
  return Array.from(text.replace(/\s+/g, " ").trim()).slice(0, MAX_LABEL).join("");
}

function toWeight(text) {
  const v = Number(String(text).replace(",", "."));
  if (!Number.isFinite(v)) return 1;
  return Math.min(MAX_WEIGHT, Math.max(0, Math.round(v)));
}

/** One line: its label and weight, and whether the weight came from a separate field (a spreadsheet's column). */
function readLine(raw) {
  let line = raw.replace(/ /g, " ").trim();
  if (!line) return null;
  line = line.replace(BULLET, "");
  let m = FIELD_WEIGHT.exec(line);
  if (m && unquote(m[1])) return { label: cleanLabel(unquote(m[1])), weight: toWeight(m[2]), field: true };
  m = MARK_WEIGHT.exec(line) || X_WEIGHT.exec(line);
  if (m) return { label: cleanLabel(unquote(m[1])), weight: toWeight(m[2]), field: false };
  const label = cleanLabel(unquote(line));
  return label ? { label, weight: 1, field: false } : null;
}

/**
 * Options from a typed or pasted text: one a line, empty lines skipped, list marks ("- ", "• ", "1. ", "[ ] ")
 * dropped, surrounding quotes taken off. A weight may follow as "×3", "*3" or " x3", or in a column of its own after a
 * comma, semicolon or tab (as spreadsheets and other apps' lists export it); a first line that names the columns is
 * skipped. Weight 0 keeps an option but takes it out. At most MAX_OPTIONS; `dropped` counts the rest.
 */
export function parseOptions(text) {
  const lines = String(text || "").split(/\r\n|\r|\n/);
  const read = [];
  for (const raw of lines) {
    const r = readLine(raw);
    if (r) read.push({ r, raw: raw.trim() });
  }
  // A heading such as "Option,Weight" over rows with a weight column.
  if (read.length > 1 && !read[0].r.field && /[\t;,]/.test(read[0].raw) && read.slice(1).some((x) => x.r.field)) {
    const head = read[0].raw
      .split(/[\t;,]/)
      .pop()
      .trim();
    if (head && !/^\d/.test(head)) read.shift();
  }
  const options = [];
  let dropped = 0;
  for (const { r } of read) {
    if (options.length >= MAX_OPTIONS) {
      dropped++;
      continue;
    }
    options.push({ label: r.label, weight: Math.max(1, r.weight), out: r.weight === 0 });
  }
  return { options, dropped };
}

/** The text of a list of options, one a line, that parseOptions reads back to the same labels and weights. */
export function optionsText(options) {
  return options
    .map((o) => {
      const w = o.weight || 1;
      const plain = readLine(o.label);
      const ambiguous = !plain || plain.label !== o.label || plain.weight !== 1;
      return w > 1 || ambiguous ? `${o.label} ×${w}` : o.label;
    })
    .join("\n");
}

/** A clean copy of stored options: labels cut, weights whole numbers from 1 to MAX_WEIGHT. */
export function normOptions(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (const o of raw) {
    if (!o || typeof o.label !== "string") continue;
    const label = cleanLabel(o.label);
    if (!label) continue;
    const w = Number.isInteger(o.weight) ? Math.min(MAX_WEIGHT, Math.max(1, o.weight)) : 1;
    out.push({ label, weight: w, out: o.out === true });
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

// ---- slices and the pointer

/** The slices of the options still on the wheel: { i (the option's index), start, end } as fractions of a turn. */
export function slicesOf(options) {
  const live = [];
  let total = 0;
  options.forEach((o, i) => {
    if (!o.out) {
      live.push(i);
      total += o.weight;
    }
  });
  const slices = [];
  let at = 0;
  for (let k = 0; k < live.length; k++) {
    const i = live[k];
    const end = k === live.length - 1 ? 1 : at + options[i].weight / total;
    slices.push({ i, start: at, end });
    at = end;
  }
  return slices;
}

/** The share of the wheel under the pointer at a turn, from 0 up to 1. */
export function pointerAt(rotation) {
  return mod(-rotation, TAU) / TAU;
}

/** The slice under the pointer at a turn (its index in `slices`), or -1 for an empty wheel. */
export function sliceAt(slices, rotation) {
  if (!slices.length) return -1;
  const a = pointerAt(rotation);
  for (let k = 0; k < slices.length; k++) if (a >= slices[k].start && a < slices[k].end) return k;
  return slices.length - 1;
}

/**
 * The turn at which the pointer stands at `f` (0 to 1) across a slice, at least `turns` whole turns from `from` in
 * the direction `dir` (1 clockwise, -1 the other way).
 */
export function landingRotation(from, slice, f, turns, dir = 1) {
  const target = (slice.start + f * (slice.end - slice.start)) * TAU;
  if (dir >= 0) return from + turns * TAU + mod(-target - from, TAU);
  return from - turns * TAU - mod(from + target, TAU);
}

/**
 * A spin from `from` that stops with the pointer at `f` across `slice`. With `speed` (radians a second, from a flick)
 * it starts at that speed; without, it takes `base` seconds. Returns { from, to, duration } with the duration in ms.
 */
export function planSpin({ from, slice, f, base = 5, speed = 0, dir = 1, minTurns = 2 }) {
  if (speed > 0) {
    const wanted = (speed * base) / EASE;
    const turns = Math.max(minTurns, Math.floor(wanted / TAU));
    const to = landingRotation(from, slice, f, turns, dir);
    const seconds = Math.min(base * 1.7, Math.max(base * 0.55, (EASE * Math.abs(to - from)) / speed));
    return { from, to, duration: Math.round(seconds * 1000) };
  }
  const turns = Math.max(minTurns, Math.round(base * 1.2));
  const to = landingRotation(from, slice, f, turns, dir);
  return { from, to, duration: Math.round(base * 1000) };
}

/** The wheel's turn `ms` after the spin began; at the end exactly `to`. */
export function rotationAt(plan, ms) {
  if (ms >= plan.duration || plan.duration <= 0) return plan.to;
  const u = Math.max(0, ms / plan.duration);
  return plan.from + (plan.to - plan.from) * (1 - Math.pow(1 - u, EASE));
}

/** How many slice edges the pointer passes while the wheel turns from `a` to `b`. */
export function edgesPassed(slices, a, b) {
  if (slices.length < 2 || a === b) return 0;
  const pa = -a / TAU;
  const pb = -b / TAU;
  const lo = Math.min(pa, pb);
  const hi = Math.max(pa, pb);
  let n = 0;
  for (const s of slices) n += Math.floor(hi - s.start) - Math.floor(lo - s.start);
  return n;
}

/** Each live option's chance in percent, by option index (null for options taken out). */
export function chances(options) {
  let total = 0;
  for (const o of options) if (!o.out) total += o.weight;
  return options.map((o) => (o.out || !total ? null : (100 * o.weight) / total));
}
