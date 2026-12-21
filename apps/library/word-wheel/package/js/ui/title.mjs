// The moment a new wheel arrives: its title ("Wheel 40" with the number large, or the daily wheel's date) rises over
// the crossword, a light sweeps across it, a row of copper stones counts the wheel's letters, and it clears as the
// squares are dealt in. It never stands in the way: it takes no touch, any touch or key ends it at once, a new title
// replaces the one before, and nothing of it stays behind. With reduced motion it is a still card for a moment.
// It moves by transform and opacity only (css/app.css, .wheel-title).

/** How long the title stays, in milliseconds: the moving one, and the still one of reduced motion. */
export const TITLE_MS = 2200;
export const TITLE_STILL_MS = 1500;
// The card's way in and its way out; between them it stands fully shown, long enough to read the number.
const IN_MS = 260;
const OUT_MS = 340;

/**
 * The title's words for a wheel `g` ({ kind, day, puzzle }): an endless wheel's word and its number in the game's
 * language ("Wheel" and "40", the start screen's own words), or a daily wheel's line ("Today · 21 December").
 * `level` is the journey's wheel (0 for the first), `number` the language's number format.
 */
export function titleOf({ t, number, longDate, today }, g, level) {
  if (g.kind === "daily") {
    return { word: "", number: "", line: t(g.day === today ? "todayLabel" : "dailyLabel", { date: longDate(g.day) }) };
  }
  return { word: t("endlessLabel", { n: "" }).trim(), number: number(level + 1), line: "" };
}

/** `layer` is the page's effects layer; `still()` says whether the phone asks for reduced motion. */
export function createTitle(layer, { still }) {
  let current = null;

  function end() {
    if (!current) return;
    const c = current;
    current = null;
    document.removeEventListener("pointerdown", end, true);
    document.removeEventListener("keydown", end, true);
    window.clearTimeout(c.timer);
    for (const a of c.anims) a.cancel();
    c.el.remove();
  }

  const part = (parent, cls, text) => {
    const el = document.createElement("span");
    el.className = cls;
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  };

  /**
   * Shows the title over `rect` (the crossword's box): `text` from titleOf, `letters` the wheel's letter count, and
   * `grew` whether the journey's wheels just grew a letter (its stones then shine).
   */
  function show(text, rect, { letters = 0, grew = false } = {}) {
    end();
    const calm = still();
    const el = document.createElement("div");
    el.className = calm ? "wheel-title still" : "wheel-title";
    el.style.left = `${rect.left}px`;
    el.style.top = `${rect.top}px`;
    el.style.width = `${rect.width}px`;
    el.style.height = `${rect.height}px`;
    const card = part(el, "wt-card");
    if (text.line) part(card, "wt-line", text.line);
    else {
      part(card, "wt-word", text.word);
      part(card, "wt-num", text.number);
    }
    const stones = letters ? part(card, grew ? "wt-dots grew" : "wt-dots") : null;
    const dots = [];
    for (let i = 0; i < letters; i++) dots.push(part(stones, "wt-dot"));
    const sweep = calm ? null : part(card, "wt-sweep");
    layer.appendChild(el);
    current = { el, anims: [], timer: window.setTimeout(end, calm ? TITLE_STILL_MS : TITLE_MS) };
    document.addEventListener("pointerdown", end, true);
    document.addEventListener("keydown", end, true);
    if (calm || typeof card.animate !== "function") return;
    const run = (target, frames, options) => current.anims.push(target.animate(frames, { fill: "both", ...options }));
    run(
      card,
      [
        { opacity: 0, transform: "translateY(18px) scale(0.84)", easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
        { opacity: 1, transform: "translateY(0) scale(1.03)", offset: IN_MS / TITLE_MS, easing: "ease-out" },
        { opacity: 1, transform: "translateY(0) scale(1)", offset: 1 - OUT_MS / TITLE_MS, easing: "ease-in" },
        { opacity: 0, transform: "translateY(-14px) scale(1.08)" },
      ],
      { duration: TITLE_MS },
    );
    const num = card.querySelector(".wt-num, .wt-line");
    run(
      num,
      [
        { opacity: 0, transform: "scale(1.7)" },
        { opacity: 1, transform: "scale(0.95)", offset: 0.55 },
        { opacity: 1, transform: "scale(1)" },
      ],
      { duration: 560, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" },
    );
    run(sweep, [{ transform: "translateX(-160%) skewX(-18deg)" }, { transform: "translateX(420%) skewX(-18deg)" }], {
      duration: 640,
      delay: 260,
      easing: "ease-in-out",
    });
    dots.forEach((dot, i) =>
      run(
        dot,
        [
          { opacity: 0, transform: "translateY(8px) scale(0.3)" },
          { opacity: 1, transform: "translateY(0) scale(1.15)", offset: 0.6 },
          { opacity: 1, transform: "translateY(0) scale(1)" },
        ],
        { duration: 300, delay: 240 + i * 45, easing: "ease-out" },
      ),
    );
  }

  return {
    show,
    end,
    get showing() {
      return current !== null;
    },
  };
}
