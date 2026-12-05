// Saved bills: a pile of paper receipts by month, each with the bill's name, date and total, dealt onto the pile
// when the screen opens; and a bill on its own as its receipt, date-stamped, torn into what everyone paid, with
// Share, Use again (the same people and tip on a new bill) and Delete with Undo.

import { compute, newPerson } from "../draft.mjs";
import { currencyDigits, formatDate, formatMoney, formatMonth, formatPercent } from "../format.mjs";
import { icon } from "../icons.mjs";
import { settle } from "../motion.mjs";
import { hueFor, initial, receiptLine, stripRow, MAX_STRIPS } from "../receipt.mjs";
import { button, ctx, h, snack, t, topBar } from "../ui.mjs";
import { shareBill } from "./actions.mjs";

/** Plays the screen's entrances once it is on the page. */
function entering(screen) {
  requestAnimationFrame(() => settle(screen, new Map()));
  return screen;
}

export function render(route) {
  return route.name === "bill" ? detail(route.id) : list();
}

const money = (units, bill) => formatMoney(units, bill.currency, ctx.numberLocale, bill.digits);

function list() {
  const bills = ctx.store.bills;
  const bar = topBar({ title: t("history"), onBack: () => ctx.back() });
  // Opened before the saved bills have come in (right after the app opened): a moment's wait, not "no bills".
  if (!bills.length && !ctx.store.recordsLoaded) {
    return h("div", { class: "screen history" }, bar, h("p", { class: "loading", role: "status", text: t("loading") }));
  }
  if (!bills.length) {
    return h(
      "div",
      { class: "screen history" },
      bar,
      h(
        "div",
        { class: "empty" },
        emptyPile(),
        h("h2", { text: t("noBills") }),
        h("p", { text: t("noBillsHelp") }),
        button(t("backToBill"), () => ctx.back(), "filled"),
      ),
    );
  }
  const months = new Map();
  for (const bill of bills) {
    const key = bill.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(bill);
  }
  let dealt = 0;
  const groups = [...months.entries()].map(([month, items]) =>
    h(
      "section",
      { class: "month" },
      h("h2", { class: "month-title", text: formatMonth(month, ctx.locale) }),
      h(
        "ul",
        { class: "bill-list", "data-frame": "" },
        items.map((bill) =>
          h(
            "li",
            {
              class: "slip",
              "data-flip": "slip:" + bill.id,
              "data-enter": "deal",
              "data-i": String(dealt),
              // The first ten are dealt one after another; the rest are already on the pile.
              "data-delay": String(Math.min(dealt++, 10) * 55),
            },
            h(
              "button",
              { type: "button", class: "bill-row", onClick: () => ctx.go("#/bill/" + encodeURIComponent(bill.id)) },
              h(
                "span",
                { class: "bill-text" },
                h("span", { class: "bill-name", text: bill.name || t("billWord") }),
                h("span", {
                  class: "bill-sub",
                  text: formatDate(bill.date, ctx.locale) + " · " + t("peopleCount", { count: bill.people }),
                }),
              ),
              h("span", { class: "bill-total", text: money(bill.total, bill) }),
              icon("chevronRight", "row-chevron"),
            ),
          ),
        ),
      ),
    ),
  );
  return entering(h("div", { class: "screen history" }, bar, groups));
}

/** An empty spike for receipts: drawn for the empty history. */
function emptyPile() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 120 96");
  svg.setAttribute("class", "empty-pile");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const parts = [
    ["ellipse", { cx: 60, cy: 86, rx: 34, ry: 6, class: "pile-shadow" }],
    ["rect", { x: 36, y: 76, width: 48, height: 10, rx: 5, class: "pile-base" }],
    ["path", { d: "M60 12 L60 78", class: "pile-spike" }],
    ["path", { d: "M30 40 h40 v34 l-5 -4 l-5 4 l-5 -4 l-5 4 l-5 -4 l-5 4 l-5 -4 l-5 4 z", class: "pile-paper" }],
    ["path", { d: "M38 50 h18 M38 58 h12 M38 66 h22", class: "pile-ink" }],
  ];
  for (const [tag, attrs] of parts) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.appendChild(el);
  }
  return svg;
}

