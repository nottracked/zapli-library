// The wheel on a canvas, drawn in three layers so a frame stays cheap: a still back (the wheel's shadow and its
// bezel with studs), the turning wheel (rim track, slices, labels, brass pegs), painted once into a picture of its
// own, and a still front (the light falling on the domed face, the shine on the rim, the hub). Each frame turns the
// middle picture, smears it into a few copies when it turns fast (motion blur), lets the fixed light glint on each
// peg it carries past, and bends the springy pointer flap as the pegs push it aside (js/tools/wheel-motion.mjs).
// The winner lifts out of the wheel with a glow and a burst of confetti. With less motion asked for, the wheel only
// eases a short way onto the winner and the winner lifts without confetti. The draw loop runs only while something
// moves (js/ui/loop.mjs).
//
// The view only shows: the result is drawn before a spin starts (js/screens/wheel.mjs) and the spin lands on it.
// A finger can turn the wheel and flick it; a tap asks for a spin; a tap during a spin skips to its end.

import { PALETTES, colourIndexes, edgesPassed, sliceAt, slicesOf, wantsLightText } from "../tools/wheel.mjs";
import { calmWheelMotion, stepPointer, wheelMotion } from "../tools/wheel-motion.mjs";
import { createLoop } from "./loop.mjs";

const TAU = Math.PI * 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const LOOK = {
  light: {
    bezel: ["#7a4a77", "#4a2448", "#241026"],
    track: ["#1c0f1f", "#4b2c4c"],
    stud: ["#fff3cf", "#e0ad45", "#8a5a10"],
    peg: ["#fffbe9", "#ecc25a", "#9b6a14"],
    hub: ["#fffaf5", "#eadbd6"],
    flap: ["#ffffff", "#ece3e8", "#b9a9b4"],
    edge: "#2b1830",
    veil: "rgba(250, 244, 240, 0.62)",
    shadow: "rgba(70, 25, 55, 0.34)",
    glow: "#ffcf5a",
  },
  dark: {
    bezel: ["#5d3a63", "#2e1734", "#120814"],
    track: ["#0c060e", "#311d36"],
    stud: ["#fff0c4", "#d7a23c", "#7a4e0c"],
    peg: ["#fff8e0", "#e5b84e", "#8a5c10"],
    hub: ["#3e3045", "#231a29"],
    flap: ["#fff8fc", "#e9dde5", "#a898a3"],
    edge: "#0d070f",
    veil: "rgba(16, 10, 20, 0.66)",
    shadow: "rgba(0, 0, 0, 0.6)",
    glow: "#ffd36b",
  },
};
const LIFT_MS = 460;
const GLOW_MS = 1700;

function mix(hex, other, t) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const ch = (v, s) => (v >> s) & 255;
  const m = (s) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return `rgb(${m(16)}, ${m(8)}, ${m(0)})`;
}

