// Block Fit: the page. It shows the start screen and the play screen, turns touches into drags and drops, turns the
// game's events into pictures, sound and vibration, and keeps the player's games, scores and daily results.
//
// Screens are hash routes, so Back works as people expect:
//   #/                          the start screen
//   #/play/classic[/<size>]     a classic game on 10 × 10 or 8 × 8 (the size chosen on the start screen by default)
//   #/play/relaxed[/<size>]     a relaxed game, which never ends
//   #/play/daily[/<date>]       today's challenge, or an earlier day's from the calendar
// Back during play opens the game menu; Back again closes it. "Home" in the menu saves and leaves. The start screen is
// always the first entry of the page's history, so Back there leaves the app (js/ui/backstack.mjs).
//
// Dragging: a touch on a piece in the tray lifts it above the finger, so the thumb never covers it; its shadow on the
// board shows where it lands and which lines would clear, and a drop up to three quarters of a cell off still lands
// in the nearest place it fits. Let go where it does not fit and it flies back to the tray. When turning is on, a tap
// turns a piece where it lies: the piece leaves the tray only once the finger moves or rests on it (js/ui/press.mjs).
// With a keyboard: Tab to a piece, Enter picks it, the arrows move it, Enter drops it, R turns it, Escape puts it
// back, Ctrl+Z undoes.
//
// Saved values (Zapli's own store, with a copy in localStorage; js/core/store.mjs): settings, best (scores by size),
// stats, daily (results by date), saved (a game in progress for each mode and size, and the day's challenge).

import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { isoDay, isDay, weekday, addDays, daysBetween } from "./core/dates.mjs";
import { hashText } from "./core/rng.mjs";
import { STRINGS } from "./ui/strings.mjs";
import { createBackstack } from "./ui/backstack.mjs";
import * as P from "./ui/progress.mjs";
import { HOLD_MS, MOVE_PX, liftsAtOnce, release } from "./ui/press.mjs";
import * as G from "./game/game.mjs";
import { SIZES, CHAIN_WINDOW, MAX_CHAIN, CLEAN_BONUS, linePoints } from "./game/board.mjs";
import { pieceInfo } from "./game/pieces.mjs";
import { makeDaily, starsFor } from "./game/daily.mjs";
import { createRenderer } from "./render/renderer.mjs";
import { createHero, drawMini, createBurst } from "./render/hero.mjs";
import { paintBlock, paintPiece, PALETTE } from "./render/paint.mjs";
import { countUp, countTime } from "./render/motion.mjs";
import { createSound } from "./audio/sound.mjs";

/** The app's version, as in manifest.json (dev/check-page.mjs holds them together). */
export const VERSION = "1.2.0";

const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("block-fit", ["settings", "best", "stats", "daily", "saved"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const renderer = createRenderer($("field"));
const hero = createHero($("hero"));
const burst = createBurst($("result-fx"));
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
// A phone turned sideways: the tray goes beside the board (css/app.css uses the same query).
const sidewaysQuery = window.matchMedia ? window.matchMedia("(orientation: landscape) and (max-height: 560px)") : null;
const sideways = () => Boolean(sidewaysQuery && sidewaysQuery.matches);

/** How many days back the calendar lets the player go. */
const DAYS_BACK = 60;
/** How far off (in cells) a drop may be and still land in the nearest place the piece fits. */
const SNAP = 0.75;

let settings = P.normSettings(null);
let best = P.normBest(null);
let stats = P.normStats(null);
let daily = P.normDaily(null);
let saved = {};
let canBuzz = false;
let textScale = 1;
let calm = false;
let dark = false;
let route = { name: "home" };
let session = null;
let statsDirty = false;

let uiFont = "system-ui, sans-serif";
let calMonth = null;
let needsDraw = true;
let frameAsked = false;
let lastInput = 0;
let calendarOnHome = false; // the result card's "Calendar": open it once the start screen is back
let resultTimer = 0; // the wait between a game's end and its result card; a tap ends it
// The score in the top bar counts up to the game's score: shown is what it says now.
let score = { shown: 0, from: 0, to: 0, t0: 0, dur: 0 };

// ---- saving

function saveSaved(now) {
  store.set("saved", saved, now);
}

function saveAll() {
  store.set("best", best, true);
  store.set("stats", stats, true);
  store.set("daily", daily, true);
  statsDirty = false;
}

function today() {
  return isoDay(new Date());
}

// ---- language and look

function uiLang() {
  let phone = "";
  try {
    if (host && host.app && typeof host.app.locale === "function") phone = String(host.app.locale() || "");
  } catch (e) {
    phone = "";
  }
  return pickLang(settings.ui === "auto" ? null : settings.ui, phone);
}

const locale = () => (i18n.lang === "en" ? "en-GB" : i18n.lang);
const num = (n) => new Intl.NumberFormat(locale()).format(n);
const sizeText = (n) => t("sizeLabel", { n });

function dateText(day, opts) {
  const [y, m, d] = day.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(locale(), opts).format(new Date(y, m - 1, d));
  } catch (e) {
    return day;
  }
}
const longDate = (day) => dateText(day, { weekday: "long", day: "numeric", month: "long" });
const shortDate = (day) => dateText(day, { weekday: "short", day: "numeric", month: "short" });

function translatePage() {
  root.lang = i18n.lang;
  document.title = t("appName");
  document.querySelectorAll("[data-t]").forEach((el) => {
    el.textContent = t(el.dataset.t);
  });
  document.querySelectorAll("[data-t-label]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.tLabel));
    el.title = t(el.dataset.tLabel);
  });
  // A switch or a choice inside a label carries the label's words itself too, so every screen reader names it.
  document.querySelectorAll("[data-t-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.tAria));
  });
  for (const n of SIZES) {
    $(`size-${n}`).textContent = sizeText(n);
  }
  $("version-line").textContent = t("version", { version: VERSION });
  $("help-points").textContent = t("helpPoints1", {
    one: linePoints(1),
    two: linePoints(2),
    three: linePoints(3),
    four: linePoints(4),
    window: CHAIN_WINDOW,
    max: MAX_CHAIN,
    clean: CLEAN_BONUS,
  });
  buildLegend();
}

function measureTextScale() {
  const probe = $("tz-probe");
  const h = probe ? probe.getBoundingClientRect().height : 0;
  textScale = h > 0 ? Math.min(3, Math.max(1, h / 100)) : 1;
  root.style.setProperty("--tz", textScale.toFixed(3));
  root.classList.toggle("big-text", textScale >= 1.3);
  root.classList.toggle("huge-text", textScale >= 2.4);
  root.classList.toggle("landscape", sideways());
}

function applyLook() {
  uiFont = (getComputedStyle(root).getPropertyValue("--font") || "").trim() || "system-ui, sans-serif";
  if (settings.theme === "device") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  dark = settings.theme === "dark" || (settings.theme === "device" && Boolean(darkQuery && darkQuery.matches));
  calm = settings.effects === "calm" || (settings.effects === "auto" && Boolean(motionQuery && motionQuery.matches));
  root.classList.toggle("calm", calm);
  renderer.setLook({ dark, calm, patterns: settings.patterns, font: uiFont });
  if (calm) {
    hero.stop();
    burst.stop();
  }
  sound.setEnabled(settings.sound);
  requestDraw();
  if (route.name === "home") renderHome();
}

// ---- vibration (Zapli's haptics; a plain browser vibrates where it can)

