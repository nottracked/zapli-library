// Draws the play screen on one canvas: the board (a lit slab with a well for every cell), the tray of three pieces
// under it (beside it on a phone turned sideways), the piece in the player's hand and the effects of the game's
// events. Every effect shows a result the game has already decided: G.place() has changed the board before `placed()`
// is called, and when the effects end the picture is exactly the board as it is.
//
// The effects: a held piece rises out of the tray over a growing shadow and leans with the finger's speed; a dropped
// piece falls the last bit into its place and lands with a squash and a puff; full lines fill with light from the
// placed blocks outward, break into pieces that tumble away, and their neighbours shiver; several lines at once and
// clears in a row escalate (more pieces, sparks, a sweep of light, a shake); a clean board flashes, rings and throws
// confetti. A piece dropped where it does not fit springs back to its slot, a new hand is dealt in with a flourish,
// and at the end the board's lights go down row by row. With calm effects on, nothing moves: every change shows at
// once. The loop that calls `draw` runs only while `busy()` or a piece is held.

import { pieceInfo } from "../game/pieces.mjs";
import {
  paintBlock,
  paintSlab,
  paintWell,
  roundRect,
  starPath,
  blockSprite,
  glowSprite,
  shadowSprite,
  makeCanvas,
  PALETTE,
  TONES,
  SURFACES,
} from "./paint.mjs";
import {
  clamp,
  lerp,
  easeOut,
  easeIn,
  easeInOut,
  backOut,
  wobble,
  squash,
  approach,
  tiltFor,
  makeJitter,
} from "./motion.mjs";
import { createParticles } from "./particles.mjs";

const INK = {
  light: {
    ink: "#17203a",
    halo: "rgba(255,255,255,0.94)",
    over: "rgba(232,240,238,0.66)",
    badge: "#ffffff",
    badgeInk: "#33405e",
    bad: "#c63c2b",
    glowMode: "source-over",
    band: "rgba(255,255,255,0.8)",
    dust: "255,255,255",
    sweep: "rgba(255,255,255,0.75)",
    ring: "240,162,46",
    trayTop: "rgba(255,255,255,0.62)",
    trayLow: "rgba(255,255,255,0.16)",
    trayRim: "rgba(255,255,255,0.9)",
    shadow: "rgba(10,48,44,1)",
  },
  dark: {
    ink: "#eef2ff",
    halo: "rgba(8,12,24,0.9)",
    over: "rgba(6,12,14,0.64)",
    badge: "#2a3452",
    badgeInk: "#dfe6ff",
    bad: "#ff8f7d",
    glowMode: "lighter",
    band: "rgba(127,220,207,0.2)",
    dust: "127,220,207",
    sweep: "rgba(150,255,236,0.42)",
    ring: "127,220,207",
    trayTop: "rgba(160,240,228,0.11)",
    trayLow: "rgba(160,240,228,0.03)",
    trayRim: "rgba(160,240,228,0.3)",
    shadow: "rgba(0,0,0,1)",
  },
};

/** The fraction of a cell a block fills; the rest is the gap between wells. */
export const FILL = 0.9;

