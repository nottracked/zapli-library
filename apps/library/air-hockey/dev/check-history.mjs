// Checks the page's history without a browser (Node 22), with js/ui/backstack.mjs on a stand-in window that keeps
// history as Chromium's WebView does: an entry a page adds without a tap marks the entry before it as one the Back
// button skips; history.back() and forward() step later, firing popstate and then hashchange; the phone's Back first
// closes an open dialog, then steps back to the nearest entry not marked, else leaves the app. A stand-in page plays
// the parts of js/main.mjs (the start screen, a match, its pause card). The rules:
//  - on the start screen the page stands on the first entry, so one Back leaves the app: right after it opens, after a
//    match left by the pause card's Leave (opened by Back or by the pause button), after a match that ended (its
//    result card closed by New match or by Back), and after a page that opened at a match;
//  - in a match, Back pauses it (the pause card opens), Back again closes the card and plays on, and the next Back
//    pauses again, as often as the players like; Resume and Restart keep the match on its own entry;
//  - no entry is ever added without a tap;
//  - js/main.mjs touches history only through the backstack, and opens a match only from taps (Play and Resume match).
// Run: node dev/check-history.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createBackstack } from "../package/js/ui/backstack.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

/** A window whose history behaves as the WebView's does, and the phone's Back as Zapli's. */
function makeWindow(openHash) {
  const listeners = { popstate: [], hashchange: [] };
  const entries = [{ hash: openHash, state: null, skip: false }];
  const tasks = [];
  let index = 0;
  let tap = false;
  const w = {
    untapped: 0,
    location: {
      get hash() {
        return entries[index].hash;
      },
    },
    addEventListener(type, f) {
      listeners[type].push(f);
    },
    history: {
      get state() {
        return entries[index].state;
      },
      get length() {
        return entries.length;
      },
      pushState(state, title, hash) {
        if (!tap) {
          entries[index].skip = true;
          w.untapped++;
        }
        tap = false; // a tap allows one new entry
        entries.splice(index + 1);
        entries.push({ hash, state: structuredClone(state), skip: false });
        index++;
      },
      replaceState(state, title, hash) {
        entries[index] = { hash, state: structuredClone(state), skip: entries[index].skip };
      },
      back() {
        tasks.push(() => index > 0 && traverse(index - 1));
      },
      forward() {
        tasks.push(() => index < entries.length - 1 && traverse(index + 1));
      },
    },
    get index() {
      return index;
    },
    task(f) {
      tasks.push(f);
    },
    settle() {
      for (let n = 0; tasks.length; n++) {
        if (n > 100) throw new Error("the page never settles");
        tasks.shift()();
      }
    },
    /** A tap: the handler runs with a user activation, then everything it started. */
    tap(f) {
      tap = true;
      f();
      tap = false;
      w.settle();
    },
    /** Where the phone's Back would go: an index, or -1 to leave the app. */
    backTarget() {
      for (let i = index - 1; i >= 0; i--) if (!entries[i].skip) return i;
      return -1;
    },
  };
  const fire = (type) => listeners[type].forEach((f) => f({ type }));
  function traverse(to) {
    const from = entries[index].hash;
    index = to;
    fire("popstate");
    if (entries[index].hash !== from) tasks.push(() => fire("hashchange"));
  }
  /** The phone's Back: an open dialog closes; else a step back; else the app is left ("left"). */
  w.back = (page) => {
    if (page.menu) {
      page.closeMenu();
      w.settle();
      return "dialog";
    }
    const to = w.backTarget();
    if (to < 0) return "left";
    tasks.push(() => traverse(to));
    w.settle();
    return "page";
  };
  return w;
}

/** The parts of js/main.mjs the history drives: the start screen, a game and its menu. */
function makePage(w) {
  const page = { screen: "", game: null, menu: false };
  page.closeMenu = () => {
    if (!page.menu) return;
    page.menu = false;
    w.task(() => nav.resume()); // the dialog's close event comes as a task of its own
  };
  const nav = createBackstack(w, {
    show(hash) {
      page.closeMenu();
      const play = /^#\/play/.test(hash);
      page.screen = play ? "play" : "home";
      page.game = play ? { hash, over: false } : null;
    },
    inGame: () => page.screen === "play" && Boolean(page.game) && !page.game.over,
    park: () => {
      page.menu = true;
    },
    unpark: () => page.closeMenu(),
  });
  page.nav = nav;
  page.play = (hash) => w.tap(() => nav.open(hash));
  page.menuButton = () => w.tap(() => (page.menu = true));
  page.home = () =>
    w.tap(() => {
      nav.leave();
      page.closeMenu();
    });
  page.playOn = () => w.tap(() => page.closeMenu());
  page.newGame = () => w.tap(() => page.closeMenu()); // the game starts over at the same hash
  page.over = () => (page.game.over = true);
  nav.start();
  w.settle();
  return page;
}

