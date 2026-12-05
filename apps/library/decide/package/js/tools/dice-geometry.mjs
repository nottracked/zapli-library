// The six dice as solids, without drawing: their corners and faces, which value each face carries (on the
// four-sided die, each corner), a rounded copy of each solid for the picture, and the turns that take each solid
// onto itself.
//
// A die shows a value when that value's direction points straight up: a face's outward normal, or, on the
// four-sided die, the direction of a corner (the three faces around the top corner show its number at their tips).
// Every die can be turned onto itself so that any value's direction takes the place of any other's. So a throw is
// simulated first, and the value drawn beforehand is then put on whatever face ended on top: the picture is turned
// by such a symmetry, which leaves the solid, and so the whole throw, exactly as it was.

import {
  add,
  cross,
  dot,
  len,
  norm,
  qAxisAngle,
  qFromMatrix,
  qFromTo,
  qMul,
  qRotate,
  scale,
  slerpDir,
  sub,
} from "./vec.mjs";

const PHI = (1 + Math.sqrt(5)) / 2;
const UP = [0, 1, 0];

/** Each solid's size: the distance from its centre to its farthest corner (a six-sided die's edge is then 0.97). */
const RADIUS = { 4: 1.02, 6: 0.84, 8: 0.9, 10: 0.88, 12: 0.88, 20: 0.88 };
/** How round the edges are, as a share of the distance from the centre to a face. */
const ROUND = { 4: 0.2, 6: 0.17, 8: 0.17, 10: 0.15, 12: 0.13, 20: 0.13 };

function rawVertices(sides) {
  if (sides === 4)
    return [
      [1, 1, 1],
      [1, -1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
    ];
  if (sides === 6) {
    const v = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
    return v;
  }
  if (sides === 8)
    return [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
  if (sides === 10) {
    // A pentagonal trapezohedron: two tips and two rings of five, the lower ring turned by a tenth of a turn. The
    // rings' height makes each kite flat: the lower corner lies in the plane of the tip and its two upper neighbours.
    const H = 1;
    const c = Math.cos(Math.PI / 5);
    const a = (H * (1 - c)) / (1 + c);
    const v = [
      [0, H, 0],
      [0, -H, 0],
    ];
    for (let k = 0; k < 5; k++) v.push([Math.cos((2 * Math.PI * k) / 5), a, Math.sin((2 * Math.PI * k) / 5)]);
    for (let k = 0; k < 5; k++) {
      const t = (2 * Math.PI * k) / 5 + Math.PI / 5;
      v.push([Math.cos(t), -a, Math.sin(t)]);
    }
    return v;
  }
  if (sides === 12) {
    const v = rawVertices(6);
    const i = 1 / PHI;
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        v.push([0, s * i, t * PHI]);
        v.push([s * i, t * PHI, 0]);
        v.push([s * PHI, 0, t * i]);
      }
    }
    return v;
  }
  const v = [];
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      v.push([0, s, t * PHI]);
      v.push([s, t * PHI, 0]);
      v.push([s * PHI, 0, t]);
    }
  }
  return v;
}

/** The faces of a convex solid from its corners: every plane through three corners with all others on one side. */
function hullFaces(V) {
  const faces = [];
  const seen = new Set();
  const n = V.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        let nrm = cross(sub(V[j], V[i]), sub(V[k], V[i]));
        const l = len(nrm);
        if (l < 1e-9) continue;
        nrm = scale(nrm, 1 / l);
        let d = dot(nrm, V[i]);
        let above = 0;
        let below = 0;
        for (const p of V) {
          const s = dot(nrm, p) - d;
          if (s > 1e-9) above++;
          else if (s < -1e-9) below++;
        }
        if (above && below) continue;
        if (above) {
          nrm = scale(nrm, -1);
          d = -d;
        }
        const on = [];
        V.forEach((p, idx) => {
          if (Math.abs(dot(nrm, p) - d) < 1e-9) on.push(idx);
        });
        const key = on.join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        const c = scale(
          on.reduce((s, idx) => add(s, V[idx]), [0, 0, 0]),
          1 / on.length,
        );
        const u = norm(sub(V[on[0]], c));
        const w = cross(nrm, u);
        const ang = (idx) => Math.atan2(dot(sub(V[idx], c), w), dot(sub(V[idx], c), u));
        on.sort((a, b) => ang(a) - ang(b));
        faces.push({ verts: on, normal: nrm, dist: d, centroid: c });
      }
    }
  }
  return faces;
}

const shapes = new Map();

/**
 * One die: { sides, mode ("face" or "corner"), vertices, faces [{ verts, normal, value }], readDirs (the direction
 * of value v at index v - 1), rIn (centre to a face), radius (centre to the farthest point of the rounded solid),
 * rho (the rounding), inner (the corners of the solid the rounding is built around), points (where the rounded die
 * can touch something), restHeight (the centre's height above the floor with value v up, at index v - 1), inertia }.
 */
