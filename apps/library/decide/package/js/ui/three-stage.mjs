// What the 3D dice and coin share: three.js from Zapli's built-in library shelf (index.html names its exact
// address; Zapli serves the file from the phone, offline, and a browser loads it from that address), a check that
// the phone can draw with WebGL, and a stage: a renderer with a capped pixel ratio and soft shadows, a camera, a
// light set for this app and a studio-like surrounding light that dice and metal reflect, made from a small picture
// drawn here. Without three.js or WebGL the screens keep their 2D pictures.

let threeReady = null;

/** three.js once its script has run, or null when it never arrives (no file, no WebGL, an error). */
export function whenThree(timeout = 15000) {
  if (threeReady) return threeReady;
  threeReady = new Promise((resolve) => {
    const get = () => {
      const T = typeof window !== "undefined" ? window.THREE : null;
      return T && typeof T.WebGLRenderer === "function" ? T : null;
    };
    if (get()) return resolve(get());
    const el = typeof document !== "undefined" ? document.getElementById("lib-three") : null;
    if (!el || typeof el.addEventListener !== "function") return resolve(null);
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(get());
    };
    el.addEventListener("load", done);
    el.addEventListener("error", done);
    window.setTimeout(done, timeout);
  });
  return threeReady;
}

/** Whether this phone gives the page a WebGL context at all. */
export function canDraw3d() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl || typeof gl.getParameter !== "function") return false;
    const lose = gl.getExtension && gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return true;
  } catch (e) {
    return false;
  }
}

/** The light around the scene: a soft sky, a warm floor and two bright panels, as an equirectangular picture. */
function studioPicture(dark) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, dark ? "#5a4a66" : "#d8c9cf");
  sky.addColorStop(0.45, dark ? "#352a3d" : "#a08893");
  sky.addColorStop(0.55, dark ? "#1c1421" : "#5a3a4a");
  sky.addColorStop(1, dark ? "#08050a" : "#2a1622");
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 256);
  const panel = (x, y, w, h, a) => {
    const p = g.createRadialGradient(x, y, 0, x, y, Math.max(w, h));
    p.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    p.addColorStop(0.5, `rgba(255, 248, 240, ${a * 0.5})`);
    p.addColorStop(1, "rgba(255, 255, 255, 0)");
    g.fillStyle = p;
    g.fillRect(x - w * 2, y - h * 2, w * 4, h * 4);
  };
  panel(150, 60, 60, 30, 1);
  panel(390, 78, 80, 18, 0.85);
  panel(270, 26, 140, 16, 0.6);
  panel(40, 110, 30, 40, 0.5);
  return c;
}

/**
 * A 3D stage inside `host`: { THREE, renderer, scene, camera, key (the light that casts shadows), canvas, width,
 * height, render(), resize() (true when the size changed), setDark(dark), dispose(), lost }. Returns null when
 * three.js cannot make a renderer here.
 */
export function createStage(THREE, host, { dark = false, fov = 30, onLost = null } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "gl";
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
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 80);
  const hemi = new THREE.HemisphereLight(0xfff4ee, 0x6a3550, 0.55);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff1e6, 2.6);
  key.position.set(-3.5, 9, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key);
  scene.add(key.target);
  const rim = new THREE.DirectionalLight(0xffc6dc, 0.7);
  rim.position.set(5, 4, -6);
  scene.add(rim);
  let env = null;
  function setDark(d) {
    if (env) env.dispose();
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = new THREE.CanvasTexture(studioPicture(d));
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    env = pm.fromEquirectangular(tex).texture;
    tex.dispose();
    pm.dispose();
    scene.environment = env;
    hemi.intensity = d ? 0.38 : 0.55;
    key.intensity = d ? 2.3 : 2.6;
  }
  setDark(dark);
  const stage = {
    THREE,
    renderer,
    scene,
    camera,
    key,
    canvas,
    width: 0,
    height: 0,
    lost: false,
    render() {
      if (!stage.lost && stage.width) renderer.render(scene, camera);
    },
    resize() {
      const w = Math.round(host.clientWidth);
      const h = Math.round(host.clientHeight);
      if (!w || !h || (w === stage.width && h === stage.height)) return false;
      stage.width = w;
      stage.height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      return true;
    },
    setDark,
    dispose() {
      if (env) env.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    stage.lost = true;
    if (onLost) onLost();
  });
  return stage;
}

/** Moves the camera along its line of sight until every point fits the picture with a margin. */
export function frameCamera(THREE, camera, points, look, margin = 0.92) {
  const dir = new THREE.Vector3().subVectors(camera.position, look).normalize();
  let lo = 2;
  let hi = 60;
  const v = new THREE.Vector3();
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    camera.position.copy(look).addScaledVector(dir, mid);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    const fits = points.every((p) => {
      v.copy(p).project(camera);
      return Math.abs(v.x) <= margin && Math.abs(v.y) <= margin && v.z < 1;
    });
    if (fits) hi = mid;
    else lo = mid;
  }
  camera.position.copy(look).addScaledVector(dir, hi);
  camera.lookAt(look);
  camera.updateMatrixWorld();
}

/** A canvas picture as a texture, in the page's colours. */
export function canvasTexture(THREE, renderer, canvas, colour = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

/** A soft round shadow (a radial fade) for under the tray and the dish. */
export function softShadow(THREE, strength = 0.35) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  r.addColorStop(0, `rgba(40, 10, 30, ${strength})`);
  r.addColorStop(0.6, `rgba(40, 10, 30, ${strength * 0.45})`);
  r.addColorStop(1, "rgba(40, 10, 30, 0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
