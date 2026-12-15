// Start-up, the language, the number style and the screens with their routes. Each screen is a hash route
// (#/c/length, #/settings) so the phone's Back and a reload after rotation land where they should. Screens move into
// each other: forward slides the new one in from the side, Back the other way, and a kind's tile grows into its
// card (a view transition where the browser has them and motion is not reduced; otherwise the screen just changes).

import { NUMBER_STYLES } from "./format.mjs";
import { reducedMotion } from "./motion.mjs";
import { pickLanguage, translator } from "./i18n.mjs";
import { store } from "./store.mjs";
import { detect } from "./feedback.mjs";
import { ctx, exitButton, h, hideSnack, t } from "./ui.mjs";
import * as home from "./screens/home.mjs";
import * as convert from "./screens/convert.mjs";
import * as settings from "./screens/settings.mjs";

const ROUTES = [
  [/^$/, home],
  [/^c\/([a-z]+)$/, convert],
  [/^settings$/, settings],
];

const main = document.getElementById("main");
let current = null;
let navDir = "fwd";
const scrolls = new Map();

/** The route of a hash: {path, id, screen}. */
export function parseRoute(hash) {
  const raw = (hash || "").replace(/^#\/?/, "");
  const clean = decodeURIComponent(raw.split("?")[0].replace(/\/+$/, ""));
  for (const [pattern, screen] of ROUTES) {
    const match = pattern.exec(clean);
    if (match) return { path: clean, id: match[1] || null, screen };
  }
  return { path: "", id: null, screen: home };
}

// ---------------------------------------------------------------- Back
//
// Each screen opened by a tap gets a history entry of its own, holding the path to it (`stack`) and how many entries
// lie above the start screen (`depth`), so the phone's Back goes one screen back and leaves the app from the start
// screen. After a rotation or a dark-mode switch the page loads again at its address with nothing behind it: the way
// there is laid down again at start.

function chainFor(hash) {
  const route = parseRoute(hash);
  return route.path === "" ? ["#/"] : ["#/", hash];
}

const currentStack = () => (history.state && history.state.stack) || chainFor(location.hash || "#/");
const depth = () => (history.state && history.state.depth) || 0;

function layDownPath() {
  const chain = chainFor(location.hash || "#/");
  history.replaceState({ stack: chain.slice(0, 1), depth: 0 }, "", chain[0]);
  for (let i = 1; i < chain.length; i++) history.pushState({ stack: chain.slice(0, i + 1), depth: i }, "", chain[i]);
}

/** Opens a screen on top of this one (from a tap). */
function go(hash) {
  hideSnack();
  navDir = "fwd";
  if (current) scrolls.set(current.path, window.scrollY);
  const target = parseRoute(hash);
  if (target.path === "") {
    back();
    return;
  }
  if (current && current.path === target.path) {
    render();
    return;
  }
  leaveCurrent(target);
  if (depth() > 0) history.replaceState({ stack: ["#/", hash], depth: 1 }, "", hash);
  else history.pushState({ stack: [...currentStack(), hash], depth: depth() + 1 }, "", hash);
  scrolls.delete(target.path);
  render();
}

/** The back arrow: the same step as the phone's Back. */
function back() {
  hideSnack();
  navDir = "back";
  if (depth() > 0) {
    history.back();
    return;
  }
  leaveCurrent(parseRoute("#/"));
  history.replaceState({ stack: ["#/"], depth: 0 }, "", "#/");
  render();
}

function leaveCurrent(target) {
  if (current && current.screen.leave && (current.screen !== target.screen || current.path !== target.path))
    current.screen.leave();
}

function onPopState() {
  hideSnack();
  navDir = "back";
  const target = parseRoute(location.hash);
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
  const moving = Boolean(current) && !same;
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
  const show = () => {
    main.textContent = "";
    main.appendChild(node);
    document.title = t("appName");
    window.scrollTo(0, y);
    if (!same) main.focus({ preventScroll: true });
    if (route.screen.resized) route.screen.resized();
  };
  if (moving && typeof document.startViewTransition === "function" && !reducedMotion()) {
    document.documentElement.dataset.nav = navDir;
    try {
      document.startViewTransition(show);
      return;
    } catch {
      // No transition after all: change the screen at once.
    }
  }
  show();
}

/** How much larger than normal the phone draws text, so rows and the keypad make room at large text sizes. */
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
  return String(phone);
}

function applyLanguage() {
  const phone = phoneTag();
  ctx.phone = phone;
  ctx.lang = pickLanguage(store.settings.lang, phone);
  ctx.locale =
    ctx.lang === "sk"
      ? phone.toLowerCase().startsWith("sk")
        ? phone
        : "sk-SK"
      : phone.startsWith("en")
        ? phone
        : "en-GB";
  ctx.numberLocale = NUMBER_STYLES[store.settings.numberStyle] || phone;
  ctx.t = translator(ctx.lang);
  document.documentElement.lang = ctx.lang;
}

function readVersion() {
  try {
    return JSON.parse(document.getElementById("zapli-manifest").textContent).app.version;
  } catch {
    return "";
  }
}

function browserStorage() {
  try {
    const s = window.localStorage;
    s.setItem("units-probe", "1");
    s.removeItem("units-probe");
    return s;
  } catch {
    return null;
  }
}

async function start() {
  ctx.store = store;
  ctx.go = go;
  ctx.back = back;
  ctx.refresh = () => render();
  ctx.zapli = window.zapli || null;
  ctx.version = readVersion();
  applyLanguage();
  main.appendChild(h("p", { class: "loading", role: "status", text: t("loading") }));
  try {
    await store.open({ zapli: ctx.zapli, storage: browserStorage() });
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
  detect();
  applyLanguage();
  measureTextScale();
  if (!history.state || !history.state.stack) layDownPath();
  let lang = ctx.lang + ctx.numberLocale;
  store.on(() => {
    applyLanguage();
    const changedWords = lang !== ctx.lang + ctx.numberLocale;
    lang = ctx.lang + ctx.numberLocale;
    render(!changedWords);
  });
  window.addEventListener("popstate", onPopState);
  window.addEventListener("resize", () => {
    measureTextScale();
    if (current && current.screen.resized) current.screen.resized();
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
      leaveCurrent(parseRoute(location.hash));
      render();
    }
  });
  const pause = () => current && current.screen.paused && current.screen.paused();
  if (ctx.zapli && ctx.zapli.app && ctx.zapli.app.on) ctx.zapli.app.on("pause", pause);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") pause();
  });
  render();
  if (!store.live) document.body.classList.add("preview");
}

start();
