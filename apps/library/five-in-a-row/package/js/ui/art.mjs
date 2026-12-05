// Materials and motion shared by the board and the start screen's picture: a honey wood board with its grain in the
// light look and a polished slate board with mineral flecks in the dark one, squared paper for crosses and circles,
// the stones as lit, domed pieces with soft shadows, a glow for light effects, and the curves every movement
// follows. Light falls from the upper left everywhere. Everything is computed or drawn here; nothing is loaded.

export const TAU = Math.PI * 2;

// ---- curves: p runs from 0 to 1, times are in milliseconds

export const clamp01 = (p) => (p < 0 ? 0 : p > 1 ? 1 : p);
export const easeOut = (p) => 1 - (1 - clamp01(p)) ** 3;
export const easeInOut = (p) => {
  const q = clamp01(p);
  return q < 0.5 ? 4 * q * q * q : 1 - (-2 * q + 2) ** 3 / 2;
};
export const easeOutBack = (p) => {
  const q = clamp01(p) - 1;
  return 1 + 2.4 * q * q * q + 1.4 * q * q;
};

export const DROP_FALL = 110; // a stone let go falls for this long, gathering speed,
export const DROP_MS = 330; // then bounces twice, a little, and rests
export const LIFT_MS = 280; // a stone taken back rises and fades
export const RIPPLE_MS = 560; // the ring a landing stone sends across the board
export const WRITE_MS = 260; // a cross or a circle written on paper
export const RESULT_MS = 1150; // the result card comes this long after the last stone (calm: QUIET_RESULT_MS)
export const QUIET_RESULT_MS = 250;

/** How high a dropped stone is above its point (1 where it is let go, 0 resting), `ms` after it was let go. */
export function dropHeight(ms) {
  if (ms <= 0) return 1;
  if (ms < DROP_FALL) {
    const p = ms / DROP_FALL;
    return 1 - p * p;
  }
  if (ms >= DROP_MS) return 0;
  const p = (ms - DROP_FALL) / (DROP_MS - DROP_FALL);
  return 0.16 * Math.abs(Math.sin(p * TAU)) * (1 - p) * (1 - p);
}

/** A stone taken back: its height above the board and how opaque it still is, `ms` after it started to rise. */
export function liftOf(ms) {
  const p = clamp01(ms / LIFT_MS);
  return { h: easeOut(p) * 1.15, alpha: 1 - p * p };
}

/**
 * The win, as times after the winning stone was let go: when each of `count` stones lights up (one after another
 * along the line), when the line is drawn through them, when the board shakes and the sparks rise, and when it is
 * all over. The result card comes at RESULT_MS, after the line is drawn.
 */
export function winTimeline(count) {
  const step = Math.min(95, 420 / Math.max(1, count - 1));
  const first = 170;
  const lineStart = first + step * (count - 1) + 90;
  const lineEnd = lineStart + 260;
  return {
    lit: (k) => first + step * k,
    lineStart,
    lineEnd,
    shake: lineEnd - 30,
    sparks: lineEnd - 40,
    end: lineEnd + 1700,
  };
}

/** A loss or a draw settles quietly: the line drawn slowly, the board dimmed a little; it is over after this. */
export const QUIET = { lineStart: 260, lineEnd: 900, end: 1100 };

/** The board's shake after a win: a small, quickly damped sway, in CSS pixels, `ms` after it began. */
export function shakeAt(ms, amp) {
  if (ms < 0 || ms > 380) return [0, 0];
  const d = Math.exp(-ms / 90);
  return [Math.sin(ms / 19) * amp * d, Math.cos(ms / 27) * amp * 0.6 * d];
}

// ---- surfaces: value noise made from a hash, the same pixels for the same arguments

function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y, s) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, s, octaves) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let k = 0; k < octaves; k++) {
    sum += amp * noise(x * f, y * f, s + k * 17);
    f *= 2;
    amp *= 0.5;
  }
  return sum;
}

