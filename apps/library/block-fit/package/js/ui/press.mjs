// What a press on a piece in the tray means. No drawing and no page here, so the checks can run it.
//
// Without turning, a pressed piece leaves the tray at once and follows the finger. With turning, a short still press
// is a tap that turns the piece, so the piece waits in the tray: it leaves when the finger moves or has rested on it
// for HOLD_MS, and a tap turns it where it lies, without first showing it as picked up.

/** How long a still finger rests on a piece before the piece leaves the tray, in a game with turning (ms). */
export const HOLD_MS = 250;
/** A piece that left the tray and is let go sooner than this without having moved was tapped, not carried (ms). */
export const TAP_MS = 350;
/** How far the finger travels before a press counts as moved (CSS pixels). */
export const MOVE_PX = 8;

/** Whether a pressed piece leaves the tray at once (else it waits for a move or HOLD_MS). */
export function liftsAtOnce(turning) {
  return !turning;
}

/**
 * What letting go of a piece does: "turn" (it never left the tray: a tap), "place", "back" (to its slot) or "none".
 * `up`: the piece has left the tray; `fits`: it hangs over a place where it fits; `commit`: the finger was lifted
 * (false when the phone cancelled the press).
 */
export function release({ up, moved, heldMs, fits, commit }) {
  if (!up) return commit ? "turn" : "none";
  if (!moved && heldMs < TAP_MS) return "back";
  return commit && fits ? "place" : "back";
}
