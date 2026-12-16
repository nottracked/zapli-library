// Five in a Row: the page. It shows the start screen, the puzzles and the game, asks the computer for its moves (in a
// worker when the phone offers one), and keeps games, statistics and settings.
//
// Screens are hash routes, so Back works as people expect:
//   #/              the start screen
//   #/play          the game against the computer or for two players
//   #/puzzles       the puzzles
//   #/puzzle/<n>    puzzle n, or #/puzzle/daily for today's
//   #/replay/<k>    a finished game from the statistics, played back
// Dialogs (a new game, the result, the moves, statistics, settings, how to play) open over a screen; Back closes them
// first.
//
// Saved values (Zapli's own store, with a copy in localStorage; js/core/store.mjs): settings, game (the game in
// progress, after every move), puzzle (the puzzle in progress), stats, recent (the last finished games) and
// progress (solved puzzles and the days of solved daily puzzles).

import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { isoDay, isDay, daysBetween, streaks } from "./core/dates.mjs";
import { rngFor, shuffled } from "./core/rng.mjs";
import { STRINGS } from "./ui/strings.mjs";
import { createBoard } from "./ui/board.mjs";
import { createSound } from "./ui/sound.mjs";
import { createHero } from "./ui/hero.mjs";
import { DROP_FALL, QUIET_RESULT_MS, RESULT_MS } from "./ui/art.mjs";
import * as R from "./game/rules.mjs";
import * as M from "./game/match.mjs";
import { answer, solveFours } from "./game/ai.mjs";
import { PUZZLES, PUZZLE_SIZE } from "./game/puzzles.mjs";

const VERSION = "1.2.0";
const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("five-in-a-row", ["settings", "game", "puzzle", "stats", "recent", "progress"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

const MIN_THINK = 420; // the computer never answers faster than this, so its move can be seen arriving
const RECENT_MAX = 30;
const DAILY_EPOCH = "2026-01-01";
const DAILY_ORDER = shuffled(
  PUZZLES.map((_, k) => k),
  rngFor("five-in-a-row daily puzzles"),
);

let settings = normSettings(null);
let stats = normStats(null);
let recent = [];
let progress = normProgress(null);
let game = null; // the game against the computer or for two
let puzzle = null; // { g, daily, shown }: the puzzle in progress
let route = { name: "home" };
let shownHash = "";
let replay = null; // { g, k, from: "live" | "history" }
let replayTimer = 0;
let solutionTimer = 0;
let preview = -1;
let hint = -1;
let message = null; // { key, args, n }: what the status line says until the next action
let thinking = false;
let hinting = false;
let answering = false; // a puzzle's forced answer is on its way
let thinkToken = 0;
let hintToken = 0;
let clockStart = 0;
let canBuzz = false;
let calm = false;
let wasCounted = false;
let boardChange = null; // "animate" for the next drawing: stones taken off rise and stones put on land, in turn
let resultTimer = 0;
let resultDue = null; // shows the result card; runs early when the player taps the board while the ending plays
let shownScreen = "";

// ---- saved values

function pickOne(v, list, fallback) {
  return list.includes(v) ? v : fallback;
}

function normSettings(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const bool = (v, d) => (typeof v === "boolean" ? v : d);
  const su = r.setup && typeof r.setup === "object" ? r.setup : {};
  const du = r.duo && typeof r.duo === "object" ? r.duo : {};
  return {
    ui: pickOne(r.ui, ["auto", "en", "sk", "cs"], "auto"),
    theme: pickOne(r.theme, ["device", "light", "dark"], "device"),
    style: pickOne(r.style, ["stones", "paper"], "stones"),
    confirm: bool(r.confirm, true), // two taps: the first only shows the point (earlier builds saved the same key)
    coords: bool(r.coords, true),
    numbers: bool(r.numbers, false),
    forbidden: bool(r.forbidden, true),
    sound: bool(r.sound, true),
    vibration: bool(r.vibration, true),
    zoomTold: bool(r.zoomTold, false),
    nextBlack: bool(r.nextBlack, true),
    setup: {
      level: pickOne(su.level, [0, 1, 2, 3], 1),
      side: pickOne(su.side, ["black", "white", "alternate"], "black"),
      n: pickOne(su.n, R.SIZES, 15),
      rule: pickOne(su.rule, R.RULES, "free"),
      opening: pickOne(su.opening, R.OPENINGS, "free"),
    },
    duo: {
      n: pickOne(du.n, R.SIZES, 15),
      rule: pickOne(du.rule, R.RULES, "free"),
      opening: pickOne(du.opening, R.OPENINGS, "free"),
    },
  };
}

function normStats(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const num = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const levels = [];
  for (let k = 0; k < M.LEVEL_COUNT; k++) {
    const l = (Array.isArray(r.levels) && r.levels[k]) || {};
    levels.push({
      played: num(l.played),
      won: num(l.won),
      lost: num(l.lost),
      drawn: num(l.drawn),
      streak: num(l.streak),
      best: num(l.best),
      fastest: num(l.fastest),
      clean: num(l.clean),
    });
  }
  const d = r.duo && typeof r.duo === "object" ? r.duo : {};
  return { levels, duo: { played: num(d.played), black: num(d.black), white: num(d.white), drawn: num(d.drawn) } };
}

function normRecent(raw) {
  const list = raw && Array.isArray(raw.list) ? raw.list : [];
  return list.filter((e) => e && e.snap && Array.isArray(e.snap.moves)).slice(0, RECENT_MAX);
}

function normProgress(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const solved = {};
  if (r.solved && typeof r.solved === "object") {
    for (const [id, day] of Object.entries(r.solved))
      if (Number(id) >= 1 && Number(id) <= PUZZLES.length) solved[id] = day;
  }
  const days = Array.isArray(r.days) ? r.days.filter(isDay) : [];
  return { solved, days: Array.from(new Set(days)).sort().slice(-400) };
}

function loadValues() {
  settings = normSettings(store.get("settings"));
  stats = normStats(store.get("stats"));
  recent = normRecent(store.get("recent"));
  progress = normProgress(store.get("progress"));
  const gs = store.get("game");
  game = gs && gs.g ? M.normGame(gs.g) : null;
  if (game && game.mode === "puzzle") game = null;
  const ps = store.get("puzzle");
  const pg = ps && ps.g ? M.normGame(ps.g) : null;
  puzzle =
    pg && pg.mode === "puzzle" && PUZZLES[pg.puzzle - 1]
      ? { g: pg, daily: isDay(ps.daily) ? ps.daily : null, shown: Boolean(ps.shown) }
      : null;
}

function saveSettings() {
  store.set("settings", settings);
}

function saveGame() {
  store.set("game", { g: game ? M.snapshot(game) : null });
}

function savePuzzle() {
  store.set("puzzle", puzzle ? { g: M.snapshot(puzzle.g), daily: puzzle.daily, shown: puzzle.shown } : { g: null });
}

function saveActive() {
  tickClock();
  if (route.name === "puzzle") savePuzzle();
  else saveGame();
}

function saveRecords() {
  store.set("stats", stats, true);
  store.set("recent", { list: recent }, true);
  store.set("progress", progress, true);
}

const today = () => isoDay(new Date());

// ---- language, look and vibration

function uiLang() {
  let phone = "";
  try {
    if (host && host.app && typeof host.app.locale === "function") phone = String(host.app.locale() || "");
  } catch (e) {
    phone = "";
  }
  return pickLang(settings.ui === "auto" ? null : settings.ui, phone);
}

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
}

function measureTextScale() {
  const probe = $("tz-probe");
  const h = probe ? probe.getBoundingClientRect().height : 0;
  const scale = h > 0 ? Math.min(3, Math.max(1, h / 100)) : 1;
  root.style.setProperty("--tz", scale.toFixed(3));
  root.classList.toggle("big-text", scale >= 1.3);
  root.classList.toggle("huge-text", scale >= 1.8);
}

function isDark() {
  return settings.theme === "dark" || (settings.theme === "device" && Boolean(darkQuery && darkQuery.matches));
}

function applyLook() {
  if (settings.theme === "device") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  calm = Boolean(motionQuery && motionQuery.matches);
  root.classList.toggle("paper", settings.style === "paper");
  sound.setEnabled(settings.sound);
  board.setLook({ style: settings.style, dark: isDark(), coords: settings.coords, numbers: settings.numbers, calm });
  if (hero) hero.setLook({ style: settings.style, dark: isDark(), calm });
}

let lastBuzz = 0;
function buzz(kind) {
  if (!canBuzz || !settings.vibration) return;
  const now = performance.now();
  if (now - lastBuzz < 50) return;
  lastBuzz = now;
  try {
    if (host && host.haptics) host.haptics.impact(kind).catch(() => {});
    else if (navigator.vibrate)
      navigator.vibrate(kind === "heavy" || kind === "error" ? 40 : kind === "success" ? 25 : 10);
  } catch (e) {
    // no vibration after all
  }
}

// ---- names

const sizeName = (n) => t("sizeShort", { n });
const levelName = (k) => t(`level${k}`);
const ruleName = (r) => t(`rule_${r}`);
const openingName = (o) => t(`opening_${o}`);

function sideName(c) {
  if (settings.style === "paper") return t(c === R.BLACK ? "nameCross" : "nameCircle");
  return t(c === R.BLACK ? "nameBlack" : "nameWhite");
}

function duration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  return s >= 60 ? t("timeMin", { m: Math.floor(s / 60), s: s % 60 }) : t("timeSec", { s });
}