export function createWheelView({ canvas, stage, onTap, onFlick, onSlow, onTick, onPass }) {
  const ctx = canvas.getContext("2d");
  let options = [];
  let slices = [];
  let colours = [];
  let palette = PALETTES[0];
  let accent = "#c8306a";
  let look = LOOK.light;
  let rotation = 0;
  let drawn = 0; // the turn the last frame showed, for the motion blur
  let size = 0;
  let dpr = 1;
  let back = null;
  let wheel = null;
  let front = null;
  let winner = -1;
  let lift = 0;
  let liftAt = -1;
  let calmLift = false;
  let particles = [];
  let ring = -1;
  let spinning = false;
  let play = null;
  let drag = null;
  let lastNow = -1;
  let lastDir = 1;
  let pointer = { a: 0, v: 0 };
  let pointerRot = 0; // the turn the pointer was last stepped to
  let calmFade = null;
  let passK = -1;

  const loop = createLoop(frame);

  // ---- geometry

  const geo = () => {
    const R = size * 0.405;
    return {
      R,
      cx: size / 2,
      cy: size * 0.535,
      face: R * 0.885,
      pegR: R * 0.944,
      peg: Math.max(2, R * 0.024),
      bezel: R * 1.075,
      pin: R * 1.1,
      flap: R * 0.3,
    };
  };

  /** The sizes the pointer's spring needs (js/tools/wheel-motion.mjs). */
  function flapSizes() {
    const { R, pegR, peg, pin, flap } = geo();
    const reach = pin - pegR;
    const s = reach / flap;
    const half = R * (0.068 * Math.pow(1 - s, 1.5) + 0.007);
    const contact = peg + half;
    return { peg: pegR, reach, contact, release: (0.35 * contact) / pegR };
  }

  function canvasOf(px) {
    const c = document.createElement("canvas");
    c.width = px;
    c.height = px;
    return c;
  }

  function layout() {
    const box = stage.getBoundingClientRect();
    if (!box.width || !box.height) return; // a hidden screen keeps its last size
    const s = Math.max(120, Math.floor(Math.min(box.width, box.height)));
    const d = Math.min(2, window.devicePixelRatio || 1);
    if (s === size && d === dpr && wheel) return;
    size = s;
    dpr = d;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    paintAll();
    loop.wake();
  }

  // ---- the three pictures

  function fitLabel(c, text, maxWidth, maxSize, minSize) {
    let fs = maxSize;
    c.font = `750 ${fs}px ${FONT}`;
    let w = c.measureText(text).width;
    if (w > maxWidth) {
      fs = Math.max(minSize, (fs * maxWidth * 0.97) / w);
      c.font = `750 ${fs}px ${FONT}`;
      w = c.measureText(text).width;
    }
    if (w <= maxWidth) return text;
    const chars = Array.from(text);
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (c.measureText(chars.slice(0, mid).join("") + "…").width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return lo > 0 ? chars.slice(0, lo).join("").trimEnd() + "…" : "";
  }

  function paintAll() {
    if (!size) return;
    paintBack();
    paintWheel();
    paintFront();
  }

  function paintBack() {
    back = back || canvasOf(1);
    back.width = canvas.width;
    back.height = canvas.height;
    const c = back.getContext("2d");
    if (!c) return;
    const { R, cx, cy, bezel } = geo();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, size, size);
    c.save();
    c.shadowColor = look.shadow;
    c.shadowBlur = R * 0.14;
    c.shadowOffsetY = R * 0.07;
    c.beginPath();
    c.arc(cx, cy, bezel, 0, TAU);
    c.fillStyle = look.bezel[2];
    c.fill();
    c.restore();
    const g = c.createLinearGradient(cx - bezel, cy - bezel, cx + bezel * 0.6, cy + bezel);
    g.addColorStop(0, look.bezel[0]);
    g.addColorStop(0.5, look.bezel[1]);
    g.addColorStop(1, look.bezel[2]);
    c.beginPath();
    c.arc(cx, cy, bezel, 0, TAU);
    c.fillStyle = g;
    c.fill();
    // A bright lip on the outer edge where the light falls, and the groove the wheel turns in.
    const lip = c.createLinearGradient(cx - bezel, cy - bezel, cx + bezel, cy + bezel);
    lip.addColorStop(0, "rgba(255, 255, 255, 0.55)");
    lip.addColorStop(0.45, "rgba(255, 255, 255, 0.08)");
    lip.addColorStop(1, "rgba(255, 255, 255, 0)");
    c.lineWidth = Math.max(1, R * 0.012);
    c.strokeStyle = lip;
    c.beginPath();
    c.arc(cx, cy, bezel - c.lineWidth / 2, 0, TAU);
    c.stroke();
    c.beginPath();
    c.arc(cx, cy, R + R * 0.01, 0, TAU);
    c.lineWidth = Math.max(1.5, R * 0.018);
    c.strokeStyle = "rgba(0, 0, 0, 0.45)";
    c.stroke();
    // Studs around the bezel, lit from the upper left.
    const n = 24;
    const sr = Math.max(1.5, R * 0.017);
    const at = (R + bezel) / 2;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const x = cx + Math.cos(a) * at;
      const y = cy + Math.sin(a) * at;
      const sg = c.createRadialGradient(x - sr * 0.4, y - sr * 0.45, sr * 0.1, x, y, sr);
      sg.addColorStop(0, look.stud[0]);
      sg.addColorStop(0.5, look.stud[1]);
      sg.addColorStop(1, look.stud[2]);
      c.beginPath();
      c.arc(x, y, sr, 0, TAU);
      c.fillStyle = sg;
      c.fill();
    }
  }

  function wedgePath(c, s, r0, r1) {
    const a0 = s.start * TAU - Math.PI / 2;
    const a1 = s.end * TAU - Math.PI / 2;
    c.beginPath();
    if (r0 > 0) {
      c.arc(0, 0, r1, a0, a1);
      c.arc(0, 0, r0, a1, a0, true);
    } else {
      c.moveTo(0, 0);
      c.arc(0, 0, r1, a0, a1);
    }
    c.closePath();
  }

  function paintWheel() {
    const { R, face, pegR, peg } = geo();
    const px = Math.ceil(2 * R * dpr) + 4;
    wheel = wheel || canvasOf(1);
    wheel.width = px;
    wheel.height = px;
    const c = wheel.getContext("2d");
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, px, px);
    c.translate(px / dpr / 2, px / dpr / 2);
    // The rim track: a dark ring, rounded by its shading.
    const tg = c.createRadialGradient(0, 0, face, 0, 0, R);
    tg.addColorStop(0, look.track[0]);
    tg.addColorStop(0.5, look.track[1]);
    tg.addColorStop(1, look.track[0]);
    c.beginPath();
    c.arc(0, 0, R, 0, TAU);
    c.fillStyle = tg;
    c.fill();
    if (!slices.length) {
      const eg = c.createRadialGradient(0, 0, 0, 0, 0, face);
      eg.addColorStop(0, look.hub[0]);
      eg.addColorStop(1, look.hub[1]);
      c.beginPath();
      c.arc(0, 0, face, 0, TAU);
      c.fillStyle = eg;
      c.fill();
      return;
    }
    // The slices: lighter towards the hub, deeper towards the rim.
    for (const s of slices) {
      const col = palette.colors[colours[s.i]];
      const sg = c.createRadialGradient(0, 0, face * 0.12, 0, 0, face);
      sg.addColorStop(0, mix(col, "#ffffff", 0.24));
      sg.addColorStop(0.62, col);
      sg.addColorStop(1, mix(col, "#000000", 0.16));
      wedgePath(c, s, 0, face);
      c.fillStyle = sg;
      c.fill();
    }
    if (slices.length > 1) {
      c.lineCap = "round";
      for (const s of slices) {
        const a = s.start * TAU - Math.PI / 2;
        c.beginPath();
        c.moveTo(Math.cos(a) * face * 0.2, Math.sin(a) * face * 0.2);
        c.lineTo(Math.cos(a) * face, Math.sin(a) * face);
        c.lineWidth = Math.max(1.2, R * 0.012);
        c.strokeStyle = "rgba(255, 255, 255, 0.6)";
        c.stroke();
        c.lineWidth = Math.max(0.6, R * 0.004);
        c.strokeStyle = "rgba(40, 10, 30, 0.35)";
        c.stroke();
      }
    }
    // Labels along the radius, ending near the rim; a soft shadow keeps them clear on any colour.
    c.textAlign = "right";
    c.textBaseline = "middle";
    for (const s of slices) {
      const span = (s.end - s.start) * TAU;
      const room = span * face * 0.6;
      const maxSize = Math.min(R * 0.11, room * 0.72);
      if (maxSize < 7) continue;
      c.save();
      c.rotate(((s.start + s.end) / 2) * TAU - Math.PI / 2);
      const bg = palette.colors[colours[s.i]];
      const text = fitLabel(c, options[s.i].label, face * 0.7, maxSize, Math.max(7.5, maxSize * 0.55));
      const light = wantsLightText(bg);
      c.shadowColor = light ? "rgba(20, 5, 15, 0.45)" : "rgba(255, 255, 255, 0.5)";
      c.shadowBlur = Math.max(1.5, R * 0.012);
      c.shadowOffsetY = light ? 1 : 0;
      c.fillStyle = light ? "#ffffff" : "#1d1820";
      if (text) c.fillText(text, face * 0.9, 0);
      c.restore();
    }
    // Brass pegs on the rim at every edge; their glint is added each frame from the fixed light.
    if (slices.length > 1 && slices.length <= 120) {
      for (const s of slices) {
        const a = s.start * TAU - Math.PI / 2;
        const x = Math.cos(a) * pegR;
        const y = Math.sin(a) * pegR;
        c.beginPath();
        c.arc(x, y, peg * 1.35, 0, TAU);
        c.fillStyle = "rgba(0, 0, 0, 0.35)";
        c.fill();
        const pg = c.createRadialGradient(x, y, 0, x, y, peg);
        pg.addColorStop(0, look.peg[0]);
        pg.addColorStop(0.55, look.peg[1]);
        pg.addColorStop(1, look.peg[2]);
        c.beginPath();
        c.arc(x, y, peg, 0, TAU);
        c.fillStyle = pg;
        c.fill();
      }
    }
  }

  function paintFront() {
    front = front || canvasOf(1);
    front.width = canvas.width;
    front.height = canvas.height;
    const c = front.getContext("2d");
    if (!c) return;
    const { R, cx, cy, face } = geo();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, size, size);
    // Light on the domed face from the upper left, darker towards the lower right, and the rim's shadow on it.
    c.save();
    c.beginPath();
    c.arc(cx, cy, face, 0, TAU);
    c.clip();
    const dome = c.createRadialGradient(cx - R * 0.4, cy - R * 0.5, R * 0.04, cx - R * 0.08, cy - R * 0.12, R * 1.25);
    dome.addColorStop(0, "rgba(255, 255, 255, 0.36)");
    dome.addColorStop(0.32, "rgba(255, 255, 255, 0.1)");
    dome.addColorStop(0.66, "rgba(255, 255, 255, 0)");
    dome.addColorStop(1, "rgba(30, 0, 25, 0.2)");
    c.fillStyle = dome;
    c.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    const rim = c.createRadialGradient(cx, cy, face * 0.84, cx, cy, face);
    rim.addColorStop(0, "rgba(0, 0, 0, 0)");
    rim.addColorStop(1, "rgba(20, 0, 15, 0.3)");
    c.fillStyle = rim;
    c.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    c.restore();
    // The shine on the rim track.
    c.lineCap = "round";
    const mid = (face + R) / 2;
    c.beginPath();
    c.arc(cx, cy, mid, Math.PI * 1.08, Math.PI * 1.42);
    c.lineWidth = (R - face) * 0.55;
    c.strokeStyle = "rgba(255, 255, 255, 0.12)";
    c.stroke();
    c.beginPath();
    c.arc(cx, cy, mid, Math.PI * 1.14, Math.PI * 1.34);
    c.lineWidth = (R - face) * 0.2;
    c.strokeStyle = "rgba(255, 255, 255, 0.32)";
    c.stroke();
    // The hub: a raised cap, a brass ring and a jewel of the app's colour.
    c.save();
    c.shadowColor = "rgba(0, 0, 0, 0.4)";
    c.shadowBlur = R * 0.06;
    c.shadowOffsetY = R * 0.02;
    const hg = c.createLinearGradient(cx - R * 0.18, cy - R * 0.18, cx + R * 0.18, cy + R * 0.18);
    hg.addColorStop(0, look.bezel[0]);
    hg.addColorStop(1, look.bezel[2]);
    c.beginPath();
    c.arc(cx, cy, R * 0.18, 0, TAU);
    c.fillStyle = hg;
    c.fill();
    c.restore();
    const bg = c.createLinearGradient(cx - R * 0.13, cy - R * 0.13, cx + R * 0.13, cy + R * 0.13);
    bg.addColorStop(0, look.peg[0]);
    bg.addColorStop(0.5, look.peg[1]);
    bg.addColorStop(1, look.peg[2]);
    c.beginPath();
    c.arc(cx, cy, R * 0.135, 0, TAU);
    c.fillStyle = bg;
    c.fill();
    const cg = c.createRadialGradient(cx - R * 0.04, cy - R * 0.05, R * 0.01, cx, cy, R * 0.11);
    cg.addColorStop(0, look.hub[0]);
    cg.addColorStop(1, look.hub[1]);
    c.beginPath();
    c.arc(cx, cy, R * 0.11, 0, TAU);
    c.fillStyle = cg;
    c.fill();
    const jg = c.createRadialGradient(cx - R * 0.018, cy - R * 0.022, R * 0.004, cx, cy, R * 0.055);
    jg.addColorStop(0, "#ffffff");
    jg.addColorStop(0.3, mix(accent, "#ffffff", 0.35));
    jg.addColorStop(1, mix(accent, "#000000", 0.25));
    c.beginPath();
    c.arc(cx, cy, R * 0.055, 0, TAU);
    c.fillStyle = jg;
    c.fill();
  }

  // ---- each frame

  function drawWheelAt(r, alpha) {
    const { cx, cy } = geo();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(r);
    ctx.drawImage(wheel, -wheel.width / dpr / 2, -wheel.height / dpr / 2, wheel.width / dpr, wheel.height / dpr);
    ctx.restore();
  }

  function drawPegGlints() {
    if (slices.length < 2 || slices.length > 120) return;
    const { cx, cy, pegR, peg } = geo();
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    for (const s of slices) {
      const a = s.start * TAU - Math.PI / 2 + rotation;
      const x = cx + Math.cos(a) * pegR - peg * 0.32;
      const y = cy + Math.sin(a) * pegR - peg * 0.38;
      ctx.beginPath();
      ctx.arc(x, y, peg * 0.36, 0, TAU);
      ctx.fill();
    }
  }

  function drawWinner(now) {
    const s = winner >= 0 ? slices.find((x) => x.i === winner) : null;
    if (!s || slices.length < 2) return;
    const { R, cx, cy, face } = geo();
    const l = lift;
    // The others step back.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.beginPath();
    ctx.arc(0, 0, face, 0, TAU);
    const a0 = s.start * TAU - Math.PI / 2;
    const a1 = s.end * TAU - Math.PI / 2;
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, face, a0, a1);
    ctx.closePath();
    ctx.globalAlpha = Math.min(1, l * 1.2);
    ctx.fillStyle = look.veil;
    ctx.fill("evenodd");
    ctx.restore();
    // The winner rises out of the wheel, with its own shadow and a glow round its edge.
    const mid = ((s.start + s.end) / 2) * TAU - Math.PI / 2;
    const off = R * 0.03 * l;
    const grow = 1 + 0.03 * l;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.translate(Math.cos(mid) * off, Math.sin(mid) * off);
    ctx.scale(grow, grow);
    wedgePath(ctx, s, R * 0.2, face);
    ctx.save();
    ctx.shadowColor = `rgba(20, 0, 15, ${0.45 * l})`;
    ctx.shadowBlur = R * 0.09 * l;
    ctx.shadowOffsetY = R * 0.035 * l;
    ctx.fillStyle = palette.colors[colours[s.i]];
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.clip();
    ctx.drawImage(wheel, -wheel.width / dpr / 2, -wheel.height / dpr / 2, wheel.width / dpr, wheel.height / dpr);
    ctx.restore();
    const since = liftAt >= 0 && !calmLift ? now - liftAt : GLOW_MS;
    const pulse =
      since < GLOW_MS ? 0.55 + 0.45 * Math.cos((since / GLOW_MS) * Math.PI * 4) * (1 - since / GLOW_MS) : 0.55;
    ctx.shadowColor = look.glow;
    ctx.shadowBlur = R * 0.1 * pulse * l;
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, R * 0.018);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.95 * l})`;
    ctx.stroke();
    ctx.restore();
  }

  function drawPointer() {
    const { R, cx, cy, pin, flap } = geo();
    const a = pointer.a;
    const n = 8;
    const left = [];
    const right = [];
    let x = cx;
    let y = cy - pin;
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const ang = a * (0.72 + 0.28 * s);
      const w = R * (0.068 * Math.pow(1 - s, 1.5) + 0.007);
      const nx = Math.cos(ang);
      const ny = Math.sin(ang);
      left.push([x + nx * w, y + ny * w]);
      right.push([x - nx * w, y - ny * w]);
      x += -Math.sin(ang) * (flap / n);
      y += Math.cos(ang) * (flap / n);
    }
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(left[0][0], left[0][1]);
      for (const p of left) ctx.lineTo(p[0], p[1]);
      for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = "rgba(20, 0, 15, 0.42)";
    ctx.shadowBlur = R * 0.04;
    ctx.shadowOffsetX = R * 0.012;
    ctx.shadowOffsetY = R * 0.028;
    path();
    ctx.fillStyle = look.flap[2];
    ctx.fill();
    ctx.restore();
    const fg = ctx.createLinearGradient(cx - R * 0.05, 0, cx + R * 0.05, 0);
    fg.addColorStop(0, look.flap[0]);
    fg.addColorStop(0.55, look.flap[1]);
    fg.addColorStop(1, look.flap[2]);
    path();
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.lineWidth = Math.max(1, R * 0.008);
    ctx.strokeStyle = look.edge;
    ctx.stroke();
    // The pin it hangs from.
    const py = cy - pin;
    const pg = ctx.createRadialGradient(cx - R * 0.02, py - R * 0.02, R * 0.005, cx, py, R * 0.06);
    pg.addColorStop(0, look.peg[0]);
    pg.addColorStop(0.5, look.peg[1]);
    pg.addColorStop(1, look.peg[2]);
    ctx.beginPath();
    ctx.arc(cx, py, R * 0.072, 0, TAU);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.lineWidth = Math.max(1, R * 0.008);
    ctx.strokeStyle = look.edge;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, py, R * 0.032, 0, TAU);
    ctx.fillStyle = accent;
    ctx.fill();
  }

  function drawParticles(now) {
    if (ring >= 0) {
      const { R, cx, cy, bezel } = geo();
      const u = (now - ring) / 650;
      if (u >= 1) ring = -1;
      else {
        ctx.beginPath();
        ctx.arc(cx, cy, bezel + R * 0.35 * Math.sqrt(u), 0, TAU);
        ctx.lineWidth = R * 0.05 * (1 - u);
        ctx.strokeStyle = look.glow;
        ctx.globalAlpha = 0.5 * (1 - u);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    if (!particles.length) return;
    const alive = [];
    for (const p of particles) {
      const t = (now - p.born) / 1000;
      if (t > p.life) continue;
      alive.push(p);
      const x = p.x + p.vx * t;
      const y = p.y + p.vy * t + 0.5 * 980 * t * t;
      const fade = 1 - Math.pow(t / p.life, 2);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.translate(x, y);
      ctx.rotate(p.spin * t + p.turn);
      ctx.fillStyle = p.colour;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w / 2, 0, TAU);
        ctx.fill();
      } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.flutter * t)) + 1);
      ctx.restore();
    }
    particles = alive;
  }

  function draw(now) {
    if (!size || !ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    if (back) ctx.drawImage(back, 0, 0, size, size);
    if (wheel) {
      if (calmFade) {
        drawWheelAt(calmFade.from, 1);
        drawWheelAt(rotation, calmFade.u);
      } else {
        const delta = rotation - drawn;
        const { R } = geo();
        const blur = spinning && !(play && play.calm);
        const samples = blur ? Math.max(1, Math.min(5, Math.round((Math.abs(delta) * R) / 8))) : 1;
        for (let i = 0; i < samples; i++) drawWheelAt(drawn + (delta * (i + 1)) / samples, 1 / (i + 1));
      }
    }
    drawn = rotation;
    if (front) ctx.drawImage(front, 0, 0, size, size);
    drawPegGlints();
    if (winner >= 0 && lift > 0) drawWinner(now);
    drawPointer();
    drawParticles(now);
  }

  // ---- motion

  function stepFlap(now, from, to) {
    const dt = lastNow < 0 ? 1 / 60 : Math.min(0.05, (now - lastNow) / 1000);
    if (to !== from) lastDir = to > from ? 1 : -1;
    const pegs = slices.length > 1 ? slices.map((s) => s.start) : [];
    const g = flapSizes();
    const n = Math.max(1, Math.ceil(dt * 240));
    for (let i = 1; i <= n; i++) {
      const r = from + ((to - from) * i) / n;
      pointer = stepPointer(pointer, r, lastDir, pegs, g, dt / n);
    }
    // A tick each time a peg slips past the flap's tip.
    const off = -g.release * lastDir;
    return edgesPassed(slices, from + off, to + off);
  }

  function frame(now) {
    let moving = false;
    if (play) {
      if (play.start < 0) play.start = now;
      const t = now - play.start;
      if (play.calm) {
        const u = play.motion.fade(t);
        calmFade = u < 1 ? { from: play.from, u } : null;
        rotation = play.motion.at(t);
        if (t >= play.motion.duration) {
          calmFade = null;
          end();
        }
      } else {
        const done = t >= play.motion.duration;
        const r = done ? play.motion.to : play.motion.at(t);
        const passed = stepFlap(now, pointerRot, r);
        pointerRot = r;
        rotation = r;
        if (passed > 0 && onTick) onTick(Math.min(1, t / play.motion.duration));
        const k = sliceAt(slices, r);
        if (k !== passK && k >= 0) {
          passK = k;
          const speed = lastNow > 0 ? Math.abs(r - play.prev) / Math.max(0.001, (now - lastNow) / 1000) : 99;
          if (onPass) onPass(slices[k].i, speed);
        }
        play.prev = r;
        if (done) end();
      }
      moving = true;
    } else if (pointerRot !== rotation || Math.abs(pointer.a) > 0.0008 || Math.abs(pointer.v) > 0.01) {
      const passed = stepFlap(now, pointerRot, rotation);
      pointerRot = rotation;
      if (passed > 0 && onTick) onTick(1);
      moving = true;
    } else if (pointer.a !== 0) {
      pointer = { a: 0, v: 0 };
      moving = true;
    }
    if (liftAt >= 0) {
      const t = now - liftAt;
      const u = Math.min(1, t / LIFT_MS);
      const over = calmLift ? 0 : 1.6;
      lift = 1 + (over + 1) * Math.pow(u - 1, 3) + over * Math.pow(u - 1, 2);
      if (t < (calmLift ? LIFT_MS : GLOW_MS)) moving = true;
      else liftAt = -1;
    }
    if (particles.length || ring >= 0 || drag) moving = true;
    lastNow = now;
    draw(now);
    if (!moving) lastNow = -1;
    return moving;
  }

  function end() {
    const p = play;
    play = null;
    spinning = false;
    rotation = p.to;
    pointerRot = rotation;
    p.resolve();
  }

  /** Turns the wheel along `plan` (js/tools/wheel.mjs); resolves when it stands still. `calm`: the short turn. */
  function spin(plan, calm) {
    spinning = true;
    winner = -1;
    lift = 0;
    liftAt = -1;
    passK = -1;
    return new Promise((resolve) => {
      play = {
        start: -1,
        from: rotation,
        to: plan.to,
        prev: rotation,
        calm: Boolean(calm),
        motion: calm ? calmWheelMotion(rotation, plan.to) : wheelMotion(plan, slices),
        resolve,
      };
      loop.wake();
    });
  }

  function skip() {
    if (!play) return;
    calmFade = null;
    end();
    loop.wake();
  }

  /** The winner lifts, glows and throws confetti (`calm`: it only lifts, without overshoot, and glows still). */
  function celebrate(i, calm) {
    winner = i;
    calmLift = Boolean(calm);
    const now = performance.now();
    lift = 0;
    liftAt = now;
    if (calm) {
      loop.wake();
      return;
    }
    ring = now;
    const { R, cx, cy } = geo();
    const colours3 = [palette.colors[colours[i]] || accent, accent, look.glow, "#ffffff"];
    particles = [];
    for (let k = 0; k < 70; k++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const speed = 220 + Math.random() * 380;
      particles.push({
        born: now,
        x: cx + (Math.random() - 0.5) * R * 0.3,
        y: cy - R * 0.82,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: 0.8 + Math.random() * 0.6,
        w: 3 + Math.random() * 4,
        h: 7 + Math.random() * 6,
        spin: (Math.random() - 0.5) * 14,
        turn: Math.random() * TAU,
        flutter: 6 + Math.random() * 10,
        round: Math.random() < 0.3,
        colour: colours3[k % colours3.length],
      });
    }
    loop.wake();
  }

  // ---- a finger on the wheel

  function angleOf(e) {
    const box = canvas.getBoundingClientRect();
    const { cx, cy } = geo();
    return Math.atan2(e.clientY - box.top - cy, e.clientX - box.left - cx);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (spinning) {
      skip();
      return;
    }
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, a: angleOf(e), moved: false, samples: [] };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      // pointer capture is a nicety
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id || spinning) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.moved = true;
    const a = angleOf(e);
    let d = a - drag.a;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    drag.a = a;
    rotation += d;
    const now = performance.now();
    drag.samples.push({ t: now, rot: rotation });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 110) drag.samples.shift();
    winner = -1;
    lift = 0;
    loop.wake();
  });

  function release(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (spinning) return;
    if (!d.moved) {
      if (e.type === "pointerup" && onTap) onTap();
      return;
    }
    const s = d.samples;
    if (s.length >= 2) {
      const dt = (s[s.length - 1].t - s[0].t) / 1000;
      const v = dt > 0 ? (s[s.length - 1].rot - s[0].rot) / dt : 0;
      if (Math.abs(v) >= 3 && performance.now() - s[s.length - 1].t < 120) {
        if (onFlick) onFlick(Math.min(40, Math.abs(v)), v > 0 ? 1 : -1);
        return;
      }
    }
    if (onSlow) onSlow();
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  return {
    layout,
    spin,
    skip,
    celebrate,
    get rotation() {
      return rotation;
    },
    get spinning() {
      return spinning;
    },
    get slices() {
      return slices;
    },
    /** Whether the draw loop is waiting for a frame (for the checks: false when nothing moves). */
    get drawing() {
      return loop.running;
    },
    /** New options, colours or look: paints the wheel again. */
    setWheel(next) {
      options = next.options;
      slices = slicesOf(options);
      palette = PALETTES[next.palette] || PALETTES[0];
      colours = colourIndexes(options.length, palette.colors.length);
      look = next.dark ? LOOK.dark : LOOK.light;
      if (next.accent) accent = next.accent;
      if (winner >= 0 && !slices.some((s) => s.i === winner)) winner = -1;
      paintAll();
      loop.wake();
    },
    setRotation(r) {
      rotation = r;
      drawn = r;
      pointerRot = r;
      loop.wake();
    },
    /** Shows one option as the result (the others dimmed), or none with -1, without motion. */
    setWinner(i) {
      winner = i;
      lift = i >= 0 ? 1 : 0;
      liftAt = -1;
      loop.wake();
    },
    colourOf(i) {
      return palette.colors[colours[i]] || palette.colors[0];
    },
  };
}
