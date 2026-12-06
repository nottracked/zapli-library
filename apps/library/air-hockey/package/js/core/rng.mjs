// Repeatable randomness: the same seed always gives the same numbers, on every phone and in the checks of dev/.
// The generator's whole state is one number, so a match saved in the middle goes on exactly as it would have.

/** A 32-bit hash of a text (FNV-1a over its UTF-16 code units, then mixed). */
export function hashText(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * A generator of numbers in [0, 1) from a 32-bit seed (mulberry32). `state()` reads its state and `setState(s)`
 * puts one back.
 */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.state = () => a;
  next.setState = (s) => {
    a = s >>> 0;
  };
  return next;
}

/** A number from a bell curve around 0 with spread 1 (two draws of the generator). */
export function gauss(rng) {
  const u = Math.max(1e-9, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
