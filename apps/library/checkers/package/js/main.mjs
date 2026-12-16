// Checkers: the page. Screens (start, practice, the game), the game against the computer or for two, the
// computer's turns in a worker, Undo and Redo, hints, the explanation of a refused move, the end of a game, replay,
// practice positions, statistics, settings and the app's life cycle. The rules live in js/game/, the board's
// drawing and motion in js/ui/.
import * as R from "./game/rules.mjs";
import * as M from "./game/match.mjs";
import { answer, defend, lead } from "./game/ai.mjs";
import { PRACTICE } from "./game/practice.mjs";
import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { STRINGS } from "./ui/strings.mjs";
import { createSound } from "./ui/sound.mjs";
import { createBoard, whenThree, canDraw3d } from "./ui/board.mjs";
import { BOARD_IDS, PIECE_IDS } from "./ui/looks.mjs";

const VERSION = "1.2.0";
const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("checkers", ["settings", "game", "practice", "stats", "recent", "progress"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

const MIN_THINK = 450; // the computer never answers faster than this, so its move can be seen coming
const RECENT_MAX = 20;
const RESULT_DELAY = 1100;

// ---- saved values

let settings = normSettings(null);
let stats = normStats(null);
let recent = [];
let progress = { solved: {} };
let game = null; // against the computer or for two
let drill = null; // the practice position in progress
let route = { name: "home" };
let shownHash = "";
let selected = -1;
let message = null; // { key, args, n } until the next action
let why = null; // the last refusal: { why, pieces, count }
let hintPath = null;
let thinking = false;
let animating = false;
let thinkToken = 0;
let replay = null; // { g, k, from: "live" | "history" }
let replayTimer = 0;
let resultTimer = 0;
let canBuzz = false;
let calm = false;
let has3d = false;
let THREE = null;
let shownScreen = "";
let clockStart = 0;
let facing = null; // passing the phone, while a move plays: the board still faces its player (true: dark), and so do the cards

function pick(v, list, fallback) {
  return list.includes(v) ? v : fallback;
}

function normSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    ui: pick(s.ui, ["auto", "en", "sk", "cs"], "auto"),
    theme: pick(s.theme, ["device", "light", "dark"], "device"),
    board: pick(s.board, BOARD_IDS, "walnut"),
    pieces: pick(s.pieces, PIECE_IDS, "ebony"),
    three: s.three !== false,
    marks: s.marks !== false,
    // Two players: across the table (the board stays) or passing the phone (the board turns to the player to move).
    seat: pick(s.seat, ["across", "pass"], "across"),
    sound: s.sound !== false,
    vibration: s.vibration !== false,
    rules: pick(s.rules, R.RULE_IDS, "english"),
    level: Number.isInteger(s.level) && s.level >= 0 && s.level <= 3 ? s.level : 1,
    side: pick(s.side, ["dark", "light", "alternate"], "alternate"),
    lastHuman: s.lastHuman === R.DARK ? R.DARK : R.LIGHT,
    opp: pick(s.opp, ["ai", "duo"], "ai"),
  };
}

function emptyLevel() {
  return { played: 0, won: 0, lost: 0, drawn: 0, streak: 0, best: 0 };
}

function normStats(raw) {
  const out = { sets: {} };
  for (const id of R.RULE_IDS) {
    const src = raw && raw.sets && raw.sets[id] ? raw.sets[id] : {};
    out.sets[id] = {
      levels: [0, 1, 2, 3].map((k) => Object.assign(emptyLevel(), (src.levels && src.levels[k]) || {})),
      duo: Object.assign({ played: 0, light: 0, dark: 0, drawn: 0 }, src.duo || {}),
    };
  }
  return out;
}

function loadValues() {
  settings = normSettings(store.get("settings"));
  stats = normStats(store.get("stats"));
  const r = store.get("recent");
  recent = r && Array.isArray(r.list) ? r.list.filter((e) => e && e.snap).slice(0, RECENT_MAX) : [];
  const p = store.get("progress");
  progress = { solved: p && p.solved && typeof p.solved === "object" ? p.solved : {} };
  const g = store.get("game");
  game = g ? M.normGame(g.snap || g) : null;
  if (game && game.mode === "practice") game = null;
  const d = store.get("practice");
  drill = d ? M.normGame(d.snap || d) : null;
  if (drill && (drill.mode !== "practice" || !drill.practice)) drill = null;
}

