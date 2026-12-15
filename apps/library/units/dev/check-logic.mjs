// Development only (not shipped): checks the converter's logic in Node, without a browser.
//
//   node dev/check-logic.mjs
//
// - π to 64 decimals, worked out again with Machin's formula;
// - every unit's factor: readable, unique ids, all names, a source; every pair of units in every category converts
//   there and back to exactly the value it started from;
// - every factor NIST SP 811 prints matches it to the printed digits, and exactly where the publication marks it exact;
// - reference conversions across every category, worked out by hand from the definitions (temperature offsets,
//   fuel use as an inverse, two-part units, π in angles);
// - rounding to significant digits at the edges, digit groups and powers of ten;
// - search by name and symbol in English, Slovak and Czech, and the note about currencies;
// - the number pad's input rules; the region's everyday pairs;
// - favourites, recent conversions, settings and the screens' state saved and read back, in a browser's storage and
//   in a stand-in for Zapli's store.

import assert from "node:assert/strict";
import { PI_TEXT, eq, expand, fractionText, fromDecimal, q, roundSig } from "./src/js/exact.mjs";
import { CATEGORIES, SOURCES, category, unitOf } from "./src/js/units.mjs";
import { convert, readInput, splitParts } from "./src/js/convert.mjs";
import { formatIn, formatValue, numberSymbols, typedText } from "./src/js/format.mjs";
import { press } from "./src/js/pad.mjs";
import { asksForCurrency, searchCategories, searchUnits } from "./src/js/search.mjs";
import { PAIRS, firstPair, quickPairs, regionOf, systemOf } from "./src/js/regions.mjs";
import { MAX_RECENTS, Store, systemFor } from "./src/js/store.mjs";
import { factLine } from "./src/js/facts.mjs";
import { translator, pickLanguage } from "./src/js/i18n.mjs";
import { ctx } from "./src/js/ui.mjs";

let checks = 0;
const failures = [];
async function check(name, fn) {
  try {
    await fn();
    checks++;
  } catch (error) {
    failures.push(name + ": " + (error && error.message));
  }
}
const counts = {};

// ---------------------------------------------------------------- π

await check("π to 64 decimals (Machin's formula)", () => {
  const scale = 10n ** 80n;
  const arctanInv = (x) => {
    let sum = 0n;
    let term = scale / x;
    const x2 = x * x;
    for (let k = 1n; term !== 0n; k += 2n) {
      sum += (k % 4n === 1n ? 1n : -1n) * (term / k);
      term /= x2;
    }
    return sum;
  };
  const pi = 16n * arctanInv(5n) - 4n * arctanInv(239n);
  const digits = pi.toString();
  assert.equal("3." + digits.slice(1, 65), PI_TEXT);
});

// ---------------------------------------------------------------- the table

await check("every unit: unique id, names in English, Slovak and Czech, a symbol, a known source", () => {
  const catIds = new Set();
  for (const cat of CATEGORIES) {
    assert.ok(!catIds.has(cat.id), "category " + cat.id + " twice");
    catIds.add(cat.id);
    assert.ok(cat.en && cat.sk && cat.cs, cat.id + " needs all names");
    const ids = new Set();
    for (const u of cat.units) {
      assert.ok(!ids.has(u.id), `${cat.id}/${u.id} twice`);
      ids.add(u.id);
      assert.ok(u.en && u.sk && u.cs && u.sym, `${cat.id}/${u.id} needs names and a symbol`);
      assert.ok(
        ["en", "sk", "cs"].every((lang) => SOURCES[u.src]?.[lang]?.trim()),
        `${cat.id}/${u.id} has no known source`,
      );
      assert.ok(u.F.n !== 0n, `${cat.id}/${u.id} has a zero factor`);
      if (u.parts) assert.equal(u.parts.length, 2, `${cat.id}/${u.id} has two parts`);
    }
    assert.ok(
      cat.pair.every((id) => ids.has(id)),
      cat.id + "'s first pair names a unit it lacks",
    );
  }
  counts.units = CATEGORIES.reduce((n, c) => n + c.units.length, 0);
  assert.ok(CATEGORIES.length >= 18 && counts.units > 180);
});

await check("every pair of units converts there and back exactly", () => {
  let n = 0;
  const values = ["1", "0.1", "123.456", "1e-7", "98765.4321", "6.02e23", "2.5"].map(fromDecimal);
  values.push(q(7, 3));
  for (const cat of CATEGORIES) {
    const list = cat.signed ? [...values, fromDecimal("-40"), fromDecimal("-273.15"), q(0)] : values;
    for (const a of cat.units) {
      for (const b of cat.units) {
        for (const x of list) {
          const there = convert(x, a, b);
          const back = convert(there, b, a);
          assert.ok(back && eq(back, x), `${cat.id}: ${a.id} → ${b.id} → ${a.id} of ${x.n}/${x.d}`);
          n++;
        }
      }
    }
  }
  counts.roundTrips = n;
});

