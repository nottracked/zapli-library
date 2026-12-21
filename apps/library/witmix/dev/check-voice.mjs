// The microphone, which only Pitch Match uses, to hear a melody sung back: the pitch detector and the note segmenter
// on generated sounds, the capture and the one-time ask, Sing it back in the game's sheet and on a question, the paths
// without a microphone, that every track stops on every way out and that listening stops by itself. The four speaking
// games never open it and score as they did before it, and profiles saved by earlier versions keep their progress.
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { games as dom, mount } from "./dom.mjs";
import { html, page, ui } from "./page.mjs";
import { RATE, VOICE, melody, noiseFor, render } from "./signals.mjs";

const D = dom();
const { PipVoice: V, PipTraining: T, PipGames: G, PipScorecard: S } = D.window;
const KEYS = [60, 62, 64, 65, 67, 69, 71, 72];
const NAMES = ["C", "D", "E", "F", "G", "A", "B", "C+"];
const SPEAKING = ["brief", "register", "recall", "bridge"];
const rows = [];
const table = (what, value) => rows.push([what, value]);
const pct = (n, total) => ((100 * n) / total).toFixed(1) + "%";
const tEn = (...labels) => labels[0];
const clone = (value) => JSON.parse(JSON.stringify(value));
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve));
};

