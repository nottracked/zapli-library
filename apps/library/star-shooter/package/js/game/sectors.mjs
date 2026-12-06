// The campaign: five sectors of the void sea, each a list of waves and a boss. A wave is groups of creatures (who,
// how many, how far apart in time, which flight path) and hazards, each at a time within the wave. The next wave
// comes `next` seconds after this one started, or sooner once this one is gone. A wave cleared to the last creature
// leaves its `reward`. Positions are fractions of the field (x of its width, y of its height; y below 0 is above it).
// dev/check-waves.mjs proves every spawn inside the entry band and every wave finished in time.

const g = (e, n, gap, path, p, at = 0) => ({ e, n, gap, path, p, at });

// Group makers.
const school = (e, n, x, dir, at = 0, depth = 200) =>
  g(e, n, 0.26, "swoop", { x, y: -0.05, v: 190, depth, R: 80, turn: Math.PI * 0.9, dir }, at);
const column = (e, n, x, v = 150, at = 0, gap = 0.45) => g(e, n, gap, "dive", { x, y: -0.05, v }, at);
const weave = (e, n, x, at = 0, amp = 60, v = 90) => g(e, n, 0.6, "sine", { x, y: -0.05, v, amp, per: 3.2 }, at);
const hover = (e, xs, stop, hold, at = 0, sway = 26, out = 70) =>
  xs.map((x, i) => g(e, 1, 0, "hover", { x, y: -0.06, stop, hold, sway, per: 4, tin: 1.8, out }, at + i * 0.35));
const cross = (e, n, y, dir, at = 0, v = 150) =>
  g(e, n, 0.32, "cross", { x: dir > 0 ? -0.06 : 1.06, y, v, dir, amp: 14, per: 2.6 }, at);
const zig = (e, n, x, dir, at = 0) => g(e, n, 0.5, "zig", { x, y: -0.05, v: 110, amp: 120, per: 2.4, dir }, at);
const rock = (at, x, r, v, vx = 0) => ({ k: "rock", at, x, y: -0.06, r, v, vx });
const lane = (at, x, w = 44) => ({ k: "lane", at, x, w, warn: 1.1, live: 0.6 });
const current = (at, y0, y1, fx, dur) => ({ k: "current", at, y0, y1, fx, dur });

const wave = (groups, next, reward = null, haz = []) => ({ groups: groups.flat(), next, reward, haz });

