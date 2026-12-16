// Decide: the page. It holds the tools (wheel, dice, coin, number, names), the history, settings and the app's life
// cycle; each tool's screen is a module of js/screens/ that gets the shared helpers below as `app`.
//
// Screens are hash routes, so Back works as people expect:
//   #/  (or #/wheel)   the wheel        #/dice     dice        #/coin   the coin
//   #/number           a number         #/names    names       #/history  the history
// Going from the wheel to another tool adds one step, so Back returns to the wheel and then leaves; sheets and
// dialogs open over a screen, and Back closes them first.
//
// Saved values (Zapli's own store, with a copy in localStorage; js/core/store.mjs and js/tools/saved.mjs): settings,
// wheels, names, tools and history.

import { createStore } from "./core/store.mjs";
import { createI18n, pickLang } from "./core/i18n.mjs";
import { isoDay, daysBetween } from "./core/dates.mjs";
import { fair } from "./core/fair.mjs";
import { STRINGS } from "./ui/strings.mjs";
import { createSound } from "./ui/sound.mjs";
import { MAX_HISTORY, normHistory, normSettings, normTools } from "./tools/saved.mjs";
import { followEntry } from "./tools/starters.mjs";
import { createWheelScreen } from "./screens/wheel.mjs";
import { createDiceScreen, createCoinScreen, createNumberScreen } from "./screens/tools.mjs";
import { createNamesScreen } from "./screens/names.mjs";

const VERSION = "1.1.0";
const host = window.zapli;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const store = createStore("decide", ["settings", "wheels", "names", "tools", "history"]);
const i18n = createI18n(STRINGS);
const t = (key, args) => i18n.t(key, args);
const tn = (key, n, args) => i18n.tn(key, n, args);
const sound = createSound();
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
const TABS = ["wheel", "dice", "coin", "number", "names"];
const TOOL_ICON = {
  wheel: "i-wheel",
  dice: "i-dice",
  coin: "i-coin",
  number: "i-number",
  pick: "i-names",
  order: "i-names",
  teams: "i-names",
};
const FILTERS = {
  all: null,
  wheel: ["wheel"],
  dice: ["dice"],
  coin: ["coin"],
  number: ["number"],
  names: ["pick", "order", "teams"],
};

let settings = normSettings(null);
let tools = normTools(null);
let results = [];
let route = { name: "wheel" };
let shownHash = null;
let canBuzz = false;
let canShare = false;
let motionSeen = false;
let filter = "all";

// ---- helpers the screens share

let lastBuzz = 0;
function buzz(kind, gap = 60) {
  if (!canBuzz || !settings.vibration) return;
  const now = performance.now();
  if (now - lastBuzz < gap) return;
  lastBuzz = now;
  try {
    if (host && host.haptics) host.haptics.impact(kind).catch(() => {});
    else if (navigator.vibrate) navigator.vibrate(kind === "success" ? 30 : kind === "medium" ? 18 : 8);
  } catch (e) {
    // no vibration after all
  }
}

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

document.querySelectorAll("dialog").forEach((dlg) => {
  dlg.addEventListener("close", () => {
    const el = returnFocus.get(dlg);
    returnFocus.delete(dlg);
    if (el && el.isConnected && typeof el.focus === "function" && !document.querySelector("dialog[open]")) {
      el.focus({ preventScroll: true });
    }
  });
  // A tap on the dimmed backdrop closes a sheet.
  if (dlg.classList.contains("sheet") || dlg.classList.contains("big")) {
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) closeDialog(dlg);
    });
  }
});

// A message at the bottom, with Undo when something was removed. It stays until the next tap somewhere else.
let snackUndo = null;
function snack(text, undo) {
  $("snack-text").textContent = text;
  snackUndo = typeof undo === "function" ? undo : null;
  $("snack-undo").hidden = !snackUndo;
  $("snack").hidden = false;
}
function hideSnack() {
  $("snack").hidden = true;
  snackUndo = null;
}
$("snack-undo").addEventListener("click", () => {
  const fn = snackUndo;
  hideSnack();
  if (fn) fn();
});
window.addEventListener(
  "pointerdown",
  (e) => {
    if ($("snack").hidden) return;
    const inSnack = e.target && typeof e.target.closest === "function" && e.target.closest("#snack");
    if (!inSnack) hideSnack();
  },
  true,
);

