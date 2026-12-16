// Start-up, the language, the number style and the screens with their routes. Each screen is a hash route
// (#/history, #/bill/<id>) so the phone's Back and a reload after rotation land where they should.

import { fitAmounts } from "./fit.mjs";
import { NUMBER_STYLES } from "./format.mjs";
import { detectVibration, setVibration } from "./haptics.mjs";
import { pickLanguage, translator } from "./i18n.mjs";
import { nudge, skipAll } from "./motion.mjs";
import { play, setSound, wake } from "./sound.mjs";
import { store } from "./store.mjs";
import { ctx, exitButton, h, hideSnack, t } from "./ui.mjs";
import * as calc from "./screens/calc.mjs";
import * as table from "./screens/table.mjs";
import * as saved from "./screens/history.mjs";
import * as settings from "./screens/settings.mjs";

const ROUTES = [
  [/^$/, calc],
  [/^table$/, table],
  [/^history$/, saved],
  [/^bill\/(.+)$/, saved],
  [/^settings$/, settings],
];

const main = document.getElementById("main");
let current = null;
const scrolls = new Map();

/** The route of a hash: {path, id, name, screen}. */
export function parseRoute(hash) {
  const raw = (hash || "").replace(/^#\/?/, "");
  const clean = decodeURIComponent(raw.split("?")[0].replace(/\/+$/, ""));
  for (const [pattern, screen] of ROUTES) {
    const match = pattern.exec(clean);
    if (match) return { path: clean, id: match[1] || null, name: clean.split("/")[0], screen };
  }
  return { path: "", id: null, name: "", screen: calc };
}

// ---------------------------------------------------------------- Back
//
// Each screen opened by a tap gets a history entry of its own, holding the path to it (`stack`) and how many
// entries lie above the bill (`depth`), so the phone's Back goes one screen back and leaves the app from the bill.
// The number pad opened by a tap has an entry too, so Back closes it first. After a rotation or a dark-mode switch
// the page loads again at its address with nothing behind it: the way there is laid down again at start.

function chainFor(hash) {
  const route = parseRoute(hash);
  if (route.path === "") return ["#/"];
  if (route.name === "bill") return ["#/", "#/history", hash];
  return ["#/", hash];
}

function currentStack() {
  return (history.state && history.state.stack) || chainFor(location.hash || "#/");
}

function depth() {
  return (history.state && history.state.depth) || 0;
}

function layDownPath() {
  const chain = chainFor(location.hash || "#/");
  history.replaceState({ stack: chain.slice(0, 1), depth: 0 }, "", chain[0]);
  for (let i = 1; i < chain.length; i++) history.pushState({ stack: chain.slice(0, i + 1), depth: i }, "", chain[i]);
}

let ownStep = false;

/** Opens a screen on top of this one (from a tap). */
function go(hash) {
  hideSnack();
  if (current) scrolls.set(current.path, window.scrollY);
  const target = parseRoute(hash);
  if (target.path === "") {
    home();
    return;
  }
  leaveCurrent(target);
  history.pushState({ stack: [...currentStack(), hash], depth: depth() + 1 }, "", hash);
  render();
}

/** Back to the bill, however deep: one jump through the history. */
function home() {
  if (depth() > 0) {
    ownStep = true;
    history.go(-depth());
    return;
  }
  history.replaceState({ stack: ["#/"], depth: 0 }, "", "#/");
  render();
}

/** The back arrow: the same step as the phone's Back. */
function back() {
  hideSnack();
  if (depth() > 0) {
    ownStep = true;
    history.back();
    return;
  }
  const stack = currentStack();
  const next = stack.length > 1 ? stack.slice(0, -1) : ["#/"];
  leaveCurrent(parseRoute(next[next.length - 1]));
  history.replaceState({ stack: next, depth: 0 }, "", next[next.length - 1]);
  render();
}

function leaveCurrent(target) {
  if (current && current.screen.leave && current.screen !== target.screen) current.screen.leave();
}

function onPopState() {
  if (ownStep) ownStep = false;
  else hideSnack();
  const target = parseRoute(location.hash);
  if (current && current.path === target.path && target.screen.popped) {
    target.screen.popped();
    return;
  }
  leaveCurrent(target);
  render();
}

// ---------------------------------------------------------------- drawing

function render(again = false) {
  const route = parseRoute(location.hash);
  const same = Boolean(current && current.path === route.path);
  if (again && same && route.screen.refresh) {
    route.screen.refresh(route);
    return;
  }
  if (again && same && document.activeElement && document.activeElement.tagName === "INPUT") return;
  const y = same ? window.scrollY : scrolls.get(route.path) || 0;
  // The same screen drawn again (a setting changed) keeps the focus on the control that has an id.
  const focusId = same && document.activeElement ? document.activeElement.id : "";
  current = route;
  let node;
  try {
    node = route.screen.render(route);
  } catch (error) {
    console.error(error);
    node = h(
      "div",
      { class: "empty" },
      h("h2", { text: t("somethingWrong") }),
      h("p", { text: String(error && error.message) }),
    );
  }
  main.textContent = "";
  main.appendChild(node);
  // Big amounts can be fitted to their line only once the screen is laid out.
  fitAmounts(main);
  document.title = t("appName");
  window.scrollTo(0, y);
  if (!same) main.focus({ preventScroll: true });
  else if (focusId) {
    const again = document.getElementById(focusId);
    if (again) again.focus({ preventScroll: true });
  }
}

/** How much larger than normal the phone draws text, so rows and the pad make room at large text sizes. */
function measureTextScale() {
  const probe = h("span", { class: "probe", text: "M" });
  document.body.appendChild(probe);
  const scale = probe.getBoundingClientRect().height / 16 || 1;
  probe.remove();
  document.documentElement.classList.toggle("big-text", scale >= 1.45);
  document.documentElement.classList.toggle("huge-text", scale >= 1.8);
}

function phoneTag() {
  let phone = (typeof navigator !== "undefined" && navigator.language) || "en";
  try {
    if (ctx.zapli && ctx.zapli.app && ctx.zapli.app.locale) phone = ctx.zapli.app.locale() || phone;
  } catch {
    // The browser's language is good enough.
  }
  return String(phone).replace(/_/g, "-");
}

function applyLanguage() {
  const phone = phoneTag();
  ctx.phone = phone;
  ctx.lang = pickLanguage(store.settings.lang, phone);
  const defaultLocale = { sk: "sk-SK", cs: "cs-CZ", en: "en-GB" };
  ctx.locale = phone.toLowerCase().split("-")[0] === ctx.lang ? phone : defaultLocale[ctx.lang];
  const style = NUMBER_STYLES[store.settings.numberStyle] || null;
  ctx.numberLocale = style || phone;
  ctx.t = translator(ctx.lang);
  document.documentElement.lang = ctx.lang;
}

// ---------------------------------------------------------------- touch: skipping, sound, the tokens

/** A token squashed by a finger: it squeezes, jumps a little and says its own note (by its colour). */
function boop(tokenEl) {
  nudge(
    tokenEl,
    [
      { transform: "scale(1)" },
      { transform: "translateY(8%) scale(1.22, .8)", offset: 0.22 },
      { transform: "translateY(-22%) scale(.9, 1.14)", offset: 0.52 },
      { transform: "translateY(0) scale(1.05, .96)", offset: 0.8 },
      { transform: "scale(1)" },
    ],
    { duration: 520, easing: "ease-out" },
  );
  const hue = Number(tokenEl.style.getPropertyValue("--hue")) || 0;
  play("pop", { pitch: 0.75 + (hue / 360) * 0.7 });
}

/** A finger down anywhere ends the animations running (the outcome shows at once); on a token, the token answers. */
function onPointerDown(e) {
  skipAll();
  const target = e.target;
  const tokenEl = target && target.closest ? target.closest(".token") : null;
  if (tokenEl) boop(tokenEl);
}

function listenToTouch() {
  document.addEventListener("pointerdown", onPointerDown, true);
  // Sound may start only from a tap or a key: each one wakes it (the first may be silent).
  for (const type of ["pointerup", "keydown"]) document.addEventListener(type, wake, true);
}

/** A point in the start-up the page's own timeline keeps (read with performance.getEntriesByType("mark")). */
function mark(name) {
  try {
    if (typeof performance !== "undefined" && performance.mark) performance.mark(name);
  } catch {
    // Timing is only ever read by hand.
  }
}

function readVersion() {
  try {
    const el = document.getElementById("zapli-manifest");
    return JSON.parse(el.textContent).app.version;
  } catch {
    return "";
  }
}

function browserStorage() {
  try {
    const s = window.localStorage;
    s.setItem("split-the-bill-probe", "1");
    s.removeItem("split-the-bill-probe");
    return s;
  } catch {
    return null;
  }
}

// The page shows its first screen before this runs (the app's name over an empty receipt, in index.html), so it is
// never blank. Start-up then reads only the bill on the screen and the settings, draws the bill at once without its
// entrances, and lets the saved bills and names come in after.
async function start() {
  mark("stb:start");
  ctx.store = store;
  ctx.go = go;
  ctx.back = back;
  ctx.home = home;
  ctx.refresh = () => render(true);
  ctx.zapli = window.zapli || null;
  ctx.version = readVersion();
  applyLanguage();
  const status = document.getElementById("shell-status");
  if (status) status.textContent = t("loading");
  try {
    await store.open({ zapli: ctx.zapli, storage: browserStorage(), phone: phoneTag() });
  } catch (error) {
    console.error(error);
    main.textContent = "";
    main.appendChild(
      h(
        "div",
        { class: "empty" },
        exitButton(),
        h("h2", { text: t("couldNotLoad") }),
        h("p", { text: t("couldNotLoadHelp") }),
        h("button", { class: "btn filled", type: "button", text: t("tryAgain"), onClick: () => location.reload() }),
      ),
    );
    return;
  }
  mark("stb:store");
  applyLanguage();
  measureTextScale();
  setSound(store.settings.sound !== false);
  detectVibration(ctx.zapli);
  setVibration(store.settings.vibration !== false);
  listenToTouch();
  if (!history.state || !history.state.stack) layDownPath();
  store.on((what) => {
    applyLanguage();
    setSound(store.settings.sound !== false);
    setVibration(store.settings.vibration !== false);
    // Saved bills and names coming in change nothing on the bill screen: it is not drawn again for them.
    if (what && what.size === 1 && what.has("records") && current && current.screen === calc) return;
    render(true);
  });
  window.addEventListener("popstate", onPopState);
  window.addEventListener("resize", () => {
    measureTextScale();
    if (current && current.screen.resized) current.screen.resized();
    fitAmounts(main);
  });
  // An address typed into a browser shows that screen in place of this one.
  window.addEventListener("hashchange", () => {
    const stack = currentStack();
    if (location.hash !== stack[stack.length - 1]) {
      history.replaceState(
        { stack: [...stack.slice(0, -1), location.hash || "#/"], depth: depth() },
        "",
        location.hash || "#/",
      );
      render();
    }
  });
  const pause = () => current && current.screen.paused && current.screen.paused();
  if (ctx.zapli && ctx.zapli.app && ctx.zapli.app.on) ctx.zapli.app.on("pause", pause);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") pause();
  });
  ctx.opening = true;
  render();
  ctx.opening = false;
  mark("stb:bill");
  if (!store.live) document.body.classList.add("preview");
  // The bill on the screen, then the first moment the page is free for a key press.
  if (typeof requestAnimationFrame === "function")
    requestAnimationFrame(() => {
      mark("stb:painted");
      setTimeout(() => mark("stb:ready"), 0);
    });
}

start();
