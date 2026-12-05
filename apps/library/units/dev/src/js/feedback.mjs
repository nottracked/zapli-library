// What a key tap feels and sounds like, and copying a value. Vibration goes through Zapli's haptics (a plain browser
// vibrates where it can); the click is made on the spot with Web Audio, never a sound file; copying uses Zapli's
// clipboard when the phone offers it and the browser's otherwise. Each one is optional: without it the app works the
// same, only without the buzz, the click or the Copy buttons.

import { ctx } from "./ui.mjs";

let canBuzz = false;
let canCopy = false;
let audio = null;
let lastBuzz = 0;

/** Finds out what this phone or browser offers (after zapli.ready). */
export function detect() {
  const z = ctx.zapli;
  if (z) {
    try {
      canBuzz = Boolean(z.haptics && z.supports && z.supports("haptics.impact"));
      canCopy = Boolean(z.supports && z.supports("clipboard.writeText"));
    } catch {
      canBuzz = false;
      canCopy = false;
    }
  } else {
    canBuzz = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
    canCopy = typeof navigator !== "undefined" && Boolean(navigator.clipboard && navigator.clipboard.writeText);
  }
}

export const vibrationAvailable = () => canBuzz;
export const copyAvailable = () => canCopy;

/** A key's short buzz and click, as the settings say. */
export function keyFeedback() {
  const s = ctx.store ? ctx.store.settings : {};
  if (s.vibration !== false && canBuzz) {
    const now = Date.now();
    if (now - lastBuzz > 40) {
      lastBuzz = now;
      try {
        if (ctx.zapli && ctx.zapli.haptics) ctx.zapli.haptics.impact("light").catch(() => {});
        else navigator.vibrate(8);
      } catch {
        // No vibration after all.
      }
    }
  }
  if (s.sound) click();
}

/** A soft, short tick: a falling sine with a quick fade, made fresh for each key. */
function click() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!audio) audio = new Audio();
    if (audio.state !== "running") audio.resume().catch(() => {});
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1500, now);
    osc.frequency.exponentialRampToValueAtTime(700, now + 0.035);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain).connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch {
    // No sound after all.
  }
}

/** Copies text from a tap; resolves true when it was copied. */
export async function copyText(text) {
  try {
    if (ctx.zapli && ctx.zapli.clipboard && ctx.zapli.clipboard.writeText) await ctx.zapli.clipboard.writeText(text);
    else await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
