// The table's pictures, painted with canvas from shapes in this file: the room, the rails (brushed aluminium,
// walnut, copper or dark steel), the frosted playing surface with its markings under the ice and the light of two
// lamps, the brass posts, and the mallets and pucks. Under one fixed light a table seen from above looks exactly
// like these pre-lit pictures moved about, so they are painted once per size and look and only moved each frame.

import { W, H, MID, CORNER_R, PUCK_R } from "../game/table.mjs";
import { makeRng } from "../core/rng.mjs";

export const RAIL = 16;

/** Each table's look: its rail, the surface's colours in light and dark, and the markings under the ice. */
export const LOOKS = {
  classic: {
    rail: "aluminium",
    ice: { light: ["#f4f9fd", "#c9dcea"], dark: ["#243442", "#16222c"] },
    frost: 1,
    line: "#c9473d",
    line2: "#2d6cb0",
  },
  bumpers: {
    rail: "walnut",
    ice: { light: ["#f7f2e8", "#e6dac4"], dark: ["#30281f", "#1d1813"] },
    frost: 0.55,
    line: "#a45a26",
    line2: "#356a7d",
  },
  comeback: {
    rail: "copper",
    ice: { light: ["#eef3f8", "#c6d2df"], dark: ["#222b36", "#151b23"] },
    frost: 0.8,
    line: "#b4532c",
    line2: "#456ea3",
  },
  twin: {
    rail: "steel",
    ice: { light: ["#e9eff3", "#c2cdd6"], dark: ["#1a222a", "#0e141a"] },
    frost: 0.9,
    line: "#c34a3e",
    line2: "#2a72b6",
  },
};

const RAILS = {
  aluminium: { base: ["#f2f5f7", "#76838e", "#b4bec7"], streak: "#ffffff", dark: "#4a555f", sound: "metal" },
  walnut: { base: ["#8a5a37", "#4d2f1b", "#6e4429"], streak: "#2a170b", dark: "#25150a", sound: "wood" },
  copper: { base: ["#e7a77d", "#8e4b2b", "#c47a52"], streak: "#ffe2cf", dark: "#5a2a16", sound: "metal" },
  steel: { base: ["#7d8893", "#2f363d", "#59636c"], streak: "#c9d3dc", dark: "#15191d", sound: "metal" },
};

export function railSound(tableKey) {
  return RAILS[(LOOKS[tableKey] || LOOKS.classic).rail].sound;
}

/** The players' enamel: the near player's red and the far player's blue. */
export const ENAMEL = {
  1: { base: "#cf4436", light: "#f29178", dark: "#6e1a13", glow: "rgba(255, 140, 110, 0.55)" },
  [-1]: { base: "#2c6db4", light: "#86b9f0", dark: "#123461", glow: "rgba(120, 180, 255, 0.55)" },
};

/** A rounded rectangle path. */
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - r);
  ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, y + h);
  ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
  ctx.closePath();
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/**
 * Paints the room and the table into `ctx`, whose transform already maps table units to pixels; `px` is pixels per
 * unit, `view` the canvas size in units around the table ({ x0, y0, x1, y1 }).
 */
