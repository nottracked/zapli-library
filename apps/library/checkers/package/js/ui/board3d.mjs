// The lit 3D board, drawn with three.js from Zapli's built-in library shelf (index.html names its exact address;
// Zapli serves the file from the phone, offline). A board of wood or stone with a frame and felt trays above and
// below it, turned pieces with a knurled rim and a lacquered top, kings stacked two high with a gold crown, soft
// shadows from a warm light at the upper left, and a camera that rests almost straight above, so every square
// stays readable and tappable. It draws what the view hands it each frame (board.mjs), the same frame the flat
// board draws: the moving piece in its arc, the captured pieces tumbling to the tray, the crown dropping, sparks,
// the marks, the board turning for the far player, and the camera leaning in on the last jump.
import { boardLook, pieceLook, paintBoard, paintFelt } from "./looks.mjs";
import { PIECE_H } from "./motion.mjs";

const FRAME = 0.42;
const TILT = (11 * Math.PI) / 180; // the camera's lean from straight above
const FOV = 18;

/** The light around the scene for the lacquer to reflect: a warm room with two bright windows. */
function studio(dark) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, dark ? "#4a4250" : "#efe4d8");
  sky.addColorStop(0.5, dark ? "#2a2430" : "#b49a88");
  sky.addColorStop(1, dark ? "#0c0a0e" : "#3a281f");
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 128);
  const panel = (x, y, w, h, a) => {
    const p = g.createRadialGradient(x, y, 0, x, y, Math.max(w, h));
    p.addColorStop(0, `rgba(255,250,240,${a})`);
    p.addColorStop(1, "rgba(255,250,240,0)");
    g.fillStyle = p;
    g.fillRect(x - w * 2, y - h * 2, w * 4, h * 4);
  };
  panel(70, 30, 30, 14, 1);
  panel(190, 38, 40, 10, 0.8);
  return c;
}

function crownShape(THREE, s) {
  const sh = new THREE.Shape();
  sh.moveTo(-0.62 * s, -0.36 * s);
  sh.lineTo(-0.74 * s, 0.3 * s);
  sh.lineTo(-0.34 * s, 0.02 * s);
  sh.lineTo(0, 0.52 * s);
  sh.lineTo(0.34 * s, 0.02 * s);
  sh.lineTo(0.74 * s, 0.3 * s);
  sh.lineTo(0.62 * s, -0.36 * s);
  sh.closePath();
  return sh;
}

