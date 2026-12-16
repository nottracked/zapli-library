// Star Shooter: the page. Screens (start, sectors, hangar, almanac, play), the draw loop, the finger and keys, a run's
// life (start, pause, save, resume, results), the hangar's purchases, the almanac, statistics, settings and the app's
// life cycle. The game itself is js/game (no drawing, no sound); the pictures js/render; the sounds js/audio.

import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { isoDay } from "./core/dates.mjs";
import { STRINGS } from "./ui/strings.mjs";
import * as P from "./ui/progress.mjs";
import { createNav, HOME } from "./ui/nav.mjs";
import {
  AMBIENT_MS,
  ambientRate,
  countAt,
  COUNT_FROM,
  COUNT_TIME,
  RESULT_DELAY,
  BANNER_MS,
  SENSITIVITY,
  steer,
} from "./ui/motion.mjs";
import { createRun, restoreRun, snapshot, step, drainEvents, nextSector, multOf } from "./game/sim.mjs";
import { W, H, DT, TIDE_FULL, DIFF_KEYS, SHIP_MIN_X, SHIP_MAX_X, SHIP_MIN_Y, SHIP_MAX_Y } from "./game/consts.mjs";
import { SECTORS, SECTOR_KEYS } from "./game/sectors.mjs";
import { BOSSES } from "./game/bosses.mjs";
import { UPGRADES, nextCost, buy } from "./game/upgrades.mjs";
import { createRenderer } from "./render/renderer.mjs";
import { createHero, drawHangar, drawSector, drawPortrait, SCENES } from "./render/hero.mjs";
import { createSound } from "./audio/sound.mjs";

export const VERSION = "1.2.0";

const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("star-shooter", ["settings", "progress", "stats", "saved"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
const sidewaysQuery = window.matchMedia ? window.matchMedia("(orientation: landscape) and (max-height: 560px)") : null;

let settings = P.normSettings(null);
let progress = P.normProgress(null);
let stats = P.normStats(null);
let saved = {};
let canBuzz = false;
let calm = false;
let dark = false;
let route = { name: "home" };
let session = null;
let uiFont = "system-ui, sans-serif";
let secondsCarry = 0;
let statsDirty = false;
let phoneLocale = null;

const renderer = createRenderer($("field"), {
  beat(kind, i) {
    if (kind === "chain") {
      sound.chain(i);
      buzz("light", true);
    } else if (kind === "final") {
      sound.final();
      buzz("heavy", true);
    } else if (kind === "crack") {
      sound.crack();
      buzz("medium");
    }
  },
  label: (ev) => (ev.extra ? `+${num(ev.extra)}` : t(`find_${ev.kind}`)),
});
const hero = createHero($("hero"));

const today = () => isoDay(new Date());
const uiLang = () => pickLang(settings.ui === "auto" ? null : settings.ui, phoneLocale);
const locale = () => (i18n.lang === "en" ? "en-GB" : i18n.lang);
const num = (n) => new Intl.NumberFormat(locale()).format(Math.round(n));
const clock = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const dateText = (day) => {
  const [y, m, d] = day.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(
      new Date(y, m - 1, d),
    );
  } catch (e) {
    return day;
  }
};

function saveAll() {
  store.set("settings", settings);
  store.set("progress", progress);
  store.set("stats", stats);
}
function saveSaved(now) {
  store.set("saved", saved, now);
}

// ---- texts and look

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
  $("version-line").textContent = t("version", { version: VERSION });
}

function measureTextScale() {
  const probe = $("tz-probe");
  const h = probe ? probe.getBoundingClientRect().height : 0;
  const z = h > 0 ? Math.min(3, Math.max(1, h / 100)) : 1;
  root.style.setProperty("--tz", z.toFixed(3));
  root.classList.toggle("big-text", z >= 1.3);
  root.classList.toggle("huge-text", z >= 1.8);
  root.classList.toggle("landscape", Boolean(sidewaysQuery && sidewaysQuery.matches));
}

function applyLook() {
  uiFont = (getComputedStyle(root).getPropertyValue("--font") || "").trim() || "system-ui, sans-serif";
  renderer.setFont(uiFont);
  if (settings.theme === "device") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  dark = settings.theme === "dark" || (settings.theme === "device" && Boolean(darkQuery && darkQuery.matches));
  calm = settings.effects === "calm" || (settings.effects === "auto" && Boolean(motionQuery && motionQuery.matches));
  root.classList.toggle("calm", calm);
  root.classList.toggle("lefty", settings.left);
  renderer.setCalm(calm);
  renderer.setMarker(settings.marker);
  hero.setCalm(calm);
  sound.setEnabled(settings.sound);
  showSea(seaKey);
  redraw();
}

let seaKey = "shallows";
/** The sea the screens take their accent from. */
function showSea(key) {
  seaKey = SCENES[key] ? key : "shallows";
  root.style.setProperty("--sea", SCENES[seaKey].accent);
  root.style.setProperty("--sky-a", SCENES[seaKey].sky[0]);
  root.style.setProperty("--sky-b", SCENES[seaKey].sky[2]);
  hero.setLook(seaKey);
}

// ---- ambient motion: only for a few seconds after the last touch or key

let ambientUntil = 0;
let ambientT = 0;
function stir() {
  if (calm) return;
  ambientUntil = performance.now() + AMBIENT_MS;
  wake();
}
function ambientNow(now) {
  if (calm || document.hidden || route.name !== "home") return 0;
  return ambientRate(now, ambientUntil);
}

// ---- vibration

let lastBuzz = 0;
function buzz(kind, force) {
  if (!canBuzz || !settings.vibration) return;
  const now = performance.now();
  if (!force && now - lastBuzz < 70) return;
  lastBuzz = now;
  try {
    if (host && host.haptics) host.haptics.impact(kind).catch(() => {});
    else if (navigator.vibrate) navigator.vibrate(kind === "heavy" ? 45 : kind === "medium" ? 22 : 10);
  } catch (e) {
    // no vibration after all
  }
}

