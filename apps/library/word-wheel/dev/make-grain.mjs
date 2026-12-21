// Writes the page's paper grain, package/css/grain-light.png and grain-dark.png: a small tile of fine noise that the
// page repeats. A phone draws a picture from its image cache, where a noise filter would be worked out again each
// time the page is painted, so the grain is made here once.
//
// The noise is the fractal Perlin noise of SVG's feTurbulence (the reference code of the SVG 1.1 specification,
// section 15.25: the same random numbers, lattice and tile stitching), with a base frequency of 0.8 per CSS pixel and
// three octaves, so the tile repeats without a seam. Its alpha becomes the grain's: 10 % of it in light, 16 % in
// dark, in one colour each, the brown and the cream that feColorMatrix gave the noise in linear light, here in sRGB.
// The tile is TILE CSS pixels wide, drawn at twice that (the page shows it at TILE pixels), with its alpha rounded to
// steps of STEP so the file stays small.
//
// Run: node dev/make-grain.mjs (writes both files; the same files every time)
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const TILE = 64; // CSS pixels
const SCALE = 2; // image pixels per CSS pixel
const FREQ = 0.8;
const OCTAVES = 3;
const STEP = 2; // alpha steps, out of 255

// ---- feTurbulence, as the SVG 1.1 specification gives it
const BSize = 0x100;
const BM = 0xff;
const PerlinN = 0x1000;
const RAND_m = 2147483647;
const RAND_a = 16807;
const RAND_q = 127773;
const RAND_r = 2836;

function setupSeed(seed) {
  if (seed <= 0) seed = -(seed % (RAND_m - 1)) + 1;
  if (seed > RAND_m - 1) seed = RAND_m - 1;
  return seed;
}
function random(seed) {
  let result = RAND_a * (seed % RAND_q) - RAND_r * Math.trunc(seed / RAND_q);
  if (result <= 0) result += RAND_m;
  return result;
}

const lattice = new Int32Array(BSize + BSize + 2);
const gradient = Array.from({ length: 4 }, () => Array.from({ length: BSize + BSize + 2 }, () => [0, 0]));
(function init(seed) {
  seed = setupSeed(seed);
  let i;
  for (let k = 0; k < 4; k++) {
    for (i = 0; i < BSize; i++) {
      lattice[i] = i;
      for (let j = 0; j < 2; j++) gradient[k][i][j] = (((seed = random(seed)) % (BSize + BSize)) - BSize) / BSize;
      const s = Math.sqrt(gradient[k][i][0] ** 2 + gradient[k][i][1] ** 2);
      gradient[k][i][0] /= s;
      gradient[k][i][1] /= s;
    }
  }
  while (--i) {
    const k = lattice[i];
    const j = (seed = random(seed)) % BSize;
    lattice[i] = lattice[j];
    lattice[j] = k;
  }
  for (i = 0; i < BSize + 2; i++) {
    lattice[BSize + i] = lattice[i];
    for (let k = 0; k < 4; k++) for (let j = 0; j < 2; j++) gradient[k][BSize + i][j] = gradient[k][i][j];
  }
})(0);

const sCurve = (t) => t * t * (3 - 2 * t);
const lerp = (t, a, b) => a + t * (b - a);

