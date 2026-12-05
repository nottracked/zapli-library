// One kind of unit (#/c/<category>), as one sentence: "From" a value typed on the app's keypad in a unit, "To" the
// result in another unit, the arrows between them to swap the two. A tap on either unit opens the one unit picker;
// "All units" shows the value in every unit of the kind on a sheet of its own, where a tap makes that unit the "to"
// unit; the "i" beside the result opens the exact value, the formula and the sources. Under the pair a live picture
// shows both amounts to scale. A value carried over by a swap stays exact (it is not the rounded figure on the screen)
// until the next key starts a new one.

import { category, categoryName, unitName, unitOf } from "../units.mjs";
import { convert, readInput, splitParts, toBase } from "../convert.mjs";
import { neg, q, sign } from "../exact.mjs";
import { formatIn, formatValue, numberSymbols, typedText } from "../format.mjs";
import { extraKey, press } from "../pad.mjs";
import { openingPair } from "../regions.mjs";
import { systemFor } from "../store.mjs";
import { button, ctx, h, hideSnack, snack, t, topBar } from "../ui.mjs";
import { icon } from "../icons.mjs";
import { copyAvailable, copyText, keyFeedback } from "../feedback.mjs";
import { measureSides, playSwap, pop, popLast, rollText } from "../motion.mjs";
import { approx, createPicture } from "../picture.mjs";
import { allUnitsSheet, infoSheet, pickUnit } from "./sheets.mjs";

let cat = null;
let from = null;
let to = null;
let text = "";
let carried = null;
let screenEl = null;
let picture = null;
let saveTimer = 0;
let recentTimer = 0;
let listening = false;
let shownBefore = null;
let typedBefore = "";

const options = () => ({
  sig: ctx.store.settings.sig || 6,
  sci: ctx.store.settings.sci !== false,
  locale: ctx.numberLocale,
});

// ---------------------------------------------------------------- state

const carriedText = (v) => (v ? `${v.n}/${v.d}/${v.p}` : null);

function readCarried(s) {
  const m = /^(-?\d+)\/(\d+)\/(-?\d+)$/.exec(String(s || ""));
  return m ? q(BigInt(m[1]), BigInt(m[2]), Number(m[3])) : null;
}

/** The pair a kind shows: the one last used there, else the region's everyday pair of the kind. */
export function pairOf(c) {
  const st = ctx.store.state;
  const saved = st.pairs && st.pairs[c.id];
  const pair =
    saved && saved.every((id) => unitOf(c.id, id)) ? saved : openingPair(c, systemFor(ctx.store.settings, ctx.phone));
  return pair;
}

function load(catId) {
  cat = category(catId);
  if (!cat) return false;
  const st = ctx.store.state;
  const pair = pairOf(cat);
  from = unitOf(catId, pair[0]) || cat.units[0];
  to = unitOf(catId, pair[1]) || cat.units[1];
  if (to === from) to = cat.units.find((u) => u !== from);
  text = (st.text && st.text[catId]) || "";
  carried = readCarried(st.carried && st.carried[catId]);
  shownBefore = null;
  typedBefore = text;
  return true;
}

/** Opens a kind on a pair from the start screen; `input` is what to type in (a recent conversion), if anything. */
export async function openPair(catId, fromId, toId, input) {
  const st = ctx.store.state;
  const same = Boolean(st.pairs && st.pairs[catId] && st.pairs[catId][0] === fromId);
  const keep = input === undefined && same;
  await ctx.store.saveState({
    pairs: { ...st.pairs, [catId]: [fromId, toId] },
    text: { ...st.text, [catId]: input !== undefined ? input : keep ? (st.text || {})[catId] || "" : "" },
    carried: { ...st.carried, [catId]: keep ? (st.carried || {})[catId] || null : null },
  });
  ctx.go("#/c/" + catId);
}

