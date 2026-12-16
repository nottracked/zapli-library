// The page: screens, the game loop, controls, results, records, missions, looks, settings and the app's life cycle.
// The games themselves live in js/game/ (no drawing, no sound), the drawing in js/render/, the sounds in js/audio/.

import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { isoDay, isDay } from "./core/dates.mjs";
import { hashText } from "./core/rng.mjs";
import * as E from "./game/engine.mjs";
import * as M from "./game/modes.mjs";
import * as P from "./game/progress.mjs";
import * as C from "./game/clock.mjs";
import {
  buildLevel,
  LEVEL_COUNT,
  CHAPTERS,
  PER_CHAPTER,
  levelId,
  indexOf as levelIndex,
  journeyStars,
} from "./game/levels.mjs";
import { PUZZLES } from "./game/data.mjs";
import { autoDir } from "./game/bots.mjs";
import { LETTERS } from "./game/board.mjs";
import { createRenderer, legendIcon } from "./render/renderer.mjs";
import { SKIN_LOOK, BOARD_LOOK, BOT_LOOKS } from "./render/palette.mjs";
import { createSound } from "./audio/sound.mjs";
import { STRINGS } from "./ui/strings.mjs";
import { AMBIENT_MS, RESULT_WAIT_MS, HIT_STOP_MS, STAR_AT, COUNT_FROM, countAt, stepFraction } from "./ui/motion.mjs";
import { createBackstack, isPlay } from "./ui/backstack.mjs";
import { createSwipe } from "./ui/swipe.mjs";

export const VERSION = "1.2.0";

const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("snake", ["settings", "records", "stats", "progress", "daily", "saved"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const field = createRenderer($("field"));
const hero = createRenderer($("hero"), { pad: 0, minimap: false });
const practiceView = createRenderer($("practice"), { pad: 8 });
const preview = createRenderer($("look-preview"), { pad: 6 });
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

let settings = P.normSettings(null);
let records = P.normRecords(null);
let stats = P.normStats(null);
let progress = P.normProgress(null);
let daily = P.normDaily(null);
let saved = {};
let canBuzz = false;
let calm = false;
let dark = false;
let route = { name: "home" };
let session = null;
let secondsCarry = 0;

function state() {
  return { records, stats, progress, daily };
}
function saveAll(now) {
  store.set("settings", settings, now);
  store.set("records", records, now);
  store.set("stats", stats, now);
  store.set("progress", progress, now);
  store.set("daily", daily, now);
  store.set("saved", { runs: saved }, now);
}
function today() {
  return isoDay(new Date());
}
/** The language to show: the player's choice, else the phone's (the page's own language setting follows it). */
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
/** A level's or a puzzle's number ("2-4") as shown: a no-break hyphen keeps it on one line. */
const idText = (id) => String(id).replace(/-/g, "‑");
function dateText(day) {
  const [y, m, d] = day.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(
      new Date(y, m - 1, d),
    );
  } catch (e) {
    return day;
  }
}

function translatePage() {
  root.lang = i18n.lang;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll("[data-t-label]")) el.setAttribute("aria-label", t(el.dataset.tLabel));
  for (const el of document.querySelectorAll("[data-t-aria]")) el.setAttribute("aria-label", t(el.dataset.tAria));
  $("version-line").textContent = t("version", { v: VERSION });
  document.title = t("appName");
}

function applyLook() {
  dark = settings.theme === "dark" || (settings.theme === "device" && Boolean(darkQuery && darkQuery.matches));
  calm = settings.effects === "calm" || (settings.effects === "auto" && Boolean(motionQuery && motionQuery.matches));
  root.dataset.look = dark ? "dark" : "light";
  root.dataset.calm = calm ? "1" : "0";
  const look = { dark, board: settings.board, skin: settings.skin, trail: settings.trail, calm };
  for (const r of [field, hero, practiceView, preview]) r.setLook(look);
  sound.setOn(settings.sound);
  redraw();
}

// ---- vibration

