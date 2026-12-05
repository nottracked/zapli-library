// The everyday pairs of the phone's region, so the start screen offers them without hunting for a category: in the
// United States its own units against metric, in the United Kingdom miles, pints and stones, elsewhere metric
// against US units (recipes, tyre pressures and fuel figures from abroad).

import { unitOf } from "./units.mjs";

/** The region of a language tag ("en-US" → "US", "sk" → ""). */
export function regionOf(tag) {
  const parts = String(tag || "")
    .replace(/_/g, "-")
    .split("-");
  for (const part of parts.slice(1)) if (/^[A-Za-z]{2}$/.test(part)) return part.toUpperCase();
  return "";
}

/** Where US customary units are everyday units; the United Kingdom keeps a few imperial ones. */
const US_UNITS = new Set(["US", "LR", "MM", "PR", "GU", "AS", "VI", "MP", "UM"]);

/** "us", "uk" or "metric" for a language tag. */
export function systemOf(tag) {
  const region = regionOf(tag);
  if (US_UNITS.has(region)) return "us";
  if (region === "GB") return "uk";
  return "metric";
}

/** The start screen's pairs for each system: [category, from, to]. */
export const PAIRS = {
  us: [
    ["temperature", "f", "c"],
    ["length", "ftin", "cm"],
    ["length", "mi", "km"],
    ["mass", "lb", "kg"],
    ["mass", "oz", "g"],
    ["volume", "galus", "l"],
    ["cooking", "cupus", "ml"],
    ["speed", "mph", "kmh"],
    ["fuel", "mpgus", "l100"],
    ["length", "in", "cm"],
  ],
  uk: [
    ["temperature", "c", "f"],
    ["mass", "stlb", "kg"],
    ["length", "ftin", "cm"],
    ["length", "mi", "km"],
    ["speed", "mph", "kmh"],
    ["volume", "ptimp", "l"],
    ["fuel", "mpgimp", "l100"],
    ["mass", "lb", "kg"],
    ["cooking", "cupus", "ml"],
    ["mass", "oz", "g"],
  ],
  metric: [
    ["temperature", "c", "f"],
    ["length", "cm", "ftin"],
    ["length", "km", "mi"],
    ["mass", "kg", "lb"],
    ["mass", "g", "oz"],
    ["volume", "l", "galus"],
    ["cooking", "cupus", "ml"],
    ["speed", "kmh", "mph"],
    ["fuel", "l100", "mpgus"],
    ["length", "cm", "in"],
  ],
};

/** The first pair a category opens with where the user has not picked one: [from, to]. */
const FIRST = {
  metric: {},
  us: {
    length: ["ft", "m"],
    mass: ["lb", "kg"],
    temperature: ["f", "c"],
    volume: ["galus", "l"],
    area: ["ft2", "m2"],
    speed: ["mph", "kmh"],
    fuel: ["mpgus", "l100"],
    power: ["hp", "kw"],
    pressure: ["psi", "bar"],
    force: ["lbf", "n"],
    torque: ["lbfft", "nm"],
  },
  uk: {
    mass: ["stlb", "kg"],
    speed: ["mph", "kmh"],
    volume: ["ptimp", "l"],
    fuel: ["mpgimp", "l100"],
  },
};

export function firstPair(cat, system) {
  const pair = (FIRST[system] && FIRST[system][cat.id]) || cat.pair;
  return pair.every((id) => unitOf(cat.id, id)) ? pair : [cat.units[0].id, cat.units[1].id];
}

export function quickPairs(system) {
  return (PAIRS[system] || PAIRS.metric).filter(([c, a, b]) => unitOf(c, a) && unitOf(c, b));
}

/** The pair a kind opens with the first time: the region's everyday pair of that kind, else its first pair. */
export function openingPair(cat, system) {
  const everyday = quickPairs(system).find(([c]) => c === cat.id);
  return everyday ? [everyday[1], everyday[2]] : firstPair(cat, system);
}

/** The six kinds the start screen shows large, in the order the region reaches for them. */
const EVERYDAY_KINDS = {
  us: ["temperature", "length", "mass", "volume", "cooking", "speed"],
  uk: ["temperature", "mass", "length", "speed", "volume", "cooking"],
  metric: ["length", "mass", "temperature", "volume", "cooking", "speed"],
};

/** The other kinds, roughly from the most to the least used. */
const OTHER_KINDS = [
  "area",
  "time",
  "fuel",
  "data",
  "energy",
  "pressure",
  "power",
  "datarate",
  "angle",
  "force",
  "torque",
  "frequency",
];

/** The kinds in the start screen's order: {everyday: [ids], other: [ids]}. */
export function kindOrder(system) {
  return { everyday: EVERYDAY_KINDS[system] || EVERYDAY_KINDS.metric, other: OTHER_KINDS };
}
