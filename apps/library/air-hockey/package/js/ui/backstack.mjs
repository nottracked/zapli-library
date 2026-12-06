// The page's history, kept so that Back does what people expect, and only that:
//  - the start screen is always the first entry, so Back there leaves the app, however the player got there;
//  - a game is the one entry after it, added by the tap that starts the game;
//  - Back in a game steps back to the start screen's entry while the game stays on screen with its menu open (the page
//    is "parked" there). Closing the menu, by "Play on" or by Back, steps forward to the game's entry again, so the next
//    Back opens the menu again; the menu's "Home" ends the game where the page already stands.
// No entry is ever added without a tap: a browser marks an entry that a page added on its own as one its Back button
// skips, and Back would then leave in the middle of a game or stop on the start screen.
//
// `win` is the window (its history, location and their events). `on` holds the page's parts:
//   show(hash)  shows the screen of a route ("#/" or anything unknown is the start screen);
//   inGame()    true while a game is on screen and not over, so Back opens its menu instead of leaving it;
//   park()      opens the game's menu after Back;
//   unpark()    closes the game's menu once the page stands on the game's entry again.

export const HOME = "#/";

const isHome = (hash) => !String(hash || "").replace(/^#\/?/, "");

export function createBackstack(win, on) {
  const { history, location } = win;
  let shown = ""; // the hash whose screen is on show (while parked, the start screen's, with the game still drawn)
  let parked = ""; // the game's hash while the page stands on the start screen's entry with the game on screen
  let leaving = false; // the page itself steps back to the start screen, so Back's menu does not step in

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
    if (!leaving && !isHome(shown) && isHome(hash) && on.inGame()) {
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
    /** Shows the route the page opened at; a page opened at a game keeps it as its only entry. */
    start() {
      if (!history.state) history.replaceState({ d: 0 }, "", location.hash || HOME);
      shown = location.hash;
      on.show(shown);
    },
    /** Opens a game from the start screen. Call it only from a tap there: it adds the one entry after the start. */
    open(hash) {
      history.pushState({ d: depth() + 1 }, "", hash);
      shown = location.hash;
      on.show(shown);
    },
    /** Leaves the game for the start screen, whose entry is then the first again. */
    leave() {
      if (parked) {
        parked = "";
        shown = location.hash;
        on.show(shown);
      } else if (depth() > 0) {
        leaving = true;
        history.back();
      } else {
        history.replaceState({ d: 0 }, "", HOME);
        shown = location.hash;
        on.show(shown);
      }
    },
    /** The game's menu closed and the game goes on: steps forward to the game's entry if Back parked the page. */
    resume() {
      if (parked) history.forward();
    },
  };
}
