// The one calm screen: the bill on top as a paper receipt coming out of a little printer, with what each person
// pays, then the tip, the people and the rounding as rows of buttons, then how to split it, who owes what, and tax
// and service folded away. Amounts are typed on the app's own number pad, which rises from the bottom for whichever
// amount is tapped; every change shows at once and is kept, so a rotation or a closed app finds the bill as it was.
// When the pad goes down the receipt tears into one strip per person, as long as their share. Every redraw is
// final at once; motion.mjs only animates the way from what was shown before.

import { stepOptions, stepUnits } from "../bill.mjs";
import { compute, fitStep, fitText, MAX_ITEMS, MAX_PEOPLE, newPerson, nextId, personName } from "../draft.mjs";
import { currencyDigits, currencySymbol, decimalMark, formatMoney, formatPercent } from "../format.mjs";
import { icon } from "../icons.mjs";
import { display, fromUnits, hasPlus, press, toUnits } from "../pad.mjs";
import { button, chip, ctx, exitButton, h, hideSnack, snack, t, topBar } from "../ui.mjs";
import { fitAmounts } from "../fit.mjs";
import { changedFrom, nudge, rolling, settle, snapshot } from "../motion.mjs";
import { badge, hueFor, MAX_STRIPS, receiptLine, stripRow, token } from "../receipt.mjs";
import { play } from "../sound.mjs";
import { buzz } from "../haptics.mjs";
import { pickCurrency, saveBill, shareBill } from "./actions.mjs";

let draft = null;
let digits = 2;
let result = null;
let pad = null; // the field the number pad types into: {kind, id}
let regions = {};
let screenEl = null;
let persistTimer = 0;
let edits = 0;
let extrasOpen = false;
let namesOpen = false;
let started = false;
let freshAfterBack = false;
let stamped = false; // the receipt carries a "Saved" stamp until the bill changes

const m = (units) => formatMoney(units, draft.currency, ctx.numberLocale, digits);
const pct = (rate) => formatPercent(rate, ctx.numberLocale);
const mark = () => decimalMark(ctx.numberLocale);

// ---------------------------------------------------------------- the fields the pad types into

/** What the pad needs of a field: its label, its text, how to change it, decimals and whether "+" adds amounts. */
function field(target) {
  if (!target || !draft) return null;
  const money = { decimals: digits, plus: true, whole: 9 };
  const rate = { decimals: 3, plus: false, whole: 4 };
  if (target.kind === "amount") {
    return {
      ...money,
      label: t("billAmount"),
      get: () => draft.amount,
      set: (v) => (draft.amount = v),
      region: "hero",
    };
  }
  if (target.kind === "tip") {
    const isMoney = draft.tipKind === "amount";
    return {
      ...(isMoney ? money : rate),
      label: isMoney ? t("tipAmount") : t("tipPercent"),
      get: () => draft.tipText,
      set: (v) => (draft.tipText = v),
      region: "tip",
      percent: !isMoney,
    };
  }
  if (target.kind === "tax" || target.kind === "service") {
    const kind = target.kind === "tax" ? draft.taxKind : draft.serviceKind;
    const key = target.kind === "tax" ? "taxText" : "serviceText";
    return {
      ...(kind === "percent" ? rate : money),
      label: target.kind === "tax" ? t("taxLabel") : t("serviceLabel"),
      get: () => draft[key],
      set: (v) => (draft[key] = v),
      region: "extras",
      percent: kind === "percent",
    };
  }
  if (target.kind === "person") {
    const i = draft.people.findIndex((p) => p.id === target.id);
    if (i < 0) return null;
    const person = draft.people[i];
    return {
      ...money,
      label: t("amountOf", { name: personName(person, i, t) }),
      get: () => person.amount,
      set: (v) => (person.amount = v),
      region: "split",
    };
  }
  if (target.kind === "item") {
    const k = draft.items.findIndex((it) => it.id === target.id);
    if (k < 0) return null;
    const item = draft.items[k];
    return {
      ...money,
      label: t("priceOf", { name: item.name.trim() || t("itemN", { n: k + 1 }) }),
      get: () => item.price,
      set: (v) => (item.price = v),
      region: "split",
    };
  }
  return null;
}

const same = (a, b) => Boolean(a && b && a.kind === b.kind && (a.id || null) === (b.id || null));

/** Opens the pad on a field (from a tap: Back then closes the pad first). */
function openPad(target) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (!pad && !(history.state && history.state.pad)) {
    history.pushState(
      { ...(history.state || {}), depth: ((history.state && history.state.depth) || 0) + 1, pad: target },
      "",
      location.hash || "#/",
    );
  } else if (history.state && history.state.pad) {
    history.replaceState({ ...history.state, pad: target }, "", location.hash || "#/");
  }
  pad = target;
  hideSnack();
  paintAll();
  requestAnimationFrame(() => {
    const el = screenEl && screenEl.querySelector(".editing");
    if (el) el.scrollIntoView({ block: "nearest" });
  });
}

/** Closes the pad: one step back when it has a history entry of its own. */
function closePad() {
  if (!pad) return;
  if (history.state && history.state.pad) {
    history.back();
    return;
  }
  pad = null;
  paintAll();
}

/** The phone's Back reached this screen's own history entry: the pad follows it. */
export function popped() {
  if (freshAfterBack) {
    freshAfterBack = false;
    fresh();
    return;
  }
  const wanted = (history.state && history.state.pad) || null;
  if (!wanted && pad) {
    pad = null;
    paintAll();
  } else if (wanted && !same(wanted, pad)) {
    pad = wanted;
    paintAll();
  }
}

function key(name) {
  const f = field(pad);
  if (!f) return;
  if (name === "done") {
    closePad();
    return;
  }
  const before = f.get();
  // A field opened with a value standing in it: the first digit or mark starts it anew.
  const start = pad.fresh && !["back", "clear", "+"].includes(name) ? "" : before;
  if (pad.fresh) pad = { ...pad, fresh: false };
  const after = press(start, name, f);
  if (after === before) return;
  f.set(after);
  changed(f.region);
}

/** A key of a computer's keyboard while the pad is open (the preview in a browser, a phone with a keyboard). */
function onKeyDown(e) {
  if (!pad || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || document.querySelector("dialog[open]")) return;
  const map = { Backspace: "back", Delete: "clear", Enter: "done", Escape: "done", ",": ".", ".": ".", "+": "+" };
  const name = /^\d$/.test(e.key) ? e.key : map[e.key];
  if (!name) return;
  e.preventDefault();
  key(name);
}