export const SECTORS = [
  {
    key: "shallows",
    boss: "bellmother",
    waves: [
      wave([school("glintfin", 6, 0.22, 1)], 4.2),
      wave([school("glintfin", 6, 0.78, -1)], 4.2),
      wave([hover("jelly", [0.22, 0.5, 0.78], 0.22, 5.5)], 8, "weapon"),
      wave([weave("glintfin", 5, 0.3), weave("glintfin", 5, 0.7, 0.3)], 5, null, [rock(1.5, 0.15, 20, 70)]),
      wave(
        [hover("puffball", [0.5], 0.24, 6), school("glintfin", 5, 0.15, 1, 1.5), school("glintfin", 5, 0.85, -1, 3)],
        8,
        "ward",
      ),
      wave([weave("jelly", 4, 0.5, 0, 90, 70)], 7, null, [rock(2, 0.8, 26, 60, -8)]),
      wave([cross("glintfin", 6, 0.16, 1), cross("glintfin", 6, 0.3, -1, 1.2)], 5),
      wave([hover("puffball", [0.25, 0.75], 0.2, 6), hover("jelly", [0.5], 0.32, 5, 1.2)], 9, "weapon"),
      wave(
        [column("glintfin", 4, 0.2, 170), column("glintfin", 4, 0.8, 170, 0.6), column("glintfin", 4, 0.5, 170, 1.2)],
        5,
      ),
      wave([hover("jelly", [0.15, 0.85], 0.28, 5), weave("glintfin", 6, 0.5, 0.5, 100, 110)], 7, "mend"),
      wave(
        [school("glintfin", 6, 0.25, 1), school("glintfin", 6, 0.75, -1, 0.4), hover("puffball", [0.5], 0.18, 5, 1.6)],
        9,
        "charge",
      ),
    ],
  },
  {
    key: "kelp",
    boss: "coilwyrm",
    waves: [
      wave([weave("eel", 3, 0.3, 0, 70, 80)], 5),
      wave([weave("eel", 3, 0.7, 0, 70, 80), school("glintfin", 6, 0.2, 1, 1)], 6, "weapon"),
      wave([hover("sporepod", [0.3, 0.7], 0.3, 3.5)], 6),
      wave([zig("glintfin", 6, 0.15, 1), zig("glintfin", 6, 0.85, -1, 0.8)], 6, null, [current(0, 0.35, 0.6, 40, 6)]),
      wave([hover("jelly", [0.2, 0.5, 0.8], 0.2, 5), weave("eel", 2, 0.5, 1.5)], 8, "ward"),
      wave(
        [
          column("sporepod", 3, 0.5, 70, 0, 1.2),
          school("glintfin", 6, 0.15, 1, 1),
          school("glintfin", 6, 0.85, -1, 2.2),
        ],
        7,
      ),
      wave([cross("eel", 3, 0.2, 1, 0, 110), cross("eel", 3, 0.34, -1, 1.6, 110)], 6, "weapon", [lane(3.5, 0.5)]),
      wave([hover("puffball", [0.3, 0.7], 0.22, 6), hover("sporepod", [0.5], 0.35, 3, 2)], 8, null, [
        current(1, 0.4, 0.65, -40, 6),
      ]),
      wave([weave("eel", 4, 0.25, 0, 60, 95), weave("eel", 4, 0.75, 0.3, 60, 95)], 7, "mend"),
      wave(
        [school("glintfin", 7, 0.2, 1), school("glintfin", 7, 0.8, -1, 0.4), hover("jelly", [0.35, 0.65], 0.2, 5, 1)],
        9,
        "charge",
      ),
      wave([hover("sporepod", [0.2, 0.5, 0.8], 0.26, 3), weave("eel", 3, 0.5, 2)], 8, "wisp"),
    ],
  },
  {
    key: "coral",
    boss: "warden",
    waves: [
      wave([hover("thornback", [0.5], 0.22, 6), school("glintfin", 6, 0.2, 1, 0.8)], 7, null, [
        rock(2, 0.85, 24, 80, -10),
      ]),
      wave([hover("shellback", [0.3, 0.7], 0.18, 6)], 8, "weapon", [rock(1, 0.1, 18, 90, 6)]),
      wave([weave("eel", 3, 0.5, 0, 90, 90), cross("glintfin", 6, 0.2, 1, 1)], 6, null, [rock(0.5, 0.6, 30, 55)]),
      wave([hover("thornback", [0.2, 0.8], 0.2, 6), hover("jelly", [0.5], 0.3, 5, 1)], 9, "ward"),
      wave(
        [column("glintfin", 5, 0.3, 180), column("glintfin", 5, 0.7, 180, 0.4), hover("shellback", [0.5], 0.16, 5, 1)],
        8,
        null,
        [rock(2.5, 0.25, 22, 85, 10)],
      ),
      wave([hover("puffball", [0.2, 0.8], 0.24, 5), hover("thornback", [0.5], 0.16, 5, 1.2)], 9, "weapon", [
        rock(1, 0.5, 28, 60),
      ]),
      wave([zig("glintfin", 6, 0.1, 1), zig("glintfin", 6, 0.9, -1, 0.6), weave("eel", 2, 0.5, 1.4)], 7, null, [
        rock(3, 0.4, 20, 100, -12),
      ]),
      wave([hover("shellback", [0.25, 0.75], 0.2, 6), school("glintfin", 6, 0.5, 1, 1.5)], 9, "mend"),
      wave([hover("thornback", [0.3, 0.7], 0.18, 6), hover("sporepod", [0.5], 0.32, 3, 2)], 9, "charge", [
        rock(4, 0.9, 24, 70, -6),
      ]),
      wave(
        [school("glintfin", 7, 0.2, 1), school("glintfin", 7, 0.8, -1, 0.5), hover("shellback", [0.5], 0.2, 5, 1.6)],
        9,
        "wisp",
      ),
    ],
  },
  {
    key: "trench",
    boss: "lanternmaw",
    waves: [
      wave([school("veilray", 3, 0.25, 1, 0, 160), school("veilray", 3, 0.75, -1, 1.2, 160)], 7),
      wave([hover("lampjaw", [0.5], 0.2, 6), weave("eel", 2, 0.2, 1), weave("eel", 2, 0.8, 1.5)], 8, "weapon", [
        lane(3, 0.15),
        lane(5, 0.85),
      ]),
      wave([cross("veilray", 4, 0.18, 1, 0, 130), cross("veilray", 4, 0.3, -1, 1.5, 130)], 7, null, [
        current(0, 0.4, 0.62, 45, 7),
      ]),
      wave([hover("lampjaw", [0.25, 0.75], 0.18, 6), school("glintfin", 6, 0.5, -1, 1)], 9, "ward", [lane(4, 0.5)]),
      wave([school("veilray", 4, 0.2, 1), hover("thornback", [0.7], 0.2, 5, 1)], 8, null, [
        current(1, 0.45, 0.65, -45, 6),
      ]),
      wave([hover("jelly", [0.15, 0.4, 0.6, 0.85], 0.22, 5), school("veilray", 3, 0.5, 1, 2)], 9, "weapon", [
        lane(5, 0.3),
        lane(6.2, 0.7),
      ]),
      wave(
        [weave("eel", 3, 0.3, 0, 70, 100), weave("eel", 3, 0.7, 0.4, 70, 100), hover("lampjaw", [0.5], 0.16, 5, 1.6)],
        9,
        "mend",
      ),
      wave([cross("veilray", 5, 0.2, 1, 0, 140), cross("veilray", 5, 0.34, -1, 1, 140)], 7, null, [lane(3.6, 0.5)]),
      wave([hover("lampjaw", [0.2, 0.8], 0.2, 6), hover("shellback", [0.5], 0.26, 5, 1.2)], 10, "charge"),
      wave(
        [school("veilray", 4, 0.2, 1), school("veilray", 4, 0.8, -1, 0.6), school("glintfin", 8, 0.5, 1, 1.4)],
        8,
        "wisp",
      ),
    ],
  },
  {
    key: "hollow",
    boss: "leviathan",
    waves: [
      wave([column("ribling", 5, 0.25, 200), column("ribling", 5, 0.75, 200, 0.5)], 5),
      wave([zig("siphon", 1, 0.3, 1), school("ribling", 6, 0.8, -1, 0.8, 220)], 7, "weapon", [rock(2, 0.6, 26, 80)]),
      wave([hover("siphon", [0.5], 0.2, 5), cross("ribling", 6, 0.22, 1, 1, 170)], 8, null, [
        lane(4, 0.2),
        lane(4, 0.8),
      ]),
      wave([hover("lampjaw", [0.25], 0.2, 5), hover("thornback", [0.75], 0.2, 5, 0.6)], 9, "ward", [
        rock(1, 0.5, 30, 60),
      ]),
      wave(
        [column("ribling", 6, 0.15, 210), column("ribling", 6, 0.5, 210, 0.3), column("ribling", 6, 0.85, 210, 0.6)],
        6,
        null,
        [current(0, 0.35, 0.6, 50, 6)],
      ),
      wave([hover("siphon", [0.3, 0.7], 0.18, 5), school("veilray", 3, 0.5, 1, 1.5)], 9, "weapon"),
      wave([hover("sporepod", [0.2, 0.5, 0.8], 0.28, 3), weave("eel", 3, 0.5, 1.8, 80, 100)], 8, "mend", [
        lane(5, 0.5),
      ]),
      wave([hover("shellback", [0.2, 0.8], 0.2, 6), zig("ribling", 6, 0.5, 1, 1)], 9, null, [rock(2, 0.35, 24, 90, 8)]),
      wave([hover("siphon", [0.5], 0.16, 6), hover("puffball", [0.2, 0.8], 0.26, 5, 1)], 10, "charge", [
        current(2, 0.4, 0.62, -50, 6),
      ]),
      wave(
        [
          school("ribling", 8, 0.2, 1, 0, 220),
          school("ribling", 8, 0.8, -1, 0.5, 220),
          hover("lampjaw", [0.5], 0.18, 5, 1.5),
        ],
        9,
        "wisp",
      ),
    ],
  },
];

export const SECTOR_KEYS = SECTORS.map((s) => s.key);
export const REWARDS = ["weapon", "ward", "wisp", "mend", "charge"];