// ---- dialogs

// The page closes its dialogs with this return value, so a dialog closed without it was closed by Back (or Escape).
const BY_PAGE = "page";
const returnFocus = new WeakMap();
function openDialog(dlg) {
  if (dlg.open) return;
  wake();
  returnFocus.set(dlg, document.activeElement);
  dlg.returnValue = "";
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
}
function closeDialog(dlg) {
  if (!dlg.open) return;
  wake();
  if (typeof dlg.close === "function") dlg.close(BY_PAGE);
  else {
    dlg.returnValue = BY_PAGE;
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

// ---- notices: they stay until the next action

let lastBuy = null;
window.addEventListener(
  "pointerdown",
  (e) => {
    $("home-notice").textContent = "";
    if (e.target !== $("btn-undo")) {
      $("hangar-notice-text").textContent = "";
      $("btn-undo").hidden = true;
      lastBuy = null;
    }
    sound.unlock();
    stir();
  },
  true,
);
window.addEventListener("keydown", () => stir(), true);

// ---- navigation

const nav = createNav(window, {
  show: (hash) => onRoute(hash),
  inRun: () => route.name === "play" && Boolean(session) && !session.over,
  park: () => pauseGame(true),
  unpark: () => {
    if ($("dlg-pause").open) closeDialog($("dlg-pause"));
    resumeGame();
  },
});

function parseRoute(hash) {
  const h = String(hash || "").replace(/^#\/?/, "");
  const parts = h.split("/").filter(Boolean);
  if (parts[0] === "sectors") return { name: "sectors" };
  if (parts[0] === "hangar") return { name: "hangar" };
  if (parts[0] === "almanac") return { name: "almanac" };
  if (parts[0] === "play" && ["campaign", "endless", "daily"].includes(parts[1])) {
    const n = Number(parts[2]);
    return { name: "play", mode: parts[1], sector: Number.isInteger(n) && n >= 1 && n <= 5 ? n - 1 : null };
  }
  return { name: "home" };
}

function showScreen(name) {
  for (const s of ["home", "sectors", "hangar", "almanac", "play"]) $(`screen-${s}`).hidden = s !== name;
}

function onRoute(hash) {
  const r = parseRoute(hash);
  const fromPlay = route.name === "play";
  if (fromPlay && r.name !== "play") endSession(true);
  for (const id of ["dlg-pause", "dlg-result"]) if ($(id).open) closeDialog($(id));
  route = r;
  showScreen(r.name);
  if (r.name === "home") {
    // Back from a run, the start screen shows from its top, with the main button in view.
    const scroller = fromPlay && $("screen-home").querySelector ? $("screen-home").querySelector(".home-scroll") : null;
    if (scroller) scroller.scrollTop = 0;
    renderHome();
    stir();
  } else if (r.name === "sectors") renderSectors();
  else if (r.name === "hangar") renderHangar();
  else if (r.name === "almanac") renderAlmanac();
  else if (r.name === "play") openPlay(r);
  wake();
}

// ---- the start screen

function savedCampaign() {
  return saved.campaign && saved.campaign.snap ? saved.campaign : null;
}

function renderHome() {
  const sc = savedCampaign();
  $("diff-label").textContent = t(sc || saved.endless ? "newDifficulty" : "difficulty");
  const furthest = progress.reached;
  showSea(SECTOR_KEYS[sc ? sc.snap.sector : furthest]);
  if (sc) {
    $("play-title").textContent = t("resume");
    $("play-sub").textContent = t("resumeSub", {
      n: sc.snap.sector + 1,
      name: t(`sector_${SECTOR_KEYS[sc.snap.sector]}`),
      diff: t(`diff_${sc.snap.diff}`),
    });
  } else {
    $("play-title").textContent = t("play");
    $("play-sub").textContent = t("playSub", { name: t(`sector_${SECTOR_KEYS[0]}`), diff: t(`diff_${settings.diff}`) });
  }
  document.querySelectorAll('input[name="diff"]').forEach((el) => {
    el.checked = el.value === settings.diff;
  });
  const day = today();
  const d = progress.days[day];
  $("daily-date").textContent = dateText(day);
  $("daily-state").textContent = d
    ? t("dailyBest", { score: num(d.best) })
    : saved.daily && saved.daily.day === day
      ? t("dailyResume")
      : t("dailyNew");
  const eb = progress.best.endless[settings.diff];
  $("endless-sub").textContent = saved.endless
    ? t("endlessResume")
    : eb
      ? t("endlessBest", { score: num(eb), time: clock(progress.best.endlessTime[settings.diff]) })
      : t("endlessNew");
  $("sectors-sub").textContent = t("sectorsSub", { n: furthest + 1 });
  $("hangar-sub").textContent = tn("shardsN", progress.bank);
  $("almanac-sub").textContent = t("almanacSub", { n: P.countMet(progress), total: P.ALMANAC.length });
  hero.layout();
  hero.draw(ambientT);
}

document.querySelectorAll('input[name="diff"]').forEach((el) =>
  el.addEventListener("change", () => {
    if (!el.checked) return;
    settings.diff = el.value;
    store.set("settings", settings);
    renderHome();
  }),
);

$("btn-play").addEventListener("click", () => {
  sound.tap();
  nav.open(savedCampaign() ? "#/play/campaign" : "#/play/campaign/1");
});
$("btn-daily").addEventListener("click", () => {
  sound.tap();
  nav.open("#/play/daily");
});
$("btn-endless").addEventListener("click", () => {
  sound.tap();
  nav.open("#/play/endless");
});
$("btn-sectors").addEventListener("click", () => nav.open("#/sectors"));
$("btn-hangar").addEventListener("click", () => nav.open("#/hangar"));
$("btn-almanac").addEventListener("click", () => nav.open("#/almanac"));
for (const id of ["btn-sectors-back", "btn-hangar-back", "btn-almanac-back"])
  $(id).addEventListener("click", () => nav.back());

// ---- sectors

function sectorOpen(i) {
  return settings.openAll || i <= progress.reached;
}

function renderSectors() {
  const list = $("sector-list");
  list.textContent = "";
  SECTORS.forEach((sec, i) => {
    const open = sectorOpen(i);
    const b = document.createElement("button");
    b.type = "button";
    b.className = `sector-card${open ? "" : " locked"}`;
    const art = document.createElement("canvas");
    art.className = "sector-art";
    art.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.className = "sector-text";
    const name = document.createElement("span");
    name.className = "sector-name";
    name.textContent = t("sectorN", { n: i + 1, name: t(`sector_${sec.key}`) });
    const about = document.createElement("span");
    about.className = "sector-about";
    about.textContent = open ? t(`sectorAbout_${sec.key}`) : t("sectorLocked");
    const state = document.createElement("span");
    state.className = "sector-state";
    const p = progress.sectors[i];
    state.textContent = p.cleared ? t("sectorCleared", { score: num(p.best) }) : open ? t("sectorOpen") : "";
    text.append(name, about, state);
    b.append(art, text);
    b.disabled = !open;
    b.setAttribute("aria-label", `${name.textContent}. ${about.textContent} ${state.textContent}`.trim());
    b.addEventListener("click", () => startAt(i));
    list.appendChild(b);
    window.requestAnimationFrame(() => drawSector(art, sec.key, sec.boss, open));
  });
}

async function startAt(i) {
  const sc = savedCampaign();
  if (sc) {
    const ok = await confirmBox(t("newRunTitle"), t("newRunBody"), t("newRunYes"));
    if (!ok) return;
    abandon("campaign");
  }
  nav.open(`#/play/campaign/${i + 1}`);
}

/** Ends a saved run without playing on: its shards still come home. */
function abandon(mode) {
  const s = saved[mode];
  if (s && s.snap) {
    const sim = restoreRun(s.snap);
    if (sim) P.finishRun(progress, stats, sim, today());
  }
  delete saved[mode];
  saveSaved(true);
  saveAll();
}

// ---- hangar

function renderHangar() {
  $("hangar-bank").textContent = tn("shardsN", progress.bank);
  const list = $("upgrade-list");
  list.textContent = "";
  for (const u of UPGRADES) {
    const lv = progress.levels[u.key];
    const cost = nextCost(progress.levels, u.key);
    const row = document.createElement("li");
    row.className = "upgrade";
    const head = document.createElement("div");
    head.className = "upgrade-head";
    const name = document.createElement("span");
    name.className = "upgrade-name";
    name.textContent = t(`up_${u.key}`);
    const pips = document.createElement("span");
    pips.className = "pips";
    pips.setAttribute("aria-hidden", "true");
    for (let i = 0; i < u.costs.length; i++) {
      const p = document.createElement("i");
      if (i < lv) p.className = "on";
      pips.appendChild(p);
    }
    head.append(name, pips);
    const about = document.createElement("p");
    about.className = "upgrade-about";
    about.textContent = t(`upAbout_${u.key}`);
    const lvl = document.createElement("p");
    lvl.className = "upgrade-level";
    lvl.textContent = t("levelOf", { n: lv, of: u.costs.length });
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn buy";
    if (cost === null) {
      btn.textContent = t("complete");
      btn.disabled = true;
    } else {
      btn.textContent = t("buyFor", { cost: num(cost) });
      btn.disabled = cost > progress.bank;
      btn.setAttribute("aria-label", t("buyLabel", { name: t(`up_${u.key}`), n: lv + 1, cost: num(cost) }));
      if (cost > progress.bank) lvl.textContent += ` · ${t("needMore", { n: num(cost - progress.bank) })}`;
      btn.addEventListener("click", () => buyUpgrade(u.key));
    }
    row.append(head, about, lvl, btn);
    list.appendChild(row);
  }
  showSea(SECTOR_KEYS[progress.reached]);
  window.requestAnimationFrame(() => drawHangar($("hangar-art"), seaKey, progress.levels));
}

function buyUpgrade(key) {
  const r = buy(progress.levels, progress.bank, key);
  if (!r) return;
  lastBuy = { levels: progress.levels, bank: progress.bank };
  progress.levels = r.levels;
  progress.bank = r.bank;
  if (key === "wisp") P.meet(progress, "wisp", today());
  saveAll();
  sound.buy();
  buzz("light");
  renderHangar();
  const keep = lastBuy;
  $("hangar-notice-text").textContent = t("bought", { name: t(`up_${key}`), n: r.levels[key] });
  $("btn-undo").hidden = false;
  lastBuy = keep;
  $("hangar-art").classList.remove("lift");
  void $("hangar-art").offsetWidth;
  $("hangar-art").classList.add("lift");
}
$("btn-undo").addEventListener("click", () => {
  if (!lastBuy) return;
  progress.levels = lastBuy.levels;
  progress.bank = lastBuy.bank;
  lastBuy = null;
  saveAll();
  renderHangar();
  $("hangar-notice-text").textContent = t("undone");
  $("btn-undo").hidden = true;
});

// ---- almanac

function renderAlmanac() {
  const list = $("almanac-list");
  list.textContent = "";
  $("almanac-count").textContent = t("almanacSub", { n: P.countMet(progress), total: P.ALMANAC.length });
  for (const g of P.GROUPS) {
    const h = document.createElement("h3");
    h.className = "almanac-group";
    h.textContent = t(`group_${g}`);
    const grid = document.createElement("ul");
    grid.className = "almanac-grid";
    for (const a of P.ALMANAC.filter((x) => x.group === g)) {
      const met = isMet(a.key);
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = `entry${met ? "" : " unmet"}`;
      const art = document.createElement("canvas");
      art.className = "entry-pic";
      art.setAttribute("aria-hidden", "true");
      const name = document.createElement("span");
      name.className = "entry-name";
      name.textContent = met ? entryName(a.key) : t("notMet");
      b.append(art, name);
      b.setAttribute("aria-label", met ? entryName(a.key) : t("notMetLabel"));
      b.addEventListener("click", () => openEntry(a));
      li.appendChild(b);
      grid.appendChild(li);
      window.requestAnimationFrame(() => drawPortrait(art, a.look, met, SCENES[seaKey].accent));
    }
    list.append(h, grid);
  }
}

const isMet = (key) => key === "skiff" || key === "needle" || Boolean(progress.almanac[key]);
function entryName(key) {
  if (key === "skiff" || key === "wisp") return t(`ship_${key}`);
  if (BOSSES[key]) return t(`boss_${key}`);
  if (STRINGS.en[`enemy_${key}`]) return t(`enemy_${key}`);
  return t(`find_${key}`);
}
function entryAbout(key) {
  if (key === "skiff" || key === "wisp") return t(`shipAbout_${key}`);
  if (BOSSES[key]) return t(`bossAbout_${key}`);
  if (STRINGS.en[`enemyAbout_${key}`]) return t(`enemyAbout_${key}`);
  return t(`findAbout_${key}`);
}

function openEntry(a) {
  const met = isMet(a.key);
  $("entry-title").textContent = met ? entryName(a.key) : t("notMet");
  $("entry-body").textContent = met ? entryAbout(a.key) : t("notMetHint");
  const rec = progress.almanac[a.key];
  const figs = $("entry-figs");
  figs.textContent = "";
  if (met && rec && (a.group === "creatures" || a.group === "bosses")) addFig(figs, t("entryDefeated"), num(rec.n));
  if (met && rec && rec.at) addFig(figs, t("entryMet"), dateText(rec.at));
  openDialog($("dlg-entry"));
  window.requestAnimationFrame(() => drawPortrait($("entry-art"), a.look, met, SCENES[seaKey].accent));
}
$("entry-done").addEventListener("click", () => closeDialog($("dlg-entry")));

function addFig(dl, label, value) {
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = value;
  dl.append(dt, dd);
  return dd;
}

// ---- play

const stage = $("stage");
const pointer = { id: null, anchor: null, tap: false, downAt: 0, x0: 0, y0: 0 };
const keys = new Set();
let field = { x: 0, y: 0, s: 1 };

function fitArena() {
  const r = stage.getBoundingClientRect();
  const hud = $("hud").getBoundingClientRect();
  const sideways = root.classList.contains("landscape");
  field = renderer.resize(r.width, r.height, window.devicePixelRatio || 1, sideways ? 8 : hud.bottom - r.top + 4, 8);
  if (session) session.needsDraw = true;
}

function openPlay(r) {
  const mode = r.mode;
  const s = saved[mode];
  let sim = null;
  if (mode === "daily" && s && s.day !== today()) abandon("daily");
  if (saved[mode] && saved[mode].snap) sim = restoreRun(saved[mode].snap);
  if (!sim) {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    const diff = mode === "daily" ? "normal" : settings.diff;
    sim = createRun({ mode, diff, seed, sector: r.sector || 0, day: today(), upgrades: progress.levels });
  }
  startSession(mode, sim, Boolean(saved[mode] && saved[mode].snap));
}

function startSession(mode, sim, resumed) {
  renderer.reset();
  session = {
    mode,
    sim,
    acc: 0,
    paused: false,
    over: false,
    endAt: 0,
    resultShown: false,
    lastSave: performance.now(),
    score: sim.score,
    hullShown: -1,
    phase: sim.phase,
    tideAsked: false,
    banner: 0,
    kills: {},
  };
  showSea(sim.look);
  renderer.setLook(sim.look);
  pointer.id = null;
  pointer.anchor = null;
  fitArena();
  updateHud(0, true);
  if (sim.phase === "clear" || sim.phase === "over" || sim.phase === "done") {
    session.endAt = performance.now() - RESULT_DELAY;
  } else if (resumed) pauseGame(true);
  else showIntro();
  wake();
}

function showIntro() {
  const sim = session.sim;
  if (sim.mode === "campaign") banner(t("sectorNum", { n: sim.sector + 1 }), t(`sector_${SECTOR_KEYS[sim.sector]}`));
  else if (sim.mode === "endless") banner(t("endless"), t("endlessTag"));
  else banner(t("daily"), dateText(sim.day));
  say(`${$("banner-title").textContent}. ${$("banner-sub").textContent}`);
}

let bannerTimer = 0;
function banner(title, sub, warn = false) {
  $("banner-title").textContent = title;
  $("banner-sub").textContent = sub || "";
  const b = $("banner");
  b.classList.toggle("warn", warn);
  b.hidden = false;
  b.classList.remove("show");
  void b.offsetWidth;
  b.classList.add("show");
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => {
    b.hidden = true;
    b.classList.remove("show");
  }, BANNER_MS);
}

function say(text) {
  $("play-sr").textContent = text;
}

function saveSession(now) {
  const s = session;
  if (!s || s.over) return;
  saved[s.mode] = { snap: snapshot(s.sim), day: s.sim.day };
  saveSaved(now);
}

function endSession(save) {
  if (!session) return;
  if (save) saveSession(true);
  for (const id of ["dlg-pause", "dlg-result"]) if ($(id).open) closeDialog($(id));
  $("banner").hidden = true;
  session = null;
  flushStats();
}

function pauseGame(showCard) {
  const s = session;
  if (!s) return;
  // A run that has ended has nothing to pause: its result shows at once.
  if (["over", "done", "clear"].includes(s.sim.phase)) {
    if (!s.resultShown) showResult();
    return;
  }
  s.paused = true;
  saveSession(true);
  if (showCard && !s.over) {
    const sim = s.sim;
    $("pause-sub").textContent =
      sim.mode === "campaign"
        ? t("pauseCampaign", { n: sim.sector + 1, score: num(sim.score) })
        : t("pauseOther", { score: num(sim.score) });
    $("pause-sound").checked = settings.sound;
    $("pause-vibration").checked = settings.vibration;
    $("pause-vibration-row").hidden = !canBuzz;
    openDialog($("dlg-pause"));
  }
  wake();
}

function resumeGame() {
  const s = session;
  if (!s) return;
  s.paused = false;
  s.acc = 0;
  lastFrame = 0;
  wake();
}

$("btn-pause").addEventListener("click", () => pauseGame(true));
$("pause-resume").addEventListener("click", () => {
  closeDialog($("dlg-pause"));
});
$("dlg-pause").addEventListener("close", () => {
  if (!session || session.over) return;
  if (nav.parked) nav.resume();
  else resumeGame();
});
$("pause-restart").addEventListener("click", async () => {
  const ok = await confirmBox(t("restartTitle"), t("restartBody"), t("restart"));
  if (!ok || !session) return;
  const mode = session.mode;
  const startSector = session.sim.startSector;
  abandon(mode);
  closeDialog($("dlg-pause"));
  const sim = createRun({
    mode,
    diff: mode === "daily" ? "normal" : settings.diff,
    seed: (Date.now() ^ 0x5bd1e995) >>> 0,
    sector: startSector,
    day: today(),
    upgrades: progress.levels,
  });
  startSession(mode, sim, false);
});
$("pause-leave").addEventListener("click", () => {
  saveSession(true);
  if (session) session.over = true;
  nav.leave();
});
$("pause-sound").addEventListener("change", () => {
  settings.sound = $("pause-sound").checked;
  sound.setEnabled(settings.sound);
  store.set("settings", settings);
});
$("pause-vibration").addEventListener("change", () => {
  settings.vibration = $("pause-vibration").checked;
  store.set("settings", settings);
});

$("btn-tide").addEventListener("click", (e) => {
  e.stopPropagation();
  if (session && !session.paused) session.tideAsked = true;
  wake();
});

function playing() {
  const s = session;
  return Boolean(
    s &&
    !s.paused &&
    !s.over &&
    !anyDialogOpen() &&
    !document.hidden &&
    ["intro", "waves", "warn", "boss", "outro"].includes(s.sim.phase),
  );
}

function toField(e) {
  const r = stage.getBoundingClientRect();
  return { x: (e.clientX - r.left - field.x) / field.s, y: (e.clientY - r.top - field.y) / field.s };
}

const clampX = (x) => Math.max(SHIP_MIN_X, Math.min(SHIP_MAX_X, x));
const clampY = (y) => Math.max(SHIP_MIN_Y, Math.min(SHIP_MAX_Y, y));

stage.addEventListener("pointerdown", (e) => {
  if (!session || e.target.closest("button")) return;
  sound.unlock();
  const f = toField(e);
  const sh = session.sim.ship;
  pointer.id = e.pointerId;
  pointer.anchor = { fx: f.x, fy: f.y, sx: sh.x, sy: sh.y };
  pointer.tap = true;
  pointer.x0 = e.clientX;
  pointer.y0 = e.clientY;
  pointer.downAt = performance.now();
  const to = steer(pointer.anchor, f, settings.sens);
  sh.tx = clampX(to.x);
  sh.ty = clampY(to.y);
  pointer.anchor.sx = sh.tx;
  pointer.anchor.sy = sh.ty;
  try {
    stage.setPointerCapture(e.pointerId);
  } catch (err) {
    // capture is a nicety
  }
  wake();
});
stage.addEventListener("pointermove", (e) => {
  if (!session || pointer.id !== e.pointerId || !pointer.anchor) return;
  if (Math.hypot(e.clientX - pointer.x0, e.clientY - pointer.y0) > 10) pointer.tap = false;
  const to = steer(pointer.anchor, toField(e), settings.sens);
  session.sim.ship.tx = clampX(to.x);
  session.sim.ship.ty = clampY(to.y);
});
function endPointer(e) {
  if (pointer.id !== e.pointerId) return;
  // A tap (no drag) ends the boss's break at once.
  if (pointer.tap && performance.now() - pointer.downAt < 350 && renderer.breaking()) renderer.skip();
  pointer.id = null;
  pointer.anchor = null;
}
stage.addEventListener("pointerup", endPointer);
stage.addEventListener("pointercancel", endPointer);

window.addEventListener("keydown", (e) => {
  if (route.name !== "play" || !session) return;
  const k = e.key;
  if (k === "Escape" || k === "p" || k === "P") {
    if (!session.paused) pauseGame(true);
    return;
  }
  if (anyDialogOpen()) return;
  if (k === " ") {
    session.tideAsked = true;
    e.preventDefault();
  }
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "a", "d", "w", "s"].includes(k)) {
    keys.add(k);
    e.preventDefault();
    wake();
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key));

function keySteer() {
  if (!keys.size || !session) return;
  const sh = session.sim.ship;
  const v = 300 * DT;
  if (keys.has("ArrowLeft") || keys.has("a")) sh.tx = clampX(sh.tx - v);
  if (keys.has("ArrowRight") || keys.has("d")) sh.tx = clampX(sh.tx + v);
  if (keys.has("ArrowUp") || keys.has("w")) sh.ty = clampY(sh.ty - v);
  if (keys.has("ArrowDown") || keys.has("s")) sh.ty = clampY(sh.ty + v);
}

// ---- the loop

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

function countPlayTime(seconds) {
  secondsCarry += seconds;
  if (secondsCarry >= 1) {
    stats.seconds += Math.floor(secondsCarry);
    secondsCarry -= Math.floor(secondsCarry);
    statsDirty = true;
  }
}

function frame(now) {
  frameId = requestAnimationFrame(frame);
  woken = false;
  let dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
  lastFrame = now;
  if (dt > 0.1 || dt <= 0) dt = 1 / 60;
  let moving = false;
  const rate = ambientNow(performance.now());
  if (route.name === "home" && !document.hidden && (rate > 0 || hero.busy())) {
    ambientT += dt * Math.max(rate, 0.0001);
    hero.draw(ambientT);
    moving = rate > 0 || hero.busy();
  }
  if (route.name === "play" && session && playFrame(dt)) moving = true;
  if (moving || woken) return;
  cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrame = 0;
  flushStats();
}

/** One frame of play: steps of the run while it plays, then the drawing. True while anything still moves. */
function playFrame(dt) {
  const s = session;
  const run = playing();
  let stepped = 0;
  if (run) {
    s.acc += dt * renderer.timeScale();
    while (s.acc >= DT && stepped < 5) {
      stepOnce();
      s.acc -= DT;
      stepped++;
      if (!session) return false;
    }
    if (stepped >= 5) s.acc = 0;
    countPlayTime(dt);
    if (performance.now() - s.lastSave > 4000) {
      s.lastSave = performance.now();
      saveSession(false);
    }
  }
  const moving = run || renderer.busy();
  if (moving || s.needsDraw) {
    renderer.draw(s.sim, run ? dt : moving ? dt : 0, run);
    s.needsDraw = false;
  }
  const rolling = updateHud(dt);
  const ended = ["clear", "over", "done"].includes(s.sim.phase);
  if (ended && !s.resultShown) {
    if (!s.endAt) s.endAt = performance.now();
    if (performance.now() - s.endAt >= RESULT_DELAY && !renderer.breaking()) showResult();
    return true;
  }
  return moving || rolling || resultCounting();
}

function stepOnce() {
  const s = session;
  keySteer();
  const sh = s.sim.ship;
  const input = { active: true, x: sh.tx, y: sh.ty, tide: s.tideAsked };
  s.tideAsked = false;
  step(s.sim, input);
  const events = drainEvents(s.sim);
  if (events.length) {
    renderer.onEvents(events, s.sim);
    handleEvents(events);
  }
  if (s.sim.ship.fireT > 0.09 && s.sim.phase !== "intro") sound.fire(sh.weapon);
}

function handleEvents(events) {
  const s = session;
  const sim = s.sim;
  const day = today();
  for (const ev of events) {
    switch (ev.type) {
      case "kill": {
        sound.kill(ev.r);
        if (ev.r >= 15) buzz("light");
        const a = progress.almanac[ev.key];
        if (a) a.n++;
        break;
      }
      case "spark":
        sound.hitTick();
        break;
      case "volley":
        sound.volley();
        break;
      case "meet":
        if (P.meet(progress, ev.key, day)) statsDirty = true;
        break;
      case "hit":
        if (ev.ward) {
          sound.ward();
          buzz("medium", true);
          say(t("srWard"));
        } else {
          sound.hit();
          buzz("heavy", true);
          say(t("srHit", { n: ev.hull, of: sim.ship.maxHull }));
        }
        break;
      case "cancel":
        sound.shimmer(ev.at.length / 2);
        break;
      case "tide":
        sound.tide();
        buzz("medium", true);
        break;
      case "pickup":
        if (ev.kind === "shard") sound.shard(sim.chain);
        else {
          sound.pickup();
          buzz("light");
          say(
            ev.extra
              ? t("srBonus", { n: num(ev.extra) })
              : WEAPON_KINDS.has(ev.kind)
                ? t("srWeapon", { name: t(`find_${ev.kind}`), n: ev.level })
                : t(`find_${ev.kind}`),
          );
        }
        break;
      case "lane":
        sound.laneWarn();
        break;
      case "burn":
        sound.laneBurn();
        break;
      case "bossWarn":
        sound.warn();
        buzz("medium", true);
        banner(t("warnTitle"), t(`boss_${ev.key}`), true);
        say(`${t("warnTitle")} ${t(`boss_${ev.key}`)}`);
        break;
      case "bossDown": {
        const a = progress.almanac[ev.key];
        if (a) a.n++;
        say(t("srBossDown", { name: t(`boss_${ev.key}`) }));
        break;
      }
      case "clear":
        P.clearSector(progress, ev.sector, sim.score);
        sound.clear();
        saveAll();
        break;
      case "done":
        if (sim.mode === "campaign") P.clearSector(progress, sim.sector, sim.score);
        sound.clear();
        break;
      case "over":
        sound.over();
        buzz("heavy", true);
        break;
      case "sector":
        showSea(sim.look);
        renderer.setLook(sim.look);
        showIntro();
        break;
      default:
    }
  }
}
const WEAPON_KINDS = new Set(["needle", "fan", "lance", "seeker"]);

// ---- the HUD

function updateHud(dt, now) {
  const s = session;
  if (!s) return false;
  const sim = s.sim;
  const target = sim.score;
  let rolling = false;
  if (now || s.score > target) s.score = target;
  else if (s.score < target) {
    s.score = Math.min(target, s.score + Math.max(10, (target - s.score) * dt * 8));
    rolling = s.score < target;
  }
  $("hud-score").textContent = num(s.score);
  const mult = multOf(sim.chain);
  $("hud-mult").textContent = mult > 1 ? `×${mult}` : "";
  $("hud-mult").hidden = mult <= 1;
  const sh = sim.ship;
  if (s.hullShown !== sh.hull * 10 + sh.maxHull) {
    s.hullShown = sh.hull * 10 + sh.maxHull;
    const box = $("hud-hull");
    box.textContent = "";
    for (let i = 0; i < sh.maxHull; i++) {
      const p = document.createElement("i");
      if (i < sh.hull) p.className = "on";
      box.appendChild(p);
    }
    box.setAttribute("aria-label", t("hullOf", { n: sh.hull, of: sh.maxHull }));
  }
  $("hud-weapon").textContent = t("weaponLevel", { name: t(`find_${sh.weapon}`), n: sh.level });
  $("hud-sector").textContent =
    sim.mode === "campaign"
      ? t("hudSector", {
          n: sim.sector + 1,
          w: Math.min(sim.waveI, SECTORS[sim.sector].waves.length),
          of: SECTORS[sim.sector].waves.length,
        })
      : sim.mode === "endless"
        ? t("hudEndless", { w: sim.waveI })
        : t("hudDaily", { w: sim.waveI });
  const b = sim.boss;
  $("boss-bar").hidden = !b;
  if (b) {
    $("boss-name").textContent = t(`boss_${b.key}`);
    $("boss-fill").style.transform = `scaleX(${Math.max(0, b.hp / b.max).toFixed(3)})`;
  }
  const charge = Math.min(1, sh.charge / TIDE_FULL);
  const tb = $("btn-tide");
  tb.style.setProperty("--charge", `${Math.round(charge * 360)}deg`);
  tb.classList.toggle("ready", charge >= 1);
  tb.setAttribute("aria-label", charge >= 1 ? t("tideReady") : t("tideCharging", { n: Math.floor(charge * 100) }));
  return rolling;
}

// ---- results

let resultAnim = null;

function showResult() {
  const s = session;
  if (!s || s.resultShown) return;
  s.resultShown = true;
  const sim = s.sim;
  const figs = [];
  let title = "";
  let note = "";
  let best = false;
  let buttons;
  if (sim.phase === "clear") {
    title = t("clearTitle", { n: sim.sector + 1 });
    figs.push(["fScore", sim.score], ["fShardsRun", Math.floor(sim.shardsRun)], ["fHull", sim.ship.hull]);
    note = t("clearNote", { name: t(`sector_${SECTOR_KEYS[sim.sector + 1]}`) });
    buttons = [
      ["nextSector", () => goNextSector()],
      ["saveLeave", () => leaveRun(true)],
    ];
    saveSession(true);
  } else {
    s.over = true;
    const r = P.finishRun(progress, stats, sim, today());
    delete saved[s.mode];
    saveSaved(true);
    saveAll();
    best = r.best;
    if (sim.mode === "campaign") {
      title = sim.phase === "done" ? t("doneTitle") : t("overTitle");
      figs.push(["fScore", r.score], ["fSector", sim.sector + 1], ["fKills", r.kills], ["fShards", r.shards]);
      note = sim.phase === "done" ? t("doneNote") : t("overNote", { bank: num(r.bank) });
    } else if (sim.mode === "endless") {
      title = t("endlessOver");
      figs.push(["fScore", r.score], ["fWaves", sim.waveI], ["fTime", r.time], ["fShards", r.shards]);
      note = t("overNote", { bank: num(r.bank) });
    } else {
      title = sim.phase === "done" ? t("dailyDone") : t("dailyOver");
      figs.push(
        ["fScore", r.score],
        ["fBestToday", (progress.days[sim.day] || {}).best || r.score],
        ["fShards", r.shards],
      );
      note = t("dailyNote");
    }
    buttons = [
      ["again", () => playAgain()],
      ["hangar", () => leaveRun(false, "#/hangar")],
      ["done", () => leaveRun(false)],
    ];
  }
  $("result-title").textContent = title;
  $("result-best").hidden = !best;
  $("result-best").textContent = t("newBest");
  $("result-note").textContent = note;
  const dl = $("result-figures");
  dl.textContent = "";
  const cells = figs.map(([k, v]) => [addFig(dl, t(k), "0"), v, k]);
  ["result-main", "result-second", "result-third"].forEach((id, i) => {
    const b = $(id);
    const spec = buttons[i];
    b.hidden = !spec;
    if (spec) {
      b.textContent = t(spec[0]);
      b.onclick = null;
      b.dataset.act = spec[0];
    }
  });
  resultActs = Object.fromEntries(buttons);
  resultAnim = { start: performance.now(), cells };
  openDialog($("dlg-result"));
  wake();
}
let resultActs = {};
for (const id of ["result-main", "result-second", "result-third"]) {
  $(id).addEventListener("click", () => {
    finishCount();
    const act = resultActs[$(id).dataset.act];
    if (act) act();
  });
}
$("dlg-result").addEventListener("pointerdown", () => finishCount());
// Back on the result card leaves the run as the card's last button does ("Done", or "Save and leave" after a cleared
// sector): under the card the run is over, and Back may already have taken the page off the run's entry.
$("dlg-result").addEventListener("close", () => {
  if ($("dlg-result").returnValue === BY_PAGE) return;
  finishCount();
  leaveRun(Boolean(resultActs.saveLeave));
});

function figText(k, v) {
  if (k === "fTime") return clock(v);
  return num(v);
}
function resultCounting() {
  const a = resultAnim;
  if (!a) return false;
  const tt = (performance.now() - a.start) / 1000 - COUNT_FROM;
  const instant = calm;
  let going = false;
  for (const [dd, v, k] of a.cells) {
    const shown = instant ? v : countAt(v, tt);
    dd.textContent = figText(k, shown);
    if (shown !== v) going = true;
  }
  if (going && !instant) sound.count();
  if (!going || tt > COUNT_TIME) resultAnim = null;
  return going;
}
function finishCount() {
  if (!resultAnim) return;
  for (const [dd, v, k] of resultAnim.cells) dd.textContent = figText(k, v);
  resultAnim = null;
}

function goNextSector() {
  const s = session;
  closeDialog($("dlg-result"));
  if (!s) return;
  if (nav.parked) nav.resume();
  nextSector(s.sim);
  s.resultShown = false;
  s.endAt = 0;
  const events = drainEvents(s.sim);
  renderer.onEvents(events, s.sim);
  handleEvents(events);
  saveSession(true);
  wake();
}

function leaveRun(save, to) {
  closeDialog($("dlg-result"));
  if (session) {
    if (save) saveSession(true);
    session.over = true;
  }
  nav.leave(to);
}

function playAgain() {
  const s = session;
  closeDialog($("dlg-result"));
  if (!s) return;
  if (nav.parked) nav.resume();
  const sim = createRun({
    mode: s.mode,
    diff: s.mode === "daily" ? "normal" : settings.diff,
    seed: (Date.now() ^ 0x2f6b) >>> 0,
    sector: s.mode === "campaign" ? s.sim.startSector : 0,
    day: today(),
    upgrades: progress.levels,
  });
  startSession(s.mode, sim, false);
}

// ---- statistics

function flushStats() {
  if (!statsDirty) return;
  statsDirty = false;
  store.set("stats", stats);
  store.set("progress", progress);
}

$("btn-stats").addEventListener("click", () => {
  const dl = $("stats-list");
  dl.textContent = "";
  const rows = [
    ["stRuns", num(stats.runs)],
    ["stTime", t("hoursMinutes", { h: Math.floor(stats.seconds / 3600), m: Math.floor((stats.seconds % 3600) / 60) })],
    ["stKills", num(stats.kills)],
    ["stBosses", num(stats.bosses)],
    ["stSectors", num(stats.sectors)],
    ["stCampaigns", num(progress.campaigns)],
    ["stShards", num(stats.shards)],
    ["stTides", num(stats.tides)],
    ["stCancels", num(stats.cancels)],
    ["stHits", num(stats.hits)],
    ["stChain", num(stats.bestChain)],
    ["stMet", t("almanacSub", { n: P.countMet(progress), total: P.ALMANAC.length })],
  ];
  for (const [k, v] of rows) addFig(dl, t(k), v);
  const bl = $("best-list");
  bl.textContent = "";
  for (const d of DIFF_KEYS)
    addFig(
      bl,
      t("bestCampaign", { diff: t(`diff_${d}`) }),
      progress.best.campaign[d] ? num(progress.best.campaign[d]) : "—",
    );
  for (const d of DIFF_KEYS)
    addFig(
      bl,
      t("bestEndless", { diff: t(`diff_${d}`) }),
      progress.best.endless[d] ? `${num(progress.best.endless[d])} · ${clock(progress.best.endlessTime[d])}` : "—",
    );
  const dd = progress.days[today()];
  addFig(bl, t("bestToday"), dd ? num(dd.best) : "—");
  addFig(bl, t("bestDaily"), progress.best.daily ? num(progress.best.daily) : "—");
  addFig(bl, t("dailyDays"), num(Object.keys(progress.days).length));
  openDialog($("dlg-stats"));
});
$("stats-done").addEventListener("click", () => closeDialog($("dlg-stats")));

// ---- settings

function saveSettings() {
  store.set("settings", settings);
}

function openSettings() {
  $("opt-sound").checked = settings.sound;
  $("opt-vibration").checked = settings.vibration;
  $("opt-vibration-row").hidden = !canBuzz;
  $("opt-left").checked = settings.left;
  $("opt-marker").checked = settings.marker;
  $("opt-open").checked = settings.openAll;
  for (const [name, value] of [
    ["effects", settings.effects],
    ["theme", settings.theme],
    ["ui", settings.ui],
    ["sens", String(settings.sens)],
  ]) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((el) => {
      el.checked = el.value === value;
    });
  }
  openDialog($("dlg-settings"));
}
$("btn-settings").addEventListener("click", openSettings);
$("settings-done").addEventListener("click", () => closeDialog($("dlg-settings")));