const saveSettings = () => store.set("settings", settings);
const saveGame = () => store.set("game", { snap: game ? M.snapshot(game) : null }, true);
const saveDrill = () => store.set("practice", { snap: drill ? M.snapshot(drill) : null }, true);
function saveRecords() {
  store.set("stats", stats);
  store.set("recent", { list: recent });
  store.set("progress", progress);
}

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
  // A radio's or switch's name sits on the input itself: its visible text is hidden from assistive technology,
  // and a name borrowed from hidden text does not reach Android's accessibility tree.
  document.querySelectorAll("[data-t-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.tAria));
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

function accent() {
  try {
    const v = getComputedStyle(root).getPropertyValue("--mark").trim();
    return v || "#d1495b";
  } catch (e) {
    return "#d1495b";
  }
}

function applyLook() {
  if (settings.theme === "device") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  calm = Boolean(motionQuery && motionQuery.matches);
  sound.setEnabled(settings.sound);
  board.setCalm(calm);
  board.use3d(THREE, has3d && settings.three);
  board.setLook({ board: settings.board, pieces: settings.pieces, dark: isDark() });
  root.classList.toggle("deep", board.kind === "3d");
}

let lastBuzz = 0;
const BUZZ = {
  place: "light",
  land: "light",
  capture: "medium",
  crown: "success",
  refuse: "warning",
  win: "success",
  lose: "heavy",
};
function buzz(kind) {
  const k = BUZZ[kind];
  if (!k || !canBuzz || !settings.vibration) return;
  const now = performance.now();
  if (now - lastBuzz < 45) return;
  lastBuzz = now;
  try {
    if (host && host.haptics) host.haptics.impact(k).catch(() => {});
    else if (navigator.vibrate) navigator.vibrate(k === "success" ? 25 : k === "warning" || k === "heavy" ? 40 : 10);
  } catch (e) {
    // no vibration after all
  }
}

// ---- names

const sideName = (c) => t(c > 0 ? "nameLight" : "nameDark");
const sideLow = (c) => t(c > 0 ? "nameLightLow" : "nameDarkLow");
const ruleName = (id) => t(`rule_${id}`);
const levelName = (k) => t(`level${k}`);

function duration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function shortDate(ms) {
  try {
    return new Intl.DateTimeFormat(i18n.lang, { day: "numeric", month: "short" }).format(new Date(ms));
  } catch (e) {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

// ---- the board

const board = createBoard({
  wrap: $("board-wrap"),
  cells: $("cells"),
  onTap: (sq) => onSquare(sq),
  canTap: (sq) => tapDoes(sq),
  labelFor: (sq) => squareLabel(sq),
  onSound: (kind) => sound.play(kind),
  onBuzz: (kind) => buzz(kind),
  onSkip: () => {
    if (resultTimer) showResultNow();
  },
});

function shown() {
  if (replay) return { g: replay.g, k: replay.k };
  const g = active();
  return g ? { g, k: g.moves.length } : null;
}

function active() {
  if (route.name === "drill") return drill;
  if (route.name === "play") return game;
  return null;
}

/** The pieces each side has captured up to move k, in the order taken: { 1: [...], -1: [...] }. */
function traysAt(g, k) {
  const l = M.line(g);
  const out = { 1: [], "-1": [] };
  for (let i = 0; i < k && i < l.moves.length; i++) {
    const pos = l.positions[i];
    for (const c of l.moves[i].caps) out[pos.side].push(pos.b[c]);
  }
  return out;
}

function flippedFor(g) {
  if (g.mode === "duo")
    return settings.seat === "pass" ? M.positionAt(g, replay ? replay.k : g.moves.length).side === R.DARK : false;
  return g.human === R.DARK;
}

/** Two players across the table: the board stays, light at the bottom, and the far player's side faces them. */
const across = (g) => g.mode === "duo" && settings.seat === "across";

function squareLabel(sq) {
  const s = shown();
  if (!s) return "";
  const rules = M.rulesOf(s.g);
  const p = M.positionAt(s.g, s.k).b[sq];
  const name = R.squareName(sq, rules);
  const piece = p
    ? t(p === 1 ? "pc_lightMan" : p === 2 ? "pc_lightKing" : p === -1 ? "pc_darkMan" : "pc_darkKing")
    : "";
  let label = piece ? t("sqPiece", { sq: name, piece }) : t("sqEmpty", { sq: name });
  if (sq === selected) label = t("sqSelected", { label });
  return label;
}

/** The marks for the position shown: the last move, the chosen piece and where it can go, a capture begun. */
function marksFor(g, k) {
  const m = { accent: accent() };
  const l = M.line(g);
  if (k > 0 && l.moves[k - 1]) m.last = [l.moves[k - 1].from, l.moves[k - 1].to];
  if (replay || g.result) return m;
  if (g.pending && g.pending.length) {
    m.path = g.pending.slice();
    const going = M.pendingMoves(g);
    const step = g.pending.length;
    m.selected = g.pending[step - 1];
    m.dim = going.length ? going[0].caps.slice(0, step - 1) : [];
    if (settings.marks) m.targets = uniqueTargets(going.map((x) => ({ sq: x.path[step], capture: true })));
  } else if (selected >= 0) {
    m.selected = selected;
    if (settings.marks) {
      const mine = M.legal(g).filter((x) => x.from === selected);
      m.targets = uniqueTargets(mine.map((x) => ({ sq: x.path[1], capture: x.caps.length > 0 })));
    }
  }
  if (why && why.pieces && !g.pending) m.must = why.pieces;
  else if (settings.marks && M.actor(g) === "human" && selected < 0 && !g.pending) {
    const legal = M.legal(g);
    if (legal.length && legal[0].caps.length) m.must = Array.from(new Set(legal.map((x) => x.from)));
  }
  if (hintPath) m.hint = hintPath;
  return m;
}

function uniqueTargets(list) {
  const seen = new Set();
  return list.filter((x) => (seen.has(x.sq) ? false : seen.add(x.sq)));
}

/** The position with a capture begun: the piece stands on its last landing. */
function boardShown(g, k) {
  const b = Int8Array.from(M.positionAt(g, k).b);
  if (!replay && g.pending && g.pending.length > 1) {
    const from = g.pending[0];
    const at = g.pending[g.pending.length - 1];
    b[at] = b[from];
    b[from] = 0;
  }
  return b;
}

function renderBoard(pulse) {
  const s = shown();
  if (!s) return;
  const rules = M.rulesOf(s.g);
  board.show({
    n: rules.n,
    b: boardShown(s.g, s.k),
    trays: traysAt(s.g, s.k),
    max: rules.rows * (rules.n / 2),
    flipped: flippedFor(s.g),
  });
  board.setMarks(marksFor(s.g, s.k), pulse);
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

const anyDialogOpen = () => Boolean(document.querySelector("dialog[open]"));

document.querySelectorAll("dialog").forEach((dlg) => {
  dlg.addEventListener("close", () => {
    const el = returnFocus.get(dlg);
    returnFocus.delete(dlg);
    if (el && el.isConnected && typeof el.focus === "function" && !anyDialogOpen()) el.focus({ preventScroll: true });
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

// ---- navigation: a new history entry only from a tap; Back steps back through them

function parseRoute(hash) {
  const parts = String(hash || "")
    .replace(/^#\/?/, "")
    .split("/")
    .filter(Boolean);
  if (parts[0] === "play") return { name: "play" };
  if (parts[0] === "practice" && parts[1]) {
    const id = Number(parts[1]);
    if (Number.isInteger(id) && PRACTICE.some((p) => p.id === id)) return { name: "drill", id };
  }
  if (parts[0] === "practice") return { name: "practice" };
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

const SCREEN_ORDER = { home: 0, practice: 1, play: 2 };

function showScreen(name) {
  for (const s of ["home", "practice", "play"]) $(`screen-${s}`).hidden = s !== name;
  if (name === shownScreen) return;
  const el = $(`screen-${name}`);
  el.classList.remove("enter-fwd", "enter-back");
  void el.offsetWidth;
  el.classList.add(shownScreen && SCREEN_ORDER[name] < SCREEN_ORDER[shownScreen] ? "enter-back" : "enter-fwd");
  if (name === "play") el.scrollTop = 0;
  shownScreen = name;
}

function stopTimers() {
  window.clearTimeout(replayTimer);
  replayTimer = 0;
  window.clearTimeout(resultTimer);
  resultTimer = 0;
}

function onRoute() {
  if (location.hash === shownHash) return;
  if (tickClock()) saveCurrent();
  stopTimers();
  board.skip();
  replay = null;
  selected = -1;
  message = null;
  why = null;
  hintPath = null;
  thinkToken++;
  thinking = false;
  shownHash = location.hash;
  for (const dlg of document.querySelectorAll("dialog[open]")) closeDialog(dlg);
  let next = parseRoute(location.hash);
  if (next.name === "play" && !game) next = { name: "home" };
  if (next.name === "drill" && !openDrill(next.id)) next = { name: "home" };
  if (next.name === "replay") {
    const e = recent[next.k];
    const g = e ? M.normGame(e.snap) : null;
    if (g) replay = { g, k: 0, from: "history" };
    else next = { name: "home" };
  }
  // A link to a screen that cannot open here (no game, an unknown position) lands on the start screen, and its
  // address says so, so the next tap that opens it is a real change of address.
  if (next.name === "home" && parseRoute(location.hash).name !== "home") {
    history.replaceState(history.state, "", "#/");
    shownHash = location.hash;
  }
  route = next;
  if (next.name === "home") {
    showScreen("home");
    renderHome();
  } else if (next.name === "practice") {
    showScreen("practice");
    renderPractice();
  } else {
    showScreen("play");
    renderPlay(true);
    board.layout();
    const g = active();
    clockStart = g && !g.result && !exitPending && !document.hidden && !hostPaused ? Date.now() : 0;
    if (g && !replay && !g.result && M.actor(g) === "ai") think();
  }
}

// ---- the start screen

function opponentName(g) {
  return g.mode === "duo" ? t("oppDuo") : levelName(g.level);
}

function renderHome() {
  const live = game && !game.result;
  $("btn-continue").hidden = !live;
  $("btn-play").hidden = Boolean(live);
  $("btn-options").textContent = t(live ? "newGame" : "gameOptions");
  if (live) {
    $("continue-sub").textContent = t("continueSub", {
      rules: t(`ruleShort_${game.rules}`),
      who: opponentName(game),
      n: Math.floor(game.moves.length / 2) + 1,
    });
  }
  $("play-sub").textContent = t("playSub", { rules: ruleName(settings.rules), level: levelName(settings.level) });
  const done = PRACTICE.filter((p) => progress.solved[p.id]).length;
  $("practice-sub").textContent = t("practiceDone", { done, total: PRACTICE.length });
}

// ---- practice

function renderPractice() {
  const list = $("practice-list");
  list.textContent = "";
  for (const id of R.RULE_IDS) {
    const items = PRACTICE.filter((p) => p.rules === id);
    if (!items.length) continue;
    const h = document.createElement("h3");
    h.textContent = ruleName(id);
    list.appendChild(h);
    const grid = document.createElement("div");
    grid.className = "tiles";
    for (const p of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tile${progress.solved[p.id] ? " solved" : ""}`;
      const num = document.createElement("span");
      num.className = "tile-num";
      num.textContent = String(p.id);
      const text = document.createElement("span");
      text.className = "tile-text";
      const title = document.createElement("span");
      title.className = "tile-title";
      title.textContent = t("practiceItem", { n: p.id });
      const sub = document.createElement("span");
      sub.className = "tile-sub";
      sub.textContent = tn("practiceGoal", p.goal, { sideLow: sideLow(p.side) });
      text.append(title, sub);
      b.append(num, text);
      if (progress.solved[p.id]) {
        const mark = document.createElement("span");
        mark.className = "tile-mark";
        mark.textContent = t("practiceSolvedMark");
        b.appendChild(mark);
      }
      b.setAttribute(
        "aria-label",
        `${t("practiceItem", { n: p.id })}, ${sub.textContent}${progress.solved[p.id] ? `, ${t("practiceSolvedMark")}` : ""}`,
      );
      b.addEventListener("click", () => navigate(`#/practice/${p.id}`));
      grid.appendChild(b);
    }
    list.appendChild(grid);
  }
}

function newDrill(p) {
  const rules = R.ruleset(p.rules);
  const b = Array.from(R.boardFromText(p.board.join("\n"), rules.n));
  return M.createGame({
    rules: p.rules,
    mode: "practice",
    human: p.side,
    start: { b, side: p.side },
    practice: { id: p.id, goal: p.goal, depth: p.depth, start: lead(Int8Array.from(b), p.side) },
  });
}

function openDrill(id) {
  const p = PRACTICE.find((x) => x.id === id);
  if (!p) return false;
  if (!drill || !drill.practice || drill.practice.id !== id) {
    drill = newDrill(p);
    saveDrill();
  }
  return true;
}

function drillGain(g) {
  return lead(M.position(g).b, g.human) - g.practice.start;
}

function drillSolved(g) {
  const pos = M.position(g);
  const moves = R.legalMoves(pos, M.rulesOf(g));
  if (!moves.length && pos.side !== g.human) return true;
  return drillGain(g) >= g.practice.goal && !(moves.length && moves[0].caps.length);
}

// ---- the game screen

function statusText(g) {
  if (replay) return t("rpPos", { k: replay.k, total: replay.g.moves.length });
  if (message) return message.n !== undefined ? tn(message.key, message.n, message.args) : t(message.key, message.args);
  if (g.result) return t("statusOver");
  if (thinking) return t("statusThinking");
  if (g.mode === "practice") return tn("practiceStatus", g.practice.goal, { sideLow: sideLow(g.human) });
  if (g.pending) return t("statusContinue");
  const legal = M.legal(g);
  const mustCapture = legal.length && legal[0].caps.length;
  if (g.mode === "duo")
    return (
      t("statusSideMove", { sideLow: sideLow(M.sideToMove(g)) }) + (mustCapture ? ` ${t("statusMustCapture")}` : "")
    );
  if (selected >= 0) return t("statusPickTarget");
  return mustCapture ? `${t("statusMustCapture")}` : t("statusYourMove");
}

function resultTitle(g) {
  const r = g.result;
  if (!r) return "";
  if (r.why === "solved") return t("resultSolved");
  if (r.winner === 0) return t("resultDraw");
  if (g.mode === "ai") return r.winner === g.human ? t("resultWin") : t("resultLose");
  return t("resultSideWins", { sideLow: sideLow(r.winner) });
}

function renderSides(g, k) {
  const pos = M.positionAt(g, k);
  const c = R.count(pos.b);
  const flipped = facing === null ? flippedFor(g) : facing;
  const bottom = flipped ? R.DARK : R.LIGHT;
  const live = !replay && !g.result;
  // Across the table the near player's card sits below the board, the far player's above it turned to face them,
  // and the messages turn to the far player while it is their move.
  const far = across(g);
  const near = far ? $("players-near") : $("players");
  if ($("side-bottom").parentNode !== near) near.appendChild($("side-bottom"));
  $("players-near").hidden = !far;
  $("players").classList.toggle("solo", far);
  $("side-top").classList.toggle("far", far);
  $("status-row").classList.toggle("far", far && live && pos.side === -bottom);
  for (const [id, side] of [
    ["bottom", bottom],
    ["top", -bottom],
  ]) {
    let name = sideName(side);
    if (g.mode === "ai") name = side === g.human ? t("you") : t("computer");
    if (g.mode === "practice") name = side === g.human ? t("you") : t("computer");
    $(`side-${id}-name`).textContent = name;
    $(`side-${id}-state`).textContent = tn("pieces", side > 0 ? c.light : c.dark);
    $(`side-${id}-piece`).className = `piece ${side > 0 ? "light" : "dark"} p-${settings.pieces}`;
    const el = $(`side-${id}`);
    el.classList.toggle("active", live && pos.side === side);
    el.classList.toggle("thinking", live && thinking && pos.side === side);
    el.classList.toggle("winner", Boolean(g.result && g.result.winner === side && !replay));
  }
}

function renderPlay(pulse) {
  const s = shown();
  if (!s) return;
  const g = s.g;
  const rules = M.rulesOf(g);
  $("play-heading").textContent = ruleName(rules.id);
  const detail =
    g.mode === "practice"
      ? t("practiceItem", { n: g.practice.id })
      : g.mode === "duo"
        ? t("oppDuo")
        : levelName(g.level);
  $("play-detail").textContent = detail;
  renderSides(g, s.k);
  $("status").textContent = statusText(g);
  $("status").classList.remove("fresh");
  void $("status").offsetWidth;
  $("status").classList.add("fresh");
  $("btn-why").hidden = !why || Boolean(replay);
  $("replay-bar").hidden = !replay;
  $("controls").hidden = Boolean(replay);
  const live = !replay && !g.result;
  const yours = live && M.actor(g) === "human" && !thinking;
  $("btn-undo").disabled = replay || thinking || !M.canUndo(g);
  $("btn-redo").disabled = replay || thinking || !M.canRedo(g) || g.mode === "practice";
  $("btn-redo").hidden = g.mode === "practice";
  $("btn-hint").disabled = !yours || g.mode === "practice";
  $("btn-hint").hidden = g.mode === "practice";
  $("btn-solution").hidden = g.mode !== "practice";
  $("btn-menu").hidden = g.mode === "practice" || Boolean(replay);
  if (replay) {
    $("rp-scrub").max = String(replay.g.moves.length);
    $("rp-scrub").value = String(replay.k);
    $("rp-pos").textContent = t("rpPos", { k: replay.k, total: replay.g.moves.length });
    $("rp-play-icon").setAttribute("href", replayTimer ? "#i-pause" : "#i-play");
    $("btn-rp-play").setAttribute("aria-label", t(replayTimer ? "rpPause" : "rpPlay"));
  }
  renderBoard(pulse);
}

// ---- taps on the board

/** Whether a tap on a square does something now: picks a piece that can move, plays or goes on with a move. */
function tapDoes(sq) {
  const g = active();
  if (!g || replay || g.result || animating || thinking || M.actor(g) !== "human") return false;
  if (g.pending && g.pending.length) {
    const step = g.pending.length;
    return M.pendingMoves(g).some((m) => m.path[step] === sq || m.to === sq);
  }
  const legal = M.legal(g);
  if (sq === selected || legal.some((m) => m.from === sq)) return true;
  if (selected >= 0) return legal.some((m) => m.from === selected && (m.path[1] === sq || m.to === sq));
  const ends = legal.filter((m) => m.to === sq);
  return ends.length > 0 && new Set(ends.map((m) => m.from)).size === 1;
}

function refuse(sq, reason) {
  why = reason && reason.why !== "empty" ? reason : null;
  selected = reason && reason.pieces && reason.pieces.length === 1 ? -1 : selected;
  message = why ? (why.why === "most" ? { key: "why_most", n: why.count } : { key: `why_${why.why}` }) : null;
  board.refuse(sq);
  sound.play("refuse");
  buzz("refuse");
  renderPlay(true);
}

function onSquare(sq) {
  const g = active();
  if (!g || replay || g.result || animating || thinking || M.actor(g) !== "human") return;
  sound.unlock();
  const pos = M.position(g);
  const rules = M.rulesOf(g);
  const legal = M.legal(g);
  hintPath = null;
  if (g.pending && g.pending.length) {
    if (sq === g.pending[g.pending.length - 1]) return;
    const r = M.stepTo(g, g.pending.concat([sq]));
    why = null;
    message = null;
    if (r && r.done) return commit(g, r.done, g.pending.slice());
    if (r && r.more) return stepped(g);
    return refuse(sq, { why: "continue", pieces: [g.pending[0]] });
  }
  const own = pos.b[sq] * pos.side > 0;
  if (own) {
    if (sq === selected) {
      selected = -1;
      renderPlay();
      return;
    }
    const reason = R.whyNot(pos, rules, sq, -1, legal);
    if (reason) return refuse(sq, reason);
    why = null;
    message = null;
    selected = sq;
    sound.play("select");
    renderPlay();
    return;
  }
  if (selected >= 0) {
    const from = selected;
    const r = M.stepTo(g, [from, sq]);
    if (r && r.done) {
      why = null;
      message = null;
      return commit(g, r.done, null);
    }
    if (r && r.more) {
      why = null;
      message = null;
      selected = -1;
      return stepped(g);
    }
    return refuse(sq, R.whyNot(pos, rules, from, sq, legal) || { why: "blocked" });
  }
  if (pos.b[sq]) return refuse(sq, { why: "notYours" });
  // A tap on an empty square that only one move can reach plays it.
  const ends = legal.filter((m) => m.to === sq);
  if (
    ends.length &&
    ends.every((m) => R.moveKey(m) === R.moveKey(ends[0])) &&
    new Set(ends.map((m) => m.from)).size === 1
  ) {
    why = null;
    message = null;
    return commit(g, ends[0], null);
  }
}

/** A step of a capture made square by square: the piece hops to its new landing. */
async function stepped(g) {
  const p = g.pending;
  const before = M.position(g).b.slice();
  if (p.length > 2) {
    before[p[p.length - 2]] = before[p[0]];
    if (p[p.length - 2] !== p[0]) before[p[0]] = 0;
  }
  saveCurrent();
  animating = true;
  renderPlay();
  const from = p[p.length - 2];
  await board.move({
    before,
    move: { from, to: p[p.length - 1], path: [from, p[p.length - 1]], caps: [] },
    side: M.sideToMove(g),
    trays: traysAt(g, g.moves.length),
    crown: false,
  });
  animating = false;
  renderPlay();
}

function saveCurrent() {
  if (route.name === "drill") saveDrill();
  else saveGame();
}

/** Plays a move: the rules first, then its motion, then the next turn. */
async function commit(g, move, pendingPath) {
  const pos = M.position(g);
  const side = pos.side;
  const before = Int8Array.from(pos.b);
  const trays = traysAt(g, g.moves.length);
  let shownMove = move;
  if (pendingPath && pendingPath.length > 1) {
    // The piece already stands on its last landing: the motion goes on from there, and every capture flies.
    const at = pendingPath[pendingPath.length - 1];
    before[at] = before[move.from];
    if (at !== move.from) before[move.from] = 0;
    shownMove = Object.assign({}, move, { from: at, path: move.path.slice(pendingPath.length - 1) });
  }
  selected = -1;
  hintPath = null;
  why = null;
  const result = M.play(g, move);
  saveCurrent();
  animating = true;
  const turning = g.mode === "duo" && settings.seat === "pass" && !result;
  if (turning) facing = side === R.DARK;
  renderSidesOnly(g);
  await board.move({ before, move: shownMove, side, trays, crown: move.crown });
  animating = false;
  facing = null;
  if (active() !== g) return;
  if (turning) board.face(M.sideToMove(g) === R.DARK, true);
  if (g.mode === "practice") return afterDrillMove(g);
  renderPlay(true);
  if (result) finish(g);
  else if (M.actor(g) === "ai") think();
}

function renderSidesOnly(g) {
  renderSides(g, g.moves.length);
  $("status").textContent = statusText(g);
  $("btn-why").hidden = true;
  $("btn-undo").disabled = true;
  $("btn-redo").disabled = true;
  $("btn-hint").disabled = true;
}

// ---- the computer

let worker = null;
let workerBroken = typeof Worker !== "function";
let askId = 0;
const waiting = new Map();

function ask(kind, req) {
  if (!workerBroken && !worker) {
    try {
      worker = new Worker(new URL("./game/ai-worker.mjs", import.meta.url), { type: "module" });
      worker.onmessage = (e) => {
        const w = waiting.get(e.data && e.data.id);
        if (w) {
          waiting.delete(e.data.id);
          w(e.data.result);
        }
      };
      worker.onerror = () => {
        workerBroken = true;
        worker = null;
        for (const [id, w] of waiting) {
          waiting.delete(id);
          w(null);
        }
      };
    } catch (e) {
      workerBroken = true;
      worker = null;
    }
  }
  if (workerBroken || !worker) {
    // No worker here: think on the page in a shorter time, after the screen has drawn.
    return new Promise((resolve) => {
      window.setTimeout(() => {
        try {
          resolve(
            kind === "defend" ? defend(req) : answer(Object.assign({}, req, { ms: Math.min(700, req.ms || 700) })),
          );
        } catch (e) {
          resolve(null);
        }
      }, 30);
    });
  }
  const id = ++askId;
  return new Promise((resolve) => {
    waiting.set(id, (r) => resolve(r));
    worker.postMessage({ id, kind, req });
  });
}

function findMove(g, r) {
  if (!r || !r.path) return null;
  return M.legal(g).find((m) => m.path.length === r.path.length && m.path.every((sq, i) => sq === r.path[i])) || null;
}

async function think() {
  const g = active();
  if (!g || g.result || M.actor(g) !== "ai" || thinking) return;
  const token = ++thinkToken;
  thinking = true;
  renderPlay();
  const started = performance.now();
  const seed = ((g.started % 100000) + g.moves.length * 7919) >>> 0;
  const r = await ask("move", M.aiRequest(g, g.level, seed));
  const wait = MIN_THINK - (performance.now() - started);
  if (wait > 0) await new Promise((res) => window.setTimeout(res, wait));
  await waitForPlay();
  if (token !== thinkToken || active() !== g) return;
  thinking = false;
  const m = findMove(g, r) || M.legal(g)[0];
  if (!m) {
    message = { key: "computerError" };
    renderPlay();
    return;
  }
  message = { key: "statusComputerMoved", args: { move: R.moveName(m, M.rulesOf(g)) } };
  commit(g, m, null);
}

async function showHint() {
  const g = active();
  if (!g || g.result || M.actor(g) !== "human" || thinking || animating) return;
  g.pending = null;
  selected = -1;
  thinking = true;
  renderPlay();
  const token = ++thinkToken;
  const r = await ask("move", Object.assign(M.aiRequest(g, 3, 7), { ms: 800 }));
  await waitForPlay();
  if (token !== thinkToken || active() !== g) return;
  thinking = false;
  const m = findMove(g, r);
  if (m) {
    g.hints++;
    hintPath = m.path.slice();
    message = { key: "statusHint", args: { move: R.moveName(m, M.rulesOf(g)) } };
    sound.play("hint");
    saveCurrent();
  }
  renderPlay(true);
}

// ---- practice turns

async function afterDrillMove(g) {
  if (drillSolved(g)) return finishDrill(g);
  const pos = M.position(g);
  if (pos.side === g.human) {
    message = { key: "practiceGood" };
    renderPlay();
    return;
  }
  thinking = true;
  renderPlay();
  const token = ++thinkToken;
  const left = Math.max(1, g.practice.depth - g.moves.length);
  const r = await ask("defend", {
    b: Array.from(pos.b),
    side: pos.side,
    rules: g.rules,
    solver: g.human,
    start: g.practice.start,
    goal: g.practice.goal,
    depth: left,
  });
  if (token !== thinkToken || active() !== g) return;
  thinking = false;
  if (!r || !r.holds) {
    // That move lets the other side off: take it back and say so.
    message = { key: "practiceWrong" };
    sound.play("refuse");
    buzz("refuse");
    M.undo(g);
    g.redo = [];
    saveDrill();
    renderPlay(true);
    return;
  }
  const m = findMove(g, r.reply);
  if (!m) return finishDrill(g);
  await new Promise((res) => window.setTimeout(res, 260));
  if (token !== thinkToken || active() !== g) return;
  message = { key: "practiceGood" };
  const before = Int8Array.from(pos.b);
  const trays = traysAt(g, g.moves.length);
  M.play(g, m);
  g.redo = [];
  saveDrill();
  animating = true;
  renderSidesOnly(g);
  await board.move({ before, move: m, side: pos.side, trays, crown: m.crown });
  animating = false;
  if (active() !== g) return;
  if (drillSolved(g)) return finishDrill(g);
  renderPlay(true);
}

function finishDrill(g) {
  g.result = { winner: g.human, why: "solved" };
  progress.solved[g.practice.id] = true;
  saveDrill();
  saveRecords();
  message = { key: "practiceWon" };
  renderPlay();
  board.cheer(M.position(g).b, g.human);
  sound.play("win");
  buzz("win");
  queueResult(g);
}

function showSolution() {
  const g = active();
  if (!g || g.mode !== "practice") return;
  const p = PRACTICE.find((x) => x.id === g.practice.id);
  if (!p) return;
  const sol = newDrill(p);
  for (const name of p.line) {
    const m = R.parseMove(M.position(sol), M.rulesOf(sol), name);
    if (!m) break;
    M.play(sol, m);
  }
  message = { key: "solutionIs", args: { line: p.line.join(", ") } };
  startReplay(sol, 0, "live");
  toggleReplayPlay();
}

// ---- Undo, Redo, resign, a draw

function doUndo() {
  const g = active();
  if (!g || thinking) return;
  board.skip();
  if (!M.undo(g)) return;
  thinkToken++;
  selected = -1;
  hintPath = null;
  why = null;
  message = { key: "statusUndone" };
  saveCurrent();
  renderPlay();
}

function doRedo() {
  const g = active();
  if (!g || thinking) return;
  board.skip();
  const played = M.redo(g);
  if (!played.length) return;
  selected = -1;
  hintPath = null;
  why = null;
  message = { key: "statusRedone" };
  saveCurrent();
  renderPlay();
  if (g.result) finish(g);
  else if (M.actor(g) === "ai") think();
}

async function doResign() {
  closeDialog($("dlg-menu"));
  const g = game;
  if (!g || g.result || route.name !== "play") return;
  const side = g.mode === "ai" ? g.human : M.sideToMove(g);
  const body =
    g.mode === "ai" ? t("resignBody") : t("resignBodyDuo", { side: sideName(side), otherLow: sideLow(-side) });
  if (!(await confirmBox(t("resignTitle"), body, t("resign")))) return;
  thinkToken++;
  thinking = false;
  M.resign(g, side);
  saveGame();
  renderPlay();
  finish(g);
}

async function doOfferDraw() {
  closeDialog($("dlg-menu"));
  const g = game;
  if (!g || g.result || route.name !== "play") return;
  if (g.mode === "duo") {
    const side = M.sideToMove(g);
    if (
      !(await confirmBox(
        t("drawTitleDuo", { side: sideName(side) }),
        t("drawBodyDuo", { other: sideName(-side) }),
        t("drawYes"),
      ))
    )
      return;
    M.agreeDraw(g);
    saveGame();
    renderPlay();
    finish(g);
    return;
  }
  if (!(await confirmBox(t("drawTitle"), t("drawBody"), t("drawAsk")))) return;
  const pos = M.position(g);
  // The computer judges the position from its own side: it accepts when it sees no clear lead.
  const r = await ask("move", { b: Array.from(pos.b), side: -g.human, rules: g.rules, level: 2, seed: 3 });
  await waitForPlay();
  if (g !== active() || g.result) return;
  const score = r && typeof r.score === "number" ? r.score : 0;
  const tooEarly = g.moves.length < 16 || (g.offered >= 0 && g.moves.length - g.offered < 10);
  g.offered = g.moves.length;
  if (score <= 40 && !tooEarly) {
    M.agreeDraw(g);
    message = { key: "statusDrawAccepted" };
    saveGame();
    renderPlay();
    finish(g);
  } else {
    message = { key: "statusDrawDeclined" };
    saveGame();
    renderPlay();
  }
}

// ---- the end of a game

function recordStats(g) {
  const set = stats.sets[g.rules];
  if (g.mode === "duo") {
    set.duo.played++;
    if (g.result.winner > 0) set.duo.light++;
    else if (g.result.winner < 0) set.duo.dark++;
    else set.duo.drawn++;
    return;
  }
  const s = set.levels[g.level];
  s.played++;
  if (g.result.winner === 0) {
    s.drawn++;
    s.streak = 0;
  } else if (g.result.winner === g.human) {
    s.won++;
    s.streak++;
    s.best = Math.max(s.best, s.streak);
  } else {
    s.lost++;
    s.streak = 0;
  }
}

function finish(g) {
  if (g.mode === "practice") return;
  if (!g.counted) {
    g.counted = true;
    recordStats(g);
    recent.unshift({ at: Date.now(), snap: M.snapshot(g) });
    recent = recent.slice(0, RECENT_MAX);
    saveRecords();
  }
  tickClock();
  saveGame();
  const won = g.mode === "ai" ? g.result.winner === g.human : g.result.winner !== 0;
  if (g.result.winner === 0) sound.play("draw");
  else if (won) {
    sound.play("win");
    buzz("win");
    board.cheer(M.position(g).b, g.result.winner);
  } else {
    sound.play("lose");
    buzz("lose");
  }
  queueResult(g);
}

function queueResult(g) {
  window.clearTimeout(resultTimer);
  resultTimer = window.setTimeout(() => showResultNow(g), calm ? 300 : RESULT_DELAY);
}

function showResultNow(gIn) {
  window.clearTimeout(resultTimer);
  resultTimer = 0;
  const g = gIn || active();
  if (!g || !g.result || active() !== g) return;
  $("result-title").textContent = resultTitle(g);
  const r = g.result;
  let text = "";
  const loser = -r.winner;
  if (r.why === "solved") text = t("practiceWon");
  else if (r.why === "noMoves") {
    const c = R.count(M.position(g).b);
    text = t((loser > 0 ? c.light : c.dark) ? "end_noMoves" : "end_noPieces", { side: sideName(loser) });
  } else if (r.why === "resign") text = t("end_resign", { side: sideName(loser) });
  else if (r.why === "quiet") text = t("end_quiet", { count: M.rulesOf(g).quiet });
  else text = t(`end_${r.why}`);
  $("result-text").textContent = text;
  const badge = $("result-badge");
  const won = g.mode === "duo" ? r.winner !== 0 : r.winner === g.human;
  badge.className = `result-badge ${r.winner === 0 ? "draw" : won ? "win" : "loss"}`;
  const figs = $("result-figures");
  figs.textContent = "";
  const add = (text2) => {
    const li = document.createElement("li");
    li.textContent = text2;
    figs.appendChild(li);
  };
  add(tn("figMoves", Math.ceil(g.moves.length / 2)));
  if (g.mode !== "practice") {
    const taken = traysAt(g, g.moves.length);
    const mine = g.mode === "ai" ? taken[g.human].length : taken[1].length + taken[-1].length;
    add(tn("figTaken", mine));
    if (g.mode === "ai" && won && stats.sets[g.rules].levels[g.level].streak > 1)
      add(tn("figStreak", stats.sets[g.rules].levels[g.level].streak));
    if (g.seconds > 5) add(duration(g.seconds));
  }
  $("btn-again").textContent = g.mode === "practice" ? t("nextPosition") : t("again");
  $("btn-review").textContent = g.mode === "practice" ? t("tryAgain") : t("replayGame");
  openDialog($("dlg-result"));
}

// ---- starting games

const draft = { opp: "ai", rules: "english", level: 1, side: "alternate", seat: "across" };
const RADIO_NAMES = ["opp", "rules", "level", "side", "seat"];

function syncDraft() {
  for (const name of RADIO_NAMES) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
      r.checked = r.value === String(draft[name]);
    });
  }
  $("f-level").hidden = draft.opp !== "ai";
  $("f-side").hidden = draft.opp !== "ai";
  $("f-seat").hidden = draft.opp !== "duo";
  const first = R.ruleset(draft.rules).first;
  $("first-note").textContent = t("firstNote", { sideLow: sideLow(first) });
}

function openNew(mode) {
  Object.assign(draft, {
    opp: mode || settings.opp,
    rules: settings.rules,
    level: settings.level,
    side: settings.side,
    seat: settings.seat,
  });
  syncDraft();
  openDialog($("dlg-new"));
}

for (const name of RADIO_NAMES) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      draft[name] = name === "level" ? Number(r.value) : r.value;
      syncDraft();
    });
  });
}

async function startGame(mode, fromSheet) {
  if (game && !game.result && game.moves.length >= 2 && route.name !== "home") {
    const ok = await confirmBox(t("newTitle"), game.mode === "ai" ? t("newBody") : t("newBodyDuo"), t("start"));
    if (!ok) return;
    if (game.mode === "ai") {
      M.resign(game, game.human);
      finish(game);
      window.clearTimeout(resultTimer);
      resultTimer = 0;
    }
  }
  if (fromSheet) {
    Object.assign(settings, { opp: draft.opp, rules: draft.rules, level: draft.level, side: draft.side });
    if (draft.opp === "duo") settings.seat = draft.seat;
  }
  let human = settings.side === "dark" ? R.DARK : settings.side === "light" ? R.LIGHT : -settings.lastHuman;
  if (settings.side === "alternate") settings.lastHuman = human;
  if (mode === "duo") human = R.LIGHT;
  saveSettings();
  closeDialog($("dlg-new"));
  game = M.createGame({ rules: settings.rules, mode, level: settings.level, human });
  saveGame();
  thinkToken++;
  if (route.name === "play") {
    shownHash = "";
    navigate("#/play", true);
  } else navigate("#/play");
  const rules = M.rulesOf(game);
  board.drop(R.geometry(rules.n).squares.filter((sq) => game.start.b[sq]));
}

// ---- the moves and replay

function openMoves() {
  const s = shown();
  if (!s) return;
  const list = $("move-list");
  list.textContent = "";
  const moves = M.moveList(s.g);
  $("moves-empty").hidden = moves.length > 0;
  $("btn-replay").disabled = moves.length === 0;
  for (let i = 0; i < moves.length; i += 2) {
    const li = document.createElement("li");
    const a = moves[i];
    const b = moves[i + 1];
    const num = document.createElement("span");
    num.className = "mv-num";
    num.textContent = `${i / 2 + 1}.`;
    li.appendChild(num);
    for (const mv of [a, b]) {
      if (!mv) continue;
      const span = document.createElement("span");
      span.className = `mv ${mv.side > 0 ? "light" : "dark"}${mv.caps ? " cap" : ""}`;
      span.textContent = mv.name;
      li.appendChild(span);
    }
    list.appendChild(li);
  }
  openDialog($("dlg-moves"));
}

function startReplay(g, k, from) {
  stopReplayTimer();
  replay = { g, k, from: from || "live" };
  selected = -1;
  hintPath = null;
  renderPlay();
}

async function setReplay(k, animate) {
  if (!replay) return;
  const g = replay.g;
  const next = Math.max(0, Math.min(g.moves.length, k));
  if (animate && next === replay.k + 1) {
    const l = M.line(g);
    const pos = l.positions[replay.k];
    const m = l.moves[replay.k];
    const trays = traysAt(g, replay.k);
    replay.k = next;
    $("rp-pos").textContent = t("rpPos", { k: next, total: g.moves.length });
    await board.move({ before: Int8Array.from(pos.b), move: m, side: pos.side, trays, crown: m.crown });
    if (!replay) return;
    renderPlay();
    return;
  }
  replay.k = next;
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
  const stepOn = async () => {
    if (!replay) return;
    if (replay.k >= replay.g.moves.length) {
      stopReplayTimer();
      renderPlay();
      return;
    }
    replayTimer = window.setTimeout(() => {}, 0);
    await setReplay(replay.k + 1, true);
    if (!replay || !replayTimer) return;
    replayTimer = window.setTimeout(stepOn, 650);
  };
  replayTimer = window.setTimeout(stepOn, 200);
  renderPlay();
}

function endReplay() {
  stopReplayTimer();
  const from = replay ? replay.from : "live";
  replay = null;
  message = null;
  if (from === "history") goBack("#/");
  else renderPlay();
}

// ---- statistics

function openStats() {
  const box = $("stats-sets");
  box.textContent = "";
  for (const id of R.RULE_IDS) {
    const set = stats.sets[id];
    const h = document.createElement("h3");
    h.textContent = ruleName(id);
    box.appendChild(h);
    const played = set.levels.filter((s) => s.played);
    if (!played.length) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = t("statsNone");
      box.appendChild(p);
    } else {
      const table = document.createElement("div");
      table.className = "stat-rows";
      set.levels.forEach((s, k) => {
        if (!s.played) return;
        const row = document.createElement("div");
        row.className = "stat-row";
        const name = document.createElement("span");
        name.className = "stat-name";
        name.textContent = levelName(k);
        row.appendChild(name);
        for (const [key, v] of [
          ["statsWon", s.won],
          ["statsLost", s.lost],
          ["statsDrawn", s.drawn],
          ["statsBest", s.best],
        ]) {
          const cell = document.createElement("span");
          cell.className = "stat-cell";
          const num = document.createElement("b");
          num.textContent = String(v);
          const lab = document.createElement("small");
          lab.textContent = t(key);
          cell.append(num, lab);
          row.appendChild(cell);
        }
        table.appendChild(row);
      });
      box.appendChild(table);
    }
    const duo = document.createElement("p");
    duo.className = "muted";
    duo.textContent = set.duo.played ? `${t("statsDuo")}: ${t("statsDuoLine", set.duo)}` : t("statsDuoNone");
    box.appendChild(duo);
  }
  const done = PRACTICE.filter((p) => progress.solved[p.id]).length;
  $("stats-practice").textContent = t("practiceDone", { done, total: PRACTICE.length });
  const list = $("recent-list");
  list.textContent = "";
  $("recent-empty").hidden = recent.length > 0;
  recent.slice(0, 12).forEach((e, k) => {
    const g = M.normGame(e.snap);
    if (!g || !g.result) return;
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.className = "recent-text";
    const title = document.createElement("span");
    title.className = "recent-title";
    title.textContent = `${resultTitle(g)} · ${t(`ruleShort_${g.rules}`)}`;
    const sub = document.createElement("span");
    sub.className = "recent-sub";
    sub.textContent = `${opponentName(g)} · ${tn("figMoves", Math.ceil(g.moves.length / 2))} · ${shortDate(e.at)}`;
    text.append(title, sub);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn small";
    b.textContent = t("replayThis");
    b.setAttribute("aria-label", `${t("replayThis")}: ${title.textContent}, ${sub.textContent}`);
    b.addEventListener("click", () => navigate(`#/replay/${k}`));
    li.append(text, b);
    list.appendChild(li);
  });
  openDialog($("dlg-stats"));
}

$("btn-reset-stats").addEventListener("click", async () => {
  if (!(await confirmBox(t("resetTitle"), t("resetBody"), t("resetYes")))) return;
  stats = normStats(null);
  recent = [];
  saveRecords();
  openStats();
});

// ---- settings

const SWITCHES = { "set-marks": "marks", "set-sound": "sound", "set-vibration": "vibration" };

function render3dNote() {
  const sw = $("set-3d");
  sw.checked = settings.three && has3d && !calm;
  sw.disabled = !has3d || calm;
  $("d-set-3d").textContent = !has3d ? t("set3dNone") : calm ? t("set3dCalm") : t("set3dAbout");
}

function openSettings() {
  for (const name of ["board", "pieces", "theme", "ui"]) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
      r.checked = r.value === settings[name];
    });
  }
  for (const [id, k] of Object.entries(SWITCHES)) $(id).checked = settings[k];
  $("set-turn").checked = settings.seat === "pass";
  render3dNote();
  $("version").textContent = t("version", { version: VERSION });
  openDialog($("dlg-settings"));
}

