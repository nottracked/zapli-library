// The app's sounds, made on the spot with the Web Audio API (no sound files): a soft click for each key of the
// number pad, a chime for Done, a short paper tear when the bill splits, a coin's tink for each extra cent, a
// printer's chatter when the tip changes, a pop for a token and a stamp's thump. All quiet, all off with the switch
// in Settings, and silent where the web view has no Web Audio. A page may start sound only after a tap, so the very
// first tap can be silent.

let ac = null;
let master = null;
let noiseBuffer = null;
let enabled = true;
const pending = new Set();

/** Turns the sounds on or off (the Settings switch). */
export function setSound(on) {
  enabled = Boolean(on);
  if (!enabled) hush();
}

/** From a tap: makes the audio context, or wakes it after the phone paused it. */
export function wake() {
  if (!enabled || typeof window === "undefined") return;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  try {
    if (!ac) {
      ac = new Context();
      master = ac.createGain();
      master.gain.value = 0.55;
      master.connect(ac.destination);
    }
    if (ac.state !== "running") {
      const resumed = ac.resume();
      if (resumed && resumed.catch) resumed.catch(() => {});
    }
  } catch {
    ac = null;
  }
}

/** A short burst of soft noise, made once (the same pseudo-random numbers every time). */
function noise() {
  if (!noiseBuffer) {
    const length = Math.floor(ac.sampleRate * 0.4);
    noiseBuffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let seed = 20261205;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
  }
  return noiseBuffer;
}

function keep(source) {
  pending.add(source);
  source.onended = () => pending.delete(source);
}

function envelope(t, dur, peak) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(master);
  return g;
}

function tone(t, freq, dur, { type = "sine", gain = 0.06, to = 0 } = {}) {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(envelope(t, dur, gain));
  o.start(t);
  o.stop(t + dur + 0.02);
  keep(o);
}

function hiss(t, dur, { freq = 2000, q = 1, gain = 0.04, to = 0, from = 0 } = {}) {
  const s = ac.createBufferSource();
  s.buffer = noise();
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  f.Q.value = q;
  s.connect(f);
  f.connect(envelope(t, dur, gain));
  s.start(t, from);
  s.stop(t + dur + 0.02);
  keep(s);
}

const SOUNDS = {
  key: (t, p) => {
    tone(t, 1180 * p, 0.04, { type: "triangle", gain: 0.05 });
    hiss(t, 0.018, { freq: 3600, q: 0.8, gain: 0.03 });
  },
  done: (t) => {
    tone(t, 784, 0.12, { gain: 0.045 });
    tone(t + 0.075, 1175, 0.22, { gain: 0.04 });
  },
  tear: (t) => {
    for (let k = 0; k < 8; k++)
      hiss(t + k * 0.028 + (k % 3) * 0.006, 0.045, { freq: 1300 + k * 240, q: 0.7, gain: 0.04, from: k * 0.03 });
  },
  coin: (t, p) => {
    tone(t, 2093 * p, 0.24, { gain: 0.035 });
    tone(t + 0.004, 3136 * p, 0.14, { gain: 0.02 });
  },
  print: (t) => {
    for (let k = 0; k < 5; k++) hiss(t + k * 0.03, 0.02, { freq: 2600, q: 2.5, gain: 0.035, from: k * 0.05 });
    tone(t, 190, 0.15, { type: "square", gain: 0.008 });
  },
  pop: (t, p) => tone(t, 440 * p, 0.12, { gain: 0.05, to: 780 * p }),
  stamp: (t) => {
    tone(t, 150, 0.16, { gain: 0.09, to: 55 });
    hiss(t, 0.05, { freq: 900, q: 0.6, gain: 0.05 });
  },
};

export const SOUND_NAMES = Object.keys(SOUNDS);

/** Plays a sound `at` seconds from now; false when sound is off, not woken yet or not there. */
export function play(name, { at = 0, pitch = 1 } = {}) {
  if (!enabled || !ac || ac.state === "closed" || !SOUNDS[name]) return false;
  try {
    SOUNDS[name](ac.currentTime + Math.max(0, at), pitch);
    return true;
  } catch {
    return false;
  }
}

/** Stops every sound still playing or still to come (a tap skipped the animation they belonged to). */
export function hush() {
  for (const source of pending) {
    try {
      source.stop();
    } catch {
      // Already stopped.
    }
  }
  pending.clear();
}