function bindSwitch(id, key, after) {
  $(id).addEventListener("change", () => {
    settings[key] = $(id).checked;
    saveSettings();
    if (after) after();
  });
}
bindSwitch("opt-sound", "sound", () => sound.setEnabled(settings.sound));
bindSwitch("opt-vibration", "vibration", () => buzz("light", true));
bindSwitch("opt-left", "left", () => applyLook());
bindSwitch("opt-marker", "marker", () => applyLook());
bindSwitch("opt-open", "openAll", () => rerender());
for (const name of ["effects", "theme", "ui", "sens"]) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((el) =>
    el.addEventListener("change", () => {
      if (!el.checked) return;
      settings[name] = name === "sens" ? Number(el.value) : el.value;
      saveSettings();
      if (name === "ui") {
        i18n.setLang(uiLang());
        translatePage();
      }
      applyLook();
      rerender();
    }),
  );
}

function rerender() {
  if (route.name === "home") renderHome();
  else if (route.name === "sectors") renderSectors();
  else if (route.name === "hangar") renderHangar();
  else if (route.name === "almanac") renderAlmanac();
}

$("btn-reset").addEventListener("click", async () => {
  const ok = await confirmBox(t("resetTitle"), t("resetBody"), t("resetYes"));
  if (!ok) return;
  progress = P.normProgress(null);
  stats = P.normStats(null);
  saved = {};
  saveAll();
  saveSaved(true);
  closeDialog($("dlg-settings"));
  rerender();
});

