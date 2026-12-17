// Bubbles: the page. It shows the start screen, the level picker, the daily calendar and the play screen, runs the game
// loop, turns the game's events into pictures, sound and vibration, and keeps the player's progress.
//
// Screens are hash routes, so Back works as people expect:
//   #/                       the start screen
//   #/levels/<world>         the level picker
//   #/play/level/<id>        a level ("2-7")
//   #/play/daily[/<date>]    today's daily level, or an earlier day's from the calendar
//   #/play/endless           endless play
// Back during play pauses the game; Back again plays on, and the pause card's "Save and leave" leaves.
//
// Aiming: a touch above the launcher points the bubble at the finger and lifting it shoots (sliding back below the
// launcher cancels); a touch below the launcher turns the aim slowly with a sideways drag (fine aim), and lifting
// shoots only after a drag, so a tap there never fires. The swap button lies over the waiting bubble; touches on it
// or on the top bar never start an aim.
//
// Motion (js/ui/motion.mjs): the worlds' backdrops and the start screen's picture move only for a few seconds after
// the last touch or key on the screen on show, then the page draws nothing until the next one. Paused, hidden or with
// calm effects they hold still.
//
// Saved values (Zapli's own store, with a copy in localStorage; js/core/store.mjs):
//   settings, progress (stars and best scores), daily (results by date), endless (records), stats, saved (games in
//   progress, one per kind, and the last result).

import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { isoDay, isDay, weekday, addDays, daysBetween } from "./core/dates.mjs";
import { STRINGS } from "./ui/strings.mjs";
import * as P from "./ui/progress.mjs";
import { LEVELS, WORLDS, PER_WORLD, levelById, worldOf, nextLevel, previousLevel } from "./game/levels.mjs";
import { makeDaily } from "./game/generate.mjs";
import * as G from "./game/game.mjs";
import * as H from "./game/hex.mjs";
import { PEBBLE, SPARK, PRISM, RIPPLE } from "./game/rules.mjs";
import { createRenderer, BIG } from "./render/renderer.mjs";
import { createHero, createWindow } from "./render/hero.mjs";
import { SCENES } from "./render/backdrop.mjs";
import { paintBubble, COLOURS } from "./render/sprites.mjs";
import { createSound } from "./audio/sound.mjs";
import { AMBIENT_MS, ambientRate, STAR_AT, COUNT_FROM, countAt } from "./ui/motion.mjs";
import { createSteady } from "./ui/steady.mjs";

/** The app's version, as in manifest.json (dev/check-page.mjs holds them together). */
export const VERSION = "1.2.1";

const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("bubbles", ["settings", "progress", "daily", "endless", "stats", "saved"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const renderer = createRenderer($("field"));
const hero = createHero($("hero"));
const worldArt = createWindow($("world-art"));
const calArt = createWindow($("cal-art"), { bubbles: false });
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
// A phone turned sideways: the play screen puts its HUD beside the field (css/app.css uses the same query).
const sidewaysQuery = window.matchMedia ? window.matchMedia("(orientation: landscape) and (max-height: 560px)") : null;
const sideways = () => Boolean(sidewaysQuery && sidewaysQuery.matches);

/** How many days back the calendar lets the player go. */
const DAYS_BACK = 61;
/** Fine aim: radians the aim turns for each arena unit the finger moves sideways. */
const FINE = 0.0042;

// Each world's colours on the level tiles: light enough to glow, dark enough for white text on it (4.5:1 or more).
const WORLD_LOOK = {
  dawn: { g1: "#D65A3C", g2: "#A83A24", shadow: "rgba(168,58,36,0.35)", bar: "#F28B6E" },
  lagoon: { g1: "#0F7F76", g2: "#085C55", shadow: "rgba(8,92,85,0.35)", bar: "#2EC4B6" },
  meadow: { g1: "#387F28", g2: "#255E1A", shadow: "rgba(37,94,26,0.35)", bar: "#6CC04A" },
  dusk: { g1: "#7650D8", g2: "#5534AE", shadow: "rgba(85,52,174,0.35)", bar: "#A68BFF" },
  aurora: { g1: "#1F5FA8", g2: "#133F78", shadow: "rgba(19,63,120,0.35)", bar: "#4FA3F7" },
};

let settings = P.normSettings(null);
let progress = P.normProgress(null);
let daily = P.normDaily(null);
let endless = P.normEndless(null);
let stats = P.normStats(null);
let saved = {};
let canBuzz = false;
let textScale = 1;
let calm = false;
let dark = false;
let route = { name: "home" };
let session = null;
let pickedWorld = 0;
let inputKind = "touch";
let statsDirty = false;
let secondsCarry = 0;
let leaving = false; // set while the page itself leaves the play screen, so Back's pause does not step in
let shownHash = ""; // the hash of the screen on show
let uiFont = "system-ui, sans-serif";
let firstRoute = true; // the first screen after the page loaded
let calMonth = null; // the month the calendar shows: "YYYY-MM"

// ---- saving

function saveSaved(now) {
  store.set("saved", saved, now);
}

function saveAll() {
  store.set("progress", progress, true);
  store.set("daily", daily, true);
  store.set("endless", endless, true);
  store.set("stats", stats, true);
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

function dateText(day, opts) {
  const [y, m, d] = day.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(locale(), opts).format(new Date(y, m - 1, d));
  } catch (e) {
    return day;
  }
}
const longDate = (day) => dateText(day, { weekday: "long", day: "numeric", month: "long" });
const shortDay = (day) => dateText(day, { weekday: "short" });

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
  // Switches and choices: their visible label is the name a screen reader reads.
  document.querySelectorAll("[data-t-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.tAria));
  });
  $("version-line").textContent = t("version", { version: VERSION });
  buildLegends();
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
  if (calm) root.classList.remove("ambient");
  renderer.setLook(dark);
  renderer.setCalm(calm);
  renderer.setMarks(settings.marks);
  hero.setDark(dark);
  hero.setCalm(calm);
  showWorld(worldKey);
  sound.setEnabled(settings.sound);
  redraw();
  if (route.name === "home") hero.draw(heroT, ambientT);
  if (route.name === "levels") drawWorldArt();
}

let worldKey = "dawn";

/** The world the screens take their colours from: the page's background is its sky (css/app.css). */
function showWorld(key) {
  worldKey = SCENES[key] ? key : "dawn";
  const p = SCENES[worldKey][dark ? "dark" : "light"];
  root.style.setProperty("--wa", p.sky[0]);
  root.style.setProperty("--wb", p.sky[1]);
  root.style.setProperty("--wc", p.sky[2]);
  root.style.setProperty("--wsun", `rgb(${p.sun})`);
}

// ---- ambient motion: only for a few seconds after the last touch or key on the screen on show

let ambientUntil = 0;
let ambientRoute = "";
let ambientT = 0; // seconds of ambient time, which runs only while ambient motion does
let ambientTimer = 0;

function stir() {
  if (calm) return;
  ambientUntil = performance.now() + AMBIENT_MS;
  ambientRoute = route.name;
  root.classList.add("ambient");
  window.clearTimeout(ambientTimer);
  ambientTimer = window.setTimeout(() => root.classList.remove("ambient"), AMBIENT_MS);
  wake();
}

/** How fast ambient motion runs now: 0 when paused, hidden, calm, on another screen or after the window. */
function ambientNow(now) {
  if (calm || document.hidden || route.name !== ambientRoute) return 0;
  if (route.name === "play" && !playing()) return 0;
  return ambientRate(now, ambientUntil);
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
  wake();
  returnFocus.set(dlg, document.activeElement);
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
}

function closeDialog(dlg) {
  if (!dlg.open) return;
  wake();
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
  // A tap on the dimmed backdrop closes sheets (not the pause or result card, which need a choice).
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
    $("levels-notice").textContent = "";
    $("cal-notice").textContent = "";
    stir();
  },
  true,
);
window.addEventListener("keydown", () => stir(), true);

// ---- navigation

