// The effects: particles (in fixed typed arrays: a budget that never grows), debris cut from the pictures (heavy
// pieces drift slow and spin slow, light ones fly; the field's scroll pulls them all down), shockwave rings, score
// pop-ups and the camera (shake, a zoom that springs back, a local glow; never a full-screen flash). Everything ends
// by itself; busy() says whether anything still moves.

import { COLOURS } from "./sprites.mjs";

const TAU = Math.PI * 2;
export const FX_BUDGET = { full: 1600, calm: 420, debris: 72, rings: 12, pops: 14 };
const NAMES = Object.keys(COLOURS);
export const COL = Object.fromEntries(NAMES.map((n, i) => [n, i]));

export function createFx(sprites) {
  const N = FX_BUDGET.full;
  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const vx = new Float32Array(N);
  const vy = new Float32Array(N);
  const life = new Float32Array(N);
  const max = new Float32Array(N);
  const size = new Float32Array(N);
  const drag = new Float32Array(N);
  const grav = new Float32Array(N);
  const col = new Uint8Array(N);
  const kind = new Uint8Array(N); // 0 glow, 1 spark, 2 smoke
  let n = 0;
  let cap = N;
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return seed / 4294967296;
  };
  const debris = [];
  const rings = [];
  const pops = [];
  const cam = { shake: 0, zoom: 0, zv: 0, zx: 0, zy: 0, glow: 0, gx: 0, gy: 0, gr: 0, gc: "255,255,255" };
  let calm = false;
  let peak = 0;

  function add(x, y, ax, ay, l, s, c, k = 0, d = 2.5, g = 0) {
    if (n >= cap) return;
    px[n] = x;
    py[n] = y;
    vx[n] = ax;
    vy[n] = ay;
    life[n] = l;
    max[n] = l;
    size[n] = s;
    drag[n] = d;
    grav[n] = g;
    col[n] = c;
    kind[n] = k;
    n++;
    if (n > peak) peak = n;
  }

  /** A burst of `count` particles at (x, y) in field units: speed up to v, colours a list of names. */
  function burst(x, y, count, v, colours, opts = {}) {
    const m = calm ? Math.ceil(count / 3) : count;
    for (let i = 0; i < m; i++) {
      const a = rnd() * TAU;
      const sp = v * (0.25 + rnd() * 0.75);
      const c = COL[colours[i % colours.length]] || 0;
      const spark = !calm && rnd() < (opts.sparks ?? 0.45);
      add(
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        (opts.life || 0.6) * (0.5 + rnd() * 0.8),
        (opts.size || 2.2) * (0.6 + rnd() * 0.8),
        c,
        spark ? 1 : 0,
        opts.drag ?? 2.6,
        opts.grav || 0,
      );
    }
  }
  function smoke(x, y, count, r) {
    if (calm) return;
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      add(
        x + Math.cos(a) * r * 0.3,
        y + Math.sin(a) * r * 0.3,
        Math.cos(a) * 20,
        Math.sin(a) * 20 + 10,
        0.9 + rnd() * 0.6,
        r * (0.5 + rnd() * 0.5),
        0,
        2,
        1.2,
        0,
      );
    }
  }

  /** Cuts a picture into `pieces` wedges that fly apart from (x, y): light ones fast, heavy ones slow. */
  function shatter(look, x, y, sizeUnits, pieces, energy) {
    const sp = sprites.get(look);
    const W = sp.c.width;
    const k = W / sp.s;
    const scale = sizeUnits / sp.s;
    const a0 = rnd() * TAU;
    const m = calm ? Math.min(3, pieces) : pieces;
    for (let i = 0; i < m && debris.length < FX_BUDGET.debris; i++) {
      const a1 = a0 + (i * TAU) / m;
      const a2 = a0 + ((i + 1) * TAU) / m;
      const am = (a1 + a2) / 2;
      const R = W * 0.75;
      const jag = W * (0.25 + rnd() * 0.25);
      const pts = [
        [W / 2, W / 2],
        [W / 2 + Math.cos(a1) * R, W / 2 + Math.sin(a1) * R],
        [W / 2 + Math.cos(am) * jag, W / 2 + Math.sin(am) * jag],
        [W / 2 + Math.cos(a2) * R, W / 2 + Math.sin(a2) * R],
      ];
      const xs = pts.map((p) => Math.max(0, Math.min(W, p[0])));
      const ys = pts.map((p) => Math.max(0, Math.min(W, p[1])));
      const bx = Math.floor(Math.min(...xs));
      const by = Math.floor(Math.min(...ys));
      const bw = Math.max(2, Math.ceil(Math.max(...xs)) - bx);
      const bh = Math.max(2, Math.ceil(Math.max(...ys)) - by);
      const c = document.createElement("canvas");
      c.width = bw;
      c.height = bh;
      const cx = c.getContext("2d");
      cx.beginPath();
      pts.forEach(([qx, qy], j) => (j ? cx.lineTo(qx - bx, qy - by) : cx.moveTo(qx - bx, qy - by)));
      cx.closePath();
      cx.clip();
      cx.drawImage(sp.c, -bx, -by);
      // The piece's centre and its share of the mass.
      const ox = ((bx + bw / 2 - W / 2) / k) * scale;
      const oy = ((by + bh / 2 - W / 2) / k) * scale;
      const mass = Math.max(0.15, (bw * bh) / (W * W));
      const v = (energy * (0.6 + rnd() * 0.6)) / Math.sqrt(mass * 4);
      debris.push({
        c,
        w: (bw / k) * scale,
        h: (bh / k) * scale,
        x: x + ox,
        y: y + oy,
        vx: Math.cos(am) * v,
        vy: Math.sin(am) * v - energy * 0.2,
        a: 0,
        va: ((rnd() - 0.5) * 6) / (mass * 3 + 0.5),
        life: 1.6 + mass * 1.6,
        max: 1.6 + mass * 1.6,
        hot: 1,
        mass,
      });
    }
  }

  function ring(x, y, r0, r1, dur, colour, width = 3) {
    if (rings.length >= FX_BUDGET.rings) rings.shift();
    rings.push({ x, y, r0, r1, t: 0, dur, c: COLOURS[colour] ? COLOURS[colour].join(",") : colour, w: width });
  }

  function pop(x, y, text, colour = "white") {
    if (pops.length >= FX_BUDGET.pops) pops.shift();
    pops.push({ x, y, text, t: 0, c: COLOURS[colour] ? COLOURS[colour].join(",") : colour });
  }

  function update(dt) {
    for (let i = n - 1; i >= 0; i--) {
      life[i] -= dt;
      if (life[i] <= 0) {
        const j = --n;
        px[i] = px[j];
        py[i] = py[j];
        vx[i] = vx[j];
        vy[i] = vy[j];
        life[i] = life[j];
        max[i] = max[j];
        size[i] = size[j];
        drag[i] = drag[j];
        grav[i] = grav[j];
        col[i] = col[j];
        kind[i] = kind[j];
        continue;
      }
      const d = Math.max(0, 1 - drag[i] * dt);
      vx[i] *= d;
      vy[i] = vy[i] * d + grav[i] * dt;
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const p = debris[i];
      p.life -= dt;
      if (p.life <= 0) {
        debris.splice(i, 1);
        continue;
      }
      // Weight: the scroll of the sea pulls every piece down; heavy ones keep their course longer.
      const d = Math.max(0, 1 - (0.9 / (p.mass * 3 + 0.4)) * dt);
      p.vx *= d;
      p.vy = p.vy * d + 70 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a += p.va * dt;
      p.hot = Math.max(0, p.hot - dt * 0.9);
      if (!calm && p.hot > 0.3 && rnd() < 0.5)
        add(p.x, p.y, (rnd() - 0.5) * 20, (rnd() - 0.5) * 20, 0.4, 1.6, COL.amber, 0, 2, 30);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].t += dt;
      if (rings[i].t >= rings[i].dur) rings.splice(i, 1);
    }
    for (let i = pops.length - 1; i >= 0; i--) {
      pops[i].t += dt;
      if (pops[i].t >= 0.9) pops.splice(i, 1);
    }
    // The camera: shake fades, the zoom springs back with a little overshoot, the glow fades.
    cam.shake *= Math.exp(-dt * 7);
    if (cam.shake < 0.05) cam.shake = 0;
    cam.zv += (-90 * cam.zoom - 11 * cam.zv) * dt;
    cam.zoom += cam.zv * dt;
    if (Math.abs(cam.zoom) < 0.0005 && Math.abs(cam.zv) < 0.005) {
      cam.zoom = 0;
      cam.zv = 0;
    }
    cam.glow = Math.max(0, cam.glow - dt * 0.6);
  }

  /** Draws in field units (the context already maps them). */
  function draw(ctx) {
    ctx.globalCompositeOperation = "source-over";
    for (const p of debris) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life / (p.max * 0.4));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.drawImage(p.c, -p.w / 2, -p.h / 2, p.w, p.h);
      if (p.hot > 0.05) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = p.hot * 0.6;
        ctx.drawImage(p.c, -p.w / 2, -p.h / 2, p.w, p.h);
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.restore();
    }
    // Smoke under the light: soft dark puffs that swell as they fade.
    const puff = sprites.get("smoke").c;
    for (let i = 0; i < n; i++) {
      if (kind[i] !== 2) continue;
      const f = life[i] / max[i];
      const s = size[i] * (1.8 - f * 0.6);
      ctx.globalAlpha = f * 0.5;
      ctx.drawImage(puff, px[i] - s, py[i] - s, s * 2, s * 2);
    }
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      if (kind[i] !== 0) continue;
      const f = life[i] / max[i];
      const s = size[i] * (0.4 + f * 0.8) * 2;
      ctx.globalAlpha = Math.min(1, f * 1.4);
      ctx.drawImage(sprites.get(`dot_${NAMES[col[i]]}`).c, px[i] - s, py[i] - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = "round";
    for (let c = 0; c < NAMES.length; c++) {
      let any = false;
      for (let i = 0; i < n; i++) {
        if (kind[i] !== 1 || col[i] !== c) continue;
        if (!any) {
          ctx.beginPath();
          any = true;
        }
        ctx.moveTo(px[i], py[i]);
        ctx.lineTo(px[i] - vx[i] * 0.035, py[i] - vy[i] * 0.035);
      }
      if (any) {
        ctx.strokeStyle = `rgba(${COLOURS[NAMES[c]].join(",")},0.9)`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    for (const r of rings) {
      const u = r.t / r.dur;
      const e = 1 - (1 - u) * (1 - u) * (1 - u);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      ctx.strokeStyle = `rgba(${r.c},${(1 - u) * 0.8})`;
      ctx.lineWidth = r.w * (1 - u * 0.6) * 2.2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${(1 - u) * 0.7})`;
      ctx.lineWidth = r.w * 0.6;
      ctx.stroke();
    }
    if (cam.glow > 0) {
      const g = ctx.createRadialGradient(cam.gx, cam.gy, 0, cam.gx, cam.gy, cam.gr);
      g.addColorStop(0, `rgba(${cam.gc},${Math.min(0.35, cam.glow)})`);
      g.addColorStop(1, `rgba(${cam.gc},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cam.gx, cam.gy, cam.gr, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function drawPops(ctx, font) {
    for (const p of pops) {
      const u = p.t / 0.9;
      ctx.globalAlpha = u < 0.7 ? 1 : (1 - u) / 0.3;
      ctx.font = `800 ${Math.round(13 + (1 - u) * 3)}px ${font}`;
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      const y = p.y - 26 * (1 - (1 - u) * (1 - u));
      ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = `rgb(${p.c})`;
      ctx.fillText(p.text, p.x, y);
    }
    ctx.globalAlpha = 1;
  }

  return {
    burst,
    smoke,
    shatter,
    ring,
    pop,
    update,
    draw,
    drawPops,
    add,
    cam,
    rnd,
    /** Pushes every particle away from (x, y): the shockwave's breath. */
    push(x, y, power) {
      for (let i = 0; i < n; i++) {
        const dx = px[i] - x;
        const dy = py[i] - y;
        const d = Math.hypot(dx, dy) + 20;
        vx[i] += (dx / d) * power * (120 / d);
        vy[i] += (dy / d) * power * (120 / d);
      }
      for (const p of debris) {
        const dx = p.x - x;
        const dy = p.y - y;
        const d = Math.hypot(dx, dy) + 20;
        p.vx += ((dx / d) * power * 0.4) / (p.mass + 0.3);
        p.vy += ((dy / d) * power * 0.4) / (p.mass + 0.3);
      }
    },
    setCalm(on) {
      calm = Boolean(on);
      cap = calm ? FX_BUDGET.calm : FX_BUDGET.full;
      if (n > cap) n = cap;
    },
    busy() {
      return (
        n > 0 ||
        debris.length > 0 ||
        rings.length > 0 ||
        pops.length > 0 ||
        cam.shake > 0 ||
        cam.zoom !== 0 ||
        cam.glow > 0
      );
    },
    clear() {
      n = 0;
      debris.length = 0;
      rings.length = 0;
      pops.length = 0;
      cam.shake = 0;
      cam.zoom = 0;
      cam.zv = 0;
      cam.glow = 0;
    },
    counts() {
      return {
        particles: n,
        cap,
        peak,
        arrays: px.length,
        debris: debris.length,
        rings: rings.length,
        pops: pops.length,
      };
    },
  };
}
