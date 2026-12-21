// How the button that leads on from a finished wheel (Next wheel) asks to be tapped. Once the wheel's finish has
// played and settled, it pulses: a soft ring of light grows from it and fades, about one beat every 1.8 seconds
// (css/app.css, .next-btn.pulse). The beats are counted, so the page goes quiet when nobody touches it; a touch after
// they ended starts them again (js/main.mjs). With reduced motion it does not move but keeps a steady ring.

/** The beat's length and how many beats one run has, as css/app.css draws them; the run starts after PULSE_DELAY. */
export const PULSE_MS = 1800;
export const PULSE_BEATS = 8;
export const PULSE_DELAY = 600;

/**
 * `show` is what the word line shows ("next" once the wheel is solved), `settled` whether the finish has played,
 * `still` whether the phone asks for reduced motion. Returns "pulse", "steady" or "" (no cue).
 */
export function nextCue({ show, settled, still }) {
  if (show !== "next") return "";
  if (still) return "steady";
  return settled ? "pulse" : "";
}
