// Air Hockey: the page. It shows the start screen (who plays, the match, the table) and the play screen, runs the
// match in fixed steps, turns its events into pictures, sound and vibration, and keeps settings, statistics and a
// match in progress.
//
// Screens are hash routes, kept by js/ui/backstack.mjs so Back works as people expect:
//   #/       the start screen (Back there leaves the app)
//   #/play   a match
// Back during a match pauses it; Back again plays on. The pause card's Leave keeps the match for later.
//
// Two players: each touch belongs to the half of the table it started in, and moves that half's mallet until it
// lifts, so both mallets move at once. Against the computer, or in practice, any touch moves the player's mallet.
// The table is never scaled or turned by an animation, so the mallet is always under the finger.
//
// Motion (js/ui/motion.mjs): the draw loop runs while anything moves and stops when the table holds still, the
// match is paused or the page is hidden. The start screen's table, where two computers play, moves only for a few
// seconds after a touch. A goal jolts the table, sprays ice, flips the score and replays in slow motion; a tap
// skips it, and calm effects leave all of that out.
//
// Saved values (Zapli's own store, with a copy in localStorage; js/core/store.mjs): settings, stats, saved (a match
// in progress).

import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { hashText } from "./core/rng.mjs";
import { STRINGS } from "./ui/strings.mjs";
import * as R from "./ui/records.mjs";
import { createBackstack } from "./ui/backstack.mjs";
import * as M from "./game/match.mjs";
import { MID, PUCK_R, TABLES, tableByKey } from "./game/table.mjs";
import { createRenderer } from "./render/renderer.mjs";
import { railSound } from "./render/art.mjs";
import { createSound } from "./audio/sound.mjs";
import {
  AMBIENT_MS,
  ambientRate,
  GOAL_BEAT,
  REPLAY_TIME,
  REPLAY_HOLD,
  SHAKE_PX,
  CALM_GOAL,
  FLIP_MS,
  SUDDEN_MS,
  SERVE_MS,
  CALLOUT_OUT_MS,
  shakeAt,
  replayAt,
} from "./ui/motion.mjs";

/** The app's version, as in manifest.json (dev/check-page.mjs holds them together). */
export const VERSION = "1.2.0";

const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("air-hockey", ["settings", "stats", "saved"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const tableView = createRenderer($("table"));
const hero = createRenderer($("hero"), { rotate: true });
const pics = TABLES.map((tb) => ({ key: tb.key, canvas: $(`pic-${tb.key}`) })).map((p) => ({
  key: p.key,
  canvas: p.canvas,
  view: createRenderer(p.canvas, { rotate: true }),
}));
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

let settings = R.normSettings(null);
let stats = R.normStats(null);
let saved = null; // a match in progress, as a snapshot
let canBuzz = false;
let calm = false;
let dark = false;
let route = "";
let session = null;
let quickOptions = null;
let wantFresh = false; // the next match screen starts a new match rather than resuming the saved one
let pauseAction = null;
let resultAction = null;

// ---- saving

function saveSettings() {
  store.set("settings", settings, true);
  applyLook();
}

function saveStats() {
  store.set("stats", stats, true);
}

/** Keeps the match in play for later (a practice is never kept), or clears the saved one. */
function saveMatch(now) {
  const m = session && session.match;
  saved = m && !session.over && m.opts.mode !== "practice" ? M.snapshot(m) : null;
  store.set("saved", { match: saved }, now);
}

function newSeed() {
  return hashText(`${Date.now()} ${Math.random()}`);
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
const speedText = (u) => t("speed", { n: num(R.kmh(u)) });
const clockText = (ms) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};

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
  document.querySelectorAll("[data-t-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.tAria));
  });
  $("screen-play").setAttribute("aria-label", t("appName"));
  $("version-line").textContent = t("version", { version: VERSION });
  buildMinutes();
}

function measureTextScale() {
  const probe = $("tz-probe");
  const h = probe ? probe.getBoundingClientRect().height : 0;
  const k = h > 0 ? Math.min(3, Math.max(1, h / 100)) : 1;
  root.style.setProperty("--tz", k.toFixed(3));
  root.classList.toggle("big-text", k >= 1.3);
}

function applyLook() {
  if (settings.theme === "device") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  dark = settings.theme === "dark" || (settings.theme === "device" && Boolean(darkQuery && darkQuery.matches));
  calm = settings.effects === "calm" || (settings.effects === "auto" && Boolean(motionQuery && motionQuery.matches));
  root.classList.toggle("calm", calm);
  root.classList.toggle("lefty", settings.leftHanded);
  tableView.setLook({ dark, calm });
  hero.setLook({ dark, calm, table: settings.table });
  for (const p of pics) p.view.setLook({ dark, calm: true, table: p.key });
  sound.setEnabled(settings.sound);
  drawPics();
  if (route === "home") drawHero(0);
  redraw();
}

// ---- ambient motion: only for a few seconds after the last touch on the start screen

let ambientUntil = 0;

function stir() {
  if (calm || route !== "home") return;
  ambientUntil = performance.now() + AMBIENT_MS;
  wake();
}

function ambientNow(now) {
  if (calm || document.hidden || route !== "home" || anyDialogOpen()) return 0;
  return ambientRate(now, ambientUntil);
}

// ---- vibration (Zapli's haptics; a plain browser vibrates where it can)

let lastBuzz = 0;
function buzz(kind, force) {
  if (!canBuzz || !settings.vibration) return;
  const now = performance.now();
  if (!force && now - lastBuzz < 90) return;
  lastBuzz = now;
  try {
    if (host && host.haptics) host.haptics.impact(kind).catch(() => {});
    else if (navigator.vibrate) navigator.vibrate(kind === "heavy" ? 45 : kind === "medium" ? 22 : 10);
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
    stir();
  });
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

// Notices stay until the player's next action.
window.addEventListener(
  "pointerdown",
  () => {
    $("home-notice").textContent = "";
    stir();
  },
  true,
);

function say(text) {
  $("play-sr").textContent = text;
}

// ---- navigation

