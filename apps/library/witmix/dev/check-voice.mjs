// The microphone: the voice detector, the pitch detector and the note segmenter on generated sounds, the fluency
// numbers, Skip listening and its switch, the paths without a microphone, that every track stops on every way out, that
// a kept answer and its playback go with it, and that listening stops by itself.
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { games as dom, mount } from "./dom.mjs";
import { html, page, ui } from "./page.mjs";
import { RATE, VOICE, melody, noiseFor, render, speech } from "./signals.mjs";

const D = dom();
const { PipVoice: V, PipTraining: T, PipGames: G, PipPerformance: P } = D.window;
const KEYS = [60, 62, 64, 65, 67, 69, 71, 72];
const NAMES = ["C", "D", "E", "F", "G", "A", "B", "C+"];
const rows = [];
const table = (what, value) => rows.push([what, value]);
const pct = (n, total) => ((100 * n) / total).toFixed(1) + "%";

function analyse(sound, options) {
  const a = V.analyser(RATE, options);
  const frames = [];
  for (let i = 0; i < sound.length; i += 1024) a.push(sound.subarray(i, i + 1024), frames);
  return frames;
}
// Frames whose whole window lies inside [from, to] ms.
const inside = (frames, from, to) => frames.filter((f) => f.t - 40 >= from + 10 && f.t <= to - 10);

// 1. Pitch on pure tones, every key in four octaves (a low voice, the keys' own octave, one above, a whistle).
{
  let good = 0,
    total = 0,
    cents = 0;
  for (const octave of [-12, 0, 12, 24]) {
    let octaveGood = 0,
      octaveTotal = 0;
    for (const key of KEYS) {
      const midi = key + octave;
      const frames = inside(analyse(render([{ ms: 100 }, { ms: 400, midi }, { ms: 100 }])), 100, 500);
      for (const f of frames) {
        const m = V.toMidi(f.hz);
        const right = f.clarity >= 0.7 && Math.abs(m - midi) < 0.5;
        octaveGood += right;
        octaveTotal++;
        if (right) cents += Math.abs(m - midi) * 100;
      }
    }
    good += octaveGood;
    total += octaveTotal;
    table(`Pure tones, octave ${octave >= 0 ? "+" : ""}${octave / 12}`, pct(octaveGood, octaveTotal));
    assert.ok(octaveGood / octaveTotal >= 0.98, `pure tones at octave ${octave / 12}: ${pct(octaveGood, octaveTotal)}`);
  }
  table("Pure tones, mean error of right frames", (cents / good).toFixed(1) + " cents");
  assert.ok(cents / good < 10);
}

// 2. A voice: weak first harmonic, stronger second and third, an octave below the keys and at them.
for (const octave of [-12, 0]) {
  let good = 0,
    total = 0;
  for (const key of KEYS) {
    const midi = key + octave;
    for (const f of inside(analyse(render([{ ms: 100 }, { ms: 400, midi, harmonics: VOICE }, { ms: 100 }])), 100, 500)) {
      good += f.clarity >= 0.7 && Math.abs(V.toMidi(f.hz) - midi) < 0.5;
      total++;
    }
  }
  table(`Voice-like tones, octave ${octave / 12}`, pct(good, total));
  assert.ok(good / total >= 0.97, `voice-like tones at octave ${octave / 12}: ${pct(good, total)}`);
}

// 3. Vibrato of 40 cents at 5.5 Hz: the nearest key holds.
{
  let good = 0,
    total = 0;
  for (const key of KEYS) {
    const sound = render([{ ms: 100 }, { ms: 600, midi: key - 12, harmonics: VOICE, vibrato: { cents: 40, rate: 5.5 } }, { ms: 100 }]);
    for (const f of inside(analyse(sound), 100, 700)) {
      good += Math.round(V.toMidi(f.hz)) === key - 12;
      total++;
    }
  }
  table("Vibrato ±40 cents, nearest semitone", pct(good, total));
  assert.ok(good / total >= 0.97);
}

// The note segmenter over a sound, as Pitch Match uses it: the keys it lands, in order.
function sing(sound, keys = KEYS, options) {
  const tracker = V.notes(keys, options);
  const live = [];
  for (const f of analyse(sound)) {
    const out = tracker.frame(f);
    if (out.live) live.push(out.live);
  }
  return { keys: [...tracker.keys()], live };
}
const named = (list, keys = KEYS) => list.map((i) => NAMES[KEYS.indexOf(keys[i])]).join(" ");

// 4. A glide between two notes lands only its ends, also with every key of the octave on screen.
{
  const glide = render([{ ms: 200 }, { ms: 350, midi: 60, harmonics: VOICE }, { ms: 220, midi: 60, to: 67, harmonics: VOICE }, { ms: 350, midi: 67, harmonics: VOICE }, { ms: 300 }]);
  assert.equal(named(sing(glide, [60, 64, 67]).keys, [60, 64, 67]), "C G");
  const fast = render([{ ms: 200 }, { ms: 350, midi: 60, harmonics: VOICE }, { ms: 110, midi: 60, to: 67, harmonics: VOICE }, { ms: 350, midi: 67, harmonics: VOICE }, { ms: 300 }]);
  assert.equal(named(sing(fast).keys), "C G");
  table("Glide C to G (keys C E G, 220 ms; all keys, 110 ms)", "lands C G, both");
}

// 5. Tones in noise.
for (const snr of [30, 20, 10, 5, 0]) {
  let good = 0,
    total = 0,
    melodies = 0;
  for (const key of KEYS) {
    const sound = render([{ ms: 100 }, { ms: 400, midi: key, harmonics: VOICE }, { ms: 100 }], { noise: noiseFor(snr, 0.3, VOICE), seed: key });
    for (const f of inside(analyse(sound), 100, 500)) {
      good += f.clarity >= 0.7 && Math.abs(V.toMidi(f.hz) - key) < 0.5;
      total++;
    }
  }
  for (let k = 0; k < 8; k++) {
    const notes = [KEYS[k], KEYS[(k + 3) % 8], KEYS[(k + 5) % 8]];
    const sound = render([{ ms: 300 }, ...notes.flatMap((midi) => [{ ms: 320, midi, harmonics: VOICE, amp: 0.3 }, { ms: 90 }]), { ms: 300 }], { noise: noiseFor(snr, 0.3, VOICE), seed: 40 + k });
    melodies += named(sing(sound).keys) === named(notes.map((m) => KEYS.indexOf(m)));
  }
  table(`Voice in noise at ${snr} dB SNR: frames / 3-note melodies`, `${pct(good, total)} / ${melodies} of 8`);
  if (snr >= 10) assert.ok(good / total >= 0.95 && melodies === 8, `noise at ${snr} dB: ${pct(good, total)}, ${melodies}/8`);
  if (snr === 5) assert.ok(good / total >= 0.8 && melodies >= 6, `noise at 5 dB: ${pct(good, total)}, ${melodies}/8`);
}

