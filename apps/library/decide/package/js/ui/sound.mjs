// Every sound, made as it plays with Web Audio, nothing loaded: the wheel's tick as a peg passes the pointer (a short
// knock of filtered noise with a tiny wooden tone), a soft two-note chime for a result and a shimmer for a winner,
// the rattle of dice in a cup, the clack of a die hitting the tray (as loud as the hit), the ring of a tossed coin and
// the clink of it landing, cards dealt, and the click of a number's reel stopping. Sound starts on the first tap, as
// phones require, and stays silent where Web Audio is missing.

export function createSound() {
  let ctx = null;
  let enabled = true;
  let noise = null;
  let lastTick = 0;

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

  /** Half a second of white noise, made once and reused by every knock. */
  function noiseBuffer(a) {
    if (noise) return noise;
    const len = Math.floor(a.sampleRate * 0.5);
    noise = a.createBuffer(1, len, a.sampleRate);
    const data = noise.getChannelData(0);
    for (let k = 0; k < len; k++) data[k] = Math.random() * 2 - 1;
    return noise;
  }

  function tone(a, freq, at, length, volume, type = "sine") {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(a.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  function knock(a, at, freq, q, volume, length) {
    const src = a.createBufferSource();
    src.buffer = noiseBuffer(a);
    const filter = a.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = a.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    src.connect(filter).connect(gain).connect(a.destination);
    src.start(at, Math.random() * 0.4, length + 0.02);
  }

  return {
    unlock() {
      audio();
    },
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled && ctx && typeof ctx.suspend === "function") ctx.suspend().catch(() => {});
    },
    suspend() {
      if (ctx && typeof ctx.suspend === "function") ctx.suspend().catch(() => {});
    },
    /** A peg passing the pointer; `slow` (0 to 1) makes the last ticks of a spin a little lower and louder. */
    tick(slow = 0) {
      const a = audio();
      if (!a) return;
      const now = a.currentTime;
      if (now - lastTick < 0.028) return; // a fast wheel passes pegs quicker than a knock can sound
      lastTick = now;
      knock(a, now, 2400 - 700 * slow, 2.2, 0.32 + 0.18 * slow, 0.035);
      tone(a, 620 - 140 * slow, now, 0.04, 0.05, "triangle");
    },
    /** A result: two soft notes rising a fifth. */
    chime() {
      const a = audio();
      if (!a) return;
      const now = a.currentTime + 0.02;
      tone(a, 659.25, now, 0.45, 0.13);
      tone(a, 987.77, now + 0.11, 0.6, 0.11);
      tone(a, 1318.5, now + 0.11, 0.35, 0.025);
    },
    /** Dice shaken in a cup: a run of small knocks, then each die landing. */
    rattle(dice = 2) {
      const a = audio();
      if (!a) return;
      const now = a.currentTime;
      for (let k = 0; k < 9; k++)
        knock(a, now + k * 0.045 + Math.random() * 0.02, 1500 + Math.random() * 900, 3, 0.18, 0.03);
      for (let k = 0; k < Math.min(6, dice); k++) {
        const at = now + 0.5 + k * 0.06 + Math.random() * 0.03;
        knock(a, at, 900 + Math.random() * 300, 2, 0.4, 0.06);
        tone(a, 180 + Math.random() * 40, at, 0.07, 0.06, "triangle");
      }
    },
    /** A coin tossed: a bright ring of a few partials that do not fit a scale, then a clink as it lands. */
    coin(land = 1.1) {
      const a = audio();
      if (!a) return;
      const now = a.currentTime;
      for (const [f, v] of [
        [2210, 0.06],
        [3460, 0.035],
        [5130, 0.02],
      ]) {
        tone(a, f, now, 0.9, v);
      }
      knock(a, now + land, 3800, 4, 0.28, 0.05);
      tone(a, 2650, now + land, 0.35, 0.04);
    },
    /** A coin's ring as it leaves the hand, without the landing (the 3D coin sounds each touch itself). */
    toss() {
      const a = audio();
      if (!a) return;
      const now = a.currentTime;
      for (const [f, v] of [
        [2210, 0.05],
        [3460, 0.03],
        [5130, 0.016],
      ]) {
        tone(a, f, now, 0.8, v);
      }
    },
    /** A die hitting the tray or another die: resin on glaze, louder and lower for a harder hit (0 to 1). */
    clack(strength = 0.5) {
      const a = audio();
      if (!a) return;
      const now = a.currentTime;
      const s = Math.max(0.05, Math.min(1, strength));
      knock(a, now, 1700 + Math.random() * 900 - 500 * s, 1.6, 0.12 + 0.42 * s, 0.035 + 0.03 * s);
      tone(a, 760 + Math.random() * 260, now, 0.05, 0.02 + 0.05 * s, "triangle");
    },
    /** The coin touching the dish: a bright clink. */
    clink(strength = 0.5) {
      const a = audio();
      if (!a) return;
      const now = a.currentTime;
      const s = Math.max(0.05, Math.min(1, strength));
      knock(a, now, 4200, 5, 0.08 + 0.3 * s, 0.03);
      tone(a, 2600 + Math.random() * 300, now, 0.18 + 0.3 * s, 0.012 + 0.05 * s);
      tone(a, 4100 + Math.random() * 200, now, 0.12 + 0.2 * s, 0.006 + 0.025 * s);
    },
    /** Cards dealt: a soft flick for each of `n`, `step` seconds apart, starting after `delay` seconds. */
    cards(n, step, delay = 0) {
      const a = audio();
      if (!a) return;
      const now = a.currentTime + delay;
      for (let k = 0; k < Math.min(24, n); k++) knock(a, now + k * step, 3000 + Math.random() * 1200, 0.9, 0.16, 0.03);
    },
    /** A number's reel clicking into place. */
    reel() {
      const a = audio();
      if (!a) return;
      const now = a.currentTime;
      knock(a, now, 2600, 3, 0.22, 0.025);
      tone(a, 1180, now, 0.05, 0.03, "triangle");
    },
    /** A short rising shimmer for a winner. */
    sparkle() {
      const a = audio();
      if (!a) return;
      const now = a.currentTime + 0.12;
      [1568, 1976, 2349, 3136].forEach((f, k) => tone(a, f, now + k * 0.055, 0.5, 0.03));
    },
  };
}
