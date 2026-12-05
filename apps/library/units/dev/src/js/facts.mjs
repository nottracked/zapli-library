// How two units of a kind relate, in one line for people: "1 ft = 0.3048 m exactly", "°F = °C × 1.8 + 32",
// "l/100 km ≈ 235.215 ÷ mpg US". The screen shows it under the pair, the exact-value sheet under its value.

import { convert } from "./convert.mjs";
import { div, eq, fractionText, neg, q, sign, sub } from "./exact.mjs";
import { formatValue } from "./format.mjs";
import { ctx, t } from "./ui.mjs";

/** The symbol a unit is named by in a sentence: a two-part unit by its first part ("ft"), a pace by its own. */
export const symOf = (u) => (u.parts && !u.inv ? u.parts[0].sym : u.sym);

/** A factor to 12 significant digits; a temperature scale as a short fraction ("5/9") where its decimals never end. */
function show(v, fraction = false) {
  const f = formatValue(v, { sig: 12, sci: true, locale: ctx.numberLocale });
  const frac = fraction && !f.exact && v.p === 0 ? fractionText(v) : null;
  const short = Boolean(frac && frac.length <= 12);
  return { text: short ? frac : f.text, exact: f.exact || short };
}

export function factLine(a, b) {
  if (a.O || b.O) return offsetLine(a, b);
  const one = convert(q(1), a, b);
  if (!one) return "";
  const v = show(one);
  if (a.inv !== b.inv) {
    return t(v.exact ? "factInverse" : "factInverseAbout", { to: symOf(b), from: symOf(a), value: v.text });
  }
  return t(v.exact ? "factExact" : "factAbout", { from: symOf(a), to: symOf(b), value: v.text });
}

/**
 * Temperatures, written the way people learn them: "°F = °C × 1.8 + 32", "°C = (°F − 32) × 5/9", "°C = K − 273.15".
 * The offset goes inside the brackets when only there it has an end (32 rather than 17.777…).
 */
function offsetLine(a, b) {
  const scale = div(a.F, b.F);
  const shift = div(sub(a.O || q(0), b.O || q(0)), b.F);
  const signOf = (v) => (sign(v) < 0 ? "−" : "+");
  const size = (v) => show(sign(v) < 0 ? neg(v) : v);
  const values = { to: b.sym, from: a.sym, a: show(scale, true).text };
  if (sign(shift) === 0) return t("factScale", values);
  if (eq(scale, q(1))) return t("factShift", { to: b.sym, from: a.sym, sign: signOf(shift), b: size(shift).text });
  const after = size(shift);
  if (after.exact) return t("factOffset", { ...values, sign: signOf(shift), b: after.text });
  const inside = div(shift, scale);
  return t("factOffsetFirst", { ...values, sign: signOf(inside), b: size(inside).text });
}