/** Shares a text through the phone's share sheet; without one, shows it to copy. Call it right from a tap. */
async function share(title, text) {
  if (host && canShare) {
    try {
      await host.share({ title, text });
    } catch (e) {
      const code = e && e.code;
      if (code === "CANCELLED") return;
      snack(code === "PERMISSION_DENIED" || code === "NOT_DECLARED" ? t("shareDenied") : t("shareFailed"));
    }
    return;
  }
  if (!host && navigator.share) {
    try {
      await navigator.share({ title, text });
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
  }
  $("share-text").value = text;
  openDialog($("dlg-share"));
}
$("btn-share-close").addEventListener("click", () => closeDialog($("dlg-share")));

/** A result in letters as big as the screen allows, to show across a table. */
function showBig(title, text) {
  $("big-title").textContent = title || "";
  const el = $("big-text");
  el.textContent = text;
  const len = Array.from(text).length;
  el.className = `big-text ${len <= 4 ? "xl" : len <= 12 ? "l" : len <= 40 ? "m" : "s"}`;
  openDialog($("dlg-big"));
}
$("btn-big-close").addEventListener("click", () => closeDialog($("dlg-big")));

/** A short jolt of `node`, for a result arriving with weight (none when less motion is asked for). */
/** The phone asks for less motion. */
function phoneCalm() {
  return Boolean(motionQuery && motionQuery.matches);
}

/** The short, calm animations: the phone asks for less motion and the Motion setting follows the phone. */
function calmNow() {
  return settings.motion !== "full" && phoneCalm();
}

/** The page's styles follow the motion chosen; Settings says why the animations are short. */
function applyMotion() {
  root.dataset.motion = calmNow() ? "calm" : "full";
  $("motion-note").hidden = !(phoneCalm() && settings.motion === "device");
}

function thud(node) {
  if (calmNow()) return;
  node.classList.remove("thud");
  void node.offsetWidth;
  node.classList.add("thud");
  window.setTimeout(() => node.classList.remove("thud"), 500);
}

function record(entry) {
  results.unshift(Object.assign({ at: Date.now(), detail: "" }, entry));
  if (results.length > MAX_HISTORY) results.length = MAX_HISTORY;
  store.set("history", { list: results });
}

/** Entries of starter wheels nobody changed speak the language shown, as those wheels do. */
function followHistory() {
  const wheels = screens.wheel.list();
  let changed = false;
  for (const e of results) if (followEntry(e, i18n.lang, wheels)) changed = true;
  if (changed) store.set("history", { list: results }, true);
  return changed;
}

function isDark() {
  return settings.theme === "dark" || (settings.theme === "device" && Boolean(darkQuery && darkQuery.matches));
}

function formatNumber(n, opts) {
  try {
    return new Intl.NumberFormat(i18n.lang === "en" ? "en-GB" : i18n.lang, opts).format(n);
  } catch (e) {
    return String(n);
  }
}

const app = {
  $,
  t,
  tn,
  fair,
  sound,
  store,
  buzz,
  share,
  snack,
  showBig,
  thud,
  record,
  openDialog,
  closeDialog,
  formatNumber,
  isDark,
  get lang() {
    return i18n.lang;
  },
  get settings() {
    return settings;
  },
  saveSettings: () => store.set("settings", settings),
  get tools() {
    return tools;
  },
  saveTools: () => store.set("tools", tools),
  currentWheel: () => screens.wheel.current(),
  get calm() {
    return calmNow();
  },
  get motion() {
    return motionSeen && settings.shake;
  },
  accent: () => (isDark() ? "#ff86b0" : "#c8306a"),
  navigate: (hash, replace) => navigate(hash, replace),
};

const screens = {
  wheel: createWheelScreen(app),
  dice: createDiceScreen(app),
  coin: createCoinScreen(app),
  number: createNumberScreen(app),
  names: createNamesScreen(app),
};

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

function translatePage() {
  root.lang = i18n.lang;
  document.title = t("appName");
  document.querySelectorAll("[data-t]").forEach((el) => {
    el.textContent = t(el.dataset.t);
  });
  document.querySelectorAll("[data-t-label]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.tLabel));
    // A tooltip for icon buttons; a radio's name is already the text beside it.
    if (el.tagName !== "INPUT") el.title = t(el.dataset.tLabel);
  });
}

