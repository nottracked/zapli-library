// Draws the field on the canvas, every frame: the world's living backdrop and the frosted shelf under the line, the
// ceiling, the line, the bubbles (each on its halo, with a glint where the light of the moment falls), the shot in the
// air with its trail, the aim line with its bounces and the circle where the shot will stop, the launcher with its
// charge ring and the waiting bubble, and the effects the game's events start: pops near the shot first, each a burst
// of droplets and a ring that nudges the bubbles around it; clusters cut loose that tumble, bounce off the walls and
// the floor and burst; a field that lowers into place at the start and slides down when the ceiling comes down or a
// row comes in; points that float up and banners. A big moment (many bubbles in one shot) slows the effects for a
// beat and sends a sweep of light across the field; a cleared field sends the shots left raining down. Everything
// here only shows what the game has already decided. "Calm" effects keep the pictures and leave out the shaking,
// the slow motion, the sweeps and most particles.

import * as H from "../game/hex.mjs";
import * as G from "../game/game.mjs";
import { isColour, PEBBLE, PRISM, RIPPLE } from "../game/rules.mjs";
import { createSprites, tone, alpha } from "./sprites.mjs";
import { createBackdrop } from "./backdrop.mjs";

const TAU = Math.PI * 2;

/** A shot that pops and drops at least this many bubbles is a big moment: slow motion and a sweep of light. */
export const BIG = 10;
/** The slow-motion beat, in real seconds: down to SLOW_RATE, held, then back up. */
export const SLOW_TIME = 0.85;
const SLOW_RATE = 0.3;

const LOOKS = {
  light: {
    ceil: ["rgba(255, 255, 255, 0.9)", "rgba(226, 232, 245, 0.95)"],
    ink: "#1B2340",
    ink2: "rgba(27, 35, 64, 0.62)",
    line: "rgba(27, 35, 64, 0.32)",
    plate: ["#FFFFFF", "#D3DCEC"],
    metal: ["#FFFFFF", "#9AA8C4"],
    track: "rgba(27, 35, 64, 0.14)",
    shelf: ["rgba(255, 255, 255, 0.55)", "rgba(255, 255, 255, 0.78)"],
    shelfEdge: "rgba(255, 255, 255, 0.95)",
    card: "rgba(255, 255, 255, 0.9)",
    veil: "rgba(240, 244, 251, 0.5)",
    outline: "rgba(255, 255, 255, 0.92)",
    pool: 0.2,
  },
  dark: {
    ceil: ["rgba(26, 32, 60, 0.92)", "rgba(44, 54, 94, 0.95)"],
    ink: "#EEF2FF",
    ink2: "rgba(238, 242, 255, 0.68)",
    line: "rgba(238, 242, 255, 0.34)",
    plate: ["#34406A", "#12182E"],
    metal: ["#8C9CC8", "#2A3354"],
    track: "rgba(238, 242, 255, 0.16)",
    shelf: ["rgba(6, 10, 24, 0.38)", "rgba(6, 10, 24, 0.62)"],
    shelfEdge: "rgba(160, 190, 255, 0.35)",
    card: "rgba(20, 27, 52, 0.9)",
    veil: "rgba(5, 8, 18, 0.5)",
    outline: "rgba(9, 13, 28, 0.85)",
    pool: 0.38,
  },
};

const TINTS = {
  dawn: ["255, 138, 100", "255, 196, 120"],
  lagoon: ["40, 196, 182", "90, 168, 255"],
  meadow: ["118, 200, 82", "248, 208, 92"],
  dusk: ["166, 139, 255", "255, 128, 170"],
  aurora: ["63, 224, 176", "122, 92, 255"],
  daily: ["240, 110, 180", "255, 178, 92"],
  endless: ["80, 150, 255", "63, 224, 176"],
};

const CORAL = "#E8503C";
const GOLD = "#FFC93C";

