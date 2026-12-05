// The live picture under the pair: the same amount on two scales at once, drawn to size, so a conversion can be seen
// as well as read. A thermometer for temperatures, a measuring jug for volumes and cooking, a dial for speed, weight,
// pressure and fuel use (where one of the two scales runs backwards and bunches up, as litres per 100 km against miles
// per gallon do), a protractor for angles and a two-sided tape for every other kind; nothing for running pace.
//
// The axis is the "from" unit's own scale; the other unit's numbers sit where their values fall on it.
//
// The level, the needle and the scale's range move on springs towards each new value, the jug's surface sloshes while
// it fills, and the drawing stops as soon as everything has settled. With "reduce motion" on, the picture jumps to the
// value. It is decoration: the numbers above it say the same, so screen readers skip it. Drawing uses JavaScript
// numbers, close enough for a picture; the numbers on the screen stay exact.
//
// The picture takes the height left between the pair and the keypad. Where an upright picture (the jug, the dial, the
// protractor) has too little of it, as at large text sizes, the flat two-sided bar takes its place, and the bar gets
// smaller numbers and a thinner body before the picture gives up (fitPicture).

import { roundSig } from "./exact.mjs";
import { reducedMotion } from "./motion.mjs";

/** A close JavaScript number for an exact value (for drawing only); NaN for an endless one. */
export function approx(a) {
  if (a === null || a === undefined) return NaN;
  const r = roundSig(a, 17);
  if (r.zero) return 0;
  return Number(`${r.neg ? "-" : ""}0.${r.digits}e${r.exp + 1}`);
}

/** The picture a pair gets: "thermo", "jug", "dial", "protractor", "tape", or null. */
export function pictureFor(cat, from, to) {
  if (!cat || !from || !to || from.clock || to.clock) return null;
  if (from.inv || to.inv) return cat.id === "fuel" ? "dial" : null;
  if (cat.id === "temperature") return "thermo";
  if (cat.id === "volume" || cat.id === "cooking") return "jug";
  if (cat.id === "speed" || cat.id === "mass" || cat.id === "pressure") return "dial";
  if (cat.id === "angle") return "protractor";
  return "tape";
}

// ---------------------------------------------------------------- numbers for drawing

const lin = (u) => ({ f: approx(u.F), o: u.O ? approx(u.O) : 0, inv: Boolean(u.inv) });
const toBaseN = (u, x) => (u.n.inv ? u.n.f / x : x * u.n.f + u.n.o);
const fromBaseN = (u, b) => (u.n.inv ? u.n.f / b : (b - u.n.o) / u.n.f);

/**
 * One side's ticks over the axis, which runs over the "from" values lo to hi: {major, minor, step, at(v)}, where
 * at(v) is the place (0 to 1) of the side's value v. The other unit's end at an endless value (0 of an inverse unit)
 * stops a little inside the axis.
 */
function sideTicks(m, side, lo, hi, count) {
  if (side === m.from) {
    const tk = ticks(Math.min(lo, hi), Math.max(lo, hi), count);
    tk.at = (v) => (v - lo) / (hi - lo);
    return tk;
  }
  const there = (x) => fromBaseN(m.to, toBaseN(m.from, x));
  let a = there(lo);
  let b = there(hi);
  if (!Number.isFinite(a)) a = there(lo + (hi - lo) * 0.07);
  if (!Number.isFinite(b)) b = there(hi - (hi - lo) * 0.07);
  const tk = ticks(Math.min(a, b), Math.max(a, b), count);
  tk.at = (v) => (fromBaseN(m.from, toBaseN(m.to, v)) - lo) / (hi - lo);
  return tk;
}

const inside = (p) => Number.isFinite(p) && p >= -1e-6 && p <= 1 + 1e-6;

function niceStep(raw) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const e = Math.floor(Math.log10(raw));
  const f = raw / 10 ** e;
  const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return m * 10 ** e;
}