/** Each surface's texture size: wood's grain runs across, so it needs detail only down the board. */
export const SURFACE_SIZE = { wood: [160, 512], slate: [320, 320], paper: [256, 256], nightPaper: [256, 256] };

/**
 * A board's surface as RGBA pixels, w × h: honey wood with its yearly grain and fibres, slate with clouds, cleavage
 * and bright flecks, or paper (light or night) with its fibres. Features are laid out on a 512-unit square, so they
 * keep their size whatever the texture's. The same arguments always give the same pixels.
 */
export function surfacePixels(kind, w, h, seed = 11) {
  const out = new Uint8ClampedArray(w * h * 4);
  const kx = 512 / w;
  const ky = 512 / h;
  let o = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const X = x * kx;
      const Y = y * ky;
      let r;
      let g;
      let b;
      if (kind === "wood") {
        // Straight grain across the board, bending slowly: each year a soft swell and a narrow dark line.
        const warp = fbm(X / 300, Y / 520, seed, 3) * 2.6 + fbm(X / 900, Y / 900, seed + 3, 2) * 3.5;
        const band = 0.5 + 0.5 * Math.sin(((Y / 512) * 21 + warp) * TAU);
        const late = band ** 14 * 0.85 + band ** 2 * 0.22;
        const fibre = noise(X / 46, Y / 1.1, seed + 9) - 0.5;
        const fleck = noise(X / 8, Y / 2.4, seed + 15) - 0.5;
        const blotch = fbm(X / 220, Y / 160, seed + 21, 2) - 0.5;
        const m = late * 0.6;
        r = 238 - m * 50 + fibre * 15 + fleck * 6 + blotch * 14;
        g = 206 - m * 62 + fibre * 12 + fleck * 5 + blotch * 11;
        b = 152 - m * 66 + fibre * 9 + fleck * 4 + blotch * 8;
      } else if (kind === "slate") {
        const cloud = fbm(X / 150, Y / 150, seed, 3) - 0.5;
        const cleave = (0.5 + 0.5 * Math.sin((X * 0.55 + Y) / 10 + fbm(X / 70, Y / 70, seed + 4, 2) * 7)) ** 8;
        const grit = noise(X / 1.6, Y / 1.6, seed + 7) - 0.5;
        const fleck = hash(x, y, seed + 13) > 0.996 ? 1 : 0;
        // Thin pale veins where a slow noise crosses its middle, as quartz runs through slate.
        const vein = Math.max(0, 1 - Math.abs(fbm(X / 210, Y / 170, seed + 31, 3) - 0.5) * 55);
        const v = cloud * 30 + cleave * 7 + grit * 8 + fleck * 30 + vein * vein * 26;
        r = 54 + v;
        g = 62 + v * 1.04;
        b = 75 + v * 1.12;
      } else {
        const night = kind === "nightPaper";
        const fibre = noise(X / 6, Y / 1.2, seed + 2) - 0.5;
        const cross = noise(X / 1.2, Y / 7, seed + 5) - 0.5;
        const cloud = fbm(X / 90, Y / 90, seed + 8, 2) - 0.5;
        const v = fibre * 5 + cross * 4 + cloud * 7;
        if (night) {
          r = 30 + v * 0.8;
          g = 35 + v * 0.9;
          b = 48 + v;
        } else {
          r = 250 + v;
          g = 248 + v;
          b = 238 + v * 1.1;
        }
      }
      out[o++] = r;
      out[o++] = g;
      out[o++] = b;
      out[o++] = 255;
    }
  }
  return out;
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const made = new Map();

function once(key, build) {
  if (!made.has(key)) {
    let v = null;
    try {
      v = build();
    } catch (e) {
      v = null; // a canvas that cannot do this: the plain colours stay
    }
    made.set(key, v);
  }
  return made.get(key);
}

