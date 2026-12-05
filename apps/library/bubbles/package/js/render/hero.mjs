// The start screen's picture and the level picker's window onto a world.
//
// The start screen shows the world the player is up to, alive: a little field of glass bubbles hangs from the top,
// breathing, and a launcher in the lower right plays by itself. Its dotted aim line swings to a bubble at the field's
// edge (straight, or off the right wall), the shot flies along it, the group of that colour bursts into droplets and
// the bubbles around it wobble; then the group grows back and the launcher loads the next colour. The bubbles are
// sized to fit above the game's name (`text`, the element over the picture) and the launcher shows only where the
// name leaves room for it. The level picker's window shows the chosen world with a few glass bubbles drifting in it.
// With calm effects both are drawn once and hold still.

import { createSprites, tone } from "./sprites.mjs";
import { createBackdrop } from "./backdrop.mjs";
import { backOut } from "./renderer.mjs";

const TAU = Math.PI * 2;

// The cluster: rows of colours (−1 for a gap), a narrow row under each wide one.
const CLUSTER = [
  [3, 3, 0, 1, 1, 4, 2, 2, 5],
  [3, 0, 0, 1, 4, 4, 2, 5],
  [-1, 2, 0, 3, 3, 4, 1, 5, -1],
  [-1, 2, 5, 3, 1, 1, 4, -1],
];

/** One play of the attract shot, in seconds: aim, fly, pop, wait, grow back. */
export const CYCLE = 3.2;
const AIM = 0.9;
const FLY = 0.38;
const REGROW = 2.4;

/** The bubbles of the cluster that touch (r, c): offset rows, a narrow row shifted right by half a bubble. */
function neighbours(r, c) {
  const d = r % 2 ? 0 : -1;
  return [
    [r, c - 1],
    [r, c + 1],
    [r - 1, c + d],
    [r - 1, c + d + 1],
    [r + 1, c + d],
    [r + 1, c + d + 1],
  ];
}

const at = (r, c) => (CLUSTER[r] && CLUSTER[r][c] !== undefined ? CLUSTER[r][c] : -1);

/** The group of one colour that (r, c) belongs to, each with its distance from (r, c) in steps. */
export function groupOf(r, c) {
  const k = at(r, c);
  const seen = new Map([[`${r},${c}`, 0]]);
  const out = [[r, c, 0]];
  for (let i = 0; i < out.length; i++) {
    const [qr, qc, d] = out[i];
    for (const [nr, nc] of neighbours(qr, qc)) {
      if (at(nr, nc) !== k || seen.has(`${nr},${nc}`)) continue;
      seen.set(`${nr},${nc}`, d + 1);
      out.push([nr, nc, d + 1]);
    }
  }
  return out;
}

// The targets the launcher takes in turn: bubbles on the cluster's lower edge whose group is three or more, and
// whether the shot banks off the right wall (which keeps its path clear of the name).
export const TARGETS = [
  [3, 4, false],
  [3, 3, true],
  [2, 7, false],
  [3, 5, true],
];

