// "Who owes what" as a big card to hold up to the table: each person's token and amount in large type, settling in
// one after another. When one person paid, a picture comes first: an arrow from everyone else to the payer's token
// with a coin travelling along each, then who pays them back how much. Turned sideways the list shows two columns.

import { compute, personName } from "../draft.mjs";
import { currencyDigits, formatMoney, formatPercent } from "../format.mjs";
import { canAnimate, nudge, rolling, settle } from "../motion.mjs";
import { badge, hueFor, token } from "../receipt.mjs";
import { play } from "../sound.mjs";
import { button, ctx, h, t, topBar } from "../ui.mjs";

const SVG = "http://www.w3.org/2000/svg";

/** An SVG element: s("circle", {cx: 1}, child, …). */
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const child of children.flat()) if (child) el.appendChild(child);
  return el;
}

/** A point of the curve from `a` through the pull of `c` to `b`, at `f` (0 to 1). */
export function curvePoint(a, c, b, f) {
  const g = 1 - f;
  return { x: g * g * a.x + 2 * g * f * c.x + f * f * b.x, y: g * g * a.y + 2 * g * f * c.y + f * f * b.y };
}

/**
 * Where the payer and the others stand in the picture (a 320 × 200 box): the payer at the top, the others along a
 * shallow arc below, each with the curve its money takes to the payer.
 */
export function moneyLayout(count) {
  const top = { x: 160, y: 48, r: 30 };
  const spacing = count > 1 ? Math.min(72, 276 / (count - 1)) : 0;
  const r = Math.max(12, Math.min(22, spacing ? spacing / 2 - 6 : 22));
  const others = [];
  for (let k = 0; k < count; k++) {
    const u = count > 1 ? (k - (count - 1) / 2) / ((count - 1) / 2) : 0;
    const x = 160 + (k - (count - 1) / 2) * spacing;
    const y = 150 + 12 * (1 - u * u);
    const from = { x, y: y - r - 3 };
    const to = { x: 160 + (x - 160) * 0.22, y: top.y + top.r + 7 };
    const pull = { x: x + (160 - x) * 0.15, y: (from.y + to.y) / 2 + 4 };
    others.push({ x, y, r, from, to, pull });
  }
  return { top, others };
}

function gradient(id, hue) {
  return s(
    "radialGradient",
    { id, cx: "0.5", cy: "0.5", r: "0.6", fx: "0.34", fy: "0.28" },
    s("stop", { offset: "0", "stop-color": `hsl(${hue} 95% 84%)` }),
    s("stop", { offset: "0.45", "stop-color": `hsl(${hue} 72% 50%)` }),
    s("stop", { offset: "1", "stop-color": `hsl(${hue} 62% 34%)` }),
  );
}

function disc(x, y, r, hue, letter, name, id) {
  return s(
    "g",
    { class: "pic-token" },
    s("circle", { cx: x, cy: y + r * 0.12, r, class: "pic-shadow" }),
    s("circle", { cx: x, cy: y, r, fill: `url(#${id})` }),
    s(
      "text",
      { x, y: y + r * 0.36, "font-size": (r * 0.95).toFixed(1), class: "pic-letter" },
      document.createTextNode(letter),
    ),
    name
      ? s(
          "text",
          { x, y: y + r + 14, "font-size": "11.5", class: "pic-name" },
          document.createTextNode(name.length > 9 ? name.slice(0, 8) + "…" : name),
        )
      : null,
  );
}

/** The picture of the money moving back to the one who paid (up to ten people paying back). */
function moneyPicture(draft, payerIndex, debtors) {
  if (!debtors.length || debtors.length > 10) return null;
  const { top, others } = moneyLayout(debtors.length);
  const payer = draft.people[payerIndex];
  const defs = s(
    "defs",
    {},
    s(
      "marker",
      {
        id: "pic-head",
        viewBox: "0 0 10 10",
        refX: "7",
        refY: "5",
        markerWidth: "7",
        markerHeight: "7",
        orient: "auto",
      },
      s("path", { d: "M1 1 L9 5 L1 9 Z", class: "pic-head" }),
    ),
    s(
      "radialGradient",
      { id: "pic-coin", cx: "0.5", cy: "0.5", r: "0.6", fx: "0.35", fy: "0.3" },
      s("stop", { offset: "0", "stop-color": "#fff3c4" }),
      s("stop", { offset: "0.5", "stop-color": "#f2b628" }),
      s("stop", { offset: "1", "stop-color": "#b47a0c" }),
    ),
    gradient("pic-g-payer", hueFor(payer, payerIndex)),
    debtors.map(({ i }, k) => gradient("pic-g-" + k, hueFor(draft.people[i], i))),
  );
  const arrows = others.map((o) =>
    s("path", {
      d: `M${o.from.x.toFixed(1)} ${o.from.y.toFixed(1)} Q${o.pull.x.toFixed(1)} ${o.pull.y.toFixed(1)} ${o.to.x.toFixed(1)} ${o.to.y.toFixed(1)}`,
      class: "pic-arrow",
      "marker-end": "url(#pic-head)",
    }),
  );
  const coins = others.map(() =>
    s(
      "g",
      { class: "pic-coin" },
      s("circle", { cx: 0, cy: 0, r: 11, fill: "url(#pic-coin)" }),
      s("circle", { cx: 0, cy: 0, r: 7.5, class: "pic-coin-ring" }),
      s("circle", { cx: -3.5, cy: -4, r: 2.2, class: "pic-coin-glint" }),
    ),
  );
  const named = (p, i) => (p.name.trim() ? p.name.trim() : t("personN", { n: i + 1 }));
  const svg = s(
    "svg",
    { class: "money-pic", viewBox: "0 0 320 200", "aria-hidden": "true", focusable: "false" },
    defs,
    arrows,
    // The payer's name is the card's heading; under their token it would sit on the arrows.
    disc(top.x, top.y, top.r, hueFor(payer, payerIndex), badge(payer, payerIndex), "", "pic-g-payer"),
    others.map((o, k) => {
      const { i } = debtors[k];
      return disc(
        o.x,
        o.y,
        o.r,
        hueFor(draft.people[i], i),
        badge(draft.people[i], i),
        named(draft.people[i], i),
        "pic-g-" + k,
      );
    }),
    coins,
  );
  return { svg, coins, others };
}