let lastBuzz = 0;
function buzz(kind) {
  if (!canBuzz || !settings.vibration) return;
  const now = performance.now();
  if (now - lastBuzz < 60) return;
  lastBuzz = now;
  try {
    if (host && host.haptics) host.haptics.impact(kind).catch(() => {});
    else if (navigator.vibrate) navigator.vibrate(kind === "heavy" ? 40 : kind === "medium" ? 20 : 10);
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

// ---- ambient motion: the start screen's snake moves for a while after a touch, then rests

let ambientUntil = 0;
function stir() {
  if (calm || document.hidden) return;
  ambientUntil = performance.now() + AMBIENT_MS;
  wake();
}
window.addEventListener(
  "pointerdown",
  () => {
    $("home-notice").textContent = "";
    $("mode-notice").textContent = "";
    sound.unlock();
    stir();
  },
  true,
);
window.addEventListener("keydown", () => stir(), true);

// ---- navigation

function parseRoute(hash) {
  const parts = String(hash || "")
    .replace(/^#\/?/, "")
    .split("/")
    .filter(Boolean)
    .map((p) => decodeURIComponent(p));
  if (parts[0] === "mode" && M.MODES.includes(parts[1])) return { name: "mode", mode: parts[1] };
  if (parts[0] === "play") {
    const mode = parts[1];
    const key = parts[2] || "";
    if (mode === "daily" && isDay(key)) return { name: "play", mode: "daily", key };
    if (mode === "classic" && M.parseClassicKey(key)) return { name: "play", mode, key };
    if (mode === "journey" && levelIndex(key) >= 0) return { name: "play", mode, key };
    if (mode === "puzzle" && M.puzzleById(key)) return { name: "play", mode, key };
    if ((mode === "arena" || mode === "rush") && key === "run") return { name: "play", mode, key };
  }
  return { name: "home" };
}
const playHash = (mode, key) => `#/play/${mode}/${key}`;
const modeHash = (mode) => `#/mode/${mode}`;

const nav = createBackstack(window, {
  show,
  inGame: () => Boolean(session && !session.done),
  park: () => pauseGame(true),
  unpark: () => {
    if ($("dlg-pause").open) {
      pauseAction = "resume";
      closeDialog($("dlg-pause"));
    }
  },
});

function show(hash) {
  const next = parseRoute(hash);
  if (session && (next.name !== "play" || hash !== session.hash || session.done)) endSession();
  for (const dlg of document.querySelectorAll("dialog[open]")) closeDialog(dlg);
  route = next;
  for (const s of ["home", "mode", "play"]) $(`screen-${s}`).hidden = s !== next.name;
  if (next.name === "home") {
    renderHome();
    stir();
  } else if (next.name === "mode") renderMode(next.mode);
  else openPlay(next, hash);
  wake();
}

function go(hash) {
  root.dataset.nav = "in";
  sound.tap();
  nav.open(hash);
}
function leaveTo(modeTarget) {
  root.dataset.nav = "out";
  const from = session ? session.from : "#/";
  if (modeTarget && from !== modeTarget) nav.replace(modeTarget);
  else nav.back("#/");
}

// ---- start screen

function modeName(mode) {
  return t(`mode_${mode}`);
}

function missionText(def) {
  if (def.key === "arenaTop") return def.n === 1 ? t("m_arenaWin") : t("m_arenaTop", { n: def.n });
  const key = `m_${def.key}`;
  return typeof STRINGS.en[key] === "object" ? tn(key, def.n) : t(key, { n: num(def.n) });
}

function latestRun() {
  let best = null;
  for (const [slot, run] of Object.entries(saved)) {
    if (!run || !run.hash || parseRoute(run.hash).name !== "play") continue;
    if (!best || (run.at || 0) > (best.run.at || 0)) best = { slot, run };
  }
  return best;
}

function renderHome() {
  const day = today();
  const plan = M.dailyPlan(day);
  const run = latestRun();
  $("btn-continue").hidden = !run;
  $("quick-classic").hidden = Boolean(run);
  const classic = M.normClassic(settings.classic);
  $("quick-sub").textContent = [t(`speed_${classic.speed}`), t(`edges_${classic.edges}`), t(`size_${classic.size}`)].join(" · ");
  $("other-names").textContent = ["arena", "puzzle", "rush"].map(modeName).join(", ");
  if (run) {
    const r = parseRoute(run.run.hash);
    $("continue-sub").textContent = t("continueSub", {
      mode: r.mode === "daily" ? t("daily") : modeName(r.mode),
      score: num(run.run.score || 0),
    });
  }
  $("daily-sub").textContent = t("dailySub", { date: dateText(day), mode: modeName(plan.mode) });
  const d = daily.days[day];
  $("daily-state").textContent = d && d.done ? t("dailyDone", { score: num(d.best) }) : t("dailyNew");
  const streak = P.dailyStreak(daily, day);
  $("daily-streak").hidden = streak.current < 2;
  $("daily-streak").textContent = tn("streak", streak.current);
  $("first-line").hidden = stats.games > 0;
  // Each mode's record line.
  const best = Math.max(0, ...Object.values(records.classic));
  $("sub-classic").textContent = best ? t("sub_classic", { score: num(best) }) : t("sub_none");
  const jt = P.journeyTotals(records);
  $("sub-journey").textContent = jt.cleared
    ? t("sub_journey", { stars: jt.stars, max: jt.max, cleared: jt.cleared, levels: LEVEL_COUNT })
    : t("sub_none");
  $("sub-arena").textContent = records.arena.games
    ? t("sub_arena", { len: records.arena.best, wins: records.arena.wins })
    : t("sub_none");
  const pt = P.puzzleTotals(records);
  $("sub-puzzle").textContent = pt.solved
    ? t("sub_puzzle", { solved: pt.solved, count: pt.count, stars: pt.stars })
    : t("sub_none");
  $("sub-rush").textContent = records.rush.best
    ? t("sub_rush", { score: num(records.rush.best), combo: records.rush.bestCombo })
    : t("sub_none");
  // Missions and rank.
  const list = $("mission-list");
  list.textContent = "";
  for (const m of progress.active) {
    const def = P.missionAt(m.i);
    const li = document.createElement("li");
    li.className = "mission";
    const text = document.createElement("span");
    text.className = "mission-text";
    text.textContent = missionText(def);
    const bar = document.createElement("span");
    bar.className = "mission-bar";
    bar.setAttribute("aria-hidden", "true");
    const fill = document.createElement("span");
    const have = def.kind === "count" ? P.missionProgress(m, stats) : 0;
    fill.style.transform = `scaleX(${def.kind === "count" ? have / def.n : 0.04})`;
    bar.appendChild(fill);
    li.append(text, bar);
    if (def.kind === "count") {
      const of = document.createElement("span");
      of.className = "muted small";
      of.textContent = t("missionOf", { a: num(have), b: num(def.n) });
      li.appendChild(of);
    }
    list.appendChild(li);
  }
  $("rank-chip").textContent = t("rank", { n: P.rankOf(progress) });
  $("rank-line").textContent = tn("rankNext", 3 - P.rankProgress(progress));
  startHero();
}

// The start screen's picture: a small game the autopilot plays in the chosen look.
let heroGame = null;
let heroAcc = 0;
function startHero() {
  if (!heroGame || heroGame.over) {
    const cfg = M.classicCfg(
      { size: "small", edges: "wrap", speed: "steady", extras: true },
      hashText(`hero-${Date.now()}`),
    );
    cfg.w = 16;
    cfg.h = 9;
    cfg.snake = { body: [4 * 16 + 5, 4 * 16 + 4, 4 * 16 + 3, 4 * 16 + 2, 4 * 16 + 1], dir: 1 };
    cfg.food = { count: 2 };
    cfg.grace = false;
    heroGame = E.createGame(cfg);
    hero.setGame(heroGame);
  }
  sizeCanvas(hero, $("hero"));
}
/**
 * One frame of the start screen's picture. While ambient motion runs, the snake plays on; when it ends, the snake
 * finishes the step it is in and rests. Returns true while anything still moves.
 */
function heroFrame(dt, ambient) {
  if (!heroGame) return false;
  const live = ambient || heroAcc > 0;
  if (live) {
    heroAcc += dt * 1000;
    const ms = E.stepMs(heroGame);
    while (heroAcc >= ms) {
      heroAcc = ambient ? heroAcc - ms : 0;
      const s = E.player(heroGame);
      const d = autoDir(heroGame, s);
      if (d !== s.dir) E.turn(heroGame, d);
      const ev = E.step(heroGame);
      hero.sync(heroGame, ev);
      if (heroGame.over) {
        startHero();
        heroAcc = 0;
        break;
      }
      if (!ambient) break;
    }
  }
  const f = heroAcc > 0 ? stepFraction(heroAcc, E.stepMs(heroGame)) : 1;
  const busy = hero.draw(heroGame, heroAcc > 0 || ambient ? f : 1, dt);
  return live || busy;
}

// ---- a mode's screen

function renderMode(mode) {
  if (route.mode !== renderMode.last) $("mode-scroll").scrollTop = 0; // another mode starts at its top
  renderMode.last = route.mode;
  $("mode-title").textContent = modeName(mode);
  for (const m of M.MODES) $(`panel-${m}`).hidden = m !== mode;
  if (mode === "classic") {
    const o = M.normClassic(settings.classic);
    for (const name of ["size", "edges", "speed"])
      for (const r of document.querySelectorAll(`input[name="${name}"]`)) r.checked = r.value === o[name];
    $("opt-extras").checked = o.extras;
    const rec = records.classic[M.classicKey(o)];
    $("classic-record").textContent = rec ? t("recordFor", { score: num(rec) }) : t("noRecord");
  } else if (mode === "journey") renderJourney();
  else if (mode === "puzzle") renderPuzzles();
  else if (mode === "arena") {
    const ul = $("tempers");
    ul.textContent = "";
    for (const k of M.TEMPERS) {
      const li = document.createElement("li");
      const b = document.createElement("b");
      b.textContent = t(`temper_${k}`);
      const s = document.createElement("span");
      s.textContent = t(`tAbout_${k}`);
      li.append(b, s);
      ul.appendChild(li);
    }
    const a = records.arena;
    $("arena-record").textContent = a.games
      ? t("arenaRec", { len: a.best, rank: a.bestRank || "–", wins: a.wins })
      : t("arenaRecNone");
    paintArt("arena-art", M.arenaCfg(hashText("art-arena")));
  } else if (mode === "rush") {
    const r = records.rush;
    $("rush-record").textContent = r.best ? t("rushRec", { score: num(r.best), combo: r.bestCombo }) : t("rushRecNone");
    paintArt("rush-art", M.rushCfg(hashText("art-rush")));
  }
}

/** A still picture of a mode: its board a moment into a game the autopilot plays. */
function paintArt(id, cfg) {
  const canvas = $(id);
  const r = createRenderer(canvas, { pad: 6, follow: true, minimap: false });
  r.setLook({ dark, board: settings.board, skin: settings.skin, trail: "none", calm: true });
  const g = E.createGame(cfg);
  for (let i = 0; i < 60 && !g.over; i++) {
    const s = E.player(g);
    const d = autoDir(g, s);
    if (d !== s.dir) E.turn(g, d);
    E.step(g);
  }
  r.setGame(g);
  sizeCanvas(r, canvas);
  r.draw(g, 1, 0);
}

function starIcons(n, cls) {
  const wrap = document.createElement("span");
  wrap.className = cls;
  wrap.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i++) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", i < n ? "ico" : "ico off");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-star");
    svg.appendChild(use);
    wrap.appendChild(svg);
  }
  return wrap;
}