/** "4.535 924 E-01" → {digits: "4535924", exp: -1, value}. */
function printed(text) {
  const [mantissa, e] = text.replace(/\s/g, "").split("E");
  return { digits: mantissa.replace(".", ""), exp: Number(e), value: fromDecimal(mantissa + "e" + e) };
}

await check("every factor NIST SP 811 prints matches it", () => {
  let n = 0;
  for (const cat of CATEGORIES) {
    for (const u of cat.units) {
      if (!u.nist) continue;
      // A factor defined elsewhere (the astronomical unit, the electronvolt) is still checked against the value
      // SP 811 prints, but only SP 811's own factors may claim to be exact there.
      assert.ok(u.src === "sp811" || !u.x, `${cat.id}/${u.id} is marked exact in SP 811 but names another source`);
      const [text, toId] = u.nist;
      const to = unitOf(cat.id, toId);
      assert.ok(to, `${cat.id}/${u.id}: no unit ${toId}`);
      const value = convert(q(1), u, to);
      const p = printed(text);
      const r = roundSig(value, p.digits.length);
      assert.equal(r.digits + "e" + r.exp, p.digits + "e" + p.exp, `${cat.id}/${u.id}: SP 811 prints ${text} ${toId}`);
      if (u.x) assert.ok(eq(value, p.value), `${cat.id}/${u.id} is exact in SP 811: ${text}`);
      n++;
    }
  }
  counts.nist = n;
  assert.ok(n >= 70, `only ${n} factors checked against SP 811`);
});

// ---------------------------------------------------------------- reference conversions