/** The value converted: what is typed, or the exact value carried over; 1 when nothing is typed. */
function value() {
  if (carried) return carried;
  const typed = readInput(text, from);
  return typed === null ? q(1) : typed;
}

const typedSomething = () => Boolean(carried) || readInput(text, from) !== null;

/** A value as text the keypad can go on from ("3.28083989501312", "5|10.87"), for Delete on a carried value. */
export function asInput(unit, v) {
  if (!v) return "";
  if (unit.parts) {
    const split = splitParts(unit, sign(v) < 0 ? neg(v) : v);
    const rest = formatValue(split.rest, { sig: 15, sci: false, locale: "en-US" }).copy;
    return `${split.whole}|${rest === "0" ? "" : rest}`;
  }
  return formatValue(v, { sig: 15, sci: true, locale: "en-US" }).copy.replace("E", "e");
}

/** True when the rounding on the screen is large enough to mention ("about"): more than 0.005 % away. */
export function roundingMatters(unit, exact, shown) {
  if (shown.exact || shown.endless || unit.parts) return false;
  const a = approx(exact);
  const b = Number(shown.copy);
  return Number.isFinite(a) && Number.isFinite(b) && a !== 0 && Math.abs(b / a - 1) > 5e-5;
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}

function save() {
  clearTimeout(saveTimer);
  if (!cat) return;
  const st = ctx.store.state;
  ctx.store.saveState({
    cat: cat.id,
    pairs: { ...st.pairs, [cat.id]: [from.id, to.id] },
    text: { ...st.text, [cat.id]: text },
    carried: { ...st.carried, [cat.id]: carriedText(carried) },
  });
}

function recentSoon() {
  clearTimeout(recentTimer);
  recentTimer = setTimeout(keepRecent, 1500);
}

/** Keeps the conversion among the recent ones once the typing stops (and when the screen is left). */
function keepRecent() {
  clearTimeout(recentTimer);
  if (!cat || !typedSomething()) return;
  const input = carried ? asInput(from, carried) : text;
  const now = new Date().toISOString().slice(0, 19) + "Z";
  ctx.store.touchRecent(cat.id, from.id, to.id, input, now).catch(() => {});
}

// ---------------------------------------------------------------- keys

function key(name) {
  keyFeedback();
  let base = text;
  if (carried) {
    if (name === "neg" && cat.signed) {
      carried = neg(carried);
      changed();
      return;
    }
    base = name === "back" ? asInput(from, carried) : "";
    carried = null;
  }
  const after = press(base, name, { signed: cat.signed, parts: Boolean(from.parts) });
  if (after === text && !carried && base === text) return;
  text = after;
  changed();
}

/** A computer's keyboard on this screen (the preview in a browser, a phone with a keyboard). */
function onKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || document.querySelector("dialog[open]")) return;
  const map = {
    Backspace: "back",
    Delete: "clear",
    Escape: "clear",
    ",": ".",
    ".": ".",
    "-": "neg",
    e: "exp",
    E: "exp",
    " ": "next",
  };
  const name = /^\d$/.test(e.key) ? e.key : map[e.key];
  if (!name) return;
  e.preventDefault();
  key(from.parts && name === "exp" ? "next" : name);
}

function changed() {
  paint();
  saveSoon();
  recentSoon();
}

/** The phone's pause: keep everything at once. */
export function paused() {
  save();
  keepRecent();
}

export function leave() {
  save();
  keepRecent();
  if (listening) document.removeEventListener("keydown", onKeyDown);
  listening = false;
  if (picture) picture.stop();
  picture = null;
  cat = null;
}

// ---------------------------------------------------------------- actions

function swap() {
  keyFeedback();
  const before = measureSides(screenEl);
  const v = convert(value(), from, to);
  const had = typedSomething();
  [from, to] = [to, from];
  carried = had && v ? v : null;
  text = "";
  shownBefore = null;
  typedBefore = "";
  changed();
  playSwap(screenEl, before);
}