/** How long each part of the effects takes, in ms. */
export const TIMES = {
  rise: 150, // a held piece rising out of the tray
  fall: 105, // a dropped piece falling the last bit into place
  squash: 300, // its landing
  light: 150, // a cleared block filling with light before it breaks
  run: 26, // the light's run from the placed blocks, per cell of distance
  fly: 460, // a piece springing back to the tray
  deal: 470, // a new piece flying into the tray
  dealGap: 90, // between the three pieces of a new hand
  dim: 320, // one row's lights going down at the end
  dimRow: 55, // between rows
  intro: 300, // one block appearing when a game opens
  introRun: 22, // per cell of distance from the middle
  sweep: 560, // the sweep of light over the board
  clean: 1500, // a clean board's moment
  star: 650, // a daily star flying to its counter
  shiver: 340, // a neighbour's shiver
  text: 1250, // the points rising
  quake: 380, // the board's shake
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  let dpr = 1;
  let W = 0;
  let H = 0;
  let mode = "light";
  let theme = INK.light;
  let surf = SURFACES.light;
  let calm = false;
  let patterns = false;
  let font = "system-ui, sans-serif";
  const geo = { n: 10, x: 0, y: 0, size: 0, cell: 0, trayCell: 0, slots: [], sideways: false };
  let fx = [];
  const parts = createParticles();
  const rnd = makeJitter(20261205);
  let hold = null; // the piece in the hand as drawn: where it rose from, its lean and speed
  let lastHold = null; // where the held piece was last drawn, for the effect of its drop
  let surface = null; // the board's slab and wells, painted once per size and look
  let starGoal = null; // where a daily star flies to (the target counter), in canvas pixels
  let lastNow = 0;

  function resize(w, h) {
    dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    W = Math.max(1, Math.round(w));
    H = Math.max(1, Math.round(h));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    parts.setFloor(H - 2);
    surface = null;
  }

  /**
   * Fits the board and the tray into the canvas. `sideways` puts the tray at the right of the board. A tray slot is a
   * third of the board's side, and its pieces are drawn small enough that the longest (five blocks) fits a slot.
   */
  function layout(n, sideways) {
    const pad = 12;
    const gap = 14;
    const k = Math.min(0.62, (n / 3 - 0.45) / 5); // tray block size, in board cells
    const depth = (5 * k + 0.9) / n; // the tray's depth for each unit of board side
    const room = sideways ? W - 2 * pad - gap : H - 2 * pad - gap;
    const across = sideways ? H - 2 * pad : W - 2 * pad;
    const size = Math.max(80, Math.floor(Math.min(across, room / (1 + depth))));
    const cell = size / n;
    const trayDepth = size * depth;
    geo.n = n;
    geo.size = size;
    geo.cell = cell;
    geo.trayCell = cell * k;
    geo.sideways = sideways;
    geo.slots = [];
    if (sideways) {
      const total = size + gap + trayDepth;
      geo.x = Math.round((W - total) / 2);
      geo.y = Math.round((H - size) / 2);
      for (let i = 0; i < 3; i++)
        geo.slots.push({ x: geo.x + size + gap, y: geo.y + (i * size) / 3, w: trayDepth, h: size / 3 });
    } else {
      const total = size + gap + trayDepth;
      const slack = Math.max(0, H - 2 * pad - total);
      geo.x = Math.round((W - size) / 2);
      // Spare height: a little more above the board than between it and the tray, the most below the tray, so the
      // tray sits low, where a thumb rests.
      geo.y = Math.round(pad + slack * 0.36);
      const ty = geo.y + size + gap + slack * 0.16;
      for (let i = 0; i < 3; i++) geo.slots.push({ x: geo.x + (i * size) / 3, y: ty, w: size / 3, h: trayDepth });
    }
    surface = null;
    return geo;
  }

  function setLook(opts) {
    mode = opts.dark ? "dark" : "light";
    theme = INK[mode];
    surf = SURFACES[mode];
    calm = Boolean(opts.calm);
    patterns = Boolean(opts.patterns);
    if (opts.font) font = opts.font;
    surface = null;
    if (calm) skip();
  }

  /** Where a slot draws its piece: top-left and block size. */
  function trayPlace(slot, info) {
    const s = geo.slots[slot];
    const t = geo.trayCell;
    return { x: s.x + (s.w - info.w * t) / 2, y: s.y + (s.h - info.h * t) / 2, s: t };
  }

  const cellXY = (i) => ({ x: geo.x + (i % geo.n) * geo.cell, y: geo.y + Math.floor(i / geo.n) * geo.cell });
  const boardPad = () => Math.max(4, geo.cell * 0.16);

  function slabPath() {
    const pad = boardPad();
    roundRect(ctx, geo.x - pad, geo.y - pad, geo.size + 2 * pad, geo.size + 2 * pad, Math.max(10, geo.cell * 0.4));
  }

  /** One block from its kept picture (or painted directly), `s` wide at (x, y). */
  function block(x, y, s, colour, o = {}) {
    const img = blockSprite(colour, s * dpr, o);
    if (img) ctx.drawImage(img, x, y, s, s);
    else paintBlock(ctx, x, y, s, colour, o);
  }

  // ---- the board's picture

  function buildSurface() {
    const { n, x, y, size, cell } = geo;
    const pad = boardPad();
    const m = Math.ceil(pad + cell * 0.6);
    const w = size + 2 * m;
    const h = size + 2 * m;
    const paint = (k, ox, oy) => {
      paintSlab(k, ox + m - pad, oy + m - pad, size + 2 * pad, size + 2 * pad, Math.max(10, cell * 0.4), surf);
      const inset = (cell * (1 - FILL)) / 2;
      for (let i = 0; i < n * n; i++)
        paintWell(k, ox + m + (i % n) * cell + inset, oy + m + Math.floor(i / n) * cell + inset, cell * FILL, surf);
    };
    const c = makeCanvas(w * dpr, h * dpr);
    const sctx = c && c.getContext("2d");
    if (sctx) {
      sctx.scale(dpr, dpr);
      paint(sctx, 0, 0);
      surface = { img: c, x: x - m, y: y - m, w, h };
    } else surface = { img: null, paint: () => paint(ctx, x - m, y - m) };
  }

  function drawSurface() {
    if (!surface) buildSurface();
    if (surface.img) ctx.drawImage(surface.img, surface.x, surface.y, surface.w, surface.h);
    else surface.paint();
  }

  // ---- effects

  function add(kind, data, dur, t0) {
    if (calm) return null;
    const f = Object.assign({ kind, t0, dur }, data);
    fx.push(f);
    return f;
  }

  /**
   * The effects of a placement the game has made (`ev` from G.place, `g` the game after it, `words` the points to
   * show). Returns when, in ms from `now`, the piece touches down and the first cleared block breaks, so sound and
   * vibration can land with them.
   */
  function placed(ev, now, words, g) {
    const { n, cell } = geo;
    const info = pieceInfo(ev.piece);
    const drop = lastHold && lastHold.slot === ev.slot && now - lastHold.at < 250 ? lastHold : null;
    lastHold = null;
    hold = null;
    if (calm) return { impact: 0, burst: 0 };
    const fall = drop ? TIMES.fall : 0;
    const impact = now + fall;
    const gone = new Set(ev.cleared.map((x) => x.i));
    const filled = new Set(ev.filled);
    const to = { x: geo.x + ev.c * cell, y: geo.y + ev.r * cell };
    add(
      "land",
      { info, cells: ev.filled, keep: ev.filled.filter((i) => !gone.has(i)), to, from: drop, fall, dusted: false },
      fall + TIMES.squash,
      now,
    );
    const cleanWord = (words || []).find((w) => w.clean);
    if (ev.cleared.length) {
      const cr = ev.filled.reduce((a, i) => a + Math.floor(i / n), 0) / ev.filled.length;
      const cc = ev.filled.reduce((a, i) => a + (i % n), 0) / ev.filled.length;
      const k = Math.min(4, ev.lines + Math.max(0, (ev.chain || 1) - 1) * 0.6);
      const cells = ev.cleared.map((x) => ({
        i: x.i,
        colour: x.colour,
        mark: x.mark,
        placed: filled.has(x.i),
        broke: false,
        delay: Math.hypot(Math.floor(x.i / n) - cr, (x.i % n) - cc) * TIMES.run,
      }));
      const span = Math.max(...cells.map((c) => c.delay));
      add("clear", { cells, k, cr, cc }, TIMES.light + span + 40, impact);
      // The blocks next to a cleared line shiver as it breaks.
      const near = new Map();
      for (const c of cells) {
        const r = Math.floor(c.i / n);
        const col = c.i % n;
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const rr = r + dr;
          const cl = col + dc;
          if (rr < 0 || cl < 0 || rr >= n || cl >= n) continue;
          const j = rr * n + cl;
          if (gone.has(j) || !g || !g.cells[j] || near.has(j)) continue;
          const amp = 0.6 + 0.25 * k;
          near.set(j, {
            t: impact + TIMES.light + c.delay,
            dx: (rnd() - 0.5) * cell * 0.18 * amp + dc * cell * 0.05 * amp,
            dy: (rnd() - 0.5) * cell * 0.14 * amp + dr * cell * 0.05 * amp,
          });
        }
      }
      if (near.size) add("shiver", { cells: near }, TIMES.light + span + TIMES.shiver, impact);
      if (ev.lines >= 2 || ev.chain >= 3) add("sweep", { k }, TIMES.sweep, impact + TIMES.light * 0.6);
      if (ev.lines >= 2 || ev.chain >= 2) add("quake", { amp: cell * 0.03 * k }, TIMES.quake, impact + TIMES.light);
      if (ev.clean)
        add(
          "clean",
          { text: cleanWord ? cleanWord.text : "", thrown: false },
          TIMES.clean,
          impact + TIMES.light + span * 0.7,
        );
    }
    const shown = (words || []).filter((w) => !w.clean);
    if (shown.length) {
      const cx = ev.filled.reduce((a, i) => a + cellXY(i).x, 0) / ev.filled.length + cell / 2;
      const cy = ev.filled.reduce((a, i) => a + cellXY(i).y, 0) / ev.filled.length;
      add("text", { x: cx, y: cy, words: shown }, TIMES.text, impact + (ev.cleared.length ? TIMES.light : 0));
    }
    return { impact: fall, burst: ev.cleared.length ? fall + TIMES.light : fall };
  }

  /** A piece let go where it does not fit springs back to its slot from where it was. */
  function flyBack(slot, piece, x, y, scale, now) {
    const info = pieceInfo(piece);
    const from =
      lastHold && lastHold.slot === slot && now - lastHold.at < 250
        ? lastHold
        : { cx: x + (info.w * geo.cell) / 2, cy: y + (info.h * geo.cell) / 2, pitch: geo.cell * (scale || 1), tilt: 0 };
    lastHold = null;
    hold = null;
    add("fly", { slot, info, from }, TIMES.fly, now);
  }

  function dealt(slots, now) {
    add("deal", { slots, puffed: {} }, TIMES.deal + TIMES.dealGap * (slots.length - 1) + 20, now);
  }

  function shake(slots, now) {
    add("shake", { slots }, 560, now);
  }

  /** A piece the player turned: it swings the last quarter turn into its new way round. */
  function turned(slot, now) {
    fx = fx.filter((f) => !(f.kind === "turn" && f.slot === slot));
    add("turn", { slot }, 260, now);
  }

  /** The end of a game: the board's lights go down row by row from the top. */
  function over(now) {
    add("dim", {}, TIMES.dim + TIMES.dimRow * geo.n, now);
  }

  /** A game opens: its blocks appear from the middle outward and the hand is dealt in. */
  function intro(now) {
    add("intro", {}, TIMES.intro + TIMES.introRun * geo.n, now);
    dealt([0, 1, 2], now + 140);
  }

  /** Where a daily star flies when its block clears (canvas pixels), or null. */
  function setStarGoal(p) {
    starGoal = p;
  }

  /** The board moved by (dx, dy) on the canvas (the bar above it changed height): effects move with it. */
  function shift(dx, dy) {
    if (!dx && !dy) return;
    for (const f of fx) {
      if (f.to) {
        f.to.x += dx;
        f.to.y += dy;
      }
      if (f.from && f.from.cx != null) {
        f.from.cx += dx;
        f.from.cy += dy;
      } else if (f.from && f.from.x != null) {
        f.from.x += dx;
        f.from.y += dy;
      }
      if (f.kind === "text") {
        f.x += dx;
        f.y += dy;
      }
    }
    if (hold) {
      hold.sx += dx;
      hold.sy += dy;
      hold.lastX += dx;
    }
    parts.shift(dx, dy);
  }

  const busy = () => fx.length > 0 || parts.busy();

  /** Ends every effect at once: the picture is the board as it is. */
  function skip() {
    fx = [];
    parts.clear();
  }

  // ---- drawing the board

  function drawBoard(g, preview, now) {
    const { n, x, y, size, cell } = geo;
    const pad = boardPad();
    const inset = (cell * (1 - FILL)) / 2;
    const bs = cell * FILL;
    drawSurface();
    const lit = new Set();
    if (preview && preview.lines) {
      for (const r of preview.lines.rows) for (let c = 0; c < n; c++) lit.add(r * n + c);
      for (const c of preview.lines.cols) for (let r = 0; r < n; r++) lit.add(r * n + c);
    }
    // A band of light behind each line the piece in hand would clear; it breathes while the piece is held.
    if (lit.size) {
      ctx.save();
      ctx.globalAlpha = calm ? 0.8 : 0.55 + 0.45 * Math.pow(Math.sin(now / 160), 2);
      ctx.fillStyle = theme.band;
      for (const r of preview.lines.rows) {
        roundRect(ctx, x - pad * 0.5, y + r * cell, size + pad, cell, cell * 0.3);
        ctx.fill();
      }
      for (const c of preview.lines.cols) {
        roundRect(ctx, x + c * cell, y - pad * 0.5, cell, size + pad, cell * 0.3);
        ctx.fill();
      }
      ctx.restore();
    }
    const hidden = new Set();
    let intro = null;
    let shiver = null;
    for (const f of fx) {
      if (f.kind === "land") for (const i of f.cells) hidden.add(i);
      else if (f.kind === "intro") intro = f;
      else if (f.kind === "shiver") shiver = f;
    }
    const mid = (n - 1) / 2;
    for (let i = 0; i < n * n; i++) {
      const v = g.cells[i];
      if (!v || hidden.has(i)) continue;
      let px = x + (i % n) * cell + inset;
      let py = y + Math.floor(i / n) * cell + inset;
      const on = lit.has(i);
      const o = { patterns, star: g.marks[i] === 1, lit: on };
      const colour = on ? preview.colour : v - 1;
      if (shiver) {
        const s = shiver.cells.get(i);
        if (s) {
          const w = wobble(now - s.t, TIMES.shiver, 3);
          px += w * s.dx;
          py += w * s.dy;
        }
      }
      if (intro) {
        const d = Math.hypot(Math.floor(i / n) - mid, (i % n) - mid) * TIMES.introRun;
        const p = (now - intro.t0 - d) / TIMES.intro;
        if (p <= 0) continue;
        if (p < 1) {
          const k = backOut(p, 2.2);
          ctx.save();
          ctx.globalAlpha = clamp(p * 2.5);
          ctx.translate(px + bs / 2, py + bs / 2);
          ctx.scale(k, k);
          block(-bs / 2, -bs / 2, bs, colour, o);
          ctx.restore();
          continue;
        }
      }
      block(px, py, bs, colour, o);
    }
    if (preview && preview.cells.length) {
      for (const i of preview.cells) {
        const px = x + (i % n) * cell + inset;
        const py = y + Math.floor(i / n) * cell + inset;
        if (preview.ok) {
          ctx.globalAlpha = lit.has(i) ? 0.95 : 0.42;
          block(px, py, bs, preview.colour, { patterns, lit: lit.has(i) });
          ctx.globalAlpha = 1;
        } else {
          ctx.strokeStyle = theme.bad;
          ctx.lineWidth = Math.max(2, cell * 0.06);
          roundRect(ctx, px + 1, py + 1, bs - 2, bs - 2, bs * 0.22);
          ctx.stroke();
        }
      }
    }
  }

  /** The end of a game: a veil over the board, row by row while its effect runs, then whole. */
  function drawVeil(g, now) {
    if (!g.over || g.won) return;
    const { n, x, y, size, cell } = geo;
    const pad = boardPad();
    const f = fx.find((e) => e.kind === "dim");
    ctx.save();
    slabPath();
    ctx.clip();
    ctx.fillStyle = theme.over;
    for (let r = 0; r < n; r++) {
      const p = f ? easeOut((now - f.t0 - r * TIMES.dimRow) / TIMES.dim) : 1;
      if (p <= 0) continue;
      const top = r === 0 ? y - pad - 1 : y + r * cell;
      const bottom = r === n - 1 ? y + size + pad + 1 : y + (r + 1) * cell;
      ctx.globalAlpha = p;
      ctx.fillRect(x - pad - 1, top, size + 2 * pad + 2, bottom - top);
    }
    ctx.restore();
  }

  function glowAt(rgb, cx, cy, d, alpha) {
    const img = glowSprite(rgb, 64);
    if (!img || alpha <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = theme.glowMode;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, cx - d / 2, cy - d / 2, d, d);
    ctx.restore();
  }

  function drawClear(f, now) {
    const { cell } = geo;
    const inset = (cell * (1 - FILL)) / 2;
    const bs = cell * FILL;
    const airborne = now < f.t0;
    for (const c of f.cells) {
      if (c.broke) continue;
      const lt = now - f.t0 - c.delay;
      const { x: cx, y: cy } = cellXY(c.i);
      if (lt < 0) {
        if (c.placed && airborne) continue;
        block(cx + inset, cy + inset, bs, c.colour, { patterns, star: c.mark === 1, lit: true });
        continue;
      }
      if (lt < TIMES.light) {
        // The light reaches the block: it swells a little and fills with white.
        const p = easeOut(lt / TIMES.light);
        const glow = mode === "dark" ? 0.7 : 0.35;
        glowAt(TONES[c.colour].spark, cx + cell / 2, cy + cell / 2, cell * (1.4 + 0.5 * f.k), glow * p);
        ctx.save();
        ctx.translate(cx + cell / 2, cy + cell / 2);
        const k = 1 + 0.09 * p;
        ctx.scale(k, k);
        block(-bs / 2, -bs / 2, bs, c.colour, { patterns, star: c.mark === 1, lit: true });
        ctx.globalAlpha = 0.8 * p;
        ctx.fillStyle = "#ffffff";
        roundRect(ctx, -bs / 2, -bs / 2, bs, bs, bs * 0.22);
        ctx.fill();
        ctx.restore();
        continue;
      }
      c.broke = true;
      burst(c, f);
    }
  }

  /** A cleared block breaks: its picture in pieces thrown up and outward, and sparks of its colour. */
  function burst(c, f) {
    const { cell, n } = geo;
    const inset = (cell * (1 - FILL)) / 2;
    const bs = cell * FILL;
    const { x: x0, y: y0 } = cellXY(c.i);
    const bx = x0 + inset;
    const by = y0 + inset;
    const img = blockSprite(c.colour, bs * dpr, { patterns, lit: true });
    // Four chunks a block, so the pieces keep the weight of the block; a bigger clear throws them harder.
    const q = 2;
    let ox = (c.i % n) - f.cc;
    let oy = Math.floor(c.i / n) - f.cr;
    const d = Math.hypot(ox, oy) || 1;
    ox /= d;
    oy /= d;
    const power = 1 + 0.2 * f.k;
    const w = bs / q;
    for (let a = 0; a < q; a++) {
      for (let b = 0; b < q; b++) {
        const sx = (b + 0.5) / q - 0.5;
        const sy = (a + 0.5) / q - 0.5;
        parts.shard({
          img,
          sx: img ? (b * img.width) / q : 0,
          sy: img ? (a * img.height) / q : 0,
          sw: img ? img.width / q : 0,
          sh: img ? img.height / q : 0,
          colour: PALETTE[c.colour].fill,
          x: bx + (b + 0.5) * w,
          y: by + (a + 0.5) * w,
          w,
          h: w,
          vx: (ox * 2.2 + sx * 5 + (rnd() - 0.5) * 3) * cell * power,
          vy: (-(5.5 + rnd() * 5) + sy * 3 + oy * 1.2) * cell * power,
          va: (rnd() - 0.5) * 16,
          g: cell * 40,
          drag: 0.9,
          life: 900 + rnd() * 500,
        });
      }
    }
    const glow = glowSprite(TONES[c.colour].spark, 64);
    const many = Math.round(2 + f.k * 2.2);
    for (let s = 0; s < many; s++) {
      parts.spark({
        x: bx + bs * rnd(),
        y: by + bs * rnd(),
        vx: (rnd() - 0.5) * cell * 10,
        vy: -(4 + rnd() * 8) * cell,
        r: cell * (0.06 + rnd() * 0.07),
        rgb: TONES[c.colour].spark,
        glow,
        g: cell * 16,
        drag: 1.6,
        life: 450 + rnd() * 350,
      });
    }
    if (c.mark === 1 && starGoal) add("star", { from: { x: x0 + cell / 2, y: y0 + cell / 2 } }, TIMES.star, lastNow);
  }

  /** A piece (its `info`) centred at (cx, cy) with blocks `pitch` apart, leaning `tilt`, lifted by `lift` (0 to 1). */
  function drawPieceAt(info, cx, cy, pitch, tilt, lift) {
    const cell = geo.cell;
    const k = pitch / cell;
    if (lift > 0.01) drawLift(info, cx, cy, k, lift);
    ctx.save();
    ctx.translate(cx, cy);
    if (tilt) ctx.rotate(tilt);
    ctx.scale(k, k);
    const ox = (-info.w * cell) / 2;
    const oy = (-info.h * cell) / 2;
    const inset = (cell * (1 - FILL)) / 2;
    for (const [r, c] of info.cells)
      block(ox + c * cell + inset, oy + r * cell + inset, cell * FILL, info.colour, { patterns });
    ctx.restore();
  }

  /** The shadow of a lifted piece: further off and softer the higher it is; on dark, its own colour glows under it. */
  function drawLift(info, cx, cy, k, lift) {
    const cell = geo.cell;
    const key = info.cells.map(([r, c]) => r * 5 + c).join(".");
    const sh = shadowSprite(key, info.cells, cell * dpr, FILL, cell * 0.3 * dpr, theme.shadow);
    if (sh) {
      const pad = sh.pad / dpr;
      ctx.save();
      ctx.globalAlpha = mode === "dark" ? 0.5 : 0.16 + 0.14 * lift;
      ctx.translate(cx + cell * (0.06 + 0.22 * lift) * k, cy + cell * (0.1 + 0.48 * lift) * k);
      const s = k * (1 + 0.06 * lift);
      ctx.scale(s, s);
      ctx.drawImage(
        sh.img,
        (-info.w * cell) / 2 - pad,
        (-info.h * cell) / 2 - pad,
        sh.img.width / dpr,
        sh.img.height / dpr,
      );
      ctx.restore();
    }
    if (mode === "dark") {
      const d = Math.max(info.w, info.h) * cell * k * 1.7;
      glowAt(TONES[info.colour].spark, cx, cy + cell * 0.3 * lift * k, d, 0.3 * lift);
    }
  }

  function drawLand(f, g, now) {
    const ms = now - f.t0;
    const { cell } = geo;
    const info = f.info;
    const cx = f.to.x + (info.w * cell) / 2;
    const cy = f.to.y + (info.h * cell) / 2;
    if (f.from && ms < f.fall) {
      // Falling the last bit: from where the hand let go, gathering speed, the lean and the shadow going.
      const p = easeIn(ms / f.fall);
      drawPieceAt(
        info,
        lerp(f.from.cx, cx, p),
        lerp(f.from.cy, cy, p),
        lerp(f.from.pitch, cell, p),
        f.from.tilt * (1 - p),
        1 - p,
      );
      return;
    }
    if (!f.dusted) {
      f.dusted = true;
      dust(f);
    }
    // Landed: a squash about the bottom edge that springs back square.
    const { sx, sy } = squash(ms - f.fall, TIMES.squash, Math.min(1.3, 0.75 + info.size * 0.08));
    const inset = (cell * (1 - FILL)) / 2;
    const base = f.to.y + info.h * cell;
    ctx.save();
    ctx.translate(cx, base);
    ctx.scale(sx, sy);
    ctx.translate(-cx, -base);
    for (const i of f.keep) {
      if (!g.cells[i]) continue;
      const { x, y } = cellXY(i);
      block(x + inset, y + inset, cell * FILL, g.cells[i] - 1, { patterns, star: g.marks[i] === 1 });
    }
    ctx.restore();
  }

  /** A puff where a piece lands: a few motes blown out from under its edges. */
  function dust(f) {
    const { cell } = geo;
    const info = f.info;
    const glow = glowSprite(theme.dust, 64);
    const cx = f.to.x + (info.w * cell) / 2;
    const base = f.to.y + info.h * cell;
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1;
      parts.spark({
        x: cx + side * info.w * cell * 0.45 * rnd(),
        y: base - cell * 0.1,
        vx: side * cell * (2 + rnd() * 4),
        vy: -cell * (0.4 + rnd() * 1.4),
        r: cell * (0.05 + rnd() * 0.05),
        rgb: theme.dust,
        glow,
        g: cell * 3,
        drag: 4,
        life: 360 + rnd() * 200,
      });
    }
  }

  function drawSweep(f, now) {
    const t = (now - f.t0) / f.dur;
    if (t <= 0 || t >= 1) return;
    const { x, y, size } = geo;
    const pad = boardPad();
    const p = easeInOut(t);
    const dx = 0.92;
    const dy = 0.39;
    const cx = x + size / 2 + (p - 0.5) * size * 1.9 * dx;
    const cy = y + size / 2 + (p - 0.5) * size * 1.9 * dy;
    const half = size * (0.14 + 0.04 * f.k);
    const g = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, theme.sweep);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.save();
    slabPath();
    ctx.clip();
    ctx.globalCompositeOperation = theme.glowMode;
    ctx.fillStyle = g;
    ctx.fillRect(x - pad, y - pad, size + 2 * pad, size + 2 * pad);
    ctx.restore();
  }

  /** The clean board: a flash, two rings of light, confetti of every colour and the words, large. */
  function drawClean(f, now) {
    const ms = now - f.t0;
    if (ms < 0) return;
    const t = ms / f.dur;
    const { x, y, size, cell } = geo;
    const pad = boardPad();
    const cx = x + size / 2;
    const cy = y + size / 2;
    if (!f.thrown) {
      f.thrown = true;
      confetti(cx, cy);
    }
    if (t < 0.3) {
      ctx.save();
      slabPath();
      ctx.clip();
      ctx.globalAlpha = 0.8 * (1 - easeOut(t / 0.3));
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x - pad, y - pad, size + 2 * pad, size + 2 * pad);
      ctx.restore();
    }
    for (const [delay, width] of [
      [0, 1],
      [0.12, 0.55],
    ]) {
      const u = (t - delay) / 0.55;
      if (u <= 0 || u >= 1) continue;
      ctx.save();
      ctx.globalCompositeOperation = theme.glowMode;
      ctx.strokeStyle = `rgba(${theme.ring},${(1 - u) * 0.9})`;
      ctx.lineWidth = cell * 0.5 * (1 - u) * width + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, easeOut(u) * size * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (f.text) {
      const k = backOut(clamp(t / 0.22), 2.4);
      const a = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
      const fs = Math.round(Math.min(cell * 1.05, size / Math.max(6, f.text.length * 0.62)));
      ctx.save();
      ctx.globalAlpha = clamp(a);
      ctx.translate(cx, cy - easeOut(t) * cell * 0.6);
      ctx.scale(k, k);
      ctx.font = `900 ${fs}px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(4, fs * 0.24);
      ctx.strokeStyle = theme.halo;
      ctx.strokeText(f.text, 0, 0);
      const g = ctx.createLinearGradient(0, -fs / 2, 0, fs / 2);
      g.addColorStop(0, "#ffc85a");
      g.addColorStop(1, "#e0702c");
      ctx.fillStyle = g;
      ctx.shadowColor = "rgba(255,190,80,0.8)";
      ctx.shadowBlur = fs * 0.5;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  function confetti(cx, cy) {
    const s = geo.cell * 0.42;
    for (let i = 0; i < 96; i++) {
      const colour = i % PALETTE.length;
      const img = blockSprite(colour, s * dpr, {});
      const a = rnd() * Math.PI * 2;
      const sp = (0.35 + rnd()) * geo.cell * 13;
      parts.shard({
        img,
        sx: 0,
        sy: 0,
        sw: img ? img.width : 0,
        sh: img ? img.height : 0,
        colour: PALETTE[colour].fill,
        x: cx,
        y: cy,
        w: s,
        h: s,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - geo.cell * 9,
        va: (rnd() - 0.5) * 16,
        g: geo.cell * 30,
        drag: 1.1,
        life: 1300 + rnd() * 500,
        delay: rnd() * 120,
      });
    }
    const glow = glowSprite("255,214,120", 64);
    for (let i = 0; i < 36; i++) {
      const a = rnd() * Math.PI * 2;
      const sp = (0.4 + rnd()) * geo.cell * 16;
      parts.spark({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: geo.cell * (0.08 + rnd() * 0.08),
        rgb: "255,214,120",
        glow,
        g: geo.cell * 6,
        drag: 2.4,
        life: 700 + rnd() * 400,
      });
    }
  }

  function drawStar(f, now) {
    const t = (now - f.t0) / f.dur;
    if (t <= 0 || t >= 1 || !starGoal) return;
    const p = easeInOut(t);
    const a = f.from;
    const b = starGoal;
    const c = { x: lerp(a.x, b.x, 0.25), y: Math.min(a.y, b.y) - geo.cell * 1.5 };
    const at = (u) => ({
      x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * c.x + u * u * b.x,
      y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * c.y + u * u * b.y,
    });
    for (let k = 4; k >= 0; k--) {
      const pt = at(clamp(p - k * 0.05));
      const r = geo.cell * (0.36 - k * 0.05) * (1 - 0.3 * p);
      const alpha = (1 - k * 0.2) * (t > 0.9 ? (1 - t) / 0.1 : 1);
      glowAt("255,214,120", pt.x, pt.y, r * 4, alpha * 0.7);
      ctx.save();
      ctx.globalAlpha = alpha;
      starPath(ctx, pt.x, pt.y, r);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
    }
  }

  // ---- the tray

  function drawTrayPanel() {
    const a = geo.slots[0];
    const b = geo.slots[2];
    if (!a || !b) return;
    const x0 = Math.min(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const x1 = Math.max(a.x + a.w, b.x + b.w);
    const y1 = Math.max(a.y + a.h, b.y + b.h);
    ctx.save();
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, theme.trayTop);
    g.addColorStop(1, theme.trayLow);
    ctx.fillStyle = g;
    roundRect(ctx, x0 + 3, y0 + 2, x1 - x0 - 6, y1 - y0 - 4, geo.cell * 0.55);
    ctx.fill();
    ctx.strokeStyle = theme.trayRim;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  /** A small round mark with a clockwise arrow at the top right of a piece that a tap turns. */
  function drawTurnBadge(slot, px, py) {
    const s = geo.slots[slot];
    const r = Math.max(9, Math.min(13, geo.cell * 0.32));
    const cx = Math.min(s.x + s.w - r - 2, px + r * 0.5);
    const cy = Math.max(s.y + r + 2, py - r * 0.5);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = theme.badge;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = theme.badgeInk;
    ctx.lineWidth = Math.max(1.6, r * 0.17);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const rr = r * 0.52;
    // Three quarters of a circle, open at the bottom: from the lower left over the top to the lower right.
    const a0 = Math.PI * 0.75;
    const a1 = Math.PI * 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, a0, a1);
    ctx.stroke();
    // The arrowhead points along the arc, clockwise.
    const ex = cx + Math.cos(a1) * rr;
    const ey = cy + Math.sin(a1) * rr;
    const tx = -Math.sin(a1);
    const ty = Math.cos(a1);
    const head = r * 0.42;
    ctx.beginPath();
    for (const turn of [0.6, -0.6]) {
      const hx = tx * Math.cos(turn) - ty * Math.sin(turn);
      const hy = tx * Math.sin(turn) + ty * Math.cos(turn);
      ctx.moveTo(ex - hx * head, ey - hy * head);
      ctx.lineTo(ex, ey);
    }
    ctx.stroke();
  }

  function puff(x, y) {
    const glow = glowSprite(theme.dust, 64);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd();
      parts.spark({
        x,
        y,
        vx: Math.cos(a) * geo.cell * 3,
        vy: Math.sin(a) * geo.cell * 3,
        r: geo.cell * 0.06,
        rgb: theme.dust,
        glow,
        g: 0,
        drag: 5,
        life: 320,
      });
    }
  }

  function drawTray(g, view, now) {
    for (let slot = 0; slot < 3; slot++) {
      const p = g.hand[slot];
      if (!p || slot === view.hidden) continue;
      if (fx.some((f) => f.kind === "fly" && f.slot === slot)) continue;
      const info = pieceInfo(p);
      const at = trayPlace(slot, info);
      const s = geo.slots[slot];
      let cx = at.x + (info.w * at.s) / 2;
      let cy = at.y + (info.h * at.s) / 2;
      let k = 1;
      let rot = 0;
      let alpha = view.fits[slot] ? 1 : 0.32;
      let waiting = false;
      for (const f of fx) {
        if (f.kind === "deal" && f.slots.includes(slot)) {
          const lt = now - f.t0 - f.slots.indexOf(slot) * TIMES.dealGap;
          if (lt < 0) {
            waiting = true;
            break;
          }
          const q = backOut(clamp(lt / TIMES.deal), 1.8);
          if (geo.sideways) cy += (1 - q) * (H - s.y + s.h * 0.4);
          else cx += (1 - q) * (W - s.x + s.w * 0.3);
          rot = (1 - q) * 0.7;
          k = 0.6 + 0.4 * q;
          alpha *= clamp((lt / TIMES.deal) * 3);
          if (lt > TIMES.deal * 0.55 && !f.puffed[slot]) {
            f.puffed[slot] = true;
            puff(at.x + (info.w * at.s) / 2, at.y + info.h * at.s);
          }
        }
        if (f.kind === "shake" && f.slots.includes(slot)) cx += wobble(now - f.t0, f.dur, 3.5) * geo.trayCell * 0.5;
        if (f.kind === "turn" && f.slot === slot) rot -= (1 - backOut(clamp((now - f.t0) / f.dur), 2)) * (Math.PI / 2);
      }
      if (waiting) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      if (rot) ctx.rotate(rot);
      ctx.scale(k, k);
      const inset = (at.s * (1 - FILL)) / 2;
      for (const [r, c] of info.cells)
        block(
          (-info.w * at.s) / 2 + c * at.s + inset,
          (-info.h * at.s) / 2 + r * at.s + inset,
          at.s * FILL,
          info.colour,
          { patterns },
        );
      ctx.restore();
      if (g.turning && !g.over) drawTurnBadge(slot, at.x + info.w * at.s, at.y);
      if (view.kbd && view.kbd.slot === slot) {
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        roundRect(ctx, s.x + 3, s.y + 3, s.w - 6, s.h - 6, 12);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  /** The piece in the player's hand: it rises out of its slot, leans with the finger's speed, over its shadow. */
  function drawHeld(g, drag, now) {
    const piece = g.hand[drag.slot];
    if (!piece) return;
    const info = pieceInfo(piece);
    const cell = geo.cell;
    const tx = drag.px + (info.w * cell) / 2;
    const ty = drag.py + (info.h * cell) / 2;
    if (!hold || hold.slot !== drag.slot) {
      const at = trayPlace(drag.slot, info);
      hold = {
        slot: drag.slot,
        t0: now,
        sx: at.x + (info.w * at.s) / 2,
        sy: at.y + (info.h * at.s) / 2,
        spitch: at.s,
        vx: 0,
        tilt: 0,
        lastX: tx,
        last: now,
      };
    }
    const dt = now - hold.last;
    if (dt > 0) {
      hold.vx = approach(hold.vx, ((tx - hold.lastX) / dt) * 1000, dt, 50);
      hold.lastX = tx;
      hold.last = now;
    }
    hold.tilt = calm ? 0 : approach(hold.tilt, tiltFor(hold.vx, cell), Math.max(0, dt), 60);
    const rise = calm ? 1 : easeOut((now - hold.t0) / TIMES.rise);
    const cx = lerp(hold.sx, tx, rise);
    const cy = lerp(hold.sy, ty, rise);
    const pitch = lerp(hold.spitch, cell * 1.06, rise);
    drawPieceAt(info, cx, cy, pitch, hold.tilt, rise);
    lastHold = { slot: drag.slot, cx, cy, pitch, tilt: hold.tilt, at: now };
  }

  function drawFly(f, now) {
    const t = clamp((now - f.t0) / f.dur);
    const end = trayPlace(f.slot, f.info);
    const ex = end.x + (f.info.w * end.s) / 2;
    const ey = end.y + (f.info.h * end.s) / 2;
    const p = backOut(t, 2.0);
    const tilt = f.from.tilt * (1 - easeOut(t)) + Math.sin(t * Math.PI * 3) * (1 - t) * 0.16;
    drawPieceAt(
      f.info,
      lerp(f.from.cx, ex, p),
      lerp(f.from.cy, ey, p),
      lerp(f.from.pitch, end.s, easeOut(t)),
      tilt,
      (1 - easeOut(t)) * 0.8,
    );
  }

  function drawTexts(now) {
    const cell = geo.cell;
    for (const f of fx) {
      if (f.kind !== "text") continue;
      const ms = now - f.t0;
      if (ms < 0) continue;
      const t = ms / f.dur;
      const rise = easeOut(t) * cell * 1.2;
      const pop = backOut(clamp(ms / 260), 2.6);
      ctx.save();
      ctx.globalAlpha = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      let yy = f.y - rise;
      const x = Math.min(geo.x + geo.size - cell * 1.5, Math.max(geo.x + cell * 1.5, f.x));
      f.words.forEach((w, k) => {
        const size = Math.round(cell * (k === 0 ? 0.66 : 0.42));
        ctx.save();
        ctx.translate(x, yy);
        const s = k === 0 ? pop : clamp(ms / 160);
        ctx.scale(s, s);
        ctx.font = `900 ${size}px ${font}`;
        ctx.lineWidth = Math.max(3, size * 0.24);
        ctx.strokeStyle = theme.halo;
        ctx.strokeText(w.text, 0, 0);
        ctx.fillStyle = w.colour != null ? TONES[w.colour].face : theme.ink;
        if (k === 0) {
          ctx.shadowColor = mode === "dark" ? "rgba(127,220,207,0.7)" : "rgba(255,255,255,0.9)";
          ctx.shadowBlur = size * 0.4;
        }
        ctx.fillText(w.text, 0, 0);
        ctx.restore();
        yy += size * 1.15;
      });
      ctx.restore();
    }
  }

  /**
   * One frame. view: { g, fits (per slot), preview ({ cells, lines, colour, ok }) or null, drag ({ slot, px, py }:
   * the held piece's top-left) or null, hidden (the slot whose piece is in the hand), kbd ({ slot }) or null, now }.
   */
  function draw(view) {
    const now = view.now;
    lastNow = now;
    fx = fx.filter((f) => now - f.t0 < f.dur);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!view.g) return;
    if (parts.busy()) parts.step(now);
    let qx = 0;
    let qy = 0;
    for (const f of fx) {
      if (f.kind !== "quake") continue;
      qx += f.amp * wobble(now - f.t0, f.dur, 4);
      qy += f.amp * 0.7 * wobble(now - f.t0 - 25, f.dur, 3.5);
    }
    ctx.save();
    ctx.translate(qx, qy);
    drawBoard(view.g, view.preview, now);
    for (const f of fx) if (f.kind === "clear") drawClear(f, now);
    for (const f of fx) if (f.kind === "land") drawLand(f, view.g, now);
    for (const f of fx) if (f.kind === "sweep") drawSweep(f, now);
    drawVeil(view.g, now);
    ctx.restore();
    drawTrayPanel();
    drawTray(view.g, view, now);
    parts.draw(ctx, theme.glowMode);
    for (const f of fx) if (f.kind === "fly") drawFly(f, now);
    if (view.drag) drawHeld(view.g, view.drag, now);
    else hold = null;
    for (const f of fx) if (f.kind === "clean") drawClean(f, now);
    drawTexts(now);
    for (const f of fx) if (f.kind === "star") drawStar(f, now);
  }

  return {
    resize,
    layout,
    setLook,
    draw,
    placed,
    flyBack,
    dealt,
    shake,
    turned,
    over,
    intro,
    setStarGoal,
    shift,
    busy,
    skip,
    clearFx: skip,
    trayPlace,
    geo,
    // For the checks and tools that drive the page: what is running, and the held piece's lean.
    effects: () => fx.map((f) => f.kind),
    held: () => (hold ? { tilt: hold.tilt } : null),
    particles: () => parts.count(),
  };
}
