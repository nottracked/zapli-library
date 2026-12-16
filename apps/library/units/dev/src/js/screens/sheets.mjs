// The three sheets of the converter: picking a unit (the one way to change a unit), every unit of the kind with its
// value (a tap converts to that unit), and the details behind the result: the exact value, the formula and the
// sources. Each rises from the bottom as a modal dialog, so the phone's Back closes it first.

import { SOURCES, unitName } from "../units.mjs";
import { convert } from "../convert.mjs";
import { expand, fractionText } from "../exact.mjs";
import { formatIn, groupDigits, numberSymbols } from "../format.mjs";
import { factLine, symOf } from "../facts.mjs";
import { fold } from "../search.mjs";
import { button, ctx, dialog, h, snack, t } from "../ui.mjs";
import { copyAvailable, copyText } from "../feedback.mjs";
import { icon } from "../icons.mjs";

function sheetHead(title, close, sub) {
  return h(
    "div",
    { class: "sheet-head" },
    h(
      "div",
      { class: "sheet-titles" },
      h("h2", { class: "sheet-title", text: title, tabindex: "-1", autofocus: true }),
      sub ? h("p", { class: "sheet-sub", text: sub }) : null,
    ),
    button(t("close"), () => close(), "icon", { iconName: "close" }),
  );
}

/** The kind's units, common ones first: [{title, units}] with the empty group left out. */
function groups(cat, keep = () => true) {
  const common = cat.units.filter((u) => u.common && keep(u));
  const other = cat.units.filter((u) => !u.common && keep(u));
  return [
    { title: t("commonUnits"), units: common },
    { title: t("otherUnits"), units: other },
  ].filter((g) => g.units.length);
}

const options = () => ({
  sig: ctx.store.settings.sig || 6,
  sci: ctx.store.settings.sci !== false,
  locale: ctx.numberLocale,
});

/** A value with its unit for a sentence: "5 ft 11 in", "180.34 cm", "5:30 min/km". */
export function withUnit(u, v) {
  const f = formatIn(u, v, options());
  return u.parts && !u.clock ? f.text : `${f.text} ${u.sym}`;
}

/** Picking a unit of the kind: a search line, the common units, then the rest. Resolves the id picked, or undefined. */
export function pickUnit(cat, current, title) {
  return dialog(
    (close) => {
      const list = h("div", { class: "pick-groups" });
      const filter = h("input", {
        type: "search",
        class: "text-input pick-filter",
        placeholder: t("filterUnits"),
        "aria-label": t("filterUnits"),
        autocomplete: "off",
        spellcheck: "false",
        enterkeyhint: "search",
        onInput: () => fill(),
      });
      const fill = () => {
        const f = fold(filter.value);
        list.textContent = "";
        const found = groups(cat, (u) => !f || [u.en, u.sk, u.cs, u.sym, u.a || ""].some((x) => fold(x).includes(f)));
        if (!found.length) list.appendChild(h("p", { class: "help pick-empty", text: t("noUnitMatch") }));
        for (const g of found) {
          list.appendChild(h("h3", { class: "pick-group", text: g.title }));
          list.appendChild(
            h(
              "ul",
              { class: "pick-list" },
              g.units.map((u) =>
                h(
                  "li",
                  {},
                  h(
                    "button",
                    {
                      type: "button",
                      class: "pick-row" + (u === current ? " on" : ""),
                      "aria-current": u === current ? "true" : null,
                      onClick: () => close(u.id),
                    },
                    h("span", { class: "pick-name", text: unitName(u, ctx.lang) }),
                    h("span", { class: "pick-sym", text: u.sym }),
                    u === current ? icon("check", "pick-check") : null,
                  ),
                ),
              ),
            ),
          );
        }
      };
      fill();
      return h("div", { class: "pick" }, sheetHead(title, close), filter, list);
    },
    { sheet: true, label: title, extraClass: "pick-sheet" },
  );
}

/**
 * Every unit of the kind (but the one typed in) with the value in it; the "to" unit is marked. A tap on a row
 * resolves its id, which becomes the "to" unit; Back or the close button resolves undefined.
 */
