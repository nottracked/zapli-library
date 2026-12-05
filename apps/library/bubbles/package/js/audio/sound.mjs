// The game's sounds, made as they play with Web Audio: no sound files. A bubble pops with a quick rising "blip", a
// group pops near the shot first and climbs a five-note scale as it goes, with a body that grows with the group;
// drops fall away in a soft glide and knock on the walls, sparks crackle and ripples whoosh. A big moment booms and
// rings, the shots left after a clear plink as they splash down, a result's figures tick as they count and each of
// its stars rings a step higher. Sound starts only after the player's first tap (browsers and phones allow nothing
// earlier), and a phone without Web Audio stays silent.

const SCALE = [0, 2, 4, 7, 9]; // a major pentatonic scale, in semitones
const BASE = 523.25; // C5

export function createSound() {
  let ctx = null;
  let out = null;
  let noise = null;
  let enabled = true;
  let voices = 0;
  const last = new Map();

  function supported() {
    return typeof window !== "undefined" && Boolean(window.AudioContext || window.webkitAudioContext);
  }

  /** Creates or wakes the audio; call it from a tap (click, pointerup, touchend or a key). */
  function unlock() {
    if (!enabled || !supported()) return;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC({ latencyHint: "interactive" });
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 10;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;
        out = ctx.createGain();
        out.gain.value = 0.5;
        out.connect(comp);
        comp.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 0.5);
        noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noise.getChannelData(0);
        let seed = 24680;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1103515245 + 12345) >>> 0;
          data[i] = (seed / 4294967296) * 2 - 1;
        }
      }
      // A phone may suspend audio (or iOS "interrupt" it, after a call): wake it on every tap.
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch (e) {
      ctx = null;
    }
  }

  function suspend() {
    if (ctx && ctx.state === "running") ctx.suspend().catch(() => {});
  }

  function resume() {
    if (ctx && enabled && ctx.state !== "running") ctx.resume().catch(() => {});
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    if (!enabled) suspend();
    else resume();
  }

  function ready(name, gap) {
    if (!enabled || !ctx || ctx.state !== "running" || voices > 40) return false;
    const now = ctx.currentTime;
    if (gap && now - (last.get(name) || -1) < gap) return false;
    last.set(name, now);
    return true;
  }

  /** One voice: an oscillator with an envelope, from f0 gliding to f1. */
  function tone(type, f0, f1, dur, vol, when = 0) {
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
    voices++;
    o.onended = () => {
      voices--;
      g.disconnect();
    };
  }

  /** A burst of filtered noise. */
  function hiss(type, f0, f1, q, dur, vol, when = 0) {
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
    voices++;
    src.onended = () => {
      voices--;
      g.disconnect();
    };
  }

  const note = (step) => {
    const octave = Math.floor(step / SCALE.length);
    return BASE * Math.pow(2, (SCALE[step % SCALE.length] + 12 * octave) / 12);
  };

  /** One bubble popping: a short sine that leaps up, with a wet click. */
  function blip(f, when, vol) {
    tone("sine", f * 0.62, f * 1.5, 0.07, vol, when);
    tone("sine", f * 1.5, f * 1.3, 0.05, vol * 0.4, when + 0.012);
    hiss("bandpass", 3200, 2400, 2.5, 0.025, vol * 0.45, when);
  }

  const sounds = {
    shoot() {
      hiss("bandpass", 600, 2200, 1.6, 0.14, 0.14);
      tone("sine", 300, 560, 0.1, 0.12);
    },
    bounce() {
      tone("sine", 1250, 1180, 0.05, 0.07);
    },
    swap() {
      tone("triangle", 880, 880, 0.035, 0.08);
      tone("triangle", 1175, 1175, 0.035, 0.08, 0.06);
    },
    /** The shot settles without popping anything: a soft glassy knock. */
    miss() {
      tone("sine", 260, 190, 0.12, 0.22);
      tone("triangle", 780, 700, 0.04, 0.05);
    },
    /** A group pops, near the shot first, each a step higher on the scale; a bigger group has more body. */
    pop({ cells, streak }) {
      const n = (cells || []).length;
      const list = (cells || []).slice(0, 14);
      const lift = Math.min(5, Math.max(0, (streak || 1) - 1));
      list.forEach((p, i) => {
        const when = Math.min(0.5, (p.d || 0) * 0.035) + i * 0.004;
        blip(note(Math.min(14, lift + i)), when, 0.26);
      });
      if (n >= 4) tone("sine", 170, 70, 0.16 + n * 0.008, Math.min(0.34, 0.08 + n * 0.02));
      if (n > 8) hiss("highpass", 4000, 6000, 0.7, 0.25, Math.min(0.14, 0.04 + n * 0.006), 0.1);
    },
    /** Many bubbles in one shot: a deep boom under a rising bell chord. */
    big({ n }) {
      tone("sine", 120, 45, 0.8, 0.36);
      hiss("lowpass", 3200, 180, 0.7, 0.9, 0.2);
      [0, 4, 7, 12, 16].forEach((st, i) =>
        tone(
          "sine",
          BASE * 2 * Math.pow(2, st / 12),
          null,
          0.9,
          Math.min(0.09, 0.05 + (n || 0) * 0.002),
          0.2 + i * 0.07,
        ),
      );
    },
    /** A falling bubble knocks on a wall or the floor: a small glassy tock. */
    knock({ v }) {
      const a = Math.max(0.2, Math.min(1, v || 0.5));
      tone("sine", 1900, 1650, 0.045, 0.06 * a);
      tone("triangle", 820, 760, 0.035, 0.04 * a);
    },
    /** One of the shots left splashes down after a clear: a plink, a step higher each. */
    plink({ n }) {
      const f = note(5 + ((n || 0) % 10));
      tone("sine", f, f * 1.02, 0.2, 0.14);
      tone("sine", f * 2, null, 0.08, 0.05, 0.01);
    },
    /** A figure of the result counting up. */
    tick() {
      tone("triangle", 2300, 2200, 0.018, 0.035);
    },
    /** Dropped bubbles fall away: a soft glide down, a little fuller the more there are. */
    fall({ cells }) {
      const n = (cells || []).length;
      tone("triangle", 720, 240, 0.42, Math.min(0.22, 0.08 + n * 0.012), 0.05);
      tone("sine", 360, 120, 0.5, Math.min(0.18, 0.05 + n * 0.01), 0.08);
      if (n >= 6)
        [0, 4, 7, 12].forEach((st, i) =>
          tone("sine", BASE * 2 * Math.pow(2, st / 12), null, 0.22, 0.06, 0.25 + i * 0.06),
        );
    },
    spark() {
      hiss("highpass", 2500, 5000, 0.8, 0.22, 0.22);
      tone("square", 1600, 600, 0.12, 0.05);
      tone("sine", 140, 60, 0.25, 0.3);
    },
    ripple() {
      tone("sine", 200, 80, 0.45, 0.35);
      hiss("lowpass", 2400, 260, 0.9, 0.5, 0.22);
    },
    ceiling() {
      tone("sine", 90, 55, 0.5, 0.4);
      hiss("lowpass", 700, 150, 0.8, 0.4, 0.18);
    },
    push() {
      tone("sine", 120, 80, 0.3, 0.25);
      hiss("lowpass", 900, 200, 0.8, 0.25, 0.1);
    },
    award() {
      [0, 4, 7, 11, 14].forEach((st, i) => tone("triangle", BASE * Math.pow(2, st / 12), null, 0.18, 0.14, i * 0.05));
    },
    wave() {
      tone("triangle", BASE, null, 0.2, 0.16);
      tone("triangle", BASE * 1.5, null, 0.3, 0.16, 0.12);
    },
    /** The game is lost: a soft falling sigh, not a buzzer. */
    over() {
      [0, -3, -7].forEach((st, i) => tone("sine", 392 * Math.pow(2, st / 12), null, 0.4, 0.15, i * 0.16));
      hiss("lowpass", 900, 200, 0.6, 0.5, 0.05, 0.1);
    },
    /** The field is clear: a rising arpeggio and a shimmer. */
    clear() {
      [0, 4, 7, 12, 16].forEach((st, i) => tone("triangle", BASE * Math.pow(2, st / 12), null, 0.32, 0.22, i * 0.08));
      [0, 7].forEach((st, i) => tone("sine", BASE * 2 * Math.pow(2, st / 12), null, 0.7, 0.06, 0.42 + i * 0.05));
    },
    refill() {
      sounds.clear();
    },
    /** A star lands on the results: a bell, a step higher for each, with a sparkle on top. */
    star({ n }) {
      const f = BASE * Math.pow(2, [0, 4, 7][Math.max(0, Math.min(2, n || 0))] / 12);
      tone("sine", f, null, 0.6, 0.22);
      tone("sine", f * 2, null, 0.35, 0.08);
      tone("sine", f * 3.01, null, 0.18, 0.04);
      hiss("highpass", 6000, 9000, 0.8, 0.12, 0.05);
    },
  };

  const GAPS = { bounce: 0.05, shoot: 0.05, swap: 0.05, miss: 0.05, knock: 0.035, plink: 0.03, tick: 0.045 };

  /** Plays a sound by name (an event of the game, or "star"). */
  function play(name, data) {
    const fn = sounds[name];
    if (!fn || !ready(name, GAPS[name])) return;
    try {
      fn(data || {});
    } catch (e) {
      // A sound that cannot play is skipped; the game goes on.
    }
  }

  return { unlock, suspend, resume, setEnabled, play, supported };
}
