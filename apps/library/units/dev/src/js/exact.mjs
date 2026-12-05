// Exact numbers: a fraction of two whole numbers (BigInt) times a power of π. Conversion factors keep every digit
// this way, a value converted there and back is the value typed, and only the screen rounds. π itself never needs
// rounding until a value is drawn: a radian is 180/π degrees, and 180° is exactly π radians.

const TEN = 10n;

/** π to 64 decimals, for drawing a value that holds π; dev/check-logic.mjs works it out again with Machin's formula. */
export const PI_TEXT = "3.1415926535897932384626433832795028841971693993751058209749445923";

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
}

/** The exact number n/d · π^p in lowest terms, with d > 0. */
export function q(n, d = 1n, p = 0) {
  let num = BigInt(n);
  let den = BigInt(d);
  if (den === 0n) throw new RangeError("division by zero");
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const g = gcd(num, den) || 1n;
  return Object.freeze({ n: num / g, d: den / g, p: num === 0n ? 0 : p });
}

export const ZERO = q(0);
export const ONE = q(1);
export const PI = q(1, 1, 1);

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** "12.5", "-0.03", "6.02e23" or "1e-7" as an exact number; null when the text is not a number. */
export function fromDecimal(text) {
  const m = DECIMAL.exec(String(text).trim());
  if (!m || (m[2] === "" && (m[3] || "") === "")) return null;
  const fraction = m[3] || "";
  const exp = Number(m[4] || 0) - fraction.length;
  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 400) return null;
  let n = BigInt((m[2] || "") + fraction || "0");
  if (m[1] === "-") n = -n;
  return exp >= 0 ? q(n * TEN ** BigInt(exp)) : q(n, TEN ** BigInt(-exp));
}

export const isZero = (a) => a.n === 0n;
export const sign = (a) => (a.n > 0n ? 1 : a.n < 0n ? -1 : 0);
export const neg = (a) => q(-a.n, a.d, a.p);
export const mul = (a, b) => q(a.n * b.n, a.d * b.d, a.p + b.p);
export const div = (a, b) => q(a.n * b.d, a.d * b.n, a.p - b.p);

export function add(a, b) {
  if (isZero(a)) return b;
  if (isZero(b)) return a;
  if (a.p !== b.p) throw new RangeError("cannot add numbers with different powers of π");
  return q(a.n * b.d + b.n * a.d, a.d * b.d, a.p);
}

export const sub = (a, b) => add(a, neg(b));

/** Exactly the same number. */
export const eq = (a, b) => a.n === b.n && a.d === b.d && a.p === b.p;

/** True when a holds no π and is a whole number. */
export const isInteger = (a) => a.p === 0 && a.d === 1n;

const PI_Q = fromDecimal(PI_TEXT);

/** The number without π: exact when it holds none, else with π to 64 decimals (far beyond what is drawn). */
export function plain(a) {
  if (a.p === 0) return a;
  let r = q(a.n, a.d);
  const k = Math.abs(a.p);
  for (let i = 0; i < k; i++) r = a.p > 0 ? mul(r, PI_Q) : div(r, PI_Q);
  return r;
}

function atLeastPow10(n, d, e) {
  return e >= 0 ? n >= d * TEN ** BigInt(e) : n * TEN ** BigInt(-e) >= d;
}

/**
 * The number rounded to `sig` significant digits, half away from zero: {neg, digits, exp, exact, zero}. `digits` has
 * exactly `sig` digits (trailing zeros kept), the first worth 10^exp. `exact` is true when nothing was rounded away.
 */
export function roundSig(a, sig) {
  const x = plain(a);
  if (x.n === 0n) return { neg: false, digits: "0", exp: 0, exact: true, zero: true };
  const negative = x.n < 0n;
  const n = negative ? -x.n : x.n;
  let e = n.toString().length - x.d.toString().length;
  if (!atLeastPow10(n, x.d, e)) e -= 1;
  const k = sig - 1 - e;
  const num = k >= 0 ? n * TEN ** BigInt(k) : n;
  const den = k >= 0 ? x.d : x.d * TEN ** BigInt(-k);
  let whole = num / den;
  const rest = num % den;
  if (rest * 2n >= den) whole += 1n;
  let exp = e;
  let digits = whole.toString();
  if (digits.length > sig) {
    digits = digits.slice(0, sig);
    exp += 1;
  }
  return { neg: negative, digits, exp, exact: rest === 0n && a.p === 0, zero: false };
}

/**
 * The exact decimal expansion of a number without π: {neg, int, frac, repeat, cut}. `repeat` is the block of digits
 * that repeats for ever after `frac` ("1/6" → frac "1", repeat "6"); `cut` is true when the expansion was stopped after
 * `limit` digits before it ended or repeated.
 */
export function expand(a, limit = 60) {
  const x = plain(a);
  const negative = x.n < 0n;
  const n = negative ? -x.n : x.n;
  const int = n / x.d;
  let r = n % x.d;
  const seen = new Map();
  let frac = "";
  while (r !== 0n && frac.length < limit) {
    if (seen.has(r)) {
      const at = seen.get(r);
      return { neg: negative, int: int.toString(), frac: frac.slice(0, at), repeat: frac.slice(at), cut: false };
    }
    seen.set(r, frac.length);
    r *= TEN;
    frac += (r / x.d).toString();
    r %= x.d;
  }
  return { neg: negative, int: int.toString(), frac, repeat: "", cut: r !== 0n };
}

/** The number as a fraction for people, with π where it has one: "1/3", "π/4", "180/π", "1/(2π)"; null for a whole number without π. */
export function fractionText(a) {
  const negative = a.n < 0n;
  const n = negative ? -a.n : a.n;
  const sgn = negative ? "−" : "";
  if (a.p === 0) return a.d === 1n ? null : `${sgn}${n}/${a.d}`;
  const pi = Math.abs(a.p) === 1 ? "π" : `π^${Math.abs(a.p)}`;
  if (a.p > 0) {
    const top = n === 1n ? pi : `${n}${pi}`;
    return sgn + (a.d === 1n ? top : `${top}/${a.d}`);
  }
  const bottom = a.d === 1n ? pi : `(${a.d}${pi})`;
  return `${sgn}${n}/${bottom}`;
}

/** Evaluates a factor written as products and quotients, left to right: "LB*G0/16", "180/PI", "1e-9". */
export function evaluate(text, names = {}) {
  const tokens = String(text).split(/([*/])/);
  let value = null;
  let op = "*";
  for (const raw of tokens) {
    const token = raw.trim();
    if (token === "*" || token === "/") {
      op = token;
      continue;
    }
    const term = token === "PI" ? PI : names[token] || fromDecimal(token);
    if (!term) throw new Error(`cannot read "${token}" in the factor "${text}"`);
    value = value === null ? term : op === "*" ? mul(value, term) : div(value, term);
  }
  if (!value) throw new Error(`the factor "${text}" is empty`);
  return value;
}
