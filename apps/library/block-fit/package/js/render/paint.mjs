// How Block Fit looks, shared by the board, the start screen's picture, the daily card and How to play.
//
// A block is a rounded tile of tinted resin, lit from the upper left: a darker side below and to the right lifts it
// off the board, its face glows softly from within in a lighter tint of its own colour, a thin rim of light runs along
// the lit edges and a soft sheen sits near the lit corner. No grain and no facets. With patterns on, each colour's
// mark is pressed into the face (a shadow on its upper edge, light on its lower one), so colours never have to be told
// apart by hue alone. A daily challenge's star sits on its block in white, with a warm halo.
//
// The board is a slab, not a grid of lines: a lit surface with a shallow well for every cell, its own light pooling
// from the upper left. Light and dark each have their own slab.
//
// A tile takes a dozen gradient fills, so finished tiles are kept as small pictures (sprites) and stamped; without a
// document (the checks) everything is drawn directly.

/** The seven block colours (light enough for a dark mark, dark enough for a white one). */
export const PALETTE = [
  { fill: "#E9604F", name: "coral", mark: "dot" },
  { fill: "#F0A22E", name: "amber", mark: "bar" },
  { fill: "#44A85A", name: "leaf", mark: "ring" },
  { fill: "#169C95", name: "teal", mark: "slash" },
  { fill: "#3F86E0", name: "sky", mark: "cross" },
  { fill: "#8664DE", name: "violet", mark: "box" },
  { fill: "#D9558F", name: "rose", mark: "peak" },
];

