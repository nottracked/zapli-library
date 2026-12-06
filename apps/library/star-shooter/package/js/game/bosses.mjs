// The five great creatures that guard the sectors, as data: their parts (circles round the body's centre, each with a
// damage factor: plates take less, the glowing heart more), how they move in each phase and what they fire. A phase
// ends when the health falls to `until` of its whole; parts with `breakAt` break off when that phase begins. Parts
// with `lag` follow the body's own track a moment behind (a serpent's coils).
//
// Movement keeps every part on the field and above BOSS_FLOOR (dev/check-waves proves it). Patterns: aimed, ring,
// spiral, down (as creatures fire), wall (a row of shots with a gap), lane (a column of light that warns, then burns)
// and spawn (a group of small creatures).

import { W, H } from "./consts.mjs";

const TAU = Math.PI * 2;

/** The body's centre `t` seconds into a phase's movement; every movement starts at (W/2, y). */
export function bossMove(m, t, y) {
  const w = TAU / m.per;
  // A pendulum: side to side, dipping at the ends.
  if (m.kind === "sway") return [W / 2 + m.ax * Math.sin(w * t), y + m.ay * 0.5 * (1 - Math.cos(2 * w * t))];
  // A figure of eight: up on one side, down on the other.
  return [W / 2 + m.ax * Math.sin(w * t), y + m.ay * Math.sin(2 * w * t)];
}

const seg = (i, n, breakAt) => ({
  id: `seg${i}`,
  x: 0,
  y: 0,
  r: 18 - i * 0.8,
  mult: 0.7,
  look: i === n ? "wyrmtail" : "wyrmseg",
  lag: i * 0.13,
  breakAt,
});

