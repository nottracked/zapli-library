// Every sound, made as it plays with Web Audio, in step with what moves on the board: a soft tick as a piece lifts,
// the knock of wood or stone as it lands, a sharper clack as a jumped piece is hit, a light rattle as it drops into
// the tray, a three-note chime as a crown lands, rising notes for a win, a falling pair for a loss, a level pair for
// a draw and a low, short note for a refused move. Nothing is loaded. Sound starts on the player's first tap, as
// phones require, and stays silent where Web Audio is missing.

export function createSound() {
  let ctx = null;
  let enabled = true;
  let noise = null;

  function audio() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state !== "running" && typeof ctx.resume === "function") ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, start, length, volume, type = "sine", glideTo = 0) {
    const a = audio();
    if (!a) return;
    const t = a.currentTime + start;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  /** A short burst of noise through a band filter, fading fast: the knock of hard things meeting. */
  function knock(start, length, freq, q, volume) {
    const a = audio();
    if (!a) return;
    if (!noise) {
      const len = Math.floor(a.sampleRate * 0.15);
      noise = a.createBuffer(1, len, a.sampleRate);
      const data = noise.getChannelData(0);
      for (let k = 0; k < len; k++) data[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 4);
    }
    const t = a.currentTime + start;
    const src = a.createBufferSource();
    src.buffer = noise;
    const filter = a.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = a.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(gain).connect(a.destination);
    src.start(t);
    src.stop(t + length + 0.02);
  }

  const kinds = {
    lift: () => knock(0, 0.04, 3200, 6, 0.08),
    hop: () => knock(0, 0.05, 2600, 5, 0.1),
    place: () => {
      knock(0, 0.09, 1500, 3, 0.55);
      tone(190, 0, 0.09, 0.18, "sine", 120);
    },
    land: () => {
      knock(0, 0.08, 1700, 3, 0.5);
      tone(210, 0, 0.08, 0.15, "sine", 140);
    },
    capture: () => {
      knock(0, 0.06, 2400, 4, 0.5);
      knock(0.03, 0.05, 3400, 6, 0.25);
    },
    tray: () => {
      knock(0, 0.05, 2900, 5, 0.22);
      knock(0.05, 0.04, 3300, 7, 0.12);
    },
    crown: () => {
      [659, 831, 988].forEach((f, i) => tone(f, i * 0.08, 0.9 - i * 0.1, 0.12, "sine"));
      tone(1976, 0.24, 0.6, 0.04, "triangle");
    },
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.7, 0.12, "triangle")),
    lose: () => {
      tone(392, 0, 0.4, 0.1, "triangle");
      tone(311, 0.22, 0.6, 0.1, "triangle");
    },
    draw: () => {
      tone(440, 0, 0.4, 0.09, "triangle");
      tone(440, 0.24, 0.4, 0.08, "triangle");
    },
    refuse: () => tone(130, 0, 0.16, 0.16, "sine", 100),
    hint: () => tone(1175, 0, 0.5, 0.06, "sine"),
    select: () => knock(0, 0.03, 4200, 8, 0.06),
  };

  return {
    play(kind) {
      const f = kinds[kind];
      if (f && enabled) f();
    },
    setEnabled(on) {
      enabled = Boolean(on);
    },
    /** The first tap: phones start sound only from one. */
    unlock() {
      audio();
    },
    suspend() {
      if (ctx && ctx.state === "running" && typeof ctx.suspend === "function") ctx.suspend().catch(() => {});
    },
  };
}
