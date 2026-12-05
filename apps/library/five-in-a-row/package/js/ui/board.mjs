// The board on a canvas: a wood or slate board (or squared paper) with its lines inked in, lit from the upper left,
// and the stones (or crosses and circles) as lit pieces with their own shadows. Stones drop onto their points with a
// small bounce and send a ring across the board; stones taken back rise and fade; the computer's move arrives with
// a glance of light; the preview is a ghost stone hovering over its point; the win lights its five stones one after
// another, draws its line, shakes the board a little and lets sparks rise. A loss or a draw ends quietly.
//
// It zooms with two fingers, the mouse wheel or the page's buttons (the buttons glide), pans with one finger while
// zoomed in (and coasts when let go), and reports taps on points. Any touch on the board finishes what is moving at
// once. For screen readers and keyboards it lays a grid of invisible buttons over the drawing, one per point, each
// named by what is on it; arrow keys move between them. It draws only while something moves.
import {
  DROP_FALL,
  DROP_MS,
  LIFT_MS,
  QUIET,
  RIPPLE_MS,
  TAU,
  WRITE_MS,
  HOP_MS,
  clamp01,
  drawBody,
  drawBurst,
  drawLines,
  drawMark,
  drawStone,
  drawWinStroke,
  dropHeight,
  easeInOut,
  easeOut,
  easeOutBack,
  glintSprite,
  glowSprite,
  hopHeight,
  liftOf,
  lookOf,
  makeSparks,
  shakeAt,
  sparkAt,
  winTimeline,
} from "./art.mjs";

const MAX_POINT = 52; // the widest a point gets when zoomed in, in CSS pixels
const ZOOM_ROOM = 58; // room kept free for the zoom buttons: a row under the board, or a column beside it when wide
const GLIDE_MS = 260; // the zoom buttons glide to their new view
const HOVER_MS = 240; // the ghost stone rises into its hover
const TELL_AFTER = 280; // the computer's point glows this long after the glance reaches it
const HINT_PULSES = 2600; // the hint breathes this long, then holds still
const SPARKS_PER_STONE = 26;

const STARS = { 11: [2, 5, 8], 15: [3, 7, 11], 19: [3, 9, 15] };
const LETTERS = "ABCDEFGHIJKLMNOPQRS";

