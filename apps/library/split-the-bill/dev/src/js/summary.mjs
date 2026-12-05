// The text a bill is shared as: the lines of the bill, then what each person pays, or who pays whom back. Plain
// text, so it reads the same in any messaging app.

import { personName } from "./draft.mjs";

/**
 * `bill` = {draft, result, name, date}; `fmt` = {t, money(units), percent(rate), date(iso), units(padText)}.
 * Returns the text.
 */
export function summaryText({ draft, result, name, date }, fmt) {
  const { t, money, percent } = fmt;
  const r = result;
  const lines = [];
  const title = name && name.trim() ? name.trim() : t("billWord");
  lines.push(date ? title + " · " + fmt.date(date) : title);
  lines.push("");
  lines.push(t("lineBill") + ": " + money(r.amount));
  if (r.tax) lines.push((r.taxAdded ? t("lineTaxAdded") : t("lineTaxIn")) + ": " + money(r.tax));
  if (r.service) lines.push(t("lineService") + ": " + money(r.service));
  const tipLabel = r.effectiveTipRate === null ? t("lineTip") : t("lineTipRate", { rate: percent(r.effectiveTipRate) });
  lines.push(tipLabel + ": " + money(r.effectiveTip));
  lines.push(t("lineTotal") + ": " + money(r.total));
  lines.push("");
  const names = draft.people.map((p, i) => personName(p, i, t));
  const named = draft.people.some((p) => p.name && p.name.trim());
  const payer = r.payer ? draft.people.findIndex((p) => p.id === r.payer) : -1;
  if (payer >= 0) {
    lines.push(t("sharePaid", { name: names[payer], amount: money(r.total) }));
    r.parts.forEach((p, i) => {
      if (i !== payer && p.pays > 0) {
        lines.push("• " + t("sharePaysBack", { from: names[i], to: names[payer], amount: money(p.pays) }));
      }
    });
  } else if (r.split === "even" && !named && r.each !== null) {
    lines.push(t("shareEach", { count: r.parts.length, amount: money(r.each) }));
  } else {
    r.parts.forEach((p, i) => lines.push("• " + names[i] + ": " + money(p.pays)));
  }
  if (r.split === "items") {
    const items = draft.items.filter((it) => it.price);
    if (items.length) {
      lines.push("");
      lines.push(t("items") + ":");
      items.forEach((it, k) => {
        const who = it.who.length
          ? it.who
              .map((id) => names[draft.people.findIndex((p) => p.id === id)])
              .filter(Boolean)
              .join(", ")
          : t("everyone");
        const itemName = it.name && it.name.trim() ? it.name.trim() : t("itemN", { n: k + 1 });
        lines.push("• " + itemName + " " + money(fmt.units(it.price)) + " (" + who + ")");
      });
    }
  }
  return lines.join("\n");
}
