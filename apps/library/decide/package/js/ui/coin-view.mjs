// The coin in 3D: a rose-gold coin with a raised rim and a reeded edge, a star in relief on heads and a sprig on
// tails (both drawn here), resting in a glazed dish drawn for this app. A flip follows the path worked out before
// it starts (js/tools/coin-motion.mjs), which ends on the side drawn by then. Nothing is drawn while it lies still.

import { COIN, restingCoin } from "../tools/coin-motion.mjs";
import { createLoop } from "./loop.mjs";
import { canvasTexture, createStage, frameCamera, softShadow } from "./three-stage.mjs";

const DISH = 1.6;
const LOOK = {
  light: { floor: "#e6bfca", flecks: ["#d39aab", "#f7e3e6", "#c47f95", "#e9b55e"], rim: "#8c1f50" },
  dark: { floor: "#2a1b31", flecks: ["#41304b", "#513a5a", "#1b1220", "#9a7347"], rim: "#5a1b3d" },
};

/** One face of the coin: a colour picture and a height picture (light = raised). */
function facePictures(side) {
  const S = 512;
  const col = document.createElement("canvas");
  const bump = document.createElement("canvas");
  col.width = col.height = bump.width = bump.height = S;
  const c = col.getContext("2d");
  const b = bump.getContext("2d");
  const field = c.createRadialGradient(S * 0.36, S * 0.3, S * 0.05, S / 2, S / 2, S * 0.55);
  field.addColorStop(0, "#e8a98f");
  field.addColorStop(1, "#b9705a");
  c.fillStyle = field;
  c.fillRect(0, 0, S, S);
  b.fillStyle = "#6a6a6a";
  b.fillRect(0, 0, S, S);
  const both = (fn) => {
    c.save();
    b.save();
    fn(c, "#ffe6d6", "#8f4a3a");
    fn(b, "#ffffff", "#ffffff");
    c.restore();
    b.restore();
  };
  // A ring of small beads inside the rim.
  both((g, fill) => {
    g.fillStyle = fill;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      g.beginPath();
      g.arc(S / 2 + Math.cos(a) * S * 0.405, S / 2 + Math.sin(a) * S * 0.405, S * 0.011, 0, Math.PI * 2);
      g.fill();
    }
  });
  if (side === "heads") {
    // An eight-pointed star with fine rays between its points.
    both((g, fill, line) => {
      g.translate(S / 2, S / 2);
      g.strokeStyle = fill;
      g.lineWidth = S * 0.006;
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2 + Math.PI / 32;
        g.beginPath();
        g.moveTo(Math.cos(a) * S * 0.12, Math.sin(a) * S * 0.12);
        g.lineTo(Math.cos(a) * S * 0.33, Math.sin(a) * S * 0.33);
        g.stroke();
      }
      g.beginPath();
      for (let k = 0; k < 16; k++) {
        const r = (k % 2 ? 0.115 : 0.3) * S;
        const a = (k / 16) * Math.PI * 2 - Math.PI / 2;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = S * 0.008;
      g.strokeStyle = line;
      if (line !== fill) g.stroke();
      g.beginPath();
      g.arc(0, 0, S * 0.06, 0, Math.PI * 2);
      g.fillStyle = line === fill ? "#d0d0d0" : "#e7a993";
      g.fill();
    });
  } else {
    // A sprig: a stem with three leaves.
    both((g, fill, line) => {
      g.translate(S / 2, S / 2 + S * 0.03);
      g.scale(S / 120, S / 120);
      g.translate(-50, -55);
      g.lineCap = "round";
      g.lineJoin = "round";
      g.strokeStyle = fill;
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(50, 84);
      g.quadraticCurveTo(51, 55, 50, 26);
      g.stroke();
      const leaf = (x, y, w, h, turn) => {
        g.save();
        g.translate(x, y);
        g.rotate(turn);
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(w * 0.55, -h * 0.6, 0, -h);
        g.quadraticCurveTo(-w * 0.55, -h * 0.6, 0, 0);
        g.fillStyle = fill;
        g.fill();
        g.lineWidth = 0.9;
        g.strokeStyle = line;
        if (line !== fill) {
          g.stroke();
          g.beginPath();
          g.moveTo(0, -1);
          g.lineTo(0, -h * 0.85);
          g.stroke();
        }
        g.restore();
      };
      leaf(50, 64, 16, 26, -1.0);
      leaf(50, 52, 16, 26, 1.0);
      leaf(50, 30, 14, 22, 0);
    });
  }
  return { col, bump };
}