/** The coins set off along their arrows, one after another, twice; each tinks as it reaches the payer. */
function sendCoins(pic) {
  if (!pic || !canAnimate()) return;
  pic.coins.forEach((coin, k) => {
    const o = pic.others[k];
    const frames = [];
    const steps = 16;
    for (let n = 0; n <= steps; n++) {
      const f = n / steps;
      const p = curvePoint(o.from, o.pull, o.to, f);
      frames.push({
        transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${(1 - 0.25 * f).toFixed(2)})`,
        opacity: f < 0.1 ? f * 10 : f > 0.88 ? (1 - f) * 8 : 1,
        offset: f,
      });
    }
    const delay = 650 + k * 170;
    nudge(coin, frames, { duration: 1050, delay, iterations: 2, easing: "ease-in-out", fill: "none" });
    play("coin", { at: (delay + 1000) / 1000, pitch: 1 + (k % 5) * 0.05 });
  });
}

export function render() {
  const draft = ctx.store.draft;
  const digits = currencyDigits(draft.currency);
  const r = compute(draft, digits);
  const m = (units) => formatMoney(units, draft.currency, ctx.numberLocale, digits);
  const bar = topBar({ title: draft.name.trim() || t("whoOwes"), onBack: () => ctx.back() });
  if (!r.amount) {
    return h(
      "div",
      { class: "screen table" },
      bar,
      h(
        "div",
        { class: "empty" },
        h("h2", { text: t("tableEmpty") }),
        h("p", { text: t("tableEmptyHelp") }),
        button(t("backToBill"), () => ctx.back(), "filled"),
      ),
    );
  }
  const names = draft.people.map((p, i) => personName(p, i, t));
  const named = draft.people.some((p) => p.name.trim());
  const payer = r.payer ? draft.people.findIndex((p) => p.id === r.payer) : -1;
  // Rows settle one after another; their amounts roll in from nothing.
  const row = (i, label, amount, k) => {
    const id = draft.people[i].id;
    const delay = 140 + k * 90;
    return h(
      "li",
      { class: "big-row", "data-flip": "big:" + id, "data-enter": "rise", "data-delay": String(delay) },
      token(badge(draft.people[i], i), hueFor(draft.people[i], i), {
        size: "big",
        key: "bigtok:" + id,
        delay: delay + 80,
      }),
      h("span", { class: "big-name", text: label }),
      h(
        "span",
        { class: "big-amount fit" },
        h("span", { class: "fit-in ticker" }, rolling("big:" + id, m(amount), { from: "", delay: delay + 60 })),
      ),
    );
  };
  let body;
  let pic = null;
  if (payer >= 0) {
    const debtors = r.parts.map((p, i) => ({ i, pays: p.pays })).filter((d) => d.i !== payer && d.pays);
    pic = moneyPicture(draft, payer, debtors);
    body = [
      h("p", { class: "big-lead", text: t("payBack", { name: names[payer] }) }),
      pic ? h("div", { class: "pic-wrap" }, pic.svg) : null,
      h(
        "ul",
        { class: "big-list" },
        debtors.map((d, k) => row(d.i, names[d.i], d.pays, k)),
      ),
    ];
  } else if (r.split === "even" && !named && r.each !== null) {
    const lineUp = draft.people.length <= 12;
    body = [
      h("p", { class: "big-lead", text: t("eachPays") }),
      h(
        "p",
        { class: "huge-amount fit", "data-flip": "huge", "data-enter": "rise" },
        h("span", { class: "fit-in ticker" }, rolling("huge", m(r.each), { from: "", delay: 120 })),
      ),
      h("p", { class: "big-sub", text: t("peopleCount", { count: r.parts.length }) }),
      lineUp
        ? h(
            "div",
            { class: "line-up", "aria-hidden": "true" },
            draft.people.map((p, i) =>
              token(badge(p, i), hueFor(p, i), { size: "big", key: "line:" + p.id, delay: 260 + i * 70 }),
            ),
          )
        : null,
    ];
  } else {
    body = h(
      "ul",
      { class: "big-list" },
      r.parts.map((p, i) => row(i, names[i], p.pays, i)),
    );
  }
  const tipText =
    r.effectiveTipRate === null
      ? t("tipIs", { amount: m(r.effectiveTip) })
      : t("tipWithRate", { amount: m(r.effectiveTip), rate: formatPercent(r.effectiveTipRate, ctx.numberLocale, 1) });
  const card = h(
    "div",
    { class: "big-card", "data-frame": "" },
    body,
    h(
      "p",
      { class: "big-foot" },
      h("span", { text: t("totalIs", { amount: m(r.total) }) }),
      h("span", { text: tipText }),
    ),
  );
  // Once the card is on the page: the rows settle, the tokens line up, the money travels.
  requestAnimationFrame(() => {
    settle(card, new Map());
    sendCoins(pic);
  });
  return h("div", { class: "screen table" }, bar, card);
}