/** Ease out with a small overshoot: lands, goes a touch past and settles. */
export function backOut(k) {
  const c = 1.6;
  const u = k - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

/** How fast the effects run `t` real seconds into the slow-motion beat (1 = normal speed). */
export function slowRate(t) {
  if (t < 0 || t >= SLOW_TIME) return 1;
  if (t < 0.1) return 1 - (1 - SLOW_RATE) * (t / 0.1);
  if (t < 0.5) return SLOW_RATE;
  return SLOW_RATE + (1 - SLOW_RATE) * ((t - 0.5) / (SLOW_TIME - 0.5));
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const backdrop = createBackdrop();
  let S = 1;
  let look = LOOKS.light;
  let dark = false;
  let scene = "dawn";
  let tint = TINTS.dawn;
  let calm = false;
  let marks = true;
  let clock = 0;
  let sounder = null;
  let fx = fresh();

  function fresh() {
    return {
      pops: [],
      bits: [],
      drops: [],
      rain: [],
      rings: [],
      floats: [],
      jiggle: new Map(),
      settle: null,
      slide: 0,
      shake: 0,
      load: 1,
      swap: 1,
      award: 0,
      banner: null,
      motes: [],
      overT: 0,
      intro: null,
      slow: null,
      sweep: null,
      flash: 0,
      recoil: 0,
      energy: 0,
      lean: 0,
    };
  }

  function resize(cssW, cssH, dpr) {
    const pw = Math.max(1, Math.round(cssW * dpr));
    const ph = Math.max(1, Math.round(cssH * dpr));
    const changed = canvas.width !== pw || canvas.height !== ph;
    if (changed) {
      canvas.width = pw;
      canvas.height = ph;
    }
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    const next = pw / H.W;
    if (next !== S || changed) {
      S = next;
      sprites.clear();
      backdrop.clear();
      byKind.clear();
      halos.clear();
    }
    return changed;
  }

  function setLook(isDark) {
    if (dark === isDark) return;
    dark = isDark;
    look = isDark ? LOOKS.dark : LOOKS.light;
    halos.clear();
  }

  function setTint(key) {
    scene = TINTS[key] ? key : "dawn";
    tint = TINTS[scene];
  }

  function setCalm(v) {
    calm = Boolean(v);
  }

  function setMarks(v) {
    if (marks !== Boolean(v)) {
      sprites.clear();
      byKind.clear();
      halos.clear();
    }
    marks = Boolean(v);
  }

  /** Who plays the renderer's own sounds (a cluster knocking on a wall, a drop splashing): fn(name, data). */
  function setSounder(fn) {
    sounder = fn;
  }

  const sound = (name, data) => {
    if (sounder) sounder(name, data);
  };

  // The pictures of each kind at the current size, looked up without building a key every time.
  const byKind = new Map();
  const halos = new Map();
  let glintOff = [-0.3 * H.R, -0.42 * H.R];

  function bubble(kind, x, y, scale = 1) {
    let img = byKind.get(kind);
    if (!img) {
      img = sprites.get(kind, H.R * S, marks);
      byKind.set(kind, img);
    }
    const side = (img.width / S) * scale;
    ctx.drawImage(img, x - side / 2, y - side / 2, side, side);
  }

  function halo(kind, x, y, scale = 1) {
    let img = halos.get(kind);
    if (!img) {
      img = sprites.halo(kind, H.R * S, dark);
      halos.set(kind, img);
    }
    const side = (img.width / S) * scale;
    ctx.drawImage(img, x - side / 2, y - side / 2, side, side);
  }

  function glint(kind, x, y, scale = 1) {
    if (kind === PEBBLE) return;
    const img = sprites.glint(H.R * S);
    const side = (img.width / S) * scale;
    ctx.drawImage(img, x + glintOff[0] * scale - side / 2, y + glintOff[1] * scale - side / 2, side, side);
  }

  /** A whole bubble: halo, body and glint. */
  function full(kind, x, y, scale = 1) {
    halo(kind, x, y, scale);
    bubble(kind, x, y, scale);
    glint(kind, x, y, scale);
  }

  /** A bubble turned by `a` (a falling one tumbles: its mark turns, its glint stays where the light is). */
  function turned(kind, x, y, a, scale = 1) {
    halo(kind, x, y, scale);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    bubble(kind, 0, 0, scale);
    ctx.restore();
    glint(kind, x, y, scale);
  }

  // ---- events from the game

  function event(ev, g, labels) {
    switch (ev.type) {
      case "shoot":
        fx.recoil = 1;
        if (!calm)
          fx.rings.push({
            x: H.SHOOT_X,
            y: H.SHOOT_Y - 6,
            r0: 10,
            r1: 34,
            t: 0,
            dur: 0.22,
            col: tone(ev.kind).light,
            w: 3,
          });
        break;
      case "swap":
        fx.swap = 0;
        break;
      case "bounce":
        fx.rings.push({ x: ev.x, y: ev.y, r0: 2, r1: 14, t: 0, dur: 0.24, col: look.ink2, w: 1.5 });
        if (!calm) sparkle(ev.x, ev.y, "#FFFFFF", 4, 120);
        break;
      case "land": {
        fx.settle = { r: ev.r, c: ev.c, t: 0 };
        fx.load = 0;
        if (!calm && ev.popped + ev.fell >= BIG) bigMoment();
        if (calm) break;
        for (const [r, c, d] of H.within(g.shift, ev.r, ev.c, 2)) {
          if (!d) continue;
          const dx = H.cellX(g.shift, r, c) - ev.x;
          const dy = H.cellY(g.top, r) - ev.y;
          const len = Math.hypot(dx, dy) || 1;
          const a = (d === 1 ? 2.8 : 1.3) * (ev.popped ? 0.5 : 1);
          fx.jiggle.set(H.key(r, c), { ax: (dx / len) * a, ay: (dy / len) * a, t: 0.001 });
        }
        break;
      }
      case "pop": {
        const n = ev.cells.length;
        for (const p of ev.cells) {
          fx.pops.push({ x: p.x, y: p.y, kind: p.kind, delay: p.d * (calm ? 0.02 : 0.035), wait: p.d * 0.035, t: 0 });
        }
        for (const b of ev.bursts) {
          fx.rings.push({ x: b.x, y: b.y, r0: 6, r1: H.D * 1.8, t: -b.d * 0.035, dur: 0.42, col: GOLD, w: 4 });
        }
        if (ev.ripple) {
          for (let i = 0; i < 3; i++) {
            fx.rings.push({
              x: ev.x,
              y: ev.y,
              r0: 8,
              r1: H.D * 2.6,
              t: -i * 0.08,
              dur: 0.55,
              col: tone(RIPPLE).light,
              w: 3,
            });
          }
        }
        // The shock: bubbles around the pop are pushed away and spring back, harder the bigger the group.
        if (!calm) {
          const reach = H.R * (5 + Math.min(6, n * 0.4));
          const strength = Math.min(6, 1.4 + n * 0.35);
          for (let r = 0; r < g.rows.length; r++) {
            const y = H.cellY(g.top, r);
            if (Math.abs(y - ev.y) > reach) continue;
            for (let c = 0; c < g.rows[r].length; c++) {
              if (g.rows[r][c] === null) continue;
              const x = H.cellX(g.shift, r, c);
              const dx = x - ev.x;
              const dy = y - ev.y;
              const d = Math.hypot(dx, dy) || 1;
              if (d > reach) continue;
              const a = strength * (1 - d / reach);
              fx.jiggle.set(H.key(r, c), { ax: (dx / d) * a, ay: (dy / d) * a, t: -d / 700, shock: true });
            }
          }
        }
        fx.energy = Math.min(1, fx.energy + 0.12 + n * 0.05);
        if (ev.bursts.length || ev.ripple || n >= 8) fx.shake = Math.max(fx.shake, Math.min(6, 2 + n * 0.25));
        break;
      }
      case "fall":
        for (const p of ev.cells) {
          fx.drops.push({
            x: p.x,
            y: p.y,
            kind: p.kind,
            vx: (Math.random() - 0.5) * 80,
            vy: -40 - Math.random() * 90,
            a: 0,
            va: (Math.random() - 0.5) * 5,
            delay: Math.random() * 0.08 + 0.07,
            hold: 0,
            bounces: 0,
          });
        }
        fx.energy = Math.min(1, fx.energy + ev.cells.length * 0.05);
        if (ev.cells.length >= 6) fx.shake = Math.max(fx.shake, 3);
        break;
      case "score": {
        const big = ev.points >= 300;
        fx.floats.push({
          x: ev.x,
          y: ev.y - 10,
          text: `+${ev.points}`,
          t: 0,
          size: big ? 21 : 15,
          col: look.ink,
          gold: big,
        });
        if (g.streak >= 2 && labels && labels.run) {
          const mult = Math.min(3, 1 + 0.25 * (g.streak - 1));
          fx.floats.push({ x: ev.x, y: ev.y + 12, text: labels.run(mult), t: -0.1, size: 12, col: look.ink2 });
        }
        break;
      }
      case "miss":
        fx.rings.push({ x: ev.x, y: ev.y, r0: H.R, r1: H.R * 1.6, t: 0, dur: 0.25, col: look.ink2, w: 1.5 });
        break;
      case "ceiling":
      case "push":
        fx.slide += H.ROW_H;
        fx.jiggle.clear();
        fx.settle = null;
        if (ev.type === "ceiling") fx.shake = Math.max(fx.shake, 5);
        break;
      case "award":
        fx.award = 1;
        if (labels && labels.award) {
          fx.floats.push({
            x: H.SHOOT_X,
            y: H.SHOOT_Y - 40,
            text: labels.award(ev.kind),
            t: 0,
            size: 14,
            col: look.ink,
          });
        }
        if (!calm) sparkle(H.SHOOT_X, H.SHOOT_Y, GOLD, 14, 220);
        break;
      case "clear":
      case "refill": {
        for (let i = 0; i < (calm ? 10 : 26); i++) {
          fx.motes.push({
            x: Math.random() * H.W,
            y: H.H + Math.random() * 120,
            vy: -(140 + Math.random() * 160),
            r: 3 + Math.random() * 6,
            kind: Math.floor(Math.random() * 6),
            t: 0,
          });
        }
        if (ev.type === "clear") {
          // The shots left leap out of the launcher and rain down over the cleared field.
          const left = Math.min(calm ? 0 : 16, G.shotsLeft(g));
          const pal = g.palette && g.palette.length ? g.palette : [0, 1, 2, 3, 4];
          for (let i = 0; i < left; i++) {
            fx.rain.push({
              x: H.SHOOT_X,
              y: H.SHOOT_Y,
              vx: (Math.random() - 0.5) * 300,
              vy: -(640 + Math.random() * 260),
              kind: pal[i % pal.length],
              a: 0,
              va: (Math.random() - 0.5) * 8,
              delay: 0.15 + i * 0.07,
              n: i,
            });
          }
          if (labels && labels.bonus && ev.bonus) {
            fx.floats.push({
              x: H.SHOOT_X,
              y: H.SHOOT_Y - 60,
              text: labels.bonus(ev.bonus),
              t: -0.2,
              size: 19,
              col: look.ink,
              gold: true,
              long: true,
            });
          }
        }
        if (!calm) {
          fx.sweep = { t: 0 };
          fx.flash = 0.6;
        }
        fx.energy = 1;
        break;
      }
      case "over":
        fx.overT = 0.001;
        fx.shake = Math.max(fx.shake, 2);
        break;
      default:
        break;
    }
  }

  /** The big moment: the effects slow down for a beat, light sweeps across and the backdrop flares. */
  function bigMoment() {
    if (calm) return;
    fx.slow = { t: 0 };
    fx.sweep = { t: 0 };
    fx.flash = 0.45;
    fx.energy = 1;
  }

  /** The field lowers into place at the start of a game. */
  function intro() {
    fx.intro = calm ? null : { t: 0 };
  }

  /** A tap: the slow motion, the field's arrival and the banner end now. */
  function skip() {
    fx.slow = null;
    fx.intro = null;
    if (fx.banner && fx.banner.t < 1.9) fx.banner.t = 1.9;
  }

  function showBanner(title, sub) {
    fx.banner = { title, sub, t: 0 };
  }

  function clearEffects() {
    fx = fresh();
  }

  // ---- moving the effects on

  function sparkle(x, y, col, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.4 + Math.random() * 0.6);
      fx.bits.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        r: 1 + Math.random() * 1.4,
        col,
        t: 0,
        life: 0.3 + Math.random() * 0.25,
        spark: true,
        g: 0,
      });
    }
  }

  /** A bubble bursting: droplets thrown out and falling, and a few glints of glass. */
  function burst(x, y, kind, n) {
    const c = tone(kind);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.6;
      const v = 120 + Math.random() * 190;
      fx.bits.push({
        x: x + Math.cos(a) * H.R * 0.5,
        y: y + Math.sin(a) * H.R * 0.5,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 60,
        r: 1.8 + Math.random() * 2.4,
        col: i % 3 ? c.light : c.base,
        t: 0,
        life: 0.45 + Math.random() * 0.3,
        g: 520,
      });
    }
    if (!calm) sparkle(x, y, "#FFFFFF", 2, 90);
  }

  function step(rdt) {
    if (fx.slow) {
      fx.slow.t += rdt;
      if (fx.slow.t >= SLOW_TIME) fx.slow = null;
    }
    const dt = rdt * (fx.slow ? slowRate(fx.slow.t) : 1);
    clock += dt;
    fx.slide = fx.slide > 0.2 ? fx.slide * Math.exp(-dt * 11) : 0;
    fx.shake = calm ? 0 : fx.shake > 0.1 ? fx.shake * Math.exp(-dt * 14) : 0;
    fx.load = Math.min(1, fx.load + dt * 6);
    fx.swap = Math.min(1, fx.swap + dt * 7);
    fx.award = Math.max(0, fx.award - dt * 1.2);
    fx.recoil = fx.recoil > 0.01 ? fx.recoil * Math.exp(-rdt * 12) : 0;
    fx.flash = fx.flash > 0.01 ? fx.flash * Math.exp(-rdt * 5) : 0;
    fx.energy = fx.energy > 0.03 ? fx.energy * Math.exp(-rdt * 2.4) : 0;
    if (fx.overT) fx.overT = Math.min(1, fx.overT + dt * 2);
    if (fx.intro) {
      fx.intro.t += dt;
      if (fx.intro.t > 0.55 + 0.035 * H.MAX_ROWS * 0.4) fx.intro = null;
    }
    if (fx.sweep) {
      fx.sweep.t += rdt;
      if (fx.sweep.t > 0.95) fx.sweep = null;
    }
    if (fx.settle) {
      fx.settle.t += dt;
      if (fx.settle.t > 0.25) fx.settle = null;
    }
    for (const [k, j] of fx.jiggle) {
      j.t += dt;
      if (j.t > 0.7) fx.jiggle.delete(k);
    }
    for (const p of fx.pops) {
      if (p.delay > 0) {
        p.delay -= dt;
        if (p.delay <= 0) burst(p.x, p.y, p.kind, calm ? 3 : 9);
      } else p.t += dt;
    }
    fx.pops = fx.pops.filter((p) => p.delay > 0 || p.t < 0.34);
    for (const b of fx.bits) {
      b.t += dt;
      b.vx *= Math.exp(-dt * 2.5);
      b.vy = b.vy * Math.exp(-dt * 2.5) + b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    fx.bits = fx.bits.filter((b) => b.t < b.life);
    const floor = H.H - H.R - 1;
    for (const d of fx.drops) {
      if (d.delay > 0) {
        // Shaken loose: a shiver in place before it goes.
        d.delay -= dt;
        d.hold += dt;
        continue;
      }
      d.vy += 1600 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.a += d.va * dt;
      if (d.x < H.R || d.x > H.W - H.R) {
        // Off a wall: the cluster's bubbles knock and spin the other way.
        d.vx = -d.vx * 0.55;
        d.va = -d.va * 0.6 + (d.vy > 0 ? 1 : -1) * (d.x < H.R ? 4 : -4);
        d.x = Math.max(H.R, Math.min(H.W - H.R, d.x));
        if (Math.abs(d.vx) > 30) sound("knock", { v: Math.min(1, Math.abs(d.vx) / 200) });
      }
      if (d.y > floor && d.vy > 0) {
        if (d.bounces === 0 && !calm) {
          d.bounces = 1;
          d.y = floor;
          d.vy = -d.vy * 0.34;
          d.vx *= 0.8;
          d.va += d.vx * 0.04;
          fx.rings.push({ x: d.x, y: H.H - 3, r0: 3, r1: 16, t: 0, dur: 0.28, col: tone(d.kind).light, w: 2 });
          sound("knock", { v: 0.7 });
        } else {
          d.gone = true;
          burst(d.x, d.y, d.kind, calm ? 2 : 6);
          fx.rings.push({ x: d.x, y: d.y, r0: 6, r1: 22, t: 0, dur: 0.3, col: tone(d.kind).light, w: 2.5 });
        }
      }
    }
    fx.drops = fx.drops.filter((d) => !d.gone && d.y < H.H + H.R * 2);
    for (const d of fx.rain) {
      if (d.delay > 0) {
        d.delay -= dt;
        continue;
      }
      d.vy += 1350 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.a += d.va * dt;
      if (d.x < H.R || d.x > H.W - H.R) {
        d.vx = -d.vx * 0.7;
        d.x = Math.max(H.R, Math.min(H.W - H.R, d.x));
      }
      if (d.vy > 0 && d.y > H.LINE_Y - H.R) {
        d.gone = true;
        burst(d.x, d.y, d.kind, 8);
        sparkle(d.x, d.y, GOLD, 5, 160);
        fx.rings.push({ x: d.x, y: d.y, r0: 6, r1: 30, t: 0, dur: 0.35, col: GOLD, w: 3 });
        sound("plink", { n: d.n });
      }
    }
    fx.rain = fx.rain.filter((d) => !d.gone);
    for (const r of fx.rings) r.t += dt;
    fx.rings = fx.rings.filter((r) => r.t < r.dur);
    for (const f of fx.floats) f.t += dt;
    fx.floats = fx.floats.filter((f) => f.t < (f.long ? 1.8 : 1.1));
    for (const m of fx.motes) {
      m.t += dt;
      m.y += m.vy * dt;
    }
    fx.motes = fx.motes.filter((m) => m.y > -20 && m.t < 3);
    if (fx.banner) {
      fx.banner.t += dt;
      if (fx.banner.t > 2.4) fx.banner = null;
    }
  }

  // ---- drawing

  function drawGuide(g, angle, full, cancel) {
    const path = G.aimPath(g, angle);
    const pts = path.points;
    const total = H.pathLength(pts);
    let limit = total;
    if (!full) {
      const firstBounce = pts.findIndex((p, i) => i > 0 && p.bounce);
      limit =
        firstBounce > 0 ? Math.min(total, H.pathLength(pts.slice(0, firstBounce + 1)) + 40) : Math.min(total, 200);
    }
    const kind = g.queue[0];
    const c = tone(kind);
    const col = cancel ? look.track : dark ? c.light : c.dark;
    const gap = 13;
    const offset = calm ? 0 : (clock * 30) % gap;
    for (let d = 30 + offset; d < limit - 4; d += gap) {
      const p = H.pointAt(pts, d);
      const fade = full ? 1 : Math.max(0.15, 1 - d / limit);
      const r = 2.8 - Math.min(1, d / 700);
      ctx.globalAlpha = fade * (cancel ? 1 : 0.92);
      if (!cancel && dark) {
        ctx.fillStyle = alpha(c.base, 0.3);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!full || cancel) return;
    // Where it stops: a faint bubble outline in the cell it will settle in, breathing.
    const [r, cc] = path.cell;
    const x = H.cellX(g.shift, r, cc);
    const y = H.cellY(g.top - fx.slide, r);
    const breathe = calm ? 0 : Math.sin(clock * 6) * 0.8;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = calm ? 0 : -clock * 12;
    ctx.lineWidth = 2;
    ctx.strokeStyle = alpha(isColour(kind) || kind === PRISM ? c.base : c.dark, 0.9);
    ctx.fillStyle = alpha(c.base, 0.16);
    ctx.beginPath();
    ctx.arc(x, y, H.R - 1.5 + breathe, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawLauncher(g, angle, opts) {
    const x = H.SHOOT_X;
    const y = H.SHOOT_Y + fx.recoil * 5;
    const ready = g.queue[0];
    const rc = tone(ready);
    // A pool of the ready bubble's colour on the shelf.
    const pool = ctx.createRadialGradient(x, y + 16, 0, x, y + 16, 58);
    pool.addColorStop(0, alpha(rc.base, look.pool));
    pool.addColorStop(1, alpha(rc.base, 0));
    ctx.fillStyle = pool;
    ctx.fillRect(x - 60, y - 44, 120, 120);
    // The plate: a glass dome in a metal ring.
    const ring = ctx.createLinearGradient(x - 34, y - 34, x + 34, y + 34);
    ring.addColorStop(0, look.metal[0]);
    ring.addColorStop(1, look.metal[1]);
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, TAU);
    ctx.fill();
    const plate = ctx.createRadialGradient(x - 8, y - 12, 2, x, y, 32);
    plate.addColorStop(0, look.plate[0]);
    plate.addColorStop(1, look.plate[1]);
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.arc(x, y, 31, 0, TAU);
    ctx.fill();
    // The charge ring: popping and dropping fill it; full, the next bubble turns special.
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = look.track;
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, TAU);
    ctx.stroke();
    if (g.chargeOn) {
      const p = g.charge / G.CHARGE_FULL;
      if (p > 0.001) {
        const end = -Math.PI / 2 + p * TAU;
        const grad = ctx.createLinearGradient(x - 26, y + 26, x + 26, y - 26);
        grad.addColorStop(0, "#7C5CFF");
        grad.addColorStop(1, GOLD);
        if (dark) {
          ctx.strokeStyle = "rgba(255, 201, 60, 0.25)";
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.arc(x, y, 26, -Math.PI / 2, end);
          ctx.stroke();
        }
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, 26, -Math.PI / 2, end);
        ctx.stroke();
        // The head of the charge: a bright bead, brighter as the ring nears full.
        const hx = x + Math.cos(end) * 26;
        const hy = y + Math.sin(end) * 26;
        const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 7 + p * 5);
        hg.addColorStop(0, "rgba(255, 245, 210, 0.95)");
        hg.addColorStop(1, "rgba(255, 201, 60, 0)");
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(hx, hy, 7 + p * 5, 0, TAU);
        ctx.fill();
      }
    }
    if (fx.award > 0) {
      ctx.strokeStyle = `rgba(255, 201, 60, ${fx.award})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 30 + (1 - fx.award) * 24, 0, TAU);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    // The pointer, in the direction of the aim: a chevron with a little glow.
    const a = H.clampAngle(angle);
    const px = x + Math.cos(a) * 40;
    const py = y - Math.sin(a) * 40;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-a);
    if (opts.aiming) {
      ctx.fillStyle = alpha(rc.base, 0.35);
      ctx.beginPath();
      ctx.arc(1, 0, 8, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = opts.aiming ? look.ink : look.ink2;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-3, -6);
    ctx.lineTo(-0.5, 0);
    ctx.lineTo(-3, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // The waiting bubble and its swap arrows; the ready bubble slides in from it after a shot or a swap.
    const t = Math.min(fx.load, fx.swap);
    const e = backOut(t);
    const nx = H.NEXT_X;
    const ny = H.NEXT_Y;
    ctx.strokeStyle = look.ink2;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(nx, ny, 19, -2.6, -0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(nx, ny, 19, 0.55, 2.2);
    ctx.stroke();
    for (const ang of [-0.9, 2.2]) {
      const ax = nx + Math.cos(ang) * 19;
      const ay = ny + Math.sin(ang) * 19;
      const tx = -Math.sin(ang);
      const ty = Math.cos(ang);
      ctx.fillStyle = look.ink2;
      ctx.beginPath();
      ctx.moveTo(ax + tx * 5, ay + ty * 5);
      ctx.lineTo(ax - ty * 3.5 - tx, ay + tx * 3.5 - ty);
      ctx.lineTo(ax + ty * 3.5 - tx, ay - tx * 3.5 - ty);
      ctx.closePath();
      ctx.fill();
    }
    const left = G.shotsLeft(g);
    if (g.flight) {
      // While a shot flies, the bubble that goes next waits in its place.
      if (left > 0) full(g.queue[0], nx, ny, 0.78);
    } else if (g.phase !== "over" && left > 0) {
      // After a shot (or a swap) the waiting bubble rolls into the launcher and the next one grows in its place.
      full(g.queue[0], nx + (x - nx) * e, ny + (y - ny) * e, 0.78 + 0.22 * Math.min(1, e));
      if (left > 1) full(g.queue[1], nx, ny, 0.78 * (0.35 + 0.65 * Math.min(1, e)));
    }
    // Shots left, at the right.
    if (g.mode !== "endless") {
      const fs = 17 * opts.fontScale;
      ctx.font = `800 ${fs}px ${opts.font}`;
      const text = String(left);
      const w = Math.max(40, ctx.measureText(text).width + 22);
      const bx = H.SHOOT_X + 84 - w / 2;
      const by = H.NEXT_Y - fs * 0.9;
      roundRect(bx, by, w, fs * 1.8, fs * 0.9);
      ctx.fillStyle = left <= 3 ? alpha(CORAL, 0.18) : look.card;
      ctx.fill();
      ctx.strokeStyle = left <= 3 ? alpha(CORAL, 0.5) : look.track;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = left <= 3 ? CORAL : look.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, H.SHOOT_X + 84, H.NEXT_Y + 1);
    }
    // Dots under the launcher: shots that pop nothing until the ceiling comes down, or shots until the next row.
    const { n, lit } = dots(g);
    if (n) {
      const gap = 11;
      const y0 = H.H - 11;
      const x0 = H.SHOOT_X - ((n - 1) * gap) / 2;
      for (let i = 0; i < n; i++) {
        const on = i < lit;
        const warn = on && lit === 1;
        ctx.fillStyle = warn ? alpha(CORAL, calm ? 1 : 0.65 + 0.35 * Math.sin(clock * 8)) : on ? look.ink2 : look.track;
        ctx.beginPath();
        ctx.arc(x0 + i * gap, y0, 3.3, 0, TAU);
        ctx.fill();
      }
    }
  }

  /** Calls fn(kind, x, y, scale) for every bubble of the field, where it shows this frame. */
  function eachCell(g, fn) {
    const top = g.top - fx.slide;
    const rows = g.rows;
    const intro = fx.intro;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      let dy = 0;
      if (intro) {
        // At the start the field lowers into place, the top row first, each row landing with a little bounce.
        const k = (intro.t - r * 0.035) / 0.5;
        if (k <= 0) continue;
        if (k < 1) dy = -(1 - backOut(k)) * (H.cellY(top, r) + H.D);
      }
      const y = H.cellY(top, r) + dy;
      for (let c = 0; c < row.length; c++) {
        const k = row[c];
        if (k === null) continue;
        let x = H.cellX(g.shift, r, c);
        let yy = y;
        const j = fx.jiggle.get(H.key(r, c));
        if (j && j.t > 0) {
          const s = j.shock ? Math.exp(-j.t * 8) * Math.sin(j.t * 24) : Math.exp(-j.t * 9) * Math.cos(j.t * 26);
          x += j.ax * s;
          yy += j.ay * s;
        }
        // A lost field sags a little, as if it gave up.
        if (fx.overT) yy += fx.overT * 5 * (0.6 + 0.4 * Math.sin(c * 1.7 + r * 0.9));
        let scale = 1;
        if (fx.settle && fx.settle.r === r && fx.settle.c === c)
          scale = 1 + 0.14 * Math.sin((fx.settle.t / 0.25) * Math.PI);
        fn(k, x, yy, scale);
      }
    }
  }

  function drawField(g) {
    const top = g.top - fx.slide;
    // The ceiling: a glass lid that comes down with it, edged in the world's colour.
    const lid = Math.max(0, top) + 5;
    const lg = ctx.createLinearGradient(0, 0, 0, lid);
    lg.addColorStop(0, look.ceil[0]);
    lg.addColorStop(1, look.ceil[1]);
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, H.W, lid);
    ctx.fillStyle = `rgba(${tint[0]}, 0.75)`;
    ctx.fillRect(0, lid - 2.5, H.W, 2.5);
    ctx.fillStyle = `rgba(${tint[1]}, 0.35)`;
    ctx.fillRect(0, lid, H.W, 2);
    // The line.
    const danger = inDanger(g);
    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = danger ? 2.5 : 1.5;
    ctx.strokeStyle = danger ? alpha(CORAL, calm ? 0.9 : 0.55 + 0.4 * Math.sin(clock * 6)) : look.line;
    ctx.beginPath();
    ctx.moveTo(0, H.LINE_Y);
    ctx.lineTo(H.W, H.LINE_Y);
    ctx.stroke();
    ctx.restore();
    // The bubbles: all the halos first, so no halo lies over a neighbour; then the glass, then the glints.
    if (fx.overT) ctx.globalAlpha = 1 - fx.overT * 0.5;
    eachCell(g, halo);
    ctx.globalAlpha = 1;
    eachCell(g, bubble);
    eachCell(g, glint);
  }

  function drawEffects(g) {
    for (const p of fx.pops) {
      if (p.delay > 0) {
        // Waiting its turn: it swells a little.
        const s = 1 + 0.14 * (1 - p.delay / Math.max(0.001, p.wait));
        full(p.kind, p.x, p.y, s);
        continue;
      }
      const k = p.t / 0.34;
      const c = tone(p.kind);
      ctx.strokeStyle = alpha(c.light, 1 - k);
      ctx.lineWidth = 3.2 * (1 - k) + 0.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, H.R * (0.9 + k * 0.9), 0, TAU);
      ctx.stroke();
      if (k < 0.4) {
        const f = 1 - k / 0.4;
        const g2 = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, H.R * (1.2 - k));
        g2.addColorStop(0, `rgba(255, 255, 255, ${0.9 * f})`);
        g2.addColorStop(0.5, alpha(c.light, 0.6 * f));
        g2.addColorStop(1, alpha(c.base, 0));
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, H.R * (1.2 - k), 0, TAU);
        ctx.fill();
      }
    }
    // Droplets, drawn long along their flight.
    ctx.lineCap = "round";
    for (const b of fx.bits) {
      if (b.spark) continue;
      ctx.globalAlpha = Math.max(0, 1 - b.t / b.life);
      ctx.strokeStyle = b.col;
      ctx.lineWidth = b.r * 2;
      ctx.beginPath();
      ctx.moveTo(b.x - b.vx * 0.018, b.y - b.vy * 0.018);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    ctx.globalAlpha = 1;
    for (const d of fx.drops) {
      const shiver = d.delay > 0 && !calm ? Math.sin(d.hold * 70) * 1.3 : 0;
      turned(d.kind, d.x + shiver, d.y, d.a);
    }
    for (const d of fx.rain) {
      if (d.delay > 0) continue;
      turned(d.kind, d.x, d.y, d.a, 0.8);
    }
    for (const r of fx.rings) {
      if (r.t < 0) continue;
      const k = r.t / r.dur;
      ctx.strokeStyle = r.col;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = r.w * (1 - k * 0.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * (1 - (1 - k) * (1 - k)), 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // The shot in the air, with a glowing trail of its colour.
    if (g.flight) {
      const f = g.flight;
      const c = tone(f.kind);
      if (!calm) {
        ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
        for (let i = 10; i >= 1; i--) {
          const p = H.pointAt(f.path.points, Math.max(0, f.d - i * 7));
          ctx.globalAlpha = 0.5 * (1 - i / 11);
          ctx.fillStyle = i % 2 ? c.light : c.base;
          ctx.beginPath();
          ctx.arc(p.x, p.y, H.R * (0.85 - i * 0.065), 0, TAU);
          ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        const p = G.flightPos(g);
        if (Math.random() < 0.6) {
          fx.bits.push({
            x: p.x + (Math.random() - 0.5) * 10,
            y: p.y + (Math.random() - 0.5) * 10,
            vx: 0,
            vy: 0,
            r: 1.2,
            col: c.light,
            t: 0,
            life: 0.3,
            spark: true,
            g: 0,
          });
        }
      }
      const p = G.flightPos(g);
      full(f.kind, p.x, p.y);
    }
    for (const m of fx.motes) {
      ctx.globalAlpha = Math.max(0, Math.min(1, 1 - m.t / 3));
      bubble(m.kind, m.x, m.y, m.r / H.R);
    }
    ctx.globalAlpha = 1;
    // Glints of light: sparks that shine onto what is behind them.
    ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
    for (const b of fx.bits) {
      if (!b.spark) continue;
      ctx.globalAlpha = Math.max(0, 1 - b.t / b.life);
      ctx.fillStyle = b.col;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  /** The sweep of light across the field after a big moment, and the flash that comes with it. */
  function drawLight() {
    if (fx.sweep) {
      const k = fx.sweep.t / 0.95;
      const pos = -0.4 + k * 1.8;
      ctx.save();
      ctx.globalCompositeOperation = dark ? "lighter" : "screen";
      ctx.translate(H.W * pos, H.H * 0.45);
      ctx.rotate(-0.55);
      const band = ctx.createLinearGradient(-60, 0, 60, 0);
      const a = Math.sin(k * Math.PI) * (dark ? 0.32 : 0.55);
      band.addColorStop(0, "rgba(255, 255, 255, 0)");
      band.addColorStop(0.5, `rgba(255, 248, 225, ${a})`);
      band.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = band;
      ctx.fillRect(-60, -H.H, 120, H.H * 2);
      ctx.restore();
    }
    if (fx.flash > 0.01) {
      ctx.globalCompositeOperation = dark ? "lighter" : "screen";
      ctx.fillStyle = `rgba(${tint[1]}, ${fx.flash * 0.35})`;
      ctx.fillRect(0, 0, H.W, H.H);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  function drawFloats(opts) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const f of fx.floats) {
      if (f.t < 0) continue;
      const life = f.long ? 1.8 : 1.1;
      const k = f.t / life;
      ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      // Each number pops in a little too big and settles as it rises.
      const pop = calm ? 1 : f.t < 0.14 ? 1 + 0.45 * (1 - f.t / 0.14) : 1;
      const size = f.size * opts.fontScale * pop;
      ctx.font = `850 ${size}px ${opts.font}`;
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.strokeStyle = look.outline;
      // Points from the top rows float down into view rather than off the field.
      const y = Math.max(size * 0.7 + 4, f.y - k * (f.long ? 60 : 34));
      ctx.strokeText(f.text, f.x, y);
      if (f.gold) {
        const gg = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
        gg.addColorStop(0, "#FFE9A0");
        gg.addColorStop(1, dark ? "#FFB020" : "#D98A00");
        ctx.fillStyle = gg;
      } else ctx.fillStyle = f.col;
      ctx.fillText(f.text, f.x, y);
    }
    ctx.globalAlpha = 1;
  }

  /** Lines of a text that fit `width` at the current font, broken only between words. */
  function wrap(text, width) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawBanner(opts) {
    const b = fx.banner;
    if (!b) return;
    const a = b.t < 0.25 ? b.t / 0.25 : b.t > 1.9 ? Math.max(0, 1 - (b.t - 1.9) / 0.5) : 1;
    const grow = calm ? 1 : 0.9 + 0.1 * backOut(Math.min(1, b.t / 0.35));
    const fs = Math.min(26, 22 * opts.fontScale);
    const ss = Math.min(17, 14 * opts.fontScale);
    ctx.font = `850 ${fs}px ${opts.font}`;
    const titleLines = wrap(b.title, H.W - 80);
    ctx.font = `650 ${ss}px ${opts.font}`;
    const subLines = b.sub ? wrap(b.sub, H.W - 80) : [];
    const h = titleLines.length * fs * 1.2 + subLines.length * ss * 1.3 + 32;
    const cy = H.H * 0.4 + (1 - a) * 10;
    ctx.save();
    ctx.translate(H.W / 2, cy);
    ctx.scale(grow, grow);
    ctx.globalAlpha = a;
    roundRect(-(H.W - 48) / 2, -h / 2, H.W - 48, h, 20);
    ctx.fillStyle = look.card;
    ctx.fill();
    const edge = ctx.createLinearGradient(-H.W / 2, 0, H.W / 2, 0);
    edge.addColorStop(0, `rgba(${tint[0]}, 0.9)`);
    edge.addColorStop(1, `rgba(${tint[1]}, 0.9)`);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = look.ink;
    ctx.font = `850 ${fs}px ${opts.font}`;
    const y0 = -h / 2 + 16;
    titleLines.forEach((l, i) => ctx.fillText(l, 0, y0 + i * fs * 1.2));
    ctx.fillStyle = look.ink2;
    ctx.font = `650 ${ss}px ${opts.font}`;
    subLines.forEach((l, i) => ctx.fillText(l, 0, y0 + titleLines.length * fs * 1.2 + 2 + i * ss * 1.3));
    ctx.restore();
  }

  /**
   * Draws a frame of the game, `dt` seconds after the last. opts: { angle, aiming, cancel, fullGuide, font,
   * fontScale, ambient (seconds of the backdrop's own time) }.
   */
  function draw(g, dt, opts) {
    step(dt);
    const amb = opts.ambient || 0;
    // The aim leans the backdrop's layers and turns the light a little; so does the slow drift of the ambient time.
    const lean = opts.aiming ? Math.cos(H.clampAngle(opts.angle)) : 0;
    fx.lean += (lean - fx.lean) * Math.min(1, dt * 5);
    const la = -2.2 + (calm ? 0 : Math.sin(amb * 0.35) * 0.25) + fx.lean * 0.3;
    glintOff = [Math.cos(la) * H.R * 0.5, Math.sin(la) * H.R * 0.52];
    ctx.setTransform(S, 0, 0, S, 0, 0);
    backdrop.draw(ctx, { scene, dark, w: H.W, h: H.H, px: S, t: amb, energy: fx.energy, lean: fx.lean, calm });
    // The shelf under the line: frosted glass the launcher stands on.
    const sg = ctx.createLinearGradient(0, H.LINE_Y, 0, H.H);
    sg.addColorStop(0, look.shelf[0]);
    sg.addColorStop(1, look.shelf[1]);
    ctx.fillStyle = sg;
    ctx.fillRect(0, H.LINE_Y, H.W, H.H - H.LINE_Y);
    ctx.fillStyle = look.shelfEdge;
    ctx.fillRect(0, H.LINE_Y + 1, H.W, 1);
    const sx = fx.shake ? (Math.random() - 0.5) * fx.shake : 0;
    const sy = fx.shake ? (Math.random() - 0.5) * fx.shake : 0;
    ctx.setTransform(S, 0, 0, S, sx * S, sy * S);
    if (opts.aiming && g.phase === "play") drawGuide(g, opts.angle, opts.fullGuide, opts.cancel);
    drawField(g);
    drawEffects(g);
    drawLauncher(g, opts.angle, opts);
    drawLight();
    if (fx.overT) {
      ctx.globalAlpha = fx.overT;
      ctx.fillStyle = look.veil;
      ctx.fillRect(0, 0, H.W, H.H);
      ctx.globalAlpha = 1;
    }
    drawFloats(opts);
    drawBanner(opts);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** The dots under the launcher: how many there are and how many are still lit. */
  function dots(g) {
    if (g.mode === "endless") return { n: g.endless.every, lit: Math.max(0, g.endless.left) };
    if (g.ceilEvery) return { n: g.ceilEvery, lit: g.ceilEvery - g.misses };
    return { n: 0, lit: 0 };
  }

  /** Whether the bubbles have come near the line, which then pulses. */
  function inDanger(g) {
    return G.rowsToLine(g) <= 1 && g.phase !== "clear";
  }

  /** Whether a warning pulses while the game runs: the line, or the last lit dot. Calm effects hold them still. */
  function pulsing(g) {
    if (calm) return false;
    const { n, lit } = dots(g);
    return inDanger(g) || (n > 0 && lit === 1);
  }

  /** Whether anything is still moving (the page keeps drawing until it stops). */
  function busy() {
    return Boolean(
      fx.pops.length ||
      fx.bits.length ||
      fx.drops.length ||
      fx.rain.length ||
      fx.rings.length ||
      fx.floats.length ||
      fx.motes.length ||
      fx.jiggle.size ||
      fx.settle ||
      fx.banner ||
      fx.intro ||
      fx.slow ||
      fx.sweep ||
      fx.flash ||
      fx.recoil ||
      fx.energy ||
      fx.slide ||
      fx.shake ||
      fx.load < 1 ||
      fx.swap < 1 ||
      fx.award > 0 ||
      (fx.overT && fx.overT < 1),
    );
  }

  /** Whether the effects run slowly now (the big moment's beat). */
  function slowed() {
    return Boolean(fx.slow);
  }

  return {
    resize,
    setLook,
    setTint,
    setCalm,
    setMarks,
    setSounder,
    draw,
    event,
    intro,
    skip,
    showBanner,
    bannerVisible: () => Boolean(fx.banner),
    clearEffects,
    busy,
    slowed,
    pulsing,
    sprites,
  };
}
