// The bubbles' pictures: glass spheres lit from the upper left, deep at the rim, with the light the glass gathers
// glowing in its lower half and a bright edge where it leaves; each colour carries its own mark (dot, triangle, square,
// diamond, cross, ring) so colours tell apart without colour vision. Pebbles are matte stones, sparks dark glass with a
// gold star inside, prisms carry every colour and ripples rings of water. Each picture is painted once per size into a
// small canvas and then copied, which keeps sixty frames a second on a phone. Two more pictures go with every bubble:
// its halo (a glow of its colour in the dark, a soft shadow in the light), drawn beneath the field, and a small sharp
// glint, drawn on top where the light of the moment falls, so the highlights move while the bubbles stay put.

import { COLOURS as COLOUR_COUNT, PEBBLE, SPARK, PRISM, RIPPLE } from "../game/rules.mjs";

const TAU = Math.PI * 2;

/** The six colours: body, light and shade, and the mark. */
export const COLOURS = [
  { base: "#F2604E", light: "#FFB8A8", dark: "#B02E26", mark: "dot" },
  { base: "#F5B23A", light: "#FFE6A6", dark: "#B47306", mark: "triangle" },
  { base: "#2EBD85", light: "#A9F0D0", dark: "#0F7550", mark: "square" },
  { base: "#3D89F0", light: "#B2D0FF", dark: "#1A4CB0", mark: "diamond" },
  { base: "#9C6CF0", light: "#DACAFF", dark: "#5A33B8", mark: "plus" },
  { base: "#DDE3EF", light: "#FFFFFF", dark: "#8792AE", mark: "ring" },
];

const STONE = { base: "#8C929C", light: "#C9CED6", dark: "#4E535C" };
const NIGHT = { base: "#2D2560", light: "#5A4CA8", dark: "#120E2A" };
const WATER = { base: "#2BB4CE", light: "#B6F3FA", dark: "#0E6C84" };

/** A colour for effects (droplets, rings, the aim line) of a kind. */
export function tone(kind) {
  if (kind >= 0 && kind < COLOUR_COUNT) return COLOURS[kind];
  if (kind === PEBBLE) return STONE;
  if (kind === SPARK) return { base: "#FFC93C", light: "#FFF0B8", dark: "#B07A00" };
  if (kind === RIPPLE) return WATER;
  return { base: "#C9B8FF", light: "#FFFFFF", dark: "#6A5ACD" };
}

export function alpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Glass of a colour: the body, the gathered light, the bright lower edge and a soft window reflection. */
function glass(ctx, r, c) {
  const body = ctx.createRadialGradient(-0.32 * r, -0.4 * r, 0.04 * r, 0.04 * r, 0.06 * r, r * 1.02);
  body.addColorStop(0, c.light);
  body.addColorStop(0.36, c.base);
  body.addColorStop(0.86, c.dark);
  body.addColorStop(1, c.dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  // Light gathered by the glass, glowing in its lower half, opposite where it enters.
  const inner = ctx.createRadialGradient(0.16 * r, 0.42 * r, 0, 0.16 * r, 0.42 * r, 0.7 * r);
  inner.addColorStop(0, alpha(c.light, 0.85));
  inner.addColorStop(0.5, alpha(c.light, 0.3));
  inner.addColorStop(1, alpha(c.light, 0));
  ctx.fillStyle = inner;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  // A window's reflection: a soft pale band along the upper left inside the rim.
  ctx.lineCap = "round";
  ctx.lineWidth = r * 0.13;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, Math.PI * 1.08, Math.PI * 1.42);
  ctx.stroke();
  ctx.restore();
  // The bright edge where the light leaves the glass, low on the right.
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.strokeStyle = alpha(c.light, 0.75);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.9, Math.PI * 0.12, Math.PI * 0.78);
  ctx.stroke();
  ctx.lineCap = "butt";
  const lw = Math.max(1, r * 0.06);
  ctx.lineWidth = lw;
  ctx.strokeStyle = alpha(c.dark, 0.75);
  ctx.beginPath();
  ctx.arc(0, 0, r - lw / 2, 0, TAU);
  ctx.stroke();
}