let lastBuzz = 0;
function buzz(kind, force) {
  if (!canBuzz || !settings.vibration) return;
  const now = performance.now();
  if (!force && now - lastBuzz < 60) return;
  lastBuzz = now;
  try {
    if (host && host.haptics) host.haptics.impact(kind).catch(() => {});
    else if (navigator.vibrate)
      navigator.vibrate(kind === "heavy" || kind === "error" ? 40 : kind === "medium" ? 20 : 10);
  } catch (e) {
    // no vibration after all
  }
}

// ---- dialogs

const returnFocus = new WeakMap();

function openDialog(dlg) {
  if (dlg.open) return;
  returnFocus.set(dlg, document.activeElement);
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
}

function closeDialog(dlg) {
  if (!dlg.open) return;
  if (typeof dlg.close === "function") dlg.close();
  else {
    dlg.removeAttribute("open");
    dlg.dispatchEvent(new Event("close"));
  }
}

function anyDialogOpen() {
  return Boolean(document.querySelector("dialog[open]"));
}

document.querySelectorAll("dialog").forEach((dlg) => {
  dlg.addEventListener("close", () => {
    const el = returnFocus.get(dlg);
    returnFocus.delete(dlg);
    if (el && el.isConnected && typeof el.focus === "function" && !anyDialogOpen()) el.focus({ preventScroll: true });
  });
  // A tap on the dimmed backdrop closes sheets (not the menu or a result, which need a choice).
  if (dlg.classList.contains("sheet")) {
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) closeDialog(dlg);
    });
  }
});

let confirmResolve = null;
function confirmBox(title, body, yes) {
  $("confirm-title").textContent = title;
  $("confirm-body").textContent = body;
  $("confirm-yes").textContent = yes;
  openDialog($("dlg-confirm"));
  $("confirm-no").focus();
  return new Promise((resolve) => {
    confirmResolve = resolve;
  });
}
$("confirm-yes").addEventListener("click", () => {
  const r = confirmResolve;
  confirmResolve = null;
  closeDialog($("dlg-confirm"));
  if (r) r(true);
});
$("confirm-no").addEventListener("click", () => closeDialog($("dlg-confirm")));
$("dlg-confirm").addEventListener("close", () => {
  const r = confirmResolve;
  confirmResolve = null;
  if (r) r(false);
});

// ---- notices: they stay until the player's next action

function notice(id, text) {
  $(id).textContent = text;
}
window.addEventListener(
  "pointerdown",
  () => {
    $("home-notice").textContent = "";
    $("cal-notice").textContent = "";
  },
  true,
);

/**
 * A line over the board: it stays until the next placement. Once shown it keeps its room until the game is left, so
 * the board never jumps under the player's finger.
 */
function hint(text) {
  const el = $("play-hint");
  if (text) {
    el.textContent = text;
    el.hidden = false;
  }
  el.classList.toggle("gone", !text);
}

function say(text) {
  const el = $("play-sr");
  el.textContent = "";
  window.setTimeout(() => {
    el.textContent = text;
  }, 30);
}

// ---- navigation

function playableDay(day) {
  const now = today();
  if (!isDay(day)) return null;
  const back = daysBetween(day, now);
  return back >= 0 && back <= DAYS_BACK ? day : null;
}

function parseRoute(hash) {
  const parts = String(hash || "")
    .replace(/^#\/?/, "")
    .split("/")
    .filter(Boolean);
  if (parts[0] === "play") {
    if (parts[1] === "classic" || parts[1] === "relaxed") {
      const n = Number(parts[2]);
      return { name: "play", mode: parts[1], n: SIZES.includes(n) ? n : settings.size };
    }
    if (parts[1] === "daily") return { name: "play", mode: "daily", day: playableDay(parts[2]) || today() };
  }
  return { name: "home" };
}

const nav = createBackstack(window, {
  show: (hash) => onRoute(hash),
  inGame: () => Boolean(route.name === "play" && session && !session.g.over),
  park: () => openMenu(),
  unpark: () => closeDialog($("dlg-menu")),
});

/** Shows one screen; the one that appears moves in (its parts in turn), and the start picture plays its scene. */
function showScreen(name) {
  for (const s of ["home", "play"]) {
    const el = $(`screen-${s}`);
    const appears = el.hidden && s === name;
    el.hidden = s !== name;
    if (appears && !calm) {
      el.classList.remove("enter");
      void el.offsetWidth;
      el.classList.add("enter");
    }
  }
  if (name === "home") {
    window.setTimeout(() => {
      if (route.name === "home" && !document.hidden) hero.play();
    }, 420);
  } else hero.stop();
}

/** Shows the screen of a route; js/ui/backstack.mjs decides when (Back during a game opens its menu instead). */
function onRoute(hash) {
  const next = parseRoute(hash);
  if (route.name === "play" && session && next.name !== "play") endSession();
  for (const dlg of document.querySelectorAll("dialog[open]")) closeDialog(dlg);
  route = next;
  if (next.name === "home") {
    showScreen("home");
    renderHome();
    if (calendarOnHome) {
      calendarOnHome = false;
      openCalendar();
    }
  } else {
    showScreen("play");
    openPlay(next, hash);
  }
}

// ---- start screen

function savedEntry(mode, n) {
  const e = saved[`${mode}${n}`];
  const g = e && G.restoreGame(e.game, settings.turning);
  return g && !g.over && g.placed > 0 ? g : null;
}

function drawHomeHero() {
  try {
    hero.draw({ dark, patterns: settings.patterns, calm });
  } catch (e) {
    // a picture that cannot be drawn is left out
  }
}
$("hero").addEventListener("click", () => hero.play());

function renderHome() {
  const n = settings.size;
  for (const el of document.querySelectorAll('input[name="size"]')) el.checked = Number(el.value) === n;
  const going = savedEntry("classic", n);
  // Reveal the other board's save without making the player switch sizes to find it.
  for (const size of SIZES) {
    const hasSave = size === n ? going : savedEntry("classic", size);
    const note = t(hasSave ? "savedBoard" : size === 10 ? "size10Note" : "size8Note");
    $(`note-${size}`).textContent = note;
    $(`size-radio-${size}`).setAttribute("aria-label", `${sizeText(size)}, ${note}`);
  }
  const b = best[P.bestKey(n, settings.turning)];
  $("play-title").textContent = going ? t("continue") : t("play");
  $("play-sub").textContent = going
    ? t("playSubGoing", { size: sizeText(n), score: num(going.score) })
    : b
      ? t("playSubBest", { size: sizeText(n), score: num(b) })
      : t("playSubNew", { size: sizeText(n) });

  // Daily challenge: today's state, the week's dots and the streak.
  const now = today();
  const e = daily.days[now];
  const d = makeDaily(now);
  $("daily-date").textContent = longDate(now);
  $("daily-target").textContent = targetText(d.target, d.n);
  try {
    drawMini($("daily-mini"), d.n, d.cells, d.marks, dark, settings.patterns);
  } catch (e) {
    // a picture that cannot be drawn is left out
  }
  $("daily-state").textContent =
    e && e.cleared ? t("dailyMet", { stars: "★".repeat(e.stars) }) : e ? t("dailyTried") : t("dailyNew");
  const week = $("daily-week");
  week.textContent = "";
  const start = addDays(now, -weekday(now));
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const dot = document.createElement("i");
    const de = daily.days[day];
    if (de && de.cleared) dot.className = "cleared";
    else if (de) dot.className = "played";
    if (day === now) dot.classList.add("today");
    week.appendChild(dot);
  }
  const st = P.dailyStreaks(daily, now);
  $("daily-streak").hidden = st.current < 2;
  $("daily-streak").textContent = tn("streak", st.current);

  const relaxed = savedEntry("relaxed", n);
  $("relaxed-sub").textContent = relaxed
    ? t("relaxedGoing", { size: sizeText(n), score: num(relaxed.score) })
    : t("relaxedSub");
  const month = Object.keys(daily.days).filter((day) => day.slice(0, 7) === now.slice(0, 7) && daily.days[day].cleared);
  $("calendar-sub").textContent = tn("calendarSub", month.length);
  drawHomeHero();
}