function shortDate(ms) {
  try {
    return new Intl.DateTimeFormat(i18n.lang === "en" ? "en-GB" : i18n.lang, { day: "numeric", month: "short" }).format(
      new Date(ms),
    );
  } catch (e) {
    return "";
  }
}

// ---- the board

const board = createBoard({
  wrap: $("board-wrap"),
  canvas: $("board"),
  grid: $("cells"),
  onTap: (i) => onPointTap(i),
  labelFor: (i, info) => {
    const g = shownGame();
    const cell = R.coord(g ? g.n : 15, i);
    if (info.preview && !info.stone) return t("cellPreview", { cell });
    if (!info.stone) return t("cellEmpty", { cell });
    return t(info.last ? "cellLast" : "cellStone", { cell, side: sideName(info.stone) });
  },
  onZoom: () => {
    updateZoomButtons();
    if (board.zoomed()) zoomTold();
  },
  onSkip: () => {
    if (resultDue) resultDue();
  },
});

// The start screen's picture; without a canvas the drawing in index.html stays.
const hero = createHero($("hero-canvas"));
if (hero) $("hero").classList.add("live");

function active() {
  if (route.name === "puzzle") return puzzle ? puzzle.g : null;
  if (route.name === "play") return game;
  return null;
}

function shownGame() {
  return replay ? replay.g : active();
}

const busy = () => thinking || hinting || answering || Boolean(solutionTimer);

function updateZoomButtons() {
  $("btn-zoom-in").disabled = !board.canZoomIn();
  $("btn-zoom-out").disabled = !board.zoomed();
  $("btn-zoom-fit").disabled = !board.zoomed();
}

// One line under the status says the board zooms, on boards of 15 × 15 and larger, until the player zooms in once or
// finishes a game on such a board.
function zoomTipDue(g) {
  return Boolean(g) && !replay && !g.result && g.n >= 15 && !settings.zoomTold;
}

function zoomTold() {
  if (settings.zoomTold) return;
  settings.zoomTold = true;
  saveSettings();
  $("zoom-tip").hidden = true;
}