/** A board's surface as a canvas, made once; null where the canvas cannot hold pixels (plain colours then). */
export function surface(kind) {
  return once(`surface:${kind}`, () => {
    const [w, h] = SURFACE_SIZE[kind];
    const c = makeCanvas(w, h);
    const x = c.getContext("2d");
    if (!x || typeof x.createImageData !== "function") return null;
    const img = x.createImageData(w, h);
    if (!img || !img.data || img.data.length !== w * h * 4) return null;
    img.data.set(surfacePixels(kind, w, h));
    x.putImageData(img, 0, 0);
    return c;
  });
}

// ---- the looks: one for each style in light and dark

export const LOOKS = {
  stones: {
    light: {
      surface: "wood",
      plainA: "#e8c891",
      plainB: "#d2a96a",
      edge: "#9c6d3a",
      edgeLow: "#6f4b24",
      shadow: 0.42,
      bodyShadow: 0.34,
      sheen: 0.07,
      line: "rgba(52, 32, 12, 0.72)",
      lineHi: "rgba(255, 240, 210, 0.42)",
      hiSide: 1,
      star: "#3b2711",
      coord: "rgba(74, 48, 20, 0.82)",
      rim: [140, 190, 230],
      accent: "#0f6e78",
      accentRgb: [40, 200, 210],
      tellRgb: [20, 150, 162],
      tellBlend: "source-over",
      tellRing: "#0b5a63",
      lastOnBlack: "#86e3ea",
      lastOnWhite: "#0f6e78",
      win: "#f6b62a",
      winRgb: [255, 190, 60],
      sparkRgb: [236, 146, 16],
      lose: "rgba(128, 44, 36, 0.86)",
      dim: "rgba(40, 24, 8, 0.2)",
      danger: "#c0392b",
    },
    dark: {
      surface: "slate",
      plainA: "#3b4552",
      plainB: "#2a313b",
      edge: "#1c2229",
      edgeLow: "#0e1115",
      shadow: 0.62,
      bodyShadow: 0.6,
      sheen: 0.1,
      line: "rgba(232, 226, 208, 0.52)",
      lineHi: "rgba(0, 0, 0, 0.5)",
      hiSide: -1,
      star: "rgba(240, 234, 216, 0.85)",
      coord: "rgba(206, 214, 226, 0.78)",
      rim: [120, 200, 230],
      accent: "#6fd3db",
      accentRgb: [111, 211, 219],
      tellRgb: [111, 211, 219],
      tellBlend: "lighter",
      tellRing: null,
      lastOnBlack: "#86e3ea",
      lastOnWhite: "#0b5f68",
      win: "#f6c453",
      winRgb: [255, 200, 90],
      sparkRgb: [255, 206, 100],
      lose: "rgba(255, 140, 128, 0.82)",
      dim: "rgba(0, 0, 0, 0.32)",
      danger: "#ff8a80",
    },
  },
  paper: {
    light: {
      surface: "paper",
      plainA: "#fcfbf6",
      plainB: "#f3f0e4",
      edge: "#dcd6c4",
      edgeLow: "#c8c0aa",
      shadow: 0.3,
      bodyShadow: 0.22,
      sheen: 0.03,
      line: "rgba(66, 110, 205, 0.34)",
      coord: "#5d6f9c",
      cross: "#1f3fae",
      circle: "#c43c22",
      accent: "#0f6e78",
      accentRgb: [40, 200, 210],
      tellRgb: [20, 150, 162],
      tellBlend: "source-over",
      tellRing: "#0b5a63",
      lastFill: "rgba(15, 110, 120, 0.14)",
      win: "rgba(245, 186, 40, 0.55)",
      winRgb: [255, 190, 60],
      sparkRgb: [236, 146, 16],
      lose: "rgba(160, 60, 50, 0.3)",
      dim: "rgba(30, 30, 50, 0.12)",
      danger: "#c0392b",
    },
    dark: {
      surface: "nightPaper",
      plainA: "#20242f",
      plainB: "#191c25",
      edge: "#0f1116",
      edgeLow: "#08090c",
      shadow: 0.5,
      bodyShadow: 0.55,
      sheen: 0.05,
      line: "rgba(140, 170, 255, 0.22)",
      coord: "#8b9bc6",
      cross: "#a9bdff",
      circle: "#ff9c84",
      accent: "#6fd3db",
      accentRgb: [111, 211, 219],
      tellRgb: [111, 211, 219],
      tellBlend: "lighter",
      tellRing: null,
      lastFill: "rgba(111, 211, 219, 0.16)",
      win: "rgba(242, 184, 75, 0.42)",
      winRgb: [255, 200, 90],
      sparkRgb: [255, 206, 100],
      lose: "rgba(255, 140, 128, 0.28)",
      dim: "rgba(0, 0, 0, 0.3)",
      danger: "#ff8a80",
    },
  },
};

