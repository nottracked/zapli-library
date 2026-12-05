// Made-up favourites and recent conversions: the browser preview starts with them, and the listing's sample data is
// exactly these (dev/check-page.mjs compares them).

export function sampleFavorites() {
  return [
    { id: "f1", category: "temperature", fromUnit: "c", toUnit: "f", position: 1 },
    { id: "f2", category: "cooking", fromUnit: "cupus", toUnit: "ml", position: 2 },
    { id: "f3", category: "data", fromUnit: "gb", toUnit: "gib", position: 3 },
    { id: "f4", category: "pressure", fromUnit: "bar", toUnit: "psi", position: 4 },
  ];
}

export function sampleRecents() {
  return [
    { id: "r1", category: "length", fromUnit: "ftin", toUnit: "cm", input: "5|11", usedAt: "2026-12-05T09:40:00Z" },
    { id: "r2", category: "fuel", fromUnit: "mpgus", toUnit: "l100", input: "34", usedAt: "2026-12-05T08:15:00Z" },
    { id: "r3", category: "mass", fromUnit: "kg", toUnit: "stlb", input: "72.5", usedAt: "2026-12-04T19:05:00Z" },
    {
      id: "r4",
      category: "speed",
      fromUnit: "pacekm",
      toUnit: "pacemi",
      input: "5|30",
      usedAt: "2026-12-04T07:30:00Z",
    },
  ];
}