function renderBoard() {
  const g = shownGame();
  if (!g) return;
  board.setSize(g.n);
  const upTo = replay ? replay.k : g.moves.length;
  const cells = M.cellsOf(g, upTo);
  const numbers = new Uint16Array(g.n * g.n);
  for (let k = 0; k < upTo; k++) numbers[g.moves[k]] = k + 1;
  const live = !replay;
  const forbidden = [];
  if (
    live &&
    settings.forbidden &&
    g.rule === "renju" &&
    !g.result &&
    M.phase(g) === "play" &&
    M.toMove(g) === R.BLACK &&
    M.actor(g) === "human"
  ) {
    for (let i = 0; i < cells.length; i++) if (!cells[i] && R.forbiddenAt(cells, g.n, i)) forbidden.push(i);
  }
  const over = Boolean(g.result) && upTo === g.moves.length;
  const w = over ? g.result.winner : 0;
  board.setState(
    {
      stones: cells,
      numbers,
      last: upTo > 0 ? g.moves[upTo - 1] : -1,
      line: over && g.result.line ? g.result.line : null,
      ending: over ? (!w ? "draw" : g.mode !== "ai" || w === g.human ? "win" : "lose") : null,
      preview: live ? preview : -1,
      previewColor: M.toMove(g),
      hint: live ? hint : -1,
      forbidden,
    },
    boardChange,
  );
  boardChange = null;
  updateZoomButtons();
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
  // A tap on the dimmed backdrop closes a sheet.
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

// ---- navigation

function parseRoute(hash) {
  const parts = String(hash || "")
    .replace(/^#\/?/, "")
    .split("/")
    .filter(Boolean);
  if (parts[0] === "play") return { name: "play" };
  if (parts[0] === "puzzles") return { name: "puzzles" };
  if (parts[0] === "puzzle") {
    if (parts[1] === "daily") return { name: "puzzle", id: "daily" };
    const id = Number(parts[1]);
    if (Number.isInteger(id) && id >= 1 && id <= PUZZLES.length) return { name: "puzzle", id };
  }
  if (parts[0] === "replay") {
    const k = Number(parts[1]);
    if (Number.isInteger(k) && k >= 0) return { name: "replay", k };
  }
  return { name: "home" };
}

const depth = () => (history.state && Number.isInteger(history.state.d) ? history.state.d : 0);

function navigate(hash, replace) {
  if (replace) history.replaceState({ d: depth() }, "", hash);
  else history.pushState({ d: depth() + 1 }, "", hash);
  onRoute();
}

function goBack(fallback) {
  if (depth() > 0) history.back();
  else navigate(fallback, true);
}

const SCREEN_ORDER = { home: 0, puzzles: 1, play: 2 };

function showScreen(name) {
  for (const s of ["home", "puzzles", "play"]) $(`screen-${s}`).hidden = s !== name;
  if (name === shownScreen) return;
  // The new screen moves in from the side it lies on: deeper screens from the right, the way back from the left.
  const el = $(`screen-${name}`);
  el.classList.remove("enter-fwd", "enter-back");
  void el.offsetWidth;
  el.classList.add(shownScreen && SCREEN_ORDER[name] < SCREEN_ORDER[shownScreen] ? "enter-back" : "enter-fwd");
  // At large text the play screen scrolls: a game always opens at its top.
  if (name === "play") el.scrollTop = 0;
  if (name === "home" && hero) hero.play(shownScreen ? "glint" : "intro");
  shownScreen = name;
}

function stopTimers() {
  window.clearTimeout(replayTimer);
  replayTimer = 0;
  window.clearTimeout(solutionTimer);
  solutionTimer = 0;
  window.clearTimeout(resultTimer);
  resultTimer = 0;
  resultDue = null;
}

function onRoute() {
  if (location.hash === shownHash) return;
  tickClock();
  stopTimers();
  replay = null;
  preview = -1;
  hint = -1;
  message = null;
  answering = false;
  hinting = false;
  hintToken++;
  shownHash = location.hash;
  for (const dlg of document.querySelectorAll("dialog[open]")) closeDialog(dlg);
  let next = parseRoute(location.hash);
  if (next.name === "play" && !game) next = { name: "home" };
  if (next.name === "puzzle" && !openPuzzle(next.id)) next = { name: "home" };
  if (next.name === "replay") {
    const e = recent[next.k];
    const g = e ? M.normGame(e.snap) : null;
    if (g) replay = { g, k: 0, from: "history" };
    else next = { name: "home" };
  }
  route = next;
  if (next.name === "home") {
    showScreen("home");
    renderHome();
  } else if (next.name === "puzzles") {
    showScreen("puzzles");
    renderPuzzles();
  } else {
    showScreen("play");
    board.zoomFit();
    renderPlay();
    board.layout();
    const g = active();
    clockStart = g && !g.result ? Date.now() : 0;
    if (g && g.mode === "ai" && !g.result && M.actor(g) === "ai") think();
  }
}

// ---- the start screen

function dailyIndex(day) {
  const d = daysBetween(DAILY_EPOCH, day);
  const N = PUZZLES.length;
  return DAILY_ORDER[((d % N) + N) % N];
}

const solvedCount = () => Object.keys(progress.solved).length;

function renderHome() {
  const g = game && !game.result ? game : null;
  $("btn-continue").hidden = !g;
  $("btn-play").hidden = Boolean(g);
  $("btn-options").textContent = t(g ? "newGame" : "gameOptions");
  if (g) {
    const move = g.moves.length + 1;
    $("continue-sub").textContent =
      g.mode === "ai"
        ? t("continueComputer", { level: levelName(g.level), size: sizeName(g.n), move })
        : t("continueDuo", { size: sizeName(g.n), move });
  }
  const s = settings.setup;
  $("play-sub").textContent = t("playSub", { level: levelName(s.level), size: sizeName(s.n), rule: ruleName(s.rule) });
  $("duo-sub").textContent = t("duoSub", { size: sizeName(settings.duo.n), rule: ruleName(settings.duo.rule) });
  const day = today();
  const idx = dailyIndex(day);
  const done = progress.days.includes(day);
  $("daily-sub").textContent = done
    ? t("dailyDone")
    : t("dailyTodo", { id: idx + 1, win: tn("winIn", PUZZLES[idx].fours + 1) });
  const run = streaks(new Set(progress.days), day).current;
  $("daily-streak").hidden = run < 1;
  $("daily-streak").textContent = tn("streak", run);
  $("puzzles-sub").textContent = t("puzzlesSub", { solved: solvedCount(), total: PUZZLES.length });
}

// ---- the puzzles

function svgIcon(id) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#${id}`);
  svg.appendChild(use);
  return svg;
}

function renderPuzzles() {
  const list = $("puzzle-list");
  list.textContent = "";
  const groups = new Map();
  PUZZLES.forEach((p, k) => {
    const moves = p.fours + 1;
    if (!groups.has(moves)) groups.set(moves, []);
    groups.get(moves).push(k);
  });
  for (const [moves, ids] of Array.from(groups).sort((a, b) => a[0] - b[0])) {
    const h = document.createElement("h3");
    h.textContent = tn("winInTitle", moves);
    const grid = document.createElement("div");
    grid.className = "tiles";
    for (const k of ids) {
      const solved = Boolean(progress.solved[k + 1]);
      const b = document.createElement("button");
      b.type = "button";
      b.className = solved ? "tile solved" : "tile";
      b.style.setProperty("--k", String(k));
      const num = document.createElement("span");
      num.textContent = String(k + 1);
      b.appendChild(num);
      if (solved) b.appendChild(svgIcon("i-check"));
      b.setAttribute(
        "aria-label",
        `${t("puzzleN", { id: k + 1 })}, ${tn("winIn", moves)}${solved ? `, ${t("solved")}` : ""}`,
      );
      b.addEventListener("click", () => navigate(`#/puzzle/${k + 1}`));
      grid.appendChild(b);
    }
    list.append(h, grid);
  }
}

function newPuzzleGame(idx) {
  const p = PUZZLES[idx];
  const parse = (s) => (s ? s.split(" ").map((c) => R.parseCoord(PUZZLE_SIZE, c)) : []);
  const mover = p.move === "w" ? R.WHITE : R.BLACK;
  return M.createGame({
    mode: "puzzle",
    n: PUZZLE_SIZE,
    rule: "free",
    setup: { b: parse(p.b), w: parse(p.w) },
    first: mover,
    human: mover,
    puzzle: idx + 1,
    started: Date.now(),
  });
}

/** Opens puzzle `id` (or today's): the one in progress if it is that one, else a fresh start. */
function openPuzzle(id) {
  const day = today();
  const daily = id === "daily";
  const idx = daily ? dailyIndex(day) : id - 1;
  if (!PUZZLES[idx]) return false;
  const same = puzzle && puzzle.g.puzzle === idx + 1 && !puzzle.g.result && puzzle.daily === (daily ? day : null);
  if (!same) {
    puzzle = { g: newPuzzleGame(idx), daily: daily ? day : null, shown: false };
    savePuzzle();
  }
  return true;
}

function fivePoints(cells, n, c) {
  const out = [];
  for (let q = 0; q < cells.length; q++) if (R.makesFive(cells, n, q, c, "free")) out.push(q);
  return out;
}

/** After the player's stone in a puzzle: a four that keeps the win gets its forced block; anything else goes back. */
function puzzleAfterMove(g, i) {
  const s = g.human;
  const o = R.other(s);
  const cells = M.cellsOf(g);
  const fives = fivePoints(cells, g.n, s);
  let verdict = null;
  if (!fives.length) verdict = "puzzleNotFour";
  else if (fivePoints(cells, g.n, o).length) verdict = "puzzleSlips";
  else if (fives.length === 1) {
    const after = cells.slice();
    after[fives[0]] = o;
    if (!solveFours(g.n, "free", after, s, 12, 1500)) verdict = "puzzleSlips";
  }
  if (verdict) {
    g.moves.pop();
    boardChange = "animate";
    message = { key: verdict };
    board.flash(i);
    sound.nope();
    buzz("error");
    savePuzzle();
    renderPlay();
    return;
  }
  answering = true;
  renderPlay();
  window.setTimeout(() => {
    answering = false;
    if (active() !== g || g.moves[g.moves.length - 1] !== i || g.result) return;
    const r = M.play(g, fives[0]);
    if (r.ok) {
      moved(fives[0], r.color);
      message = { key: "puzzleBlock", args: { cell: R.coord(g.n, fives[0]) } };
      savePuzzle();
    }
    renderPlay();
  }, 420);
}

/** The next move of a win by fours from the puzzle's position: the attacker's four or five, or the forced block. */
function solutionMove(g) {
  const cells = M.cellsOf(g);
  const s = g.human;
  if (M.toMove(g) === s) {
    const r = solveFours(g.n, "free", cells, s, 14, 2500);
    return r ? r.line[0] : -1;
  }
  const fives = fivePoints(cells, g.n, s);
  return fives.length ? fives[0] : -1;
}

function showSolution() {
  const g = puzzle && route.name === "puzzle" ? puzzle.g : null;
  if (!g || g.result || busy() || solutionMove(g) < 0) return;
  puzzle.shown = true;
  preview = -1;
  hint = -1;
  message = { key: "puzzleShown" };
  const step = () => {
    solutionTimer = 0;
    if (active() !== g || g.result) return;
    const m = solutionMove(g);
    const r = m >= 0 ? M.play(g, m) : { ok: false };
    if (r.ok) moved(m, r.color);
    savePuzzle();
    if (g.result) {
      finish(g);
      return;
    }
    renderPlay();
    if (r.ok) solutionTimer = window.setTimeout(step, calm ? 400 : 700);
  };
  solutionTimer = window.setTimeout(step, 250);
  renderPlay();
}

// ---- the game screen

function statusText(g) {
  if (message) return message.n !== undefined ? tn(message.key, message.n, message.args) : t(message.key, message.args);
  if (replay) return "";
  if (g.result) return resultTitle(g);
  const p = M.phase(g);
  if (p === "swapPlace") {
    if (g.mode === "duo") return t("swapPlaceDuo");
    return t(M.actor(g) === "human" ? "swapPlaceYou" : "swapPlaceAi");
  }
  if (p === "swapChoose") return t(M.actor(g) === "human" ? "swapChoose" : "thinking");
  if (g.mode === "puzzle") return t("puzzleStart", { side: sideName(g.human) });
  if (g.mode === "duo") return t("turnSide", { side: sideName(M.toMove(g)) });
  return t(M.actor(g) === "human" ? "turnYou" : "thinking");
}

function resultTitle(g) {
  const w = g.result ? g.result.winner : 0;
  if (g.mode === "puzzle") return t("puzzleSolved");
  if (!w) return t("draw");
  if (g.mode === "duo") return t("winFor", { side: sideName(w) });
  return t(w === g.human ? "youWin" : "youLose");
}

function renderSides(g) {
  const p = M.phase(g);
  const settled = p !== "swapPlace" && p !== "swapChoose";
  for (const c of [R.BLACK, R.WHITE]) {
    let name = sideName(c);
    let state = "";
    if (g.mode !== "duo" && settled) {
      name = c === g.human ? t("you") : t("computer");
      state = sideName(c);
    }
    const turn = !g.result && !replay && p !== "swapChoose" && M.toMove(g) === c;
    if (turn) {
      const waiting = thinking && M.actor(g) === "ai";
      state = waiting ? t("thinkingShort") : state ? `${state} · ${t("toMove")}` : t("toMove");
    }
    $(`side-${c}`).classList.toggle("active", turn);
    $(`side-${c}`).classList.toggle("thinking", turn && thinking && M.actor(g) === "ai");
    $(`side-${c}`).classList.toggle("winner", Boolean(g.result && g.result.winner === c && !replay));
    $(`side-${c}-name`).textContent = name;
    $(`side-${c}-state`).textContent = state;
  }
}

function renderPlay() {
  const g = shownGame();
  if (!g || route.name === "home" || route.name === "puzzles") return;
  let heading;
  if (replay && replay.from === "history") heading = t("replayGame");
  else if (g.mode === "ai") heading = t("vsLevel", { level: levelName(g.level) });
  else if (g.mode === "duo") heading = t("playDuo");
  else heading = puzzle && puzzle.daily ? t("dailyPuzzle") : t("puzzleN", { id: g.puzzle });
  $("play-heading").textContent = heading;
  $("play-detail").textContent =
    g.mode === "puzzle"
      ? `${t("puzzleN", { id: g.puzzle })} · ${tn("winIn", (PUZZLES[g.puzzle - 1] || { fours: 1 }).fours + 1)}`
      : t("detail", { size: sizeName(g.n), rule: ruleName(g.rule), opening: openingName(g.opening) });
  renderSides(g);
  const said = statusText(g);
  if ($("status").textContent !== said) {
    $("status").textContent = said;
    // A new line rises into place.
    $("status").classList.remove("fresh");
    void $("status").offsetWidth;
    $("status").classList.add("fresh");
  }

  const live = !replay;
  $("controls").hidden = !live;
  $("replay-bar").hidden = live;
  $("swap-bar").hidden = !(
    live &&
    g.mode === "ai" &&
    M.phase(g) === "swapChoose" &&
    M.actor(g) === "human" &&
    !thinking
  );
  const humanTurn = live && !g.result && M.actor(g) === "human" && M.phase(g) !== "swapChoose" && !busy();
  $("btn-undo").disabled = !(live && M.canUndo(g) && !busy());
  $("btn-hint").disabled = !(humanTurn && M.phase(g) === "play");
  $("btn-solution").hidden = g.mode !== "puzzle";
  $("btn-solution").disabled = !(humanTurn && g.mode === "puzzle");
  $("zoom-tip").hidden = !zoomTipDue(g);
  $("btn-place").hidden = !settings.confirm;
  $("btn-place").disabled = !(humanTurn && preview >= 0);
  $("place-text").textContent = preview >= 0 ? t("placeAt", { cell: R.coord(g.n, preview) }) : t("place");
  $("btn-new").hidden = g.mode === "puzzle" || !live;
  if (replay) {
    $("rp-pos").textContent = t("replayPos", { k: replay.k, total: replay.g.moves.length });
    $("rp-play-icon").setAttribute("href", replayTimer ? "#i-pause" : "#i-play");
    const label = t(replayTimer ? "rpPause" : "rpPlay");
    $("btn-rp-play").setAttribute("aria-label", label);
    $("btn-rp-play").title = label;
    $("btn-rp-first").disabled = $("btn-rp-prev").disabled = replay.k === 0;
    $("btn-rp-next").disabled = $("btn-rp-last").disabled = replay.k >= replay.g.moves.length;
    const total = replay.g.moves.length;
    $("rp-scrub").max = String(total);
    $("rp-scrub").value = String(replay.k);
    $("rp-scrub").setAttribute("aria-valuetext", t("replayPos", { k: replay.k, total }));
    $("rp-scrub").style.setProperty("--fill", `${total ? (100 * replay.k) / total : 0}%`);
  }
  renderBoard();
}

function whyMessage(g, why, i) {
  const cell = R.coord(g.n, i);
  if (why === "taken") return { key: "taken" };
  if (why === "opening") {
    if (g.moves.length === 0) return { key: "opening0" };
    return { key: "opening2", args: { d: R.openingDistance(g.opening) } };
  }
  return { key: `forbidden_${why}`, args: { cell } };
}

function onPointTap(i) {
  sound.unlock();
  const g = active();
  if (!g || replay || anyDialogOpen()) return;
  if (g.result || busy() || M.actor(g) !== "human" || M.phase(g) === "swapChoose") return;
  const cells = M.cellsOf(g);
  const why = M.whyNot(g, cells, i);
  if (why) {
    preview = -1;
    message = whyMessage(g, why, i);
    board.flash(i);
    sound.nope();
    buzz("error");
    renderPlay();
    return;
  }
  // By default a first tap only shows where the stone would go: the points are small, so a slip of the finger places
  // nothing. With "Place with one tap" switched on, the first tap places.
  if (settings.confirm && preview !== i) {
    preview = i;
    message = { key: "previewing", args: { cell: R.coord(g.n, i) } };
    buzz("light");
    renderPlay();
    return;
  }
  placeStone(g, i, cells);
}

function moved(i, color) {
  board.placed(i);
  // The knock and the vibration come together, as the stone lands, not as it is let go.
  const fall = calm ? 0 : DROP_FALL;
  sound.place(color, fall / 1000);
  if (fall) window.setTimeout(() => buzz("light"), fall);
  else buzz("light");
}

function placeStone(g, i, cells) {
  const r = M.play(g, i, cells || M.cellsOf(g));
  if (!r.ok) return;
  preview = -1;
  hint = -1;
  message = null;
  moved(i, r.color);
  if (g.mode === "puzzle") {
    if (g.result) {
      savePuzzle();
      finish(g);
    } else puzzleAfterMove(g, i);
    return;
  }
  if (g.opening === "swap" && g.mode === "duo" && g.moves.length === 3 && !g.result) message = { key: "swapDuo" };
  saveActive();
  if (g.result) {
    finish(g);
    return;
  }
  renderPlay();
  if (g.mode === "ai" && M.actor(g) === "ai") think();
}

// ---- the computer: in a worker when the phone offers one, else on the page

let worker = null;
let workerBroken = typeof Worker !== "function";
let askId = 0;
const waiting = new Map();

function ask(req) {
  return new Promise((resolve) => {
    const local = () =>
      window.setTimeout(() => {
        let r;
        try {
          r = answer(req);
        } catch (e) {
          r = { error: String(e) };
        }
        resolve(r);
      }, 0);
    if (!workerBroken && !worker) {
      try {
        worker = new Worker(new URL("./game/ai-worker.mjs", import.meta.url), { type: "module" });
        worker.onmessage = (e) => {
          const w = e.data && waiting.get(e.data.id);
          if (!w) return;
          waiting.delete(e.data.id);
          w.resolve(e.data.result);
        };
        worker.onerror = () => {
          // A phone whose web view cannot run this worker: the page thinks instead.
          workerBroken = true;
          try {
            worker.terminate();
          } catch (err) {
            // already gone
          }
          worker = null;
          const list = Array.from(waiting.values());
          waiting.clear();
          list.forEach((w) => w.local());
        };
      } catch (e) {
        workerBroken = true;
        worker = null;
      }
    }
    if (!worker) {
      local();
      return;
    }
    const id = ++askId;
    waiting.set(id, { resolve, local });
    worker.postMessage({ id, req });
  });
}

const seedFor = (g) => ((g.started || 1) + g.moves.length * 7919) >>> 0;

/** The computer's move from its answer: the answer when it is legal, else the first legal point. */
function aiMove(g, res, cells) {
  const m = res && !res.error ? res.move : -1;
  return m >= 0 && !M.whyNot(g, cells, m) ? m : M.legalMoves(g, cells)[0];
}

function think() {
  const g = game;
  if (!g || g.mode !== "ai" || g.result || thinking || M.actor(g) !== "ai") return;
  const token = ++thinkToken;
  thinking = true;
  renderPlay();
  const started = performance.now();
  const p = M.phase(g);
  let req;
  if (p === "swapPlace") req = { kind: "opening", n: g.n, seed: seedFor(g) };
  else if (p === "swapChoose") req = { kind: "side", n: g.n, rule: g.rule, cells: Array.from(M.cellsOf(g)) };
  else req = M.aiRequest(g, g.level, seedFor(g));
  ask(req).then((res) => {
    const wait = Math.max(0, MIN_THINK - (performance.now() - started));
    if (p !== "swapPlace" && p !== "swapChoose" && token === thinkToken && game === g) {
      // A glance of light travels to the chosen point and reaches it as the stone comes: never later than before.
      const m = aiMove(g, res, M.cellsOf(g));
      const ms = Math.min(300, Math.max(140, wait));
      window.setTimeout(
        () => {
          if (token === thinkToken && game === g && m !== undefined) board.tell(m, ms, M.toMove(g));
        },
        Math.max(0, wait - ms),
      );
    }
    window.setTimeout(() => {
      if (token !== thinkToken || game !== g) return;
      thinking = false;
      const ok = res && !res.error;
      if (p === "swapPlace") {
        const cells = M.cellsOf(g);
        let last = -1;
        for (const i of ok ? res.moves : []) if (M.phase(g) === "swapPlace" && M.play(g, i, cells).ok) last = i;
        while (M.phase(g) === "swapPlace") {
          last = M.legalMoves(g, cells)[0];
          M.play(g, last, cells);
        }
        moved(last, R.BLACK);
        message = null;
      } else if (p === "swapChoose") {
        const side = ok && res.side === R.WHITE ? R.WHITE : R.BLACK;
        M.chooseColors(g, R.other(side));
        message = { key: "swapAiTook", args: { side: sideName(side) } };
      } else {
        const cells = M.cellsOf(g);
        const m = aiMove(g, ok ? res : null, cells);
        if (m === undefined) return;
        const r = M.play(g, m, cells);
        moved(m, r.color);
        message = g.result ? null : { key: "aiPlayed", args: { cell: R.coord(g.n, m) } };
      }
      saveGame();
      if (g.result) {
        finish(g);
        return;
      }
      renderPlay();
      if (M.actor(g) === "ai") think();
    }, wait);
  });
}

function showHint() {
  const g = active();
  if (!g || replay || g.result || busy() || M.actor(g) !== "human" || M.phase(g) !== "play") return;
  const token = ++hintToken;
  hinting = true;
  preview = -1;
  message = { key: "hintThinking" };
  renderPlay();
  const done = (m) => {
    if (token !== hintToken || active() !== g) return;
    hinting = false;
    if (m >= 0 && !M.whyNot(g, M.cellsOf(g), m)) {
      hint = m;
      g.hints++;
      message = { key: "hintShow", args: { cell: R.coord(g.n, m) } };
      saveActive();
    } else message = null;
    renderPlay();
  };
  if (g.mode === "puzzle") {
    window.setTimeout(() => done(solutionMove(g)), 150);
    return;
  }
  const req = M.aiRequest(g, 2, seedFor(g) ^ 0x5bd1e995);
  req.ms = 600;
  ask(req).then((res) => done(res && !res.error ? res.move : -1));
}

function doUndo() {
  const g = active();
  if (!g || replay || !M.canUndo(g) || busy()) return;
  const taken = M.undo(g);
  preview = -1;
  hint = -1;
  message = { key: "undone", n: taken };
  saveActive();
  boardChange = "animate";
  if (taken) sound.lift();
  renderPlay();
  if (g.mode === "ai" && M.actor(g) === "ai") think();
}

// ---- the end of a game

function recordStats(g) {
  const w = g.result.winner;
  if (g.mode === "duo") {
    const d = stats.duo;
    d.played++;
    if (w === R.BLACK) d.black++;
    else if (w === R.WHITE) d.white++;
    else d.drawn++;
    return;
  }
  const s = stats.levels[g.level];
  s.played++;
  if (w === g.human) {
    s.won++;
    s.streak++;
    s.best = Math.max(s.best, s.streak);
    let own = 0;
    for (let k = 0; k < g.moves.length; k++) if (M.moverAt(g, k) === "human") own++;
    if (!s.fastest || own < s.fastest) s.fastest = own;
    if (!g.undos && !g.hints) s.clean++;
  } else if (w) {
    s.lost++;
    s.streak = 0;
  } else s.drawn++;
}

function addRecent(g, winner, resigned) {
  recent.unshift({ at: Date.now(), snap: M.snapshot(g), winner, resigned: Boolean(resigned) });
  recent = recent.slice(0, RECENT_MAX);
}

/** A game against the computer given up for a new one counts as a loss. */
function resign(g) {
  if (g.counted || g.mode !== "ai") return;
  g.counted = true;
  const s = stats.levels[g.level];
  s.played++;
  s.lost++;
  s.streak = 0;
  addRecent(g, R.other(g.human), true);
  saveRecords();
}

function recordPuzzle(g) {
  if (puzzle.shown) return;
  const day = today();
  progress.solved[g.puzzle] = progress.solved[g.puzzle] || day;
  if (puzzle.daily === day && !progress.days.includes(day)) progress.days.push(day);
}

function finish(g) {
  tickClock();
  if (g.n >= 15) zoomTold();
  const w = g.result.winner;
  const good = g.mode === "duo" ? w !== 0 : w === g.human;
  if (good) {
    sound.win(g.result.line ? g.result.line.length : 5);
    buzz("success");
  } else if (w) {
    sound.lose();
    buzz("heavy");
  } else sound.draw();
  wasCounted = g.counted;
  if (!g.counted) {
    g.counted = true;
    if (g.mode === "puzzle") recordPuzzle(g);
    else {
      recordStats(g);
      addRecent(g, w, false);
    }
    saveRecords();
  }
  if (g.mode === "puzzle") savePuzzle();
  else saveGame();
  renderPlay();
  // The board plays the ending first; the result card follows it, or comes at once after a tap on the board.
  board.celebrate(!w ? "draw" : good ? "win" : "lose");
  const where = route.name;
  window.clearTimeout(resultTimer);
  resultDue = () => {
    window.clearTimeout(resultTimer);
    resultTimer = 0;
    resultDue = null;
    if (route.name === where && active() === g && g.result && !replay && !anyDialogOpen()) showResult(g);
  };
  resultTimer = window.setTimeout(resultDue, calm ? QUIET_RESULT_MS : RESULT_MS);
}

function showResult(g) {
  const w = g.result.winner;
  $("result-title").textContent = resultTitle(g);
  const good = g.mode === "duo" || g.mode === "puzzle" ? w !== 0 : w === g.human;
  $("result-badge").className = `result-badge ${!w ? "draw" : good ? "win" : "lose"}`;
  const line = g.result.line;
  let own = 0;
  for (let k = 0; k < g.moves.length; k++) if (M.moverAt(g, k) === "human") own++;
  if (g.mode === "puzzle") {
    $("result-text").textContent =
      puzzle && puzzle.shown ? t("puzzleShown") : t("puzzleSolvedText", { moves: tn("movesCount", own) });
  } else if (line) {
    $("result-text").textContent = t("winText", {
      from: R.coord(g.n, line[0]),
      to: R.coord(g.n, line[line.length - 1]),
    });
  } else $("result-text").textContent = t("drawText");
  const figures = $("result-figures");
  figures.textContent = "";
  const add = (text) => {
    const li = document.createElement("li");
    li.textContent = text;
    figures.appendChild(li);
  };
  if (g.mode !== "puzzle") {
    add(tn("movesCount", g.moves.length));
    add(t("figTime", { time: duration(g.seconds) }));
    if (g.mode === "ai" && w === g.human) add(t("figStreak", { n: stats.levels[g.level].streak }));
    if (wasCounted) add(t("figCounted"));
  }
  $("btn-again").textContent = g.mode === "puzzle" ? t("nextPuzzle") : t("again");
  openDialog($("dlg-result"));
  $("btn-again").focus();
}

async function startGame(mode) {
  const g = game;
  if (g && !g.result) {
    let own = false;
    for (let k = 0; k < g.moves.length; k++) if (M.moverAt(g, k) === "human") own = true;
    if (own) {
      const ok = await confirmBox(
        t("newConfirmTitle"),
        t(g.mode === "ai" ? "newConfirmAi" : "newConfirmDuo"),
        t("newConfirmYes"),
      );
      if (!ok) return false;
      resign(g);
    }
  }
  thinkToken++;
  thinking = false;
  let human = R.BLACK;
  const s = mode === "ai" ? settings.setup : settings.duo;
  if (mode === "ai") {
    if (s.side === "white") human = R.WHITE;
    else if (s.side === "alternate") {
      human = settings.nextBlack ? R.BLACK : R.WHITE;
      settings.nextBlack = !settings.nextBlack;
    }
  }
  game = M.createGame({
    mode,
    level: mode === "ai" ? s.level : 0,
    n: s.n,
    rule: s.rule,
    opening: s.opening,
    human,
    started: Date.now(),
  });
  saveSettings();
  saveGame();
  if (route.name === "play") {
    stopTimers();
    replay = null;
    preview = -1;
    hint = -1;
    message = null;
    for (const dlg of document.querySelectorAll("dialog[open]")) closeDialog(dlg);
    board.zoomFit();
    clockStart = Date.now();
    boardChange = "animate";
    renderPlay();
    if (M.actor(game) === "ai") think();
  } else navigate("#/play");
  return true;
}

// ---- the new game sheet

const draft = { opp: "ai", level: 1, side: "black", size: 15, rule: "free", opening: "free" };
const RADIO_NAMES = ["opp", "level", "side", "size", "rule", "opening"];

function syncDraft() {
  for (const name of RADIO_NAMES) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
      r.checked = r.value === String(draft[name]);
    });
  }
  $("f-level").hidden = draft.opp !== "ai";
  $("f-side").hidden = draft.opp !== "ai";
}