for (const name of ["board", "pieces", "theme", "ui"]) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      settings[name] = r.value;
      saveSettings();
      if (name === "ui") {
        i18n.setLang(uiLang());
        translatePage();
        render3dNote();
        $("version").textContent = t("version", { version: VERSION });
      }
      applyLook();
      rerender();
    });
  });
}

for (const [id, k] of Object.entries(SWITCHES)) {
  $(id).addEventListener("change", () => {
    settings[k] = Boolean($(id).checked);
    saveSettings();
    applyLook();
    rerender();
  });
}

// The same choice as the seats of a new two-player game: on is passing the phone, off is across the table.
$("set-turn").addEventListener("change", () => {
  settings.seat = $("set-turn").checked ? "pass" : "across";
  saveSettings();
  rerender();
});

$("set-3d").addEventListener("change", () => {
  settings.three = Boolean($("set-3d").checked);
  saveSettings();
  applyLook();
  rerender();
});

function rerender() {
  if (route.name === "home") renderHome();
  else if (route.name === "practice") renderPractice();
  else renderPlay();
  board.relabel();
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
  openNew("duo");
});
$("btn-practice").addEventListener("click", () => navigate("#/practice"));
$("btn-practice-back").addEventListener("click", () => goBack("#/"));
$("btn-play-back").addEventListener("click", () => goBack(route.name === "drill" ? "#/practice" : "#/"));
$("btn-moves").addEventListener("click", openMoves);
$("btn-menu").addEventListener("click", () => {
  const g = game;
  const live = g && !g.result;
  $("btn-menu-draw").disabled = !live;
  $("btn-menu-resign").disabled = !live;
  openDialog($("dlg-menu"));
});
$("btn-menu-draw").addEventListener("click", doOfferDraw);
$("btn-menu-resign").addEventListener("click", doResign);
$("btn-menu-new").addEventListener("click", () => {
  closeDialog($("dlg-menu"));
  openNew(game ? game.mode : "ai");
});
$("btn-menu-rules").addEventListener("click", () => {
  closeDialog($("dlg-menu"));
  openRules();
});
$("btn-start").addEventListener("click", () => {
  sound.unlock();
  startGame(draft.opp, true);
});
$("btn-undo").addEventListener("click", doUndo);
$("btn-redo").addEventListener("click", doRedo);
$("btn-hint").addEventListener("click", showHint);
$("btn-solution").addEventListener("click", showSolution);
$("btn-why").addEventListener("click", () => {
  if (!why) return;
  const g = active();
  const rules = g ? M.rulesOf(g) : R.ruleset("english");
  $("why-text").textContent = why.why === "most" ? tn("why_most", why.count) : t(`why_${why.why}`);
  $("why-rule").textContent = t(`whyRule_${rules.id}`);
  openDialog($("dlg-why"));
});
$("btn-why-close").addEventListener("click", () => closeDialog($("dlg-why")));
$("btn-why-show").addEventListener("click", () => {
  closeDialog($("dlg-why"));
  renderBoard(true);
});
$("btn-rp-first").addEventListener("click", () => {
  stopReplayTimer();
  setReplay(0);
});
$("btn-rp-prev").addEventListener("click", () => {
  stopReplayTimer();
  setReplay(replay ? replay.k - 1 : 0);
});
$("btn-rp-play").addEventListener("click", toggleReplayPlay);
$("btn-rp-next").addEventListener("click", () => {
  stopReplayTimer();
  setReplay(replay ? replay.k + 1 : 0, true);
});
$("btn-rp-last").addEventListener("click", () => {
  stopReplayTimer();
  setReplay(replay ? replay.g.moves.length : 0);
});
$("btn-rp-done").addEventListener("click", endReplay);
$("rp-scrub").addEventListener("input", () => {
  stopReplayTimer();
  setReplay(Number($("rp-scrub").value));
});
$("btn-replay").addEventListener("click", () => {
  const s = shown();
  closeDialog($("dlg-moves"));
  if (s) startReplay(s.g, 0, replay ? replay.from : "live");
});
$("btn-again").addEventListener("click", () => {
  closeDialog($("dlg-result"));
  const g = active();
  if (g && g.mode === "practice") {
    const i = PRACTICE.findIndex((p) => p.id === g.practice.id);
    const next = PRACTICE[(i + 1) % PRACTICE.length];
    drill = newDrill(next);
    saveDrill();
    navigate(`#/practice/${next.id}`, true);
  } else if (g) startGame(g.mode);
});
$("btn-review").addEventListener("click", () => {
  closeDialog($("dlg-result"));
  const g = active();
  if (!g) return;
  if (g.mode === "practice") {
    const p = PRACTICE.find((x) => x.id === g.practice.id);
    drill = newDrill(p);
    saveDrill();
    message = null;
    renderPlay(true);
    return;
  }
  startReplay(g, 0, "live");
});
$("btn-result-close").addEventListener("click", () => closeDialog($("dlg-result")));
for (const id of ["new", "menu", "moves", "stats", "settings", "help"]) {
  $(`btn-${id}-close`).addEventListener("click", () => closeDialog($(`dlg-${id}`)));
}