// [category, value typed, from, to, expected]: an exact decimal ("=2.54"), a value rounded to 6 significant digits
// ("~0.621371", as the screen shows it with the default setting), the text a two-part unit shows ("t:5 ft 10.87 in"),
// or "∞". Worked out by hand from the definitions, not by this code.
const REFERENCE = [
  ["length", "1", "in", "cm", "=2.54"],
  ["length", "1", "ft", "m", "=0.3048"],
  ["length", "1", "mi", "km", "=1.609344"],
  ["length", "1", "nmi", "m", "=1852"],
  ["length", "5|11", "ftin", "cm", "=180.34"],
  ["length", "180", "cm", "ftin", "t:5 ft 10.87 in"],
  ["length", "1", "km", "mi", "~0.621371"],
  ["length", "1", "ly", "km", "=9460730472580.8"],
  ["length", "1", "au", "km", "=149597870.7"],
  ["length", "1", "pc", "au", "~206265"],
  ["length", "1", "yd", "in", "=36"],
  ["length", "1", "thou", "mm", "=0.0254"],
  ["mass", "1", "lb", "kg", "=0.45359237"],
  ["mass", "1", "kg", "lb", "~2.20462"],
  ["mass", "1", "st", "kg", "=6.35029318"],
  ["mass", "72.5", "kg", "stlb", "t:11 st 5.8 lb"],
  ["mass", "3.5", "kg", "lboz", "t:7 lb 11.5 oz"],
  ["mass", "1", "oz", "g", "=28.349523125"],
  ["mass", "1", "ozt", "g", "=31.1034768"],
  ["mass", "1", "ct", "mg", "=200"],
  ["mass", "1", "tons", "kg", "=907.18474"],
  ["mass", "1", "tonl", "kg", "=1016.0469088"],
  ["mass", "1", "gr", "mg", "=64.79891"],
  ["mass", "25", "dag", "g", "=250"],
  ["temperature", "100", "c", "f", "=212"],
  ["temperature", "-40", "c", "f", "=-40"],
  ["temperature", "0", "k", "c", "=-273.15"],
  ["temperature", "98.6", "f", "c", "=37"],
  ["temperature", "0", "f", "c", "~-17.7778"],
  ["temperature", "0", "c", "k", "=273.15"],
  ["temperature", "491.67", "r", "c", "=0"],
  ["temperature", "-459.67", "f", "k", "=0"],
  ["temperature", "20", "c", "r", "=527.67"],
  ["temperature", "-10", "f", "c", "~-23.3333"],
  ["volume", "1", "galus", "l", "=3.785411784"],
  ["volume", "1", "galimp", "l", "=4.54609"],
  ["volume", "1", "galimp", "galus", "~1.20095"],
  ["volume", "1", "bbl", "l", "=158.987294928"],
  ["volume", "1", "ft3", "l", "=28.316846592"],
  ["volume", "1", "m3", "l", "=1000"],
  ["volume", "1", "ptimp", "ml", "=568.26125"],
  ["volume", "1", "flozus", "ml", "=29.5735295625"],
  ["cooking", "1", "cupus", "ml", "=236.5882365"],
  ["cooking", "1", "tbspus", "tspus", "=3"],
  ["cooking", "1", "tbspimp", "ml", "=17.7581640625"],
  ["cooking", "1", "cupimp", "ml", "=284.130625"],
  ["cooking", "1", "cuplabel", "ml", "=240"],
  ["cooking", "1", "tbspau", "tsp", "=4"],
  ["cooking", "1", "cup", "cupus", "~1.05669"],
  ["cooking", "1", "tspimp", "ml", "~5.91939"],
  ["area", "1", "acre", "m2", "=4046.8564224"],
  ["area", "1", "ha", "acre", "~2.47105"],
  ["area", "1", "mi2", "km2", "=2.589988110336"],
  ["area", "1", "ft2", "m2", "=0.09290304"],
  ["area", "1", "ha", "a", "=100"],
  ["speed", "100", "kmh", "mph", "~62.1371"],
  ["speed", "1", "kn", "kmh", "=1.852"],
  ["speed", "1", "mph", "ms", "=0.44704"],
  ["speed", "5|30", "pacekm", "kmh", "~10.9091"],
  ["speed", "5|0", "pacekm", "pacemi", "t:8:03"],
  ["speed", "10", "kmh", "pacekm", "=6"],
  ["speed", "1", "c", "kmh", "=1079252848.8"],
  ["speed", "0", "kmh", "pacekm", "∞"],
  ["time", "1", "d", "h", "=24"],
  ["time", "1", "wk", "min", "=10080"],
  ["time", "1", "yr", "d", "=365"],
  ["time", "1", "yrg", "d", "=365.2425"],
  ["time", "1", "mo", "d", "=30.436875"],
  ["time", "1.75", "h", "hmin", "t:1 h 45 min"],
  ["time", "1", "h", "ms", "=3600000"],
  ["fuel", "10", "l100", "mpgus", "~23.5215"],
  ["fuel", "30", "mpgus", "l100", "~7.84049"],
  ["fuel", "40", "mpgimp", "l100", "~7.06202"],
  ["fuel", "5", "l100", "kml", "=20"],
  ["fuel", "1", "mpgus", "mpgimp", "~1.20095"],
  ["fuel", "4", "g100us", "mpgus", "=25"],
  ["fuel", "0", "l100", "mpgus", "∞"],
  ["data", "1", "gib", "mb", "=1073.741824"],
  ["data", "1", "gb", "gib", "~0.931323"],
  ["data", "1", "b", "bit", "=8"],
  ["data", "1", "tib", "b", "=1099511627776"],
  ["data", "1", "mbit", "kb", "=125"],
  ["datarate", "100", "mbps", "mbyps", "=12.5"],
  ["datarate", "1", "gbps", "mibyps", "~119.209"],
  ["datarate", "1", "mibyps", "mbps", "=8.388608"],
  ["energy", "1", "kcal", "kj", "=4.184"],
  ["energy", "1", "kwh", "mj", "=3.6"],
  ["energy", "1", "btu", "j", "=1055.05585262"],
  ["energy", "1", "thm", "kwh", "~29.3001"],
  ["energy", "1", "ev", "j", "=1.602176634e-19"],
  ["energy", "1", "tnt", "kwh", "~1162.22"],
  ["energy", "1", "kcal", "cal", "=1000"],
  ["power", "1", "hp", "w", "=745.69987158227022"],
  ["power", "1", "ps", "w", "=735.49875"],
  ["power", "1", "kw", "ps", "~1.35962"],
  ["power", "12000", "btuh", "tr", "=1"],
  ["power", "1", "kcalh", "w", "=1.163"],
  ["power", "1", "hpe", "w", "=746"],
  ["pressure", "1", "atm", "psi", "~14.6959"],
  ["pressure", "1", "bar", "psi", "~14.5038"],
  ["pressure", "760", "torr", "atm", "=1"],
  ["pressure", "1", "mmhg", "pa", "=133.322387415"],
  ["pressure", "1", "psi", "pa", "~6894.76"],
  ["pressure", "1", "at", "kpa", "=98.0665"],
  ["pressure", "1", "inhg", "hpa", "=33.86388640341"],
  ["pressure", "1013.25", "hpa", "atm", "=1"],
  ["pressure", "120", "mmhg", "kpa", "~15.9987"],
  ["angle", "180", "deg", "rad", "~3.14159"],
  ["angle", "1", "rad", "deg", "~57.2958"],
  ["angle", "1", "turn", "gon", "=400"],
  ["angle", "1", "deg", "arcsec", "=3600"],
  ["angle", "1", "mil", "arcmin", "=3.375"],
  ["angle", "-90", "deg", "turn", "=-0.25"],
  ["angle", "1", "turn", "rad", "~6.28319"],
  ["angle", "1000", "mrad", "rad", "=1"],
  ["force", "1", "lbf", "n", "=4.4482216152605"],
  ["force", "1", "kgf", "n", "=9.80665"],
  ["force", "1", "n", "dyn", "=100000"],
  ["torque", "1", "lbfft", "nm", "=1.3558179483314004"],
  ["torque", "1", "lbfin", "nm", "=0.1129848290276167"],
  ["torque", "100", "nm", "lbfft", "~73.7562"],
  ["frequency", "60", "rpm", "hz", "=1"],
  ["frequency", "1", "hz", "rads", "~6.28319"],
  ["frequency", "1", "ghz", "mhz", "=1000"],
];