function open(hash = "") {
  const w = makeWindow(hash);
  return { w, page: makePage(w) };
}

/** The start screen on the first entry, so Back leaves the app. */
function atStart(w, page, what) {
  check(page.screen === "home" && !page.menu && !page.game, `${what}: the start screen shows (${page.screen})`);
  check(
    w.index === 0,
    `${what}: the start screen is entry ${w.index}, not the first (history.length ${w.history.length})`,
  );
  check(w.back(page) === "left", `${what}: one Back leaves the app`);
  check(w.untapped === 0, `${what}: ${w.untapped} entries added without a tap`);
}

/** A game on screen with its menu open, or not. */
function inGame(page, hash, menu, what) {
  check(page.screen === "play" && page.game && page.game.hash === hash, `${what}: the game ${hash} is on screen`);
  check(page.menu === menu, `${what}: the menu is ${page.menu ? "open" : "closed"}`);
}

const GAME = "#/play";
{
  const { w, page } = open("");
  atStart(w, page, "right after a fresh open");
}
{
  const { w, page } = open("#/");
  atStart(w, page, "right after opening at #/");
}
{
  const { w, page } = open("");
  page.play(GAME);
  inGame(page, GAME, false, "Play");
  check(w.back(page) === "page", "Back in a game is the page's");
  inGame(page, GAME, true, "Back in a game");
  page.home();
  atStart(w, page, "Play, Back, Home");
}
{
  const { w, page } = open("");
  page.play(GAME);
  for (let i = 1; i <= 4; i++) {
    check(w.back(page) === "page", `Back ${i} in a game is the page's`);
    inGame(page, GAME, true, `Back ${i} in a game opens the menu`);
    check(w.back(page) === "dialog", `Back ${i} on the menu closes it`);
    inGame(page, GAME, false, `Back ${i} on the menu`);
    check(w.index === 1, `after Back ${i} on the menu the game stands on its own entry (${w.index})`);
  }
  page.menuButton();
  page.home();
  atStart(w, page, "Back and Back four times, then the pause button's Leave");
}
{
  const { w, page } = open("");
  page.play(GAME);
  w.back(page);
  page.playOn();
  inGame(page, GAME, false, "Back, then Resume");
  check(w.index === 1, `Resume: the game stands on its own entry (${w.index})`);
  check(w.back(page) === "page", "after Resume, Back is the page's again");
  inGame(page, GAME, true, "after Resume, Back opens the menu again");
  page.newGame();
  inGame(page, GAME, false, "Back, then Restart");
  check(w.index === 1, `Restart: the game stands on its own entry (${w.index})`);
  page.menuButton();
  page.home();
  atStart(w, page, "Back, Resume, Back, Restart, then Home");
}
{
  const { w, page } = open("");
  page.play(GAME);
  page.over();
  check(w.back(page) === "page", "Back after a game ended is the page's");
  atStart(w, page, "a game that ended, then Back");
}
{
  const { w, page } = open("");
  page.play(GAME);
  page.over();
  page.home(); // the result card's New match leaves the same way
  atStart(w, page, "a game that ended, then the result card's Home");
}
{
  const { w, page } = open(GAME);
  inGame(page, GAME, false, "a page that opened at a game");
  check(w.back(page) === "left", "a page that opened at a game has nothing behind it");
  page.menuButton();
  page.home();
  atStart(w, page, "a page that opened at a game, then the pause card's Leave");
  check(w.history.length === 1, `a page that opened at a game keeps one entry (${w.history.length})`);
}
{
  const { w, page } = open("");
  page.play(GAME);
  page.menuButton();
  page.home();
  page.play(GAME);
  w.back(page);
  page.home();
  atStart(w, page, "two games one after the other");
  check(w.history.length === 2, `two games leave two entries at most (${w.history.length})`);
}

// js/main.mjs touches history only through the backstack, and opens games only from taps.
{
  const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
  check(!/history\.(pushState|replaceState|back|forward|go)\b/.test(main), "js/main.mjs changes history itself");
  check(!/location\.(hash|href)\s*=|location\.(assign|replace)\(/.test(main), "js/main.mjs navigates itself");
  const opens = [...main.matchAll(/nav\.open\(/g)];
  check(opens.length === 2, `js/main.mjs opens a match in ${opens.length} places, not the two taps`);
  for (const m of opens) {
    const before = main.slice(Math.max(0, m.index - 600), m.index);
    check(/addEventListener\("click"/.test(before), "js/main.mjs opens a game outside a tap");
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`history: ok (${checks} checks)`);