/** The day a daily route names, if the calendar lets it be played (today or up to DAYS_BACK days before). */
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
  if (parts[0] === "levels") {
    const w = Number(parts[1]);
    return { name: "levels", world: Number.isInteger(w) && w >= 1 && w <= WORLDS.length ? w - 1 : null };
  }
  if (parts[0] === "play") {
    if (parts[1] === "level" && levelById(parts[2] || "")) return { name: "play", mode: "level", id: parts[2] };
    if (parts[1] === "daily") return { name: "play", mode: "daily", day: playableDay(parts[2]) || today() };
    if (parts[1] === "endless") return { name: "play", mode: "endless" };
  }
  return { name: "home" };
}

const depth = () => (history.state && Number.isInteger(history.state.d) ? history.state.d : 0);

function navigate(hash) {
  root.dataset.nav = "in";
  history.pushState({ d: depth() + 1, from: location.hash || "#/" }, "", hash);
  onRoute();
}

/** Goes back a screen, or to `fallback` when there is nothing of ours to go back to. */
function goBack(fallback) {
  root.dataset.nav = "out";
  if (depth() > 0) history.back();
  else {
    history.replaceState({ d: 0 }, "", fallback);
    onRoute();
  }
}

/** Leaves the play screen for the level picker (where a level was picked) or the start screen. */
function leavePlay(toLevels) {
  const from = history.state && history.state.from;
  if (toLevels && !(from && from.startsWith("#/levels"))) {
    const w = session && session.mode === "level" ? levelById(session.key.id).world + 1 : pickedWorld + 1;
    leaving = true;
    history.replaceState(history.state, "", `#/levels/${w}`);
    onRoute();
    return;
  }
  leaving = true;
  goBack(toLevels ? `#/levels/${pickedWorld + 1}` : "#/");
}

function showScreen(name) {
  wake();
  for (const s of ["home", "levels", "play"]) $(`screen-${s}`).hidden = s !== name;
}

function onRoute() {
  if (location.hash === shownHash && route.name !== "home") return;
  const next = parseRoute(location.hash);
  if (route.name === "play" && session && next.name !== "play") {
    if (!session.done && !leaving) {
      // Back during play pauses, and Back on the pause card plays on: the page stays. Leaving is the card's
      // "Save and leave".
      history.pushState({ d: depth() + 1, from: session.from }, "", session.hash);
      shownHash = location.hash;
      if (!session.paused) pauseGame(true);
      else if ($("dlg-pause").open) {
        pauseAction = "resume";
        closeDialog($("dlg-pause"));
      }
      return;
    }
    endSession(true);
  }
  leaving = false;
  shownHash = location.hash;
  for (const dlg of document.querySelectorAll("dialog[open]")) closeDialog(dlg);
  route = next;
  if (next.name === "home") {
    showScreen("home");
    renderHome();
    stir();
  } else if (next.name === "levels") {
    if (next.world !== null) pickedWorld = next.world;
    showScreen("levels");
    renderLevels();
  } else {
    showScreen("play");
    openPlay(next);
  }
  firstRoute = false;
}

// ---- start screen

function monthOf(day) {
  return day.slice(0, 7);
}

function renderHome() {
  const level = saved.level && levelById(saved.level.id);
  const next = P.nextToPlay(progress, settings.openAll);
  if (level) {
    $("play-title").textContent = t("continueLevel");
    $("play-sub").textContent = t("levelLine", { id: level.id, name: level.name[i18n.lang] });
  } else if (next) {
    $("play-title").textContent = t("play");
    $("play-sub").textContent = t("levelLine", { id: next.id, name: next.name[i18n.lang] });
  } else {
    $("play-title").textContent = t("replayLevels");
    $("play-sub").textContent = t("allCleared");
  }
  const day = today();
  const d = daily.days[day];
  $("daily-date").textContent = longDate(day);
  const resumable = saved.daily && saved.daily.day === day;
  $("daily-state").textContent = resumable
    ? t("dailyResume")
    : d && d.cleared
      ? t("dailyCleared", { score: num(d.best) })
      : d
        ? t("dailyTried", { score: num(d.best) })
        : t("dailyNew");
  const week = $("daily-week");
  week.textContent = "";
  const monday = addDays(day, -weekday(day));
  const labels = [];
  for (let i = 0; i < 7; i++) {
    const dd = addDays(monday, i);
    const e = daily.days[dd];
    const dot = document.createElement("i");
    if (e && e.cleared) dot.className = "cleared";
    else if (e) dot.className = "played";
    if (dd === day) dot.classList.add("today");
    week.appendChild(dot);
    labels.push(t(e && e.cleared ? "dayCleared" : e ? "dayTried" : "dayNone", { day: shortDay(dd) }));
  }
  const st = P.dailyStreaks(daily, day);
  $("daily-streak").hidden = st.current < 1;
  $("daily-streak").textContent = tn("streak", st.current);
  $("btn-daily").setAttribute(
    "aria-label",
    [
      t("daily"),
      longDate(day),
      $("daily-state").textContent,
      st.current ? tn("streak", st.current) : "",
      `${t("week")}: ${labels.join(", ")}`,
    ]
      .filter(Boolean)
      .join(". "),
  );
  $("endless-sub").textContent = saved.endless
    ? t("endlessResume", { wave: saved.endless.wave || 1 })
    : endless.best
      ? t("endlessBest", { wave: endless.bestWave, score: num(endless.best) })
      : t("endlessNew");
  const month = monthOf(day);
  const clearedThisMonth = Object.keys(daily.days).filter((k) => k.startsWith(month) && daily.days[k].cleared).length;
  $("calendar-sub").textContent = clearedThisMonth ? tn("monthCleared", clearedThisMonth) : t("calendarSub");
  const done = P.clearedCount(progress);
  $("levels-sub").textContent =
    `${t("levelsDone", { done, total: LEVELS.length })} · ${tn("starsCount", P.starsTotal(progress))}`;
  const bars = $("world-bars");
  bars.textContent = "";
  WORLDS.forEach((w, i) => {
    const bar = document.createElement("i");
    const fill = document.createElement("b");
    fill.style.width = `${(P.worldCleared(progress, i) / PER_WORLD) * 100}%`;
    fill.style.background = WORLD_LOOK[w.key].bar;
    bar.appendChild(fill);
    bars.appendChild(bar);
  });
  const world = WORLDS[next ? next.world : level ? level.world : WORLDS.length - 1].key;
  showWorld(world);
  hero.setScene(world);
  hero.layout();
  hero.draw(heroT, ambientT);
}

$("btn-play").addEventListener("click", () => {
  const level = saved.level && levelById(saved.level.id);
  const next = level || P.nextToPlay(progress, settings.openAll);
  if (next) navigate(`#/play/level/${next.id}`);
  else navigate(`#/levels/${pickedWorld + 1}`);
});
$("btn-daily").addEventListener("click", () => navigate("#/play/daily"));
$("btn-endless").addEventListener("click", () => navigate("#/play/endless"));
$("btn-calendar").addEventListener("click", openCalendar);
$("btn-levels").addEventListener("click", () => {
  const next = P.nextToPlay(progress, settings.openAll);
  pickedWorld = next ? next.world : pickedWorld;
  navigate(`#/levels/${pickedWorld + 1}`);
});
$("btn-help").addEventListener("click", openHelp);
$("btn-stats").addEventListener("click", openStats);
$("btn-settings").addEventListener("click", openSettings);

// ---- level picker

function svgIcon(id, cls) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(NS, "use");
  use.setAttribute("href", `#${id}`);
  svg.appendChild(use);
  return svg;
}