// 6. Silence, clicks, plain noise and a steady hum are never speech and never notes.
{
  const quiet = [
    ["silence", render([{ ms: 3000 }])],
    ["clicks in silence", render([{ ms: 300 }, ...Array(6).fill(0).flatMap(() => [{ click: true }, { ms: 300 }])])],
    ["clicks in faint noise", render([{ ms: 300 }, ...Array(6).fill(0).flatMap(() => [{ click: true }, { ms: 300 }])], { noise: 0.003 })],
    ["room noise", render([{ ms: 3000 }], { noise: 0.05 })],
    ["a steady hum", render([{ ms: 4000, midi: 43, amp: 0.05, harmonics: [1, 0.6, 0.3] }])],
  ];
  for (const [what, sound] of quiet) {
    const listener = V.speech();
    for (const f of analyse(sound, { maxHz: 500 })) listener.frame(f);
    assert.equal(listener.heardMs, 0, what);
    assert.equal(listener.numbers(), null, what);
    if (what !== "a steady hum") assert.deepEqual(sing(sound).keys, [], what);
  }
  table("Silence, clicks, room noise, a steady hum", "0 ms of speech, no notes");
}

// 7. Speech-like bursts: when speaking starts, the longest pause and the voiced time.
function listen(sound) {
  const listener = V.speech();
  let unlockedAt = null;
  for (const f of analyse(sound, { maxHz: 500 })) {
    listener.frame(f);
    if (unlockedAt == null && listener.heardMs >= V.HEARD_MS) unlockedAt = f.t;
  }
  return { numbers: listener.numbers(), unlockedAt };
}
for (const [label, options, noise] of [
  ["clean", {}, 0],
  ["short lead, one long pause", { lead: 250, phrases: [3, 6], pauses: [1600], seed: 9 }, 0],
  ["late start, two pauses", { lead: 2400, phrases: [2, 3, 4], pauses: [700, 500], seed: 5 }, 0],
  ["in noise at 10 dB SNR", {}, 10],
]) {
  const s = speech(options);
  const hiss = render([{ ms: (s.sound.length * 1000) / RATE }], { noise: noise ? noiseFor(noise, 0.25, VOICE) : 0, seed: 11 });
  const sound = s.sound.map((v, i) => v + (hiss[i] || 0));
  const { numbers, unlockedAt } = listen(sound);
  assert.ok(numbers, label);
  assert.ok(Math.abs(numbers.startMs - s.lead) <= 80, `${label}: start ${numbers.startMs}, not ${s.lead}`);
  assert.ok(Math.abs(numbers.pauseMs - s.longest) <= 90, `${label}: longest pause ${numbers.pauseMs}, not ${s.longest}`);
  assert.ok(Math.abs(numbers.heardMs - s.voiced) <= 0.2 * s.voiced, `${label}: heard ${numbers.heardMs} of ${s.voiced}`);
  assert.ok(unlockedAt != null, `${label}: never unlocked`);
  table(
    `Speech-like bursts, ${label}`,
    `start ${numbers.startMs} (true ${s.lead}) · pause ${numbers.pauseMs} (${s.longest}) · voiced ${numbers.heardMs} (${s.voiced}) ms · open at ${Math.round(unlockedAt)}`,
  );
}

// 8. Melodies from Pitch Match itself: sung low, hummed at pitch, whistled high, with vibrato and legato repeats.
const pitchMidi = [60, 62, 64, 65, 67, 69, 71, 72];
const tFor = (...labels) => labels[0];
function echoPuzzle(rank, seed) {
  const run = { id: "echo", seed, initial: rank, rating: rank, answers: [], seen: [], stepped: true };
  return G.echo.createPuzzle(T.context(run, tFor));
}
const variants = [
  ["sung an octave low", { shift: -12 }],
  ["hummed at pitch", { shift: 0, harmonics: [1, 0.3] }],
  ["whistled two octaves up", { shift: 24, harmonics: [1] }],
  ["with vibrato", { shift: 0, vibrato: { cents: 35, rate: 5.5 } }],
  ["legato, re-sung repeats", { shift: -12, legato: true }],
  ["quick, 220 ms notes", { shift: 0, ms: 220, gap: 70 }],
];
for (const [label, v] of variants) {
  let right = 0,
    refused = 0,
    total = 0;
  for (const rank of [1, 5, 9, 14, 18, 22, 26, 30])
    for (let seed = 1; seed <= 6; seed++) {
      const p = echoPuzzle(rank, seed * 97 + rank);
      const keys = p.keys.map((id) => pitchMidi[id]);
      const tune = (answer) => melody(answer.map((id) => pitchMidi[id] + v.shift), v);
      const sung = sing(tune(p.answer), keys).keys.map((i) => p.keys[i]);
      right += sung.join() === p.answer.join();
      // The same melody with one note moved to another key.
      const wrong = [...p.answer];
      const at = seed % wrong.length;
      wrong[at] = p.keys.find((k) => k !== wrong[at] && k !== wrong[at - 1] && k !== wrong[at + 1]) ?? p.keys.find((k) => k !== wrong[at]);
      refused += sing(tune(wrong), keys).keys.map((i) => p.keys[i]).join() !== p.answer.join();
      total++;
    }
  table(`Melodies ${label}: accepted when right / refused when one note is wrong`, `${right}/${total} / ${refused}/${total}`);
  assert.equal(refused, total, label);
  assert.ok(right >= total - 1, `${label}: ${right}/${total}`);
}

