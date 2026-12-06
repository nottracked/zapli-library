// Every picture of the game, drawn with canvas paths when the app runs: the skiff, its wisps, the creatures of the
// void sea, the five great creatures' parts, shots, finds and rocks. Each is painted once at the screen's scale into
// a small canvas (with its glow baked in), and the renderer stamps it. Light falls from the upper left everywhere.

const TAU = Math.PI * 2;

/** The colours of enemy shots: a white core, a coloured rim, a dark edge that reads on any background. */
export const SHOT_LOOK = {
  orb: { rim: "#ff3d8b", glow: "255,61,139" },
  needle: { rim: "#ff8a1f", glow: "255,138,31" },
  spore: { rim: "#c6ff3a", glow: "198,255,58" },
};

/** Colours of finds and particles, by name: [r, g, b]. */
export const COLOURS = {
  cyan: [95, 242, 255],
  teal: [63, 215, 168],
  amber: [255, 196, 92],
  pink: [255, 90, 160],
  violet: [190, 140, 255],
  lime: [198, 255, 58],
  white: [255, 255, 255],
  orange: [255, 138, 31],
  red: [255, 80, 70],
  blue: [110, 170, 255],
  bone: [240, 226, 200],
  coral: [255, 130, 150],
};

export const WEAPON_COLOUR = { needle: "cyan", fan: "amber", lance: "violet", seeker: "lime" };
export const FIND_COLOUR = { shard: "cyan", ward: "blue", wisp: "white", mend: "pink", charge: "teal" };

const rgba = (c, a) => `rgba(${COLOURS[c] ? COLOURS[c].join(",") : c},${a})`;