function renderLevels() {
  $("star-total").textContent = "";
  $("star-total").append(
    svgIcon("i-star", "ico"),
    document.createTextNode(`${num(P.starsTotal(progress))} / ${num(P.MAX_STARS)}`),
  );
  $("star-total").setAttribute("aria-label", tn("starsCount", P.starsTotal(progress)));
  const tabs = $("world-tabs");
  tabs.textContent = "";
  WORLDS.forEach((w, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "world-tab";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(i === pickedWorld));
    b.setAttribute("aria-controls", "world-head");
    b.tabIndex = i === pickedWorld ? 0 : -1;
    b.style.setProperty("--g", WORLD_LOOK[w.key].bar);
    const sw = document.createElement("span");
    sw.className = "swatch";
    const name = document.createElement("span");
    name.textContent = t(`world_${w.key}`);
    const count = document.createElement("span");
    count.className = "count";
    count.textContent = `${P.worldStars(progress, i)}/${P.WORLD_STARS}`;
    b.append(sw, name, count);
    b.setAttribute(
      "aria-label",
      t("worldTab", { world: t(`world_${w.key}`), stars: P.worldStars(progress, i), max: P.WORLD_STARS }),
    );
    b.addEventListener("click", () => {
      const changed = pickedWorld !== i;
      pickedWorld = i;
      history.replaceState(history.state, "", `#/levels/${i + 1}`);
      shownHash = location.hash;
      renderLevels();
      tabs.children[i].focus();
      // The window onto the world swaps with a soft zoom.
      const art = $("world-art");
      if (changed && !calm && typeof art.animate === "function") {
        art.animate(
          [
            { opacity: 0.25, transform: "scale(1.06)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: 420,
            easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
          },
        );
      }
    });
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const j = (i + (e.key === "ArrowRight" ? 1 : WORLDS.length - 1)) % WORLDS.length;
      tabs.children[j].click();
      e.preventDefault();
    });
    tabs.appendChild(b);
  });
  const w = WORLDS[pickedWorld];
  $("world-head").setAttribute("aria-label", t(`world_${w.key}`));
  $("world-about").textContent = t(`worldAbout_${w.key}`);
  $("world-name").textContent = t(`world_${w.key}`);
  showWorld(w.key);
  drawWorldArt();
  const look = WORLD_LOOK[w.key];
  const grid = $("level-grid");
  grid.textContent = "";
  const next = P.nextToPlay(progress, settings.openAll);
  let order = 0;
  for (const l of LEVELS.filter((x) => x.world === pickedWorld)) {
    const e = P.levelEntry(progress, l.id);
    const open = P.isOpen(progress, l.id, settings.openAll);
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "level";
    b.style.setProperty("--i", String(order++));
    b.style.setProperty("--g1", look.g1);
    b.style.setProperty("--g2", look.g2);
    b.style.setProperty("--gs", look.shadow);
    const n = document.createElement("span");
    n.className = "num";
    n.textContent = l.id.split("-")[1];
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = l.name[i18n.lang];
    b.append(n, name);
    let state;
    if (!open) {
      b.classList.add("locked");
      b.appendChild(svgIcon("i-lock", "ico lock"));
      state = t("levelLocked");
      b.addEventListener("click", () => {
        const prev = previousLevel(l.id);
        notice("levels-notice", t("lockedMsg", { id: prev ? prev.id : "" }));
      });
    } else {
      const stars = document.createElement("span");
      stars.className = "lstars";
      for (let k = 0; k < 3; k++) stars.appendChild(svgIcon("i-star", k < e.stars ? "ico on" : "ico"));
      b.appendChild(stars);
      if (e.skipped && !e.cleared) b.classList.add("skipped");
      if (next && next.id === l.id) b.classList.add("next");
      state = e.cleared ? t("starsOf", { n: e.stars }) : e.skipped ? t("levelSkipped") : t("levelNew");
      b.addEventListener("click", () => navigate(`#/play/level/${l.id}`));
    }
    b.setAttribute("aria-label", t("levelAria", { id: l.id, name: l.name[i18n.lang], state }));
    li.appendChild(b);
    grid.appendChild(li);
  }
}

$("btn-levels-back").addEventListener("click", () => goBack("#/"));

/** The level picker's window onto the chosen world, drawn at the moment's ambient time. */
function drawWorldArt() {
  worldArt.set(WORLDS[pickedWorld].key, dark, calm);
  worldArt.layout();
  worldArt.draw(ambientT);
}

// ---- daily calendar

function openCalendar() {
  calMonth = monthOf(today());
  delete $("cal-grid").dataset.dir;
  renderCalendar();
  openDialog($("dlg-calendar"));
  // The daily level's own sky across the top of the sheet, painted once.
  calArt.set("daily", dark, calm);
  calArt.layout();
  calArt.draw(0);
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
  // Weekday names, Monday first.
  for (let i = 0; i < 7; i++) {
    const h = document.createElement("span");
    h.className = "cal-head";
    h.setAttribute("aria-hidden", "true");
    h.textContent = dateText(addDays("2026-11-30", i), { weekday: "narrow" });
    grid.appendChild(h);
  }
  for (let i = 0; i < weekday(first); i++) grid.appendChild(document.createElement("span"));
  let order = 0;
  for (let day = first; monthOf(day) === calMonth; day = addDays(day, 1)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cal-day";
    b.style.setProperty("--i", String(order++));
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
        ? `${t("calCleared")}, ${t("starsOf", { n: e.stars })}`
        : e
          ? t("calPlayed")
          : t("dailyNew");
    b.setAttribute("aria-label", t("calDayAria", { date: longDate(day), state }));
    b.addEventListener("click", () => {
      if (future) notice("cal-notice", t("calFuture"));
      else if (old) notice("cal-notice", t("calTooOld"));
      else {
        closeDialog($("dlg-calendar"));
        navigate(day === now ? "#/play/daily" : `#/play/daily/${day}`);
      }
    });
    grid.appendChild(b);
  }
  const st = P.dailyStreaks(daily, now);
  $("cal-streak").textContent = st.current ? tn("streak", st.current) : "";
}

$("cal-prev").addEventListener("click", () => {
  calMonth = shiftMonth(calMonth, -1);
  $("cal-grid").dataset.dir = "prev";
  renderCalendar();
});
$("cal-next").addEventListener("click", () => {
  calMonth = shiftMonth(calMonth, 1);
  $("cal-grid").dataset.dir = "next";
  renderCalendar();
});
$("cal-done").addEventListener("click", () => closeDialog($("dlg-calendar")));

// ---- play: sessions

function newSeed() {
  return (Math.random() * 4294967296) >>> 0;
}

/** The options of a game: the level's or day's field, or an endless run's seed. */
function optionsFor(mode, key) {
  if (mode === "level") return { mode, def: levelById(key.id) };
  if (mode === "daily") return { mode, def: makeDaily(key.day, weekday(key.day)) };
  return { mode, seed: key.seed };
}

function tintFor(mode, key) {
  if (mode === "daily") return "daily";
  if (mode === "endless") return "endless";
  return worldOf(levelById(key.id)).key;
}

function openPlay(r) {
  if (session && session.hash === location.hash && !session.done) {
    fitArena();
    return;
  }
  let key;
  let snap = null;
  if (r.mode === "level") {
    const s = saved.level;
    key = { id: r.id };
    if (s && s.id === r.id && s.snap) snap = s.snap;
    pickedWorld = levelById(r.id).world;
  } else if (r.mode === "daily") {
    const s = saved.daily;
    key = { day: r.day };
    if (s && s.day === r.day && s.snap) snap = s.snap;
  } else {
    const s = saved.endless;
    if (s && s.snap && Number.isInteger(s.seed)) {
      key = { seed: s.seed };
      snap = s.snap;
    } else key = { seed: newSeed() };
  }
  // A result on screen when the page reloaded (the phone turned, or dark mode changed) is shown again; any other
  // visit starts the game.
  const last = saved.result;
  const reshow = firstRoute && !snap && last && last.hash === location.hash && Date.now() - last.at < 15 * 60000;
  startSession(r.mode, key, snap);
  if (reshow) {
    session.done = true;
    renderer.clearEffects();
    showResult(last.info);
  } else if (last) {
    saved.result = null;
    saveSaved();
  }
}

function startSession(mode, key, snap) {
  wake();
  const opts = optionsFor(mode, key);
  let game = snap ? G.restoreGame(opts, snap) : null;
  const resumed = Boolean(game);
  if (!game) game = G.createGame(opts);
  session = {
    mode,
    key,
    opts,
    game,
    hash: location.hash,
    from: history.state && history.state.from,
    paused: false,
    done: false,
    needsDraw: true,
    lastScore: -1,
    lastShots: -1,
    shown: game.score,
    lastShown: -1,
    angle: Math.PI / 2,
    hintDone: false,
    afterT: 0,
    after: null,
  };
  aim.active = false;
  renderer.clearEffects();
  renderer.setTint(tintFor(mode, key));
  showWorld(tintFor(mode, key));
  setHudTitle();
  fitArena();
  if (resumed) pauseGame(false);
  else {
    renderer.intro();
    showStartBanner();
  }
  updateHint();
}

