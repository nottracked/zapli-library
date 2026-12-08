// Draws a game on a canvas, lit from the top left: the board (cached once per board and look), the things on it, and
// the snakes as living bodies. A snake is a smooth tube that flows between cells: its cells are joined by curves, the
// head slides between two cells by the fraction of the step that has passed, and the tail follows. It has a shadow,
// an outline, a shaded body with a highlight on the lit side, its skin's pattern fixed to the body (so the pattern
// moves with it), a head with eyes that look at the food, and a gulp that travels down the body after each bite.
// The page tells the renderer what each step decided (sync with the step's events); the renderer only shows it:
// food bursts into juice, a crash ripples the body and breaks it apart, a rival cut off in the arena flashes and
// scatters into morsels that land exactly on the cells the game put them on. A tap or calm effects end all of it.

import { DX, DY, dirInto, opposite } from "../game/board.mjs";
import { SKIN_LOOK, BOT_LOOKS, BOARD_LOOK, FOOD_LOOK, KEY_LOOK, skinAt } from "./palette.mjs";
import { PICKUP_TTL, FOOD } from "../game/engine.mjs";

const LIGHT = { x: -0.55, y: -0.83 }; // the light comes from the top left
const TAU = Math.PI * 2;
export const CRASH_MS = 1300; // the crash's ripple and break-up, then the result
export const BURST_MS = 900; // a rival's burst until its last morsel lands
export const RIPPLE_S = 0.32;

let seed = 1;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** Where a cell's centre is, in board units. */
const centre = (w, c) => [(c % w) + 0.5, ((c / w) | 0) + 0.5];

/**
 * The points of a snake's body from head to tail in board units, as one or more pieces (a body that crosses an edge
 * or goes through a portal is drawn as two pieces). `f` is how far the current step has gone (0 to 1). `swing` is an
 * early turn in this step ({ from: the way the head was going, at: how far the step had gone }): the head was drawn
 * going `from` until then, so it swings round from there to its new way by the end of the step, at the same distance
 * from the cell it is leaving, and never jumps.
 */
export function bodyPieces(g, s, f, swing) {
  const w = g.cfg.w;
  const cur = s.body;
  const prev = s.prev && s.prev.length ? s.prev : cur;
  const n = cur.length;
  const pieces = [];
  let piece = [];
  const moved = n > 1 && prev[0] !== cur[0] && prev[0] === cur[1];
  const vec = (d) => [DX[d], DY[d]];
  if (moved && f < 1) {
    const d = s.moved;
    const [vx, vy] = vec(d);
    const [c0x, c0y] = centre(w, cur[0]);
    const [c1x, c1y] = centre(w, cur[1]);
    if (dirInto(g, cur[1], cur[0]) === d && Math.abs(c0x - c1x) + Math.abs(c0y - c1y) === 1) {
      if (swing && (swing.from + 1) % 2 === d % 2 && swing.at < 1) {
        // Quick at first and settling at the end, so it leaves the step at the pace of the next.
        const k = Math.min(1, Math.max(0, (f - swing.at) / (1 - swing.at)));
        const a = (Math.PI / 2) * (1 - (1 - k) * (1 - k));
        const [ux, uy] = vec(swing.from);
        piece.push([c1x + (ux * Math.cos(a) + vx * Math.sin(a)) * f, c1y + (uy * Math.cos(a) + vy * Math.sin(a)) * f]);
      } else piece.push([c1x + vx * f, c1y + vy * f]);
    } else {
      pieces.push([
        [c0x - vx * (1 - f), c0y - vy * (1 - f)],
        [c0x - vx, c0y - vy],
      ]);
      piece.push([c1x + vx * f, c1y + vy * f]);
    }
    piece.push([c1x, c1y]);
  } else piece.push(centre(w, cur[0]));
  const startI = moved && f < 1 ? 1 : 0;
  for (let i = startI; i < n - 1; i++) {
    const a = cur[i];
    const b = cur[i + 1];
    const [ax, ay] = centre(w, a);
    const [bx, by] = centre(w, b);
    if (Math.abs(ax - bx) + Math.abs(ay - by) === 1) {
      piece.push([bx, by]);
      continue;
    }
    // A jump (an edge or a portal): the piece runs out past the cell, the next comes in from beyond its first cell.
    const d = dirInto(g, b, a);
    if (d >= 0) {
      const [vx, vy] = vec(d);
      piece.push([ax - vx * 0.7, ay - vy * 0.7]);
      pieces.push(piece);
      piece = [
        [bx + vx * 0.7, by + vy * 0.7],
        [bx, by],
      ];
    } else {
      pieces.push(piece);
      piece = [[bx, by]];
    }
  }
  // The tail end slides along behind the last cell while the snake moves without growing.
  if (moved && f < 1 && prev.length === n && prev[n - 1] !== cur[n - 1]) {
    const d = dirInto(g, prev[n - 1], cur[n - 1]);
    if (d >= 0) {
      const [tx, ty] = centre(w, cur[n - 1]);
      piece.push([tx - DX[d] * (1 - f), ty - DY[d] * (1 - f)]);
    }
  }
  pieces.push(piece);
  return pieces;
}