// Stand-ins for the browser: a microphone with tracks, and an audio context with a script processor.
// `hold`: the microphone answers only when the check calls `env.answer()`. `stuck`: the audio context starts
// suspended and its resume never settles. `lasting`: a playback runs until it is stopped, as a real one does.
function browser({ media = true, refuse = null, hold = false, stuck = false, lasting = false } = {}) {
  const env = { tracks: [], contexts: [], asks: 0, played: [], playing: [] };
  const track = () => {
    const t = { kind: "audio", stopped: false, stop() { t.stopped = true; }, onended: null };
    env.tracks.push(t);
    return t;
  };
  env.navigator = media
    ? {
        mediaDevices: {
          getUserMedia(constraints) {
            env.asks++;
            assert.deepEqual(Object.keys(constraints), ["audio"]);
            if (refuse) return Promise.reject(Object.assign(new Error(refuse), { name: refuse }));
            const list = [track()];
            const stream = { getTracks: () => list };
            if (hold) return new Promise((resolve) => (env.answer = () => resolve(stream)));
            return Promise.resolve(stream);
          },
        },
      }
    : {};
  env.AudioContext = class {
    constructor() {
      this.sampleRate = RATE;
      this.state = stuck ? "suspended" : "running";
      this.destination = {};
      env.contexts.push(this);
    }
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    createScriptProcessor(size) {
      this.node = { size, connect() {}, disconnect() {}, onaudioprocess: null };
      return this.node;
    }
    resume() {
      return stuck ? new Promise(() => {}) : Promise.resolve();
    }
    close() {
      this.state = "closed";
      return Promise.resolve();
    }
  };
  // Plays a sound into the newest open capture, in the processor's chunks.
  env.feed = (sound, always = false) => {
    const c = env.contexts.at(-1);
    for (let i = 0; i + 1024 <= sound.length && (always || c.state !== "closed"); i += 1024)
      c.node.onaudioprocess({
        inputBuffer: { getChannelData: () => sound.slice(i, i + 1024) },
        outputBuffer: { getChannelData: () => new Float32Array(1024) },
      });
  };
  env.allStopped = () => env.tracks.every((t) => t.stopped) && env.contexts.every((c) => c.state === "closed");
  // What the shell hands a game when the microphone is on.
  env.voice = {
    gesture: () => env.gesture ?? true,
    off: () => (env.muted = true),
    capture: (onChunk, onEnd) => V.capture({ navigator: env.navigator, AudioContext: env.AudioContext, onChunk, onEnd }),
    play(clip, rate, done) {
      env.played.push(clip.reduce((n, c) => n + c.length, 0));
      const playing = { clip, stopped: false };
      env.playing.push(playing);
      if (!lasting) done?.();
      return () => {
        playing.stopped = true;
        done?.();
      };
    },
  };
  return env;
}
const tick = () => new Promise((r) => setImmediate(r));

// 9. The capture: no microphone, a refusal, a stream that ends mid-answer.
{
  await assert.rejects(V.capture({ navigator: {}, AudioContext: browser().AudioContext, onChunk() {} }), { reason: "unsupported" });
  await assert.rejects(V.capture({ navigator: browser().navigator, AudioContext: undefined, onChunk() {} }), { reason: "unsupported" });
  const denied = browser({ refuse: "NotAllowedError" });
  await assert.rejects(V.capture({ navigator: denied.navigator, AudioContext: denied.AudioContext, onChunk() {} }), { reason: "denied" });
  await assert.rejects(V.ask(denied.navigator), { reason: "denied" });
  const busy = browser({ refuse: "NotReadableError" });
  await assert.rejects(V.ask(busy.navigator), { reason: "failed" });
  const asked = browser();
  await V.ask(asked.navigator);
  assert.ok(asked.tracks.length === 1 && asked.allStopped(), "asking leaves a track open");
  const env = browser();
  const ends = [];
  let chunks = 0;
  await V.capture({ navigator: env.navigator, AudioContext: env.AudioContext, onChunk: () => chunks++, onEnd: (why) => ends.push(why) });
  env.feed(render([{ ms: 200 }]));
  env.tracks[0].onended();
  assert.deepEqual(ends, ["ended"]);
  assert.ok(chunks > 0 && env.allStopped(), "a stream that ended leaves the context open");
  const before = chunks;
  env.feed(render([{ ms: 200 }]), true);
  assert.equal(chunks, before, "chunks arrive after the end");
}