for (const name of RADIO_NAMES) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      const v = r.value;
      draft[name] = name === "level" || name === "size" ? Number(v) : v;
      syncDraft();
    });
  });
}

function openNew(mode) {
  const s = settings.setup;
  const d = settings.duo;
  draft.opp = mode;
  draft.level = s.level;
  draft.side = s.side;
  const from = mode === "ai" ? s : d;
  draft.size = from.n;
  draft.rule = from.rule;
  draft.opening = from.opening;
  syncDraft();
  openDialog($("dlg-new"));
}

$("btn-start").addEventListener("click", () => {
  const into = draft.opp === "ai" ? settings.setup : settings.duo;
  into.n = draft.size;
  into.rule = draft.rule;
  into.opening = draft.opening;
  if (draft.opp === "ai") {
    into.level = draft.level;
    into.side = draft.side;
  }
  saveSettings();
  closeDialog($("dlg-new"));
  startGame(draft.opp);
});

// ---- moves and replay

function openMoves() {
  const g = shownGame();
  if (!g) return;
  const list = $("move-list");
  list.textContent = "";
  g.moves.forEach((i, k) => {
    const c = M.colorAt(g, k);
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "move";
    const num = document.createElement("span");
    num.className = "move-num";
    num.textContent = `${k + 1}.`;
    const dot = document.createElement("span");
    dot.className = c === R.BLACK ? "piece black" : "piece white";
    dot.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.textContent = R.coord(g.n, i);
    b.append(num, dot, name);
    b.setAttribute("aria-label", `${k + 1}. ${sideName(c)} ${R.coord(g.n, i)}`);
    b.addEventListener("click", () => {
      closeDialog($("dlg-moves"));
      startReplay(g, k + 1);
    });
    li.appendChild(b);
    list.appendChild(li);
  });
  $("moves-empty").hidden = g.moves.length > 0;
  $("btn-replay").disabled = !g.moves.length;
  openDialog($("dlg-moves"));
}