export function lookOf(style, dark) {
  return LOOKS[style === "paper" ? "paper" : "stones"][dark ? "dark" : "light"];
}

// ---- sprites: stones, their shadows and glows, drawn once at a size that stays sharp at the closest zoom

const SPRITE = 132;

/** A stone as a lit dome: Black slate with a broad sheen, White shell with faint growth lines; `variant` turns them. */
export function stoneSprite(color, dark, variant) {
  return once(`stone:${color}:${dark ? 1 : 0}:${variant}`, () => {
    const c = makeCanvas(SPRITE, SPRITE);
    const x = c.getContext("2d");
    if (!x) return null;
    const m = SPRITE / 2;
    const r = SPRITE * 0.47;
    const radial = (fx, fy, fr, tx, ty, tr, stops) => {
      const g = x.createRadialGradient(m + fx * r, m + fy * r, fr * r, m + tx * r, m + ty * r, tr * r);
      for (const [at, col] of stops) g.addColorStop(at, col);
      return g;
    };
    const disc = (style) => {
      x.fillStyle = style;
      x.beginPath();
      x.arc(m, m, r, 0, TAU);
      x.fill();
    };
    if (color === 1) {
      disc(
        radial(-0.38, -0.42, 0.04, 0, 0, 1, [
          [0, "#737b86"],
          [0.2, "#3c424a"],
          [0.58, "#181b20"],
          [1, "#050607"],
        ]),
      );
      const [cr, cg, cb] = dark ? [130, 205, 235] : [150, 175, 200];
      disc(
        radial(0.5, 0.6, 0, 0.5, 0.6, 0.95, [
          [0, `rgba(${cr}, ${cg}, ${cb}, ${dark ? 0.34 : 0.2})`],
          [1, `rgba(${cr}, ${cg}, ${cb}, 0)`],
        ]),
      );
      x.save();
      x.translate(m - 0.3 * r, m - 0.36 * r);
      x.rotate(-0.7 + variant * 0.12);
      x.scale(1, 0.62);
      const sheen = x.createRadialGradient(0, 0, 0, 0, 0, 0.42 * r);
      sheen.addColorStop(0, "rgba(255, 255, 255, 0.5)");
      sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
      x.fillStyle = sheen;
      x.beginPath();
      x.arc(0, 0, 0.42 * r, 0, TAU);
      x.fill();
      x.restore();
      disc(
        radial(-0.42, -0.48, 0, -0.42, -0.48, 0.14, [
          [0, "rgba(255, 255, 255, 0.75)"],
          [1, "rgba(255, 255, 255, 0)"],
        ]),
      );
      x.strokeStyle = "rgba(0, 0, 0, 0.55)";
    } else {
      disc(
        radial(-0.36, -0.4, 0.04, 0.08, 0.1, 1.04, [
          [0, "#ffffff"],
          [0.42, "#f6f3ec"],
          [0.82, "#dcd6ca"],
          [1, "#b8b1a3"],
        ]),
      );
      // Faint growth lines, curved like a shell's, turned by the variant.
      x.save();
      x.beginPath();
      x.arc(m, m, r, 0, TAU);
      x.clip();
      const a = 1.9 + variant * 1.3;
      const fx = m + Math.cos(a) * r * 2.7;
      const fy = m + Math.sin(a) * r * 2.7;
      x.lineWidth = r * 0.045;
      for (let k = 0; k < 11; k++) {
        x.strokeStyle = `rgba(150, 128, 96, ${k % 2 ? 0.05 : 0.085})`;
        x.beginPath();
        x.arc(fx, fy, r * (1.75 + k * 0.17), 0, TAU);
        x.stroke();
      }
      x.restore();
      disc(
        radial(0.45, 0.55, 0, 0.45, 0.55, 0.9, [
          [0, "rgba(110, 120, 140, 0.16)"],
          [1, "rgba(110, 120, 140, 0)"],
        ]),
      );
      disc(
        radial(-0.36, -0.42, 0, -0.36, -0.42, 0.34, [
          [0, "rgba(255, 255, 255, 0.95)"],
          [1, "rgba(255, 255, 255, 0)"],
        ]),
      );
      x.strokeStyle = "rgba(70, 58, 40, 0.38)";
    }
    x.lineWidth = 1.4;
    x.beginPath();
    x.arc(m, m, r - 0.7, 0, TAU);
    x.stroke();
    return c;
  });
}