export function dieShape(sides) {
  if (shapes.has(sides)) return shapes.get(sides);
  const raw = rawVertices(sides);
  const big = Math.max(...raw.map(len));
  const V = raw.map((v) => scale(v, RADIUS[sides] / big));
  const faces = hullFaces(V);
  const rIn = Math.min(...faces.map((f) => f.dist));
  let readDirs;
  let mode = "face";
  if (sides === 4) {
    mode = "corner";
    readDirs = V.map(norm);
  } else {
    // Opposite faces add up to sides + 1, as on the dice people know.
    const order = faces
      .map((f, i) => i)
      .sort((a, b) => {
        const na = faces[a].normal;
        const nb = faces[b].normal;
        if (Math.abs(na[1] - nb[1]) > 1e-6) return nb[1] - na[1];
        return Math.atan2(na[2], na[0]) - Math.atan2(nb[2], nb[0]);
      });
    let next = 1;
    for (const i of order) {
      if (faces[i].value) continue;
      const opp = faces.findIndex((f) => dot(f.normal, faces[i].normal) < -1 + 1e-9);
      faces[i].value = next;
      faces[opp].value = sides + 1 - next;
      next++;
    }
    readDirs = [];
    for (const f of faces) readDirs[f.value - 1] = f.normal;
  }
  const rho = rIn * ROUND[sides];
  const inner = V.map((v) => scale(v, (rIn - rho) / rIn));
  const points = [];
  for (const f of faces) for (const vi of f.verts) points.push(add(inner[vi], scale(f.normal, rho)));
  const radius = Math.max(...V.map((v, i) => len(inner[i]) + rho));
  const restHeight = readDirs.map((r) => Math.max(...points.map((p) => -dot(r, p))));
  const shape = {
    sides,
    mode,
    vertices: V,
    faces,
    readDirs,
    rIn,
    radius,
    rho,
    inner,
    points,
    restHeight,
    inertia: 0.4 * ((rIn + radius) / 2) ** 2 * 1.15,
    syms: new Map(),
  };
  shapes.set(sides, shape);
  return shape;
}

/** Which value is on top for the turn `q`, and how straight up its direction points (1 when lying flat). */
export function topOf(shape, q) {
  let best = -1;
  let up = -2;
  shape.readDirs.forEach((r, i) => {
    const y = qRotate(q, r)[1];
    if (y > up) {
      up = y;
      best = i;
    }
  });
  return { index: best, up };
}

/** The turn `q` set straight, so that its top value points exactly up, and the height of the centre at rest. */
export function settled(shape, q) {
  const { index } = topOf(shape, q);
  const fixed = qMul(qFromTo(norm(qRotate(q, shape.readDirs[index])), UP), q);
  return { q: fixed, index, y: shape.restHeight[index] };
}

/** A die at rest with value `v` on top, turned by `yaw` about the upright. */
export function restingTurn(shape, v, yaw) {
  return qMul(qAxisAngle(UP, yaw), qFromTo(shape.readDirs[v - 1], UP));
}

function frameMatrix(a, p, b, q) {
  const e2 = norm(sub(p, scale(a, dot(p, a))));
  const e3 = cross(a, e2);
  const f2 = norm(sub(q, scale(b, dot(q, b))));
  const f3 = cross(b, f2);
  const E = [a, e2, e3];
  const F = [b, f2, f3];
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) m[i][j] += F[k][i] * E[k][j];
  return m;
}

