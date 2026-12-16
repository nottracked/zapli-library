// Settings: the tip buttons and what the tip is worked out on, the currency and how numbers are written, the
// remembered names, the sounds, the language, deleting the history, and the version line at the bottom.

import { currencyDigits, currencyName, formatMoney, formatPercent, NUMBER_STYLES } from "../format.mjs";
import { regionOf, tipDefaults } from "../regions.mjs";
import { icon } from "../icons.mjs";
import { button, chip, confirmDialog, ctx, dialog, h, snack, switchRow, t, topBar } from "../ui.mjs";
import { canVibrate } from "../haptics.mjs";
import { formatters, pickCurrency } from "./actions.mjs";
import { compute } from "../draft.mjs";
import { summaryText } from "../summary.mjs";

/**
 * Tip buttons typed as "0, 5, 10, 12.5" or "0; 5; 10; 12,5" (with semicolons a comma is the decimal mark) →
 * thousandths of a percent, sorted, without repeats; null when a part is not a percentage from 0 to 100.
 */
export function parsePresets(text) {
  const raw = String(text || "");
  const parts = (raw.includes(";") ? raw.split(";") : raw.split(/[,\s]+/)).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const clean = part.replace("%", "").replace(",", ".");
    if (!/^\d{1,3}(\.\d{1,3})?$/.test(clean)) return null;
    const [w, f = ""] = clean.split(".");
    const rate = Number(w) * 1000 + Number((f + "000").slice(0, 3));
    if (rate > 100000) return null;
    if (!out.includes(rate)) out.push(rate);
  }
  out.sort((a, b) => a - b);
  return out.length && out.length <= 6 ? out : null;
}

