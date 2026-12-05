// Development only (not shipped): a small stand-in for the browser, enough for dev/check-page.mjs to render the app's
// own screens and sheets in Node and tap their buttons: elements and text, classes and attributes, simple selectors
// (tags, classes, ids, attributes, descendants, lists), click and close events, modal dialogs. It is not a browser:
// nothing is laid out (every size is 0, so the picture draws nothing), no style applies, animation frames never run,
// and the Web Animations API is missing, so values change without moving.

class Node {
  constructor() {
    this.parentNode = null;
    this.childNodes = [];
    this.listeners = {};
  }
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get textContent() {
    return this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(value) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    if (value !== "" && value !== null && value !== undefined) this.appendChild(new Text(String(value)));
  }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  removeChild(child) {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  replaceWith(other) {
    const p = this.parentNode;
    if (!p) return;
    if (other.parentNode) other.parentNode.removeChild(other);
    const at = p.childNodes.indexOf(this);
    p.childNodes[at] = other;
    other.parentNode = p;
    this.parentNode = null;
  }
  contains(other) {
    for (let n = other; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }
  removeEventListener(type, fn) {
    this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
  }
  dispatchEvent(event) {
    event.target = event.target || this;
    event.currentTarget = this;
    for (const fn of (this.listeners[event.type] || []).slice()) fn.call(this, event);
    return !event.defaultPrevented;
  }
}

class Text extends Node {
  constructor(text) {
    super();
    this.nodeType = 3;
    this.data = text;
  }
  get textContent() {
    return this.data;
  }
  set textContent(value) {
    this.data = String(value);
  }
}

class Element extends Node {
  constructor(tag) {
    super();
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attributes = new Map();
    this.style = { setProperty() {}, removeProperty() {} };
    this.dataset = {};
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.open = false;
    this.clientWidth = 0;
    this.clientHeight = 0;
    this.scrollWidth = 0;
    const self = this;
    this.classList = {
      add: (...names) => self.setClasses([...self.classes(), ...names]),
      remove: (...names) => self.setClasses(self.classes().filter((c) => !names.includes(c))),
      toggle: (name, on) => {
        const want = on === undefined ? !self.classes().includes(name) : Boolean(on);
        self.classList[want ? "add" : "remove"](name);
        return want;
      },
      contains: (name) => self.classes().includes(name),
    };
  }
  classes() {
    return (this.getAttribute("class") || "").split(/\s+/).filter(Boolean);
  }
  setClasses(list) {
    this.setAttribute("class", [...new Set(list)].join(" "));
  }
  get className() {
    return this.getAttribute("class") || "";
  }
  set className(value) {
    this.setAttribute("class", String(value));
  }
  get id() {
    return this.getAttribute("id") || "";
  }
  get children() {
    return this.childNodes.filter((c) => c.nodeType === 1);
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "disabled") this.disabled = true;
    if (name === "hidden") this.hidden = true;
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  append(...children) {
    for (const c of children) this.appendChild(typeof c === "string" ? new Text(c) : c);
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent(new Event("click"));
  }
  focus() {
    doc.activeElement = this;
  }
  getBoundingClientRect() {
    return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  getContext() {
    return null;
  }
  showModal() {
    this.open = true;
    this.setAttribute("open", "");
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (n) => {
      for (const c of n.children) {
        if (matches(c, selector)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

class Event {
  constructor(type) {
    this.type = type;
    this.defaultPrevented = false;
    this.target = null;
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
}

// ---------------------------------------------------------------- selectors

function compound(el, part) {
  const re = /([a-zA-Z][\w-]*)|\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g;
  let m;
  let used = 0;
  while ((m = re.exec(part))) {
    used += m[0].length;
    if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
    if (m[2] && !el.classList.contains(m[2])) return false;
    if (m[3] && el.id !== m[3]) return false;
    if (m[4] && (!el.hasAttribute(m[4]) || (m[5] !== undefined && el.getAttribute(m[4]) !== m[5]))) return false;
  }
  if (used !== part.length) throw new Error(`stand-in DOM cannot read the selector "${part}"`);
  return true;
}

/** As in a browser, ancestors are looked for in the whole page, not only under the element asked. */
function matches(el, selector) {
  return selector.split(",").some((one) => {
    const parts = one.trim().split(/\s+/);
    if (!compound(el, parts[parts.length - 1])) return false;
    let n = el.parentElement;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (n && !compound(n, parts[i])) n = n.parentElement;
      if (!n) return false;
      n = n.parentElement;
    }
    return true;
  });
}

// ---------------------------------------------------------------- the page

const doc = new Element("#document");
doc.documentElement = new Element("html");
doc.body = new Element("body");
doc.documentElement.appendChild(doc.body);
doc.activeElement = doc.body;
doc.createElement = (tag) => new Element(tag);
doc.createElementNS = (ns, tag) => new Element(tag);
doc.createTextNode = (text) => new Text(text);
doc.getElementById = (id) => doc.documentElement.querySelector("#" + id);
doc.querySelectorAll = (s) => doc.documentElement.querySelectorAll(s);
doc.querySelector = (s) => doc.documentElement.querySelector(s);

/** Puts the stand-in on globalThis: document, window, animation frames, navigator with a clipboard. */
export function install() {
  const snackbar = new Element("div");
  snackbar.setAttribute("id", "snackbar");
  doc.body.appendChild(snackbar);
  const main = new Element("main");
  main.setAttribute("id", "main");
  doc.body.appendChild(main);
  const win = {
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    scrollTo: () => {},
    devicePixelRatio: 1,
    getComputedStyle: () => ({ getPropertyValue: () => "", fontSize: "16px", position: "static" }),
  };
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.requestAnimationFrame = win.requestAnimationFrame;
  globalThis.cancelAnimationFrame = win.cancelAnimationFrame;
  globalThis.getComputedStyle = win.getComputedStyle;
  Object.defineProperty(globalThis, "navigator", {
    value: { language: "en-US", clipboard: { writeText: async () => {} } },
    configurable: true,
  });
  return { document: doc, main };
}

/** Lets the promises waiting now settle (dialogs resolving, the store saving). */
export const settle = () => new Promise((r) => setTimeout(r, 0));
