// What the bill screen and the history share: saving a bill, sharing it as text, choosing a currency.

import { billRecord } from "../draft.mjs";
import { COMMON_CURRENCIES } from "../regions.mjs";
import { currencyDigits, currencyName, currencySymbol, formatDate, formatMoney, formatPercent } from "../format.mjs";
import { toUnits } from "../pad.mjs";
import { summaryText } from "../summary.mjs";
import { button, ctx, dialog, h, snack, t } from "../ui.mjs";

/** Today's date on the phone as ISO text. */
export function todayIso(now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return now.getFullYear() + "-" + two(now.getMonth() + 1) + "-" + two(now.getDate());
}

/** The formatters the share text needs, for a bill in `currency`. */
export function formatters(currency) {
  const digits = currencyDigits(currency);
  return {
    t,
    money: (units) => formatMoney(units, currency, ctx.numberLocale, digits),
    percent: (rate) => formatPercent(rate, ctx.numberLocale, 1),
    date: (iso) => formatDate(iso, ctx.locale),
    units: (text) => toUnits(text, digits) || 0,
  };
}

/** Shares a bill as text through the phone's share sheet; in a browser without one, shows the text to copy. */
export async function shareBill(draft, result, { name, date } = {}) {
  const billName = name ?? draft.name;
  const text = summaryText({ draft, result, name: billName, date }, formatters(draft.currency));
  const title = billName || t("billWord");
  const zapli = ctx.zapli;
  if (zapli && zapli.supports && zapli.supports("share")) {
    try {
      await zapli.share({ title, text });
    } catch (error) {
      const code = error && error.code;
      if (code === "CANCELLED") return;
      snack(code === "PERMISSION_DENIED" || code === "NOT_DECLARED" ? t("shareDenied") : t("shareFailed"));
    }
    return;
  }
  if (typeof navigator !== "undefined" && navigator.share) {
    navigator.share({ title, text }).catch(() => {});
    return;
  }
  dialog(
    (close) =>
      h(
        "div",
        { class: "ask" },
        h("h2", { class: "ask-title", text: t("shareTitle") }),
        h("p", { class: "ask-body", text: t("shareCopyHelp") }),
        h("textarea", { class: "share-text", readonly: true, rows: "10", "aria-label": t("shareTitle"), text }),
        h(
          "div",
          { class: "ask-buttons" },
          button(t("close"), () => close(), "filled"),
        ),
      ),
    { sheet: true, label: t("shareTitle") },
  );
}

/**
 * Asks for a name and a date, then saves the bill to the history and remembers the names typed in it. True when
 * the bill was saved.
 */
export async function saveBill(draft, result) {
  const today = todayIso();
  const values = await dialog(
    (close) => {
      const name = h("input", {
        type: "text",
        id: "save-name",
        class: "text-input",
        value: draft.name,
        placeholder: t("billNameHint"),
        maxlength: "80",
        autocomplete: "off",
        autocapitalize: "sentences",
        enterkeyhint: "done",
      });
      const date = h("input", {
        type: "date",
        id: "save-date",
        class: "text-input",
        value: today,
        min: "2000-01-01",
        max: "2100-12-31",
      });
      const submit = () => {
        const d = /^\d{4}-\d{2}-\d{2}$/.test(date.value) ? date.value : today;
        close({ name: name.value.trim(), date: d });
      };
      name.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          submit();
        }
      });
      return h(
        "div",
        { class: "ask" },
        h("h2", { class: "ask-title", text: t("saveTitle") }),
        h("label", { class: "field-label", for: "save-name", text: t("billName") }),
        name,
        h("label", { class: "field-label", for: "save-date", text: t("date") }),
        date,
        h(
          "div",
          { class: "ask-buttons" },
          button(t("cancel"), () => close(), "text"),
          button(t("save"), submit, "filled"),
        ),
      );
    },
    { sheet: true, label: t("saveTitle") },
  );
  if (!values) return false;
  const store = ctx.store;
  try {
    draft.name = values.name;
    await store.addBill(billRecord(draft, result, values, t));
    await store.saveDraft(draft);
    await store.rememberPeople(
      draft.people.map((p) => p.name),
      today,
    );
    snack(t("savedToHistory", { name: values.name || t("billWord") }), {
      label: t("openHistory"),
      run: () => ctx.go("#/history"),
    });
    return true;
  } catch {
    snack(t("saveFailed"));
    return false;
  }
}

/** The currency picker: the common ones, searchable by code or name, and any other code the phone knows. */
export function pickCurrency(current) {
  return dialog(
    (close) => {
      const list = h("ul", { class: "pick-list" });
      const search = h("input", {
        type: "search",
        class: "text-input",
        placeholder: t("findCurrency"),
        "aria-label": t("findCurrency"),
        autocomplete: "off",
        spellcheck: "false",
      });
      const row = (code) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: "pick-row" + (code === current ? " on" : ""),
              "aria-pressed": String(code === current),
              onClick: () => close(code),
            },
            h("span", { class: "pick-symbol", "aria-hidden": "true", text: currencySymbol(code, ctx.numberLocale) }),
            h(
              "span",
              { class: "pick-text" },
              h("span", { class: "pick-code", text: code }),
              h("span", { class: "pick-name", text: currencyName(code, ctx.lang) }),
            ),
          ),
        );
      const fill = () => {
        const q = search.value.trim().toLowerCase();
        const codes = COMMON_CURRENCIES.filter(
          (c) => !q || c.toLowerCase().includes(q) || currencyName(c, ctx.lang).toLowerCase().includes(q),
        );
        const typedCode = q.toUpperCase();
        if (/^[a-z]{3}$/.test(q) && !codes.includes(typedCode) && currencyName(typedCode, ctx.lang) !== typedCode) {
          codes.unshift(typedCode);
        }
        list.textContent = "";
        if (!codes.length) list.appendChild(h("li", { class: "help", text: t("noCurrency") }));
        for (const code of codes) list.appendChild(row(code));
      };
      search.addEventListener("input", fill);
      fill();
      return h(
        "div",
        { class: "ask" },
        h("h2", { class: "ask-title", text: t("currency") }),
        search,
        list,
        h(
          "div",
          { class: "ask-buttons" },
          button(t("cancel"), () => close(), "text"),
        ),
      );
    },
    { sheet: true, label: t("currency") },
  );
}
