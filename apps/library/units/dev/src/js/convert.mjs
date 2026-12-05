// Converting exact values between the units of a category, through the category's base unit, and splitting a value
// of a two-part unit ("5 ft 11 in", "5:30 min/km") into its parts.

import { add, div, fromDecimal, isZero, mul, q, sign, sub, neg } from "./exact.mjs";

/** The value in the category's base unit; null when there is none (0 of an inverse unit is endless). */
export function toBase(unit, x) {
  if (x === null || x === undefined) return null;
  if (unit.inv) return isZero(x) ? null : div(unit.F, x);
  const scaled = mul(x, unit.F);
  return unit.O ? add(scaled, unit.O) : scaled;
}

/** The value in `unit` of a value in the base unit; null for an endless value. */
export function fromBase(unit, b) {
  if (b === null || b === undefined) return null;
  if (unit.inv) return isZero(b) ? null : div(unit.F, b);
  return div(unit.O ? sub(b, unit.O) : b, unit.F);
}

/** x in `from` as a value in `to` (both of one category); null for an endless value. */
export function convert(x, from, to) {
  return fromBase(to, toBase(from, x));
}

/** The size of a two-part unit's second part in whole units of the first: 12 inches, 16 ounces, 60 seconds. */
export function perWhole(unit) {
  const size = unit.parts[1].size;
  return size.n === 1n ? size.d : null;
}

/** A two-part unit's parts as one value: 5 ft 11 in → 5.91666… ft. */
export function joinParts(unit, whole, rest) {
  return add(whole || q(0), rest ? mul(rest, unit.parts[1].size) : q(0));
}

/**
 * A value of a two-part unit split for showing: {neg, whole (BigInt), rest (exact, rounded to the unit's `dec`
 * decimals), exact}. A rest that rounds up to a whole first part carries over (11.999 in → 1 ft 0 in).
 */
export function splitParts(unit, x) {
  if (x === null) return null;
  const negative = sign(x) < 0;
  const ax = negative ? neg(x) : x;
  let whole = ax.n / ax.d;
  const rest = div(sub(ax, q(whole)), unit.parts[1].size);
  const scale = 10n ** BigInt(unit.dec || 0);
  const scaled = rest.n * scale;
  let units = scaled / rest.d;
  const left = scaled % rest.d;
  if (left * 2n >= rest.d) units += 1n;
  const per = perWhole(unit) * scale;
  if (units >= per) {
    whole += 1n;
    units -= per;
  }
  return { neg: negative, whole, rest: q(units, scale), exact: left === 0n };
}

/** A plain decimal of a typed part ("12.", "0.5", ""): the exact number, or null when nothing is typed. */
export function readNumber(text) {
  let t = String(text || "");
  while (t.endsWith(".") || t.endsWith("e") || t.endsWith("-")) t = t.slice(0, -1);
  if (t === "" || t === "-") return null;
  return fromDecimal(t);
}

/** The pad's text as an exact value in `unit`: "12.5", "-40", "6.02e23", or "5|11" for a two-part unit. */
export function readInput(text, unit) {
  const raw = String(text || "");
  if (unit && unit.parts) {
    const [a, b] = raw.split("|");
    const whole = readNumber(a);
    const rest = b === undefined ? null : readNumber(b);
    if (whole === null && rest === null) return null;
    return joinParts(unit, whole, rest);
  }
  return readNumber(raw);
}
