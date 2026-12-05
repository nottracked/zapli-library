// The number pad's rules. What is typed is kept as plain text: an optional "-", digits with at most one ".", and an
// optional power of ten after "e" ("-12.5", "6.02e23", "1e-6"); a two-part unit keeps its parts apart with "|"
// ("5|11.5" is 5 ft 11.5 in). The screen shows it with the locale's own decimal mark. A key that would break a rule
// does nothing, so the text is always one the converter can read.
//
// The keypad shows the digits, the decimal mark, Delete and Clear always, and at most one more key where it applies
// (`extraKey`): the key for a two-part unit's second part, a minus where values can be negative (or for the power of
// ten being typed), or "× 10ⁿ" in kinds whose units span ten trillion times or more.

import { roundSig } from "./exact.mjs";

export const MAX_DIGITS = 15;
const MAX_EXP_DIGITS = 2;
const MAX_FIRST_PART = 9;
const MAX_SECOND_PART = 8;

const digitCount = (t) => (t.match(/\d/g) || []).length;

/**
 * The text after a key press. Keys: "0"–"9", ".", "neg" (±), "exp" (× 10ⁿ), "next" (the second part of a two-part
 * unit), "back" and "clear". `signed` allows a minus before the number (temperatures, angles), `parts` is true for a
 * two-part unit.
 */
export function press(text, key, { signed = false, parts = false } = {}) {
  const t = String(text || "");
  if (key === "clear") return "";
  if (key === "back") return t.slice(0, -1);
  if (parts) return pressParts(t, key);
  const at = t.indexOf("e");
  const mantissa = at < 0 ? t : t.slice(0, at);
  const exp = at < 0 ? null : t.slice(at + 1);
  if (key === "neg") {
    if (exp !== null) return mantissa + "e" + (exp.startsWith("-") ? exp.slice(1) : "-" + exp);
    if (!signed) return t;
    return t.startsWith("-") ? t.slice(1) : "-" + t;
  }
  if (key === "exp") {
    if (exp !== null || digitCount(mantissa) === 0) return t;
    return (mantissa.endsWith(".") ? mantissa.slice(0, -1) : mantissa) + "e";
  }
  if (key === ".") {
    if (exp !== null || mantissa.includes(".")) return t;
    return mantissa === "" || mantissa === "-" ? mantissa + "0." : mantissa + ".";
  }
  if (!/^\d$/.test(key)) return t;
  if (exp !== null) {
    const digits = exp.replace("-", "");
    if (digits === "0") return mantissa + "e" + exp.replace("0", key);
    if (digits.length >= MAX_EXP_DIGITS) return t;
    return t + key;
  }
  if (digitCount(mantissa) >= MAX_DIGITS) return t;
  const body = mantissa.startsWith("-") ? mantissa.slice(1) : mantissa;
  if (body === "0") return key === "0" ? t : mantissa.slice(0, -1) + key;
  return t + key;
}

function pressParts(t, key) {
  const bar = t.indexOf("|");
  const first = bar < 0 ? t : t.slice(0, bar);
  const second = bar < 0 ? null : t.slice(bar + 1);
  if (key === "next") return second === null && first !== "" ? first + "|" : t;
  if (key === ".") {
    if (second === null || second.includes(".")) return t;
    return t + (second === "" ? "0." : ".");
  }
  if (!/^\d$/.test(key)) return t;
  const part = second === null ? first : second;
  if (digitCount(part) >= (second === null ? MAX_FIRST_PART : MAX_SECOND_PART)) return t;
  if (part === "0") return key === "0" ? t : t.slice(0, -1) + key;
  return t + key;
}

/** True when the text is still on its first part (the "next part" key can be used). */
export const onFirstPart = (text) => !String(text || "").includes("|");

const size = (f) => {
  const r = roundSig(f, 3);
  return r.exp;
};

/**
 * True when a kind's units span ten trillion times or more (nanometres to light-years, bits to petabytes), so values
 * get typed as powers of ten: length, time, data size and energy.
 */
export function wideKind(cat) {
  const exps = cat.units.filter((u) => !u.inv && !u.O).map((u) => size(u.F));
  return exps.length > 1 && Math.max(...exps) - Math.min(...exps) >= 13;
}

/**
 * The one key the keypad adds for a kind, the unit typed in and what is typed: "next" (a two-part unit's second part),
 * "neg" (a minus: the kind has negative values, or a power of ten is being typed), "exp" (× 10ⁿ in a wide kind), or
 * null for none.
 */
export function extraKey(cat, unit, text) {
  if (unit && unit.parts) return "next";
  if (String(text || "").includes("e")) return "neg";
  if (cat.signed) return "neg";
  return wideKind(cat) ? "exp" : null;
}
