// The boards and pieces the player can choose, and the pictures of a board's surface, painted pixel by pixel from
// a hashed value noise (wood grain, marble veins, slate grain). The flat board draws them directly; the 3D board
// lays them on its top as a texture. Light falls from the upper left in every one.

export const BOARDS = {
  walnut: {
    light: [232, 206, 160],
    dark: [112, 66, 40],
    frame: [62, 36, 21],
    frameHi: [118, 74, 44],
    inlay: [214, 170, 92],
    kind: "wood",
    felt: [58, 32, 26],
  },
  marble: {
    light: [236, 232, 222],
    dark: [44, 92, 76],
    frame: [24, 46, 40],
    frameHi: [62, 102, 90],
    inlay: [204, 182, 120],
    kind: "marble",
    felt: [22, 44, 38],
  },
  slate: {
    light: [208, 216, 221],
    dark: [58, 74, 88],
    frame: [30, 37, 45],
    frameHi: [70, 84, 98],
    inlay: [160, 182, 200],
    kind: "slate",
    felt: [28, 34, 42],
  },
};
export const BOARD_IDS = Object.keys(BOARDS);

export const PIECES = {
  ebony: {
    dark: "#2a2524",
    darkHi: "#6c635f",
    darkEdge: "#0f0c0c",
    light: "#efe3c8",
    lightHi: "#ffffff",
    lightEdge: "#b9a47f",
  },
  ruby: {
    dark: "#9a1f30",
    darkHi: "#e0606f",
    darkEdge: "#4a0b14",
    light: "#f3efe7",
    lightHi: "#ffffff",
    lightEdge: "#bdb4a6",
  },
  jade: {
    dark: "#1d6b56",
    darkHi: "#6cc4a8",
    darkEdge: "#0a3328",
    light: "#e6a237",
    lightHi: "#ffe0a0",
    lightEdge: "#9c6514",
  },
};
export const PIECE_IDS = Object.keys(PIECES);
export const GOLD = "#e3b14b";

export function boardLook(id) {
  return BOARDS[id] || BOARDS.walnut;
}
export function pieceLook(id) {
  return PIECES[id] || PIECES.ebony;
}

// ---- noise

function hash(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, seed, octaves = 4) {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    s += amp * noise(x * f, y * f, seed + o * 31);
    f *= 2;
    amp *= 0.5;
  }
  return s;
}

/** How a surface of a kind modulates its colour at (x, y) in squares: 0.75 to 1.2, and a vein mix for marble. */
function grain(kind, x, y, seed, along) {
  if (kind === "wood") {
    // Long rings along the board's grain direction, wavy and broken by knots of noise.
    const u = along ? x : y;
    const v = along ? y : x;
    const w = fbm(u * 0.35, v * 3.2, seed) * 2.2;
    const ring = 0.5 + 0.5 * Math.sin((v * 7.5 + w * 4) * Math.PI);
    const fine = noise(u * 22, v * 60, seed + 7);
    return { k: 0.9 + ring * 0.1 + fine * 0.05, vein: 0 };
  }
  if (kind === "marble") {
    const t = fbm(x * 1.4, y * 1.4, seed, 5);
    const vein = Math.pow(1 - Math.abs(Math.sin((x * 1.2 + y * 0.8 + t * 5) * Math.PI)), 9);
    return { k: 0.93 + fbm(x * 4, y * 4, seed + 3) * 0.14, vein };
  }
  const s = fbm(x * 6, y * 6, seed, 3);
  const fleck = hash(Math.floor(x * 90), Math.floor(y * 90), seed) > 0.985 ? 0.12 : 0;
  return { k: 0.88 + s * 0.2 + fleck, vein: 0 };
}

const mix = (c, k, add = 0) => Math.max(0, Math.min(255, Math.round(c * k + add)));

/**
 * Paints a board's top into a canvas of `px` pixels a side: a frame of `frame` squares around n × n squares, the
 * dark squares a little lower in tone, an inlaid line around the play area, a soft light from the upper left.
 * Returns the canvas.
 */
export function paintBoard(canvas, px, n, look, frame = 0.42) {
  canvas.width = px;
  canvas.height = px;
  const g = canvas.getContext("2d");
  const img = g.createImageData(px, px);
  const d = img.data;
  const total = n + frame * 2;
  const per = px / total;
  for (let py = 0; py < px; py++) {
    for (let pxx = 0; pxx < px; pxx++) {
      const bx = pxx / per - frame;
      const by = py / per - frame;
      const inside = bx >= 0 && by >= 0 && bx < n && by < n;
      let base;
      let seed;
      let along = true;
      if (inside) {
        const r = Math.floor(by);
        const c = Math.floor(bx);
        const darkSq = (r + c) % 2 === 1;
        base = darkSq ? look.dark : look.light;
        seed = darkSq ? 11 : 23;
        along = (r + c) % 4 < 2;
      } else {
        base = look.frame;
        seed = 41;
        along = Math.abs(bx - n / 2) > Math.abs(by - n / 2);
      }
      const gr = grain(look.kind, bx + 3.7, by + 1.9, seed, along);
      // The light: brighter at the upper left, a little darker at the lower right.
      const light = 1.06 - ((bx + by) / (2 * total)) * 0.14;
      let rr = mix(base[0], gr.k * light);
      let gg = mix(base[1], gr.k * light);
      let bb = mix(base[2], gr.k * light);
      if (gr.vein) {
        const v = Math.min(1, gr.vein);
        const vc = inside && (Math.floor(by) + Math.floor(bx)) % 2 === 1 ? [190, 214, 200] : [150, 150, 146];
        rr = Math.round(rr + (vc[0] - rr) * v * 0.55);
        gg = Math.round(gg + (vc[1] - gg) * v * 0.55);
        bb = Math.round(bb + (vc[2] - bb) * v * 0.55);
      }
      // The inlay: a thin line just outside the play area.
      const edge = Math.max(-bx, -by, bx - n, by - n);
      if (!inside && edge > 0.08 && edge < 0.13) {
        rr = look.inlay[0];
        gg = look.inlay[1];
        bb = look.inlay[2];
      }
      const i = (py * px + pxx) * 4;
      d[i] = rr;
      d[i + 1] = gg;
      d[i + 2] = bb;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // A bevel of light on the frame's inner and outer edges.
  g.lineWidth = Math.max(1, per * 0.04);
  g.strokeStyle = "rgba(255,255,255,0.18)";
  g.strokeRect(per * frame, per * frame, per * n, per * n);
  g.strokeStyle = "rgba(0,0,0,0.25)";
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, px - g.lineWidth, px - g.lineWidth);
  return canvas;
}

/** The felt of a tray as a small picture: a soft, fibrous surface in the board's felt colour. */
export function paintFelt(canvas, w, h, look) {
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = 0.85 + fbm(x * 0.08, y * 0.08, 5, 3) * 0.2 + (hash(x, y, 9) - 0.5) * 0.12;
      const i = (y * w + x) * 4;
      img.data[i] = mix(look.felt[0], k);
      img.data[i + 1] = mix(look.felt[1], k);
      img.data[i + 2] = mix(look.felt[2], k);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

export const rgb = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