export function allUnitsSheet({ cat, from, to, value }) {
  const title = t("allUnits");
  return dialog(
    (close) => {
      const sub = t("allUnitsOf", { value: withUnit(from, value) });
      const blocks = groups(cat, (u) => u !== from).map((g) =>
        h(
          "section",
          { class: "all-group" },
          h("h3", { class: "pick-group", text: g.title }),
          h(
            "ul",
            { class: "all-list" },
            g.units.map((u) => {
              const shown = formatIn(u, convert(value, from, u), options());
              const name = unitName(u, ctx.lang);
              return h(
                "li",
                {},
                h(
                  "button",
                  {
                    type: "button",
                    class: "all-row" + (u === to ? " on" : ""),
                    "aria-current": u === to ? "true" : null,
                    "aria-label": t("rowPick", { unit: name, value: shown.text }),
                    onClick: () => close(u.id),
                  },
                  h(
                    "span",
                    { class: "all-names" },
                    h("span", { class: "all-name", text: name }),
                    h("span", { class: "all-sym", text: u.sym }),
                  ),
                  h("span", { class: "all-value", text: shown.text }),
                  u === to ? icon("check", "pick-check") : null,
                ),
              );
            }),
          ),
        ),
      );
      return h("div", { class: "all" }, sheetHead(title, close, sub), blocks);
    },
    { sheet: true, label: title, extraClass: "all-sheet" },
  );
}

/** The digits of an exact expansion, the repeating block under a line, "…" where they were cut. */
function digitsNode(e, sym) {
  const fracText = e.frac + e.repeat;
  return h(
    "p",
    { class: "exact-digits" },
    (e.neg ? "−" : "") + groupDigits(e.int, sym) + (fracText ? sym.decimal : "") + e.frac,
    e.repeat ? h("span", { class: "repeat", text: e.repeat }) : null,
    e.cut ? "…" : null,
  );
}

/**
 * The details behind a result: the conversion as a sentence, its exact digits (the repeating block, the fraction, π),
 * how much the screen rounded, the formula, the sources of both factors, and Copy.
 */
export function infoSheet({ unit, value, from, typed }) {
  const o = options();
  const name = unitName(unit, ctx.lang);
  const title = `${name} (${unit.sym})`;
  return dialog(
    (close) => {
      const shown = formatIn(unit, value, o);
      const sym = numberSymbols(ctx.numberLocale);
      const blocks = [];
      let exactCopy = null;
      if (value !== null) {
        const e = expand(value, 60);
        let help = t("exactSame");
        if (value.p !== 0) help = t("withPi");
        else if (e.repeat) help = t("repeats");
        else if (e.cut) help = t("noEnd");
        const fraction = value.p !== 0 || e.repeat || e.cut ? fractionText(value) : null;
        if (value.p === 0 && !e.repeat && !e.cut)
          exactCopy = (e.neg ? "-" : "") + e.int + (e.frac ? sym.decimal + e.frac : "");
        blocks.push(
          h(
            "section",
            { class: "exact-block" },
            h("h3", { class: "sub-title", text: t("exactValue") }),
            unit.parts ? h("p", { class: "help", text: t("inFirstPart", { sym: symOf(unit) }) }) : null,
            digitsNode(e, sym),
            fraction && fraction.length <= 60
              ? h("p", { class: "exact-fraction", text: t("asFraction", { fraction }) })
              : null,
            h("p", { class: "help", text: help }),
            shown.exact ? null : h("p", { class: "help", text: t("shownRounded", { count: o.sig }) }),
          ),
        );
      }
      if (unit !== from) {
        blocks.push(
          h(
            "section",
            { class: "exact-block" },
            h("h3", { class: "sub-title", text: t("howWorked") }),
            h("p", { class: "exact-fact", text: factLine(from, unit) }),
          ),
        );
      }
      const sources = [...new Set([from.src, unit.src])].map((k) => SOURCES[k][ctx.lang]);
      blocks.push(
        h(
          "section",
          { class: "exact-block" },
          h("h3", { class: "sub-title", text: t("sourcesTitle") }),
          h(
            "ul",
            { class: "sources" },
            sources.map((text) => h("li", { text })),
          ),
        ),
      );
      const copy = async (text) => {
        const ok = await copyText(text);
        snack(ok ? t("copied", { value: text }) : t("copyFailed"));
      };
      const actions = [];
      if (copyAvailable() && !shown.endless) {
        actions.push(button(t("copy"), () => copy(shown.copy), "filled", { iconName: "copy" }));
        if (exactCopy && exactCopy !== shown.copy && !unit.parts) {
          actions.push(button(t("copyExact"), () => copy(exactCopy), "tonal", { iconName: "copy" }));
        }
      }
      const sentence = `${withUnit(from, typed)} = ${withUnit(unit, value)}`;
      return h(
        "div",
        { class: "exact" },
        sheetHead(title, close),
        h("p", { class: "exact-big" }, sentence),
        blocks,
        actions.length ? h("div", { class: "sheet-actions" }, actions) : null,
      );
    },
    { sheet: true, label: title, extraClass: "info-sheet" },
  );
}