function targetText(target, n) {
  return target.kind === "stars"
    ? t("targetStars", { n: target.n, size: sizeText(n) })
    : t("targetLines", { n: target.n, size: sizeText(n) });
}

$("btn-play").addEventListener("click", () => {
  sound.unlock();
  nav.open(`#/play/classic/${settings.size}`);
});
$("btn-daily").addEventListener("click", () => {
  sound.unlock();
  nav.open("#/play/daily");
});
$("btn-relaxed").addEventListener("click", () => {
  sound.unlock();
  nav.open(`#/play/relaxed/${settings.size}`);
});
$("btn-calendar").addEventListener("click", openCalendar);
$("btn-stats").addEventListener("click", openStats);
$("btn-settings").addEventListener("click", openSettings);
$("btn-help").addEventListener("click", openHelp);
for (const el of document.querySelectorAll('input[name="size"]')) {
  el.addEventListener("change", () => {
    if (!el.checked) return;
    settings.size = Number(el.value);
    store.set("settings", settings);
    renderHome();
  });
}

// ---- daily calendar

function monthOf(day) {
  return day.slice(0, 7);
}

function openCalendar() {
  calMonth = monthOf(today());
  renderCalendar();
  openDialog($("dlg-calendar"));
}

function shiftMonth(month, by) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function renderCalendar() {
  const now = today();
  const oldest = addDays(now, -DAYS_BACK);
  const first = `${calMonth}-01`;
  $("cal-month").textContent = dateText(first, { month: "long", year: "numeric" });
  $("cal-prev").disabled = monthOf(oldest) >= calMonth;
  $("cal-next").disabled = calMonth >= monthOf(now);
  const grid = $("cal-grid");
  grid.textContent = "";
  for (let i = 0; i < 7; i++) {
    const h = document.createElement("span");
    h.className = "cal-head";
    h.setAttribute("aria-hidden", "true");
    h.textContent = dateText(addDays("2026-11-30", i), { weekday: "narrow" });
    grid.appendChild(h);
  }
  for (let i = 0; i < weekday(first); i++) grid.appendChild(document.createElement("span"));
  for (let day = first; monthOf(day) === calMonth; day = addDays(day, 1)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cal-day";
    const e = daily.days[day];
    const future = day > now;
    const old = day < oldest;
    const label = document.createElement("span");
    label.textContent = String(Number(day.slice(8)));
    b.appendChild(label);
    if (e && e.cleared) {
      b.classList.add("cleared");
      const stars = document.createElement("span");
      stars.className = "cal-stars";
      stars.setAttribute("aria-hidden", "true");
      stars.textContent = "★".repeat(Math.max(1, e.stars));
      b.appendChild(stars);
    } else if (e) b.classList.add("played");
    if (day === now) b.classList.add("today");
    if (future || old) b.classList.add("off");
    const state = future
      ? t("calFuture")
      : e && e.cleared
        ? `${t("calCleared")}, ${tn("starsOf", e.stars)}`
        : e
          ? t("calPlayed")
          : t("dailyNew");
    b.setAttribute("aria-label", t("calDayAria", { date: longDate(day), state }));
    b.style.setProperty("--i", String(Number(day.slice(8))));
    b.addEventListener("click", () => {
      if (future) notice("cal-notice", t("calFuture"));
      else if (old) notice("cal-notice", t("calTooOld", { n: DAYS_BACK }));
      else {
        closeDialog($("dlg-calendar"));
        nav.open(day === now ? "#/play/daily" : `#/play/daily/${day}`);
      }
    });
    grid.appendChild(b);
  }
  const st = P.dailyStreaks(daily, now);
  $("cal-streak").textContent = st.current ? tn("streak", st.current) : "";
}

$("cal-prev").addEventListener("click", () => {
  calMonth = shiftMonth(calMonth, -1);
  renderCalendar();
});
$("cal-next").addEventListener("click", () => {
  calMonth = shiftMonth(calMonth, 1);
  renderCalendar();
});
$("cal-done").addEventListener("click", () => closeDialog($("dlg-calendar")));

// ---- play: sessions

function newSeed() {
  return hashText(`${Date.now()}/${Math.random()}/${performance.now()}`);
}

function savedKey(mode, n) {
  return mode === "daily" ? "daily" : `${mode}${n}`;
}

function openPlay(r, hash) {
  sound.unlock();
  let g = null;
  let counted = false;
  let info = null;
  const key = savedKey(r.mode, r.n);
  const entry = saved[key];
  if (r.mode === "daily") {
    info = makeDaily(r.day);
    const old = entry && G.restoreGame(entry.game, settings.turning);
    if (old && old.day === r.day) {
      g = old;
      counted = Boolean(entry.counted);
    } else g = G.newGame({ mode: "daily", daily: info, seed: hashText(r.day) });
  } else {
    const old = entry && G.restoreGame(entry.game, settings.turning);
    // A finished game is not resumed: Play starts the next one.
    if (old && old.mode === r.mode && old.n === r.n && !old.over) {
      g = old;
      counted = Boolean(entry.counted);
    } else g = G.newGame({ mode: r.mode, n: r.n, turning: settings.turning, seed: newSeed() });
  }
  session = {
    mode: r.mode,
    key,
    g,
    info,
    counted,
    hash,
    fits: G.slotFits(g),
    drag: null,
    kbd: null,
    preview: null,
    newBest: false,
  };
  renderer.clearFx();
  if (!g.over) renderer.intro(performance.now());
  $("play-hint").hidden = true;
  hint("");
  setScore(g.score, false);
  session.chainShown = g.chain;
  session.doneShown = g.mode === "daily" ? G.targetProgress(g).done : 0;
  fitStage();
  refreshFits();
  updateHud();
  saveSession();
  if (g.over) window.setTimeout(() => session && session.g === g && g.over && showResult(), calm ? 0 : 250);
  else if (g.placed === 0 && stats.blocks === 0) hint(t("firstHint"));
  else if (g.placed === 0 && r.mode === "daily") hint(targetText(g.target, g.n));
}

function saveSession() {
  if (!session) return;
  saved[session.key] = { game: G.snapshot(session.g), counted: session.counted };
  saveSaved();
}

function endSession() {
  if (!session) return;
  saveSession();
  flushStats();
  store.flush();
  session = null;
}

function playing() {
  return route.name === "play" && session && !session.g.over && !anyDialogOpen();
}

// ---- the stage: size, tray buttons and drawing

function fitStage() {
  const rect = $("stage").getBoundingClientRect();
  const was = { x: renderer.geo.x, y: renderer.geo.y, cell: renderer.geo.cell };
  renderer.resize(rect.width, rect.height);
  if (session) {
    renderer.layout(session.g.n, sideways());
    const geo = renderer.geo;
    // Effects in flight move with the board.
    if (Math.abs(was.cell - geo.cell) < 0.01) renderer.shift(geo.x - was.x, geo.y - was.y);
    // Where the board lies, for tools that drive the page (dev/shots.mjs): left, top and cell size.
    stage.dataset.board = `${geo.x.toFixed(1)},${geo.y.toFixed(1)},${geo.cell.toFixed(3)}`;
    geo.slots.forEach((s, i) => {
      const b = $(`tray-${i}`);
      b.style.left = `${s.x}px`;
      b.style.top = `${s.y}px`;
      b.style.width = `${s.w}px`;
      b.style.height = `${s.h}px`;
    });
    aimStars();
    // Resizing cleared the canvas: draw now, so not even one frame shows it empty.
    paint(performance.now());
  }
  requestDraw();
}