await check("reference conversions in every category", () => {
  const seen = new Set();
  for (const [catId, typed, fromId, toId, expected] of REFERENCE) {
    const from = unitOf(catId, fromId);
    const to = unitOf(catId, toId);
    const label = `${catId}: ${typed} ${fromId} → ${toId}`;
    assert.ok(from && to, label + ": no such unit");
    const value = convert(readInput(typed, from), from, to);
    if (expected === "∞") assert.equal(value, null, label);
    else if (expected.startsWith("="))
      assert.ok(value && eq(value, fromDecimal(expected.slice(1))), label + " " + expected);
    else if (expected.startsWith("~"))
      assert.equal(formatValue(value, { sig: 6, locale: "en-US" }).copy, expected.slice(1), label);
    else assert.equal(formatIn(to, value, { sig: 6, locale: "en-US" }).text, expected.slice(2), label);
    seen.add(catId);
  }
  for (const cat of CATEGORIES) assert.ok(seen.has(cat.id), "no reference conversion for " + cat.id);
  counts.reference = REFERENCE.length;
  assert.ok(REFERENCE.length >= 60);
});

await check("π stays exact: 180° is π rad, 1 rad is 180/π degrees, 1000 mrad is 1 rad", () => {
  const deg = unitOf("angle", "deg");
  const rad = unitOf("angle", "rad");
  assert.equal(fractionText(convert(q(180), deg, rad)), "π");
  assert.equal(fractionText(convert(q(45), deg, rad)), "π/4");
  assert.equal(fractionText(convert(q(1), rad, deg)), "180/π");
  assert.equal(fractionText(convert(q(1), unitOf("frequency", "rads"), unitOf("frequency", "hz"))), "1/(2π)");
  assert.equal(roundSig(convert(q(180), deg, rad), 6).exact, false);
});

await check("the line under a pair: factors, inverses and temperatures as people write them", () => {
  ctx.t = translator("en");
  ctx.numberLocale = "en-US";
  const line = (cat, a, b) => factLine(unitOf(cat, a), unitOf(cat, b));
  assert.equal(line("length", "in", "cm"), "1 in = 2.54 cm exactly");
  assert.equal(line("length", "cm", "in"), "1 cm ≈ 0.393700787402 in");
  assert.equal(line("length", "ftin", "cm"), "1 ft = 30.48 cm exactly");
  assert.equal(line("fuel", "mpgus", "l100"), "l/100 km ≈ 235.214583333 ÷ mpg US");
  assert.equal(line("temperature", "f", "c"), "°C = (°F − 32) × 5/9");
  assert.equal(line("temperature", "c", "f"), "°F = °C × 1.8 + 32");
  assert.equal(line("temperature", "c", "k"), "K = °C + 273.15");
  assert.equal(line("temperature", "f", "k"), "K = (°F + 459.67) × 5/9");
  assert.equal(line("temperature", "k", "r"), "1 K = 1.8 °R exactly");
  ctx.t = translator("sk");
  ctx.numberLocale = "sk-SK";
  assert.equal(line("length", "in", "cm"), "1 in = presne 2,54 cm");
  ctx.t = translator("cs");
  ctx.numberLocale = "cs-CZ";
  assert.equal(line("length", "in", "cm"), "1 in = přesně 2,54 cm");
});

// ---------------------------------------------------------------- rounding and formats

