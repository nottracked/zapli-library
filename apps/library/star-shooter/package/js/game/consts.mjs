// The fixed numbers of the game. The field is 360 × 640 units whatever the screen; the page scales it to fit. The
// game advances in fixed steps of 1/60 s, so the same seed and the same touches always give the same run.

export const W = 360;
export const H = 640;
export const DT = 1 / 60;

/** The ship: its hit box is a small circle at its centre, much smaller than the ship as drawn. */
export const SHIP_R = 3.5;
export const SHIP_SPEED = 820; // units a second toward the point the finger sets
export const SHIP_MIN_X = 14;
export const SHIP_MAX_X = W - 14;
export const SHIP_MIN_Y = 70;
export const SHIP_MAX_Y = H - 26;
export const SHIP_START = [W / 2, H - 110];

/** Seconds without harm after a hit, after a ward breaks and after the tide. */
export const INVULN_HIT = 1.6;
export const INVULN_WARD = 1.0;
export const INVULN_TIDE = 1.2;

/**
 * Fairness by construction: no enemy shot starts closer to the ship than MIN_FIRE_DIST, below FIRE_ZONE_Y or outside
 * the field, and none flies faster than MAX_SHOT_SPEED. A shot that would break a rule is not fired.
 */
export const MIN_FIRE_DIST = 120;
export const FIRE_ZONE_Y = 0.62 * H;
export const MAX_SHOT_SPEED = 230;
/** A light lane warns at least this long before it burns, and lanes burning at once cover at most LANE_MAX_COVER. */
export const LANE_MIN_WARN = 0.8;
export const LANE_MAX_COVER = 0.5 * W;
/** A wall of shots always leaves a gap at least this wide, and moves its gap at most WALL_MAX_SHIFT a wall. */
export const WALL_MIN_HOLE = 64;
export const WALL_MAX_SHIFT = 90;
/** A current pushes the ship at most this fast, far below its own speed. */
export const CURRENT_MAX = 60;
/** Bosses stay in the upper part of the field: no part below this line. */
export const BOSS_FLOOR = 0.5 * H;

/** The most of each kind of object at once. The pools never grow past these. */
export const BUDGET = { enemies: 48, shots: 360, bolts: 180, pickups: 80, rocks: 10, lanes: 6, currents: 3 };

export const DIFFS = {
  easy: { shot: 0.8, rate: 0.7, hp: 0.75, hull: 5, score: 0.8, shards: 0.8, mend: 1 },
  normal: { shot: 1, rate: 1, hp: 1, hull: 3, score: 1, shards: 1, mend: 0 },
  hard: { shot: 1.15, rate: 1.25, hp: 1.25, hull: 3, score: 1.4, shards: 1.3, mend: 0 },
};
export const DIFF_KEYS = ["easy", "normal", "hard"];

/** Weapons and their most level within a run. */
export const WEAPONS = ["needle", "fan", "lance", "seeker"];
export const MAX_LEVEL = 5;
export const MAX_WISPS = 2;
export const TIDE_FULL = 100;

/** Seconds of the screens between the parts of a sector. */
export const INTRO_TIME = 2.2;
export const WARN_TIME = 2.6;
export const BOSS_ENTER = 2.4;
export const OUTRO_TIME = 3.4;