function startReplay(g, k) {
  window.clearTimeout(replayTimer);
  replayTimer = 0;
  if (!replay) replay = { g, k, from: "live" };
  else replay.k = k;
  preview = -1;
  message = null;
  renderPlay();
}

function setReplay(k) {
  if (!replay) return;
  const from = replay.k;
  replay.k = Math.max(0, Math.min(replay.g.moves.length, k));
  if (replay.k !== from) {
    // Stones land as the replay goes forward and lift off as it goes back; a jump moves them in turn, silently.
    if (replay.k === from + 1) sound.place(M.colorAt(replay.g, from), calm ? 0 : DROP_FALL / 1000);
    else if (replay.k === from - 1) sound.lift();
    boardChange = "animate";
  }
  if (replay.k > 0) board.show(replay.g.moves[replay.k - 1]);
  renderPlay();
}

function stopReplayTimer() {
  window.clearTimeout(replayTimer);
  replayTimer = 0;
}

function toggleReplayPlay() {
  if (!replay) return;
  if (replayTimer) {
    stopReplayTimer();
    renderPlay();
    return;
  }
  if (replay.k >= replay.g.moves.length) replay.k = 0;
  const step = () => {
    if (!replay) return;
    setReplay(replay.k + 1);
    if (replay.k < replay.g.moves.length) replayTimer = window.setTimeout(step, calm ? 500 : 750);
    else {
      replayTimer = 0;
      renderPlay();
    }
  };
  replayTimer = window.setTimeout(step, 300);
  renderPlay();
}

