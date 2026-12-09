// The dice in 3D: ivory dice with rounded edges and engraved berry numbers (pips on the six-sided die) under a
// clear coat, in a glazed tray drawn for this app, lit from above with soft shadows. A throw is worked out in full
// first (js/tools/dice-physics.mjs) and then played back; each die's picture is turned onto itself so that the
// value drawn before the throw ends on top (js/tools/dice-geometry.mjs). Kept dice stay where they lie while the
// others fly. With less motion asked for, the dice do not fly: each tips over in its place onto its value
// (planTip). Nothing is drawn while nothing moves.

import { dieShape, meshData, symmetry } from "../tools/dice-geometry.mjs";
import { FRAME_MS, planThrow, planTip, restLayout, traySize } from "../tools/dice-physics.mjs";
import { qMul, qSlerp } from "../tools/vec.mjs";
import { createLoop } from "./loop.mjs";
import { canvasTexture, createStage, frameCamera, softShadow } from "./three-stage.mjs";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const DIE = { body: "#fbf5ec", ink: "#b02a5f", deep: "#6e1036" };
const TRAY = {
  light: { floor: "#e6bfca", flecks: ["#d39aab", "#f7e3e6", "#c47f95", "#e9b55e", "#b86a85"], wall: "#8c1f50" },
  dark: { floor: "#2a1b31", flecks: ["#41304b", "#513a5a", "#1b1220", "#9a7347", "#6a3a5c"], wall: "#5a1b3d" },
};
const WALL_H = 0.5;
const WALL_T = 0.22;
const PIPS = {
  1: [[0, 0]],
  2: [
    [-0.55, 0.55],
    [0.55, -0.55],
  ],
  3: [
    [-0.6, 0.6],
    [0, 0],
    [0.6, -0.6],
  ],
  4: [
    [-0.55, 0.55],
    [0.55, 0.55],
    [-0.55, -0.55],
    [0.55, -0.55],
  ],
  5: [
    [-0.58, 0.58],
    [0.58, 0.58],
    [0, 0],
    [-0.58, -0.58],
    [0.58, -0.58],
  ],
  6: [
    [-0.55, 0.62],
    [0.55, 0.62],
    [-0.55, 0],
    [0.55, 0],
    [-0.55, -0.62],
    [0.55, -0.62],
  ],
};
const SIZE = { 4: 0.165, 8: 0.3, 10: 0.27, 12: 0.29, 20: 0.22 };