function renderJourney() {
  const jt = P.journeyTotals(records);
  $("journey-record").textContent = t("chapterStars", { a: jt.stars, b: jt.max });
  const box = $("chapters");
  box.textContent = "";
  CHAPTERS.forEach((ch, c) => {
    const sec = document.createElement("section");
    sec.className = "chapter";
    const head = document.createElement("div");
    head.className = "chapter-head";
    const h = document.createElement("h3");
    h.textContent = `${t("chapter", { n: c + 1 })} · ${t(`ch_${ch.key}`)}`;
    let stars = 0;
    for (let k = 0; k < PER_CHAPTER; k++) stars += (records.journey[levelId(c * PER_CHAPTER + k)] || {}).stars || 0;
    const s = document.createElement("span");
    s.className = "chip";
    s.textContent = t("chapterStars", { a: stars, b: PER_CHAPTER * 3 });
    head.append(h, s);
    const p = document.createElement("p");
    p.textContent = t(`chAbout_${ch.key}`);
    const ol = document.createElement("ol");
    ol.className = "level-grid";
    for (let k = 0; k < PER_CHAPTER; k++) {
      const i = c * PER_CHAPTER + k;
      const id = levelId(i);
      const r = records.journey[id];
      const open = P.levelOpen(records, i, settings.openAll);
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = `level${r && r.cleared ? " cleared" : ""}${open ? "" : " locked"}`;
      b.setAttribute("aria-label", open ? tn("levelStars", r ? r.stars : 0, { id }) : t("levelLocked", { id }));
      const label = document.createElement("span");
      label.className = "level-id";
      label.textContent = idText(id);
      b.append(label, starIcons(r ? r.stars : 0, "ministars"));
      b.addEventListener("click", () => {
        if (!open) {
          $("mode-notice").textContent = t("levelLockedNote");
          return;
        }
        go(playHash("journey", id));
      });
      li.appendChild(b);
      ol.appendChild(li);
    }
    sec.append(head, p, ol);
    box.appendChild(sec);
  });
}

function renderPuzzles() {
  const pt = P.puzzleTotals(records);
  $("puzzle-record").textContent = t("sub_puzzle", { solved: pt.solved, count: pt.count, stars: pt.stars });
  const box = $("packs");
  box.textContent = "";
  for (let pack = 1; pack <= M.PUZZLE_PACKS; pack++) {
    const sec = document.createElement("section");
    sec.className = "chapter m-puzzle";
    const h = document.createElement("h3");
    h.textContent = t(`pack_${pack}`);
    const ol = document.createElement("ol");
    ol.className = "level-grid";
    for (const p of PUZZLES.filter((x) => x.id.startsWith(`${pack}-`))) {
      const r = records.puzzle[p.id];
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = `level${r && r.solved ? " cleared" : ""}`;
      b.setAttribute(
        "aria-label",
        r && r.solved ? tn("puzzleStars", r.stars, { id: p.id }) : t("puzzleNew", { id: p.id }),
      );
      const label = document.createElement("span");
      label.className = "level-id";
      label.textContent = idText(p.id);
      b.append(label, starIcons(r ? r.stars : 0, "ministars"));
      b.addEventListener("click", () => go(playHash("puzzle", p.id)));
      li.appendChild(b);
      ol.appendChild(li);
    }
    sec.append(h, ol);
    box.appendChild(sec);
  }
}

for (const name of ["size", "edges", "speed"]) {
  for (const r of document.querySelectorAll(`input[name="${name}"]`)) {
    r.addEventListener("change", () => {
      settings.classic = Object.assign(M.normClassic(settings.classic), { [name]: r.value });
      store.set("settings", settings);
      renderMode("classic");
    });
  }
}
$("opt-extras").addEventListener("change", () => {
  settings.classic = Object.assign(M.normClassic(settings.classic), { extras: $("opt-extras").checked });
  store.set("settings", settings);
  renderMode("classic");
});
function confirmClassic() {
  return confirmBox(t("replaceClassic"), t("replaceNote"), t("play"));
}
for (const id of ["quick-classic", "btn-classic-play"]) {
  $(id).addEventListener("click", async () => {
    const hash = playHash("classic", M.classicKey(M.normClassic(settings.classic)));
    if (saved.classic?.hash && saved.classic.hash !== hash && !(await confirmClassic())) return;
    go(hash);
  });
}
$("btn-arena-play").addEventListener("click", () => go(playHash("arena", "run")));
$("btn-rush-play").addEventListener("click", () => go(playHash("rush", "run")));
$("btn-mode-back").addEventListener("click", () => {
  root.dataset.nav = "out";
  nav.back("#/");
});
$("btn-mode-help").addEventListener("click", () => openHelp(route.mode));
for (const m of M.MODES) $(`mode-${m}`).addEventListener("click", () => go(modeHash(m)));
$("btn-daily").addEventListener("click", () => go(playHash("daily", today())));
$("btn-continue").addEventListener("click", () => {
  const run = latestRun();
  if (run) go(run.run.hash);
});

// ---- play

const slotOf = (mode) => mode;

function newSeed() {
  return hashText(`snake-${Date.now()}-${Math.floor(performance.now() * 1000)}`);
}

function openPlay(r, hash) {
  const slot = slotOf(r.mode);
  const run = saved[slot];
  let cfg;
  let seed;
  let plan = null;
  if (r.mode === "daily") {
    plan = M.dailyPlan(r.key);
    cfg = M.dailyCfg(plan);
    seed = plan.seed;
  } else {
    seed = run && run.hash === hash && run.seed ? run.seed : newSeed();
    cfg = M.cfgFor(r.mode, r.key, seed);
  }
  if (!cfg) {
    nav.replace("#/");
    return;
  }
  cfg.grace = cfg.turnBased ? false : settings.grace;
  let g = null;
  let resumed = false;
  if (run && run.hash === hash && run.snap) {
    try {
      g = E.restoreGame(cfg, run.snap);
      resumed = !g.over;
    } catch (e) {
      g = null;
    }
  }
  if (!g || g.over) g = E.createGame(cfg);
  const level = r.mode === "journey" ? buildLevel(levelIndex(r.key)) : null;
  const puzzle = r.mode === "puzzle" ? M.puzzleById(r.key) : null;
  session = {
    mode: r.mode,
    playMode: plan ? plan.mode : r.mode,
    key: r.key,
    hash,
    slot,
    seed,
    plan,
    cfg,
    g,
    level,
    puzzle,
    from: fromOf(r.mode),
    started: resumed,
    paused: false,
    done: false,
    clock: C.createClock(),
    undo: [],
    path: "",
    steps: 0,
    shownScore: g.score,
    endAt: 0,
    resultShown: false,
    honey: 0,
  };
  field.setGame(g);
  sizeCanvas(field, $("field"));
  $("hud-score").textContent = num(session.shownScore);
  setHud();
  setControls();
  updateHud();
  if (resumed) {
    $("banner").hidden = true;
    pauseGame(true);
  } else showBanner();
  // Something new in this chapter: a short card before the first level that brings it.
  if (level && level.news && !progress.seen[level.news] && !resumed) {
    $("news-title").textContent = t(`ch_${level.chapterKey}`);
    $("news-body").textContent = t(`news_${level.news}`);
    openDialog($("dlg-news"));
  }
}

/** The screen a game was opened from, for leaving it: its mode's screen, or the start screen. */
function fromOf(mode) {
  const st = history.state;
  return st && st.d >= 2 ? modeHash(mode === "daily" ? "classic" : mode) : "#/";
}

$("news-ok").addEventListener("click", () => {
  if (session && session.level && session.level.news) {
    progress.seen[session.level.news] = true;
    store.set("progress", progress);
  }
  closeDialog($("dlg-news"));
});

function setHud() {
  const s = session;
  const title =
    s.mode === "daily"
      ? `${t("daily")} · ${modeName(s.plan.mode)}`
      : s.mode === "journey"
        ? `${t("levelLabel", { id: idText(s.key) })} · ${t(`ch_${s.level.chapterKey}`)}`
        : s.mode === "puzzle"
          ? t("puzzleLabel", { id: idText(s.key) })
          : modeName(s.mode);
  $("hud-title").textContent = title;
  // Levels and puzzles keep their goal in sight; the open modes say theirs on the start banner, so the bar stays short.
  $("hud-sub").textContent = s.level || s.puzzle ? goalText() : "";
  $("hud-mult").hidden = !s.cfg.combo;
  const timed = Boolean(s.cfg.timeLimit);
  $("hud-time").hidden = !timed;
  $("hud-time-text").hidden = !timed;
  $("arena-table").hidden = s.playMode !== "arena";
  $("puzzle-bar").hidden = s.mode !== "puzzle";
}