/** A piece of corner points as a smooth, dense line: corners become curves through the middles of the sides. */
export function smooth(points) {
  if (points.length < 3) return points.slice();
  const out = [points[0]];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let from = mid(points[0], points[1]);
  out.push(from);
  for (let i = 1; i < points.length - 1; i++) {
    const c = points[i];
    const to = mid(c, points[i + 1]);
    const straight = Math.abs((c[0] - from[0]) * (to[1] - c[1]) - (c[1] - from[1]) * (to[0] - c[0])) < 1e-6;
    if (!straight) {
      for (let k = 1; k <= 5; k++) {
        const t = k / 5;
        const u = 1 - t;
        out.push([
          u * u * from[0] + 2 * u * t * c[0] + t * t * to[0],
          u * u * from[1] + 2 * u * t * c[1] + t * t * to[1],
        ]);
      }
    } else out.push(to);
    from = to;
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Samples of the body: each point with its distance from the head and its normal, over all pieces. */
export function samples(pieces) {
  const out = [];
  let dist = 0;
  for (let p = 0; p < pieces.length; p++) {
    const line = smooth(pieces[p]);
    for (let i = 0; i < line.length; i++) {
      const [x, y] = line[i];
      if (i > 0) dist += Math.hypot(x - line[i - 1][0], y - line[i - 1][1]);
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(line.length - 1, i + 1)];
      let tx = a[0] - b[0];
      let ty = a[1] - b[1];
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      out.push({ x, y, d: dist, nx: -ty, ny: tx, tx, ty, piece: p, first: i === 0 });
    }
  }
  return out;
}

/** The body's width at a distance from the head, for a body of length L (board units). */
export function widthAt(d, L) {
  const w = 0.74;
  const taper = taperOf(L);
  if (d > L - taper) return w * (0.4 + 0.6 * Math.max(0, (L - d) / taper));
  return w;
}

/** How much of a body's end tapers to the tail: a third, between 1.2 and 5 cells. */
export const taperOf = (L) => Math.min(5, Math.max(1.2, L * 0.33));

/** The point at distance `d` from the head along the samples. */
function pointAt(sm, d) {
  for (let i = 1; i < sm.length; i++) {
    if (sm[i].d >= d && !sm[i].first) {
      const a = sm[i - 1];
      const b = sm[i];
      const t = (d - a.d) / (b.d - a.d || 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, nx: b.nx, ny: b.ny, tx: b.tx, ty: b.ty };
    }
  }
  return null;
}

export function createRenderer(canvas, opts = {}) {
  const ctx = canvas.getContext("2d");
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  let cell = 20; // CSS px per cell
  let originX = 0;
  let originY = 0;
  let viewW = 0; // cells across the view (arena)
  let look = { dark: false, board: "garden", skin: "meadow", trail: "none", calm: false };
  let boardCache = null;
  let boardKey = "";
  let game = null;
  let clock = 0;
  let shake = 0;
  const cam = { x: 0, y: 0, ready: false };
  const parts = [];
  let effects = [];
  const gulps = new Map(); // snake id → [start clock]
  const arriving = new Map(); // cell → clock when its morsel lands
  const morselColour = new Map();
  const sprites = new Map();
  let graceAt = -10;
  let pulled = [];
  let swing = null; // an early turn in the current step: { id, tick, from, at }
  const swingOf = (g, s) => (swing && swing.id === s.id && swing.tick === g.tick ? swing : null);

  function theme() {
    return BOARD_LOOK[look.board][look.dark ? "dark" : "light"];
  }

  function skinOf(s) {
    if (s.id === 0) return SKIN_LOOK[look.skin] || SKIN_LOOK.meadow;
    return BOT_LOOKS[(s.id - 1) % BOT_LOOKS.length];
  }

  // ---- size and view

  function layout(w, h) {
    cssW = Math.max(1, Math.floor(w));
    cssH = Math.max(1, Math.floor(h));
    dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    fit();
  }

  function fit() {
    if (!game) return;
    const { w, h } = game.cfg;
    const pad = opts.pad === undefined ? 6 : opts.pad;
    if ((game.cfg.mode === "arena" || opts.follow) && !opts.whole) {
      cell = Math.max(14, Math.min((cssW - pad * 2) / 17, (cssH - pad * 2) / 20));
      viewW = cssW / cell;
    } else {
      cell = Math.max(4, Math.min((cssW - pad * 2) / w, (cssH - pad * 2) / h));
      originX = (cssW - cell * w) / 2;
      originY = (cssH - cell * h) / 2;
      viewW = 0;
    }
    boardKey = "";
    sprites.clear();
  }

  function setGame(g) {
    game = g;
    effects = [];
    parts.length = 0;
    gulps.clear();
    arriving.clear();
    morselColour.clear();
    cam.ready = false;
    shake = 0;
    swing = null;
    fit();
  }

  function setLook(next) {
    const changed = JSON.stringify(next) !== JSON.stringify(look);
    look = Object.assign({}, look, next);
    if (changed) {
      boardKey = "";
      sprites.clear();
    }
  }

  // ---- the board, painted once per board, size and look

  function paintBoard() {
    const g = game;
    const { w, h } = g.cfg;
    const px = Math.max(4, Math.min(cell * dpr, 2600 / Math.max(w, h)));
    const key = `${g.cfg.mode}|${g.cfg.seed}|${w}x${h}|${px}|${look.board}|${look.dark}|${g.cfg.walls.length}|${g.cfg.wrap}`;
    if (key === boardKey && boardCache) return;
    boardKey = key;
    const c = typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (!c || !c.getContext) {
      boardCache = null;
      return;
    }
    c.width = Math.ceil(w * px);
    c.height = Math.ceil(h * px);
    const b = c.getContext("2d");
    const t = theme();
    b.fillStyle = t.a;
    b.fillRect(0, 0, c.width, c.height);
    const wall = g.k.wall;
    let s = (g.cfg.seed >>> 0) % 2147483646 || 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if ((x + y) % 2) {
          b.fillStyle = t.b;
          b.fillRect(x * px, y * px, px, px);
        }
        // Small blades and pebbles give the ground a texture.
        if (!wall[y * w + x] && r() < 0.35) {
          b.fillStyle = look.dark ? "rgba(255,255,255,0.05)" : "rgba(40,70,20,0.08)";
          const bx = x * px + r() * px * 0.8;
          const by = y * px + r() * px * 0.8;
          b.fillRect(bx, by, px * 0.06, px * 0.16);
          b.fillRect(bx + px * 0.08, by + px * 0.04, px * 0.05, px * 0.12);
        }
      }
    }
    // Walls: raised stones with a lit top and a soft shadow.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!wall[y * w + x]) continue;
        b.fillStyle = "rgba(0,0,0,0.22)";
        roundRect(b, x * px + px * 0.1, y * px + px * 0.16, px * 0.96, px * 0.96, px * 0.22);
        b.fill();
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!wall[y * w + x]) continue;
        const gx = x * px;
        const gy = y * px;
        const grad = b.createLinearGradient(gx, gy, gx, gy + px);
        grad.addColorStop(0, t.wallTop);
        grad.addColorStop(1, t.wall);
        b.fillStyle = grad;
        roundRect(b, gx + px * 0.04, gy + px * 0.02, px * 0.92, px * 0.9, px * 0.2);
        b.fill();
        b.fillStyle = "rgba(255,255,255,0.18)";
        roundRect(b, gx + px * 0.14, gy + px * 0.1, px * 0.5, px * 0.16, px * 0.08);
        b.fill();
      }
    }
    // The frame: a soft inner shadow; dashed on boards that wrap around.
    // Light from the top left over the whole board, darker toward the far corner.
    const lg = b.createRadialGradient(0, 0, 0, 0, 0, Math.hypot(c.width, c.height));
    lg.addColorStop(0, look.dark ? "rgba(170,255,190,0.08)" : "rgba(255,255,235,0.4)");
    lg.addColorStop(0.55, "rgba(255,255,255,0)");
    lg.addColorStop(1, look.dark ? "rgba(0,0,0,0.3)" : "rgba(50,70,20,0.14)");
    b.fillStyle = lg;
    b.fillRect(0, 0, c.width, c.height);
    b.strokeStyle = look.dark ? "rgba(0,0,0,0.45)" : "rgba(40,60,20,0.25)";
    b.lineWidth = px * 0.12;
    if (g.cfg.wrap) b.setLineDash([px * 0.35, px * 0.25]);
    b.strokeRect(px * 0.06, px * 0.06, c.width - px * 0.12, c.height - px * 0.12);
    b.setLineDash([]);
    boardCache = c;
  }

  // ---- sprites, painted once per size

  function sprite(key, size, paint) {
    const k = `${key}|${size}|${look.dark}`;
    let sp = sprites.get(k);
    if (sp) return sp;
    const c = typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (!c || !c.getContext) return null;
    c.width = c.height = Math.max(4, Math.ceil(size));
    const b = c.getContext("2d");
    paint(b, c.width);
    sprites.set(k, c);
    return c;
  }

  function paintStone(b, S) {
    const r = S * 0.4;
    const cx = S / 2;
    const cy = S / 2;
    const grad = b.createRadialGradient(cx - r * 0.35, cy - r * 0.45, r * 0.1, cx, cy, r);
    grad.addColorStop(0, look.dark ? "#a7a9ad" : "#d8d4cc");
    grad.addColorStop(1, look.dark ? "#3f4247" : "#7d766b");
    b.fillStyle = grad;
    b.beginPath();
    b.arc(cx, cy, r, 0, TAU);
    b.fill();
    b.fillStyle = "rgba(0,0,0,0.25)";
    for (const [x, y, rr] of [
      [0.2, 0.1, 0.12],
      [-0.25, 0.25, 0.08],
      [0.05, -0.3, 0.07],
      [-0.1, 0.0, 0.05],
    ]) {
      b.beginPath();
      b.arc(cx + x * r * 2, cy + y * r * 2, rr * r * 2, 0, TAU);
      b.fill();
    }
  }

  // ---- what the steps decided

  /** Starts the effects of one step's events. */
  let words = {};
  /** What a step decided: its events start their effects. `again` (a step taken again) leaves no second trail. */
  function sync(g, events, texts, again) {
    if (g !== game) return;
    if (texts) words = texts;
    const calm = look.calm;
    for (const e of events) {
      const s = e.id !== undefined ? g.snakes[e.id] : null;
      if (e.t === "eat") {
        if (!calm) {
          gulp(e.id);
          juice(
            e.cell,
            e.kind === "morsel"
              ? morselColour.get(e.cell) || FOOD_LOOK.morsel.b
              : (FOOD_LOOK[e.kind] || FOOD_LOOK.plum).a,
            e.kind === "honey" ? 26 : 14,
          );
        }
        if (e.id === 0 && e.points) popup(e.cell, `+${e.points}`, e.mult > 1 ? "#ffcf3a" : null);
        morselColour.delete(e.cell);
      } else if (e.t === "pull") {
        pulled.push({ from: e.from, to: e.to, at: clock });
      } else if (e.t === "crash" && s) {
        crashFx(g, s, e);
      } else if (e.t === "burst") {
        burstFx(g, e);
      } else if (e.t === "pickup") {
        if (!calm) sparkle(e.cell, "#ffffff", 18);
      } else if (e.t === "grace") {
        graceAt = clock;
      } else if (e.t === "unlock") {
        for (const c of e.gates) effects.push({ kind: "gate", cell: c, colour: e.colour, t0: clock, dur: 0.6 });
        if (!calm) sparkle(e.cell, KEY_LOOK[e.colour].a, 16);
      } else if (e.t === "exitOpen") {
        effects.push({ kind: "rays", cell: e.cell, t0: clock, dur: 0.9 });
      } else if (e.t === "moult") {
        if (e.cells.length)
          effects.push({ kind: "shed", cells: e.cells.slice(), t0: clock, dur: 1.2, look: skinOf(g.snakes[0]) });
      } else if (e.t === "portal" && !calm) {
        sparkle(e.to, "#c9a6ff", 10);
      } else if (e.t === "respawn" && !calm) {
        sparkle(e.cell, "#ffffff", 8);
      } else if (e.t === "win" && !calm && g.snakes[0].alive) {
        celebrate(g.snakes[0].body[0]);
      }
    }
    // Trails: a little something left where the tail was.
    if (!again && !calm && look.trail !== "none") {
      const me = g.snakes[0];
      if (me.alive && me.prev && me.prev.length) trail(me.prev[me.prev.length - 1]);
    }
  }

  function gulp(id) {
    const list = gulps.get(id) || [];
    list.push(clock);
    gulps.set(id, list.slice(-4));
  }

  function cellXY(c) {
    return centre(game.cfg.w, c);
  }

  function juice(c, colour, n) {
    const [x, y] = cellXY(c);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const v = 2 + rnd() * 4;
      parts.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 1.5,
        g: 9,
        life: 0,
        max: 0.45 + rnd() * 0.35,
        r: 0.05 + rnd() * 0.08,
        colour,
        kind: "dot",
      });
    }
    parts.push({ x, y, vx: 0, vy: 0, g: 0, life: 0, max: 0.35, r: 0.2, colour, kind: "ring" });
  }

  function sparkle(c, colour, n) {
    const [x, y] = cellXY(c);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const v = 2.5 + rnd() * 2;
      parts.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        g: 0,
        life: 0,
        max: 0.5,
        r: 0.06,
        colour,
        kind: "star",
      });
    }
  }

  /** A cleared level or a finished run: a golden ring and confetti thrown up from the head. */
  function celebrate(c) {
    const [x, y] = cellXY(c);
    const colours = ["#ffd23d", "#ff7aa8", "#7ad3ff", "#9be77a", "#c59bff", "#ffffff"];
    parts.push({ x, y, vx: 0, vy: 0, g: 0, life: 0, max: 0.7, r: 0.5, colour: "#ffd23d", kind: "ring", wide: true });
    for (let i = 0; i < 46; i++) {
      const a = -Math.PI / 2 + (rnd() - 0.5) * 2.4;
      const v = 4 + rnd() * 6;
      parts.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        g: 9,
        life: 0,
        max: 0.9 + rnd() * 0.3,
        r: 0.12,
        colour: colours[i % colours.length],
        kind: "petal",
        spin: rnd() * TAU,
      });
    }
  }

  function popup(c, text, colour) {
    const [x, y] = cellXY(c);
    parts.push({
      x,
      y: y - 0.3,
      vx: 0,
      vy: -1.6,
      g: 0,
      life: 0,
      max: 0.8,
      r: 0.42,
      colour: colour || (look.dark ? "#ffffff" : "#203018"),
      kind: "text",
      text,
    });
  }

  function trail(c) {
    const [x, y] = cellXY(c);
    const kind = look.trail;
    const colours = {
      dust: "rgba(150,130,100,0.5)",
      petals: "#ffb3cf",
      sparks: "#fff4a8",
      embers: "#ff8a3d",
      ribbons: SKIN_LOOK[look.skin].light,
    };
    if (parts.length > 300) return;
    for (let i = 0; i < 2; i++) {
      parts.push({
        x: x + (rnd() - 0.5) * 0.4,
        y: y + (rnd() - 0.5) * 0.4,
        vx: (rnd() - 0.5) * 0.6,
        vy: kind === "embers" ? -0.8 - rnd() : (rnd() - 0.5) * 0.6,
        g: kind === "petals" ? 0.6 : 0,
        life: 0,
        max: 0.6 + rnd() * 0.6,
        r: kind === "dust" ? 0.16 : 0.08,
        colour: colours[kind] || "#fff",
        kind: kind === "petals" ? "petal" : kind === "dust" ? "puff" : kind === "ribbons" ? "ribbon" : "star",
        spin: rnd() * TAU,
      });
    }
  }

  function crashFx(g, s, e) {
    const sm = samples(bodyPieces(g, s, 1));
    const sk = skinOf(s);
    if (look.calm) {
      effects.push({ kind: "fade", sm, look: sk, t0: clock, dur: 0.5, L: s.body.length - 1 });
      return;
    }
    shake = Math.max(shake, s.id === 0 ? 0.35 : 0.15);
    effects.push({
      kind: "crash",
      sm,
      look: sk,
      t0: clock,
      dur: CRASH_MS / 1000,
      L: s.body.length - 1,
      id: s.id,
      broken: false,
      cell: e.cell,
    });
  }

  function burstFx(g, e) {
    const sk = BOT_LOOKS[(e.id - 1) % BOT_LOOKS.length];
    for (const c of e.cells) morselColour.set(c, sk.base);
    if (look.calm) return;
    const body = e.body;
    const w = g.cfg.w;
    const big = e.len >= 12;
    // Each morsel flies from the nearest part of the body to the cell the game put it on, and lands by BURST_MS.
    e.cells.forEach((c, i) => {
      const from = body[Math.min(body.length - 1, i * 2)] ?? c;
      const [fx, fy] = centre(w, from);
      const [tx, ty] = centre(w, c);
      const land = clock + 0.2 + (i / Math.max(1, e.cells.length)) * (BURST_MS / 1000 - 0.35);
      arriving.set(c, land);
      effects.push({
        kind: "pellet",
        fx,
        fy,
        tx,
        ty,
        t0: clock + 0.12,
        land,
        colour: sk.base,
        dur: land - clock + 0.05,
      });
    });
    const [hx, hy] = centre(w, body[0]);
    effects.push({ kind: "flash", body: body.slice(), look: sk, t0: clock, dur: 0.34, g });
    if (e.by === 0 && words.cut) {
      parts.push({
        x: hx,
        y: hy - 0.6,
        vx: 0,
        vy: -1.1,
        g: 0,
        life: 0,
        max: 1.1,
        r: big ? 0.9 : 0.7,
        colour: "#ffd23d",
        kind: "text",
        text: words.cut,
        outline: true,
      });
      parts.push({
        x: hx,
        y: hy,
        vx: 0,
        vy: 0,
        g: 0,
        life: 0,
        max: 0.8,
        r: big ? 1.4 : 0.9,
        colour: "#ffffff",
        kind: "ring",
        wide: true,
      });
    }
    parts.push({
      x: hx,
      y: hy,
      vx: 0,
      vy: 0,
      g: 0,
      life: 0,
      max: 0.6,
      r: big ? 0.8 : 0.45,
      colour: sk.light,
      kind: "ring",
      wide: true,
    });
    for (let i = 0; i < (big ? 60 : 24); i++) {
      const a = rnd() * TAU;
      const v = 3 + rnd() * 6;
      parts.push({
        x: hx,
        y: hy,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        g: 0,
        life: 0,
        max: 0.5 + rnd() * 0.4,
        r: 0.07,
        colour: i % 2 ? sk.light : "#ffffff",
        kind: "star",
      });
    }
    if (big) shake = Math.max(shake, 0.25);
  }

  // ---- drawing

  function toScreen(x, y) {
    return [originX + x * cell, originY + y * cell];
  }

  /**
   * Draws a frame: `f` is how far the current step has gone (0 to 1), `dt` the seconds since the last frame. Returns
   * true while an effect still runs.
   */
  function draw(g, f, dt) {
    if (g !== game) setGame(g);
    clock += dt;
    const t = theme();
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, t.bg1);
    bg.addColorStop(1, t.bg2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const { w, h } = g.cfg;
    const me = g.snakes[0];

    // The camera: the whole board, or in the arena a window that follows the player's head.
    if (viewW) {
      const sm = me.alive ? samples(bodyPieces(g, me, f, swingOf(g, me))) : null;
      const hx = sm && sm.length ? sm[0].x : cam.x;
      const hy = sm && sm.length ? sm[0].y : cam.y;
      const halfW = cssW / cell / 2;
      const halfH = cssH / cell / 2;
      // Near an edge the window may show a little beyond it, so the head never hides under the table or the map.
      const tx = Math.min(Math.max(hx, halfW - 3), w - halfW + 3);
      const ty = Math.min(Math.max(hy, halfH - 5), h - halfH + 3);
      if (!cam.ready) {
        cam.x = tx;
        cam.y = ty;
        cam.ready = true;
      } else {
        const k = 1 - Math.exp(-dt * 6);
        cam.x += (tx - cam.x) * k;
        cam.y += (ty - cam.y) * k;
      }
      originX = cssW / 2 - cam.x * cell;
      originY = cssH / 2 - cam.y * cell;
    }
    let sx = 0;
    let sy = 0;
    if (shake > 0) {
      sx = (rnd() - 0.5) * shake * cell;
      sy = (rnd() - 0.5) * shake * cell;
      shake = Math.max(0, shake - dt * 1.2);
    }
    ctx.setTransform(dpr, 0, 0, dpr, (originX + sx) * dpr, (originY + sy) * dpr);

    // The board.
    paintBoard();
    ctx.fillStyle = look.dark ? "rgba(0,0,0,0.35)" : "rgba(60,80,30,0.18)";
    roundRect(
      ctx,
      -0.2 * cell + cell * 0.08,
      -0.2 * cell + cell * 0.14,
      (w + 0.4) * cell,
      (h + 0.4) * cell,
      cell * 0.5,
    );
    ctx.fill();
    ctx.fillStyle = t.frame;
    roundRect(ctx, -0.2 * cell, -0.2 * cell, (w + 0.4) * cell, (h + 0.4) * cell, cell * 0.5);
    ctx.fill();
    if (boardCache) ctx.drawImage(boardCache, 0, 0, w * cell, h * cell);
    else {
      ctx.fillStyle = t.a;
      ctx.fillRect(0, 0, w * cell, h * cell);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w * cell, h * cell);
    ctx.clip();
    ctx.scale(cell, cell);

    drawFloor(g, f);
    drawThings(g, f);
    for (const s of g.snakes) if (s.alive && s.id !== 0) drawSnake(g, s, f);
    if (me.alive) drawSnake(g, me, f);
    drawOverlays(g);
    const running = drawEffects(g, dt);
    drawParticles(dt);
    ctx.restore();
    if (viewW && opts.minimap !== false) drawMinimap(g);
    return running || parts.length > 0 || shake > 0;
  }

  function drawFloor(g) {
    // Portals: dark wells with a slow swirl; the exit: an arch, glowing once open.
    (g.cfg.portals || []).forEach(([a, b], i) => {
      for (const c of [a, b]) {
        const [x, y] = cellXY(c);
        const hue = i % 2 ? 175 : 275;
        const grad = ctx.createRadialGradient(x, y, 0.05, x, y, 0.5);
        grad.addColorStop(0, `hsl(${hue} 60% 12%)`);
        grad.addColorStop(0.7, `hsl(${hue} 70% 40%)`);
        grad.addColorStop(1, `hsla(${hue} 80% 70% / 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, 0.5, 0, TAU);
        ctx.fill();
      }
    });
    if (g.cfg.exit != null) {
      const [x, y] = cellXY(g.cfg.exit);
      ctx.fillStyle = g.exitOpen ? "#fff2b0" : look.dark ? "#0b0f0c" : "#3c3a33";
      ctx.beginPath();
      ctx.moveTo(x - 0.36, y + 0.4);
      ctx.lineTo(x - 0.36, y - 0.05);
      ctx.arc(x, y - 0.05, 0.36, Math.PI, 0);
      ctx.lineTo(x + 0.36, y + 0.4);
      ctx.closePath();
      ctx.fill();
      if (g.exitOpen) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = "#ffd75e";
        ctx.translate(x, y);
        ctx.rotate(clock * 0.6);
        for (let i = 0; i < 8; i++) {
          ctx.rotate(TAU / 8);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0.9, -0.12);
          ctx.lineTo(0.9, 0.12);
          ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.strokeStyle = look.dark ? "#4a4a44" : "#8a8678";
        ctx.lineWidth = 0.06;
        for (const dx of [-0.18, 0, 0.18]) {
          ctx.beginPath();
          ctx.moveTo(x + dx, y - 0.3);
          ctx.lineTo(x + dx, y + 0.4);
          ctx.stroke();
        }
      }
    }
    // Stone tracks: a faint groove.
    for (const hz of g.cfg.hazards || []) {
      ctx.strokeStyle = look.dark ? "rgba(255,255,255,0.08)" : "rgba(60,50,30,0.14)";
      ctx.lineWidth = 0.34;
      ctx.lineCap = "round";
      ctx.beginPath();
      hz.path.forEach((c, i) => {
        const [x, y] = cellXY(c);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
  }

  function drawThings(g, f) {
    const S = Math.ceil(cell * dpr);
    // Gates and keys.
    for (const gt of g.gates) {
      const [x, y] = cellXY(gt.cell);
      const k = KEY_LOOK[gt.colour];
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fillRect(x - 0.46, y - 0.4, 0.94, 0.9);
      ctx.fillStyle = k.b;
      for (const dx of [-0.3, -0.1, 0.1, 0.3]) ctx.fillRect(x + dx - 0.05, y - 0.45, 0.1, 0.9);
      ctx.fillStyle = k.a;
      ctx.fillRect(x - 0.45, y - 0.08, 0.9, 0.16);
      ctx.beginPath();
      ctx.arc(x, y, 0.16, 0, TAU);
      ctx.fill();
    }
    for (const key of g.keys) {
      const [x, y] = cellXY(key.cell);
      const bob = look.calm ? 0 : Math.sin(clock * 3 + key.cell) * 0.05;
      drawKey(ctx, x, y + bob, KEY_LOOK[key.colour]);
    }
    // Food: a gentle bob; honey blinks before it fades; morsels still flying are hidden until they land.
    const plum = sprite("plum", S, (b, s) => paintFruit(b, s, "plum"));
    for (const fd of g.food) {
      const land = arriving.get(fd.cell);
      if (land !== undefined && land > clock) continue;
      if (land !== undefined) arriving.delete(fd.cell);
      const [x, y] = cellXY(fd.cell);
      const bob = look.calm ? 0 : Math.sin(clock * 3.2 + fd.cell * 1.7) * 0.04;
      let alpha = 1;
      const ttl = (FOOD[fd.kind] || {}).ttl;
      if (ttl && g.time - fd.born > ttl - 2500) alpha = 0.45 + 0.55 * Math.abs(Math.cos(clock * 8));
      if (fd.n && fd.n !== g.orderNext) alpha = 0.5;
      ctx.globalAlpha = alpha;
      if (fd.kind === "morsel") {
        const col = morselColour.get(fd.cell) || FOOD_LOOK.morsel.b;
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath();
        ctx.ellipse(x + 0.04, y + 0.18, 0.2, 0.09, 0, 0, TAU);
        ctx.fill();
        const grad = ctx.createRadialGradient(x - 0.08, y - 0.1 + bob, 0.02, x, y + bob, 0.24);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.4, col);
        grad.addColorStop(1, col);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y + bob, 0.22, 0, TAU);
        ctx.fill();
      } else {
        const sp = fd.kind === "honey" ? sprite("honey", S, (b, s) => paintFruit(b, s, "honey")) : plum;
        if (sp) ctx.drawImage(sp, x - 0.5, y - 0.5 + bob, 1, 1);
        else {
          ctx.fillStyle = FOOD_LOOK.plum.a;
          ctx.beginPath();
          ctx.arc(x, y, 0.33, 0, TAU);
          ctx.fill();
        }
      }
      if (fd.n) {
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${0.42}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 0.08;
        ctx.strokeStyle = "#3b1460";
        ctx.strokeText(String(fd.n), x, y + 0.03 + bob);
        ctx.fillText(String(fd.n), x, y + 0.03 + bob);
        if (fd.n === g.orderNext && !look.calm) {
          ctx.strokeStyle = "rgba(255,255,255,0.8)";
          ctx.lineWidth = 0.05;
          ctx.beginPath();
          ctx.arc(x, y, 0.42 + 0.05 * Math.sin(clock * 5), 0, TAU);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    // Pick-ups, with a ring that shows how long each stays.
    for (const p of g.pickups) {
      const [x, y] = cellXY(p.cell);
      const sp = sprite(`pk-${p.kind}`, S, (b, s) => paintPickup(b, s, p.kind));
      const pulse = look.calm ? 1 : 1 + Math.sin(clock * 4) * 0.04;
      if (sp) ctx.drawImage(sp, x - 0.5 * pulse, y - 0.5 * pulse, pulse, pulse);
      const left = 1 - Math.min(1, (g.time - p.born) / PICKUP_TTL);
      ctx.strokeStyle = look.dark ? "rgba(255,255,255,0.7)" : "rgba(40,40,40,0.55)";
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(x, y, 0.5, -Math.PI / 2, -Math.PI / 2 + TAU * left);
      ctx.stroke();
    }
    // Rolling stones, rolling between cells.
    const stone = sprite("stone", S, paintStone);
    for (const hz of g.hazards) {
      const [ax, ay] = cellXY(hz.prev);
      const [bx, by] = cellXY(hz.cell);
      const x = ax + (bx - ax) * f;
      const y = ay + (by - ay) * f;
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(x + 0.08, y + 0.3, 0.36, 0.14, 0, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((hz.i + f * (hz.cell !== hz.prev ? hz.d : 0)) * 1.3);
      if (stone) ctx.drawImage(stone, -0.5, -0.5, 1, 1);
      ctx.restore();
    }
  }

  function drawOverlays(g) {
    // Portal rims over the snakes, so a body seems to sink into them.
    (g.cfg.portals || []).forEach(([a, b], i) => {
      for (const c of [a, b]) {
        const [x, y] = cellXY(c);
        const hue = i % 2 ? 175 : 275;
        ctx.strokeStyle = `hsl(${hue} 80% ${look.dark ? 70 : 55}%)`;
        ctx.lineWidth = 0.08;
        ctx.beginPath();
        ctx.arc(x, y, 0.42, 0, TAU);
        ctx.stroke();
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(look.calm ? 0 : clock * (i % 2 ? -2 : 2));
        ctx.strokeStyle = `hsla(${hue} 90% 85% / 0.8)`;
        ctx.lineWidth = 0.05;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.arc(0, 0, 0.28, (k * TAU) / 3, (k * TAU) / 3 + 1.1);
          ctx.stroke();
        }
        ctx.restore();
      }
    });
    // Food the lodestone pulls flies into the mouth.
    pulled = pulled.filter((p) => clock - p.at < 0.25);
    for (const p of pulled) {
      const k = (clock - p.at) / 0.25;
      const [ax, ay] = cellXY(p.from);
      const [bx, by] = cellXY(p.to);
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = FOOD_LOOK.plum.a;
      ctx.beginPath();
      ctx.arc(ax + (bx - ax) * k, ay + (by - ay) * k, 0.3 * (1 - k * 0.5), 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // ---- the snake

  function drawSnake(g, s, f) {
    const pieces = bodyPieces(g, s, s.held ? 1 : f, swingOf(g, s));
    const sm = samples(pieces);
    if (!sm.length) return;
    const sk = skinOf(s);
    const L = Math.max(0.5, sm[sm.length - 1].d);
    let alpha = 1;
    if (s.id === 0 && s.ghost > 0) alpha = 0.62 + 0.12 * Math.sin(clock * 6);
    // A gentle nudge when the grace step holds the snake back.
    let nudge = 0;
    if (s.id === 0 && clock - graceAt < 0.22) nudge = Math.sin(((clock - graceAt) / 0.22) * Math.PI) * 0.16;
    if (nudge) {
      const d = s.dir;
      sm[0] = Object.assign({}, sm[0], { x: sm[0].x + DX[d] * nudge, y: sm[0].y + DY[d] * nudge });
    }
    const bulges = (gulps.get(s.id) || []).map((t0) => (clock - t0) * 9).filter((d) => d < L + 0.5);
    gulps.set(
      s.id,
      (gulps.get(s.id) || []).filter((t0) => (clock - t0) * 9 < L + 0.5),
    );
    // An effect in play shows as a soft aura around the head.
    const aura = s.id === 0 ? effectGlow(g) : null;
    if (aura) {
      const pulse = look.calm ? 1 : 1 + 0.12 * Math.sin(clock * 6);
      const grad = ctx.createRadialGradient(sm[0].x, sm[0].y, 0.1, sm[0].x, sm[0].y, 1.5 * pulse);
      grad.addColorStop(0, aura);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sm[0].x, sm[0].y, 1.5 * pulse, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
    paintBody(sm, sk, L, bulges, null);
    paintHead(g, s, sm, sk);
    ctx.globalAlpha = 1;
  }

  function effectGlow(g) {
    if (g.fx.sunburst > g.time) return "rgba(255,210,60,0.7)";
    if (g.fx.chili > g.time) return "rgba(255,90,40,0.6)";
    if (g.fx.lodestone > g.time) return "rgba(230,70,90,0.5)";
    if (g.fx.sand > g.time) return "rgba(232,184,96,0.65)";
    return null;
  }

  /** Strokes the body: shadow, glow, outline, colour, shading, pattern and highlight, tapering to the tail. */
  function paintBody(sm, sk, L, bulges, glow) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Strokes the body between two distances from the head, with exact ends (so the chunks meet without gaps).
    const stroke = (from, to, width, style, off) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      let open = false;
      const put = (p, move) => {
        const o = off ? off(p) : null;
        const x = p.x + (o ? o[0] : 0);
        const y = p.y + (o ? o[1] : 0);
        if (move || !open) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        open = true;
      };
      const mix = (a, b, d) => {
        const k = (d - a.d) / (b.d - a.d || 1);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, nx: b.nx, ny: b.ny, d };
      };
      for (let i = 0; i < sm.length; i++) {
        const p = sm[i];
        const prev = i > 0 && !p.first ? sm[i - 1] : null;
        if (p.first) open = false;
        if (prev && prev.d < from && p.d > from) put(mix(prev, p, from), true);
        if (p.d >= from && p.d <= to) put(p, p.first);
        if (prev && prev.d < to && p.d > to) {
          if (open) put(mix(prev, p, to), false);
          open = false;
        } else if (p.d > to) open = false;
      }
      ctx.stroke();
    };
    // Chunks along the body: the even middle in one, the tapering tail in short pieces.
    const chunks = [];
    const taper = taperOf(L);
    const steps = sk.hue ? 12 : 1;
    const evenEnd = Math.max(0, L - taper);
    for (let i = 0; i < steps; i++) chunks.push([(evenEnd * i) / steps, (evenEnd * (i + 1)) / steps]);
    for (let d = evenEnd; d < L; d += 0.35) chunks.push([d, Math.min(L, d + 0.35)]);
    const colourAt = (d) => skinAt(sk, Math.min(1, d / Math.max(1, L)));
    // Shadow.
    stroke(0, L, 0.72, look.dark ? "rgba(0,0,0,0.4)" : "rgba(30,50,10,0.22)", () => [0.1, 0.17]);
    if (glow) stroke(0, L, 1.05, glow);
    for (const [a, b] of chunks) stroke(a, b, widthAt((a + b) / 2, L) + 0.1, colourAt((a + b) / 2).dark);
    for (const d of bulges) {
      const p = pointAt(sm, d);
      if (!p) continue;
      ctx.fillStyle = colourAt(d).dark;
      ctx.beginPath();
      ctx.arc(p.x, p.y, widthAt(d, L) * 0.66, 0, TAU);
      ctx.fill();
    }
    for (const [a, b] of chunks) stroke(a, b, widthAt((a + b) / 2, L), colourAt((a + b) / 2).base);
    for (const d of bulges) {
      const p = pointAt(sm, d);
      if (!p) continue;
      ctx.fillStyle = colourAt(d).base;
      ctx.beginPath();
      ctx.arc(p.x, p.y, widthAt(d, L) * 0.6, 0, TAU);
      ctx.fill();
    }
    // Shading on the far side from the light, then the pattern, then the highlight on the lit side.
    const side = (k) => (p) => {
      const dot = p.nx * LIGHT.x + p.ny * LIGHT.y;
      const s = dot >= 0 ? 1 : -1;
      return [p.nx * s * k, p.ny * s * k];
    };
    stroke(0.2, L * 0.9, 0.26, "rgba(0,0,0,0.16)", side(-0.18));
    paintPattern(sm, sk, L, colourAt);
    stroke(0.25, L * 0.82, 0.14, look.dark ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.5)", side(0.17));
  }

  function paintPattern(sm, sk, L, colourAt) {
    const mark = sk.mark;
    ctx.fillStyle = mark;
    ctx.strokeStyle = mark;
    if (sk.pattern === "stripe") {
      ctx.globalAlpha *= 0.8;
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      let open = false;
      for (const p of sm) {
        if (p.d < 0.7 || p.d > L - 0.6) {
          open = false;
          continue;
        }
        if (!open || p.first) {
          ctx.moveTo(p.x, p.y);
          open = true;
        } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.globalAlpha /= 0.8;
      return;
    }
    const gap = sk.pattern === "spots" ? 0.45 : sk.pattern === "diamond" ? 0.8 : 0.7;
    let k = 0;
    for (let d = 0.9; d < L - 0.4; d += gap, k++) {
      const p = pointAt(sm, d);
      if (!p) continue;
      const w = widthAt(d, L);
      if (sk.pattern === "bands") {
        ctx.lineWidth = 0.12;
        ctx.beginPath();
        ctx.moveTo(p.x - p.nx * w * 0.44, p.y - p.ny * w * 0.44);
        ctx.lineTo(p.x + p.nx * w * 0.44, p.y + p.ny * w * 0.44);
        ctx.stroke();
      } else if (sk.pattern === "spots") {
        const s = k % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.arc(p.x + p.nx * w * 0.2 * s, p.y + p.ny * w * 0.2 * s, w * 0.11, 0, TAU);
        ctx.fill();
      } else if (sk.pattern === "diamond") {
        const r = w * 0.22;
        ctx.beginPath();
        ctx.moveTo(p.x + p.tx * r, p.y + p.ty * r);
        ctx.lineTo(p.x + p.nx * r * 0.8, p.y + p.ny * r * 0.8);
        ctx.lineTo(p.x - p.tx * r, p.y - p.ty * r);
        ctx.lineTo(p.x - p.nx * r * 0.8, p.y - p.ny * r * 0.8);
        ctx.closePath();
        ctx.fill();
      }
    }
    void colourAt;
  }

  function paintHead(g, s, sm, sk) {
    const p = sm[0];
    const fx = p.tx;
    const fy = p.ty;
    const nx = -fy;
    const ny = fx;
    const hx = p.x + fx * 0.04;
    const hy = p.y + fy * 0.04;
    const col = skinAt(sk, 0);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(Math.atan2(fy, fx));
    ctx.fillStyle = col.dark;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.5, 0.45, 0, 0, TAU);
    ctx.fill();
    const grad = ctx.createRadialGradient(-0.12, -0.16, 0.04, 0, 0, 0.5);
    grad.addColorStop(0, col.light);
    grad.addColorStop(0.55, col.base);
    grad.addColorStop(1, col.base);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.45, 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    // The tongue flicks when food is near.
    const target = lookTarget(g, s);
    if (target && target.dist < 3.2 && !look.calm && Math.sin(clock * 9 + s.id) > 0.55) {
      ctx.strokeStyle = "#d8344a";
      ctx.lineWidth = 0.05;
      const tx = hx + fx * 0.45;
      const ty = hy + fy * 0.45;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + fx * 0.25, ty + fy * 0.25);
      ctx.lineTo(tx + fx * 0.36 + nx * 0.07, ty + fy * 0.36 + ny * 0.07);
      ctx.moveTo(tx + fx * 0.25, ty + fy * 0.25);
      ctx.lineTo(tx + fx * 0.36 - nx * 0.07, ty + fy * 0.36 - ny * 0.07);
      ctx.stroke();
    }
    // Eyes that look at the food (or ahead), blinking now and then.
    const blink = !look.calm && (clock + s.id * 1.3) % 3.7 < 0.12;
    let lx = fx;
    let ly = fy;
    if (target) {
      const len = Math.hypot(target.x - hx, target.y - hy) || 1;
      lx = (target.x - hx) / len;
      ly = (target.y - hy) / len;
    }
    for (const side of [-1, 1]) {
      const ex = hx + fx * 0.14 + nx * side * 0.21;
      const ey = hy + fy * 0.14 + ny * side * 0.21;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      if (blink) ctx.ellipse(ex, ey, 0.13, 0.03, Math.atan2(fy, fx) + Math.PI / 2, 0, TAU);
      else ctx.arc(ex, ey, 0.13, 0, TAU);
      ctx.fill();
      if (blink) continue;
      ctx.fillStyle = sk.eye;
      ctx.beginPath();
      const pr = s.kind === "coward" ? 0.05 : 0.07;
      ctx.arc(ex + lx * 0.05, ey + ly * 0.05, pr, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(ex + lx * 0.05 - 0.025, ey + ly * 0.05 - 0.03, 0.022, 0, TAU);
      ctx.fill();
      // Brows: each temperament has its own look.
      if (s.kind === "hunter" || s.kind === "coward" || s.kind === "wanderer") {
        ctx.strokeStyle = col.dark;
        ctx.lineWidth = 0.05;
        const tilt = s.kind === "hunter" ? 0.09 : s.kind === "coward" ? -0.09 : 0;
        const bx = ex + fx * 0.11;
        const by = ey + fy * 0.11;
        ctx.beginPath();
        ctx.moveTo(bx - nx * side * 0.1 - fx * tilt, by - ny * side * 0.1 - fy * tilt);
        ctx.lineTo(bx + nx * side * 0.1 + fx * tilt, by + ny * side * 0.1 + fy * tilt);
        ctx.stroke();
      }
    }
    if (s.kind === "hoarder") {
      ctx.fillStyle = "rgba(255,140,160,0.5)";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(hx - fx * 0.08 + nx * side * 0.3, hy - fy * 0.08 + ny * side * 0.3, 0.08, 0, TAU);
        ctx.fill();
      }
    }
  }

  function lookTarget(g, s) {
    const [hx, hy] = cellXY(s.body[0]);
    let best = null;
    for (const fd of g.food) {
      if (fd.n && fd.n !== g.orderNext) continue;
      const [x, y] = cellXY(fd.cell);
      const dist = Math.abs(x - hx) + Math.abs(y - hy);
      if (!best || dist < best.dist) best = { x, y, dist };
    }
    if (best && best.dist > 12) return null;
    return best;
  }

  // ---- effects

  function drawEffects(g, dt) {
    let running = false;
    const keep = [];
    for (const e of effects) {
      const t = clock - e.t0;
      if (t > e.dur) {
        if (e.kind === "crash" && !e.broken) breakApart(e);
        continue;
      }
      keep.push(e);
      if (t < 0) {
        running = true;
        continue;
      }
      running = true;
      const k = t / e.dur;
      if (e.kind === "crash") {
        if (t < RIPPLE_S) {
          // The ripple: a wave runs down the body from the head and fades.
          const amp = 0.22 * (1 - t / RIPPLE_S);
          const sm = e.sm.map((p) => {
            const off = amp * Math.sin(p.d * 2.6 - t * 30) * Math.exp(-p.d * 0.08);
            return Object.assign({}, p, { x: p.x + p.nx * off, y: p.y + p.ny * off });
          });
          ctx.globalAlpha = 1;
          paintBody(sm, e.look, e.L, [], "rgba(255,60,40,0.35)");
        } else if (!e.broken) breakApart(e);
      } else if (e.kind === "fade") {
        ctx.globalAlpha = 1 - k;
        paintBody(e.sm, e.look, e.L, [], null);
        ctx.globalAlpha = 1;
      } else if (e.kind === "pellet") {
        const kk = Math.min(1, t / (e.land - e.t0));
        const x = e.fx + (e.tx - e.fx) * kk;
        const y = e.fy + (e.ty - e.fy) * kk - Math.sin(kk * Math.PI) * 1.4;
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath();
        ctx.ellipse(e.fx + (e.tx - e.fx) * kk, e.fy + (e.ty - e.fy) * kk + 0.18, 0.16, 0.07, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = e.colour;
        ctx.beginPath();
        ctx.arc(x, y, 0.24, 0, TAU);
        ctx.fill();
        if (kk >= 1 && !e.landed) {
          e.landed = true;
          parts.push({
            x: e.tx,
            y: e.ty,
            vx: 0,
            vy: 0,
            g: 0,
            life: 0,
            max: 0.25,
            r: 0.15,
            colour: "#ffffff",
            kind: "ring",
          });
        }
      } else if (e.kind === "flash") {
        const sm = samples(bodyPieces({ cfg: g.cfg, k: g.k }, { body: e.body, prev: e.body, moved: 0 }, 1));
        ctx.globalAlpha = 1 - k;
        paintBody(
          sm,
          { ...e.look, base: "#ffffff", dark: e.look.base },
          Math.max(0.5, e.body.length - 1),
          [],
          "rgba(255,255,255,0.6)",
        );
        ctx.globalAlpha = 1;
      } else if (e.kind === "gate") {
        const [x, y] = cellXY(e.cell);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = KEY_LOOK[e.colour].b;
        for (const dx of [-0.3, -0.1, 0.1, 0.3]) ctx.fillRect(x + dx - 0.05, y - 0.45 - k * 0.8, 0.1, 0.9);
        ctx.globalAlpha = 1;
      } else if (e.kind === "rays") {
        const [x, y] = cellXY(e.cell);
        ctx.strokeStyle = `rgba(255,220,100,${1 - k})`;
        ctx.lineWidth = 0.1;
        ctx.beginPath();
        ctx.arc(x, y, 0.4 + k * 2.2, 0, TAU);
        ctx.stroke();
      } else if (e.kind === "shed") {
        ctx.globalAlpha = 0.6 * (1 - k);
        ctx.strokeStyle = e.look.light;
        ctx.lineWidth = 0.06;
        ctx.setLineDash([0.12, 0.1]);
        for (const c of e.cells) {
          const [x, y] = cellXY(c);
          ctx.beginPath();
          ctx.arc(x, y + k * 0.3, 0.34, 0, TAU);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
    }
    effects = keep;
    void dt;
    return running;
  }

  /** The body breaks into pieces that scatter and fall away. */
  function breakApart(e) {
    e.broken = true;
    const step = 0.6;
    for (let d = 0; d < e.L + 0.3; d += step) {
      const p = pointAt(e.sm, Math.min(d, e.L - 0.01)) || e.sm[e.sm.length - 1];
      const col = skinAt(e.look, Math.min(1, d / Math.max(1, e.L)));
      const a = rnd() * TAU;
      const v = 1 + rnd() * 3;
      parts.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * v + (p.nx || 0) * 0.8,
        vy: Math.sin(a) * v - 2,
        g: 7,
        life: 0,
        max: 0.75 + rnd() * 0.25,
        r: widthAt(d, e.L) * 0.5,
        colour: col.base,
        edge: col.dark,
        kind: "chunk",
        spin: rnd() * TAU,
      });
    }
  }

  function drawParticles(dt) {
    let n = 0;
    for (const p of parts) {
      p.life += dt;
      if (p.life >= p.max) continue;
      parts[n++] = p;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 1.5;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.max(0, 1 - k);
      if (p.kind === "ring") {
        ctx.strokeStyle = p.colour;
        ctx.lineWidth = p.wide ? 0.16 * (1 - k) + 0.03 : 0.06;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + k * (p.wide ? 2.4 : 0.9), 0, TAU);
        ctx.stroke();
      } else if (p.kind === "text") {
        // A short pop on arrival, then it floats up and fades.
        const pop = p.outline ? Math.min(1, 0.6 + p.life * 6) : 1;
        ctx.font = `850 ${p.r * pop}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (p.outline) {
          ctx.lineWidth = p.r * 0.16;
          ctx.strokeStyle = "rgba(40,20,0,0.75)";
          ctx.strokeText(p.text, p.x, p.y);
        }
        ctx.fillStyle = p.colour;
        ctx.fillText(p.text, p.x, p.y);
      } else if (p.kind === "chunk") {
        const s = p.r * (1 - k * 0.6);
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath();
        ctx.arc(p.x + 0.1 + k * 0.3, p.y + 0.2 + k * 0.5, s, 0, TAU);
        ctx.fill();
        ctx.fillStyle = p.edge;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s + 0.04, 0, TAU);
        ctx.fill();
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.fill();
      } else if (p.kind === "petal") {
        ctx.fillStyle = p.colour;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin + p.life * 3);
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.12, 0.06, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === "puff") {
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.6 + k), 0, TAU);
        ctx.fill();
      } else if (p.kind === "star") {
        ctx.fillStyle = p.colour;
        const s = p.r * (1.4 - k);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 2);
        ctx.lineTo(p.x + s * 0.6, p.y);
        ctx.lineTo(p.x, p.y + s * 2);
        ctx.lineTo(p.x - s * 0.6, p.y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 - k * 0.5), 0, TAU);
        ctx.fill();
      }
    }
    parts.length = n;
    ctx.globalAlpha = 1;
  }

  function drawMinimap(g) {
    const { w, h } = g.cfg;
    const mw = Math.min(96, cssW * 0.24);
    const k = mw / w;
    const mh = h * k;
    const x0 = cssW - mw - 10;
    const y0 = 10;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = look.dark ? "rgba(10,20,14,0.7)" : "rgba(255,255,255,0.72)";
    roundRect(ctx, x0 - 4, y0 - 4, mw + 8, mh + 8, 8);
    ctx.fill();
    ctx.fillStyle = look.dark ? "rgba(255,255,255,0.25)" : "rgba(0,0,0,0.25)";
    for (const c of g.cfg.walls) ctx.fillRect(x0 + (c % w) * k, y0 + ((c / w) | 0) * k, k, k);
    for (const s of g.snakes) {
      if (!s.alive) continue;
      ctx.fillStyle = s.id === 0 ? (look.dark ? "#ffffff" : "#1b2b12") : skinOf(s).base;
      for (let i = 0; i < s.body.length; i += 2) {
        const c = s.body[i];
        ctx.fillRect(x0 + (c % w) * k, y0 + ((c / w) | 0) * k, Math.max(1.5, k), Math.max(1.5, k));
      }
    }
    // The window the player sees.
    ctx.strokeStyle = look.dark ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + (-originX / cell) * k, y0 + (-originY / cell) * k, (cssW / cell) * k, (cssH / cell) * k);
  }

  return {
    layout,
    setGame,
    setLook,
    sync,
    /**
     * An early turn (the clock's turn): the step was taken again with it. Its new events start their effects, and
     * the player's head swings round from where it was drawn until the step ends.
     */
    retake(g, events, texts, turn) {
      if (g !== game) return;
      swing = { id: 0, tick: g.tick, from: turn.from, at: turn.at };
      sync(g, events, texts, true);
    },
    draw,
    /** Ends every effect at once (a tap, or calm effects). */
    skip() {
      for (const e of effects) if (e.kind === "crash" && !e.broken) e.broken = true;
      effects = [];
      parts.length = 0;
      arriving.clear();
      shake = 0;
      pulled = [];
    },
    busy() {
      return effects.length > 0 || parts.length > 0 || shake > 0;
    },
    /** Hidden morsels still in flight. */
    arrivingCells() {
      return Array.from(arriving.keys());
    },
    /** The effects running now: their kind, when they end, and where a flying morsel lands (board units). */
    effectsNow() {
      return effects.map((e) => ({ kind: e.kind, ends: e.t0 + e.dur, tx: e.tx, ty: e.ty }));
    },
    get clock() {
      return clock;
    },
    get cell() {
      return cell;
    },
  };
}