function endReplay() {
  stopReplayTimer();
  if (replay && replay.from === "history") {
    goBack("#/");
    return;
  }
  replay = null;
  renderPlay();
}

// ---- statistics

function openStats() {
  const box = $("stats-levels");
  box.textContent = "";
  stats.levels.forEach((s, k) => {
    const card = document.createElement("section");
    card.className = "stat-card";
    const h = document.createElement("h3");
    h.textContent = levelName(k);
    card.appendChild(h);
    if (!s.played) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = t("statsNone");
      card.appendChild(p);
    } else {
      const dl = document.createElement("dl");
      const pairs = [
        ["stPlayed", s.played],
        ["stWon", s.won],
        ["stLost", s.lost],
        ["stDrawn", s.drawn],
        ["stStreak", s.streak],
        ["stBest", s.best],
        ["stFastest", s.fastest ? tn("movesCount", s.fastest) : "–"],
        ["stClean", s.clean],
      ];
      for (const [key, value] of pairs) {
        const div = document.createElement("div");
        const dt = document.createElement("dt");
        dt.textContent = t(key);
        const dd = document.createElement("dd");
        dd.textContent = String(value);
        div.append(dt, dd);
        dl.appendChild(div);
      }
      card.appendChild(dl);
    }
    box.appendChild(card);
  });
  const d = stats.duo;
  $("stats-duo").textContent = d.played
    ? t("statsDuoLine", { played: d.played, black: d.black, white: d.white, drawn: d.drawn })
    : t("statsNone");
  const run = streaks(new Set(progress.days), today());
  $("stats-puzzles").textContent = t("statsPuzzleLine", {
    solved: solvedCount(),
    total: PUZZLES.length,
    streak: run.current,
    longest: run.longest,
  });
  const list = $("recent-list");
  list.textContent = "";
  recent.forEach((e, k) => {
    const g = e.snap;
    const level = levelName(Number(g.level) || 0);
    let title;
    if (g.mode === "duo")
      title = t("recentDuo", { result: e.winner ? t("winFor", { side: sideName(e.winner) }) : t("draw") });
    else if (!e.winner) title = t("recentDraw", { level });
    else title = t(e.winner === g.human ? "recentWon" : "recentLost", { level });
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "recent-item";
    const tt = document.createElement("span");
    tt.className = "recent-title";
    tt.textContent = title;
    const sub = document.createElement("span");
    sub.className = "recent-sub";
    sub.textContent = `${sizeName(g.n)} · ${tn("movesCount", g.moves.length)} · ${shortDate(e.at)}`;
    b.append(tt, sub, svgIcon("i-chev"));
    b.addEventListener("click", () => {
      closeDialog($("dlg-stats"));
      navigate(`#/replay/${k}`);
    });
    li.appendChild(b);
    list.appendChild(li);
  });
  $("recent-empty").hidden = recent.length > 0;
  openDialog($("dlg-stats"));
}