const rgbOf = (hex) => {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const mix = (a, b, f) => a.map((x, i) => Math.round(x + (b[i] - x) * f));
const css = (c, a = 1) => (a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
const WHITE = [255, 255, 255];
const BLACK = [8, 14, 20];

/** Each colour's tones: the face, its lit and deep ends, the side, the glow inside and the pressed mark. */
export const TONES = PALETTE.map((p) => {
  const c = rgbOf(p.fill);
  return {
    rgb: c,
    face: css(c),
    light: css(mix(c, WHITE, 0.36)),
    deep: css(mix(c, BLACK, 0.16)),
    side: css(mix(c, BLACK, 0.4)),
    sideLow: css(mix(c, BLACK, 0.55)),
    glow: mix(c, WHITE, 0.62),
    mark: css(mix(c, BLACK, 0.52)),
    spark: mix(c, WHITE, 0.45).join(","),
  };
});

/**
 * The two looks of the board: a pale sea-glass slab by day, a lagoon slab by night. Both keep the same depth: the
 * slab stands clear of the page, each well is sunk into it (shaded under its top edge, lit along its lower lip), so
 * every empty cell reads at a glance and a block on it stands out.
 */
export const SURFACES = {
  light: {
    slabTop: "#f7fcfa",
    slabLow: "#cfe2dd",
    slabShadow: "rgba(16,64,58,0.34)",
    rimTop: "rgba(255,255,255,1)",
    rimLow: "rgba(16,64,58,0.22)",
    pool: "rgba(255,255,255,0.95)",
    tintA: "rgba(19,138,126,0.16)",
    tintB: "rgba(240,162,46,0.14)",
    well: "#c9dad6",
    wellLow: "#dce8e5",
    wellShade: "rgba(14,52,48,0.26)",
    wellLip: "rgba(255,255,255,1)",
    lift: "rgba(14,50,46,0.34)",
  },
  dark: {
    slabTop: "#2c4e55",
    slabLow: "#17302f",
    slabShadow: "rgba(0,0,0,0.85)",
    rimTop: "rgba(160,240,228,0.62)",
    rimLow: "rgba(0,0,0,0.55)",
    pool: "rgba(150,235,222,0.16)",
    tintA: "rgba(34,190,172,0.16)",
    tintB: "rgba(134,100,222,0.16)",
    well: "#09171a",
    wellLow: "#1a3539",
    wellShade: "rgba(0,0,0,0.5)",
    wellLip: "rgba(150,235,222,0.36)",
    lift: "rgba(0,0,0,0.6)",
  },
};

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function starPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

/** The mark of a colour, centred at (cx, cy), about `s` across. */
export function paintMark(ctx, kind, cx, cy, s, colour) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = Math.max(1.5, s * 0.17);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const h = s / 2;
  ctx.beginPath();
  if (kind === "dot") {
    ctx.arc(cx, cy, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "bar") {
    ctx.moveTo(cx - h, cy);
    ctx.lineTo(cx + h, cy);
    ctx.stroke();
  } else if (kind === "ring") {
    ctx.arc(cx, cy, h * 0.75, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === "slash") {
    ctx.moveTo(cx - h * 0.8, cy + h * 0.8);
    ctx.lineTo(cx + h * 0.8, cy - h * 0.8);
    ctx.stroke();
  } else if (kind === "cross") {
    ctx.moveTo(cx - h, cy);
    ctx.lineTo(cx + h, cy);
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx, cy + h);
    ctx.stroke();
  } else if (kind === "box") {
    ctx.rect(cx - h * 0.7, cy - h * 0.7, h * 1.4, h * 1.4);
    ctx.stroke();
  } else {
    ctx.moveTo(cx - h * 0.85, cy + h * 0.6);
    ctx.lineTo(cx, cy - h * 0.7);
    ctx.lineTo(cx + h * 0.85, cy + h * 0.6);
    ctx.stroke();
  }
  ctx.restore();
}

/** The face of a block of side `s` at (x, y): a little narrower and shorter than the block, the side shows below. */
const faceOf = (x, y, s) => {
  const d = Math.max(1, s * 0.09);
  return { x, y, w: s - d * 0.5, h: s - d, r: s * 0.22 };
};

/**
 * One block with its top-left at (x, y), `s` wide. Options: patterns (the colour's mark), star (a daily star), lit
 * (brighter: it is in a line that is about to clear).
 */
export function paintBlock(ctx, x, y, s, colour, opts = {}) {
  const k = TONES[colour] || TONES[0];
  const f = faceOf(x, y, s);
  ctx.save();
  // The side, seen below and to the right of the face.
  let g = ctx.createLinearGradient(x, y, x + s * 0.4, y + s);
  g.addColorStop(0, k.side);
  g.addColorStop(1, k.sideLow);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, s, s, s * 0.24);
  ctx.fill();
  // The face: lit at the upper left, deeper toward the lower right.
  roundRect(ctx, f.x, f.y, f.w, f.h, f.r);
  ctx.save();
  ctx.clip();
  g = ctx.createLinearGradient(f.x, f.y, f.x + f.w * 0.75, f.y + f.h);
  g.addColorStop(0, k.light);
  g.addColorStop(0.5, k.face);
  g.addColorStop(1, k.deep);
  ctx.fillStyle = g;
  ctx.fillRect(f.x, f.y, f.w, f.h);
  // The glow from within, a lighter tint of the colour.
  const cx = f.x + f.w * 0.52;
  const cy = f.y + f.h * 0.55;
  g = ctx.createRadialGradient(cx, cy, 0, cx, cy, f.w * 0.56);
  g.addColorStop(0, css(k.glow, opts.lit ? 0.85 : 0.5));
  g.addColorStop(0.55, css(k.glow, opts.lit ? 0.35 : 0.14));
  g.addColorStop(1, css(k.glow, 0));
  ctx.fillStyle = g;
  ctx.fillRect(f.x, f.y, f.w, f.h);
  // A soft sheen near the lit corner.
  const hx = f.x + f.w * 0.28;
  const hy = f.y + f.h * 0.22;
  g = ctx.createRadialGradient(hx, hy, 0, hx, hy, f.w * 0.42);
  g.addColorStop(0, `rgba(255,255,255,${opts.lit ? 0.55 : 0.34})`);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(f.x, f.y, f.w, f.h);
  if (opts.lit) {
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(f.x, f.y, f.w, f.h);
  }
  ctx.restore();
  // The rim of light along the top and left edges, fading along the sides.
  const lw = Math.max(1, s * 0.05);
  g = ctx.createLinearGradient(f.x, f.y, f.x + f.w * 0.62, f.y + f.h * 0.62);
  g.addColorStop(0, `rgba(255,255,255,${opts.lit ? 0.95 : 0.72})`);
  g.addColorStop(0.45, "rgba(255,255,255,0.1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.strokeStyle = g;
  ctx.lineWidth = lw;
  roundRect(ctx, f.x + lw / 2, f.y + lw / 2, f.w - lw, f.h - lw, f.r * 0.85);
  ctx.stroke();
  const mx = f.x + f.w / 2;
  const my = f.y + f.h / 2;
  if (opts.star) {
    g = ctx.createRadialGradient(mx, my, 0, mx, my, f.w * 0.5);
    g.addColorStop(0, "rgba(255,236,170,0.85)");
    g.addColorStop(1, "rgba(255,236,170,0)");
    ctx.fillStyle = g;
    ctx.fillRect(f.x, f.y, f.w, f.h);
    starPath(ctx, mx, my, s * 0.33);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.strokeStyle = k.mark;
    ctx.stroke();
  } else if (opts.patterns) {
    const p = PALETTE[colour] || PALETTE[0];
    // Pressed in: light on the lower edge of the groove, the mark's shadow over it.
    paintMark(ctx, p.mark, mx + s * 0.02, my + s * 0.03, s * 0.46, "rgba(255,255,255,0.5)");
    paintMark(ctx, p.mark, mx, my, s * 0.46, k.mark);
  }
  ctx.restore();
}

/** A piece's cells as blocks, with its top-left at (x, y) and blocks `s` apart (each `s * fill` wide). */
export function paintPiece(ctx, info, x, y, s, opts = {}) {
  const fill = opts.fill || 0.9;
  const inset = (s * (1 - fill)) / 2;
  for (const [r, c] of info.cells) paintBlock(ctx, x + c * s + inset, y + r * s + inset, s * fill, info.colour, opts);
}

/** The board's slab: a lit surface with its own soft shadow, rounded by `r`. */
export function paintSlab(ctx, x, y, w, h, r, th) {
  ctx.save();
  ctx.shadowColor = th.slabShadow;
  ctx.shadowBlur = Math.max(6, w * 0.05);
  ctx.shadowOffsetY = Math.max(3, w * 0.018);
  let g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, th.slabTop);
  g.addColorStop(1, th.slabLow);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  // Light pools at the upper left; two faint tints of the app's colours lie in the far corners.
  g = ctx.createRadialGradient(x + w * 0.18, y + h * 0.08, 0, x + w * 0.18, y + h * 0.08, w * 0.85);
  g.addColorStop(0, th.pool);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  g = ctx.createRadialGradient(x + w, y + h * 0.2, 0, x + w, y + h * 0.2, w * 0.6);
  g.addColorStop(0, th.tintA);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  g = ctx.createRadialGradient(x, y + h, 0, x, y + h, w * 0.6);
  g.addColorStop(0, th.tintB);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  // The rim: bright along the top edge, dark along the bottom one.
  g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, th.rimTop);
  g.addColorStop(0.5, "rgba(255,255,255,0)");
  g.addColorStop(1, th.rimLow);
  ctx.strokeStyle = g;
  ctx.lineWidth = Math.max(1, w * 0.004);
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.stroke();
}