/** A soft round shadow, dark in the middle and gone at its edge. */
export function shadowSprite() {
  return once("shadow", () => {
    const c = makeCanvas(96, 96);
    const x = c.getContext("2d");
    if (!x) return null;
    const g = x.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, "rgba(0, 0, 0, 0.9)");
    g.addColorStop(0.45, "rgba(0, 0, 0, 0.62)");
    g.addColorStop(0.78, "rgba(0, 0, 0, 0.18)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 96, 96);
    return c;
  });
}

/** The board's own soft shadow: a blurred rounded square, stretched to the board. */
export function bodyShadowSprite() {
  return once("bodyShadow", () => {
    const c = makeCanvas(128, 128);
    const x = c.getContext("2d");
    if (!x) return null;
    x.shadowColor = "rgba(0, 0, 0, 1)";
    x.shadowBlur = 18;
    x.shadowOffsetX = 400;
    x.fillStyle = "#000";
    x.beginPath();
    if (typeof x.roundRect === "function") x.roundRect(24 - 400, 24, 80, 80, 12);
    else x.rect(24 - 400, 24, 80, 80);
    x.fill();
    return c;
  });
}

/** A glow of one colour: white-hot in the middle, fading to nothing. */
export function glowSprite(rgb) {
  return once(`glow:${rgb.join(",")}`, () => {
    const c = makeCanvas(64, 64);
    const x = c.getContext("2d");
    if (!x) return null;
    const [r, g, b] = rgb;
    const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.18, `rgba(${r}, ${g}, ${b}, 0.9)`);
    grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.28)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    x.fillStyle = grad;
    x.fillRect(0, 0, 64, 64);
    return c;
  });
}

