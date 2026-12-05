// A light buzz under the finger: on each key of the number pad and when the bill tears into strips. Inside Zapli it
// goes through the phone's own haptics (the phone's touch-feedback setting applies); a plain browser vibrates where
// it can. On by default, off with the switch in Settings; where the phone offers neither, nothing buzzes and the
// switch is not shown.

let host = null;
let can = false;
let on = true;
let last = -Infinity;

/** Finds out whether this phone can buzz for the app; call it after zapli.ready. */
export function detectVibration(zapli) {
  host = zapli || null;
  try {
    if (host) can = Boolean(host.haptics && typeof host.supports === "function" && host.supports("haptics.impact"));
    else can = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  } catch {
    can = false;
  }
  return can;
}

/** Whether this phone can buzz at all (the Settings switch shows only then). */
export function canVibrate() {
  return can;
}

/** Turns the buzz on or off (the Settings switch). */
export function setVibration(value) {
  on = Boolean(value);
}

/**
 * One short buzz: "light" for a key, "medium" for the tear. Buzzes closer than 40 ms together are one, so fast
 * typing never blurs into a hum. True when one was asked of the phone.
 */
export function buzz(kind = "light", now = Date.now()) {
  if (!on || !can || now - last < 40) return false;
  last = now;
  try {
    if (host && host.haptics) {
      const done = host.haptics.impact(kind);
      if (done && done.catch) done.catch(() => {});
    } else navigator.vibrate(kind === "light" ? 8 : 18);
    return true;
  } catch {
    return false;
  }
}