/** A daily star whose block clears flies to the target counter above the board. */
function aimStars() {
  if (!session || session.g.mode !== "daily" || session.g.target.kind !== "stars") {
    renderer.setStarGoal(null);
    return;
  }
  const c = $("chip-target").getBoundingClientRect();
  const s = stage.getBoundingClientRect();
  renderer.setStarGoal({ x: c.left + c.width / 2 - s.left, y: c.top + c.height / 2 - s.top });
}

/** Restarts a short CSS animation on an element (a bump of the score, a pop of a chip). */
function bump(el, extra) {
  if (calm || !el) return;
  el.classList.remove("bump", "big");
  void el.offsetWidth;
  el.classList.add("bump");
  if (extra) el.classList.add(extra);
}

/** Sets the score in the top bar: at once, or counting up from what it shows, starting `delay` ms from now. */
function setScore(value, animate, delay = 0) {
  if (!animate || calm || value <= score.shown) {
    score = { shown: value, from: value, to: value, t0: 0, dur: 0 };
    $("hud-score").textContent = num(value);
    return;
  }
  score = {
    shown: score.shown,
    from: score.shown,
    to: value,
    t0: performance.now() + delay,
    dur: countTime(value - score.shown),
  };
  window.setTimeout(() => bump($("hud-score"), value - score.from >= 100 ? "big" : ""), delay);
  askFrame();
}

/** Moves the counting score on to `now`; true while it still counts. */
function tickScore(now) {
  if (!score.dur) return false;
  const t = (now - score.t0) / score.dur;
  const v = countUp(score.from, score.to, t);
  if (v !== score.shown) {
    score.shown = v;
    $("hud-score").textContent = num(v);
  }
  if (t >= 1) score.dur = 0;
  return score.dur > 0;
}

function refreshFits() {
  if (!session) return;
  const g = session.g;
  session.fits = G.slotFits(g);
  g.hand.forEach((p, i) => {
    const b = $(`tray-${i}`);
    b.hidden = !p;
    if (!p) return;
    const info = pieceInfo(p);
    b.setAttribute(
      "aria-label",
      t("pieceAria", {
        n: i + 1,
        name: t(`piece_${p.s}`),
        blocks: tn("blocks", info.size),
        colour: t(`colour_${PALETTE[info.colour].name}`),
        state: session.fits[i] ? t("pieceFits") : t("pieceNoFit"),
      }),
    );
  });
  requestDraw();
}

function updateHud() {
  if (!session) return;
  const g = session.g;
  $("hud-title").textContent =
    g.mode === "daily" ? t("dailyTitle") : g.mode === "relaxed" ? t("relaxed") : t("classic");
  const turning = g.turning ? ` · ${t("turningShort")}` : "";
  if (g.mode === "daily") $("hud-sub").textContent = `${shortDate(g.day)} · ${sizeText(g.n)}`;
  else if (g.mode === "relaxed") $("hud-sub").textContent = `${sizeText(g.n)}${turning}`;
  else {
    const b = best[P.bestKey(g.n, g.usedTurning)];
    $("hud-sub").textContent = b
      ? `${sizeText(g.n)}${turning} · ${t("bestShort", { score: num(b) })}`
      : `${sizeText(g.n)}${turning}`;
  }
  if (score.to !== g.score) setScore(g.score, false);
  $("btn-undo").disabled = !g.undo || Boolean(held());
  // The strip: the daily target, the pieces left and the run of clears.
  const tgt = $("chip-target");
  const left = $("chip-left");
  if (g.mode === "daily") {
    const pr = G.targetProgress(g);
    tgt.hidden = false;
    tgt.textContent =
      g.target.kind === "stars"
        ? t("chipStars", { done: pr.done, of: pr.of })
        : t("chipLines", { done: pr.done, of: pr.of });
    left.hidden = false;
    left.textContent = tn("piecesLeft", G.piecesLeft(g));
    if (pr.done > session.doneShown) window.setTimeout(() => bump(tgt), calm ? 0 : 700);
    session.doneShown = pr.done;
  } else {
    tgt.hidden = true;
    left.hidden = true;
  }
  const chain = $("chip-chain");
  chain.hidden = g.chain < 2;
  if (g.chain >= 2) {
    chain.dataset.level = String(Math.min(5, g.chain));
    if (g.chain !== session.chainShown) bump(chain);
    chain.textContent = t("chipChain", { n: Math.min(g.chain, MAX_CHAIN) });
    chain.dataset.left = String(CHAIN_WINDOW - g.since);
    chain.setAttribute(
      "aria-label",
      t("chipChainAria", { n: Math.min(g.chain, MAX_CHAIN), left: CHAIN_WINDOW - g.since }),
    );
  }
  session.chainShown = g.chain;
  aimStars();
}

// ---- dragging and dropping

const stage = $("stage");

function toStage(e) {
  const r = stage.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function slotAt(p) {
  const geo = renderer.geo;
  for (let i = 0; i < 3; i++) {
    const s = geo.slots[i];
    if (p.x >= s.x && p.x < s.x + s.w && p.y >= s.y && p.y < s.y + s.h) return i;
  }
  return -1;
}

/** The nearest place within SNAP cells of the held piece's top-left where it fits, or null. */
function snapTarget(slot, px, py) {
  const { x, y, cell, n } = renderer.geo;
  const fr = (py - y) / cell;
  const fc = (px - x) / cell;
  if (fr < -1.5 || fc < -1.5 || fr > n + 0.5 || fc > n + 0.5) return null;
  let found = null;
  const r0 = Math.round(fr);
  const c0 = Math.round(fc);
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (!G.canDrop(session.g, slot, r, c)) continue;
      const d = Math.hypot(fr - r, fc - c);
      if (d <= SNAP && (!found || d < found.d)) found = { r, c, d };
    }
  }
  return found;
}

function previewFor(slot, r, c, ok) {
  const g = session.g;
  const info = pieceInfo(g.hand[slot]);
  const cells = [];
  for (const [dr, dc] of info.cells) {
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && cc >= 0 && rr < g.n && cc < g.n) cells.push(rr * g.n + cc);
  }
  return { cells, colour: info.colour, ok, lines: ok ? G.previewLines(g, slot, r, c) : null };
}

/** The pressed piece once it has left the tray, else null (a press that may still be a tap holds nothing). */
function held() {
  return session && session.drag && session.drag.up ? session.drag : null;
}

/** The pressed piece leaves the tray and follows the finger from here on. */
function raise(d) {
  if (!session || session.drag !== d || d.up) return;
  d.up = true;
  sound.play("pick");
  updateDrag();
  updateHud();
}

function updateDrag() {
  const d = session.drag;
  const g = session.g;
  const info = pieceInfo(g.hand[d.slot]);
  const cell = renderer.geo.cell;
  d.px = d.x - (info.w * cell) / 2;
  d.py = d.mouse ? d.y - (info.h * cell) / 2 : d.y - d.lift - info.h * cell;
  d.target = snapTarget(d.slot, d.px, d.py);
  session.preview = d.target ? previewFor(d.slot, d.target.r, d.target.c, true) : null;
  requestDraw();
}

/** A tap that picks up nothing ends every effect at once (they never stand in the way of picking up a piece). */
function skipEffects() {
  renderer.skip();
  if (score.dur) {
    score.t0 = -1e9;
    tickScore(performance.now());
  }
  requestDraw();
}

