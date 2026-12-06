// A stand-in page for the checks that run the real page script without a browser (Node 22): an element for every id
// of index.html with the little of the DOM the page uses, a 2D context that takes every call, and a document that
// finds them. Dialogs open with showModal() and close with close(value), which sets their returnValue; their `close`
// event comes through `later` (at once by default; Chromium fires it as a task of its own, which check-history.mjs
// plays).

const SIZES = { stage: [412, 915], hud: [412, 60], hero: [412, 280] };
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];

export function standInDocument(html, { later = (fn) => fn() } = {}) {
  const created = [];
  class El {
    constructor(tag, id = "", cls = "") {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.children = [];
      this.attrs = new Map();
      this.dataset = {};
      this.style = { setProperty() {}, removeProperty() {} };
      this.classes = new Set(cls.split(/\s+/).filter(Boolean));
      this.classList = {
        add: (...c) => c.forEach((x) => this.classes.add(x)),
        remove: (...c) => c.forEach((x) => this.classes.delete(x)),
        contains: (c) => this.classes.has(c),
        toggle: (c, on) => {
          const v = on === undefined ? !this.classes.has(c) : Boolean(on);
          if (v) this.classes.add(c);
          else this.classes.delete(c);
          return v;
        },
      };
      this.listeners = new Map();
      this.text = "";
      this.hidden = false;
      this.checked = false;
      this.open = false;
      this.returnValue = "";
      this.isConnected = true;
      this.width = 300;
      this.height = 150;
    }
    get className() {
      return [...this.classes].join(" ");
    }
    set className(v) {
      this.classes = new Set(String(v).split(/\s+/).filter(Boolean));
    }
    get textContent() {
      return this.text + this.children.map((c) => c.textContent).join("");
    }
    set textContent(v) {
      this.text = String(v);
      this.children = [];
    }
    getBoundingClientRect() {
      const [width, height] = SIZES[this.id] || [0, 0];
      return { left: 0, top: 0, x: 0, y: 0, right: width, bottom: height, width, height };
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }
    removeAttribute(k) {
      this.attrs.delete(k);
    }
    appendChild(c) {
      this.children.push(c);
      return c;
    }
    append(...cs) {
      cs.forEach((c) => this.appendChild(c));
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    removeEventListener() {}
    dispatchEvent(e) {
      for (const fn of this.listeners.get(e.type) || []) fn.call(this, e);
      return true;
    }
    fire(type, props) {
      this.dispatchEvent(Object.assign({ type, target: this, preventDefault() {}, stopPropagation() {} }, props));
    }
    click() {
      this.fire("click");
    }
    focus() {}
    closest() {
      return null;
    }
    showModal() {
      this.open = true;
    }
    close(value) {
      if (!this.open) return;
      this.open = false;
      if (value !== undefined) this.returnValue = String(value);
      later(() => this.fire("close"));
    }
    setPointerCapture() {}
    getContext() {
      return new Proxy(
        { canvas: this },
        {
          get(t, k) {
            if (k in t) return t[k];
            if (k === "measureText") return (s) => ({ width: String(s).length * 8 });
            if (/^create\w*(Gradient|Pattern)$/.test(k)) return () => ({ addColorStop() {} });
            return () => {};
          },
          set(t, k, v) {
            t[k] = v;
            return true;
          },
        },
      );
    }
  }
  const byId = new Map();
  for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/g)) {
    const id = attr(m[0], "id");
    if (id) byId.set(id, new El(m[1], id, attr(m[0], "class") || ""));
  }
  const root = new El("html");
  const listeners = new Map();
  const doc = {
    documentElement: root,
    hidden: false,
    title: "",
    activeElement: root,
    getElementById: (id) => byId.get(id) || null,
    querySelector: (sel) =>
      sel === "dialog[open]" ? [...byId.values()].find((e) => e.tagName === "DIALOG" && e.open) || null : null,
    querySelectorAll: (sel) => (sel === "dialog" ? [...byId.values()].filter((e) => e.tagName === "DIALOG") : []),
    createElement: (tag) => {
      const e = new El(tag);
      created.push(e);
      return e;
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
  };
  return { byId, root, doc, created, listeners };
}