function paintFruit(b, S, kind) {
  const f = FOOD_LOOK[kind] || FOOD_LOOK.plum;
  const r = S * 0.37;
  const cx = S / 2;
  const cy = S / 2 + S * 0.04;
  b.fillStyle = "rgba(0,0,0,0.22)";
  b.beginPath();
  b.ellipse(cx + S * 0.05, cy + r * 0.75, r * 0.9, r * 0.38, 0, 0, TAU);
  b.fill();
  if (kind === "honey") {
    const grad = b.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    grad.addColorStop(0, "#fff3c4");
    grad.addColorStop(0.5, f.a);
    grad.addColorStop(1, f.b);
    b.fillStyle = grad;
    b.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      b.lineTo(cx + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r * 1.05);
    }
    b.closePath();
    b.fill();
    b.strokeStyle = "rgba(120,60,0,0.45)";
    b.lineWidth = S * 0.03;
    b.stroke();
    b.fillStyle = "rgba(255,255,255,0.7)";
    b.beginPath();
    b.ellipse(cx - r * 0.35, cy - r * 0.4, r * 0.28, r * 0.14, -0.6, 0, TAU);
    b.fill();
    return;
  }
  const grad = b.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05);
  grad.addColorStop(0, kind === "morsel" ? "#ffffff" : "#d9a6ff");
  grad.addColorStop(0.45, f.a);
  grad.addColorStop(1, f.b);
  b.fillStyle = grad;
  b.beginPath();
  b.arc(cx, cy, kind === "morsel" ? r * 0.7 : r, 0, TAU);
  b.fill();
  if (kind === "plum") {
    b.strokeStyle = "rgba(60,20,90,0.35)";
    b.lineWidth = S * 0.025;
    b.beginPath();
    b.arc(cx + r * 0.1, cy, r * 0.75, -1.2, 1.2);
    b.stroke();
    b.fillStyle = f.leaf;
    b.beginPath();
    b.ellipse(cx + r * 0.35, cy - r * 1.0, r * 0.42, r * 0.2, -0.5, 0, TAU);
    b.fill();
    b.strokeStyle = "#5a3a1a";
    b.lineWidth = S * 0.03;
    b.beginPath();
    b.moveTo(cx, cy - r * 0.8);
    b.lineTo(cx + r * 0.08, cy - r * 1.2);
    b.stroke();
  }
  b.fillStyle = "rgba(255,255,255,0.75)";
  b.beginPath();
  b.ellipse(cx - r * 0.35, cy - r * 0.38, r * 0.22, r * 0.13, -0.7, 0, TAU);
  b.fill();
}