function sphere(ctx, r, c) {
  const body = ctx.createRadialGradient(-0.36 * r, -0.42 * r, 0.06 * r, 0, 0, r * 1.04);
  body.addColorStop(0, c.light);
  body.addColorStop(0.45, c.base);
  body.addColorStop(1, c.dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  // Light bouncing back up into the lower right.
  const bounce = ctx.createRadialGradient(0.36 * r, 0.52 * r, 0, 0.36 * r, 0.52 * r, 0.62 * r);
  bounce.addColorStop(0, alpha(c.light, 0.5));
  bounce.addColorStop(1, alpha(c.light, 0));
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  const lw = Math.max(1, r * 0.07);
  ctx.lineWidth = lw;
  ctx.strokeStyle = alpha(c.dark, 0.6);
  ctx.beginPath();
  ctx.arc(0, 0, r - lw / 2, 0, TAU);
  ctx.stroke();
}

/** The broad soft shine of the light from the upper left; `soft` leaves the sharp glint to the moving one. */
function shine(ctx, r, soft) {
  ctx.save();
  ctx.translate(-0.34 * r, -0.44 * r);
  ctx.rotate(-0.62);
  ctx.scale(1, 0.6);
  const h = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.44 * r);
  h.addColorStop(0, `rgba(255,255,255,${soft ? 0.7 : 0.95})`);
  h.addColorStop(0.55, `rgba(255,255,255,${soft ? 0.3 : 0.45})`);
  h.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = h;
  ctx.beginPath();
  ctx.arc(0, 0, 0.44 * r, 0, TAU);
  ctx.fill();
  ctx.restore();
  if (soft) return;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(0.34 * r, -0.5 * r, 0.075 * r, 0, TAU);
  ctx.fill();
}

