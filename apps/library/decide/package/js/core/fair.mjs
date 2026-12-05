// Fair chance for every draw of the app: whole numbers come from the phone's cryptographic generator
// (crypto.getRandomValues), and a number below n is taken by rejection, so no result is ever a little more likely than
// another (a plain `value % n` would favour the small results whenever n does not divide 2^32).
//
// The checks in dev/ build the same functions on a source of their own (createFair(source)), so they can prove the
// rejection step and count results over many draws.

const TWO32 = 4294967296;

/** The phone's generator: fills a Uint32Array. A page without Web Crypto falls back to Math.random. */
function cryptoSource(words) {
  const c = typeof globalThis !== "undefined" ? globalThis.crypto : null;
  if (c && typeof c.getRandomValues === "function") return c.getRandomValues(words);
  for (let k = 0; k < words.length; k++) words[k] = Math.floor(Math.random() * TWO32) >>> 0;
  return words;
}

export function createFair(source = cryptoSource) {
  const word = new Uint32Array(1);

  function u32() {
    source(word);
    return word[0] >>> 0;
  }

  /** A whole number in [0, n), every one equally likely; n is a whole number from 1 to 2^32. */
  function below(n) {
    if (!Number.isInteger(n) || n < 1 || n > TWO32) throw new RangeError(`below(${n})`);
    if (n === 1) return 0;
    const limit = TWO32 - (TWO32 % n); // the largest multiple of n that fits; values from it on are drawn again
    for (;;) {
      const v = u32();
      if (v < limit) return v % n;
    }
  }

  /** A whole number from min to max, both included. */
  function between(min, max) {
    return min + below(max - min + 1);
  }

  /** A number in [0, 1) on a grid of 2^32 steps. */
  function fraction() {
    return u32() / TWO32;
  }

  /**
   * The index of one entry, each with the chance of its weight: weights are whole numbers from 0 up; an entry of
   * weight 0 is never drawn. Returns -1 when every weight is 0.
   */
  function weighted(weights) {
    let total = 0;
    for (const w of weights) {
      if (!Number.isInteger(w) || w < 0) throw new RangeError(`weight ${w}`);
      total += w;
    }
    if (total === 0) return -1;
    let r = below(total);
    for (let k = 0; k < weights.length; k++) {
      if (r < weights[k]) return k;
      r -= weights[k];
    }
    return weights.length - 1; // not reached: r < total
  }

  /** A shuffled copy of a list (Fisher–Yates): every order equally likely. */
  function shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = below(i + 1);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /** k different entries of a list, in the order drawn (k is cut to the list's length). */
  function sample(list, k) {
    const out = list.slice();
    const n = Math.min(Math.max(0, k), out.length);
    for (let i = 0; i < n; i++) {
      const j = i + below(out.length - i);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out.slice(0, n);
  }

  return { u32, below, between, fraction, weighted, shuffle, sample };
}

/** The app's own generator. */
export const fair = createFair();