$("btn-help").addEventListener("click", () => openDialog($("dlg-help")));
$("help-done").addEventListener("click", () => closeDialog($("dlg-help")));

// ---- the app's life

function onBackground() {
  if (session && !session.over && !session.paused) pauseGame(true);
  else saveSession(true);
  flushStats();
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
  saveSession(true);
  flushStats();
  store.flush();
});

function onResize() {
  measureTextScale();
  if (route.name === "play") fitArena();
  if (route.name === "home") {
    hero.layout();
    hero.draw(ambientT);
  }
  redraw();
}
window.addEventListener("resize", onResize);
if (typeof ResizeObserver === "function") {
  new ResizeObserver(() => route.name === "play" && fitArena()).observe(stage);
  new ResizeObserver(() => {
    if (route.name === "home") {
      hero.layout();
      hero.draw(ambientT);
    }
  }).observe($("hero"));
}
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", () => applyLook());
if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener("change", () => applyLook());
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
  stats = P.normStats(store.get("stats"));
  const s = store.get("saved");
  saved = {};
  if (s && typeof s === "object")
    for (const m of ["campaign", "endless", "daily"]) if (s[m] && s[m].snap) saved[m] = s[m];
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
      const l = host.app && typeof host.app.locale === "function" ? await host.app.locale() : null;
      const tag = l && (l.language || l.tag || l);
      phoneLocale = typeof tag === "string" ? tag : null;
    } catch (e) {
      phoneLocale = null;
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
  } else canBuzz = !host && typeof navigator.vibrate === "function";
  measureTextScale();
  i18n.setLang(uiLang());
  translatePage();
  applyLook();
  nav.start();
  wake();
}

start();
