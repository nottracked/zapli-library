// The motion of a move, as plain maths both boards (3D and flat) draw from, so the checks can prove it in Node:
// where the moving piece is at any moment, where each captured piece flies, when a king's crown lands, when the
// camera leans in, and which sound plays when.
//
// Board space: x is the column, z the row (0 at the top), y the height above the board in squares; a piece is
// PIECE_H thick. The move is decided before any of this is drawn: a plan only shows it, and at its end every piece
// stands exactly where the position after the move has it (the moving piece on its last square, the captured pieces
// in the capturing side's tray, a crowned man with its second piece on top).
//
// A plain move: the piece crouches, lifts, glides over in an arc and lands with a small squash. A capture: before
// each jump it crouches; it arcs over the piece it takes (higher for a longer flight), and as it passes over, that
// piece is knocked up, tumbles and flies to the tray, landing there with a bounce; the last jump brings the camera in
// a little and lets it settle back. A man crowned: its second piece drops onto it from above, bounces, and a ring of
// light rises. The calm version (less motion asked for) slides the piece straight, fades the captured pieces out of
// their squares into the tray and shows the crown at once.

export const PIECE_H = 0.17;
const CROUCH = 80;
const LAND = 120;
const FLIGHT = 560;
const CROWN_DROP = 340;
const CROWN_SETTLE = 220;
const GLOW = 650;
const BEAT_AFTER = 640;
const MAX_TOTAL = 1500; // a long capture is played faster, so no move takes much longer than this

const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
export const easeInOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
export const easeOut = (u) => 1 - Math.pow(1 - u, 3);
const easeIn = (u) => u * u;

export function squareXZ(sq, n) {
  return [sq % n, Math.floor(sq / n)];
}

function dist(a, b, n) {
  return Math.abs((a % n) - (b % n));
}

/**
 * The plan of a move. o: { n, calm, tray: (side, k) => [x, z] (the k-th slot of a side's tray), trayStart (pieces in
 * the capturing side's tray before the move), side (the moving colour), crown (the move crowns a man) }.
 */
export function planMove(move, o) {
  const n = o.n;
  const path = move.path;
  const caps = move.caps || [];
  const plan = {
    n,
    calm: Boolean(o.calm),
    path,
    caps,
    side: o.side,
    hops: [],
    flights: [],
    crown: null,
    beat: null,
    sounds: [],
    end: 0,
  };
  if (plan.calm) {
    const seg = 200 / (path.length - 1);
    for (let i = 0; i + 1 < path.length; i++)
      plan.hops.push({ t0: i * seg, t1: (i + 1) * seg, a: path[i], b: path[i + 1], h: 0 });
    caps.forEach((sq, i) => {
      const hop = hopOver(plan.hops, sq, n);
      const at = hop ? (hop.t0 + hop.t1) / 2 : 0;
      plan.flights.push({
        sq,
        t0: at,
        t1: at + 90,
        to: o.tray(o.side, o.trayStart + i),
        spin: 0,
        apex: 0,
        fade: true,
      });
    });
    if (o.crown) plan.crown = { t0: 200, t1: 200, glow0: 200, glow1: 200 };
    plan.sounds.push({ t: 200, kind: caps.length ? "capture" : "place" });
    if (o.crown) plan.sounds.push({ t: 200, kind: "crown" });
    plan.end = Math.max(260, ...plan.flights.map((f) => f.t1));
    plan.busyUntil = plan.end;
    return plan;
  }
  // The natural timing, then squeezed so a long capture stays short.
  const legs = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const d = dist(path[i], path[i + 1], n);
    const jump = caps.length > 0;
    legs.push({
      a: path[i],
      b: path[i + 1],
      d,
      ms: jump ? 300 + 46 * d : Math.min(520, 210 + 52 * d),
      h: jump ? Math.min(1.45, 0.52 + 0.13 * d) : 0.22 + 0.04 * d,
    });
  }
  // The crown's drop keeps its own pace; the jumps share the rest of the time a move may take.
  const natural = legs.reduce((s, l) => s + CROUCH + l.ms + LAND, 0);
  const room = MAX_TOTAL - (o.crown ? CROWN_DROP + CROWN_SETTLE : 0);
  const k = natural > room ? room / natural : 1;
  let t = 0;
  for (const l of legs) {
    const crouch = CROUCH * k;
    const ms = l.ms * k;
    const land = LAND * k;
    plan.hops.push({ t0: t + crouch, t1: t + crouch + ms, a: l.a, b: l.b, h: l.h, crouch, land });
    plan.sounds.push({ t: t + crouch, kind: caps.length ? "hop" : "lift" });
    plan.sounds.push({ t: t + crouch + ms, kind: caps.length ? "land" : "place" });
    t += crouch + ms + land;
  }
  const landed = plan.hops[plan.hops.length - 1].t1;
  caps.forEach((sq, i) => {
    const hop = hopOver(plan.hops, sq, n) || plan.hops[0];
    const frac = (dist(hop.a, sq, n) || 1) / (dist(hop.a, hop.b, n) || 2);
    const hit = hop.t0 + (hop.t1 - hop.t0) * frac;
    const flight = FLIGHT * (0.85 + 0.15 * k);
    plan.flights.push({
      sq,
      t0: hit,
      t1: hit + flight,
      to: o.tray(o.side, o.trayStart + i),
      spin: (i % 2 ? -1 : 1) * (2.2 + (i % 3) * 0.6),
      apex: 1.5 + (i % 3) * 0.25,
      fade: false,
    });
    plan.sounds.push({ t: hit, kind: "capture" });
    plan.sounds.push({ t: hit + flight, kind: "tray" });
  });
  if (caps.length) {
    const last = plan.hops[plan.hops.length - 1];
    plan.beat = {
      t0: last.t0,
      peak: last.t1,
      t1: last.t1 + BEAT_AFTER,
      at: last.b,
      strength: Math.min(1, 0.45 + 0.18 * caps.length),
    };
  }
  if (o.crown) {
    const t0 = landed + LAND * k;
    plan.crown = {
      t0,
      t1: t0 + CROWN_DROP,
      settle: t0 + CROWN_DROP + CROWN_SETTLE,
      glow0: t0 + CROWN_DROP,
      glow1: t0 + CROWN_DROP + GLOW,
    };
    plan.sounds.push({ t: t0 + CROWN_DROP, kind: "crown" });
  }
  plan.end = Math.max(
    t,
    ...plan.flights.map((f) => f.t1 + 60),
    plan.crown ? plan.crown.glow1 : 0,
    plan.beat ? plan.beat.t1 : 0,
  );
  plan.busyUntil = Math.max(t, plan.crown ? plan.crown.settle : 0);
  return plan;
}