function analyse(sound) {
  const a = V.analyser(RATE);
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
function sing(sound, keys = KEYS) {
  const tracker = V.notes(keys);
  for (const f of analyse(sound)) tracker.frame(f);
  return { keys: [...tracker.keys()] };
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

// 6. Silence, clicks and plain noise never land a note.
{
  const quiet = [
    ["silence", render([{ ms: 3000 }])],
    ["clicks in silence", render([{ ms: 300 }, ...Array(6).fill(0).flatMap(() => [{ click: true }, { ms: 300 }])])],
    ["clicks in faint noise", render([{ ms: 300 }, ...Array(6).fill(0).flatMap(() => [{ click: true }, { ms: 300 }])], { noise: 0.003 })],
    ["room noise", render([{ ms: 3000 }], { noise: 0.05 })],
  ];
  for (const [what, sound] of quiet) assert.deepEqual(sing(sound).keys, [], what);
  table("Silence, clicks, room noise", "no notes");
}

// 7. Melodies from Pitch Match itself: sung low, hummed at pitch, whistled high, with vibrato and legato repeats.
const pitchMidi = [60, 62, 64, 65, 67, 69, 71, 72];
function echoPuzzle(rank, seed) {
  const run = { id: "echo", seed, initial: rank, rating: rank, answers: [], seen: [], stepped: true };
  return G.echo.createPuzzle(T.context(run, tEn));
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

// Stand-ins for the browser: a microphone with tracks that counts each ask, and an audio context with a script
// processor (and the oscillators the app's own tones use). `hold`: the microphone answers only when the check calls
// `env.answer()`. `stuck`: the audio context starts suspended and its resume never settles.
function browser({ media = true, refuse = null, hold = false, stuck = false } = {}) {
  const env = { tracks: [], contexts: [], asks: 0 };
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
  const node = () => ({ connect() {}, disconnect() {}, start() {}, stop() {}, frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  env.AudioContext = class {
    constructor() {
      this.sampleRate = RATE;
      this.currentTime = 0;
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
    createOscillator() {
      return node();
    }
    createGain() {
      return node();
    }
    resume() {
      return stuck ? new Promise(() => {}) : Promise.resolve();
    }
    close() {
      this.state = "closed";
      return Promise.resolve();
    }
  };
  // The contexts that listened: the ones with a script processor.
  const listening = () => env.contexts.filter((c) => c.node);
  // Plays a sound into the newest open capture, in the processor's chunks.
  env.feed = (sound, always = false) => {
    const c = listening().at(-1);
    for (let i = 0; i + 1024 <= sound.length && (always || c.state !== "closed"); i += 1024)
      c.node.onaudioprocess({
        inputBuffer: { getChannelData: () => sound.slice(i, i + 1024) },
        outputBuffer: { getChannelData: () => new Float32Array(1024) },
      });
  };
  env.allStopped = () => env.tracks.every((t) => t.stopped) && listening().every((c) => c.state === "closed");
  // What the shell hands a Pitch Match question where a microphone can be opened.
  env.voice = { capture: (onChunk, onEnd) => V.capture({ navigator: env.navigator, AudioContext: env.AudioContext, onChunk, onEnd }) };
  return env;
}

// 8. The capture: no microphone, a refusal, a stream that ends mid-answer; the ask lets go at once.
{
  await assert.rejects(V.capture({ navigator: {}, AudioContext: browser().AudioContext, onChunk() {} }), { reason: "unsupported" });
  await assert.rejects(V.capture({ navigator: browser().navigator, AudioContext: undefined, onChunk() {} }), { reason: "unsupported" });
  const denied = browser({ refuse: "NotAllowedError" });
  await assert.rejects(V.capture({ navigator: denied.navigator, AudioContext: denied.AudioContext, onChunk() {} }), { reason: "denied" });
  await assert.rejects(V.ask(denied.navigator), { reason: "denied" });
  await assert.rejects(V.ask({}), { reason: "unsupported" });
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

// 9. Pitch Match on a question. Where a microphone can be opened it offers Sing it back, whether the player chose
// singing in the sheet or not; nothing listens before that tap. Sung notes land on the keys and a full tape is checked;
// the keys answer too, also while it listens, and Stop listening costs nothing. Without a microphone nothing on the
// question mentions one.
const MIC_PRIVACY = "Witmix hears the notes you hum, sing or whistle, in any octave; no sound is saved or sent.";
const MIC_DENIED =
  "The microphone was not allowed, so you answer with the keys. To sing, allow the microphone for Witmix in Zapli’s permissions for this tool.";
const echoRun = (rank = 3) => ({ id: "echo", seed: 12, initial: rank, rating: rank, answers: [], seen: [], stepped: true });
// The puzzle a mount draws comes from the run; a second, identical run gives its answer.
const echoAnswer = (rank = 3) => G.echo.createPuzzle(T.context(echoRun(rank), tEn));
function echo(extra, rank = 3) {
  const g = mount(D.window, D.document, "echo", echoRun(rank), tEn, extra);
  g.$(".ear-hear").click();
  g.flush();
  return g;
}
const status = (g) => g.$(".ear-status").textContent;
const shown = (g, selector) => !!g.$(selector) && !g.$(selector).hidden;
{
  for (const chosen of [true, false]) {
    const env = browser();
    const label = chosen ? "Sing it back chosen" : "the keys chosen";
    const g = echo({ voice: env.voice, sing: chosen });
    assert.ok(shown(g, ".ear-sing"), `${label}: no Sing it back on the question`);
    assert.match(g.$(".ear-sing").textContent, /^Sing it back$/);
    assert.equal(env.asks, 0, `${label}: the microphone opens before a tap`);
    assert.equal(status(g), chosen ? "Tap Sing it back and sing, or tap the keys" : "Tap the keys in order", label);
    assert.equal(shown(g, ".ear-mic") && g.$(".ear-mic").textContent, chosen ? MIC_PRIVACY : false, label);
    g.$(".ear-sing").click();
    await tick();
    assert.equal(env.asks, 1, label);
    assert.match(g.$(".ear-sing").textContent, /^Stop listening$/, label);
    assert.ok(g.$(".ear-sing").classList.contains("ear-listening"), label);
    assert.equal(status(g), "Listening · hum, sing or whistle", label);
    assert.equal(g.$(".ear-mic").textContent, MIC_PRIVACY, `${label}: a sung question does not say what it hears`);
  }
  for (const rank of [3, 12, 24]) {
    const p = echoAnswer(rank);
    const env = browser();
    const right = echo({ voice: env.voice, sing: true }, rank);
    right.$(".ear-sing").click();
    await tick();
    env.feed(melody(p.answer.map((id) => pitchMidi[id] - 12)));
    assert.ok(env.allStopped(), `rank ${rank}: a full tape leaves the microphone on`);
    right.flush();
    assert.equal(right.result.ok, true, `rank ${rank}: the right melody is refused`);
    assert.ok(right.measure().voice?.notes >= p.answer.length);
    const wrongTune = [...p.answer];
    wrongTune[1] = p.keys.find((k) => k !== wrongTune[1] && k !== wrongTune[0] && k !== wrongTune[2]);
    const other = browser();
    const wrong = echo({ voice: other.voice, sing: true }, rank);
    wrong.$(".ear-sing").click();
    await tick();
    other.feed(melody(wrongTune.map((id) => pitchMidi[id])));
    wrong.flush();
    assert.equal(wrong.result.ok, false, `rank ${rank}: a wrong melody is accepted`);
  }
  // Undo during the moment before the check keeps the answer open; keys can be tapped while it listens.
  const p = echoAnswer();
  const env = browser();
  const mixed = echo({ voice: env.voice, sing: true });
  mixed.$(".ear-sing").click();
  await tick();
  env.feed(melody(p.answer.slice(0, -1).map((id) => pitchMidi[id])));
  assert.equal(mixed.$$(".ear-tape .ear-filled").length, p.answer.length - 1);
  mixed.$$(".ear-key")[p.keys.indexOf(p.answer.at(-1))].click();
  assert.ok(env.allStopped(), "a full tape from a tap leaves the microphone on");
  mixed.$(".ear-undo").click();
  mixed.flush();
  assert.equal(mixed.result.done, undefined, "Undo does not stop the check of a full tape");
  mixed.$$(".ear-key")[p.keys.indexOf(p.answer.at(-1))].click();
  mixed.flush();
  assert.equal(mixed.result.ok, true);
  // A tape filled with the keys alone waits for Check answer, as it does where there is no microphone.
  const tapped = echo({ voice: browser().voice, sing: false });
  for (const id of p.answer) tapped.$$(".ear-key")[p.keys.indexOf(id)].click();
  tapped.flush();
  assert.equal(tapped.result.done, undefined, "a tape filled with the keys is checked by itself");
  // A microphone that never starts says so, and Sing it back can be tried again.
  const broken = browser();
  broken.voice.capture = () => Promise.reject(Object.assign(new Error("busy"), { reason: "failed" }));
  const f = echo({ voice: broken.voice, sing: true });
  f.$(".ear-sing").click();
  await tick();
  assert.equal(status(f), "The microphone did not start. Tap Sing it back or the keys.");
  assert.ok(shown(f, ".ear-sing") && !f.$(".ear-sing").disabled);
  // Back to the keys: Stop listening, then the keys, earns what the keys alone earn.
  const keysOnly = echo({ voice: browser().voice, sing: false });
  const stopped = browser();
  const back = echo({ voice: stopped.voice, sing: true });
  back.$(".ear-sing").click();
  await tick();
  back.$(".ear-sing").click();
  assert.ok(stopped.allStopped(), "Stop listening leaves the microphone on");
  assert.match(back.$(".ear-sing").textContent, /^Sing it back$/);
  for (const g of [keysOnly, back]) {
    for (const id of p.answer) g.$$(".ear-key")[p.keys.indexOf(id)].click();
    g.flush();
    assert.equal(g.result.done, undefined, "after the keys alone or Stop listening the tape is checked by itself");
    g.$(".ear-check").click();
    g.flush();
    assert.equal(g.result.ok, true);
  }
  assert.deepEqual(back.measure(), keysOnly.measure(), "going back to the keys costs something");
  // No microphone to open: the question is as before and says nothing about one.
  const plain = echo({ voice: null, sing: true });
  assert.equal(plain.$(".ear-sing"), null);
  assert.equal(plain.$(".ear-mic"), null);
  assert.doesNotMatch(plain.root.textContent, /microphone|Sing it back/i);
  assert.equal(status(plain), "Tap the keys in order");
  // Refused or missing: the keys answer, Sing it back goes and one sentence says where to allow the microphone.
  for (const [refuse, words] of [
    ["NotAllowedError", MIC_DENIED],
    ["NotFoundError", "Witmix gets no microphone here, so you answer with the keys."],
  ]) {
    const no = browser({ refuse });
    const g = echo({ voice: no.voice, sing: false });
    g.$(".ear-sing").click();
    await tick();
    assert.ok(!shown(g, ".ear-sing"), `${refuse}: Sing it back is still offered`);
    assert.equal(g.$(".ear-mic").textContent, words, refuse);
    assert.equal(status(g), "Tap the keys in order", refuse);
    for (const id of p.answer) g.$$(".ear-key")[p.keys.indexOf(id)].click();
    g.$(".ear-check").click();
    g.flush();
    assert.equal(g.result.ok, true, `${refuse}: the keys stop answering`);
    assert.ok(!g.measure().assisted, `${refuse}: a refused microphone counts as help`);
  }
}

// 10. The shell lets go of the microphone on pause, on a hidden page, on leaving the game and when a question ends;
// a capture that opens after the question moved on is closed at once; listening has a limit. Singing from a question
// carries on in the following ones, and a refusal goes back to the keys. The shell's own code runs here: the round
// clock and its jobs, pause, leaving, a question's microphone and the page's pause events, with stand-ins around it.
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
    state: { sing: false },
    saves: 0,
    G,
    T,
    micNote: "",
    performance: { now: () => 0 },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout(handle) {
      if (timers[handle - 1]) timers[handle - 1].cleared = true;
    },
    $: () => null,
    save() {
      context.saves++;
    },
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
      PipVoice: V,
      AudioContext: env.AudioContext,
      addEventListener: on(""),
      zapli: { app: { on: on("zapli ") } },
    },
  };
  runInNewContext(shellCode, context);
  context.play = { run: { id: "echo", elapsed: 0 }, paused: false, answered: false, start: 0, jobs: new Set(), round: 1 };
  // Fires the round clock's timers of `ms` that are still set.
  const fire = (ms) => timers.filter((t) => t.ms === ms && !t.cleared).forEach((t) => ((t.cleared = true), t.fn()));
  return { context, events, timers, fire, owner: context.play };
}
// A Pitch Match question with the shell's microphone, listening after a tap on Sing it back.
async function shellGame(env, sing = true) {
  const s = shell(env);
  s.context.state.sing = sing;
  const g = echo({ voice: s.context.voiceFor(s.owner, 1), sing });
  g.$(".ear-sing").click();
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
  const fresh = () => ({ run: { id: "echo", elapsed: 0 }, paused: false, start: 0, jobs: new Set(), capture: { stop: (why) => stops.push(why) } });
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
for (const [label, leave] of leaving) {
  const env = browser();
  const s = await shellGame(env);
  assert.equal(env.tracks.length, 1, label);
  leave(s);
  assert.ok(env.allStopped(), `${label}: the microphone stays on`);
}
// Sing it back on a question answered with the keys: singing goes on in the following questions, from their own tap.
{
  const env = browser();
  const s = await shellGame(env, false);
  assert.equal(env.asks, 1);
  assert.equal(s.context.state.sing, true, "Sing it back on a question does not carry on");
  assert.ok(s.context.saves > 0, "the choice is not saved");
  assert.equal(s.context.micNote, "");
  // Refused there: back to the keys, and the shell remembers why.
  for (const [refuse, reason] of [
    ["NotAllowedError", "denied"],
    ["NotFoundError", "unsupported"],
  ]) {
    const no = browser({ refuse });
    const r = await shellGame(no, true);
    assert.equal(r.context.state.sing, false, `${refuse}: a refused microphone keeps singing chosen`);
    assert.equal(r.context.micNote, reason, refuse);
    assert.ok(!shown(r.g, ".ear-sing"), refuse);
  }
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
// Listening stops by itself after a minute; Sing it back is offered again, and the limit of an earlier capture
// leaves a later one alone.
{
  const env = browser();
  const s = await shellGame(env);
  assert.equal(s.timers.filter((t) => t.ms === 60000).length, 1, "listening has no limit");
  s.fire(60000);
  assert.ok(env.allStopped(), "a minute of singing leaves the microphone on");
  assert.ok(shown(s.g, ".ear-sing") && !s.g.$(".ear-sing").disabled, "Sing it back is not offered after the limit");
  assert.match(s.g.$(".ear-sing").textContent, /^Sing it back$/);
  s.g.$(".ear-sing").click();
  await tick();
  assert.equal(env.tracks.length, 2);
  const [first, second] = s.timers.filter((t) => t.ms === 60000);
  first.fn();
  assert.ok(!env.tracks[1].stopped, "an earlier capture's limit stopped the next one");
  second.fn();
  assert.ok(env.allStopped());
}
// A capture that opens after a pause, a new question or leaving the game stops at once and reaches no one.
for (const [label, move] of [
  ["a pause", (s) => s.context.pause()],
  ["a pause and a resume", (s) => (s.context.pause(), s.context.resume())],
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

// 11. The manifest and the stored profile: one optional capability whose purpose names Pitch Match only, no recorder,
// no sound in storage. A profile from 1.1.0 and profiles from earlier test builds with the microphone switch restore
// with all their progress; the switch itself is gone, and singing stays chosen only where the switch was on.
{
  const manifest = JSON.parse(html.match(/<script type="application\/zapli\+json" id="zapli-manifest">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(manifest.permissions), ["audio.record"]);
  const { purpose, optional } = manifest.permissions["audio.record"];
  assert.ok(purpose.length >= 10 && purpose.length <= 140 && optional === true);
  assert.match(purpose, /Pitch Match/);
  assert.doesNotMatch(purpose, /speak/i);
  assert.doesNotMatch(html, /MediaRecorder|createObjectURL|getDisplayMedia|video:/);
  const fresh = T.profile("en");
  assert.equal("mic" in fresh, false, "a new profile has a microphone switch");
  assert.equal(fresh.sing, false);
  // A profile with progress: levels, a set half played in two slots, days and a log.
  const played = T.profile("sk");
  played.guides = false;
  played.skills.brief.rating = 11;
  played.skills.echo.rating = 7;
  T.daily(played, T.today());
  for (const [slot, id] of [
    ["brief", "brief"],
    ["echo", "echo"],
  ]) {
    const run = T.start(played, slot, id);
    T.assess(played, run, T.context(run, tEn), true, 6);
  }
  played.onScreen = "echo";
  const restored = T.restore(clone(played));
  const v110 = clone(played);
  delete v110.sing;
  delete v110.onScreen;
  v110.contentVersion = "2.4";
  assert.deepEqual(T.restore(clone(v110)), { ...restored, onScreen: null }, "a 1.1.0 profile loses progress");
  for (const [label, extra, sing] of [
    ["2.5 with the microphone on", { contentVersion: "2.5", mic: true, sing: true }, true],
    ["2.6 with the microphone on", { contentVersion: "2.6", mic: true, sing: false }, false],
    ["2.6 with the microphone off", { contentVersion: "2.6", mic: false, sing: true }, false],
    ["2.6 with a damaged switch", { contentVersion: "2.6", mic: "yes", sing: "yes" }, false],
  ]) {
    const back = T.restore({ ...clone(played), ...extra });
    assert.equal("mic" in back, false, `${label}: the switch is kept`);
    assert.deepEqual(back, { ...restored, sing }, `${label}: progress changed`);
  }
  // The real page starts with each of them, at the question that was on screen, and saves no switch.
  let asks = 0;
  const navigator = { mediaDevices: { getUserMedia: async () => (asks++, { getTracks: () => [] }) } };
  for (const saved of [v110, { ...clone(played), contentVersion: "2.6", mic: true, sing: true }]) {
    const p = await page("sk", true, clone(saved), { navigator, AudioContext: browser().AudioContext });
    await tick(4);
    // Two taps on a setting save the profile as the page keeps it.
    p.tap("toggle-still");
    p.tap("toggle-still");
    await tick(4);
    const stored = p.stored();
    assert.equal("mic" in stored, false, "the page saves a microphone switch");
    assert.equal(stored.skills.brief.rating, played.skills.brief.rating);
    assert.deepEqual(clone(stored.active), clone(restored.active));
    assert.doesNotMatch(p.sheet.innerHTML, /data-action="mic"|Používať mikrofón/);
  }
  assert.equal(asks, 0, "starting the page asks for the microphone");
}

// 12. A question reopened after leaving. Pitch Match hides its melody, so a right answer then earns the base 75
// points, sung or tapped. The pause sheet says what leaving costs in each game as before the microphone, whether or
// not one can be opened.
{
  assert.equal(SPEAKING.filter((id) => G[id].hidesTask).join(), "brief", "the speaking games that hide their task");
  assert.equal(G.echo.hidesTask, true, "Pitch Match no longer hides its melody");
  const env = browser();
  const g = mount(D.window, D.document, "echo", echoRun(), tEn, { voice: env.voice, sing: true, resumed: true });
  g.$(".ear-hear").click();
  g.flush();
  g.$(".ear-sing").click();
  await tick();
  const p = echoAnswer();
  env.feed(melody(p.answer.map((key) => pitchMidi[key])));
  g.flush();
  assert.equal(g.result.ok, true, "a reopened Pitch Match refuses the right melody");
  const m = g.measure();
  assert.ok(m.voice?.notes >= p.answer.length && m.reshown, "a reopened Pitch Match is not shown again");
  const s = T.profile("en");
  const run = T.start(s, "echo", "echo", 0);
  assert.equal(T.assess(s, run, T.context(run, tEn), true, 8, m), 75);
  for (const ready of [true, false]) {
    for (const id of [...SPEAKING, "echo", "shiftplan", "sums"]) {
      const env = browser({ media: ready });
      const s = shell(env);
      let sheet = "";
      s.context.modal = (title, body) => (sheet = body);
      s.context.play = { run: { id, elapsed: 0 }, paused: false, answered: false, start: 0, jobs: new Set(), round: 1 };
      s.context.pause();
      const expected = G[id].hidesTask
        ? /shows you everything again/
        : !T.unpaced(id)
          ? /without its speed bonus/
          : /starts again when reopened\.</;
      assert.match(sheet, expected, `${id}: the pause sheet says the wrong cost`);
    }
  }
}

// 13. The speaking games score as in 1.1.0. Each plays five questions through its own controls, with a microphone
// that could be opened at hand: right, reopened, Show choices and Start over, reopened with Show choices and Show clue,
// and wrong. The points, the help each answer is marked with and the recap are those 1.1.0 gives for the same
// answers, and nothing asks for the microphone.
{
  const head = "Avg. answer 0.00 s Fastest 0.00 s Round details ";
  const tail =
    " Averages use correct answers. Bars show each round’s measurement. Only correct answers without help set speed records. Replays and alternate cues stay out of comparisons.";
  const later = "1 Level 9 — 2 Level 10 — Restarted 3 Level 10 — Assisted 4 Level 11 — Restarted 5 Level 11 —";
  const expected = {
    brief: { points: [133, 75, 75, 75, 0], reasons: [null, "resume", "replay", "resume", null], rounds: "1 Level 9 — 2 Level 10 — Restarted 3 Level 10 — Assisted 4 Level 10 — Restarted 5 Level 10 —" },
    register: { points: [133, 138, 138, 143, 0], reasons: [null, "resume", "help", "resume", null], rounds: later },
    recall: { points: [133, 138, 138, 143, 0], reasons: [null, "resume", "help", "resume", null], rounds: later },
    bridge: { points: [133, 138, 138, 75, 0], reasons: [null, "resume", "help", "resume", null], rounds: later },
  };
  const steps = [
    [false, [], true],
    [true, [], true],
    [false, [".vo-start", ".vo-reset"], true],
    [true, [".vo-start", ".vo-help"], true],
    [false, [".vo-start"], false],
  ];
  for (const id of SPEAKING) {
    const env = browser();
    const state = T.profile("en");
    state.skills[id].rating = 9;
    const run = T.start(state, id, id, 0);
    const points = [],
      reasons = [];
    for (const [resumed, clicks, ok] of steps) {
      const g = mount(D.window, D.document, id, run, tEn, { voice: env.voice, sing: true, resumed });
      await tick();
      assert.equal(g.$(".vo-start").disabled, false, `${id}: Show choices waits`);
      for (const selector of [".vo-listen", ".vo-skip", ".vo-hear"]) assert.equal(g.$(selector), null, `${id}: ${selector}`);
      assert.doesNotMatch(g.root.textContent, /Listen to me|Skip listening|Witmix hears/, id);
      for (const control of clicks) g.$(control)?.click();
      const m = g.measure();
      reasons.push(m.reason ?? null);
      assert.equal(m.voice, undefined, `${id}: a spoken answer keeps voice numbers`);
      points.push(T.assess(state, run, T.context(run, tEn), ok, 8, m));
    }
    assert.deepEqual(points, expected[id].points, `${id}: points differ from 1.1.0`);
    assert.deepEqual(reasons, expected[id].reasons, `${id}: the help marked differs from 1.1.0`);
    assert.ok(run.answers.every((a) => a.speed === null), `${id}: a spoken answer has a pace`);
    const recap = S.recap(run, {}, tEn, "en-GB", () => "", (r) => "Level " + r);
    assert.equal(recap.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), head + expected[id].rounds + tail, `${id}: the recap differs from 1.1.0`);
    assert.ok(run.answers.every((a) => S.feedback(a, tEn, "en-GB") === ""), `${id}: a note after an answer`);
    assert.equal(env.asks, 0, `${id}: the microphone was asked for`);
  }
}

// Records the context each question mounts with, so a check can answer it as the game would.
function watch(window) {
  const seen = { ctx: null };
  for (const game of Object.values(window.PipGames)) {
    const mount = game.mount;
    game.mount = function (ctx) {
      seen.ctx = ctx;
      return mount.call(this, ctx);
    };
  }
  return seen;
}
// Runs the round clock's jobs that are due, as time passes, but not the minute's limit on listening.
function settle(p) {
  for (let i = 0; i < p.timers.length && i < 2000; i++) {
    const job = p.timers[i];
    if (job.cleared || job.ms >= 60000) continue;
    job.cleared = true;
    job.fn();
  }
}

// 14. On the real page, with a microphone that could be opened: none of the four speaking games asks for it on any
// path. A new player opens the sheet, plays the guided round and the set after it to its result with a pause, Resume
// and How to play on the way; a set reopened at its question, the daily session's set and a profile from a test
// build with the microphone switch on play the same, and nothing on their screens or in Settings mentions listening.
{
  const env = browser();
  const options = (before) => ({ navigator: { ...env.navigator, userActivation: { isActive: true } }, AudioContext: env.AudioContext, before });
  const answer = async (p, seen, ok = true) => {
    p.document.querySelector(".vo-start")?.click();
    for (const selector of [".vo-listen", ".vo-skip", ".vo-hear"]) assert.equal(p.document.querySelector(selector), null, selector);
    seen.ctx.finish(ok, "Right");
    await tick(2);
    p.tap("advance");
    settle(p);
  };
  for (const id of SPEAKING) {
    let seen;
    const p = await page("en", true, null, options((w) => (seen = watch(w))));
    p.tap("game-" + id);
    assert.match(p.sheet.innerHTML, /class="voice-note">Say your answer aloud\. Only your on-screen choices are scored\. No microphone is used\.</);
    assert.doesNotMatch(p.sheet.innerHTML, /data-action="mic"|data-action="sing-/);
    p.tap("begin");
    await tick(2);
    assert.match(p.main.innerHTML, /Guided round/, id);
    assert.equal(p.document.querySelector(".vo-privacy")?.textContent, "No microphone is used.", id);
    p.tap("skip");
    await tick(2);
    for (let n = 0; n < G[id].rounds; n++) {
      if (n === 1) {
        p.tap("pause");
        p.tap("resume");
        p.tap("rules");
        p.tap("resume");
      }
      await answer(p, seen, n % 2 === 0);
    }
    assert.match(p.main.innerHTML, /pt-result/, `${id}: the set did not end`);
    p.tap("settings");
    assert.doesNotMatch(p.sheet.innerHTML, /data-action="mic"|Use the microphone/);
  }
  const reopened = (id, extra = {}) => {
    const state = T.profile("en");
    Object.assign(state, { guides: false }, extra);
    T.daily(state, T.today());
    const run = T.start(state, id, id);
    T.assess(state, run, T.context(run, tEn), true, 5);
    state.onScreen = id;
    return state;
  };
  for (const id of SPEAKING)
    for (const saved of [reopened(id), reopened(id, { contentVersion: "2.6", mic: true, sing: true })]) {
      let seen;
      const p = await page("en", true, saved, options((w) => (seen = watch(w))));
      assert.match(p.main.innerHTML, new RegExp(`data-game="${id}"`), id);
      await tick(2);
      await answer(p, seen);
    }
  const daily = T.profile("en");
  daily.guides = false;
  daily.trek = { day: T.today(), legs: ["recall", "brief", "bridge"], results: [] };
  let seen;
  const p = await page("en", true, daily, options((w) => (seen = watch(w))));
  p.tap("playdaily");
  await tick(2);
  for (let n = 0; n < 2; n++) await answer(p, seen);
  assert.equal(env.asks, 0, "a speaking game asked for the microphone");
}

// 15. A new player's Pitch Match on the real page. Its sheet offers Tap the keys, chosen, and Sing it back, with one
// sentence on what it hears; nothing asks for the microphone until Sing it back is tapped, and that tap asks once
// and lets go at once. The guided round never listens and says so when singing is chosen. On a question, Sing it
// back listens from its tap. Started with the keys chosen, as from a daily session or Next game, the question
// offers Sing it back too, and that tap chooses singing for the following questions. A refusal goes back to the keys
// and the sheet says where to allow the microphone. Where no microphone can be opened, nothing mentions one.
{
  const env = browser();
  let seen;
  const p = await page("en", true, null, { navigator: env.navigator, AudioContext: env.AudioContext, before: (w) => (seen = watch(w)) });
  p.tap("game-echo");
  assert.ok(p.sheet.innerHTML.includes('<button data-action="sing-keys" aria-pressed="true">Tap the keys</button>'));
  assert.ok(p.sheet.innerHTML.includes('<button data-action="sing-voice" aria-pressed="false">Sing it back</button>'));
  assert.ok(p.sheet.innerHTML.includes(MIC_PRIVACY));
  assert.equal(env.asks, 0, "opening the sheet asks for the microphone");
  p.tap("sing-keys");
  assert.equal(env.asks, 0, "Tap the keys asks for the microphone");
  p.tap("sing-voice");
  await tick(4);
  assert.equal(env.asks, 1, "Sing it back does not ask");
  assert.ok(env.allStopped(), "the ask keeps the microphone");
  assert.equal(p.stored().sing, true);
  p.tap("game-echo");
  assert.ok(p.sheet.innerHTML.includes('<button data-action="sing-voice" aria-pressed="true">Sing it back</button>'));
  p.tap("sing-voice");
  await tick(4);
  assert.equal(env.asks, 1, "choosing Sing it back again asks again");
  p.tap("begin");
  await tick(2);
  assert.match(p.main.innerHTML, /Guided round/);
  assert.equal(p.document.querySelector(".coach-mic")?.textContent, "Witmix does not listen in this guided round. In the game after it, tap Sing it back to sing.");
  assert.equal(p.document.querySelector(".ear-sing"), null, "the guided round offers Sing it back");
  p.tap("skip");
  await tick(2);
  assert.equal(p.document.querySelector(".coach-mic"), null);
  p.document.querySelector(".ear-hear").click();
  settle(p);
  const sing = p.document.querySelector(".ear-sing");
  assert.ok(sing && !sing.hidden, "the game after the guided round offers no Sing it back");
  assert.equal(p.document.querySelector(".ear-mic").textContent, MIC_PRIVACY);
  assert.equal(env.asks, 1, "the question listens before a tap");
  sing.click();
  await tick(2);
  assert.equal(env.asks, 2);
  assert.match(sing.textContent, /^Stop listening$/);
  p.tap("pause");
  assert.ok(env.allStopped(), "pause leaves the microphone on");
  p.tap("play");
  assert.ok(env.allStopped());

  // The keys chosen, a game started without the sheet: Sing it back on the question chooses singing from then on.
  const keys = browser();
  const daily = () => {
    const state = T.profile("en");
    state.guides = false;
    state.trek = { day: T.today(), legs: ["echo", "sums", "lake"], results: [] };
    return state;
  };
  const q = await page("en", true, daily(), { navigator: keys.navigator, AudioContext: keys.AudioContext, before: (w) => (seen = watch(w)) });
  q.tap("playdaily");
  await tick(2);
  assert.match(q.main.innerHTML, /data-game="echo"/);
  q.document.querySelector(".ear-hear").click();
  settle(q);
  const offer = q.document.querySelector(".ear-sing");
  assert.ok(offer && !offer.hidden && offer.textContent === "Sing it back", "a game started with the keys offers no Sing it back");
  assert.ok(q.document.querySelector(".ear-mic").hidden, "a question answered with the keys talks about the microphone");
  assert.equal(keys.asks, 0);
  offer.click();
  await tick(4);
  assert.equal(keys.asks, 1);
  assert.equal(q.stored().sing, true, "Sing it back on the question does not carry on");
  seen.ctx.finish(true, "Right");
  await tick(2);
  q.tap("advance");
  settle(q);
  q.document.querySelector(".ear-hear").click();
  settle(q);
  assert.equal(q.document.querySelector(".ear-status").textContent, "Tap Sing it back and sing, or tap the keys");
  assert.equal(keys.asks, 1, "the next question listens before a tap");

  // Refused from the sheet, and from a question: back to the keys; the sheet says where to allow the microphone and
  // the following questions no longer offer Sing it back.
  const no = browser({ refuse: "NotAllowedError" });
  const r = await page("en", true, daily(), { navigator: no.navigator, AudioContext: no.AudioContext, before: (w) => (seen = watch(w)) });
  r.tap("game-echo");
  r.tap("sing-voice");
  await tick(4);
  assert.equal(no.asks, 1);
  r.tap("game-echo");
  assert.ok(r.sheet.innerHTML.includes('<button data-action="sing-keys" aria-pressed="true">Tap the keys</button>'), "a refusal keeps singing chosen");
  assert.ok(r.sheet.innerHTML.includes(MIC_DENIED), "the sheet does not say where to allow the microphone");
  assert.equal(r.stored().sing, false);
  r.tap("close");
  r.tap("playdaily");
  await tick(2);
  r.document.querySelector(".ear-hear").click();
  settle(r);
  assert.equal(r.document.querySelector(".ear-sing"), null, "a refused microphone is offered again on the question");
  const late = browser({ refuse: "NotAllowedError" });
  const s = await page("en", true, daily(), { navigator: late.navigator, AudioContext: late.AudioContext, before: (w) => (seen = watch(w)) });
  s.tap("playdaily");
  await tick(2);
  s.document.querySelector(".ear-hear").click();
  settle(s);
  s.document.querySelector(".ear-sing").click();
  await tick(4);
  assert.equal(s.document.querySelector(".ear-mic").textContent, MIC_DENIED);
  assert.equal(s.stored().sing, false);

  // No microphone: the sheet and the question say nothing about one.
  const none = await page("en", true, daily(), { before: (w) => (seen = watch(w)) });
  none.tap("game-echo");
  assert.doesNotMatch(none.sheet.innerHTML, /microphone|Sing it back|How to answer|data-action="sing-/i);
  none.tap("close");
  none.tap("playdaily");
  await tick(2);
  assert.doesNotMatch(none.document.querySelector("#board").textContent, /microphone|Sing it back/i);
  assert.equal(none.document.querySelector(".ear-sing"), null);
}

const width = Math.max(...rows.map(([what]) => what.length));
for (const [what, value] of rows) console.log(what.padEnd(width), " ", value);
console.log(
  "Passed the pitch detector and the note segmenter, Sing it back in the sheet and on a question, every exit path, the listening limit, the profiles of earlier versions, and the speaking games without a microphone as in 1.1.0.",
);