// 10. A speaking game with the microphone: listening, unlocking, the numbers, Hear yourself and Skip listening.
const tEn = (...labels) => labels[0];
function speak(id, env, rank = 9) {
  const run = { id, seed: 31, initial: rank, rating: rank, answers: [], seen: [], stepped: true };
  return mount(D.window, D.document, id, run, tEn, { voice: env.voice });
}
const state = (g) => g.$(".vo-listen")?.getAttribute("data-state");
{
  for (const id of ["brief", "register", "recall", "bridge"]) {
    const env = browser();
    const g = speak(id, env);
    // Listening that starts without a fresh tap says so from the first frame.
    assert.equal(state(g), "listening", `${id}: the microphone opens before the orb says it listens`);
    await tick();
    assert.equal(state(g), "listening", id);
    assert.ok(g.$(".vo-start").disabled, `${id}: the choices open before speech`);
    assert.ok(!g.$(".vo-skip").hidden, `${id}: no Skip listening`);
    assert.match(g.$(".vo-privacy").textContent, /does not recognise words\. No sound is saved or sent\./);
    const s = speech();
    env.feed(s.sound.slice(0, Math.round(RATE * 1.2)));
    assert.ok(g.$(".vo-start").disabled, `${id}: half a second of speech opens the choices`);
    env.feed(s.sound.slice(Math.round(RATE * 1.2)));
    assert.equal(state(g), "heard", id);
    assert.ok(!g.$(".vo-start").disabled, `${id}: the choices stay shut after speech`);
    // Hear yourself plays the answer once and ends the listening.
    g.$(".vo-hear").click();
    assert.ok(env.allStopped(), `${id}: Hear yourself leaves the microphone on`);
    assert.equal(env.played.length, 1);
    assert.ok(env.played[0] > RATE * 3, `${id}: the clip is too short`);
    assert.ok(g.$(".vo-hear").disabled, `${id}: Hear yourself plays twice`);
    g.$(".vo-start").click();
    const m = g.measure();
    assert.ok(!m.reshown && !m.assisted, `${id}: a spoken answer is marked as help`);
    assert.ok(Math.abs(m.voice.startMs - s.lead) <= 80 && Math.abs(m.voice.pauseMs - s.longest) <= 90, `${id}: ${JSON.stringify(m.voice)}`);
    assert.deepEqual(Object.keys(m.voice).sort(), ["heardMs", "pauseMs", "startMs"]);
  }
  // Show choices ends the listening too, and so does Skip listening, which costs the answer's bonus only.
  const env = browser();
  const g = speak("brief", env);
  await tick();
  env.feed(speech().sound);
  g.$(".vo-start").click();
  assert.ok(env.allStopped(), "Show choices leaves the microphone on");
  const skip = browser();
  const s = speak("recall", skip);
  await tick();
  skip.feed(speech().sound.slice(0, RATE));
  s.$(".vo-skip").click();
  assert.ok(skip.allStopped(), "Skip listening leaves the microphone on");
  assert.equal(state(s), "skipped");
  assert.equal(s.$(".vo-note").textContent, "This answer earns no speed bonus.");
  // Once the choices are open, about 4 s without a voice end the listening; what was kept can still be heard.
  const hush = browser();
  const h = speak("register", hush);
  await tick();
  hush.feed(speech().sound);
  hush.feed(render([{ ms: 3000 }]));
  assert.equal(state(h), "heard", "3.6 s of quiet after speech end the listening");
  assert.ok(!hush.allStopped());
  hush.feed(render([{ ms: 1000 }]));
  assert.equal(state(h), "stopped", "the microphone listens on in silence after the choices opened");
  assert.ok(hush.allStopped(), "the quiet stop leaves the microphone on");
  assert.match(h.$(".vo-status").textContent, /^Stopped listening$/);
  assert.equal(h.$(".vo-note").textContent, "Now show the choices");
  assert.ok(!h.$(".vo-start").disabled, "the quiet stop shuts the choices");
  assert.ok(!h.$(".vo-hear").hidden && h.$(".vo-again").hidden);
  h.$(".vo-hear").click();
  assert.ok(hush.played[0] > RATE * 3, "Hear yourself lost the kept answer");
  // Quiet before any speech does not stop it: the person may still be reading.
  const reading = browser();
  const rd = speak("bridge", reading);
  await tick();
  reading.feed(render([{ ms: 8000 }]));
  assert.equal(state(rd), "listening", "quiet before speech ends the listening");
  assert.ok(!s.$(".vo-start").disabled);
  // After the skip the switch is offered on the question: one tap, and the page says where it turns on again.
  assert.ok(!s.$(".vo-mute").hidden && !skip.muted, "no switch after Skip listening");
  assert.ok(rd.$(".vo-mute").hidden, "the switch is offered while listening");
  s.$(".vo-mute").click();
  assert.ok(skip.muted, "Turn the microphone off left the switch on");
  assert.equal(state(s), "off");
  assert.equal(s.$(".vo-status").textContent, "The microphone is off");
  assert.equal(s.$(".vo-note").textContent, "Turn it on again in Settings.");
  assert.ok(s.$(".vo-mute").hidden && s.$(".vo-skip").hidden && s.$(".vo-again").hidden);
  assert.equal(s.$(".vo-privacy").textContent, "No microphone. Only your selections are scored.");
  const unheard = s.measure();
  assert.ok(unheard.assisted && !unheard.reshown && unheard.reason === "unheard", "Skip listening counts as the task shown again");
  assert.equal(unheard.voice, undefined);
  // Without a tap just before, the game waits for one.
  const later = browser();
  later.gesture = false;
  const w = speak("bridge", later);
  await tick();
  assert.equal(later.asks, 0, "the microphone opened without a tap");
  assert.equal(state(w), "idle");
  w.$(".vo-again").click();
  await tick();
  assert.equal(later.asks, 1);
  assert.equal(state(w), "listening");
  // Paused while the microphone was opening: back to waiting for a tap, the choices still shut.
  const paused = browser();
  paused.voice.capture = () => Promise.reject(Object.assign(new Error("late"), { reason: "pause" }));
  const q = speak("brief", paused);
  await tick();
  assert.equal(state(q), "idle");
  assert.ok(q.$(".vo-start").disabled, "a pause while opening opens the choices");
}

// 11. The level model: a spoken answer has a pace, Skip listening keeps the base points and the level without a bonus.
{
  const scored = (measurement, ok = true) => {
    const s = T.profile("en");
    s.skills.brief.rating = 9;
    const run = T.start(s, "brief", "brief", 0);
    const ctx = T.context(run, tEn);
    const points = T.assess(s, run, ctx, ok, 8, measurement);
    return { points, answer: run.answers[0], rating: run.rating, start: 9, r: ctx.rank };
  };
  const clock = (fill) => {
    const c = P.clock("brief", () => 4000);
    fill(c.api);
    return c.finish(true, 0);
  };
  const plain = scored(clock(() => {}));
  const fluent = scored(clock((api) => api.voice({ startMs: 600, pauseMs: 400, heardMs: 3000 })));
  const halting = scored(clock((api) => api.voice({ startMs: 5000, pauseMs: 3200, heardMs: 2000 })));
  const skipped = scored(clock((api) => api.assisted("unheard")));
  assert.equal(plain.answer.speed, null, "an answer without the microphone has a pace");
  assert.equal(plain.points, 75 + 5 * plain.r + 13);
  assert.equal(fluent.answer.speed, 100);
  assert.equal(fluent.points, 75 + 5 * fluent.r + 25);
  assert.ok(halting.answer.speed < 40 && halting.points < plain.points, "a halting answer beats the fixed bonus");
  assert.equal(skipped.points, 75 + 5 * skipped.r, "Skip listening costs more or less than the bonus");
  assert.ok(!skipped.answer.helped && skipped.answer.speed === null);
  assert.equal(skipped.rating, plain.rating, "Skip listening moves the level unlike an answer without the microphone");
  assert.ok(skipped.points <= halting.points, "Skip listening beats a spoken answer");
  const relaxed = T.profile("en");
  relaxed.relaxed = true;
  const run = T.start(relaxed, "brief", "brief", 0);
  const ctx = T.context(run, tEn);
  T.assess(relaxed, run, ctx, true, 8, clock((api) => api.voice({ startMs: 600, pauseMs: 400, heardMs: 3000 })));
  assert.equal(run.answers[0].speed, null, "speed-free scoring still scores the voice");
  table("Pace of a spoken answer (start 0.6 s, pause 0.4 s / start 5 s, pause 3.2 s)", `${fluent.answer.speed} / ${halting.answer.speed}`);
  // The scorecard and the note after an answer show the two numbers.
  const S = D.window.PipScorecard;
  const card = S.recap({ id: "brief", answers: [fluent.answer, halting.answer, skipped.answer] }, {}, tEn, "en-GB", () => "", (r) => "Level " + r);
  assert.match(card, /Avg\. start<\/span><strong>2\.80 s/);
  assert.match(card, /Longest pause<\/span><strong>3\.20 s/);
  assert.match(card, /Start 5\.00 s · Longest pause 3\.20 s/);
  assert.match(card, /Listening skipped/);
  assert.equal(S.feedback(fluent.answer, tEn, "en-GB"), "Started after 0.60 s · longest pause 0.40 s");
}

