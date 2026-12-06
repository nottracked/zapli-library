// Pictures outside play. The start screen's scene: the skiff glides through the sector furthest reached, a school of
// glintfins swims down and the skiff's needles pop them (a moving picture only while ambient motion runs; else one
// still frame). Also the hangar's ship on its plinth, the sectors' cards and the almanac's portraits.

import { createSprites } from "./sprites.mjs";
import { createBackdrop, SCENES } from "./backdrop.mjs";
import { createFx } from "./fx.mjs";
import { BOSSES } from "../game/bosses.mjs";

const TAU = Math.PI * 2;

function fit(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  const w = Math.max(1, Math.round(r.width || canvas.clientWidth || 300));
  const h = Math.max(1, Math.round(r.height || canvas.clientHeight || 200));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  return { w, h, dpr };
}

/** The start screen's scene. draw(t, still): t in seconds of ambient time. */
export function createHero(canvas) {
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const fx = createFx(sprites);
  const backdrop = createBackdrop();
  let box = { w: 360, h: 240, dpr: 1 };
  let unit = 1;
  let calm = false;
  let lastT = 0;
  const fish = [];
  const bolts = [];
  let boltT = 0;
  let cycle = -1;

  function layout() {
    box = fit(canvas);
    unit = Math.max(0.6, Math.min(2.2, box.h / 230));
    sprites.setScale(unit * box.dpr);
    backdrop.resize(box.w, box.h, Math.min(1.25, box.dpr * 0.7));
  }

  function shipAt(t) {
    return [box.w / 2 + Math.sin(t * 0.7) * box.w * 0.22, box.h * 0.7 + Math.sin(t * 1.3) * 6 * unit];
  }

  function draw(t) {
    if (box.w <= 1) layout();
    const dt = Math.max(0, Math.min(0.05, t - lastT));
    lastT = t;
    fx.update(dt);
    // A school every five seconds, swimming down in a wave across the scene.
    const c = Math.floor(t / 5);
    if (c !== cycle) {
      cycle = c;
      fish.length = 0;
      const x0 = box.w * (0.3 + ((c * 37) % 40) / 100);
      for (let i = 0; i < 5; i++) fish.push({ x0, d: i * 0.32, alive: true, x: -99, y: -99 });
    }
    const local = t - cycle * 5;
    for (const f of fish) {
      const u = local - f.d;
      f.x = f.x0 + Math.sin(u * 1.6) * box.w * 0.18;
      f.y = -20 + u * 62 * unit;
    }
    const [sx, sy] = shipAt(t);
    boltT -= dt;
    if (boltT <= 0 && dt > 0) {
      boltT = 0.16;
      bolts.push({ x: sx - 5 * unit, y: sy - 18 * unit }, { x: sx + 5 * unit, y: sy - 18 * unit });
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.y -= 640 * unit * dt;
      let hit = b.y < -10;
      for (const f of fish) {
        if (f.alive && f.y > 0 && Math.hypot(f.x - b.x, f.y - b.y) < 11 * unit) {
          f.alive = false;
          hit = true;
          fx.burst(f.x / unit, f.y / unit, 16, 140, ["cyan", "white", "blue"], { life: 0.5 });
          fx.ring(f.x / unit, f.y / unit, 3, 22, 0.3, "cyan", 1.4);
        }
      }
      if (hit) bolts.splice(i, 1);
    }
    ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0);
    backdrop.draw(ctx, t, calm ? 0.3 : 1, unit);
    ctx.save();
    ctx.scale(unit, unit);
    const jx = box.w / unit / 2 + Math.sin(t * 0.3) * 60;
    const js = sprites.get("jelly");
    ctx.globalAlpha = 0.5;
    ctx.drawImage(js.c, jx - js.s * 0.4, 18 + Math.sin(t * 0.8) * 4, js.s * 0.8, js.s * 0.8);
    ctx.globalAlpha = 1;
    for (const f of fish) {
      if (!f.alive || f.y < -20) continue;
      const sp = sprites.get("glintfin");
      ctx.save();
      ctx.translate(f.x / unit, f.y / unit);
      ctx.rotate(Math.cos((t - cycle * 5 - f.d) * 1.6) * -0.5);
      ctx.drawImage(sp.c, -sp.s / 2, -sp.s / 2, sp.s, sp.s);
      ctx.restore();
    }
    ctx.globalCompositeOperation = "lighter";
    const bs = sprites.get("bolt_needle");
    for (const b of bolts) ctx.drawImage(bs.c, b.x / unit - bs.s / 2, b.y / unit - bs.s / 2, bs.s, bs.s);
    const fl = 0.75 + 0.25 * Math.sin(t * 37);
    ctx.drawImage(sprites.get("dot_cyan").c, sx / unit - 7, sy / unit + 10, 14, 22 + fl * 10);
    ctx.drawImage(sprites.get("dot_white").c, sx / unit - 3.5, sy / unit + 12, 7, 14);
    ctx.globalCompositeOperation = "source-over";
    const ws = sprites.get("wisp");
    for (const side of [-1, 1])
      ctx.drawImage(
        ws.c,
        sx / unit + side * 30 - ws.s / 2,
        sy / unit + 14 - ws.s / 2 + Math.sin(t * 5 + side) * 1.5,
        ws.s,
        ws.s,
      );
    const sk = sprites.get("skiff");
    ctx.save();
    ctx.translate(sx / unit, sy / unit);
    ctx.scale(1 - Math.min(0.25, Math.abs(Math.cos(t * 0.7)) * 0.2), 1);
    ctx.drawImage(sk.c, -sk.s / 2, -sk.s / 2, sk.s, sk.s);
    ctx.restore();
    fx.draw(ctx);
    ctx.restore();
  }

  return {
    layout,
    draw,
    setLook(key) {
      backdrop.setScene(key);
    },
    setCalm(on) {
      calm = Boolean(on);
      fx.setCalm(calm);
    },
    busy: () => fx.busy(),
  };
}

