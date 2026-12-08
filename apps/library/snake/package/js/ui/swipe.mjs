// Reads swipes on the playing field as directions (0 up, 1 right, 2 down, 3 left), one turn per swipe:
//  - a swipe counts once the finger has gone `turn` px along one axis, at least `ratio` times as far as across it;
//    a diagonal says nothing until its direction is clear;
//  - after that the swipe has turned: the finger going on (with drift, a thumb's arc, a wobble, a curl as it lifts)
//    never turns again. Only a clear bend turns again (an L-shaped swipe turns twice): some stretch of the path since
//    the last turn that goes `again` px across the last direction, at least `again ratio` times as far as along it.
// Distances are CSS pixels, which are density-independent on phones, so they are the same on every board.

export const SWIPE = { turn: 20, ratio: 1.5, again: 32, againRatio: 2, tap: 12 };

const VX = [0, 1, 0, -1];
const VY = [-1, 0, 1, 0];
const KEEP = 240; // points kept since the last turn (four seconds of pointer moves)

export function createSwipe(o = SWIPE) {
  let on = false;
  let x0 = 0;
  let y0 = 0;
  let dir = -1;
  let turned = false;
  let path = [];

  function turnTo(d, x, y) {
    dir = d;
    turned = true;
    path = [[x, y]];
    return d;
  }

  return {
    /** A finger lands at (x, y). */
    down(x, y) {
      on = true;
      x0 = x;
      y0 = y;
      dir = -1;
      turned = false;
      path = [];
    },
    /** The finger moves to (x, y): returns the direction it turns to now, or -1. */
    move(x, y) {
      if (!on) return -1;
      if (dir < 0) {
        const dx = x - x0;
        const dy = y - y0;
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        const main = Math.max(ax, ay);
        if (main < o.turn || main < o.ratio * Math.min(ax, ay)) return -1;
        return turnTo(ax > ay ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0, x, y);
      }
      path.push([x, y]);
      if (path.length > KEEP) path.shift();
      // Right of the last direction: the direction after it, clockwise.
      const rx = VX[(dir + 1) % 4];
      const ry = VY[(dir + 1) % 4];
      for (const [px, py] of path) {
        const bx = x - px;
        const by = y - py;
        const across = bx * rx + by * ry;
        const along = bx * VX[dir] + by * VY[dir];
        if (Math.abs(across) >= o.again && Math.abs(across) >= o.againRatio * Math.abs(along)) {
          return turnTo(across > 0 ? (dir + 1) % 4 : (dir + 3) % 4, x, y);
        }
      }
      return -1;
    },
    /** The finger lifts at (x, y): true when the touch was a tap (it turned nothing and hardly moved). */
    up(x, y) {
      const tap = on && !turned && Math.abs(x - x0) < o.tap && Math.abs(y - y0) < o.tap;
      on = false;
      return tap;
    },
    /** The touch ends without a lift (the browser took it over). */
    cancel() {
      on = false;
    },
  };
}