export function createHero(canvas, text) {
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const backdrop = createBackdrop();
  let w = 0;
  let h = 0;
  let dpr = 1;
  let dark = false;
  let calm = false;
  let scene = "dawn";
  let room = 0; // the height above the name
  let textRight = 0; // where the name's block ends on the right

  function layout() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const nw = Math.max(1, Math.round(rect.width * dpr));
    const nh = Math.max(1, Math.round(rect.height * dpr));
    if (nw !== canvas.width || nh !== canvas.height) {
      canvas.width = nw;
      canvas.height = nh;
      sprites.clear();
      backdrop.clear();
    }
    w = rect.width;
    h = rect.height;
    const title = text && text.querySelector("h1");
    room = title ? title.getBoundingClientRect().top - rect.top - 6 : h * 0.55;
    let right = 0;
    if (text) {
      for (const el of text.children) right = Math.max(right, el.getBoundingClientRect().right - rect.left);
    }
    textRight = right;
  }

  function setDark(v) {
    dark = Boolean(v);
  }

  function setCalm(v) {
    calm = Boolean(v);
  }

  function setScene(key) {
    scene = key;
  }

  /** Whether the attract shot is at rest at time `t` (between plays, or calm): the picture may stop there. */
  function resting(t) {
    if (calm) return true;
    const p = t % CYCLE;
    return p > REGROW + 0.4 || p < 0.02;
  }

  const draw1 = (k, x, y, rad, scale = 1) => {
    const halo = sprites.halo(k, rad * dpr, dark);
    const hs = (halo.width / dpr) * scale;
    ctx.drawImage(halo, x - hs / 2, y - hs / 2, hs, hs);
    const s = sprites.get(k, rad * dpr, true);
    const side = (s.width / dpr) * scale;
    ctx.drawImage(s, x - side / 2, y - side / 2, side, side);
    const g = sprites.glint(rad * dpr);
    const gs = (g.width / dpr) * scale;
    ctx.drawImage(g, x - rad * 0.3 * scale - gs / 2, y - rad * 0.42 * scale - gs / 2, gs, gs);
  };

  /** Draws the picture: `t` is the attract shot's time, `amb` the backdrop's own time (both in seconds). */
  function draw(t, amb = t) {
    if (!w || !h) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    backdrop.draw(ctx, { scene, dark, w, h, px: dpr, t: calm ? 0 : amb, energy: 0, lean: 0, calm });
    // Four rows take 0.9 r above the top row's centre, three row heights and r below the last: about 7.1 r.
    const r = Math.max(7, Math.min(w / 20, (room - 4) / 7.2));
    const d = r * 2;
    const rowH = r * Math.sqrt(3);
    const left = w / 2 - (CLUSTER[0].length * d) / 2 + r;
    const top = r * 0.95;
    const cellX = (ri, ci) => left + ci * d + (ri % 2 ? r : 0);
    const cellY = (ri) => top + ri * rowH;

    // The lower right, where the launcher stands when the name leaves room for it.
    const lr = Math.max(9, Math.min(18, r * 1.05));
    const lx = w - lr * 2.6;
    const ly = h - lr * 2.2;
    const launcher = lx - lr * 1.8 >= textRight + 6;

    // This play of the attract shot.
    const n = Math.floor(t / CYCLE);
    const p = calm || !launcher ? CYCLE : t % CYCLE;
    const [tr, tc, bank] = TARGETS[n % TARGETS.length];
    const kind = at(tr, tc);
    const group = groupOf(tr, tc);
    const hit = AIM + FLY;
    const gone = new Map();
    if (p >= hit) for (const [gr, gc, gd] of group) gone.set(`${gr},${gc}`, gd);

    // Where the shot goes: straight at the target, or to the right wall first.
    const tx = cellX(tr, tc);
    const ty = cellY(tr) + rowH * 0.9;
    const wallX = w - r * 0.6;
    const path = bank
      ? [
          [lx, ly],
          [wallX, ly - ((wallX - lx) / (wallX - lx + (wallX - tx))) * (ly - ty)],
          [tx, ty],
        ]
      : [
          [lx, ly],
          [tx, ty],
        ];

    // The cluster, with the wobble of the hit spreading out from it.
    CLUSTER.forEach((row, ri) => {
      row.forEach((k, ci) => {
        if (k < 0) return;
        const x = cellX(ri, ci);
        let y = cellY(ri) + (calm ? 0 : Math.sin(amb * 1.3 + ci * 0.7 + ri) * r * 0.06);
        let scale = 1;
        const key = `${ri},${ci}`;
        if (gone.has(key)) {
          // Popped: gone until it grows back, nearest first.
          const back = (p - REGROW - gone.get(key) * 0.06) / 0.4;
          if (back <= 0) {
            const k2 = (p - hit - gone.get(key) * 0.05) / 0.25;
            if (k2 < 1) popAt(x, y, k, r, Math.max(0, k2));
            return;
          }
          scale = Math.max(0, Math.min(1.1, backOut(Math.min(1, back))));
        } else if (p > hit && p < hit + 0.7) {
          const dist = Math.hypot(x - tx, y - ty) / r;
          const s = p - hit - dist * 0.02;
          if (s > 0) y += Math.exp(-s * 7) * Math.sin(s * 22) * Math.max(0, 3 - dist * 0.3);
        }
        if (scale > 0.02) draw1(k, x, y, r, scale);
      });
    });

    if (!launcher) return;
    // The aim line: a sweep that settles on the target, dots marching along it.
    const aimK = Math.min(1, p / AIM);
    const ease = 1 - (1 - aimK) ** 3;
    const show = p < hit;
    if (show) {
      ctx.fillStyle = dark ? "rgba(255,255,255,0.8)" : "rgba(27,35,64,0.55)";
      const off = calm ? 0 : (t * 26) % 12;
      let walked = 0;
      for (let i = 1; i < path.length; i++) {
        let [ax, ay] = path[i - 1];
        let [bx, by] = path[i];
        if (i === 1 && !bank) {
          // While aiming, the line swings in from straight up.
          const sx = lx;
          const sy = ty;
          bx = sx + (bx - sx) * ease;
          by = sy + (by - sy) * ease;
        }
        const len = Math.hypot(bx - ax, by - ay);
        for (let s = (12 - ((walked + off) % 12)) % 12; s < len; s += 12) {
          if (walked + s < lr * 2) continue;
          const u = s / len;
          ctx.globalAlpha = bank && i === 2 ? ease : 1;
          ctx.beginPath();
          ctx.arc(ax + (bx - ax) * u, ay + (by - ay) * u, Math.max(1.3, lr * 0.1), 0, TAU);
          ctx.fill();
        }
        walked += len;
      }
      ctx.globalAlpha = 1;
    }
    // The launcher's plate, as in the game: a glass dome in a metal ring, lit from the upper left with the same glint
    // the bubbles carry; then the bubble on it (or in the air).
    const pr = lr * 1.7;
    const ring = ctx.createLinearGradient(lx - pr, ly - pr, lx + pr, ly + pr);
    ring.addColorStop(0, dark ? "#8C9CC8" : "#FFFFFF");
    ring.addColorStop(1, dark ? "#2A3354" : "#9AA8C4");
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(lx, ly, pr, 0, TAU);
    ctx.fill();
    const pg = ctx.createRadialGradient(lx - pr * 0.3, ly - pr * 0.4, 1, lx, ly, pr * 0.92);
    pg.addColorStop(0, dark ? "#46578C" : "#FFFFFF");
    pg.addColorStop(0.7, dark ? "#202A4E" : "#DFE6F3");
    pg.addColorStop(1, dark ? "#12182E" : "#BCC8DF");
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(lx, ly, pr * 0.9, 0, TAU);
    ctx.fill();
    const gl = sprites.glint(pr * dpr);
    const gs = gl.width / dpr;
    ctx.drawImage(gl, lx - pr * 0.42 - gs / 2, ly - pr * 0.5 - gs / 2, gs, gs);
    if (p < AIM) draw1(kind, lx, ly, lr, 0.6 + 0.4 * Math.min(1, p / 0.3));
    else if (p < hit) {
      // In flight, along the path, with a short trail.
      const total = path.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1]) : 0), 0);
      const pos = (dist) => {
        let left2 = dist;
        for (let i = 1; i < path.length; i++) {
          const [ax, ay] = path[i - 1];
          const [bx, by] = path[i];
          const len = Math.hypot(bx - ax, by - ay);
          if (left2 <= len) return [ax + ((bx - ax) * left2) / len, ay + ((by - ay) * left2) / len];
          left2 -= len;
        }
        return path[path.length - 1];
      };
      const along = ((p - AIM) / FLY) * total;
      const c = tone(kind);
      for (let i = 5; i >= 1; i--) {
        const [qx, qy] = pos(Math.max(0, along - i * r * 0.6));
        ctx.globalAlpha = 0.45 * (1 - i / 6);
        ctx.fillStyle = c.light;
        ctx.beginPath();
        ctx.arc(qx, qy, r * (0.8 - i * 0.1), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      const [qx, qy] = pos(along);
      draw1(kind, qx, qy, r);
    } else {
      // The next colour loads.
      const nk = at(...TARGETS[(n + 1) % TARGETS.length].slice(0, 2));
      draw1(nk, lx, ly, lr, Math.min(1, backOut(Math.min(1, (p - hit) / 0.5))));
    }
  }

  /** A bubble `k` seconds·4 into its pop: a bright flash, a ring and droplets flying out. */
  function popAt(x, y, kind, r, k) {
    const c = tone(kind);
    ctx.globalAlpha = 1 - k;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * (1.1 + k));
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.5, c.light);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * (1.1 + k), 0, TAU);
    ctx.fill();
    ctx.strokeStyle = c.light;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * (1 + k * 1.2), 0, TAU);
    ctx.stroke();
    ctx.fillStyle = c.base;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + x;
      const dd = r * (0.8 + k * 2.4);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * dd, y + Math.sin(a) * dd + k * k * r, r * 0.18 * (1 - k * 0.5), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  return { layout, draw, setDark, setCalm, setScene, resting };
}