function goalText() {
  const s = session;
  const goal = s.cfg.goal || {};
  if (s.mode === "journey") {
    if (goal.kind === "exit") return s.cfg.keys && s.cfg.keys.length ? t("goal_keys") : tn("goal_exit", goal.n);
    if (goal.kind === "survive") return t("goal_survive", { n: goal.steps });
    if (goal.kind === "order") return t("goal_order", { n: goal.n });
    return tn("goal_eat", goal.n);
  }
  if (s.mode === "puzzle") return t("goal_all", { n: s.cfg.moveLimit });
  return t(`goal_${s.playMode}`);
}

function showBanner() {
  const s = session;
  $("banner").hidden = false;
  $("banner").classList.remove("short");
  $("banner-title").textContent = $("hud-title").textContent;
  $("banner-goal").textContent = goalText();
  let stars = "";
  if (s.level) {
    const [two, three] = s.level.par;
    stars = t(s.cfg.goal.kind === "survive" ? "starTargetsFood" : "starTargets", { three, two });
  } else if (s.puzzle)
    stars = t("starTargets", {
      three: s.puzzle.min,
      two: s.puzzle.min + Math.ceil((M.puzzleLimit(s.puzzle) - s.puzzle.min) / 2),
    });
  $("banner-stars").textContent = stars;
  $("banner-start").textContent = t(
    s.cfg.turnBased
      ? "startTurn"
      : settings.controls === "pad"
        ? "startPad"
        : settings.controls === "relative"
          ? "startRelative"
          : "startSwipe",
  );
}

function setControls() {
  const s = session;
  const rel = settings.controls === "relative" && s && !s.cfg.turnBased;
  $("pad").hidden = !(settings.controls === "pad" || (s && s.cfg.turnBased && settings.controls === "pad"));
  $("rel-left").hidden = !rel;
  $("rel-right").hidden = !rel;
}

function updateHud() {
  const s = session;
  if (!s) return;
  const g = s.g;
  const me = E.player(g);
  const goal = s.cfg.goal || {};
  let main = g.score;
  let side = t("hudLen", { n: me.body.length });
  if (s.mode === "journey") {
    main = g.tick;
    if (goal.kind === "survive") side = t("hudPlums", { a: g.tick, b: goal.steps });
    else if (goal.kind === "order") side = t("hudPlums", { a: g.orderNext - 1, b: goal.n });
    else if (goal.kind === "exit") side = g.exitOpen ? "→" : t("hudPlums", { a: g.eaten, b: goal.n });
    else side = t("hudPlums", { a: g.eaten, b: goal.n });
  } else if (s.mode === "puzzle") {
    main = g.food.length;
    side = t("hudMoves", { a: g.tick, b: s.cfg.moveLimit });
  } else if (s.playMode === "arena") {
    main = me.alive ? me.body.length : me.longest;
    side = t("hudPlace", { n: E.rankOf(g), m: g.snakes.length });
  }
  s.target = main;
  $("hud-goal").textContent = side;
  if (s.cfg.timeLimit) {
    const left = E.timeLeft(g);
    const total = s.cfg.timeLimit + g.bonusTime;
    $("hud-time-fill").style.transform = `scaleX(${Math.max(0, left / total)})`;
    $("hud-time-text").textContent = t("hudTime", { s: Math.ceil(left / 1000) });
  }
  if (s.cfg.combo) $("hud-mult").textContent = `×${g.mult}`;
  // Effects in play, with their seconds.
  const chips = [];
  for (const [k, until] of Object.entries(g.fx)) chips.push(`${t(`pk_${k}`)} ${Math.ceil((until - g.time) / 1000)}`);
  if (me.ghost > 0) chips.push(t("pk_feather"));
  const fx = $("hud-fx");
  const text = chips.join("|");
  if (fx.dataset.v !== text) {
    fx.dataset.v = text;
    fx.textContent = "";
    for (const c of chips) {
      const span = document.createElement("span");
      span.className = "fx-chip";
      span.textContent = c;
      fx.appendChild(span);
    }
  }
  if (s.playMode === "arena") updateTable();
}

function updateTable() {
  const g = session.g;
  const rows = E.standings(g);
  const mine = rows.findIndex((r) => r.id === 0);
  const show = rows.slice(0, 4);
  if (mine >= 4) show.push(rows[mine]);
  const ol = $("arena-table");
  const text = show.map((r) => `${r.id}:${r.len}`).join(",");
  if (ol.dataset.v === text) return;
  ol.dataset.v = text;
  ol.textContent = "";
  for (const r of show) {
    const li = document.createElement("li");
    if (r.id === 0) li.className = "me";
    const dot = document.createElement("i");
    dot.style.background = r.id === 0 ? SKIN_LOOK[settings.skin].base : BOT_LOOKS[(r.id - 1) % BOT_LOOKS.length].base;
    const name = document.createElement("span");
    name.textContent = `${t("place", { n: rows.indexOf(r) + 1 })} ${r.id === 0 ? t("you") : r.name} · ${r.len}`;
    li.append(dot, name);
    ol.appendChild(li);
  }
}

function startPlay() {
  const s = session;
  if (!s || s.started || s.done) return;
  s.started = true;
  s.clock.acc = 0;
  $("banner").hidden = true;
  wake();
}

/** A resumed run waits for the player: the snake holds still and the clock stands until the first swipe or tap. */
function waitForPlayer() {
  const s = session;
  C.hold(s.clock);
  const text = t(
    settings.controls === "pad" ? "goOnPad" : settings.controls === "relative" ? "goOnRelative" : "goOnSwipe",
  );
  $("banner").classList.add("short");
  $("banner-start").textContent = text;
  $("banner").hidden = false;
  $("play-sr").textContent = text;
}
/** The first input after the hold: the snake moves on at once from where it held. */
function goOn() {
  const s = session;
  C.release(s.clock, s.g);
  $("banner").hidden = true;
  wake();
}

/** A direction from a swipe, a button or a key. */
function input(d) {
  const s = session;
  if (!s || s.done || s.paused || anyDialogOpen()) return;
  const g = s.g;
  if (s.cfg.turnBased) {
    $("banner").hidden = true;
    s.started = true;
    const before = E.snapshot(g);
    const ev = E.move(g, d);
    if (!ev) return;
    s.undo.push({ snap: before, path: s.path });
    s.path += LETTERS[d];
    afterStep(ev);
    return;
  }
  if (!s.started) startPlay();
  else if (s.clock.held) goOn();
  steer(d);
  wake();
}
/** A turn of a running game, through its clock: early in a step it turns from the cell the head is leaving. */
function steer(d) {
  const s = session;
  const early = C.turn(s.clock, s.g, d);
  if (early && early.events) afterStep(early.events, early);
}
function relTurn(side) {
  const s = session;
  if (!s || s.done || s.paused) return;
  if (!s.started) {
    startPlay();
    return;
  }
  if (s.clock.held) {
    goOn();
    return;
  }
  steer(E.relativeDir(s.g, side));
}

