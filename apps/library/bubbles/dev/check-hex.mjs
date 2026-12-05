// Checks the field's geometry without a browser (Node 22): the hexagonal grid's neighbours and distances, finding the
// cell at a point, the steps around a cell, a shot's path with its wall bounces and where it settles. The last part
// fires thousands of random shots at random fields and checks every landing.
// Run: node dev/check-hex.mjs

import * as H from "../package/js/game/hex.mjs";
import { makeRng } from "../package/js/core/rng.mjs";

const problems = [];
const fail = (msg) => problems.push(msg);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const board = (rows, shift = 0, top = 0) => ({ rows, shift, top });
const emptyRow = () => new Array(H.COLS).fill(null);
const fullRow = (shift, r, kind = 0) => {
  const row = emptyRow();
  for (let c = 0; c < H.colsIn(shift, r); c++) row[c] = kind;
  return row;
};
let checks = 0;

// ---- neighbours: symmetric, six inside the field, each one bubble across away
for (const shift of [0, 1]) {
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < H.colsIn(shift, r); c++) {
      const ns = H.neighbours(shift, r, c);
      checks++;
      const inside = r > 0 && c > 0 && c < H.colsIn(shift, r) - 1;
      if (inside && ns.length !== 6) fail(`shift ${shift}: cell ${r},${c} has ${ns.length} neighbours`);
      if (ns.length > 6) fail(`cell ${r},${c} has ${ns.length} neighbours`);
      for (const [nr, nc] of ns) {
        if (!H.neighbours(shift, nr, nc).some(([a, b]) => a === r && b === c))
          fail(`shift ${shift}: ${nr},${nc} is next to ${r},${c} but not the other way round`);
        const d = Math.hypot(H.cellX(shift, r, c) - H.cellX(shift, nr, nc), H.cellY(0, r) - H.cellY(0, nr));
        if (!near(d, H.D, 1e-9)) fail(`shift ${shift}: ${r},${c} and ${nr},${nc} are ${d} apart`);
      }
    }
  }
}

// ---- the field's width: a wide row fills it, a narrow row sits half a bubble in
if (!near(H.cellX(0, 0, 0), H.R) || !near(H.cellX(0, 0, H.COLS - 1), H.W - H.R))
  fail("a wide row does not fill the field");
if (!near(H.cellX(0, 1, 0), H.D) || !near(H.cellX(0, 1, H.COLS - 2), H.W - H.D)) fail("a narrow row is not centred");
if (!near(H.SHOOT_X, H.cellX(0, 0, 5))) fail("the launcher is not under the middle column");

// ---- the cell at a point
for (const shift of [0, 1]) {
  for (const top of [0, 2 * H.ROW_H]) {
    for (let r = 0; r < 16; r++) {
      for (let c = 0; c < H.colsIn(shift, r); c++) {
        const x = H.cellX(shift, r, c);
        const y = H.cellY(top, r);
        for (const [dx, dy] of [
          [0, 0],
          [H.R * 0.45, 0],
          [-H.R * 0.45, H.R * 0.3],
          [0, -H.R * 0.45],
        ]) {
          checks++;
          const got = H.nearestCell(shift, top, x + dx, y + dy);
          if (!got || got[0] !== r || got[1] !== c)
            fail(`nearestCell(${x + dx}, ${y + dy}) gave ${got}, not ${r},${c}`);
        }
      }
    }
  }
}

// ---- the steps around a cell
const ring = H.within(0, 6, 5, 2);
if (ring.length !== 19) fail(`two steps around an inner cell hold ${ring.length} cells, not 19`);
if (ring.filter(([, , d]) => d === 1).length !== 6) fail("one step around an inner cell is not six cells");
if (H.within(0, 0, 0, 1).length !== 3) fail("a top corner cell has more than two neighbours");

// ---- straight up into an empty field: to the ceiling, settling in the middle of the top row
{
  const p = H.trace(board([]), Math.PI / 2);
  checks++;
  if (p.points.length !== 2) fail(`a shot straight up has ${p.points.length} points`);
  if (!near(p.x, H.SHOOT_X, 1e-6) || !near(p.y, H.R, 1e-6)) fail(`a shot straight up stops at ${p.x},${p.y}`);
  if (p.hit !== null || p.cell[0] !== 0 || p.cell[1] !== 5) fail(`a shot straight up settles in ${p.cell}`);
  const lowered = H.trace(board([], 0, 3 * H.ROW_H), Math.PI / 2);
  if (!near(lowered.y, 3 * H.ROW_H + H.R, 1e-6)) fail("the shot does not stop at a lowered ceiling");
}

