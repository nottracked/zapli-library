// The pieces of the bill's picture that several screens draw: a person's token (a glossy disc in their own colour
// with their initial), the paper strips a bill tears into (one per person, as long as their share of the largest,
// with the extra cent as a coin on top), and the receipt's printed lines with dotted leaders.

import { changedFrom, rolling } from "./motion.mjs";
import { h } from "./ui.mjs";

/** A colour for the person with index `i`: hues spread around the wheel so neighbours differ. */
export function hueOf(i) {
  return String((i * 67 + 18) % 360);
}

/** A person's colour, kept by their id ("p3" is the third person added), so removing someone recolours nobody. */
export function hueFor(person, i) {
  const n = /^p(\d+)$/.exec((person && person.id) || "");
  return hueOf(n ? Number(n[1]) - 1 : i);
}

/** The letter in a person's circle: their initial, or their number while they have no name. */
export function badge(person, i) {
  return person && person.name && person.name.trim() ? initial(person.name) : String(i + 1);
}

export function initial(name) {
  const first = String(name || "").trim()[0];
  return first ? first.toLocaleUpperCase() : "?";
}

/**
 * A token: decorative (the name is always written next to it). With `key` it is a keyed piece: it pops in the first
 * time it shows and glides when it moves.
 */
export function token(text, hue, { size = "", key = null, delay = 0, enter = "pop" } = {}) {
  return h("span", {
    class: "token" + (size ? " " + size : ""),
    style: "--hue:" + hue,
    "aria-hidden": "true",
    "data-flip": key,
    "data-enter": key ? enter : null,
    "data-delay": key && delay ? String(Math.round(delay)) : null,
    text,
  });
}

/** How long each strip is, 0 to 1: its share of the largest share (the largest is 1). */
export function stripLengths(pays) {
  const high = Math.max(0, ...pays);
  return pays.map((p) => (high > 0 ? Math.max(0, Math.min(1, p / high)) : 1));
}

/** When each extra cent's coin drops (ms from the tear), one after another in the order of the people. */
export function coinDelays(extras, start = 0) {
  let k = 0;
  return extras.map((extra) => (extra ? start + 820 + 260 * k++ : null));
}

export const MAX_STRIPS = 12;

export const SHREDS = 6;

/** A few scraps of paper along the tear, thrown off once when the strips first come down. */
function shreds(scope, start) {
  return h(
    "span",
    { class: "shreds", "aria-hidden": "true" },
    Array.from({ length: SHREDS }, (_, k) =>
      h("span", {
        class: "shred",
        style: `--x:${(8 + ((k * 53) % 84)).toFixed(0)}%`,
        "data-flip": `${scope}shred:${k}`,
        "data-enter": "shred",
        "data-i": String(k),
        "data-delay": String(start + 70 + (k % 5) * 28),
      }),
    ),
  );
}

/**
 * The strips a bill tears into. `rows`: {id, name, named, badge, hue, pays, extra, text}; `scope` keeps the keys
 * of two screens apart; `start` delays the whole tear (ms). Read in order it says each amount and whose it is.
 */
export function stripRow(rows, { scope, label, start = 0, extraLabel = "" }) {
  const n = rows.length;
  const lengths = stripLengths(rows.map((r) => r.pays));
  const coins = coinDelays(
    rows.map((r) => r.extra),
    start,
  );
  return h(
    "ul",
    { class: "strips" + (n > 6 ? " many" : ""), "aria-label": label, "data-frame": "" },
    h("li", { class: "shred-row", "aria-hidden": "true" }, shreds(scope, start)),
    rows.map((r, i) =>
      h(
        "li",
        { class: "strip-col", "data-flip": `${scope}col:${r.id}` },
        h(
          "span",
          {
            class: "strip",
            style: `--k:${lengths[i].toFixed(3)}`,
            "data-flip": `${scope}strip:${r.id}`,
            "data-size": "h",
            "data-enter": "tear",
            "data-i": String(i),
            "data-n": String(n),
            "data-delay": String(start + 80 + i * 70),
            "data-sound": i === 0 ? "tear" : null,
            "data-buzz": i === 0 ? "medium" : null,
            "data-pulse": changedFrom(`${scope}hop:${r.id}`, r.text) ? "hop" : null,
          },
          h(
            "span",
            { class: "strip-amount fit" },
            h("span", { class: "fit-in ticker" }, rolling(`${scope}amt:${r.id}`, r.text)),
          ),
        ),
        // The extra cent lies on the strip as a coin; it drops out from under the receipt once the strips are down.
        r.extra
          ? h("span", {
              class: "coin",
              title: extraLabel || null,
              "aria-hidden": "true",
              "data-flip": `${scope}coin:${r.id}`,
              "data-enter": "drop",
              "data-delay": String(coins[i]),
              "data-sound": "coin",
              "data-sound-at": "365",
              "data-pitch": String(1 + (i % 4) * 0.06),
            })
          : null,
        token(r.badge, r.hue, { key: `${scope}tok:${r.id}`, delay: start + i * 45 }),
        h("span", { class: "strip-name" + (r.named ? "" : " quiet"), text: r.name }),
      ),
    ),
  );
}

/** A printed line of the receipt: the label, dots, the amount (rolling). `key` makes it print in when it first shows. */
export function receiptLine(label, amount, { key, cls = "", delay = 0 } = {}) {
  return h(
    "div",
    {
      class: "rline" + (cls ? " " + cls : ""),
      "data-flip": key || null,
      "data-enter": key ? "print" : null,
      "data-delay": key && delay ? String(delay) : null,
    },
    h("dt", { class: "rline-label", text: label }),
    h("dd", { class: "rline-amount ticker" }, key ? rolling("line:" + key, amount) : amount),
  );
}