function measureTextScale() {
  const probe = $("tz-probe");
  const h = probe ? probe.getBoundingClientRect().height : 0;
  const scale = h > 0 ? Math.min(3, Math.max(1, h / 100)) : 1;
  root.style.setProperty("--tz", scale.toFixed(3));
  root.classList.toggle("tz-big", scale >= 1.3);
  root.classList.toggle("tz-huge", scale >= 1.8);
}

function applyLook() {
  if (settings.theme === "device") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  sound.setEnabled(settings.sound);
  applyMotion();
  screens.wheel.onLook();
  screens.dice.onLook();
  screens.coin.onLook();
}

// ---- navigation

function parseRoute(hash) {
  const name = String(hash || "")
    .replace(/^#\/?/, "")
    .split("/")[0];
  if (name === "history") return { name: "history" };
  if (TABS.includes(name)) return { name };
  return { name: "wheel" };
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

function openTab(name) {
  if (name === route.name) return;
  if (name === "wheel") {
    if (depth() > 0) history.back();
    else navigate("#/", true);
  } else if (route.name === "wheel") navigate(`#/${name}`);
  else navigate(`#/${name}`, true);
}

function onRoute() {
  if (location.hash === shownHash) return;
  shownHash = location.hash;
  for (const dlg of document.querySelectorAll("dialog[open]")) closeDialog(dlg);
  hideSnack();
  const before = route.name;
  route = parseRoute(location.hash);
  for (const name of [...TABS, "history"]) $(`screen-${name}`).hidden = name !== route.name;
  // The new screen slides in from the side of its tab, or rises for the history.
  const screen = $(`screen-${route.name}`);
  screen.classList.remove("enter-left", "enter-right", "enter-up");
  if (before !== route.name) {
    void screen.offsetWidth;
    const from = TABS.indexOf(before);
    const to = TABS.indexOf(route.name);
    screen.classList.add(to < 0 ? "enter-up" : from >= 0 && to < from ? "enter-left" : "enter-right");
  }
  $("tabs").hidden = route.name === "history";
  for (const name of TABS) {
    const tab = $(`tab-${name}`);
    if (name === route.name) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (route.name === "history") renderHistory();
  else {
    if (settings.tab !== route.name) {
      settings.tab = route.name;
      app.saveSettings();
    }
    screens[route.name].show();
  }
}

for (const name of TABS) $(`tab-${name}`).addEventListener("click", () => openTab(name));
document.querySelectorAll(".js-history").forEach((b) => b.addEventListener("click", () => navigate("#/history")));
document.querySelectorAll(".js-settings").forEach((b) => b.addEventListener("click", openSettings));
$("btn-history-back").addEventListener("click", () => goBack(`#/${settings.tab === "wheel" ? "" : settings.tab}`));

// ---- history

function dayName(at) {
  const day = isoDay(new Date(at));
  const diff = daysBetween(day, isoDay(new Date()));
  if (diff === 0) return t("today");
  if (diff === 1) return t("yesterday");
  try {
    return new Intl.DateTimeFormat(i18n.lang === "en" ? "en-GB" : i18n.lang, {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(at));
  } catch (e) {
    return day;
  }
}

function timeOf(at) {
  try {
    return new Intl.DateTimeFormat(i18n.lang === "en" ? "en-GB" : i18n.lang, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(at));
  } catch (e) {
    return "";
  }
}

function svgIcon(id, cls = "ico") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `#${id}`);
  svg.appendChild(use);
  return svg;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function entryShareText(e) {
  return [e.title ? `${e.title}: ${e.text}` : e.text, e.detail].filter(Boolean).join("\n");
}

function renderFilters() {
  const box = $("history-filters");
  box.textContent = "";
  const names = {
    all: "filterAll",
    wheel: "tabWheel",
    dice: "tabDice",
    coin: "tabCoin",
    number: "tabNumber",
    names: "tabNames",
  };
  for (const [key, label] of Object.entries(names)) {
    const b = el("button", "chip", t(label));
    b.type = "button";
    b.setAttribute("aria-pressed", String(filter === key));
    b.addEventListener("click", () => {
      filter = key;
      renderHistory();
    });
    box.appendChild(b);
  }
}

function renderSummary(list) {
  const box = $("history-summary");
  box.textContent = "";
  const wheels = new Map();
  for (const e of list) {
    if (e.tool !== "wheel") continue;
    if (!wheels.has(e.title)) wheels.set(e.title, new Map());
    const m = wheels.get(e.title);
    m.set(e.text, (m.get(e.text) || 0) + 1);
  }
  const lines = [];
  for (const [title, m] of wheels) {
    const top = Array.from(m.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    if (top.length && top[0][1] > 1)
      lines.push(t("summaryLine", { title, list: top.map(([k, n]) => `${k} ${n}×`).join(" · ") }));
    if (lines.length >= 4) break;
  }
  box.hidden = !lines.length;
  if (!lines.length) return;
  box.appendChild(el("h2", "summary-title", t("summaryTitle")));
  for (const line of lines) box.appendChild(el("p", "summary-line", line));
}

function renderHistory() {
  renderFilters();
  const kinds = FILTERS[filter];
  const list = kinds ? results.filter((e) => kinds.includes(e.tool)) : results;
  $("history-empty").hidden = list.length > 0;
  $("btn-history-clear").disabled = results.length === 0;
  renderSummary(list);
  const box = $("history-list");
  box.textContent = "";
  let day = null;
  let ul = null;
  for (const e of list.slice(0, MAX_HISTORY)) {
    const d = dayName(e.at);
    if (d !== day) {
      day = d;
      box.appendChild(el("h2", "day-head", d));
      ul = el("ul", "entries");
      box.appendChild(ul);
    }
    const li = el("li", "entry");
    const ico = el("span", "entry-ico");
    ico.appendChild(svgIcon(TOOL_ICON[e.tool] || "i-wheel"));
    li.appendChild(ico);
    const body = el("div", "entry-body");
    if (e.title) body.appendChild(el("span", "entry-title", e.title));
    body.appendChild(el("span", "entry-text", e.text));
    if (e.detail) body.appendChild(el("span", "entry-detail", e.detail));
    body.appendChild(el("span", "entry-time", timeOf(e.at)));
    li.appendChild(body);
    const b = el("button", "icon-btn");
    b.type = "button";
    b.setAttribute("aria-label", t("shareEntry"));
    b.title = t("shareEntry");
    b.appendChild(svgIcon("i-share"));
    b.addEventListener("click", () => share(e.title || t("appName"), entryShareText(e)));
    li.appendChild(b);
    ul.appendChild(li);
  }
}

$("btn-history-clear").addEventListener("click", () => {
  if (!results.length) return;
  const kept = results.slice();
  results = [];
  store.set("history", { list: results }, true);
  renderHistory();
  snack(t("historyCleared"), () => {
    results = kept.concat(results).slice(0, MAX_HISTORY);
    store.set("history", { list: results }, true);
    if (route.name === "history") renderHistory();
  });
});

// ---- settings

const SWITCHES = { "set-sound": "sound", "set-vibration": "vibration", "set-shake": "shake" };

function openSettings() {
  for (const name of ["spin", "motion", "theme", "ui"]) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
      r.checked = r.value === settings[name];
    });
  }
  for (const [id, key] of Object.entries(SWITCHES)) $(id).checked = settings[key];
  $("opt-shake").hidden = !motionSeen;
  applyMotion();
  $("version").textContent = t("version", { version: VERSION });
  openDialog($("dlg-settings"));
}

for (const name of ["spin", "motion", "theme", "ui"]) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      settings[name] = r.value;
      app.saveSettings();
      if (name === "ui") {
        i18n.setLang(uiLang());
        translatePage();
        $("version").textContent = t("version", { version: VERSION });
        for (const s of Object.values(screens)) s.onLang();
        if (followHistory() && route.name === "history") renderHistory();
      }
      if (name === "theme") applyLook();
      if (name === "motion") applyMotion();
    });
  });
}

