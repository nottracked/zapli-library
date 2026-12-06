// Permanent upgrades of the ship, bought between runs with the shards runs bring home: never with money, and never
// behind a wait. Each has a few levels at rising costs; dev/check-economy proves them all within reach.

export const UPGRADES = [
  { key: "hull", costs: [120, 300, 650] },
  { key: "magnet", costs: [90, 240] },
  { key: "charge", costs: [140, 320, 600] },
  { key: "power", costs: [160, 480] },
  { key: "ward", costs: [260, 620] },
  { key: "wisp", costs: [420] },
  { key: "prospect", costs: [200, 520] },
];

export const UPGRADE_KEYS = UPGRADES.map((u) => u.key);
export const TOTAL_COST = UPGRADES.reduce((s, u) => s + u.costs.reduce((a, b) => a + b, 0), 0);

/** Levels cleaned up: every key, each a whole number within its range. */
export function normLevels(levels) {
  const out = {};
  for (const u of UPGRADES) {
    const v = levels && Number.isInteger(levels[u.key]) ? levels[u.key] : 0;
    out[u.key] = Math.max(0, Math.min(u.costs.length, v));
  }
  return out;
}

/** The cost of the next level of an upgrade, or null when it is complete. */
export function nextCost(levels, key) {
  const u = UPGRADES.find((x) => x.key === key);
  if (!u) return null;
  const lv = normLevels(levels)[key];
  return lv < u.costs.length ? u.costs[lv] : null;
}

/** Buys the next level: the new levels and bank, or null when it costs more than the bank or is complete. */
export function buy(levels, bank, key) {
  const cost = nextCost(levels, key);
  if (cost === null || cost > bank) return null;
  const next = normLevels(levels);
  next[key]++;
  return { levels: next, bank: bank - cost, cost };
}

/** What the levels do in a run. */
export function effects(levels) {
  const l = normLevels(levels);
  return {
    hull: l.hull,
    magnet: [44, 70, 96][l.magnet],
    home: [1.4, 0.9, 0.5][l.magnet],
    charge: 1 + 0.2 * l.charge,
    startLevel: 1 + l.power,
    startWard: l.ward >= 1,
    wardAfterBoss: l.ward >= 2,
    startWisps: l.wisp,
    shardMul: 1 + 0.1 * l.prospect,
  };
}