function noise2(channel, vx, vy, st) {
  let t = vx + PerlinN;
  let bx0 = Math.trunc(t) & BM;
  let bx1 = (bx0 + 1) & BM;
  const rx0 = t - Math.trunc(t);
  const rx1 = rx0 - 1;
  t = vy + PerlinN;
  let by0 = Math.trunc(t) & BM;
  let by1 = (by0 + 1) & BM;
  const ry0 = t - Math.trunc(t);
  const ry1 = ry0 - 1;
  if (st) {
    if (bx0 >= st.wrapX) bx0 -= st.width;
    if (bx1 >= st.wrapX) bx1 -= st.width;
    if (by0 >= st.wrapY) by0 -= st.height;
    if (by1 >= st.wrapY) by1 -= st.height;
  }
  bx0 &= BM;
  bx1 &= BM;
  by0 &= BM;
  by1 &= BM;
  const i = lattice[bx0];
  const j = lattice[bx1];
  const b00 = lattice[i + by0];
  const b10 = lattice[j + by0];
  const b01 = lattice[i + by1];
  const b11 = lattice[j + by1];
  const sx = sCurve(rx0);
  const sy = sCurve(ry0);
  let q = gradient[channel][b00];
  let u = rx0 * q[0] + ry0 * q[1];
  q = gradient[channel][b10];
  let v = rx1 * q[0] + ry0 * q[1];
  const a = lerp(sx, u, v);
  q = gradient[channel][b01];
  u = rx0 * q[0] + ry1 * q[1];
  q = gradient[channel][b11];
  v = rx1 * q[0] + ry1 * q[1];
  const b = lerp(sx, u, v);
  return lerp(sy, a, b);
}

/** Fractal noise of one channel at (x, y) in CSS pixels, stitched to a tile of `size`. */
function fractal(channel, x, y, size) {
  const adjust = (f) => {
    const lo = Math.floor(size * f) / size;
    const hi = Math.ceil(size * f) / size;
    return f / lo < hi / f ? lo : hi;
  };
  const fx = adjust(FREQ);
  const fy = adjust(FREQ);
  const st = { width: Math.trunc(size * fx + 0.5), height: Math.trunc(size * fy + 0.5) };
  st.wrapX = Math.trunc(0 * fx + PerlinN + st.width);
  st.wrapY = Math.trunc(0 * fy + PerlinN + st.height);
  let sum = 0;
  let vx = x * fx;
  let vy = y * fy;
  let ratio = 1;
  for (let o = 0; o < OCTAVES; o++) {
    sum += noise2(channel, vx, vy, st) / ratio;
    vx *= 2;
    vy *= 2;
    ratio *= 2;
    st.width *= 2;
    st.wrapX = 2 * st.wrapX - PerlinN;
    st.height *= 2;
    st.wrapY = 2 * st.wrapY - PerlinN;
  }
  return sum;
}

// ---- the tile's alpha, one value an image pixel (sampled at the pixel's centre)
const N = TILE * SCALE;
const alpha = new Float64Array(N * N);
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const a = (fractal(3, (x + 0.5) / SCALE, (y + 0.5) / SCALE, TILE) * 255 + 255) / 2;
    alpha[y * N + x] = Math.min(255, Math.max(0, a)) / 255;
  }
}

// ---- PNG: an indexed image whose palette is the one colour at each alpha step
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function png([r, g, b], strength) {
  const steps = alpha.map((a) => Math.round((a * strength * 255) / STEP) * STEP);
  const levels = [...new Set(steps)].sort((p, q) => p - q);
  if (levels.length > 256) throw new Error("too many alpha steps for a palette");
  const index = new Map(levels.map((v, i) => [v, i]));
  const raw = Buffer.alloc(N * (N + 1));
  for (let y = 0; y < N; y++) {
    raw[y * (N + 1)] = 0;
    for (let x = 0; x < N; x++) raw[y * (N + 1) + 1 + x] = index.get(steps[y * N + x]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(N, 0);
  ihdr.writeUInt32BE(N, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // indexed colour
  const plte = Buffer.from(levels.flatMap(() => [r, g, b]));
  const trns = Buffer.from(levels.map((v) => Math.min(255, v)));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("PLTE", plte),
    chunk("tRNS", trns),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// The colours feColorMatrix set in linear light, as sRGB: brown (0.42, 0.24, 0.10) and cream (1, 0.84, 0.70).
const srgb = (c) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
const out = join(here, "..", "package", "css");
for (const [name, rgb, strength] of [
  ["grain-light.png", [0.42, 0.24, 0.1], 0.1],
  ["grain-dark.png", [1, 0.84, 0.7], 0.16],
]) {
  const file = png(rgb.map(srgb), strength);
  writeFileSync(join(out, name), file);
  console.log(`${name}: ${N} × ${N} px, ${file.length} bytes`);
}