/** The jump of a plan that passes over a square. */
function hopOver(hops, sq, n) {
  const [sx, sz] = squareXZ(sq, n);
  return hops.find((h) => {
    const [ax, az] = squareXZ(h.a, n);
    const [bx, bz] = squareXZ(h.b, n);
    const between = (v, p, q) => (v - p) * (v - q) < 0;
    return between(sx, ax, bx) && between(sz, az, bz) && Math.abs(sx - ax) === Math.abs(sz - az);
  });
}

/** The moving piece at time t: { x, y, z, sy (its height scale), sxz (its width scale) }. */
export function moverAt(plan, t) {
  const n = plan.n;
  const hops = plan.hops;
  const last = hops[hops.length - 1];
  if (t >= last.t1 + (last.land || 0)) {
    const [x, z] = squareXZ(last.b, n);
    return { x, y: 0, z, sy: 1, sxz: 1 };
  }
  for (let i = 0; i < hops.length; i++) {
    const h = hops[i];
    const [ax, az] = squareXZ(h.a, n);
    const [bx, bz] = squareXZ(h.b, n);
    const crouchStart = h.t0 - (h.crouch || 0);
    if (t < crouchStart) continue;
    if (t < h.t0) {
      // Crouching before the jump: it presses down and spreads a little.
      const u = clamp01((t - crouchStart) / (h.crouch || 1));
      const s = Math.sin(u * Math.PI * 0.5);
      return { x: ax, y: 0, z: az, sy: 1 - 0.14 * s, sxz: 1 + 0.05 * s };
    }
    if (t < h.t1) {
      const u = clamp01((t - h.t0) / (h.t1 - h.t0));
      const e = plan.calm ? u : easeInOut(u);
      const y = plan.calm ? 0 : 4 * h.h * u * (1 - u);
      // Stretched while it rises fast, round at the top.
      const stretch = plan.calm ? 0 : 0.1 * Math.cos(u * Math.PI);
      return {
        x: ax + (bx - ax) * e,
        y,
        z: az + (bz - az) * e,
        sy: 1 + Math.abs(stretch),
        sxz: 1 - Math.abs(stretch) * 0.4,
      };
    }
    const landEnd = h.t1 + (h.land || 0);
    if (t < landEnd) {
      // Landing: a squash that springs back.
      const u = clamp01((t - h.t1) / (h.land || 1));
      const s = Math.sin(u * Math.PI) * (1 - u * 0.4);
      return { x: bx, y: 0, z: bz, sy: 1 - 0.17 * s, sxz: 1 + 0.07 * s };
    }
  }
  const [x, z] = squareXZ(last.b, n);
  return { x, y: 0, z, sy: 1, sxz: 1 };
}

/**
 * A captured piece at time t: { x, y, z, rx, rz (its tumble), opacity, inTray }. Before it is hit it rests on its
 * square; after its flight it lies in its tray slot.
 */