// Swipes anywhere on the field, one turn per swipe; a swipe that clearly bends (an L) turns again (js/ui/swipe.mjs).
const stage = $("stage");
const swipe = createSwipe();
let swipeId = null;
stage.addEventListener("pointerdown", (e) => {
  if (e.target !== $("field") && e.target !== stage) return;
  swipeId = e.pointerId;
  swipe.down(e.clientX, e.clientY);
  try {
    stage.setPointerCapture(e.pointerId);
  } catch (err) {
    // the browser cannot capture this pointer
  }
});
stage.addEventListener("pointermove", (e) => {
  if (swipeId !== e.pointerId || settings.controls === "relative") return;
  const d = swipe.move(e.clientX, e.clientY);
  if (d >= 0) input(d);
});
function endSwipe(e) {
  if (swipeId !== e.pointerId) return;
  swipeId = null;
  if (!swipe.up(e.clientX, e.clientY)) return;
  // A tap: it skips running effects, starts a game, and turns in the tap-sides controls.
  const s = session;
  if (!s) return;
  if (s.done) {
    finishEffects();
    return;
  }
  if (settings.controls === "relative" && !s.cfg.turnBased) {
    const rect = stage.getBoundingClientRect();
    relTurn(e.clientX - rect.left < rect.width / 2 ? -1 : 1);
  } else if (!s.started && !s.cfg.turnBased) startPlay();
  else if (s.clock.held && !s.paused && !anyDialogOpen()) goOn();
}
stage.addEventListener("pointerup", endSwipe);
stage.addEventListener("pointercancel", (e) => {
  if (swipeId !== e.pointerId) return;
  swipeId = null;
  swipe.cancel();
});
for (const [id, d] of [
  ["pad-up", 0],
  ["pad-right", 1],
  ["pad-down", 2],
  ["pad-left", 3],
]) {
  const b = $(id);
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    input(d);
  });
  b.addEventListener("click", (e) => {
    if (e.detail === 0) input(d);
  });
}
for (const [id, side] of [
  ["rel-left", -1],
  ["rel-right", 1],
]) {
  const b = $(id);
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (session && session.done) finishEffects();
    else relTurn(side);
  });
  b.addEventListener("click", (e) => {
    if (e.detail === 0) relTurn(side);
  });
}
window.addEventListener("keydown", (e) => {
  if (route.name !== "play" || !session) return;
  if ($("dlg-help").open) return;
  const dirs = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
  if (e.code in dirs && !anyDialogOpen()) {
    e.preventDefault();
    if (
      settings.controls === "relative" &&
      !session.cfg.turnBased &&
      (e.code === "ArrowLeft" || e.code === "ArrowRight")
    )
      relTurn(e.code === "ArrowLeft" ? -1 : 1);
    else input(dirs[e.code]);
  } else if ((e.code === "Space" || e.code === "KeyP") && !anyDialogOpen() && !session.done) {
    e.preventDefault();
    if (!session.started) startPlay();
    else if (session.clock.held) goOn();
    else pauseGame(true);
  }
});

$("btn-undo").addEventListener("click", () => {
  const s = session;
  if (!s || !s.undo.length) return;
  const last = s.undo.pop();
  s.g = E.restoreGame(s.cfg, last.snap);
  s.path = last.path;
  s.done = false;
  s.resultShown = false;
  field.setGame(s.g);
  sizeCanvas(field, $("field"));
  updateHud();
  redraw();
});
$("btn-hint").addEventListener("click", () => {
  const s = session;
  if (!s || !s.puzzle || s.done) return;
  const sol = s.puzzle.solution;
  const say =
    sol.startsWith(s.path) && s.path.length < sol.length
      ? t("hintSay", { dir: t(`dir_${sol[s.path.length]}`) })
      : t("hintOff");
  $("play-sr").textContent = say;
  $("hud-sub").textContent = say;
});
$("btn-restart").addEventListener("click", () => restartGame());
$("btn-pause").addEventListener("click", () => pauseGame(true));

// ---- the loop: it draws only while something moves

let lastFrame = 0;
let frameId = 0;
let woken = false;
function wake() {
  woken = true;
  if (!frameId) frameId = requestAnimationFrame(frame);
}
function redraw() {
  if (session) session.needsDraw = true;
  if (practice) practice.needsDraw = true;
  wake();
}

function frame(now) {
  frameId = requestAnimationFrame(frame);
  woken = false;
  let dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
  lastFrame = now;
  if (dt > 0.1 || dt <= 0) dt = 1 / 60;
  let moving = false;
  const ambient = !calm && !document.hidden && performance.now() < ambientUntil;
  if (route.name === "home" && heroGame && heroFrame(dt, ambient)) moving = true;
  if (route.name === "play" && session && playFrame(dt)) moving = true;
  if ($("dlg-help").open && practiceFrame(dt)) moving = true;
  if (moving || woken) return;
  cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrame = 0;
  flushStats();
}

function playFrame(dt) {
  const s = session;
  const g = s.g;
  let f = 1;
  const running = s.started && !s.paused && !s.done && !s.cfg.turnBased && !s.clock.held && !anyDialogOpen();
  if (running && s.hitStop > 0) s.hitStop -= dt * 1000;
  else if (running) {
    countPlayTime(dt);
    C.advance(s.clock, g, dt * 1000, afterStep);
    f = g.over ? 1 : stepFraction(s.clock.acc, E.stepMs(g));
  }
  rollScore(dt);
  const busy = field.draw(g, f, dt);
  if (s.done && !s.resultShown) {
    if (!busy || performance.now() - s.endAt > RESULT_WAIT_MS) showResult();
    return true;
  }
  if (s.needsDraw) s.needsDraw = false;
  return running || busy || s.rolling;
}

function rollScore(dt) {
  const s = session;
  const target = s.target === undefined ? s.g.score : s.target;
  if (s.shownScore === target) {
    s.rolling = false;
    return;
  }
  s.rolling = true;
  const diff = target - s.shownScore;
  const step = Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 12)));
  s.shownScore += Math.sign(diff) * Math.min(Math.abs(diff), step);
  $("hud-score").textContent = num(s.shownScore);
}

function countPlayTime(seconds) {
  secondsCarry += seconds;
  if (secondsCarry >= 1) {
    stats.seconds += Math.floor(secondsCarry);
    secondsCarry -= Math.floor(secondsCarry);
  }
}
let lastStatsSave = 0;
function flushStats() {
  const now = performance.now();
  if (now - lastStatsSave < 5000) return;
  lastStatsSave = now;
  store.set("stats", stats);
}

/** What a step did: its drawing, sounds and records. `early` is a step taken again with an early turn (its new events). */
function afterStep(ev, early) {
  const s = session;
  const g = s.g;
  if (early) field.retake(g, ev, { cut: t("cutOff") }, early);
  else {
    field.sync(g, ev, { cut: t("cutOff") });
    s.steps++;
  }
  for (const e of ev) {
    if (e.t === "eat" && e.id === 0) {
      if (e.kind === "honey") s.honey++;
      sound[e.kind === "honey" ? "honey" : "eat"](g.combo || 1);
      buzz("light");
    } else if (e.t === "crash" && e.id === 0) {
      sound.crash();
      buzz("heavy");
      $("play-sr").textContent = t(`res_${e.why}`);
    } else if (e.t === "burst") {
      sound.burst(e.len >= 12);
      buzz(e.by === 0 ? "medium" : "light");
      // A big rival cut off by the player: the game holds its breath a moment while the body bursts.
      if (e.by === 0 && e.len >= 10 && !calm) s.hitStop = HIT_STOP_MS;
    } else if (e.t === "pickup") {
      sound.pickup();
      buzz("light");
      $("play-sr").textContent = t(`pk_${e.kind}`);
    } else if (e.t === "hatch" && e.kind === "turnabout") {
      $("play-sr").textContent = t("turnabout");
    } else if (e.t === "effectEnd") sound.effectEnd();
    else if (e.t === "mult") {
      sound.mult(e.mult, e.up);
      const m = $("hud-mult");
      m.classList.remove("pop");
      if (e.up && !calm) {
        void m.offsetWidth;
        m.classList.add("pop");
        window.setTimeout(() => m.classList.remove("pop"), 160);
      }
    } else if (e.t === "grace") {
      sound.grace();
      buzz("light");
    } else if (e.t === "unlock") {
      sound.unlock2();
      buzz("medium");
    } else if (e.t === "portal" && e.id === 0) sound.portal();
    else if (e.t === "exitOpen") sound.exitOpen();
  }
  if (s.cfg.timeLimit) {
    const left = Math.ceil(E.timeLeft(g) / 1000);
    if (left <= 5 && left !== s.lastTick && left > 0) {
      s.lastTick = left;
      sound.tick();
    }
  }
  updateHud();
  if (!early && s.steps % 40 === 0) saveRun();
  if (g.over) endGame();
}