stage.addEventListener("pointerdown", (e) => {
  sound.unlock();
  if (resultTimer && session && session.g.over) {
    showResultNow();
    return;
  }
  if (!playing() || session.drag || (e.pointerType === "mouse" && e.button !== 0)) return;
  const p = toStage(e);
  const slot = slotAt(p);
  if (slot < 0 || !session.g.hand[slot]) {
    if (renderer.busy() || score.dur) skipEffects();
    return;
  }
  e.preventDefault();
  try {
    stage.setPointerCapture(e.pointerId);
  } catch (err) {
    // a pointer that cannot be captured still drags while it stays on the stage
  }
  session.kbd = null;
  session.drag = {
    slot,
    id: e.pointerId,
    x: p.x,
    y: p.y,
    x0: p.x,
    y0: p.y,
    moved: false,
    up: false,
    timer: 0,
    t0: performance.now(),
    mouse: e.pointerType === "mouse",
    lift: Math.max(renderer.geo.cell * 1.25, 40),
  };
  const d = session.drag;
  if (liftsAtOnce(session.g.turning)) raise(d);
  else d.timer = window.setTimeout(() => raise(d), HOLD_MS);
});

stage.addEventListener("pointermove", (e) => {
  const d = session && session.drag;
  if (!d || e.pointerId !== d.id) return;
  const p = toStage(e);
  d.x = p.x;
  d.y = p.y;
  if (Math.hypot(p.x - d.x0, p.y - d.y0) > MOVE_PX) d.moved = true;
  if (d.up) updateDrag();
  else if (d.moved) raise(d);
});

function finishDrag(e, commit) {
  const d = session && session.drag;
  if (!d || e.pointerId !== d.id) return;
  sound.unlock();
  window.clearTimeout(d.timer);
  session.drag = null;
  session.preview = null;
  const act = release({
    up: d.up,
    moved: d.moved,
    heldMs: performance.now() - d.t0,
    fits: Boolean(d.target),
    commit,
  });
  if (act === "turn") {
    // A tap on a piece that never left the tray: it turns where it lies (a piece with one way round stays).
    if (G.turnPiece(session.g, d.slot)) {
      sound.play("turn");
      buzz("light");
      renderer.turned(d.slot, performance.now());
      refreshFits();
      saveSession();
    }
  } else if (act === "place") {
    doPlace(d.slot, d.target.r, d.target.c);
  } else if (act === "back") {
    const piece = session.g.hand[d.slot];
    renderer.flyBack(d.slot, piece, d.px, d.py, 1, performance.now());
    const { x, y, size } = renderer.geo;
    if (d.x > x && d.x < x + size && d.y > y - renderer.geo.cell && d.y < y + size) {
      sound.play("bad");
      buzz("light");
    }
    if (!calm) sound.play("spring", { at: 0.06 });
  }
  updateHud();
  requestDraw();
}
stage.addEventListener("pointerup", (e) => finishDrag(e, true));
stage.addEventListener("pointercancel", (e) => finishDrag(e, false));
stage.addEventListener("contextmenu", (e) => e.preventDefault());

// Tray buttons: fingers drag on the stage below them; a keyboard or a screen reader picks a piece with them.
for (let i = 0; i < 3; i++) {
  $(`tray-${i}`).addEventListener("click", (e) => {
    if (e.detail !== 0 || !playing()) return; // a pointer's tap is handled by the stage
    sound.unlock();
    startKeys(i);
  });
}

function startKeys(slot) {
  const g = session.g;
  if (!g.hand[slot]) return;
  hint("");
  const info = pieceInfo(g.hand[slot]);
  // Start where it fits nearest the middle of the board.
  let pick = null;
  const mid = (g.n - 1) / 2;
  for (let r = 0; r + info.h <= g.n; r++) {
    for (let c = 0; c + info.w <= g.n; c++) {
      if (!G.canDrop(g, slot, r, c)) continue;
      const d = Math.hypot(r + info.h / 2 - mid, c + info.w / 2 - mid);
      if (!pick || d < pick.d) pick = { r, c, d };
    }
  }
  session.kbd = { slot, r: pick ? pick.r : 0, c: pick ? pick.c : 0 };
  sound.play("pick");
  showKeys();
  say(t("keysStart"));
}

function showKeys() {
  const k = session.kbd;
  const g = session.g;
  const info = pieceInfo(g.hand[k.slot]);
  k.r = Math.max(0, Math.min(g.n - info.h, k.r));
  k.c = Math.max(0, Math.min(g.n - info.w, k.c));
  const ok = G.canDrop(g, k.slot, k.r, k.c);
  session.preview = previewFor(k.slot, k.r, k.c, ok);
  const lines = ok ? session.preview.lines.rows.length + session.preview.lines.cols.length : 0;
  say(
    t("keysWhere", {
      row: k.r + 1,
      col: k.c + 1,
      state: ok ? (lines ? tn("keysClears", lines) : t("keysFits")) : t("keysNoFit"),
    }),
  );
  requestDraw();
}

function endKeys() {
  if (!session || !session.kbd) return;
  session.kbd = null;
  session.preview = null;
  requestDraw();
}

window.addEventListener("keydown", (e) => {
  if (route.name !== "play" || !session || anyDialogOpen()) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    doUndo();
    return;
  }
  const k = session.kbd;
  if (!k || session.g.over) return;
  const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (moves[e.key]) {
    e.preventDefault();
    k.r += moves[e.key][0];
    k.c += moves[e.key][1];
    showKeys();
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    if (G.canDrop(session.g, k.slot, k.r, k.c)) {
      const slot = k.slot;
      endKeys();
      doPlace(slot, k.r, k.c);
      const next = session && session.g.hand.findIndex(Boolean);
      if (session && next >= 0 && !session.g.over) $(`tray-${next}`).focus();
    } else {
      sound.play("bad");
      say(t("keysNoFit"));
    }
  } else if (e.key === "Escape") {
    e.preventDefault();
    endKeys();
    say(t("keysPutBack"));
  } else if (e.key.toLowerCase() === "r") {
    e.preventDefault();
    if (G.turnPiece(session.g, k.slot)) {
      sound.play("turn");
      renderer.turned(k.slot, performance.now());
      refreshFits();
      showKeys();
    }
  }
});

// ---- placing, undo and the end of a game

function wordsFor(ev) {
  if (!ev.lines) return [];
  const words = [{ text: `+${num(ev.points)}` }];
  words.push({ text: tn("linesCleared", ev.lines), colour: ev.colour });
  if (ev.chain >= 2) words.push({ text: t("chipChain", { n: Math.min(ev.chain, MAX_CHAIN) }) });
  if (ev.clean) words.push({ text: t("cleanBoard"), clean: true });
  return words;
}

/** Vibrates `ms` from now, when the piece it belongs to touches down. */
function buzzAt(ms, kind) {
  if (ms > 0) window.setTimeout(() => buzz(kind), ms);
  else buzz(kind);
}