// 12. Without a microphone: none at all, a refusal, a stream that ends. Today's game, no penalty, one ask only.
for (const [label, env, words] of [
  ["no microphone", browser({ media: false }), /no microphone/i],
  ["refused", browser({ refuse: "NotAllowedError" }), /not allowed/i],
]) {
  const g = speak("brief", env);
  await tick();
  assert.equal(state(g), "off", label);
  assert.ok(!g.$(".vo-start").disabled, `${label}: the choices stay shut`);
  assert.match(g.$(".vo-status").textContent, words, label);
  assert.ok(g.$(".vo-skip").hidden && (g.$(".vo-again") == null || g.$(".vo-again").hidden), `${label}: a way to ask again`);
  g.$(".vo-start").click();
  const m = g.measure();
  assert.ok(!m.assisted && !m.voice, `${label}: the fallback is scored as help or as speech`);
  assert.ok(env.asks <= 1, `${label}: asked twice`);
}
{
  const env = browser();
  const g = speak("register", env);
  await tick();
  env.feed(speech().sound.slice(0, RATE));
  env.tracks[0].onended();
  assert.ok(env.allStopped());
  assert.equal(state(g), "off");
  assert.ok(!g.$(".vo-start").disabled, "an ended stream leaves the choices shut");
  assert.ok(!g.$(".vo-again").hidden, "an ended stream offers no new start");
  g.$(".vo-start").click();
  assert.ok(!g.measure().assisted, "an ended stream counts as help");
}

// 13. Pitch Match sung back: the notes land on the keys, the full tape is checked, tapping still works.
{
  const sungRound = async (rank) => {
    const env = browser();
    const run = { id: "echo", seed: 12, initial: rank, rating: rank, answers: [], seen: [], stepped: true };
    const g = mount(D.window, D.document, "echo", run, tEn, { voice: env.voice, sing: true });
    g.$(".ear-hear").click();
    g.flush();
    const singButton = g.$(".ear-sing");
    assert.ok(singButton && !singButton.hidden, "no Sing button");
    singButton.click();
    await tick();
    assert.equal(env.asks, 1);
    return { g, env };
  };
  // The puzzle a mount draws comes from the same run; read the answer from a second, identical run.
  const answerOf = (rank) => {
    const run = { id: "echo", seed: 12, initial: rank, rating: rank, answers: [], seen: [], stepped: true };
    return G.echo.createPuzzle(T.context(run, tEn));
  };
  for (const rank of [3, 12, 24]) {
    const p = answerOf(rank);
    const right = await sungRound(rank);
    right.env.feed(melody(p.answer.map((id) => pitchMidi[id] - 12)));
    assert.ok(right.env.allStopped(), `rank ${rank}: a full tape leaves the microphone on`);
    right.g.flush();
    assert.equal(right.g.result.ok, true, `rank ${rank}: the right melody is refused`);
    assert.ok(right.g.measure().voice?.notes >= p.answer.length);
    const wrongTune = [...p.answer];
    wrongTune[1] = p.keys.find((k) => k !== wrongTune[1] && k !== wrongTune[0] && k !== wrongTune[2]);
    const wrong = await sungRound(rank);
    wrong.env.feed(melody(wrongTune.map((id) => pitchMidi[id])));
    wrong.g.flush();
    assert.equal(wrong.g.result.ok, false, `rank ${rank}: a wrong melody is accepted`);
  }
  // Undo during the moment before the check keeps the answer open; keys can be tapped while singing.
  const p = answerOf(3);
  const mixed = await sungRound(3);
  mixed.env.feed(melody(p.answer.slice(0, -1).map((id) => pitchMidi[id])));
  assert.equal(mixed.g.$$(".ear-tape .ear-filled").length, p.answer.length - 1);
  mixed.g.$$(".ear-key")[p.keys.indexOf(p.answer.at(-1))].click();
  assert.ok(mixed.env.allStopped(), "a full tape from a tap leaves the microphone on");
  mixed.g.$(".ear-undo").click();
  mixed.g.flush();
  assert.equal(mixed.g.result.done, undefined, "Undo does not stop the check of a full tape");
  mixed.g.$$(".ear-key")[p.keys.indexOf(p.answer.at(-1))].click();
  mixed.g.flush();
  assert.equal(mixed.g.result.ok, true);
  // Echo without the choice keeps its keys only.
  const run = { id: "echo", seed: 12, initial: 3, rating: 3, answers: [], seen: [], stepped: true };
  const keysOnly = mount(D.window, D.document, "echo", run, tEn, { voice: browser().voice, sing: false });
  keysOnly.$(".ear-hear").click();
  keysOnly.flush();
  assert.ok(!keysOnly.$(".ear-sing") || keysOnly.$(".ear-sing").hidden, "Sing shows without the choice");
}

// 14. The shell lets go of the microphone and of a kept answer on pause, on leaving the game and when a question
// ends; a capture that opens after the question moved on is closed at once; listening has a limit.
// The shell's own code runs here: the round clock and its jobs, pause, leaving, a question's voice and the page's
// pause events, with stand-ins around it.
const shellCode =
  ui.slice(ui.indexOf("  function timer(job)"), ui.indexOf("  function workout()")) +
  ui.slice(ui.indexOf("  function voiceFor("), ui.indexOf("  function levels()")) +
  ui.slice(ui.indexOf("    const suspend = () => {"), ui.indexOf("    dark.addEventListener"));
