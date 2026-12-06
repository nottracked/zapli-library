// Draws the play field each frame from the run (js/game/sim) and starts the effects its events call for, after the
// run has decided them: drawing never changes the run. Layers from back to front: the sea, currents and lanes,
// rocks, finds, creatures (each glows before it fires), the boss, the ship's bolts, the ship, effects, then every
// enemy shot on top so shots are always readable.
//
// The signature moment is a boss breaking apart: its parts tremble and glow, then burst one after another along the
// hull (each with debris, sparks, a ring, a sound and a short vibration), then the heart: a held breath (the view
// draws in), the burst, a shockwave that pushes everything outward, a camera kick that springs back, slow motion for
// a moment and a glow on the spot; never a full-screen flash. Calm effects: the parts fade out one by one with a soft
// ring, and the camera stays still. A tap ends the sequence at once.

import { W, H, SHIP_R } from "../game/consts.mjs";
import { ENEMIES } from "../game/enemies.mjs";
import { BOSSES } from "../game/bosses.mjs";
import { PATHS } from "../game/paths.mjs";
import { capsuleOffer } from "../game/sim.mjs";
import { createSprites, WEAPON_COLOUR } from "./sprites.mjs";
import { createFx, COL } from "./fx.mjs";
import { createBackdrop } from "./backdrop.mjs";

const TAU = Math.PI * 2;

export const KILL_COLOURS = {
  glintfin: ["cyan", "white", "blue"],
  jelly: ["violet", "pink", "white"],
  puffball: ["amber", "lime", "white"],
  eel: ["teal", "lime", "white"],
  sporepod: ["lime", "amber", "white"],
  thornback: ["violet", "white", "blue"],
  shellback: ["bone", "orange", "amber"],
  veilray: ["blue", "cyan", "white"],
  lampjaw: ["amber", "teal", "white"],
  ribling: ["bone", "red", "white"],
  siphon: ["violet", "pink", "white"],
};
export const BOSS_COLOURS = {
  bellmother: ["pink", "violet", "white"],
  coilwyrm: ["teal", "lime", "amber"],
  warden: ["coral", "amber", "white"],
  lanternmaw: ["amber", "white", "orange"],
  leviathan: ["cyan", "bone", "pink"],
};
/** The timing of a boss breaking apart, in seconds. */
export const BREAK = { lead: 0.15, step: 0.15, stepCalm: 0.1, hold: 0.16, after: 0.5 };
/** Slow motion after the heart bursts: the rate and how long. */
export const SLOWMO = { rate: 0.35, time: 0.6 };
const FACES = new Set(["glintfin", "eel", "veilray", "ribling"]);
const NATIVE = { wyrmseg: 17, wyrmtail: 10 };

