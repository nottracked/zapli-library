// The game's colours: snake skins, board themes (each in light and dark) and the colours of the arena's computer
// snakes. All chosen for this game: warm, garden-like, readable at a glance on a phone.

/** Skins: base, dark (outline), light (highlight), mark (pattern) colours and the pattern; `hue` skins shift along. */
export const SKIN_LOOK = {
  meadow: { base: "#5fae3e", dark: "#2e6a1f", light: "#b9e88a", mark: "#e7f08a", pattern: "stripe", eye: "#2a1d0e" },
  moss: { base: "#7a8b3a", dark: "#3f4a17", light: "#c8d37a", mark: "#4b5520", pattern: "bands", eye: "#24200d" },
  coral: { base: "#f07a5c", dark: "#9c3b27", light: "#ffd0bd", mark: "#fff1df", pattern: "bands", eye: "#3a1408" },
  saffron: { base: "#f2b33d", dark: "#9a6312", light: "#ffe7a6", mark: "#7a4a12", pattern: "diamond", eye: "#2e1b05" },
  ink: { base: "#3c3f8f", dark: "#1a1c4a", light: "#8f94e8", mark: "#e8ecff", pattern: "spots", eye: "#0c0c22" },
  ember: { base: "#d9442b", dark: "#6e1a0f", light: "#ffa07a", mark: "#2b1612", pattern: "bands", eye: "#1c0703" },
  tide: { base: "#2b9bb0", dark: "#11515e", light: "#9be6f2", mark: "#f1fbff", pattern: "bands", eye: "#062a31" },
  sunset: {
    base: "#f08a3c",
    dark: "#7a2c3a",
    light: "#ffd0a0",
    mark: "#ffe6b8",
    pattern: "stripe",
    eye: "#2a0c10",
    hue: [28, 330],
  },
  opal: {
    base: "#e9e4f2",
    dark: "#8a84a6",
    light: "#ffffff",
    mark: "#bfe6ff",
    pattern: "spots",
    eye: "#2a2440",
    hue: [200, 320],
    pale: true,
  },
  aurora: {
    base: "#3fc59a",
    dark: "#164f45",
    light: "#b6ffe6",
    mark: "#e8fff6",
    pattern: "stripe",
    eye: "#08201c",
    hue: [150, 270],
  },
};

/** The computer snakes' skins, one per snake in the arena (never the player's chosen look). */
export const BOT_LOOKS = [
  { base: "#c0587e", dark: "#5e1f38", light: "#f4b2c9", mark: "#ffe1ec", pattern: "bands", eye: "#2b0a17" },
  { base: "#6d7fd6", dark: "#2c3576", light: "#c3ccff", mark: "#eef0ff", pattern: "spots", eye: "#11163a" },
  { base: "#d08a2e", dark: "#6b410d", light: "#ffd59a", mark: "#5a3409", pattern: "diamond", eye: "#2a1904" },
  { base: "#8a5cc4", dark: "#3e2163", light: "#d6bdf7", mark: "#f4ebff", pattern: "stripe", eye: "#1c0d30" },
  { base: "#3d9e7f", dark: "#154a3a", light: "#9fe8cf", mark: "#e6fff6", pattern: "bands", eye: "#06231a" },
  { base: "#b8b04a", dark: "#5a5516", light: "#eee996", mark: "#5c5818", pattern: "spots", eye: "#26240a" },
  { base: "#d0644a", dark: "#6a2416", light: "#ffbca8", mark: "#fff0e8", pattern: "stripe", eye: "#2b0c05" },
];