/** A sparkle: a four-pointed star of light in a glow of one colour, readable on light wood as well as on slate. */
export function glintSprite(rgb) {
  return once(`glint:${rgb.join(",")}`, () => {
    const c = makeCanvas(64, 64);
    const x = c.getContext("2d");
    if (!x) return null;
    const [r, g, b] = rgb;
    const halo = x.createRadialGradient(32, 32, 0, 32, 32, 18);
    halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.95)`);
    halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    x.fillStyle = halo;
    x.fillRect(0, 0, 64, 64);
    for (const [fill, k] of [
      [`rgba(${r}, ${g}, ${b}, 1)`, 1.6],
      ["rgba(255, 255, 255, 1)", 1],
    ]) {
      x.fillStyle = fill;
      for (const [w, h] of [
        [3 * k, 30],
        [30, 3 * k],
      ]) {
        x.beginPath();
        x.moveTo(32 - w, 32);
        x.lineTo(32, 32 - h);
        x.lineTo(32 + w, 32);
        x.lineTo(32, 32 + h);
        x.closePath();
        x.fill();
      }
    }
    return c;
  });
}

// ---- drawing

/** How high a stone of the win hops as it lights up, `ms` after: a small jump and back. */
export const HOP_MS = 320;
export const hopHeight = (ms) => (ms >= 0 && ms < HOP_MS ? 0.34 * Math.sin((Math.PI * ms) / HOP_MS) : 0);

/**
 * The winning line from (x0, y0) to (hx, hy) on cells of s: a dark bed under it so it reads on light wood, a wide
 * glow, the gold, and a white-hot core.
 */
export function drawWinStroke(ctx, x0, y0, hx, hy, s, L, dark) {
  ctx.save();
  ctx.lineCap = "round";
  const path = (dy) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0 + dy);
    ctx.lineTo(hx, hy + dy);
  };
  ctx.strokeStyle = dark ? "rgba(0, 0, 0, 0.4)" : "rgba(92, 50, 6, 0.42)";
  ctx.lineWidth = Math.max(5, s * 0.26);
  path(Math.max(1, s * 0.04));
  ctx.stroke();
  path(0);
  ctx.strokeStyle = L.win;
  ctx.globalAlpha = dark ? 0.34 : 0.26;
  ctx.lineWidth = s * 0.58;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(3, s * 0.17);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 252, 236, 0.95)";
  ctx.lineWidth = Math.max(1.2, s * 0.055);
  ctx.stroke();
  ctx.restore();
}

/** The ring of gold a stone of the win sends out as it lights up, `ms` after; false once it is gone. */
export function drawBurst(ctx, cx, cy, r, s, ms, L) {
  if (ms < 0 || ms > 520) return false;
  const p = ms / 520;
  ctx.strokeStyle = `rgba(${L.winRgb.join(", ")}, ${0.95 * (1 - p)})`;
  ctx.lineWidth = Math.max(1.5, s * 0.1 * (1 - p));
  ctx.beginPath();
  ctx.arc(cx, cy, r * (1.05 + easeOut(p) * 1.5), 0, TAU);
  ctx.stroke();
  return true;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/**
 * The board's body at (x, y), w × h: its soft shadow, its edge seen below the top, the top with its surface, the
 * light across it from the upper left, a faint sheen and a bevel catching the light.
 */
export function drawBody(ctx, x, y, w, h, radius, L, paper) {
  const sh = bodyShadowSprite();
  const lift = Math.max(3, Math.min(w, h) * (paper ? 0.006 : 0.02));
  if (sh) {
    ctx.globalAlpha = L.bodyShadow;
    const spread = Math.min(w, h) * 0.09;
    ctx.drawImage(sh, x - spread * 0.6, y - spread * 0.25 + lift * 2, w + spread * 1.6, h + spread * 1.4);
    ctx.globalAlpha = 1;
  }
  // The edge, seen below the top: the board's thickness.
  const edge = ctx.createLinearGradient(0, y + h - radius, 0, y + h + lift);
  edge.addColorStop(0, L.edge);
  edge.addColorStop(1, L.edgeLow);
  ctx.fillStyle = edge;
  roundRect(ctx, x, y + lift, w, h, radius);
  ctx.fill();

  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  const tex = surface(L.surface);
  if (tex) ctx.drawImage(tex, x, y, w, h);
  else {
    const plain = ctx.createLinearGradient(x, y, x, y + h);
    plain.addColorStop(0, L.plainA);
    plain.addColorStop(1, L.plainB);
    ctx.fillStyle = plain;
    ctx.fillRect(x, y, w, h);
  }
  const light = ctx.createLinearGradient(x, y, x + w, y + h);
  light.addColorStop(0, "rgba(255, 250, 235, 0.2)");
  light.addColorStop(0.45, "rgba(255, 255, 255, 0)");
  light.addColorStop(1, "rgba(0, 0, 0, 0.14)");
  ctx.fillStyle = light;
  ctx.fillRect(x, y, w, h);
  const sheen = ctx.createLinearGradient(x, y + h * 0.2, x + w, y + h * 0.6);
  sheen.addColorStop(0.28, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.4, `rgba(255, 255, 255, ${L.sheen})`);
  sheen.addColorStop(0.47, `rgba(255, 255, 255, ${L.sheen * 0.4})`);
  sheen.addColorStop(0.6, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // The bevel: the top's rim lit on the upper left, in shade on the lower right.
  const bw = Math.max(1.5, Math.min(w, h) * (paper ? 0.002 : 0.007));
  const bevel = ctx.createLinearGradient(x, y, x + w, y + h);
  bevel.addColorStop(0, "rgba(255, 255, 255, 0.62)");
  bevel.addColorStop(0.5, "rgba(255, 255, 255, 0.08)");
  bevel.addColorStop(1, "rgba(0, 0, 0, 0.3)");
  ctx.strokeStyle = bevel;
  ctx.lineWidth = bw;
  roundRect(ctx, x + bw / 2, y + bw / 2, w - bw, h - bw, Math.max(0, radius - bw / 2));
  ctx.stroke();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.22)";
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, radius);
  ctx.stroke();
}

/**
 * The lines inked into the board through the points (or along the cells on paper), at (ox, oy) with cells of s:
 * cols × rows. On wood and slate each line has a lit lip beside it, as if cut into the surface.
 */
export function drawLines(ctx, ox, oy, s, cols, rows, L, paper) {
  const a = paper ? 0 : 0.5;
  const bx = paper ? cols : cols - 0.5;
  const by = paper ? rows : rows - 0.5;
  const path = (dx, dy) => {
    ctx.beginPath();
    for (let k = 0; k <= (paper ? rows : rows - 1); k++) {
      const u = paper ? k : k + 0.5;
      ctx.moveTo(ox + a * s + dx, oy + u * s + dy);
      ctx.lineTo(ox + bx * s + dx, oy + u * s + dy);
    }
    for (let k = 0; k <= (paper ? cols : cols - 1); k++) {
      const u = paper ? k : k + 0.5;
      ctx.moveTo(ox + u * s + dx, oy + a * s + dy);
      ctx.lineTo(ox + u * s + dx, oy + by * s + dy);
    }
  };
  const lw = Math.max(1, s * (paper ? 0.03 : 0.042));
  if (!paper && L.lineHi) {
    const off = Math.max(0.6, lw * 0.7) * L.hiSide;
    ctx.strokeStyle = L.lineHi;
    ctx.lineWidth = lw;
    path(off, off);
    ctx.stroke();
  }
  ctx.strokeStyle = L.line;
  ctx.lineWidth = lw;
  path(0, 0);
  ctx.stroke();
}

/**
 * A stone at (cx, cy) of radius r, `h` above the board (0 resting): its shadow moves away and softens as it rises,
 * and the stone grows a little nearer the eye. `alpha` fades it.
 */
export function drawStone(ctx, cx, cy, r, color, dark, variant, h, alpha, L) {
  const sh = shadowSprite();
  if (sh) {
    const size = r * 2 * (1.12 + h * 0.5);
    ctx.globalAlpha = alpha * L.shadow * (1 - Math.min(0.6, h * 0.55));
    ctx.drawImage(sh, cx + r * (0.14 + h * 0.6) - size / 2, cy + r * (0.22 + h * 0.95) - size / 2, size, size);
    if (h < 0.3) {
      // Where the stone touches the board, a tight dark contact.
      ctx.globalAlpha = alpha * L.shadow * 0.7 * (1 - h / 0.3);
      const t = r * 2.06;
      ctx.drawImage(sh, cx + r * 0.05 - t / 2, cy + r * 0.08 - t / 2, t, t);
    }
  }
  const sprite = stoneSprite(color, dark, variant);
  const R = r * (1 + h * 0.2) * (SPRITE / (SPRITE * 0.94));
  ctx.globalAlpha = alpha;
  const lift = h * r * 0.35;
  if (sprite) ctx.drawImage(sprite, cx - R, cy - R - lift, R * 2, R * 2);
  else {
    ctx.fillStyle = color === 1 ? "#15181c" : "#f2efe8";
    ctx.beginPath();
    ctx.arc(cx, cy - lift, r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** A cross (1) or a circle (2) written in ink at (cx, cy) in a cell of s; `p` from 0 to 1 is how much is written. */
export function drawMark(ctx, cx, cy, s, color, p, alpha, L) {
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const lw = Math.max(2, s * 0.13);
  const ink = color === 1 ? L.cross : L.circle;
  const stroke = (draw) => {
    // A faint wider stroke under the line, as ink bleeds into paper.
    ctx.strokeStyle = ink;
    ctx.globalAlpha = alpha * 0.16;
    ctx.lineWidth = lw * 1.9;
    draw();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lw;
    draw();
  };
  if (color === 1) {
    const d = s * 0.27;
    const p1 = clamp01(p * 2);
    const p2 = clamp01(p * 2 - 1);
    stroke(() => {
      ctx.beginPath();
      ctx.moveTo(cx - d, cy - d);
      ctx.lineTo(cx - d + 2 * d * p1, cy - d + 2 * d * p1);
      if (p2 > 0) {
        ctx.moveTo(cx + d, cy - d);
        ctx.lineTo(cx + d - 2 * d * p2, cy - d + 2 * d * p2);
      }
      ctx.stroke();
    });
  } else {
    const start = -Math.PI * 0.62;
    stroke(() => {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.29, start, start + TAU * Math.min(1.04, p * 1.04));
      ctx.stroke();
    });
  }
  ctx.restore();
}

/** One spark of the win: where it is and how bright, `ms` after it was born; null once it has gone out. */
export function sparkAt(sp, ms) {
  if (ms < 0 || ms > sp.life) return null;
  const k = ms / sp.life;
  return {
    x: sp.x + sp.vx * ms + Math.sin(ms / 140 + sp.phase) * sp.sway,
    y: sp.y + sp.vy * ms + 0.00012 * ms * ms * sp.fall,
    size: sp.size * (1 - k * 0.5),
    alpha: k < 0.12 ? k / 0.12 : (1 - k) ** 1.4,
  };
}

/** Sparks rising from the points of a line: `per` from each, spread over a cell of s. `rand` gives 0 to 1. */
export function makeSparks(points, s, per, rand) {
  const out = [];
  for (const [x, y] of points) {
    for (let k = 0; k < per; k++) {
      const a = rand() * TAU;
      const burst = rand() < 0.35;
      const speed = s * (burst ? 0.006 + rand() * 0.006 : 0.0015 + rand() * 0.003);
      out.push({
        x: x + Math.cos(a) * s * 0.3 * rand(),
        y: y + Math.sin(a) * s * 0.3 * rand(),
        vx: burst ? Math.cos(a) * speed : (rand() - 0.5) * s * 0.0012,
        vy: burst ? Math.sin(a) * speed - s * 0.002 : -speed,
        fall: burst ? s * 0.012 : 0,
        sway: s * (0.04 + rand() * 0.12),
        phase: rand() * TAU,
        size: s * (0.12 + rand() * 0.22),
        life: 900 + rand() * 900,
        delay: rand() * 220,
        white: rand() < 0.3,
      });
    }
  }
  return out;
}