function niceCeil(x) {
  if (!(x > 0) || !Number.isFinite(x)) return 1;
  const e = Math.floor(Math.log10(x));
  const f = x / 10 ** e;
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (f <= m * (1 + 1e-9)) return m * 10 ** e;
  return 10 ** (e + 1);
}

/** Major and minor ticks between lo and hi: {major: [x], minor: [x], step}. */
function ticks(lo, hi, count) {
  const span = hi - lo;
  if (!(span > 0) || !Number.isFinite(span)) return { major: [], minor: [], step: 1 };
  const step = niceStep(span / Math.max(1, count));
  const mant = step / 10 ** Math.floor(Math.log10(step) + 1e-9);
  const minorStep = step / (Math.abs(mant - 2) < 1e-6 ? 4 : 5);
  const major = [];
  const minor = [];
  for (let k = Math.ceil(lo / minorStep - 1e-9); k * minorStep <= hi + minorStep * 1e-6; k++) {
    const x = k * minorStep;
    const onMajor = Math.abs(x / step - Math.round(x / step)) < 1e-6;
    (onMajor ? major : minor).push(Math.abs(x) < minorStep * 1e-9 ? 0 : x);
    if (major.length + minor.length > 400) break;
  }
  return { major, minor, step };
}

const formatters = new Map();

/** A tick's number, short: whole where the step is whole, compact for millions and up, 1e-9 style for tiny steps. */
function tickText(x, step, locale) {
  if (x === 0) return "0";
  if (Math.abs(x) >= 1e6 || step < 1e-4) {
    if (step < 1e-4) return x.toExponential(1);
    const key = locale + "|c";
    if (!formatters.has(key))
      formatters.set(key, new Intl.NumberFormat(locale, { notation: "compact", maximumSignificantDigits: 3 }));
    return formatters.get(key).format(x);
  }
  const digits = Math.max(
    0,
    Math.ceil(-Math.log10(step) - 1e-9) + (Math.abs(step / 10 ** Math.floor(Math.log10(step)) - 2.5) < 1e-6 ? 1 : 0),
  );
  const key = locale + "|" + digits;
  if (!formatters.has(key)) {
    try {
      formatters.set(key, new Intl.NumberFormat(locale, { maximumFractionDigits: Math.min(digits, 10) }));
    } catch {
      formatters.set(key, new Intl.NumberFormat("en", { maximumFractionDigits: Math.min(digits, 10) }));
    }
  }
  return formatters.get(key).format(x);
}

// ---------------------------------------------------------------- springs

function spring(stiffness, damping) {
  return { x: 0, v: 0, target: 0, k: stiffness, c: damping };
}

function stepSpring(s, dt) {
  const a = -s.k * (s.x - s.target) - s.c * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
}

const settled = (s, scale) => Math.abs(s.x - s.target) < scale * 1e-4 && Math.abs(s.v) < scale * 1e-3;

function snap(s) {
  s.x = s.target;
  s.v = 0;
}

// ---------------------------------------------------------------- the picture

