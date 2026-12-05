// The pictures around the board, in the board's own look:
//  - the start screen's scene: a small board with a pair of blocks held over the one gap that completes a row. When
//    the start screen appears (and on a tap on the picture) the pair drops in, the row fills with light, breaks and
//    falls away, and the row builds itself again, about two and a half seconds, then the picture is still;
//  - the daily card's thumbnail of today's challenge board, with its stars;
//  - the burst of tiles behind a result worth celebrating (a challenge met, a new best).
// Each one draws only while it moves; with calm effects on, the still picture shows at once.

import {
  paintBlock,
  paintSlab,
  paintWell,
  blockSprite,
  glowSprite,
  roundRect,
  TONES,
  PALETTE,
  SURFACES,
} from "./paint.mjs";
import { clamp, lerp, easeOut, easeIn, backOut, squash, makeJitter } from "./motion.mjs";
import { createParticles } from "./particles.mjs";

const FILL = 0.9;

function fit(canvas) {
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(1, Math.round(rect.width));
  const H = Math.max(1, Math.round(rect.height));
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  return { dpr, W, H, rect };
}

function stamp(ctx, dpr, x, y, s, colour, o) {
  const img = blockSprite(colour, s * dpr, o);
  if (img) ctx.drawImage(img, x, y, s, s);
  else paintBlock(ctx, x, y, s, colour, o);
}

// ---- the start screen's scene

const LAYOUT = [
  [0, 7, 7, 0, 0],
  [3, 0, 7, 5, 0],
  [3, 3, 0, 5, 5],
  [4, 4, 2, 0, 0],
  [6, 1, 2, 2, 6],
];
const ROW = 3;
const GAP = [3, 4];
/** The scene's times, in ms from its start. */
export const HERO = { drop: 380, fall: 230, light: 160, run: 40, rebuild: 1500, end: 2500 };