function showStartBanner() {
  const s = session;
  if (s.mode === "level") {
    const l = levelById(s.key.id);
    renderer.showBanner(l.name[i18n.lang], t("bannerLevel", { id: l.id }));
  } else if (s.mode === "daily") renderer.showBanner(t("daily"), longDate(s.key.day));
  else renderer.showBanner(t("endless"), t("hudWave", { n: s.game.endless.wave }));
}

function setHudTitle() {
  const s = session;
  if (s.mode === "level") {
    // Keep the number together. The banner and pause card have room for the name.
    $("hud-title").textContent = t("hudLevel", { id: s.key.id.replace("-", "‑") });
    $("hud-sub").textContent = "";
  } else if (s.mode === "daily") {
    $("hud-title").textContent = t("daily");
    $("hud-sub").textContent = longDate(s.key.day);
  } else {
    $("hud-title").textContent = t("endless");
    $("hud-sub").textContent = t("hudWave", { n: s.game.endless.wave });
  }
  // Room for the score: six digits in a level or the daily level, seven in endless play, and a digit more than the
  // score has when it gets that far, so a growing score never moves the HUD.
  const digits = Math.max(s.mode === "endless" ? 7 : 6, String(Math.floor(s.game.score)).length + 1);
  const room = num(Number("8".repeat(digits)));
  if ($("hud-score-room").textContent !== room) {
    $("hud-score-room").textContent = room;
    if (route.name === "play") fitArena();
  }
  s.lastScore = -1;
  s.lastShots = -1;
  s.lastShown = -1;
}

/** Saves the game in play, to resume it later. */
function saveSession() {
  const s = session;
  if (!s || s.done) return;
  const snap = G.snapshot(s.game);
  if (s.mode === "level") saved.level = { id: s.key.id, snap };
  else if (s.mode === "daily") saved.daily = { day: s.key.day, snap };
  else saved.endless = { seed: s.key.seed, wave: s.game.endless.wave, snap };
  saveSaved(true);
}

function endSession(save) {
  if (!session) return;
  wake();
  if (save) saveSession();
  flushStats();
  session = null;
  aim.active = false;
  keys.clear();
}

function pauseGame(showDialog) {
  if (!session || session.done) return;
  session.paused = true;
  redraw();
  aim.active = false;
  saveSession();
  flushStats();
  if (showDialog !== false || !$("dlg-pause").open) {
    const title = $("hud-title").textContent;
    if (session.mode === "level") {
      const level = levelById(session.key.id);
      $("pause-sub").textContent = `${level.name[i18n.lang]} · ${title} · ${t(`world_${worldOf(level).key}`)}`;
    } else {
      $("pause-sub").textContent = `${title} · ${$("hud-sub").textContent}`;
    }
    $("pause-sound").checked = settings.sound;
    $("pause-vibration").checked = settings.vibration;
    $("pause-vibration-row").hidden = !canBuzz;
    pauseAction = null;
    openDialog($("dlg-pause"));
    $("pause-resume").focus();
  }
}

let pauseAction = null;

function resumeGame() {
  if (!session) return;
  session.paused = false;
  lastFrame = 0;
  wake();
  sound.unlock();
}

$("btn-pause").addEventListener("click", () => pauseGame(true));
$("pause-resume").addEventListener("click", () => {
  pauseAction = "resume";
  closeDialog($("dlg-pause"));
});
$("pause-restart").addEventListener("click", async () => {
  if (session && session.mode === "endless") {
    const ok = await confirmBox(t("newRunTitle"), t("newRunBody"), t("newRun"));
    if (!ok) return;
    finishRun();
  }
  pauseAction = "restart";
  closeDialog($("dlg-pause"));
});
$("pause-leave").addEventListener("click", () => {
  pauseAction = "leave";
  closeDialog($("dlg-pause"));
});
$("pause-sound").addEventListener("change", (e) => {
  settings.sound = e.target.checked;
  saveSettings();
});
$("pause-vibration").addEventListener("change", (e) => {
  settings.vibration = e.target.checked;
  saveSettings();
});
$("dlg-pause").addEventListener("close", () => {
  if ($("dlg-confirm").open) return;
  const action = pauseAction;
  pauseAction = null;
  if (!session || route.name !== "play") return;
  // Back (or Escape) closes the card without a choice: that plays on, as Resume does.
  if (action === "leave") leavePlay(false);
  else if (action === "restart") restartSession();
  else resumeGame();
});

function restartSession() {
  if (!session) return;
  const s = session;
  if (s.mode === "level") saved.level = null;
  else if (s.mode === "daily") saved.daily = null;
  else saved.endless = null;
  saveSaved(true);
  const key = s.mode === "endless" ? { seed: newSeed() } : s.key;
  session = null;
  startSession(s.mode, key, null);
  sound.unlock();
}

// ---- play: the field's size

let arenaRect = { left: 0, top: 0, width: H.W, height: H.H };

/**
 * Fits the field to the stage: at the start of a game and when the window really changes (the phone turned, split
 * screen, the text size). Nothing the game shows changes the HUD's size, so the field never moves during play.
 */
function fitArena() {
  const stage = $("stage");
  const hud = $("hud");
  const pad = 6;
  if (sideways()) {
    const play = $("screen-play");
    hud.style.width = "";
    const hw = Math.ceil(hud.getBoundingClientRect().width || 0);
    if (hw) hud.style.width = `${hw}px`;
    const h = stage.clientHeight || play.clientHeight;
    const room = Math.max(120, play.clientWidth - hw - 16);
    stage.style.width = `${Math.min(room, Math.floor(((h - pad * 2) * H.W) / H.H) + pad * 2)}px`;
  } else {
    hud.style.width = "";
    stage.style.width = "";
  }
  const sw = stage.clientWidth;
  const sh = stage.clientHeight;
  if (!sw || !sh) return;
  const scale = Math.min((sw - pad * 2) / H.W, (sh - pad * 2) / H.H);
  const w = Math.floor(H.W * scale);
  const h = Math.floor(H.H * scale);
  const left = Math.floor((sw - w) / 2);
  // The field sits at the top; what is left below it is room for the thumb's fine aim.
  const top = Math.max(pad, Math.min(Math.floor((sh - h) / 2), pad + 4));
  const canvas = $("field");
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sized = renderer.resize(w, h, dpr);
  const r = stage.getBoundingClientRect();
  arenaRect = { left: r.left + left, top: r.top + top, width: w, height: h };
  // The swap button lies over the waiting bubble: at least 48 px square.
  const k = w / H.W;
  const size = Math.max(48, Math.round(46 * k));
  const swap = $("btn-swap");
  swap.style.width = `${size}px`;
  swap.style.height = `${size}px`;
  swap.style.left = `${Math.round(left + H.NEXT_X * k - size / 2)}px`;
  swap.style.top = `${Math.round(top + H.NEXT_Y * k - size / 2)}px`;
  const hint = $("play-hint");
  hint.style.left = `${left + 12}px`;
  hint.style.width = `${Math.max(120, w - 24)}px`;
  hint.style.top = `${Math.round(top + (H.LINE_Y - 8) * k)}px`;
  if (!session) return;
  // A canvas sized anew is blank: draw it at once, before the screen shows it, rather than on the next frame.
  if (sized) drawArena(0);
  else redraw();
}

// ---- play: aiming and shooting

const playArea = $("screen-play");
const offLimits = (e) =>
  Boolean(e.target && typeof e.target.closest === "function" && e.target.closest(".hud, #btn-swap"));
const aim = { active: false, mode: "point", pointer: null, cancel: false, startX: 0, startAngle: 0, moved: false };
/** The aim as the finger held it: a shot flies along the line the player saw, not where the lifting finger slid. */
const steady = createSteady();
let hover = false;
let keyAimUntil = 0;
const keys = new Set();