const fmt = (text, sig = 6, extra = {}) =>
  formatValue(typeof text === "string" ? fromDecimal(text) : text, { sig, locale: "en-US", ...extra });

await check("significant digits at the edges", () => {
  assert.deepEqual([fmt("0.9999996").text, fmt("0.9999996").exact], ["1", false]);
  assert.equal(fmt("0.99999949").text, "0.999999");
  assert.equal(fmt("999999.5").text, "1,000,000");
  assert.equal(fmt("9.999995e-7").text, "1 × 10⁻⁶");
  assert.equal(fmt("9.9999949e-7").text, "9.99999 × 10⁻⁷");
  assert.equal(fmt("1e-30").text, "1 × 10⁻³⁰");
  assert.equal(fmt("1.234567e25").text, "1.23457 × 10²⁵");
  assert.equal(fmt("1.234567e25").copy, "1.23457E25");
  assert.equal(fmt("123456789.123").text, "123,457,000");
  assert.deepEqual([fmt("1099511627776").text, fmt("1099511627776").exact], ["1,099,511,627,776", true]);
  assert.equal(fmt("10000000000000000").text, "1 × 10¹⁶");
  assert.equal(fmt("0.000123456789").text, "0.000123457");
  assert.equal(fmt("0.0000123456789").text, "1.23457 × 10⁻⁵");
  assert.equal(fmt("-17.77777").text, "−17.7778");
  assert.equal(fmt("-273.15").text, "−273.15");
  assert.equal(fmt("-0.000001").text, "−1 × 10⁻⁶");
  assert.equal(fmt("0.125", 2).text, "0.13");
  assert.equal(fmt("-0.125", 2).text, "−0.13");
  assert.equal(fmt("0.135", 2).text, "0.14");
  assert.equal(fmt(q(1, 3), 15).text, "0.333333333333333");
  assert.equal(fmt(q(2, 3), 3).text, "0.667");
  assert.equal(fmt(q(0)).text, "0");
  assert.equal(fmt("1e-19", 6, { sci: false }).text, "0.0000000000000000001");
  assert.equal(fmt("2.54").exact, true);
  assert.equal(formatValue(null).text, "∞");
});