const nav = createBackstack(window, {
  show(hash) {
    for (const dlg of document.querySelectorAll("dialog[open]")) {
      if (dlg.id !== "dlg-pause" && dlg.id !== "dlg-result") closeDialog(dlg);
    }
    if (/^#\/play/.test(hash)) showPlay();
    else showHome();
  },
  inGame: () => route === "play" && Boolean(session) && !session.over,
  park: () => pauseGame(true),
  unpark: () => resumeGame(),
});

function showScreen(name) {
  route = name;
  $("screen-home").hidden = name !== "home";
  $("screen-play").hidden = name !== "play";
  wake();
}

function showHome() {
  if (session) endSession();
  for (const id of ["dlg-pause", "dlg-result"]) closeQuietly($(id));
  showScreen("home");
  renderHome();
  stir();
}

/** Closes a dialog without its close handler deciding anything. */
function closeQuietly(dlg) {
  if (!dlg.open) return;
  if (dlg.id === "dlg-pause") pauseAction = "quiet";
  if (dlg.id === "dlg-result") resultAction = "quiet";
  closeDialog(dlg);
}

function showPlay() {
  showScreen("play");
  if (!session) {
    const snap = !wantFresh && saved;
    const m = snap ? M.restoreMatch(snap) : null;
    wantFresh = false;
    const options = quickOptions || settings;
    quickOptions = null;
    openSession(m || M.createMatch(R.matchOptions(options, newSeed())), Boolean(m));
  }
  fitStage();
}

// ---- start screen

function radios(name, value) {
  for (const el of document.querySelectorAll(`input[name="${name}"]`)) el.checked = el.value === String(value);
}

function buildMinutes() {
  const box = $("minutes");
  box.textContent = "";
  for (const n of M.MINUTES) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "minutes";
    input.value = String(n);
    input.setAttribute("aria-label", tn("minAria", n));
    input.checked = settings.minutes === n;
    input.addEventListener("change", () => {
      if (!input.checked) return;
      settings.minutes = n;
      saveSettings();
      renderHome();
    });
    const span = document.createElement("span");
    span.setAttribute("aria-hidden", "true");
    span.textContent = t("minLabel", { n });
    label.append(input, span);
    box.appendChild(label);
  }
}

function levelName(level) {
  return t(`level_${R.LEVEL_KEYS[level]}`);
}

function matchLine(opts) {
  const who =
    opts.mode === "practice"
      ? t("mode_practice")
      : opts.opponent === "human"
        ? t("whoHuman")
        : t("whoComputer", { level: levelName(opts.level) });
  const what =
    opts.mode === "target"
      ? tn("firstTo", opts.target)
      : opts.mode === "timed"
        ? t("minLabel", { n: Math.round(opts.seconds / 60) })
        : "";
  return [who, what, t(`table_${opts.table}`)].filter(Boolean).join(" · ");
}

function renderHome() {
  radios("opponent", settings.opponent);
  radios("level", settings.level);
  radios("mode", settings.mode);
  radios("minutes", settings.minutes);
  radios("table", settings.table);
  $("strength-block").hidden = settings.opponent === "human" || settings.mode === "practice";
  $("level-about").textContent = t(`levelAbout_${R.LEVEL_KEYS[settings.level]}`);
  $("detail-target").hidden = settings.mode !== "target";
  $("detail-timed").hidden = settings.mode !== "timed";
  $("detail-practice").hidden = settings.mode !== "practice";
  $("target-text").textContent = tn("firstTo", settings.target);
  $("btn-fewer").disabled = settings.target <= M.TARGETS[0];
  $("btn-more").disabled = settings.target >= M.TARGETS[M.TARGETS.length - 1];
  $("opt-sudden").checked = settings.suddenDeath;
  const resumable = saved && M.restoreMatch(saved);
  $("btn-resume").hidden = !resumable;
  if (resumable) {
    $("resume-sub").textContent = t("resumeSub", {
      score: t("score", { near: resumable.score.near, far: resumable.score.far }),
      what: matchLine(resumable.opts),
    });
  }
  $("btn-play").hidden = Boolean(resumable);
  $("option-label").textContent = t(resumable ? "newMatch" : "options");
  $("play-title").textContent = t(settings.mode === "practice" ? "mode_practice" :
    settings.opponent === "human" ? "oppHuman" : "playCpu");
  const description = matchLine(R.matchOptions(settings, 1));
  $("play-sub").textContent = description;
  $("custom-sub").textContent = description;
  hero.setLook({ table: settings.table });
  if (!demo || demo.opts.table !== settings.table) newDemo();
  layoutHero();
  drawPics();
}

for (const name of ["opponent", "level", "mode", "table"]) {
  for (const el of document.querySelectorAll(`input[name="${name}"]`)) {
    el.addEventListener("change", () => {
      if (!el.checked) return;
      settings[name] = name === "level" ? Number(el.value) : el.value;
      saveSettings();
      renderHome();
    });
  }
}
$("opt-sudden").addEventListener("change", (e) => {
  settings.suddenDeath = e.target.checked;
  saveSettings();
});
function stepTarget(by) {
  const i = M.TARGETS.indexOf(settings.target);
  settings.target = M.TARGETS[Math.max(0, Math.min(M.TARGETS.length - 1, i + by))];
  saveSettings();
  renderHome();
}
$("btn-fewer").addEventListener("click", () => stepTarget(-1));
$("btn-more").addEventListener("click", () => stepTarget(1));

async function startMatch(preset) {
  sound.unlock();
  if (saved) {
    const ok = await confirmBox(t("newMatchTitle"), t("newMatchBody"), t("start"));
    if (!ok) return;
  }
  // A shortcut starts one match without changing the saved setup.
  quickOptions = preset ? { ...settings, ...preset } : null;
  $("match-options").open = false;
  saved = null;
  store.set("saved", { match: null }, true);
  wantFresh = true;
  nav.open("#/play");
}
$("btn-play").addEventListener("click", () => startMatch());
$("play-custom").addEventListener("click", () => startMatch());
$("quick-duo").addEventListener("click", () => startMatch({ opponent: "human", mode: "target" }));
$("quick-practice").addEventListener("click", () => startMatch({ mode: "practice" }));
$("quick-timed").addEventListener("click", () => startMatch({ opponent: "computer", mode: "timed" }));
$("match-options").addEventListener("toggle", () => {
  if ($("match-options").open) drawPics();
});
$("btn-resume").addEventListener("click", () => {
  sound.unlock();
  wantFresh = false;
  nav.open("#/play");
});
$("btn-help").addEventListener("click", openHelp);
$("btn-stats").addEventListener("click", openStats);
$("btn-settings").addEventListener("click", openSettings);

