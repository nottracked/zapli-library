// The earlier copy can contain example records alongside the person's own entries. Its IDs belong only
// to this copy. Look up names and receipts here without opening the editor or running scheduled entries.
import { h, t, button, dialog } from "../ui.mjs";

function line(...parts) {
  return parts.filter((value) => typeof value === "string" && value.trim()).join(" · ");
}

function picture(receipt) {
  const b64 = receipt?.b64;
  if (receipt?.type !== "image/jpeg" || typeof b64 !== "string" || b64.length >= 700000) return null;
  if (!/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(b64)) return null;
  return h("img", { loading: "lazy", src: "data:image/jpeg;base64," + b64, alt: t("receiptPhoto") });
}

function group(key, records, describe) {
  if (!records.length) return null;
  const list = h("ul", { class: "local-records" });
  let shown = 0;
  const draw = () => {
    const end = Math.min(shown + 30, records.length);
    for (; shown < end; shown++) list.appendChild(h("li", {}, describe(records[shown])));
    if (shown < records.length) {
      const more = button(
        t("showMore", { n: Math.min(records.length - shown, 30) }),
        () => {
          footer.textContent = "";
          draw();
        },
        "tonal",
      );
      footer.appendChild(more);
    }
  };
  const footer = h("div");
  draw();
  return h("section", {}, h("h3", { text: t(key) }), list, footer);
}

export function viewLocalCopy(copy) {
  const accounts = new Map(copy.account.map((a) => [a.id, a.name]));
  const categories = new Map(copy.category.map((c) => [c.id, c.name]));
  const main = copy.prefs[0]?.currency || "EUR";
  const entry = (item) => {
    const kind = ["income", "expense", "transfer"].includes(item.kind) ? t(item.kind + "Kind") : "";
    const from = accounts.get(item.account);
    const to = accounts.get(item.toAccount);
    return [
      h("strong", { text: line(item.date || item.nextDue, kind, item.amount || item.expr, item.currency || main) }),
      h("div", { text: line(item.name, categories.get(item.category), item.payee) }),
      h("div", { text: line(from, to && "→ " + to, item.toAmount, item.rate, item.tags) }),
      h("div", { text: line(item.note, item.schedule) }),
    ];
  };
  dialog(
    (close) => [
      h("h2", { class: "dialog-title", text: t("localCopy") }),
      h("p", { class: "help", text: t("localCopyInfo") }),
      group("drafts", copy.drafts, entry),
      group("tabEntries", copy.expense, (e) => [entry(e), picture(copy.receipts?.[e.id])]),
      group("accounts", copy.account, (a) => line(a.name, t("openingBalance"), a.opening, a.currency || main)),
      group("categories", copy.category, (c) => line(categories.get(c.parent), c.name, c.budget)),
      group("recurringEntries", copy.recurring, entry),
      group("rates", copy.rate, (r) => line(r.currency, r.perMain, r.updated)),
      group("settings", copy.prefs, (p) => line(p.currency, p.monthlyBudget && t("monthlyBudget"), p.monthlyBudget)),
      h(
        "div",
        { class: "dialog-actions" },
        button(t("close"), () => close(), "tonal"),
      ),
    ],
    { sheet: true, label: t("localCopy") },
  );
}