export function createHero(canvas) {
  const ctx = canvas.getContext("2d");
  const parts = createParticles();
  const rnd = makeJitter(7);
  let look = { dark: false, patterns: false, calm: false };
  let textEl = null;
  let t0 = -1;
  let frame = 0;
  let broke = new Set();

  function place(W, H, rect) {
    const lines = textEl ? Array.from(textEl.children).map((el) => el.getBoundingClientRect()) : [];
    const textRight = lines.length ? Math.max(...lines.map((r) => r.right)) - rect.left : W * 0.55;
    const textTop = lines.length ? Math.min(...lines.map((r) => r.top)) - rect.top : H * 0.5;
    let region = { x: textRight + 4, y: 14, w: W - textRight - 18, h: H - 28 };
    if (region.w < 140) region = { x: 14, y: 14, w: W - 28, h: Math.max(60, textTop - 18) };
    const N = 5;
    const cell = Math.min(region.w / (N + 0.4), region.h / (N + 0.6), 40);
    return {
      cell,
      x0: region.x + region.w - N * cell - cell * 0.2,
      y0: region.y + (region.h - N * cell) / 2 + cell * 0.2,
    };
  }

  function paint(now) {
    const { dpr, W, H, rect } = fit(canvas);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const th = look.dark ? SURFACES.dark : SURFACES.light;
    const { cell, x0, y0 } = place(W, H, rect);
    parts.setFloor(H - 4);
    const N = 5;
    const bs = cell * FILL;
    const inset = (cell - bs) / 2;
    const pad = cell * 0.18;
    const ms = t0 < 0 ? -1 : now - t0;
    paintSlab(ctx, x0 - pad, y0 - pad, N * cell + 2 * pad, N * cell + 2 * pad, cell * 0.4, th);
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N; c++) paintWell(ctx, x0 + c * cell + inset, y0 + r * cell + inset, bs, th);
    const impact = HERO.drop + HERO.fall;
    // The row's band of light and the pair's ghost, as while a piece is held over it; back as the row rebuilds.
    const back = ms < impact ? 1 : clamp((ms - HERO.rebuild - 260) / 420);
    if (back > 0) {
      ctx.globalAlpha = back;
      ctx.fillStyle = look.dark ? "rgba(127,220,207,0.2)" : "rgba(255,255,255,0.8)";
      roundRect(ctx, x0 - pad * 0.5, y0 + ROW * cell, N * cell + pad, cell, cell * 0.3);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const o = { patterns: look.patterns };
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const v = LAYOUT[r][c];
        const px = x0 + c * cell + inset;
        const py = y0 + r * cell + inset;
        if (r !== ROW) {
          if (v) stamp(ctx, dpr, px, py, bs, v - 1, o);
          continue;
        }
        if (GAP.includes(c)) {
          if (back > 0) {
            ctx.globalAlpha = 0.45 * back;
            stamp(ctx, dpr, px, py, bs, 0, { patterns: look.patterns, lit: true });
            ctx.globalAlpha = 1;
          }
          continue;
        }
        drawRowBlock(ctx, dpr, px, py, bs, c, ms, impact, cell, false);
      }
    }
    // The pair landed in the gap (lit, then breaking with the row).
    if (ms >= impact) {
      for (const c of GAP) {
        const px = x0 + c * cell + inset;
        const py = y0 + ROW * cell + inset;
        drawRowBlock(ctx, dpr, px, py, bs, c, ms, impact, cell, true);
      }
    }
    parts.step(now);
    parts.draw(ctx, look.dark ? "lighter" : "source-over");
    drawPair(ctx, dpr, x0, y0, cell, bs, ms, th);
  }

  /**
   * One block of the row that clears, in the held pair's colour like a line about to clear: lit, filling with light
   * from the gap outward, breaking, then built again.
   */
  function drawRowBlock(ctx, dpr, px, py, bs, c, ms, impact, cell, isPair) {
    const delay = Math.abs(c - 3.5) * HERO.run;
    const lt = ms - impact - delay;
    if (ms < 0 || lt < 0) {
      stamp(ctx, dpr, px, py, bs, 0, { patterns: look.patterns, lit: true });
      return;
    }
    if (lt < HERO.light) {
      const p = easeOut(lt / HERO.light);
      if (isPair) {
        const { sx, sy } = squash(ms - impact, 300);
        ctx.save();
        ctx.translate(px + bs / 2, py + bs);
        ctx.scale(sx, sy);
        ctx.translate(-(px + bs / 2), -(py + bs));
        stamp(ctx, dpr, px, py, bs, 0, { patterns: look.patterns, lit: true });
        ctx.restore();
      } else stamp(ctx, dpr, px, py, bs, 0, { patterns: look.patterns, lit: true });
      ctx.globalAlpha = 0.8 * p;
      ctx.fillStyle = "#ffffff";
      roundRect(ctx, px, py, bs, bs, bs * 0.22);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    const key = `${c}`;
    if (!broke.has(key)) {
      broke.add(key);
      breakBlock(px, py, bs, cell, c);
    }
    if (isPair) return;
    // Built again, as it was before the drop.
    const rt = (ms - HERO.rebuild - Math.abs(c - 2) * 70) / 320;
    if (rt <= 0) return;
    const k = backOut(rt, 2);
    ctx.save();
    ctx.globalAlpha = clamp(rt * 2);
    ctx.translate(px + bs / 2, py + bs / 2);
    ctx.scale(k, k);
    stamp(ctx, dpr, -bs / 2, -bs / 2, bs, 0, { patterns: look.patterns, lit: true });
    ctx.restore();
  }

  function breakBlock(px, py, bs, cell, c) {
    const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    const img = blockSprite(0, bs * dpr, { patterns: look.patterns, lit: true });
    const side = Math.sign(c - 3.5) || 1;
    for (let a = 0; a < 2; a++) {
      for (let b = 0; b < 2; b++) {
        parts.shard({
          img,
          sx: img ? (b * img.width) / 2 : 0,
          sy: img ? (a * img.height) / 2 : 0,
          sw: img ? img.width / 2 : 0,
          sh: img ? img.height / 2 : 0,
          colour: PALETTE[0].fill,
          x: px + (b + 0.5) * (bs / 2),
          y: py + (a + 0.5) * (bs / 2),
          w: bs / 2,
          h: bs / 2,
          vx: (side * 1.5 + (b - 0.5) * 4 + (rnd() - 0.5) * 2) * cell,
          vy: -(4 + rnd() * 4) * cell,
          va: (rnd() - 0.5) * 14,
          g: cell * 38,
          drag: 0.9,
          life: 900 + rnd() * 300,
        });
      }
    }
    const glow = glowSprite(TONES[0].spark, 64);
    for (let s = 0; s < 3; s++)
      parts.spark({
        x: px + bs * rnd(),
        y: py + bs * rnd(),
        vx: (rnd() - 0.5) * cell * 8,
        vy: -(3 + rnd() * 6) * cell,
        r: cell * 0.08,
        rgb: TONES[0].spark,
        glow,
        g: cell * 14,
        drag: 1.6,
        life: 500,
      });
  }

  /** The pair in hand: over the gap at rest, falling in at the drop, and back over the gap as the row rebuilds. */
  function drawPair(ctx, dpr, x0, y0, cell, bs, ms, th) {
    const hx = x0 + 2.55 * cell;
    const hy = y0 + 1.45 * cell;
    const gx = x0 + 3 * cell + (cell - bs) / 2;
    const gy = y0 + ROW * cell + (cell - bs) / 2;
    let x = hx;
    let y = hy;
    let lift = 1;
    let alpha = 1;
    if (ms >= HERO.drop && ms < HERO.drop + HERO.fall) {
      const p = easeIn((ms - HERO.drop) / HERO.fall);
      x = lerp(hx, gx, p);
      y = lerp(hy, gy, p);
      lift = 1 - p;
    } else if (ms >= HERO.drop + HERO.fall) {
      const rt = (ms - HERO.rebuild - 260) / 420;
      if (rt <= 0) return;
      alpha = clamp(rt);
      y = hy - (1 - easeOut(rt)) * cell * 0.8;
    }
    ctx.save();
    ctx.globalAlpha = alpha * (0.16 + 0.12 * lift);
    ctx.fillStyle = th.lift;
    for (const c of [0, 1]) {
      roundRect(ctx, x + c * cell + cell * (0.06 + 0.12 * lift), y + cell * (0.1 + 0.3 * lift), bs, bs, bs * 0.22);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const c of [0, 1]) stamp(ctx, dpr, x + c * cell, y, bs, 0, { patterns: look.patterns });
    ctx.restore();
  }

  function loop(now) {
    frame = 0;
    paint(now);
    if (t0 >= 0 && (now - t0 < HERO.end || parts.busy())) frame = requestAnimationFrame(loop);
    else t0 = -1;
  }

  /** The still picture (also the first and last frame of the scene). */
  function draw(opts, text) {
    look = Object.assign(look, opts);
    textEl = text || textEl;
    if (t0 < 0) paint(performance.now());
  }

  /** Plays the scene once (nothing with calm effects on). */
  function play() {
    if (look.calm) return;
    stop();
    broke = new Set();
    t0 = performance.now();
    frame = requestAnimationFrame(loop);
  }

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    t0 = -1;
    parts.clear();
  }

  return { draw, play, stop, busy: () => t0 >= 0 };
}