function summaryOf(s) {
  const g = s.g;
  const me = E.player(g);
  const sum = {
    mode: s.playMode,
    key: s.mode === "daily" ? "" : s.key,
    daily: s.mode === "daily" ? s.key : null,
    won: g.won,
    score: g.score,
    length: me.longest,
    eaten: g.eaten,
    honey: s.honey,
    kills: g.kills,
    pickups: g.pickupsUsed,
    phased: g.phased,
    combo: g.bestCombo,
    crashed: !me.alive,
    speed: s.cfg.mode === "classic" ? M.parseClassicKey(s.key || "") && M.parseClassicKey(s.key).speed : null,
  };
  if (s.playMode === "classic" && s.plan) sum.speed = s.plan.classic.speed;
  if (s.playMode === "arena") {
    sum.rank = E.rankOf(g);
    sum.score = me.longest;
  }
  if (s.level) {
    sum.stars = journeyStars(s.level, g);
    sum.survive = s.cfg.goal.kind === "survive";
    sum.best = sum.survive ? g.eaten : g.tick;
  }
  if (s.puzzle) {
    sum.moves = g.tick;
    sum.stars = M.puzzleStars(s.puzzle, g.tick, g.won);
    sum.minimal = g.won && g.tick === s.puzzle.min;
  }
  return sum;
}

function endGame() {
  const s = session;
  if (s.done) return;
  s.done = true;
  s.endAt = performance.now();
  const rankBefore = P.rankOf(progress);
  s.summary = summaryOf(s);
  s.earned = P.recordGame(state(), s.summary, today());
  s.rankUp = P.rankOf(progress) > rankBefore ? P.rankOf(progress) : 0;
  delete saved[s.slot];
  saveAll(true);
  if (s.g.won) {
    sound.win();
    buzz("medium");
  } else if (!s.g.snakes[0].alive) {
    // the crash sounded already
  } else sound.lose();
  wake();
}

/** A tap while a game's end plays out: everything lands at once and the result shows. */
function finishEffects() {
  field.skip();
  if (session && session.done && !session.resultShown) showResult();
}

// ---- the result card

let resultAnim = null;
function showResult() {
  const s = session;
  s.resultShown = true;
  const g = s.g;
  const sum = s.summary;
  const me = E.player(g);
  let title;
  if (s.puzzle) title = g.won ? t("res_solved") : t(`res_${g.reason === "moves" ? "moves" : g.reason}`);
  else if (s.level) title = g.won ? t("res_clear") : t(`res_${g.reason}`);
  else if (s.playMode === "arena") title = me.alive ? t("res_arenaEnd") : t(`res_${g.reason}`);
  else if (g.reason === "time") title = t("res_time");
  else if (g.reason === "full") title = t("res_full");
  else title = t(`res_${g.reason}`);
  $("result-title").textContent = title;
  const stars = sum.stars !== undefined ? sum.stars : -1;
  const starBox = $("result-stars");
  starBox.textContent = "";
  starBox.hidden = stars < 0;
  if (stars >= 0) {
    starBox.setAttribute("aria-label", tn("resultStars", stars));
    for (let i = 0; i < 3; i++) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", `ico${i < stars ? "" : " off"}${calm ? "" : " wait"}`);
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", "#i-star");
      svg.appendChild(use);
      starBox.appendChild(svg);
    }
  }
  const figs = [];
  if (s.puzzle) {
    figs.push(["fMoves", g.tick], ["fMin", s.puzzle.min]);
  } else if (s.level) {
    figs.push(["fMoves", g.tick], ["fEaten", g.eaten], ["fLength", me.longest]);
  } else if (s.playMode === "arena") {
    figs.push(["fLength", me.longest], ["fPlace", E.rankOf(g)], ["fCut", g.kills], ["fEaten", g.eaten]);
  } else {
    figs.push(["fScore", g.score], ["fLength", me.longest], ["fEaten", g.eaten]);
    if (s.cfg.combo) figs.push(["fCombo", g.bestCombo]);
  }
  const dl = $("result-figures");
  dl.textContent = "";
  const counters = [];
  for (const [k, v] of figs) {
    const dt = document.createElement("dt");
    dt.textContent = t(k);
    const dd = document.createElement("dd");
    dd.textContent = calm ? num(v) : "0";
    dl.append(dt, dd);
    counters.push([dd, v]);
  }
  $("result-best").hidden = !s.earned.record;
  $("result-best").textContent = t("newRecord");
  const earned = $("result-earned");
  earned.textContent = "";
  const lines = [];
  for (const m of s.earned.missions) lines.push(t("missionDone", { text: missionText(m) }));
  if (s.rankUp) lines.push(t("rankUp", { n: s.rankUp }));
  for (const a of s.earned.achievements) lines.push(t("achDone", { name: t(`ach_${a}`) }));
  for (const u of s.earned.unlocks) {
    const [kind, key] = u.split(":");
    lines.push(t("unlocked", { name: t(`${kind}_${key}`) }));
  }
  for (const l of lines) {
    const li = document.createElement("li");
    li.textContent = l;
    earned.appendChild(li);
  }
  let note = "";
  if (s.level && g.won) {
    const [two, three] = s.level.par;
    note = t(s.cfg.goal.kind === "survive" ? "starTargetsFood" : "starTargets", { three, two });
  }
  $("result-note").textContent = note;
  // The buttons.
  const main = $("result-main");
  const second = $("result-second");
  const third = $("result-third");
  third.hidden = false;
  let mainAct;
  let secondAct;
  let thirdAct;
  if (s.level) {
    const next = s.level.index + 1;
    if (g.won && next < LEVEL_COUNT) {
      main.textContent = t("next");
      mainAct = () => nav.replace(playHash("journey", levelId(next)));
    } else {
      main.textContent = t(g.won ? "again" : "retry");
      mainAct = () => restartGame();
    }
    second.textContent = t(g.won ? "retry" : "toLevels");
    secondAct = g.won ? () => restartGame() : () => leaveTo(modeHash("journey"));
    third.textContent = g.won ? t("toLevels") : t("home");
    thirdAct = g.won ? () => leaveTo(modeHash("journey")) : () => leaveTo(null);
  } else if (s.puzzle) {
    const i = PUZZLES.indexOf(s.puzzle);
    if (g.won && i + 1 < PUZZLES.length) {
      main.textContent = t("nextPuzzle");
      mainAct = () => nav.replace(playHash("puzzle", PUZZLES[i + 1].id));
    } else {
      main.textContent = t("retry");
      mainAct = () => restartGame();
    }
    second.textContent = t(g.won ? "retry" : "toPuzzles");
    secondAct = g.won ? () => restartGame() : () => leaveTo(modeHash("puzzle"));
    third.textContent = g.won ? t("toPuzzles") : t("home");
    thirdAct = g.won ? () => leaveTo(modeHash("puzzle")) : () => leaveTo(null);
  } else {
    main.textContent = t("again");
    mainAct = () => restartGame();
    second.textContent = t("home");
    secondAct = () => leaveTo(null);
    third.hidden = true;
  }
  resultActions = { main: mainAct, second: secondAct, third: thirdAct };
  openDialog($("dlg-result"));
  // Stars arrive one by one with their sounds; the figures count up. A tap shows the end.
  if (!calm) {
    const start = performance.now();
    const timers = [];
    STAR_AT.forEach((at, i) => {
      if (i >= stars) return;
      timers.push(
        window.setTimeout(() => {
          const el = starBox.children[i];
          if (el) el.classList.remove("wait");
          sound.star(i);
        }, at * 1000),
      );
    });
    const tick = () => {
      const tt = (performance.now() - start) / 1000 - COUNT_FROM;
      for (const [dd, v] of counters) dd.textContent = num(countAt(v, tt));
      if (resultAnim && tt < 1) resultAnim.id = requestAnimationFrame(tick);
    };
    resultAnim = { timers, id: requestAnimationFrame(tick), counters, starBox };
  }
}
let resultActions = null;
function finishResult() {
  if (!resultAnim) return;
  for (const x of resultAnim.timers) window.clearTimeout(x);
  cancelAnimationFrame(resultAnim.id);
  for (const [dd, v] of resultAnim.counters) dd.textContent = num(v);
  for (const el of resultAnim.starBox.children) el.classList.remove("wait");
  resultAnim = null;
}
$("dlg-result").addEventListener("pointerdown", finishResult);
$("dlg-result").addEventListener("close", finishResult);
$("dlg-result").addEventListener("cancel", (e) => {
  // Back on the result card leaves for where the game was opened from.
  e.preventDefault();
  closeDialog($("dlg-result"));
  leaveTo(null);
});
for (const id of ["main", "second", "third"]) {
  $(`result-${id}`).addEventListener("click", () => {
    const act = resultActions && resultActions[id];
    closeDialog($("dlg-result"));
    if (act) act();
  });
}