export const BOSSES = {
  bellmother: {
    hp: 400,
    y: 150,
    score: 12000,
    shards: 60,
    parts: [
      { id: "bell", x: 0, y: -6, r: 50, mult: 0.7, look: "bell" },
      { id: "core", x: 0, y: 8, r: 17, mult: 1.5, look: "bellcore" },
      { id: "lobeL", x: -46, y: 34, r: 14, mult: 1, look: "lobe", breakAt: 1 },
      { id: "lobeR", x: 46, y: 34, r: 14, mult: 1, look: "lobe", breakAt: 1 },
    ],
    phases: [
      {
        until: 0.62,
        move: { kind: "sway", ax: 90, ay: 12, per: 7 },
        patterns: [
          { p: "ring", from: "core", every: 1.8, first: 1.0, n: 12, v: 98, turn: 0.13, look: "orb" },
          { p: "aimed", from: "lobeL", every: 2.4, first: 1.6, n: 1, spread: 0, v: 130, look: "needle" },
          { p: "aimed", from: "lobeR", every: 2.4, first: 2.8, n: 1, spread: 0, v: 130, look: "needle" },
        ],
      },
      {
        until: 0.28,
        move: { kind: "sway", ax: 110, ay: 14, per: 6 },
        patterns: [
          { p: "ring", from: "core", every: 1.6, first: 0.8, n: 14, v: 102, turn: 0.11, look: "orb" },
          { p: "aimed", from: "core", every: 2.0, first: 1.6, n: 3, spread: 0.5, v: 132, look: "needle" },
          { p: "spawn", every: 7, first: 3, e: "glintfin", n: 5 },
        ],
      },
      {
        until: 0,
        move: { kind: "eight", ax: 70, ay: 24, per: 8 },
        patterns: [
          { p: "spiral", from: "core", every: 0.22, first: 0.8, arms: 3, v: 94, turn: 0.23, look: "orb" },
          { p: "aimed", from: "core", every: 2.6, first: 2.0, n: 5, spread: 0.9, v: 118, look: "needle" },
        ],
      },
    ],
  },
  coilwyrm: {
    hp: 820,
    y: 160,
    score: 18000,
    shards: 80,
    parts: [
      { id: "head", x: 0, y: 0, r: 20, mult: 1.3, look: "wyrmhead" },
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => seg(i, 8, i >= 7 ? 1 : i >= 5 ? 2 : undefined)),
    ],
    phases: [
      {
        until: 0.65,
        move: { kind: "eight", ax: 105, ay: 60, per: 9 },
        patterns: [
          { p: "aimed", from: "head", every: 1.4, first: 1.0, n: 3, spread: 0.4, v: 128, look: "needle" },
          { p: "down", from: "seg4", every: 2.1, first: 1.8, n: 3, spread: 0.6, v: 108, look: "orb" },
        ],
      },
      {
        until: 0.3,
        move: { kind: "eight", ax: 110, ay: 64, per: 8 },
        patterns: [
          { p: "aimed", from: "head", every: 1.2, first: 0.8, n: 3, spread: 0.42, v: 130, look: "needle" },
          { p: "ring", from: "seg2", every: 2.5, first: 1.6, n: 10, v: 94, turn: 0.2, look: "orb" },
          { p: "lane", every: 4.6, first: 2.4, w: 40, warn: 1.0, live: 0.6, aim: "ship" },
        ],
      },
      {
        until: 0,
        move: { kind: "eight", ax: 100, ay: 56, per: 7 },
        patterns: [
          { p: "ring", from: "head", every: 1.3, first: 0.8, n: 12, v: 106, turn: 0.2, look: "orb" },
          { p: "aimed", from: "head", every: 1.7, first: 1.4, n: 5, spread: 0.8, v: 124, look: "needle" },
        ],
      },
    ],
  },
  warden: {
    hp: 860,
    y: 140,
    score: 24000,
    shards: 100,
    parts: [
      { id: "mass", x: 0, y: -4, r: 62, mult: 0.4, look: "reef" },
      { id: "maw", x: 0, y: 30, r: 20, mult: 1.5, look: "maw" },
      { id: "budL", x: -58, y: 22, r: 16, mult: 1.2, look: "bud", breakAt: 1 },
      { id: "budR", x: 58, y: 22, r: 16, mult: 1.2, look: "bud", breakAt: 1 },
      { id: "budC", x: 0, y: -34, r: 15, mult: 1.2, look: "bud", breakAt: 1 },
      { id: "spireL", x: -38, y: -52, r: 12, mult: 0.9, look: "spire", breakAt: 2 },
      { id: "spireR", x: 38, y: -52, r: 12, mult: 0.9, look: "spire", breakAt: 2 },
    ],
    phases: [
      {
        until: 0.6,
        move: { kind: "sway", ax: 50, ay: 8, per: 10 },
        patterns: [
          { p: "ring", from: "budL", every: 2.1, first: 1.0, n: 8, v: 94, turn: 0.2, look: "needle" },
          { p: "ring", from: "budR", every: 2.1, first: 2.0, n: 8, v: 94, turn: -0.2, look: "needle" },
          {
            p: "aimed",
            from: "budC",
            every: 1.8,
            first: 1.4,
            n: 1,
            spread: 0,
            v: 150,
            burst: 3,
            burstGap: 0.15,
            look: "orb",
          },
        ],
      },
      {
        until: 0.28,
        move: { kind: "sway", ax: 40, ay: 6, per: 9 },
        patterns: [
          { p: "wall", from: "maw", every: 2.3, first: 1.0, v: 84, hole: 76, step: 22, look: "orb" },
          { p: "aimed", from: "maw", every: 2.1, first: 1.8, n: 3, spread: 0.3, v: 138, look: "needle" },
        ],
      },
      {
        until: 0,
        move: { kind: "sway", ax: 60, ay: 8, per: 8 },
        patterns: [
          { p: "lane", every: 2.8, first: 1.2, w: 42, warn: 1.0, live: 0.6, aim: "ship" },
          { p: "spiral", from: "maw", every: 0.24, first: 0.6, arms: 2, v: 98, turn: 0.31, look: "orb" },
        ],
      },
    ],
  },
  lanternmaw: {
    hp: 1100,
    y: 150,
    score: 30000,
    shards: 120,
    parts: [
      { id: "head", x: 0, y: 0, r: 54, mult: 0.5, look: "mawhead" },
      { id: "lure", x: 0, y: -84, r: 14, mult: 1.6, look: "lure" },
      { id: "jaw", x: 0, y: 42, r: 22, mult: 0.9, look: "jaw", breakAt: 2 },
      { id: "finL", x: -56, y: 8, r: 14, mult: 0.8, look: "fin", breakAt: 1 },
      { id: "finR", x: 56, y: 8, r: 14, mult: 0.8, look: "fin", breakAt: 1 },
    ],
    phases: [
      {
        until: 0.62,
        move: { kind: "sway", ax: 80, ay: 10, per: 8 },
        patterns: [
          {
            p: "aimed",
            from: "lure",
            every: 1.6,
            first: 1.0,
            n: 1,
            spread: 0,
            v: 148,
            burst: 5,
            burstGap: 0.1,
            look: "needle",
          },
          { p: "down", from: "finL", every: 2.5, first: 1.6, n: 4, spread: 0.8, v: 108, look: "orb" },
          { p: "down", from: "finR", every: 2.5, first: 2.8, n: 4, spread: 0.8, v: 108, look: "orb" },
        ],
      },
      {
        until: 0.3,
        move: { kind: "sway", ax: 90, ay: 12, per: 7 },
        patterns: [
          { p: "lane", every: 3.2, first: 1.4, w: 40, warn: 1.0, live: 0.6, aim: "ship" },
          { p: "ring", from: "lure", every: 1.9, first: 0.9, n: 16, v: 94, turn: 0.1, look: "orb" },
        ],
      },
      {
        until: 0,
        move: { kind: "eight", ax: 70, ay: 22, per: 9 },
        patterns: [
          { p: "spiral", from: "lure", every: 0.3, first: 0.6, arms: 4, v: 98, turn: 0.18, look: "orb" },
          { p: "aimed", from: "head", every: 2.1, first: 1.6, n: 7, spread: 1.0, v: 122, look: "needle" },
        ],
      },
    ],
  },
  leviathan: {
    hp: 1450,
    y: 156,
    score: 40000,
    shards: 160,
    parts: [
      { id: "skull", x: 0, y: 34, r: 32, mult: 0.7, look: "skull" },
      { id: "heart", x: 0, y: -14, r: 18, mult: 1.6, look: "heart" },
      { id: "ribL1", x: -50, y: -6, r: 17, mult: 0.9, look: "rib", breakAt: 1 },
      { id: "ribR1", x: 50, y: -6, r: 17, mult: 0.9, look: "rib", breakAt: 1 },
      { id: "ribL2", x: -42, y: -46, r: 15, mult: 0.9, look: "rib", breakAt: 2 },
      { id: "ribR2", x: 42, y: -46, r: 15, mult: 0.9, look: "rib", breakAt: 2 },
      { id: "tail", x: 0, y: -82, r: 15, mult: 0.8, look: "vert", breakAt: 3 },
    ],
    phases: [
      {
        until: 0.72,
        move: { kind: "eight", ax: 60, ay: 18, per: 12 },
        patterns: [
          { p: "down", from: "ribL1", every: 1.9, first: 1.0, n: 3, spread: 0.5, v: 112, look: "orb" },
          { p: "down", from: "ribR1", every: 1.9, first: 1.9, n: 3, spread: 0.5, v: 112, look: "orb" },
          { p: "aimed", from: "skull", every: 2.3, first: 1.5, n: 3, spread: 0.4, v: 138, look: "needle" },
        ],
      },
      {
        until: 0.46,
        move: { kind: "sway", ax: 70, ay: 10, per: 10 },
        patterns: [
          { p: "wall", from: "skull", every: 2.1, first: 1.0, v: 88, hole: 74, step: 22, look: "orb" },
          { p: "ring", from: "ribL2", every: 2.4, first: 1.4, n: 10, v: 92, turn: 0.17, look: "needle" },
          { p: "ring", from: "ribR2", every: 2.4, first: 2.6, n: 10, v: 92, turn: -0.17, look: "needle" },
        ],
      },
      {
        until: 0.2,
        move: { kind: "eight", ax: 70, ay: 20, per: 10 },
        patterns: [
          { p: "spiral", from: "heart", every: 0.22, first: 0.8, arms: 3, v: 96, turn: 0.21, look: "orb" },
          { p: "lane", every: 3.4, first: 2.0, w: 40, warn: 1.0, live: 0.6, aim: "ship" },
        ],
      },
      {
        until: 0,
        move: { kind: "sway", ax: 80, ay: 12, per: 7 },
        patterns: [
          { p: "ring", from: "heart", every: 1.1, first: 0.8, n: 16, v: 102, turn: 0.09, look: "orb" },
          { p: "aimed", from: "skull", every: 1.8, first: 1.4, n: 5, spread: 0.9, v: 128, look: "needle" },
        ],
      },
    ],
  },
};

export const BOSS_KEYS = Object.keys(BOSSES);
