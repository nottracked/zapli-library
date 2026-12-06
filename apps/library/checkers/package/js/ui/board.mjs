// The board on the play screen: it keeps what is shown (the position, the trays, the marks, which way the board
// faces) and draws it with the lit 3D board when the phone can (board3d.mjs) or the flat one (board2d.mjs). It plays
// a move's motion from its plan (motion.mjs) on one clock, the frames' own timestamps, fires the sounds and
// vibrations at their moments, throws sparks, and stops drawing as soon as nothing moves. A tap during any motion
// finishes it at once. A tap is read on the board as the finger saw it (the board may have just changed its size or
// its drawing), and one that misses by a little lands on the nearest square where a tap does something. An
// invisible grid of buttons, one per dark square, names every square for screen readers.
import { createFlat } from "./board2d.mjs";
import { createDeep } from "./board3d.mjs";
import { createLoop } from "./loop.mjs";
import * as Mo from "./motion.mjs";

const TURN_BEAT = 160; // after a move has landed, before the board turns to the next player
const TURN_MS = 380;
const PULSE_MS = 1700;
const AIM_MS = 300; // a finger that comes down this soon after the board changed was aimed at the board before
const REACH = 0.8; // how far from a square's centre, in squares, a tap that misses still finds it

let threeReady = null;

