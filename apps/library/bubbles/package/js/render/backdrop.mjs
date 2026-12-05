// The worlds' living backdrops: a sky, two ranges of hills, reef or peaks at different depths, and what lives in the
// air or the water (clouds, motes, rising bubbles, light falling through water, seeds, fireflies, stars, snow and
// aurora curtains). The play field draws its world behind the bubbles, the start screen its next world and the level
// picker the world on show, so the three screens share one look.
//
// The still parts are painted once per size, look and world into small canvases (softer than the screen, which also
// reads as depth) and then copied; what moves is a handful of copies a frame, computed from the time alone, so a frame
// costs the same whenever it is drawn. `energy` (0 to 1, from pops) brightens the light and stirs the air; `lean`
// (−1 to 1, the aim's tilt) shifts the far layers less than the near ones.

const TAU = Math.PI * 2;

/** Each world's scene: its kind, and its colours in light and dark. Colours of light are "r, g, b". */
export const SCENES = {
  dawn: {
    kind: "hills",
    light: {
      sky: ["#FCEFEA", "#FBD9C6", "#FFE3C0"],
      sun: "255, 214, 150",
      sunAt: [0.72, 0.6, 0.11],
      far: ["#F0B7A4", "#E9A491"],
      near: ["#DB8B78", "#C9725F"],
      air: "255, 236, 210",
      rays: true,
    },
    dark: {
      sky: ["#141331", "#3A1F4C", "#9A4658"],
      sun: "255, 150, 110",
      sunAt: [0.72, 0.62, 0.1],
      far: ["#45254E", "#3A1F45"],
      near: ["#2A1734", "#1D0F26"],
      air: "255, 180, 140",
      stars: 40,
    },
  },
  lagoon: {
    kind: "sea",
    light: {
      sky: ["#D8F6F4", "#9FE0E2", "#6CC3CF"],
      sun: "235, 255, 252",
      sunAt: [0.3, -0.05, 0.3],
      far: ["#5FB7C4", "#52A9B8"],
      near: ["#3F96A8", "#317F92"],
      air: "255, 255, 255",
      rays: true,
    },
    dark: {
      sky: ["#0D3A4E", "#0A2437", "#06121F"],
      sun: "90, 220, 230",
      sunAt: [0.3, -0.05, 0.28],
      far: ["#0C3042", "#0A2836"],
      near: ["#071C29", "#05141E"],
      air: "140, 240, 255",
      rays: true,
    },
  },
  meadow: {
    kind: "meadow",
    light: {
      sky: ["#E2F4FF", "#EEF8F0", "#F6F7DC"],
      sun: "255, 240, 170",
      sunAt: [0.8, 0.12, 0.09],
      far: ["#BFE0A2", "#AED592"],
      near: ["#8FC873", "#79B85E"],
      air: "255, 252, 235",
    },
    dark: {
      sky: ["#0B1834", "#1A3352", "#2E4F5E"],
      sun: "230, 240, 255",
      sunAt: [0.2, 0.5, 0.045],
      moon: true,
      far: ["#20473A", "#18392D"],
      near: ["#0F2C1C", "#0A2014"],
      air: "210, 255, 120",
      stars: 60,
      flies: true,
    },
  },
  dusk: {
    kind: "dusk",
    light: {
      sky: ["#E7DDFB", "#F6CFE0", "#FFD9BD"],
      sun: "255, 190, 160",
      sunAt: [0.28, 0.66, 0.12],
      far: ["#B79DE0", "#A88BD6"],
      near: ["#8E70C4", "#7A5DB2"],
      air: "255, 230, 240",
    },
    dark: {
      sky: ["#110A2A", "#2E1A52", "#6B3570"],
      sun: "255, 236, 200",
      sunAt: [0.74, 0.16, 0.055],
      moon: true,
      far: ["#46306F", "#36245A"],
      near: ["#1E1238", "#140B2A"],
      air: "255, 220, 250",
      stars: 70,
    },
  },
  aurora: {
    kind: "aurora",
    light: {
      sky: ["#D6E9FF", "#E9F3FF", "#F7FBFF"],
      sun: "255, 255, 255",
      sunAt: [0.2, 0.1, 0.1],
      far: ["#C3D8F0", "#B2CBE8"],
      near: ["#E6F0FB", "#D3E2F4"],
      air: "255, 255, 255",
      curtain: ["120, 230, 200", "160, 140, 255"],
      snow: true,
    },
    dark: {
      sky: ["#040A1C", "#0A1A36", "#11284A"],
      sun: "190, 230, 255",
      sunAt: [0.8, 0.1, 0.04],
      far: ["#0E1E38", "#0B182E"],
      near: ["#0A1426", "#060E1C"],
      air: "220, 240, 255",
      curtain: ["63, 224, 176", "130, 100, 255"],
      stars: 80,
      snow: true,
    },
  },
  daily: {
    kind: "dusk",
    light: {
      sky: ["#FCE6F2", "#FFE1EA", "#FFE9CF"],
      sun: "255, 200, 150",
      sunAt: [0.7, 0.64, 0.12],
      far: ["#F2B3CE", "#EAA0C2"],
      near: ["#DC86B0", "#CB6F9F"],
      air: "255, 235, 245",
    },
    dark: {
      sky: ["#1A0C2A", "#3E1848", "#7A2E62"],
      sun: "255, 200, 230",
      sunAt: [0.24, 0.16, 0.05],
      moon: true,
      far: ["#3A1744", "#301239"],
      near: ["#220C2C", "#18081F"],
      air: "255, 200, 240",
      stars: 70,
    },
  },
  endless: {
    kind: "aurora",
    light: {
      sky: ["#DCEBFF", "#E6F1FF", "#EEF7FF"],
      sun: "255, 255, 255",
      sunAt: [0.78, 0.1, 0.1],
      far: ["#BCD3F2", "#A9C5EC"],
      near: ["#D8E7FA", "#C6DBF5"],
      air: "235, 245, 255",
      curtain: ["110, 180, 255", "90, 230, 210"],
    },
    dark: {
      sky: ["#03081A", "#081733", "#0D2347"],
      sun: "190, 230, 255",
      sunAt: [0.2, 0.1, 0.04],
      far: ["#0C1B36", "#09152B"],
      near: ["#071022", "#040A17"],
      air: "170, 210, 255",
      curtain: ["80, 150, 255", "63, 224, 176"],
      stars: 90,
    },
  },
};