/** The sharp glint: a bright sliver with a little glow, drawn where the light of the moment falls. */
export function paintGlint(ctx, r) {
  ctx.save();
  ctx.rotate(-0.62);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.3);
  g.addColorStop(0, "rgba(255,255,255,0.75)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, TAU);
  ctx.fill();
  ctx.scale(1, 0.45);
  ctx.fillStyle = "rgba(255,255,255,0.98)";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.17, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** What lies beneath a bubble: a glow of its colour on a dark field, a soft shadow on a light one. */
export function paintHalo(ctx, kind, r, dark) {
  if (!dark) {
    const g = ctx.createRadialGradient(r * 0.08, r * 0.22, r * 0.55, r * 0.08, r * 0.22, r * 1.22);
    g.addColorStop(0, "rgba(30, 28, 70, 0.26)");
    g.addColorStop(1, "rgba(30, 28, 70, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(r * 0.08, r * 0.22, r * 1.22, 0, TAU);
    ctx.fill();
    return;
  }
  const c = tone(kind);
  const a = kind === PEBBLE ? 0.12 : kind === SPARK ? 0.5 : 0.36;
  const g = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.55);
  g.addColorStop(0, alpha(c.base, a));
  g.addColorStop(1, alpha(c.base, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.55, 0, TAU);
  ctx.fill();
}

/** A mark's outline, centred, about `m` from the middle to its edge. */
function markPath(ctx, mark, m) {
  ctx.beginPath();
  switch (mark) {
    case "dot":
      ctx.arc(0, 0, m * 0.62, 0, TAU);
      break;
    case "triangle":
      ctx.moveTo(0, -m * 0.95);
      ctx.lineTo(m * 0.9, m * 0.62);
      ctx.lineTo(-m * 0.9, m * 0.62);
      ctx.closePath();
      break;
    case "square":
      ctx.rect(-m * 0.66, -m * 0.66, m * 1.32, m * 1.32);
      break;
    case "diamond":
      ctx.moveTo(0, -m);
      ctx.lineTo(m * 0.8, 0);
      ctx.lineTo(0, m);
      ctx.lineTo(-m * 0.8, 0);
      ctx.closePath();
      break;
    case "plus": {
      const a = m * 0.3;
      const b = m * 0.92;
      ctx.moveTo(-a, -b);
      ctx.lineTo(a, -b);
      ctx.lineTo(a, -a);
      ctx.lineTo(b, -a);
      ctx.lineTo(b, a);
      ctx.lineTo(a, a);
      ctx.lineTo(a, b);
      ctx.lineTo(-a, b);
      ctx.lineTo(-a, a);
      ctx.lineTo(-b, a);
      ctx.lineTo(-b, -a);
      ctx.lineTo(-a, -a);
      ctx.closePath();
      break;
    }
    case "ring":
      ctx.arc(0, 0, m * 0.8, 0, TAU);
      ctx.arc(0, 0, m * 0.42, 0, TAU, true);
      break;
    default:
      break;
  }
}

function paintMark(ctx, mark, r, ink, edge) {
  const m = r * 0.4;
  ctx.save();
  ctx.translate(0, r * 0.04);
  markPath(ctx, mark, m);
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.fill("evenodd");
  ctx.restore();
}

function star(ctx, points, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const d = i % 2 ? inner : outer;
    if (i) ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    else ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
}

/** Paints a bubble of `kind` with radius `r`, centred on the origin. */
export function paintBubble(ctx, kind, r, marks) {
  if (kind >= 0 && kind < COLOUR_COUNT) {
    const c = COLOURS[kind];
    glass(ctx, r, c);
    shine(ctx, r, true);
    if (marks) {
      if (kind === 5) paintMark(ctx, c.mark, r, "rgba(70, 82, 112, 0.92)", "rgba(255,255,255,0.7)");
      else paintMark(ctx, c.mark, r, "rgba(255,255,255,0.93)", alpha(c.dark, 0.7));
    }
    return;
  }
  if (kind === PEBBLE) {
    sphere(ctx, r, STONE);
    // Speckles and a fine crack: a stone, matte, with no shine.
    const dots = [
      [-0.3, 0.2, 0.08, 0.35],
      [0.25, -0.15, 0.06, 0.3],
      [0.1, 0.45, 0.07, 0.28],
      [-0.45, -0.25, 0.05, 0.25],
      [0.42, 0.25, 0.05, 0.3],
    ];
    for (const [x, y, s, a] of dots) {
      ctx.fillStyle = `rgba(40, 42, 48, ${a})`;
      ctx.beginPath();
      ctx.arc(x * r, y * r, s * r, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(40, 42, 48, 0.45)";
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-0.1 * r, -0.55 * r);
    ctx.lineTo(0.05 * r, -0.2 * r);
    ctx.lineTo(-0.08 * r, 0.05 * r);
    ctx.lineTo(0.12 * r, 0.3 * r);
    ctx.stroke();
    const soft = ctx.createRadialGradient(-0.35 * r, -0.4 * r, 0, -0.35 * r, -0.4 * r, 0.5 * r);
    soft.addColorStop(0, "rgba(255,255,255,0.35)");
    soft.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    return;
  }
  if (kind === SPARK) {
    sphere(ctx, r, NIGHT);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.8);
    glow.addColorStop(0, "rgba(255, 214, 90, 0.75)");
    glow.addColorStop(1, "rgba(255, 214, 90, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    star(ctx, 4, r * 0.62, r * 0.2);
    ctx.fillStyle = "#FFD24A";
    ctx.fill();
    star(ctx, 4, r * 0.3, r * 0.1);
    ctx.fillStyle = "#FFFBEA";
    ctx.fill();
    shine(ctx, r);
    return;
  }
  if (kind === PRISM) {
    const order = [0, 1, 2, 3, 4, 0];
    let fill;
    if (typeof ctx.createConicGradient === "function") {
      fill = ctx.createConicGradient(-Math.PI / 2, 0, 0);
      order.forEach((k, i) => fill.addColorStop(i / (order.length - 1), COLOURS[k].base));
    } else {
      fill = ctx.createLinearGradient(-r, -r, r, r);
      order.forEach((k, i) => fill.addColorStop(i / (order.length - 1), COLOURS[k].base));
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    const veil = ctx.createRadialGradient(-0.3 * r, -0.35 * r, 0, 0, 0, r);
    veil.addColorStop(0, "rgba(255,255,255,0.6)");
    veil.addColorStop(0.6, "rgba(255,255,255,0.12)");
    veil.addColorStop(1, "rgba(40,30,80,0.3)");
    ctx.fillStyle = veil;
    ctx.fill();
    star(ctx, 5, r * 0.42, r * 0.18);
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "rgba(60, 40, 120, 0.55)";
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.fill();
    shine(ctx, r);
    return;
  }
  if (kind === RIPPLE) {
    sphere(ctx, r, WATER);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = Math.max(1, r * 0.1);
    for (const k of [0.22, 0.48]) {
      ctx.beginPath();
      ctx.arc(0, r * 0.04, r * k, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, r * 0.04, r * 0.08, 0, TAU);
    ctx.fill();
    shine(ctx, r);
  }
}

/** Painted bubbles, kept per kind and size. */
export function createSprites() {
  const cache = new Map();
  /** A canvas of side `2 * r * room + 4` device pixels with `paint` centred in it, kept under `k`. */
  function make(k, r, room, paint) {
    let c = cache.get(k);
    if (!c) {
      c = document.createElement("canvas");
      const side = Math.ceil(r * 2 * room + 4);
      c.width = side;
      c.height = side;
      const ctx = c.getContext("2d");
      ctx.translate(side / 2, side / 2);
      paint(ctx);
      cache.set(k, c);
    }
    return c;
  }
  return {
    /** A canvas of side `2 * r + 4` device pixels with the bubble in its middle. */
    get(kind, r, marks) {
      return make(`${kind}:${r.toFixed(2)}:${marks ? 1 : 0}`, r, 1, (ctx) => paintBubble(ctx, kind, r, marks));
    },
    /** The bubble's halo, in a canvas of side `3.2 * r + 4` (it reaches past the bubble). */
    halo(kind, r, dark) {
      return make(`h${kind}:${r.toFixed(2)}:${dark ? 1 : 0}`, r, 1.6, (ctx) => paintHalo(ctx, kind, r, dark));
    },
    /** The moving glint, in a canvas of side `2 * r + 4`. */
    glint(r) {
      return make(`g:${r.toFixed(2)}`, r, 1, (ctx) => paintGlint(ctx, r));
    },
    clear() {
      cache.clear();
    },
  };
}