function playing() {
  return session && !session.paused && !session.done && !anyDialogOpen();
}

function toArena(e) {
  const k = H.W / Math.max(1, arenaRect.width);
  return { x: (e.clientX - arenaRect.left) * k, y: (e.clientY - arenaRect.top) * k };
}

function angleTo(p) {
  return H.clampAngle(Math.atan2(H.SHOOT_Y - p.y, p.x - H.SHOOT_X));
}

/** Above this line a touch points the aim; below it, a sideways drag turns it finely. */
const POINT_ABOVE = H.SHOOT_Y - H.R * 1.6;

function shoot() {
  const s = session;
  if (!playing() || !s || s.game.phase !== "play") return;
  wake();
  sound.unlock();
  if (G.fire(s.game, s.angle)) {
    s.hintDone = true;
    buzz("light");
  }
  updateHint();
}

function swapBubbles() {
  if (!playing() || session.game.phase !== "play") return;
  wake();
  sound.unlock();
  if (G.swap(session.game)) buzz("light");
}

playArea.addEventListener("pointerdown", (e) => {
  // A tap skips: the wait before a result shows it now, and the field's effects stop dawdling.
  if (session && session.done && session.after && !anyDialogOpen()) {
    const fn = session.after;
    session.after = null;
    fn();
    return;
  }
  if (!playing() || offLimits(e)) return;
  if (aim.active && e.pointerId !== aim.pointer) return;
  renderer.skip();
  stir();
  inputKind = e.pointerType === "mouse" ? "mouse" : "touch";
  const p = toArena(e);
  aim.active = true;
  aim.pointer = e.pointerId;
  aim.cancel = false;
  aim.moved = false;
  if (p.y < POINT_ABOVE) {
    aim.mode = "point";
    session.angle = angleTo(p);
  } else {
    aim.mode = "fine";
    aim.startX = e.clientX;
    aim.startAngle = session.angle;
  }
  steady.start(e.timeStamp, session.angle);
  session.hintDone = true;
  try {
    playArea.setPointerCapture(e.pointerId);
  } catch (err) {
    // the pointer is gone already
  }
  updateHint();
  e.preventDefault();
});

playArea.addEventListener("pointermove", (e) => {
  if (!playing()) return;
  wake();
  if (!aim.active) {
    // A mouse aims as it hovers above the launcher; a click shoots.
    if (e.pointerType === "mouse" && !offLimits(e)) {
      const p = toArena(e);
      hover = p.y < POINT_ABOVE && p.y > 0 && p.x > 0 && p.x < H.W;
      if (hover) session.angle = angleTo(p);
    }
    return;
  }
  if (e.pointerId !== aim.pointer) return;
  const p = toArena(e);
  if (aim.mode === "point") {
    const cancel = p.y > H.SHOOT_Y - 2;
    if (!cancel) session.angle = angleTo(p);
    if (cancel !== aim.cancel) {
      aim.cancel = cancel;
      updateHint();
    }
  } else {
    const dx = (e.clientX - aim.startX) * (H.W / Math.max(1, arenaRect.width));
    if (Math.abs(dx) > 3) aim.moved = true;
    session.angle = H.clampAngle(aim.startAngle - dx * FINE);
  }
  steady.add(e.timeStamp, session.angle);
});

function endPointer(e) {
  if (!aim.active || e.pointerId !== aim.pointer) return;
  wake();
  const fire = e.type === "pointerup" && !aim.cancel && (aim.mode === "point" || aim.moved);
  aim.active = false;
  aim.pointer = null;
  aim.cancel = false;
  if (fire) {
    session.angle = steady.settle(e.timeStamp) ?? session.angle;
    shoot();
  } else updateHint();
}
playArea.addEventListener("pointerup", endPointer);
playArea.addEventListener("pointercancel", endPointer);
playArea.addEventListener("pointerleave", (e) => {
  if (e.pointerType !== "mouse") return;
  hover = false;
  wake();
});
playArea.addEventListener("contextmenu", (e) => e.preventDefault());
$("btn-swap").addEventListener("click", swapBubbles);

window.addEventListener("keydown", (e) => {
  if (route.name !== "play" || !session || e.ctrlKey || e.metaKey || e.altKey) return;
  if (anyDialogOpen()) return;
  const k = e.key;
  if (k === "ArrowLeft" || k === "ArrowRight") {
    keys.add(k);
    wake();
    inputKind = "keys";
    keyAimUntil = performance.now() + 2500;
    session.hintDone = true;
    updateHint();
    e.preventDefault();
  } else if (k === " " || k === "Enter" || k === "ArrowUp") {
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest(".hud")) return;
    inputKind = "keys";
    shoot();
    e.preventDefault();
  } else if (k === "s" || k === "S" || k === "x" || k === "X") {
    swapBubbles();
    e.preventDefault();
  } else if (k === "p" || k === "P" || k === "Escape") {
    pauseGame(true);
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key));

function aimByKeys(dt) {
  if (!keys.size) return;
  const dir = (keys.has("ArrowLeft") ? 1 : 0) - (keys.has("ArrowRight") ? 1 : 0);
  if (dir) {
    session.angle = H.clampAngle(session.angle + dir * 1.1 * dt);
    keyAimUntil = performance.now() + 2500;
  }
}

/** The line over the launcher: the first-start hint until the first touch, then what the finger is doing. */
function updateHint() {
  const el = $("play-hint");
  const s = session;
  let text = "";
  if (s && !s.done && s.game.phase === "play") {
    if (aim.active && aim.cancel) text = t("hintCancel");
    else if (aim.active && aim.mode === "fine") text = t("hintFine");
    else if (!aim.active && !s.hintDone && s.game.shots === 0 && stats.shots < 40 && !renderer.bannerVisible()) {
      text = t(inputKind === "mouse" ? "hintMouse" : inputKind === "keys" ? "hintKeys" : "hintTouch");
    }
  }
  el.textContent = text;
  el.hidden = !text;
}

// Sound may start only from a completed tap.
for (const type of ["pointerup", "touchend", "click", "keydown"]) {
  window.addEventListener(type, () => sound.unlock(), { capture: true, passive: true });
}

// ---- play: the loop
//
// The loop runs only while something moves: ambient motion in its window after a touch (the start screen's picture,
// the level picker's window, the field's backdrop), a shot in the air, bubbles popping or falling, a finger aiming, a
// pulsing warning, a score counting up or the wait before a result. Once the scene holds still it stops asking for
// frames, so the phone draws nothing; input and every change to what is shown wake it again (wake()).

let lastFrame = 0;
let heroT = 0;
let frameId = 0; // the animation frame asked for; 0 while the loop is stopped
let woken = false; // wake() was called during the current frame, so the loop looks once more
let stillSince = 0; // when the loop stopped with a game in play: that time still counts as time played

/** Starts the loop when it has stopped. */
function wake() {
  if (stillSince) {
    // At most ten minutes: a page the phone froze without telling it is not play.
    countPlayTime(Math.min(600, (performance.now() - stillSince) / 1000));
    stillSince = 0;
  }
  woken = true;
  if (!frameId) frameId = requestAnimationFrame(frame);
}

/** Draws the field again on the next frame (a new look, size or state). */
function redraw() {
  if (session) session.needsDraw = true;
  wake();
}

function countPlayTime(seconds) {
  secondsCarry += seconds;
  if (secondsCarry >= 1) {
    stats.seconds += Math.floor(secondsCarry);
    secondsCarry -= Math.floor(secondsCarry);
    statsDirty = true;
  }
}

function frame(now) {
  // Asked for first, so a fault in one frame never stops the loop; given back below when nothing moves.
  frameId = requestAnimationFrame(frame);
  woken = false;
  let dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
  lastFrame = now;
  if (dt > 0.1 || dt <= 0) dt = 1 / 60;

  let moving = false;
  // The ambient window is kept in performance.now()'s time (stir() sets it), not the frame's.
  const rate = ambientNow(performance.now());
  ambientT += dt * rate;
  // The start screen's picture plays while ambient motion runs, and finishes the shot it is playing.
  if (route.name === "home" && !document.hidden && (rate > 0 || !hero.resting(heroT))) {
    moving = true;
    heroT += dt;
    hero.draw(heroT, ambientT);
  }
  if (route.name === "levels" && rate > 0) {
    moving = true;
    worldArt.draw(ambientT);
  }
  if (route.name === "play" && session && playFrame(now, dt, rate)) moving = true;
  if (moving || woken) return;
  // Nothing moves: no more frames until input or a change wakes the loop.
  cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrame = 0;
  if (playing()) stillSince = performance.now();
  flushStats();
}