function paintPickup(b, S, kind) {
  const cx = S / 2;
  const cy = S / 2;
  const r = S * 0.42;
  const hues = {
    sand: "#e8b860",
    feather: "#9fd8f0",
    lodestone: "#e06a6a",
    moult: "#b9d98a",
    sunburst: "#ffcf3a",
    chili: "#ff6a3d",
    egg: "#c8b4f0",
  };
  const base = hues[kind] || "#ddd";
  b.fillStyle = "rgba(0,0,0,0.2)";
  roundRect(b, cx - r + S * 0.04, cy - r + S * 0.07, r * 2, r * 2, r * 0.45);
  b.fill();
  const grad = b.createLinearGradient(0, cy - r, 0, cy + r);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(1, base);
  b.fillStyle = grad;
  roundRect(b, cx - r, cy - r, r * 2, r * 2, r * 0.45);
  b.fill();
  b.strokeStyle = "rgba(0,0,0,0.25)";
  b.lineWidth = S * 0.03;
  b.stroke();
  b.save();
  b.translate(cx, cy);
  b.scale(S / 100, S / 100);
  b.lineCap = "round";
  b.lineJoin = "round";
  drawIcon(b, kind);
  b.restore();
}

/** A legend icon (food or pick-up) on a small canvas. */
export function legendIcon(canvas, kind) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const S = Math.round(32 * dpr);
  canvas.width = canvas.height = S;
  const b = canvas.getContext("2d");
  if (!b) return;
  if (kind in FOOD_LOOK) paintFruit(b, S, kind);
  else paintPickup(b, S, kind);
}