// ---- a bounce: the angle mirrors at the wall, and the path keeps its slope
for (const deg of [30, 45, 60, 120, 150]) {
  const a = (deg * Math.PI) / 180;
  const p = H.trace(board([]), a);
  checks++;
  const bounces = p.points.filter((q) => q.bounce);
  if (!bounces.length) {
    fail(`a shot at ${deg}° never reaches a wall`);
    continue;
  }
  const first = bounces[0];
  const wall = deg < 90 ? H.W - H.R : H.R;
  if (!near(first.x, wall, 1e-9)) fail(`a shot at ${deg}° bounces at x ${first.x}, not ${wall}`);
  const slope = Math.abs(Math.tan(a));
  const startToWall = (H.SHOOT_Y - first.y) / Math.abs(first.x - H.SHOOT_X);
  if (!near(startToWall, slope, 1e-6)) fail(`a shot at ${deg}° climbs ${startToWall}, not ${slope}`);
  const after = p.points[p.points.indexOf(first) + 1];
  const afterSlope = (first.y - after.y) / Math.abs(after.x - first.x);
  if (!near(afterSlope, slope, 1e-3)) fail(`after the bounce a shot at ${deg}° climbs ${afterSlope}, not ${slope}`);
  if (Math.sign(after.x - first.x) === Math.sign(first.x - H.SHOOT_X))
    fail(`a shot at ${deg}° does not turn at the wall`);
}

// ---- the path's length and a point along it
{
  const p = H.trace(board([]), (50 * Math.PI) / 180);
  const len = H.pathLength(p.points);
  const end = H.pointAt(p.points, len + 50);
  if (!near(end.x, p.x) || !near(end.y, p.y)) fail("pointAt past the end is not the end");
  const mid = H.pointAt(p.points, len / 2);
  if (mid.x < H.R - 1e-9 || mid.x > H.W - H.R + 1e-9) fail("a point of the path lies outside the walls");
}

// ---- hitting the top row: settles next to the bubble it hit
{
  const rows = [fullRow(0, 0, 1)];
  const p = H.trace(board(rows), Math.PI / 2);
  checks++;
  if (!p.hit || p.hit[0] !== 0) fail(`a shot up into a full top row hit ${p.hit}`);
  else {
    const ns = H.neighbours(0, p.hit[0], p.hit[1]);
    if (!ns.some(([r, c]) => r === p.cell[0] && c === p.cell[1])) fail(`it settled at ${p.cell}, not next to ${p.hit}`);
    if (p.cell[0] !== 1) fail(`it settled in row ${p.cell[0]}, not row 1`);
  }
}

// ---- a gap: a shot passes between two bubbles three cells apart and reaches the ceiling
{
  const rows = [emptyRow()];
  rows[0][3] = 0;
  rows[0][7] = 0;
  const p = H.trace(board(rows), Math.PI / 2);
  checks++;
  if (p.hit !== null || p.cell[0] !== 0 || p.cell[1] !== 5)
    fail(`a shot through a gap settled at ${p.cell} (hit ${p.hit})`);
}

// ---- random fields and shots: every landing is a free cell, next to what was hit or in the top row, and the shot
// never sinks into a bubble
const rng = makeRng(20261205);
let landings = 0;
for (let n = 0; n < 4000; n++) {
  const shift = rng() < 0.5 ? 0 : 1;
  const top = rng() < 0.3 ? Math.floor(rng() * 4) * H.ROW_H : 0;
  const depth = 1 + Math.floor(rng() * 10);
  const rows = [];
  for (let r = 0; r < depth; r++) {
    const row = emptyRow();
    for (let c = 0; c < H.colsIn(shift, r); c++) if (r === 0 || rng() < 0.75) row[c] = Math.floor(rng() * 6);
    rows.push(row);
  }
  const b = board(rows, shift, top);
  const a = H.MIN_ANGLE + rng() * (Math.PI - 2 * H.MIN_ANGLE);
  const p = H.trace(b, a);
  landings++;
  const [r, c] = p.cell;
  if (!H.valid(shift, r, c)) {
    fail(`random shot ${n}: settled in ${p.cell}, outside the grid`);
    continue;
  }
  if (rows[r] && rows[r][c] !== null && rows[r][c] !== undefined)
    fail(`random shot ${n}: settled in a full cell ${p.cell}`);
  if (p.hit) {
    if (!H.neighbours(shift, p.hit[0], p.hit[1]).some(([nr, nc]) => nr === r && nc === c))
      fail(`random shot ${n}: settled at ${p.cell}, not next to ${p.hit}`);
  } else if (r !== 0) fail(`random shot ${n}: hit the ceiling but settled in row ${r}`);
  for (const q of p.points) {
    if (q.x < H.R - 1e-6 || q.x > H.W - H.R + 1e-6) fail(`random shot ${n}: a point outside the walls`);
    if (q.y < top + H.R - 1e-6) fail(`random shot ${n}: a point above the ceiling`);
  }
  rows.forEach((row, rr) =>
    row.forEach((k, cc) => {
      if (k === null) return;
      const d = Math.hypot(H.cellX(shift, rr, cc) - p.x, H.cellY(top, rr) - p.y);
      if (d < H.HIT - H.STEP - 1e-6) fail(`random shot ${n}: stopped ${d.toFixed(2)} from bubble ${rr},${cc}`);
    }),
  );
  if (problems.length > 20) break;
}

// ---- the aim stays between the flattest shots
if (!near(H.clampAngle(-1), H.MIN_ANGLE) || !near(H.clampAngle(9), Math.PI - H.MIN_ANGLE)) fail("clampAngle");
if (!near(H.clampAngle(NaN), Math.PI / 2)) fail("clampAngle of NaN is not straight up");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`hex: ok (${checks} cells and paths, ${landings} random shots)`);