function doPlace(slot, r, c) {
  const g = session.g;
  const ev = G.place(g, slot, r, c);
  if (!ev) return;
  const now = performance.now();
  hint("");
  stats.blocks += ev.filled.length;
  stats.lines += ev.lines;
  stats.bestLines = Math.max(stats.bestLines, ev.lines);
  stats.bestChain = Math.max(stats.bestChain, ev.chain);
  if (ev.clean) stats.cleans++;
  statsDirty = true;
  // The game has decided everything above; the pictures, sounds and vibration only show it, in step.
  const time = renderer.placed(ev, now, wordsFor(ev), g);
  const at = time.impact / 1000;
  sound.play("place", { size: ev.filled.length, at });
  if (ev.lines) {
    sound.play("clear", { lines: ev.lines, chain: ev.chain, at });
    sound.play("shatter", { lines: ev.lines, chain: ev.chain, at: time.burst / 1000 });
    if (!calm && (ev.lines >= 2 || ev.chain >= 3)) sound.play("sweep", { at: at + 0.08 });
    buzzAt(time.impact, ev.lines >= 2 || ev.chain >= 2 ? "heavy" : "medium");
  } else buzzAt(time.impact, "light");
  if (ev.clean) sound.play("clean", { at: time.burst / 1000 });
  setScore(g.score, true, time.impact);
  if (ev.dealt) {
    renderer.dealt([0, 1, 2], now + 120 + time.impact);
    sound.play("deal", { at: (120 + time.impact) / 1000 });
  }
  if (ev.refit.length) {
    renderer.dealt(ev.refit, now);
    hint(t("refitHint"));
  }
  let spoken = ev.lines
    ? t("saidLines", { lines: tn("linesCleared", ev.lines), points: num(ev.points) })
    : t("saidPlaced");
  if (ev.chainEnded) spoken += ` ${t("saidChainEnded")}`;
  say(spoken);
  refreshFits();
  updateHud();
  if (ev.over) gameEnded();
  saveSession();
  flushStats(true);
}

function doUndo() {
  if (!session || session.drag) return;
  const g = session.g;
  const wasOver = g.over;
  if (!G.undo(g)) return;
  endKeys();
  renderer.clearFx();
  if (wasOver) closeDialog($("dlg-result"));
  sound.play("undo");
  buzz("light");
  hint("");
  say(t("saidUndone"));
  refreshFits();
  updateHud();
  saveSession();
}
$("btn-undo").addEventListener("click", () => {
  sound.unlock();
  doUndo();
});

function gameEnded() {
  const g = session.g;
  const stuck = [0, 1, 2].filter((i) => g.hand[i]);
  if (g.mode === "classic") {
    session.newBest = P.countGame(stats, best, g, !session.counted);
    session.counted = true;
    saveAll();
  } else if (g.mode === "daily") {
    const prev = daily.days[g.day] || { cleared: false, stars: 0, best: 0, used: 0, tries: 0 };
    const won = g.won;
    const stars = won ? starsFor(session.info, g.placed) : 0;
    daily.days[g.day] = {
      cleared: prev.cleared || won,
      stars: Math.max(prev.stars, stars),
      best: Math.max(prev.best, g.score),
      used: won ? (prev.used ? Math.min(prev.used, g.placed) : g.placed) : prev.used,
      tries: prev.tries + (session.counted ? 0 : 1),
    };
    session.counted = true;
    saveAll();
  }
  if (g.won || session.newBest) {
    sound.play("best");
    buzz("heavy", true);
  } else {
    sound.play("over");
    buzz("error", true);
    renderer.over(performance.now());
    if (stuck.length) renderer.shake(stuck, performance.now());
  }
  window.clearTimeout(resultTimer);
  resultTimer = window.setTimeout(showResultNow, calm ? 150 : 1100);
}

function showResultNow() {
  window.clearTimeout(resultTimer);
  resultTimer = 0;
  if (session && session.g.over && !$("dlg-result").open) showResult();
}

function reasonText(g) {
  if (g.reason === "pieces") {
    return g.target.kind === "stars"
      ? tn("reasonStarsLeft", G.targetProgress(g).of - G.targetProgress(g).done)
      : tn("reasonLinesShort", g.target.n - g.lines);
  }
  const left = g.hand.filter(Boolean).length;
  return left === 3 ? t("reasonNone3") : left === 2 ? t("reasonNone2") : t("reasonNone1");
}

function figure(list, key, value, count) {
  const div = document.createElement("div");
  const dt = document.createElement("dt");
  dt.textContent = t(key);
  const dd = document.createElement("dd");
  dd.textContent = value;
  div.append(dt, dd);
  list.appendChild(div);
  if (count && !calm && count > 0) countFigure(dd, value, count);
}

