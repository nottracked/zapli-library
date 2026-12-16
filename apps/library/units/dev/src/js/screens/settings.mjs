// Settings: significant digits and powers of ten, how numbers are written, the everyday pairs, the language, the
// keys' vibration and click, the recent conversions, how it works, where the factors come from, and the version line.

import { unitOf } from "../units.mjs";
import { convert } from "../convert.mjs";
import { q } from "../exact.mjs";
import { NUMBER_STYLES, formatValue } from "../format.mjs";
import { systemOf } from "../regions.mjs";
import { button, chip, confirmDialog, ctx, dialog, h, snack, switchRow, t, topBar } from "../ui.mjs";
import { vibrationAvailable } from "../feedback.mjs";

export const MIN_SIG = 3;
export const MAX_SIG = 15;

function card(title, ...children) {
  return h("section", { class: "card set" }, h("h2", { class: "row-title", text: title }), children);
}

export function render() {
  const store = ctx.store;
  const s = store.settings;
  const sig = s.sig || 6;
  const mile = convert(q(1), unitOf("length", "mi"), unitOf("length", "km"));
  const example = formatValue(mile, { sig, sci: s.sci !== false, locale: ctx.numberLocale }).text;
  const styleExample = (locale) => formatValue(q(12345, 10), { sig: 6, locale: locale || ctx.phone }).text;
  const styles = Object.entries(NUMBER_STYLES).map(([key, locale]) =>
    chip(
      key === "auto" ? t("phoneStyle", { example: styleExample(null) }) : styleExample(locale),
      (s.numberStyle || "auto") === key,
      () => store.saveSettings({ numberStyle: key }),
    ),
  );
  const systems = [
    ["auto", t("pairsAuto") + " · " + t("system_" + systemOf(ctx.phone))],
    ["metric", t("system_metric")],
    ["us", t("system_us")],
    ["uk", t("system_uk")],
  ];
  const languages = [
    ["auto", t("phoneLanguage")],
    ["en", "English"],
    ["sk", "Slovenčina"],
    ["cs", "Čeština"],
  ];
  const recentCount = store.recents.length;
  return h(
    "div",
    { class: "screen settings" },
    topBar({ title: t("settings"), onBack: () => ctx.back() }),
    card(
      t("results"),
      h(
        "div",
        { class: "row stepper-row" },
        h(
          "div",
          { class: "row-text" },
          h("span", { class: "row-title-sm", id: "sig-title", text: t("sigDigits") }),
          h("span", { class: "row-help", text: t("sigExample", { value: example }) }),
        ),
        h(
          "div",
          { class: "stepper", role: "group", "aria-labelledby": "sig-title" },
          button(t("fewerDigits"), () => store.saveSettings({ sig: Math.max(MIN_SIG, sig - 1) }), "icon", {
            iconName: "minus",
            disabled: sig <= MIN_SIG,
          }),
          h("span", { class: "count", "aria-live": "polite", text: String(sig) }),
          button(t("moreDigits"), () => store.saveSettings({ sig: Math.min(MAX_SIG, sig + 1) }), "icon", {
            iconName: "plus",
            disabled: sig >= MAX_SIG,
          }),
        ),
      ),
      switchRow("sci-switch", t("sci"), s.sci !== false, (on) => store.saveSettings({ sci: on }), t("sciHelp")),
      h("h3", { class: "sub-title", id: "style-title", text: t("numberStyle") }),
      h("div", { class: "chips", role: "group", "aria-labelledby": "style-title" }, styles),
    ),
    card(
      t("pairsFor"),
      h("p", { class: "help", text: t("pairsHelp") }),
      h(
        "div",
        { class: "chips", role: "group", "aria-label": t("pairsFor") },
        systems.map(([key, label]) =>
          chip(label, (s.system || "auto") === key, () => store.saveSettings({ system: key })),
        ),
      ),
    ),
    card(
      t("language"),
      h(
        "div",
        { class: "chips", role: "group", "aria-label": t("language") },
        languages.map(([key, label]) =>
          chip(label, (s.lang || "auto") === key, () => store.saveSettings({ lang: key })),
        ),
      ),
    ),
    card(
      t("keys"),
      vibrationAvailable()
        ? switchRow("vibration-switch", t("vibration"), s.vibration !== false, (on) =>
            store.saveSettings({ vibration: on }),
          )
        : null,
      switchRow("sound-switch", t("sound"), Boolean(s.sound), (on) => store.saveSettings({ sound: on })),
    ),
    card(
      t("yourData"),
      h("p", { class: "help", text: recentCount ? t("recentSaved", { count: recentCount }) : t("noRecent") }),
      recentCount
        ? button(t("clearRecent"), clearRecent, "outlined", { iconName: "history", extraClass: "danger-text" })
        : null,
    ),
    store.earlier ? button(t("earlierCopy"), () => earlierCopy(store.earlier), "outlined") : null,
    card(
      t("howItWorks"),
      h(
        "ul",
        { class: "how" },
        ["how1", "how2", "how3", "how4", "how5", "how6"].map((k) => h("li", { text: t(k) })),
      ),
    ),
    h(
      "section",
      { class: "about" },
      h("h2", { class: "row-title", text: t("about") }),
      h("p", { class: "help", text: t("aboutText") }),
      h("p", { class: "help", text: t("currencyTitle") + ". " + t("currencyNote") }),
      h("p", { class: "help", text: t("sourcesText") }),
      h("p", { class: "version", text: t("versionLine", { version: ctx.version }) }),
    ),
  );
}

function earlierCopy(copy) {
  const group = (title, items) => {
    const lines = items.flatMap((item) => {
      const from = unitOf(item.category, item.fromUnit);
      const to = unitOf(item.category, item.toUnit);
      if (!from || !to) return [];
      const amount = typeof item.input === "string" ? item.input.slice(0, 100).replace("|", " · ") + " " : "";
      return [h("li", { text: amount + from.sym + " → " + to.sym })];
    });
    return lines.length ? card(title, h("ul", { class: "how" }, lines)) : null;
  };
  return dialog(
    (close) => [
      h("h2", { text: t("earlierCopy") }),
      h("p", { class: "help", text: t("earlierHelp") }),
      group(t("favorites"), copy.favorites),
      group(t("recent"), copy.recents),
      group(t("earlierInputs"), copy.inputs),
      button(t("close"), () => close()),
    ],
    { sheet: true, label: t("earlierCopy") },
  );
}

async function clearRecent() {
  const store = ctx.store;
  const ok = await confirmDialog({
    title: t("clearRecent"),
    body: t("recentSaved", { count: store.recents.length }),
    yes: t("clearRecent"),
    danger: true,
  });
  if (!ok) return;
  const removed = await store.clearRecents();
  snack(t("recentCleared", { count: removed.length }), { label: t("undo"), run: () => store.restoreRecents(removed) });
}
