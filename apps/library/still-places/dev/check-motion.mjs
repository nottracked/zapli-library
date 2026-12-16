// Simulate input and focus against the embedded movement code without a GPU.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const move = html.slice(html.indexOf("function createWalker"), html.indexOf("function createSoundscape"));
const bounds = html.slice(html.indexOf("function collisions"), html.indexOf("async function run()"));

const element = () =>
  Object.assign(new EventTarget(), {
    style: {},
    append() {},
    setAttribute() {},
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }),
  });
const canvas = element();
const window = Object.assign(element(), { matchMedia: () => ({ matches: false }) });
const document = Object.assign(element(), { createElement: element, body: element() });
let gamepads = [];
const navigator = { getGamepads: () => gamepads };
const { createWalker, collisions } = compileFunction(
  move + bounds + "\nreturn { createWalker, collisions };",
  ["window", "document", "navigator"],
)(window, document, navigator);
const limit = collisions([[0, 0, 1, 1]], [-5, 5, -4, 4]);
assert.deepEqual(limit(-6, 9), [-5, 0, 4]);
assert.deepEqual(limit(0, -0.75), [0, 0, -1.27]);
assert.deepEqual(limit(1.02, 0), [1.27, 0, 0]);
const [cx, , cz] = limit(1.08, 1.08);
assert.ok(Math.abs(Math.hypot(cx - 1, cz - 1) - 0.27) < 1e-10);

const event = (target, type, fields) => target.dispatchEvent(Object.assign(new Event(type), fields));
const key = (code, down = true) => event(window, down ? "keydown" : "keyup", { code });
const pointer = (type, pointerId, clientX, clientY, pointerType = "touch") =>
  event(canvas, "pointer" + type, { pointerId, button: 0, clientX, clientY, pointerType });
const spawn = { x: 0, z: 0, yaw: 0, pitch: 0 };
const hits = [];
const walker = createWalker(
  canvas,
  spawn,
  (x, z) => [x, 0, Math.max(-2, z)],
  (speed, side) => hits.push({ speed, side }),
);
const tick = (frames, step = 1 / 60) => {
  for (let i = 0; i < frames; i++) walker.update(step, true);
};
const mesh = () => {
  let triangles = 0,
    minY = Infinity,
    maxY = -Infinity;
  const soles = [];
  walker.body((a, b, c, na, nb, nc, color, rough) => {
    triangles++;
    for (const p of [a, b, c]) {
      assert(p.every(Number.isFinite));
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
      if (p[1] < 0.002) soles.push(p);
    }
    for (const n of [na, nb, nc]) assert(Math.abs(Math.hypot(...n) - 1) < 1e-6);
    assert(color.every((v) => v >= 0 && v <= 1) && rough > 0 && rough < 1);
  });
  assert(triangles <= 2100);
  assert(minY > -0.001 && minY < 0.002 && maxY > 1.4);
  const feet = walker.camera().feet;
  assert.equal(feet.length, 2);
  for (const [x, , z] of soles) assert(feet.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < 0.16));
  return soles;
};
const rest = mesh();
assert(rest.some((p) => p[0] < -0.1) && rest.some((p) => p[0] > 0.1));
const initial = walker.camera().feet;
assert(initial[0][0] < -0.1 && initial[1][0] > 0.1);
key("KeyW");
tick(60);
const walking = walker.camera();
assert.notDeepEqual(walking.feet, initial);
assert(walking.z < -1.4 && walking.z > -1.5 && Math.abs(walking.x) < 0.02);
assert.equal(hits.length, 2);
for (let i = 0; i < 10; i++) {
  tick(2);
  mesh();
}
tick(80);
const count = hits.length;
tick(60);
assert.equal(count, hits.length);
assert.equal(walker.camera().z, -2);
assert.deepEqual(walker.camera().lift, [0, 0]);

