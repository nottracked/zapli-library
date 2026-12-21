// The pictures of the start screen's two cards, drawn as SVG from the saved values: the journey's card shows the
// wheels played before as a path of copper stones leading to the wheel in play (its letters on a disc, its number in
// the middle, a ring filled to the share of its words found) and the next wheel waiting; today's card shows a
// calendar leaf with the day's date under a rising sun. Both are decoration: the cards' texts say the same in words.
// Colours come from the style sheet (css/app.css, "the start screen's pictures"), so both themes draw them.

const NS = "http://www.w3.org/2000/svg";

function add(parent, tag, attrs = {}, text) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
}

// A number in a circle of radius r: the font shrinks as the number gets longer ("3 551").
function label(parent, x, y, r, text, cls) {
  const size = Math.min(r * 0.95, (r * 1.75) / Math.max(1, text.length * 0.62));
  add(parent, "text", { x, y: y + size * 0.36, class: cls, "font-size": size.toFixed(1) }, text);
}

// The disc's letters sit on a circle, as on the wheel itself (js/ui/wheel-view.mjs): the first at the top.
function letterAt(i, n, radius) {
  const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

/**
 * The journey: `n` is the wheel in play (1 for the first), `letters` its letters as shown (none before it is made),
 * `found` and `total` its words, `number(n)` the language's number format.
 */
export function drawJourney(svg, { n, letters, found, total, number }) {
  svg.textContent = "";
  add(svg, "circle", { cx: 240, cy: 76, r: 82, class: "art-warm" });
  // The way so far, then the wheels before this one, the nearest the largest.
  const stones = [
    [16, 132, 11],
    [56, 118, 12],
    [100, 102, 13],
    [142, 86, 14],
  ];
  const before = stones.slice(Math.max(0, 4 - (n - 1)));
  // The way from the first stone shown to the disc, one path for each number of stones.
  const ways = [
    "",
    "M120 92C130 90 136 88 142 86S170 80 178 80",
    "M76 110C88 106 94 104 100 102S130 90 142 86 170 80 178 80",
    "M30 126C44 122 50 119 56 118S88 106 100 102 130 90 142 86 170 80 178 80",
    "M-6 138C24 138 36 122 56 118S88 106 100 102 130 90 142 86 170 80 178 80",
  ];
  if (before.length) add(svg, "path", { d: ways[before.length], class: "art-way" });
  add(svg, "path", { d: "M300 54C310 44 314 34 322 26", class: "art-way next" });
  before.forEach(([x, y, r], i) => {
    const g = add(svg, "g", { class: "art-stone" });
    add(g, "circle", { cx: x, cy: y + 2.5, r, class: "art-shadow" });
    add(g, "circle", { cx: x, cy: y, r, class: "art-done" });
    add(g, "ellipse", { cx: x - r * 0.25, cy: y - r * 0.45, rx: r * 0.5, ry: r * 0.24, class: "art-shine" });
    label(g, x, y, r, number(n - before.length + i), "art-num");
  });
  // The wheel in play: a ring of its words found, its disc with a copper rim, its letters and its number.
  const wheel = add(svg, "g", { transform: "translate(240 76)" });
  add(wheel, "circle", { r: 67, class: "art-track" });
  const share = total > 0 ? Math.min(1, found / total) : 0;
  const around = 2 * Math.PI * 67;
  if (share > 0) {
    add(wheel, "circle", {
      r: 67,
      class: "art-arc",
      "stroke-dasharray": `${(around * share).toFixed(1)} ${around.toFixed(1)}`,
      transform: "rotate(-90)",
    });
  }
  add(wheel, "circle", { r: 58, cy: 5, class: "art-shadow" });
  add(wheel, "circle", { r: 58, class: "art-disc" });
  add(wheel, "circle", { r: 27, class: "art-dash" });
  const shown = letters.slice(0, 7);
  shown.forEach((letter, i) => {
    const [x, y] = letterAt(i, shown.length, 38);
    add(wheel, "circle", { cx: x.toFixed(2), cy: (y + 1.5).toFixed(2), r: 12.5, class: "art-lip" });
    add(wheel, "circle", { cx: x.toFixed(2), cy: y.toFixed(2), r: 12.5, class: "art-tile" });
    add(wheel, "text", { x: x.toFixed(2), y: (y + 4.6).toFixed(2), class: "art-letter" }, letter);
  });
  add(wheel, "circle", { r: 17, class: "art-hub" });
  label(wheel, 0, 0, 16, number(n), "art-now");
  // The next wheel, waiting.
  add(svg, "circle", { cx: 324, cy: 22, r: 11, class: "art-next" });
  label(svg, 324, 22, 11, number(n + 1), "art-next-num");
}

/** Today: a calendar leaf with the month, the day and the weekday in the game's language, under a sun. */
export function drawToday(svg, { day, lang }) {
  svg.textContent = "";
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const part = (opts) => {
    try {
      return new Intl.DateTimeFormat(lang, { ...opts, timeZone: "UTC" }).format(date);
    } catch (e) {
      return "";
    }
  };
  const month = part({ month: "short" }).replace(/\.$/, "").toUpperCase();
  const weekday = part({ weekday: "long" }).toUpperCase();
  add(svg, "circle", { cx: 84, cy: 34, r: 44, class: "art-sun-glow" });
  add(svg, "path", {
    d: "M84 6v6M84 56v6M56 34h6M106 34h6M64.2 14.2l4.2 4.2M99.6 49.6l4.2 4.2M64.2 53.8l4.2-4.2M99.6 18.4l4.2-4.2",
    class: "art-rays",
  });
  add(svg, "circle", { cx: 84, cy: 34, r: 17, class: "art-sun" });
  const leaf = add(svg, "g", { transform: "rotate(-7 48 74)", class: "art-leaf" });
  add(leaf, "rect", { x: 18, y: 43, width: 66, height: 74, rx: 10, class: "art-leaf-shadow" });
  add(leaf, "rect", { x: 16, y: 38, width: 66, height: 74, rx: 10, class: "art-paper" });
  add(leaf, "path", { d: "M16 48a10 10 0 0 1 10-10h46a10 10 0 0 1 10 10v8H16z", class: "art-band" });
  add(leaf, "text", { x: 49, y: 52.5, class: "art-month", "font-size": month.length > 4 ? 9 : 11 }, month);
  add(leaf, "text", { x: 49, y: 92, class: "art-day" }, String(d));
  add(leaf, "text", { x: 49, y: 105, class: "art-weekday", "font-size": weekday.length > 8 ? 7.5 : 9 }, weekday);
  add(leaf, "rect", { x: 30, y: 33, width: 5, height: 11, rx: 2.5, class: "art-ring" });
  add(leaf, "rect", { x: 63, y: 33, width: 5, height: 11, rx: 2.5, class: "art-ring" });
}
