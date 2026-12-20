// Generated sounds for the microphone checks and the browser's fake microphone: tones, voice-like tones with a
// weak fundamental, vibrato, glides, noise, clicks and speech-like bursts. A seeded random source keeps every run
// the same, so the checks are deterministic.
export const RATE = 48000;

export function random(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
// A voice: a weak first harmonic under stronger second and third ones, as a sung vowel has.
export const VOICE = [0.22, 1, 0.8, 0.55, 0.4, 0.28, 0.18, 0.1];

// Pieces play one after another: {ms} is silence; {ms, midi, to?, amp?, harmonics?, vibrato?, dip?} a tone that
// may glide to `to`, wobble by `vibrato: {cents, rate}` and start with a dip in loudness (`dip`: 0..1 of the
// amplitude for its first 50 ms, a note re-sung without silence); {ms, noise} a burst of noise; {click} a click.
// The phase runs on across pieces, so a glide or a legato change makes no click.
export function render(pieces, { rate = RATE, noise = 0, seed = 7 } = {}) {
  const total = Math.round((pieces.reduce((s, p) => s + (p.click ? 2 : p.ms), 0) * rate) / 1000);
  const out = new Float32Array(total);
  const rnd = random(seed);
  let at = 0,
    phase = 0;
  for (const p of pieces) {
    const n = Math.round(((p.click ? 2 : p.ms) * rate) / 1000);
    if (p.click) for (let i = 0; i < n; i++) out[at + i] = 0.8 * Math.exp(-i / 12) * (i % 7 < 4 ? 1 : -0.6);
    else if (p.noise) for (let i = 0; i < n; i++) out[at + i] = (rnd() * 2 - 1) * p.noise;
    else if (p.midi != null) {
      const amp = p.amp ?? 0.3,
        parts = p.harmonics ?? [1],
        ramp = Math.round((p.ramp ?? 15) * rate * 0.001);
      const norm = 1 / parts.reduce((s, a) => s + a, 0);
      for (let i = 0; i < n; i++) {
        const time = i / rate;
        const midi = p.to == null ? p.midi : p.midi + ((p.to - p.midi) * i) / n;
        const wobble = p.vibrato ? (p.vibrato.cents / 100) * Math.sin(2 * Math.PI * p.vibrato.rate * time) : 0;
        phase += (2 * Math.PI * hz(midi + wobble)) / rate;
        let v = 0;
        for (let h = 0; h < parts.length; h++) v += parts[h] * Math.sin((h + 1) * phase);
        let gain = p.dip != null ? 1 : Math.min(1, i / ramp, (n - i) / ramp);
        if (p.dip != null && i < rate * 0.05) gain *= p.dip;
        out[at + i] = v * norm * amp * gain;
      }
    }
    at += n;
  }
  if (noise) for (let i = 0; i < total; i++) out[i] += (rnd() * 2 - 1) * noise * Math.sqrt(3);
  return out;
}

// Noise of a given RMS for a signal-to-noise ratio in dB against a tone of amplitude `amp` and these harmonics.
export function noiseFor(snr, amp = 0.3, harmonics = [1]) {
  const norm = 1 / harmonics.reduce((s, a) => s + a, 0);
  const power = harmonics.reduce((s, a) => s + (a * norm * amp) ** 2 / 2, 0);
  return Math.sqrt(power) / 10 ** (snr / 20);
}

// Speech-like bursts: syllables of a voice with a moving pitch near 120 Hz, short dips between syllables,
// unvoiced hiss between some of them, and the silences given in `pauses` (ms) between phrases.
// Returns the sound and what a listener should measure: when speech starts, the longest pause and the voiced time.
export function speech({ lead = 700, phrases = [4, 5, 3], pauses = [450, 1100], seed = 3, amp = 0.25 } = {}) {
  const rnd = random(seed);
  const pieces = [{ ms: lead }];
  let voiced = 0;
  phrases.forEach((count, k) => {
    for (let s = 0; s < count; s++) {
      const ms = 150 + Math.round(rnd() * 70);
      const base = 45 + rnd() * 4;
      pieces.push({ ms, midi: base, to: base + (rnd() - 0.5) * 2, amp, harmonics: VOICE, ramp: 20 });
      voiced += ms;
      if (s < count - 1) pieces.push(s % 2 ? { ms: 50, noise: 0.03 } : { ms: 45 + Math.round(rnd() * 25) });
    }
    if (k < pauses.length) pieces.push({ ms: pauses[k] });
  });
  pieces.push({ ms: 600 });
  return { sound: render(pieces, { seed }), lead, longest: Math.max(...pauses), voiced };
}

// A melody of MIDI notes: each note held `ms` with `gap` of silence after it, sung with a voice, hummed purely or
// whistled; `legato` replaces the silence with a dip in loudness.
export function melody(notes, { ms = 320, gap = 90, lead = 400, harmonics = VOICE, amp = 0.28, vibrato, legato } = {}) {
  const pieces = [{ ms: lead }];
  for (const midi of notes) {
    pieces.push({ ms, midi, amp, harmonics, vibrato, dip: legato ? 0.15 : undefined });
    if (!legato) pieces.push({ ms: gap });
  }
  pieces.push({ ms: 700 });
  return render(pieces);
}

// A 16-bit mono WAV file of a sound, for Chrome's fake microphone.
export function wav(sound, rate = RATE) {
  const data = Buffer.alloc(sound.length * 2);
  for (let i = 0; i < sound.length; i++)
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sound[i])) * 32767), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