// Sample faster than the renderer to catch even a single frame of double
// flight, heel sliding or a jump between animation states.
function checkGait(...keys) {
  walker.reset({ ...spawn, z: 14 });
  hits.length = 0;
  for (const code of keys) key(code);
  let prev = walker.camera();
  const landings = [],
    rises = [],
    eyeHeight = [],
    hipHeight = [];
  let grounded = 0;
  for (let frame = 0; frame < 420; frame++) {
    tick(1, 1 / 120);
    const pose = walker.camera();
    assert(pose.hip.every(Number.isFinite) && Number.isFinite(pose.facing));
    assert.equal(Math.min(...pose.lift), 0, "at least one foot must remain on the floor");
    if (pose.lift.every((h) => h === 0)) grounded++;
    eyeHeight.push(pose.y);
    hipHeight.push(pose.hip[1]);
    for (let i = 0; i < 2; i++) {
      const h = pose.lift[i],
        old = prev.lift[i];
      assert(h >= 0 && h < 0.07);
      if (h === 0 && old === 0) assert.deepEqual(pose.feet[i], prev.feet[i], "planted sole moved");
      if (h > 0 && old === 0) rises.push(i);
      if (h === 0 && old > 0) landings.push({ i, position: pose.feet[i] });
      if (h > 0.042 && old <= 0.042) {
        const contacts = mesh();
        const [x, z] = pose.feet[i];
        assert(
          contacts.every((p) => Math.hypot(p[0] - x, p[2] - z) > 0.08),
          "swing leg touched the floor",
        );
      }
    }
    assert(Math.hypot(pose.feet[1][0] - pose.feet[0][0], pose.feet[1][1] - pose.feet[0][1]) > 0.128);
    prev = pose;
  }
  assert(rises.length >= 6);
  for (let i = 1; i < rises.length; i++) assert.notEqual(rises[i], rises[i - 1], "foot did not alternate");
  assert(grounded > landings.length * 2, "no period of double support between steps");
  assert(Math.max(...eyeHeight) - Math.min(...eyeHeight) < 0.005);
  assert(Math.max(...hipHeight) - Math.min(...hipHeight) < 0.0031);
  if (keys.some((code) => code.startsWith("Key"))) {
    assert.deepEqual(
      hits.map((hit) => hit.side),
      landings.map((p) => (p.i ? 1 : -1)),
      "sound did not match contact",
    );
  }
  if (keys.join("") === "KeyW") {
    for (let i = 3; i < landings.length; i++) {
      const step = landings[i - 1].position[1] - landings[i].position[1];
      assert(step > 0.6 && step < 0.7, "forward step length");
    }
  }
  for (const code of keys) key(code, false);
  tick(100);
  const stationary = walker.camera();
  assert.deepEqual(stationary.lift, [0, 0]);
  tick(24);
  assert.deepEqual(stationary.feet, walker.camera().feet, "feet drift after stopping");
}
checkGait("KeyW");
checkGait("KeyW", "ShiftLeft");
checkGait("KeyS");
checkGait("KeyA");
checkGait("KeyD");
checkGait("ArrowLeft");
checkGait("ArrowRight");
checkGait("KeyW", "ArrowRight");
checkGait("KeyW", "ArrowLeft");
walker.reset();
walker.setSway(false);
key("KeyW");
let raised = false;
for (let i = 0; i < 50; i++) {
  tick(1);
  const pose = walker.camera();
  assert.equal(pose.x, 0);
  assert.equal(pose.y, 1.61);
  assert(Math.abs(pose.roll) === 0);
  raised ||= pose.lift.some((h) => h > 0);
}
assert(raised, "steady camera must preserve walking motion");
walker.setSway(true);
tick(2);
assert.notEqual(walker.camera().y, 1.61);
walker.reset();
key("KeyW");
key("KeyD");
tick(30, 1 / 30);
assert(Math.abs(Math.hypot(walker.camera().x, walker.camera().z) + walking.z) < 0.02);
event(window, "blur");
tick(40);
const stopped = walker.camera().x;
tick(10);
assert(Math.abs(walker.camera().x - stopped) < 0.001);
walker.reset();
key("ArrowDown");
key("ArrowRight");
tick(120);
assert(walker.camera().yaw > Math.PI && walker.camera().pitch < -1.5);
mesh();
walker.reset();
pointer("down", 1, 80, 650);
pointer("down", 2, 280, 350);
pointer("move", 1, 80, 565);
pointer("move", 2, 370, 310);
tick(27);
assert(walker.camera().pitch > 0 && walker.camera().yaw > 0.5 && walker.camera().x > 0.2 && walker.camera().z < -0.2);
pointer("cancel", 1);
pointer("up", 2);
walker.reset();
canvas.requestPointerLock = () => {
  throw new Error("unavailable");
};
pointer("down", 3, 10, 10, "mouse");
pointer("move", 3, 155, 110, "mouse");
assert(walker.camera().yaw > 0.5 && walker.camera().pitch < -0.3);
walker.reset();
gamepads = [null, { mapping: "standard", axes: [0, -1, 0.07, 0], buttons: { 7: { pressed: true } } }];
tick(30);
assert(walker.camera().z < -1 && walker.camera().yaw === 0);
const before = walker.camera();
walker.update(0.1, false);
assert.deepEqual(before, walker.camera());
console.log(
  "Passed walking, turns, collision, foot locks, alternating lift and landing, step cadence, leg geometry, focus, multi-touch, mouse fallback and gamepad.",
);