function radial(ctx, x, y, r, stops) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}
function lin(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}
function glow(ctx, x, y, r, rgb, a) {
  ctx.fillStyle = radial(ctx, x, y, r, [
    [0, `rgba(${rgb},${a})`],
    [0.4, `rgba(${rgb},${a * 0.35})`],
    [1, `rgba(${rgb},0)`],
  ]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}
function eye(ctx, x, y, r, rgb) {
  glow(ctx, x, y, r * 3, rgb, 0.6);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// ---- the pictures, each centred on (0, 0) in field units; `size` is the box they need

const DRAW = {
  skiff: {
    size: 52,
    draw(ctx) {
      // Fins behind the hull.
      ctx.fillStyle = lin(ctx, -20, 0, 20, 0, [
        [0, "#123f48"],
        [0.5, "#2a8c96"],
        [1, "#0e3239"],
      ]);
      ctx.beginPath();
      ctx.moveTo(-5, -2);
      ctx.quadraticCurveTo(-22, 6, -19, 17);
      ctx.lineTo(-7, 12);
      ctx.closePath();
      ctx.moveTo(5, -2);
      ctx.quadraticCurveTo(22, 6, 19, 17);
      ctx.lineTo(7, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(127,249,255,0.7)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // The hull: a long teardrop of brushed metal.
      ctx.fillStyle = lin(ctx, -9, -20, 9, 14, [
        [0, "#ffffff"],
        [0.35, "#d6e6f2"],
        [0.7, "#7f9bb0"],
        [1, "#3b5266"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.bezierCurveTo(7, -14, 9, 2, 6, 15);
      ctx.lineTo(-6, 15);
      ctx.bezierCurveTo(-9, 2, -7, -14, 0, -22);
      ctx.fill();
      ctx.strokeStyle = "rgba(20,40,60,0.6)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // A seam and two side lights.
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath();
      ctx.moveTo(-2.5, -15);
      ctx.quadraticCurveTo(-5, 0, -3.5, 13);
      ctx.stroke();
      glow(ctx, -7.5, 9, 4, "127,249,255", 0.9);
      glow(ctx, 7.5, 9, 4, "127,249,255", 0.9);
      // The canopy: a cyan gem.
      ctx.fillStyle = radial(ctx, -1.5, -10, 7, [
        [0, "#eaffff"],
        [0.35, "#5ff2ff"],
        [1, "#0b5d73"],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, -7, 3.4, 7, 0, 0, TAU);
      ctx.fill();
      // The lantern at the stern.
      glow(ctx, 0, 13, 7, "255,207,107", 0.9);
      ctx.fillStyle = "#fff3c4";
      ctx.beginPath();
      ctx.arc(0, 13, 2.2, 0, TAU);
      ctx.fill();
    },
  },
  wisp: {
    size: 22,
    draw(ctx) {
      glow(ctx, 0, 0, 10, "160,240,255", 0.8);
      ctx.fillStyle = radial(ctx, -1, -1, 5, [
        [0, "#ffffff"],
        [0.5, "#bff7ff"],
        [1, "#3aa6c4"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();
    },
  },
  glintfin: {
    size: 28,
    draw(ctx) {
      // Faces down the field: head at +y.
      ctx.fillStyle = "rgba(150,220,255,0.45)";
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(-6, -13);
      ctx.lineTo(0, -9);
      ctx.lineTo(6, -13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = lin(ctx, -5, 0, 5, 0, [
        [0, "#4a90c2"],
        [0.45, "#e8f7ff"],
        [1, "#2d6a98"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, 11);
      ctx.bezierCurveTo(6, 6, 6, -4, 0, -8);
      ctx.bezierCurveTo(-6, -4, -6, 6, 0, 11);
      ctx.fill();
      ctx.strokeStyle = "rgba(127,249,255,0.95)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 8);
      ctx.stroke();
      eye(ctx, 2, 6, 1, "127,249,255");
      eye(ctx, -2, 6, 1, "127,249,255");
    },
  },
  jelly: {
    size: 44,
    draw(ctx) {
      glow(ctx, 0, -2, 20, "200,130,255", 0.35);
      ctx.fillStyle = radial(ctx, -4, -8, 18, [
        [0, "rgba(255,230,255,0.95)"],
        [0.5, "rgba(208,140,255,0.8)"],
        [1, "rgba(120,60,200,0.55)"],
      ]);
      ctx.beginPath();
      ctx.moveTo(-14, 4);
      ctx.bezierCurveTo(-15, -14, 15, -14, 14, 4);
      for (let i = 0; i <= 6; i++) ctx.quadraticCurveTo(14 - i * 4.66 - 2.3, 7, 14 - (i + 1) * 4.66, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,220,255,0.6)";
      ctx.lineWidth = 0.8;
      for (const x of [-7, 0, 7]) {
        ctx.beginPath();
        ctx.moveTo(x * 0.4, -10);
        ctx.quadraticCurveTo(x, -2, x * 1.4, 4);
        ctx.stroke();
      }
      glow(ctx, 0, -3, 8, "255,180,250", 0.9);
    },
  },
  puffball: {
    size: 46,
    draw(ctx) {
      ctx.strokeStyle = "#f2d27a";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 14; i++) {
        const a = (TAU * i) / 14;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
        ctx.lineTo(Math.cos(a) * 19, Math.sin(a) * 19);
        ctx.stroke();
      }
      ctx.fillStyle = radial(ctx, -5, -5, 18, [
        [0, "#fff1b8"],
        [0.4, "#e0b04a"],
        [1, "#6a4b12"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, TAU);
      ctx.fill();
      for (const [x, y] of [
        [-6, -3],
        [5, -6],
        [-2, 7],
        [7, 4],
      ])
        glow(ctx, x, y, 3.2, "255,240,150", 0.9);
      eye(ctx, -4, 4, 1.4, "60,20,0");
      eye(ctx, 4, 4, 1.4, "60,20,0");
    },
  },
  eel: {
    size: 30,
    draw(ctx) {
      // The head; the body's coils are drawn along its track by the renderer.
      ctx.fillStyle = radial(ctx, -3, -3, 14, [
        [0, "#a8ffe0"],
        [0.5, "#3fd7a8"],
        [1, "#14604a"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, 13);
      ctx.bezierCurveTo(9, 8, 9, -8, 0, -11);
      ctx.bezierCurveTo(-9, -8, -9, 8, 0, 13);
      ctx.fill();
      ctx.strokeStyle = "rgba(10,50,40,0.7)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.quadraticCurveTo(0, 2, 6, -2);
      ctx.stroke();
      eye(ctx, -3.5, 6, 1.6, "255,228,107");
      eye(ctx, 3.5, 6, 1.6, "255,228,107");
    },
  },
  eelseg: {
    size: 22,
    draw(ctx) {
      ctx.fillStyle = radial(ctx, -2, -2, 9, [
        [0, "#8ff5cf"],
        [0.6, "#2ea883"],
        [1, "#0f4a3a"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, TAU);
      ctx.fill();
      glow(ctx, 0, 0, 3, "190,255,230", 0.8);
    },
  },
  sporepod: {
    size: 40,
    draw(ctx) {
      ctx.fillStyle = radial(ctx, -4, -6, 18, [
        [0, "#eaffb0"],
        [0.5, "#a7c94a"],
        [1, "#3d5416"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.bezierCurveTo(14, -12, 14, 12, 0, 14);
      ctx.bezierCurveTo(-14, 12, -14, -12, 0, -15);
      ctx.fill();
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        glow(ctx, Math.cos(a) * (4 + (i % 3) * 3), Math.sin(a) * (4 + (i % 3) * 3), 2.6, "234,255,107", 0.95);
      }
      ctx.strokeStyle = "rgba(40,60,10,0.6)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(0, -19);
      ctx.stroke();
    },
  },
  thornback: {
    size: 56,
    draw(ctx) {
      for (let i = 0; i < 18; i++) {
        const a = (TAU * i) / 18;
        const l = i % 2 ? 22 : 26;
        ctx.strokeStyle = lin(ctx, Math.cos(a) * 12, Math.sin(a) * 12, Math.cos(a) * l, Math.sin(a) * l, [
          [0, "#4b3a72"],
          [1, "#e6d8ff"],
        ]);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
        ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l);
        ctx.stroke();
      }
      ctx.fillStyle = radial(ctx, -5, -5, 18, [
        [0, "#8f74c9"],
        [0.5, "#3b2a5c"],
        [1, "#160e26"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, TAU);
      ctx.fill();
      glow(ctx, 0, 0, 7, "230,200,255", 0.8);
    },
  },
  shellback: {
    size: 50,
    draw(ctx) {
      // Tentacles below a coiled shell.
      ctx.strokeStyle = "rgba(240,170,140,0.9)";
      ctx.lineWidth = 2;
      for (const x of [-7, -2, 3, 8]) {
        ctx.beginPath();
        ctx.moveTo(x, 8);
        ctx.quadraticCurveTo(x - 3, 16, x + 1, 22);
        ctx.stroke();
      }
      ctx.fillStyle = radial(ctx, -6, -6, 22, [
        [0, "#fff6e4"],
        [0.5, "#f3e2c4"],
        [1, "#9a6a4a"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#b05a3a";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let a = 0; a < TAU * 2.3; a += 0.15) {
        const r = 2 + a * 1.05;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (a === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      eye(ctx, 9, 9, 1.8, "255,200,120");
    },
  },
  veilray: {
    size: 50,
    draw(ctx) {
      ctx.fillStyle = lin(ctx, 0, -14, 0, 14, [
        [0, "#4a6bd0"],
        [1, "#1a2560"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, 13);
      ctx.bezierCurveTo(10, 8, 22, 2, 23, -8);
      ctx.bezierCurveTo(14, -4, 7, -12, 0, -10);
      ctx.bezierCurveTo(-7, -12, -14, -4, -23, -8);
      ctx.bezierCurveTo(-22, 2, -10, 8, 0, 13);
      ctx.fill();
      ctx.strokeStyle = "rgba(121,180,255,0.95)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(160,210,255,0.6)";
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, -20);
      ctx.stroke();
      for (const x of [-12, -6, 6, 12]) glow(ctx, x, -2, 2.2, "160,210,255", 0.9);
      eye(ctx, -3, 8, 1.3, "200,230,255");
      eye(ctx, 3, 8, 1.3, "200,230,255");
    },
  },
  lampjaw: {
    size: 56,
    draw(ctx) {
      ctx.strokeStyle = "#5a6b55";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.quadraticCurveTo(8, -24, 0, -24);
      ctx.stroke();
      glow(ctx, 0, -24, 9, "255,211,107", 0.9);
      ctx.fillStyle = radial(ctx, -6, -6, 22, [
        [0, "#4d6b5c"],
        [0.5, "#20302a"],
        [1, "#0a110e"],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 14, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#0a0505";
      ctx.beginPath();
      ctx.ellipse(0, 9, 11, 5, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = "#f2efe0";
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 2.4 - 1, 9);
        ctx.lineTo(i * 2.4, 12.5);
        ctx.lineTo(i * 2.4 + 1, 9);
        ctx.fill();
      }
      eye(ctx, -7, 0, 2, "255,230,150");
      eye(ctx, 7, 0, 2, "255,230,150");
    },
  },
  ribling: {
    size: 30,
    draw(ctx) {
      ctx.strokeStyle = "#efe6d8";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 9);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const y = -8 + i * 3.4;
        const w = 7 - Math.abs(i - 1.5) * 1.4;
        ctx.beginPath();
        ctx.moveTo(-w, y - 2);
        ctx.quadraticCurveTo(0, y + 2, w, y - 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#efe6d8";
      ctx.beginPath();
      ctx.moveTo(0, 13);
      ctx.lineTo(5, 7);
      ctx.lineTo(-5, 7);
      ctx.closePath();
      ctx.fill();
      eye(ctx, 0, 9, 1.4, "255,120,60");
    },
  },
  siphon: {
    size: 50,
    draw(ctx) {
      ctx.strokeStyle = "rgba(220,140,255,0.85)";
      ctx.lineWidth = 2;
      for (const x of [-8, -3, 3, 8]) {
        ctx.beginPath();
        ctx.moveTo(x, 6);
        ctx.bezierCurveTo(x - 4, 14, x + 4, 18, x, 24);
        ctx.stroke();
      }
      ctx.fillStyle = radial(ctx, -4, -8, 22, [
        [0, "#d89cff"],
        [0.5, "#7a3fa0"],
        [1, "#2a0f3d"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.bezierCurveTo(12, -14, 13, 6, 8, 8);
      ctx.lineTo(-8, 8);
      ctx.bezierCurveTo(-13, 6, -12, -14, 0, -22);
      ctx.fill();
      for (const [x, y] of [
        [-4, -10],
        [4, -6],
        [-5, 0],
        [3, 2],
        [0, -15],
      ])
        glow(ctx, x, y, 2.4, "255,154,213", 0.95);
      eye(ctx, -4, 5, 1.6, "255,240,255");
      eye(ctx, 4, 5, 1.6, "255,240,255");
    },
  },
  rock: {
    size: 60,
    draw(ctx) {
      const pts = [
        [0, -24],
        [15, -18],
        [24, -4],
        [20, 14],
        [6, 23],
        [-12, 20],
        [-23, 6],
        [-20, -12],
      ];
      ctx.fillStyle = lin(ctx, -20, -20, 20, 20, [
        [0, "#a7b6d6"],
        [0.5, "#4c587a"],
        [1, "#1b2236"],
      ]);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(220,235,255,0.35)";
      ctx.lineWidth = 1;
      for (const [x, y] of pts) {
        ctx.beginPath();
        ctx.moveTo(-3, -4);
        ctx.lineTo(x * 0.8, y * 0.8);
        ctx.stroke();
      }
      for (const [x, y, r] of [
        [8, -8, 4],
        [-9, 9, 3],
        [12, 10, 2.5],
      ])
        glow(ctx, x, y, r * 2.2, "150,230,255", 0.85);
    },
  },
  // ---- the great creatures' parts
  bell: {
    size: 124,
    draw(ctx) {
      glow(ctx, 0, 0, 62, "220,140,255", 0.3);
      ctx.fillStyle = radial(ctx, -14, -24, 62, [
        [0, "rgba(255,235,255,0.95)"],
        [0.45, "rgba(214,140,255,0.8)"],
        [1, "rgba(96,40,170,0.7)"],
      ]);
      ctx.beginPath();
      ctx.moveTo(-50, 22);
      ctx.bezierCurveTo(-56, -40, 56, -40, 50, 22);
      for (let i = 0; i < 10; i++) {
        const x0 = 50 - i * 10;
        ctx.quadraticCurveTo(x0 - 5, 32, x0 - 10, 22);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,225,255,0.55)";
      ctx.lineWidth = 1.4;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 3, -32);
        ctx.quadraticCurveTo(i * 10, -6, i * 14, 22);
        ctx.stroke();
      }
      for (let i = 0; i < 12; i++) glow(ctx, -45 + i * 8.2, 24, 3, "255,200,255", 0.9);
    },
  },
  bellcore: {
    size: 50,
    draw(ctx) {
      glow(ctx, 0, 0, 24, "255,170,240", 0.9);
      ctx.fillStyle = radial(ctx, -3, -3, 13, [
        [0, "#ffffff"],
        [0.5, "#ffb3f0"],
        [1, "#c03ca8"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, TAU);
      ctx.fill();
    },
  },
  lobe: {
    size: 40,
    draw(ctx) {
      glow(ctx, 0, 0, 18, "180,120,255", 0.5);
      ctx.fillStyle = radial(ctx, -3, -4, 15, [
        [0, "#f2d6ff"],
        [0.5, "#a46ae0"],
        [1, "#4a1f80"],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 14, 0, 0, TAU);
      ctx.fill();
      glow(ctx, 0, 4, 5, "255,230,255", 0.9);
    },
  },
  wyrmhead: {
    size: 60,
    draw(ctx) {
      ctx.fillStyle = "#123d38";
      ctx.beginPath();
      ctx.moveTo(-12, -10);
      ctx.lineTo(-24, -22);
      ctx.lineTo(-8, -16);
      ctx.moveTo(12, -10);
      ctx.lineTo(24, -22);
      ctx.lineTo(8, -16);
      ctx.fill();
      ctx.fillStyle = radial(ctx, -6, -8, 28, [
        [0, "#5fc4b0"],
        [0.5, "#1f5f55"],
        [1, "#08211e"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, 26);
      ctx.bezierCurveTo(18, 18, 22, -12, 0, -20);
      ctx.bezierCurveTo(-22, -12, -18, 18, 0, 26);
      ctx.fill();
      ctx.strokeStyle = "rgba(160,255,230,0.5)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-10, 12);
      ctx.quadraticCurveTo(0, 20, 10, 12);
      ctx.stroke();
      eye(ctx, -7, 6, 2.6, "255,228,107");
      eye(ctx, 7, 6, 2.6, "255,228,107");
    },
  },
  wyrmseg: {
    size: 46,
    draw(ctx) {
      ctx.fillStyle = radial(ctx, -5, -5, 20, [
        [0, "#6fd8c0"],
        [0.55, "#1d5a50"],
        [1, "#061b18"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(10,40,35,0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      glow(ctx, -7, 4, 3, "160,255,220", 0.9);
      glow(ctx, 7, 4, 3, "160,255,220", 0.9);
    },
  },
  wyrmtail: {
    size: 40,
    draw(ctx) {
      ctx.fillStyle = "rgba(95,220,190,0.7)";
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(-14, -16);
      ctx.lineTo(0, -10);
      ctx.lineTo(14, -16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = radial(ctx, -3, -3, 12, [
        [0, "#6fd8c0"],
        [1, "#0b2a25"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, TAU);
      ctx.fill();
    },
  },
  reef: {
    size: 150,
    draw(ctx) {
      glow(ctx, 0, 0, 74, "255,120,150", 0.22);
      const blobs = [
        [0, 0, 44],
        [-34, 10, 30],
        [34, 10, 30],
        [-20, -24, 26],
        [20, -24, 26],
        [0, 26, 30],
        [-46, -6, 18],
        [46, -6, 18],
      ];
      for (const [x, y, r] of blobs) {
        ctx.fillStyle = radial(ctx, x - r * 0.35, y - r * 0.35, r * 1.3, [
          [0, "#ffd0d8"],
          [0.45, "#e0607a"],
          [1, "#5a1a2c"],
        ]);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(60,10,25,0.55)";
      for (let i = 0; i < 40; i++) {
        const a = i * 2.39;
        const r = 8 + (i % 7) * 7;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r * 0.8, 1.6 + (i % 3) * 0.6, 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < 9; i++) glow(ctx, -40 + i * 10, -10 + ((i * 13) % 30), 3, "255,220,170", 0.8);
    },
  },
  maw: {
    size: 50,
    draw(ctx) {
      glow(ctx, 0, 0, 24, "255,179,107", 0.7);
      ctx.fillStyle = "#1a0508";
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffe0c0";
      for (let i = 0; i < 12; i++) {
        const a = (TAU * i) / 12;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.15) * 15, Math.sin(a - 0.15) * 15);
        ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
        ctx.lineTo(Math.cos(a + 0.15) * 15, Math.sin(a + 0.15) * 15);
        ctx.fill();
      }
      glow(ctx, 0, 0, 7, "255,200,120", 1);
    },
  },
  bud: {
    size: 40,
    draw(ctx) {
      ctx.fillStyle = radial(ctx, -4, -4, 16, [
        [0, "#ffe6c8"],
        [0.5, "#f08a5a"],
        [1, "#6a2412"],
      ]);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (TAU * i) / 8;
        const r = i % 2 ? 11 : 15;
        if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.moveTo(r, 0);
      }
      ctx.closePath();
      ctx.fill();
      glow(ctx, 0, 0, 7, "255,240,200", 1);
    },
  },
  spire: {
    size: 36,
    draw(ctx) {
      ctx.fillStyle = lin(ctx, -6, -14, 6, 14, [
        [0, "#ffe1ea"],
        [1, "#b03a5a"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(7, 10);
      ctx.lineTo(0, 14);
      ctx.lineTo(-7, 10);
      ctx.closePath();
      ctx.fill();
      glow(ctx, 0, -12, 5, "255,230,240", 0.9);
    },
  },
  mawhead: {
    size: 130,
    draw(ctx) {
      glow(ctx, 0, 0, 64, "255,200,110", 0.12);
      ctx.fillStyle = radial(ctx, -18, -20, 70, [
        [0, "#4a6070"],
        [0.5, "#1d2b33"],
        [1, "#05090c"],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, -2, 54, 46, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      for (let i = 0; i < 26; i++) {
        ctx.beginPath();
        ctx.arc(-40 + ((i * 37) % 80), -36 + ((i * 23) % 60), 2 + (i % 3), 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "#050202";
      ctx.beginPath();
      ctx.ellipse(0, 28, 36, 14, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = "#f4f0e2";
      for (let i = -7; i <= 7; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 4.6 - 1.8, 28);
        ctx.lineTo(i * 4.6, 36 - Math.abs(i) * 0.6);
        ctx.lineTo(i * 4.6 + 1.8, 28);
        ctx.fill();
      }
      eye(ctx, -26, -6, 5, "255,230,150");
      eye(ctx, 26, -6, 5, "255,230,150");
      ctx.strokeStyle = "#6e7f6a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.quadraticCurveTo(14, -70, 0, -84);
      ctx.stroke();
    },
  },
  lure: {
    size: 50,
    draw(ctx) {
      glow(ctx, 0, 0, 25, "255,211,107", 1);
      ctx.fillStyle = radial(ctx, -3, -3, 11, [
        [0, "#ffffff"],
        [0.5, "#ffe28a"],
        [1, "#d08a10"],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, TAU);
      ctx.fill();
    },
  },
  jaw: {
    size: 60,
    draw(ctx) {
      ctx.fillStyle = radial(ctx, 0, -6, 30, [
        [0, "#33454f"],
        [1, "#070b0e"],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 14, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#f4f0e2";
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 5 - 2, -4);
        ctx.lineTo(i * 5, -12);
        ctx.lineTo(i * 5 + 2, -4);
        ctx.fill();
      }
    },
  },
  fin: {
    size: 40,
    draw(ctx) {
      ctx.fillStyle = "rgba(120,170,190,0.55)";
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.quadraticCurveTo(18, 0, 4, 16);
      ctx.quadraticCurveTo(-6, 4, 0, -12);
      ctx.fill();
      ctx.strokeStyle = "rgba(200,240,255,0.7)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, -10 + i * 3);
        ctx.lineTo(10 - i, 6 + i * 2);
        ctx.stroke();
      }
    },
  },
  skull: {
    size: 80,
    draw(ctx) {
      ctx.fillStyle = radial(ctx, -10, -12, 40, [
        [0, "#fffaf0"],
        [0.55, "#e9dfcc"],
        [1, "#6e6252"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, 34);
      ctx.bezierCurveTo(24, 30, 34, -6, 22, -26);
      ctx.bezierCurveTo(10, -34, -10, -34, -22, -26);
      ctx.bezierCurveTo(-34, -6, -24, 30, 0, 34);
      ctx.fill();
      ctx.fillStyle = "#120c10";
      ctx.beginPath();
      ctx.ellipse(-11, -4, 7, 9, 0.2, 0, TAU);
      ctx.ellipse(11, -4, 7, 9, -0.2, 0, TAU);
      ctx.fill();
      glow(ctx, -11, -3, 7, "120,240,255", 1);
      glow(ctx, 11, -3, 7, "120,240,255", 1);
      ctx.strokeStyle = "#7a6c5c";
      ctx.lineWidth = 1.4;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 4, 18);
        ctx.lineTo(i * 4, 28);
        ctx.stroke();
      }
    },
  },
  heart: {
    size: 50,
    draw(ctx) {
      glow(ctx, 0, 0, 25, "255,60,140", 0.9);
      ctx.fillStyle = radial(ctx, -3, -4, 14, [
        [0, "#ffd8ec"],
        [0.5, "#ff3d8b"],
        [1, "#5a0630"],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.bezierCurveTo(16, 2, 10, -14, 0, -6);
      ctx.bezierCurveTo(-10, -14, -16, 2, 0, 12);
      ctx.fill();
    },
  },
  rib: {
    size: 44,
    draw(ctx) {
      ctx.strokeStyle = lin(ctx, -16, -10, 16, 10, [
        [0, "#fff8ea"],
        [1, "#8a7c68"],
      ]);
      ctx.lineCap = "round";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-14, -12);
      ctx.quadraticCurveTo(18, -6, 8, 16);
      ctx.stroke();
      glow(ctx, 2, 0, 5, "120,240,255", 0.7);
    },
  },
  vert: {
    size: 40,
    draw(ctx) {
      ctx.fillStyle = radial(ctx, -3, -3, 14, [
        [0, "#fffaf0"],
        [1, "#7a6c5c"],
      ]);
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(-5, -6);
      ctx.lineTo(0, -14);
      ctx.lineTo(5, -6);
      ctx.lineTo(14, 0);
      ctx.lineTo(5, 6);
      ctx.lineTo(0, 12);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fill();
    },
  },
};

DRAW.smoke = {
  size: 32,
  draw(ctx) {
    ctx.fillStyle = radial(ctx, 0, 0, 16, [
      [0, "rgba(10,6,20,0.55)"],
      [0.5, "rgba(10,6,20,0.25)"],
      [1, "rgba(10,6,20,0)"],
    ]);
    ctx.fillRect(-16, -16, 32, 32);
  },
};
DRAW.haz_lane = {
  size: 40,
  draw(ctx) {
    ctx.fillStyle = lin(ctx, -9, 0, 9, 0, [
      [0, "rgba(255,150,60,0)"],
      [0.5, "rgba(255,240,200,1)"],
      [1, "rgba(255,150,60,0)"],
    ]);
    ctx.fillRect(-9, -18, 18, 36);
    ctx.strokeStyle = "rgba(255,200,110,0.9)";
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(-12, -18, 24, 36);
    ctx.setLineDash([]);
  },
};
DRAW.haz_current = {
  size: 40,
  draw(ctx) {
    ctx.strokeStyle = "rgba(190,240,255,0.9)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (const y of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.moveTo(-14, y);
      ctx.quadraticCurveTo(-4, y - 5, 4, y);
      ctx.lineTo(14, y);
      ctx.moveTo(9, y - 4);
      ctx.lineTo(14, y);
      ctx.lineTo(9, y + 4);
      ctx.stroke();
    }
  },
};

// Shots, bolts and finds.
for (const [look, c] of Object.entries(SHOT_LOOK)) {
  DRAW[`shot_${look}`] = {
    size: 22,
    draw(ctx) {
      const r = look === "spore" ? 6.5 : look === "needle" ? 4 : 5;
      glow(ctx, 0, 0, r * 2.1, c.glow, 0.55);
      ctx.fillStyle = "rgba(20,4,14,0.85)";
      ctx.beginPath();
      ctx.arc(0, 0, r + 1.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = c.rim;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, TAU);
      ctx.fill();
    },
  };
}
for (const [kind, col] of Object.entries(WEAPON_COLOUR)) {
  DRAW[`bolt_${kind}`] = {
    size: 24,
    draw(ctx) {
      const rgb = COLOURS[col].join(",");
      ctx.fillStyle = lin(ctx, 0, -10, 0, 10, [
        [0, `rgba(${rgb},0)`],
        [0.3, `rgba(${rgb},0.9)`],
        [0.7, "rgba(255,255,255,1)"],
        [1, `rgba(${rgb},0)`],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, 0, kind === "seeker" ? 3 : 2.2, kind === "fan" ? 7 : 10, 0, 0, TAU);
      ctx.fill();
      glow(ctx, 0, 2, 6, rgb, 0.45);
    },
  };
}
DRAW.bolt_wisp = DRAW.bolt_needle;

function capsule(rgb, icon) {
  return {
    size: 40,
    draw(ctx) {
      glow(ctx, 0, 0, 18, rgb, 0.6);
      ctx.fillStyle = radial(ctx, -4, -5, 16, [
        [0, "rgba(255,255,255,0.95)"],
        [0.5, `rgba(${rgb},0.55)`],
        [1, `rgba(${rgb},0.25)`],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = "#0c1a2a";
      ctx.fillStyle = "#0c1a2a";
      ctx.lineWidth = 1.8;
      ctx.lineCap = "round";
      icon(ctx);
    },
  };
}
const ICONS = {
  needle(ctx) {
    for (const x of [-3, 3]) {
      ctx.beginPath();
      ctx.moveTo(x, 5);
      ctx.lineTo(x, -5);
      ctx.stroke();
    }
  },
  fan(ctx) {
    for (const a of [-0.5, 0, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.lineTo(Math.sin(a) * 9, 5 - Math.cos(a) * 10);
      ctx.stroke();
    }
  },
  lance(ctx) {
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(0, -6);
    ctx.stroke();
  },
  seeker(ctx) {
    ctx.beginPath();
    ctx.moveTo(-5, 5);
    ctx.quadraticCurveTo(-5, -4, 4, -5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1, -8);
    ctx.lineTo(5, -5);
    ctx.lineTo(2, -1);
    ctx.stroke();
  },
  ward(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(5, -3);
    ctx.lineTo(4, 3);
    ctx.lineTo(0, 6);
    ctx.lineTo(-4, 3);
    ctx.lineTo(-5, -3);
    ctx.closePath();
    ctx.stroke();
  },
  wisp(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-4, 0);
    ctx.closePath();
    ctx.fill();
  },
  mend(ctx) {
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(0, 5);
    ctx.moveTo(-5, 0);
    ctx.lineTo(5, 0);
    ctx.stroke();
  },
  charge(ctx) {
    ctx.beginPath();
    ctx.moveTo(-6, 2);
    ctx.quadraticCurveTo(-3, -4, 0, 1);
    ctx.quadraticCurveTo(3, 6, 6, -1);
    ctx.stroke();
  },
};
for (const [kind, icon] of Object.entries(ICONS)) {
  const col = WEAPON_COLOUR[kind] || FIND_COLOUR[kind];
  DRAW[`cap_${kind}`] = capsule(COLOURS[col].join(","), icon);
}
DRAW.shard = {
  size: 22,
  draw(ctx) {
    glow(ctx, 0, 0, 9, "95,242,255", 0.7);
    ctx.fillStyle = lin(ctx, -4, -6, 4, 6, [
      [0, "#ffffff"],
      [0.5, "#7ff9ff"],
      [1, "#2a8fb0"],
    ]);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-4, 0);
    ctx.closePath();
    ctx.fill();
  },
};
/** A soft round glow, for particles. */
for (const name of Object.keys(COLOURS)) {
  DRAW[`dot_${name}`] = {
    size: 16,
    draw(ctx) {
      const rgb = COLOURS[name].join(",");
      ctx.fillStyle = radial(ctx, 0, 0, 8, [
        [0, "rgba(255,255,255,1)"],
        [0.25, `rgba(${rgb},0.9)`],
        [1, `rgba(${rgb},0)`],
      ]);
      ctx.fillRect(-8, -8, 16, 16);
    },
  };
}

export const LOOKS = Object.keys(DRAW);
export const LOOK_SIZE = Object.fromEntries(Object.entries(DRAW).map(([k, v]) => [k, v.size]));

/** Paints a picture into a context at the current transform (for portraits). */
export function paint(ctx, look) {
  const d = DRAW[look];
  if (d) d.draw(ctx);
}

/**
 * The stamps: each picture painted once at `k` device pixels a unit. get(look) gives { c: canvas, s: its size in
 * units }. A picture is painted the first time it is asked for after a new scale.
 */
export function createSprites() {
  let k = 2;
  const cache = new Map();
  return {
    setScale(next) {
      const v = Math.max(0.5, Math.min(6, next));
      if (Math.abs(v - k) > 0.01) {
        k = v;
        cache.clear();
      }
    },
    get scale() {
      return k;
    },
    get(look) {
      let s = cache.get(look);
      if (s) return s;
      const d = DRAW[look] || DRAW.dot_white;
      const c = document.createElement("canvas");
      const px = Math.max(2, Math.ceil(d.size * k));
      c.width = px;
      c.height = px;
      const ctx = c.getContext("2d");
      ctx.setTransform(k, 0, 0, k, px / 2, px / 2);
      d.draw(ctx);
      s = { c, s: d.size };
      cache.set(look, s);
      return s;
    },
    /** A silhouette of a picture (for creatures not met yet): its shape in one flat colour. */
    silhouette(look, colour) {
      const key = `sil_${look}_${colour}`;
      let s = cache.get(key);
      if (s) return s;
      const base = this.get(look);
      const c = document.createElement("canvas");
      c.width = base.c.width;
      c.height = base.c.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(base.c, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, c.width, c.height);
      s = { c, s: base.s };
      cache.set(key, s);
      return s;
    },
  };
}