/** Repeatable randomness for a scene's shapes: the same hills every time. */
function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A 0..1 hash of a whole number, for particles whose place follows from their number and the time. */
function hash(i, k) {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function seedOf(key) {
  let s = 7;
  for (const ch of key) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return s;
}

export function createBackdrop() {
  const cache = new Map();
  const dots = new Map();

  /** A small canvas for one still layer: `over` is the extra width on each side for the drift. */
  function layer(w, h, px, over) {
    const q = Math.max(0.5, Math.min(1.3, px * 0.58));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * (1 + 2 * over) * q));
    c.height = Math.max(1, Math.round(h * q));
    const x = c.getContext("2d");
    x.scale(q, q);
    x.translate(w * over, 0);
    return { c, x, over };
  }

  /** A soft round light of a colour, painted once; tinted copies make motes, bubbles' glints and fireflies. */
  function dot(col) {
    let c = dots.get(col);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = 32;
    c.height = 32;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, `rgba(${col}, 1)`);
    g.addColorStop(0.35, `rgba(${col}, 0.55)`);
    g.addColorStop(1, `rgba(${col}, 0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    dots.set(col, c);
    return c;
  }

  function paintSky(x, w, h, p, dark, rnd) {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, p.sky[0]);
    g.addColorStop(0.55, p.sky[1]);
    g.addColorStop(1, p.sky[2]);
    x.fillStyle = g;
    x.fillRect(-w, 0, w * 3, h);
    if (p.stars) {
      for (let i = 0; i < p.stars; i++) {
        const sx = rnd() * w;
        const sy = rnd() * h * 0.62;
        const r = 0.35 + rnd() * rnd() * 1.3;
        x.fillStyle = `rgba(255, 255, 255, ${0.25 + rnd() * 0.55})`;
        x.beginPath();
        x.arc(sx, sy, r, 0, TAU);
        x.fill();
      }
    }
    // The sun or the moon, with its glow spread through the air.
    const [ax, ay, ar] = p.sunAt;
    const sx = ax * w;
    const sy = ay * h;
    const m = Math.min(w, h);
    const sr = ar * m;
    const glow = x.createRadialGradient(sx, sy, 0, sx, sy, sr * 7);
    glow.addColorStop(0, `rgba(${p.sun}, ${dark ? 0.45 : 0.6})`);
    glow.addColorStop(0.25, `rgba(${p.sun}, ${dark ? 0.16 : 0.28})`);
    glow.addColorStop(1, `rgba(${p.sun}, 0)`);
    x.fillStyle = glow;
    x.fillRect(-w, 0, w * 3, h);
    if (ay > 0) {
      x.fillStyle = `rgba(${p.sun}, ${dark ? 0.95 : 0.85})`;
      x.beginPath();
      x.arc(sx, sy, sr, 0, TAU);
      x.fill();
      if (p.moon) {
        // A crescent: the night sky takes a bite out of the disc.
        x.fillStyle = p.sky[0];
        x.beginPath();
        x.arc(sx + sr * 0.42, sy - sr * 0.2, sr * 0.9, 0, TAU);
        x.fill();
      }
    }
  }

  /** A ridge from x = −over·w to w + over·w: a sum of slow waves around `base`, filled to the bottom. */
  function ridge(x, w, h, over, base, amp, rnd, cols, jag) {
    const a = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
    const f = [1.3 + rnd(), 3 + rnd() * 2, 7 + rnd() * 4];
    const x0 = -w * over;
    const x1 = w * (1 + over);
    const pts = [];
    for (let px = x0; px <= x1 + 1; px += w / 60) {
      const u = px / w;
      let y = base + amp * (Math.sin(u * f[0] + a[0]) * 0.6 + Math.sin(u * f[1] + a[1]) * 0.28);
      y += amp * Math.sin(u * f[2] + a[2]) * (jag ? 0.45 : 0.08);
      if (jag) y -= amp * 0.9 * Math.abs(Math.sin(u * f[1] * 1.7 + a[2])) ** 3;
      pts.push([px, y]);
    }
    const g = x.createLinearGradient(0, base - amp, 0, h);
    g.addColorStop(0, cols[0]);
    g.addColorStop(1, cols[1]);
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(x0, h + 2);
    for (const [px, py] of pts) x.lineTo(px, py);
    x.lineTo(x1, h + 2);
    x.closePath();
    x.fill();
    return pts;
  }

  function paintFar(L, w, h, kind, p, dark, rnd) {
    const x = L.x;
    const jag = kind === "dusk" || kind === "aurora";
    const pts = ridge(x, w, h, L.over, h * (jag ? 0.6 : 0.64), h * (jag ? 0.09 : 0.05), rnd, p.far, jag);
    if (kind === "aurora") {
      // Snow on the peaks: the ridge's highest stretches, lit from the left.
      x.fillStyle = dark ? "rgba(200, 225, 255, 0.35)" : "rgba(255, 255, 255, 0.95)";
      const top = Math.min(...pts.map((q) => q[1]));
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i];
        if (Math.min(ay, by) > top + h * 0.06) continue;
        x.beginPath();
        x.moveTo(ax, ay);
        x.lineTo(bx, by);
        x.lineTo(bx, by + h * 0.025);
        x.lineTo(ax, ay + h * 0.03);
        x.closePath();
        x.fill();
      }
    }
    if (kind === "meadow") {
      // A line of round trees along the far hills.
      x.fillStyle = p.far[1];
      for (let i = 0; i < 16; i++) {
        const tx = -w * L.over + rnd() * w * (1 + 2 * L.over);
        const i2 = Math.max(0, Math.min(pts.length - 1, Math.round((tx + w * L.over) / (w / 60))));
        const ty = pts[i2][1] + 2;
        const tr = h * (0.012 + rnd() * 0.016);
        x.fillRect(tx - tr * 0.12, ty - tr * 1.2, tr * 0.24, tr * 1.2);
        x.beginPath();
        x.arc(tx, ty - tr * 1.5, tr, 0, TAU);
        x.fill();
      }
    }
    if (kind === "sea") {
      // Coral fans on the far reef.
      x.strokeStyle = p.far[1];
      x.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        const cx = (i / 6 + rnd() * 0.1) * w;
        const cy = h * 0.66;
        x.lineWidth = 2.2;
        for (let b = -2; b <= 2; b++) {
          x.beginPath();
          x.moveTo(cx, cy);
          x.quadraticCurveTo(cx + b * 5, cy - h * 0.04, cx + b * 9, cy - h * (0.07 + rnd() * 0.03));
          x.stroke();
        }
      }
    }
    // Haze between the far and the near layer.
    const g = x.createLinearGradient(0, h * 0.55, 0, h);
    g.addColorStop(0, `rgba(${p.air}, 0)`);
    g.addColorStop(1, `rgba(${p.air}, ${dark ? 0.06 : 0.22})`);
    x.fillStyle = g;
    x.fillRect(-w * L.over, h * 0.55, w * (1 + 2 * L.over), h * 0.45);
  }

  function paintNear(L, w, h, kind, p, dark, rnd) {
    const x = L.x;
    const pts = ridge(x, w, h, L.over, h * 0.77, h * 0.035, rnd, p.near, false);
    const yAt = (px) => {
      const i = Math.max(0, Math.min(pts.length - 1, Math.round((px + w * L.over) / (w / 60))));
      return pts[i][1];
    };
    if (kind === "meadow") {
      // Tufts of grass and a few flowers along the near hill.
      x.strokeStyle = p.near[0];
      x.lineCap = "round";
      x.lineWidth = 1.2;
      for (let i = 0; i < 90; i++) {
        const gx = -w * L.over + rnd() * w * (1 + 2 * L.over);
        const gy = yAt(gx) + 2;
        const len = 4 + rnd() * 7;
        x.beginPath();
        x.moveTo(gx, gy);
        x.quadraticCurveTo(gx + 1, gy - len * 0.6, gx + (rnd() - 0.5) * 5, gy - len);
        x.stroke();
      }
      const petals = dark ? ["255, 255, 220", "200, 220, 255"] : ["255, 255, 255", "255, 214, 90", "255, 150, 170"];
      for (let i = 0; i < 26; i++) {
        const fx = -w * L.over + rnd() * w * (1 + 2 * L.over);
        const fy = yAt(fx) + 4 + rnd() * h * 0.08;
        x.fillStyle = `rgba(${petals[i % petals.length]}, ${dark ? 0.5 : 0.9})`;
        x.beginPath();
        x.arc(fx, fy, 1.3 + rnd() * 1.1, 0, TAU);
        x.fill();
      }
    }
    if (kind === "dusk" || kind === "aurora") {
      // Pines on the near ridge.
      x.fillStyle = p.near[1];
      for (let i = 0; i < 14; i++) {
        const tx = -w * L.over + rnd() * w * (1 + 2 * L.over);
        const ty = yAt(tx) + 3;
        const th = h * (0.035 + rnd() * 0.04);
        const tw = th * 0.42;
        x.beginPath();
        x.moveTo(tx, ty - th);
        x.lineTo(tx + tw, ty);
        x.lineTo(tx - tw, ty);
        x.closePath();
        x.fill();
        if (kind === "aurora") {
          x.fillStyle = dark ? "rgba(210, 230, 255, 0.28)" : "rgba(255, 255, 255, 0.9)";
          x.beginPath();
          x.moveTo(tx, ty - th);
          x.lineTo(tx + tw * 0.35, ty - th * 0.62);
          x.lineTo(tx - tw * 0.35, ty - th * 0.62);
          x.closePath();
          x.fill();
          x.fillStyle = p.near[1];
        }
      }
    }
    if (kind === "sea") {
      // Kelp standing up from the near reef.
      x.strokeStyle = p.near[0];
      x.lineCap = "round";
      for (let i = 0; i < 9; i++) {
        const kx = -w * L.over + rnd() * w * (1 + 2 * L.over);
        const ky = yAt(kx) + 4;
        const kh = h * (0.12 + rnd() * 0.12);
        x.lineWidth = 3 + rnd() * 2;
        x.beginPath();
        x.moveTo(kx, ky);
        x.bezierCurveTo(kx + 10, ky - kh * 0.3, kx - 10, ky - kh * 0.7, kx + 4, ky - kh);
        x.stroke();
      }
    }
  }

  function build(key, dark, w, h, px) {
    const sc = SCENES[key] || SCENES.dawn;
    const p = dark ? sc.dark : sc.light;
    const rnd = rand(seedOf(key));
    const sky = layer(w, h, px, 0);
    paintSky(sky.x, w, h, p, dark, rnd);
    const far = layer(w, h, px, 0.06);
    paintFar(far, w, h, sc.kind, p, dark, rnd);
    const near = layer(w, h, px, 0.1);
    paintNear(near, w, h, sc.kind, p, dark, rnd);
    let strip = null;
    if (p.curtain) {
      // One column of an aurora curtain: copied side by side, each at its own height, it makes the waving light.
      strip = document.createElement("canvas");
      strip.width = 2;
      strip.height = 96;
      const s = strip.getContext("2d");
      const g = s.createLinearGradient(0, 0, 0, 96);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.55, "rgba(255,255,255,0.55)");
      g.addColorStop(0.82, "rgba(255,255,255,1)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      s.fillStyle = g;
      s.fillRect(0, 0, 2, 96);
    }
    return { sc, p, sky, far, near, strip, tinted: new Map() };
  }

  /** The curtain's column in one of its colours (the white strip, tinted once). */
  function curtainStrip(b, col) {
    let c = b.tinted.get(col);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = 2;
    c.height = 96;
    const x = c.getContext("2d");
    x.drawImage(b.strip, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = `rgb(${col})`;
    x.fillRect(0, 0, 2, 96);
    b.tinted.set(col, c);
    return c;
  }

  function get(key, dark, w, h, px) {
    const k = `${key}:${dark ? 1 : 0}:${Math.round(w)}:${Math.round(h)}:${px.toFixed(2)}`;
    let b = cache.get(k);
    if (!b) {
      if (cache.size > 6) cache.clear();
      b = build(key, dark, w, h, px);
      cache.set(k, b);
    }
    return b;
  }

  function blit(ctx, L, w, h, dx) {
    const ow = w * (1 + 2 * L.over);
    ctx.drawImage(L.c, -w * L.over + dx, 0, ow, h);
  }

  /**
   * Draws the scene over w × h of the context's units. o: { scene, dark, w, h, px (device pixels a unit), t (seconds
   * of ambient time), energy, lean, calm }.
   */
  function draw(ctx, o) {
    const { w, h } = o;
    const t = o.t || 0;
    const e = Math.max(0, Math.min(1, o.energy || 0));
    const lean = o.lean || 0;
    const b = get(o.scene, o.dark, w, h, Math.max(0.5, o.px || 1));
    const p = b.p;
    const kind = b.sc.kind;
    const dark = o.dark;
    ctx.drawImage(b.sky.c, 0, 0, w, h);
    const m = Math.min(w, h);

    // The sun's or moon's glow swells with the play.
    if (e > 0.01) {
      const [ax, ay, ar] = p.sunAt;
      const g = ctx.createRadialGradient(ax * w, ay * h, 0, ax * w, ay * h, ar * m * 5);
      g.addColorStop(0, `rgba(${p.sun}, ${0.45 * e})`);
      g.addColorStop(1, `rgba(${p.sun}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Stars twinkle (the brightest few; the rest are painted still in the sky).
    if (p.stars) {
      const img = dot("255, 255, 255");
      for (let i = 0; i < 14; i++) {
        const tw = 0.5 + 0.5 * Math.sin(t * (0.8 + hash(i, 3) * 1.6) + hash(i, 4) * TAU);
        const s = (2.2 + hash(i, 5) * 2.6) * (0.6 + tw * 0.6);
        ctx.globalAlpha = 0.25 + tw * 0.65;
        ctx.drawImage(img, hash(i, 1) * w - s, hash(i, 2) * h * 0.55 - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
    }

    // Aurora curtains: columns of light, each at a height that waves along the sky.
    if (p.curtain) {
      const n = 36;
      const cw = w / n;
      ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
      p.curtain.forEach((col, k) => {
        const img = curtainStrip(b, col);
        for (let i = 0; i < n; i++) {
          const u = i / n;
          const top = h * (0.04 + k * 0.08) + Math.sin(u * 5.5 + t * 0.45 + k * 1.7) * h * 0.045;
          const len = h * (0.2 + 0.07 * Math.sin(u * 3.1 - t * 0.32 + k));
          const a = (0.35 + 0.3 * Math.sin(u * 9 + t * 0.9 + k * 2.3)) * (dark ? 0.55 : 0.32) * (1 + e * 1.2);
          ctx.globalAlpha = Math.max(0, Math.min(1, a * (0.4 + 0.6 * Math.sin(u * Math.PI))));
          ctx.drawImage(img, u * w - 0.5, top, cw + 1, len);
        }
      });
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    // Light falling through water or the morning air: shafts that sway.
    if (p.rays) {
      ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
      for (let i = 0; i < 4; i++) {
        const x0 = w * (0.12 + i * 0.25 + 0.04 * Math.sin(t * 0.21 + i * 1.9));
        const sway = w * 0.16 * Math.sin(t * 0.17 + i * 2.4) + w * 0.12;
        const wid = w * (0.05 + 0.03 * hash(i, 9));
        const g = ctx.createLinearGradient(0, 0, 0, h * 0.8);
        const a = (dark ? 0.07 : 0.2) * (0.7 + 0.3 * Math.sin(t * 0.5 + i)) * (1 + e);
        g.addColorStop(0, `rgba(${p.sun}, ${a})`);
        g.addColorStop(1, `rgba(${p.sun}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x0 - wid * 0.4, 0);
        ctx.lineTo(x0 + wid * 0.6, 0);
        ctx.lineTo(x0 + sway + wid * 1.6, h * 0.8);
        ctx.lineTo(x0 + sway - wid * 0.6, h * 0.8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }

    // Clouds drifting across a day sky.
    if (!dark && (kind === "hills" || kind === "dusk" || kind === "meadow")) {
      for (let i = 0; i < 3; i++) {
        const cw = w * (0.32 + hash(i, 11) * 0.2);
        const speed = w * (0.006 + hash(i, 12) * 0.006);
        const cx = ((hash(i, 13) * (w + cw) + t * speed) % (w + cw)) - cw / 2;
        const cy = h * (0.08 + hash(i, 14) * 0.3);
        cloud(ctx, cx, cy, cw);
      }
    }

    // The far range, then the near one: the near one drifts and leans further.
    blit(ctx, b.far, w, h, Math.sin(t * 0.05) * w * 0.012 - lean * w * 0.012);
    blit(ctx, b.near, w, h, Math.sin(t * 0.07 + 1) * w * 0.02 - lean * w * 0.03);

    // What lives in the air or the water.
    if (!o.calm) particles(ctx, kind, p, dark, w, h, t, e);
  }

  /** A soft cloud, painted once: puffs with soft edges. */
  let cloudImg = null;
  function cloud(ctx, cx, cy, cw) {
    if (!cloudImg) {
      cloudImg = document.createElement("canvas");
      cloudImg.width = 160;
      cloudImg.height = 64;
      const x = cloudImg.getContext("2d");
      for (const [px, py, r, a] of [
        [40, 40, 22, 0.7],
        [66, 30, 28, 0.8],
        [96, 32, 24, 0.75],
        [120, 42, 18, 0.65],
        [80, 46, 26, 0.6],
      ]) {
        const g = x.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
        g.addColorStop(0.6, `rgba(255, 255, 255, ${a * 0.6})`);
        g.addColorStop(1, "rgba(255, 255, 255, 0)");
        x.fillStyle = g;
        x.fillRect(px - r, py - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 0.85;
    ctx.drawImage(cloudImg, cx - cw / 2, cy - cw * 0.2, cw, cw * 0.4);
    ctx.globalAlpha = 1;
  }

  function particles(ctx, kind, p, dark, w, h, t, e) {
    const img = dot(p.air);
    const stir = 1 + e * 1.5;
    if (kind === "sea") {
      // Air bubbles rising and wobbling, a ring with a glint each.
      ctx.strokeStyle = `rgba(${p.air}, ${dark ? 0.35 : 0.7})`;
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 16; i++) {
        const sp = h * (0.05 + hash(i, 1) * 0.07) * stir;
        const y = h - ((hash(i, 2) * h + t * sp) % (h + 20));
        const x = hash(i, 3) * w + Math.sin(t * 1.3 + i) * 4;
        const r = 1.2 + hash(i, 4) * 2.6;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.stroke();
        ctx.drawImage(img, x - r * 0.9, y - r * 1.1, r, r);
      }
      return;
    }
    if (p.flies) {
      // Fireflies wander and blink.
      for (let i = 0; i < 14; i++) {
        const x = (hash(i, 1) * w + Math.sin(t * 0.3 + i * 2.1) * w * 0.06) % w;
        const y = h * (0.45 + hash(i, 2) * 0.4) + Math.sin(t * 0.47 + i) * h * 0.03;
        const blink = Math.max(0, Math.sin(t * (0.9 + hash(i, 3)) + i * 1.7));
        const s = 3 + blink * 5 * stir;
        ctx.globalAlpha = 0.15 + blink * 0.85;
        ctx.drawImage(img, x - s, y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (p.snow) {
      // Snow drifting down.
      for (let i = 0; i < 22; i++) {
        const sp = h * (0.03 + hash(i, 1) * 0.04);
        const y = ((hash(i, 2) * h + t * sp) % (h + 10)) - 5;
        const x = (hash(i, 3) * w + Math.sin(t * 0.6 + i) * 8 + w) % w;
        const s = 1.2 + hash(i, 4) * 2.2;
        ctx.globalAlpha = dark ? 0.6 : 0.95;
        ctx.drawImage(img, x - s, y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (kind === "meadow") {
      // Seeds floating sideways on a breeze.
      for (let i = 0; i < 12; i++) {
        const sp = w * (0.02 + hash(i, 1) * 0.03) * stir;
        const x = ((hash(i, 2) * w + t * sp) % (w + 20)) - 10;
        const y = h * (0.2 + hash(i, 3) * 0.55) + Math.sin(t * 0.8 + i) * h * 0.02;
        const s = 1.6 + hash(i, 4) * 1.8;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(img, x - s, y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
      return;
    }
    // Motes of light rising through warm air.
    for (let i = 0; i < 14; i++) {
      const sp = h * (0.02 + hash(i, 1) * 0.03) * stir;
      const y = h - ((hash(i, 2) * h + t * sp) % (h + 10));
      const x = hash(i, 3) * w + Math.sin(t * 0.5 + i * 1.3) * 6;
      const s = 1.5 + hash(i, 4) * 2.5;
      ctx.globalAlpha = (dark ? 0.55 : 0.75) * (0.5 + 0.5 * Math.sin(t + i));
      ctx.drawImage(img, x - s, y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  return {
    draw,
    clear() {
      cache.clear();
    },
  };
}
