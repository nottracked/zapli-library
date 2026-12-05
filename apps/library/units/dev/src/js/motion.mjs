// Motion: digits that roll when a value changes, the two sides of the pair trading places on a swap, a small pop for
// the star. Every effect is short (under half a second), never waits for anything and never blocks a tap; with the
// phone's "reduce motion" on, or where the browser has no Web Animations, values simply change in place.

/** True when the phone asks for less motion. */
export function reducedMotion() {
  try {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

const canAnimate = () => !reducedMotion() && typeof Element !== "undefined" && "animate" in Element.prototype;

const SPRING = "cubic-bezier(0.22, 1.25, 0.36, 1)";
const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const isDigit = (c) => c >= "0" && c <= "9";

/** Where a number's text is lined up with its earlier self: at the decimal mark, or after the last character. */
function anchorOf(text, decimal) {
  const at = text.indexOf(decimal);
  return at < 0 ? text.length : at;
}

/**
 * Fills `box` with `text`, one span a character. Digits that differ from `before` at the same place (lined up at the
 * decimal mark) roll: the new one comes in from below when the value grew (`dir` 1) or from above when it shrank,
 * while the old one leaves the other way. New places fade in. Returns `box`.
 */
export function rollText(box, text, before, { dir = 1, decimal = "." } = {}) {
  box.textContent = "";
  const roll = canAnimate() && typeof before === "string" && before !== text;
  const anchorNew = anchorOf(text, decimal);
  const anchorOld = roll ? anchorOf(before, decimal) : 0;
  const chars = [...text];
  chars.forEach((ch, i) => {
    const span = document.createElement("span");
    span.className = "ch";
    span.textContent = ch;
    box.appendChild(span);
    if (!roll) return;
    const old = before[anchorOld + (i - anchorNew)];
    if (old === ch) return;
    if (old !== undefined && isDigit(ch) && isDigit(old)) {
      const ghost = document.createElement("span");
      ghost.className = "ch-ghost";
      ghost.setAttribute("aria-hidden", "true");
      ghost.textContent = old;
      span.appendChild(ghost);
      span.animate([{ transform: `translateY(${dir * 0.55}em)` }, { transform: "none" }], {
        duration: 320,
        easing: SPRING,
      });
      ghost
        .animate(
          [
            { transform: "none", opacity: 1 },
            { transform: `translateY(${-dir * 1.1}em)`, opacity: 0 },
          ],
          { duration: 170, easing: EASE_OUT, fill: "forwards" },
        )
        .finished.then(() => ghost.remove())
        .catch(() => ghost.remove());
    } else if (old === undefined) {
      span.animate(
        [
          { transform: "translateY(0.3em) scale(0.7)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 260, easing: SPRING },
      );
    }
  });
  return box;
}

/** The last character typed pops in. */
export function popLast(box) {
  if (!canAnimate()) return;
  const spans = box.querySelectorAll(".ch");
  const last = spans[spans.length - 1];
  if (!last) return;
  last.animate(
    [
      { transform: "translateY(0.25em) scale(0.6)", opacity: 0.2 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 240, easing: SPRING },
  );
}

/** Where the two sides of the pair are now, measured before a swap redraws them. */
export function measureSides(root) {
  const a = root && root.querySelector(".side.from .side-main");
  const b = root && root.querySelector(".side.to .side-main");
  return a && b ? { from: a.getBoundingClientRect().top, to: b.getBoundingClientRect().top } : null;
}

/** After a swap: the new "from" side slides up from where "to" was and the other way round; the arrows turn. */
export function playSwap(root, before) {
  if (!before || !canAnimate()) return;
  const a = root.querySelector(".side.from .side-main");
  const b = root.querySelector(".side.to .side-main");
  const arrows = root.querySelector(".btn.swap .icon");
  if (!a || !b) return;
  const da = before.to - a.getBoundingClientRect().top;
  const db = before.from - b.getBoundingClientRect().top;
  const timing = { duration: 460, easing: SPRING };
  a.animate([{ transform: `translateY(${da}px)` }, { transform: "none" }], timing);
  b.animate([{ transform: `translateY(${db}px)` }, { transform: "none" }], timing);
  if (arrows) arrows.animate([{ transform: "rotate(-180deg)" }, { transform: "none" }], timing);
}

/** A short pop (the star when it lights up, the copy button when it copied). */
export function pop(el) {
  if (!el || !canAnimate()) return;
  el.animate([{ transform: "scale(0.6)" }, { transform: "scale(1.25)" }, { transform: "none" }], {
    duration: 420,
    easing: EASE_OUT,
  });
}
