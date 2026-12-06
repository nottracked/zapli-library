// The table's sounds, made as they play with Web Audio: no sound files. A mallet strike is a heavy wooden thock, a
// wall a bright click of the rail (warmer on the walnut table), a post or a brass bumper rings, two pucks clack, and
// a goal is the puck slamming into the goal box with a rattle and a rising chime. While the puck moves, a soft rush
// of air follows its speed; it falls silent when the puck stops or the game pauses. Sound starts only after the
// player's first tap, and a phone without Web Audio stays silent.

export function createSound() {
  let ctx = null;
  let out = null;
  let noise = null;
  let enabled = true;
  let voices = 0;
  let rail = "metal";
  const last = new Map();
  // The air under the puck: a looped noise through a band filter, its loudness and pitch set by the puck's speed.
  let air = null;

  function supported() {
    return typeof window !== "undefined" && Boolean(window.AudioContext || window.webkitAudioContext);
  }

  /** Creates or wakes the audio; call it from a tap (click, pointerup or a key). */
  function unlock() {
    if (!enabled || !supported()) return;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC({ latencyHint: "interactive" });
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 10;
        comp.ratio.value = 5;
        comp.attack.value = 0.002;
        comp.release.value = 0.16;
        out = ctx.createGain();
        out.gain.value = 0.55;
        out.connect(comp);
        comp.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 1.0);
        noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noise.getChannelData(0);
        let seed = 9871;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1103515245 + 12345) >>> 0;
          data[i] = (seed / 4294967296) * 2 - 1;
        }
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch (e) {
      ctx = null;
    }
  }

  function suspend() {
    glide(0);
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

  /** The rail's material changes the wall sound: "metal" or "wood". */
  function setRail(kind) {
    rail = kind === "wood" ? "wood" : "metal";
  }

  function ready(name, gap) {
    if (!enabled || !ctx || ctx.state !== "running" || voices > 32) return false;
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
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.003);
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
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
    voices++;
    src.onended = () => {
      voices--;
      g.disconnect();
    };
  }

  /** 0 to 1 from a speed in table units a second. */
  const power = (speed) => Math.max(0.08, Math.min(1, (speed || 0) / 2600));

  const sounds = {
    /** A mallet strikes: a heavy thock, deeper and louder the harder the hit. */
    hit({ speed }) {
      const k = power(speed);
      tone("sine", 150 + 60 * k, 62, 0.16, 0.25 + 0.4 * k);
      tone("triangle", 420, 300, 0.05, 0.08 + 0.12 * k);
      hiss("bandpass", 1900, 1300, 1.3, 0.04, 0.1 + 0.25 * k);
    },
    /** The rail: a bright click on metal, a woody tok on walnut. */
    wall({ speed }) {
      const k = power(speed);
      if (rail === "wood") {
        tone("sine", 420, 300, 0.09, 0.12 + 0.3 * k);
        hiss("bandpass", 900, 700, 2, 0.05, 0.08 + 0.18 * k);
      } else {
        tone("triangle", 1250, 980, 0.06, 0.06 + 0.2 * k);
        hiss("highpass", 3800, 3800, 0.8, 0.035, 0.06 + 0.22 * k);
      }
    },
    /** A goal post: a short metallic ping. */
    post({ speed }) {
      const k = power(speed);
      tone("sine", 1480, 1470, 0.32, 0.08 + 0.18 * k);
      tone("sine", 2390, 2380, 0.18, 0.04 + 0.08 * k);
    },
    /** A brass post: a round bong. */
    bumper({ speed }) {
      const k = power(speed);
      tone("sine", 523, 519, 0.42, 0.1 + 0.22 * k);
      tone("sine", 1242, 1236, 0.26, 0.04 + 0.08 * k);
      tone("triangle", 262, 260, 0.2, 0.05 + 0.08 * k);
    },
    /** Two pucks meet. */
    pucks({ speed }) {
      const k = power(speed);
      hiss("bandpass", 3200, 2600, 2.5, 0.03, 0.1 + 0.3 * k);
      tone("sine", 2100, 1700, 0.04, 0.05 + 0.12 * k);
    },
    /** The puck slams into the goal box: a thud, a rattle in the box, then a chime that climbs. */
    goal({ speed }) {
      const k = power(speed);
      tone("sine", 110, 38, 0.45, 0.55 + 0.3 * k);
      hiss("lowpass", 1600, 200, 0.7, 0.35, 0.35 + 0.2 * k);
      hiss("bandpass", 700, 520, 4, 0.28, 0.18, 0.05);
      [0, 4, 7, 12].forEach((st, i) =>
        tone("triangle", 523.25 * Math.pow(2, st / 12), null, 0.38, 0.18, 0.16 + i * 0.07),
      );
      tone("sine", 1046.5, null, 0.9, 0.06, 0.45);
    },
    /** The score card flips over. */
    flip() {
      hiss("bandpass", 2600, 2000, 3, 0.02, 0.12);
      hiss("bandpass", 2200, 1800, 3, 0.02, 0.1, 0.07);
    },
    /** A puck dropped on the table for the serve. */
    serve() {
      tone("sine", 320, 210, 0.1, 0.22);
      hiss("bandpass", 1200, 900, 1.5, 0.04, 0.1);
    },
    /** The last seconds of a timed match. */
    tick() {
      tone("square", 1760, 1760, 0.025, 0.05);
    },
    /** Sudden death: two notes, a question. */
    sudden() {
      tone("triangle", 587, null, 0.22, 0.2);
      tone("triangle", 880, null, 0.34, 0.2, 0.18);
    },
    /** A win: a bright run up and a held chord. */
    win() {
      [0, 4, 7, 12, 16].forEach((st, i) => tone("triangle", 523.25 * Math.pow(2, st / 12), null, 0.34, 0.2, i * 0.08));
      [0, 7, 12].forEach((st) => tone("sine", 523.25 * Math.pow(2, st / 12), null, 1.1, 0.06, 0.42));
    },
    /** A loss: three notes going down. */
    lose() {
      [0, -3, -7].forEach((st, i) => tone("triangle", 392 * Math.pow(2, st / 12), null, 0.32, 0.18, i * 0.18));
    },
    /** A switch turned on in Settings. */
    ok() {
      tone("sine", 880, 1320, 0.12, 0.12);
    },
  };

  const GAPS = { hit: 0.05, wall: 0.04, post: 0.06, bumper: 0.06, pucks: 0.05, tick: 0.5 };

  function play(name, data) {
    const fn = sounds[name];
    if (!fn || !ready(name, GAPS[name])) return;
    try {
      fn(data || {});
    } catch (e) {
      // A sound that cannot play is skipped; the game goes on.
    }
  }

  /** The air under the moving puck: loudness and pitch follow `speed` (units a second); 0 fades it out. */
  function glide(speed) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const k = Math.max(0, Math.min(1, (speed || 0) / 2600));
    if (k < 0.02 || !enabled || ctx.state !== "running") {
      if (air) {
        air.gain.gain.setTargetAtTime(0.0001, t, 0.06);
        const a = air;
        air = null;
        window.setTimeout(() => {
          try {
            a.src.stop();
            a.gain.disconnect();
          } catch (e) {
            // already stopped
          }
        }, 400);
      }
      return;
    }
    if (!air) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.Q.value = 0.9;
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        src.connect(f);
        f.connect(gain);
        gain.connect(out);
        src.start();
        air = { src, f, gain };
      } catch (e) {
        return;
      }
    }
    air.f.frequency.setTargetAtTime(380 + 2600 * k, t, 0.05);
    air.gain.gain.setTargetAtTime(0.012 + 0.11 * k * k, t, 0.05);
  }

  return { unlock, suspend, resume, setEnabled, setRail, play, glide, supported };
}
