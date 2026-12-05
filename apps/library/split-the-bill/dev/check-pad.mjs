// Development only (not shipped): drives the bill screen in Node, on a small stand-in for the page's elements, and
// checks the number pad's own line (the field's name and what is typed in it).
//
//   node dev/check-pad.mjs
//
// After a new bill, every key typed shows in the pad's line for each field the pad types into (the bill amount,
// another tip, tax, an item's price, an exact amount), and moving the pad from one field to another shows the field
// it is on. The stand-in has no layout: sizes are zero, so big amounts are never scaled here.

import assert from "node:assert/strict";

// ---------------------------------------------------------------- a stand-in for the page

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
    this.style = { setProperty() {}, removeProperty() {} };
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
    const event = { type: "click", target: this, preventDefault() {}, stopPropagation() {} };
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
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  get clientWidth() {
    return 0;
  }
  get offsetWidth() {
    return 0;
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
}

/** Selectors the screen uses: tags, .classes, #ids and [attributes], and one element inside another. */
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
});
document.appendChild(document.documentElement);
document.documentElement.appendChild(document.body);
document.activeElement = document.body;
const snackbar = document.createElement("div");
snackbar.setAttribute("id", "snackbar");
document.body.appendChild(snackbar);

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
    setTimeout(() => calc.popped(), 0);
  },
};
const memory = new Map();
const storage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};
Object.assign(globalThis, {
  document,
  history,
  Node: FakeNode,
  location: { hash: "#/" },
  window: { matchMedia: () => ({ matches: false }), addEventListener() {}, innerWidth: 412 },
  getComputedStyle: () => ({ paddingLeft: "0", paddingRight: "0", textAlign: "left" }),
  requestAnimationFrame: (fn) => setTimeout(fn, 0),
});

// ---------------------------------------------------------------- the screen

const { ctx } = await import("./src/js/ui.mjs");
const { translator, STRINGS } = await import("./src/js/i18n.mjs");
const { Store } = await import("./src/js/store.mjs");
const calc = await import("./src/js/screens/calc.mjs");
const en = STRINGS.en;

const store = new Store();
await store.open({ zapli: null, storage, phone: "en-US", sample: false });
Object.assign(ctx, {
  lang: "en",
  locale: "en-US",
  numberLocale: "en-US",
  t: translator("en"),
  store,
  go() {},
  back() {},
  home() {},
});
const screen = calc.render();
document.body.appendChild(screen);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const all = (pred) => [...screen.descendants()].filter(pred);
const label = (el) => el.getAttribute("aria-label") || "";
const text = (el) => el.textContent.trim();
function one(what, pred) {
  const found = all(pred);
  assert.ok(found.length > 0, "nothing on the screen is " + what);
  return found[0];
}
/** Types on the pad: digits by their text, the decimal mark by its name. */
function type(keys) {
  for (const k of keys) {
    const name = k === "." ? en.decimalMark : null;
    one(`the pad's key ${k}`, (el) =>
      el.classList.contains("key") ? (name ? label(el) === name : text(el) === k) : false,
    ).click();
  }
}
const padLine = () => {
  const head = screen.querySelector(".pad-head");
  assert.ok(head, "the pad is not open");
  return { label: text(head.querySelector(".pad-label")), value: text(head.querySelector(".pad-value")) };
};
const chipNamed = (words) => one(`the button "${words}"`, (el) => el.tagName === "BUTTON" && text(el) === words);

let checks = 0;
const failures = [];
async function check(name, fn) {
  try {
    await fn();
    checks++;
  } catch (error) {
    failures.push(name + ": " + (error && error.message));
  }
}

await check("after a new bill, the pad's line shows each key typed into the bill amount", async () => {
  type(["5"]);
  one("the New bill button", (el) => label(el) === en.newBill).click();
  await tick();
  assert.equal(store.draft.amount, "");
  assert.deepEqual(padLine(), { label: en.billAmount, value: "0" });
  type(["8", "6"]);
  assert.deepEqual(padLine(), { label: en.billAmount, value: "86" });
  type([".", "4", "0"]);
  assert.equal(store.draft.amount, "86.40");
  assert.deepEqual(padLine(), { label: en.billAmount, value: "86.40" });
});

await check("another tip typed on the pad shows in its line", () => {
  one("the Another tip button", (el) => label(el) === en.customTip).click();
  assert.equal(padLine().label, en.tipPercent);
  type(["1", "2"]);
  assert.equal(store.draft.tipText, "12");
  assert.deepEqual(padLine(), { label: en.tipPercent, value: "12 %" });
});

await check("moving the pad between two fields shows the field it is on", () => {
  one("the bill amount", (el) => el.classList.contains("hero-amount")).click();
  assert.deepEqual(padLine(), { label: en.billAmount, value: "86.40" });
  one("the tip's own field", (el) => el.classList.contains("field") && label(el).startsWith("Your own tip")).click();
  assert.deepEqual(padLine(), { label: en.tipPercent, value: "12 %" });
  type(["5"]);
  assert.deepEqual(padLine(), { label: en.tipPercent, value: "125 %" });
  one("the bill amount", (el) => el.classList.contains("hero-amount")).click();
  type(["5"]);
  assert.deepEqual(padLine(), { label: en.billAmount, value: "86.40" }, "a third decimal is refused");
});

await check("tax typed on the pad shows in its line", () => {
  const taxChips = one("the tax choices", (el) => label(el) === en.taxLabel && el.getAttribute("role") === "group");
  [...taxChips.descendants()].find((el) => text(el) === en.percent).click();
  assert.equal(padLine().label, en.taxLabel);
  type(["8"]);
  assert.equal(store.draft.taxText, "8");
  assert.deepEqual(padLine(), { label: en.taxLabel, value: "8 %" });
});

await check("an item's price typed on the pad shows in its line", () => {
  chipNamed(en.splitItems).click();
  chipNamed(en.addItem).click();
  const n = store.draft.items.length;
  assert.equal(padLine().label, `Price of Item ${n}`);
  type(["1", "2", ".", "5"]);
  assert.equal(store.draft.items[n - 1].price, "12.5");
  assert.deepEqual(padLine(), { label: `Price of Item ${n}`, value: "12.5" });
});

await check("an exact amount typed on the pad shows in its line", () => {
  chipNamed(en.splitAmounts).click();
  one("the first person's amount", (el) => label(el).startsWith("Amount for Person 1")).click();
  assert.equal(padLine().label, "Amount for Person 1");
  type(["2", "0"]);
  assert.equal(store.draft.people[0].amount, "20");
  assert.deepEqual(padLine(), { label: "Amount for Person 1", value: "20" });
});

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`check-pad: ${failures.length} of ${checks + failures.length} checks failed`);
  process.exit(1);
}
console.log(`check-pad: ${checks} checks passed`);
process.exit(0);