// The start screen's table: two computers play on the chosen table while someone is there.
let demo = null;
let demoAcc = 0;

function newDemo() {
  demo = M.createMatch({
    mode: "target",
    target: 99,
    opponent: "computer",
    level: 2,
    nearLevel: 1,
    table: settings.table,
    seed: hashText(settings.table),
  });
  demoAcc = 0;
  hero.reset();
  hero.setGoals(demo.world.goals.near, demo.world.goals.far, false);
}

function layoutHero() {
  const c = $("hero");
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (!w || !h) return;
  hero.resize(w, h, window.devicePixelRatio || 1);
  hero.fit({ x: 8, y: 6, w: w - 16, h: h - 12 });
  drawHero(0);
}

function demoView(m, alpha = 1) {
  const w = m.world;
  return {
    pucks: w.pucks.map((p) => ({
      x: p.px + (p.x - p.px) * alpha,
      y: p.py + (p.y - p.py) * alpha,
      a: p.a,
      vx: p.vx,
      vy: p.vy,
      live: p.live,
    })),
    mallets: w.mallets.map((x) => ({
      x: x.px + (x.x - x.px) * alpha,
      y: x.py + (x.y - x.py) * alpha,
      r: x.r,
      side: x.side,
      vx: x.vx,
      vy: x.vy,
    })),
  };
}

function drawHero(dt) {
  if (!demo || route !== "home") return;
  hero.draw(demoView(demo), dt);
}

function heroFrame(dt) {
  demoAcc += dt;
  for (let n = 0; demoAcc >= M.STEP && n < 8; n++) {
    M.stepMatch(demo, null);
    for (const e of M.drainEvents(demo)) {
      if (e.type === "goal") hero.goal(e.into, e.x, e.speed, null);
      else hero.event(e);
    }
    if (demo.phase !== "play") {
      if (demo.phase === "over") newDemo();
      else M.faceoff(demo);
      hero.serve();
    }
    demoAcc -= M.STEP;
  }
  hero.draw(demoView(demo), dt);
}

function drawPics() {
  for (const p of pics) {
    const w = p.canvas.clientWidth;
    const h = p.canvas.clientHeight;
    if (!w || !h) continue;
    p.view.resize(w, h, window.devicePixelRatio || 1);
    p.view.fit({ x: 2, y: 2, w: w - 4, h: h - 4 });
    const tb = tableByKey(p.key);
    p.view.setGoals(tb.goal, tb.goal, false);
    const pucks = [{ x: 180, y: 430, a: 0.6, vx: 0, vy: 0, live: true }];
    if (tb.pucks > 1) pucks.push({ x: 180, y: 210, a: 2, vx: 0, vy: 0, live: true });
    p.view.draw(
      {
        pucks,
        mallets: [
          { x: 150, y: 560, r: 30, side: 1, vx: 0, vy: 0 },
          { x: 210, y: 80, r: 30, side: -1, vx: 0, vy: 0 },
        ],
      },
      0,
    );
  }
}

// ---- the match

/** Starts showing a match: a new one, or one restored from a save (which opens paused, so nobody is surprised). */
function openSession(match, paused) {
  session = {
    match,
    over: match.phase === "over",
    paused: false,
    seq: null,
    acc: 0,
    pointers: new Map(),
    owner: { near: null, far: null },
    targets: { near: null, far: null },
    recorded: false,
    shown: { near: match.score.near, far: match.score.far },
    lastSec: null,
    lastGoal: null,
  };
  if (match.phase === "goal") M.faceoff(match);
  M.drainEvents(match);
  tableView.setLook({ table: match.opts.table, dark, calm });
  tableView.reset();
  tableView.setGoals(match.world.goals.near, match.world.goals.far, false);
  sound.setRail(railSound(match.opts.table));
  setupPlates();
  $("replay-tag").hidden = true;
  hideCallouts();
  if (match.sudden && !paused) announceSudden(false);
  if (!paused) tableView.serve();
  if (match.opts.mode !== "practice") saveMatch(true);
  if (paused) pauseGame(true);
  redraw();
}

function endSession() {
  if (!session) return;
  if (!session.over) {
    if (session.match.opts.mode === "practice") recordPractice();
    else saveMatch(true);
  }
  session = null;
  tableView.reset();
}

function names(opts) {
  if (opts.mode === "practice") return { near: t("practiceGoals"), far: t("practiceLetIn") };
  if (opts.opponent === "human") return { near: t("red"), far: t("blue") };
  return { near: t("you"), far: t("whoComputer", { level: levelName(opts.level) }) };
}

function setupPlates() {
  const o = session.match.opts;
  const two = o.opponent === "human";
  const n = names(o);
  $("band-far").classList.toggle("facing", two);
  $("band-far").classList.toggle("practice", o.mode === "practice");
  $("btn-pause-far").hidden = !two;
  $("name-near").textContent = n.near;
  $("name-far").textContent = n.far;
  $("score-near").textContent = String(session.match.score.near);
  $("score-far").textContent = String(session.match.score.far);
  $("clock-near").hidden = o.mode !== "timed";
  $("clock-far").hidden = o.mode !== "timed";
  updatePlates();
}

function updatePlates() {
  const m = session.match;
  const n = names(m.opts);
  $("plate-near").setAttribute("aria-label", t("plateAria", { who: n.near, n: m.score.near }));
  $("plate-far").setAttribute("aria-label", t("plateAria", { who: n.far, n: m.score.far }));
  if (m.opts.mode === "timed") {
    // In sudden death the bolt takes the clock's place; the time stays, unseen, to keep the plate's width.
    const text = clockText(m.sudden ? 0 : m.clock);
    const label = m.sudden ? t("sudden") : t("clockAria", { time: text });
    for (const [time, clock] of [
      [$("time-near"), $("clock-near")],
      [$("time-far"), $("clock-far")],
    ]) {
      if (time.textContent !== text) time.textContent = text;
      if (clock.classList.contains("sd") !== m.sudden) clock.classList.toggle("sd", m.sudden);
      if (clock.getAttribute("aria-label") !== label) clock.setAttribute("aria-label", label);
    }
  }
}

