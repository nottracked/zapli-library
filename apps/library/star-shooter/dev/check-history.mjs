// Checks the page's history without a browser (Node 22), with js/ui/nav.mjs on a stand-in window that keeps history
// as Chromium's WebView does: an entry a page adds without a tap marks the entry before it as one the Back button
// skips; history.back() and forward() step later, firing popstate and then hashchange; the phone's Back first closes
// an open dialog, then steps back to the nearest entry not marked, else leaves the app. A stand-in page plays the
// parts of js/main.mjs (the start screen, the sectors, a run, its pause card). The rules:
//  - on the start screen the page stands on the first entry, so one Back leaves the app: right after it opens, after
//    the sectors, the hangar or the almanac and their Back, after a run left by "Save and leave" (opened by Back or
//    by the pause button), after a run that ended, and after a page that opened in a run;
//  - in a run, Back opens the pause card, Back again closes it, and the next Back opens it again, as often as the
//    player likes; Resume keeps the run on its own entry;
//  - a run started from the sectors' screen returns there when left, and Back there goes home;
//  - the result card's Hangar takes the run's place: Back from the hangar goes where the run was opened from;
//  - no entry is ever added without a tap;
//  - js/main.mjs touches history only through nav.mjs, and opens screens only from taps;
//  - the real page script (js/main.mjs on the stand-in page of dev/standin.mjs, whose dialogs fire `close` as a task
//    of their own, as Chromium does), with the phone's Back as Zapli's: the top open dialog gets a `cancel` it may
//    refuse, then close(); else a step back in history; else the app is left. A run ends by itself (Endless on Hard
//    with no finger on the screen; campaign runs saved a moment before the first sector is cleared and before the
//    campaign's end), its result card shows by itself or at once after a Back in the gap before it, and every way
//    of leaving the card (Back and each of its buttons) ends on a working screen: the start screen on the first
//    entry (one Back leaves), the hangar one entry after it, or a run that plays on its own entry (Back pauses it).
// Run: node dev/check-history.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createNav } from "../package/js/ui/nav.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};

function makeWindow(openHash) {
  const listeners = {};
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
      (listeners[type] ||= []).push(f);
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
  const fire = (type) => (listeners[type] || []).forEach((f) => f({ type }));
  function traverse(to) {
    const from = entries[index].hash;
    index = to;
    fire("popstate");
    if (entries[index].hash !== from) tasks.push(() => fire("hashchange"));
  }
  w.back = (page) => {
    if (page.card) {
      page.closeCard();
      w.settle();
      return "dialog";
    }
    return w.historyBack();
  };
  w.historyBack = () => {
    const to = w.backTarget();
    if (to < 0) return "left";
    tasks.push(() => traverse(to));
    w.settle();
    return "page";
  };
  return w;
}

function makePage(w) {
  const page = { screen: "", run: null, card: false };
  page.closeCard = () => {
    if (!page.card) return;
    page.card = false;
    w.task(() => nav.resume()); // the dialog's close event comes as a task of its own
  };
  const nav = createNav(w, {
    show(hash) {
      page.closeCard();
      const m = /^#\/(play|sectors|hangar|almanac)/.exec(hash);
      page.screen = m ? m[1] : "home";
      page.run = page.screen === "play" ? { hash, over: false } : null;
    },
    inRun: () => page.screen === "play" && Boolean(page.run) && !page.run.over,
    park: () => {
      page.card = true;
    },
    unpark: () => page.closeCard(),
  });
  page.nav = nav;
  page.open = (hash) => w.tap(() => nav.open(hash));
  page.screenBack = () => w.tap(() => nav.back());
  page.pauseButton = () => w.tap(() => (page.card = true));
  page.leave = () =>
    w.tap(() => {
      page.run.over = true;
      nav.leave();
      page.closeCard();
    });
  page.resume = () => w.tap(() => page.closeCard());
  page.over = () => (page.run.over = true);
  page.toHangar = () => w.tap(() => nav.leave("#/hangar"));
  nav.start();
  w.settle();
  return page;
}

function open(hash = "") {
  const w = makeWindow(hash);
  return { w, page: makePage(w) };
}

