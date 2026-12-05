// The start screen's picture: a corner of the same board, where a short game plays itself the first time the
// screen shows (stones drop in turn, Black's five light up, the line is drawn, sparks rise) and then stands still.
// Coming back to the start screen lights the five again. It is decoration (hidden from screen readers), draws only
// while it moves, and shows the last frame at once for people who ask for less motion.
import {
  DROP_MS,
  RIPPLE_MS,
  WRITE_MS,
  clamp01,
  drawBody,
  drawBurst,
  drawLines,
  drawMark,
  drawStone,
  drawWinStroke,
  dropHeight,
  easeOut,
  glintSprite,
  glowSprite,
  hopHeight,
  lookOf,
  makeSparks,
  sparkAt,
  winTimeline,
} from "./art.mjs";

const COLS = 11;
const ROWS = 6;
// The picture's game, [column, row, colour] in turn: Black's five end on the diagonal from B1 to F5.
const MOVES = [
  [3, 2, 1],
  [4, 1, 2],
  [2, 1, 1],
  [6, 2, 2],
  [4, 3, 1],
  [1, 4, 2],
  [8, 1, 1],
  [7, 3, 2],
  [1, 0, 1],
  [6, 4, 2],
  [5, 4, 1],
];
const LINE = [8, 2, 0, 4, 10].map((k) => MOVES[k]);
const FIRST = 140;
const GAP = 115;

export function createHero(canvas) {
  const ctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
  if (!ctx) return null;
  let look = { style: "stones", dark: false, calm: false };
  let W = 1;
  let H = 1;
  let dpr = 1;
  let s = 10;
  let ox = 0;
  let oy = 0;
  let t0 = -1e9;
  let intro = false;
  let sparks = null;
  let pending = false;
  let moving = false;
  const T = winTimeline(LINE.length);
  const lastDrop = () => (intro ? FIRST + GAP * (MOVES.length - 1) : -T.lit(0) + 60);

  function measure() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr)) canvas.width = Math.round(W * dpr);
    if (canvas.height !== Math.round(H * dpr)) canvas.height = Math.round(H * dpr);
    s = Math.min((W - 28) / (COLS + 0.9), (H - 22) / (ROWS + 0.9));
    ox = (W - COLS * s) / 2 - s * 0.06;
    oy = (H - ROWS * s) / 2 - s * 0.12;
  }

  function request() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      draw();
    });
  }

  function draw() {
    const t = look.calm ? 1e9 : performance.now() - t0;
    const L = lookOf(look.style, look.dark);
    const paper = look.style === "paper";
    const r = s * 0.44;
    let again = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const m = 0.45 * s;
    drawBody(ctx, ox - m, oy - m, COLS * s + 2 * m, ROWS * s + 2 * m, paper ? 8 : Math.min(18, s * 0.6), L, paper);
    drawLines(ctx, ox, oy, s, COLS, ROWS, L, paper);
    const at = (c, rw) => [ox + (c + 0.5) * s, oy + (rw + 0.5) * s];
    const base = lastDrop();
    const since = t - base;

    // The five light up one after another, then the line is drawn through them.
    const lit = new Map();
    LINE.forEach(([c, rw], k) => {
      const ms = since - T.lit(k);
      if (ms >= 0) lit.set(`${c},${rw}`, ms);
    });
    const lineP = clamp01((since - T.lineStart) / (T.lineEnd - T.lineStart));
    const [x0, y0] = at(LINE[0][0], LINE[0][1]);
    const [x1, y1] = at(LINE[4][0], LINE[4][1]);
    const glow = glowSprite(L.winRgb);
    if (paper && lineP > 0) {
      ctx.strokeStyle = L.win;
      ctx.lineCap = "round";
      ctx.lineWidth = s * 0.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + (x1 - x0) * lineP, y0 + (y1 - y0) * lineP);
      ctx.stroke();
    }
    if (glow) {
      for (const [key, ms] of lit) {
        const [c, rw] = key.split(",").map(Number);
        const [cx, cy] = at(c, rw);
        const flare = ms < 600 ? 1 - ms / 600 : 0;
        const size = s * (1.8 + flare * 1.1);
        ctx.globalAlpha = Math.min(1, 0.5 + flare * 0.6);
        ctx.drawImage(glow, cx - size / 2, cy - size / 2, size, size);
        ctx.globalAlpha = 1;
        if (!look.calm) drawBurst(ctx, cx, cy, r, s, ms, L);
      }
    }

    MOVES.forEach(([c, rw, color], k) => {
      const ms = t - (FIRST + GAP * k);
      if (intro && ms < 0) {
        again = true;
        return;
      }
      const [cx, cy] = at(c, rw);
      if (intro && ms < RIPPLE_MS + DROP_MS) {
        again = true;
        const p = (ms - 110) / RIPPLE_MS;
        if (p > 0 && p < 1 && !paper) {
          ctx.strokeStyle = look.dark
            ? `rgba(111, 211, 219, ${0.45 * (1 - p)})`
            : `rgba(255, 246, 222, ${0.7 * (1 - p)})`;
          ctx.lineWidth = Math.max(1, s * 0.06 * (1 - p));
          ctx.beginPath();
          ctx.arc(cx, cy, r * (1.05 + easeOut(p) * 1.8), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      const hop = lit.get(`${c},${rw}`);
      const h = intro && ms < DROP_MS ? dropHeight(ms) : look.calm ? 0 : hopHeight(hop === undefined ? -1 : hop);
      if (paper) drawMark(ctx, cx, cy, s, color, intro ? easeOut(ms / WRITE_MS) : 1, 1, L);
      else drawStone(ctx, cx, cy, r, color, look.dark, ((k * 3) % 4) % (color === 1 ? 2 : 4), h, 1, L);
    });

    const hx = x0 + (x1 - x0) * lineP;
    const hy = y0 + (y1 - y0) * lineP;
    if (!paper && lineP > 0) drawWinStroke(ctx, x0, y0, hx, hy, s, L, look.dark);

    // Sparks rising from the line.
    const sm = since - T.sparks;
    const dot = glowSprite(L.sparkRgb);
    const star = glintSprite(L.sparkRgb);
    if (sm >= 0 && sm < 2000 && !look.calm && dot && star) {
      if (!sparks)
        sparks = makeSparks(
          LINE.map(([c, rw]) => [c + 0.5, rw + 0.5]),
          1,
          12,
          Math.random,
        );
      ctx.save();
      ctx.globalCompositeOperation = look.dark ? "lighter" : "source-over";
      for (const sp of sparks) {
        const p = sparkAt(sp, sm - sp.delay);
        if (!p) continue;
        const size = p.size * s * (sp.white ? 2.2 : 1.2);
        ctx.globalAlpha = p.alpha;
        ctx.drawImage(sp.white ? star : dot, ox + p.x * s - size / 2, oy + p.y * s - size / 2, size, size);
      }
      ctx.restore();
    }
    if (since < T.end) again = true;
    moving = again && !look.calm;
    if (moving) request();
  }

  return {
    setLook(next) {
      look = Object.assign({}, look, next);
      measure();
      request();
    },
    /** Plays the picture: "intro" (the whole game) or "glint" (the five light up again). */
    play(kind) {
      intro = kind === "intro";
      sparks = null;
      t0 = performance.now();
      measure();
      request();
    },
    layout() {
      measure();
      request();
    },
    animating: () => moving || pending,
  };
}