/** The score card of `who` flips over to its new figure. */
function flipScore(who, value) {
  const el = who === "near" ? $("score-near") : $("score-far");
  const plate = who === "near" ? $("plate-near") : $("plate-far");
  if (calm || typeof el.animate !== "function") {
    el.textContent = String(value);
    return;
  }
  sound.play("flip");
  plate.classList.remove("scored");
  void plate.offsetWidth;
  plate.classList.add("scored");
  const out = el.animate([{ transform: "rotateX(0deg)" }, { transform: "rotateX(90deg)" }], {
    duration: FLIP_MS / 2,
    easing: "ease-in",
  });
  out.onfinish = () => {
    el.textContent = String(value);
    el.animate([{ transform: "rotateX(-90deg)" }, { transform: "rotateX(0deg)" }], {
      duration: FLIP_MS / 2,
      easing: "cubic-bezier(0.2, 1.5, 0.4, 1)",
    });
  };
}

// ---- announcements over the table
//
// An announcement lands on the table for a moment, never in the bands: a band is only as large as its score plate,
// and at a large text size a sentence beside the plate would run over the table and off the screen. Sudden death:
// a gold card with a bolt, its title and one line (the plates' clocks turn to a bolt for as long as it lasts). After
// a goal: a card in the player's colour that points at the puck they serve. A card fades after its time or at the
// next touch of the table; for two players each card faces its own end.

let callout = null;
let calloutTimer = 0;

const calloutParts = (end) =>
  end === "near"
    ? [$("callout-near"), $("callout-near-title"), $("callout-near-sub")]
    : [$("callout-far"), $("callout-far-title"), $("callout-far-sub")];

/** Shows announcement `kind` ("sudden" or "serve") at `who`'s end ("near", "far" or "both") for `ms`. */
function announce(kind, who, ms) {
  hideCallouts();
  callout = { kind, who };
  const two = session.match.opts.opponent === "human";
  for (const end of ["near", "far"]) {
    if (who !== "both" && who !== end) continue;
    const [el, title, sub] = calloutParts(end);
    el.className = `callout ${kind} ${end}${two ? " two" : ""}`;
    title.textContent = t(kind === "sudden" ? "suddenTitle" : "serveYou");
    sub.textContent = kind === "sudden" ? t("suddenSub") : "";
    el.hidden = false;
  }
  placeCallouts();
  calloutTimer = window.setTimeout(fadeCallouts, ms);
}

function announceSudden(loud) {
  announce("sudden", session.match.opts.opponent === "human" ? "both" : "near", SUDDEN_MS);
  if (!loud) return;
  sound.play("sudden");
  say(t("sudden"));
  buzz("medium", true);
}

function fadeCallouts() {
  window.clearTimeout(calloutTimer);
  if (!callout) return;
  callout = null;
  if (calm) {
    hideCallouts();
    return;
  }
  for (const end of ["near", "far"]) {
    const [el] = calloutParts(end);
    if (!el.hidden) el.classList.add("out");
  }
  calloutTimer = window.setTimeout(hideCallouts, CALLOUT_OUT_MS);
}

/** Takes every announcement away at once; the next one lands afresh. */
function hideCallouts() {
  window.clearTimeout(calloutTimer);
  callout = null;
  for (const end of ["near", "far"]) {
    const [el] = calloutParts(end);
    if (el.hidden) continue;
    el.hidden = true;
    void el.offsetWidth; // the style is resolved hidden, so showing it again starts its landing again
  }
}

/**
 * Puts the announcements on the table (CSS px of the stage), at most 86 % of its width. Sudden death against the
 * computer: across the centre line; for two players each card on its own side of the line. The serve: just past the
 * served puck, on its player's side, with its point under the puck (which lies to one side when a mallet stood on
 * the serve spot). The far end's card is turned to face that player.
 */
function placeCallouts() {
  if (!callout || !session) return;
  const box = tableView.tableBox();
  const at = (u) => `${box.top + u * box.scale}px`;
  const gap = 14;
  for (const end of ["near", "far"]) {
    const [el] = calloutParts(end);
    if (el.hidden) continue;
    const far = end === "far";
    let top = at(MID);
    let lift = "-50%";
    if (callout.kind === "serve" || callout.who === "both") {
      const off = callout.kind === "serve" ? M.SERVE_OFF + PUCK_R + gap : gap;
      top = at(far ? MID - off : MID + off);
      lift = far ? "-100%" : "0px";
    }
    el.style.maxWidth = `${Math.floor((box.right - box.left) * 0.86)}px`;
    let left = (box.left + box.right) / 2;
    if (callout.kind === "serve") {
      const half = el.offsetWidth / 2;
      const puck = box.left + session.match.world.pucks[0].x * box.scale;
      left = Math.min(Math.max(puck, box.left + half), box.right - half);
      const point = puck - (left - half);
      el.style.setProperty("--point", `${far ? 2 * half - point : point}px`);
    }
    el.style.left = `${left}px`;
    el.style.top = top;
    el.style.translate = `-50% ${lift}`;
    el.style.rotate = far ? "180deg" : "0deg";
  }
}