export function createRenderer(canvas, hooks = {}) {
  const ctx = canvas.getContext("2d");
  const sprites = createSprites();
  const fx = createFx(sprites);
  const backdrop = createBackdrop();
  let cssW = 360;
  let cssH = 640;
  let dpr = 1;
  let fx0 = 0;
  let fy0 = 0;
  let s = 1;
  let calm = false;
  let marker = false;
  let time = 0;
  let scrollT = 0;
  let breaking = null;
  let slow = { rate: 1, left: 0 };
  let font = "system-ui, sans-serif";
  let shipGone = false;
  const beat = (kind, i) => hooks.beat && hooks.beat(kind, i);

  function stamp(look, x, y, scale = 1, rot = 0, alpha = 1) {
    const sp = sprites.get(look);
    const z = sp.s * scale;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    if (rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.drawImage(sp.c, -z / 2, -z / 2, z, z);
      ctx.restore();
    } else ctx.drawImage(sp.c, x - z / 2, y - z / 2, z, z);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }
  function glowDot(colour, x, y, r, a) {
    ctx.globalAlpha = Math.max(0, Math.min(1, a));
    ctx.drawImage(sprites.get(`dot_${colour}`).c, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // ---- events: the effects start when the run reports what happened

  function onEvents(events, sim) {
    for (const ev of events) {
      switch (ev.type) {
        case "kill": {
          const cols = KILL_COLOURS[ev.key] || ["white"];
          fx.burst(ev.x, ev.y, 10 + ev.r * 1.4, 120 + ev.r * 6, cols, { life: 0.55, size: 2.4 });
          fx.ring(ev.x, ev.y, ev.r * 0.4, ev.r * 2.6, 0.35, cols[0], 1.6);
          fx.smoke(ev.x, ev.y, ev.r >= 14 ? 4 : 1, ev.r);
          if (ev.r >= 15) fx.shatter(ev.key, ev.x, ev.y, sprites.get(ev.key).s, 4, 90);
          if (ev.mult > 1 && ev.pts >= 200) fx.pop(ev.x, ev.y - 8, `+${ev.pts}`, "amber");
          break;
        }
        case "spark":
          fx.burst(ev.x, ev.y, 3, 140, ev.rock ? ["blue", "white"] : ["white", "amber"], {
            life: 0.25,
            size: 1.6,
            sparks: 0.8,
          });
          break;
        case "volley":
          glowFlash.push({ x: ev.x, y: ev.y, t: 0 });
          break;
        case "pod":
          fx.burst(ev.x, ev.y, 18, 90, ["lime", "amber"], { life: 0.8, size: 2.6, sparks: 0.1 });
          break;
        case "hit":
          if (ev.ward) {
            fx.ring(ev.x, ev.y, 18, 60, 0.45, "blue", 3);
            fx.burst(ev.x, ev.y, 26, 220, ["blue", "white", "cyan"], { life: 0.5, size: 2, sparks: 0.7 });
          } else {
            fx.burst(ev.x, ev.y, 40, 260, ["red", "white", "amber"], { life: 0.6, size: 2.6 });
            fx.ring(ev.x, ev.y, 10, 80, 0.5, "red", 3);
            if (!calm) fx.cam.shake = Math.max(fx.cam.shake, 7);
          }
          break;
        case "cancel":
          for (let i = 0; i < ev.at.length; i += 2) {
            if (i % 4 === 0 || ev.at.length < 80)
              fx.add(
                ev.at[i],
                ev.at[i + 1],
                (fx.rnd() - 0.5) * 30,
                -20 - fx.rnd() * 30,
                0.5 + fx.rnd() * 0.3,
                2.2,
                COL.cyan,
                0,
                1.5,
                0,
              );
          }
          break;
        case "tide":
          fx.ring(ev.x, ev.y, 10, H * 1.3, 0.7, "teal", 5);
          if (!calm) fx.ring(ev.x, ev.y, 10, H * 1.1, 0.9, "white", 2);
          fx.burst(ev.x, ev.y, 60, 380, ["teal", "cyan", "white"], { life: 0.8, size: 2.4 });
          glowAt(ev.x, ev.y, "120,255,230", 0.3, W * 0.5);
          break;
        case "reward":
          fx.ring(ev.x, ev.y, 6, 34, 0.5, "white", 2);
          break;
        case "pickup":
          if (ev.kind === "shard") fx.add(ev.x, ev.y, 0, -30, 0.3, 2.4, COL.cyan, 0, 2, 0);
          else {
            fx.burst(ev.x, ev.y, 22, 160, [WEAPON_COLOUR[ev.kind] || "white", "white"], { life: 0.5, size: 2.2 });
            fx.ring(ev.x, ev.y, 8, 46, 0.4, WEAPON_COLOUR[ev.kind] || "white", 2);
            if (hooks.label) fx.pop(ev.x, ev.y - 22, hooks.label(ev), "white");
          }
          break;
        case "bossPhase":
          for (const p of ev.parts) {
            const cols = BOSS_COLOURS[ev.key] || ["white"];
            fx.shatter(p.look, p.x, p.y, partSize(p), 6, 140);
            fx.burst(p.x, p.y, 40, 220, [...cols, "amber"], { life: 0.7, size: 2.6 });
            fx.ring(p.x, p.y, 6, p.r * 3, 0.5, cols[0], 2.4);
            fx.smoke(p.x, p.y, 5, p.r);
          }
          if (!calm) fx.cam.shake = Math.max(fx.cam.shake, 5);
          beat("crack", 0);
          break;
        case "bossDown":
          startBreak(ev);
          break;
        case "over":
          fx.shatter("skiff", ev.x, ev.y, sprites.get("skiff").s, 7, 150);
          fx.burst(ev.x, ev.y, 90, 300, ["amber", "white", "cyan", "red"], { life: 0.9, size: 2.8 });
          fx.ring(ev.x, ev.y, 10, 140, 0.8, "amber", 4);
          if (!calm) fx.cam.shake = 10;
          shipGone = true;
          break;
        case "sector":
          shipGone = false;
          break;
        default:
      }
    }
  }

  const glowFlash = [];
  function glowAt(x, y, rgb, a, r) {
    const c = fx.cam;
    c.gx = x;
    c.gy = y;
    c.gr = r;
    c.gc = rgb;
    c.glow = Math.min(0.35, a);
  }
  const partSize = (p) => (NATIVE[p.look] ? (sprites.get(p.look).s * p.r) / NATIVE[p.look] : sprites.get(p.look).s);

  // ---- the boss breaking apart

  function startBreak(ev) {
    const parts = ev.parts.slice();
    const core = parts.reduce((a, p) => (p.mult > a.mult ? p : a), parts[0]);
    // Along the hull: the parts farthest from the heart first, the heart last.
    parts.sort((a, b) => Math.hypot(b.x - core.x, b.y - core.y) - Math.hypot(a.x - core.x, a.y - core.y));
    const step = calm ? BREAK.stepCalm : BREAK.step;
    parts.forEach((p, i) => {
      p.at = BREAK.lead + i * step;
      p.done = false;
    });
    const finalAt = parts[parts.length - 1].at + BREAK.hold;
    breaking = { key: ev.key, parts, t: 0, finalAt, final: false, x: core.x, y: core.y, end: finalAt + BREAK.after };
    beat("break", 0);
  }

  function explodePart(p, i, quick) {
    const cols = BOSS_COLOURS[breaking.key] || ["white"];
    p.done = true;
    fx.shatter(p.look, p.x, p.y, partSize(p), quick ? 3 : 6, 120 + p.r * 2);
    fx.burst(p.x, p.y, quick ? 14 : 34 + p.r, 200 + p.r * 3, [...cols, "amber", "white"], { life: 0.7, size: 2.6 });
    fx.smoke(p.x, p.y, quick ? 2 : 5, p.r);
    fx.ring(p.x, p.y, p.r * 0.3, p.r * 2.4, 0.45, cols[0], 2.2);
    if (!calm && !quick) fx.cam.shake = Math.max(fx.cam.shake, 3 + p.r * 0.05);
    if (!quick) beat("chain", i);
  }

  function finale(quick) {
    const b = breaking;
    b.final = true;
    const cols = BOSS_COLOURS[b.key] || ["white"];
    fx.burst(b.x, b.y, quick ? 60 : 260, 520, [...cols, "white", "amber"], { life: 1.1, size: 3, sparks: 0.5 });
    fx.burst(b.x, b.y, quick ? 20 : 90, 260, ["amber", "orange", "red"], {
      life: 1.6,
      size: 2,
      grav: 60,
      drag: 1.2,
      sparks: 0,
    });
    fx.ring(b.x, b.y, 12, H * 1.4, calm ? 1.2 : 0.95, cols[0], calm ? 2 : 5);
    if (!calm) fx.ring(b.x, b.y, 8, H * 0.9, 1.2, "white", 2);
    fx.push(b.x, b.y, calm ? 40 : 160);
    glowAt(b.x, b.y, "255,236,210", calm ? 0.18 : 0.35, W * 0.55);
    if (!calm && !quick) {
      fx.cam.zv += 1.6;
      fx.cam.zx = b.x;
      fx.cam.zy = b.y;
      fx.cam.shake = 12;
      slow = { rate: SLOWMO.rate, left: SLOWMO.time };
      if (hooks.slowmo) hooks.slowmo(SLOWMO.rate, SLOWMO.time);
    }
    beat("final", 0);
  }

  function updateBreak(dt) {
    const b = breaking;
    if (!b) return;
    b.t += dt;
    b.parts.forEach((p, i) => {
      if (!p.done && b.t >= p.at) explodePart(p, i, false);
    });
    // The held breath before the heart: the view draws in a little.
    if (!calm && !b.final && b.t >= b.finalAt - 0.12 && !b.pulled) {
      b.pulled = true;
      fx.cam.zx = b.x;
      fx.cam.zy = b.y;
      fx.cam.zv -= 0.5;
    }
    if (!b.final && b.t >= b.finalAt) finale(false);
    if (b.t >= b.end) breaking = null;
  }

  /** Ends the sequence at once (a tap): the rest bursts together, with no slow motion. */
  function skip() {
    if (breaking) {
      breaking.parts.forEach((p, i) => {
        if (!p.done) explodePart(p, i, true);
      });
      if (!breaking.final) finale(true);
      breaking = null;
    }
    slow = { rate: 1, left: 0 };
    fx.cam.zoom = 0;
    fx.cam.zv = 0;
  }

  // ---- drawing

  function drawLanes(sim) {
    const la = sim.lanes;
    for (let i = 0; i < la.n; i++) {
      const l = la.items[i];
      const x0 = l.x - l.w / 2;
      if (l.t < l.warn) {
        const u = l.t / l.warn;
        const pulse = calm ? 0.5 : 0.5 + 0.5 * Math.sin(time * 22);
        ctx.fillStyle = `rgba(255,190,90,${0.06 + 0.06 * pulse})`;
        ctx.fillRect(x0, 0, l.w, H);
        ctx.fillStyle = `rgba(255,190,90,${0.16 + 0.1 * u})`;
        ctx.fillRect(x0, 0, l.w, H * u);
        ctx.strokeStyle = "rgba(255,200,110,0.85)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -time * 60;
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.lineTo(x0, H);
        ctx.moveTo(x0 + l.w, 0);
        ctx.lineTo(x0 + l.w, H);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        for (let y = ((time * 80) % 70) - 70; y < H; y += 70) {
          ctx.moveTo(l.x - 8, y);
          ctx.lineTo(l.x, y + 8);
          ctx.lineTo(l.x + 8, y);
        }
        ctx.stroke();
      } else {
        const f = calm ? 0.85 : 0.8 + 0.2 * Math.sin(time * 50);
        const g = ctx.createLinearGradient(x0, 0, x0 + l.w, 0);
        g.addColorStop(0, "rgba(255,150,60,0)");
        g.addColorStop(0.3, `rgba(255,190,90,${0.8 * f})`);
        g.addColorStop(0.5, `rgba(255,255,240,${f})`);
        g.addColorStop(0.7, `rgba(255,190,90,${0.8 * f})`);
        g.addColorStop(1, "rgba(255,150,60,0)");
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = g;
        ctx.fillRect(x0 - 6, 0, l.w + 12, H);
        ctx.globalCompositeOperation = "source-over";
      }
    }
  }

  function drawCurrents(sim) {
    for (const c of sim.currents) {
      const fade = Math.min(1, c.t / 0.6, (c.dur - c.t) / 0.6);
      ctx.fillStyle = `rgba(140,210,255,${0.05 * fade})`;
      ctx.fillRect(0, c.y0, W, c.y1 - c.y0);
      ctx.strokeStyle = `rgba(190,240,255,${0.3 * fade})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const span = W + 80;
      for (let i = 0; i < 16; i++) {
        const y = c.y0 + ((i * 37) % Math.max(1, c.y1 - c.y0));
        const x = ((((i * 61 + time * c.fx * 2.2) % span) + span) % span) - 40;
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.sign(c.fx) * 26, y);
      }
      ctx.stroke();
    }
  }

  function drawEnemies(sim) {
    const en = sim.enemies;
    for (let i = 0; i < en.n; i++) {
      const e = en.items[i];
      const def = ENEMIES[e.type];
      let rot = 0;
      if (FACES.has(e.type)) {
        const [ax, ay] = PATHS[e.path](e.age - 0.06, e.p);
        rot = Math.atan2(e.y - ay, e.x - ax) - Math.PI / 2;
      }
      if (e.type === "eel") {
        for (let k = def.seg; k >= 1; k--) {
          const [qx, qy] = PATHS[e.path](e.age - k * def.lag, e.p);
          stamp("eelseg", qx, qy, 1 - k * 0.08);
        }
      }
      if (e.type === "jelly") {
        ctx.strokeStyle = "rgba(230,180,255,0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const x0 = e.x - 9 + k * 6;
          ctx.moveTo(x0, e.y + 4);
          ctx.quadraticCurveTo(
            x0 + Math.sin(time * 3 + k) * 5,
            e.y + 14,
            x0 + Math.sin(time * 3 + k + 1) * 4,
            e.y + 24,
          );
        }
        ctx.stroke();
      }
      const f = def.fire;
      if (f && f.warn && e.seen) {
        const left = (f.p === "spiral" && e.spinLeft > 0 ? 0 : e.fireT) / e.rate;
        if (left < f.warn) {
          ctx.globalCompositeOperation = "lighter";
          glowDot("pink", e.x, e.y, e.r * (1.4 + (1 - left / f.warn) * 0.8), 0.25 + 0.55 * (1 - left / f.warn));
          ctx.globalCompositeOperation = "source-over";
        }
      }
      const pulse =
        e.type === "jelly" || e.type === "puffball" || e.type === "sporepod" ? 1 + Math.sin(time * 4 + e.id) * 0.04 : 1;
      stamp(e.type, e.x, e.y, pulse, rot);
      if (e.flash > 0) {
        ctx.globalCompositeOperation = "lighter";
        stamp(e.type, e.x, e.y, pulse, rot, Math.min(0.7, e.flash * 12));
        ctx.globalCompositeOperation = "source-over";
      }
    }
  }

  function drawBoss(sim) {
    const b = sim.boss;
    if (!b) return;
    const def = BOSSES[b.key];
    if (b.key === "bellmother") {
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "rgba(240,170,255,0.45)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const x0 = b.x - 35 + k * 14;
        const y0 = b.y + 20;
        ctx.moveTo(x0, y0);
        ctx.bezierCurveTo(
          x0 + Math.sin(time * 2 + k) * 14,
          y0 + 40,
          x0 + Math.sin(time * 2.4 + k * 2) * 18,
          y0 + 80,
          x0 + Math.sin(time * 1.7 + k) * 10,
          y0 + 110,
        );
      }
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
    }
    if (b.key === "coilwyrm") {
      ctx.strokeStyle = "rgba(20,70,62,0.9)";
      ctx.lineWidth = 16;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      let first = true;
      def.parts.forEach((p, i) => {
        if (b.broken[p.id]) return;
        if (first) ctx.moveTo(b.pos[i][0], b.pos[i][1]);
        else ctx.lineTo(b.pos[i][0], b.pos[i][1]);
        first = false;
      });
      ctx.stroke();
    }
    const order = def.parts.map((p, i) => i);
    if (b.key === "coilwyrm") order.reverse();
    const hot = b.ph === def.phases.length - 1 && !calm ? 0.25 + 0.2 * Math.sin(time * 6) : 0;
    for (const i of order) {
      const p = def.parts[i];
      if (b.broken[p.id]) continue;
      const [x, y] = b.pos[i];
      const sc = NATIVE[p.look] ? p.r / NATIVE[p.look] : 1;
      stamp(p.look, x, y, sc);
      if (b.flash > 0 || (hot && p.mult >= 1.5)) {
        ctx.globalCompositeOperation = "lighter";
        stamp(p.look, x, y, sc, 0, Math.min(0.55, Math.max(b.flash * 10, hot)));
        ctx.globalCompositeOperation = "source-over";
      }
    }
  }

  function drawBreak() {
    const b = breaking;
    if (!b) return;
    for (const p of b.parts) {
      if (p.done) continue;
      const near = Math.max(0, 1 - (p.at - b.t) / 0.5);
      const j = calm ? 0 : 1.6 * near;
      const x = p.x + (fx.rnd() - 0.5) * j;
      const y = p.y + (fx.rnd() - 0.5) * j;
      const sc = NATIVE[p.look] ? p.r / NATIVE[p.look] : 1;
      const fade = calm ? Math.max(0, 1 - b.t / (p.at + 0.2)) * 0.5 + 0.5 : 1;
      stamp(p.look, x, y, sc, 0, fade);
      ctx.globalCompositeOperation = "lighter";
      stamp(p.look, x, y, sc, 0, 0.15 + near * 0.6);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  function drawShip(sim) {
    const sh = sim.ship;
    if (shipGone || sim.phase === "over") return;
    const { x, y } = sh;
    ctx.globalCompositeOperation = "lighter";
    const fl = calm ? 0.8 : 0.75 + 0.25 * Math.sin(time * 37) * Math.sin(time * 23);
    const len = 16 + fl * 10;
    ctx.drawImage(sprites.get("dot_cyan").c, x - 7, y + 10, 14, len + 8);
    ctx.drawImage(sprites.get("dot_white").c, x - 3.5, y + 12, 7, len * 0.6);
    if (
      sh.weapon === "lance" &&
      sh.beamY > -30 &&
      (sim.phase === "waves" || sim.phase === "boss" || sim.phase === "warn")
    ) {
      const w = 10 + 3 * sh.level;
      const top = sh.beamY;
      const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
      const a = calm ? 0.85 : 0.78 + 0.22 * Math.sin(time * 40);
      g.addColorStop(0, "rgba(190,140,255,0)");
      g.addColorStop(0.3, `rgba(190,140,255,${0.7 * a})`);
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(0.7, `rgba(190,140,255,${0.7 * a})`);
      g.addColorStop(1, "rgba(190,140,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - w / 2, top, w, y - 18 - top);
      if (sh.beamHit && fx.rnd() < 0.6)
        fx.add(
          x + (fx.rnd() - 0.5) * w,
          top,
          (fx.rnd() - 0.5) * 160,
          40 + fx.rnd() * 80,
          0.3,
          1.8,
          COL.violet,
          1,
          3,
          0,
        );
    }
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < sh.wisps; i++) {
      ctx.globalCompositeOperation = "lighter";
      glowDot("cyan", sh.wx[i], sh.wy[i] + 6, 5, 0.6);
      ctx.globalCompositeOperation = "source-over";
      stamp("wisp", sh.wx[i], sh.wy[i] + Math.sin(time * 5 + i * 2) * 1.5);
    }
    const blink = sh.inv > 0 ? (calm ? 0.55 : 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(time * 28))) : 1;
    const bank = 1 - Math.min(0.3, Math.abs(sh.vx) / 1800);
    ctx.save();
    ctx.globalAlpha = blink;
    ctx.translate(x, y);
    ctx.scale(bank, 1);
    const sp = sprites.get("skiff");
    ctx.drawImage(sp.c, -sp.s / 2, -sp.s / 2, sp.s, sp.s);
    ctx.restore();
    if (sh.ward) {
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "rgba(110,170,255,0.75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 24, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "rgba(220,240,255,0.9)";
      ctx.beginPath();
      ctx.arc(x, y, 24, time * 2, time * 2 + 0.9);
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
    }
    // The hit box, always shown: a small bright dot, or with the option a ring around it too.
    if (marker) {
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = "rgba(10,10,20,0.85)";
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(10,10,20,0.9)";
    ctx.beginPath();
    ctx.arc(x, y, (marker ? SHIP_R + 1 : 2.4) + 1.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = marker ? "#ffe9f4" : "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, marker ? SHIP_R + 1 : 2.4, 0, TAU);
    ctx.fill();
  }

  function drawBolts(sim) {
    const bo = sim.bolts;
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < bo.n; i++) {
      const b = bo.items[i];
      if (b.kind === "seeker") {
        const rot = Math.atan2(b.vy, b.vx) + Math.PI / 2;
        stamp("bolt_seeker", b.x, b.y, 1, rot);
      } else stamp(`bolt_${b.kind}`, b.x, b.y, b.kind === "wisp" ? 0.7 : 1);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function drawShots(sim) {
    const sh = sim.shots;
    ctx.strokeStyle = "rgba(255,170,90,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < sh.n; i++) {
      const o = sh.items[i];
      if (o.look !== "needle") continue;
      ctx.moveTo(o.x, o.y);
      ctx.lineTo(o.x - o.vx * 0.06, o.y - o.vy * 0.06);
    }
    ctx.stroke();
    for (let i = 0; i < sh.n; i++) {
      const o = sh.items[i];
      stamp(`shot_${o.look}`, o.x, o.y);
    }
  }

  function drawPickups(sim) {
    const pk = sim.pickups;
    for (let i = 0; i < pk.n; i++) {
      const p = pk.items[i];
      if (p.kind === "shard") {
        stamp("shard", p.x, p.y, 0.85 + 0.2 * Math.sin(time * 9 + p.x));
        continue;
      }
      const kind = p.kind === "weapon" ? capsuleOffer(p) : p.kind;
      const y = p.y + Math.sin(time * 4 + p.x) * 2;
      if (p.kind === "weapon" && p.age % 2.2 > 1.75) {
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x, y, 15 + ((p.age % 2.2) - 1.75) * 12, 0, TAU);
        ctx.stroke();
      }
      stamp(`cap_${kind}`, p.x, y, 1.1);
    }
  }

  function drawRocks(sim) {
    const ro = sim.rocks;
    for (let i = 0; i < ro.n; i++) {
      const r = ro.items[i];
      stamp("rock", r.x, r.y, r.r / 24, r.a);
    }
  }

  function drawFlashes(dt) {
    ctx.globalCompositeOperation = "lighter";
    for (let i = glowFlash.length - 1; i >= 0; i--) {
      const f = glowFlash[i];
      f.t += dt;
      if (f.t > 0.18 || glowFlash.length > 24) {
        glowFlash.splice(i, 1);
        continue;
      }
      glowDot("pink", f.x, f.y, 12, 0.7 * (1 - f.t / 0.18));
    }
    ctx.globalCompositeOperation = "source-over";
  }

  /** One frame. moving: the run is playing (the sea scrolls); dt in real seconds. */
  function draw(sim, dt, moving) {
    const sdt = slow.left > 0 ? dt * slow.rate : dt;
    if (slow.left > 0) {
      slow.left -= dt;
      if (slow.left <= 0) slow = { rate: 1, left: 0 };
    }
    time += sdt;
    if (moving) scrollT += sdt * (calm ? 0.35 : 1);
    fx.update(sdt);
    updateBreak(sdt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    backdrop.draw(ctx, scrollT, 1, s);
    const cam = fx.cam;
    const shx = calm ? 0 : (fx.rnd() - 0.5) * 2 * cam.shake;
    const shy = calm ? 0 : (fx.rnd() - 0.5) * 2 * cam.shake;
    // Outside a field narrower than the screen (sideways), the sea dims and the field's edges glow faintly.
    if (fx0 > 2) {
      ctx.fillStyle = "rgba(0,2,10,0.5)";
      ctx.fillRect(0, 0, fx0, cssH);
      ctx.fillRect(fx0 + W * s, 0, cssW - fx0 - W * s, cssH);
      ctx.fillStyle = "rgba(140,220,255,0.25)";
      ctx.fillRect(fx0 - 1, 0, 1, cssH);
      ctx.fillRect(fx0 + W * s, 0, 1, cssH);
    }
    ctx.save();
    ctx.translate(fx0 + shx * s, fy0 + shy * s);
    ctx.scale(s, s);
    // The window onto the field stays put; only what is inside it zooms.
    ctx.beginPath();
    ctx.rect(-4, -60, W + 8, H + 64);
    ctx.clip();
    const z = calm ? 0 : cam.zoom;
    if (z) {
      ctx.translate(cam.zx, cam.zy);
      ctx.scale(1 + z, 1 + z);
      ctx.translate(-cam.zx, -cam.zy);
    }
    if (sim) {
      drawCurrents(sim);
      drawLanes(sim);
      drawRocks(sim);
      drawPickups(sim);
      drawEnemies(sim);
      drawBoss(sim);
    }
    drawBreak();
    if (sim) {
      drawBolts(sim);
      drawShip(sim);
    }
    fx.draw(ctx);
    drawFlashes(sdt);
    if (sim) drawShots(sim);
    fx.drawPops(ctx, font);
    ctx.restore();
    // The field's ends fade into the sea when the screen is taller or wider than the field.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  return {
    sprites,
    fx,
    /** Lays the field out in the canvas (CSS pixels), between `top` and `bottom` margins; returns its rectangle. */
    resize(cw, ch, d, top = 0, bottom = 0) {
      cssW = Math.max(1, cw);
      cssH = Math.max(1, ch);
      dpr = Math.min(2, Math.max(1, d || 1));
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const availH = Math.max(100, cssH - top - bottom);
      s = Math.min(cssW / W, availH / H);
      fx0 = (cssW - W * s) / 2;
      fy0 = top + Math.max(0, (availH - H * s) / 2) * 0.35;
      sprites.setScale(s * dpr);
      backdrop.resize(cssW, cssH, Math.min(1.25, dpr * 0.7));
      return { x: fx0, y: fy0, s, w: W * s, h: H * s };
    },
    field: () => ({ x: fx0, y: fy0, s }),
    setLook(key) {
      backdrop.setScene(key);
    },
    setCalm(on) {
      calm = Boolean(on);
      fx.setCalm(calm);
    },
    setMarker(on) {
      marker = Boolean(on);
    },
    setFont(f) {
      font = f;
    },
    onEvents,
    draw,
    skip,
    reset() {
      fx.clear();
      breaking = null;
      slow = { rate: 1, left: 0 };
      shipGone = false;
      glowFlash.length = 0;
    },
    /** True while an effect still moves, so the loop must go on drawing. */
    busy: () => fx.busy() || Boolean(breaking) || slow.left > 0 || glowFlash.length > 0,
    breaking: () => Boolean(breaking),
    /** The rate the run should step at now: below 1 during slow motion. */
    timeScale: () => (slow.left > 0 ? slow.rate : 1),
  };
}