/** The one way to change a unit here: the picker of the side whose unit button was tapped. */
async function choose(which) {
  const id = await pickUnit(cat, which === "from" ? from : to, which === "from" ? t("convertFrom") : t("convertTo"));
  const u = id && unitOf(cat.id, id);
  if (!u) return;
  if (which === "from") {
    if (u === to) return swap();
    if (u === from) return;
    from = u;
    carried = null;
    typedBefore = "";
  } else {
    if (u === from) return swap();
    to = u;
  }
  changed();
}

async function openAll() {
  const id = await allUnitsSheet({ cat, from, to, value: value() });
  const u = id && unitOf(cat.id, id);
  if (!u || u === to) return;
  if (u === from) return swap();
  to = u;
  changed();
}

function openInfo() {
  const v = value();
  infoSheet({ unit: to, value: convert(v, from, to), from, typed: v });
}

async function toggleFavorite() {
  const store = ctx.store;
  const known = store.favorite(cat.id, from.id, to.id);
  if (known) {
    const removed = await store.removeFavorite(known.id);
    snack(t("favoriteRemoved"), { label: t("undo"), run: () => store.restoreFavorite(removed) });
  } else {
    if (store.favorites.length >= 40) {
      snack(t("favoritesFull"));
      return;
    }
    const pair = [cat.id, from.id, to.id];
    await store.addFavorite(...pair);
    snack(t("favoriteAdded"), {
      label: t("undo"),
      run: async () => {
        const added = store.favorite(...pair);
        if (added) await store.removeFavorite(added.id);
      },
    });
  }
  paintStar(!known);
}

async function copyResult(e) {
  const target = e && e.currentTarget;
  const shown = formatIn(to, convert(value(), from, to), options());
  const ok = await copyText(shown.copy);
  if (ok) pop(target && target.querySelector(".icon"));
  snack(ok ? t("copied", { value: shown.copy }) : t("copyFailed"));
}

// ---------------------------------------------------------------- drawing

function unitButton(u, which) {
  return h(
    "button",
    {
      type: "button",
      class: "unit-btn",
      "aria-label": t(which === "from" ? "changeFrom" : "changeTo", { unit: unitName(u, ctx.lang) }),
      onClick: () => choose(which),
    },
    h("span", { class: "unit-btn-name", text: unitName(u, ctx.lang) }),
    h("span", { class: "unit-btn-sym", text: u.sym }),
    icon("chevronDown", "unit-btn-chevron"),
  );
}

/** A number's characters as spans, so the last one typed can pop in. */
const chars = (s) => [...String(s)].map((c) => h("span", { class: "ch", text: c }));

function typedNode() {
  if (carried) return h("span", { class: "typed carried" }, formatIn(from, carried, options()).text);
  if (readInput(text, from) === null && !text) {
    return h("span", { class: "typed placeholder" }, "1", h("span", { class: "caret", "aria-hidden": "true" }));
  }
  const shown = typedText(text, from, ctx.numberLocale);
  const caret = h("span", { class: "caret", "aria-hidden": "true" });
  if (from.parts) {
    const [a, b] = shown.parts;
    const [p1, p2] = from.parts;
    if (from.clock) return h("span", { class: "typed" }, chars(a || "0"), b === null ? caret : [":", chars(b), caret]);
    return h(
      "span",
      { class: "typed" },
      chars(a || "0"),
      h("span", { class: "part-sym", text: " " + p1.sym + " " }),
      b === null
        ? [caret, h("span", { class: "part-sym ghost", text: "… " + p2.sym })]
        : [chars(b), caret, h("span", { class: "part-sym", text: " " + p2.sym })],
    );
  }
  return h(
    "span",
    { class: "typed" },
    chars(shown.main || "0"),
    shown.exp !== null ? h("span", { class: "exp", text: " × 10" + shown.exp }) : null,
    caret,
  );
}