/**
 * A window onto a world: the level picker's shows the chosen world with a few glass bubbles drifting through it; with
 * `{ bubbles: false }` only the world (the calendar's sky).
 */
export function createWindow(canvas, opts = {}) {
  const withBubbles = opts.bubbles !== false;
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const backdrop = createBackdrop();
  let w = 0;
  let h = 0;
  let dpr = 1;
  let dark = false;
  let calm = false;
  let scene = "dawn";

  function layout() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const nw = Math.max(1, Math.round(rect.width * dpr));
    const nh = Math.max(1, Math.round(rect.height * dpr));
    if (nw !== canvas.width || nh !== canvas.height) {
      canvas.width = nw;
      canvas.height = nh;
      sprites.clear();
      backdrop.clear();
    }
    w = rect.width;
    h = rect.height;
  }

  /** Shows world `key`; true when it is another world than before. */
  function set(key, isDark, isCalm) {
    const changed = key !== scene;
    scene = key;
    dark = Boolean(isDark);
    calm = Boolean(isCalm);
    return changed;
  }

  function bubbles(t) {
    const kinds = [0, 1, 2, 3, 4, 5];
    for (let i = 0; i < 6; i++) {
      const r = h * (0.07 + 0.03 * ((i * 7) % 3));
      const x = w * (0.1 + 0.16 * i) + Math.sin(t * 0.4 + i * 2) * w * 0.02;
      const y = h * (0.3 + 0.12 * ((i * 5) % 3)) + Math.sin(t * 0.7 + i) * h * 0.05;
      ctx.globalAlpha = 0.92;
      const k = kinds[(i + scene.length) % kinds.length];
      const halo = sprites.halo(k, r * dpr, dark);
      const hs = halo.width / dpr;
      ctx.drawImage(halo, x - hs / 2, y - hs / 2, hs, hs);
      const s = sprites.get(k, r * dpr, true);
      const side = s.width / dpr;
      ctx.drawImage(s, x - side / 2, y - side / 2, side, side);
      const g = sprites.glint(r * dpr);
      const gs = g.width / dpr;
      ctx.drawImage(g, x - r * 0.3 - gs / 2, y - r * 0.42 - gs / 2, gs, gs);
    }
    ctx.globalAlpha = 1;
  }

  /** Draws the window at ambient time `t` (seconds). */
  function draw(t) {
    if (!w || !h) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    backdrop.draw(ctx, { scene, dark, w, h, px: dpr, t: calm ? 0 : t, calm });
    if (withBubbles) bubbles(calm ? 0 : t);
  }

  return { layout, set, draw };
}