export function paintTable(ctx, { table, dark, px, view }) {
  const look = LOOKS[table.key] || LOOKS.classic;
  const rail = RAILS[look.rail];
  const rng = makeRng(0x5eed + table.key.length * 977);
  // The room: a soft floor with a pool of light under the table.
  const room = ctx.createRadialGradient(W / 2, MID, 60, W / 2, MID, Math.max(view.x1 - view.x0, view.y1 - view.y0));
  room.addColorStop(0, dark ? "#1d2833" : "#dde5eb");
  room.addColorStop(0.55, dark ? "#0f161d" : "#aebbc6");
  room.addColorStop(1, dark ? "#070b0f" : "#8794a0");
  ctx.fillStyle = room;
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);

  // The table's shadow on the floor.
  ctx.save();
  ctx.shadowColor = dark ? "rgba(0, 0, 0, 0.7)" : "rgba(30, 45, 60, 0.35)";
  ctx.shadowBlur = 28 * px;
  ctx.shadowOffsetY = 10 * px;
  ctx.fillStyle = rail.dark;
  roundRect(ctx, -RAIL, -RAIL, W + 2 * RAIL, H + 2 * RAIL, CORNER_R + RAIL);
  ctx.fill();
  ctx.restore();

  // The rail: a bevelled band brushed along its length (concentric strokes follow the corners).
  const g = ctx.createLinearGradient(-RAIL, -RAIL, W + RAIL, H + RAIL);
  g.addColorStop(0, rail.base[0]);
  g.addColorStop(0.5, rail.base[2]);
  g.addColorStop(1, rail.base[1]);
  ctx.fillStyle = g;
  roundRect(ctx, -RAIL, -RAIL, W + 2 * RAIL, H + 2 * RAIL, CORNER_R + RAIL);
  ctx.fill();
  ctx.save();
  roundRect(ctx, -RAIL, -RAIL, W + 2 * RAIL, H + 2 * RAIL, CORNER_R + RAIL);
  ctx.clip();
  const strokes = look.rail === "walnut" ? 70 : 110;
  for (let i = 0; i < strokes; i++) {
    const inset = rng() * RAIL;
    ctx.globalAlpha = (look.rail === "walnut" ? 0.18 : 0.2) * (0.3 + rng());
    ctx.strokeStyle = rng() < 0.5 ? rail.streak : rail.dark;
    ctx.lineWidth = (look.rail === "walnut" ? 0.6 + rng() * 1.4 : 0.25 + rng() * 0.5) * Math.max(1, 1.6 / px);
    roundRect(
      ctx,
      -RAIL + inset,
      -RAIL + inset,
      W + 2 * (RAIL - inset),
      H + 2 * (RAIL - inset),
      CORNER_R + RAIL - inset,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Bevel: light along the top and left outer edge, shade along the inner lip.
  const bevel = ctx.createLinearGradient(0, -RAIL, 0, H + RAIL);
  bevel.addColorStop(0, "rgba(255, 255, 255, 0.55)");
  bevel.addColorStop(0.5, "rgba(255, 255, 255, 0.1)");
  bevel.addColorStop(1, "rgba(0, 0, 0, 0.25)");
  ctx.strokeStyle = bevel;
  ctx.lineWidth = 2.2;
  roundRect(ctx, -RAIL + 1.1, -RAIL + 1.1, W + 2 * RAIL - 2.2, H + 2 * RAIL - 2.2, CORNER_R + RAIL - 1.1);
  ctx.stroke();
  ctx.restore();

  // The playing surface.
  ctx.save();
  roundRect(ctx, 0, 0, W, H, CORNER_R);
  ctx.clip();
  const ice = ctx.createLinearGradient(0, 0, 0, H);
  const [c0, c1] = look.ice[dark ? "dark" : "light"];
  ice.addColorStop(0, c1);
  ice.addColorStop(0.5, c0);
  ice.addColorStop(1, c1);
  ctx.fillStyle = ice;
  ctx.fillRect(0, 0, W, H);
  // Clouds in the frost.
  for (let i = 0; i < 34; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 30 + rng() * 90;
    const cg = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = (dark ? 0.05 : 0.22) * look.frost * (0.4 + rng() * 0.6);
    cg.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    cg.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = cg;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // Markings under the ice: the centre line and circle, the goal creases and the faceoff spots.
  ctx.globalAlpha = dark ? 0.5 : 0.42;
  ctx.strokeStyle = look.line;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, MID);
  ctx.lineTo(W, MID);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(W / 2, MID, 54, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = look.line;
  ctx.beginPath();
  ctx.arc(W / 2, MID, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = look.line2;
  ctx.lineWidth = 2.5;
  for (const [y, from, to] of [
    [0, 0, Math.PI],
    [H, Math.PI, 2 * Math.PI],
  ]) {
    ctx.beginPath();
    ctx.arc(W / 2, y, 86, from, to);
    ctx.stroke();
  }
  ctx.lineWidth = 1.6;
  for (const y of [MID - 130, MID + 130]) {
    ctx.beginPath();
    ctx.arc(W / 2, y, 22, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = look.line2;
  ctx.lineWidth = 3;
  for (const y of [MID - 200, MID + 200]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // The ice over the markings: a thin veil, then the scratches of play and a fine frost.
  ctx.fillStyle = dark ? "rgba(140, 170, 200, 0.06)" : "rgba(255, 255, 255, 0.28)";
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = "round";
  for (let i = 0; i < 220; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const len = 12 + rng() * 70;
    const a = rng() * Math.PI * 2;
    const bend = (rng() - 0.5) * 0.9;
    ctx.globalAlpha = (dark ? 0.08 : i % 2 ? 0.5 : 0.16) * look.frost * (0.25 + rng() * 0.75);
    ctx.strokeStyle = dark ? "#9fb6c9" : i % 2 ? "#ffffff" : "#5f87a8";
    ctx.lineWidth = 0.4 + rng() * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(a + bend) * len * 0.5,
      y + Math.sin(a + bend) * len * 0.5,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // The air holes, row by row.
  ctx.fillStyle = dark ? "rgba(0, 0, 0, 0.35)" : "rgba(60, 80, 100, 0.16)";
  for (let y = 12; y < H; y += 20) {
    for (let x = 12 + ((y / 20) % 2) * 10; x < W; x += 20) {
      ctx.beginPath();
      ctx.arc(x, y, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Two lamps above the table.
  for (const y of [H * 0.27, H * 0.73]) {
    const lg = ctx.createRadialGradient(W * 0.42, y, 10, W * 0.5, y, 260);
    lg.addColorStop(0, dark ? "rgba(170, 205, 235, 0.16)" : "rgba(255, 255, 255, 0.4)");
    lg.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = lg;
    ctx.fillRect(0, y - 260, W, 520);
  }
  // A long sheen across the ice from the lamps.
  const sheen = ctx.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0.3, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.45, dark ? "rgba(200, 225, 255, 0.05)" : "rgba(255, 255, 255, 0.22)");
  sheen.addColorStop(0.55, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);
  // The rail's shade on the ice, all round.
  ctx.lineWidth = 18;
  ctx.strokeStyle = dark ? "rgba(0, 0, 0, 0.35)" : "rgba(40, 70, 100, 0.13)";
  roundRect(ctx, -5, -5, W + 10, H + 10, CORNER_R + 5);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = dark ? "rgba(0, 0, 0, 0.4)" : "rgba(40, 70, 100, 0.22)";
  roundRect(ctx, 0, 0, W, H, CORNER_R);
  ctx.stroke();
  ctx.restore();

  // The inner lip of the rail catches the light.
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
  roundRect(ctx, -0.7, -0.7, W + 1.4, H + 1.4, CORNER_R + 0.7);
  ctx.stroke();

  for (const b of table.bumpers) paintBumper(ctx, b, dark);
}

/** A brass post: its shadow, the turned base and a polished top. */
function paintBumper(ctx, b, dark) {
  ctx.save();
  const sh = ctx.createRadialGradient(b.x + 4, b.y + 6, b.r * 0.6, b.x + 4, b.y + 6, b.r * 1.6);
  sh.addColorStop(0, dark ? "rgba(0, 0, 0, 0.55)" : "rgba(30, 40, 50, 0.35)");
  sh.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = sh;
  ctx.fillRect(b.x - b.r * 2, b.y - b.r * 2, b.r * 4, b.r * 4);
  const base = ctx.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.1, b.x, b.y, b.r);
  base.addColorStop(0, "#fff1c2");
  base.addColorStop(0.35, "#e0b35a");
  base.addColorStop(0.8, "#a26f22");
  base.addColorStop(1, "#5d3b0e");
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 240, 200, 0.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
  ctx.beginPath();
  ctx.ellipse(b.x - b.r * 0.32, b.y - b.r * 0.38, b.r * 0.22, b.r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A mallet seen from above, `r` units, painted at `px` pixels a unit: an enamel dome, a metal ring and a knob. */
export function paintMallet(side, r, px) {
  const e = ENAMEL[side];
  const size = Math.ceil((r * 2 + 4) * px);
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  if (!g) return c;
  g.scale(px, px);
  g.translate(r + 2, r + 2);
  const dome = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r);
  dome.addColorStop(0, e.light);
  dome.addColorStop(0.45, e.base);
  dome.addColorStop(1, e.dark);
  g.fillStyle = dome;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  // The metal ring at its rim.
  const ring = g.createLinearGradient(-r, -r, r, r);
  ring.addColorStop(0, "rgba(255, 255, 255, 0.85)");
  ring.addColorStop(0.5, "rgba(180, 190, 200, 0.5)");
  ring.addColorStop(1, "rgba(30, 35, 40, 0.6)");
  g.strokeStyle = ring;
  g.lineWidth = r * 0.09;
  g.beginPath();
  g.arc(0, 0, r * 0.955, 0, Math.PI * 2);
  g.stroke();
  // A shallow dish around the knob.
  const dish = g.createRadialGradient(r * 0.1, r * 0.12, r * 0.3, 0, 0, r * 0.66);
  dish.addColorStop(0, "rgba(0, 0, 0, 0)");
  dish.addColorStop(0.8, "rgba(0, 0, 0, 0.18)");
  dish.addColorStop(1, "rgba(255, 255, 255, 0.25)");
  g.fillStyle = dish;
  g.beginPath();
  g.arc(0, 0, r * 0.66, 0, Math.PI * 2);
  g.fill();
  // The knob: its shadow, its body and a bright spot of the lamp.
  g.fillStyle = "rgba(0, 0, 0, 0.28)";
  g.beginPath();
  g.arc(r * 0.08, r * 0.11, r * 0.42, 0, Math.PI * 2);
  g.fill();
  const knob = g.createRadialGradient(-r * 0.16, -r * 0.18, r * 0.02, 0, 0, r * 0.42);
  knob.addColorStop(0, "#ffffff");
  knob.addColorStop(0.25, e.light);
  knob.addColorStop(0.75, e.base);
  knob.addColorStop(1, e.dark);
  g.fillStyle = knob;
  g.beginPath();
  g.arc(0, 0, r * 0.4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(255, 255, 255, 0.9)";
  g.beginPath();
  g.ellipse(-r * 0.14, -r * 0.17, r * 0.11, r * 0.07, -0.7, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(255, 255, 255, 0.35)";
  g.beginPath();
  g.ellipse(-r * 0.45, -r * 0.5, r * 0.22, r * 0.1, -0.75, 0, Math.PI * 2);
  g.fill();
  return c;
}

/** A puck from above: a dark graphite disc with a bevel and two printed marks, so its spin shows. */
export function paintPuck(index, px) {
  const r = PUCK_R;
  const size = Math.ceil((r * 2 + 4) * px);
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  if (!g) return c;
  g.scale(px, px);
  g.translate(r + 2, r + 2);
  const amber = index === 1;
  const body = g.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  body.addColorStop(0, amber ? "#f7c46a" : "#5b636c");
  body.addColorStop(0.55, amber ? "#c7861f" : "#2b3137");
  body.addColorStop(1, amber ? "#6d430b" : "#0e1114");
  g.fillStyle = body;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(255, 255, 255, 0.35)";
  g.lineWidth = 1.1;
  g.beginPath();
  g.arc(0, 0, r - 1.2, Math.PI * 1.05, Math.PI * 1.75);
  g.stroke();
  g.strokeStyle = amber ? "rgba(255, 240, 210, 0.7)" : "rgba(215, 225, 235, 0.65)";
  g.lineWidth = 1.5;
  for (const a of [0, Math.PI]) {
    g.beginPath();
    g.arc(0, 0, r * 0.55, a - 0.5, a + 0.5);
    g.stroke();
  }
  g.fillStyle = amber ? "rgba(255, 245, 220, 0.8)" : "rgba(230, 236, 242, 0.75)";
  g.beginPath();
  g.arc(0, 0, r * 0.16, 0, Math.PI * 2);
  g.fill();
  return c;
}

/** A soft round shadow or glow sprite: a radial fade of `colour` (an "r, g, b" text) at alpha `a`. */
export function paintSoft(colour, a, px, r = 24) {
  const size = Math.ceil(r * 2 * px);
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  if (!g) return c;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${colour}, ${a})`);
  grad.addColorStop(0.45, `rgba(${colour}, ${a * 0.55})`);
  grad.addColorStop(1, `rgba(${colour}, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}