// The phone's own choice can change while the app is open.
if (motionQuery && typeof motionQuery.addEventListener === "function")
  motionQuery.addEventListener("change", applyMotion);

for (const [id, key] of Object.entries(SWITCHES)) {
  $(id).addEventListener("change", () => {
    settings[key] = Boolean($(id).checked);
    app.saveSettings();
    applyLook();
    screens.dice.onLang();
  });
}

$("btn-settings-close").addEventListener("click", () => closeDialog($("dlg-settings")));
$("btn-settings-help").addEventListener("click", () => {
  closeDialog($("dlg-settings"));
  openDialog($("dlg-help"));
});
$("btn-help-close").addEventListener("click", () => closeDialog($("dlg-help")));
$("btn-first-help").addEventListener("click", () => openDialog($("dlg-help")));

// ---- shaking the phone, where the page is told about motion

let shakeHits = [];
let lastAcc = null;
window.addEventListener("devicemotion", (e) => {
  const a = e && e.accelerationIncludingGravity;
  if (!a || typeof a.x !== "number") return;
  if (!motionSeen) {
    motionSeen = true;
    screens.dice.onLang();
  }
  if (lastAcc) {
    const jolt = Math.abs(a.x - lastAcc.x) + Math.abs(a.y - lastAcc.y) + Math.abs(a.z - lastAcc.z);
    const now = performance.now();
    if (jolt > 26) {
      shakeHits = shakeHits.filter((h) => now - h < 700);
      shakeHits.push(now);
      if (shakeHits.length >= 3 && route.name === "dice" && settings.shake && !document.querySelector("dialog[open]")) {
        shakeHits = [];
        screens.dice.roll();
      }
    }
  }
  lastAcc = { x: a.x, y: a.y, z: a.z || 0 };
});

