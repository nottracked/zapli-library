// Every sound of the game, synthesised with Web Audio as it plays: no sound files. The context starts on the first
// tap (browsers allow sound only after one) and is suspended while the page is hidden. Each sound is a few
// oscillators or a short burst of noise through a filter, with its own envelope.

export function createSound() {
  let ctx = null;
  let master = null;
  let noise = null;
  let on = true;

  function ensure() {
    if (!on) return null;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 0.6);
        noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noise.getChannelData(0);
        let seed = 12345;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1103515245 + 12345) >>> 0;
          data[i] = (seed / 4294967296) * 2 - 1;
        }
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function tone(freq, start, dur, { type = "sine", gain = 0.2, to = null, attack = 0.005, filter = null } = {}) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + start;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = filter;
      osc.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function hiss(start, dur, { gain = 0.2, from = 2000, to = 400, type = "lowpass", q = 1 } = {}) {
    const c = ensure();
    if (!c || !noise) return;
    const t = c.currentTime + start;
    const src = c.createBufferSource();
    src.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  const semi = (base, n) => base * Math.pow(2, n / 12);
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

  return {
    setOn(v) {
      on = Boolean(v);
      if (!on && ctx) ctx.suspend().catch(() => {});
    },
    /** Starts the context from a tap. */
    unlock() {
      ensure();
    },
    suspend() {
      if (ctx && ctx.state === "running") ctx.suspend().catch(() => {});
    },
    resume() {
      if (ctx && on && ctx.state !== "running") ctx.resume().catch(() => {});
    },
    eat(combo = 0) {
      const n = SCALE[Math.min(SCALE.length - 1, Math.max(0, combo - 1))];
      tone(semi(520, n), 0, 0.12, { type: "triangle", gain: 0.22, to: semi(780, n) });
      tone(semi(1040, n), 0.02, 0.08, { gain: 0.06 });
      tone(140, 0.03, 0.12, { gain: 0.12, to: 70 });
    },
    honey() {
      [0, 4, 7, 12].forEach((n, i) => tone(semi(660, n), i * 0.05, 0.22, { type: "triangle", gain: 0.12 }));
    },
    pickup() {
      for (let i = 0; i < 5; i++) tone(semi(880, i * 3), i * 0.035, 0.14, { gain: 0.08 });
      hiss(0, 0.2, { gain: 0.05, from: 6000, to: 2500, type: "bandpass", q: 2 });
    },
    effectEnd() {
      tone(700, 0, 0.18, { type: "triangle", gain: 0.08, to: 380 });
    },
    mult(m, up) {
      if (up) tone(semi(440, m * 2), 0, 0.09, { type: "square", gain: 0.04, filter: 2400 });
      else tone(semi(440, m * 2), 0, 0.14, { type: "sine", gain: 0.05, to: semi(440, m * 2 - 3) });
    },
    grace() {
      tone(300, 0, 0.07, { type: "square", gain: 0.05, filter: 1200 });
    },
    crash() {
      tone(110, 0, 0.45, { gain: 0.35, to: 38 });
      hiss(0, 0.35, { gain: 0.18, from: 1800, to: 120 });
      tone(220, 0.05, 0.25, { type: "sawtooth", gain: 0.05, to: 90, filter: 900 });
    },
    burst(big) {
      hiss(0, big ? 0.55 : 0.35, { gain: 0.16, from: 300, to: 3200, type: "bandpass", q: 1.2 });
      tone(90, 0, 0.35, { gain: 0.22, to: 45 });
      const notes = [0, 4, 7, 11, 14, 19];
      notes.slice(0, big ? 6 : 4).forEach((n, i) => tone(semi(990, n), 0.12 + i * 0.05, 0.2, { gain: 0.06 }));
    },
    unlock2() {
      tone(1568, 0, 0.12, { gain: 0.09 });
      tone(2093, 0.06, 0.2, { gain: 0.08 });
      tone(1580, 0.06, 0.2, { gain: 0.04 });
    },
    portal() {
      hiss(0, 0.3, { gain: 0.1, from: 400, to: 2600, type: "bandpass", q: 4 });
      tone(330, 0, 0.25, { gain: 0.05, to: 660 });
    },
    exitOpen() {
      [0, 4, 7].forEach((n, i) => tone(semi(392, n), i * 0.08, 0.4, { type: "triangle", gain: 0.1 }));
    },
    win() {
      [0, 4, 7, 12, 16].forEach((n, i) => tone(semi(523, n), i * 0.09, 0.35, { type: "triangle", gain: 0.13 }));
    },
    star(i) {
      tone(semi(784, i * 4), 0, 0.4, { gain: 0.14 });
      tone(semi(1568, i * 4), 0, 0.25, { gain: 0.04 });
    },
    lose() {
      [7, 3, 0].forEach((n, i) => tone(semi(330, n), i * 0.11, 0.3, { type: "triangle", gain: 0.1 }));
    },
    tick() {
      tone(1200, 0, 0.04, { type: "square", gain: 0.03, filter: 3000 });
    },
    tap() {
      tone(660, 0, 0.05, { type: "triangle", gain: 0.05 });
    },
    unlockReward() {
      [0, 7, 12, 19, 24].forEach((n, i) => tone(semi(523, n), i * 0.07, 0.3, { gain: 0.09 }));
    },
  };
}
