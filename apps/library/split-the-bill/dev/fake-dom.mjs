// Development only (not shipped): a small stand-in for the page's elements, for checks that run the screens and the
// motion in Node. Elements keep attributes, classes, children and listeners; `rect` sets what
// getBoundingClientRect answers; `animate()` records each animation it is asked for (and offers finish()); the phone's
// "reduce motion" answer is `dom.reduce`. Selectors: tags, .classes, #ids and [attributes], one inside another.

export function installFakeDom() {
  const dom = { reduce: false, animations: [], running: [] };

  class FakeNode {
    constructor() {
      this.childNodes = [];
      this.parentNode = null;
    }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    append(...children) {
      for (const child of children) this.appendChild(typeof child === "string" ? new FakeText(child) : child);
    }
    removeChild(child) {
      const at = this.childNodes.indexOf(child);
      if (at >= 0) this.childNodes.splice(at, 1);
      child.parentNode = null;
      return child;
    }
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    }
    contains(node) {
      for (let n = node; n; n = n.parentNode) if (n === this) return true;
      return false;
    }
    get isConnected() {
      let n = this;
      while (n.parentNode) n = n.parentNode;
      return n === globalThis.document;
    }
    get textContent() {
      return this.childNodes.map((c) => c.textContent).join("");
    }
    set textContent(value) {
      for (const child of this.childNodes) child.parentNode = null;
      this.childNodes = [];
      if (value !== "" && value !== null && value !== undefined) this.appendChild(new FakeText(String(value)));
    }
  }

  class FakeText extends FakeNode {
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

  class FakeElement extends FakeNode {
    constructor(tag) {
      super();
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.listeners = {};
      this.rect = { left: 0, top: 0, width: 0, height: 0 };
      const props = new Map();
      this.style = {
        setProperty: (k, v) => props.set(k, v),
        removeProperty: (k) => props.delete(k),
        getPropertyValue: (k) => props.get(k) || "",
      };
      this.value = "";
      this.checked = false;
      const el = this;
      this.classList = {
        contains: (c) => el.className.split(/\s+/).includes(c),
        add: (c) => el.classList.toggle(c, true),
        remove: (c) => el.classList.toggle(c, false),
        toggle(c, force) {
          const list = el.className.split(/\s+/).filter(Boolean);
          const on = force === undefined ? !list.includes(c) : Boolean(force);
          el.className = [...list.filter((x) => x !== c), ...(on ? [c] : [])].join(" ");
          return on;
        },
      };
    }
    get className() {
      return this.getAttribute("class") || "";
    }
    set className(value) {
      this.setAttribute("class", value);
    }
    get id() {
      return this.getAttribute("id") || "";
    }
    setAttribute(key, value) {
      this.attrs.set(key, String(value));
    }
    getAttribute(key) {
      return this.attrs.has(key) ? this.attrs.get(key) : null;
    }
    hasAttribute(key) {
      return this.attrs.has(key);
    }
    removeAttribute(key) {
      this.attrs.delete(key);
    }
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    }
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
    }
    click() {
      if (this.hasAttribute("disabled")) return;
      const event = { type: "click", target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} };
      for (const fn of this.listeners.click || []) fn(event);
    }
    focus() {
      globalThis.document.activeElement = this;
    }
    blur() {
      if (globalThis.document.activeElement === this) globalThis.document.activeElement = globalThis.document.body;
    }
    scrollIntoView() {}
    getBoundingClientRect() {
      const r = this.rect;
      return { ...r, right: r.left + r.width, bottom: r.top + r.height };
    }
    get clientWidth() {
      return this.rect.width;
    }
    get offsetWidth() {
      return this.rect.width;
    }
    closest(selector) {
      for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, selector)) return n;
      return null;
    }
    *descendants() {
      for (const child of this.childNodes) {
        if (child.nodeType !== 1) continue;
        yield child;
        yield* child.descendants();
      }
    }
    querySelectorAll(selector) {
      return [...this.descendants()].filter((el) => matches(el, selector));
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    animate(frames, timing) {
      const anim = {
        el: this,
        frames,
        timing: { ...timing },
        playState: "running",
        finished: 0,
        effect: {
          getComputedTiming: () => ({
            endTime:
              (timing.delay || 0) + (timing.duration || 0) * (timing.iterations === undefined ? 1 : timing.iterations),
          }),
        },
        finish() {
          this.finished++;
          this.playState = "finished";
        },
      };
      dom.animations.push(anim);
      dom.running.push(anim);
      return anim;
    }
  }

  function matches(el, selector) {
    const parts = selector.trim().split(/\s+/);
    if (!matchesOne(el, parts[parts.length - 1])) return false;
    let at = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (at && !(at.nodeType === 1 && matchesOne(at, parts[i]))) at = at.parentNode;
      if (!at) return false;
      at = at.parentNode;
    }
    return true;
  }

  function matchesOne(el, simple) {
    for (const [, kind, name] of simple.matchAll(/([.#[]?)([\w-]+)\]?/g)) {
      if (kind === "." && !el.classList.contains(name)) return false;
      if (kind === "#" && el.id !== name) return false;
      if (kind === "[" && !el.hasAttribute(name)) return false;
      if (kind === "" && el.tagName !== name.toUpperCase()) return false;
    }
    return true;
  }

  const document = new FakeElement("#document");
  Object.assign(document, {
    documentElement: new FakeElement("html"),
    body: new FakeElement("body"),
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (ns, tag) => new FakeElement(tag),
    createTextNode: (text) => new FakeText(text),
    getElementById: (id) => document.querySelector("#" + id),
    getAnimations: () => dom.running,
  });
  document.appendChild(document.documentElement);
  document.documentElement.appendChild(document.body);
  document.activeElement = document.body;
  for (const id of ["snackbar", "main"]) {
    const el = document.createElement("div");
    el.setAttribute("id", id);
    document.body.appendChild(el);
  }

  const entries = [{ state: null, url: "#/" }];
  const history = {
    get state() {
      return entries[entries.length - 1].state;
    },
    pushState(state, title, url) {
      entries.push({ state: structuredClone(state), url });
    },
    replaceState(state, title, url) {
      entries[entries.length - 1] = { state: structuredClone(state), url };
    },
    back() {
      if (entries.length > 1) entries.pop();
    },
  };
  Object.assign(globalThis, {
    document,
    history,
    Node: FakeNode,
    Element: FakeElement,
    location: { hash: "#/" },
    window: {
      matchMedia: (query) => ({ matches: query.includes("reduced-motion") ? dom.reduce : false }),
      addEventListener() {},
      innerWidth: 412,
    },
    getComputedStyle: () => ({ paddingLeft: "0", paddingRight: "0", textAlign: "left" }),
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
  });
  dom.document = document;
  dom.FakeElement = FakeElement;
  return dom;
}