function apply(m, v) {
  return [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
}

/**
 * The turn of the solid onto itself that takes the direction of value `from` to where the direction of value `to`
 * is: a die whose throw ended with `to` on top, drawn turned by it, shows `from` on top instead.
 */
export function symmetry(shape, from, to) {
  const key = from * 64 + to;
  if (shape.syms.has(key)) return shape.syms.get(key);
  const a = shape.readDirs[from - 1];
  const b = shape.readDirs[to - 1];
  const ref = shape.readDirs.find((r) => Math.abs(dot(r, a)) < 0.98);
  const ca = dot(ref, a);
  for (const cand of shape.readDirs) {
    if (Math.abs(dot(cand, b) - ca) > 1e-7) continue;
    const m = frameMatrix(a, ref, b, cand);
    const onto = shape.vertices.every((v) => {
      const w = apply(m, v);
      return shape.vertices.some((u) => len(sub(u, w)) < 1e-6);
    });
    if (onto) {
      const q = qFromMatrix(m);
      shape.syms.set(key, q);
      return q;
    }
  }
  throw new Error(`no symmetry of d${shape.sides} from ${from} to ${to}`);
}

// ---- the rounded die for the picture

/** Where a face's number points: an edge's middle on the cube, the tip on the ten-sided die, a corner otherwise. */
function faceUp(shape, f, P) {
  if (shape.sides === 6) return scale(add(P[0], P[1]), 0.5);
  if (shape.sides === 10) {
    let tip = 0;
    f.verts.forEach((vi, i) => {
      if (Math.abs(shape.vertices[vi][1]) > Math.abs(shape.vertices[f.verts[tip]][1])) tip = i;
    });
    return P[tip];
  }
  return P[0];
}

/**
 * Triangles of the rounded die: flat faces, rounded edges and corners (each a part of a sphere around the corner
 * of the inner solid), with normals and texture places. The faces' pictures go into a square sheet of `grid` by
 * `grid` cells: face k in cell k, and every edge and corner in the plain cell after the faces. Each face comes back
 * with its outline in its cell (from -0.5 to 0.5, y up) and its value, or, on the four-sided die, its corners'.
 */
export function meshData(shape, segments = 3) {
  const { faces, inner, rho, vertices: V } = shape;
  const grid = Math.ceil(Math.sqrt(faces.length + 1));
  const plainCell = faces.length;
  const cellUV = (cell, x, y) => [((cell % grid) + 0.5 + x) / grid, 1 - (Math.floor(cell / grid) + 0.5 - y) / grid];
  const plain = cellUV(plainCell, 0, 0);
  const pos = [];
  const nor = [];
  const uvs = [];
  function tri(a, b, c, na, nb, nc, ua = plain, ub = plain, uc = plain) {
    if (dot(cross(sub(b, a), sub(c, a)), add(add(na, nb), nc)) < 0) {
      [b, c] = [c, b];
      [nb, nc] = [nc, nb];
      [ub, uc] = [uc, ub];
    }
    pos.push(...a, ...b, ...c);
    nor.push(...na, ...nb, ...nc);
    uvs.push(...ua, ...ub, ...uc);
  }
  const at = (vi, n) => add(inner[vi], scale(n, rho));
  const info = faces.map((f, fi) => {
    const P = f.verts.map((vi) => at(vi, f.normal));
    const c = scale(
      P.reduce((s, p) => add(s, p), [0, 0, 0]),
      1 / P.length,
    );
    const up = sub(faceUp(shape, f, P), c);
    const e2 = norm(sub(up, scale(f.normal, dot(up, f.normal))));
    const e1 = cross(e2, f.normal);
    const flat = P.map((p) => [dot(sub(p, c), e1), dot(sub(p, c), e2)]);
    const s = 0.47 / Math.max(...flat.map(([x, y]) => Math.hypot(x, y)));
    const poly = flat.map(([x, y]) => [x * s, y * s]);
    const uv = poly.map(([x, y]) => cellUV(fi, x, y));
    const cuv = cellUV(fi, 0, 0);
    for (let i = 0; i < P.length; i++) {
      const j = (i + 1) % P.length;
      tri(c, P[i], P[j], f.normal, f.normal, f.normal, cuv, uv[i], uv[j]);
    }
    return {
      cell: fi,
      poly,
      value: f.value || 0,
      corners: shape.mode === "corner" ? f.verts.map((vi, i) => ({ value: vi + 1, x: poly[i][0], y: poly[i][1] })) : [],
    };
  });
  // Rounded edges: between the two faces' normals, around the inner edge.
  const done = new Set();
  faces.forEach((A, ai) => {
    A.verts.forEach((v, i) => {
      const w = A.verts[(i + 1) % A.verts.length];
      const key = v < w ? `${v}-${w}` : `${w}-${v}`;
      if (done.has(key)) return;
      done.add(key);
      const B = faces.find((F, bi) => bi !== ai && F.verts.includes(v) && F.verts.includes(w));
      for (let s = 0; s < segments; s++) {
        const n0 = slerpDir(A.normal, B.normal, s / segments);
        const n1 = slerpDir(A.normal, B.normal, (s + 1) / segments);
        tri(at(v, n0), at(v, n1), at(w, n1), n0, n1, n1);
        tri(at(v, n0), at(w, n1), at(w, n0), n0, n1, n0);
      }
    });
  });
  // Rounded corners: a fan around the corner's own direction.
  V.forEach((v, vi) => {
    const d = norm(v);
    const around = faces.filter((f) => f.verts.includes(vi));
    const u = norm(sub(around[0].centroid, scale(d, dot(around[0].centroid, d))));
    const w = cross(d, u);
    const ang = (f) => Math.atan2(dot(f.centroid, w), dot(f.centroid, u));
    around.sort((a, b) => ang(a) - ang(b));
    const nc = norm(around.reduce((s, f) => add(s, f.normal), [0, 0, 0]));
    for (let j = 0; j < around.length; j++) {
      const A = around[j].normal;
      const B = around[(j + 1) % around.length].normal;
      for (let s = 0; s < segments; s++) {
        const n0 = slerpDir(A, B, s / segments);
        const n1 = slerpDir(A, B, (s + 1) / segments);
        tri(at(vi, nc), at(vi, n0), at(vi, n1), nc, n0, n1);
      }
    }
  });
  return {
    positions: Float32Array.from(pos),
    normals: Float32Array.from(nor),
    uvs: Float32Array.from(uvs),
    grid,
    plainCell,
    faces: info,
  };
}
