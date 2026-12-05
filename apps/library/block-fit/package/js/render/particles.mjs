// Pieces of broken blocks, confetti and sparks of light, moved by a little physics: a throw, gravity, air drag, a
// spin, a bounce on the floor of the picture, then a fade. Every particle has a fixed life, so every effect ends and
// the draw loop can stop. Sparks add light (glow); pieces are cut from a block's own picture.

import { clamp } from "./motion.mjs";

/** At most this many pieces and sparks at once; the oldest give way. */
export const MAX_SHARDS = 640;
export const MAX_SPARKS = 320;
/** The longest life any particle is given, in ms. */
export const MAX_LIFE = 2200;

export function createParticles() {
  let shards = [];
  let sparks = [];
  let last = 0;
  let floor = Infinity;

  function setFloor(y) {
    floor = y;
  }

  function base(p) {
    return Object.assign(
      { a: 0, va: 0, age: 0, life: 1000, g: 1400, drag: 0.8, bounce: 0.34, bounces: 0, delay: 0, w: 4, h: 4 },
      p,
      { life: Math.min(MAX_LIFE, p.life || 1000) },
    );
  }

  /**
   * One piece: `img` a picture to cut it from (or null for a plain `colour`), (sx, sy, sw, sh) its part of the
   * picture, (x, y) its centre and (w, h) its size in page pixels, (vx, vy) in pixels a second, `va` its spin.
   */
  function shard(p) {
    if (shards.length >= MAX_SHARDS) shards.shift();
    shards.push(base(p));
  }

  /** One spark: (x, y), (vx, vy), radius `r`, an `rgb` colour as "r,g,b", and a `glow` picture if there is one. */
  function spark(p) {
    if (sparks.length >= MAX_SPARKS) sparks.shift();
    const s = base(p);
    s.w = s.h = (p.r || 3) * 2;
    sparks.push(s);
  }

  function move(p, dt) {
    if (p.delay > 0) {
      p.delay -= dt * 1000;
      return;
    }
    p.age += dt * 1000;
    p.vy += p.g * dt;
    const k = Math.exp(-p.drag * dt);
    p.vx *= k;
    p.vy *= k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.a += p.va * dt;
    if (p.y + p.h / 2 > floor && p.vy > 0) {
      p.y = floor - p.h / 2;
      p.vy *= -p.bounce;
      p.vx *= 0.55;
      p.va *= 0.5;
      p.bounces++;
    }
  }

  /** Moves every particle on to the time `now` (ms) and drops those whose life is over. */
  function step(now) {
    const dt = last ? clamp((now - last) / 1000, 0, 0.034) : 0.016;
    last = now;
    for (const p of shards) move(p, dt);
    for (const p of sparks) move(p, dt);
    shards = shards.filter((p) => p.age < p.life);
    sparks = sparks.filter((p) => p.age < p.life);
  }

  const fade = (p) => 1 - clamp((p.age - 0.62 * p.life) / (0.38 * p.life));

  /** Draws them all; `glowMode` is the way sparks add their light ("lighter" on dark, "source-over" on light). */
  function draw(ctx, glowMode = "source-over") {
    for (const p of shards) {
      if (p.delay > 0) continue;
      const k = 1 - 0.25 * clamp(p.age / p.life);
      ctx.save();
      ctx.globalAlpha = fade(p);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.scale(k, k);
      if (p.img) ctx.drawImage(p.img, p.sx, p.sy, p.sw, p.sh, -p.w / 2, -p.h / 2, p.w, p.h);
      else {
        ctx.fillStyle = p.colour || "#ffffff";
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    if (!sparks.length) return;
    ctx.save();
    ctx.globalCompositeOperation = glowMode;
    for (const p of sparks) {
      if (p.delay > 0) continue;
      const a = fade(p);
      const r = (p.w / 2) * (1 - 0.4 * clamp(p.age / p.life));
      ctx.globalAlpha = a;
      if (p.glow) ctx.drawImage(p.glow, p.x - r * 2, p.y - r * 2, r * 4, r * 4);
      else {
        ctx.fillStyle = `rgba(${p.rgb || "255,255,255"},1)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Moves every particle by (dx, dy): the picture under them moved. */
  function shift(dx, dy) {
    for (const p of shards.concat(sparks)) {
      p.x += dx;
      p.y += dy;
    }
  }

  function clear() {
    shards = [];
    sparks = [];
    last = 0;
  }

  return {
    shard,
    spark,
    step,
    draw,
    clear,
    shift,
    setFloor,
    busy: () => shards.length + sparks.length > 0,
    count: () => ({ shards: shards.length, sparks: sparks.length }),
  };
}