function heroRegion(result, shown) {
  const v = value();
  const notes = [];
  if (cat.id === "temperature" && sign(toBase(from, v)) < 0) notes.push(t("belowZero"));
  if (result === null) notes.push(t("endless"));
  const typedLabel = typedSomething()
    ? t("typedValue", {
        value: carried ? formatIn(from, carried, options()).text : text.replace("|", " "),
        unit: from.sym,
      })
    : t("typeValue");
  const about = roundingMatters(to, result, shown);
  return h(
    "section",
    { class: "pair", "aria-label": categoryName(cat, ctx.lang) },
    h(
      "div",
      { class: "side from" },
      h(
        "div",
        { class: "side-main" },
        h(
          "div",
          { class: "side-head" },
          h("span", { class: "side-label", text: t("fromTag") }),
          unitButton(from, "from"),
        ),
        h(
          "div",
          { class: "side-value from-value", role: "group", "aria-label": typedLabel },
          h("span", { class: "fit" }, typedNode()),
        ),
      ),
    ),
    h(
      "div",
      { class: "swap-row" },
      h("span", { class: "swap-line", "aria-hidden": "true" }),
      button(t("swap"), swap, "icon", { iconName: "swap", extraClass: "swap" }),
      h("span", { class: "swap-line", "aria-hidden": "true" }),
    ),
    h(
      "div",
      { class: "side to" },
      h(
        "div",
        { class: "side-main" },
        h("div", { class: "side-head" }, h("span", { class: "side-label", text: t("toTag") }), unitButton(to, "to")),
        h(
          "div",
          { class: "value-row" },
          h(
            "output",
            {
              class: "side-value result-value",
              "aria-label": (about ? t("aboutWord") + " " : "") + t("resultValue", { value: shown.text, unit: to.sym }),
            },
            h(
              "span",
              { class: "fit" },
              about ? h("span", { class: "about-word", text: t("aboutWord") + " " }) : null,
              h("span", { class: "result-digits" }),
            ),
          ),
          button(t("details"), openInfo, "icon", { iconName: "info", extraClass: "info" }),
        ),
      ),
      h(
        "div",
        { class: "result-actions" },
        copyAvailable() && !shown.endless
          ? button(t("copy"), copyResult, "tonal", {
              iconName: "copy",
              extraClass: "copy",
              aria: t("copyValue", { value: shown.text }),
            })
          : null,
        button(t("allUnits"), openAll, "tonal", { iconName: "list", extraClass: "all-units" }),
      ),
    ),
    notes.map((n) => h("p", { class: "pair-note", role: "status", text: n })),
  );
}

function padRegion() {
  const extra = extraKey(cat, from, carried ? "" : text);
  const parts = Boolean(from.parts);
  const second = parts && text.includes("|");
  const k = (name, label, { aria, iconName, extraClass = "", disabled = false } = {}) =>
    h(
      "button",
      {
        type: "button",
        class: "key" + (extraClass ? " " + extraClass : ""),
        "aria-label": aria || null,
        title: aria || null,
        disabled,
        "data-key": name,
        onClick: () => key(name),
      },
      iconName ? icon(iconName) : label,
    );
  const mark = numberSymbols(ctx.numberLocale).decimal;
  const digits = ["7", "8", "9", "4", "5", "6", "1", "2", "3"].map((d) => k(d, d, { extraClass: "k-" + d }));
  let extraNode = null;
  if (extra === "next") {
    const sym = from.parts[1].sym;
    extraNode = k("next", from.clock ? ":" : sym, {
      aria: t("nextPart", { sym }),
      extraClass: "op extra",
      disabled: second,
    });
  } else if (extra === "neg") {
    extraNode = k("neg", "±", { aria: text.includes("e") ? t("expSign") : t("plusMinus"), extraClass: "op extra" });
  } else if (extra === "exp") {
    extraNode = k("exp", "×10ⁿ", { aria: t("powerOfTen"), extraClass: "op extra small" });
  }
  return h(
    "div",
    { class: "pad", role: "group", "aria-label": t("keypad") },
    h(
      "div",
      { class: "keys" + (extraNode ? " has-extra" : "") },
      digits,
      k("0", "0", { extraClass: "k-0" }),
      k(".", mark, { aria: t("decimalMark"), extraClass: "k-dot", disabled: parts && !second }),
      k("back", "", { aria: t("deleteDigit"), iconName: "backspace", extraClass: "op k-back" }),
      k("clear", "C", { aria: t("clearValue"), extraClass: "op k-clear" }),
      extraNode,
    ),
  );
}