export function roundRect(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

function drawKey(c, x, y, k) {
  c.fillStyle = "rgba(0,0,0,0.2)";
  c.beginPath();
  c.ellipse(x + 0.04, y + 0.32, 0.26, 0.08, 0, 0, TAU);
  c.fill();
  c.fillStyle = k.b;
  c.beginPath();
  c.arc(x - 0.14, y, 0.19, 0, TAU);
  c.fill();
  c.fillRect(x - 0.02, y - 0.05, 0.38, 0.1);
  c.fillRect(x + 0.22, y, 0.07, 0.16);
  c.fillRect(x + 0.08, y, 0.07, 0.12);
  c.fillStyle = k.a;
  c.beginPath();
  c.arc(x - 0.15, y - 0.02, 0.15, 0, TAU);
  c.fill();
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.beginPath();
  c.arc(x - 0.15, y - 0.02, 0.06, 0, TAU);
  c.fill();
}

/** The pick-ups' icons in a 100 × 100 box around (0, 0). */
export function drawIcon(b, kind) {
  b.lineWidth = 7;
  b.strokeStyle = "#3a2a1a";
  b.fillStyle = "#3a2a1a";
  if (kind === "sand") {
    b.beginPath();
    b.moveTo(-18, -26);
    b.lineTo(18, -26);
    b.lineTo(0, 0);
    b.lineTo(18, 26);
    b.lineTo(-18, 26);
    b.lineTo(0, 0);
    b.closePath();
    b.stroke();
    b.fillStyle = "#c98a2a";
    b.beginPath();
    b.moveTo(-10, 20);
    b.lineTo(10, 20);
    b.lineTo(0, 8);
    b.fill();
  } else if (kind === "feather") {
    b.beginPath();
    b.moveTo(-20, 26);
    b.quadraticCurveTo(-10, -20, 22, -28);
    b.quadraticCurveTo(14, 10, -20, 26);
    b.fillStyle = "#ffffff";
    b.fill();
    b.stroke();
    b.beginPath();
    b.moveTo(-24, 30);
    b.lineTo(14, -16);
    b.stroke();
  } else if (kind === "lodestone") {
    b.lineWidth = 12;
    b.strokeStyle = "#b8282a";
    b.beginPath();
    b.arc(0, -2, 18, Math.PI, 0);
    b.moveTo(-18, -2);
    b.lineTo(-18, 20);
    b.moveTo(18, -2);
    b.lineTo(18, 20);
    b.stroke();
    b.fillStyle = "#e8e8e8";
    b.fillRect(-24, 16, 12, 10);
    b.fillRect(12, 16, 12, 10);
  } else if (kind === "moult") {
    b.beginPath();
    for (let a = 0; a < 12; a += 0.2) {
      const r = 4 + a * 2.2;
      b.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    b.stroke();
  } else if (kind === "sunburst") {
    b.fillStyle = "#e08a00";
    b.beginPath();
    b.arc(0, 0, 13, 0, TAU);
    b.fill();
    b.strokeStyle = "#e08a00";
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.beginPath();
      b.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
      b.lineTo(Math.cos(a) * 30, Math.sin(a) * 30);
      b.stroke();
    }
    b.fillStyle = "#ffffff";
    b.font = "700 16px system-ui, sans-serif";
    b.textAlign = "center";
    b.textBaseline = "middle";
    b.fillText("2", 0, 1);
  } else if (kind === "chili") {
    b.fillStyle = "#d8201a";
    b.beginPath();
    b.moveTo(-16, -14);
    b.quadraticCurveTo(26, -18, 18, 28);
    b.quadraticCurveTo(0, 0, -16, -14);
    b.fill();
    b.strokeStyle = "#3d8a2a";
    b.beginPath();
    b.moveTo(-16, -14);
    b.lineTo(-24, -26);
    b.stroke();
  } else if (kind === "egg") {
    b.fillStyle = "#fffaf0";
    b.beginPath();
    b.ellipse(0, 3, 19, 25, 0, 0, TAU);
    b.fill();
    b.stroke();
    b.fillStyle = "#8a5cc4";
    for (const [x, y] of [
      [-6, -6],
      [7, 4],
      [-3, 14],
      [8, -14],
    ]) {
      b.beginPath();
      b.arc(x, y, 3.5, 0, TAU);
      b.fill();
    }
  }
}

export { opposite };