// ---------------------------------------------------------------- changes

/** Works the bill out again, redraws the named regions and what always follows (the result), and keeps it. */
function changed(...names) {
  stamped = false;
  result = compute(draft, digits);
  paint("hero", "owes", ...names);
  persistSoon();
}

/** The same while a name is typed: the name's own field is left alone so the keyboard stays. */
function typed() {
  result = compute(draft, digits);
  paint("hero", "owes");
  persistSoon();
}

function persistSoon() {
  edits++;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persist, 250);
}

/** Keeps the bill and remembers the last tip, rounding, currency and number of people for the next bill. */
async function persist(final = false) {
  clearTimeout(persistTimer);
  if (!draft) return true;
  const store = ctx.store;
  const revision = edits;
  const writing = store.saveDraft(draft);
  const s = store.settings;
  const patch = {};
  const tipNow = !draft.tipCustom ? draft.tipRate : draft.tipKind === "percent" ? toUnits(draft.tipText, 3) : null;
  if (tipNow !== null && tipNow !== s.tip) patch.tip = tipNow;
  if (draft.rounding !== s.rounding) patch.rounding = draft.rounding;
  if (draft.step !== s.step) patch.step = draft.step;
  if (draft.tipOn !== s.tipOn) patch.tipOn = draft.tipOn;
  if (draft.currency !== s.currency) patch.currency = draft.currency;
  if (draft.people.length !== s.people && draft.people.length <= 12) patch.people = draft.people.length;
  try {
    if (Object.keys(patch).length) await store.saveSettings(patch);
    else if (final && store.live) await store.writeSettings();
    return (await writing) && revision === edits;
  } catch {
    return false;
  }
}

export function paused() {
  persist();
}

// ---------------------------------------------------------------- drawing

export function render() {
  draft = ctx.store.draft;
  digits = currencyDigits(draft.currency);
  draft.step = fitStep(draft.step, digits);
  pad = (history.state && history.state.pad) || null;
  if (!started) {
    started = true;
    // The first look at an empty bill: the pad is already up for its amount.
    if (!draft.amount && !pad && !draft.items.some((it) => it.price) && !draft.people.some((p) => p.amount)) {
      pad = { kind: "amount", auto: true };
    }
    document.addEventListener("keydown", onKeyDown);
  }
  if (pad && !field(pad)) pad = null;
  result = compute(draft, digits);
  regions = {};
  // Each region is the frame its keyed pieces are measured in, so a region pushed down by the one above stays still.
  const region = (name, tag = "div") => (regions[name] = h(tag, { class: "region region-" + name, "data-frame": "" }));
  screenEl = h(
    "div",
    { class: "screen calc" },
    topBar({
      title: t("appName"),
      titleClass: "app-title",
      actions: [
        button(t("newBill"), () => fresh(), "icon", { iconName: "fresh" }),
        button(t("history"), () => ctx.go("#/history"), "icon", { iconName: "history" }),
        button(t("settings"), () => ctx.go("#/settings"), "icon", { iconName: "settings" }),
        exitButton(() => persist(true)),
      ],
    }),
    region("hero", "section"),
    region("tip", "section"),
    region("people", "section"),
    region("round", "section"),
    region("split", "section"),
    region("owes", "section"),
    region("extras", "section"),
    h("div", { class: "pad-space" }),
    region("dock"),
  );
  paintAll();
  // Once the screen is on the page: the receipt prints, the strips tear and the tokens arrive. Not when the app
  // opens: the bill it left is simply there, at once.
  const shown = screenEl;
  if (!ctx.opening) requestAnimationFrame(() => settle(shown, new Map()));
  return screenEl;
}

/** Redraws after the store changed underneath (a remembered name added, settings changed elsewhere). */
export function refresh() {
  if (!screenEl || !screenEl.isConnected) return;
  const replaced = ctx.store.draft !== draft;
  if (replaced) {
    draft = ctx.store.draft;
    digits = currencyDigits(draft.currency);
    draft.step = fitStep(draft.step, digits);
    result = compute(draft, digits);
  }
  const typing = document.activeElement && document.activeElement.tagName === "INPUT";
  if (typing) paint("hero", "owes");
  else if (replaced) paintAll();
  // The same bill, kept in the store a moment after a key press: the pad's keys stay where the finger is.
  else paint("hero", "tip", "people", "round", "split", "owes", "extras");
}

function paintAll() {
  paint("hero", "tip", "people", "round", "split", "owes", "extras", "dock");
}

const DRAW = {
  hero: heroRegion,
  tip: tipRegion,
  people: peopleRegion,
  round: roundRegion,
  split: splitRegion,
  owes: owesRegion,
  extras: extrasRegion,
  dock: dockRegion,
};

function paint(...names) {
  const before = snapshot(screenEl);
  for (const name of new Set(names)) {
    const box = regions[name];
    if (!box) continue;
    box.textContent = "";
    const content = DRAW[name]();
    if (content) box.append(...[content].flat(Infinity).filter(Boolean));
  }
  // A key press redraws its field's region but not the pad (its keys stay under the finger), so the pad's own line
  // is brought up to date here, whichever field it types into.
  if (pad && !names.includes("dock")) updatePadLine();
  if (screenEl) {
    screenEl.classList.toggle("pad-on", Boolean(pad));
    fitAmounts(screenEl);
    settle(screenEl, before);
  }
  if (names.includes("dock")) requestAnimationFrame(measureDock);
}

