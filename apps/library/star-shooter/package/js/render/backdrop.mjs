// The void sea behind the play: a deep gradient, two layers of nebula, three layers of stars and each sector's own
// set pieces (light from above in the shallows, kelp at the sides, coral spires, far lanterns, giant ribs), each
// painted once into a tile and scrolled at its own speed for depth. Moving costs a few stamps a frame.

const TAU = Math.PI * 2;

export const SCENES = {
  shallows: {
    sky: ["#03202e", "#06405a", "#0a6a7c"],
    neb: ["60,220,230", "90,160,255", "170,255,230"],
    star: "220,250,255",
    piece: "rays",
    accent: "#3fd4c9",
  },
  kelp: {
    sky: ["#021c16", "#06352a", "#0c4f38"],
    neb: ["60,220,140", "190,255,120", "40,170,160"],
    star: "220,255,230",
    piece: "kelp",
    accent: "#5fe08a",
  },
  coral: {
    sky: ["#1e0616", "#3a0e2c", "#5a1a3e"],
    neb: ["255,110,150", "255,180,120", "190,90,230"],
    star: "255,230,240",
    piece: "coral",
    accent: "#ff7f9e",
  },
  trench: {
    sky: ["#02040f", "#060b24", "#0c1438"],
    neb: ["60,90,220", "255,200,110", "110,70,210"],
    star: "200,215,255",
    piece: "lights",
    accent: "#ffc45c",
  },
  hollow: {
    sky: ["#0d0718", "#1c1030", "#2c1a40"],
    neb: ["160,110,230", "120,240,255", "255,120,170"],
    star: "235,225,255",
    piece: "ribs",
    accent: "#b48cff",
  },
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Draws f at y, and once more a tile above and below, so the tile joins itself when it scrolls. */
function wrap(th, y, f) {
  f(y);
  f(y - th);
  f(y + th);
}

export function createBackdrop() {
  let key = "shallows";
  let w = 360;
  let h = 640;
  let q = 1;
  let layers = null;

  function build() {
    const sc = SCENES[key];
    const r = rng(key.length * 7919 + key.charCodeAt(0));
    const th = Math.round(h * 1.25);
    const sky = canvas(4, 256);
    const sx = sky.getContext("2d");
    const g = sx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, sc.sky[0]);
    g.addColorStop(0.55, sc.sky[1]);
    g.addColorStop(1, sc.sky[2]);
    sx.fillStyle = g;
    sx.fillRect(0, 0, 4, 256);

    const neb = (n, rmin, rmax, alpha, stretch) => {
      const c = canvas(w * q, th * q);
      const x = c.getContext("2d");
      x.scale(q, q);
      x.globalCompositeOperation = "lighter";
      for (let i = 0; i < n; i++) {
        const col = sc.neb[i % sc.neb.length];
        const cx = r() * w;
        const cy = r() * th;
        const rr = rmin + r() * (rmax - rmin);
        const a = alpha * (0.4 + r() * 0.6);
        const rot = r() * TAU;
        wrap(th, cy, (yy) => {
          x.save();
          x.translate(cx, yy);
          x.rotate(rot);
          x.scale(stretch, 1);
          const gr = x.createRadialGradient(0, 0, 0, 0, 0, rr);
          gr.addColorStop(0, `rgba(${col},${a})`);
          gr.addColorStop(0.5, `rgba(${col},${a * 0.35})`);
          gr.addColorStop(1, `rgba(${col},0)`);
          x.fillStyle = gr;
          x.beginPath();
          x.arc(0, 0, rr, 0, TAU);
          x.fill();
          x.restore();
        });
      }
      // Dark dust between the clouds.
      x.globalCompositeOperation = "source-over";
      for (let i = 0; i < n / 2; i++) {
        const cx = r() * w;
        const cy = r() * th;
        const rr = rmin * 0.6 + r() * rmax * 0.5;
        wrap(th, cy, (yy) => {
          const gr = x.createRadialGradient(cx, yy, 0, cx, yy, rr);
          gr.addColorStop(0, "rgba(0,0,8,0.28)");
          gr.addColorStop(1, "rgba(0,0,8,0)");
          x.fillStyle = gr;
          x.beginPath();
          x.arc(cx, yy, rr, 0, TAU);
          x.fill();
        });
      }
      return c;
    };

    const stars = (n, size, alpha, cross) => {
      const c = canvas(w * q, th * q);
      const x = c.getContext("2d");
      x.scale(q, q);
      for (let i = 0; i < n; i++) {
        const cx = r() * w;
        const cy = r() * th;
        const s = size * (0.5 + r());
        const a = alpha * (0.4 + r() * 0.6);
        const crossed = cross && r() < 0.5;
        wrap(th, cy, (yy) => {
          x.fillStyle = `rgba(${sc.star},${a})`;
          x.beginPath();
          x.arc(cx, yy, s, 0, TAU);
          x.fill();
          if (crossed) {
            x.strokeStyle = `rgba(${sc.star},${a * 0.5})`;
            x.lineWidth = 0.6;
            x.beginPath();
            x.moveTo(cx - s * 4, yy);
            x.lineTo(cx + s * 4, yy);
            x.moveTo(cx, yy - s * 4);
            x.lineTo(cx, yy + s * 4);
            x.stroke();
          }
        });
      }
      return c;
    };

    const piece = () => {
      const c = canvas(w * q, th * q);
      const x = c.getContext("2d");
      x.scale(q, q);
      // Each piece is placed once; its copies a tile above and below join the tile to itself.
      const side = (f) => {
        for (let i = 0; i < 7; i++) {
          const left = i % 2 === 0;
          const cy = r() * th;
          const px = left ? r() * w * 0.12 : w - r() * w * 0.12;
          wrap(th, cy, (yy) => f(px, yy, left));
        }
      };
      if (sc.piece === "kelp") {
        side((px, py, left) => {
          x.strokeStyle = "rgba(4,30,20,0.85)";
          x.lineWidth = 7;
          x.lineCap = "round";
          x.beginPath();
          x.moveTo(px, py + 140);
          x.bezierCurveTo(
            px + (left ? 30 : -30),
            py + 70,
            px + (left ? -20 : 20),
            py + 30,
            px + (left ? 14 : -14),
            py - 40,
          );
          x.stroke();
          for (let k = 0; k < 4; k++) {
            const gy = py + 100 - k * 34;
            const gr = x.createRadialGradient(px, gy, 0, px, gy, 9);
            gr.addColorStop(0, "rgba(190,255,140,0.8)");
            gr.addColorStop(1, "rgba(190,255,140,0)");
            x.fillStyle = gr;
            x.beginPath();
            x.arc(px + (left ? 6 : -6), gy, 9, 0, TAU);
            x.fill();
          }
        });
      } else if (sc.piece === "coral") {
        side((px, py, left) => {
          x.fillStyle = "rgba(40,6,24,0.88)";
          for (let k = 0; k < 4; k++) {
            x.beginPath();
            x.ellipse(px + (left ? k * 6 : -k * 6), py + k * 26, 16 - k * 2, 30 - k * 3, left ? 0.3 : -0.3, 0, TAU);
            x.fill();
          }
          const gr = x.createRadialGradient(px, py - 10, 0, px, py - 10, 14);
          gr.addColorStop(0, "rgba(255,170,190,0.7)");
          gr.addColorStop(1, "rgba(255,170,190,0)");
          x.fillStyle = gr;
          x.beginPath();
          x.arc(px, py - 10, 14, 0, TAU);
          x.fill();
        });
      } else if (sc.piece === "ribs") {
        side((px, py, left) => {
          x.strokeStyle = "rgba(220,200,240,0.16)";
          x.lineWidth = 12;
          x.lineCap = "round";
          x.beginPath();
          x.moveTo(left ? -10 : w + 10, py);
          x.quadraticCurveTo(left ? w * 0.22 : w * 0.78, py + 40, left ? w * 0.08 : w * 0.92, py + 150);
          x.stroke();
        });
      } else if (sc.piece === "lights") {
        for (let i = 0; i < 22; i++) {
          const cx = r() * w;
          const cy = r() * th;
          const rr = 3 + r() * 7;
          wrap(th, cy, (yy) => {
            const gr = x.createRadialGradient(cx, yy, 0, cx, yy, rr * 3);
            gr.addColorStop(0, "rgba(255,210,120,0.55)");
            gr.addColorStop(0.3, "rgba(255,210,120,0.15)");
            gr.addColorStop(1, "rgba(255,210,120,0)");
            x.fillStyle = gr;
            x.beginPath();
            x.arc(cx, yy, rr * 3, 0, TAU);
            x.fill();
          });
        }
      } else {
        // The shallows: motes in the water.
        for (let i = 0; i < 40; i++) {
          const cx = r() * w;
          const cy = r() * th;
          const rad = 1 + r() * 1.5;
          wrap(th, cy, (yy) => {
            x.fillStyle = "rgba(200,255,250,0.22)";
            x.beginPath();
            x.arc(cx, yy, rad, 0, TAU);
            x.fill();
          });
        }
      }
      return c;
    };

    let rays = null;
    if (sc.piece === "rays") {
      rays = canvas(w * q, h * q);
      const x = rays.getContext("2d");
      x.scale(q, q);
      x.globalCompositeOperation = "lighter";
      for (let i = 0; i < 5; i++) {
        const x0 = w * (0.1 + i * 0.2 + (r() - 0.5) * 0.1);
        const gr = x.createLinearGradient(0, 0, 0, h * 0.8);
        gr.addColorStop(0, "rgba(180,255,250,0.16)");
        gr.addColorStop(1, "rgba(180,255,250,0)");
        x.fillStyle = gr;
        x.beginPath();
        x.moveTo(x0 - 14, 0);
        x.lineTo(x0 + 14, 0);
        x.lineTo(x0 + 70, h * 0.8);
        x.lineTo(x0 + 10, h * 0.8);
        x.closePath();
        x.fill();
      }
    }
    layers = {
      th,
      sky,
      far: neb(16, w * 0.25, w * 0.6, 0.22, 1.6),
      near: neb(12, w * 0.12, w * 0.3, 0.2, 2.6),
      s1: stars(Math.round((w * th) / 900), 0.55, 0.55, false),
      s2: stars(Math.round((w * th) / 3200), 0.9, 0.8, true),
      s3: stars(Math.round((w * th) / 12000), 1.4, 0.95, true),
      piece: piece(),
      rays,
    };
  }

  return {
    get key() {
      return key;
    },
    setScene(next) {
      const k = SCENES[next] ? next : "shallows";
      if (k !== key || !layers) {
        key = k;
        layers = null;
      }
    },
    /** Width and height in CSS pixels; the tiles are painted at `quality` device pixels a CSS pixel. */
    resize(cw, ch, quality) {
      if (Math.round(cw) !== w || Math.round(ch) !== h || Math.abs(quality - q) > 0.01) {
        w = Math.round(cw);
        h = Math.round(ch);
        q = quality;
        layers = null;
      }
    },
    /** Draws the backdrop at time t (seconds of motion), the context in CSS pixels. `speed` scales the scrolling. */
    draw(ctx, t, speed = 1, unit = 1) {
      if (!layers) build();
      const L = layers;
      ctx.drawImage(L.sky, 0, 0, w, h);
      const off = (c, v) => {
        const y = (((t * v * speed * unit) % L.th) + L.th) % L.th;
        ctx.drawImage(c, 0, y - L.th, w, L.th);
        ctx.drawImage(c, 0, y, w, L.th);
      };
      off(L.far, 5);
      off(L.s1, 12);
      off(L.near, 16);
      off(L.s2, 30);
      if (L.rays) {
        ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 0.5);
        ctx.drawImage(L.rays, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      off(L.piece, 44);
      off(L.s3, 70);
    },
  };
}