export function createDeep(THREE, host, { onLost } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "board-canvas gl";
  canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    return null;
  }
  host.appendChild(canvas);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 120);
  const hemi = new THREE.HemisphereLight(0xfff6ea, 0x3a2a22, 0.55);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0dc, 2.5);
  key.position.set(-7, 10, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.015;
  key.shadow.radius = 3;
  const sc = key.shadow.camera;
  sc.left = -9;
  sc.right = 9;
  sc.top = 9;
  sc.bottom = -9;
  sc.near = 1;
  sc.far = 40;
  scene.add(key);
  scene.add(key.target);
  const rim = new THREE.DirectionalLight(0xc8dcff, 0.55);
  rim.position.set(6, 5, -7);
  scene.add(rim);
  let env = null;

  const world = new THREE.Group();
  scene.add(world);
  let n = 8;
  let look = { board: "walnut", pieces: "ebony", dark: false };
  let built = "";
  let slab = null;
  let trays = [];
  let ground = null;
  const textures = {};

  // ---- materials and shapes shared by every piece

  const ridges = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 16;
    const g = c.getContext("2d");
    g.fillStyle = "#808080";
    g.fillRect(0, 0, 256, 16);
    for (let x = 0; x < 256; x += 4) {
      g.fillStyle = "#e0e0e0";
      g.fillRect(x, 0, 2, 16);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    return t;
  })();
  const discGeo = (() => {
    const pts = [
      [0, 0],
      [0.36, 0],
      [0.395, 0.01],
      [0.412, 0.04],
      [0.412, 0.13],
      [0.398, 0.158],
      [0.37, PIECE_H],
      [0.33, PIECE_H + 0.002],
      [0.306, PIECE_H - 0.004],
      [0.292, PIECE_H - 0.014],
      [0.276, PIECE_H - 0.002],
      [0.24, PIECE_H + 0.01],
      [0.16, PIECE_H + 0.019],
      [0.08, PIECE_H + 0.023],
      [0, PIECE_H + 0.024],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 56);
  })();
  const crownGeo = new THREE.ExtrudeGeometry(crownShape(THREE, 0.2), {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  crownGeo.rotateX(-Math.PI / 2);
  const pieceMat = {
    1: new THREE.MeshPhysicalMaterial({
      roughness: 0.3,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      bumpMap: ridges,
      bumpScale: 0.5,
    }),
    "-1": new THREE.MeshPhysicalMaterial({
      roughness: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      bumpMap: ridges,
      bumpScale: 0.5,
    }),
  };
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe8b54a,
    metalness: 1,
    roughness: 0.26,
    emissive: 0x3a2400,
    emissiveIntensity: 0.25,
  });

  const pool = [];
  function pieceObj(i) {
    if (pool[i]) return pool[i];
    const grp = new THREE.Group();
    const disc = new THREE.Mesh(discGeo, pieceMat[1]);
    disc.castShadow = true;
    disc.receiveShadow = true;
    const top = new THREE.Mesh(discGeo, pieceMat[1]);
    top.position.y = PIECE_H;
    top.castShadow = true;
    top.receiveShadow = true;
    const crown = new THREE.Mesh(crownGeo, goldMat);
    crown.position.y = PIECE_H * 2 - 0.008;
    crown.castShadow = false;
    grp.add(disc, top, crown);
    world.add(grp);
    pool[i] = { grp, disc, top, crown };
    return pool[i];
  }

  // ---- marks: flat shapes just above the board

  const markMat = (color, opacity, additive = false) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
  const ringGeo = new THREE.RingGeometry(0.43, 0.5, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const thinRingGeo = new THREE.RingGeometry(0.24, 0.31, 40);
  thinRingGeo.rotateX(-Math.PI / 2);
  const dotGeo = new THREE.CircleGeometry(0.14, 28);
  dotGeo.rotateX(-Math.PI / 2);
  const smallDotGeo = new THREE.CircleGeometry(0.07, 20);
  smallDotGeo.rotateX(-Math.PI / 2);
  const tileGeo = new THREE.PlaneGeometry(1, 1);
  tileGeo.rotateX(-Math.PI / 2);
  const glowGeo = new THREE.RingGeometry(0.42, 0.62, 56);
  glowGeo.rotateX(-Math.PI / 2);
  const marks = new THREE.Group();
  world.add(marks);
  const markPools = {};
  function mark(kind, i, geo, mat) {
    const list = markPools[kind] || (markPools[kind] = []);
    if (!list[i]) {
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 2;
      marks.add(m);
      list[i] = m;
    }
    return list[i];
  }
  const mats = {
    accent: markMat(0xd1495b, 0.95),
    accentSoft: markMat(0xd1495b, 0.4),
    white: markMat(0xffffff, 0.85),
    must: markMat(0xf0a030, 0.95),
    gold: markMat(0xf2c25a, 0.95),
    last: markMat(0xffd666, 0.26),
    refused: markMat(0xdc2828, 0.45),
    glow: markMat(0xffd27a, 0.9, true),
  };

  // Sparks: a cloud of points with a soft round picture, added light.
  const sparkTex = (() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.3, "rgba(255,230,160,0.8)");
    r.addColorStop(1, "rgba(255,200,80,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const SPARKS = 240;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkCol = new Float32Array(SPARKS * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3));
  const sparks = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({
      size: 0.34,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sparks.frustumCulled = false;
  world.add(sparks);
  const tmpColor = new THREE.Color();

  // ---- the board, its frame, trays and the shadow it casts on the page

  function texture(id, make) {
    if (textures[id]) return textures[id];
    const t = new THREE.CanvasTexture(make());
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    textures[id] = t;
    return t;
  }

  function build() {
    const id = `${look.board}|${n}`;
    if (id === built) return;
    built = id;
    for (const o of [slab, ground, ...trays]) {
      if (o) {
        world.remove(o);
        o.traverse((x) => x.geometry && x.geometry.dispose());
      }
    }
    trays = [];
    const bl = boardLook(look.board);
    const span = n + FRAME * 2;
    const top = texture(`b-${id}`, () => paintBoard(document.createElement("canvas"), 768, n, bl, FRAME));
    const side = new THREE.MeshStandardMaterial({
      color: new THREE.Color(`rgb(${bl.frame.join(",")})`),
      roughness: 0.55,
    });
    const topMat = new THREE.MeshStandardMaterial({ map: top, roughness: 0.48, metalness: 0 });
    slab = new THREE.Mesh(new THREE.BoxGeometry(span, 0.42, span), [side, side, topMat, side, side, side]);
    slab.position.y = -0.21;
    slab.receiveShadow = true;
    slab.castShadow = true;
    world.add(slab);
    const felt = texture(`f-${look.board}`, () => paintFelt(document.createElement("canvas"), 256, 32, bl));
    const feltMat = new THREE.MeshStandardMaterial({ map: felt, roughness: 1 });
    const rimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(`rgb(${bl.frameHi.join(",")})`),
      roughness: 0.5,
    });
    for (const zb of [-1.45, n - 1 + 1.45]) {
      const grp = new THREE.Group();
      const w = span * 0.96;
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.92), [
        rimMat,
        rimMat,
        feltMat,
        rimMat,
        rimMat,
        rimMat,
      ]);
      base.position.y = -0.18;
      base.receiveShadow = true;
      grp.add(base);
      for (const [x, z, sx, sz] of [
        [0, -0.49, w + 0.08, 0.07],
        [0, 0.49, w + 0.08, 0.07],
        [-w / 2 - 0.0, 0, 0.07, 0.98],
        [w / 2 + 0.0, 0, 0.07, 0.98],
      ]) {
        const lip = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.18, sz), rimMat);
        lip.position.set(x, -0.12, z);
        lip.castShadow = true;
        lip.receiveShadow = true;
        grp.add(lip);
      }
      grp.position.set(0, 0, zb - (n - 1) / 2);
      world.add(grp);
      trays.push(grp);
    }
    ground = new THREE.Mesh(
      new THREE.PlaneGeometry(span * 3, span * 3),
      new THREE.ShadowMaterial({ opacity: look.dark ? 0.45 : 0.22 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.43;
    ground.receiveShadow = true;
    world.add(ground);
    tiles.length = 0;
  }
  const tiles = [];

  function setEnv() {
    if (env) env.dispose();
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = new THREE.CanvasTexture(studio(look.dark));
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    env = pm.fromEquirectangular(tex).texture;
    tex.dispose();
    pm.dispose();
    scene.environment = env;
    hemi.intensity = look.dark ? 0.4 : 0.55;
    key.intensity = look.dark ? 2.2 : 2.5;
  }

  function setPieceColours() {
    const pl = pieceLook(look.pieces);
    pieceMat[1].color.set(pl.light);
    pieceMat["-1"].color.set(pl.dark);
  }

  // ---- the camera

  let W = 0;
  let H = 0;
  const restLook = new THREE.Vector3();
  let restDist = 20;
  const dir = new THREE.Vector3(0, Math.cos(TILT), Math.sin(TILT));

  function fit() {
    const half = (n + FRAME * 2) / 2;
    const zMax = (n - 1) / 2 + 1.45 + 0.5;
    const pts = [];
    for (const x of [-half, half]) for (const z of [-zMax, zMax]) pts.push(new THREE.Vector3(x, 0, z));
    restLook.set(0, 0, 0.15);
    let lo = 4;
    let hi = 80;
    const v = new THREE.Vector3();
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      camera.position.copy(restLook).addScaledVector(dir, mid);
      camera.lookAt(restLook);
      camera.updateMatrixWorld();
      const fits = pts.every((p) => {
        v.copy(p).project(camera);
        return Math.abs(v.x) <= 0.985 && Math.abs(v.y) <= 0.97;
      });
      if (fits) hi = mid;
      else lo = mid;
    }
    restDist = hi;
  }

  function placeCamera(beat, angle) {
    // On the last jump the camera leans further over (the pieces' height shows) and comes in a little.
    const lean = TILT + (beat && beat.k ? beat.k * 0.32 : 0);
    const d = new THREE.Vector3(0, Math.cos(lean), Math.sin(lean));
    camera.position.copy(restLook).addScaledVector(d, restDist);
    const lookAt = restLook.clone();
    if (beat && beat.k) {
      const f = toWorld(beat.x, 0, beat.z, angle);
      const toward = new THREE.Vector3(f.x - restLook.x, 0, f.z - restLook.z);
      lookAt.addScaledVector(toward, 0.12 * beat.k);
      camera.position.addScaledVector(toward, 0.08 * beat.k);
      camera.position.addScaledVector(d, -restDist * 0.06 * beat.k);
    }
    camera.lookAt(lookAt);
    camera.updateMatrixWorld();
  }

  // Board space to the world (with the board turned by `angle`).
  function toWorld(x, y, z, angle) {
    const lx = x - (n - 1) / 2;
    const lz = z - (n - 1) / 2;
    const c = Math.cos(angle || 0);
    const s = Math.sin(angle || 0);
    return new THREE.Vector3(lx * c + lz * s, y, -lx * s + lz * c);
  }

  const local = (x, z) => [x - (n - 1) / 2, z - (n - 1) / 2];

  function layout(size) {
    const sizeChanged = size !== n;
    n = size;
    const w = Math.max(1, Math.round(host.clientWidth));
    const h = Math.max(1, Math.round(host.clientHeight));
    const changed = w !== W || h !== H || sizeChanged;
    W = w;
    H = h;
    renderer.setSize(W, H, false);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    build();
    fit();
    return changed;
  }

  // ---- a frame

  function placePiece(o, piece, x, y, z, extra = {}) {
    const [lx, lz] = local(x, z);
    o.grp.visible = true;
    o.grp.position.set(lx, y + (extra.base || 0), lz);
    o.grp.rotation.set(extra.rx || 0, extra.spin || 0, extra.rz || 0);
    const s = extra.scale || 1;
    o.grp.scale.set(s * (extra.sxz || 1), s * (extra.sy || 1), s * (extra.sxz || 1));
    const side = piece > 0 ? 1 : -1;
    o.disc.material = pieceMat[side];
    o.top.material = pieceMat[side];
    const king = piece === 2 || piece === -2;
    o.top.visible = king;
    o.top.position.y = PIECE_H;
    o.top.rotation.y = 0;
    o.crown.visible = king;
    o.crown.position.y = PIECE_H * 2 - 0.008;
    o.crown.rotation.y = 0;
  }

  function render(f) {
    if (!W) return;
    const angle = f.angle || 0;
    world.rotation.y = angle;
    let k = 0;
    const b = f.b;
    for (let sq = 0; sq < n * n; sq++) {
      const p = b[sq];
      if (!p || (f.hide && f.hide.has(sq))) continue;
      const y = f.setupY ? f.setupY(sq) : 0;
      placePiece(pieceObj(k++), p, sq % n, y, Math.floor(sq / n));
    }
    for (const t of f.trays || []) placePiece(pieceObj(k++), t.piece, t.x, -0.12, t.z, { scale: t.scale });
    for (const fl of f.flights || []) {
      const s = 1 + (fl.scale - 1) * fl.p;
      const yb = fl.inTray ? -0.12 * fl.p : 0;
      placePiece(pieceObj(k++), fl.piece, fl.x, fl.y + yb, fl.z, { rx: fl.rx, rz: fl.rz, scale: s });
    }
    let glow = 0;
    if (f.mover) {
      const mv = f.mover;
      const o = pieceObj(k++);
      placePiece(o, mv.piece, mv.x, mv.y, mv.z, { sy: mv.sy, sxz: mv.sxz });
      if (mv.crown && mv.crown.visible) {
        o.top.visible = true;
        o.crown.visible = true;
        o.top.position.y = PIECE_H + mv.crown.y / (mv.sy || 1);
        o.top.rotation.y = mv.crown.spin;
        o.crown.position.y = PIECE_H * 2 - 0.008 + mv.crown.y / (mv.sy || 1);
        o.crown.rotation.y = mv.crown.spin;
        glow = mv.crown.glow;
        const gm = mark("glow", 0, glowGeo, mats.glow);
        const [lx, lz] = local(mv.x, mv.z);
        gm.visible = glow > 0.01;
        gm.position.set(lx, 0.01 + glow * 0.5, lz);
        gm.scale.setScalar(1 + glow * 0.9);
        gm.material.opacity = glow * 0.9;
      }
    }
    if (!glow && markPools.glow) markPools.glow[0].visible = false;
    for (let i = k; i < pool.length; i++) pool[i].grp.visible = false;
    drawMarks(f.marks || {});
    const sp = f.sparks || [];
    for (let i = 0; i < SPARKS; i++) {
      const s = sp[i];
      if (s && s.life > 0) {
        const [lx, lz] = local(s.x, s.z);
        sparkPos[i * 3] = lx;
        sparkPos[i * 3 + 1] = s.y;
        sparkPos[i * 3 + 2] = lz;
        tmpColor.set(s.color).multiplyScalar(Math.max(0, s.life));
        sparkCol[i * 3] = tmpColor.r;
        sparkCol[i * 3 + 1] = tmpColor.g;
        sparkCol[i * 3 + 2] = tmpColor.b;
      } else {
        sparkPos[i * 3 + 1] = -50;
      }
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
    sparks.visible = sp.length > 0;
    sparks.material.blending = look.dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    placeCamera(f.beat, angle);
    renderer.render(scene, camera);
  }

  function drawMarks(m) {
    const used = {};
    const put = (kind, geo, mat, x, z, y = 0.004, s = 1) => {
      const i = used[kind] || 0;
      used[kind] = i + 1;
      const o = mark(kind, i, geo, mat);
      const [lx, lz] = local(x, z);
      o.visible = true;
      o.position.set(lx, y, lz);
      o.scale.setScalar(s);
      return o;
    };
    const at = (sq) => [sq % n, Math.floor(sq / n)];
    if (m.accent) {
      mats.accent.color.set(m.accent);
      mats.accentSoft.color.set(m.accent);
    }
    if (m.last) for (const sq of m.last) put("last", tileGeo, mats.last, ...at(sq), 0.002);
    if (m.refused >= 0 && m.refusedAlpha) {
      put("refused", tileGeo, mats.refused, ...at(m.refused), 0.003);
      mats.refused.opacity = 0.45 * m.refusedAlpha;
    }
    if (m.must) {
      mats.must.opacity = 0.95 * (m.mustAlpha ?? 1);
      for (const sq of m.must) put("must", ringGeo, mats.must, ...at(sq), PIECE_H + 0.02, 1.08);
    }
    if (m.selected >= 0) {
      put("sel", ringGeo, mats.accent, ...at(m.selected), 0.006, 1.06);
      put("sel2", ringGeo, mats.accentSoft, ...at(m.selected), 0.005, 1.22);
    }
    if (m.targets) {
      for (const t of m.targets) {
        if (t.capture) put("tcap", thinRingGeo, mats.accent, ...at(t.sq), 0.006, 1.2);
        else {
          put("twhite", dotGeo, mats.white, ...at(t.sq), 0.005, 1.25);
          put("tdot", dotGeo, mats.accent, ...at(t.sq), 0.007, 0.95);
        }
      }
    }
    const trail = (path, kind, mat, y) => {
      for (let i = 0; i + 1 < path.length; i++) {
        const [ax, az] = at(path[i]);
        const [bx, bz] = at(path[i + 1]);
        const steps = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) * 3));
        for (let s = 1; s < steps; s++)
          put(kind, smallDotGeo, mat, ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps, y);
      }
    };
    if (m.path && m.path.length > 1) trail(m.path, "path", mats.accent, 0.008);
    if (m.hint && m.hint.length > 1) {
      mats.gold.opacity = 0.95 * (m.hintAlpha ?? 1);
      trail(m.hint, "hint", mats.gold, 0.009);
      put("hintRing", ringGeo, mats.gold, ...at(m.hint[0]), PIECE_H + 0.02, 1.08);
      put("hintEnd", dotGeo, mats.gold, ...at(m.hint[m.hint.length - 1]), 0.009, 1);
    }
    for (const [kind, list] of Object.entries(markPools)) {
      if (kind === "glow") continue;
      for (let i = used[kind] || 0; i < list.length; i++) list[i].visible = false;
    }
  }

  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (onLost) onLost();
  });

  return {
    kind: "3d",
    canvas,
    layout,
    setLook(l) {
      const before = look;
      look = Object.assign({}, look, l);
      if (before.board !== look.board) built = "";
      if (before.dark !== look.dark || !env) setEnv();
      setPieceColours();
      if (!built && W) build();
      if (ground) ground.material.opacity = look.dark ? 0.45 : 0.22;
    },
    render,
    /**
     * Reads points of the page on the board as it is drawn now, through a ray to the board's plane: { c, r } in
     * squares from the board's corner (square k spans k to k + 1), the board turned back by `angle`. It keeps this
     * camera and box, so a tap can be read on the board the finger saw even after the board has changed.
     */
    locate(angle) {
      const r = canvas.getBoundingClientRect();
      placeCamera(null, angle);
      const cam = camera.clone();
      const size = n;
      const ndc = new THREE.Vector2();
      const c = Math.cos(angle || 0);
      const s = Math.sin(angle || 0);
      return (clientX, clientY) => {
        if (!r.width || !r.height) return null;
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, cam);
        if (!ray.ray.intersectPlane(plane, hit)) return null;
        const lx = hit.x * c - hit.z * s;
        const lz = hit.x * s + hit.z * c;
        return { c: lx + size / 2, r: lz + size / 2 };
      };
    },
    squareRect(sq, angle) {
      placeCamera(null, angle);
      const x = sq % n;
      const z = Math.floor(sq / n);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [dx, dz] of [
        [-0.5, -0.5],
        [0.5, -0.5],
        [-0.5, 0.5],
        [0.5, 0.5],
      ]) {
        const v = toWorld(x + dx, 0, z + dz, angle).project(camera);
        const px = ((v.x + 1) / 2) * W;
        const py = ((1 - v.y) / 2) * H;
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
      }
      return { left: minX, top: minY, width: maxX - minX, height: maxY - minY };
    },
    dispose() {
      renderer.dispose();
      canvas.remove();
    },
  };
}
