// The page's history, kept so that Back does what people expect, and only that:
//  - the start screen is always the first entry, so Back there leaves the app;
//  - a mode's screen is the entry after it, and a game the entry after that (or after the start screen when it was
//    opened from there), each added by the tap that opens it;
//  - Back in a game steps back to the entry before it while the game stays on screen with its pause card open (the
//    page is "parked" there). Resuming steps forward to the game's entry again, so the next Back pauses again; the
//    pause card's "Save and leave" shows the screen the page already stands on.
// No entry is ever added without a tap: a browser marks an entry that a page added on its own as one its Back button
// skips, and Back would then leave in the middle of a game.
//
// `win` is the window (its history, location and their events). `on` holds the page's parts:
//   show(hash)  shows the screen of a route ("#/" or anything unknown is the start screen);
//   inGame()    true while a game is on screen and not over, so Back pauses it instead of leaving;
//   park()      opens the pause card after Back;
//   unpark()    closes the pause card once the page stands on the game's entry again.

export const HOME = "#/";
export const isPlay = (hash) => /^#\/play\//.test(String(hash || ""));

export function createBackstack(win, on) {
  const { history, location } = win;
  let shown = "";
  let parked = "";
  let leaving = false;
  const depth = () => (history.state && Number.isInteger(history.state.d) ? history.state.d : 0);

  // Stepping through history fires popstate and then hashchange; the screen changes once.
  function changed() {
    const hash = location.hash;
    if (hash === shown) return;
    if (parked) {
      const game = parked;
      parked = "";
      if (hash === game) {
        shown = hash;
        on.unpark();
        return;
      }
    }
    if (!leaving && isPlay(shown) && !isPlay(hash) && on.inGame()) {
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
    /** Shows the route the page opened at; a page opened deeper keeps that as its only entry. */
    start() {
      if (!history.state) history.replaceState({ d: 0 }, "", location.hash || HOME);
      shown = location.hash;
      on.show(shown);
    },
    /** Opens a screen or a game. Call it only from a tap: it adds one entry. */
    open(hash) {
      history.pushState({ d: depth() + 1 }, "", hash);
      shown = location.hash;
      on.show(shown);
    },
    /** Shows another route in place of the current entry (the next level, a new game): never a new entry. */
    replace(hash) {
      history.replaceState({ d: depth() }, "", hash);
      shown = location.hash;
      on.show(shown);
    },
    /** Leaves the screen on show for the one before it, or `fallback` when there is nothing of ours before it. */
    back(fallback = HOME) {
      if (parked) {
        parked = "";
        shown = location.hash;
        on.show(shown);
      } else if (depth() > 0) {
        leaving = true;
        history.back();
      } else {
        history.replaceState({ d: 0 }, "", fallback);
        shown = location.hash;
        on.show(shown);
      }
    },
    /** The pause card closed and the game goes on: steps forward to the game's entry if Back parked the page. */
    resume() {
      if (parked) history.forward();
    },
    get parked() {
      return Boolean(parked);
    },
  };
}