/** Lays the table out: the table as large as fits, with a band at each end for its player's plate. */
function fitStage() {
  if (route !== "play") return;
  const st = $("stage");
  const w = st.clientWidth;
  const h = st.clientHeight;
  if (!w || !h) return;
  const side = w > h * 1.1;
  root.classList.toggle("sideways", side);
  // Each band is as large as the larger of the two plates needs (a long name wraps at large text sizes).
  const plates = [$("plate-near"), $("plate-far")];
  const band = side
    ? Math.max(150, ...plates.map((p) => p.offsetWidth + 28))
    : Math.max(64, ...plates.map((p) => p.offsetHeight + 24));
  tableView.resize(w, h, window.devicePixelRatio || 1);
  tableView.fit(side ? { x: band, y: 4, w: w - 2 * band, h: h - 8 } : { x: 4, y: band, w: w - 8, h: h - 2 * band });
  const box = tableView.tableBox();
  const rail = 16 * box.scale;
  const far = $("band-far").style;
  const near = $("band-near").style;
  if (side) {
    Object.assign(far, {
      left: "0px",
      top: "0px",
      bottom: "0px",
      right: "auto",
      width: `${Math.max(0, box.left - rail)}px`,
      height: "auto",
    });
    Object.assign(near, {
      left: `${box.right + rail}px`,
      right: "0px",
      top: "0px",
      bottom: "0px",
      width: "auto",
      height: "auto",
    });
  } else {
    Object.assign(far, {
      left: "0px",
      right: "0px",
      top: "0px",
      bottom: "auto",
      height: `${Math.max(0, box.top - rail)}px`,
      width: "auto",
    });
    Object.assign(near, {
      left: "0px",
      right: "0px",
      top: `${box.bottom + rail}px`,
      bottom: "0px",
      height: "auto",
      width: "auto",
    });
  }
  $("replay-tag").style.top = `${Math.round(box.top + (box.bottom - box.top) * 0.08)}px`;
  placeCallouts();
  redraw();
}

// ---- touches: each pointer belongs to the half it started in

const stage = $("stage");

function tablePoint(e) {
  const r = $("table").getBoundingClientRect();
  return tableView.toTable(e.clientX - r.left, e.clientY - r.top);
}

stage.addEventListener("pointerdown", (e) => {
  if (!session || (e.target && e.target.closest && e.target.closest("button"))) return;
  if (e.cancelable) e.preventDefault();
  if (session.seq) {
    endSeq(true);
    return;
  }
  if (session.paused || session.over || session.match.phase !== "play") return;
  const p = tablePoint(e);
  const two = session.match.opts.opponent === "human";
  const who = two ? (p.y >= MID ? "near" : "far") : "near";
  session.pointers.set(e.pointerId, who);
  session.owner[who] = e.pointerId;
  try {
    stage.setPointerCapture(e.pointerId);
  } catch (err) {
    // capture is a nicety: moves inside the stage still arrive
  }
  session.targets[who] = p;
  if (callout) fadeCallouts();
  wake();
});
stage.addEventListener("pointermove", (e) => {
  if (!session) return;
  const who = session.pointers.get(e.pointerId);
  if (!who || session.owner[who] !== e.pointerId) return;
  session.targets[who] = tablePoint(e);
  wake();
});
function lift(e) {
  if (!session) return;
  const who = session.pointers.get(e.pointerId);
  session.pointers.delete(e.pointerId);
  if (who && session.owner[who] === e.pointerId) session.owner[who] = null;
}
stage.addEventListener("pointerup", (e) => {
  sound.unlock();
  lift(e);
});
stage.addEventListener("pointercancel", lift);
stage.addEventListener("lostpointercapture", lift);
$("btn-pause").addEventListener("click", () => pauseGame(true));
$("btn-pause-far").addEventListener("click", () => pauseGame(true));

// ---- the draw loop
//
// It draws while something moves: the puck, a mallet, an effect, the goal and its replay, the clock of a timed
// match, or the start screen's table for its few seconds. Once all holds still it asks for no more frames, so the
// phone draws nothing; a touch, a key or any change wakes it again (wake()).

let lastFrame = 0;
let frameId = 0;
let woken = false;

function wake() {
  woken = true;
  if (!frameId) frameId = requestAnimationFrame(frame);
}

function redraw() {
  if (session) session.needsDraw = true;
  wake();
}

function frame(now) {
  frameId = requestAnimationFrame(frame);
  woken = false;
  let dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
  lastFrame = now;
  if (dt > 0.1 || dt <= 0) dt = 1 / 60;
  let moving = false;
  const rate = ambientNow(performance.now());
  if (route === "home" && demo && rate > 0) {
    moving = true;
    heroFrame(dt * rate);
  }
  if (route === "play" && session && playFrame(dt)) moving = true;
  if (moving || woken) return;
  cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrame = 0;
}

function view(alpha) {
  const s = session;
  const q = s.seq;
  if (q && q.replay) {
    const f = replayAt(q.rt) * (q.frames.length - 1);
    const i = Math.min(q.frames.length - 2, Math.floor(f));
    const u = f - i;
    const a = q.frames[i];
    const b = q.frames[i + 1];
    const mallets = s.match.world.mallets;
    return {
      pucks: a.pucks.map((p, k) => ({
        x: p.x + (b.pucks[k].x - p.x) * u,
        y: p.y + (b.pucks[k].y - p.y) * u,
        a: p.a + (b.pucks[k].a - p.a) * u,
        vx: (b.pucks[k].x - p.x) / M.STEP,
        vy: (b.pucks[k].y - p.y) / M.STEP,
        live: true,
      })),
      mallets: a.mallets.map((x, k) => ({
        x: x.x + (b.mallets[k].x - x.x) * u,
        y: x.y + (b.mallets[k].y - x.y) * u,
        r: mallets[k].r,
        side: mallets[k].side,
        vx: (b.mallets[k].x - x.x) / M.STEP,
        vy: (b.mallets[k].y - x.y) / M.STEP,
      })),
    };
  }
  return demoView(s.match, alpha);
}

function drawPlay(dt, alpha = 1) {
  const q = session.seq;
  let shake = null;
  if (q && !q.replay && !calm) {
    const k = shakeAt(q.t) * SHAKE_PX * q.power;
    shake = { x: k * 0.35, y: q.into === "far" ? -k : k };
  }
  tableView.draw(view(alpha), dt, { shake, replay: Boolean(q && q.replay) });
}

