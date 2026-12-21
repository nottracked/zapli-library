// A small stand-in DOM, enough to mount a game and press its buttons in Node.
// It parses the markup the games write, finds elements by tag, class, id and
// attribute, keeps disabled and hidden as attributes, and lets clicks bubble.
import { createContext, runInContext } from "node:vm";
import { html } from "./page.mjs";

const voids = new Set(["br", "img", "input", "hr", "meta", "link", "wbr", "source", "area", "col", "embed"]);
const tagPattern =
  /<\/?([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|<!--[\s\S]*?-->/g;
const attrPattern = /([^\s=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;
const unquote = (value) => (value == null ? "" : value.replace(/^["']|["']$/g, ""));

export class Element {
  constructor(tag, document) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = document;
    this.attrs = new Map();
    this.children = [];
    this.parentNode = null;
    this.listeners = {};
    this.text = "";
    this.dataset = {};
    this.style = { setProperty() {}, removeProperty() {} };
    const element = this;
    this.classList = {
      list: () => (element.attrs.get("class") || "").split(/\s+/).filter(Boolean),
      contains: (name) => element.classList.list().includes(name),
      add(...names) {
        element.attrs.set("class", [...new Set([...this.list(), ...names])].join(" "));
      },
      remove(...names) {
        element.attrs.set(
          "class",
          this.list()
            .filter((name) => !names.includes(name))
            .join(" "),
        );
      },
      toggle(name, force = !this.contains(name)) {
        if (force) this.add(name);
        else this.remove(name);
        return force;
      },
    };
  }
  get className() {
    return this.attrs.get("class") || "";
  }
  set className(value) {
    this.attrs.set("class", String(value));
  }
  get id() {
    return this.attrs.get("id") || "";
  }
  flag(name, on) {
    if (on) this.attrs.set(name, "");
    else this.attrs.delete(name);
  }
  get disabled() {
    return this.attrs.has("disabled");
  }
  set disabled(on) {
    this.flag("disabled", on);
  }
  get hidden() {
    return this.attrs.has("hidden");
  }
  set hidden(on) {
    this.flag("hidden", on);
  }
  get open() {
    return this.attrs.has("open");
  }
  set open(on) {
    this.flag("open", on);
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  toggleAttribute(name, force = !this.attrs.has(name)) {
    this.flag(name, force);
    return force;
  }
  get innerHTML() {
    return "";
  }
  set innerHTML(markup) {
    this.children = [];
    this.text = "";
    for (const child of parse(String(markup), this.ownerDocument)) this.adopt(child);
  }
  get textContent() {
    return this.text + this.children.map((child) => child.textContent).join("");
  }
  set textContent(value) {
    this.children = [];
    this.text = String(value);
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }
  get offsetWidth() {
    return 0;
  }
  get isConnected() {
    return true;
  }
  adopt(child, first = false) {
    child.parentNode = this;
    if (first) this.children.unshift(child);
    else this.children.push(child);
  }
  insertAdjacentHTML(where, markup) {
    const nodes = parse(String(markup), this.ownerDocument);
    if (where === "afterbegin") nodes.reverse().forEach((node) => this.adopt(node, true));
    else if (where === "beforeend") nodes.forEach((node) => this.adopt(node));
    else nodes.forEach((node) => this.parentNode?.adopt(node));
  }
  append(...nodes) {
    for (const node of nodes) if (node instanceof Element) this.adopt(node);
  }
  appendChild(node) {
    this.adopt(node);
    return node;
  }
  before(...nodes) {
    const list = this.parentNode?.children;
    if (!list) return;
    for (const node of nodes) {
      node.parentNode = this.parentNode;
      list.splice(list.indexOf(this), 0, node);
    }
  }
  remove() {
    const list = this.parentNode?.children;
    if (list) list.splice(list.indexOf(this), 1);
    this.parentNode = null;
  }
  contains(other) {
    for (let node = other; node; node = node.parentNode) if (node === this) return true;
    return false;
  }
  closest(selector) {
    for (let node = this; node; node = node.parentNode) if (matches(node, selector)) return node;
    return null;
  }
  *descendants() {
    for (const child of this.children) {
      yield child;
      yield* child.descendants();
    }
  }
  querySelectorAll(selector) {
    return [...this.descendants()].filter((node) => matches(node, selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  addEventListener(type, fn, options = {}) {
    (this.listeners[type] ??= []).push({ fn, once: !!options.once });
  }
  removeEventListener(type, fn) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((entry) => entry.fn !== fn);
  }
  dispatchEvent(event) {
    event.target ??= this;
    for (let node = this; node && !event.stopped; node = node.parentNode) {
      event.currentTarget = node;
      for (const entry of [...(node.listeners[event.type] ?? [])]) {
        if (entry.once) node.removeEventListener(event.type, entry.fn);
        entry.fn.call(node, event);
      }
    }
    return true;
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent({
      type: "click",
      preventDefault() {},
      stopPropagation() {
        this.stopped = true;
      },
    });
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  blur() {}
  scrollIntoView() {}
  getBoundingClientRect() {
    return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
  }
}

function parse(markup, document) {
  const root = new Element("template", document);
  const stack = [root];
  let last = 0;
  for (const match of markup.matchAll(tagPattern)) {
    stack.at(-1).text += markup.slice(last, match.index).replace(/<[^>]*>/g, "");
    last = match.index + match[0].length;
    if (!match[1]) continue;
    const tag = match[1].toLowerCase();
    if (match[0].startsWith("</")) {
      const at = stack.findLastIndex((node) => node.tagName === tag.toUpperCase());
      if (at > 0) stack.length = at;
      continue;
    }
    const element = new Element(tag, document);
    for (const [, name, value] of match[2].matchAll(attrPattern)) element.attrs.set(name, unquote(value));
    stack.at(-1).adopt(element);
    if (!match[3] && !voids.has(tag)) stack.push(element);
  }
  stack.at(-1).text += markup.slice(last);
  return root.children;
}

// Simple selectors: tag, .class, #id, [attribute] and [attribute=value], joined by spaces, in comma lists.
function attribute(node, text) {
  const [name, value] = text.split("=");
  return value === undefined ? node.attrs.has(name) : node.attrs.get(name) === unquote(value);
}
function compound(node, part) {
  const [, tag, rest] = part.match(/^([a-zA-Z][\w-]*|\*)?(.*)$/);
  if (tag && tag !== "*" && node.tagName !== tag.toUpperCase()) return false;
  for (const [, kind, name] of rest
    .matchAll(/([.#])([\w-]+)|\[([^\]]+)\]/g)
    .map((m) => [m[0], m[1] || "[", m[2] || m[3]]))
    if (kind === "." ? !node.classList.contains(name) : kind === "#" ? node.id !== name : !attribute(node, name))
      return false;
  return true;
}
function matches(node, selector) {
  return selector.split(",").some((one) => {
    const parts = one
      .trim()
      .replace(/\s*>\s*/g, " ")
      .split(/\s+/);
    if (!compound(node, parts.at(-1))) return false;
    let at = parts.length - 2;
    for (let up = node.parentNode; up && at >= 0; up = up.parentNode) if (compound(up, parts[at])) at--;
    return at < 0;
  });
}

// The game scripts, loaded with this DOM and a few browser globals they use while playing.
export function games() {
  const document = {
    activeElement: null,
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
    createElement: (tag) => new Element(tag, document),
  };
  document.documentElement = new Element("html", document);
  const window = { matchMedia: () => ({ matches: false, addEventListener() {} }) };
  const context = createContext({
    window,
    document,
    console,
    TextEncoder,
    structuredClone,
    matchMedia: window.matchMedia,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    clearTimeout() {},
  });
  const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), (match) => match[1]);
  scripts.pop();
  for (const script of scripts) runInContext(script, context);
  return { window, document };
}

// Mount one round. Cues wait in a queue until `flush` plays them in order.
export function mount(window, document, id, run, t, extra = {}) {
  const T = window.PipTraining;
  const queue = [];
  const result = {};
  const root = new Element("section", document);
  const hint = new Element("h1", document);
  const ctx = Object.assign(T.context(run, t), {
    root,
    hint,
    tone: () => true,
    after: (fn) => queue.push(fn),
    finish(ok, message) {
      if (result.done) return;
      Object.assign(result, { done: true, ok, message });
    },
    listen(lines, done, rate, cue, textOnly) {
      let stopped = false;
      lines.forEach((line, i) => queue.push(() => !stopped && cue(i, line, !!textOnly)));
      queue.push(() => !stopped && done());
      return () => (stopped = true);
    },
    quiet: false,
    sound: true,
    ...extra,
  });
  const clock = window.PipPerformance.clock(id, () => 0, !!extra.resumed);
  ctx.perf = clock.api;
  window.PipGames[id].mount(ctx);
  return {
    ctx,
    root,
    result,
    $: (selector) => root.querySelector(selector),
    $$: (selector) => root.querySelectorAll(selector),
    // Play queued cues; a cue may queue more, up to a bound against loops.
    flush(limit = 5000) {
      for (let n = 0; queue.length && n < limit; n++) queue.shift()();
    },
    pending: () => queue.length,
    measure: () => clock.finish(result.ok, 0),
  };
}