function edgePicture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 8;
  const g = c.getContext("2d");
  for (let x = 0; x < 64; x++) {
    const v = Math.round(128 + 110 * Math.sin((x / 64) * Math.PI * 2));
    g.fillStyle = `rgb(${v}, ${v}, ${v})`;
    g.fillRect(x, 0, 1, 8);
  }
  return c;
}

function floorPicture(look) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = look.floor;
  g.fillRect(0, 0, 512, 512);
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 700; i++) {
    g.globalAlpha = 0.25 + rnd() * 0.45;
    g.fillStyle = look.flecks[i % look.flecks.length];
    g.beginPath();
    g.ellipse(rnd() * 512, rnd() * 512, 0.6 + rnd() * 2.2, 0.5 + rnd() * 1.6, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  const v = g.createRadialGradient(256, 256, 60, 256, 256, 256);
  v.addColorStop(0, "rgba(255, 255, 255, 0.14)");
  v.addColorStop(0.75, "rgba(0, 0, 0, 0)");
  v.addColorStop(1, "rgba(40, 0, 25, 0.3)");
  g.fillStyle = v;
  g.fillRect(0, 0, 512, 512);
  return c;
}

/**
 * The view: { show(side), flip(plan) → Promise, skip(), setDark(dark), resize(), dispose(), flipping }.
 * `onImpact(strength)` as the coin lands, hops and taps the dish.
 */
export function createCoinView({ THREE, host, dark, onImpact, onLost }) {
  const stage = createStage(THREE, host, { dark, fov: 32, onLost });
  if (!stage) return null;
  const { scene, camera, renderer, key } = stage;
  let isDark = dark;
  let play = null;
  let fade = null;
  let side = "heads";
  let yaw = 0.2;
  const loop = createLoop(draw);

  const metal = (opts) =>
    new THREE.MeshStandardMaterial(Object.assign({ metalness: 1, roughness: 0.24, envMapIntensity: 1.5 }, opts));
  const faces = ["heads", "tails"].map((s) => {
    const p = facePictures(s);
    const map = canvasTexture(THREE, renderer, p.col);
    const bumpMap = canvasTexture(THREE, renderer, p.bump, false);
    return metal({ map, bumpMap, bumpScale: 4 });
  });
  const reeds = canvasTexture(THREE, renderer, edgePicture(), false);
  reeds.wrapS = THREE.RepeatWrapping;
  reeds.repeat.set(70, 1);
  const edge = metal({ color: "#d48d74", bumpMap: reeds, bumpScale: 3, roughness: 0.3 });
  const coin = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(COIN.radius, COIN.radius, COIN.thickness * 0.8, 96, 1), [
    edge,
    faces[0],
    faces[1],
  ]);
  body.castShadow = true;
  body.receiveShadow = true;
  coin.add(body);
  for (const y of [1, -1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(COIN.radius - 0.045, 0.05, 14, 96), edge);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = (y * COIN.thickness) / 2 - y * 0.05;
    rim.castShadow = true;
    coin.add(rim);
  }
  scene.add(coin);

  let dish = null;
  function buildDish() {
    if (dish) {
      scene.remove(dish);
      dish.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    const look = isDark ? LOOK.dark : LOOK.light;
    dish = new THREE.Group();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(DISH + 0.1, 72),
      new THREE.MeshStandardMaterial({
        map: canvasTexture(THREE, renderer, floorPicture(look)),
        roughness: 0.6,
        envMapIntensity: 0.6,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    dish.add(floor);
    const profile = [
      [DISH - 0.02, -0.04],
      [DISH + 0.06, 0.03],
      [DISH + 0.2, 0.16],
      [DISH + 0.3, 0.32],
      [DISH + 0.4, 0.42],
      [DISH + 0.52, 0.42],
      [DISH + 0.6, 0.32],
      [DISH + 0.6, -0.08],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const rim = new THREE.Mesh(
      new THREE.LatheGeometry(profile, 96),
      new THREE.MeshPhysicalMaterial({
        color: look.rim,
        roughness: 0.36,
        clearcoat: 0.8,
        clearcoatRoughness: 0.2,
        side: THREE.DoubleSide,
      }),
    );
    rim.castShadow = true;
    rim.receiveShadow = true;
    dish.add(rim);
    const under = new THREE.Mesh(
      new THREE.PlaneGeometry(DISH * 2 + 3, DISH * 2 + 3),
      new THREE.MeshBasicMaterial({
        map: softShadow(THREE, isDark ? 0.6 : 0.32),
        transparent: true,
        depthWrite: false,
      }),
    );
    under.rotation.x = -Math.PI / 2;
    under.position.set(0, -0.2, 0.3);
    dish.add(under);
    scene.add(dish);
  }
  buildDish();
  Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 30 });
  key.shadow.camera.updateProjectionMatrix();

  function frame() {
    if (!stage.width) return;
    camera.position.set(0, 0.86, 0.5).normalize().multiplyScalar(14);
    const look = new THREE.Vector3(0, 0.3, 0);
    const pts = [];
    const r = DISH + 0.65;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0.4, Math.sin(a) * r));
    }
    pts.push(new THREE.Vector3(0, 2.2, 0.6), new THREE.Vector3(0, 2.3, -1), new THREE.Vector3(1, 2.2, 0));
    pts.push(new THREE.Vector3(-1, 2.2, 0));
    frameCamera(THREE, camera, pts, look, 0.95);
  }

  function pose(p) {
    coin.position.set(p.pos[0], p.pos[1], p.pos[2]);
    coin.quaternion.set(p.quat[0], p.quat[1], p.quat[2], p.quat[3]);
  }

  function draw(now) {
    let moving = false;
    if (play) {
      if (play.start < 0) play.start = now;
      const ms = play.skip ? play.plan.duration : Math.min(play.plan.duration, now - play.start);
      pose(play.plan.at(ms));
      if (!play.skip) {
        for (const hit of play.plan.impacts) if (hit.t > play.last && hit.t <= ms && onImpact) onImpact(hit.strength);
      }
      play.last = ms;
      if (ms >= play.plan.duration) {
        side = play.plan.side;
        yaw = play.plan.yaw;
        const done = play.resolve;
        play = null;
        done();
      } else moving = true;
    }
    if (fade) {
      if (fade.start < 0) fade.start = now;
      const u = Math.min(1, (now - fade.start) / 300);
      stage.canvas.style.opacity = String(0.3 + 0.7 * u);
      if (u >= 1) {
        fade = null;
        stage.canvas.style.opacity = "";
      } else moving = true;
    }
    stage.render();
    return moving;
  }

  const view = {
    get flipping() {
      return Boolean(play);
    },
    show(s) {
      side = s;
      if (stage.resize()) frame();
      if (!play) pose(restingCoin(side, yaw));
      loop.wake();
    },
    /** Plays a flip planned by planFlip; a calm plan fades the new side in. */
    flip(plan) {
      return new Promise((resolve) => {
        if (plan.calm) {
          side = plan.side;
          pose(restingCoin(side, yaw));
          fade = { start: -1 };
          resolve();
          loop.wake();
          return;
        }
        play = { plan, start: -1, last: -1, resolve };
        loop.wake();
      });
    },
    skip() {
      if (play) play.skip = true;
      loop.wake();
    },
    setDark(d) {
      if (d === isDark) return;
      isDark = d;
      stage.setDark(d);
      buildDish();
      loop.wake();
    },
    resize() {
      if (stage.resize()) frame();
      loop.wake();
    },
    dispose() {
      stage.dispose();
    },
    get lost() {
      return stage.lost;
    },
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(() => view.resize()).observe(host);
  return view;
}