$("btn-reset-stats").addEventListener("click", async () => {
  closeDialog($("dlg-stats"));
  if (!(await confirmBox(t("resetTitle"), t("resetBody"), t("resetYes")))) return;
  stats = normStats(null);
  recent = [];
  saveRecords();
  openStats();
});

// ---- settings

const SWITCHES = {
  "set-coords": "coords",
  "set-numbers": "numbers",
  "set-forbidden": "forbidden",
  "set-sound": "sound",
  "set-vibration": "vibration",
};

function openSettings() {
  for (const name of ["style", "theme", "ui"]) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
      r.checked = r.value === settings[name];
    });
  }
  for (const [id, key] of Object.entries(SWITCHES)) $(id).checked = settings[key];
  $("set-onetap").checked = !settings.confirm;
  $("version").textContent = t("version", { version: VERSION });
  openDialog($("dlg-settings"));
}

for (const name of ["style", "theme", "ui"]) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      settings[name] = r.value;
      saveSettings();
      if (name === "ui") {
        i18n.setLang(uiLang());
        translatePage();
        $("version").textContent = t("version", { version: VERSION });
      }
      applyLook();
      rerender();
    });
  });
}

for (const [id, key] of Object.entries(SWITCHES)) {
  $(id).addEventListener("change", () => {
    settings[key] = Boolean($(id).checked);
    saveSettings();
    applyLook();
    rerender();
  });
}

