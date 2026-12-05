// Every sound, made as it plays with Web Audio: the knock of a stone landing on the board (a little brighter for
// White), timed to the moment it lands; a soft tick for a stone taken back; bell notes for a win, one for each stone
// of the line as it lights up and a chord when the line is drawn; a falling pair for a loss, a level pair for a draw,
// and a short low note for a refused point. Nothing is loaded. The sound starts on the player's first tap, as phones
// require, and stays silent where Web Audio is missing.
import { QUIET, winTimeline } from "./art.mjs";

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
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  /** A short burst of noise through a band filter, fading fast: the knock of hard things meeting. */
  function burst(start, length, freq, q, volume) {
    const a = audio();
    if (!a) return;
    if (!noise) {
      const len = Math.floor(a.sampleRate * 0.12);
      noise = a.createBuffer(1, len, a.sampleRate);
      const data = noise.getChannelData(0);
      for (let k = 0; k < len; k++) data[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 3);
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
    src.start(t, 0, length + 0.01);
  }

  return {
    unlock() {
      audio();
    },
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled && ctx && typeof ctx.suspend === "function") ctx.suspend().catch(() => {});
    },
    /** A stone of `color` landing `delay` seconds from now: a sharp knock and a short hollow note of the board. */
    place(color, delay = 0) {
      const bright = color === 2;
      burst(delay, 0.05, bright ? 3400 : 2600, 1.3, 0.6);
      burst(delay, 0.035, bright ? 1250 : 980, 2.4, 0.4);
      tone(bright ? 215 : 172, delay, 0.13, 0.16);
      tone(bright ? 655 : 520, delay, 0.05, 0.045);
    },
    lift() {
      burst(0, 0.03, 3800, 2.2, 0.2);
      tone(520, 0, 0.1, 0.035, "sine", 860);
    },
    /** Bell notes in step with the board: one as each of `count` stones lights up, then a chord with the line. */
    win(count) {
      const T = winTimeline(count);
      const notes = [783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093, 2349.32];
      for (let k = 0; k < count; k++) {
        const at = T.lit(k) / 1000;
        tone(notes[Math.min(k, notes.length - 1)], at, 0.55, 0.07, "triangle");
        tone(notes[Math.min(k, notes.length - 1)] * 2, at, 0.22, 0.018);
      }
      const at = T.lineEnd / 1000 - 0.03;
      [523.25, 783.99, 1046.5, 1318.51].forEach((f, k) => tone(f, at + k * 0.03, 1.2, 0.045, "triangle"));
    },
    lose() {
      [392, 329.63, 261.63].forEach((f, k) => tone(f, QUIET.lineStart / 1000 + k * 0.17, 0.5, 0.06));
    },
    draw() {
      [440, 554.37].forEach((f, k) => tone(f, 0.2 + k * 0.2, 0.5, 0.05));
    },
    nope() {
      tone(140, 0, 0.16, 0.08, "square");
    },
    suspend() {
      if (ctx && typeof ctx.suspend === "function") ctx.suspend().catch(() => {});
    },
  };
}