/** A figure on the result card counts up to its number; a screen reader reads only the number itself. */
function countFigure(dd, text, value) {
  dd.textContent = "";
  const shown = document.createElement("span");
  shown.setAttribute("aria-hidden", "true");
  shown.textContent = num(0);
  const said = document.createElement("span");
  said.className = "sr-only";
  said.textContent = text;
  dd.append(shown, said);
  const t0 = performance.now() + 220;
  const dur = Math.max(600, countTime(value));
  const step = (now) => {
    const t = (now - t0) / dur;
    shown.textContent = num(countUp(0, value, t));
    if (t < 1 && dd.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The pieces that found no place, drawn on the result card beside the reason. */
function drawStuck(g) {
  const pic = $("result-pieces");
  const stuck = g.reason === "noFit" ? g.hand.filter(Boolean) : [];
  pic.hidden = !stuck.length;
  if (!stuck.length) return;
  const ctx = pic.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const s = 16;
  const infos = stuck.map((p) => pieceInfo(p));
  const w = infos.reduce((a, i) => a + i.w * s, 0) + (infos.length - 1) * 22 + 8;
  const h = Math.max(...infos.map((i) => i.h)) * s + 8;
  pic.width = Math.round(w * dpr);
  pic.height = Math.round(h * dpr);
  pic.style.width = `${w}px`;
  pic.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  let x = 4;
  for (const info of infos) {
    paintPiece(ctx, info, x, 4 + (h - 8 - info.h * s) / 2, s, { patterns: settings.patterns, fill: 0.9 });
    x += info.w * s + 22;
  }
}

function showResult() {
  if (!session) return;
  const g = session.g;
  const figs = $("result-figures");
  figs.textContent = "";
  const starsBox = $("result-stars");
  starsBox.textContent = "";
  starsBox.removeAttribute("aria-label");
  $("result-best").hidden = true;
  $("result-note").textContent = "";
  const buttons = [];
  if (g.mode === "daily" && g.won) {
    const stars = starsFor(session.info, g.placed);
    $("result-title").textContent = t("resultWon");
    $("result-reason").textContent = targetText(g.target, g.n);
    starsBox.setAttribute("aria-label", tn("starsOf", stars));
    for (let i = 0; i < 3; i++) {
      const s = svgIcon("i-star", `ico${i < stars ? " on" : ""}`);
      starsBox.appendChild(s);
      if (i < stars) window.setTimeout(() => sound.play("star", { n: i }), 300 + i * 180);
    }
    figure(figs, "resultPieces", t("ofLimit", { n: g.placed, of: session.info.limit }));
    figure(figs, "resultScore", num(g.score), g.score);
    $("result-note").textContent = stars < 3 ? t("resultPar", { par: session.info.par }) : t("resultParMet");
    buttons.push(["calendar", openCalendarFromResult], ["playAgain", restartSession], ["home", leaveFromResult]);
  } else {
    $("result-title").textContent = g.mode === "daily" ? t("resultLost") : t("resultOver");
    $("result-reason").textContent = reasonText(g);
    figure(figs, "resultScore", num(g.score), g.score);
    figure(figs, "resultLines", num(g.lines));
    if (g.mode === "classic") {
      figure(figs, "resultBest", num(best[P.bestKey(g.n, g.usedTurning)]));
      $("result-best").hidden = !session.newBest;
      $("result-best").textContent = t("newBest");
    } else {
      figure(figs, "resultPieces", t("ofLimit", { n: g.placed, of: session.info.limit }));
    }
    buttons.push(
      [g.mode === "daily" ? "tryAgain" : "newGame", restartSession],
      ["undoLast", g.undo ? doUndo : null],
      ["home", leaveFromResult],
    );
  }
  drawStuck(g.mode === "daily" && g.won ? { reason: "won", hand: [] } : g);
  const ids = ["result-main", "result-second", "result-third"];
  ids.forEach((id, k) => {
    const b = $(id);
    const [key, fn] = buttons[k];
    b.textContent = t(key);
    b.hidden = !fn;
    b.onclick = fn
      ? () => {
          sound.unlock();
          if (fn !== doUndo) closeDialog($("dlg-result"));
          fn();
        }
      : null;
  });
  openDialog($("dlg-result"));
  $("result-main").focus();
  burst.stop();
  if (!calm && ((g.mode === "daily" && g.won) || session.newBest)) burst.play(true);
}

function svgIcon(id, cls) {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  s.setAttribute("class", cls);
  s.setAttribute("aria-hidden", "true");
  const u = document.createElementNS(ns, "use");
  u.setAttribute("href", `#${id}`);
  s.appendChild(u);
  return s;
}

function leaveFromResult() {
  nav.leave();
}

function openCalendarFromResult() {
  calendarOnHome = true;
  nav.leave();
}

/** A fresh game of the same kind (the same challenge again for a daily one); a classic game in play counts first. */
function restartSession() {
  if (!session) return;
  const g = session.g;
  if (g.mode === "classic" && !g.over && g.placed > 0) {
    P.countGame(stats, best, g, !session.counted);
    saveAll();
  }
  if (g.mode === "daily" && !g.over && g.placed > 0) {
    const prev = daily.days[g.day] || { cleared: false, stars: 0, best: 0, used: 0, tries: 0 };
    daily.days[g.day] = Object.assign({}, prev, { tries: prev.tries + 1, best: Math.max(prev.best, g.score) });
    saveAll();
  }
  delete saved[session.key];
  saveSaved(true);
  const hash = session.hash;
  session = null;
  openPlay(parseRoute(hash), hash);
}

// ---- the game menu

function openMenu() {
  if (!session) return;
  endKeys();
  $("menu-sound").checked = settings.sound;
  $("menu-vibration").checked = settings.vibration;
  $("menu-vibration-row").hidden = !canBuzz;
  const g = session.g;
  $("menu-sub").textContent =
    g.mode === "daily"
      ? `${t("dailyTitle")} · ${shortDate(g.day)}`
      : `${g.mode === "relaxed" ? t("relaxed") : t("classic")} · ${sizeText(g.n)}`;
  $("menu-new").querySelector("span").textContent = g.mode === "daily" ? t("startOver") : t("newGame");
  openDialog($("dlg-menu"));
}
$("btn-menu").addEventListener("click", () => {
  sound.unlock();
  openMenu();
});
$("menu-resume").addEventListener("click", () => closeDialog($("dlg-menu")));
// However the menu closes (Play on, Back, New game), the game goes on at its own entry.
$("dlg-menu").addEventListener("close", () => nav.resume());
$("menu-home").addEventListener("click", () => {
  nav.leave();
  closeDialog($("dlg-menu"));
});
$("menu-new").addEventListener("click", async () => {
  const g = session && session.g;
  if (!g) return;
  closeDialog($("dlg-menu"));
  if (g.placed > 0 && !g.over) {
    const ok = await confirmBox(
      g.mode === "daily" ? t("confirmOverTitle") : t("confirmNewTitle"),
      g.mode === "classic" ? t("confirmNewBody") : g.mode === "daily" ? t("confirmOverBody") : t("confirmRelaxedBody"),
      g.mode === "daily" ? t("startOver") : t("newGame"),
    );
    if (!ok) return;
  }
  restartSession();
});
$("menu-sound").addEventListener("change", (e) => {
  settings.sound = e.target.checked;
  saveSettings();
  if (settings.sound) {
    sound.unlock();
    sound.play("deal");
  }
});
$("menu-vibration").addEventListener("change", (e) => {
  settings.vibration = e.target.checked;
  saveSettings();
  if (settings.vibration) buzz("medium", true);
});

// ---- the frame loop

let lastStatsSave = 0;

/** Asks for a frame that draws the board; the loop runs only while something moves, so a still screen does no work. */
function requestDraw() {
  needsDraw = true;
  askFrame();
}

function askFrame() {
  if (!frameAsked) {
    frameAsked = true;
    requestAnimationFrame(frame);
  }
}

function frame(now) {
  frameAsked = false;
  if (route.name !== "play" || !session) return;
  const counting = tickScore(now);
  if (needsDraw || renderer.busy() || held()) paint(now);
  if (renderer.busy() || held()) requestDraw();
  else if (counting) askFrame();
}

/** Draws the board, the tray, the piece in hand and the effects at the time `now`. */
function paint(now) {
  needsDraw = false;
  const d = held();
  renderer.draw({
    g: session.g,
    fits: session.fits,
    preview: session.preview,
    drag: d ? { slot: d.slot, px: d.px, py: d.py } : null,
    hidden: d ? d.slot : -1,
    kbd: session.kbd,
    now,
  });
}

// Time played: a second for each second on the play screen with a game going, while the player has touched it in the
// last two minutes.
for (const type of ["pointerdown", "keydown"]) {
  window.addEventListener(
    type,
    () => {
      lastInput = performance.now();
    },
    true,
  );
}
window.setInterval(() => {
  if (route.name !== "play" || !session || session.g.over || document.hidden || anyDialogOpen()) return;
  if (performance.now() - lastInput > 120000) return;
  stats.seconds++;
  statsDirty = true;
  if (performance.now() - lastStatsSave > 15000) flushStats();
}, 1000);

function flushStats(soon) {
  if (!statsDirty) return;
  lastStatsSave = performance.now();
  store.set("stats", stats, !soon);
  statsDirty = false;
}

// ---- statistics

function minutesText(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? t("hoursMinutes", { h, m }) : t("minutes", { m });
}

function openStats() {
  flushStats();
  const list = $("stats-list");
  list.textContent = "";
  const st = P.dailyStreaks(daily, today());
  const rows = [
    [t("stGames"), num(stats.games)],
    [t("stAverage"), num(stats.games ? Math.round(stats.total / stats.games) : 0)],
    ...SIZES.map((n) => [t("stBest", { size: sizeText(n) }), num(best[P.bestKey(n, false)])]),
    ...SIZES.filter((n) => best[P.bestKey(n, true)]).map((n) => [
      t("stBestTurning", { size: sizeText(n) }),
      num(best[P.bestKey(n, true)]),
    ]),
    [t("stLines"), num(stats.lines)],
    [t("stBestLines"), num(stats.bestLines)],
    [t("stBestChain"), num(stats.bestChain)],
    [t("stCleans"), num(stats.cleans)],
    [t("stBlocks"), num(stats.blocks)],
    [t("stTime"), minutesText(stats.seconds)],
    [t("stDaily"), num(st.total)],
    [t("stStreak"), t("stStreakValue", { current: st.current, longest: st.longest })],
  ];
  for (const [label, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = v;
    list.append(dt, dd);
  }
  // The last games' scores as bars, newest at the right.
  const chart = $("stats-chart");
  chart.textContent = "";
  const recent = stats.recent;
  $("stats-chart-empty").hidden = recent.length > 0;
  chart.hidden = !recent.length;
  if (recent.length) {
    const top = Math.max(...recent.map((e) => e.score), 1);
    chart.setAttribute(
      "aria-label",
      t("chartAria", { n: recent.length, scores: recent.map((e) => num(e.score)).join(", ") }),
    );
    // Each bar grows in turn; the best of them carries a star, the newest a dot.
    recent.forEach((e, k) => {
      const bar = document.createElement("span");
      bar.className = `bar s${e.n}${e.score === top ? " top" : ""}${k === recent.length - 1 ? " last" : ""}`;
      bar.style.height = `${Math.max(4, (e.score / top) * 100)}%`;
      bar.style.setProperty("--i", String(k));
      bar.title = `${num(e.score)} · ${sizeText(e.n)}`;
      chart.appendChild(bar);
    });
    $("stats-chart-top").textContent = num(top);
  }
  $("stats-chart-top").hidden = !recent.length;
  $("stats-chart-legend").hidden = !recent.length;
  openDialog($("dlg-stats"));
}
$("stats-done").addEventListener("click", () => closeDialog($("dlg-stats")));

// ---- settings

function saveSettings() {
  store.set("settings", settings, true);
  applyLook();
}

function openSettings() {
  $("opt-sound").checked = settings.sound;
  $("opt-vibration").checked = settings.vibration;
  $("opt-vibration-row").hidden = !canBuzz;
  $("opt-turning").checked = settings.turning;
  $("opt-patterns").checked = settings.patterns;
  $("sound-note").textContent = sound.supported() ? t("soundNote") : t("soundNone");
  const pick = (name, value) => {
    for (const el of document.querySelectorAll(`input[name="${name}"]`)) el.checked = el.value === String(value);
  };
  pick("effects", settings.effects);
  pick("theme", settings.theme);
  pick("ui", settings.ui);
  openDialog($("dlg-settings"));
}

$("settings-done").addEventListener("click", () => closeDialog($("dlg-settings")));
$("opt-sound").addEventListener("change", (e) => {
  settings.sound = e.target.checked;
  saveSettings();
  if (settings.sound) {
    sound.unlock();
    sound.play("deal");
  }
});
$("opt-vibration").addEventListener("change", (e) => {
  settings.vibration = e.target.checked;
  saveSettings();
  if (settings.vibration) buzz("medium", true);
});
$("opt-turning").addEventListener("change", (e) => {
  settings.turning = e.target.checked;
  saveSettings();
  rerender();
});
$("opt-patterns").addEventListener("change", (e) => {
  settings.patterns = e.target.checked;
  saveSettings();
  buildLegend();
});
for (const name of ["effects", "theme", "ui"]) {
  for (const el of document.querySelectorAll(`input[name="${name}"]`)) {
    el.addEventListener("change", () => {
      if (!el.checked) return;
      settings[name] = el.value;
      saveSettings();
      if (name === "ui") {
        i18n.setLang(uiLang());
        translatePage();
        rerender();
      }
    });
  }
}

$("btn-reset").addEventListener("click", async () => {
  const ok = await confirmBox(t("resetTitle"), t("resetBody"), t("erase"));
  if (!ok) return;
  best = P.normBest(null);
  stats = P.normStats(null);
  daily = P.normDaily(null);
  saved = {};
  saveAll();
  saveSaved(true);
  closeDialog($("dlg-settings"));
  rerender();
  if (route.name === "home") notice("home-notice", t("erased"));
});

function rerender() {
  if (route.name === "home") renderHome();
  else if (session) {
    setScore(session.g.score, false);
    refreshFits();
    updateHud();
  }
}

// ---- how to play

function openHelp() {
  openDialog($("dlg-help"));
}
$("help-done").addEventListener("click", () => closeDialog($("dlg-help")));

/** Every colour with its mark, in How to play, painted by the game's own code. */
function buildLegend() {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const list = $("legend-colours");
  list.textContent = "";
  PALETTE.forEach((c, k) => {
    const li = document.createElement("li");
    const pic = document.createElement("canvas");
    pic.width = Math.round(36 * dpr);
    pic.height = Math.round(36 * dpr);
    pic.setAttribute("aria-hidden", "true");
    const ctx = pic.getContext("2d");
    if (ctx) paintBlock(ctx, 2 * dpr, 2 * dpr, 32 * dpr, k, { patterns: true });
    const text = document.createElement("span");
    text.textContent = t("markLine", { colour: t(`colour_${c.name}`), mark: t(`mark_${c.mark}`) });
    li.append(pic, text);
    list.appendChild(li);
  });
}

// ---- life cycle: the phone's pause, a hidden page, rotation

function onBackground() {
  hero.stop();
  burst.stop();
  if (session) {
    if (session.drag) {
      session.drag = null;
      session.preview = null;
    }
    saveSession();
  }
  flushStats();
  store.flush();
  sound.suspend();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) onBackground();
  else {
    sound.resume();
    if (route.name === "home") renderHome();
    requestDraw();
  }
});
window.addEventListener("pagehide", () => {
  saveSession();
  flushStats();
  store.flush();
});

function onResize() {
  measureTextScale();
  if (route.name === "home") drawHomeHero();
  if (route.name === "play") fitStage();
}
if (typeof ResizeObserver === "function") {
  new ResizeObserver(() => {
    if (route.name === "play") fitStage();
  }).observe(stage);
  new ResizeObserver(() => {
    if (route.name === "home") drawHomeHero();
  }).observe($("hero"));
}
window.addEventListener("resize", onResize);
const onLookChange = () => applyLook();
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", onLookChange);
if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener("change", onLookChange);
if (sidewaysQuery && sidewaysQuery.addEventListener) sidewaysQuery.addEventListener("change", onResize);

// Keep the game available if the host is busy or the tap no longer belongs to this page.
function offerExit() {
  if (!host?.supports?.("app.close") || typeof host.app?.close !== "function") return;
  for (const button of document.querySelectorAll("[data-zapli-exit]")) {
    button.hidden = false;
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      if (!(await window.confirmToolExit())) return;
      button.disabled = true;
      try {
        onBackground();
        await host.app.close();
      } catch {
        button.disabled = false;
      }
    });
  }
}