function openRules() {
  openDialog($("dlg-help"));
  const g = active();
  const el = g ? $(`help-${g.rules}`) : null;
  if (el && typeof el.scrollIntoView === "function") {
    for (const id of R.RULE_IDS) $(`help-${id}`).classList.toggle("focus", id === g.rules);
    el.scrollIntoView({ block: "center" });
  }
}

// Messages stay until the player's next action: a tap anywhere off the board clears an old one.
window.addEventListener(
  "pointerdown",
  (e) => {
    const onBoard =
      e.target && typeof e.target.closest === "function" && e.target.closest("#board-wrap, #btn-why, dialog");
    if (!onBoard && (message || why) && (route.name === "play" || route.name === "drill") && !thinking && !replay) {
      message = null;
      why = null;
      const s = shown();
      if (s) {
        $("status").textContent = statusText(s.g);
        $("btn-why").hidden = true;
        board.setMarks(marksFor(s.g, s.k));
      }
    }
  },
  true,
);

// ---- the clock, the phone's pause and turning

let exitPending = false;
let hostPaused = false;
const waitingTurns = new Set();

function pauseForExit() {
  if (exitPending) return false;
  exitPending = true;
  if (tickClock()) saveCurrent();
  clockStart = 0;
  return true;
}

function resumeAfterExit() {
  exitPending = false;
  resumeMatch();
}