/** One frame of the match screen; true while anything there still moves. */
function playFrame(dt) {
  const s = session;
  const m = s.match;
  if (s.paused) {
    if (s.needsDraw) drawPlay(0);
    s.needsDraw = false;
    return false;
  }
  s.needsDraw = false;
  if (s.seq) {
    advanceSeq(dt);
    if (session === s && s.seq) {
      drawPlay(dt);
      return true;
    }
    if (session !== s) return false;
  }
  if (s.over) {
    drawPlay(dt);
    return tableView.busy();
  }
  s.acc += dt;
  let steps = 0;
  while (s.acc >= M.STEP && m.phase === "play" && steps < 12) {
    M.stepMatch(m, { near: s.targets.near, far: s.targets.far });
    handleEvents(M.drainEvents(m));
    s.acc -= M.STEP;
    steps++;
    if (session !== s) return false;
  }
  if (steps >= 12) s.acc = 0;
  const alpha = m.phase === "play" ? Math.min(1, s.acc / M.STEP) : 1;
  drawPlay(dt, alpha);
  updatePlates();
  tickClock();
  let top = 0;
  for (const p of m.world.pucks) if (p.live) top = Math.max(top, Math.hypot(p.vx, p.vy));
  if (s.seq) return true;
  if (m.opts.mode === "timed" && m.phase === "play") return true;
  const still =
    top < 1 && m.world.mallets.every((x) => Math.hypot(x.vx, x.vy) < 1) && s.pointers.size === 0 && steps > 0;
  return !still || tableView.busy();
}

/** The last ten seconds of a timed match tick, and a minute and ten seconds left are said aloud. */
function tickClock() {
  const m = session.match;
  if (m.opts.mode !== "timed" || m.sudden || m.phase !== "play") return;
  const sec = Math.ceil(m.clock / 1000);
  if (sec === session.lastSec) return;
  session.lastSec = sec;
  if (sec <= 10 && sec > 0) sound.play("tick");
  if (sec === 60) say(t("minuteLeft"));
  if (sec === 10) say(t("tenLeft"));
}

function handleEvents(evs) {
  for (const e of evs) {
    if (e.type === "hit") {
      sound.play("hit", e);
      tableView.event(e);
      if (e.speed > 1500) buzz(e.speed > 2200 ? "medium" : "light");
    } else if (e.type === "wall" || e.type === "post" || e.type === "bumper" || e.type === "pucks") {
      sound.play(e.type, e);
      tableView.event(e);
    } else if (e.type === "goal") session.lastGoal = e;
    else if (e.type === "score") startGoal(e);
    // A timed match can end with no goal (time up with a lead, or a draw): the result at once.
    else if (e.type === "over" && !session.seq) finishMatch();
    else if (e.type === "sudden") announceSudden(true);
  }
}

// ---- a goal: the moment, the replay, the serve

function startGoal(e) {
  const s = session;
  const m = s.match;
  const g = s.lastGoal || { into: e.scorer === "near" ? "far" : "near", x: 180, speed: 1000, puck: 0 };
  const p = m.world.pucks[g.puck] || m.world.pucks[0];
  tableView.goal(g.into, g.x, g.speed, { x: p.x, y: p.y, vx: p.vx, vy: p.vy, a: p.a, index: g.puck || 0 });
  const next = M.nextGoals(m);
  tableView.setGoals(next.near, next.far, true);
  sound.play("goal", { speed: g.speed });
  buzz("heavy", true);
  flipScore(e.scorer, e.score[e.scorer]);
  const n = names(m.opts);
  say(t("goalSr", { who: n[e.scorer], score: t("score", { near: e.score.near, far: e.score.far }) }));
  const frames = settings.replays && !calm ? M.replayFrames(m) : null;
  s.seq = {
    t: 0,
    rt: 0,
    into: g.into,
    x: g.x,
    speed: g.speed,
    power: 0.55 + 0.45 * Math.min(1, g.speed / 2600),
    frames: frames && frames.length > 24 ? frames : null,
    replay: false,
    burst: false,
  };
  s.pointers.clear();
  s.owner = { near: null, far: null };
  if (m.phase !== "over") saveMatch(false);
}

function advanceSeq(dt) {
  const q = session.seq;
  q.t += dt;
  const beat = calm ? CALM_GOAL : GOAL_BEAT;
  if (q.t < beat) return;
  if (q.frames) {
    const rt = q.t - beat;
    if (rt < REPLAY_TIME + REPLAY_HOLD) {
      if (!q.replay) {
        q.replay = true;
        tableView.clearTrails();
        $("replay-tag").hidden = false;
      }
      q.rt = rt;
      if (!q.burst && replayAt(rt) > 0.985) {
        // The goal again, in slow motion, at the end of the replay.
        q.burst = true;
        tableView.goal(q.into, q.x, q.speed * 0.6, null);
      }
      return;
    }
  }
  endSeq(false);
}

/** Ends the goal's moment (at once, after a tap) and serves, or shows the result. */
function endSeq(tapped) {
  const s = session;
  if (!s || !s.seq) return;
  s.seq = null;
  $("replay-tag").hidden = true;
  if (tapped) tableView.skip();
  tableView.clearTrails();
  const m = s.match;
  if (m.phase === "over") {
    finishMatch();
    return;
  }
  // The serve stops the mallets where they stand and waits for a fresh touch: the fingers were let go at the goal,
  // so their last spots no longer steer the mallets.
  s.targets = { near: null, far: null };
  M.faceoff(m);
  M.drainEvents(m);
  tableView.setGoals(m.world.goals.near, m.world.goals.far, false);
  tableView.serve();
  sound.play("serve");
  // Whose puck it is: the near player's against the computer, either end's for two (never the computer's).
  if (m.serve === "near" || m.opts.opponent === "human") announce("serve", m.serve, SERVE_MS);
  s.acc = 0;
  wake();
}

// ---- the end of a match

function finishMatch() {
  const s = session;
  const m = s.match;
  s.over = true;
  const sum = M.summary(m);
  const before = stats.fastest;
  if (!s.recorded) {
    stats = R.recordMatch(stats, m.opts, sum);
    s.recorded = true;
    saveStats();
  }
  saved = null;
  store.set("saved", { match: null }, true);
  hideCallouts();
  const record = m.opts.opponent !== "human" && sum.fastest.near > before && before > 0;
  showResult(sum, record);
}