/** The score in the HUD counts up to the game's score; true while it still counts. */
function rollScore(dt) {
  const s = session;
  const target = s.game.score;
  if (s.shown === target) return false;
  const next = s.shown + (target - s.shown) * Math.min(1, dt * 9);
  s.shown = calm || Math.abs(target - next) < 1 ? target : next;
  return s.shown !== target;
}

/** One frame of the game in play; true while anything on the field still moves. */
function playFrame(now, dt, rate) {
  const s = session;
  const g = s.game;
  const running = playing();
  if (running) {
    aimByKeys(dt);
    G.update(g, dt);
    countPlayTime(dt);
  }
  handleEvents(G.drainEvents(g));
  if (!s.done) checkEnd();
  if (s.after) {
    s.afterT -= dt;
    if (s.afterT <= 0) {
      const fn = s.after;
      s.after = null;
      fn();
    }
  }
  // Another game (or none) after the wait: the next frame takes it from there.
  if (session !== s) return true;
  const aiming = aimShown();
  const rolling = rollScore(dt);
  // Drawn while the game runs and while a finished game's last effects play out; paused, the picture holds still.
  if (running || s.needsDraw || (s.done && renderer.busy())) drawArena(running || s.done ? dt : 0, aiming);
  updateHud();
  if (statsDirty && now - lastStatsSave > 4000) flushStats();
  if (s.after) return true;
  if (!running) return (s.done && renderer.busy()) || rolling;
  // In play: a shot in the air, the aim line's moving dots, held arrow keys, effects, a pulsing warning, the score
  // counting up, or the backdrop in its ambient window.
  return Boolean(g.flight) || aiming || keys.size > 0 || renderer.busy() || renderer.pulsing(g) || rolling || rate > 0;
}

/** Whether the aim line shows: a finger or the mouse aiming, or the arrow keys a moment ago. */
function aimShown() {
  const keyAim = inputKind === "keys" && performance.now() < keyAimUntil;
  return Boolean(playing() && (aim.active || hover || keyAim));
}

/** Draws the field of the game in play, `dt` seconds on from the last frame. */
function drawArena(dt, aiming = aimShown()) {
  const s = session;
  const banner = renderer.bannerVisible();
  renderer.draw(s.game, dt, {
    angle: s.angle,
    aiming,
    cancel: aim.active && aim.cancel,
    fullGuide: settings.aim,
    font: uiFont,
    fontScale: Math.min(1.5, textScale),
    ambient: ambientT,
  });
  // Long hints can cover the level banner on a short field.
  if (banner && !renderer.bannerVisible() && !s.hintDone) updateHint();
  s.needsDraw = false;
}

let lastStatsSave = 0;
function flushStats() {
  if (!statsDirty) return;
  store.set("stats", stats);
  statsDirty = false;
  lastStatsSave = performance.now();
}

const KIND_NAME = (k) =>
  k === PRISM
    ? t("special_prism")
    : k === RIPPLE
      ? t("special_ripple")
      : k === PEBBLE
        ? t("special_pebble")
        : k === SPARK
          ? t("special_spark")
          : t(`colour_${k}`);

const labels = {
  award: (kind) => t(kind === PRISM ? "award_prism" : "award_ripple"),
  run: (mult) => t("runFloat", { mult: new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(mult) }),
  bonus: (points) => `+${num(points)}`,
};

// The renderer's own sounds: a falling cluster knocking on a wall, the shots left splashing down after a clear.
renderer.setSounder((name, data) => {
  if (settings.sound) sound.play(name, data);
});

function say(text) {
  const el = $("play-sr");
  el.textContent = "";
  window.setTimeout(() => {
    el.textContent = text;
  }, 30);
}

function handleEvents(events) {
  if (!events.length) return;
  const g = session.game;
  let popped = 0;
  let dropped = 0;
  for (const ev of events) {
    renderer.event(ev, g, labels);
    if (settings.sound) {
      if (ev.type === "pop") {
        sound.play("pop", ev);
        if (ev.bursts.length) sound.play("spark");
        if (ev.ripple) sound.play("ripple");
      } else if (ev.type === "land") {
        if (!ev.popped && !ev.fell) sound.play("miss");
        if (ev.popped + ev.fell >= BIG) sound.play("big", { n: ev.popped + ev.fell });
      } else sound.play(ev.type, ev);
    }
    switch (ev.type) {
      case "land":
        if (ev.popped + ev.fell >= BIG) buzz("heavy", true);
        break;
      case "shoot":
        stats.shots += 1;
        statsDirty = true;
        break;
      case "pop":
        popped += ev.cells.length;
        stats.popped += ev.cells.length;
        stats.bestRun = Math.max(stats.bestRun, ev.streak || 0);
        statsDirty = true;
        // Vibration grows with the pop.
        buzz(
          ev.cells.length >= BIG ? "heavy" : ev.bursts.length || ev.ripple || ev.cells.length >= 5 ? "medium" : "light",
        );
        break;
      case "fall":
        dropped += ev.cells.length;
        stats.dropped += ev.cells.length;
        stats.bestDrop = Math.max(stats.bestDrop, ev.cells.length);
        statsDirty = true;
        if (ev.cells.length >= 6) buzz("medium", true);
        break;
      case "ceiling":
        buzz("medium", true);
        say(t("ceilingDown"));
        break;
      case "wave":
        renderer.showBanner(t("newWave", { n: ev.wave }), t("endless"));
        $("hud-sub").textContent = t("hudWave", { n: ev.wave });
        say(t("newWave", { n: ev.wave }));
        break;
      case "refill":
        renderer.showBanner(t("refill", { score: num(ev.bonus) }), t("endless"));
        buzz("success", true);
        break;
      case "award":
        stats.specials += 1;
        statsDirty = true;
        buzz("success", true);
        say(t(ev.kind === PRISM ? "award_prism" : "award_ripple"));
        break;
      case "clear":
        buzz("success", true);
        break;
      case "over":
        buzz("error", true);
        break;
      default:
        break;
    }
  }
  if (popped || dropped) {
    say([popped ? tn("poppedSay", popped) : "", dropped ? tn("droppedSay", dropped) : ""].filter(Boolean).join(", "));
  }
}

function updateHud() {
  const s = session;
  if (!s) return;
  const g = s.game;
  if (g.score !== s.lastScore) {
    $("hud-score").setAttribute("aria-label", `${t("score")} ${num(g.score)}`);
    const el = $("hud-score");
    if (s.lastScore >= 0 && g.score > s.lastScore && !calm && typeof el.animate === "function") {
      el.animate([{ transform: "scale(1.22)" }, { transform: "scale(1)" }], {
        duration: 320,
        easing: "cubic-bezier(0.2, 1.5, 0.4, 1)",
      });
    }
    s.lastScore = g.score;
  }
  const shown = Math.round(s.shown);
  if (shown !== s.lastShown) {
    $("hud-score").textContent = num(shown);
    s.lastShown = shown;
  }
  const left = G.shotsLeft(g);
  if (left !== s.lastShots) {
    $("hud-shots").textContent = g.mode === "endless" ? "" : tn("hudShots", left);
    $("hud-shots").classList.toggle("low", left <= 3);
    s.lastShots = left;
    const swap = $("btn-swap");
    swap.setAttribute(
      "aria-label",
      `${t("swap")}. ${t("readyAria", { kind: KIND_NAME(g.queue[0]), next: KIND_NAME(g.queue[1]) })}`,
    );
  }
}

// ---- play: the end of a level, a daily level or a run

function checkEnd() {
  const s = session;
  const g = s.game;
  if (g.phase === "clear") {
    s.done = true;
    levelCleared();
  } else if (g.phase === "over") {
    s.done = true;
    gameOver();
  }
}