function star() {
  const on = Boolean(ctx.store.favorite(cat.id, from.id, to.id));
  return button(on ? t("favoriteRemove") : t("favoriteAdd"), toggleFavorite, "icon", {
    iconName: "star",
    extraClass: "star" + (on ? " on" : ""),
    pressed: on,
  });
}

function paintStar(lit = false) {
  const old = screenEl && screenEl.querySelector(".btn.star");
  if (!old) return;
  const next = star();
  old.replaceWith(next);
  if (lit) pop(next.querySelector(".icon"));
}

/** Draws the pair and the keypad again (after every key) and moves the picture to the new value. */
function paint() {
  if (!screenEl) return;
  const v = value();
  const result = convert(v, from, to);
  const shown = formatIn(to, result, options());
  const hero = heroRegion(result, shown);
  const slots = { hero, pad: padRegion() };
  for (const [name, node] of Object.entries(slots)) {
    const slot = screenEl.querySelector(`[data-region="${name}"]`);
    if (!slot) continue;
    slot.textContent = "";
    slot.appendChild(node);
  }
  const dir = shownBefore && approx(result) < shownBefore.n ? -1 : 1;
  rollText(hero.querySelector(".result-digits"), shown.text, shownBefore ? shownBefore.text : null, {
    dir,
    decimal: numberSymbols(ctx.numberLocale).decimal,
  });
  shownBefore = { text: shown.text, n: approx(result) };
  const typedNow = carried ? "" : text;
  if (typedNow.length > typedBefore.length) popLast(hero.querySelector(".from-value"));
  typedBefore = typedNow;
  if (picture) picture.update(cat, from, to, v, ctx.numberLocale);
  paintStar();
  fitValues();
}

/** Big values shrink to fit their line instead of breaking or running out of the card. */
function fitValues() {
  requestAnimationFrame(() => {
    if (!screenEl) return;
    for (const box of screenEl.querySelectorAll(".side-value")) {
      const inner = box.querySelector(".fit");
      if (!inner) continue;
      inner.style.fontSize = "";
      const room = box.clientWidth - 4;
      const need = inner.scrollWidth;
      if (need > room && room > 0) inner.style.fontSize = Math.max(0.42, room / need) + "em";
    }
  });
}

export function resized() {
  fitValues();
}

export function refresh() {
  paintStar();
}

export function render(route) {
  if (!cat || cat.id !== route.id) {
    if (picture) picture.stop();
    picture = null;
    if (!load(route.id)) {
      return h(
        "div",
        { class: "screen empty" },
        topBar({ title: t("appName"), onBack: () => ctx.back() }),
        h("p", { text: t("somethingWrong") }),
      );
    }
  }
  if (!listening) {
    document.addEventListener("keydown", onKeyDown);
    listening = true;
  }
  hideSnack();
  if (!picture) picture = createPicture();
  shownBefore = null;
  screenEl = h(
    "div",
    { class: "screen convert kind-" + cat.id },
    topBar({ title: categoryName(cat, ctx.lang), onBack: () => ctx.back(), actions: [star()] }),
    h(
      "div",
      { class: "convert-layout" },
      h("div", { class: "convert-main" }, h("div", { class: "convert-hero", "data-region": "hero" }), picture.el),
      h("div", { class: "convert-pad", "data-region": "pad" }),
    ),
  );
  paint();
  return screenEl;
}
