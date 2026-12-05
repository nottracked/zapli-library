// Big amounts that fit their line: a long amount at a large text size is scaled down, never cut. Every screen's big
// amounts are fitted once the screen is laid out, and again when the window changes size.

/**
 * How text `need` px wide fits into `room` px: null when it fits as it is, otherwise the scale (rounded down, so the
 * scaled text is never wider than the room) and the px the text's box gives back, so the line keeps the room's width.
 */
export function fitPlan(room, need) {
  if (!(room > 0) || !(need > 0) || need <= room) return null;
  return { scale: Math.floor((room / need) * 10000) / 10000, pull: Math.ceil(need - room) };
}

/**
 * Scales the text of each `.fit` element (its `.fit-in` span) down until it fits the element's width. Scaling keeps
 * the phone's own text size untouched, which font sizes set here would not. Does nothing to a screen not laid out.
 */
export function fitAmounts(root) {
  for (const el of root.querySelectorAll(".fit")) {
    const inner = el.querySelector(".fit-in");
    if (!inner) continue;
    inner.style.transform = "";
    inner.style.marginLeft = "";
    inner.style.marginRight = "";
    const style = getComputedStyle(el);
    const caret = el.querySelector(".caret");
    // One pixel to spare: the element's width is whole pixels, the text's is not.
    const room =
      el.clientWidth -
      (parseFloat(style.paddingLeft) || 0) -
      (parseFloat(style.paddingRight) || 0) -
      (caret ? caret.offsetWidth + 4 : 0) -
      1;
    const plan = fitPlan(room, inner.getBoundingClientRect().width);
    if (!plan) continue;
    const align = style.textAlign;
    const right = align === "right" || align === "end";
    const center = align === "center";
    inner.style.transformOrigin = right ? "right center" : center ? "center center" : "left center";
    inner.style.transform = `scale(${plan.scale})`;
    if (center) {
      inner.style.marginLeft = -Math.ceil(plan.pull / 2) + "px";
      inner.style.marginRight = -Math.ceil(plan.pull / 2) + "px";
    } else inner.style[right ? "marginLeft" : "marginRight"] = -plan.pull + "px";
  }
}
