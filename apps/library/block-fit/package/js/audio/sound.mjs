// The game's sounds, made as they play with Web Audio: no sound files. Picking up a piece gives a light tick, a piece
// lands with a click and a soft knock (a short low sine), a cleared line rings a chime that climbs a pentatonic scale
// with each line and each clear in a row, its blocks break with a crackle and a few glassy tinkles, several lines at
// once add a whoosh of light, and a piece that does not fit springs back with a soft bounce. A sound can be asked for
// a moment ahead (`at`, in seconds), so it lands with what moves. Sound starts only after the player's first tap
// (phones allow nothing earlier), and a phone without Web Audio stays silent.

const SCALE = [0, 2, 4, 7, 9]; // a major pentatonic scale, in semitones
const BASE = 392; // G4

export function createSound() {
  let ctx = null;
  let out = null;
  let noise = null;
  let enabled = true;
  let voices = 0;
  let base = 0; // how far ahead the sound being made starts, in seconds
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
        comp.threshold.value = -16;
        comp.knee.value = 10;
        comp.ratio.value = 5;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;
        out = ctx.createGain();
        out.gain.value = 0.5;
        out.connect(comp);
        comp.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 0.4);
        noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noise.getChannelData(0);
        let seed = 13579;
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
    const t = ctx.currentTime + base + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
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
    const t = ctx.currentTime + base + when;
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
    src.start(t, (voices % 7) * 0.03);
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

  /** A soft bell: a sine with a quieter overtone. */
  function bell(f, when, vol, dur = 0.5) {
    tone("sine", f, null, dur, vol, when);
    tone("sine", f * 2.01, null, dur * 0.5, vol * 0.25, when);
  }

  const sounds = {
    pick() {
      tone("triangle", 1320, 1500, 0.04, 0.06);
    },
    /** A piece lands: a crisp click, then a short low knock, a little fuller for a larger piece. */
    place({ size }) {
      const k = Math.min(1, (size || 1) / 6);
      tone("triangle", 2400, 1500, 0.018, 0.07);
      tone("sine", 210 - k * 50, 120, 0.12, 0.26 + k * 0.08);
      hiss("lowpass", 1400, 500, 0.8, 0.05, 0.08);
    },
    /** Lines clear: one chime a line, rising, and higher with each clear in a row. */
    clear({ lines, chain }) {
      const lift = Math.min(6, Math.max(0, (chain || 1) - 1));
      const n = Math.min(6, lines || 1);
      for (let i = 0; i < n; i++) bell(note(5 + lift + i * 2), i * 0.07, 0.2);
      hiss("highpass", 3000, 6000, 0.7, 0.25 + n * 0.05, 0.06, 0.02);
    },
    /** The cleared blocks break: a crackle of short bursts and a few glassy tinkles, more for a bigger clear. */
    shatter({ lines, chain }) {
      const k = Math.min(5, (lines || 1) + Math.max(0, (chain || 1) - 1) * 0.5);
      const bursts = Math.round(3 + k * 2);
      for (let i = 0; i < bursts; i++) {
        const f = 1800 + ((i * 2654435761) % 2600);
        hiss("bandpass", f, f * 0.7, 3, 0.04, 0.05 + 0.01 * k, i * 0.022);
      }
      for (let i = 0; i < Math.min(6, 2 + k); i++)
        tone("sine", note(14 + ((i * 3) % 7)), null, 0.09, 0.035, 0.02 + i * 0.04);
    },
    /** A sweep of light over the board: a rising breath of noise. */
    sweep() {
      hiss("bandpass", 500, 3200, 1.2, 0.5, 0.08);
    },
    clean() {
      tone("sine", 98, 70, 0.5, 0.25);
      [0, 2, 4, 5, 7].forEach((s, i) => bell(note(10 + s), 0.25 + i * 0.07, 0.16, 0.7));
      hiss("highpass", 4000, 9000, 0.6, 0.9, 0.05, 0.2);
    },
    /** A piece that does not fit there: a soft low bump. */
    bad() {
      tone("sine", 150, 110, 0.14, 0.2);
    },
    /** It springs back to the tray: a soft bounce up and settling. */
    spring() {
      tone("sine", 240, 360, 0.09, 0.1);
      tone("sine", 360, 300, 0.12, 0.07, 0.09);
    },
    turn() {
      tone("triangle", 900, 1150, 0.05, 0.07);
    },
    /** A new hand flies in: a breath of air and a tick as each piece lands. */
    deal() {
      hiss("bandpass", 900, 2400, 1, 0.22, 0.03);
      [0, 1, 2].forEach((i) => tone("triangle", note(7 + i), null, 0.06, 0.05, 0.26 + i * 0.09));
    },
    undo() {
      tone("triangle", 880, 620, 0.09, 0.08);
    },
    /** No piece fits: three falling notes. */
    over() {
      [4, 2, 0].forEach((s, i) => tone("triangle", note(s + 3), null, 0.32, 0.18, i * 0.18));
    },
    /** A new best score or a challenge met: a rising arpeggio. */
    best() {
      [0, 2, 4, 5, 7, 10].forEach((s, i) => bell(note(5 + s), i * 0.08, 0.18, 0.6));
    },
    star({ n }) {
      bell(note(8 + (n || 0) * 2), 0, 0.22, 0.4);
    },
  };

  const GAPS = { pick: 0.04, place: 0.04, bad: 0.08, turn: 0.04 };

  /** Plays a sound by name; `data.at` starts it that many seconds from now. */
  function play(name, data) {
    const fn = sounds[name];
    if (!fn || !ready(name, GAPS[name])) return;
    base = Math.max(0, Math.min(2, (data && data.at) || 0));
    try {
      fn(data || {});
    } catch (e) {
      // A sound that cannot play is skipped; the game goes on.
    }
    base = 0;
  }

  return { unlock, suspend, resume, setEnabled, play, supported };
}