// ---- pause, restart, leave

let pauseAction = null;
function pauseGame(showCard) {
  const s = session;
  if (!s || s.done) return;
  s.paused = true;
  saveRun();
  if (showCard) {
    $("pause-sound").checked = settings.sound;
    $("pause-vibration").checked = settings.vibration;
    $("pause-vibration-row").hidden = !canBuzz;
    $("pause-sub").textContent = $("hud-title").textContent;
    openDialog($("dlg-pause"));
  }
  redraw();
}
$("dlg-pause").addEventListener("close", () => {
  const act = pauseAction;
  pauseAction = null;
  if (act === "leave" || act === "restart") return;
  if (session && !session.done) {
    session.paused = false;
    if (session.started && !session.cfg.turnBased) waitForPlayer();
    nav.resume();
    wake();
  }
});
$("pause-resume").addEventListener("click", () => {
  pauseAction = "resume";
  closeDialog($("dlg-pause"));
});
$("pause-restart").addEventListener("click", () => {
  pauseAction = "restart";
  closeDialog($("dlg-pause"));
  restartGame();
});
$("pause-leave").addEventListener("click", () => {
  pauseAction = "leave";
  saveRun();
  closeDialog($("dlg-pause"));
  leaveTo(null);
});
$("pause-sound").addEventListener("change", () => {
  settings.sound = $("pause-sound").checked;
  sound.setOn(settings.sound);
  store.set("settings", settings);
});
$("pause-vibration").addEventListener("change", () => {
  settings.vibration = $("pause-vibration").checked;
  store.set("settings", settings);
});

function restartGame() {
  const s = session;
  if (!s) return;
  delete saved[s.slot];
  store.set("saved", { runs: saved });
  const hash = s.hash;
  session = null;
  openPlay(parseRoute(hash), hash);
  wake();
}

function saveRun() {
  const s = session;
  if (!s || s.done || !s.started) return;
  saved[s.slot] = { hash: s.hash, seed: s.seed, snap: E.snapshot(s.g), at: Date.now(), score: s.g.score };
  store.set("saved", { runs: saved });
}

function endSession() {
  const s = session;
  if (!s) return;
  if (!s.done) saveRun();
  finishResult();
  session = null;
  field.skip();
}

// ---- How to play, with a practice board for each mode

let practice = null;
let helpMode = "classic";
function openHelp(mode) {
  helpMode = M.MODES.includes(mode) ? mode : "classic";
  const tabs = $("help-tabs");
  tabs.textContent = "";
  for (const m of M.MODES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "help-tab";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(m === helpMode));
    b.textContent = modeName(m);
    b.addEventListener("click", () => {
      helpMode = m;
      for (const x of tabs.children) x.setAttribute("aria-selected", String(x === b));
      fillHelp();
    });
    tabs.appendChild(b);
  }
  buildLegends();
  openDialog($("dlg-help"));
  fillHelp();
}
function fillHelp() {
  for (let i = 1; i <= 3; i++) $(`help-${i}`).textContent = t(`h_${helpMode}_${i}`);
  $("practice-goal").textContent = t(`practice_${helpMode}`);
  resetPractice();
}
function resetPractice() {
  const cfg = M.practiceCfg(helpMode);
  cfg.grace = cfg.turnBased ? false : true;
  practice = { g: E.createGame(cfg), cfg, clock: C.createClock(), started: false, ended: false, needsDraw: true };
  $("practice-state").textContent = "";
  practiceView.setGame(practice.g);
  sizeCanvas(practiceView, $("practice"));
  practiceView.draw(practice.g, 1, 0);
  wake();
}
function practiceInput(d) {
  const p = practice;
  if (!p || p.ended) return;
  if (p.cfg.turnBased) {
    const ev = E.move(p.g, d);
    if (ev) practiceStep(ev);
    return;
  }
  p.started = true;
  const early = C.turn(p.clock, p.g, d);
  if (early && early.events) practiceStep(early.events, early);
  wake();
}
function practiceStep(ev, early) {
  const p = practice;
  if (early) practiceView.retake(p.g, ev, undefined, early);
  else practiceView.sync(p.g, ev);
  for (const e of ev) {
    if (e.t === "eat" && e.id === 0) sound.eat(p.g.combo || 1);
    if (e.t === "burst") sound.burst(false);
    if (e.t === "unlock") sound.unlock2();
    if (e.t === "crash" && e.id === 0) sound.crash();
  }
  if (p.g.over) {
    p.ended = true;
    $("practice-state").textContent = t(p.g.won ? "practiceDone" : "practiceLost");
    if (p.g.won) sound.win();
  }
  wake();
}
function practiceFrame(dt) {
  const p = practice;
  if (!p) return false;
  let f = 1;
  const running = p.started && !p.ended && !p.cfg.turnBased;
  if (running) {
    C.advance(p.clock, p.g, dt * 1000, (ev) => practiceStep(ev));
    f = stepFraction(p.clock.acc, E.stepMs(p.g));
  }
  const busy = practiceView.draw(p.g, f, dt);
  const draw = p.needsDraw;
  p.needsDraw = false;
  return running || busy || draw;
}
const pstage = $("practice-stage");
const pswipe = createSwipe();
let pswipeId = null;
pstage.addEventListener("pointerdown", (e) => {
  pswipeId = e.pointerId;
  pswipe.down(e.clientX, e.clientY);
  try {
    pstage.setPointerCapture(e.pointerId);
  } catch (err) {
    // no capture
  }
});
pstage.addEventListener("pointermove", (e) => {
  if (pswipeId !== e.pointerId) return;
  const d = pswipe.move(e.clientX, e.clientY);
  if (d >= 0) practiceInput(d);
});
pstage.addEventListener("pointerup", (e) => {
  pswipeId = null;
  pswipe.up(e.clientX, e.clientY);
  if (practice && !practice.started && !practice.cfg.turnBased) {
    practice.started = true;
    wake();
  }
});
for (const [id, d] of [
  ["pr-up", 0],
  ["pr-right", 1],
  ["pr-down", 2],
  ["pr-left", 3],
]) {
  $(id).addEventListener("click", () => practiceInput(d));
}
$("pr-again").addEventListener("click", () => resetPractice());
$("help-done").addEventListener("click", () => closeDialog($("dlg-help")));
$("dlg-help").addEventListener("close", () => {
  practice = null;
});
$("btn-help").addEventListener("click", () => openHelp("classic"));

let legendsBuilt = "";
function buildLegends() {
  if (legendsBuilt === i18n.lang) return;
  legendsBuilt = i18n.lang;
  const fill = (id, kinds, nameKey, aboutKey) => {
    const ul = $(id);
    ul.textContent = "";
    for (const k of kinds) {
      const li = document.createElement("li");
      const c = document.createElement("canvas");
      c.setAttribute("aria-hidden", "true");
      legendIcon(c, k);
      const span = document.createElement("span");
      const b = document.createElement("b");
      b.textContent = t(`${nameKey}${k}`);
      span.append(b, document.createTextNode(` · ${t(`${aboutKey}${k}`)}`));
      li.append(c, span);
      ul.appendChild(li);
    }
  };
  fill("legend-food", ["plum", "honey", "morsel"], "food_", "foodAbout_");
  fill("legend-pickups", E.PICKUP_KINDS, "pk_", "pkAbout_");
}

// ---- statistics