function later(seconds, fn) {
  session.after = fn;
  session.afterT = calm ? Math.min(seconds, 0.5) : seconds;
}

function levelCleared() {
  const s = session;
  const g = s.game;
  const stars = g.starsWon;
  stats.games += 1;
  statsDirty = true;
  let info;
  const figures = [
    ["resultScore", g.score],
    ["resultShots", G.shotsLeft(g)],
  ];
  if (s.mode === "level") {
    const change = P.recordClear(progress, s.key.id, stars, g.score, settings.openAll);
    saved.level = null;
    const e = P.levelEntry(progress, s.key.id);
    const next = nextLevel(s.key.id);
    let note = "";
    if (change.worldOpened && next) note = t("worldNext", { world: t(`world_${worldOf(next).key}`) });
    else if (P.clearedCount(progress) === LEVELS.length) note = t("allDone");
    info = {
      kind: "clear",
      title: t("clearTitle"),
      stars,
      figures: figures.concat([["resultBest", e.best]]),
      best: change.newBest,
      note: note || (stars < 3 ? t("starRule") : ""),
      next: next && P.isOpen(progress, next.id, settings.openAll) ? next.id : null,
    };
  } else {
    const day = s.key.day;
    const change = P.recordDaily(daily, day, g.score, true, stars);
    saved.daily = null;
    const st = P.dailyStreaks(daily, today());
    info = {
      kind: "dailyClear",
      title: t("dailyClearTitle"),
      stars,
      figures: figures.concat([["resultBest", daily.days[day].best]]),
      best: change.newBest,
      note: st.current ? tn("streak", st.current) : "",
    };
  }
  saveAll();
  saved.result = { hash: s.hash, at: Date.now(), info };
  saveSaved(true);
  say(info.title);
  later(1.3, () => showResult(info));
}

function gameOver() {
  const s = session;
  const g = s.game;
  stats.games += 1;
  statsDirty = true;
  const why = g.reason === "shots" ? t("overShots") : t("overLine");
  const left = tn("bubblesLeft", countLeft(g));
  let info;
  if (s.mode === "level") {
    const fails = P.recordFail(progress, s.key.id, g.score);
    saved.level = null;
    const next = nextLevel(s.key.id);
    info = {
      kind: "over",
      title: t("overTitle"),
      stars: null,
      figures: [["resultScore", g.score]],
      note: `${why} ${left}`,
      canSkip: fails >= 2 && next && !P.isOpen(progress, next.id, settings.openAll) ? next.id : null,
    };
  } else if (s.mode === "daily") {
    P.recordDaily(daily, s.key.day, g.score, false, 0);
    saved.daily = null;
    info = {
      kind: "dailyOver",
      title: t("overTitle"),
      stars: null,
      figures: [["resultScore", g.score]],
      note: `${why} ${left}`,
    };
  } else {
    const change = finishRun();
    info = {
      kind: "runOver",
      title: t("runOverTitle"),
      stars: null,
      figures: [
        ["resultScore", g.score],
        ["waveReached", g.endless.wave],
        ["resultBest", endless.best],
      ],
      best: change.newBest,
      note: why,
    };
  }
  saveAll();
  saved.result = { hash: s.hash, at: Date.now(), info };
  saveSaved(true);
  say(info.title);
  // A lost game is quick to try again: the field sags, and the card follows soon.
  later(0.9, () => showResult(info));
}

function countLeft(g) {
  let n = 0;
  for (const row of g.rows) for (const k of row) if (k !== null) n++;
  return n;
}

/** Ends the endless run in play and records it. */
function finishRun() {
  const s = session;
  if (!s || s.mode !== "endless") return { newBest: false };
  const change = P.recordRun(endless, s.game.score, s.game.endless.wave);
  saved.endless = null;
  saveAll();
  saveSaved(true);
  return change;
}

let resultCancel = null;
let resultChosen = false;
let resultAnim = null; // the count of the result's figures: { start, figs, timers, id }

/** Counts the result's figures up and plays its stars' sounds as they arrive; a tap ends it (finishResult). */
function animateResult(figs, stars) {
  finishResult();
  if (calm) {
    if (settings.sound && stars) sound.play("star", { n: stars - 1 });
    return;
  }
  const timers = [];
  if (settings.sound) {
    for (let k = 0; k < stars; k++)
      timers.push(window.setTimeout(() => sound.play("star", { n: k }), STAR_AT[k] * 1000));
  }
  for (const [el] of figs) el.textContent = num(0);
  // Timed by the frames' own clock, from the first frame on.
  const a = { start: null, figs, timers, id: 0, ticked: 0 };
  const tick = (now) => {
    if (resultAnim !== a) return;
    if (a.start === null) a.start = now;
    const tt = (now - a.start) / 1000 - COUNT_FROM;
    let done = true;
    for (const [el, value] of a.figs) {
      const v = countAt(value, tt);
      el.textContent = num(v);
      if (v !== value) done = false;
    }
    if (!done && settings.sound && tt > 0 && now - a.ticked > 55) {
      sound.play("tick");
      a.ticked = now;
    }
    if (done) resultAnim = null;
    else a.id = requestAnimationFrame(tick);
  };
  resultAnim = a;
  a.id = requestAnimationFrame(tick);
}

/** Shows the result's end at once: every figure, every star. */
function finishResult() {
  const a = resultAnim;
  if (!a) return;
  resultAnim = null;
  cancelAnimationFrame(a.id);
  a.timers.forEach((id) => window.clearTimeout(id));
  for (const [el, value] of a.figs) el.textContent = num(value);
  $("dlg-result").classList.add("skip");
}

$("dlg-result").addEventListener("pointerdown", finishResult);

function showResult(info) {
  const s = session;
  if (!s) return;
  const dlg = $("dlg-result");
  dlg.classList.remove("skip");
  dlg.classList.toggle("win", Boolean(info.stars));
  dlg.classList.toggle("lose", !info.stars && info.kind !== "runOver");
  $("result-title").textContent = info.title;
  const stars = $("result-stars");
  stars.textContent = "";
  stars.removeAttribute("aria-label");
  if (info.stars) {
    for (let k = 0; k < 3; k++) {
      // Each star in a slot of its own, which bursts with light as the star lands (css/app.css).
      const slot = document.createElement("span");
      slot.className = k < info.stars ? "star on" : "star";
      slot.style.setProperty("--d", `${STAR_AT[k]}s`);
      slot.appendChild(svgIcon("i-star", "ico"));
      stars.appendChild(slot);
    }
    stars.setAttribute("aria-label", t("starsEarned", { n: info.stars }));
  }
  const figs = $("result-figures");
  figs.textContent = "";
  const counted = [];
  for (const [label, value] of info.figures) {
    const div = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = t(label);
    const dd = document.createElement("dd");
    dd.textContent = num(value);
    div.append(dt, dd);
    figs.appendChild(div);
    counted.push([dd, value]);
  }
  animateResult(counted, info.stars || 0);
  $("result-best").hidden = !info.best;
  $("result-best").textContent = t("newBest");
  $("result-note").textContent = info.note || "";
  const main = $("result-main");
  const second = $("result-second");
  const third = $("result-third");
  const set = (btn, label, action) => {
    btn.hidden = !label;
    btn.textContent = label || "";
    btn.onclick = action || null;
  };
  resultCancel = () => leavePlay(s.mode === "level");
  if (info.kind === "clear") {
    if (info.next) set(main, t("nextLevel"), () => startOther(`#/play/level/${info.next}`));
    else set(main, t("toLevels"), () => closeResultThen(() => leavePlay(true)));
    set(second, t("playAgain"), () => closeResultThen(restartSession));
    set(third, info.next ? t("toLevels") : "", () => closeResultThen(() => leavePlay(true)));
  } else if (info.kind === "over") {
    set(main, t("tryAgain"), () => closeResultThen(restartSession));
    if (info.canSkip) {
      set(second, t("skipLevel"), () => {
        P.recordSkip(progress, s.key.id);
        saveAll();
        startOther(`#/play/level/${info.canSkip}`);
      });
      set(third, t("toLevels"), () => closeResultThen(() => leavePlay(true)));
    } else {
      set(second, t("toLevels"), () => closeResultThen(() => leavePlay(true)));
      set(third, "", null);
    }
  } else if (info.kind === "dailyClear") {
    set(main, t("home"), () => closeResultThen(() => leavePlay(false)));
    set(second, t("playAgain"), () => closeResultThen(restartSession));
    set(third, "", null);
  } else if (info.kind === "dailyOver") {
    set(main, t("tryAgain"), () => closeResultThen(restartSession));
    set(second, t("home"), () => closeResultThen(() => leavePlay(false)));
    set(third, "", null);
  } else {
    set(main, t("newRun"), () => closeResultThen(restartSession));
    set(second, t("home"), () => closeResultThen(() => leavePlay(false)));
    set(third, "", null);
  }
  resultChosen = false;
  openDialog($("dlg-result"));
  main.focus();
}