/** The hangar's ship: the skiff on a plinth of light, with the wisps, ward and plating its upgrades give. */
export function drawHangar(canvas, look, levels, t = 0) {
  const box = fit(canvas);
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const unit = Math.max(0.8, Math.min(3, box.h / 120));
  sprites.setScale(unit * box.dpr);
  const backdrop = createBackdrop();
  backdrop.setScene(look);
  backdrop.resize(box.w, box.h, Math.min(1, box.dpr * 0.6));
  ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0);
  backdrop.draw(ctx, 0, 0, unit);
  ctx.save();
  ctx.translate(box.w / 2, box.h * 0.55);
  ctx.scale(unit, unit);
  const g = ctx.createRadialGradient(0, 30, 0, 0, 30, 60);
  g.addColorStop(0, "rgba(95,242,255,0.35)");
  g.addColorStop(1, "rgba(95,242,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 30, 60, 14, 0, 0, TAU);
  ctx.fill();
  const bob = Math.sin(t * 2) * 1.5;
  if (levels.ward) {
    ctx.strokeStyle = "rgba(110,170,255,0.7)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, bob, 26, 0, TAU);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(sprites.get("dot_cyan").c, -7, 10 + bob, 14, 26);
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < Math.min(2, (levels.wisp || 0) * 2); i++) {
    const ws = sprites.get("wisp");
    ctx.drawImage(ws.c, (i ? 34 : -34) - ws.s / 2, 12 + bob - ws.s / 2, ws.s, ws.s);
  }
  const sk = sprites.get("skiff");
  ctx.drawImage(sk.c, -sk.s / 2, -sk.s / 2 + bob, sk.s, sk.s);
  for (let i = 0; i < (levels.hull || 0); i++) {
    ctx.fillStyle = "rgba(255,207,107,0.9)";
    ctx.beginPath();
    ctx.arc(-6 + i * 6, 22 + bob, 1.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** A sector's card: its sea and its great creature (dimmed and dark when not yet reached). */
export function drawSector(canvas, key, bossKey, reached) {
  const box = fit(canvas);
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const unit = box.h / 150;
  sprites.setScale(unit * box.dpr);
  const backdrop = createBackdrop();
  backdrop.setScene(key);
  backdrop.resize(box.w, box.h, Math.min(1, box.dpr * 0.6));
  ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0);
  backdrop.draw(ctx, 3, 0, unit);
  const def = BOSSES[bossKey];
  ctx.save();
  ctx.translate(box.w * 0.62, box.h * 0.52);
  ctx.scale(unit * 0.75, unit * 0.75);
  for (const p of def.parts.slice().reverse()) {
    const sp = reached ? sprites.get(p.look) : sprites.silhouette(p.look, "rgba(5,8,20,0.85)");
    const sc = p.look === "wyrmseg" ? p.r / 17 : p.look === "wyrmtail" ? p.r / 10 : 1;
    const ox = p.lag ? -p.lag * 120 : p.x;
    const oy = p.lag ? Math.sin(p.lag * 9) * 26 : p.y;
    ctx.drawImage(sp.c, ox - (sp.s * sc) / 2, oy - (sp.s * sc) / 2, sp.s * sc, sp.s * sc);
  }
  ctx.restore();
  if (!reached) {
    ctx.fillStyle = "rgba(4,6,16,0.45)";
    ctx.fillRect(0, 0, box.w, box.h);
  }
}

/** An almanac portrait: the picture on a soft disc, or its dark shape when not met yet. */
export function drawPortrait(canvas, look, met, tint = "#3fd4c9") {
  const box = fit(canvas);
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const size = sprites.get(look).s;
  const unit = (Math.min(box.w, box.h) * 0.92) / Math.max(30, size);
  sprites.setScale(unit * box.dpr);
  ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0);
  ctx.clearRect(0, 0, box.w, box.h);
  const g = ctx.createRadialGradient(box.w / 2, box.h / 2, 0, box.w / 2, box.h / 2, Math.min(box.w, box.h) / 2);
  g.addColorStop(0, met ? `${tint}55` : "rgba(120,130,160,0.25)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, box.w, box.h);
  const sp = met ? sprites.get(look) : sprites.silhouette(look, "rgba(70,80,110,0.9)");
  const z = sp.s * unit;
  ctx.drawImage(sp.c, box.w / 2 - z / 2, box.h / 2 - z / 2, z, z);
}

export { SCENES };
