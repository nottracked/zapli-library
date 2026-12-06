// The puzzle solver: a breadth-first search over every position of the snake and every set of plums eaten, with the
// game's own rules (no wrap-around, walls, the tail moves on unless the snake eats, a plum makes it one longer).
// The first position with every plum eaten is reached by a shortest solution, so its length is the true minimum.

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const LETTERS = "urdl";

/** Solves a puzzle { w, h, walls[], body[], dir, food[] }; returns { min, solution, states } or null. */
export function solve(p, { maxDepth = 40, maxStates = 1500000 } = {}) {
  const { w, h } = p;
  const wall = new Uint8Array(w * h);
  for (const c of p.walls) wall[c] = 1;
  const foodIndex = new Map(p.food.map((c, i) => [c, i]));
  const all = (1 << p.food.length) - 1;
  const key = (body, mask, moved) => `${body.join(",")}|${mask}|${moved}`;
  const startDir = p.dir;
  let frontier = [{ body: p.body.slice(), mask: 0, moved: startDir, path: "" }];
  const seen = new Set([key(p.body, 0, startDir)]);
  for (let depth = 0; depth < maxDepth && frontier.length; depth++) {
    const next = [];
    for (const st of frontier) {
      const head = st.body[0];
      const hx = head % w;
      const hy = (head / w) | 0;
      for (let d = 0; d < 4; d++) {
        if (d === (st.moved + 2) % 4) continue;
        const x = hx + DX[d];
        const y = hy + DY[d];
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const c = y * w + x;
        if (wall[c]) continue;
        const fi = foodIndex.get(c);
        const eats = fi !== undefined && !(st.mask & (1 << fi));
        const L = st.body.length;
        let hit = false;
        for (let i = 0; i < L; i++) {
          if (st.body[i] !== c) continue;
          if (i === L - 1 && !eats) continue;
          hit = true;
          break;
        }
        if (hit) continue;
        const body = [c].concat(eats ? st.body : st.body.slice(0, -1));
        const mask = eats ? st.mask | (1 << fi) : st.mask;
        const path = st.path + LETTERS[d];
        if (mask === all) return { min: depth + 1, solution: path, states: seen.size };
        const k = key(body, mask, d);
        if (seen.has(k)) continue;
        seen.add(k);
        if (seen.size > maxStates) return null;
        next.push({ body, mask, moved: d, path });
      }
    }
    frontier = next;
  }
  return null;
}

/** The greedy way: always the nearest uneaten plum by a shortest path ignoring the future. Moves, or -1 if stuck. */
export function greedy(p) {
  const { w, h } = p;
  const wall = new Uint8Array(w * h);
  for (const c of p.walls) wall[c] = 1;
  let body = p.body.slice();
  let moved = p.dir;
  const left = new Set(p.food);
  let moves = 0;
  while (left.size) {
    // BFS from the head through cells free now (the tail end frees as it moves).
    const L = body.length;
    const at = new Map(body.map((c, i) => [c, i]));
    const dist = new Map([[body[0], 0]]);
    const from = new Map();
    const q = [body[0]];
    let goal = -1;
    for (let i = 0; i < q.length && goal < 0; i++) {
      const c = q[i];
      const t = dist.get(c) + 1;
      for (let d = 0; d < 4; d++) {
        if (c === body[0] && d === (moved + 2) % 4) continue;
        const x = (c % w) + DX[d];
        const y = ((c / w) | 0) + DY[d];
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const n = y * w + x;
        if (wall[n] || dist.has(n)) continue;
        const bi = at.get(n);
        if (bi !== undefined && L - bi > t) continue;
        dist.set(n, t);
        from.set(n, c);
        if (left.has(n)) {
          goal = n;
          break;
        }
        q.push(n);
      }
    }
    if (goal < 0) return -1;
    const path = [goal];
    while (from.get(path[0]) !== body[0]) path.unshift(from.get(path[0]));
    for (const c of path) {
      const eats = left.has(c);
      const Lb = body.length;
      if (body.some((b, i) => b === c && !(i === Lb - 1 && !eats))) return -1;
      const prev = body[0];
      body = [c].concat(eats ? body : body.slice(0, -1));
      for (let d = 0; d < 4; d++) {
        const x = (prev % w) + DX[d];
        const y = ((prev / w) | 0) + DY[d];
        if (y * w + x === c && x >= 0 && x < w) moved = d;
      }
      if (eats) left.delete(c);
      moves++;
    }
  }
  return moves;
}

/** The text of a puzzle under one of the eight turns and mirrorings of its board (for the duplicate check). */
export function canonical(p) {
  const { w, h } = p;
  const forms = [];
  for (let t = 0; t < 8; t++) {
    const tw = t & 1 ? h : w;
    const map = (c) => {
      let x = c % w;
      let y = (c / w) | 0;
      if (t & 4) x = w - 1 - x;
      if (t & 2) y = h - 1 - y;
      if (t & 1) [x, y] = [y, x];
      return y * tw + x;
    };
    forms.push(
      JSON.stringify([
        tw,
        p.walls.map(map).sort((a, b) => a - b),
        p.body.map(map),
        p.food.map(map).sort((a, b) => a - b),
      ]),
    );
  }
  return forms.sort()[0];
}

export { LETTERS };