function shell(env = browser()) {
  const events = {};
  const timers = [];
  const on = (prefix) => (name, fn) => (events[prefix + name] = fn);
  const context = {
    play: null,
    detail: null,
    page: "game",
    state: { mic: true },
    // pause() reads the games, the training rules and the microphone for what leaving costs.
    G,
    T,
    micReady: () => true,
    micNote: "",
    performance: { now: () => 0 },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout(handle) {
      if (timers[handle - 1]) timers[handle - 1].cleared = true;
    },
    $: () => null,
    save() {},
    modal() {},
    t: (a) => a,
    name: () => "",
    instructions: () => "",
    next: () => "",
    btn: () => "",
    exitButton: () => "",
    navigator: env.navigator,
    document: { hidden: false, addEventListener: on("") },
    window: {
      PipExample: () => "",
      PipVoice: { ...V, play: (clip, rate, AudioContext, done) => env.voice.play(clip, rate, done) },
      AudioContext: env.AudioContext,
      addEventListener: on(""),
      zapli: { app: { on: on("zapli ") } },
    },
  };
  runInNewContext(shellCode, context);
  context.play = { run: { id: "brief", elapsed: 0 }, paused: false, answered: false, start: 0, jobs: new Set(), round: 1 };
  // Fires the round clock's timers of `ms` that are still set.
  const fire = (ms) => timers.filter((t) => t.ms === ms && !t.cleared).forEach((t) => ((t.cleared = true), t.fn()));
  return { context, events, timers, fire, owner: context.play };
}
// A speaking question on screen with the shell's voice; the page has transient activation unless `tapped` is false.
async function shellGame(env, tapped = true) {
  const s = shell(env);
  env.navigator.userActivation = { isActive: tapped };
  const run = { id: "brief", seed: 31, initial: 9, rating: 9, answers: [], seen: [], stepped: true };
  const g = mount(D.window, D.document, "brief", run, tEn, { voice: s.context.voiceFor(s.owner, 1) });
  await tick();
  return { ...s, g };
}
const leaving = [
  ["Pause", (s) => s.context.pause()],
  ["a hidden page", (s) => ((s.context.document.hidden = true), s.events.visibilitychange())],
  ["pagehide", (s) => s.events.pagehide()],
  ["the app's pause event", (s) => s.events["zapli pause"]()],
  ["leaving the game", (s) => s.context.detach()],
  ["a new question", (s) => s.context.clearJobs()],
];
{
  const stops = [];
  const s = shell();
  const fresh = () => ({ run: { id: "brief", elapsed: 0 }, paused: false, start: 0, jobs: new Set(), capture: { stop: (why) => stops.push(why) } });
  s.context.play = fresh();
  s.context.pause();
  assert.deepEqual(stops, ["pause"]);
  assert.equal(s.context.play.capture, null);
  s.context.play = fresh();
  s.context.clearJobs();
  assert.deepEqual(stops, ["pause", "done"]);
  s.context.play = fresh();
  s.context.detach();
  assert.deepEqual(stops, ["pause", "done", "done"]);
  assert.match(ui, /function finish\(ok, message\) \{[\s\S]{0,200}play\.answered = true;[\s\S]{0,120}clearJobs\(\);/);
  assert.match(ui, /function round\(\) \{[\s\S]{0,700}clearJobs\(\);\n\s+play\.answered = false;\n\s+play\.round =/);
}
// A playback of Hear yourself stops at once on every way out of the question, and the kept answer goes.
for (const [label, leave] of leaving) {
  const env = browser({ lasting: true });
  const s = await shellGame(env);
  env.feed(speech().sound);
  assert.equal(state(s.g), "heard", label);
  s.g.$(".vo-hear").click();
  const [playing] = env.playing;
  assert.ok(playing && !playing.stopped && playing.clip.length > 0, `${label}: nothing plays`);
  leave(s);
  assert.ok(playing.stopped, `${label}: the playback goes on`);
  assert.equal(playing.clip.length, 0, `${label}: the kept answer stays in memory`);
  assert.ok(s.g.$(".vo-hear").hidden, `${label}: Hear yourself is offered with nothing kept`);
  assert.ok(env.allStopped(), label);
}
// The same while it still listens: the microphone stops and nothing is left to hear.
for (const [label, leave] of leaving) {
  const env = browser();
  const s = await shellGame(env);
  env.feed(speech().sound);
  leave(s);
  assert.ok(env.allStopped(), `${label}: the microphone stays on`);
  assert.ok(s.g.$(".vo-hear").hidden, `${label}: Hear yourself is offered with nothing kept`);
  s.g.$(".vo-hear").click();
  assert.equal(env.played.length, 0, label);
}
// An audio context whose resume never settles: the shell still gets the capture, so every track stops.
{
  const env = browser({ stuck: true });
  const waiting = await Promise.race([
    V.capture({ navigator: env.navigator, AudioContext: env.AudioContext, onChunk() {} }),
    tick().then(() => "waiting"),
  ]);
  assert.notEqual(waiting, "waiting", "a resume that never settles holds the capture back");
  waiting.stop();
  assert.ok(env.allStopped());
  for (const [label, leave] of leaving) {
    const stuck = browser({ stuck: true });
    const s = await shellGame(stuck);
    assert.equal(stuck.tracks.length, 1, label);
    leave(s);
    assert.ok(stuck.allStopped(), `${label}: a resume that never settles keeps a track open`);
  }
}
// Listening stops by itself after a minute however the question goes; the choices stay as they are.
{
  const env = browser();
  const s = await shellGame(env);
  env.feed(speech().sound);
  assert.equal(s.timers.filter((t) => t.ms === 60000).length, 1, "listening has no limit");
  s.fire(60000);
  assert.ok(env.allStopped(), "a minute of listening leaves the microphone on");
  assert.equal(state(s.g), "stopped");
  assert.equal(s.g.$(".vo-status").textContent, "Stopped listening");
  assert.ok(!s.g.$(".vo-start").disabled && !s.g.$(".vo-hear").hidden);
  s.g.$(".vo-hear").click();
  assert.ok(env.played[0] > RATE * 3, "Hear yourself lost the kept answer");
  // Before any speech the choices stay shut, and Listen to me and Skip listening are offered.
  const silent = browser();
  const q = await shellGame(silent);
  silent.feed(render([{ ms: 2000 }]));
  q.fire(60000);
  assert.ok(silent.allStopped(), "a minute without speech leaves the microphone on");
  assert.equal(state(q.g), "stopped");
  assert.equal(q.g.$(".vo-note").textContent, "Tap Listen to me, then speak");
  assert.ok(q.g.$(".vo-start").disabled && !q.g.$(".vo-again").hidden && !q.g.$(".vo-skip").hidden);
  q.g.$(".vo-again").click();
  await tick();
  assert.equal(state(q.g), "listening", "Listen to me does not listen again");
  assert.equal(silent.tracks.length, 2);
  // The limit of an earlier capture leaves a later one alone.
  const ended = browser();
  const e = await shellGame(ended);
  ended.tracks[0].onended();
  e.g.$(".vo-again").click();
  await tick();
  const [first, second] = e.timers.filter((t) => t.ms === 60000);
  first.fn();
  assert.ok(!ended.tracks[1].stopped, "an earlier capture's limit stopped the next one");
  second.fn();
  assert.ok(ended.allStopped());
  // Pitch Match sung back has the same limit; Sing is offered again.
  const sung = browser();
  const p = shell(sung);
  const echoRun = { id: "echo", seed: 12, initial: 3, rating: 3, answers: [], seen: [], stepped: true };
  const m = mount(D.window, D.document, "echo", echoRun, tEn, { voice: p.context.voiceFor(p.owner, 1), sing: true });
  m.$(".ear-hear").click();
  m.flush();
  m.$(".ear-sing").click();
  await tick();
  assert.equal(sung.tracks.length, 1);
  p.fire(60000);
  assert.ok(sung.allStopped(), "a minute of singing leaves the microphone on");
  assert.ok(!m.$(".ear-sing").hidden && !m.$(".ear-sing").disabled, "Sing is not offered after the limit");
}
// A capture that opens after a pause, a new question or leaving the game stops at once and reaches no one.
for (const [label, move] of [
  ["a pause", (s) => s.context.pause()],
  ["a new question", (s) => (s.context.clearJobs(), (s.owner.round = 2))],
  ["leaving the game", (s) => s.context.detach()],
]) {
  const env = browser({ hold: true });
  const s = shell(env);
  const ends = [];
  const opened = s.context.openVoice(s.owner, 1, () => {}, (why) => ends.push(why));
  await tick();
  assert.equal(env.tracks.length, 1, label);
  move(s);
  env.answer();
  await assert.rejects(opened, { reason: "pause" }, label);
  assert.ok(env.allStopped(), `${label}: a microphone that opened late stays on`);
  assert.deepEqual(ends, ["pause"], label);
  assert.equal(s.owner.capture ?? null, null, `${label}: a late capture is kept`);
}
// The page's own pause events reach pause().
assert.match(ui, /const suspend = \(\) => \{\s+if \(play\) pause\(\);\s+\};/);
assert.match(ui, /if \(document\.hidden\) suspend\(\);/);
assert.match(ui, /window\.addEventListener\("pagehide", suspend\);/);
assert.match(ui, /window\.zapli\?\.app\?\.on\?\.\("pause", suspend\);/);

// 15. The manifest, the stored profile and the page: one declared capability with a purpose, no recorder, no
// sound in storage, only the switch, the choice and the numbers.
{
  const manifest = JSON.parse(html.match(/<script type="application\/zapli\+json" id="zapli-manifest">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(manifest.permissions), ["audio.record"]);
  assert.ok(manifest.permissions["audio.record"].purpose.length >= 10 && manifest.permissions["audio.record"].purpose.length <= 140);
  assert.doesNotMatch(html, /MediaRecorder|createObjectURL|getDisplayMedia|video:/);
  const profile = T.profile("en");
  assert.equal(profile.mic, true, "the microphone starts off");
  assert.equal(profile.sing, false);
  const old = JSON.parse(JSON.stringify(profile));
  delete old.mic;
  delete old.sing;
  old.contentVersion = "2.4";
  const restored = T.restore(old);
  assert.equal(restored.mic, true, "an earlier profile gets the microphone off");
  assert.equal(restored.sing, false);
  assert.equal(restored.contentVersion, "2.6");
  const odd = JSON.parse(JSON.stringify(profile));
  odd.mic = "yes";
  assert.equal(T.restore(odd).mic, true);
  odd.mic = false;
  assert.equal(T.restore(odd).mic, false, "a microphone turned off comes back on");
}

// 16. A question reopened after leaving, with the microphone on. Of the speaking games only Brief Replay hides its
// task, and Pitch Match hides its melody: reopened there, a right answer earns the base 75 points. Register, Recall
// and Bridge listen again, and a heard answer is an ordinary answer without its speed bonus: the voice's pace earns
// nothing, sets no pace for the level and never beats the same answer unopened. Skip listening still costs the bonus
// and names the answer, and never beats the same answer spoken. The pause sheet says what leaving costs with the microphone on and off.
{
  const speaking = T.ids.filter((id) => T.group(id) === "speaking");
  assert.equal(speaking.toSorted().join(), "bridge,brief,recall,register", "the speaking games");
  assert.equal(speaking.filter((id) => G[id].hidesTask).join(), "brief", "the speaking games that hide their task");
  assert.equal(G.echo.hidesTask, true, "Pitch Match no longer hides its melody");
  const S = D.window.PipScorecard;
  const score = (id, measurement) => {
    const s = T.profile("en");
    s.skills[id].rating = 9;
    const run = T.start(s, id, id, 0);
    const ctx = T.context(run, tEn);
    const points = T.assess(s, run, ctx, true, 8, measurement);
    return { points, answer: run.answers[0], base: 75 + 5 * ctx.rank };
  };
  const spoken = async (id, resumed, sound, skip = false) => {
    const env = browser();
    const run = { id, seed: 31, initial: 9, rating: 9, answers: [], seen: [], stepped: true };
    const g = mount(D.window, D.document, id, run, tEn, { voice: env.voice, resumed });
    assert.equal(state(g), "listening", `${id}: a ${resumed ? "reopened" : "new"} question does not listen`);
    await tick();
    if (skip) g.$(".vo-skip").click();
    else env.feed(sound);
    g.$(".vo-start").click();
    assert.ok(env.allStopped(), `${id}: the microphone stays on`);
    return g.measure();
  };
  const voices = [
    ["fluent", speech()],
    ["halting", speech({ lead: 2400, phrases: [2, 3, 4], pauses: [700, 500], seed: 5 })],
  ];
  for (const id of speaking) {
    for (const [how, s] of voices) {
      const fresh = score(id, await spoken(id, false, s.sound));
      const m = await spoken(id, true, s.sound);
      const again = score(id, m);
      assert.ok(Number.isFinite(m.voice?.startMs), `${id}, ${how}: a reopened question kept no voice numbers`);
      assert.ok(m.assisted && m.reason === "resume", `${id}, ${how}: a reopened question is not marked`);
      assert.equal(again.answer.speed, null, `${id}, ${how}: a reopened answer sets a pace`);
      assert.ok(again.points <= fresh.points, `${id}, ${how}: reopened ${again.points} beats unopened ${fresh.points}`);
      if (G[id].hidesTask) {
        assert.ok(m.reshown && again.answer.helped && again.points === 75, `${id}, ${how}: reopened earns ${again.points}`);
      } else {
        assert.ok(!m.reshown && !again.answer.helped, `${id}, ${how}: a reopened question counts as shown again`);
        assert.equal(again.points, again.base, `${id}, ${how}: a reopened heard answer earns a speed bonus`);
      }
    }
    // Skip listening on a reopened question: no bonus, and the note says why. Where the task was shown again
    // the answer earns the base 75 points as any reopened answer there.
    const skipped = await spoken(id, true, null, true);
    const after = score(id, skipped);
    assert.equal(after.points, G[id].hidesTask ? 75 : after.base, `${id}: Skip listening after reopening earns ${after.points}`);
    assert.equal(!!after.answer.helped, !!G[id].hidesTask, `${id}: Skip listening after reopening as help`);
    assert.equal(skipped.reason, G[id].hidesTask ? "resume" : "unheard", `${id}: the note after Skip listening`);
    const note = S.recap({ id, answers: [after.answer] }, {}, tEn, "en-GB", () => "", (r) => "Level " + r);
    assert.match(note, G[id].hidesTask ? /Restarted/ : /Listening skipped/, `${id}: the recap names the wrong help`);
  }
  // Pitch Match sung back after reopening: the melody is heard again, so a right answer earns the base points.
  {
    const env = browser();
    const run = { id: "echo", seed: 12, initial: 3, rating: 3, answers: [], seen: [], stepped: true };
    const g = mount(D.window, D.document, "echo", run, tEn, { voice: env.voice, sing: true, resumed: true });
    g.$(".ear-hear").click();
    g.flush();
    g.$(".ear-sing").click();
    await tick();
    const p = G.echo.createPuzzle(T.context({ ...run, answers: [], seen: [] }, tEn));
    env.feed(melody(p.answer.map((key) => pitchMidi[key])));
    g.flush();
    assert.equal(g.result.ok, true, "a reopened Pitch Match refuses the right melody");
    const m = g.measure();
    assert.ok(m.voice?.notes >= p.answer.length && m.reshown, "a reopened Pitch Match is not shown again");
    assert.equal(score("echo", m).points, 75);
  }
  // The pause sheet: with the microphone on, leaving a speaking game that hides nothing costs its speed bonus.
  for (const [mic, ready] of [
    [true, true],
    [false, true],
    [true, false],
  ]) {
    for (const id of ["brief", "register", "recall", "bridge", "echo", "shiftplan", "sums"]) {
      const s = shell();
      let sheet = "";
      s.context.modal = (title, body) => (sheet = body);
      s.context.state.mic = mic;
      s.context.micReady = () => ready;
      s.context.play = { run: { id, elapsed: 0 }, paused: false, answered: false, start: 0, jobs: new Set(), round: 1 };
      s.context.pause();
      const label = `${id} with the microphone ${mic ? (ready ? "on" : "on but missing") : "off"}`;
      const expected = G[id].hidesTask
        ? /shows you everything again/
        : !T.unpaced(id) || (mic && ready && speaking.includes(id))
          ? /without its speed bonus/
          : /starts again when reopened\.</;
      assert.match(sheet, expected, `${label}: the pause sheet says the wrong cost`);
    }
  }
}

// 17. A new player has the microphone on without a visit to Settings. A game's first play is a guided round, which
// does not listen and says so; the game after it opens the microphone at its first question. Where there is no
// microphone the guided round and the game say that none is used.
{
  let asks = 0;
  const navigator = {
    userActivation: { isActive: true },
    mediaDevices: { getUserMedia: async () => (asks++, { getTracks: () => [] }) },
  };
  for (const mic of [true, false]) {
    asks = 0;
    const p = await page("en", true, null, mic ? { navigator, AudioContext: function () {} } : {});
    p.tap("game-recall");
    assert.match(p.sheet.innerHTML, mic ? /aria-checked="true" class="toggle">Use the microphone/ : /aria-checked="false" class="toggle" disabled>Use the microphone/);
    p.tap("begin");
    await tick();
    assert.match(p.main.innerHTML, /Guided round/);
    assert.equal(asks, 0, "the guided round listens");
    assert.equal(
      p.document.querySelector(".vo-privacy").textContent,
      mic ? "Witmix does not listen in this guided round. It does in the game after it." : "No microphone is used.",
    );
    p.tap("skip");
    await tick();
    assert.doesNotMatch(p.main.innerHTML, /Guided round/);
    assert.equal(asks, mic ? 1 : 0, "the microphone at the game's first question");
    assert.equal(!!p.document.querySelector(".vo-listen"), mic, "the listening step");
  }
}

const width = Math.max(...rows.map(([what]) => what.length));
for (const [what, value] of rows) console.log(what.padEnd(width), " ", value);
console.log("Passed the voice and pitch detectors, the note segmenter, fluency, help, fallbacks, every exit path, the kept answer and the listening limits.");