/** One empty cell: a shallow well, shaded under its upper edge and lit along its lower lip. */
export function paintWell(ctx, x, y, s, th) {
  const r = s * 0.22;
  ctx.save();
  roundRect(ctx, x, y, s, s, r);
  let g = ctx.createLinearGradient(x, y, x, y + s);
  g.addColorStop(0, th.well);
  g.addColorStop(1, th.wellLow);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();
  g = ctx.createLinearGradient(x, y, x, y + s * 0.42);
  g.addColorStop(0, th.wellShade);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, s, s);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = th.wellLip;
  ctx.lineWidth = Math.max(1, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(x + r, y + s - ctx.lineWidth / 2);
  ctx.lineTo(x + s - r, y + s - ctx.lineWidth / 2);
  ctx.stroke();
  ctx.restore();
}

// ---- sprites

/** A blank picture of w × h pixels, or null without a document. */
export function makeCanvas(w, h) {
  try {
    if (typeof document !== "undefined" && document.createElement) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.ceil(w));
      c.height = Math.max(1, Math.ceil(h));
      return c;
    }
  } catch (e) {
    // no pictures to keep; everything is drawn directly
  }
  return null;
}

const sprites = new Map();

function keep(key, make) {
  if (sprites.has(key)) return sprites.get(key);
  if (sprites.size > 240) sprites.clear();
  const c = make();
  sprites.set(key, c);
  return c;
}

