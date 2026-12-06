// Draws the table each frame, and the effects the match's events start, after the match has decided them: chips of
// ice and a flash where the puck meets a wall, a ring where a mallet strikes, the goal (a flash in the goal mouth, a
// spray of ice from it, a shock ring across the table, the goal's lamp and the puck sinking into the box), the puck
// dropping onto the table for a serve, and a trail behind the puck whose light follows its speed.
//
// The playing surface is never scaled or turned by any of it: the table's place on the screen comes only from fit(),
// so a touch always lands where the mallet is drawn. The page may jolt the whole picture a few pixels after a goal,
// while the play is stopped. With calm effects there are no chips, rings or spray.
//
// `rotate` draws the table turned a quarter (the start screen's picture); play is always drawn upright.

import { W, H, PUCK_R, VMAX, tableByKey } from "../game/table.mjs";
import { DROP_TIME } from "../ui/motion.mjs";
import { paintTable, paintMallet, paintPuck, paintSoft, makeCanvas, RAIL, LOOKS } from "./art.mjs";

const TRAIL = 16;
const MAX_PARTS = 420;

export function createRenderer(canvas, { rotate = false } = {}) {
  const ctx = canvas.getContext("2d");
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  let s = 1;
  let ox = 0;
  let oy = 0;
  let table = tableByKey("classic");
  let dark = false;
  let calm = false;
  let stat = null; // the room and the table, painted once per size and look
  let sprites = null;
  let dirty = true;
  const goals = {
    near: table.goal,
    far: table.goal,
    fromNear: table.goal,
    fromFar: table.goal,
    toNear: table.goal,
    toFar: table.goal,
    t: 1,
  };
  let parts = [];
  let rings = [];
  let flashes = [];
  let lamp = { near: 0, far: 0 };
  let sink = null;
  let drop = DROP_TIME;
  const trails = [];
  const pressed = new Map();
  // Which way shadows fall, in table units, so they fall down and right on the screen either way up.
  const light = () => (rotate ? { x: 5, y: -3 } : { x: 3, y: 5 });

  function setLook(opts) {
    if (opts.table !== undefined) {
      const t = tableByKey(opts.table);
      if (t !== table) {
        table = t;
        setGoals(t.goal, t.goal, false);
      }
    }
    if (opts.dark !== undefined) dark = Boolean(opts.dark);
    if (opts.calm !== undefined) calm = Boolean(opts.calm);
    dirty = true;
  }

  function resize(w, h, ratio) {
    const nw = Math.max(1, Math.round(w));
    const nh = Math.max(1, Math.round(h));
    const nd = Math.min(2, Math.max(1, ratio || 1));
    if (nw === cssW && nh === cssH && nd === dpr) return false;
    cssW = nw;
    cssH = nh;
    dpr = nd;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    dirty = true;
    return true;
  }

  /** Places the table with its rails inside `rect` (CSS pixels of the canvas), as large as fits. */
  function fit(rect) {
    const tw = rotate ? H + 2 * RAIL : W + 2 * RAIL;
    const th = rotate ? W + 2 * RAIL : H + 2 * RAIL;
    const ns = Math.max(0.05, Math.min(rect.w / tw, rect.h / th));
    const nox = rect.x + (rect.w - tw * ns) / 2 + RAIL * ns;
    const noy = rect.y + (rect.h - th * ns) / 2 + RAIL * ns;
    if (ns !== s || nox !== ox || noy !== oy) dirty = true;
    s = ns;
    ox = nox;
    oy = noy;
  }

  /** The table transform, in device pixels, moved by (dx, dy) CSS pixels. */
  function tableTransform(dx = 0, dy = 0) {
    const k = s * dpr;
    if (rotate) ctx.setTransform(0, k, -k, 0, (ox + H * s + dx) * dpr, (oy + dy) * dpr);
    else ctx.setTransform(k, 0, 0, k, (ox + dx) * dpr, (oy + dy) * dpr);
  }

  /** A point of the canvas (CSS pixels) in table units. */
  function toTable(x, y) {
    if (rotate) return { x: (y - oy) / s, y: H - (x - ox) / s };
    return { x: (x - ox) / s, y: (y - oy) / s };
  }

  /** The playing surface's box on the canvas (CSS pixels), upright tables only. */
  function tableBox() {
    return { left: ox, top: oy, right: ox + W * s, bottom: oy + H * s, scale: s };
  }

  function rebuild() {
    dirty = false;
    if (!ctx) return;
    stat = makeCanvas(canvas.width, canvas.height);
    const g = stat.getContext("2d");
    if (!g) return;
    const k = s * dpr;
    if (rotate) g.setTransform(0, k, -k, 0, (ox + H * s) * dpr, oy * dpr);
    else g.setTransform(k, 0, 0, k, ox * dpr, oy * dpr);
    const pad = 12 / s;
    const view = rotate
      ? { x0: -oy / s - pad, x1: (cssH - oy) / s + pad, y0: H - (cssW - ox) / s - pad, y1: H + ox / s + pad }
      : { x0: -ox / s - pad, x1: (cssW - ox) / s + pad, y0: -oy / s - pad, y1: (cssH - oy) / s + pad };
    paintTable(g, { table, dark, px: k, view });
    const big = 39;
    sprites = {
      mallet: { 1: paintMallet(1, 30, k), [-1]: paintMallet(-1, 30, k), big: paintMallet(1, big, k) },
      puck: [paintPuck(0, k), paintPuck(1, k)],
      shadow: paintSoft(dark ? "0, 0, 0" : "25, 40, 55", dark ? 0.6 : 0.36, k, 30),
      glow: paintSoft(dark ? "200, 230, 255" : "90, 160, 230", dark ? 0.75 : 0.5, k, 40),
      lamp: paintSoft("255, 196, 120", 0.95, k, 60),
    };
  }

  // ---- effects

  function setGoals(near, far, animate) {
    goals.fromNear = goals.near;
    goals.fromFar = goals.far;
    goals.toNear = near;
    goals.toFar = far;
    goals.t = animate && !calm ? 0 : 1;
    if (goals.t >= 1) {
      goals.near = near;
      goals.far = far;
    }
  }

  function chips(x, y, nx, ny, n, speed, spread = 1.2, kind = "chip") {
    if (calm) return;
    for (let i = 0; i < n && parts.length < MAX_PARTS; i++) {
      const a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2 * spread;
      const v = speed * (0.25 + Math.random() * 0.75);
      parts.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0,
        max: 0.35 + Math.random() * 0.55,
        size: kind === "spark" ? 0.6 + Math.random() * 0.8 : 1.2 + Math.random() * 2.6,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 18,
        kind,
      });
    }
  }

  function ring(x, y, r0, r1, time, width, colour) {
    if (calm) return;
    rings.push({ x, y, r0, r1, time, t: 0, width, colour });
  }

  /** Small effects of play, from the match's events. */
  function event(e) {
    const k = Math.min(1, (e.speed || 0) / VMAX);
    if (calm) {
      if (e.type === "hit") pressed.set(e.side, 0.09);
      return;
    }
    if (e.type === "wall" || e.type === "post" || e.type === "bumper") {
      if (k < 0.12) return;
      const nx = e.x < PUCK_R + 1 ? 1 : e.x > W - PUCK_R - 1 ? -1 : 0;
      const ny = e.y < PUCK_R + 1 ? 1 : e.y > H - PUCK_R - 1 ? -1 : 0;
      const metal = (LOOKS[table.key] || LOOKS.classic).rail !== "walnut" || e.type !== "wall";
      chips(e.x - nx * PUCK_R, e.y - ny * PUCK_R, nx || -ny, ny || nx, Math.round(3 + 9 * k), 260 + 500 * k, 1.1);
      if (metal && k > 0.45)
        chips(e.x - nx * PUCK_R, e.y - ny * PUCK_R, nx, ny, Math.round(4 * k), 500 + 600 * k, 1.3, "spark");
      flashes.push({ x: e.x - nx * PUCK_R, y: e.y - ny * PUCK_R, r: 18 + 26 * k, a: 0.35 + 0.4 * k, t: 0, time: 0.18 });
      if (e.type === "bumper") ring(e.x, e.y, 19, 34, 0.3, 2.5, "255, 214, 140");
    } else if (e.type === "hit") {
      ring(e.x, e.y, 6, 18 + 26 * k, 0.24 + 0.1 * k, 1.5 + 3 * k, dark ? "230, 240, 255" : "80, 130, 180");
      if (k > 0.35) chips(e.x, e.y, 0, e.side > 0 ? -1 : 1, Math.round(10 * k), 300 + 500 * k, 1.4);
      pressed.set(e.side, 0.09);
    } else if (e.type === "pucks") {
      flashes.push({ x: e.x, y: e.y, r: 16 + 20 * k, a: 0.5 * k + 0.2, t: 0, time: 0.15 });
      chips(e.x, e.y, 1, 0, Math.round(6 * k), 300, Math.PI, "spark");
    }
  }

  /**
   * The goal: `into` "far" (the top goal) or "near"; `x` where the puck crossed the line; `puck` its last state
   * ({ x, y, vx, vy, a, index }) so it can sink into the box.
   */
  function goal(into, x, speed, puck) {
    const k = Math.min(1, (speed || 0) / VMAX);
    const ly = into === "far" ? 0 : H;
    const dir = into === "far" ? 1 : -1;
    lamp[into] = 1;
    if (puck) sink = { ...puck, t: 0, into };
    if (calm) return;
    flashes.push({ x, y: ly, r: (dark ? 150 : 105) + 80 * k, a: dark ? 0.95 : 0.6, t: 0, time: 0.55, warm: true });
    ring(x, ly, 10, 260, 0.7, 7, dark ? "255, 255, 255" : "70, 120, 170");
    chips(x, ly + dir * 4, 0, dir, 110 + Math.round(70 * k), 500 + 900 * k, 1.25);
    chips(x, ly + dir * 4, 0, dir, 26, 700 + 900 * k, 1.0, "spark");
  }

  /** The puck (or pucks) drop onto the table for a serve. */
  function serve() {
    drop = calm ? DROP_TIME : 0;
    sink = null;
    for (const t of trails) if (t) t.length = 0;
  }

  function reset() {
    parts = [];
    rings = [];
    flashes = [];
    sink = null;
    drop = DROP_TIME;
    lamp = { near: 0, far: 0 };
    for (const t of trails) if (t) t.length = 0;
    pressed.clear();
    goals.t = 1;
    goals.near = goals.toNear;
    goals.far = goals.toFar;
  }

  /** Ends every effect at once (a tap, or calm effects). */
  function skip() {
    lamp = { near: 0, far: 0 };
    pressed.clear();
    parts = [];
    rings = [];
    flashes = [];
    sink = null;
    drop = DROP_TIME;
    goals.t = 1;
    goals.near = goals.toNear;
    goals.far = goals.toFar;
  }

  function busy() {
    return (
      parts.length > 0 ||
      rings.length > 0 ||
      flashes.length > 0 ||
      sink !== null ||
      drop < DROP_TIME ||
      goals.t < 1 ||
      lamp.near > 0 ||
      lamp.far > 0 ||
      pressed.size > 0
    );
  }

  function update(dt) {
    for (const p of parts) {
      p.life += dt;
      const drag = Math.exp(-(p.kind === "spark" ? 3.2 : 4.5) * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    parts = parts.filter((p) => p.life < p.max);
    for (const r of rings) r.t += dt;
    rings = rings.filter((r) => r.t < r.time);
    for (const f of flashes) f.t += dt;
    flashes = flashes.filter((f) => f.t < f.time);
    for (const k of ["near", "far"]) lamp[k] = Math.max(0, lamp[k] - dt / 2.6);
    if (sink) {
      sink.t += dt;
      if (sink.t > 0.4) sink = null;
    }
    if (drop < DROP_TIME) drop = Math.min(DROP_TIME, drop + dt);
    if (goals.t < 1) {
      goals.t = Math.min(1, goals.t + dt / 0.6);
      const e = 1 - (1 - goals.t) ** 3;
      goals.near = goals.fromNear + (goals.toNear - goals.fromNear) * e;
      goals.far = goals.fromFar + (goals.toFar - goals.fromFar) * e;
    }
    for (const [k, v] of pressed) {
      if (v - dt <= 0) pressed.delete(k);
      else pressed.set(k, v - dt);
    }
  }

  // ---- drawing

  function drawPocket(into) {
    const half = into === "far" ? goals.far : goals.near;
    const y0 = into === "far" ? -RAIL - 1 : H;
    const g = ctx.createLinearGradient(0, into === "far" ? 0 : H, 0, into === "far" ? -RAIL : H + RAIL);
    g.addColorStop(0, dark ? "#05080b" : "#1b2229");
    g.addColorStop(1, dark ? "#000000" : "#06090c");
    ctx.fillStyle = g;
    ctx.fillRect(W / 2 - half, y0, half * 2, RAIL + 1);
    if (lamp[into] > 0 && sprites) {
      ctx.globalAlpha = lamp[into];
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(sprites.lamp, W / 2 - half * 1.3, (into === "far" ? -RAIL : H) - 30, half * 2.6, RAIL + 60);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    // The goal's lip and its two posts.
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.fillRect(W / 2 - half, into === "far" ? -1.2 : H, half * 2, 1.2);
    for (const x of [W / 2 - half, W / 2 + half]) {
      const pg = ctx.createRadialGradient(x - 1, (into === "far" ? 0 : H) - 1, 0.3, x, into === "far" ? 0 : H, 4);
      pg.addColorStop(0, "#ffffff");
      pg.addColorStop(1, "#7c8893");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(x, into === "far" ? 0 : H, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function sprite(img, x, y, size, rot = 0, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (scale !== 1) ctx.scale(scale, scale);
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  /**
   * One frame. `view` holds { pucks: [{ x, y, a, vx, vy, live }], mallets: [{ x, y, r, side, vx, vy }] } in table
   * units; `opts` { shake: { x, y } CSS pixels, replay: true while a replay shows }.
   */
  function draw(view, dt, opts = {}) {
    if (!ctx) return;
    if (dirty || !stat) rebuild();
    update(dt);
    const sh = opts.shake || { x: 0, y: 0 };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (sh.x || sh.y) {
      ctx.fillStyle = dark ? "#070b0f" : "#b8c4ce";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (stat) ctx.drawImage(stat, sh.x * dpr, sh.y * dpr);
    tableTransform(sh.x, sh.y);
    drawPocket("far");
    drawPocket("near");
    if (!sprites) return;
    const L = light();
    // Shadows first, then the trails, the pucks and the mallets.
    for (const m of view.mallets) {
      ctx.globalAlpha = 0.85;
      sprite(sprites.shadow, m.x + L.x * 1.3, m.y + L.y * 1.3, m.r * 2.9);
    }
    const dropK = drop < DROP_TIME ? 1 - (1 - drop / DROP_TIME) ** 2 : 1;
    view.pucks.forEach((p) => {
      if (!p.live) return;
      const lift = 1 - dropK;
      ctx.globalAlpha = 0.8 * dropK + 0.15;
      sprite(sprites.shadow, p.x + L.x * (1 + lift * 5), p.y + L.y * (1 + lift * 5), PUCK_R * (3 + lift * 2));
    });
    ctx.globalAlpha = 1;
    view.pucks.forEach((p, i) => {
      const tr = trails[i] || (trails[i] = []);
      if (!p.live) {
        tr.length = 0;
        return;
      }
      const speed = Math.hypot(p.vx, p.vy);
      tr.push({ x: p.x, y: p.y, k: Math.min(1, speed / VMAX) });
      if (tr.length > (calm ? 6 : TRAIL)) tr.shift();
      drawTrail(tr, i);
      const k = Math.min(1, speed / VMAX);
      if (k > 0.05) {
        ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
        ctx.globalAlpha = Math.min(1, k * 1.1);
        sprite(sprites.glow, p.x, p.y, PUCK_R * (3.2 + 2.6 * k));
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
      const lift = 1 - dropK;
      ctx.globalAlpha = Math.min(1, dropK * 1.4);
      sprite(sprites.puck[i] || sprites.puck[0], p.x, p.y, (PUCK_R * 2 + 4) * (1 + lift * 0.5), p.a);
      ctx.globalAlpha = 1;
    });
    if (sink) {
      // The scoring puck slides on into the goal box, darkening as it goes.
      const u = Math.min(1, sink.t / 0.4);
      const dir = sink.into === "far" ? -1 : 1;
      const dist = 26 * (1 - (1 - u) ** 2);
      ctx.save();
      ctx.beginPath();
      if (sink.into === "far") ctx.rect(0, -RAIL - 40, W, RAIL + 40 + 60);
      else ctx.rect(0, H - 60, W, RAIL + 100);
      ctx.clip();
      ctx.globalAlpha = 1 - u * 0.85;
      sprite(
        sprites.puck[sink.index || 0],
        sink.x + (sink.vx / (Math.abs(sink.vy) + 1)) * dist * 0.3,
        (sink.into === "far" ? 0 : H) + dir * dist,
        PUCK_R * 2 + 4,
        sink.a,
        1 - u * 0.25,
      );
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    for (const m of view.mallets) {
      const sp = Math.hypot(m.vx || 0, m.vy || 0);
      const img = m.r > 34 ? sprites.mallet.big : sprites.mallet[m.side];
      const size = (m.r * 2 + 4) * (img === sprites.mallet.big ? 1 : m.r / 30);
      if (sp > 900 && !calm) {
        // A heavy mallet in a fast swing leaves a faint smear behind it.
        for (const back of [0.022, 0.012]) {
          ctx.globalAlpha = 0.16;
          sprite(img, m.x - m.vx * back, m.y - m.vy * back, size);
        }
        ctx.globalAlpha = 1;
      }
      const press = pressed.has(m.side) ? 0.95 : 1;
      sprite(img, m.x, m.y, size, 0, press);
    }
    // Chips of ice and sparks.
    for (const p of parts) {
      const a = 1 - p.life / p.max;
      if (p.kind === "spark") {
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `rgba(255, ${190 + Math.round(50 * a)}, 120, ${a})`;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.018, p.y - p.vy * 0.018);
        ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = a * 0.95;
        ctx.fillStyle = dark ? "#d8ecff" : "#b9d6ee";
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.globalAlpha = a * 0.7;
        ctx.fillStyle = dark ? "#7fb2e0" : "#4f7fa8";
        ctx.fillRect(-p.size / 2, p.size * 0.1, p.size, p.size * 0.22);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    for (const r of rings) {
      const u = r.t / r.time;
      const e = 1 - (1 - u) ** 3;
      ctx.strokeStyle = `rgba(${r.colour}, ${(1 - u) * 0.8})`;
      ctx.lineWidth = r.width * (1 - u * 0.7);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * e, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Light adds up on dark ice; on light ice it would only turn white, so it is laid on as a warm tint there.
    ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
    for (const f of flashes) {
      const u = f.t / f.time;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      const a = f.a * (1 - u) * (1 - u);
      const c = f.warm ? (dark ? "255, 236, 200" : "255, 190, 120") : dark ? "235, 245, 255" : "150, 195, 235";
      g.addColorStop(0, `rgba(${c}, ${a})`);
      g.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    ctx.globalCompositeOperation = "source-over";
    if (opts.replay) {
      // A replay: the picture cools and two bars close in from the ends, like a film.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "rgba(20, 40, 70, 0.14)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const bar = Math.round(canvas.height * 0.07);
      ctx.fillStyle = "rgba(5, 8, 12, 0.82)";
      ctx.fillRect(0, 0, canvas.width, bar);
      ctx.fillRect(0, canvas.height - bar, canvas.width, bar);
    }
  }

  function drawTrail(tr, i) {
    if (tr.length < 2) return;
    ctx.lineCap = "round";
    ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
    const tint = i === 1 ? "255, 200, 120" : dark ? "190, 225, 255" : "120, 175, 230";
    for (let j = 1; j < tr.length; j++) {
      const a = tr[j - 1];
      const b = tr[j];
      const k = Math.min(a.k, b.k);
      if (k < 0.12) continue;
      const u = j / tr.length;
      ctx.strokeStyle = `rgba(${tint}, ${u * u * k * (dark ? 0.55 : 0.4)})`;
      ctx.lineWidth = PUCK_R * 1.7 * u * (0.5 + 0.5 * k);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function clearTrails() {
    for (const t of trails) if (t) t.length = 0;
  }

  return {
    setLook,
    resize,
    fit,
    toTable,
    tableBox,
    setGoals,
    event,
    goal,
    serve,
    reset,
    skip,
    busy,
    draw,
    clearTrails,
  };
}