await check("the locale's decimal mark and digit groups", () => {
  const sk = numberSymbols("sk-SK");
  assert.equal(sk.decimal, ",");
  assert.equal(formatValue(fromDecimal("1234.5"), { locale: "sk-SK" }).text, `1${sk.group}234,5`);
  assert.equal(formatValue(fromDecimal("1234.5"), { locale: "sk-SK" }).copy, "1234,5");
  assert.equal(formatValue(fromDecimal("1234.5"), { locale: "en-US" }).text, "1,234.5");
  assert.equal(formatValue(fromDecimal("12345.5"), { locale: "de-CH" }).text, `12${numberSymbols("de-CH").group}345.5`);
  assert.match(numberSymbols("de-CH").group, /^['’]$/);
  assert.equal(formatValue(fromDecimal("12345.5"), { locale: "de-DE" }).text, "12.345,5");
  const typed = typedText("-1234.5e-3", unitOf("length", "m"), "en-US");
  assert.deepEqual([typed.main, typed.exp], ["−1,234.5", "⁻³"]);
  assert.deepEqual(typedText("5|11", unitOf("length", "ftin"), "en-US").parts, ["5", "11"]);
});

await check("two-part units split, carry and round", () => {
  const ftin = unitOf("length", "ftin");
  const inch = unitOf("length", "in");
  const split = splitParts(ftin, convert(fromDecimal("71.999"), inch, ftin));
  assert.deepEqual([split.whole, formatIn(ftin, convert(fromDecimal("71.999"), inch, ftin)).text], [6n, "6 ft 0 in"]);
  assert.equal(formatIn(ftin, convert(fromDecimal("72"), inch, ftin)).exact, true);
  const pace = unitOf("speed", "pacekm");
  assert.equal(formatIn(pace, readInput("4|59.6", pace)).text, "5:00");
  assert.equal(formatIn(unitOf("mass", "lboz"), fromDecimal("0.5"), { locale: "sk-SK" }).text, "0 lb 8 oz");
});

await check("the exact value: repeating digits, endings and cut-offs", () => {
  assert.deepEqual(expand(q(1, 6)), { neg: false, int: "0", frac: "1", repeat: "6", cut: false });
  assert.deepEqual(expand(fromDecimal("0.3048")), { neg: false, int: "0", frac: "3048", repeat: "", cut: false });
  assert.deepEqual(expand(q(-22, 7)), { neg: true, int: "3", frac: "", repeat: "142857", cut: false });
  assert.equal(expand(q(1, 3937), 60).cut, true);
  assert.equal(fractionText(q(5, 9)), "5/9");
  assert.equal(fractionText(q(12)), null);
});

// ---------------------------------------------------------------- search

const first = (query) => {
  const r = searchUnits(query)[0];
  return r ? r.cat.id + "/" + r.unit.id : null;
};

await check("search by symbol and by name in English, Slovak and Czech", () => {
  assert.equal(first("ft"), "length/ft");
  assert.equal(first("stopa"), "length/ft");
  assert.equal(first("Foot"), "length/ft");
  assert.equal(first("palec"), "length/in");
  assert.equal(first("inch"), "length/in");
  assert.equal(first("lb"), "mass/lb");
  assert.equal(first("libra"), "mass/lb");
  assert.equal(first("kWh"), "energy/kwh");
  assert.equal(first("kilowatthodina"), "energy/kwh");
  assert.equal(first("°C"), "temperature/c");
  assert.equal(first("celzia"), "temperature/c");
  assert.equal(first("míľa"), "length/mi");
  assert.equal(first("mila"), "length/mi");
  assert.equal(first("µm"), "length/um");
  assert.equal(first("m²"), "area/m2");
  assert.equal(first("m2"), "area/m2");
  assert.equal(first("GiB"), "data/gib");
  assert.equal(first("uzol"), "speed/kn");
  const spoons = searchUnits("lyžica").map((r) => r.unit.id);
  assert.ok(spoons.includes("tbsp") && spoons.includes("tbspus") && spoons.includes("tbspimp"), spoons.join());
  assert.deepEqual(
    searchUnits("lyzica").map((r) => r.unit.id),
    spoons,
  );
  const mpg = searchUnits("mpg").map((r) => r.unit.id);
  assert.ok(mpg.includes("mpgus") && mpg.includes("mpgimp"));
  assert.equal(first("fl oz US"), "volume/flozus");
  assert.equal(first("polievková lyžica americká"), "cooking/tbspus");
  assert.equal(first("xyzzy"), null);
  assert.deepEqual(
    searchCategories("tepl").map((c) => c.id),
    ["temperature"],
  );
  assert.ok(searchCategories("data").length >= 1);
});

await check("Czech selections, plurals and accented or unaccented searches", () => {
  for (const tag of ["cs", "cs-CZ", "CS_cz"]) assert.equal(pickLanguage("auto", tag), "cs");
  assert.equal(pickLanguage("sk", "cs-CZ"), "sk");
  assert.equal(pickLanguage("cs", "en-US"), "cs");
  assert.equal(pickLanguage("auto", "de"), "en");
  assert.equal(systemOf("cs-CZ"), "metric");
  const t = translator("cs");
  assert.deepEqual(
    [1, 3, 5].map((count) => t("unitCount", { count })),
    ["1 jednotka", "3 jednotky", "5 jednotek"],
  );
  assert.equal(first("čajová lžička"), "cooking/tsp");
  assert.equal(first("polevkova lzice americka"), "cooking/tbspus");
  assert.equal(first("metr krychlový"), "volume/m3");
  assert.equal(first("stupňů Celsia"), "temperature/c");
  assert.equal(first("vteřiny"), "time/s");
  assert.equal(first("milimetr rtutoveho sloupce"), "pressure/mmhg");
  assert.equal(first("hrnek"), "cooking/cup");
  assert.equal(first("námořní míle"), "length/nmi");
  assert.equal(first("metrů čtverečních"), "area/m2");
  assert.equal(searchCategories("rychlost přenosu")[0].id, "datarate");
  for (const cat of CATEGORIES)
    for (const unit of cat.units) {
      assert.ok(
        searchUnits(unit.cs).some((r) => r.unit === unit),
        `${cat.id}/${unit.id} not found by Czech name`,
      );
    }
});

await check("words about money lead to the note about currencies", () => {
  for (const q of [
    "currency",
    "EUR",
    "€",
    "dollar",
    "mena",
    "kurz",
    "doláre",
    "$ to €",
    "Kč",
    "česká koruna",
    "peníze",
    "dolary",
    "100 Kč",
  ])
    assert.ok(asksForCurrency(q), q);
  for (const q of ["pound", "lb", "mile", "kurzor", ""]) assert.ok(!asksForCurrency(q), q);
});

// ---------------------------------------------------------------- the number pad

const keys = (list, options, start = "") => list.reduce((t, k) => press(t, k, options), start);

await check("number pad input rules", () => {
  assert.equal(keys(["5"]), "5");
  assert.equal(keys(["0", "0"]), "0");
  assert.equal(keys(["0", "5"]), "5");
  assert.equal(keys(["."]), "0.");
  assert.equal(keys([".", "."]), "0.");
  assert.equal(keys(["1", "2", ".", "5", "."]), "12.5");
  assert.equal(keys(["neg", "4"]), "4", "no minus for a length");
  assert.equal(keys(["neg", "4", "0"], { signed: true }), "-40");
  assert.equal(keys(["4", "0", "neg", "neg"], { signed: true }), "40");
  assert.equal(keys(["neg", "0", "5"], { signed: true }), "-5");
  assert.equal(keys(["exp"]), "", "no power of ten before a digit");
  assert.equal(keys(["6", ".", "0", "2", "exp", "2", "3"]), "6.02e23");
  assert.equal(keys(["6", ".", "0", "2", "exp", "2", "3", "4"]), "6.02e23", "two exponent digits at most");
  assert.equal(keys(["1", "exp", "neg", "6"]), "1e-6", "± on the exponent works for any unit");
  assert.equal(keys(["1", ".", "exp"]), "1e");
  assert.equal(keys(["1", "exp", "0", "5"]), "1e5");
  assert.equal(keys(["1", "exp", "."]), "1e");
  assert.equal(keys(["6", ".", "0", "2", "exp", "back"]), "6.02");
  assert.equal(keys(["9", "9", "clear"]), "");
  assert.equal(keys(Array(20).fill("7")), "7".repeat(15), "15 digits at most");
  const parts = { parts: true };
  assert.equal(keys(["next"], parts), "");
  assert.equal(keys(["5", "next", "1", "1", ".", "5"], parts), "5|11.5");
  assert.equal(keys(["5", "."], parts), "5", "the first part is whole");
  assert.equal(keys(["5", "next", "next"], parts), "5|");
  assert.equal(keys(["5", "next", "."], parts), "5|0.");
  assert.equal(keys(["5", "exp", "neg"], parts), "5");
  const ftin = unitOf("length", "ftin");
  assert.ok(eq(readInput("5|11", ftin), q(71, 12)));
  assert.ok(eq(readInput("5|", ftin), q(5)));
  assert.ok(eq(readInput("12.", unitOf("length", "m")), q(12)));
  assert.equal(readInput("-", unitOf("temperature", "c")), null);
  assert.equal(readInput("", unitOf("temperature", "c")), null);
  assert.ok(eq(readInput("6.02e", unitOf("length", "m")), fromDecimal("6.02")));
  assert.ok(eq(readInput("1e-", unitOf("length", "m")), q(1)));
});

// ---------------------------------------------------------------- regions

await check("the region's everyday pairs", () => {
  assert.equal(regionOf("en-US"), "US");
  assert.equal(regionOf("sk"), "");
  assert.equal(systemOf("en-US"), "us");
  assert.equal(systemOf("en-GB"), "uk");
  assert.equal(systemOf("sk-SK"), "metric");
  assert.equal(systemOf("en"), "metric");
  for (const [system, list] of Object.entries(PAIRS)) assert.equal(quickPairs(system).length, list.length, system);
  assert.deepEqual(quickPairs("us")[0], ["temperature", "f", "c"]);
  assert.deepEqual(quickPairs("metric")[0], ["temperature", "c", "f"]);
  assert.deepEqual(firstPair(category("length"), "us"), ["ft", "m"]);
  assert.deepEqual(firstPair(category("length"), "metric"), ["cm", "in"]);
  assert.deepEqual(firstPair(category("mass"), "uk"), ["stlb", "kg"]);
  assert.equal(systemFor({ system: "uk" }, "en-US"), "uk");
  assert.equal(systemFor({ system: "auto" }, "en-US"), "us");
});

// ---------------------------------------------------------------- saving and reading back

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

/** A stand-in for Zapli's store: the key-value store and the records, with watches that answer at once. */
function fakeZapli() {
  const kv = new Map();
  const tables = { favorite: [], recent: [] };
  const watches = [];
  let next = 1;
  const sorted = (entity, sort) => {
    const [key] = sort || [];
    const items = tables[entity].map((r) => ({ ...r }));
    if (!key) return items;
    const desc = key.startsWith("-");
    const field = desc ? key.slice(1) : key;
    return items.sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0) * (desc ? -1 : 1));
  };
  const notify = (entity) => {
    for (const w of watches) if (w.entity === entity) w.callback(sorted(entity, w.options.sort));
  };
  return {
    tables,
    kv,
    ready: Promise.resolve(),
    supports: (m) => m === "data.entities",
    data: {
      kv: {
        get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null),
        set: async (k, v) => kv.set(k, JSON.stringify(v)),
      },
      watch(entity, options, callback) {
        watches.push({ entity, options, callback });
        callback(sorted(entity, options.sort));
        return () => {};
      },
      async add(entity, values) {
        const id = "x" + next++;
        tables[entity].push({ id, ...values });
        notify(entity);
        return id;
      },
      async update(entity, id, patch) {
        Object.assign(
          tables[entity].find((r) => r.id === id),
          patch,
        );
        notify(entity);
      },
      async remove(entity, id) {
        tables[entity] = tables[entity].filter((r) => r.id !== id);
        notify(entity);
      },
    },
  };
}

