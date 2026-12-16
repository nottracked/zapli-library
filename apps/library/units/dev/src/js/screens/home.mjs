// The start screen: search across every unit, then the kinds of unit as tiles (the six everyday kinds large, with
// pictures, in the order the phone's region reaches for them; the others smaller), with the favourite pairs and the
// recent conversions as one compact row each above them when there are any. A tile opens its kind on the pair last
// used there, or on the region's everyday pair.

import { CATEGORIES, category, categoryName, unitName, unitOf } from "../units.mjs";
import { convert, readInput } from "../convert.mjs";
import { asksForCurrency, searchCategories, searchUnits } from "../search.mjs";
import { kindOrder } from "../regions.mjs";
import { systemFor } from "../store.mjs";
import { button, ctx, exitButton, h, t, topBar } from "../ui.mjs";
import { icon, picture } from "../icons.mjs";
import { openPair, pairOf } from "./convert.mjs";
import { withUnit } from "./sheets.mjs";

let query = "";
let resultsEl = null;
let restEl = null;
let clearEl = null;

/** The pair's two symbols for a chip: "°C → °F". */
const pairText = (from, to) => `${from.sym} → ${to.sym}`;

function pairLabel(cat, from, to) {
  return (
    t("pairTo", { from: unitName(from, ctx.lang), to: unitName(to, ctx.lang) }) + ", " + categoryName(cat, ctx.lang)
  );
}

/** The tapped tile, chip or row grows into the next screen's card while the screens change. */
function growFrom(el, catId) {
  for (const old of document.querySelectorAll(".vt-card")) old.classList.remove("vt-card");
  if (el) el.classList.add("vt-card");
  ctx.lastKind = catId;
}

function openKind(cat, el) {
  growFrom(el, cat.id);
  ctx.go("#/c/" + cat.id);
}

// ---------------------------------------------------------------- search

function openUnit(cat, u) {
  const pair = pairOf(cat);
  if (pair[0] === u.id) return openPair(cat.id, pair[0], pair[1]);
  const other = pair[1] === u.id ? pair[0] : pair[1];
  return openPair(cat.id, u.id, other === u.id ? cat.units.find((x) => x !== u).id : other);
}

function currencyCard() {
  return h(
    "section",
    { class: "card note-card", role: "note" },
    icon("coin", "note-icon"),
    h(
      "div",
      {},
      h("h2", { class: "note-title", text: t("currencyTitle") }),
      h("p", { class: "help", text: t("currencyNote") }),
    ),
  );
}

function results() {
  const out = [];
  if (asksForCurrency(query)) out.push(currencyCard());
  const cats = searchCategories(query);
  const units = searchUnits(query);
  const rows = [
    ...cats.map((cat) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: "result-row kind-" + cat.id, onClick: (e) => openKind(cat, e.currentTarget) },
          h("span", { class: "result-icon" }, icon(cat.id)),
          h(
            "span",
            { class: "result-text" },
            h("span", { class: "result-name", text: categoryName(cat, ctx.lang) }),
            h("span", { class: "result-sub", text: t("unitCount", { count: cat.units.length }) }),
          ),
          icon("chevronRight", "row-chevron"),
        ),
      ),
    ),
    ...units.map(({ cat, unit }) =>
      h(
        "li",
        {},
        h(
          "button",
          {
            type: "button",
            class: "result-row kind-" + cat.id,
            onClick: (e) => {
              growFrom(e.currentTarget, cat.id);
              openUnit(cat, unit);
            },
          },
          h("span", { class: "result-icon" }, icon(cat.id)),
          h(
            "span",
            { class: "result-text" },
            h(
              "span",
              { class: "result-name" },
              unitName(unit, ctx.lang),
              h("span", { class: "result-sym", text: unit.sym }),
            ),
            h("span", { class: "result-sub", text: categoryName(cat, ctx.lang) }),
          ),
        ),
      ),
    ),
  ];
  if (rows.length) out.push(h("section", { class: "card" }, h("ul", { class: "result-list" }, rows)));
  else if (!out.length) {
    out.push(
      h(
        "div",
        { class: "empty-search" },
        h("p", { class: "empty-title", text: t("noResults", { query: query.trim() }) }),
        h("p", { class: "help", text: t("noResultsHelp") }),
      ),
    );
  }
  return out;
}

function paintSearch() {
  if (!resultsEl || !restEl) return;
  resultsEl.textContent = "";
  const on = query.trim() !== "";
  if (on) for (const node of results()) resultsEl.appendChild(node);
  resultsEl.hidden = !on;
  restEl.hidden = on;
  if (clearEl) clearEl.hidden = !query;
}

function searchBox() {
  const input = h("input", {
    id: "search",
    type: "search",
    class: "search-input",
    value: query,
    placeholder: t("searchHint"),
    "aria-label": t("searchUnits"),
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    enterkeyhint: "search",
    onInput: (e) => {
      query = e.target.value;
      paintSearch();
    },
  });
  clearEl = button(
    t("clearSearch"),
    () => {
      query = "";
      input.value = "";
      paintSearch();
      input.focus();
    },
    "icon",
    { iconName: "close", extraClass: "search-clear" },
  );
  clearEl.hidden = !query;
  return h("div", { class: "search" }, icon("search", "search-icon"), input, clearEl);
}