function detail(id) {
  const bill = ctx.store.bill(id);
  const bar = topBar({ title: bill ? bill.name || t("billWord") : t("billWord"), onBack: () => ctx.back() });
  if (!bill) {
    return h(
      "div",
      { class: "screen history" },
      bar,
      h(
        "div",
        { class: "empty" },
        h("h2", { text: t("billGone") }),
        h("p", { text: t("billGoneHelp") }),
        button(t("history"), () => ctx.back(), "filled"),
      ),
    );
  }
  const digits = currencyDigits(bill.currency);
  const result = compute(bill.draft, digits);
  const tip = bill.tip ?? result.effectiveTip;
  const parts = bill.parts.length
    ? bill.parts
    : result.parts.map((p, i) => ({
        id: p.id,
        name: bill.draft.people[i].name || t("personN", { n: i + 1 }),
        pays: p.pays,
      }));
  const payerIndex = bill.draft.payer ? bill.draft.people.findIndex((p) => p.id === bill.draft.payer) : -1;
  const payerName = payerIndex >= 0 && parts[payerIndex] ? parts[payerIndex].name : "";
  const person = (i) => bill.draft.people[i] || { id: "p" + (i + 1) };
  const torn =
    parts.length && parts.length <= MAX_STRIPS
      ? stripRow(
          parts.map((p, i) => ({
            id: person(i).id || "p" + (i + 1),
            name: p.name,
            named: true,
            badge: initial(p.name),
            hue: hueFor(person(i), i),
            pays: p.pays,
            extra: false,
            text: money(p.pays, bill),
          })),
          { scope: "saved", label: t("eachPart"), start: 300 },
        )
      : null;
  return entering(
    h(
      "div",
      { class: "screen history" },
      bar,
      h(
        "div",
        { class: "hero saved" },
        h(
          "div",
          { class: "receipt-wrap" },
          h(
            "div",
            { class: "receipt paper", "data-frame": "" },
            h("p", {
              class: "hero-label",
              text: formatDate(bill.date, ctx.locale) + " · " + t("peopleCount", { count: bill.people }),
            }),
            h(
              "dl",
              { class: "rlines" },
              receiptLine(
                result.tipBase && bill.tip === result.effectiveTip
                  ? t("lineTipRate", { rate: formatPercent(result.effectiveTipRate, ctx.numberLocale, 1) })
                  : t("lineTip"),
                money(tip, bill),
                { cls: "tip-strip" },
              ),
              receiptLine(t("lineTotal"), money(bill.total, bill), { cls: "total" }),
            ),
            h("p", { class: "hero-each fit" }, h("span", { class: "fit-in", text: money(bill.total, bill) })),
            payerName
              ? h("p", {
                  class: "fine-print",
                  text: t("paidAll", { name: payerName, amount: money(bill.total, bill) }),
                })
              : null,
            h("span", {
              class: "stamp dated",
              "aria-hidden": "true",
              "data-flip": "saved-stamp",
              "data-enter": "stamp",
              "data-delay": "160",
              "data-sound": "stamp",
              text: t("savedStamp"),
            }),
          ),
        ),
        torn,
        h(
          "div",
          { class: "hero-actions" },
          button(t("share"), () => shareBill(bill.draft, result, { name: bill.name, date: bill.date }), "filled", {
            iconName: "share",
          }),
          button(t("useAgain"), () => useAgain(bill), "tonal", { iconName: "undo" }),
          button(t("delete"), () => remove(bill), "tonal", { iconName: "trash", extraClass: "danger-text" }),
        ),
      ),
      h(
        "section",
        { class: "owes card" },
        h("h2", { class: "row-title", text: t("whoPaidWhat") }),
        h(
          "ul",
          { class: "owes-list" },
          parts.map((p, i) =>
            h(
              "li",
              { class: "owes-row" },
              h("span", {
                class: "token small",
                style: "--hue:" + hueFor(person(i), i),
                "aria-hidden": "true",
                text: initial(p.name),
              }),
              h("span", { class: "owes-name", text: p.name }),
              h("span", { class: "owes-amount", text: money(p.pays, bill) }),
            ),
          ),
        ),
      ),
    ),
  );
}

/** The saved bill's people, tip, rounding and way of splitting on a new bill, with its amounts cleared. */
async function useAgain(bill) {
  const store = ctx.store;
  const old = store.draft;
  const copy = {
    ...bill.draft,
    amount: "",
    name: "",
    payer: null,
    people: bill.draft.people.map((p) => ({ ...p, amount: "" })),
    items: [],
  };
  if (!copy.people.length) copy.people = [newPerson([])];
  await store.saveDraft(copy);
  ctx.home();
  snack(t("usedAgain", { name: bill.name || t("billWord") }), {
    label: t("undo"),
    run: async () => {
      await store.saveDraft(old);
      ctx.refresh();
    },
  });
}

async function remove(bill) {
  const store = ctx.store;
  const values = await store.removeBill(bill.id);
  ctx.back();
  if (values) {
    snack(t("billDeleted", { name: bill.name || t("billWord") }), {
      label: t("undo"),
      run: () => store.addBill(values),
    });
  }
}
