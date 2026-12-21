// The game's two screens and the phone's Back. The game opens on the start screen. Entering the play screen adds one
// entry to the page's history, in the tap that enters it (Chromium lets Back skip entries added without a tap), so
// Back and the play screen's back arrow both return to the start screen. The start screen keeps no entry: Back there
// leaves to Zapli, which asks first. The play screen's address ends in "#play", so a page that Zapli loads again
// (the phone turned, the theme changed) opens on the play screen; such a page has no entry behind it, and the next
// tap on it puts the start screen's entry back underneath.

export const PLAY_HASH = "#play";

/**
 * `history` and `location` are the page's own (or stand-ins in the checks); `onShow(name)` draws "start" or "play".
 */
export function createScreens({ history, location, onShow }) {
  let screen = "start";
  let owned = false; // this page added the play screen's entry: the back arrow goes back in history
  let rearm = false; // a play screen opened by a reload waits for a tap to put the start screen's entry back

  const base = () => `${location.pathname}${location.search}`;

  function show(next) {
    if (screen === next) return;
    screen = next;
    onShow(next);
  }

  function pushPlay() {
    try {
      history.pushState({ screen: "play" }, "", PLAY_HASH);
      owned = true;
    } catch (e) {
      owned = false; // a page without history still has the back arrow
    }
  }

  return {
    get screen() {
      return screen;
    },
    /** The screen to open with: the play screen only when the page was loaded again on it. */
    initial() {
      rearm = location.hash === PLAY_HASH;
      return rearm ? "play" : "start";
    },
    /** Shows the play screen; called in a tap, except when a reloaded page opens on it. */
    enter() {
      if (screen === "play") return;
      if (!rearm) pushPlay();
      show("play");
    },
    /** The back arrow: to the start screen, through history where this page added the entry. */
    leave() {
      if (screen !== "play") return;
      if (owned) {
        owned = false;
        try {
          history.back(); // popstate shows the start screen
          return;
        } catch (e) {
          // fall through
        }
      }
      rearm = false;
      try {
        history.replaceState(null, "", base());
      } catch (e) {
        // the address keeps its fragment; the start screen shows all the same
      }
      show("start");
    },
    /** The page's history moved (Back, or forward in a browser). */
    popped() {
      rearm = false;
      if (location.hash === PLAY_HASH) {
        owned = true;
        show("play");
      } else {
        owned = false;
        show("start");
      }
    },
    /** Any tap or key: a play screen opened by a reload gets the start screen's entry under it. */
    tapped() {
      if (!rearm || screen !== "play") return;
      rearm = false;
      try {
        history.replaceState(null, "", base());
      } catch (e) {
        return;
      }
      pushPlay();
    },
  };
}
