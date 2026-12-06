// The aim a shot is fired with when the finger lifts. No page here, so the checks can run it.
//
// A finger rolls as it leaves the glass: in its last moments on the screen the touch point slides a little and turns
// the aim after the player stopped aiming, so the shot would leave the line the player saw. When the aim was held
// still and moved only in the last LIFT_MS before the lift, the shot takes the aim as it was held. An aim still
// sweeping when the finger lifts is fired as it is, and a quick tap fires where it landed.

/** How long before the lift a move counts as the finger leaving the glass (ms). */
export const LIFT_MS = 80;
/** The aim was held when it kept still for this long before those moments (ms)... */
export const STILL_MS = 120;
/** ...to within this angle (radians). */
export const STILL_RAD = (0.6 * Math.PI) / 180;
/** Older moves than this are forgotten (ms). */
const KEEP_MS = 1000;

export function createSteady() {
  let samples = [];
  const time = (t) => (Number.isFinite(t) ? t : samples.length ? samples[samples.length - 1].t : 0);
  return {
    /** A press: the aim starts at `angle` at time `t` (ms). */
    start(t, angle) {
      samples = [];
      samples.push({ t: time(t), angle });
    },
    /** The aim turned to `angle` at time `t`. */
    add(t, angle) {
      if (!samples.length) return;
      const now = time(t);
      samples.push({ t: now, angle });
      // Keep the one sample older than KEEP_MS that still says where the aim was then.
      while (samples.length > 2 && samples[1].t < now - KEEP_MS) samples.shift();
    },
    /** The aim to fire with when the finger lifts at time `t`; null when nothing was pressed. */
    settle(t) {
      if (!samples.length) return null;
      const last = samples[samples.length - 1];
      const cut = time(t) - LIFT_MS;
      let i = -1;
      for (let k = 0; k < samples.length; k++) if (samples[k].t <= cut) i = k;
      // The whole press was shorter than the lift's moments: a tap, fired where it landed.
      if (i < 0) return samples[0].angle;
      const held = samples[i];
      // Held still before those moments? Every aim since STILL_MS before them, the one in force then included.
      const from = cut - STILL_MS;
      for (let k = i; k >= 0; k--) {
        if (Math.abs(samples[k].angle - held.angle) > STILL_RAD) return last.angle;
        if (samples[k].t <= from) break;
      }
      return held.angle;
    },
  };
}