/** The pad's height, so the end of the screen can be scrolled clear of it. */
function measureDock() {
  const dock = screenEl && screenEl.querySelector(".pad");
  const landscape = window.matchMedia && window.matchMedia("(orientation: landscape) and (max-height: 34rem)").matches;
  const height = dock && !landscape ? Math.ceil(dock.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty("--dock-h", height + "px");
}

/** The window changed size: the pad's room again (the app fits the amounts of every screen). */
export function resized() {
  measureDock();
}

export function leave() {
  persist();
  document.documentElement.style.setProperty("--dock-h", "0px");
}

// ---------------------------------------------------------------- the bill and the result

function amountButton(text, target, label, extraClass = "") {
  const editing = same(pad, target);
  return h(
    "button",
    {
      type: "button",
      class: "field" + (editing ? " editing" : "") + (extraClass ? " " + extraClass : ""),
      "aria-label": label,
      onClick: () => (editing ? null : openPad(target)),
    },
    h("span", { class: "field-text", text }),
    editing ? h("span", { class: "caret", "aria-hidden": "true" }) : null,
  );
}

/** A field's text: what is typed while the pad is on it, else the amount formatted, else a hint. */
function fieldText(text, { percent = false, hint = "" } = {}) {
  const units = toUnits(text, percent ? 3 : digits);
  if (units === null) return hint;
  if (percent) return pct(units);
  return m(units);
}

function heroRegion() {
  const target = { kind: "amount" };
  const editing = same(pad, target);
  const units = toUnits(draft.amount, digits);
  // Split by amounts or items without a bill amount: the bill is what the parts add up to.
  const shownUnits = units || result.amount;
  const amountText = editing ? display(draft.amount, mark()) || "0" : m(shownUnits || 0);
  const amount = h(
    "button",
    {
      type: "button",
      class: "hero-amount fit" + (editing ? " editing" : "") + (shownUnits ? "" : " blank"),
      "aria-label": t("billAmountIs", { amount: units ? m(units) : t("nothingYet") }),
      onClick: () => (editing ? null : openPad(target)),
    },
    h(
      "span",
      { class: "hero-amount-text fit-in ticker" },
      rolling("hero-amount", amountText, { align: editing ? "left" : "right" }),
    ),
    editing ? h("span", { class: "caret", "aria-hidden": "true" }) : null,
  );
  const currency = h(
    "button",
    {
      type: "button",
      class: "currency-chip",
      "aria-label": t("currencyIs", { currency: draft.currency }),
      onClick: changeCurrency,
    },
    h("span", { class: "currency-symbol", text: currencySymbol(draft.currency, ctx.numberLocale) }),
    h("span", { text: draft.currency }),
    icon("chevronDown"),
  );
  const paper = [
    h("h2", { class: "hero-label receipt-head", text: t("bill") }),
    h("div", { class: "amount-row" }, amount, currency),
  ];
  if (editing && hasPlus(draft.amount) && units) paper.push(h("p", { class: "hero-sum", text: "= " + m(units) }));
  paper.push(receiptLines());
  paper.push(h("div", { class: "hero-result", "aria-live": "polite" }, resultLines()));
  if (stamped && result.amount) {
    paper.push(
      h("span", {
        class: "stamp",
        "aria-hidden": "true",
        "data-flip": "stamp",
        "data-enter": "stamp",
        "data-sound": "stamp",
        text: t("savedStamp"),
      }),
    );
  }
  const parts = [
    h("div", { class: "printer", "aria-hidden": "true" }),
    h(
      "div",
      { class: "receipt-wrap" },
      h(
        "div",
        {
          class: "receipt paper",
          "data-pulse": changedFrom("paper", draft.amount + "|" + result.total) ? "feed" : null,
        },
        paper,
      ),
    ),
  ];
  if (!pad && result.amount) {
    parts.push(stripsOf());
    parts.push(
      h(
        "div",
        { class: "hero-actions" },
        button(t("showTable"), () => ctx.go("#/table"), "filled", { iconName: "table" }),
        button(t("share"), () => shareBill(draft, result), "tonal", { iconName: "share" }),
        button(
          t("save"),
          async () => {
            if (!(await saveBill(draft, result))) return;
            stamped = true;
            paint("hero");
          },
          "tonal",
          { iconName: "save" },
        ),
      ),
    );
  }
  return h("div", { class: "hero" + (pad ? " printing" : "") }, parts);
}

/** The tip chosen, in thousandths of a percent, or null for a tip typed as an amount (or not typed yet). */
function chosenTipRate() {
  if (!draft.tipCustom) return draft.tipRate;
  return draft.tipKind === "percent" ? toUnits(draft.tipText, 3) : null;
}

/**
 * The receipt's printed lines: tax and service when there are any, the tip as a strip of its own (fed in again
 * whenever another tip is chosen), the rounding and the total; before an amount, a printed hint.
 */
function receiptLines() {
  const r = result;
  if (!r.amount) return h("p", { class: "receipt-hint", text: t("startHint") });
  const lines = [];
  let k = 0;
  const next = () => 110 * k++;
  if (r.tax)
    lines.push(receiptLine(r.taxAdded ? t("lineTaxAdded") : t("lineTaxIn"), m(r.tax), { key: "tax", delay: next() }));
  if (r.service) lines.push(receiptLine(t("lineService"), m(r.service), { key: "service", delay: next() }));
  const rate = chosenTipRate();
  const choice = draft.tipCustom ? draft.tipKind + ":" + draft.tipText : String(draft.tipRate);
  lines.push(
    h(
      "div",
      {
        class: "rline tip-strip",
        "data-flip": "tipstrip:" + choice,
        "data-enter": "feed",
        "data-delay": String(next()),
      },
      h("dt", { class: "rline-label", text: rate === null ? t("lineTip") : t("lineTipRate", { rate: pct(rate) }) }),
      h("dd", { class: "rline-amount ticker" }, rolling("line:tip", m(r.tip))),
    ),
  );
  if (r.roundingExtra > 0)
    lines.push(receiptLine(t("lineRounding"), "+" + m(r.roundingExtra), { key: "round", delay: next() }));
  lines.push(receiptLine(t("lineTotal"), m(r.total), { key: "total", cls: "total", delay: next() }));
  // With rounding (and the pad down), the tip the bill really comes to, as the line under the total says it.
  const fine =
    r.roundingExtra > 0 && !pad
      ? h(
          "p",
          { class: "fine-print" },
          r.effectiveTipRate === null
            ? t("tipIs", { amount: m(r.effectiveTip) })
            : t("tipWithRate", {
                amount: m(r.effectiveTip),
                rate: formatPercent(r.effectiveTipRate, ctx.numberLocale, 1),
              }),
          " · ",
          t("roundingAdds", { amount: m(r.roundingExtra) }),
        )
      : null;
  return [h("dl", { class: "rlines" }, lines), fine];
}

/** The strips the bill tears into, one per person (up to twelve; a larger table reads its list below). */
function stripsOf() {
  const r = result;
  if (draft.people.length > MAX_STRIPS || r.parts.length !== draft.people.length) return null;
  const rows = r.parts.map((p, i) => {
    const person = draft.people[i];
    return {
      id: person.id,
      name: personName(person, i, t),
      named: Boolean(person.name.trim()),
      badge: badge(person, i),
      hue: hueFor(person, i),
      pays: p.pays,
      extra: p.extra,
      text: m(p.pays),
    };
  });
  return stripRow(rows, { scope: "", label: t("eachPart"), extraLabel: t("pennyMore") });
}

function resultLines() {
  const r = result;
  if (!r.amount) return null;
  const even = r.split === "even";
  let big;
  let label;
  let sub = null;
  if (even) {
    label = t("eachPays");
    big = m(r.low);
    if (r.high !== r.low) {
      const count = r.parts.filter((p) => p.pays === r.high).length;
      sub = t("someMore", { count, amount: m(r.high) });
    }
  } else {
    label = t("perPerson");
    big = r.low === r.high ? m(r.low) : m(r.low) + " – " + m(r.high);
  }
  const landed = changedFrom("each", big) ? "land" : null;
  return [
    h("p", { class: "hero-label each-label", text: label }),
    r.low === r.high || even
      ? h(
          "p",
          { class: "hero-each fit", "data-pulse": landed },
          h("span", { class: "fit-in ticker" }, rolling("each", big)),
        )
      : h("p", { class: "hero-each range", "data-pulse": landed, text: big }),
    sub ? h("p", { class: "hero-sub", text: sub }) : null,
  ];
}

async function changeCurrency() {
  const code = await pickCurrency(draft.currency);
  if (!code || code === draft.currency) return;
  draft.currency = code;
  digits = currencyDigits(code);
  draft.step = fitStep(draft.step, digits);
  const fit = (text) => fitText(text, digits);
  draft.amount = fit(draft.amount);
  if (draft.tipKind === "amount") draft.tipText = fit(draft.tipText);
  if (draft.taxKind === "amount") draft.taxText = fit(draft.taxText);
  if (draft.serviceKind === "amount") draft.serviceText = fit(draft.serviceText);
  for (const p of draft.people) p.amount = fit(p.amount);
  for (const it of draft.items) it.price = fit(it.price);
  result = compute(draft, digits);
  paintAll();
  persistSoon();
}

// ---------------------------------------------------------------- tip, people, rounding

function head(title, value, { id } = {}) {
  return h(
    "div",
    { class: "row-head" },
    h("h2", { class: "row-title", id, text: title }),
    value ? h("span", { class: "row-value", text: value }) : null,
  );
}

function tipRegion() {
  const presets = ctx.store.settings.presets || [0, 5000, 10000, 15000];
  const chips = presets.map((rate) =>
    chip(pct(rate), !draft.tipCustom && draft.tipRate === rate, () => {
      if (draft.tipCustom || draft.tipRate !== rate) play("print");
      draft.tipCustom = false;
      draft.tipKind = "percent";
      draft.tipRate = rate;
      if (pad && pad.kind === "tip") closePad();
      changed("tip");
    }),
  );
  const customValue = draft.tipCustom
    ? fieldText(draft.tipText, { percent: draft.tipKind === "percent", hint: "" })
    : "";
  chips.push(
    chip(
      customValue || t("custom"),
      draft.tipCustom,
      () => {
        // The tip so far stands in the field; the first key typed replaces it, as a selected value would.
        let fresh = false;
        if (!draft.tipCustom) {
          draft.tipCustom = true;
          if (!draft.tipText) {
            draft.tipText = draft.tipKind === "percent" ? fromUnits(draft.tipRate, 3, { trim: true }) : "";
            fresh = true;
          }
        }
        changed("tip");
        openPad({ kind: "tip", fresh });
      },
      { label: draft.tipCustom ? t("customTipIs", { value: customValue || t("nothingYet") }) : t("customTip") },
    ),
  );
  bumpChosen(chips, "tip", draft.tipCustom ? "custom" : String(draft.tipRate));
  const parts = [
    head(t("tip"), result.amount ? m(result.tip) : "", { id: "tip-title" }),
    h("div", { class: "chips", role: "group", "aria-labelledby": "tip-title" }, chips),
  ];
  if (draft.tipCustom) {
    const switchKind = (kind) => {
      if (draft.tipKind === kind) return;
      draft.tipKind = kind;
      draft.tipText = "";
      changed("tip");
      openPad({ kind: "tip" });
    };
    parts.push(
      h(
        "div",
        { class: "custom-row" },
        amountButton(
          fieldText(draft.tipText, { percent: draft.tipKind === "percent", hint: t("typeIt") }),
          { kind: "tip" },
          t("customTipIs", {
            value: fieldText(draft.tipText, { percent: draft.tipKind === "percent", hint: t("nothingYet") }),
          }),
        ),
        h(
          "div",
          { class: "segmented", role: "group", "aria-label": t("tipAs") },
          chip("%", draft.tipKind === "percent", () => switchKind("percent"), { label: t("tipAsPercent") }),
          chip(
            currencySymbol(draft.currency, ctx.numberLocale),
            draft.tipKind === "amount",
            () => switchKind("amount"),
            {
              label: t("tipAsAmount"),
            },
          ),
        ),
      ),
    );
  }
  return parts;
}

/** The chip just chosen in a row answers the tap with a little bounce (once, not on every redraw). */
function bumpChosen(chips, row, choice) {
  if (!changedFrom("chip:" + row, choice)) return;
  const on = chips.find((c) => c.classList.contains("on"));
  if (on) on.setAttribute("data-pulse", "bump");
}

const STACK = 6;

function peopleRegion() {
  const n = draft.people.length;
  return h(
    "div",
    { class: "row-head people-row" },
    h("h2", { class: "row-title", text: t("people") }),
    h(
      "span",
      { class: "token-stack", "aria-hidden": "true", "data-frame": "" },
      draft.people
        .slice(0, STACK)
        .map((p, i) => token(badge(p, i), hueFor(p, i), { size: "mini", key: "ptok:" + p.id })),
      n > STACK ? h("span", { class: "token mini more", text: "+" + (n - STACK) }) : null,
    ),
    h(
      "div",
      { class: "stepper" },
      button(t("fewerPeople"), removeLast, "icon", { iconName: "minus", disabled: n <= 1, extraClass: "step-btn" }),
      h(
        "output",
        {
          class: "count ticker",
          "aria-live": "polite",
          "aria-label": t("peopleCount", { count: n }),
        },
        rolling("count", String(n)),
      ),
      button(t("morePeople"), addPerson, "icon", {
        iconName: "plus",
        disabled: n >= MAX_PEOPLE,
        extraClass: "step-btn",
      }),
    ),
  );
}

function addPerson(name = "") {
  if (draft.people.length >= MAX_PEOPLE) return;
  draft.people.push(newPerson(draft.people, typeof name === "string" ? name : ""));
  play("pop", { pitch: 1 + (draft.people.length % 6) * 0.08 });
  changed("people", "split");
}

/** The minus button: the last person goes; when they had a name, an amount or dishes, Undo brings them back. */
function removeLast() {
  if (draft.people.length <= 1) return;
  removePerson(draft.people[draft.people.length - 1].id);
}

function removePerson(id) {
  const at = draft.people.findIndex((p) => p.id === id);
  if (at < 0 || draft.people.length <= 1) return;
  const person = draft.people[at];
  const ticked = draft.items.filter((it) => it.who.includes(id)).map((it) => it.id);
  const wasPayer = draft.payer === id;
  draft.people.splice(at, 1);
  for (const it of draft.items) it.who = it.who.filter((w) => w !== id);
  if (wasPayer) draft.payer = null;
  if (pad && pad.kind === "person" && pad.id === id) closePad();
  changed("people", "split");
  if (person.name.trim() || person.amount || ticked.length || wasPayer) {
    snack(t("personRemoved", { name: personName(person, at, t) }), {
      label: t("undo"),
      run: () => {
        if (draft.people.length >= MAX_PEOPLE) return;
        draft.people.splice(at, 0, person);
        for (const it of draft.items) if (ticked.includes(it.id) && !it.who.includes(id)) it.who.push(id);
        if (wasPayer) draft.payer = id;
        changed("people", "split");
      },
    });
  }
}

function stepLabel(step) {
  const units = stepUnits(step, digits);
  const base = 10 ** digits;
  return units % base === 0 ? formatMoney(units / base, draft.currency, ctx.numberLocale, 0) : m(units);
}

function roundRegion() {
  const modes = [
    ["none", t("roundNone")],
    ["each", t("roundEach")],
    ["total", t("roundTotal")],
  ];
  const parts = [
    head(t("rounding"), result.roundingExtra > 0 ? "+" + m(result.roundingExtra) : "", { id: "round-title" }),
    h(
      "div",
      { class: "chips", role: "group", "aria-labelledby": "round-title" },
      bumped(
        "round",
        draft.rounding,
        modes.map(([mode, label]) =>
          chip(label, draft.rounding === mode, () => {
            if (draft.rounding !== mode) play("key", { pitch: 0.9 });
            draft.rounding = mode;
            changed("round");
          }),
        ),
      ),
    ),
  ];
  if (draft.rounding !== "none") {
    parts.push(
      h(
        "div",
        { class: "chips steps", role: "group", "aria-label": t("roundTo") },
        h("span", { class: "chips-lead", text: t("roundTo") }),
        stepOptions(digits).map((step) =>
          chip(
            stepLabel(step),
            draft.step === step,
            () => {
              if (draft.step !== step) play("key", { pitch: 1.1 });
              draft.step = step;
              changed("round");
            },
            { label: t("roundToStep", { step: stepLabel(step) }) },
          ),
        ),
      ),
    );
  }
  return parts;
}

// ---------------------------------------------------------------- the split

function splitRegion() {
  const ways = [
    ["even", t("splitEven")],
    ["shares", t("splitShares")],
    ["amounts", t("splitAmounts")],
    ["items", t("splitItems")],
  ];
  const parts = [
    head(t("split"), "", { id: "split-title" }),
    h(
      "div",
      { class: "chips", role: "group", "aria-labelledby": "split-title" },
      bumped(
        "split",
        draft.split,
        ways.map(([way, label]) =>
          chip(label, draft.split === way, () => {
            if (draft.split !== way) play("key");
            draft.split = way;
            if (way === "items" && !draft.items.length)
              draft.items.push({ id: nextId("i", draft.items), name: "", price: "", who: [] });
            if (pad && (pad.kind === "person" || pad.kind === "item")) closePad();
            changed("split");
          }),
        ),
      ),
    ),
    h("p", { class: "help", text: t("help_" + draft.split) }),
  ];
  const named = draft.people.some((p) => p.name.trim());
  if (draft.split === "even") {
    const details = h(
      "details",
      { class: "names", open: namesOpen || named ? true : null, onToggle: (e) => (namesOpen = e.target.open) },
      h("summary", { class: "names-summary" }, h("span", { text: t("addNames") }), icon("chevronDown", "chevron")),
      peopleList(),
    );
    parts.push(details);
  } else {
    parts.push(peopleList());
  }
  if (draft.split === "items") parts.push(itemsList());
  return parts;
}

function peopleList() {
  const list = h("ul", { class: "people-list", "aria-label": t("people") }, draft.people.map(personRow));
  const suggestions = ctx.store.suggestions(draft.people.map((p) => p.name)).slice(0, 8);
  return [
    list,
    h(
      "div",
      { class: "list-actions" },
      button(t("addPerson"), () => addPerson(), "outlined", {
        iconName: "plus",
        disabled: draft.people.length >= MAX_PEOPLE,
      }),
    ),
    suggestions.length
      ? h(
          "div",
          { class: "suggest" },
          h("p", { class: "help", text: t("tapToAdd") }),
          h(
            "div",
            { class: "chips" },
            suggestions.map((name) => chip(name, false, () => addNamed(name), { label: t("addName", { name }) })),
          ),
        )
      : null,
  ];
}

/** The chips of a row, the chosen one marked to bounce when the choice just changed. */
function bumped(row, choice, chips) {
  bumpChosen(chips, row, choice);
  return chips;
}

/** A remembered name goes to the first person without a name, or a new person when everyone has one. */
function addNamed(name) {
  const free = draft.people.find((p) => !p.name.trim());
  if (free) {
    free.name = name;
    changed("split", "people");
  } else addPerson(name);
}

function personRow(person, i) {
  const part = result.parts[i];
  const name = personName(person, i, t);
  const input = h("input", {
    type: "text",
    class: "name-input",
    value: person.name,
    placeholder: t("personN", { n: i + 1 }),
    "aria-label": t("nameOfPerson", { n: i + 1 }),
    maxlength: "40",
    autocomplete: "off",
    autocapitalize: "words",
    spellcheck: "false",
    enterkeyhint: "done",
    onInput: (e) => {
      person.name = e.target.value;
      typed();
    },
    onChange: () => changed("split"),
    onKeydown: (e) => {
      if (e.key === "Enter") e.target.blur();
    },
  });
  let control = null;
  if (draft.split === "shares") {
    control = h(
      "div",
      { class: "stepper small" },
      button(
        t("fewerShares", { name }),
        () => {
          person.shares = Math.max(0, person.shares - 1);
          changed("split");
        },
        "icon",
        { iconName: "minus", disabled: person.shares <= 0, extraClass: "step-btn" },
      ),
      h("output", {
        class: "count",
        "aria-label": t("sharesOf", { name, count: person.shares }),
        text: String(person.shares),
      }),
      button(
        t("moreShares", { name }),
        () => {
          person.shares = Math.min(1000, person.shares + 1);
          changed("split");
        },
        "icon",
        { iconName: "plus", extraClass: "step-btn" },
      ),
    );
  } else if (draft.split === "amounts") {
    const text = fieldText(person.amount, { hint: t("sharesRest") });
    control = amountButton(
      text,
      { kind: "person", id: person.id },
      t("amountOfIs", { name, amount: text }),
      person.amount ? "" : "hint",
    );
  }
  return h(
    "li",
    { class: "person", "data-flip": "prow:" + person.id, "data-enter": "rise" },
    token(badge(person, i), hueFor(person, i)),
    h(
      "div",
      { class: "person-main" },
      input,
      result.amount && part
        ? h("span", { class: "person-pays", text: t("paysAmount", { amount: m(part.pays) }) })
        : null,
    ),
    control,
    button(t("removePersonNamed", { name }), () => removePerson(person.id), "icon", {
      iconName: "close",
      disabled: draft.people.length <= 1,
      extraClass: "remove",
    }),
  );
}

function itemsList() {
  const cards = draft.items.map((item, k) => itemCard(item, k));
  const r = result;
  const notes = [];
  if (r.itemsSum > 0) {
    notes.push(h("p", { class: "help", text: t("itemsAddUp", { amount: m(r.itemsSum) }) }));
  }
  return [
    h("ul", { class: "items", "aria-label": t("items") }, cards),
    h(
      "div",
      { class: "list-actions" },
      button(t("addItem"), addItem, "outlined", { iconName: "plus", disabled: draft.items.length >= MAX_ITEMS }),
    ),
    notes,
  ];
}

function addItem() {
  if (draft.items.length >= MAX_ITEMS) return;
  const item = { id: nextId("i", draft.items), name: "", price: "", who: [] };
  draft.items.push(item);
  changed("split");
  openPad({ kind: "item", id: item.id });
}

function itemCard(item, k) {
  const label = item.name.trim() || t("itemN", { n: k + 1 });
  const price = fieldText(item.price, { hint: t("price") });
  const nameInput = h("input", {
    type: "text",
    class: "name-input",
    value: item.name,
    placeholder: t("itemN", { n: k + 1 }),
    "aria-label": t("nameOfItem", { n: k + 1 }),
    maxlength: "60",
    autocomplete: "off",
    autocapitalize: "sentences",
    enterkeyhint: "done",
    onInput: (e) => {
      item.name = e.target.value;
      persistSoon();
    },
    onChange: () => changed("split"),
    onKeydown: (e) => {
      if (e.key === "Enter") e.target.blur();
    },
  });
  const who = draft.people.map((p, i) => {
    const name = personName(p, i, t);
    return chip(
      name,
      item.who.includes(p.id),
      () => {
        play("key", { pitch: item.who.includes(p.id) ? 0.85 : 1.15 });
        item.who = item.who.includes(p.id) ? item.who.filter((w) => w !== p.id) : [...item.who, p.id];
        changed("split");
      },
      { label: t("hadIt", { name, item: label }) },
    );
  });
  const units = toUnits(item.price, digits) || 0;
  const sharedBy = item.who.length || draft.people.length;
  // The dish as a bar cut into one piece per person who had it (everyone, faintly, while nobody is ticked).
  const sharers = draft.people.map((p, i) => [p, i]).filter(([p]) => !item.who.length || item.who.includes(p.id));
  const bar = h(
    "div",
    { class: "share-bar" + (item.who.length ? "" : " everyone"), "aria-hidden": "true", "data-frame": "" },
    sharers.map(([p, i]) =>
      h(
        "span",
        {
          class: "share-seg",
          style: "--hue:" + hueFor(p, i),
          "data-flip": `seg:${item.id}:${p.id}`,
          "data-size": "w",
          "data-enter": "grow",
        },
        h("span", { class: "share-seg-text", text: badge(p, i) }),
      ),
    ),
  );
  return h(
    "li",
    { class: "item" },
    h(
      "div",
      { class: "item-top" },
      nameInput,
      amountButton(
        price,
        { kind: "item", id: item.id },
        t("priceOfIs", { name: label, amount: price }),
        item.price ? "" : "hint",
      ),
      button(t("removeItemNamed", { name: label }), () => removeItem(item.id), "icon", {
        iconName: "close",
        extraClass: "remove",
      }),
    ),
    h("div", { class: "chips who", role: "group", "aria-label": t("whoHad", { item: label }) }, who),
    bar,
    h(
      "p",
      { class: "help" },
      item.who.length
        ? units && sharedBy > 1
          ? t("eachOfThem", { count: sharedBy, amount: m(Math.round(units / sharedBy)) })
          : ""
        : t("everyoneShares"),
    ),
  );
}

function removeItem(id) {
  const at = draft.items.findIndex((it) => it.id === id);
  if (at < 0) return;
  const [item] = draft.items.splice(at, 1);
  if (pad && pad.kind === "item" && pad.id === id) closePad();
  changed("split");
  if (item.price || item.name.trim()) {
    snack(t("itemRemoved", { name: item.name.trim() || t("itemN", { n: at + 1 }) }), {
      label: t("undo"),
      run: () => {
        draft.items.splice(at, 0, item);
        changed("split");
      },
    });
  }
}

// ---------------------------------------------------------------- who owes what

function noteText(note) {
  const amount = note.by ? m(note.by) : "";
  return t("note_" + note.kind, { amount });
}

function owesRegion() {
  const r = result;
  if (!r.amount) return null;
  const named = draft.people.some((p) => p.name.trim());
  const showRows = r.split !== "even" || named || draft.payer || r.extraCount > 0;
  const parts = [
    h(
      "div",
      { class: "row-head" },
      h("h2", { class: "row-title", id: "owes-title", text: t("whoOwes") }),
      button(t("showTable"), () => ctx.go("#/table"), "text", { iconName: "table", extraClass: "compact" }),
    ),
  ];
  for (const note of r.notes)
    parts.push(h("p", { class: "note", role: "status" }, icon("info"), h("span", { text: noteText(note) })));
  const payerIndex = draft.people.findIndex((p) => p.id === draft.payer);
  if (showRows) {
    const rows = [];
    if (payerIndex >= 0) {
      const payerName = personName(draft.people[payerIndex], payerIndex, t);
      parts.push(h("p", { class: "owes-lead", text: t("paidAll", { name: payerName, amount: m(r.total) }) }));
      const payer = draft.people[payerIndex];
      r.parts.forEach((p, i) => {
        if (i === payerIndex) return;
        const person = draft.people[i];
        const name = personName(person, i, t);
        rows.push(
          h(
            "li",
            { class: "owes-row", "data-flip": "owe:" + person.id, "data-enter": "rise" },
            token(badge(person, i), hueFor(person, i), { size: "small" }),
            h(
              "span",
              { class: "owes-name" },
              h("span", { text: name }),
              h("span", { class: "owes-flow", "aria-hidden": "true" }, icon("arrow", "owes-arrow")),
              token(badge(payer, payerIndex), hueFor(payer, payerIndex), { size: "tiny" }),
              h("span", { text: payerName }),
            ),
            h("span", { class: "owes-amount ticker" }, rolling("owe:" + person.id, m(p.pays))),
          ),
        );
      });
      rows.push(
        h(
          "li",
          { class: "owes-row own" },
          h("span", { class: "owes-name", text: t("ownShare", { name: payerName }) }),
          h("span", { class: "owes-amount", text: m(r.parts[payerIndex].pays) }),
        ),
      );
    } else {
      r.parts.forEach((p, i) => {
        const person = draft.people[i];
        const name = personName(person, i, t);
        rows.push(
          h(
            "li",
            { class: "owes-row", "data-flip": "owe:" + person.id, "data-enter": "rise" },
            token(badge(person, i), hueFor(person, i), { size: "small" }),
            h(
              "span",
              { class: "owes-name" },
              h("span", { text: name }),
              p.extra
                ? h("span", { class: "penny", title: t("pennyMore"), "aria-label": t("pennyMore"), text: "+" + m(1) })
                : null,
            ),
            h("span", { class: "owes-amount ticker" }, rolling("owe:" + person.id, m(p.pays))),
          ),
        );
      });
    }
    parts.push(h("ul", { class: "owes-list", "aria-labelledby": "owes-title" }, rows));
  }
  if (r.extraCount > 0) {
    parts.push(h("p", { class: "help", text: t("penniesNote", { count: r.extraCount, unit: m(1) }) }));
  }
  if (payerIndex >= 0)
    parts.push(
      h("p", {
        class: "owes-back",
        text: t("owedBack", { name: personName(draft.people[payerIndex], payerIndex, t), amount: m(r.owedToPayer) }),
      }),
    );
  parts.push(
    h("p", { class: "chips-lead", id: "payer-title", text: t("whoPaid") }),
    h(
      "div",
      { class: "chips", role: "group", "aria-labelledby": "payer-title" },
      chip(t("nobodyYet"), !draft.payer, () => {
        if (draft.payer) play("key", { pitch: 0.9 });
        draft.payer = null;
        changed();
      }),
      draft.people.map((p, i) =>
        chip(
          personName(p, i, t),
          draft.payer === p.id,
          () => {
            if (draft.payer !== p.id) play("coin");
            draft.payer = p.id;
            changed();
          },
          { label: t("paidBy", { name: personName(p, i, t) }) },
        ),
      ),
    ),
  );
  return h("div", { class: "owes card" }, parts);
}

// ---------------------------------------------------------------- tax, service and the lines of the bill

function kindChips(which) {
  const kindKey = which === "tax" ? "taxKind" : "serviceKind";
  const textKey = which === "tax" ? "taxText" : "serviceText";
  const set = (kind) => {
    if (draft[kindKey] === kind) return;
    draft[kindKey] = kind;
    draft[textKey] = "";
    changed("extras");
    if (kind === "none") {
      if (pad && pad.kind === which) closePad();
    } else openPad({ kind: which });
  };
  return h(
    "div",
    { class: "chips", role: "group", "aria-label": which === "tax" ? t("taxLabel") : t("serviceLabel") },
    chip(t("none"), draft[kindKey] === "none", () => set("none")),
    chip(t("percent"), draft[kindKey] === "percent", () => set("percent")),
    chip(t("fixedAmount"), draft[kindKey] === "amount", () => set("amount")),
  );
}

function extrasSummary() {
  const bits = [];
  if (draft.taxKind !== "none" && result.tax)
    bits.push(t(result.taxAdded ? "sumTaxAdded" : "sumTaxIn", { amount: m(result.tax) }));
  if (draft.serviceKind !== "none" && result.service) bits.push(t("sumService", { amount: m(result.service) }));
  bits.push(draft.tipOn === "afterTax" ? t("sumTipAfter") : t("sumTipBefore"));
  return bits.join(" · ");
}

function extrasRegion() {
  const r = result;
  const percentField = (which) => {
    const kind = which === "tax" ? draft.taxKind : draft.serviceKind;
    if (kind === "none") return null;
    const text = which === "tax" ? draft.taxText : draft.serviceText;
    const shown = fieldText(text, { percent: kind === "percent", hint: t("typeIt") });
    return amountButton(shown, { kind: which }, t(which === "tax" ? "taxIs" : "serviceIs", { value: shown }));
  };
  const lines = [[t("lineBill"), m(r.amount)]];
  if (r.tax) lines.push([r.taxAdded ? t("lineTaxAdded") : t("lineTaxIn"), m(r.tax)]);
  if (r.service) lines.push([t("lineService"), m(r.service)]);
  lines.push([t("lineTip"), m(r.tip)]);
  if (r.roundingExtra) lines.push([t("lineRounding"), "+" + m(r.roundingExtra)]);
  lines.push([t("lineTotal"), m(r.total)]);
  return h(
    "details",
    {
      class: "extras card",
      open: extrasOpen || (pad && (pad.kind === "tax" || pad.kind === "service")) ? true : null,
      onToggle: (e) => (extrasOpen = e.target.open),
    },
    h(
      "summary",
      { class: "extras-summary" },
      h(
        "span",
        { class: "extras-title" },
        h("span", { class: "row-title", text: t("taxService") }),
        h("span", { class: "help", text: extrasSummary() }),
      ),
      icon("chevronDown", "chevron"),
    ),
    h(
      "div",
      { class: "extras-body" },
      h("h3", { class: "sub-title", text: t("taxLabel") }),
      kindChips("tax"),
      percentField("tax"),
      draft.taxKind !== "none"
        ? h(
            "div",
            { class: "chips", role: "group", "aria-label": t("taxWhere") },
            chip(t("taxIncluded"), draft.taxIncluded, () => {
              draft.taxIncluded = true;
              changed("extras");
            }),
            chip(t("taxOnTop"), !draft.taxIncluded, () => {
              draft.taxIncluded = false;
              changed("extras");
            }),
          )
        : null,
      h("h3", { class: "sub-title", text: t("serviceLabel") }),
      kindChips("service"),
      percentField("service"),
      draft.serviceKind !== "none" ? h("p", { class: "help", text: t("serviceHelp") }) : null,
      h("h3", { class: "sub-title", text: t("tipOn") }),
      h(
        "div",
        { class: "chips", role: "group", "aria-label": t("tipOn") },
        chip(t("tipBeforeTax"), draft.tipOn === "beforeTax", () => {
          draft.tipOn = "beforeTax";
          changed("extras", "tip");
        }),
        chip(t("tipAfterTax"), draft.tipOn === "afterTax", () => {
          draft.tipOn = "afterTax";
          changed("extras", "tip");
        }),
      ),
      h(
        "dl",
        { class: "lines" },
        lines.map(([label, value], i) =>
          h(
            "div",
            { class: "line-row" + (i === lines.length - 1 ? " total" : "") },
            h("dt", { text: label }),
            h("dd", { text: value }),
          ),
        ),
      ),
    ),
  );
}

// ---------------------------------------------------------------- the number pad

// Each key's click a little higher or lower, so a typed number sounds like one.
const PITCH = { back: 0.8, clear: 0.72, "+": 0.9, ".": 1.2, "00": 0.96 };

/** A key pressed: it sinks into the pad and springs back, with its click and a light buzz. */
function keyFeel(e, name) {
  const el = e && (e.currentTarget || e.target);
  buzz("light");
  nudge(el, [{ transform: "translateY(0.1875rem) scale(.96)" }, { transform: "translateY(0) scale(1)" }], {
    duration: 200,
    easing: "cubic-bezier(.2, .9, .3, 1.4)",
  });
  if (name === "done") play("done");
  else play("key", { pitch: PITCH[name] || 1 + (Number(name) || 0) * 0.018 });
}

/** What the pad's own line shows of its field: the text as typed, "0" while it has none. */
function padShown(f) {
  const typedText = f.get();
  return typedText ? display(typedText, mark()) + (f.percent ? " %" : "") : "0";
}

/** The pad's own line after its field changed: the field's name (an item's can change) and what is typed in it. */
function updatePadLine() {
  const f = field(pad);
  const box = regions.dock;
  if (!f || !box) return;
  const group = box.querySelector(".pad");
  const name = box.querySelector(".pad-label");
  const value = box.querySelector(".pad-value .fit-in");
  if (group) group.setAttribute("aria-label", t("numberPadFor", { field: f.label }));
  if (name) name.textContent = f.label;
  if (value) {
    value.textContent = "";
    value.append(...rolling("pad-value", padShown(f), { align: "left" }));
  }
}

function dockRegion() {
  const f = field(pad);
  if (!f) return null;
  const k = (name, text, { label, iconName, extraClass = "", disabled = false } = {}) =>
    h(
      "button",
      {
        type: "button",
        class: "key" + (extraClass ? " " + extraClass : ""),
        "aria-label": label || null,
        title: label || null,
        disabled,
        onClick: (e) => {
          keyFeel(e, name);
          key(name);
        },
      },
      iconName ? icon(iconName) : text,
    );
  return h(
    "div",
    { class: "pad", role: "group", "aria-label": t("numberPadFor", { field: f.label }) },
    h(
      "div",
      { class: "pad-head" },
      h("span", { class: "pad-label", text: f.label }),
      h(
        "span",
        { class: "pad-value fit", "aria-live": "polite" },
        h("span", { class: "fit-in ticker" }, rolling("pad-value", padShown(f), { align: "left" })),
      ),
    ),
    h(
      "div",
      { class: "keys" },
      k("7", "7"),
      k("8", "8"),
      k("9", "9"),
      k("back", "", { label: t("deleteDigit"), iconName: "backspace", extraClass: "op" }),
      k("4", "4"),
      k("5", "5"),
      k("6", "6"),
      k("clear", "C", { label: t("clearField"), extraClass: "op" }),
      k("1", "1"),
      k("2", "2"),
      k("3", "3"),
      k("+", "+", { label: t("addAnother"), extraClass: "op", disabled: !f.plus }),
      k("00", "00", { label: t("doubleZero") }),
      k("0", "0"),
      k(".", mark(), { label: t("decimalMark"), disabled: f.decimals === 0 }),
      k("done", "", { label: t("done"), iconName: "check", extraClass: "done" }),
    ),
  );
}

// ---------------------------------------------------------------- a new bill

async function fresh() {
  const store = ctx.store;
  persist();
  if (history.state && history.state.pad) {
    // The pad's own history entry goes first, so Back does not land on the same screen again.
    freshAfterBack = true;
    history.back();
    return;
  }
  const hadSomething = Boolean(draft.amount || draft.items.length || draft.people.some((p) => p.name.trim()));
  pad = null;
  stamped = false;
  const old = await store.freshDraft();
  draft = store.draft;
  digits = currencyDigits(draft.currency);
  draft.step = fitStep(draft.step, digits);
  result = compute(draft, digits);
  pad = { kind: "amount", auto: true };
  paintAll();
  if (hadSomething) {
    snack(t("newBillStarted"), {
      label: t("undo"),
      run: async () => {
        await store.saveDraft(old);
        draft = store.draft;
        digits = currencyDigits(draft.currency);
        result = compute(draft, digits);
        pad = null;
        paintAll();
      },
    });
  }
}