async function hostReady() {
  if (!host) return false;
  try {
    await Promise.race([host.ready, new Promise((resolve, reject) => window.setTimeout(reject, 2500))]);
    return true;
  } catch (e) {
    return false;
  }
}

function loadValues() {
  settings = P.normSettings(store.get("settings"));
  best = P.normBest(store.get("best"));
  stats = P.normStats(store.get("stats"));
  daily = P.normDaily(store.get("daily"));
  const s = store.get("saved");
  saved = {};
  if (s && typeof s === "object") {
    for (const k of ["classic10", "classic8", "relaxed10", "relaxed8", "daily"]) {
      if (s[k] && typeof s[k] === "object" && s[k].game) saved[k] = { game: s[k].game, counted: Boolean(s[k].counted) };
    }
  }
}

async function start() {
  store.loadLocal();
  loadValues();
  if (host) {
    if (await store.loadKv(host)) loadValues();
  }
  if (await hostReady()) {
    offerExit();
    try {
      canBuzz = Boolean(host.haptics && typeof host.supports === "function" && host.supports("haptics.impact"));
    } catch (e) {
      canBuzz = false;
    }
    try {
      if (host.app && typeof host.app.on === "function") {
        host.app.on("pause", onBackground);
        host.app.on("resume", () => {
          sound.resume();
          requestDraw();
        });
      }
    } catch (e) {
      // An older host without these events: the page's own events above still save.
    }
  } else {
    canBuzz = !host && typeof navigator.vibrate === "function";
  }
  measureTextScale();
  i18n.setLang(uiLang());
  translatePage();
  applyLook();
  nav.start();
  requestDraw();
}

start();