export function createBoard({ wrap, canvas, grid, onTap, labelFor, onZoom, onSkip }) {
  const ctx = canvas.getContext("2d");
  let n = 15;
  let st = {
    stones: new Uint8Array(225),
    numbers: null,
    last: -1,
    line: null,
    ending: null, // "win", "lose" or "draw" once the game shown is over
    preview: -1,
    previewColor: 1,
    hint: -1,
    forbidden: [],
    flash: -1,
  };
  let look = { style: "stones", dark: false, coords: true, numbers: false, calm: false };
  let W = 1;
  let H = 1;
  let availW = 1; // the part of the canvas the whole board fits into, beside the zoom buttons
  let availH = 1;
  let dpr = 1;
  let fit = 1;
  let scale = 1;
  let ox = 0;
  let oy = 0;
  let margin = 0.95;
  let cursor = -1;
  let pending = false;
  let moving = false;
  const buttons = [];
  const shownLabels = [];

  // What moves: each kept until it is over, then dropped, so the drawing stops.
  const drops = new Map(); // point → when its stone was let go
  let leaving = []; // stones taken back: { i, color, t0 }
  let ripples = []; // { i, t0 }
  let tellFx = null; // the computer's glance: { i, t0, ms, color }
  let hover = { i: -1, t0: 0 };
  let hintAt = 0;
  let flashAt = 0;
  let win = null; // the ending as it plays: { kind, t0, order, T, sparks }
  let glide = null; // { from, to, t0 }
  let inertia = null; // { vx, vy, t }

  const now = () => performance.now();
  const centreOf = (i) => [ox + ((i % n) + 0.5) * scale, oy + (Math.floor(i / n) + 0.5) * scale];
  const variantOf = (i, color) => (color === 1 ? (i * 5 + (i >> 2)) % 2 : (i * 7 + (i >> 3)) % 4);

  // ---- size, zoom and pan

  function measure() {
    settleView();
    const r = wrap.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(W * dpr);
    const ph = Math.round(H * dpr);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    margin = look.coords ? 0.95 : 0.42;
    const wide = W > H;
    wrap.classList.toggle("wide", wide);
    availW = wide ? Math.max(1, W - ZOOM_ROOM) : W;
    availH = wide ? H : Math.max(1, H - ZOOM_ROOM);
    const wasFit = scale <= fit * 1.001;
    fit = Math.min(availW, availH) / (n + 2 * margin);
    if (wasFit || scale < fit) {
      scale = fit;
      centre();
    } else clampPan();
    placeGrid();
  }

  function centre() {
    ox = (availW - n * scale) / 2;
    oy = (availH - n * scale) / 2;
  }

  // The whole board stays beside the zoom buttons; a zoomed-in board may use all of the canvas.
  function clampAxis(o, size, avail, s) {
    const ext = (n + 2 * margin) * s;
    if (ext <= avail) return (avail - n * s) / 2;
    return Math.min(margin * s, Math.max(size - (n + margin) * s, o));
  }

  function clampPan() {
    ox = clampAxis(ox, W, availW, scale);
    oy = clampAxis(oy, H, availH, scale);
  }

  const maxScale = () => Math.max(fit, MAX_POINT);
  const targetScale = () => (glide ? glide.to.s : scale);

  /** Ends a glide or a coast where it was going. */
  function settleView() {
    if (glide) {
      scale = glide.to.s;
      ox = glide.to.ox;
      oy = glide.to.oy;
      glide = null;
    }
    inertia = null;
  }

  /** Moves the view to scale s with the board's corner at (x, y): at once, or gliding there. */
  function setView(s, x, y, animate) {
    const to = { s, ox: clampAxis(x, W, availW, s), oy: clampAxis(y, H, availH, s) };
    inertia = null;
    if (!animate || look.calm) {
      glide = null;
      scale = to.s;
      ox = to.ox;
      oy = to.oy;
      placeGrid();
      request();
      return;
    }
    glide = { from: { s: scale, ox, oy }, to, t0: now() };
    request();
  }

  function zoomTo(s2, cx, cy, animate) {
    settleView();
    const s = Math.min(maxScale(), Math.max(fit, s2));
    setView(s, cx - ((cx - ox) * s) / scale, cy - ((cy - oy) * s) / scale, animate);
    if (onZoom) onZoom();
  }

  function zoomBy(f) {
    settleView();
    // Zoom around the preview or the last move, so the point being played stays in view.
    const focus = st.preview >= 0 ? st.preview : st.last;
    if (focus >= 0 && f > 1) {
      const [cx, cy] = centreOf(focus);
      zoomTo(scale * f, cx, cy, true);
    } else zoomTo(scale * f, W / 2, H / 2, true);
  }

  function zoomFit() {
    settleView();
    setView(fit, (availW - n * fit) / 2, (availH - n * fit) / 2, scale > fit * 1.001);
    if (onZoom) onZoom();
  }

  /** Brings point i into view when zoomed in (after a move far from where the player looks). */
  function reveal(i) {
    if (i < 0 || targetScale() <= fit * 1.001) return;
    settleView();
    const [cx, cy] = centreOf(i);
    const pad = scale * 1.5;
    let x = ox;
    let y = oy;
    if (cx < pad) x += pad - cx;
    if (cx > W - pad) x -= cx - (W - pad);
    if (cy < pad) y += pad - cy;
    if (cy > H - pad) y -= cy - (H - pad);
    if (x !== ox || y !== oy) setView(scale, x, y, true);
  }

  // ---- the invisible grid of buttons

  function buildGrid() {
    grid.textContent = "";
    buttons.length = 0;
    shownLabels.length = 0;
    grid.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    for (let i = 0; i < n * n; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cell";
      b.tabIndex = -1;
      b.dataset.i = String(i);
      b.addEventListener("click", () => onTap(i, "button"));
      b.addEventListener("focus", () => {
        cursor = i;
        request();
      });
      b.addEventListener("blur", () => {
        if (cursor === i) cursor = -1;
        request();
      });
      b.addEventListener("keydown", (e) => keyMove(e, i));
      grid.appendChild(b);
      buttons.push(b);
      shownLabels.push("");
    }
    const home = Math.floor((n * n) / 2);
    buttons[home].tabIndex = 0;
  }

  function keyMove(e, i) {
    const x = i % n;
    const y = Math.floor(i / n);
    const to = {
      ArrowLeft: [x - 1, y],
      ArrowRight: [x + 1, y],
      ArrowUp: [x, y - 1],
      ArrowDown: [x, y + 1],
      Home: [0, y],
      End: [n - 1, y],
    }[e.key];
    if (!to) return;
    e.preventDefault();
    const [nx, ny] = to;
    if (nx < 0 || ny < 0 || nx >= n || ny >= n) return;
    const j = ny * n + nx;
    buttons[i].tabIndex = -1;
    buttons[j].tabIndex = 0;
    buttons[j].focus();
    reveal(j);
  }

  function placeGrid() {
    grid.style.transform = `translate(${ox}px, ${oy}px)`;
    grid.style.width = `${n * scale}px`;
    grid.style.height = `${n * scale}px`;
  }

  function refreshLabels() {
    for (let i = 0; i < buttons.length; i++) {
      const text = labelFor(i, {
        stone: st.stones[i],
        last: i === st.last,
        preview: i === st.preview,
      });
      if (text !== shownLabels[i]) {
        buttons[i].setAttribute("aria-label", text);
        shownLabels[i] = text;
      }
    }
  }

  // ---- input: taps, pans and pinches

  const pointers = new Map();
  let gesture = null;
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function pointAt(x, y) {
    const ux = (x - ox) / scale;
    const uy = (y - oy) / scale;
    const px = Math.floor(ux);
    const py = Math.floor(uy);
    return px >= 0 && py >= 0 && px < n && py < n ? py * n + px : -1;
  }

  wrap.addEventListener("pointerdown", (e) => {
    if (e.target && typeof e.target.closest === "function" && e.target.closest("button")) return;
    if (e.button !== undefined && e.button > 0) return;
    if (skip() && onSkip) onSkip();
    settleView();
    pointers.set(e.pointerId, local(e));
    try {
      wrap.setPointerCapture(e.pointerId);
    } catch (err) {
      // pointer capture is a nicety
    }
    const list = Array.from(pointers.values());
    if (list.length === 1) {
      gesture = { kind: "tap", x0: list[0].x, y0: list[0].y, ox0: ox, oy0: oy, vx: 0, vy: 0, at: now() };
    } else if (list.length === 2) {
      const [a, b] = list;
      gesture = {
        kind: "pinch",
        d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        s0: scale,
        ux: ((a.x + b.x) / 2 - ox) / scale,
        uy: ((a.y + b.y) / 2 - oy) / scale,
      };
    }
  });

  wrap.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    pointers.set(e.pointerId, local(e));
    const list = Array.from(pointers.values());
    if (gesture.kind === "pinch" && list.length >= 2) {
      const [a, b] = list;
      const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const s = Math.min(maxScale(), Math.max(fit, (gesture.s0 * d) / gesture.d0));
      scale = s;
      ox = (a.x + b.x) / 2 - gesture.ux * s;
      oy = (a.y + b.y) / 2 - gesture.uy * s;
      clampPan();
      placeGrid();
      request();
      return;
    }
    if (gesture.kind === "tap" || gesture.kind === "pan") {
      const p = list[0];
      const dx = p.x - gesture.x0;
      const dy = p.y - gesture.y0;
      if (gesture.kind === "tap" && Math.hypot(dx, dy) > 10) gesture.kind = "pan";
      if (gesture.kind === "pan" && scale > fit * 1.001) {
        // The finger's speed, smoothed, so the board can coast on when it lets go.
        const t = now();
        const dt = Math.max(1, t - gesture.at);
        const nx = gesture.ox0 + dx;
        const ny = gesture.oy0 + dy;
        gesture.vx = gesture.vx * 0.6 + ((nx - ox) / dt) * 0.4;
        gesture.vy = gesture.vy * 0.6 + ((ny - oy) / dt) * 0.4;
        gesture.at = t;
        ox = nx;
        oy = ny;
        clampPan();
        placeGrid();
        request();
      }
    }
  });

  function endPointer(e, cancelled) {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    const wasTap = gesture && gesture.kind === "tap" && pointers.size === 1 && !cancelled;
    const pan = gesture && gesture.kind === "pan" && pointers.size === 1 ? gesture : null;
    pointers.delete(e.pointerId);
    if (wasTap) {
      const i = pointAt(p.x, p.y);
      if (i >= 0) onTap(i, "touch");
    }
    if (pan && !look.calm && now() - pan.at < 80 && Math.hypot(pan.vx, pan.vy) > 0.25) {
      inertia = { vx: pan.vx, vy: pan.vy, t: now() };
      request();
    }
    if (pointers.size === 1) {
      // After a pinch the remaining finger pans, and never taps.
      const q = Array.from(pointers.values())[0];
      gesture = { kind: "pan", x0: q.x, y0: q.y, ox0: ox, oy0: oy, vx: 0, vy: 0, at: now() };
    } else if (pointers.size === 0) {
      if (gesture && gesture.kind === "pinch" && onZoom) onZoom();
      gesture = null;
    }
  }
  wrap.addEventListener("pointerup", (e) => endPointer(e, false));
  wrap.addEventListener("pointercancel", (e) => endPointer(e, true));
  wrap.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const p = local(e);
      zoomTo(scale * Math.exp(-e.deltaY * 0.0015), p.x, p.y, false);
    },
    { passive: false },
  );

  // ---- what moves

  /** Finishes everything that is moving at once; true when something was. */
  function skip() {
    const was = Boolean(drops.size || leaving.length || ripples.length || tellFx || win);
    drops.clear();
    leaving = [];
    ripples = [];
    tellFx = null;
    win = null;
    hover.t0 = -1e9;
    hintAt = -1e9;
    if (was) request();
    return was;
  }

  /** The win's points in the order they light up: from the end nearer the stone that made it. */
  function lineOrder(line) {
    if (!line || !line.length) return [];
    const order = line.slice();
    if (st.last >= 0) {
      const d = (i) => Math.hypot((i % n) - (st.last % n), Math.floor(i / n) - Math.floor(st.last / n));
      if (d(order[0]) > d(order[order.length - 1])) order.reverse();
    }
    return order;
  }

  /** Works out the stones taken off and put on between two boards, and lets them rise and land in turn. */
  function animateChange(before, beforeNumbers, after, afterNumbers) {
    const t = now();
    const off = [];
    const on = [];
    for (let i = 0; i < after.length; i++) {
      if (before[i] && !after[i]) off.push(i);
      else if (!before[i] && after[i]) on.push(i);
    }
    const count = off.length + on.length;
    if (!count) return;
    const gap = count > 1 ? Math.min(70, 560 / count) : 0;
    const num = (arr, i) => (arr ? arr[i] : 0);
    off.sort((a, b) => num(beforeNumbers, b) - num(beforeNumbers, a));
    on.sort((a, b) => num(afterNumbers, a) - num(afterNumbers, b));
    off.forEach((i, k) => leaving.push({ i, color: before[i], t0: t + k * gap }));
    on.forEach((i, k) => {
      drops.set(i, t + (off.length + k) * gap);
      ripples.push({ i, t0: t + (off.length + k) * gap + DROP_FALL });
    });
  }

  // ---- drawing

  function request() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      draw();
    });
  }

  function stepView(t) {
    let again = false;
    if (glide) {
      const p = easeOut((t - glide.t0) / GLIDE_MS);
      const { from, to } = glide;
      scale = from.s + (to.s - from.s) * p;
      ox = from.ox + (to.ox - from.ox) * p;
      oy = from.oy + (to.oy - from.oy) * p;
      if (p >= 1) {
        glide = null;
        if (onZoom) onZoom();
      } else again = true;
      placeGrid();
    } else if (inertia) {
      const dt = Math.min(48, Math.max(0, t - inertia.t));
      inertia.t = t;
      const bx = ox;
      const by = oy;
      ox += inertia.vx * dt;
      oy += inertia.vy * dt;
      clampPan();
      if (ox !== bx + inertia.vx * dt) inertia.vx = 0;
      if (oy !== by + inertia.vy * dt) inertia.vy = 0;
      const f = Math.pow(0.92, dt / 16);
      inertia.vx *= f;
      inertia.vy *= f;
      if (Math.hypot(inertia.vx, inertia.vy) < 0.02) inertia = null;
      else again = true;
      placeGrid();
    }
    return again;
  }

  function draw() {
    const t = now();
    const L = lookOf(look.style, look.dark);
    const paper = look.style === "paper";
    let again = stepView(t);
    const s = scale;
    const r = s * 0.46;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const winning = win && win.kind === "win" ? win : null;
    if (winning) {
      const ms = t - winning.t0 - winning.T.shake;
      const [dx, dy] = shakeAt(ms, Math.min(6, s * 0.22));
      if (ms < 380) again = true;
      ctx.translate(dx, dy);
    }

    // The board: body, lines, star points and point names.
    const bx = ox - margin * s;
    const by = oy - margin * s;
    const ext = (n + 2 * margin) * s;
    drawBody(ctx, bx, by, ext, ext, paper ? Math.min(8, s * 0.25) : Math.min(18, s * 0.55), L, paper);
    drawLines(ctx, ox, oy, s, n, n, L, paper);
    if (!paper) {
      ctx.fillStyle = L.star;
      const stars = STARS[n] || [];
      for (const sx of stars)
        for (const sy of stars) {
          if (n === 11 && (sx === 5) !== (sy === 5)) continue;
          if (n === 15 && (sx === stars[1]) !== (sy === stars[1])) continue;
          ctx.beginPath();
          ctx.arc(ox + (sx + 0.5) * s, oy + (sy + 0.5) * s, Math.max(1.5, s * 0.095), 0, TAU);
          ctx.fill();
        }
    }
    if (look.coords && margin * s >= 10) {
      const fs = Math.max(9, Math.min(15, s * 0.4));
      ctx.font = `650 ${fs}px system-ui, sans-serif`;
      ctx.fillStyle = L.coord;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let k = 0; k < n; k++) {
        ctx.fillText(LETTERS[k], ox + (k + 0.5) * s, oy - (margin * s) / 2);
        ctx.fillText(String(n - k), ox - (margin * s) / 2, oy + (k + 0.5) * s);
      }
    }

    // Black's forbidden points.
    if (st.forbidden.length) {
      ctx.strokeStyle = L.danger;
      ctx.lineWidth = Math.max(1.5, s * 0.06);
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      for (const i of st.forbidden) {
        const [cx, cy] = centreOf(i);
        const d = s * 0.13;
        ctx.moveTo(cx - d, cy - d);
        ctx.lineTo(cx + d, cy + d);
        ctx.moveTo(cx + d, cy - d);
        ctx.lineTo(cx - d, cy + d);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Rings a landing stone sends across the board.
    ripples = ripples.filter((rp) => t - rp.t0 < RIPPLE_MS);
    for (const rp of ripples) {
      const p = (t - rp.t0) / RIPPLE_MS;
      if (p < 0) {
        again = true;
        continue;
      }
      const [cx, cy] = centreOf(rp.i);
      const e = easeOut(p);
      ctx.lineWidth = Math.max(1.2, s * 0.07 * (1 - p));
      ctx.strokeStyle = paper
        ? L.line
        : look.dark
          ? `rgba(${L.accentRgb.join(",")}, ${0.5 * (1 - p)})`
          : `rgba(255, 246, 222, ${0.75 * (1 - p)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (1.05 + e * 1.9), 0, TAU);
      ctx.stroke();
      if (!paper) {
        ctx.strokeStyle = `rgba(40, 24, 8, ${0.22 * (1 - p)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, r * (1.0 + e * 1.2), 0, TAU);
        ctx.stroke();
      }
      again = true;
    }

    // The last move on paper: a soft square behind the mark.
    if (paper && st.last >= 0 && !drops.has(st.last)) {
      ctx.fillStyle = L.lastFill;
      ctx.fillRect(ox + (st.last % n) * s + 1, oy + Math.floor(st.last / n) * s + 1, s - 2, s - 2);
    }

    // The ending: how far its line is drawn and how bright each of its stones is.
    const order = win ? win.order : lineOrder(st.line);
    let lineProgress = st.line ? 1 : 0;
    const lit = new Map();
    let dimLevel = st.ending === "lose" ? 1 : st.ending === "draw" ? 0.6 : 0;
    if (win) {
      const ms = t - win.t0;
      if (ms >= win.T.end) win = null;
      else {
        again = true;
        lineProgress = clamp01((ms - win.T.lineStart) / (win.T.lineEnd - win.T.lineStart));
        if (win.kind === "win") {
          order.forEach((i, k) => {
            const since = ms - win.T.lit(k);
            if (since >= 0) lit.set(i, since);
          });
        } else dimLevel *= easeInOut(ms / QUIET.end);
      }
    }
    const won = st.ending === "win" && st.line;
    if (won && !win) for (const i of order) lit.set(i, 1e6);

    if (paper && won) drawLine(order, lineProgress, L, true, true);

    // While a win plays, the board dims a little and its stones rise above the shade as they light up.
    let shade = 0;
    if (winning && !paper) {
      const ms = t - winning.t0;
      shade = clamp01((ms - 60) / 240) * (1 - clamp01((ms - winning.T.lineEnd - 500) / 700));
    }

    // Halos under the lit stones of a win: bright as each lights up, then a steady glow; and a ring of gold.
    const litStone = (i, since, glow) => {
      const [cx, cy] = centreOf(i);
      const flare = since < 600 ? 1 - since / 600 : 0;
      const size = s * (1.8 + flare * 1.1);
      ctx.globalAlpha = Math.min(1, 0.5 + flare * 0.6);
      if (glow) ctx.drawImage(glow, cx - size / 2, cy - size / 2, size, size);
      ctx.globalAlpha = 1;
      if (drawBurst(ctx, cx, cy, r, s, since, L)) again = true;
    };
    if (lit.size && !shade) for (const [i, since] of lit) litStone(i, since, glowSprite(L.winRgb));

    // The pieces at rest, top row first, so each shadow falls on what is below and to the right of it.
    for (let i = 0; i < st.stones.length; i++) {
      const c = st.stones[i];
      if (!c || drops.has(i) || (!paper && (shade ? lit.has(i) : lit.get(i) < HOP_MS))) continue;
      const [cx, cy] = centreOf(i);
      if (paper) drawMark(ctx, cx, cy, s, c, 1, 1, L);
      else drawStone(ctx, cx, cy, r, c, look.dark, variantOf(i, c), 0, 1, L);
    }

    // Stones on the move: taken back (rising and fading), then landing ones.
    leaving = leaving.filter((lv) => t - lv.t0 < LIFT_MS);
    for (const lv of leaving) {
      const [cx, cy] = centreOf(lv.i);
      const ms = t - lv.t0;
      again = true;
      if (ms < 0) {
        if (paper) drawMark(ctx, cx, cy, s, lv.color, 1, 1, L);
        else drawStone(ctx, cx, cy, r, lv.color, look.dark, variantOf(lv.i, lv.color), 0, 1, L);
        continue;
      }
      const { h, alpha } = liftOf(ms);
      if (paper) drawMark(ctx, cx, cy - h * s * 0.2, s * (1 + h * 0.2), lv.color, 1, alpha, L);
      else drawStone(ctx, cx, cy, r, lv.color, look.dark, variantOf(lv.i, lv.color), h, alpha, L);
    }
    for (const [i, t0] of drops) {
      const c = st.stones[i];
      const ms = t - t0;
      if (!c || ms >= (paper ? WRITE_MS : DROP_MS)) {
        drops.delete(i);
        if (c) {
          const [cx, cy] = centreOf(i);
          if (paper) drawMark(ctx, cx, cy, s, c, 1, 1, L);
          else drawStone(ctx, cx, cy, r, c, look.dark, variantOf(i, c), 0, 1, L);
        }
        continue;
      }
      again = true;
      if (ms < 0) continue;
      const [cx, cy] = centreOf(i);
      if (paper) drawMark(ctx, cx, cy, s, c, easeOut(ms / WRITE_MS), 1, L);
      else drawStone(ctx, cx, cy, r, c, look.dark, variantOf(i, c), dropHeight(ms), 1, L);
    }

    if (shade) {
      ctx.fillStyle = `rgba(20, 12, 2, ${(look.dark ? 0.34 : 0.3) * shade})`;
      ctx.fillRect(bx, by, ext, ext);
      const glow = glowSprite(L.winRgb);
      for (const [i, since] of lit) {
        litStone(i, since, glow);
        const [cx, cy] = centreOf(i);
        drawStone(ctx, cx, cy, r, st.stones[i], look.dark, variantOf(i, st.stones[i]), hopHeight(since), 1, L);
      }
    }

    // The stones of a win hop as they light up, one after another, with a moment of light on each.
    if (lit.size) {
      if (!paper && !shade) {
        for (const [i, since] of lit) {
          if (since >= HOP_MS) continue;
          const [cx, cy] = centreOf(i);
          const c = st.stones[i];
          drawStone(ctx, cx, cy, r, c, look.dark, variantOf(i, c), hopHeight(since), 1, L);
        }
      }
      const glow = glowSprite(L.winRgb);
      ctx.globalCompositeOperation = "lighter";
      for (const [i, since] of lit) {
        if (since > 420 || !glow) continue;
        const [cx, cy] = centreOf(i);
        const k = 1 - since / 420;
        const size = s * (0.6 + (1 - k) * 0.8);
        ctx.globalAlpha = k * 0.85;
        ctx.drawImage(glow, cx - r * 0.35 - size / 2, cy - r * 0.4 - size / 2, size, size);
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }

    // Move numbers.
    if (look.numbers && st.numbers) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < st.stones.length; i++) {
        const k = st.numbers[i];
        if (!k || !st.stones[i] || drops.has(i)) continue;
        const digits = String(k).length;
        const fs = s * (digits >= 3 ? 0.3 : digits === 2 ? 0.38 : 0.44);
        if (fs < 6) continue;
        const [cx, cy] = centreOf(i);
        ctx.font = `700 ${fs}px system-ui, sans-serif`;
        if (paper) {
          ctx.fillStyle = L.coord;
          ctx.font = `600 ${Math.max(6, s * 0.24)}px system-ui, sans-serif`;
          ctx.fillText(String(k), cx + s * 0.3, cy + s * 0.32);
        } else {
          ctx.fillStyle = st.stones[i] === 1 ? "#f4f6f8" : "#1b1f24";
          ctx.fillText(String(k), cx, cy + fs * 0.04);
        }
      }
    }

    // The last move on a board: a small ring at the stone's centre, once it has landed.
    if (!paper && st.last >= 0 && st.stones[st.last] && !drops.has(st.last) && !(look.numbers && st.numbers)) {
      const [cx, cy] = centreOf(st.last);
      ctx.strokeStyle = st.stones[st.last] === 1 ? L.lastOnBlack : L.lastOnWhite;
      ctx.lineWidth = Math.max(1.5, s * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.16, 0, TAU);
      ctx.stroke();
    }

    // A loss or a draw: the board dims a little.
    if (dimLevel > 0) {
      ctx.fillStyle = L.dim;
      ctx.globalAlpha = dimLevel;
      ctx.fillRect(bx, by, ext, ext);
      ctx.globalAlpha = 1;
    }
    if (st.line && !paper && st.ending !== "lose") drawLine(order, lineProgress, L, false, true);
    if (st.line && st.ending === "lose") drawLine(order, lineProgress, L, paper, false);

    // A hint: a light under the point and a ring that breathes for a while, then holds still.
    if (st.hint >= 0 && !st.stones[st.hint]) {
      const [cx, cy] = centreOf(st.hint);
      const ms = t - hintAt;
      const breathing = !look.calm && ms < HINT_PULSES;
      const pulse = breathing ? Math.sin(ms / 230) * 0.06 * (1 - ms / HINT_PULSES) : 0;
      if (breathing) again = true;
      const glow = glowSprite(L.accentRgb);
      if (glow) {
        const size = s * 1.8;
        ctx.globalAlpha = look.dark ? 0.5 : 0.35;
        ctx.drawImage(glow, cx - size / 2, cy - size / 2, size, size);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = L.accent;
      ctx.lineWidth = Math.max(2, s * 0.09);
      ctx.beginPath();
      ctx.arc(cx, cy, s * (0.42 + pulse), 0, TAU);
      ctx.stroke();
      ctx.fillStyle = L.accent;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2, s * 0.08), 0, TAU);
      ctx.fill();
    }

    // The computer's glance: a light that travels to its point, then glows there until the stone lands.
    if (tellFx) {
      const ms = t - tellFx.t0;
      if (ms > tellFx.ms + TELL_AFTER || (st.stones[tellFx.i] && !drops.has(tellFx.i))) tellFx = null;
      else {
        again = true;
        drawTell(ms, L);
      }
    }

    // The preview: a ghost stone hovering over its point, with guides along its row and column.
    if (st.preview >= 0 && !st.stones[st.preview]) {
      const [cx, cy] = centreOf(st.preview);
      ctx.save();
      ctx.strokeStyle = L.accent;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.setLineDash([s * 0.18, s * 0.14]);
      ctx.beginPath();
      ctx.moveTo(ox + (paper ? 0 : 0.5) * s, cy);
      ctx.lineTo(ox + (paper ? n : n - 0.5) * s, cy);
      ctx.moveTo(cx, oy + (paper ? 0 : 0.5) * s);
      ctx.lineTo(cx, oy + (paper ? n : n - 0.5) * s);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = L.accent;
      ctx.lineWidth = Math.max(2, s * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.5, 0, TAU);
      ctx.stroke();
      const p = look.calm ? 1 : clamp01((t - hover.t0) / HOVER_MS);
      if (p < 1) again = true;
      if (paper) drawMark(ctx, cx, cy, s, st.previewColor, 1, 0.45 * p + 0.1, L);
      else drawStone(ctx, cx, cy, r, st.previewColor, look.dark, 0, 0.55 * easeOutBack(p), 0.62, L);
    }

    // A refused point flashes briefly.
    if (st.flash >= 0) {
      const p = (t - flashAt) / 600;
      if (p < 1) {
        const [cx, cy] = centreOf(st.flash);
        ctx.strokeStyle = L.danger;
        ctx.globalAlpha = 1 - p;
        ctx.lineWidth = Math.max(2, s * 0.1);
        ctx.beginPath();
        ctx.arc(cx + (look.calm ? 0 : Math.sin(p * 40) * s * 0.06 * (1 - p)), cy, s * (0.4 + p * 0.2), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
        again = true;
      } else st.flash = -1;
    }

    // The keyboard's point.
    if (cursor >= 0) {
      const x = ox + (cursor % n) * s;
      const y = oy + Math.floor(cursor / n) * s;
      ctx.save();
      ctx.strokeStyle = L.accent;
      ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.setLineDash([s * 0.2, s * 0.12]);
      ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
      ctx.restore();
    }

    // Sparks rising from the winning line.
    if (winning) {
      const ms = t - winning.t0 - winning.T.sparks;
      if (ms >= 0 && !winning.sparks) {
        const pts = winning.order.map((i) => [(i % n) + 0.5, Math.floor(i / n) + 0.5]);
        winning.sparks = makeSparks(pts, 1, SPARKS_PER_STONE, Math.random);
      }
      if (winning.sparks) drawSparks(winning.sparks, ms, L);
    }

    moving = again;
    if (again) request();
  }

  function drawLine(order, progress, L, paper, good) {
    if (!order.length || progress <= 0) return;
    const s = scale;
    const [x0, y0] = centreOf(order[0]);
    const [x1, y1] = centreOf(order[order.length - 1]);
    const hx = x0 + (x1 - x0) * progress;
    const hy = y0 + (y1 - y0) * progress;
    ctx.save();
    ctx.lineCap = "round";
    if (paper) {
      ctx.strokeStyle = good ? L.win : L.lose;
      ctx.lineWidth = s * 0.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(hx, hy);
      ctx.stroke();
    } else if (good) {
      drawWinStroke(ctx, x0, y0, hx, hy, s, L, look.dark);
      if (progress < 1) {
        // The head of the line, white-hot as it is drawn.
        const glint = glintSprite(L.sparkRgb);
        const size = s * 1.6;
        if (glint) ctx.drawImage(glint, hx - size / 2, hy - size / 2, size, size);
      }
    } else {
      ctx.strokeStyle = L.lose;
      ctx.lineWidth = Math.max(3, s * 0.12);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(hx, hy);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTell(ms, L) {
    const s = scale;
    const [tx, ty] = centreOf(tellFx.i);
    const fromX = tellFx.color === 1 ? ox - s : ox + (n + 1) * s;
    const fromY = oy - s * 1.2;
    const glow = glowSprite(L.tellRgb);
    if (!glow) return;
    ctx.save();
    // On slate and night paper the glance is light added to the board. Added to light wood or paper it would all but
    // vanish, so there it is painted on in a deeper teal, and a dark ring closes on the point it is headed for.
    ctx.globalCompositeOperation = L.tellBlend;
    const p = clamp01(ms / tellFx.ms);
    if (p < 1) {
      // A short trail behind the light as it travels, curving in from the computer's side.
      for (let k = 4; k >= 0; k--) {
        const q = easeInOut(Math.max(0, p - k * 0.06));
        const mx = (fromX + tx) / 2;
        const my = Math.min(fromY, ty) - s * 1.5;
        const x = (1 - q) * (1 - q) * fromX + 2 * (1 - q) * q * mx + q * q * tx;
        const y = (1 - q) * (1 - q) * fromY + 2 * (1 - q) * q * my + q * q * ty;
        const size = s * (1.5 - k * 0.2);
        ctx.globalAlpha = (0.85 - k * 0.16) * Math.min(1, p * 4);
        ctx.drawImage(glow, x - size / 2, y - size / 2, size, size);
      }
    } else {
      const k = 1 - (ms - tellFx.ms) / TELL_AFTER;
      const size = s * (1.3 + (1 - k) * 0.8);
      ctx.globalAlpha = Math.max(0, k);
      ctx.drawImage(glow, tx - size / 2, ty - size / 2, size, size);
    }
    if (L.tellRing) {
      const fade = p < 1 ? Math.min(1, p * 3) : Math.max(0, 1 - (ms - tellFx.ms) / TELL_AFTER);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.9 * fade;
      ctx.strokeStyle = L.tellRing;
      ctx.lineWidth = Math.max(2, s * 0.09);
      ctx.beginPath();
      ctx.arc(tx, ty, s * (0.44 + 0.6 * (1 - easeInOut(p))), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSparks(list, ms, L) {
    const s = scale;
    const dot = glowSprite(L.sparkRgb);
    const star = glintSprite(L.sparkRgb);
    if (!dot || !star) return;
    ctx.save();
    ctx.globalCompositeOperation = look.dark ? "lighter" : "source-over";
    for (const sp of list) {
      const p = sparkAt(sp, ms - sp.delay);
      if (!p) continue;
      const size = p.size * s * (sp.white ? 2.8 : 1.5);
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(sp.white ? star : dot, ox + p.x * s - size / 2, oy + p.y * s - size / 2, size, size);
    }
    ctx.restore();
  }

  return {
    setSize(size) {
      if (size === n && buttons.length) return;
      n = size;
      skip();
      glide = null;
      inertia = null;
      scale = 0;
      fit = 1;
      buildGrid();
      measure();
      scale = fit;
      centre();
      placeGrid();
      request();
    },
    /** The board to show; `change` "animate" lets stones taken off rise and stones put on land, in turn. */
    setState(next, change) {
      const before = st;
      st = Object.assign({}, st, next);
      if (change === "animate" && !look.calm && before.stones.length === st.stones.length) {
        animateChange(before.stones, before.numbers, st.stones, st.numbers);
      }
      if (st.preview >= 0 && st.preview !== before.preview) hover = { i: st.preview, t0: now() };
      if (st.hint >= 0 && st.hint !== before.hint) hintAt = now();
      if (!st.ending) win = null;
      refreshLabels();
      request();
    },
    setLook(next) {
      look = Object.assign({}, look, next);
      if (look.calm) skip();
      measure();
      request();
    },
    /** A stone put on point i: it drops, bounces and sends a ring across the board. */
    placed(i) {
      if (!look.calm) {
        const t = now();
        drops.set(i, t);
        ripples.push({ i, t0: t + (look.style === "paper" ? WRITE_MS * 0.6 : DROP_FALL) });
      }
      reveal(i);
      request();
    },
    /** The computer has chosen point i: a light travels there from its side over `ms`. */
    tell(i, ms, color) {
      if (look.calm || i < 0) return;
      tellFx = { i, t0: now(), ms: Math.max(140, Math.min(300, ms)), color };
      reveal(i);
      request();
    },
    /** The game shown has just ended: its ending plays ("win", "lose" or "draw"). */
    celebrate(kind) {
      if (look.calm) return;
      const order = lineOrder(st.line);
      if (kind !== "draw" && !order.length) return;
      win = { kind, t0: now(), order, T: kind === "win" ? winTimeline(order.length) : QUIET, sparks: null };
      request();
    },
    flash(i) {
      st.flash = i;
      flashAt = now();
      request();
    },
    show: (i) => reveal(i),
    skip,
    /** True while something on the board is still moving. */
    animating: () => moving || pending,
    layout() {
      measure();
      request();
    },
    zoomIn: () => zoomBy(1.45),
    zoomOut: () => zoomBy(1 / 1.45),
    zoomFit,
    zoomed: () => targetScale() > fit * 1.001,
    canZoomIn: () => targetScale() < maxScale() * 0.999,
    focusPoint(i) {
      if (!buttons[i]) return;
      buttons.forEach((b, k) => (b.tabIndex = k === i ? 0 : -1));
      buttons[i].focus();
    },
  };
}