/** A picture element with `update(cat, from, to, value, locale)` and `stop()`. */
export function createPicture() {
  const wrap = document.createElement("div");
  wrap.className = "picture";
  wrap.setAttribute("aria-hidden", "true");
  const canvas = document.createElement("canvas");
  wrap.appendChild(canvas);
  const level = spring(95, 11);
  const lo = spring(120, 22);
  const hi = spring(120, 22);
  let model = null;
  let raf = 0;
  let last = 0;
  let phase = 0;
  let size = { w: 0, h: 0, dpr: 1 };
  let observer = null;

  /** The picture that fits the box now (see fitPicture), with the canvas sized to the box; null hides the canvas. */
  function measure(font) {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const fit = fitPicture(model.kind, w, h, font);
    wrap.classList.toggle("tiny", !fit);
    if (!fit) {
      size = { w: 0, h: 0, dpr };
      return null;
    }
    if (w !== size.w || h !== size.h || dpr !== size.dpr) {
      size = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
    }
    return fit;
  }

  function kick() {
    if (raf) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  function frame(time) {
    raf = 0;
    if (!model) return;
    const dt = last ? Math.min(0.034, Math.max(0.001, (time - last) / 1000)) : 1 / 60;
    last = time;
    const span = Math.abs(hi.target - lo.target) || 1;
    for (const s of [level, lo, hi]) stepSpring(s, dt);
    phase += dt * 7;
    draw();
    if ([level, lo, hi].every((s) => settled(s, span))) {
      for (const s of [level, lo, hi]) snap(s);
      draw();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function draw() {
    if (!model) return;
    const cs = getComputedStyle(wrap);
    const scale = Math.max(0.85, Math.min(1.5, (parseFloat(cs.fontSize) || 16) / 16));
    const fit = measure(Math.round(12.5 * scale));
    if (!fit) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { w, h, dpr } = size;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const color = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    const look = {
      ink: color("--pic-ink", "#3b2a10"),
      muted: color("--pic-muted", "#7a6a55"),
      soft: color("--pic-soft", "#eadfcd"),
      accent: color("--pic-accent", "#c88a10"),
      accent2: color("--pic-accent-2", "#f0c050"),
      to: color("--pic-to", "#8a5a00"),
      dark: cs.getPropertyValue("--pic-dark").trim() === "1",
      font: fit.font,
      tight: fit.tight,
    };
    const pos = {
      level: level.x,
      lo: lo.x,
      hi: hi.x,
      wave: Math.min(1, Math.abs(level.v) / (Math.abs(hi.x - lo.x) || 1)),
      phase,
    };
    PAINTERS[fit.kind](ctx, w, h, model, pos, look);
  }

  function update(cat, from, to, value, locale) {
    const kind = pictureFor(cat, from, to);
    const x = approx(value);
    if (!kind || !Number.isFinite(x)) {
      wrap.hidden = true;
      model = null;
      return;
    }
    wrap.hidden = false;
    const f = { u: from, n: lin(from), sym: from.parts ? from.parts[0].sym : from.sym };
    const t = { u: to, n: lin(to), sym: to.parts ? to.parts[0].sym : to.sym };
    const turnUnit = cat.units.find((u) => u.id === "turn");
    const turn = turnUnit ? fromBaseN(f, approx(turnUnit.F)) : 1;
    const range = rangeFor(kind, f, x, turn);
    const fresh = !model || model.kind !== kind || model.cat !== cat.id;
    const before = model && model.from;
    model = { kind, cat: cat.id, from: f, to: t, locale: locale || "en", turn };
    if (!fresh && before.u !== from) {
      // A new "from" unit: carry the picture over to its scale where both scales are straight, else start again.
      if (!before.n.inv && !f.n.inv) {
        for (const s of [level, lo, hi]) {
          s.x = fromBaseN(f, toBaseN(before, s.x));
          s.v = (s.v * before.n.f) / f.n.f;
        }
      } else {
        level.x = x;
        level.v = 0;
        lo.x = range[0];
        hi.x = range[1];
      }
    }
    level.target = x;
    lo.target = range[0];
    hi.target = range[1];
    if (fresh) {
      snap(lo);
      snap(hi);
      level.x = kind === "thermo" ? lo.x + (hi.x - lo.x) * 0.02 : lo.x;
      level.v = 0;
    }
    if (!observer && typeof ResizeObserver === "function") {
      observer = new ResizeObserver(() => draw());
      observer.observe(wrap);
    }
    if (reducedMotion()) {
      for (const s of [level, lo, hi]) snap(s);
      requestAnimationFrame(() => draw());
      return;
    }
    kick();
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (observer) observer.disconnect();
    observer = null;
    model = null;
  }

  return { el: wrap, update, stop };
}

/** The axis's range in the "from" unit for its value x: a whole turn, a window around room temperature, or 0 up. */
function rangeFor(kind, f, x, turn) {
  if (kind === "protractor") return [0, turn];
  if (kind === "thermo") {
    const a = fromBaseN(f, 253.15);
    const b = fromBaseN(f, 318.15);
    const span = b - a;
    let low = Math.min(a, x - 0.15 * span);
    let high = Math.max(b, x + 0.15 * span);
    const step = niceStep((high - low) / 5);
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step;
    return [low, high];
  }
  return [0, niceCeil(Math.max(Math.abs(x) * 1.25, Math.abs(x) > 0 ? 0 : 1))];
}

// ---------------------------------------------------------------- room

/** The dial's rings for a radius at tick numbers of f px: how far they reach above the hub and below it. */
function dialRoom(radius, f) {
  const outer = radius + Math.max(10, radius * 0.13) / 2 + 11 + f * 1.75;
  const below = Math.max(0.5 * outer + f * 0.6, radius * 0.42 + f * 2.2);
  return { outer, below };
}

/** The flat bar's least height: its body (18 px, 12 when tight), then on each side ticks, a gap and a line of numbers. */
const flatNeed = (f, tight) => 2 * (tight ? 6 + 3 + 9 + 1 : 9 + 3 + 13 + 1) + 2 * f;

/** The least height of each picture at tick numbers of f px. */
const NEED = {
  tape: (f) => flatNeed(f, false),
  thermo: (f) => flatNeed(f, false),
  jug: (f) => Math.max(104, 8 * f),
  dial: (f) => {
    const r = dialRoom(30, f);
    return r.outer + r.below + 6;
  },
  protractor: (f) => 2 * (30 + 10 + 1.95 * f),
};

/**
 * The picture that fits a box of w × h CSS px when its tick numbers would be `font` px: the kind's own, else the flat
 * bar in its place (the thermometer stays a thermometer), else the bar with numbers of at most 13 px, else a tight bar
 * with numbers of at most 11 px; null when not even that fits. Returns { kind, font, tight }.
 */
export function fitPicture(kind, w, h, font) {
  if (!NEED[kind] || !(w >= 220)) return null;
  const flat = kind === "thermo" ? "thermo" : "tape";
  const tries = [
    { kind, font, tight: false },
    { kind: flat, font, tight: false },
    { kind: flat, font: Math.min(font, 13), tight: false },
    { kind: flat, font: Math.min(font, 11), tight: true },
  ];
  return tries.find((p) => h >= (p.tight ? flatNeed(p.font, true) : NEED[p.kind](p.font))) || null;
}

// ---------------------------------------------------------------- painters

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * A straight scale from x0 to x1 along y for one side of the model over the axis lo to hi: ticks pointing up (dir -1)
 * or down (dir 1) and their numbers, without numbers that would touch.
 */
function straightScale(ctx, m, side, lo, hi, x0, x1, y, dir, color, look) {
  const count = Math.max(2, Math.floor((x1 - x0) / (look.font * 4.6)));
  const tk = sideTicks(m, side, lo, hi, count);
  const at = (v) => x0 + tk.at(v) * (x1 - x0);
  const long = look.tight ? 6 : 10;
  tk.major = tk.major.filter((v) => inside(tk.at(v)));
  tk.minor = tk.minor.filter((v) => inside(tk.at(v)));
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  for (const v of tk.minor) {
    const x = Math.round(at(v)) + 0.5;
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + (dir * long) / 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  for (const v of tk.major) {
    const x = Math.round(at(v)) + 0.5;
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + dir * long);
  }
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = `650 ${look.font}px system-ui, -apple-system, Roboto, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = dir < 0 ? "bottom" : "top";
  let right = -Infinity;
  for (const v of tk.major) {
    const text = tickText(v, tk.step, m.locale);
    const width = ctx.measureText(text).width;
    const x = at(v);
    if (x - width / 2 < right + 6 || x + width / 2 > x1 + 14) continue;
    ctx.fillText(text, x, y + dir * (long + 3));
    right = x + width / 2;
  }
}

function unitTag(ctx, text, x, y, color, look, align = "left", base = "middle") {
  ctx.fillStyle = color;
  ctx.font = `800 ${look.font}px system-ui, -apple-system, Roboto, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillText(text, x, y);
}

function tagWidth(ctx, model, look) {
  ctx.font = `800 ${look.font}px system-ui, -apple-system, Roboto, sans-serif`;
  return Math.max(ctx.measureText(model.from.sym).width, ctx.measureText(model.to.sym).width);
}

/** The temperature's colour: blue when cold, through green and yellow, to red when hot (°C from base kelvin). */
function heat(kelvin, dark) {
  const c = kelvin - 273.15;
  const stops = [
    [-20, 255],
    [0, 225],
    [12, 85],
    [26, 48],
    [40, 25],
  ];
  let hue = stops[0][1];
  if (c >= stops[stops.length - 1][0]) hue = stops[stops.length - 1][1];
  for (let i = 1; i < stops.length; i++) {
    const [c0, h0] = stops[i - 1];
    const [c1, h1] = stops[i];
    if (c >= c0 && c <= c1) hue = h0 + ((c - c0) / (c1 - c0)) * (h1 - h0);
  }
  if (typeof CSS !== "undefined" && CSS.supports && CSS.supports("color", "oklch(0.5 0.1 10)"))
    return `oklch(${dark ? 0.76 : 0.66} 0.17 ${hue.toFixed(1)})`;
  return `hsl(${hue.toFixed(0)} ${dark ? 85 : 75}% ${dark ? 62 : 50}%)`;
}

const PAINTERS = {
  tape(ctx, w, h, m, p, look) {
    const tag = tagWidth(ctx, m, look) + 12;
    const x0 = 14;
    const x1 = w - 14 - tag;
    const cy = Math.round(h / 2);
    const bar = look.tight ? 12 : Math.max(18, Math.min(30, h * 0.16));
    const reach = look.tight ? 8 : 12;
    const top = cy - bar / 2;
    const frac = Math.max(0, Math.min(1, (p.level - p.lo) / (p.hi - p.lo || 1)));
    const end = x0 + frac * (x1 - x0);
    roundRect(ctx, x0, top, x1 - x0, bar, bar / 2);
    ctx.fillStyle = look.soft;
    ctx.fill();
    if (end > x0 + 1) {
      const g = ctx.createLinearGradient(0, top, 0, top + bar);
      g.addColorStop(0, look.accent2);
      g.addColorStop(1, look.accent);
      roundRect(ctx, x0, top, Math.max(bar, end - x0), bar, bar / 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      roundRect(ctx, x0 + bar / 3, top + 3, Math.max(0, end - x0 - bar / 1.5), bar / 4, bar / 8);
      ctx.fill();
    }
    straightScale(ctx, m, m.from, p.lo, p.hi, x0, x1, top - 3, -1, look.ink, look);
    straightScale(ctx, m, m.to, p.lo, p.hi, x0, x1, top + bar + 3, 1, look.to, look);
    unitTag(ctx, m.from.sym, x1 + 10, top - reach + 4, look.ink, look, "left", "bottom");
    unitTag(ctx, m.to.sym, x1 + 10, top + bar + reach - 4, look.to, look, "left", "top");
    ctx.strokeStyle = look.ink;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(end, top - reach);
    ctx.lineTo(end, top + bar + reach);
    ctx.stroke();
    ctx.fillStyle = look.ink;
    ctx.beginPath();
    ctx.arc(end, cy, look.tight ? 4 : 5, 0, Math.PI * 2);
    ctx.fill();
  },

  thermo(ctx, w, h, m, p, look) {
    const tag = tagWidth(ctx, m, look) + 12;
    const cy = Math.round(h / 2);
    const tube = look.tight ? 12 : Math.max(18, Math.min(30, h * 0.15));
    const bulb = tube * 1.2;
    const bx = 14 + bulb;
    const x0 = bx + bulb + 8;
    const x1 = w - 14 - tag;
    const frac = Math.max(0, Math.min(1, (p.level - p.lo) / (p.hi - p.lo || 1)));
    const end = x0 + frac * (x1 - x0);
    const fill = heat(toBaseN(m.from, p.level), look.dark);
    roundRect(ctx, bx, cy - tube / 2, x1 + 10 - bx, tube, tube / 2);
    ctx.fillStyle = look.soft;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, cy, bulb, 0, Math.PI * 2);
    ctx.fill();
    const inner = tube * 0.5;
    ctx.fillStyle = fill;
    roundRect(ctx, bx, cy - inner / 2, Math.max(inner, end - bx), inner, inner / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, cy, bulb * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(bx - bulb * 0.25, cy - bulb * 0.25, bulb * 0.2, 0, Math.PI * 2);
    ctx.fill();
    roundRect(ctx, x0 - 4, cy - tube / 2 + 3, x1 - x0, tube / 6, tube / 12);
    ctx.fill();
    straightScale(ctx, m, m.from, p.lo, p.hi, x0, x1, cy - tube / 2 - 3, -1, look.ink, look);
    straightScale(ctx, m, m.to, p.lo, p.hi, x0, x1, cy + tube / 2 + 3, 1, look.to, look);
    const off = look.tight ? 4 : 6;
    unitTag(ctx, m.from.sym, x1 + 16, cy - tube / 2 - off, look.ink, look, "left", "bottom");
    unitTag(ctx, m.to.sym, x1 + 16, cy + tube / 2 + off, look.to, look, "left", "top");
  },

  jug(ctx, w, h, m, p, look) {
    const jh = Math.min(h - 20, 230);
    const jw = Math.min(jh * 0.78, w * 0.4);
    const cx = w / 2;
    const top = (h - jh) / 2;
    const bottom = top + jh;
    const tw = jw;
    const bw = jw * 0.84;
    const r = 12;
    const wallX = (y, side) => {
      const t = (y - top) / jh;
      const half = (tw + (bw - tw) * t) / 2;
      return cx + side * half;
    };
    const scaleTop = top + jh * 0.12;
    const scaleBottom = bottom - 4;
    const frac = Math.max(0, Math.min(1, (p.level - p.lo) / (p.hi - p.lo || 1)));
    const ly = scaleBottom - frac * (scaleBottom - scaleTop);
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(cx - tw / 2 - 8, top - 6);
      ctx.lineTo(cx - tw / 2, top + 4);
      ctx.lineTo(cx - bw / 2, bottom - r);
      ctx.quadraticCurveTo(cx - bw / 2, bottom, cx - bw / 2 + r, bottom);
      ctx.lineTo(cx + bw / 2 - r, bottom);
      ctx.quadraticCurveTo(cx + bw / 2, bottom, cx + bw / 2, bottom - r);
      ctx.lineTo(cx + tw / 2, top);
      ctx.closePath();
    };
    body();
    ctx.fillStyle = look.soft;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (frac > 0.002) {
      ctx.save();
      body();
      ctx.clip();
      const amp = Math.min(7, 2 + p.wave * 40) * (p.wave > 0.0005 ? 1 : 0);
      const g = ctx.createLinearGradient(0, ly, 0, bottom);
      g.addColorStop(0, look.accent2);
      g.addColorStop(1, look.accent);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx - jw, bottom + 2);
      for (let x = cx - jw; x <= cx + jw; x += 4) ctx.lineTo(x, ly + amp * Math.sin(x * 0.07 + p.phase));
      ctx.lineTo(cx + jw, bottom + 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    body();
    ctx.strokeStyle = look.ink;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
    const side = (unit, dir, color) => {
      const count = Math.max(2, Math.floor((scaleBottom - scaleTop) / (look.font * 2.6)));
      const tk = sideTicks(m, unit, p.lo, p.hi, count);
      tk.major = tk.major.filter((v) => inside(tk.at(v)));
      tk.minor = tk.minor.filter((v) => inside(tk.at(v)));
      const at = (v) => scaleBottom - tk.at(v) * (scaleBottom - scaleTop);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.font = `650 ${look.font}px system-ui, -apple-system, Roboto, sans-serif`;
      ctx.textAlign = dir < 0 ? "right" : "left";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 1.75;
      let last = Infinity;
      for (const v of tk.major) {
        const y = at(v);
        const x = wallX(y, dir);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - dir * 12, y);
        ctx.stroke();
        if (v === 0 || last - y < look.font * 1.3) continue;
        ctx.fillText(tickText(v, tk.step, m.locale), x + dir * 8, y);
        last = y;
      }
      ctx.lineWidth = 1.25;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      for (const v of tk.minor) {
        const y = at(v);
        const x = wallX(y, dir);
        ctx.moveTo(x, y);
        ctx.lineTo(x - dir * 6, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    side(m.from, -1, look.ink);
    side(m.to, 1, look.to);
    unitTag(ctx, m.from.sym, wallX(top, -1) - 10, top + 4, look.ink, look, "right", "middle");
    unitTag(ctx, m.to.sym, wallX(top, 1) + 10, top + 4, look.to, look, "left", "middle");
  },

  dial(ctx, w, h, m, p, look) {
    const f = look.font;
    // The largest dial whose outer numbers and unit names fit: above the hub the outer ring, below it the arc's
    // ends (30° under the middle) or the two unit names, whichever reaches further.
    const room = (radius) => {
      const { outer, below } = dialRoom(radius, f);
      return { outer, below, fits: outer + below <= h - 6 && 2 * outer + f * 2 <= w };
    };
    let r = Math.min(w / 2, h);
    while (r > 30 && !room(r).fits) r -= 2;
    const space = room(r);
    const cx = w / 2;
    const cy = (h - space.outer - space.below) / 2 + space.outer;
    const a0 = Math.PI * (5 / 6);
    const sweep = Math.PI * (4 / 3);
    const frac = Math.max(0, Math.min(1.04, (p.level - p.lo) / (p.hi - p.lo || 1)));
    const band = Math.max(10, r * 0.13);
    ctx.lineCap = "round";
    ctx.lineWidth = band;
    ctx.strokeStyle = look.soft;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a0 + sweep);
    ctx.stroke();
    if (frac > 0.002) {
      const g = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
      g.addColorStop(0, look.accent2);
      g.addColorStop(1, look.accent);
      ctx.strokeStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a0 + sweep * Math.min(1, frac));
      ctx.stroke();
    }
    const ring = (unit, outer, color) => {
      const tk = sideTicks(m, unit, p.lo, p.hi, Math.max(3, Math.floor((r * sweep) / (look.font * 4.2))));
      tk.major = tk.major.filter((v) => inside(tk.at(v)));
      tk.minor = tk.minor.filter((v) => inside(tk.at(v)));
      const ang = (v) => a0 + tk.at(v) * sweep;
      const r1 = outer ? r + band / 2 + 3 : r - band / 2 - 3;
      const dir = outer ? 1 : -1;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineCap = "butt";
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      for (const v of tk.major) {
        const t = ang(v);
        ctx.moveTo(cx + Math.cos(t) * r1, cy + Math.sin(t) * r1);
        ctx.lineTo(cx + Math.cos(t) * (r1 + dir * 8), cy + Math.sin(t) * (r1 + dir * 8));
      }
      ctx.stroke();
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const v of tk.minor) {
        const t = ang(v);
        ctx.moveTo(cx + Math.cos(t) * r1, cy + Math.sin(t) * r1);
        ctx.lineTo(cx + Math.cos(t) * (r1 + dir * 4), cy + Math.sin(t) * (r1 + dir * 4));
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.font = `650 ${look.font * (outer ? 1 : 0.92)}px system-ui, -apple-system, Roboto, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const rl = r1 + dir * (outer ? 8 + look.font * 1.05 : 8 + look.font * 1.2);
      const placed = [];
      for (const v of tk.major) {
        const t = ang(v);
        const text = tickText(v, tk.step, m.locale);
        const room = (ctx.measureText(text).width + 8) / Math.abs(rl);
        if (placed.some((u) => Math.abs(t - u) < room)) continue;
        ctx.fillText(text, cx + Math.cos(t) * rl, cy + Math.sin(t) * rl);
        placed.push(t);
      }
    };
    ring(m.from, true, look.ink);
    ring(m.to, false, look.to);
    const t = a0 + sweep * frac;
    ctx.strokeStyle = look.ink;
    ctx.lineCap = "round";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(t) * r * 0.12, cy - Math.sin(t) * r * 0.12);
    ctx.lineTo(cx + Math.cos(t) * (r - band * 0.2), cy + Math.sin(t) * (r - band * 0.2));
    ctx.stroke();
    ctx.fillStyle = look.ink;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(6, r * 0.08), 0, Math.PI * 2);
    ctx.fill();
    unitTag(ctx, m.from.sym, cx, cy + r * 0.42, look.ink, look, "center", "middle");
    unitTag(ctx, m.to.sym, cx, cy + r * 0.42 + look.font * 1.35, look.to, look, "center", "middle");
  },

  protractor(ctx, w, h, m, p, look) {
    const r = Math.max(30, Math.min(h / 2 - look.font * 3 - 6, w / 2 - look.font * 6));
    const cx = w / 2;
    const cy = h / 2;
    const turn = 2 * Math.PI;
    const angle = (p.level / m.turn) * turn;
    const shown = ((angle % turn) + turn) % turn;
    const full = Math.abs(angle) >= turn - 1e-9;
    ctx.lineWidth = 2;
    ctx.strokeStyle = look.soft;
    ctx.fillStyle = look.soft;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, turn);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = look.accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    if (full) ctx.arc(cx, cy, r, 0, turn);
    else if (angle >= 0) ctx.arc(cx, cy, r, 0, -shown, true);
    else ctx.arc(cx, cy, r, 0, turn - shown, false);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = look.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let k = 0; k < 24; k++) {
      const t = (k / 24) * turn;
      const len = k % 6 === 0 ? 10 : 5;
      ctx.moveTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r);
      ctx.lineTo(cx + Math.cos(t) * (r - len), cy + Math.sin(t) * (r - len));
    }
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-angle) * r, cy + Math.sin(-angle) * r);
    ctx.stroke();
    ctx.font = `650 ${look.font}px system-ui, -apple-system, Roboto, sans-serif`;
    ctx.textBaseline = "middle";
    for (let k = 0; k < 4; k++) {
      const t = (k / 4) * turn;
      const x = cx + Math.cos(-t) * (r + 10);
      const y = cy + Math.sin(-t) * (r + 10);
      const align = k === 0 ? "left" : k === 2 ? "right" : "center";
      ctx.textAlign = align;
      const here = (m.turn * k) / 4;
      const join = (sym) => (/^[°′″]/.test(sym) ? sym : " " + sym);
      const a = tickText(here, 1e-3, m.locale) + join(m.from.sym);
      const b = tickText(fromBaseN(m.to, toBaseN(m.from, here)), 1e-3, m.locale) + join(m.to.sym);
      const dy = k === 1 ? -look.font * 1.4 : k === 3 ? look.font * 0.2 : -look.font * 0.6;
      ctx.fillStyle = look.ink;
      ctx.fillText(a, x, y + dy);
      ctx.fillStyle = look.to;
      ctx.fillText(b, x, y + dy + look.font * 1.25);
    }
  },
};
