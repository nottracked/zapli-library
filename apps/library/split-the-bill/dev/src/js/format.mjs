// Money and percentages as the phone writes them: the symbol, the decimal mark and the digit groups come from the
// number style (the phone's own by default), the number of decimals from the currency (0 for yen, 3 for dinars).

const FALLBACK_DIGITS = {
  JPY: 0,
  KRW: 0,
  ISK: 0,
  CLP: 0,
  VND: 0,
  PYG: 0,
  UGX: 0,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
  LYD: 3,
  IQD: 0,
};

const digitsCache = new Map();

/** How many decimals a currency uses (2 when the engine does not know it). */
export function currencyDigits(code) {
  if (digitsCache.has(code)) return digitsCache.get(code);
  let digits = FALLBACK_DIGITS[code] ?? 2;
  try {
    digits = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
  } catch {
    // An unknown code: the table above.
  }
  const sure = digits === 0 || digits === 3 ? digits : 2;
  digitsCache.set(code, sure);
  return sure;
}

/** Whole units as decimal text ("8640" with 2 → "86.40"), which Intl formats exactly. */
export function unitsText(units, digits) {
  const value = Math.abs(Math.trunc(units));
  if (!digits) return String(value);
  const base = 10 ** digits;
  return Math.floor(value / base) + "." + String(value % base).padStart(digits, "0");
}

const formatters = new Map();

function moneyFormatter(locale, currency, digits) {
  const key = locale + "|" + currency + "|" + digits;
  let f = formatters.get(key);
  if (!f) {
    const options = {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    };
    try {
      f = new Intl.NumberFormat(locale, options);
    } catch {
      const plain = new Intl.NumberFormat(locale || "en", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
      f = { format: (n) => plain.format(n) + " " + currency };
    }
    formatters.set(key, f);
  }
  return f;
}

/** An amount for people: "€86.40" in English, "86,40 €" in Slovak; a minus sign for a negative difference. */
export function formatMoney(units, currency, locale, digits) {
  const f = moneyFormatter(locale, currency, digits);
  const text = unitsText(units, digits);
  let out;
  try {
    out = f.format(text);
  } catch {
    out = f.format(Number(text));
  }
  if (out.includes("NaN")) out = f.format(Number(text));
  return units < 0 ? "−" + out : out;
}

/**
 * A percentage from thousandths of a percent: 12500 → "12.5%" ("12,5 %" in Slovak). `digits` caps the decimals:
 * 3 for rates people type (8.875 % tax), 1 for a tip worked out after rounding (11.1 %).
 */
export function formatPercent(rate, locale, digits = 3) {
  try {
    return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: digits }).format(rate / 100000);
  } catch {
    return rate / 1000 + " %";
  }
}

/** A plain whole number with the locale's groups. */
export function formatCount(n, locale) {
  try {
    return new Intl.NumberFormat(locale).format(n);
  } catch {
    return String(n);
  }
}

/** The decimal mark of a locale ("," for Slovak). */
export function decimalMark(locale) {
  try {
    const part = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === "decimal");
    return part ? part.value : ".";
  } catch {
    return ".";
  }
}

/** The currency's symbol in a locale ("€", "$", "Kč"), or its code. */
export function currencySymbol(code, locale) {
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(1);
    const part = parts.find((p) => p.type === "currency");
    return part ? part.value : code;
  } catch {
    return code;
  }
}

/** The currency's name in the app's language ("Euro", "česká koruna"), or its code. */
export function currencyName(code, lang) {
  try {
    const names = new Intl.DisplayNames([lang], { type: "currency" });
    return names.of(code) || code;
  } catch {
    return code;
  }
}

/** The number styles the user can choose instead of the phone's own. */
export const NUMBER_STYLES = {
  auto: null,
  dot: "en-US",
  comma: "sk-SK",
  dotGroups: "de-DE",
  apostrophe: "de-CH",
};

/** A date as the language writes it: "5 Dec 2026", "5. 12. 2026". */
export function formatDate(iso, locale) {
  if (!iso) return "";
  const date = new Date(String(iso).slice(0, 10) + "T12:00:00");
  if (Number.isNaN(date.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(date);
  } catch {
    return String(iso).slice(0, 10);
  }
}

/** A month heading: "December 2026", "december 2026". */
export function formatMonth(iso, locale) {
  const date = new Date(String(iso).slice(0, 7) + "-15T12:00:00");
  if (Number.isNaN(date.getTime())) return String(iso).slice(0, 7);
  try {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(date);
  } catch {
    return String(iso).slice(0, 7);
  }
}
