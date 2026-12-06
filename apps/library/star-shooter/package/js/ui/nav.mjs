// The page's history, kept so that Back does what people expect, and only that:
//  - the start screen is always the first entry, so Back there leaves the app, however the player got there;
//  - a screen opened from it (sectors, hangar, almanac) or a run is one entry after it, added by the tap that opens
//    it; a run started from the sectors' screen is one entry after that;
//  - Back in a run steps back while the run stays on screen with its pause card open (the page is "parked" there).
//    Closing the card, by Resume or by Back, steps forward to the run's entry again, so the next Back pauses again;
//    "Save and leave" ends the run's screen where the page already stands. A run that has ended shows its result
//    card there instead; leaving it shows that entry's screen, or opens the one it names one entry after it.
// No entry is ever added without a tap: a browser marks an entry that a page added on its own as one its Back button
// skips, and Back would then leave in the middle of a run.
//
// `win` is the window (its history, location and their events). `on` holds the page's parts:
//   show(hash)  shows the screen of a route ("#/" or anything unknown is the start screen);
//   inRun()     true while a run is on screen and not over, so Back pauses it instead of leaving it;
//   park()      opens the pause card after Back;
//   unpark()    closes the pause card once the page stands on the run's entry again.

export const HOME = "#/";

const isPlay = (hash) => /^#\/play\//.test(String(hash || ""));

export function createNav(win, on) {
  const { history, location } = win;
  let shown = "";
  let parked = "";
  let leaving = false;

  const depth = () => (history.state && Number.isInteger(history.state.d) ? history.state.d : 0);

  function changed() {
    const hash = location.hash;
    if (hash === shown) return;
    if (parked) {
      const run = parked;
      parked = "";
      if (hash === run) {
        shown = hash;
        on.unpark();
        return;
      }
    }
    if (!leaving && isPlay(shown) && !isPlay(hash) && on.inRun()) {
      parked = shown;
      shown = hash;
      on.park();
      return;
    }
    leaving = false;
    shown = hash;
    on.show(hash);
  }
  win.addEventListener("popstate", changed);
  win.addEventListener("hashchange", changed);

  return {
    /** Shows the route the page opened at; a page opened elsewhere than the start keeps it as its only entry. */
    start() {
      if (!history.state) history.replaceState({ d: 0 }, "", location.hash || HOME);
      shown = location.hash;
      on.show(shown);
    },
    /** Opens a screen or a run one entry further. Call it only from a tap. */
    open(hash) {
      history.pushState({ d: depth() + 1 }, "", hash);
      shown = location.hash;
      on.show(shown);
    },
    /** Shows another screen in this entry's place (adds nothing). */
    replace(hash) {
      history.replaceState({ d: depth() }, "", hash);
      shown = location.hash;
      on.show(shown);
    },
    /** A screen's own Back button: one step back, or the start screen when nothing is behind. */
    back() {
      if (depth() > 0) {
        leaving = true;
        history.back();
      } else this.replace(HOME);
    },
    /** Leaves a run for the screen it was opened from, or for `to` in the run's place (`to` only from a tap). */
    leave(to) {
      if (parked) {
        parked = "";
        if (to) this.open(to);
        else {
          shown = location.hash;
          on.show(shown);
        }
      } else if (to) this.replace(to);
      else if (depth() > 0) {
        leaving = true;
        history.back();
      } else this.replace(HOME);
    },
    /** The pause card closed and the run goes on: steps forward to the run's entry if Back parked the page. */
    resume() {
      if (parked) history.forward();
    },
    get parked() {
      return Boolean(parked);
    },
  };
}