/** Board themes: two cell tones, the frame, walls (face and top), and the backdrop's two tones; light and dark. */
export const BOARD_LOOK = {
  garden: {
    light: {
      a: "#e8efce",
      b: "#dde8bf",
      frame: "#86a865",
      wall: "#8f8a7d",
      wallTop: "#c9c3b4",
      bg1: "#eef6e4",
      bg2: "#d4e8bf",
      glow: "#ffffff",
    },
    dark: {
      a: "#1f3326",
      b: "#1b2e22",
      frame: "#0f1d14",
      wall: "#4a4f55",
      wallTop: "#7c838b",
      bg1: "#132119",
      bg2: "#0b140f",
      glow: "#9fe0a0",
    },
  },
  pond: {
    light: {
      a: "#bfe4e0",
      b: "#b1dcd7",
      frame: "#4f9a94",
      wall: "#6f8f7a",
      wallTop: "#a9cbb2",
      bg1: "#e6f6f4",
      bg2: "#c3e6e2",
      glow: "#ffffff",
    },
    dark: {
      a: "#16323a",
      b: "#122c33",
      frame: "#08191e",
      wall: "#3c5a52",
      wallTop: "#6f988b",
      bg1: "#0f2329",
      bg2: "#081418",
      glow: "#8fe3f0",
    },
  },
  dunes: {
    light: {
      a: "#f3dfb3",
      b: "#ecd3a1",
      frame: "#c49a5a",
      wall: "#b0774a",
      wallTop: "#dca878",
      bg1: "#fbf1da",
      bg2: "#f0dcb0",
      glow: "#fff8e8",
    },
    dark: {
      a: "#3a2e1d",
      b: "#33281a",
      frame: "#1c150c",
      wall: "#6b4a30",
      wallTop: "#a07650",
      bg1: "#241c12",
      bg2: "#150f09",
      glow: "#ffd28a",
    },
  },
  frost: {
    light: {
      a: "#e3eef8",
      b: "#d6e5f3",
      frame: "#8fb0cf",
      wall: "#8ea4bd",
      wallTop: "#d0e0f2",
      bg1: "#f4f8fc",
      bg2: "#dbe8f5",
      glow: "#ffffff",
    },
    dark: {
      a: "#1b2738",
      b: "#172232",
      frame: "#0b1220",
      wall: "#46597a",
      wallTop: "#8ba3c8",
      bg1: "#111a28",
      bg2: "#090f19",
      glow: "#bfe0ff",
    },
  },
  dusk: {
    light: {
      a: "#e6dcf3",
      b: "#dcd0ee",
      frame: "#9b86c2",
      wall: "#8a7aa8",
      wallTop: "#c9bde0",
      bg1: "#f6f1fb",
      bg2: "#e3d6f2",
      glow: "#ffffff",
    },
    dark: {
      a: "#261d38",
      b: "#211932",
      frame: "#120c1e",
      wall: "#54467a",
      wallTop: "#8d7cbf",
      bg1: "#1a1328",
      bg2: "#0e0a17",
      glow: "#e0c8ff",
    },
  },
  canyon: {
    light: {
      a: "#f1d2bd",
      b: "#ebc5ad",
      frame: "#b86f4c",
      wall: "#a2553a",
      wallTop: "#d98e6a",
      bg1: "#fbeee4",
      bg2: "#efd0bb",
      glow: "#fff4ea",
    },
    dark: {
      a: "#3a2219",
      b: "#331d15",
      frame: "#1d0f0a",
      wall: "#7a3a26",
      wallTop: "#b8684a",
      bg1: "#26150f",
      bg2: "#150b07",
      glow: "#ffb48a",
    },
  },
};

export const FOOD_LOOK = {
  plum: { a: "#9b4fd1", b: "#5b2190", leaf: "#58a83b" },
  honey: { a: "#ffc93d", b: "#d98a0a", leaf: "#fff1b0" },
  morsel: { a: "#ffd6e6", b: "#c0587e", leaf: "#ffffff" },
};

export const KEY_LOOK = { gold: { a: "#ffd24a", b: "#b07d0c" }, blue: { a: "#6fc3ff", b: "#1f6fb0" } };

/** A skin's colours at a point along the body (t: 0 at the head, 1 at the tail), for the skins whose hue drifts. */
export function skinAt(look, t) {
  if (!look.hue) return look;
  const [h0, h1] = look.hue;
  let d = h1 - h0;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  const h = (h0 + d * t + 360) % 360;
  const s = look.pale ? 45 : 70;
  const l = look.pale ? 84 : 52;
  return {
    ...look,
    base: `hsl(${h} ${s}% ${l}%)`,
    dark: `hsl(${h} ${s}% ${look.pale ? 52 : 26}%)`,
    light: `hsl(${h} ${s}% ${look.pale ? 96 : 80}%)`,
  };
}