function atHome(w, page, what) {
  check(page.screen === "home" && !page.card && !page.run, `${what}: the start screen shows (${page.screen})`);
  check(w.index === 0, `${what}: the start screen is entry ${w.index}, not the first`);
  check(w.back(page) === "left", `${what}: one Back leaves the app`);
  check(w.untapped === 0, `${what}: ${w.untapped} entries added without a tap`);
}

const RUN = "#/play/campaign/1";
{
  const { w, page } = open("");
  atHome(w, page, "right after a fresh open");
}
for (const s of ["#/sectors", "#/hangar", "#/almanac"]) {
  const { w, page } = open("#/");
  page.open(s);
  check(page.screen === s.slice(2), `${s} opens`);
  check(w.back(page) === "page", `Back on ${s} is the page's`);
  atHome(w, page, `${s}, then the phone's Back`);
  const b = open("#/");
  b.page.open(s);
  b.page.screenBack();
  atHome(b.w, b.page, `${s}, then its own Back button`);
}
{
  const { w, page } = open("");
  page.open(RUN);
  for (let i = 1; i <= 4; i++) {
    check(w.back(page) === "page", `Back ${i} in a run is the page's`);
    check(page.screen === "play" && page.card, `Back ${i} in a run opens the pause card`);
    check(w.back(page) === "dialog", `Back ${i} on the pause card closes it`);
    check(
      page.screen === "play" && !page.card && w.index === 1,
      `after Back ${i} on the card the run stands on its own entry (${w.index})`,
    );
  }
  page.pauseButton();
  page.leave();
  atHome(w, page, "Back and Back four times, then the pause button's Save and leave");
}
{
  const { w, page } = open("");
  page.open(RUN);
  w.back(page);
  page.resume();
  check(page.screen === "play" && !page.card && w.index === 1, "Resume: the run stands on its own entry");
  w.back(page);
  page.leave();
  atHome(w, page, "Back, Resume, Back, Save and leave");
}
{
  const { w, page } = open("");
  page.open("#/sectors");
  page.open(RUN);
  check(w.index === 2, "a run from the sectors is one entry after them");
  w.back(page);
  check(page.card, "Back in a run from the sectors pauses it");
  page.leave();
  check(page.screen === "sectors" && w.index === 1, `Save and leave returns to the sectors (${page.screen})`);
  check(w.back(page) === "page", "Back on the sectors is the page's");
  atHome(w, page, "sectors, a run, Back, Save and leave, Back");
}
{
  const { w, page } = open("");
  page.open(RUN);
  page.over();
  check(w.back(page) === "page", "Back after a run ended is the page's");
  atHome(w, page, "a run that ended, then Back");
}
{
  const { w, page } = open("");
  page.open("#/sectors");
  page.open(RUN);
  page.over();
  page.toHangar();
  check(page.screen === "hangar" && w.index === 2, "the result card's Hangar takes the run's place");
  w.back(page);
  check(page.screen === "sectors", `Back from that hangar returns to the sectors (${page.screen})`);
  w.back(page);
  atHome(w, page, "sectors, a run, the hangar, Back, Back");
}
{
  const { w, page } = open(RUN);
  check(page.screen === "play", "a page that opened in a run shows it");
  check(w.back(page) === "left", "a page that opened in a run has nothing behind it");
  page.pauseButton();
  page.leave();
  atHome(w, page, "a page that opened in a run, then Save and leave");
  check(w.history.length === 1, `a page that opened in a run keeps one entry (${w.history.length})`);
}