function resumeMatch() {
  if (exitPending || document.hidden || hostPaused) return;
  const g = active();
  if (!clockStart && g && !g.result) clockStart = Date.now();
  for (const resume of waitingTurns) resume();
  waitingTurns.clear();
}

// A reply can arrive while a player is deciding whether to leave.
function waitForPlay() {
  if (exitPending || document.hidden || hostPaused) return new Promise((resume) => waitingTurns.add(resume));
}

/** Adds the time since the clock last ran to the game on screen; true when it did (the game changed). */
function tickClock() {
  const g = active();
  const now = Date.now();
  const ran = Boolean(clockStart && g && !g.result);
  if (ran) g.seconds += Math.min(600, (now - clockStart) / 1000);
  clockStart = ran ? now : 0;
  return ran;
}

function onBackground() {
  // Every change was saved when it was made, so only a game whose clock ran is saved again. An unchanged game is
  // never written again: its new date would make it win over anything newer the store holds.
  if (tickClock()) saveCurrent();
  clockStart = 0;
  stopReplayTimer();
  board.skip();
  store.flush();
  sound.suspend();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) onBackground();
  else resumeMatch();
});
window.addEventListener("pagehide", onBackground);
window.addEventListener("popstate", () => {
  if (location.hash !== shownHash) onRoute();
});
window.addEventListener("hashchange", () => {
  if (location.hash !== shownHash) onRoute();
});
window.addEventListener("resize", () => {
  measureTextScale();
  if (route.name !== "home" && route.name !== "practice") board.layout();
});
if (typeof ResizeObserver === "function") new ResizeObserver(() => board.layout()).observe($("board-wrap"));
const onLookChange = () => {
  applyLook();
  render3dNote();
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
      if (button.disabled || !pauseForExit()) return;
      try {
        if (!(await window.confirmToolExit())) return;
        button.disabled = true;
        onBackground();
        await host.app.close();
      } catch {
        button.disabled = false;
      } finally {
        if (!button.disabled) resumeAfterExit();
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
  measureTextScale();
  i18n.setLang(uiLang());
  translatePage();
  applyLook();
  if (!history.state) history.replaceState({ d: 0 }, "", location.hash || "#/");
  onRoute();
  if (host && (await store.loadKv(host))) {
    loadValues();
    shownHash = "";
    onRoute();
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
        host.app.on("pause", () => {
          hostPaused = true;
          onBackground();
        });
        host.app.on("resume", () => {
          hostPaused = false;
          resumeMatch();
        });
      }
    } catch (e) {
      // An older host without the event: the page's own events above still save.
    }
    i18n.setLang(uiLang());
    translatePage();
    rerender();
  } else canBuzz = !host && typeof navigator.vibrate === "function";
  // 3D comes last, once the first screen is up: three.js from the shelf and a check that WebGL works here.
  has3d = canDraw3d();
  if (has3d) {
    THREE = await whenThree();
    has3d = Boolean(THREE);
  }
  applyLook();
  if (route.name !== "home" && route.name !== "practice") renderPlay();
}

start();
