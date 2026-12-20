import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

export const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// The last plain script boots the user interface. Earlier scripts define the puzzles and the store.
const modules = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), (match) => match[1]);
export const ui = modules.pop();
export function gameModules(document) {
  const window = {};
  const context = createContext({ window, document, console, TextEncoder, structuredClone });
  for (const script of modules) runInContext(script, context);
  return window;
}

// `saved` is a stored profile the page finds at start, as after an earlier visit.
export async function page(language, bridge = true, saved = null) {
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
  const document = Object.assign(element(), {
    documentElement: element(),
    querySelector(selector) {
      return { "#app": main, "#sheet": sheet, "#notice": this.notice }[selector] ?? null;
    },
    notice: element(),
  });
  const window = Object.assign(gameModules(document), element());
  const location = { hash: "" };
  const entries = [];
  const history = {
    state: null,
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
  const writes = new Map(saved ? [[ui.match(/const storageKey = "([^"]+)";/)[1], saved]] : []);
  // Work the page leaves for after layout; a check runs it with the boxes it lays out itself.
  const frames = [];
  if (bridge)
    window.zapli = {
      ready: Promise.resolve(),
      supports: (name) => name === "app.close",
      app: { close() {} },
      data: { kv: { get: (k) => writes.get(k), set: (k, v) => writes.set(k, v) } },
    };
  const context = createContext({
    window,
    document,
    location,
    history,
    navigator: { language },
    scrollTo() {},
    requestAnimationFrame: (fn) => frames.push(fn),
    matchMedia: () => element(),
    localStorage: { getItem: () => null, setItem() {} },
  });
  await runInContext(ui.replace("  boot();", "  return boot();"), context);
  return {
    main,
    sheet,
    window,
    document,
    location,
    entries,
    frames,
    history,
    tap(action) {
      document.handlers.click({ target: { closest: () => ({ dataset: { action } }) } });
    },
  };
}
