// Checks the page's history without a browser (Node 22), with js/ui/backstack.mjs on a stand-in window that keeps
// history as Chromium's WebView does: an entry a page adds without a tap marks the entry before it as one the Back
// button skips; history.back() and forward() step later, firing popstate and then hashchange; the phone's Back first
// closes an open dialog, then steps back to the nearest entry not marked, else leaves the app. A stand-in page plays
// the parts of js/main.mjs (the start screen, a mode's screen, a game and its pause card). The rules:
//  - on the start screen the page stands on the first entry, so one Back leaves the app: right after it opens, after a
//    game left by Save and leave, after a game that ended, after a page that opened at a game;
//  - a mode's screen is one Back from the start screen; a game opened from it is one Back from it;
//  - in a game, Back opens the pause card, Back again closes it and the game goes on, as often as the player likes;
//  - the next level and a new game take the place of the game's entry, never a new one;
//  - no entry is ever added without a tap;
//  - js/main.mjs touches history only through the backstack, and opens screens only from taps.
// Run: node dev/check-history.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createBackstack, isPlay } from "../package/js/ui/backstack.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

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
        tap = false;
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
    tap(f) {
      tap = true;
      f();
      tap = false;
      w.settle();
    },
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
  w.back = (page) => {
    if (page.paused) {
      page.closePause();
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

/** The parts of js/main.mjs the history drives. */
function makePage(w) {
  const page = { screen: "", hash: "", game: null, paused: false };
  page.closePause = () => {
    if (!page.paused) return;
    page.paused = false;
    w.task(() => nav.resume()); // the dialog's close event comes as a task of its own
  };
  const nav = createBackstack(w, {
    show(hash) {
      page.paused = false;
      page.hash = hash;
      page.screen = isPlay(hash) ? "play" : /^#\/mode\//.test(hash) ? "mode" : "home";
      page.game = page.screen === "play" ? { hash, over: false } : null;
    },
    inGame: () => page.screen === "play" && Boolean(page.game) && !page.game.over,
    park: () => {
      page.paused = true;
    },
    unpark: () => page.closePause(),
  });
  page.go = (hash) => w.tap(() => nav.open(hash));
  page.pauseButton = () => w.tap(() => (page.paused = true));
  page.resumeButton = () => w.tap(() => page.closePause());
  page.saveLeave = () =>
    w.tap(() => {
      page.paused = false;
      nav.back("#/");
    });
  page.leaveTo = (target) =>
    w.tap(() => {
      const st = w.history.state;
      const from = st && st.d >= 2 ? target : "#/";
      if (target && from !== target) nav.replace(target);
      else nav.back("#/");
    });
  page.replace = (hash) => w.tap(() => nav.replace(hash));
  page.over = () => (page.game.over = true);
  nav.start();
  w.settle();
  return page;
}
const open = (hash = "") => {
  const w = makeWindow(hash);
  return { w, page: makePage(w) };
};

function atStart(w, page, what) {
  check(page.screen === "home" && !page.paused, `${what}: the start screen shows (${page.screen})`);
  check(w.index === 0, `${what}: the start screen is entry ${w.index}, not the first`);
  check(w.back(page) === "left", `${what}: one Back leaves the app`);
  check(w.untapped === 0, `${what}: ${w.untapped} entries added without a tap`);
}

const MODE = "#/mode/journey";
const GAME = "#/play/journey/1-1";
{
  const { w, page } = open("");
  atStart(w, page, "right after a fresh open");
}
{
  const { w, page } = open("");
  page.go(MODE);
  check(page.screen === "mode", "a mode's screen opens");
  check(w.back(page) === "page" && page.screen === "home", "Back from a mode's screen shows the start screen");
  atStart(w, page, "a mode's screen, then Back");
}
{
  const { w, page } = open("");
  page.go(MODE);
  page.go(GAME);
  for (let i = 1; i <= 4; i++) {
    check(w.back(page) === "page" && page.paused && page.screen === "play", `Back ${i} in a game opens the pause card`);
    check(w.back(page) === "dialog" && !page.paused, `Back ${i} on the pause card closes it`);
    check(w.index === 2 && page.hash === GAME, `after Back ${i} the game stands on its own entry (${w.index})`);
  }
  page.pauseButton();
  page.saveLeave();
  check(page.screen === "mode" && w.index === 1, "Save and leave from the pause button shows the mode's screen");
  w.back(page);
  atStart(w, page, "a game left from the pause button, then Back");
}
{
  const { w, page } = open("");
  page.go(MODE);
  page.go(GAME);
  w.back(page);
  page.saveLeave();
  check(page.screen === "mode" && w.index === 1, "Back, then Save and leave shows the mode's screen");
  w.back(page);
  atStart(w, page, "Back in a game, Save and leave, Back");
}
{
  const { w, page } = open("");
  page.go(MODE);
  page.go(GAME);
  page.over();
  page.replace("#/play/journey/1-2");
  check(page.screen === "play" && w.index === 2 && w.history.length === 3, "the next level takes the game's entry");
  page.over();
  page.leaveTo(MODE);
  check(page.screen === "mode" && w.index === 1, "a finished game's Levels shows the mode's screen");
  w.back(page);
  atStart(w, page, "two levels in a row, then Levels and Back");
}
{
  const { w, page } = open("");
  page.go("#/play/daily/2026-12-05");
  page.over();
  check(w.back(page) === "page", "Back after a game ended is the page's");
  atStart(w, page, "a daily challenge that ended, then Back");
}
{
  const { w, page } = open("");
  page.go(GAME); // Continue on the start screen
  page.over();
  page.leaveTo(MODE);
  check(page.screen === "mode" && w.index === 1 && w.history.length === 2, "Levels after a game opened from the start screen shows the mode's screen in its place");
  w.back(page);
  atStart(w, page, "Continue, Levels, Back");
}
{
  const { w, page } = open(GAME);
  check(page.screen === "play", "a page that opened at a game shows it");
  check(w.back(page) === "left", "a page that opened at a game has nothing behind it (its game is saved)");
  page.pauseButton();
  page.saveLeave();
  atStart(w, page, "a page that opened at a game, then Save and leave");
  check(w.history.length === 1, `a page that opened at a game keeps one entry (${w.history.length})`);
}

// js/main.mjs touches history only through the backstack, and opens screens only from taps.
{
  const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
  check(!/history\.(pushState|replaceState|back|forward|go)\b/.test(main), "js/main.mjs changes history itself");
  check(!/location\.(hash|href)\s*=|location\.(assign|replace)\(/.test(main), "js/main.mjs navigates itself");
  const opens = [...main.matchAll(/nav\.open\(/g)];
  check(opens.length === 1, `js/main.mjs opens screens in ${opens.length} places, not only in go()`);
  const gos = [...main.matchAll(/[^.\w]go\(/g)].filter((m) => !/function go\(/.test(main.slice(m.index - 9, m.index + 4)));
  check(gos.length >= 8, `only ${gos.length} taps open screens`);
  for (const m of gos) {
    const before = main.slice(Math.max(0, m.index - 260), m.index);
    check(/addEventListener\("click"/.test(before), `js/main.mjs opens a screen outside a tap: ${main.slice(m.index, m.index + 40)}`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`history: ok (${checks} checks)`);