/** The face pictures of one kind of die: a colour sheet and a height sheet (dark = engraved). */
function paintSheets(md, sides) {
  const S = 1024;
  const cs = S / md.grid;
  const col = document.createElement("canvas");
  const bump = document.createElement("canvas");
  col.width = col.height = bump.width = bump.height = S;
  const c = col.getContext("2d");
  const b = bump.getContext("2d");
  c.fillStyle = DIE.body;
  c.fillRect(0, 0, S, S);
  b.fillStyle = "#ffffff";
  b.fillRect(0, 0, S, S);
  const text = (ctx, value, x, y, size, rot, ink) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.font = `800 ${size}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const line = sides >= 10 && (value === 6 || value === 9);
    const draw = (dy, fill) => {
      ctx.fillStyle = fill;
      ctx.fillText(String(value), 0, size * 0.05 + dy);
      if (line) ctx.fillRect(-size * 0.24, size * 0.5 + dy, size * 0.48, size * 0.08);
    };
    if (ink) {
      draw(-size * 0.035, DIE.deep);
      draw(size * 0.015, DIE.ink);
    } else {
      ctx.filter = "blur(1.5px)";
      draw(0, "#000000");
    }
    ctx.restore();
  };
  for (const f of md.faces) {
    const ox = (f.cell % md.grid) * cs;
    const oy = Math.floor(f.cell / md.grid) * cs;
    const at = (x, y) => [ox + (0.5 + x) * cs, oy + (0.5 - y) * cs];
    const [cx, cy] = at(0, 0);
    // A faint glow in the middle of each face, as light through the resin.
    const glow = c.createRadialGradient(cx, cy, 0, cx, cy, cs * 0.5);
    glow.addColorStop(0, "rgba(255, 255, 255, 0.5)");
    glow.addColorStop(1, "rgba(255, 255, 255, 0)");
    c.fillStyle = glow;
    c.fillRect(ox, oy, cs, cs);
    if (sides === 6) {
      const h = 0.33 * cs;
      for (const [px, py] of PIPS[f.value]) {
        const [x, y] = [cx + px * h, cy - py * h];
        const r = (f.value === 1 ? 0.3 : 0.21) * h;
        const g = c.createRadialGradient(x + r * 0.25, y + r * 0.3, r * 0.1, x, y, r);
        g.addColorStop(0, DIE.ink);
        g.addColorStop(1, DIE.deep);
        c.fillStyle = g;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
        const d = b.createRadialGradient(x, y, 0, x, y, r * 1.15);
        d.addColorStop(0, "#000000");
        d.addColorStop(0.75, "#202020");
        d.addColorStop(1, "#ffffff");
        b.fillStyle = d;
        b.beginPath();
        b.arc(x, y, r * 1.15, 0, Math.PI * 2);
        b.fill();
      }
    } else if (sides === 4) {
      for (const k of f.corners) {
        const [x, y] = at(k.x * 0.56, k.y * 0.56);
        const rot = Math.atan2(k.x, k.y);
        text(c, k.value, x, y, SIZE[4] * cs, rot, true);
        text(b, k.value, x, y, SIZE[4] * cs, rot, false);
      }
    } else {
      text(c, f.value, cx, cy, SIZE[sides] * cs, 0, true);
      text(b, f.value, cx, cy, SIZE[sides] * cs, 0, false);
    }
  }
  return { col, bump };
}

function roundedRect(THREE, w, d, r, path = false) {
  const s = path ? new THREE.Path() : new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** The tray's floor: a glaze with small flecks, darker where it meets the walls. */
function floorPicture(look, w, d) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = Math.round((512 * d) / w);
  const g = c.getContext("2d");
  g.fillStyle = look.floor;
  g.fillRect(0, 0, c.width, c.height);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 900; i++) {
    g.globalAlpha = 0.25 + rnd() * 0.45;
    g.fillStyle = look.flecks[i % look.flecks.length];
    g.beginPath();
    g.ellipse(rnd() * c.width, rnd() * c.height, 0.6 + rnd() * 2.2, 0.5 + rnd() * 1.6, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  const v = g.createRadialGradient(
    c.width / 2,
    c.height / 2,
    c.height * 0.2,
    c.width / 2,
    c.height / 2,
    c.width * 0.62,
  );
  v.addColorStop(0, "rgba(255, 255, 255, 0.12)");
  v.addColorStop(0.7, "rgba(0, 0, 0, 0)");
  v.addColorStop(1, "rgba(40, 0, 25, 0.22)");
  g.fillStyle = v;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/**
 * The view: { setDice({ sides, count, values, held, dark }), roll({ values, held, seed, calm }) → Promise,
 * skip(), places() → [{ x, y, r }] of the dice in CSS pixels inside `host`, resize(), dispose(), rolling }.
 * `onImpact(strength)` for each hit, `onSettle(k)` as die k comes to rest, `onLayout()` when the dice moved on
 * the screen (so their buttons can follow), `onLost()` when the phone took the graphics away.
 */
export function createDiceView({ THREE, host, dark, onImpact, onSettle, onLayout, onLost }) {
  const stage = createStage(THREE, host, { dark, onLost });
  if (!stage) return null;
  const { scene, camera, renderer, key } = stage;
  let isDark = dark;
  let sides = 0;
  let count = 0;
  let shape = null;
  let geo = null;
  let mat = null;
  let tray = null;
  let trayGroup = null;
  const dice = [];
  const rings = [];
  let poses = [];
  let held = [];
  let play = null;
  let lastSound = -1;
  const loop = createLoop(draw);

  function material() {
    const md = meshData(shape);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(md.positions, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(md.normals, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(md.uvs, 2));
    g.computeBoundingSphere();
    const { col, bump } = paintSheets(md, sides);
    const m = new THREE.MeshPhysicalMaterial({
      map: canvasTexture(THREE, renderer, col),
      bumpMap: canvasTexture(THREE, renderer, bump, false),
      bumpScale: 3,
      roughness: 0.34,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.14,
      sheen: 0.3,
      sheenColor: new THREE.Color("#ffe9ef"),
      envMapIntensity: 0.9,
    });
    return { g, m };
  }

  function buildTray() {
    if (trayGroup) {
      scene.remove(trayGroup);
      trayGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    const look = isDark ? TRAY.dark : TRAY.light;
    const { w, d, corner } = tray;
    trayGroup = new THREE.Group();
    const floorShape = roundedRect(THREE, w + 0.4, d + 0.4, corner + 0.2);
    const fg = new THREE.ShapeGeometry(floorShape, 12);
    fg.rotateX(-Math.PI / 2);
    const pos = fg.getAttribute("position");
    const uv = fg.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, 1 - (pos.getZ(i) + d / 2) / d);
    const floor = new THREE.Mesh(
      fg,
      new THREE.MeshStandardMaterial({
        map: canvasTexture(THREE, renderer, floorPicture(look, w, d)),
        roughness: 0.62,
        metalness: 0,
        envMapIntensity: 0.6,
      }),
    );
    floor.receiveShadow = true;
    trayGroup.add(floor);
    const outer = roundedRect(THREE, w + 2 * WALL_T, d + 2 * WALL_T, corner + WALL_T);
    outer.holes.push(roundedRect(THREE, w + 0.24, d + 0.24, corner + 0.12, true));
    const wg = new THREE.ExtrudeGeometry(outer, {
      depth: WALL_H,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.12,
      bevelSegments: 5,
      curveSegments: 14,
    });
    wg.rotateX(-Math.PI / 2);
    const wall = new THREE.Mesh(
      wg,
      new THREE.MeshPhysicalMaterial({
        color: look.wall,
        roughness: 0.38,
        metalness: 0,
        clearcoat: 0.8,
        clearcoatRoughness: 0.2,
        envMapIntensity: 0.8,
      }),
    );
    wall.castShadow = true;
    wall.receiveShadow = true;
    trayGroup.add(wall);
    const under = new THREE.Mesh(
      new THREE.PlaneGeometry(w + 2 * WALL_T + 2.2, d + 2 * WALL_T + 2.2),
      new THREE.MeshBasicMaterial({
        map: softShadow(THREE, isDark ? 0.6 : 0.32),
        transparent: true,
        depthWrite: false,
      }),
    );
    under.rotation.x = -Math.PI / 2;
    under.position.y = -0.2;
    under.position.z = 0.25;
    trayGroup.add(under);
    scene.add(trayGroup);
    // The light's shadow covers just the tray, so its few pixels go where the dice are.
    const half = Math.max(w, d) / 2 + 1.2;
    Object.assign(key.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 30 });
    key.shadow.camera.updateProjectionMatrix();
    frame();
  }

  function frame() {
    if (!stage.width) return;
    camera.position.set(0, 0.78, 0.63).normalize().multiplyScalar(14);
    const look = new THREE.Vector3(0, 0, 0.15);
    const pts = [];
    const hw = tray.w / 2 + WALL_T + 0.1;
    const hd = tray.d / 2 + WALL_T + 0.1;
    for (const x of [-hw, hw])
      for (const z of [-hd, hd]) for (const y of [0, WALL_H + 0.1]) pts.push(new THREE.Vector3(x, y, z));
    frameCamera(THREE, camera, pts, look, 0.985);
  }

  function ensureDice() {
    while (dice.length < count) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
      dice.push(m);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1.12, 48),
        new THREE.MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.9, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      scene.add(ring);
      rings.push(ring);
    }
    while (dice.length > count) {
      scene.remove(dice.pop());
      const r = rings.pop();
      scene.remove(r);
      r.geometry.dispose();
      r.material.dispose();
    }
    dice.forEach((m) => {
      m.geometry = geo;
      m.material = mat;
    });
  }

  function place(k, pos, quat) {
    const m = dice[k];
    m.position.set(pos[0], pos[1], pos[2]);
    m.quaternion.set(quat[0], quat[1], quat[2], quat[3]);
    const r = rings[k];
    r.position.set(pos[0], 0.012, pos[2]);
    r.scale.setScalar(shape.radius * 1.02);
    r.visible = Boolean(held[k]);
  }

  function showPoses() {
    poses.forEach((p, k) => place(k, p.pos, p.quat));
  }

  function aspect() {
    return stage.width ? stage.height / stage.width / 0.86 : 0.8;
  }

  const view = {
    get rolling() {
      return Boolean(play);
    },
    /** The dice to show: rebuilt when the kind or the number changes, turned to show `values` otherwise. */
    setDice(next) {
      stage.resize();
      const kind = next.sides !== sides;
      if (next.dark !== isDark) {
        isDark = next.dark;
        stage.setDark(isDark);
        if (tray) buildTray();
      }
      if (kind) {
        if (geo) geo.dispose();
        if (mat) {
          mat.map.dispose();
          mat.bumpMap.dispose();
          mat.dispose();
        }
        sides = next.sides;
        shape = dieShape(sides);
        const made = material();
        geo = made.g;
        mat = made.m;
      }
      held = next.held.slice();
      const t = traySize(next.count, aspect());
      const resized = !tray || Math.abs(t.w - tray.w) > 0.01 || Math.abs(t.d - tray.d) > 0.05;
      if (resized) {
        tray = t;
        buildTray();
      }
      if (kind || resized || next.count !== count || next.relayout) {
        count = next.count;
        ensureDice();
        poses = restLayout(sides, count, tray, next.values);
      } else {
        // Same dice: a die that shows another value is turned to show its own where it lies.
        poses = poses.map((p, k) => {
          const v = next.values[k];
          if (!v || topValue(p.quat) === v) return p;
          const yaw = Math.atan2(p.quat[1], p.quat[3]) * 2;
          return { pos: [p.pos[0], shape.restHeight[v - 1], p.pos[2]], quat: restingTurn(shape, v, yaw) };
        });
      }
      showPoses();
      loop.wake();
      if (onLayout) onLayout();
    },
    setHeld(next) {
      held = next.slice();
      showPoses();
      loop.wake();
    },
    /** Throws the dice not kept so that they end showing `values`; resolves when every die lies still. */
    roll({ values, held: keep, seed, calm }) {
      held = keep.slice();
      return new Promise((resolve) => {
        if (calm) {
          const tip = planTip({ sides, held: keep, poses, values, seed });
          play = { tip, start: -1, settled: values.map((v, k) => Boolean(keep[k])), resolve };
          loop.wake();
          return;
        }
        const plan = planThrow({
          sides,
          held: keep,
          poses,
          tray,
          seed,
          budgetMs: 45,
          clock: () => performance.now(),
        });
        const syms = values.map((v, k) => (keep[k] ? [0, 0, 0, 1] : symmetry(shape, v, plan.tops[k])));
        play = { plan, syms, start: -1, last: -1, settled: values.map((v, k) => Boolean(keep[k])), resolve };
        loop.wake();
      });
    },
    skip() {
      if (play) play.skip = true;
      loop.wake();
    },
    /** Where each die lies on the screen, for the buttons over them. */
    places() {
      const out = [];
      if (!stage.width) return out;
      const v = new THREE.Vector3();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      dice.forEach((m) => {
        v.copy(m.position).project(camera);
        const x = ((v.x + 1) / 2) * stage.width;
        const y = ((1 - v.y) / 2) * stage.height;
        v.copy(m.position).addScaledVector(right, shape.radius).project(camera);
        const r = Math.abs(((v.x + 1) / 2) * stage.width - x);
        out.push({ x, y, r });
      });
      return out;
    },
    resize() {
      if (!stage.resize()) return;
      if (tray) {
        const t = traySize(count, aspect());
        if (!play && (Math.abs(t.d - tray.d) > 0.05 || Math.abs(t.w - tray.w) > 0.01)) {
          tray = t;
          buildTray();
          poses = restLayout(
            sides,
            count,
            tray,
            poses.map((p) => topValue(p.quat)),
          );
          showPoses();
        } else frame();
      }
      loop.wake();
      if (onLayout) onLayout();
    },
    wake: () => loop.wake(),
    dispose() {
      stage.dispose();
    },
    get lost() {
      return stage.lost;
    },
  };

  function topValue(q) {
    let best = 1;
    let up = -2;
    shape.readDirs.forEach((r, i) => {
      const y = new THREE.Vector3(r[0], r[1], r[2]).applyQuaternion(new THREE.Quaternion(q[0], q[1], q[2], q[3])).y;
      if (y > up) {
        up = y;
        best = i + 1;
      }
    });
    return best;
  }

  /** One frame of the calm throw: each die tips onto its face, with a soft click as it comes to rest. */
  function drawTip(now) {
    const { tip } = play;
    if (play.start < 0) play.start = now;
    const ms = play.skip ? tip.duration : Math.min(tip.duration, now - play.start);
    for (let k = 0; k < count; k++) {
      const p = tip.at(k, ms);
      place(k, p.pos, p.quat);
    }
    tip.settle.forEach((t, k) => {
      if (play.settled[k] || ms < t) return;
      play.settled[k] = true;
      if (!play.skip && onImpact && now - lastSound > 22) {
        lastSound = now;
        onImpact(0.4);
      }
      if (onSettle) onSettle(k);
    });
    if (ms < tip.duration) return true;
    poses = tip.final.map((p) => ({ pos: p.pos.slice(), quat: p.quat.slice() }));
    showPoses();
    const done = play.resolve;
    play = null;
    done();
    if (onLayout) onLayout();
    return false;
  }

  function draw(now) {
    let moving = false;
    if (play && play.tip) moving = drawTip(now);
    else if (play) {
      const { plan, syms } = play;
      if (play.start < 0) play.start = now;
      const ms = play.skip ? plan.duration : Math.min(plan.duration, now - play.start);
      const f = ms / FRAME_MS;
      const i0 = Math.min(plan.frames.length - 1, Math.floor(f));
      const i1 = Math.min(plan.frames.length - 1, i0 + 1);
      const a = f - i0;
      const A = plan.frames[i0];
      const B = plan.frames[i1];
      for (let k = 0; k < count; k++) {
        const o = k * 7;
        const pos = [
          A[o] + (B[o] - A[o]) * a,
          A[o + 1] + (B[o + 1] - A[o + 1]) * a,
          A[o + 2] + (B[o + 2] - A[o + 2]) * a,
        ];
        const q = qSlerp([A[o + 3], A[o + 4], A[o + 5], A[o + 6]], [B[o + 3], B[o + 4], B[o + 5], B[o + 6]], a);
        place(k, pos, qMul(q, syms[k]));
        if (held[k]) rings[k].visible = true;
      }
      if (!play.skip) {
        for (const hit of plan.impacts) {
          if (hit.t > play.last && hit.t <= ms && onImpact && now - lastSound > 22) {
            lastSound = now;
            onImpact(hit.strength);
          }
        }
      }
      play.last = ms;
      plan.settle.forEach((t, k) => {
        if (!play.settled[k] && ms >= t) {
          play.settled[k] = true;
          if (onSettle) onSettle(k);
        }
      });
      if (ms >= plan.duration) {
        poses = plan.final.map((tg, k) => ({ pos: tg.x.slice(), quat: qMul(tg.q, syms[k]) }));
        showPoses();
        const done = play.resolve;
        play = null;
        done();
        if (onLayout) onLayout();
      } else moving = true;
    }
    stage.render();
    return moving;
  }

  if (typeof ResizeObserver === "function") new ResizeObserver(() => view.resize()).observe(host);
  return view;
}