function closeResultThen(fn) {
  finishResult();
  resultChosen = true;
  saved.result = null;
  saveSaved();
  closeDialog($("dlg-result"));
  fn();
}

/** Plays another level from the result: it takes the place of this one, so Back still leads to the picker. */
function startOther(hash) {
  finishResult();
  resultChosen = true;
  saved.result = null;
  closeDialog($("dlg-result"));
  session = null;
  history.replaceState(history.state, "", hash);
  shownHash = location.hash;
  route = parseRoute(hash);
  openPlay(route);
  sound.unlock();
}

$("dlg-result").addEventListener("close", () => {
  if (resultChosen) return;
  // Back (or Escape) on a result: leave as its last button would.
  saved.result = null;
  saveSaved();
  if (session && route.name === "play" && resultCancel) resultCancel();
});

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
    ["stLevels", `${num(P.clearedCount(progress))} / ${num(LEVELS.length)}`],
    ["stStars", `${num(P.starsTotal(progress))} / ${num(P.MAX_STARS)}`],
    ["stPopped", num(stats.popped)],
    ["stDropped", num(stats.dropped)],
    ["stBestDrop", num(stats.bestDrop)],
    ["stBestRun", num(stats.bestRun)],
    ["stShots", num(stats.shots)],
    ["stSpecials", num(stats.specials)],
    ["stGames", num(stats.games)],
    ["stTime", minutesText(stats.seconds)],
    ["stDaily", num(st.total)],
    ["stStreak", t("stStreakValue", { current: st.current, longest: st.longest })],
    ["stEndless", t("stEndlessValue", { score: num(endless.best), wave: endless.bestWave })],
  ];
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = t(k);
    const dd = document.createElement("dd");
    dd.textContent = v;
    list.append(dt, dd);
  }
  const ws = $("world-stats");
  ws.textContent = "";
  WORLDS.forEach((w, i) => {
    const row = document.createElement("div");
    row.className = "wstat";
    row.style.setProperty("--g", WORLD_LOOK[w.key].bar);
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = t(`world_${w.key}`);
    const sw = document.createElement("span");
    sw.className = "swatch";
    const bar = document.createElement("span");
    bar.className = "bar";
    const fill = document.createElement("b");
    const n = P.worldStars(progress, i);
    fill.style.width = `${(n / P.WORLD_STARS) * 100}%`;
    bar.appendChild(fill);
    const count = document.createElement("span");
    count.className = "num";
    count.textContent = `${n}/${P.WORLD_STARS}`;
    row.append(label, sw, bar, count);
    ws.appendChild(row);
  });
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
  $("opt-aim").checked = settings.aim;
  $("opt-marks").checked = settings.marks;
  $("opt-open").checked = settings.openAll;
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
    sound.play("award");
  }
});
$("opt-vibration").addEventListener("change", (e) => {
  settings.vibration = e.target.checked;
  saveSettings();
  if (settings.vibration) buzz("medium", true);
});
$("opt-aim").addEventListener("change", (e) => {
  settings.aim = e.target.checked;
  saveSettings();
});
$("opt-marks").addEventListener("change", (e) => {
  settings.marks = e.target.checked;
  saveSettings();
  buildLegends();
});
$("opt-open").addEventListener("change", (e) => {
  settings.openAll = e.target.checked;
  saveSettings();
  rerender();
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
  progress = P.normProgress(null);
  daily = P.normDaily(null);
  endless = P.normEndless(null);
  stats = P.normStats(null);
  saved = {};
  saveAll();
  saveSaved(true);
  closeDialog($("dlg-settings"));
  rerender();
  notice(route.name === "levels" ? "levels-notice" : "home-notice", t("erased"));
});

function rerender() {
  if (route.name === "home") renderHome();
  else if (route.name === "levels") renderLevels();
  else if (session) {
    setHudTitle();
    updateHint();
  }
}

// ---- how to play

function openHelp() {
  openDialog($("dlg-help"));
}
$("help-done").addEventListener("click", () => closeDialog($("dlg-help")));

/** The pictures of every colour and special bubble in How to play, painted by the game's own code. */
function buildLegends() {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const pic = (kind) => {
    const c = document.createElement("canvas");
    c.width = Math.round(40 * dpr);
    c.height = Math.round(40 * dpr);
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.translate(c.width / 2, c.height / 2);
      paintBubble(ctx, kind, 17 * dpr, settings.marks);
    }
    c.setAttribute("aria-hidden", "true");
    return c;
  };
  const lc = $("legend-colours");
  lc.textContent = "";
  COLOURS.forEach((c, k) => {
    const li = document.createElement("li");
    const p = document.createElement("span");
    p.textContent = t("markLine", { colour: t(`colour_${k}`), mark: t(`mark_${c.mark}`) });
    li.append(pic(k), p);
    lc.appendChild(li);
  });
  const ls = $("legend-specials");
  ls.textContent = "";
  for (const [kind, key] of [
    [PEBBLE, "pebble"],
    [SPARK, "spark"],
    [PRISM, "prism"],
    [RIPPLE, "ripple"],
  ]) {
    const li = document.createElement("li");
    const p = document.createElement("span");
    const b = document.createElement("b");
    b.textContent = `${t(`special_${key}`)}: `;
    p.append(b, document.createTextNode(t(`specialAbout_${key}`)));
    li.append(pic(kind), p);
    ls.appendChild(li);
  }
}

// ---- life cycle: the phone's pause, a hidden page, rotation

function onBackground() {
  if (session && !session.done && !session.paused) pauseGame(true);
  else saveSession();
  flushStats();
  store.flush();
  sound.suspend();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) onBackground();
  else {
    sound.resume();
    lastFrame = 0;
    if (route.name === "home") {
      renderHome();
      stir();
    }
    redraw();
  }
});
window.addEventListener("pagehide", () => {
  saveSession();
  flushStats();
  store.flush();
});
// Going back fires both popstate and hashchange; the screen changes once.
window.addEventListener("popstate", () => {
  if (location.hash !== shownHash) onRoute();
});
window.addEventListener("hashchange", () => {
  if (location.hash !== shownHash) onRoute();
});

function onResize() {
  measureTextScale();
  if (route.name === "home") renderHome();
  if (route.name === "play") fitArena();
}
if (typeof ResizeObserver === "function") {
  new ResizeObserver(() => {
    if (route.name === "play") fitArena();
  }).observe($("stage"));
  new ResizeObserver(() => {
    if (route.name === "home") {
      hero.layout();
      hero.draw(heroT, ambientT);
    }
  }).observe($("hero"));
  new ResizeObserver(() => {
    if (route.name === "levels") drawWorldArt();
  }).observe($("world-art"));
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
  progress = P.normProgress(store.get("progress"));
  daily = P.normDaily(store.get("daily"));
  endless = P.normEndless(store.get("endless"));
  stats = P.normStats(store.get("stats"));
  const s = store.get("saved");
  saved =
    s && typeof s === "object"
      ? { level: s.level || null, daily: s.daily || null, endless: s.endless || null, result: s.result || null }
      : {};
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
          redraw();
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
  if (!history.state) history.replaceState({ d: 0 }, "", location.hash || "#/");
  onRoute();
  wake();
}

start();