function showResult(sum, record) {
  const o = session.match.opts;
  const two = o.opponent === "human";
  const title =
    sum.winner === "draw"
      ? t("draw")
      : two
        ? t(sum.winner === "near" ? "winRed" : "winBlue")
        : t(sum.winner === "near" ? "winYou" : "winComputer");
  $("result-title").textContent = title;
  $("result-far").textContent = two ? title : "";
  $("result-far").hidden = !two;
  $("dlg-result").classList.toggle("win", sum.winner === "near" || two);
  const n = names(o);
  $("result-score").textContent = `${n.near} ${t("score", { near: sum.score.near, far: sum.score.far })} ${n.far}`;
  const figs = $("result-figures");
  figs.textContent = "";
  const add = (key, value) => {
    const dt = document.createElement("dt");
    dt.textContent = t(key);
    const dd = document.createElement("dd");
    dd.textContent = value;
    figs.append(dt, dd);
  };
  add(
    "resultFastest",
    two
      ? `${n.near} ${speedText(sum.fastest.near)} · ${n.far} ${speedText(sum.fastest.far)}`
      : speedText(sum.fastest.near),
  );
  add("resultRally", tn("hits", sum.longest));
  add("resultTime", clockText(sum.seconds * 1000));
  const note = $("result-note");
  note.hidden = true;
  if (record) {
    note.textContent = t("newRecord");
    note.hidden = false;
  } else if (!two && sum.winner === "near" && stats.streak >= 2) {
    note.textContent = tn("winsInRow", stats.streak);
    note.hidden = false;
  }
  sound.play(two || sum.winner === "near" ? "win" : "lose");
  buzz(sum.winner === "near" ? "heavy" : "medium", true);
  resultAction = null;
  openDialog($("dlg-result"));
  $("result-rematch").focus();
}

$("result-rematch").addEventListener("click", () => {
  resultAction = "rematch";
  closeDialog($("dlg-result"));
});
$("result-new").addEventListener("click", () => {
  resultAction = "new";
  closeDialog($("dlg-result"));
});
$("dlg-result").addEventListener("close", () => {
  const a = resultAction;
  resultAction = null;
  if (a === "quiet") return;
  if (a === "rematch" && session) {
    openSession(M.createMatch({ ...session.match.opts, seed: newSeed() }), false);
    return;
  }
  nav.leave();
});

// ---- pause

function pauseGame(showCard) {
  if (!session || session.over) return;
  session.paused = true;
  session.pointers.clear();
  session.owner = { near: null, far: null };
  saveMatch(true);
  if (showCard && !$("dlg-pause").open) {
    const m = session.match;
    const n = names(m.opts);
    $("pause-sub").textContent = `${n.near} ${t("score", { near: m.score.near, far: m.score.far })} ${n.far}`;
    $("pause-sound").checked = settings.sound;
    $("pause-vibration").checked = settings.vibration;
    $("pause-vibration-row").hidden = !canBuzz;
    $("pause-note").textContent = t(m.opts.mode === "practice" ? "practiceLeaveNote" : "pauseNote");
    $("pause-sd").hidden = !m.sudden;
    pauseAction = null;
    openDialog($("dlg-pause"));
    $("pause-resume").focus();
  }
  redraw();
}

function resumeGame() {
  if (!session || !session.paused || $("dlg-pause").open) return;
  session.paused = false;
  session.acc = 0;
  lastFrame = 0;
  // Back from the pause card in sudden death: the card says once more that the next goal wins.
  if (session.match.sudden) announceSudden(false);
  wake();
}

$("pause-resume").addEventListener("click", () => {
  sound.unlock();
  closeDialog($("dlg-pause"));
});
$("pause-restart").addEventListener("click", () => {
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
  if (settings.sound) {
    sound.unlock();
    sound.play("ok");
  }
});
$("pause-vibration").addEventListener("change", (e) => {
  settings.vibration = e.target.checked;
  saveSettings();
  if (settings.vibration) buzz("medium", true);
});
$("dlg-pause").addEventListener("close", () => {
  const a = pauseAction;
  pauseAction = null;
  if (a === "quiet") return;
  if (a === "leave") {
    if (session && session.match.opts.mode === "practice") recordPractice();
    else saveMatch(true);
    nav.leave();
    return;
  }
  if (a === "restart" && session) openSession(M.createMatch({ ...session.match.opts, seed: newSeed() }), false);
  // Back parked the page on the start screen's entry: step forward to the match's entry again.
  nav.resume();
  resumeGame();
});

/** A practice ends when the player leaves it: its figures go into the statistics, and the start screen says them. */
function recordPractice() {
  const s = session;
  if (!s || s.recorded || s.match.opts.mode !== "practice") return;
  s.recorded = true;
  const sum = M.summary(s.match);
  if (sum.seconds < 5) return;
  stats = R.recordMatch(stats, s.match.opts, sum);
  saveStats();
  $("home-notice").textContent = t("practiceDone", {
    goals: tn("goalsCount", sum.score.near),
    speed: speedText(sum.fastest.near),
  });
}

// ---- statistics

