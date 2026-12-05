// The field's geometry, in fixed arena units (the page scales the arena to the screen). Bubbles hang from the ceiling
// in a hexagonal grid: wide rows of COLS bubbles alternate with narrow rows of COLS - 1, shifted by half a bubble.
// Which rows are narrow is `shift` (0: the odd rows, 1: the even ones), because endless play pushes new rows in at the
// top and every row keeps its place on the screen while it moves down.
//
// A cell is [row, column]; its key is row * 16 + column (COLS stays below 16). A board is { rows, shift, top }: rows
// of kinds (null for an empty cell), and `top`, how far the ceiling has come down.

export const R = 16;
export const D = 2 * R;
export const COLS = 11;
export const ROW_H = R * Math.sqrt(3);
export const W = COLS * D;
export const H = 600;
/** A bubble whose lower edge passes this line ends the game. */
export const LINE_Y = 476;
export const SHOOT_X = W / 2;
export const SHOOT_Y = 532;
/** Where the next bubble waits, left of the launcher. */
export const NEXT_X = SHOOT_X - 82;
export const NEXT_Y = 556;
/** A shot stops when its centre comes this near a bubble's centre: a little less than touching, so it can slip past. */
export const HIT = 2 * R * 0.8;
/** The flattest shot, measured from the floor, in radians. */
export const MIN_ANGLE = (7 * Math.PI) / 180;
export const MAX_ROWS = 40;
/** A shot's path is followed in steps this long. */
export const STEP = 4;

export const key = (r, c) => r * 16 + c;
export const isNarrow = (shift, r) => ((r + shift) & 1) === 1;
export const colsIn = (shift, r) => (isNarrow(shift, r) ? COLS - 1 : COLS);
export const cellX = (shift, r, c) => R + c * D + (isNarrow(shift, r) ? R : 0);
export const cellY = (top, r) => top + R + r * ROW_H;
export const valid = (shift, r, c) => r >= 0 && r < MAX_ROWS && c >= 0 && c < colsIn(shift, r);

const filled = (board, r, c) => {
  const row = board.rows[r];
  return Boolean(row) && row[c] !== null && row[c] !== undefined;
};

/** The up to six cells around a cell. */
export function neighbours(shift, r, c) {
  // In a narrow row the two cells above (and below) are at columns c and c + 1; in a wide row at c - 1 and c.
  const left = isNarrow(shift, r) ? c : c - 1;
  const out = [];
  for (const [rr, cc] of [
    [r, c - 1],
    [r, c + 1],
    [r - 1, left],
    [r - 1, left + 1],
    [r + 1, left],
    [r + 1, left + 1],
  ]) {
    if (valid(shift, rr, cc)) out.push([rr, cc]);
  }
  return out;
}

/** Every cell at most `steps` steps from a cell, with its distance: [[r, c, d], …], the cell itself first. */
export function within(shift, r, c, steps) {
  const seen = new Set([key(r, c)]);
  const out = [[r, c, 0]];
  for (let i = 0; i < out.length; i++) {
    const [rr, cc, d] = out[i];
    if (d >= steps) continue;
    for (const [nr, nc] of neighbours(shift, rr, cc)) {
      const k = key(nr, nc);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([nr, nc, d + 1]);
    }
  }
  return out;
}

/** The cell whose centre is nearest to a point, or null above the ceiling. */
export function nearestCell(shift, top, x, y) {
  const rf = Math.floor((y - top - R) / ROW_H);
  let best = null;
  let bestD = Infinity;
  for (let r = rf - 1; r <= rf + 2; r++) {
    if (r < 0 || r >= MAX_ROWS) continue;
    const cf = Math.floor((x - R - (isNarrow(shift, r) ? R : 0)) / D);
    for (let c = cf - 1; c <= cf + 2; c++) {
      if (!valid(shift, r, c)) continue;
      const dx = cellX(shift, r, c) - x;
      const dy = cellY(top, r) - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = [r, c];
      }
    }
  }
  return best;
}

/** Keeps an aim between the flattest shot to the right and the flattest to the left. */
export function clampAngle(a) {
  if (!Number.isFinite(a)) return Math.PI / 2;
  return Math.min(Math.PI - MIN_ANGLE, Math.max(MIN_ANGLE, a));
}