async function exercise(makeStore) {
  let s = await makeStore();
  assert.equal(s.favorites.length, 0);
  await s.addFavorite("temperature", "c", "f");
  await s.addFavorite("length", "ftin", "cm");
  assert.equal(await s.addFavorite("temperature", "c", "f"), null, "a pair is a favourite once");
  await s.saveSettings({ sig: 9, lang: "sk" });
  await s.saveState({ cat: "length", pairs: { length: ["ftin", "cm"] }, text: { length: "5|11" } });
  for (let i = 0; i < MAX_RECENTS + 3; i++)
    await s.touchRecent("data", "b", "kb", String(i), `2026-12-05T10:${String(i).padStart(2, "0")}:00Z`);
  for (let i = 0; i < MAX_RECENTS + 3; i++)
    await s.touchRecent("length", "m", "ft", String(i), `2026-12-05T11:${String(i).padStart(2, "0")}:00Z`);
  await s.touchRecent("mass", "kg", "lb", "70", "2026-12-05T12:00:00Z");
  await s.touchRecent("mass", "kg", "lb", "72", "2026-12-05T12:01:00Z");
  s = await makeStore();
  assert.deepEqual(
    s.favorites.map((f) => [f.category, f.fromUnit, f.toUnit]),
    [
      ["temperature", "c", "f"],
      ["length", "ftin", "cm"],
    ],
  );
  assert.equal(s.settings.sig, 9);
  assert.equal(s.settings.lang, "sk");
  assert.equal(s.settings.vibration, true, "untouched settings keep their defaults");
  assert.deepEqual(s.state.text, { length: "5|11" });
  assert.equal(s.recents.length, 3, "one recent conversion a pair");
  assert.deepEqual([s.recents[0].fromUnit, s.recents[0].input], ["kg", "72"]);
  const removed = await s.removeFavorite(s.favorite("temperature", "c", "f").id);
  assert.equal(s.favorites.length, 1);
  await s.restoreFavorite(removed);
  s = await makeStore();
  assert.equal(s.favorites[0].category, "temperature", "Undo puts the favourite back in its place");
  const cleared = await s.clearRecents();
  assert.equal(s.recents.length, 0);
  await s.restoreRecents(cleared);
  s = await makeStore();
  assert.equal(s.recents.length, 3);
}