export function flightAt(plan, i, t) {
  const f = plan.flights[i];
  const [sx, sz] = squareXZ(f.sq, plan.n);
  const [tx, tz] = f.to;
  if (t <= f.t0) return { x: sx, y: 0, z: sz, rx: 0, rz: 0, opacity: 1, inTray: false, p: 0 };
  if (t >= f.t1) return { x: tx, y: 0, z: tz, rx: 0, rz: 0, opacity: 1, inTray: true, p: 1 };
  const u = clamp01((t - f.t0) / (f.t1 - f.t0));
  if (f.fade) {
    // Calm: it fades out of its square and into its slot.
    return u < 0.5
      ? { x: sx, y: 0, z: sz, rx: 0, rz: 0, opacity: 1 - u * 2, inTray: false, p: 0 }
      : { x: tx, y: 0, z: tz, rx: 0, rz: 0, opacity: (u - 0.5) * 2, inTray: true, p: 1 };
  }
  // Knocked up, it tumbles through the air and lands in the tray with a bounce in the last fifth.
  const fly = Math.min(1, u / 0.82);
  const e = easeOut(fly);
  let y = 4 * f.apex * fly * (1 - fly) + 0.25 * (1 - fly);
  if (u > 0.82) {
    const b = (u - 0.82) / 0.18;
    y = 0.16 * Math.sin(b * Math.PI) * (1 - b);
  }
  const turn = Math.min(1, u / 0.82);
  return {
    x: sx + (tx - sx) * e,
    y,
    z: sz + (tz - sz) * e,
    rx: f.spin * Math.PI * turn,
    rz: f.spin * 0.6 * Math.PI * turn,
    opacity: 1,
    inTray: u > 0.82,
    p: e,
  };
}

/** The tray slot of the k-th piece a side has captured, in board space: dark's tray above the board, light's below. */
export function traySlot(side, k, n, max) {
  const spacing = Math.min(0.56, (n - 0.4) / max);
  if (side < 0) return [0.05 + k * spacing, -1.45];
  return [n - 1.05 - k * spacing, n - 1 + 1.45];
}

/** How small a piece lies in a tray, so a full tray fits beside the board. */
export function trayScale(n, max) {
  return Math.min(0.62, Math.min(0.56, (n - 0.4) / max) / 0.86);
}

/** The crown of a man crowned by the move, at time t: { visible, y (its bottom above the man's top), glow 0–1 }. */
export function crownAt(plan, t) {
  const c = plan.crown;
  if (!c) return { visible: false, y: 0, glow: 0, spin: 0 };
  if (t < c.t0) return { visible: false, y: 0, glow: 0, spin: 0 };
  if (plan.calm) return { visible: true, y: 0, glow: 0, spin: 0 };
  let y = 0;
  let spin = 0;
  if (t < c.t1) {
    const u = clamp01((t - c.t0) / (c.t1 - c.t0));
    y = 2.2 * (1 - easeIn(u));
    spin = (1 - u) * Math.PI * 1.5;
  } else if (t < c.settle) {
    const u = clamp01((t - c.t1) / (c.settle - c.t1));
    y = 0.22 * Math.sin(u * Math.PI) * (1 - u);
  }
  const glow = t < c.glow0 ? 0 : t >= c.glow1 ? 0 : Math.sin(clamp01((t - c.glow0) / (c.glow1 - c.glow0)) * Math.PI);
  return { visible: true, y, glow, spin };
}

/** The camera's lean towards the last landing: { k (0 at rest, up to the beat's strength), x, z }. */
export function beatAt(plan, t) {
  const b = plan.beat;
  if (!b || t <= b.t0 || t >= b.t1) return { k: 0, x: 0, z: 0 };
  const [x, z] = squareXZ(b.at, plan.n);
  const k =
    t < b.peak
      ? easeInOut(clamp01((t - b.t0) / (b.peak - b.t0)))
      : 1 - easeInOut(clamp01((t - b.peak) / (b.t1 - b.peak)));
  return { k: k * b.strength, x, z };
}

/** The sounds whose moment falls in (t0, t1]. */
export function soundsBetween(plan, t0, t1) {
  return plan.sounds.filter((s) => s.t > t0 && s.t <= t1);
}

/** The opening drop: every piece falls onto its square in a wave from the middle. Returns { delay(sq), end }. */
export function planSetup(squares, n, calm) {
  if (calm) return { calm: true, delay: () => 0, end: 0, fall: 0 };
  const mid = (n - 1) / 2;
  const delay = (sq) => {
    const [x, z] = squareXZ(sq, n);
    return Math.abs(x - mid) * 28 + Math.abs(z - mid) * 40;
  };
  const end = Math.max(0, ...squares.map(delay)) + 420;
  return { calm: false, delay, end, fall: 420 };
}

/** A piece's height in the opening drop at time t: it falls, bounces once and settles. */
export function setupY(setup, sq, t) {
  if (setup.calm) return 0;
  const u = clamp01((t - setup.delay(sq)) / setup.fall);
  if (u <= 0) return 2.4;
  if (u < 0.62) return 2.4 * (1 - easeIn(u / 0.62));
  const b = (u - 0.62) / 0.38;
  return 0.28 * Math.sin(b * Math.PI) * (1 - b * 0.5);
}