// ---- the daily card's thumbnail

/** Today's challenge board (`cells` and `marks` of side `n`) as a small slab with its blocks and stars. */
export function drawMini(canvas, n, cells, marks, dark, patterns) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { dpr, W, H } = fit(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const th = dark ? SURFACES.dark : SURFACES.light;
  const side = Math.min(W, H);
  const pad = side * 0.06;
  const cell = (side - 2 * pad - 4) / n;
  const x0 = (W - n * cell) / 2;
  const y0 = (H - n * cell) / 2 - 1;
  paintSlab(ctx, x0 - pad, y0 - pad, n * cell + 2 * pad, n * cell + 2 * pad, side * 0.14, th);
  const bs = cell * FILL;
  const inset = (cell - bs) / 2;
  for (let i = 0; i < n * n; i++) {
    const x = x0 + (i % n) * cell + inset;
    const y = y0 + Math.floor(i / n) * cell + inset;
    if (cells[i]) stamp(ctx, dpr, x, y, bs, cells[i] - 1, { patterns: patterns && bs > 9, star: marks[i] === 1 });
    else paintWell(ctx, x, y, bs, th);
  }
}

// ---- the result card's burst

/** Tiles of every colour thrown up from the top of the card, falling past it; about 1.8 s, then it is still. */
export function createBurst(canvas) {
  const ctx = canvas.getContext("2d");
  const parts = createParticles();
  const rnd = makeJitter(99);
  let frame = 0;

  function loop(now) {
    frame = 0;
    const { dpr, W, H } = fit(canvas);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    parts.step(now);
    parts.draw(ctx, "source-over");
    if (parts.busy()) frame = requestAnimationFrame(loop);
  }

  function play(gold) {
    stop();
    const { dpr, W, H } = fit(canvas);
    parts.setFloor(H + 200);
    const s = Math.max(9, Math.min(16, W / 26));
    for (let i = 0; i < 70; i++) {
      const colour = gold && i % 3 === 0 ? 1 : i % PALETTE.length;
      const img = blockSprite(colour, s * dpr, {});
      const a = -Math.PI / 2 + (rnd() - 0.5) * 2.2;
      const sp = (0.5 + rnd()) * Math.min(W, 420) * 1.5;
      parts.shard({
        img,
        sx: 0,
        sy: 0,
        sw: img ? img.width : 0,
        sh: img ? img.height : 0,
        colour: PALETTE[colour].fill,
        x: W / 2 + (rnd() - 0.5) * W * 0.3,
        y: Math.min(H * 0.32, 90),
        w: s,
        h: s,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        va: (rnd() - 0.5) * 14,
        g: 1300,
        drag: 1.3,
        life: 1500 + rnd() * 400,
        delay: rnd() * 160,
      });
    }
    frame = requestAnimationFrame(loop);
  }

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    parts.clear();
    const c = canvas.getContext("2d");
    if (c) c.clearRect(0, 0, canvas.width, canvas.height);
  }

  return { play, stop, busy: () => parts.busy() };
}