await check("favourites, recent conversions, settings and state in a browser's storage", async () => {
  const storage = memoryStorage();
  await exercise(async () => {
    const s = new Store();
    await s.open({ storage, sample: false });
    return s;
  });
});

await check("favourites, recent conversions, settings and state in Zapli's store", async () => {
  const zapli = fakeZapli();
  await exercise(async () => {
    const s = new Store();
    await s.open({ zapli });
    return s;
  });
  assert.ok(zapli.kv.has("settings") && zapli.kv.has("state"));
  assert.equal(zapli.tables.favorite.length, 2);
});

await check("many recent conversions keep the newest twelve", async () => {
  const s = new Store();
  await s.open({ storage: memoryStorage(), sample: false });
  const cats = CATEGORIES.slice(0, 15);
  for (const [i, cat] of cats.entries()) {
    await s.touchRecent(
      cat.id,
      cat.units[0].id,
      cat.units[1].id,
      "1",
      `2026-12-05T10:${String(i).padStart(2, "0")}:00Z`,
    );
  }
  assert.equal(s.recents.length, MAX_RECENTS);
  assert.equal(s.recents[0].category, cats[14].id);
  assert.ok(!s.recents.some((r) => r.category === cats[0].id));
});

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`check-logic: ${failures.length} of ${checks + failures.length} checks failed`);
  process.exit(1);
}
console.log(
  `check-logic: ${checks} checks passed (${CATEGORIES.length} categories, ${counts.units} units, ` +
    `${counts.roundTrips} round trips, ${counts.nist} SP 811 factors, ${counts.reference} reference conversions)`,
);