{
  const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
  check(!/history\.(pushState|replaceState|back|forward|go)\b/.test(main), "js/main.mjs changes history itself");
  check(!/location\.(hash|href)\s*=|location\.(assign|replace)\(/.test(main), "js/main.mjs navigates itself");
  const opens = [...main.matchAll(/nav\.open\(/g)];
  check(opens.length >= 6, `js/main.mjs opens screens in ${opens.length} places`);
  for (const m of opens) {
    const before = main.slice(Math.max(0, m.index - 400), m.index);
    check(/addEventListener\("click"|async function startAt/.test(before), "js/main.mjs opens a screen outside a tap");
  }
  check(/b\.addEventListener\("click", \(\) => startAt\(i\)\)/.test(main), "a sector starts only from its card's tap");
}

// ---- the real page script on a stand-in page with this history
{
  const { standInDocument } = await import("./standin.mjs");
  const { STRINGS } = await import("../package/js/ui/strings.mjs");
  const { createRun, snapshot } = await import("../package/js/game/sim.mjs");
  const { OUTRO_TIME, DT } = await import("../package/js/game/consts.mjs");
  const html = readFileSync(join(pkg, "index.html"), "utf8");
  const SCREENS = ["home", "sectors", "hangar", "almanac", "play"];
  let cur = null;
  Object.defineProperty(globalThis, "performance", { value: { now: () => cur.clock }, configurable: true });
  Object.assign(globalThis, {
    requestAnimationFrame: (fn) => cur.raf(fn),
    cancelAnimationFrame: (id) => cur.frames.delete(id),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
  });
  let pages = 0;

  /** A fresh page: the real script, loaded again for each case, with these settings and this saved run. */
  async function realPage(settings, saved) {
    const w = makeWindow("");
    const dom = standInDocument(html, { later: (fn) => w.task(fn) });
    const store = new Map([["star-shooter/settings", JSON.stringify({ ui: "en", at: 1, ...settings })]]);
    if (saved) store.set("star-shooter/saved", JSON.stringify({ ...saved, at: 2 }));
    const p = { w, store, clock: 1000, frames: new Map(), timers: new Map(), n: 0 };
    p.raf = (fn) => {
      p.frames.set(++p.n, fn);
      return p.n;
    };
    Object.assign(w, {
      devicePixelRatio: 2,
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      setTimeout: (fn, ms) => {
        p.timers.set(++p.n, { at: p.clock + (ms || 0), fn });
        return p.n;
      },
      clearTimeout: (id) => p.timers.delete(id),
      requestAnimationFrame: p.raf,
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
    });
    globalThis.document = dom.doc;
    globalThis.window = w;
    cur = p;
    await import(`../package/js/main.mjs?page=${++pages}`);
    await new Promise((r) => setImmediate(r));
    w.settle();
    p.el = (id) => dom.byId.get(id);
    const dialogs = [...dom.byId.values()].filter((e) => e.tagName === "DIALOG");
    p.open = () => dialogs.filter((d) => d.open).map((d) => d.id);
    p.screens = () => SCREENS.filter((s) => !p.el(`screen-${s}`).hidden);
    p.frame = (count = 1) => {
      for (let i = 0; i < count && p.frames.size; i++) {
        const [id, fn] = p.frames.entries().next().value;
        p.frames.delete(id);
        p.clock += 1000 / 60;
        fn(p.clock);
        for (const [tid, t] of [...p.timers]) {
          if (t.at > p.clock) continue;
          p.timers.delete(tid);
          t.fn();
        }
        w.settle();
      }
    };
    p.until = (test, limit) => {
      for (let i = 0; i < limit && !test() && p.frames.size; i++) p.frame();
      return test();
    };
    p.tap = (id) => w.tap(() => p.el(id).click());
    // The phone's Back as Zapli gives it: the top open dialog first (`cancel`, then close()), then history.
    p.back = () => {
      const top = dialogs.filter((d) => d.open).pop();
      if (top) {
        let refused = false;
        top.fire("cancel", { preventDefault: () => (refused = true) });
        if (!refused) top.close();
        const closed = !top.open;
        w.settle();
        if (closed) return "dialog";
      }
      return w.historyBack();
    };
    return p;
  }

  const state = (p) => `${p.screens().join("+")} at entry ${p.w.index}${p.open().length ? `, ${p.open()} open` : ""}`;
  const home = (p, what, resume) => {
    check(p.screens().join() === "home" && !p.open().length, `${what}: the start screen shows (${state(p)})`);
    check(p.w.index === 0, `${what}: the start screen is entry ${p.w.index}, not the first`);
    if (resume)
      check(p.el("play-title").textContent === STRINGS.en.resume, `${what}: the run is not offered to resume`);
    check(p.back() === "left", `${what}: one Back does not leave the app (${state(p)})`);
    check(p.w.untapped === 0, `${what}: ${p.w.untapped} entries added without a tap`);
  };
  const plays = (p, what) => {
    check(p.screens().join() === "play" && !p.open().length, `${what}: the run shows (${state(p)})`);
    check(p.w.index === 1, `${what}: the run stands on entry ${p.w.index}, not its own`);
    p.frame(30);
    check(p.frames.size === 1, `${what}: the run does not play`);
    check(p.back() === "page" && p.open().join() === "dlg-pause", `${what}: Back does not pause it (${state(p)})`);
    check(p.back() === "dialog" && !p.open().length && p.w.index === 1, `${what}: Back on its card (${state(p)})`);
    p.tap("btn-pause");
    check(p.open().join() === "dlg-pause", `${what}: the pause button does nothing (${state(p)})`);
    check(p.w.untapped === 0, `${what}: ${p.w.untapped} entries added without a tap`);
  };
  const hangar = (p, what) => {
    check(p.screens().join() === "hangar" && !p.open().length, `${what}: the hangar shows (${state(p)})`);
    check(p.w.index === 1, `${what}: the hangar is entry ${p.w.index}, not one after the start`);
    check(p.back() === "page", `${what}: Back on the hangar is not the page's`);
    home(p, `${what}, then Back`, false);
  };

  // A campaign run saved a moment before its sector ends: the first sector's (cleared) or the last one's (the end).
  const beforeEnd = (sector) => {
    const sim = createRun({ mode: "campaign", diff: "normal", seed: 7, sector });
    sim.phase = "outro";
    sim.pt = OUTRO_TIME - 2 * DT;
    return { campaign: { snap: snapshot(sim), day: null } };
  };
  const KINDS = [
    ["Endless run over", { diff: "hard" }, null, "btn-endless", ["back", "again", "hangar", "done"]],
    ["sector cleared", {}, beforeEnd(0), "btn-play", ["back", "nextSector", "saveLeave"]],
    ["campaign's end", {}, beforeEnd(4), "btn-play", ["back", "again", "hangar", "done"]],
  ];
  for (const [kind, settings, saved, start, exits] of KINDS) {
    for (const gap of [false, true]) {
      for (const exit of exits) {
        const what = `${kind}, the card ${gap ? "after a Back in the gap before it" : "by itself"}, then ${exit}`;
        const p = await realPage(settings, saved);
        p.tap(start);
        if (saved) {
          check(p.open().join() === "dlg-pause", `${what}: the saved run does not open paused (${state(p)})`);
          p.tap("pause-resume");
        }
        if (gap) {
          const ended = saved
            ? (p.frame(12), true)
            : p.until(() => {
                const hull = p.el("hud-hull").children;
                return hull.length > 0 && hull.every((c) => !c.classList.contains("on"));
              }, 60 * 120);
          check(ended && !p.open().length, `${what}: no gap before the card (${state(p)})`);
          check(p.back() === "page", `${what}: Back in the gap is not the page's`);
          check(p.open().join() === "dlg-result", `${what}: Back in the gap does not show the card (${state(p)})`);
        } else {
          check(
            p.until(() => p.open().length > 0, 60 * 120),
            `${what}: the card never shows`,
          );
          check(p.open().join() === "dlg-result" && p.w.index === 1, `${what}: the card (${state(p)})`);
        }
        const card = ["result-main", "result-second", "result-third"].map(p.el);
        check(
          card
            .filter((b) => !b.hidden)
            .map((b) => b.dataset.act)
            .join() === exits.slice(1).join(),
          `${what}: the card's buttons are ${card.map((b) => (b.hidden ? "-" : b.dataset.act))}`,
        );
        if (exit === "back") check(p.back() === "dialog", `${what}: Back does not close the card`);
        else p.tap(card.find((b) => b.dataset.act === exit && !b.hidden).id);
        if (exit === "again" || exit === "nextSector") plays(p, what);
        else if (exit === "hangar") hangar(p, what);
        else home(p, what, kind === "sector cleared");
      }
    }
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`history: ok (${checks} checks)`);
