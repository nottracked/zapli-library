// The table: its size, walls, goals and the four tables to choose from. Everything is in table units: the playing
// surface is 360 units wide and 640 long (300 units make a metre, so it is a 1.2 m × 2.13 m table), the far goal is
// cut into the top wall (y = 0) and the near goal into the bottom wall (y = 640). The page scales the table to the
// screen; nothing here knows about pixels.

export const W = 360;
export const H = 640;
export const MID = H / 2;
export const PUCK_R = 17;
export const MALLET_R = 30;
export const BIG_MALLET_R = 39;
export const CORNER_R = 56;
/** The puck's speed cap, units a second (about 31 km/h). */
export const VMAX = 2600;
export const UNITS_PER_M = 300;
/** Below this speed the table's air nudges a puck off the centre line, units a second. */
export const DRIFT = 26;
/** In practice the empty far half slopes the puck back to the player at up to this speed. */
export const PRACTICE_DRIFT = 70;

/**
 * The tables. `goal` is half a goal's width. On the comeback table a goal widens by `widen` for every point its
 * owner leads, up to `maxGoal`, so whoever trails shoots at a wider goal.
 */
export const TABLES = [
  { key: "classic", goal: 66, bumpers: [], pucks: 1 },
  {
    key: "bumpers",
    goal: 66,
    bumpers: [
      { x: 96, y: 190, r: 19 },
      { x: 264, y: 190, r: 19 },
      { x: 96, y: 450, r: 19 },
      { x: 264, y: 450, r: 19 },
    ],
    pucks: 1,
  },
  { key: "comeback", goal: 56, widen: 12, maxGoal: 92, bumpers: [], pucks: 1 },
  { key: "twin", goal: 66, bumpers: [], pucks: 2 },
];

export function tableByKey(key) {
  return TABLES.find((t) => t.key === key) || TABLES[0];
}

/** Half-widths of the two goals for a score: { near, far }. The near goal is the bottom one, the near player's. */
export function goalHalves(table, score) {
  if (!table.widen) return { near: table.goal, far: table.goal };
  const lead = (score.near || 0) - (score.far || 0);
  return {
    near: Math.min(table.maxGoal, table.goal + table.widen * Math.max(0, lead)),
    far: Math.min(table.maxGoal, table.goal + table.widen * Math.max(0, -lead)),
  };
}

const CORNER_STEPS = 10;

function seg(ax, ay, bx, by, nx, ny) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  return { ax, ay, bx, by, nx, ny, tx: dx / len, ty: dy / len, len };
}

/**
 * The walls as straight segments with their inward normals (the corners as short chords of their arcs), and the four
 * goal posts as points: { segs, posts, corners }.
 */
export function buildWalls(nearHalf, farHalf) {
  const segs = [];
  const C = CORNER_R;
  segs.push(seg(C, 0, W / 2 - farHalf, 0, 0, 1));
  segs.push(seg(W / 2 + farHalf, 0, W - C, 0, 0, 1));
  segs.push(seg(W, C, W, H - C, -1, 0));
  segs.push(seg(W - C, H, W / 2 + nearHalf, H, 0, -1));
  segs.push(seg(W / 2 - nearHalf, H, C, H, 0, -1));
  segs.push(seg(0, H - C, 0, C, 1, 0));
  const corners = [
    { cx: C, cy: C, from: Math.PI },
    { cx: W - C, cy: C, from: 1.5 * Math.PI },
    { cx: W - C, cy: H - C, from: 0 },
    { cx: C, cy: H - C, from: 0.5 * Math.PI },
  ];
  for (const k of corners) {
    for (let i = 0; i < CORNER_STEPS; i++) {
      const a0 = k.from + (i / CORNER_STEPS) * (Math.PI / 2);
      const a1 = k.from + ((i + 1) / CORNER_STEPS) * (Math.PI / 2);
      const ax = k.cx + C * Math.cos(a0);
      const ay = k.cy + C * Math.sin(a0);
      const bx = k.cx + C * Math.cos(a1);
      const by = k.cy + C * Math.sin(a1);
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const d = Math.hypot(k.cx - mx, k.cy - my);
      segs.push(seg(ax, ay, bx, by, (k.cx - mx) / d, (k.cy - my) / d));
    }
  }
  const posts = [
    { x: W / 2 - farHalf, y: 0 },
    { x: W / 2 + farHalf, y: 0 },
    { x: W / 2 - nearHalf, y: H },
    { x: W / 2 + nearHalf, y: H },
  ];
  return { segs, posts, corners };
}

/**
 * How far a circle of radius `r` at (x, y) reaches into a wall, post or bumper of `walls` and `bumpers` (0 when it
 * is clear; a centre past a goal line between the posts is in the goal, not in a wall). The checks use it.
 */
export function wallDepth(walls, bumpers, x, y, r) {
  let worst = 0;
  for (const s of walls.segs) {
    const dist = (x - s.ax) * s.nx + (y - s.ay) * s.ny;
    const proj = (x - s.ax) * s.tx + (y - s.ay) * s.ty;
    if (proj < 0 || proj > s.len || dist < -r) continue;
    worst = Math.max(worst, r - dist);
  }
  for (const p of walls.posts) worst = Math.max(worst, r - Math.hypot(x - p.x, y - p.y));
  for (const b of bumpers) worst = Math.max(worst, b.r + r - Math.hypot(x - b.x, y - b.y));
  // Beside a goal mouth the walls end: a centre outside the table there has gone through a wall.
  if (x < 0 || x > W) worst = Math.max(worst, r + Math.abs(x < 0 ? x : x - W));
  return worst;
}
