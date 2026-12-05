// Numbers as the phone writes them: the decimal mark and the digit groups come from the number style (the phone's
// own by default), values are rounded to the significant digits the user chose, and very large and very small values
// are written with a power of ten. Whole numbers up to 15 digits are always shown whole, so 1 GiB is 1,073,741,824
// bytes and not a rounded figure.

import { isInteger, roundSig, sign, neg } from "./exact.mjs";
import { splitParts } from "./convert.mjs";

const SUPERSCRIPT = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
export const MINUS = "−";

const symbolCache = new Map();

/** The locale's decimal mark, digit group mark, and whether it groups a four-digit number (1,234 or 1234). */
export function numberSymbols(locale) {
  const key = locale || "en";
  if (symbolCache.has(key)) return symbolCache.get(key);
  let out = { decimal: ".", group: ",", four: true };
  try {
    const f = new Intl.NumberFormat(key);
    const parts = f.formatToParts(12345.5);
    const decimal = parts.find((p) => p.type === "decimal");
    const group = parts.find((p) => p.type === "group");
    out = {
      decimal: decimal ? decimal.value : ".",
      group: group ? group.value : "",
      four: f.formatToParts(1234).some((p) => p.type === "group"),
    };
  } catch {
    // An unknown locale: the plain style above.
  }
  symbolCache.set(key, out);
  return out;
}

/** The number styles the user can choose instead of the phone's own. */
export const NUMBER_STYLES = {
  auto: null,
  dot: "en-US",
  comma: "sk-SK",
  dotGroups: "de-DE",
  apostrophe: "de-CH",
};

/** Whole-number digits with the locale's groups ("1234567" → "1,234,567"). */
export function groupDigits(digits, sym) {
  if (!sym.group || digits.length < (sym.four ? 4 : 5)) return digits;
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += sym.group;
    out += digits[i];
  }
  return out;
}

export function superscript(text) {
  return [...String(text)].map((c) => SUPERSCRIPT[c] || c).join("");
}

/**
 * An exact value for people: {text, copy, exact}. `text` is what the screen shows ("0.393701", "9.46073 × 10¹⁵",
 * "1 234,5"), `copy` the same without digit groups and with an E for the power of ten ("9.46073E15"), so other apps
 * read it, and `exact` says nothing was rounded away. null (an endless value) is "∞".
 */
export function formatValue(a, { sig = 6, sci = true, locale = "en" } = {}) {
  if (a === null || a === undefined) return { text: "∞", copy: "∞", exact: true, endless: true };
  const sym = numberSymbols(locale);
  const negative = sign(a) < 0;
  const minus = negative ? MINUS : "";
  if (isInteger(a)) {
    const digits = (negative ? neg(a) : a).n.toString();
    if (digits.length <= 15) {
      return { text: minus + groupDigits(digits, sym), copy: (negative ? "-" : "") + digits, exact: true };
    }
  }
  const r = roundSig(a, sig);
  if (r.zero) return { text: "0", copy: "0", exact: true };
  const digits = r.digits.replace(/0+$/, "") || "0";
  const scientific = sci ? r.exp >= 12 || r.exp < -4 : r.exp > 30 || r.exp < -30;
  let whole;
  let frac;
  if (scientific) {
    whole = digits[0];
    frac = digits.slice(1);
    const mantissa = whole + (frac ? sym.decimal + frac : "");
    return {
      text: `${minus}${mantissa} × 10${superscript(r.exp)}`,
      copy: `${negative ? "-" : ""}${mantissa}E${r.exp}`,
      exact: r.exact,
    };
  }
  if (r.exp >= 0) {
    whole = digits.slice(0, r.exp + 1).padEnd(r.exp + 1, "0");
    frac = digits.slice(r.exp + 1);
  } else {
    whole = "0";
    frac = "0".repeat(-r.exp - 1) + digits;
  }
  const tail = frac ? sym.decimal + frac : "";
  return {
    text: minus + groupDigits(whole, sym) + tail,
    copy: (negative ? "-" : "") + whole + tail,
    exact: r.exact,
  };
}

/** A rounded part of a two-part unit with at most `dec` decimals, trailing zeros dropped ("10.87", "8"). */
function restText(rest, dec, sym) {
  const scale = 10n ** BigInt(dec);
  const units = (rest.n * scale) / rest.d;
  const whole = (units / scale).toString();
  let frac = dec ? (units % scale).toString().padStart(dec, "0").replace(/0+$/, "") : "";
  return { whole, frac, text: whole + (frac ? sym.decimal + frac : "") };
}

/**
 * A value of a two-part unit: "5 ft 10.87 in", "7 lb 11.5 oz", "5:30" (a pace). {text, copy, exact}; a value too large
 * to split sensibly is written in the first part's unit ("1.2 × 10¹⁶ ft").
 */
export function formatParts(unit, a, options = {}) {
  if (a === null || a === undefined) return { text: "∞", copy: "∞", exact: true, endless: true };
  const sym = numberSymbols(options.locale);
  const split = splitParts(unit, a);
  const [first, second] = unit.parts;
  if (split.whole.toString().length > 12) {
    const v = formatValue(a, options);
    return { text: `${v.text} ${first.sym}`, copy: v.copy, exact: v.exact };
  }
  const minus = split.neg ? MINUS : "";
  const rest = restText(split.rest, unit.dec || 0, sym);
  if (unit.clock) {
    const secs = rest.whole.padStart(2, "0") + (rest.frac ? sym.decimal + rest.frac : "");
    const text = `${minus}${split.whole}:${secs}`;
    return { text, copy: text.replace(MINUS, "-"), exact: split.exact };
  }
  const whole = groupDigits(split.whole.toString(), sym);
  const text = `${minus}${whole} ${first.sym} ${rest.text} ${second.sym}`;
  const copy = (sym.group ? text.split(sym.group).join("") : text).replace(MINUS, "-");
  return { text, copy, exact: split.exact };
}

/** Any value of a unit: split into its parts for a two-part unit, else a number. */
export function formatIn(unit, a, options) {
  return unit.parts ? formatParts(unit, a, options) : formatValue(a, options);
}

/**
 * What is typed on the pad, as people read it: the locale's mark, digit groups in the whole part, "× 10" before an
 * exponent, the two parts of a two-part unit with their symbols. Returns the pieces the hero draws: {main, exp, parts}.
 */
export function typedText(text, unit, locale) {
  const sym = numberSymbols(locale);
  const number = (t) => {
    const negative = t.startsWith("-");
    const body = negative ? t.slice(1) : t;
    const [w, f] = body.split(".");
    return (
      (negative ? MINUS : "") +
      groupDigits(w || (f !== undefined ? "0" : ""), sym) +
      (f !== undefined ? sym.decimal + f : "")
    );
  };
  const raw = String(text || "");
  if (unit && unit.parts) {
    const [a, b] = raw.split("|");
    return { parts: [number(a || ""), b === undefined ? null : number(b)], clock: Boolean(unit.clock) };
  }
  const [mantissa, exp] = raw.split("e");
  return {
    main: number(mantissa),
    exp: exp === undefined ? null : superscript(exp),
  };
}