function minutesText(sec) {
  const m = Math.floor(sec / 60);
  if (m < 60) return tn("minutes", m);
  return t("hours", { h: Math.floor(m / 60), m: m % 60 });
}
function openStats() {
  const dl = $("stats-list");
  dl.textContent = "";
  const jt = P.journeyTotals(records);
  const pt = P.puzzleTotals(records);
  const streak = P.dailyStreak(daily, today());
  const rows = [
    ["st_games", num(stats.games)],
    ["st_eaten", num(stats.eaten)],
    ["st_longest", num(stats.longest)],
    ["st_kills", num(stats.kills)],
    ["st_stars", `${jt.stars} / ${jt.max}`],
    ["st_puzzles", `${pt.solved} / ${pt.count}`],
    ["st_combo", num(stats.bestCombo)],
    ["st_pickups", num(stats.pickups)],
    ["st_dailies", num(stats.dailies)],
    ["st_streak", num(streak.longest)],
    ["st_crashes", num(stats.crashes)],
    ["st_time", minutesText(stats.seconds)],
  ];
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = t(k);
    const dd = document.createElement("dd");
    dd.textContent = String(v).replace(/ \/ /g, " / ");
    dl.append(dt, dd);
  }
  const ul = $("ach-list");
  ul.textContent = "";
  for (const a of P.ACHIEVEMENTS) {
    const li = document.createElement("li");
    if (progress.achievements[a]) li.className = "got";
    const b = document.createElement("b");
    b.textContent = t(`ach_${a}`);
    const s = document.createElement("span");
    s.textContent = t(`achAbout_${a}`);
    li.append(b, s);
    ul.appendChild(li);
  }
  openDialog($("dlg-stats"));
}
$("btn-stats").addEventListener("click", openStats);
$("stats-done").addEventListener("click", () => closeDialog($("dlg-stats")));

// ---- looks

function openCollection() {
  for (const [kind, list] of Object.entries(P.COSMETICS)) {
    const box = $(`looks-${kind}`);
    box.textContent = "";
    for (const item of list) {
      const open = P.isOpen(item, progress);
      const label = document.createElement("label");
      label.className = `look${open ? "" : " locked"}${settings[kind] === item.key ? " checked" : ""}`;
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `look-${kind}`;
      input.value = item.key;
      input.checked = settings[kind] === item.key;
      input.disabled = !open;
      const name = t(`${kind}_${item.key}`);
      const lock = item.rank
        ? t("lockRank", { n: item.rank })
        : item.ach
          ? t("lockAch", { name: t(`ach_${item.ach}`) })
          : "";
      input.setAttribute("aria-label", open ? name : `${name}, ${lock}`);
      const sw = document.createElement("span");
      sw.className = "swatch";
      sw.setAttribute("aria-hidden", "true");
      if (kind === "skin")
        sw.style.background = `linear-gradient(90deg, ${SKIN_LOOK[item.key].dark}, ${SKIN_LOOK[item.key].base}, ${SKIN_LOOK[item.key].light})`;
      else if (kind === "board") {
        const b = BOARD_LOOK[item.key][dark ? "dark" : "light"];
        sw.style.background = `repeating-linear-gradient(90deg, ${b.a} 0 12px, ${b.b} 12px 24px)`;
      } else sw.style.background = "var(--line)";
      const b = document.createElement("b");
      b.textContent = name;
      b.setAttribute("aria-hidden", "true");
      label.append(input, sw, b);
      if (!open) {
        const small = document.createElement("small");
        small.textContent = lock;
        small.setAttribute("aria-hidden", "true");
        label.appendChild(small);
      }
      input.addEventListener("change", () => {
        settings[kind] = item.key;
        store.set("settings", settings);
        applyLook();
        openCollection();
      });
      box.appendChild(label);
    }
  }
  openDialog($("dlg-collection"));
  paintPreview();
}
function paintPreview() {
  const w = 12;
  const cfg = {
    mode: "preview",
    w,
    h: 4,
    wrap: false,
    walls: [w * 3 + 11],
    snake: {
      body: [w + 8, w + 7, w * 2 + 7, w * 2 + 6, w * 2 + 5, w + 5, w + 4, w + 3, w * 2 + 3, w * 2 + 2, w * 2 + 1],
      dir: 1,
    },
    food: { count: 0, fixed: [{ cell: w + 10, kind: "plum" }] },
    goal: {},
    seed: 3,
  };
  const g = E.createGame(cfg);
  preview.setGame(g);
  sizeCanvas(preview, $("look-preview"));
  preview.draw(g, 1, 0);
}
$("btn-collection").addEventListener("click", openCollection);
$("collection-done").addEventListener("click", () => closeDialog($("dlg-collection")));

// ---- settings

function openSettings() {
  $("opt-sound").checked = settings.sound;
  $("opt-vibration").checked = settings.vibration;
  $("opt-vibration-row").hidden = !canBuzz;
  $("opt-grace").checked = settings.grace;
  $("opt-open").checked = Boolean(settings.openAll);
  for (const name of ["controls", "effects", "theme", "ui"])
    for (const r of document.querySelectorAll(`input[name="${name}"]`)) r.checked = r.value === settings[name];
  openDialog($("dlg-settings"));
}
function saveSettings() {
  store.set("settings", settings);
}
$("btn-settings").addEventListener("click", openSettings);
$("settings-done").addEventListener("click", () => closeDialog($("dlg-settings")));
$("opt-sound").addEventListener("change", () => {
  settings.sound = $("opt-sound").checked;
  sound.setOn(settings.sound);
  if (settings.sound) sound.tap();
  saveSettings();
});
$("opt-vibration").addEventListener("change", () => {
  settings.vibration = $("opt-vibration").checked;
  saveSettings();
  buzz("light");
});
$("opt-grace").addEventListener("change", () => {
  settings.grace = $("opt-grace").checked;
  saveSettings();
});
$("opt-open").addEventListener("change", () => {
  settings.openAll = $("opt-open").checked;
  saveSettings();
});
for (const name of ["controls", "effects", "theme", "ui"]) {
  for (const r of document.querySelectorAll(`input[name="${name}"]`)) {
    r.addEventListener("change", () => {
      settings[name] = r.value;
      saveSettings();
      if (name === "ui") {
        i18n.setLang(uiLang());
        translatePage();
        legendsBuilt = "";
      }
      applyLook();
      rerender();
    });
  }
}
$("btn-reset").addEventListener("click", async () => {
  if (!(await confirmBox(t("resetAsk"), t("resetBody"), t("resetYes")))) return;
  records = P.normRecords(null);
  stats = P.normStats(null);
  progress = P.normProgress(null);
  daily = P.normDaily(null);
  saved = {};
  settings.skin = "meadow";
  settings.trail = "none";
  settings.board = "garden";
  saveAll(true);
  applyLook();
  rerender();
});
function rerender() {
  if (route.name === "home") renderHome();
  else if (route.name === "mode") renderMode(route.mode);
  else if (session) {
    setHud();
    setControls();
    updateHud();
  }
}

// ---- size, life cycle and start

function sizeCanvas(r, canvas) {
  const box = canvas.getBoundingClientRect();
  r.layout(box.width || canvas.clientWidth || 300, box.height || canvas.clientHeight || 300);
}
function onResize() {
  if (route.name === "play" && session) sizeCanvas(field, $("field"));
  if (route.name === "home") sizeCanvas(hero, $("hero"));
  if (practice) sizeCanvas(practiceView, $("practice"));
  redraw();
}
if (typeof ResizeObserver === "function") {
  new ResizeObserver(onResize).observe($("stage"));
  new ResizeObserver(onResize).observe($("hero"));
}
window.addEventListener("resize", onResize);

function onBackground() {
  if (session && !session.done && session.started && !session.paused) pauseGame(true);
  else saveRun();
  store.set("stats", stats);
  store.flush();
  sound.suspend();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) onBackground();
  else {
    sound.resume();
    lastFrame = 0;
    if (route.name === "home") stir();
    redraw();
  }
});
window.addEventListener("pagehide", () => {
  saveRun();
  store.flush();
});
const onLookChange = () => applyLook();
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
function loadValues() {
  settings = P.normSettings(store.get("settings"));
  records = P.normRecords(store.get("records"));
  stats = P.normStats(store.get("stats"));
  progress = P.normProgress(store.get("progress"));
  daily = P.normDaily(store.get("daily"));
  const s = store.get("saved");
  saved = s && s.runs && typeof s.runs === "object" ? s.runs : {};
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
      if (host.app && typeof host.app.on === "function") {
        host.app.on("pause", onBackground);
        host.app.on("resume", () => {
          sound.resume();
          redraw();
        });
      }
    } catch (e) {
      // an older host without these events: the page's own events still save
    }
  } else canBuzz = !host && typeof navigator.vibrate === "function";
  i18n.setLang(uiLang());
  translatePage();
  applyLook();
  nav.start();
  wake();
}

export { isPlay };
start();