/** A finished block of `px` pixels (or null without a document). */
export function blockSprite(colour, px, opts = {}) {
  const size = Math.max(4, Math.round(px));
  const key = `b${colour}|${size}|${opts.patterns ? 1 : 0}${opts.star ? 1 : 0}${opts.lit ? 1 : 0}`;
  return keep(key, () => {
    const c = makeCanvas(size, size);
    const ctx = c && c.getContext("2d");
    if (!ctx) return null;
    paintBlock(ctx, 0, 0, size, colour, opts);
    return c;
  });
}

/** A soft round glow of an "r,g,b" colour, `px` across. */
export function glowSprite(rgb, px) {
  const size = Math.max(8, Math.round(px));
  return keep(`g${rgb}|${size}`, () => {
    const c = makeCanvas(size, size);
    const ctx = c && c.getContext("2d");
    if (!ctx) return null;
    const h = size / 2;
    const g = ctx.createRadialGradient(h, h, 0, h, h, h);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.35, `rgba(${rgb},0.45)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return c;
  });
}

/**
 * The soft shadow of a whole piece (its cells `cells` as [row, col], blocks `cellPx` apart and `fill` wide), blurred by
 * `blurPx`, as one picture, so overlapping blocks never darken twice. `pad` is how far the picture reaches past the
 * piece on each side.
 */
export function shadowSprite(key, cells, cellPx, fill, blurPx, colour) {
  const pad = Math.ceil(blurPx * 2);
  const w = Math.max(...cells.map(([, c]) => c)) + 1;
  const h = Math.max(...cells.map(([r]) => r)) + 1;
  const sprite = keep(`s${key}|${Math.round(cellPx)}|${Math.round(blurPx)}|${colour}`, () => {
    const c = makeCanvas(w * cellPx + 2 * pad, h * cellPx + 2 * pad);
    const ctx = c && c.getContext("2d");
    if (!ctx) return null;
    const off = c.width + 10;
    ctx.shadowColor = colour;
    ctx.shadowBlur = blurPx;
    ctx.shadowOffsetX = off;
    ctx.fillStyle = "#000";
    const inset = (cellPx * (1 - fill)) / 2;
    ctx.beginPath();
    for (const [r, cc] of cells) {
      const x = pad + cc * cellPx + inset - off;
      const y = pad + r * cellPx + inset;
      const s = cellPx * fill;
      const rr = s * 0.24;
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + s, y, x + s, y + s, rr);
      ctx.arcTo(x + s, y + s, x, y + s, rr);
      ctx.arcTo(x, y + s, x, y, rr);
      ctx.arcTo(x, y, x + s, y, rr);
      ctx.closePath();
    }
    ctx.fill();
    return c;
  });
  return sprite ? { img: sprite, pad } : null;
}

export function clearSprites() {
  sprites.clear();
}