/** The filled cell a shot centred at (x, y) touches (the nearest of them), or null. */
function touching(board, x, y) {
  const { shift, top } = board;
  const r0 = Math.round((y - top - R) / ROW_H);
  let best = null;
  let bestD = HIT * HIT;
  for (let r = r0 - 1; r <= r0 + 1; r++) {
    if (r < 0 || !board.rows[r]) continue;
    const c0 = Math.round((x - R - (isNarrow(shift, r) ? R : 0)) / D);
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      if (!valid(shift, r, c) || !filled(board, r, c)) continue;
      const dx = cellX(shift, r, c) - x;
      const dy = cellY(top, r) - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = [r, c];
      }
    }
  }
  return best;
}

/** The empty cell a shot that stopped at (x, y) settles in: next to the bubble it hit, or in the top row. */
export function snap(board, x, y, hit) {
  const { shift, top } = board;
  const cands = [];
  if (hit) {
    for (const [r, c] of neighbours(shift, hit[0], hit[1])) if (!filled(board, r, c)) cands.push([r, c]);
  } else {
    for (let c = 0; c < colsIn(shift, 0); c++) if (!filled(board, 0, c)) cands.push([0, c]);
  }
  const near = nearestCell(shift, top, x, y);
  if (near && !filled(board, near[0], near[1]) && (hit || near[0] === 0)) cands.push(near);
  let best = null;
  let bestD = Infinity;
  for (const [r, c] of cands) {
    const dx = cellX(shift, r, c) - x;
    const dy = cellY(top, r) - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = [r, c];
    }
  }
  if (best) return best;
  // Nothing free around the bubble it hit (it cannot happen with a shot that came from below, but a damaged save
  // might): the nearest free cell within two steps.
  for (const [r, c] of within(shift, hit ? hit[0] : 0, hit ? hit[1] : 0, 3)) if (!filled(board, r, c)) return [r, c];
  return near || [0, 0];
}

/**
 * The path of a shot fired at `angle` (radians from the floor, π/2 straight up): where it bounces off the side
 * walls, where it stops, what it hit (a cell, or null for the ceiling) and the cell it settles in. The aim line draws
 * exactly this path, so what the player sees is what the shot does.
 */
export function trace(board, angle) {
  const { rows, shift, top } = board;
  const a = clampAngle(angle);
  let dx = Math.cos(a);
  const dy = -Math.sin(a);
  let x = SHOOT_X;
  let y = SHOOT_Y;
  const points = [{ x, y }];
  // Below the lowest bubble nothing can be hit: the cells are looked at only above it.
  let low = -Infinity;
  for (let r = rows.length - 1; r >= 0; r--) {
    if (rows[r] && rows[r].some((k) => k !== null && k !== undefined)) {
      low = cellY(top, r);
      break;
    }
  }
  let hit = null;
  for (let i = 0; i < 5000; i++) {
    let nx = x + dx * STEP;
    const ny = y + dy * STEP;
    if (nx < R || nx > W - R) {
      const wall = nx < R ? R : W - R;
      const t = (wall - x) / (nx - x);
      points.push({ x: wall, y: y + (ny - y) * t, bounce: true });
      nx = 2 * wall - nx;
      dx = -dx;
    }
    if (ny <= top + R) {
      // The ceiling: stop where the path meets it.
      const t = (y - (top + R)) / (y - ny);
      x += (nx - x) * t;
      y = top + R;
      break;
    }
    x = nx;
    y = ny;
    if (y <= low + HIT) {
      hit = touching(board, x, y);
      if (hit) break;
    }
  }
  points.push({ x, y });
  const cell = snap(board, x, y, hit);
  return { points, x, y, hit, cell };
}

/** The length of a path's polyline. */
export function pathLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++)
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return len;
}

/** The point `d` units along a path (its end beyond it). */
export function pointAt(points, d) {
  let left = d;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len) {
      const t = len ? left / len : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= len;
  }
  const end = points[points.length - 1];
  return { x: end.x, y: end.y };
}
