import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { Element } from "./dom.mjs";

export const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// The last plain script boots the user interface. Earlier scripts define the puzzles and the store.
const modules = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), (match) => match[1]);
export const ui = modules.pop();
// Browser globals a game reads while its question is on screen. Nothing scheduled here ever runs.
const still = {
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  performance: { now: () => 0 },
  requestAnimationFrame: () => 0,
  cancelAnimationFrame() {},
  setTimeout: () => 0,
  clearTimeout() {},
  // A guided round watches its board for changes; here none are reported.
  MutationObserver: class {
    observe() {}
    disconnect() {}
  },
};
export function gameModules(document) {
  const window = { matchMedia: still.matchMedia };
  const context = createContext({ window, document, console, TextEncoder, structuredClone, ...still });
  for (const script of modules) runInContext(script, context);
  return window;
}

// `saved` is a stored profile the page finds at start, as after an earlier visit. The options say where the page
// opens (`hash`, the `state` of that history entry and the `entries` before it, as a reload that kept its history
// finds them), add to the `navigator` (a microphone), give the window an `AudioContext`, and let `before` see the
// window before the page starts.
export async function page(language, bridge = true, saved = null, options = {}) {
  function element() {
    return {
      dataset: {},
      handlers: {},
      addEventListener(name, fn) {
        this.handlers[name] = fn;
      },
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
        this.handlers.close?.();
      },
    };
  }
  const main = element();
  const sheet = element();
  // The markup the page last wrote into #app, parsed once per write, so a question's board and controls are there.
  let drawn = null,
    source = null;
  const document = Object.assign(element(), {
    documentElement: element(),
    hidden: false,
    activeElement: null,
    // A canvas here draws nothing: it has no 2D context, as on a phone without one.
    createElement: (tag) => Object.assign(new Element(tag, document), tag === "canvas" ? { getContext: () => null } : {}),
    removeEventListener() {},
    querySelector(selector) {
      const fixed = { "#app": main, "#sheet": sheet, "#notice": this.notice }[selector];
      if (fixed || typeof main.innerHTML !== "string") return fixed ?? null;
      if (main.innerHTML !== source) {
        source = main.innerHTML;
        drawn = new Element("main", document);
        drawn.innerHTML = source;
      }
      return drawn.querySelector(selector);
    },
    notice: element(),
  });
  const window = Object.assign(gameModules(document), element(), options.AudioContext ? { AudioContext: options.AudioContext } : {});
  const location = { hash: options.hash ?? "" };
  const entries = [...(options.entries ?? [])];
  const history = {
    state: options.state ?? null,
    pushState(state, title, hash) {
      entries.push(location.hash);
      this.replaceState(state, title, hash);
    },
    replaceState(state, title, hash) {
      location.hash = hash;
      this.state = state;
    },
    back() {
      location.hash = entries.pop();
      this.state = null;
      window.handlers.hashchange();
    },
  };
  const storageKey = ui.match(/const storageKey = "([^"]+)";/)[1];
  const writes = new Map(saved ? [[storageKey, saved]] : []);
  // Work the page leaves for after layout; a check runs it with the boxes it lays out itself.
  const frames = [];
  if (bridge)
    window.zapli = {
      ready: Promise.resolve(),
      supports: (name) => name === "app.close",
      app: { close() {} },
      data: { kv: { get: (k) => writes.get(k), set: (k, v) => writes.set(k, v) } },
    };
  // The round clock's jobs wait here; a check runs the ones it needs.
  const timers = [];
  const context = createContext({
    window,
    document,
    location,
    history,
    navigator: { language, ...options.navigator },
    scrollTo() {},
    innerHeight: 800,
    performance: { now: () => 0 },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout(handle) {
      if (timers[handle - 1]) timers[handle - 1].cleared = true;
    },
    requestAnimationFrame: (fn) => frames.push(fn),
    matchMedia: () => element(),
    localStorage: { getItem: () => null, setItem() {} },
  });
  options.before?.(window);
  await runInContext(ui.replace("  boot();", "  return boot();"), context);
  return {
    main,
    sheet,
    window,
    document,
    location,
    entries,
    frames,
    timers,
    history,
    // The profile as the page last stored it.
    stored: () => writes.get(storageKey),
    tap(action) {
      document.handlers.click({ target: { closest: () => ({ dataset: { action } }) } });
    },
  };
}