// ---------------------------------------------------------------- the rows and the tiles

function strip(title, items) {
  if (!items.length) return null;
  return h(
    "section",
    { class: "strip" },
    h("h2", { class: "strip-title", text: title }),
    h("ul", { class: "strip-list" }, items),
  );
}

function favoritesRow() {
  const items = ctx.store.favorites
    .map((f) => ({ cat: category(f.category), from: unitOf(f.category, f.fromUnit), to: unitOf(f.category, f.toUnit) }))
    .filter((x) => x.cat && x.from && x.to)
    .map(({ cat, from, to }) =>
      h(
        "li",
        {},
        h(
          "button",
          {
            type: "button",
            class: "chip-pair kind-" + cat.id,
            "aria-label": pairLabel(cat, from, to),
            onClick: (e) => {
              growFrom(e.currentTarget, cat.id);
              openPair(cat.id, from.id, to.id);
            },
          },
          h("span", { class: "chip-icon" }, icon(cat.id)),
          h("span", { class: "chip-text", text: pairText(from, to) }),
        ),
      ),
    );
  return strip(t("favorites"), items);
}

function recentRow() {
  const items = ctx.store.recents
    .map((r) => ({
      r,
      cat: category(r.category),
      from: unitOf(r.category, r.fromUnit),
      to: unitOf(r.category, r.toUnit),
    }))
    .filter((x) => x.cat && x.from && x.to)
    .slice(0, 8)
    .map(({ r, cat, from, to }) => {
      const v = readInput(r.input, from);
      const sentence = v === null ? pairText(from, to) : `${withUnit(from, v)} → ${withUnit(to, convert(v, from, to))}`;
      return h(
        "li",
        {},
        h(
          "button",
          {
            type: "button",
            class: "chip-pair recent kind-" + cat.id,
            "aria-label": t("recentLabel", { sentence: sentence.replace("→", "="), kind: categoryName(cat, ctx.lang) }),
            onClick: (e) => {
              growFrom(e.currentTarget, cat.id);
              openPair(cat.id, from.id, to.id, r.input);
            },
          },
          h("span", { class: "chip-icon" }, icon(cat.id)),
          h("span", { class: "chip-text", text: sentence }),
        ),
      );
    });
  return strip(t("recent"), items);
}

function kindTile(cat, big) {
  const pair = pairOf(cat);
  const from = unitOf(cat.id, pair[0]);
  const to = unitOf(cat.id, pair[1]);
  const name = categoryName(cat, ctx.lang);
  const tile = h(
    "button",
    {
      type: "button",
      class: (big ? "tile big" : "tile") + " kind-" + cat.id + (ctx.lastKind === cat.id ? " vt-card" : ""),
      "aria-label": t("kindLabel", { kind: name, from: unitName(from, ctx.lang), to: unitName(to, ctx.lang) }),
      onClick: () => openKind(cat, tile),
    },
    h("span", { class: "tile-art" }, big ? picture(cat.id) : icon(cat.id)),
    h("span", { class: "tile-name", text: name }),
    big ? h("span", { class: "tile-pair", text: pairText(from, to) }) : null,
  );
  return h("li", {}, tile);
}

function kindsSection() {
  const order = kindOrder(systemFor(ctx.store.settings, ctx.phone));
  const known = new Set(CATEGORIES.map((c) => c.id));
  const rest = CATEGORIES.map((c) => c.id).filter((id) => !order.everyday.includes(id) && !order.other.includes(id));
  const everyday = order.everyday.filter((id) => known.has(id)).map((id) => category(id));
  const other = [...order.other.filter((id) => known.has(id)), ...rest].map((id) => category(id));
  return [
    h(
      "section",
      { class: "kinds" },
      h("h2", { class: "kinds-title", text: t("pickKind") }),
      h(
        "ul",
        { class: "tile-grid big" },
        everyday.map((c) => kindTile(c, true)),
      ),
    ),
    h(
      "section",
      { class: "kinds" },
      h("h2", { class: "kinds-title small", text: t("moreKinds") }),
      h(
        "ul",
        { class: "tile-grid" },
        other.map((c) => kindTile(c, false)),
      ),
    ),
  ];
}

export function render() {
  resultsEl = h("div", { class: "results", "aria-live": "polite" });
  restEl = h("div", { class: "home-rest" }, favoritesRow(), recentRow(), kindsSection(), currencyCard());
  const node = h(
    "div",
    { class: "screen home" },
    topBar({
      title: t("appName"),
      titleClass: "app-title",
      actions: [button(t("settings"), () => ctx.go("#/settings"), "icon", { iconName: "settings" }), exitButton()],
    }),
    searchBox(),
    resultsEl,
    restEl,
  );
  paintSearch();
  return node;
}
