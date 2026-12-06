// A draw loop that runs only while something moves: `draw(now)` returns true to be called again on the next frame,
// false when the picture stands still, and the loop then asks for no more frames until `wake()`. So a screen at
// rest costs the phone nothing.

export function createLoop(draw, raf = (fn) => window.requestAnimationFrame(fn)) {
  let asked = false;
  function frame(now) {
    asked = false;
    if (draw(now)) ask();
  }
  function ask() {
    if (asked) return;
    asked = true;
    raf(frame);
  }
  return {
    wake: ask,
    get running() {
      return asked;
    },
  };
}