// ---- the phone's pause, turning and the look

function onBackground() {
  for (const s of Object.values(screens)) if (s.onPause) s.onPause();
  store.flush();
  sound.suspend();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) onBackground();
});
window.addEventListener("pagehide", onBackground);
// Going back fires both popstate and hashchange; the screen changes once.
window.addEventListener("popstate", () => {
  if (location.hash !== shownHash) onRoute();
});
window.addEventListener("hashchange", () => {
  if (location.hash !== shownHash) onRoute();
});
window.addEventListener("resize", () => {
  measureTextScale();
  screens.wheel.layout();
});
if (typeof ResizeObserver === "function") new ResizeObserver(() => screens.wheel.layout()).observe($("wheel-stage"));
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", applyLook);

// Keep the tool available if the host is busy or the tap no longer belongs to this page.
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
  settings = normSettings(store.get("settings"));
  tools = normTools(store.get("tools"));
  results = normHistory(store.get("history")).list;
  for (const s of Object.values(screens)) s.load();
}

async function start() {
  store.loadLocal();
  loadValues();
  if (host && (await store.loadKv(host))) loadValues();
  if (await hostReady()) {
    offerExit();
    try {
      const sup = (m) => typeof host.supports === "function" && host.supports(m);
      canBuzz = Boolean(host.haptics && sup("haptics.impact"));
      canShare = Boolean(typeof host.share === "function" && sup("share"));
    } catch (e) {
      canBuzz = false;
      canShare = false;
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
  if (!settings.starters) {
    screens.wheel.addStarters();
    screens.names.addFirstList();
    settings.starters = true;
    app.saveSettings();
  }
  // Starter wheels and the first list nobody changed speak the language shown, also after the phone's changed.
  screens.wheel.followLang();
  screens.names.followLang();
  followHistory();
  applyLook();
  if (!history.state) {
    const hash =
      location.hash && location.hash !== "#" ? location.hash : settings.tab === "wheel" ? "#/" : `#/${settings.tab}`;
    if (hash !== "#/" && parseRoute(hash).name !== "wheel") {
      history.replaceState({ d: 0 }, "", "#/");
      history.pushState({ d: 1 }, "", hash);
    } else history.replaceState({ d: 0 }, "", hash);
  }
  onRoute();
}

start();