export function render() {
  const store = ctx.store;
  const s = store.settings;
  const presetsText = (s.presets || [])
    .map((rate) => formatPercent(rate, ctx.numberLocale).replace(/\s?%/, ""))
    .join("; ");
  const presets = h("input", {
    type: "text",
    id: "presets",
    class: "text-input",
    value: presetsText,
    inputmode: "decimal",
    autocomplete: "off",
    spellcheck: "false",
    "aria-describedby": "presets-help",
    onChange: async (e) => {
      const parsed = parsePresets(e.target.value);
      if (!parsed) {
        snack(t("presetsInvalid"));
        e.target.value = presetsText;
        return;
      }
      await store.saveSettings({ presets: parsed });
      snack(t("presetsSaved"));
    },
  });
  const region = s.region || regionOf(ctx.phone);
  const setTipOn = async (value) => {
    store.draft.tipOn = value;
    await store.saveDraft(store.draft);
    await store.saveSettings({ tipOn: value });
  };
  const styleExample = (locale) =>
    formatMoney(123456, "EUR", locale || ctx.phone, 2)
      .replace(/[^\d.,'’\s ]/g, "")
      .trim();
  const styles = Object.entries(NUMBER_STYLES).map(([key, locale]) =>
    chip(
      key === "auto" ? t("phoneStyle", { example: styleExample(null) }) : styleExample(locale),
      (s.numberStyle || "auto") === key,
      () => store.saveSettings({ numberStyle: key }),
    ),
  );
  const people = store.people;
  const languages = [
    ["auto", t("phoneLanguage")],
    ["en", "English"],
    ["sk", "Slovenčina"],
    ["cs", "Čeština"],
  ];
  return h(
    "div",
    { class: "screen settings" },
    topBar({ title: t("settings"), onBack: () => ctx.back() }),
    h(
      "section",
      { class: "card set" },
      h("h2", { class: "row-title", text: t("tipping") }),
      h("label", { class: "field-label", for: "presets", text: t("tipButtons") }),
      presets,
      h("p", { class: "help", id: "presets-help", text: t("tipButtonsHelp") }),
      h("h3", { class: "sub-title", id: "tipon-title", text: t("tipOn") }),
      h(
        "div",
        { class: "chips", role: "group", "aria-labelledby": "tipon-title" },
        chip(t("tipBeforeTax"), s.tipOn !== "afterTax", () => setTipOn("beforeTax")),
        chip(t("tipAfterTax"), s.tipOn === "afterTax", () => setTipOn("afterTax")),
      ),
      h("p", { class: "help", text: t("lastTipHelp") }),
      button(
        t("usualTips"),
        async () => {
          const d = tipDefaults(region);
          await store.saveSettings({
            presets: d.presets,
            tip: d.tip,
            tipOn: d.tipOn,
            rounding: d.rounding.mode,
            step: d.rounding.step,
          });
          snack(t("usualTipsDone"));
        },
        "outlined",
      ),
    ),
    h(
      "section",
      { class: "card set" },
      h("h2", { class: "row-title", text: t("money") }),
      h(
        "button",
        {
          type: "button",
          class: "set-row",
          onClick: async () => {
            const code = await pickCurrency(s.currency);
            if (!code) return;
            await store.saveSettings({ currency: code });
            if (!store.draft.amount) {
              store.draft.currency = code;
              await store.saveDraft(store.draft);
            }
            snack(t("currencySet", { currency: code }));
          },
        },
        h(
          "span",
          { class: "row-text" },
          h("span", { class: "row-title-sm", text: t("currency") }),
          h("span", { class: "row-help", text: s.currency + " · " + currencyName(s.currency, ctx.lang) }),
        ),
        icon("chevronRight", "row-chevron"),
      ),
      h("p", { class: "help", text: t("currencyHelp") }),
      h("h3", { class: "sub-title", id: "style-title", text: t("numberStyle") }),
      h("div", { class: "chips", role: "group", "aria-labelledby": "style-title" }, styles),
    ),
    h(
      "section",
      { class: "card set" },
      h("h2", { class: "row-title", text: t("people") }),
      switchRow(
        t("rememberNames"),
        s.remember !== false,
        (on) => store.saveSettings({ remember: on }),
        t("rememberNamesHelp"),
        "remember-names",
      ),
      people.length
        ? h(
            "ul",
            { class: "name-list" },
            people.map((p) =>
              h(
                "li",
                { class: "name-row" },
                h("span", { class: "name-text", text: p.name }),
                button(t("forgetName", { name: p.name }), () => forget(p), "icon", {
                  iconName: "close",
                  extraClass: "remove",
                }),
              ),
            ),
          )
        : h("p", { class: "help", text: t("noNames") }),
      people.length
        ? button(
            t("forgetAll"),
            async () => {
              const ok = await confirmDialog({
                title: t("forgetAllQ"),
                body: t("forgetAllBody"),
                yes: t("forgetAll"),
                danger: true,
              });
              if (ok) await store.forgetAllPeople();
            },
            "outlined",
            { extraClass: "danger-text" },
          )
        : null,
    ),
    h(
      "section",
      { class: "card set" },
      h("h2", { class: "row-title", text: t("sound") }),
      switchRow(t("sounds"), s.sound !== false, (on) => store.saveSettings({ sound: on }), t("soundsHelp"), "sounds"),
      // Only where the phone can buzz for the app.
      canVibrate()
        ? switchRow(
            t("vibration"),
            s.vibration !== false,
            (on) => store.saveSettings({ vibration: on }),
            t("vibrationHelp"),
            "vibration",
          )
        : null,
    ),
    h(
      "section",
      { class: "card set" },
      h("h2", { class: "row-title", id: "lang-title", text: t("language") }),
      h(
        "div",
        { class: "chips", role: "group", "aria-labelledby": "lang-title" },
        languages.map(([key, label]) =>
          chip(label, (s.lang || "auto") === key, () => store.saveSettings({ lang: key })),
        ),
      ),
    ),
    h(
      "section",
      { class: "card set" },
      h("h2", { class: "row-title", text: t("savedBills") }),
      h("p", { class: "help", text: t("savedBillsHelp", { count: store.billRecords.length }) }),
      store.billRecords.length
        ? button(t("deleteAll"), deleteAll, "outlined", { iconName: "trash", extraClass: "danger-text" })
        : null,
    ),
    ctx.store.earlier ? button(t("earlierCopy"), () => earlierCopy(ctx.store.earlier), "outlined") : null,
    h(
      "section",
      { class: "about" },
      h("p", { class: "help", text: t("aboutText") }),
      h("p", { class: "version", text: t("versionLine", { version: ctx.version }) }),
    ),
  );
}

async function forget(person) {
  const store = ctx.store;
  await store.forgetPerson(person.id);
  snack(t("nameForgotten", { name: person.name }), {
    label: t("undo"),
    run: () => store.rememberPeople([person.name], person.lastUsed || ""),
  });
}

async function deleteAll() {
  const store = ctx.store;
  const count = store.billRecords.length;
  const ok = await confirmDialog({
    title: t("deleteAllQ", { count }),
    body: t("deleteAllBody"),
    yes: t("deleteAll"),
    danger: true,
  });
  if (!ok) return;
  const removed = await store.clearBills();
  snack(t("allDeleted", { count: removed.length }), {
    label: t("undo"),
    run: async () => {
      for (const values of removed) await store.addBill(values);
    },
  });
}

function earlierCopy(copy) {
  function receipt({ draft, name, date }) {
    const title = name || t("earlierDraft");
    const result = compute(draft, currencyDigits(draft.currency));
    const text = summaryText({ draft, result, name: title, date }, formatters(draft.currency));
    return h(
      "details",
      { class: "earlier-bill" },
      h("summary", {}, date ? title + " · " + date : title),
      h("p", { text }),
    );
  }
  return dialog(
    (close) => [
      h("h2", { text: t("earlierCopy") }),
      h("p", { class: "help", text: t("earlierHelp") }),
      copy.draft ? receipt({ draft: copy.draft }) : null,
      copy.bills.map(receipt),
      copy.people.length
        ? h("p", { class: "help", text: t("people") + " · " + copy.people.map((p) => p.name).join(", ") })
        : null,
      button(t("close"), () => close()),
    ],
    { sheet: true, label: t("earlierCopy") },
  );
}