// "Place with one tap" is the opposite of the saved `confirm` (two taps).
$("set-onetap").addEventListener("change", () => {
  settings.confirm = !$("set-onetap").checked;
  if (!settings.confirm) preview = -1;
  saveSettings();
  rerender();
});

function rerender() {
  if (route.name === "home") renderHome();
  else if (route.name === "puzzles") renderPuzzles();
  else renderPlay();
}

// ---- buttons

$("btn-help").addEventListener("click", () => openDialog($("dlg-help")));
$("btn-stats").addEventListener("click", openStats);
$("btn-settings").addEventListener("click", openSettings);
$("btn-continue").addEventListener("click", () => {
  sound.unlock();
  navigate("#/play");
});
$("btn-play").addEventListener("click", () => {
  sound.unlock();
  startGame("ai");
});
$("btn-options").addEventListener("click", () => openNew("ai"));
$("btn-duo").addEventListener("click", () => {
  sound.unlock();
  startGame("duo");
});
$("btn-daily").addEventListener("click", () => navigate("#/puzzle/daily"));
$("btn-puzzles").addEventListener("click", () => navigate("#/puzzles"));
$("btn-puzzles-back").addEventListener("click", () => goBack("#/"));
$("btn-play-back").addEventListener("click", () => goBack(route.name === "puzzle" ? "#/puzzles" : "#/"));
$("btn-moves").addEventListener("click", openMoves);
$("btn-new").addEventListener("click", () => openNew(game && game.mode === "duo" ? "duo" : "ai"));
$("btn-undo").addEventListener("click", doUndo);
$("btn-hint").addEventListener("click", showHint);
$("btn-solution").addEventListener("click", showSolution);
$("btn-place").addEventListener("click", () => {
  const g = active();
  if (g && preview >= 0) onPointTap(preview);
});
$("btn-zoom-in").addEventListener("click", () => board.zoomIn());
$("btn-zoom-out").addEventListener("click", () => board.zoomOut());
$("btn-zoom-fit").addEventListener("click", () => board.zoomFit());
$("btn-take-black").addEventListener("click", () => takeColour(R.BLACK));
$("btn-take-white").addEventListener("click", () => takeColour(R.WHITE));
$("btn-rp-first").addEventListener("click", () => setReplay(0));
$("btn-rp-prev").addEventListener("click", () => {
  stopReplayTimer();
  setReplay(replay ? replay.k - 1 : 0);
});
$("btn-rp-play").addEventListener("click", toggleReplayPlay);
$("btn-rp-next").addEventListener("click", () => {
  stopReplayTimer();
  setReplay(replay ? replay.k + 1 : 0);
});
$("btn-rp-last").addEventListener("click", () => setReplay(replay ? replay.g.moves.length : 0));
$("btn-rp-done").addEventListener("click", endReplay);
$("rp-scrub").addEventListener("input", () => {
  stopReplayTimer();
  setReplay(Number($("rp-scrub").value));
});
$("btn-replay").addEventListener("click", () => {
  const g = shownGame();
  closeDialog($("dlg-moves"));
  if (g) startReplay(g, 0);
});
$("btn-again").addEventListener("click", () => {
  closeDialog($("dlg-result"));
  const g = active();
  if (g && g.mode === "puzzle") navigate(`#/puzzle/${(g.puzzle % PUZZLES.length) + 1}`, true);
  else if (g) startGame(g.mode);
});
$("btn-review").addEventListener("click", () => {
  closeDialog($("dlg-result"));
  const g = active();
  if (g) startReplay(g, 0);
});
$("btn-result-close").addEventListener("click", () => closeDialog($("dlg-result")));
for (const id of ["new", "moves", "stats", "settings", "help"]) {
  $(`btn-${id}-close`).addEventListener("click", () => closeDialog($(`dlg-${id}`)));
}

function takeColour(c) {
  const g = game;
  if (!g || route.name !== "play" || !M.chooseColors(g, c)) return;
  message = null;
  saveGame();
  renderPlay();
  if (M.actor(g) === "ai") think();
}

// Messages stay until the player's next action, so a tap anywhere outside the board clears an old one.
window.addEventListener(
  "pointerdown",
  (e) => {
    const onBoard = e.target && typeof e.target.closest === "function" && e.target.closest("#board-wrap");
    if (!onBoard && message && route.name !== "home" && !busy()) {
      message = null;
      if ($("status")) {
        const g = shownGame();
        if (g) $("status").textContent = statusText(g);
      }
    }
  },
  true,
);

// ---- the clock, the phone's pause and turning

function tickClock() {
  const g = active();
  const now = Date.now();
  if (clockStart && g && !g.result) g.seconds += Math.min(600, (now - clockStart) / 1000);
  clockStart = clockStart && g && !g.result ? now : 0;
}

function onBackground() {
  tickClock();
  clockStart = 0;
  stopReplayTimer();
  if (game) saveGame();
  if (puzzle) savePuzzle();
  store.flush();
  sound.suspend();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) onBackground();
  else {
    const g = active();
    clockStart = g && !g.result ? Date.now() : 0;
  }
});
window.addEventListener("pagehide", onBackground);
// Going back fires both popstate and hashchange; the screen changes once.
window.addEventListener("popstate", () => {
  if (location.hash !== shownHash) onRoute();
});
window.addEventListener("hashchange", () => {
  if (location.hash !== shownHash) onRoute();
});

function onResize() {
  measureTextScale();
  if (route.name === "play" || route.name === "puzzle" || route.name === "replay") board.layout();
  else if (route.name === "home" && hero) hero.layout();
}
window.addEventListener("resize", onResize);
if (typeof ResizeObserver === "function") new ResizeObserver(() => board.layout()).observe($("board-wrap"));
const onLookChange = () => {
  applyLook();
  rerender();
};
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", onLookChange);
if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener("change", onLookChange);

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

async function start() {
  store.loadLocal();
  loadValues();
  if (host && (await store.loadKv(host))) loadValues();
  if (await hostReady()) {
    offerExit();
    try {
      canBuzz = Boolean(host.haptics && typeof host.supports === "function" && host.supports("haptics.impact"));
    } catch (e) {
      canBuzz = false;
    }
    try {
      if (host.app && typeof host.app.on === "function") host.app.on("pause", onBackground);
    } catch (e) {
      // An older host without the event: the page's own events above still save.
    }
  } else canBuzz = !host && typeof navigator.vibrate === "function";
  measureTextScale();
  i18n.setLang(uiLang());
  translatePage();
  applyLook();
  if (!history.state) history.replaceState({ d: 0 }, "", location.hash || "#/");
  onRoute();
}

start();
