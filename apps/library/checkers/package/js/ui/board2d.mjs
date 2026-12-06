// The flat board on a canvas: the fallback where the phone has no WebGL and the calm board when less motion is
// asked for. It draws what the view hands it each frame (board.mjs): the static pieces, the moving piece lifted by
// its height (larger, with a shadow further off), captured pieces flying to the trays above and below the board,
// a crown dropping, sparks, the marks, and the board turned for the far player. Pieces are drawn once per size and
// look into small pictures and then only copied, so a frame costs little.
import { paintBoard, paintFelt, boardLook, pieceLook, GOLD } from "./looks.mjs";

const FRAME = 0.42;
const TRAY_ROOM = 1.9; // the trays above and below take this many squares of height together

export function createFlat(host) {
  const canvas = document.createElement("canvas");
  canvas.className = "board-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const g = canvas.getContext("2d");
  let W = 0;
  let H = 0;
  let dpr = 1;
  let n = 8;
  let look = { board: "walnut", pieces: "ebony", dark: false };
  let boardPic = null;
  let boardKey = "";
  let feltPic = null;
  const sprites = {};
  let geo = { S: 0, ox: 0, oy: 0, m: 0, cell: 0 };

  function layoutFor(size) {
    n = size;
    const r = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    const d = Math.min(2, window.devicePixelRatio || 1);
    const changed = w !== W || h !== H || d !== dpr;
    W = w;
    H = h;
    dpr = d;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const per = n + FRAME * 2;
    const S = Math.floor(Math.min(W, H / (1 + TRAY_ROOM / per)));
    const cell = S / per;
    geo = { S, ox: (W - S) / 2, oy: (H - S) / 2, m: FRAME * cell, cell };
    return changed;
  }

  function ensurePictures() {
    const key = `${look.board}|${n}`;
    if (key !== boardKey) {
      boardKey = key;
      boardPic = paintBoard(document.createElement("canvas"), 640, n, boardLook(look.board), FRAME);
      feltPic = paintFelt(document.createElement("canvas"), 160, 24, boardLook(look.board));
    }
    const px = Math.round(geo.cell * dpr);
    const skey = `${look.pieces}|${px}`;
    if (sprites.key !== skey) {
      sprites.key = skey;
      for (const side of [1, -1])
        for (const king of [false, true]) sprites[`${side}${king}`] = pieceSprite(px, side, king);
    }
  }

  function pieceSprite(px, side, king) {
    const c = document.createElement("canvas");
    const size = Math.ceil(px * 1.1);
    c.width = size;
    c.height = size;
    const p = c.getContext("2d");
    const pl = pieceLook(look.pieces);
    const base = side > 0 ? pl.light : pl.dark;
    const hi = side > 0 ? pl.lightHi : pl.darkHi;
    const edge = side > 0 ? pl.lightEdge : pl.darkEdge;
    const r = px * 0.4;
    const cx = size / 2;
    const disc = (cy) => {
      // The rim, darker below, then the lit top with its groove.
      p.beginPath();
      p.arc(cx, cy + r * 0.08, r, 0, Math.PI * 2);
      p.fillStyle = edge;
      p.fill();
      const body = p.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.08, cx, cy, r * 1.05);
      body.addColorStop(0, hi);
      body.addColorStop(0.42, base);
      body.addColorStop(1, edge);
      p.beginPath();
      p.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
      p.fillStyle = body;
      p.fill();
      p.lineWidth = Math.max(1, r * 0.07);
      p.strokeStyle = "rgba(0,0,0,0.18)";
      p.beginPath();
      p.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
      p.stroke();
      p.strokeStyle = "rgba(255,255,255,0.22)";
      p.beginPath();
      p.arc(cx, cy + r * 0.03, r * 0.64, Math.PI * 1.1, Math.PI * 1.75);
      p.stroke();
    };
    disc(size / 2);
    if (king) {
      disc(size / 2 - r * 0.16);
      crownGlyph(p, cx, size / 2 - r * 0.16, r * 0.5);
    }
    return c;
  }

  function crownGlyph(p, cx, cy, s) {
    p.save();
    p.translate(cx, cy);
    p.beginPath();
    p.moveTo(-s * 0.62, s * 0.38);
    p.lineTo(-s * 0.72, -s * 0.3);
    p.lineTo(-s * 0.32, s * 0.02);
    p.lineTo(0, -s * 0.5);
    p.lineTo(s * 0.32, s * 0.02);
    p.lineTo(s * 0.72, -s * 0.3);
    p.lineTo(s * 0.62, s * 0.38);
    p.closePath();
    const gold = p.createLinearGradient(0, -s * 0.5, 0, s * 0.4);
    gold.addColorStop(0, "#fff0b8");
    gold.addColorStop(0.5, GOLD);
    gold.addColorStop(1, "#9a6a12");
    p.fillStyle = gold;
    p.fill();
    p.lineWidth = Math.max(1, s * 0.07);
    p.strokeStyle = "rgba(80,50,0,0.6)";
    p.stroke();
    p.restore();
  }

  // Board space (x column, z row, y height) to the canvas, before turning.
  const toPx = (x, z) => [geo.ox + geo.m + (x + 0.5) * geo.cell, geo.oy + geo.m + (z + 0.5) * geo.cell];

  function drawPiece(piece, x, z, y = 0, o = {}) {
    const key = `${piece > 0 ? 1 : -1}${piece === 2 || piece === -2}`;
    const spr = sprites[key];
    if (!spr) return;
    const [px, py] = toPx(x, z);
    const scale = (o.scale || 1) * (1 + y * 0.16);
    const lift = y * geo.cell * 0.26;
    const c = geo.cell;
    // The shadow: further off, softer and fainter the higher the piece.
    const sh = g.createRadialGradient(
      px + c * 0.05 + y * c * 0.12,
      py + c * 0.08 + y * c * 0.2,
      0,
      px + c * 0.05 + y * c * 0.12,
      py + c * 0.08 + y * c * 0.2,
      c * 0.46 * (o.scale || 1) * (1 + y * 0.2),
    );
    sh.addColorStop(0, `rgba(0,0,0,${(0.36 / (1 + y)) * (o.alpha ?? 1)})`);
    sh.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = sh;
    g.fillRect(px - c, py - c, c * 2.4, c * 2.4);
    g.save();
    g.globalAlpha = o.alpha ?? 1;
    g.translate(px, py - lift);
    if (o.rot) g.rotate(o.rot);
    g.scale(scale * (o.sxz || 1), scale * (o.sxz || 1) * (o.squash || 1));
    const w = spr.width / dpr;
    g.drawImage(spr, -w / 2, -w / 2, w, w);
    g.restore();
  }

  function ring(x, z, r, color, width, alpha = 1, dash = null) {
    const [px, py] = toPx(x, z);
    g.save();
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = width;
    if (dash) g.setLineDash(dash);
    g.beginPath();
    g.arc(px, py, r * geo.cell, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  function dot(x, z, r, color, alpha = 1) {
    const [px, py] = toPx(x, z);
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    g.arc(px, py, r * geo.cell, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function tint(sq, color) {
    const x = sq % n;
    const z = Math.floor(sq / n);
    const [px, py] = toPx(x, z);
    g.fillStyle = color;
    g.fillRect(px - geo.cell / 2, py - geo.cell / 2, geo.cell, geo.cell);
  }

  function render(f) {
    if (!geo.S) return;
    ensurePictures();
    const c = geo.cell;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.save();
    // The camera's lean on the last jump: the flat board leans in by growing a little around the landing.
    const cx = W / 2;
    const cy = H / 2;
    if (f.beat && f.beat.k) {
      const [bx, by] = toPx(f.beat.x, f.beat.z);
      const s = 1 + f.beat.k * 0.07;
      g.translate(bx, by);
      g.scale(s, s);
      g.translate(-bx, -by);
    }
    if (f.angle) {
      g.translate(cx, cy);
      g.rotate(f.angle);
      g.translate(-cx, -cy);
    }
    // The trays, then the board with its shadow.
    const trayW = geo.S * 0.96;
    for (const z of [-1.45, n - 1 + 1.45]) {
      const [, ty] = toPx(0, z);
      g.save();
      g.shadowColor = "rgba(0,0,0,0.28)";
      g.shadowBlur = c * 0.25;
      g.shadowOffsetY = c * 0.06;
      roundRect(g, cx - trayW / 2, ty - c * 0.42, trayW, c * 0.84, c * 0.3);
      g.fillStyle = "#000";
      g.fill();
      g.restore();
      g.save();
      roundRect(g, cx - trayW / 2, ty - c * 0.42, trayW, c * 0.84, c * 0.3);
      g.clip();
      g.drawImage(feltPic, cx - trayW / 2, ty - c * 0.42, trayW, c * 0.84);
      const inner = g.createLinearGradient(0, ty - c * 0.42, 0, ty + c * 0.42);
      inner.addColorStop(0, "rgba(0,0,0,0.45)");
      inner.addColorStop(0.35, "rgba(0,0,0,0)");
      g.fillStyle = inner;
      g.fillRect(cx - trayW / 2, ty - c * 0.42, trayW, c * 0.84);
      g.restore();
    }
    g.save();
    g.shadowColor = "rgba(0,0,0,0.35)";
    g.shadowBlur = c * 0.5;
    g.shadowOffsetY = c * 0.14;
    g.drawImage(boardPic, geo.ox, geo.oy, geo.S, geo.S);
    g.restore();
    const m = f.marks || {};
    const accent = m.accent || "#d1495b";
    if (m.last) for (const sq of m.last) tint(sq, "rgba(255, 214, 102, 0.28)");
    if (m.refused >= 0 && m.refusedAlpha) tint(m.refused, `rgba(220, 40, 40, ${0.45 * m.refusedAlpha})`);
    // Pieces lying in the trays.
    for (const t of f.trays || []) drawPiece(t.piece, t.x, t.z, 0, { scale: t.scale });
    // The pieces at rest.
    const b = f.b;
    for (let sq = 0; sq < n * n; sq++) {
      const p = b[sq];
      if (!p || (f.hide && f.hide.has(sq))) continue;
      const x = sq % n;
      const z = Math.floor(sq / n);
      const dim = m.dim && m.dim.includes(sq);
      drawPiece(p, x, z, f.setupY ? f.setupY(sq) : 0, { alpha: dim ? 0.45 : 1 });
    }
    // The marks on top of the pieces.
    if (m.must && m.must.length)
      for (const sq of m.must)
        ring(sq % n, Math.floor(sq / n), 0.47, "#f0a030", Math.max(2, c * 0.07), m.mustAlpha ?? 1);
    if (m.selected >= 0) {
      ring(m.selected % n, Math.floor(m.selected / n), 0.47, accent, Math.max(2.5, c * 0.08));
      ring(m.selected % n, Math.floor(m.selected / n), 0.55, accent, Math.max(1, c * 0.03), 0.4);
    }
    if (m.targets) {
      for (const t of m.targets) {
        if (t.capture) ring(t.sq % n, Math.floor(t.sq / n), 0.3, accent, Math.max(2, c * 0.07), 0.9);
        else {
          dot(t.sq % n, Math.floor(t.sq / n), 0.17, "rgba(255,255,255,0.85)");
          dot(t.sq % n, Math.floor(t.sq / n), 0.13, accent, 0.95);
        }
      }
    }
    if (m.path && m.path.length > 1) pathLine(m.path, accent, [c * 0.12, c * 0.1], 0.9);
    if (m.hint && m.hint.length > 1) {
      pathLine(m.hint, GOLD, null, m.hintAlpha ?? 1);
      ring(m.hint[0] % n, Math.floor(m.hint[0] / n), 0.47, GOLD, Math.max(2.5, c * 0.08), m.hintAlpha ?? 1);
    }
    // Moving things: the captured pieces in flight, the moving piece, its crown, the glow and the sparks.
    for (const fl of f.flights || [])
      drawPiece(fl.piece, fl.x, fl.z, fl.y, { alpha: fl.opacity, rot: fl.rz, scale: 1 + (fl.scale - 1) * fl.p });
    if (f.mover) {
      const mv = f.mover;
      drawPiece(mv.piece, mv.x, mv.z, mv.y, { sxz: mv.sxz, squash: mv.sy < 1 ? 0.96 + (mv.sy - 0.86) * 0.3 : 1 });
      if (mv.crown && mv.crown.visible) {
        const crowned = mv.piece > 0 ? 2 : -2;
        drawPiece(crowned, mv.x, mv.z - 0.0001, mv.crown.y + 0.15, {});
        if (mv.crown.glow) {
          ring(mv.x, mv.z, 0.5 + mv.crown.glow * 0.5, GOLD, c * 0.08 * mv.crown.glow, mv.crown.glow);
          dot(mv.x, mv.z, 0.6, "rgba(255, 220, 120, 0.35)", mv.crown.glow * 0.6);
        }
      }
    }
    if (f.sparks && f.sparks.length) {
      g.save();
      g.globalCompositeOperation = "lighter";
      for (const s of f.sparks) {
        const [px, py] = toPx(s.x, s.z);
        g.globalAlpha = Math.max(0, s.life);
        g.fillStyle = s.color;
        g.beginPath();
        g.arc(px, py - s.y * c * 0.26, Math.max(1, c * 0.05 * s.size), 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    g.restore();
  }

  function pathLine(path, color, dash, alpha) {
    g.save();
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = Math.max(3, geo.cell * 0.09);
    g.lineCap = "round";
    g.lineJoin = "round";
    if (dash) g.setLineDash(dash);
    g.beginPath();
    path.forEach((sq, i) => {
      const [px, py] = toPx(sq % n, Math.floor(sq / n));
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.stroke();
    const end = path[path.length - 1];
    const [ex, ey] = toPx(end % n, Math.floor(end / n));
    g.setLineDash([]);
    g.fillStyle = color;
    g.beginPath();
    g.arc(ex, ey, geo.cell * 0.12, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function unturn(x, y, angle, w, h) {
    if (!angle) return [x, y];
    const cx = w / 2;
    const cy = h / 2;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    const dx = x - cx;
    const dy = y - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  }

  return {
    kind: "2d",
    canvas,
    layout: layoutFor,
    setLook(l) {
      look = Object.assign({}, look, l);
      sprites.key = "";
    },
    render,
    /**
     * Reads points of the page on the board as it is drawn now: { c, r } in squares from the board's corner (square
     * k spans k to k + 1), the board turned back by `angle`. It keeps this layout, so a tap can be read on the board
     * the finger saw even after the board has changed.
     */
    locate(angle) {
      const r = canvas.getBoundingClientRect();
      const at = Object.assign({ W, H, left: r.left, top: r.top }, geo);
      return (clientX, clientY) => {
        if (!at.cell) return null;
        const [x, y] = unturn(clientX - at.left, clientY - at.top, angle, at.W, at.H);
        return { c: (x - at.ox - at.m) / at.cell, r: (y - at.oy - at.m) / at.cell };
      };
    },
    /** Where a square is drawn, in CSS pixels of the board's box. */
    squareRect(sq, angle) {
      let x = sq % n;
      let z = Math.floor(sq / n);
      if (angle && Math.abs(angle - Math.PI) < 0.01) {
        x = n - 1 - x;
        z = n - 1 - z;
      }
      const [px, py] = toPx(x, z);
      return { left: px - geo.cell / 2, top: py - geo.cell / 2, width: geo.cell, height: geo.cell };
    },
    dispose() {
      canvas.remove();
    },
  };
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