function openStats() {
  const s = stats;
  $("stats-empty").hidden = s.matches + s.practice > 0;
  const bars = $("stats-levels");
  bars.textContent = "";
  R.LEVEL_KEYS.forEach((key, i) => {
    const n = s.wins[i] + s.losses[i] + s.draws[i];
    const row = document.createElement("div");
    row.className = "level-bar";
    row.setAttribute("role", "img");
    row.setAttribute("aria-label", t("winShareAria", { level: t(`level_${key}`), w: s.wins[i], n }));
    const name = document.createElement("span");
    name.className = "lb-name";
    name.textContent = t(`level_${key}`);
    const track = document.createElement("span");
    track.className = "lb-track";
    const won = document.createElement("i");
    won.className = "lb-won";
    won.style.width = `${n ? (s.wins[i] / n) * 100 : 0}%`;
    const lost = document.createElement("i");
    lost.className = "lb-lost";
    lost.style.width = `${n ? (s.losses[i] / n) * 100 : 0}%`;
    track.append(won, lost);
    const text = document.createElement("span");
    text.className = "lb-text";
    text.textContent = t("stWinLoss", { w: num(s.wins[i]), l: num(s.losses[i]), d: num(s.draws[i]) });
    row.append(name, track, text);
    bars.appendChild(row);
  });
  const list = $("stats-list");
  list.textContent = "";
  const hours = Math.floor(s.seconds / 3600);
  const mins = Math.floor((s.seconds % 3600) / 60);
  for (const [key, value] of [
    ["stMatches", num(s.matches)],
    ["stStreak", num(s.streak)],
    ["stBestStreak", num(s.bestStreak)],
    ["stGoals", t("score", { near: num(s.goalsFor), far: num(s.goalsAgainst) })],
    ["stTwo", num(s.twoPlayer)],
    ["stPractice", num(s.practice)],
    ["stPracticeGoals", num(s.practiceGoals)],
    ["stFastest", speedText(s.fastest)],
    ["stRally", tn("hits", s.longestRally)],
    ["stTime", hours ? `${hours} h ${mins} min` : t("minLabel", { n: mins })],
  ]) {
    const dt = document.createElement("dt");
    dt.textContent = t(key);
    const dd = document.createElement("dd");
    dd.textContent = value;
    list.append(dt, dd);
  }
  const tb = $("stats-tables");
  tb.textContent = "";
  const most = Math.max(1, ...TABLES.map((x) => s.tables[x.key]));
  for (const x of TABLES) {
    const row = document.createElement("div");
    row.className = "table-bar";
    const name = document.createElement("span");
    name.className = "lb-name";
    name.textContent = t(`table_${x.key}`);
    const track = document.createElement("span");
    track.className = "lb-track";
    track.setAttribute("aria-hidden", "true");
    const fill = document.createElement("i");
    fill.className = `tb-fill ${x.key}`;
    fill.style.width = `${(s.tables[x.key] / most) * 100}%`;
    track.appendChild(fill);
    const count = document.createElement("span");
    count.className = "lb-text";
    count.textContent = num(s.tables[x.key]);
    row.append(name, track, count);
    tb.appendChild(row);
  }
  openDialog($("dlg-stats"));
}
$("stats-done").addEventListener("click", () => closeDialog($("dlg-stats")));

// ---- settings

function openSettings() {
  $("opt-sound").checked = settings.sound;
  $("opt-vibration").checked = settings.vibration;
  $("opt-vibration-row").hidden = !canBuzz;
  $("opt-replays").checked = settings.replays;
  $("opt-left").checked = settings.leftHanded;
  $("opt-big").checked = settings.bigMallet;
  $("sound-note").textContent = sound.supported() ? t("soundNote") : t("soundNone");
  radios("effects", settings.effects);
  radios("theme", settings.theme);
  radios("ui", settings.ui);
  openDialog($("dlg-settings"));
}

$("settings-done").addEventListener("click", () => closeDialog($("dlg-settings")));
$("opt-sound").addEventListener("change", (e) => {
  settings.sound = e.target.checked;
  saveSettings();
  if (settings.sound) {
    sound.unlock();
    sound.play("ok");
  }
});
$("opt-vibration").addEventListener("change", (e) => {
  settings.vibration = e.target.checked;
  saveSettings();
  if (settings.vibration) buzz("medium", true);
});
for (const [id, key] of [
  ["opt-replays", "replays"],
  ["opt-left", "leftHanded"],
  ["opt-big", "bigMallet"],
]) {
  $(id).addEventListener("change", (e) => {
    settings[key] = e.target.checked;
    saveSettings();
  });
}
for (const name of ["effects", "theme", "ui"]) {
  for (const el of document.querySelectorAll(`input[name="${name}"]`)) {
    el.addEventListener("change", () => {
      if (!el.checked) return;
      settings[name] = el.value;
      saveSettings();
      if (name === "ui") {
        i18n.setLang(uiLang());
        translatePage();
        renderHome();
      }
    });
  }
}

$("btn-reset").addEventListener("click", async () => {
  const ok = await confirmBox(t("resetTitle"), t("resetBody"), t("erase"));
  if (!ok) return;
  stats = R.normStats(null);
  saveStats();
  closeDialog($("dlg-settings"));
  $("home-notice").textContent = t("erased");
});

// ---- how to play

function openHelp() {
  if (!settings.seenHelp) {
    settings.seenHelp = true;
    saveSettings();
  }
  openDialog($("dlg-help"));
}
$("help-done").addEventListener("click", () => closeDialog($("dlg-help")));

// ---- life cycle: the phone's pause, a hidden page, rotation

function onBackground() {
  if (session && !session.over && !session.paused) pauseGame(true);
  else if (session && !session.over) saveMatch(true);
  store.flush();
  sound.suspend();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) onBackground();
  else {
    sound.resume();
    lastFrame = 0;
    stir();
    redraw();
  }
});
window.addEventListener("pagehide", () => {
  if (session && !session.over) saveMatch(true);
  store.flush();
});

function onResize() {
  measureTextScale();
  fitStage();
  if (route === "home") {
    layoutHero();
    drawPics();
  }
}
if (typeof ResizeObserver === "function") {
  // The plates grow with the text size and with a long name; the bands follow them.
  const refit = new ResizeObserver(() => fitStage());
  for (const id of ["stage", "plate-near", "plate-far"]) refit.observe($(id));
  new ResizeObserver(() => {
    if (route === "home") layoutHero();
  }).observe($("hero"));
  new ResizeObserver(() => {
    if (route === "home") drawPics();
  }).observe($("pic-classic"));
}
window.addEventListener("resize", onResize);
const onLookChange = () => applyLook();
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", onLookChange);
if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener("change", onLookChange);

// A test page may ask to read the table (index.html?probe): the headless checks of two touches at once and of the
// play screen's layout use it.
if (/[?&]probe\b/.test(location.search)) {
  window.airHockeyProbe = () =>
    session && {
      mallets: session.match.world.mallets.map((x) => ({ side: x.side, x: x.x, y: x.y })),
      pucks: session.match.world.pucks.map((p) => ({ x: p.x, y: p.y, live: p.live })),
      score: { ...session.match.score },
      phase: session.match.phase,
      sudden: session.match.sudden,
      serve: session.match.serve,
      goals: { ...session.match.world.goals },
      seq: Boolean(session.seq),
      replay: Boolean(session.seq && session.seq.replay),
      paused: session.paused,
      over: session.over,
      box: tableView.tableBox(),
    };
}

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
  settings = R.normSettings(store.get("settings"));
  stats = R.normStats(store.get("stats"));
  const s = store.get("saved");
  saved = s && s.match && M.restoreMatch(s.match) ? s.match : null;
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
  nav.start();
  wake();
}

start();
