// The game's sounds, made as they play with Web Audio: no sound files. The ship's fire ticks softly; creatures pop
// with a pitch that falls with their size; shots turned to light shimmer up a pentatonic scale; a hit thuds and a
// ward rings like glass; the tide sweeps up; a warning horn pulses before a boss. A boss breaking apart booms once
// per part, each lower than the last, then the heart: a deep drop with a long shimmer. Sound starts after the first
// tap, and a phone without Web Audio stays silent.

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];

export function createSound() {
  let ctx = null;
  let out = null;
  let noise = null;
  let enabled = true;
  const last = new Map();

  const supported = () => typeof window !== "undefined" && Boolean(window.AudioContext || window.webkitAudioContext);

  /** Creates or wakes the audio; call it from a tap (click, pointerup, touchend or a key). */
  function unlock() {
    if (!enabled || !supported()) return;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC({ latencyHint: "interactive" });
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 10;
        comp.ratio.value = 5;
        out = ctx.createGain();
        out.gain.value = 0.42;
        out.connect(comp);
        comp.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 0.6);
        noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noise.getChannelData(0);
        let s = 97531;
        for (let i = 0; i < len; i++) {
          s = (s * 1103515245 + 12345) >>> 0;
          d[i] = (s / 4294967296) * 2 - 1;
        }
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch (e) {
      ctx = null;
    }
  }
  const suspend = () => {
    if (ctx && ctx.state === "running") ctx.suspend().catch(() => {});
  };
  const resume = () => {
    if (ctx && enabled && ctx.state !== "running") ctx.resume().catch(() => {});
  };

  function ready(name, gap) {
    if (!enabled || !ctx || ctx.state !== "running") return false;
    const now = ctx.currentTime;
    if (gap && now - (last.get(name) || -1) < gap) return false;
    last.set(name, now);
    return true;
  }

  function tone(type, f0, f1, dur, vol, when = 0) {
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function hiss(dur, vol, f0, f1, when = 0, q = 0.8) {
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  const note = (i, base = 523.25) => base * 2 ** (SCALE[i % SCALE.length] / 12 + Math.floor(i / SCALE.length));

  return {
    unlock,
    suspend,
    resume,
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled) suspend();
      else resume();
    },
    fire(weapon) {
      if (!ready("fire", 0.13)) return;
      const f = { needle: 1800, fan: 1300, seeker: 2200, lance: 900 }[weapon] || 1600;
      hiss(0.04, 0.05, f, f * 0.6, 0, 3);
    },
    hitTick() {
      if (ready("tick", 0.05)) tone("square", 1400, 900, 0.025, 0.025);
    },
    kill(r) {
      if (!ready("kill", 0.03)) return;
      const f = 900 - r * 22;
      tone("triangle", f, f * 0.45, 0.14, 0.12);
      hiss(0.16, 0.1, 2400 - r * 50, 300, 0, 1.2);
    },
    volley() {
      if (ready("volley", 0.12)) tone("sine", 520, 380, 0.08, 0.035);
    },
    shimmer(n) {
      if (!ready("shimmer", 0.25)) return;
      for (let i = 0; i < Math.min(6, 2 + Math.floor(n / 8)); i++)
        tone("sine", note(i + 3), null, 0.18, 0.04, i * 0.035);
    },
    shard(streak) {
      if (ready("shard", 0.05)) tone("sine", note(Math.min(14, streak % 15), 1046.5), null, 0.07, 0.035);
    },
    pickup() {
      if (!ready("pickup", 0.1)) return;
      [0, 2, 4, 5].forEach((k, i) => tone("triangle", note(k, 659.25), null, 0.16, 0.08, i * 0.05));
    },
    hit() {
      if (!ready("hit", 0.2)) return;
      tone("sawtooth", 160, 50, 0.35, 0.2);
      hiss(0.35, 0.22, 900, 90, 0, 0.7);
    },
    ward() {
      if (!ready("ward", 0.2)) return;
      for (let i = 0; i < 5; i++) tone("sine", 2400 + i * 330, 1800, 0.25, 0.05, i * 0.02);
      hiss(0.2, 0.08, 6000, 2500, 0, 2);
    },
    tide() {
      if (!ready("tide", 0.3)) return;
      hiss(0.7, 0.18, 300, 4000, 0, 0.6);
      tone("sine", 220, 880, 0.6, 0.12);
      tone("triangle", note(5, 523.25), null, 0.8, 0.07, 0.25);
    },
    laneWarn() {
      if (ready("lane", 0.4)) tone("sine", 420, 980, 0.9, 0.05);
    },
    laneBurn() {
      if (ready("burn", 0.2)) hiss(0.5, 0.14, 2000, 600, 0, 0.6);
    },
    warn() {
      if (!ready("warn", 1)) return;
      for (let i = 0; i < 3; i++) {
        tone("sawtooth", 110, 104, 0.42, 0.09, i * 0.62);
        tone("sine", 165, 160, 0.42, 0.08, i * 0.62);
      }
    },
    crack() {
      if (!ready("crack", 0.15)) return;
      hiss(0.4, 0.22, 1400, 120, 0, 0.9);
      tone("triangle", 140, 60, 0.4, 0.14);
    },
    chain(i) {
      if (!ready(`chain${i % 4}`, 0.02)) return;
      const f = Math.max(50, 180 - i * 14);
      tone("triangle", f, f * 0.4, 0.4, 0.18);
      hiss(0.35, 0.2, 1800 - i * 120, 140, 0, 0.8);
    },
    final() {
      if (!ready("final", 0.5)) return;
      tone("sine", 90, 28, 1.6, 0.34);
      hiss(1.3, 0.3, 2600, 60, 0, 0.5);
      for (let i = 0; i < 6; i++) tone("sine", note(i + 5, 523.25), null, 1.2, 0.035, 0.25 + i * 0.07);
    },
    clear() {
      if (!ready("clear", 0.5)) return;
      [0, 2, 4, 7].forEach((k, i) => tone("triangle", note(k, 392), null, 0.7, 0.09, i * 0.09));
    },
    over() {
      if (!ready("over", 0.5)) return;
      tone("triangle", 392, 98, 1.1, 0.12);
      hiss(0.9, 0.16, 1200, 80, 0, 0.6);
    },
    tap() {
      if (ready("tap", 0.05)) tone("sine", 880, 660, 0.05, 0.04);
    },
    buy() {
      if (!ready("buy", 0.2)) return;
      [0, 4, 7, 12].forEach((k, i) => tone("triangle", 523.25 * 2 ** (k / 12), null, 0.3, 0.08, i * 0.06));
    },
    count() {
      if (ready("count", 0.07)) tone("sine", 1500, null, 0.03, 0.03);
    },
  };
}
