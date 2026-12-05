// Sensible first settings from the phone's region: the currency, the tip buttons, the tip a new bill starts with
// and how it is rounded. Where tipping is a round-up of the total (Slovakia, Czechia) the defaults round the total
// up to a whole unit on a small tip; where a tip is expected on the amount before tax (the United States, Canada)
// it starts higher and before tax; where tipping is not usual it starts at nothing. The user changes all of it.

const EURO = new Set("AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK AD MC SM VA ME XK".split(" "));

const CURRENCY = {
  US: "USD",
  GB: "GBP",
  CH: "CHF",
  LI: "CHF",
  CZ: "CZK",
  PL: "PLN",
  HU: "HUF",
  RO: "RON",
  BG: "BGN",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  IS: "ISK",
  UA: "UAH",
  TR: "TRY",
  RS: "RSD",
  CA: "CAD",
  AU: "AUD",
  NZ: "NZD",
  JP: "JPY",
  CN: "CNY",
  KR: "KRW",
  IN: "INR",
  SG: "SGD",
  HK: "HKD",
  TH: "THB",
  AE: "AED",
  IL: "ILS",
  BR: "BRL",
  MX: "MXN",
  ZA: "ZAR",
  KW: "KWD",
  BH: "BHD",
  OM: "OMR",
  JO: "JOD",
};

/** Currencies offered first in the picker; any other three-letter code can be typed. */
export const COMMON_CURRENCIES = [
  "EUR",
  "USD",
  "GBP",
  "CHF",
  "CZK",
  "PLN",
  "HUF",
  "RON",
  "BGN",
  "SEK",
  "NOK",
  "DKK",
  "ISK",
  "UAH",
  "TRY",
  "RSD",
  "CAD",
  "AUD",
  "NZD",
  "JPY",
  "CNY",
  "KRW",
  "INR",
  "SGD",
  "HKD",
  "THB",
  "AED",
  "ILS",
  "BRL",
  "MXN",
  "ZAR",
  "KWD",
];

/** The region of a language tag ("sk-SK" → "SK", "en_US" → "US", "sr-Latn-RS" → "RS"); "" without one. */
export function regionOf(tag) {
  const parts = String(tag || "").split(/[-_]/);
  for (let i = 1; i < parts.length; i++) {
    if (/^[A-Za-z]{2}$/.test(parts[i])) return parts[i].toUpperCase();
    if (/^\d{3}$/.test(parts[i])) return "";
  }
  return "";
}

/** The usual currency of a region; the euro when the region is unknown. */
export function currencyOfRegion(region) {
  if (CURRENCY[region]) return CURRENCY[region];
  return "EUR";
}

const pct = (n) => Math.round(n * 1000);

/**
 * The tip defaults of a region: {presets, tip, tipOn, rounding: {mode, step}}. Presets and the tip are thousandths
 * of a percent; the step is in the currency's major units (see bill.mjs stepOptions).
 */
export function tipDefaults(region) {
  const plain = {
    presets: [0, 5, 10, 15, 20].map(pct),
    tip: pct(10),
    tipOn: "beforeTax",
    rounding: { mode: "none", step: "1" },
  };
  if (region === "SK" || region === "CZ") {
    return { presets: [0, 5, 10, 15].map(pct), tip: pct(5), tipOn: "afterTax", rounding: { mode: "total", step: "1" } };
  }
  if (region === "US") {
    return {
      presets: [15, 18, 20, 22, 25].map(pct),
      tip: pct(20),
      tipOn: "beforeTax",
      rounding: { mode: "none", step: "1" },
    };
  }
  if (region === "CA") {
    return {
      presets: [15, 18, 20, 25].map(pct),
      tip: pct(18),
      tipOn: "beforeTax",
      rounding: { mode: "none", step: "1" },
    };
  }
  if (region === "GB" || region === "IE") {
    return {
      presets: [0, 10, 12.5, 15].map(pct),
      tip: pct(10),
      tipOn: "afterTax",
      rounding: { mode: "none", step: "1" },
    };
  }
  if (["JP", "KR", "CN", "AU", "NZ", "SG", "HK"].includes(region)) {
    return { presets: [0, 5, 10, 15].map(pct), tip: 0, tipOn: "afterTax", rounding: { mode: "none", step: "1" } };
  }
  if (EURO.has(region) || ["CH", "LI", "PL", "HU", "RO", "BG", "SE", "NO", "DK", "IS", "AT"].includes(region)) {
    return { presets: [0, 5, 10, 15].map(pct), tip: pct(10), tipOn: "afterTax", rounding: { mode: "none", step: "1" } };
  }
  return plain;
}