/** three.js once its script has run, or null when it never arrives (no file, no WebGL, an error). */
export function whenThree(timeout = 12000) {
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

export function createBoard({ wrap, cells, onTap, canTap, labelFor, onSound, onBuzz, onSkip }) {
  let view = createFlat(wrap);
  let THREE = null;
  let want3d = false;
  let calm = false;
  let look = { board: "walnut", pieces: "ebony", dark: false };
  const state = {
    n: 8,
    b: new Int8Array(64),
    trays: { 1: [], "-1": [] },
    max: 12,
    angle: 0,
    marks: {},
    marksAt: 0,
  };
  let anim = null; // { plan, t0, t, before, piece, side, resolve }
  let setup = null; // { plan, t0 }
  let turn = null; // { from, to, t0 }
  let refused = null; // { sq, t0 }
  let sparks = [];
  let lastNow = 0;
  let skippedAt = 0;
  let cellEls = [];
  let moved = null; // { locate, at }: the board as it was drawn before it last changed its size or its drawing
  let aim = null; // the board the finger saw when it came down

  const loop = createLoop(frame);

  function trayList() {
    const out = [];
    const scale = Mo.trayScale(state.n, state.max);
    for (const side of [1, -1]) {
      state.trays[side].forEach((piece, k) => {
        const [x, z] = Mo.traySlot(side, k, state.n, state.max);
        out.push({ piece, x, z, scale });
      });
    }
    return out;
  }

  function spawn(x, z, count, color, up = 2.2, spread = 2.6) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const sp = spread * (0.4 + Math.random() * 0.6);
      sparks.push({
        x,
        z,
        y: 0.25,
        vx: Math.cos(a) * sp,
        vz: Math.sin(a) * sp,
        vy: up * (0.6 + Math.random() * 0.7),
        life: 1,
        color,
        size: 0.6 + Math.random() * 0.8,
      });
    }
    if (sparks.length > 240) sparks.splice(0, sparks.length - 240);
  }

  function stepSparks(dt) {
    const s = dt / 1000;
    for (const p of sparks) {
      p.x += p.vx * s;
      p.z += p.vz * s;
      p.y += p.vy * s;
      p.vy -= 6.5 * s;
      p.vx *= 0.97;
      p.vz *= 0.97;
      if (p.y < 0.02) {
        p.y = 0.02;
        p.vy = Math.abs(p.vy) * 0.3;
      }
      p.life -= s / 0.85;
    }
    sparks = sparks.filter((p) => p.life > 0);
  }

  function onEvent(ev, plan) {
    if (onSound) onSound(ev.kind);
    if (onBuzz) onBuzz(ev.kind);
    if (calm) return;
    if (ev.kind === "capture") {
      const f = plan.flights.find((x) => Math.abs(x.t0 - ev.t) < 1);
      if (f) spawn(f.sq % state.n, Math.floor(f.sq / state.n), 16, "#ffe2a0", 2.4, 2.2);
    } else if (ev.kind === "land" && plan.caps.length >= 2 && ev.t >= plan.hops[plan.hops.length - 1].t1 - 1) {
      const end = plan.path[plan.path.length - 1];
      spawn(end % state.n, Math.floor(end / state.n), 26 + plan.caps.length * 6, "#ffd27a", 1.8, 3.4);
    } else if (ev.kind === "crown") {
      const end = plan.path[plan.path.length - 1];
      spawn(end % state.n, Math.floor(end / state.n), 44, "#ffe9a8", 4.2, 1.6);
    }
  }

  function frame(now) {
    const dt = lastNow ? Math.min(64, now - lastNow) : 16;
    lastNow = now;
    let moving = false;
    const f = {
      n: state.n,
      b: state.b,
      hide: null,
      trays: trayList(),
      mover: null,
      flights: [],
      marks: Object.assign({}, state.marks),
      angle: state.angle,
      beat: null,
      sparks,
      setupY: null,
    };
    if (turn) {
      if (!turn.t0) turn.t0 = now;
      const u = Math.max(0, Math.min(1, (now - turn.t0 - TURN_BEAT) / TURN_MS));
      state.angle = turn.from + (turn.to - turn.from) * Mo.easeInOut(u);
      f.angle = state.angle;
      if (u >= 1) {
        state.angle = turn.to;
        turn = null;
        placeCells();
      } else moving = true;
    }
    if (setup) {
      if (!setup.t0) setup.t0 = now;
      const t = now - setup.t0;
      if (t >= setup.plan.end) setup = null;
      else {
        const plan = setup.plan;
        f.setupY = (sq) => Mo.setupY(plan, sq, t);
        moving = true;
      }
    }
    if (anim) {
      if (!anim.t0) anim.t0 = now - (anim.t || 0);
      const prev = anim.t;
      const t = Math.min(anim.plan.end, now - anim.t0);
      anim.t = t;
      for (const ev of Mo.soundsBetween(anim.plan, prev === 0 ? -1 : prev, t)) onEvent(ev, anim.plan);
      drawAnim(f, t);
      if (t >= anim.plan.end) finishAnim();
      else moving = true;
    }
    // Pulses: the pieces that must capture and the hint breathe a few times, then hold still.
    const since = now - state.marksAt;
    if (since < PULSE_MS && !calm) {
      const a = 0.55 + 0.45 * Math.cos((since / 420) * Math.PI * 2);
      f.marks.mustAlpha = a;
      f.marks.hintAlpha = 0.6 + 0.4 * a;
      moving = true;
    }
    if (refused) {
      if (!refused.t0) refused.t0 = now;
      const u = (now - refused.t0) / 650;
      if (u >= 1) refused = null;
      else {
        f.marks.refused = refused.sq;
        f.marks.refusedAlpha = 1 - u;
        moving = true;
      }
    }
    stepSparks(dt);
    f.sparks = sparks;
    if (sparks.length) moving = true;
    view.render(f);
    if (!moving) lastNow = 0;
    return moving;
  }

  function drawAnim(f, t) {
    const plan = anim.plan;
    const hide = new Set([plan.path[0]]);
    for (const sq of plan.caps) hide.add(sq);
    f.hide = hide;
    f.b = anim.before;
    f.trays = anim.trays;
    const mv = Mo.moverAt(plan, t);
    f.mover = Object.assign({ piece: anim.piece, crown: Mo.crownAt(plan, t) }, mv);
    const scale = Mo.trayScale(state.n, state.max);
    f.flights = plan.flights.map((fl, i) =>
      Object.assign({ piece: anim.before[fl.sq], scale }, Mo.flightAt(plan, i, t)),
    );
    f.beat = Mo.beatAt(plan, t);
    f.marks = Object.assign({}, f.marks, { selected: -1, targets: null, path: null, hint: null, must: null });
  }

  function finishAnim() {
    const a = anim;
    anim = null;
    if (a && a.resolve) a.resolve();
  }

  function placeCells() {
    if (!cells) return;
    for (const el of cellEls) {
      const r = view.squareRect(Number(el.dataset.sq), state.angle);
      el.style.left = `${r.left}px`;
      el.style.top = `${r.top}px`;
      el.style.width = `${r.width}px`;
      el.style.height = `${r.height}px`;
    }
  }

  function buildCells() {
    if (!cells) return;
    cells.textContent = "";
    cellEls = [];
    const n = state.n;
    for (let sq = 0; sq < n * n; sq++) {
      if ((Math.floor(sq / n) + (sq % n)) % 2 !== 1) continue;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "cell";
      el.dataset.sq = String(sq);
      el.addEventListener("click", () => onTap(sq));
      cells.appendChild(el);
      cellEls.push(el);
    }
    labelCells();
  }

  function labelCells() {
    for (const el of cellEls) el.setAttribute("aria-label", labelFor(Number(el.dataset.sq)));
  }

  /** Lays the board out again; when its squares moved, the board as it was is kept for a tap already aimed at it. */
  function relayout() {
    const before = view.locate(state.angle);
    if (view.layout(state.n)) moved = { locate: before, at: performance.now() };
  }

  function layout() {
    relayout();
    placeCells();
    loop.wake();
  }

  function useView(next) {
    if (!next) return false;
    const old = view;
    const before = old.locate(state.angle);
    view = next;
    view.setLook(look);
    view.layout(state.n);
    placeCells();
    moved = { locate: before, at: performance.now() };
    // The new drawing is made before the old one goes (its canvas lies on top), so the board never shows empty and
    // the change is seen at once.
    frame(performance.now());
    old.dispose();
    loop.wake();
    return true;
  }

  /** The board as the finger sees it at `now`: just after the board changed, the one it was aiming at. */
  function seen(now) {
    return moved && now - moved.at < AIM_MS ? moved.locate : view.locate(state.angle);
  }

  /**
   * The square a tap at p means: the one under it when a tap there does something, else the nearest one within
   * reach where a tap does something, else the one under it (so a refusal can still say why).
   */
  function nearest(p) {
    if (!p || !Number.isFinite(p.c) || !Number.isFinite(p.r)) return -1;
    const n = state.n;
    const col = Math.floor(p.c);
    const row = Math.floor(p.r);
    const on = (c, r) => c >= 0 && r >= 0 && c < n && r < n && (r + c) % 2 === 1;
    const under = col >= 0 && row >= 0 && col < n && row < n ? row * n + col : -1;
    if (on(col, row) && (!canTap || canTap(under))) return under;
    if (!canTap) return under;
    let best = -1;
    let bestD = REACH;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const c = col + dc;
        const r = row + dr;
        if (!on(c, r)) continue;
        const d = Math.hypot(p.c - (c + 0.5), p.r - (r + 0.5));
        if (d < bestD && canTap(r * n + c)) {
          best = r * n + c;
          bestD = d;
        }
      }
    }
    return best >= 0 ? best : under;
  }

  function pickRenderer() {
    const deep = want3d && !calm && THREE;
    if (deep && view.kind !== "3d") {
      const v = createDeep(THREE, wrap, {
        onLost: () => {
          want3d = false;
          useView(createFlat(wrap));
        },
      });
      if (!useView(v)) want3d = false;
    } else if (!deep && view.kind !== "2d") useView(createFlat(wrap));
  }

  // Taps: during motion a tap finishes it; otherwise it names the square the finger meant.
  wrap.addEventListener("pointerdown", (e) => {
    const now = performance.now();
    aim = seen(now);
    if (anim || setup || turn) {
      skip();
      skippedAt = now;
      aim = null;
      if (onSkip) onSkip();
      e.preventDefault();
    }
  });
  wrap.addEventListener("click", (e) => {
    const now = performance.now();
    const locate = aim || seen(now);
    aim = null;
    if (now - skippedAt < 400) return;
    if (e.target && e.target.classList && e.target.classList.contains("cell")) return;
    const sq = nearest(locate(e.clientX, e.clientY));
    if (sq >= 0) onTap(sq);
  });

  function skip() {
    if (turn) {
      state.angle = turn.to;
      turn = null;
      placeCells();
    }
    setup = null;
    if (anim) {
      anim.t = anim.plan.end;
      finishAnim();
    }
    loop.wake();
  }

  return {
    get kind() {
      return view.kind;
    },
    get busy() {
      return Boolean(anim || turn);
    },
    /** How far the board is turned: 0 with light at the bottom, π with dark. */
    get angle() {
      return state.angle;
    },
    /** Uses three.js for the board when the phone draws WebGL and 3D is wanted. Returns whether 3D is in use. */
    use3d(T, on) {
      if (T) THREE = T;
      want3d = Boolean(on);
      pickRenderer();
      return view.kind === "3d";
    },
    setCalm(c) {
      calm = Boolean(c);
      pickRenderer();
    },
    setLook(l) {
      look = Object.assign({}, look, l);
      view.setLook(look);
      loop.wake();
    },
    /** Shows a position at rest: { n, b, trays: {1: [...], -1: [...]}, max, flipped }. */
    show(s) {
      const sizeChanged = s.n !== state.n || !cellEls.length;
      state.n = s.n;
      state.b = s.b;
      state.trays = { 1: s.trays[1].slice(), "-1": s.trays[-1].slice() };
      state.max = s.max;
      if (!turn) state.angle = s.flipped ? Math.PI : 0;
      if (sizeChanged) {
        relayout();
        buildCells();
      } else labelCells();
      placeCells();
      loop.wake();
    },
    setMarks(m, pulse) {
      state.marks = m || {};
      if (pulse) state.marksAt = performance.now();
      loop.wake();
    },
    /**
     * Turns the board to face the other player: a short beat for the last move's landing, then a quick turn; at once
     * when less motion is asked for. A tap finishes it.
     */
    face(flipped, animate) {
      const to = flipped ? Math.PI : 0;
      if (Math.abs(state.angle - to) < 0.001 && !turn) return;
      if (!animate || calm) {
        turn = null;
        state.angle = to;
        placeCells();
      } else turn = { from: state.angle, to, t0: 0 };
      loop.wake();
    },
    refuse(sq) {
      refused = { sq, t0: 0 };
      loop.wake();
    },
    /** Plays a move's motion; resolves when it has ended (or was finished by a tap). */
    move({ before, move, side, trays, crown }) {
      if (anim) finishAnim();
      const plan = Mo.planMove(move, {
        n: state.n,
        calm,
        side,
        crown,
        trayStart: trays[side].length,
        tray: (s, k) => Mo.traySlot(s, k, state.n, state.max),
      });
      const scale = Mo.trayScale(state.n, state.max);
      const trayItems = [];
      for (const s of [1, -1]) {
        trays[s].forEach((piece, k) => {
          const [x, z] = Mo.traySlot(s, k, state.n, state.max);
          trayItems.push({ piece, x, z, scale });
        });
      }
      return new Promise((resolve) => {
        anim = { plan, t0: 0, t: 0, before, piece: before[move.from], side, trays: trayItems, resolve };
        loop.wake();
      });
    },
    /** The pieces fall onto the board at the start of a game. */
    drop(squares) {
      if (calm) return;
      setup = { plan: Mo.planSetup(squares, state.n, false), t0: 0 };
      loop.wake();
    },
    /** A win: sparks rise from every piece of the winning side. */
    cheer(b, side) {
      if (calm) return;
      for (let sq = 0; sq < b.length; sq++)
        if (b[sq] * side > 0) spawn(sq % state.n, Math.floor(sq / state.n), 7, "#ffe1a0", 4.6, 1.1);
      loop.wake();
    },
    skip,
    layout,
    relabel: labelCells,
    redraw() {
      loop.wake();
    },
  };
}
