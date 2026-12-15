// The app's line icons, drawn for this app on a 24 × 24 grid with round ends, in the text colour: the screens' own
// and one for each category.

const PATHS = {
  exit: ["M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5", "M10 12h10m-4-4 4 4-4 4"],
  back: ["M19 12H5", "M11 6l-6 6 6 6"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  check: ["M5 12.5l4.5 4.5L19 7"],
  plus: ["M12 5v14", "M5 12h14"],
  minus: ["M5 12h14"],
  settings: [
    "M19.19 10.24 L21.49 10.57 L21.49 13.43 L19.19 13.76 L18.33 15.84 L19.73 17.70 L17.70 19.73 L15.84 18.33 " +
      "L13.76 19.19 L13.43 21.49 L10.57 21.49 L10.24 19.19 L8.16 18.33 L6.30 19.73 L4.27 17.70 L5.67 15.84 " +
      "L4.81 13.76 L2.51 13.43 L2.51 10.57 L4.81 10.24 L5.67 8.16 L4.27 6.30 L6.30 4.27 L8.16 5.67 L10.24 4.81 " +
      "L10.57 2.51 L13.43 2.51 L13.76 4.81 L15.84 5.67 L17.70 4.27 L19.73 6.30 L18.33 8.16 Z",
    "M12 8.8a3.2 3.2 0 1 1 0 6.4a3.2 3.2 0 0 1 0-6.4z",
  ],
  search: ["M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13z", "M15.5 15.5L20 20"],
  star: ["M12 3.6l2.55 5.3 5.85.85-4.25 4.1 1 5.8L12 16.9l-5.15 2.75 1-5.8-4.25-4.1 5.85-.85z"],
  swap: ["M8 20V4", "M4.5 7.5L8 4l3.5 3.5", "M16 4v16", "M12.5 16.5L16 20l3.5-3.5"],
  copy: ["M9 8.5h10v12H9z", "M15 5.5V3.5H5v12h2"],
  more: ["M6 12h.01", "M12 12h.01", "M18 12h.01"],
  backspace: ["M9 6h11v12H9l-6-6z", "M12.5 9.5l5 5", "M17.5 9.5l-5 5"],
  chevronDown: ["M5 9l7 7 7-7"],
  chevronUp: ["M5 15l7-7 7 7"],
  chevronRight: ["M9 5l7 7-7 7"],
  list: ["M9 6h11", "M9 12h11", "M9 18h11", "M4.5 6h.01", "M4.5 12h.01", "M4.5 18h.01"],
  history: ["M4 12a8 8 0 1 0 2.4-5.7", "M4 4v4h4", "M12 8v4.5l3 2"],
  info: ["M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18z", "M12 11v6", "M12 7.5h.01"],
  arrow: ["M5 12h14", "M13 6l6 6-6 6"],
  keypad: [
    "M5 4h2v2h-2z",
    "M11 4h2v2h-2z",
    "M17 4h2v2h-2z",
    "M5 10h2v2h-2z",
    "M11 10h2v2h-2z",
    "M17 10h2v2h-2z",
    "M5 16h2v2h-2z",
    "M11 16h2v2h-2z",
    "M17 16h2v2h-2z",
  ],
  coin: [
    "M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18z",
    "M12 7v10",
    "M15 9.5c-.5-1-1.6-1.5-3-1.5-1.8 0-3 .9-3 2s1.2 1.7 3 2 3 .9 3 2-1.2 2-3 2c-1.4 0-2.5-.5-3-1.5",
  ],
  // the categories
  length: ["M3.5 15.5l12-12 5 5-12 12z", "M7.5 11.5l2 2", "M10.5 8.5l2 2", "M13.5 5.5l2 2"],
  mass: ["M6.5 9h11l2.5 11H4z", "M9.5 9a2.5 2.5 0 1 1 5 0"],
  temperature: ["M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z", "M12 9.5v6.5"],
  volume: ["M7 3.5h10", "M8.5 3.5v5L5 19a1.5 1.5 0 0 0 1.4 2h11.2a1.5 1.5 0 0 0 1.4-2L15.5 8.5v-5", "M6.5 14.5h11"],
  cooking: ["M12 3c2.6 0 3.6 2.1 3.6 4.1S14 10.8 12 10.8 8.4 9.1 8.4 7.1 9.4 3 12 3z", "M12 10.8V21"],
  area: ["M4 4h16v16H4z", "M4 12l8-8", "M4 20L20 4", "M12 20l8-8"],
  speed: ["M4 17.5a8 8 0 1 1 16 0", "M12 17.5l4.5-5", "M6.5 12h.01", "M12 9h.01"],
  time: ["M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18z", "M12 7v5l3.5 2"],
  fuel: [
    "M5 20.5V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15.5",
    "M3 20.5h13",
    "M5 10h9",
    "M14 8.5h2l2 2v6.5a1.5 1.5 0 0 0 3 0V9l-3-3",
  ],
  data: [
    "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z",
    "M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6",
    "M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
  ],
  datarate: ["M8 20V5", "M4.5 8.5L8 5l3.5 3.5", "M16 4v15", "M12.5 15.5L16 19l3.5-3.5"],
  energy: ["M13.5 3L5.5 13.5h6L10.5 21l8-10.5h-6z"],
  power: ["M9 3v5", "M15 3v5", "M6 8h12v3a6 6 0 0 1-12 0z", "M12 17v4"],
  pressure: ["M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18z", "M12 12.5l4-4.5", "M8 17h8", "M7 9.5h.01", "M12 7h.01"],
  angle: ["M4 20h16", "M4 20L15 5.5", "M11 20a7 7 0 0 0-2.4-5.3"],
  force: ["M3 12h9", "M9 8.5L12.5 12 9 15.5", "M14.5 6h6v12h-6z"],
  torque: ["M19 12a7 7 0 1 1-2-4.9", "M19.5 3.5v4h-4", "M12 12h.01"],
  frequency: ["M2.5 12c1.5-6 3.5-6 4.75 0s3.25 6 4.75 0 3.5-6 4.75 0 3.25 6 4.75 0"],
};

/** Every icon's name; dev/check-page.mjs checks that each kind of unit has its own. */
export const ICON_NAMES = Object.keys(PATHS);

// The pictures of the six everyday kinds on the start screen's large tiles, drawn for this app on a 64 × 64 grid in
// three tones the style sheet colours for each kind: ink (`a`, `s` and `t` for strokes), a soft tone (`b`, `sb`) and
// the kind's accent (`c`, `sc`).
const PICTURES = {
  length: [
    ["rect", { x: 12, y: 9, width: 10, height: 7, rx: 2, class: "a" }],
    ["rect", { x: 4, y: 14, width: 34, height: 34, rx: 9, class: "a" }],
    ["circle", { cx: 21, cy: 31, r: 9.5, class: "b" }],
    ["circle", { cx: 21, cy: 31, r: 3.5, class: "a" }],
    ["path", { d: "M33 38h25a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H33z", class: "c" }],
    ["path", { d: "M40 38v4M45 38v6M50 38v4M55 38v6", class: "s", "stroke-width": 2 }],
    ["rect", { x: 57.5, y: 35, width: 4, height: 16, rx: 2, class: "a" }],
  ],
  mass: [
    [
      "path",
      { d: "M32 5a9.5 9.5 0 1 1 0 19a9.5 9.5 0 0 1 0-19zm0 5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9z", class: "b" },
    ],
    [
      "path",
      {
        d: "M17 21h30a3 3 0 0 1 2.9 2.3l7.2 29A3 3 0 0 1 54.2 56H9.8a3 3 0 0 1-2.9-3.7l7.2-29A3 3 0 0 1 17 21z",
        class: "a",
      },
    ],
    ["rect", { x: 21, y: 33, width: 22, height: 12, rx: 3.5, class: "c" }],
  ],
  temperature: [
    ["rect", { x: 22, y: 3, width: 16, height: 46, rx: 8, class: "b" }],
    ["circle", { cx: 30, cy: 48, r: 12, class: "c" }],
    ["rect", { x: 26.5, y: 17, width: 7, height: 32, rx: 3.5, class: "c" }],
    ["path", { d: "M43 10h9M43 18h5M43 26h9M43 34h5", class: "s", "stroke-width": 3 }],
  ],
  volume: [
    ["path", { d: "M12 10h34l-2.6 44.2a4 4 0 0 1-4 3.8H18.6a4 4 0 0 1-4-3.8z", class: "b" }],
    ["path", { d: "M13.2 30h31.6l-1.4 24.2a4 4 0 0 1-4 3.8H18.6a4 4 0 0 1-4-3.8z", class: "c" }],
    ["path", { d: "M46 18h6a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4h-7.4", class: "s", "stroke-width": 4 }],
    ["path", { d: "M12 10l-5-4", class: "s", "stroke-width": 4 }],
    ["path", { d: "M20 17h7M20 23h4M20 37h7M20 43h4", class: "s", "stroke-width": 2.5 }],
  ],
  cooking: [
    ["path", { d: "M37 33L52 7", class: "s", "stroke-width": 4.5 }],
    ["ellipse", { cx: 53.5, cy: 7.5, rx: 4.5, ry: 6, transform: "rotate(30 53.5 7.5)", class: "a" }],
    ["path", { d: "M5 31h54c0 14-12 26-27 26S5 45 5 31z", class: "a" }],
    ["path", { d: "M8 31h48c0 3.5-10.7 6.5-24 6.5S8 34.5 8 31z", class: "c" }],
  ],
  speed: [
    ["path", { d: "M9 46a23 23 0 0 1 46 0", class: "sb", "stroke-width": 8 }],
    ["path", { d: "M9 46a23 23 0 0 1 31.3-21.5", class: "sc", "stroke-width": 8 }],
    ["path", { d: "M32 46l13-15", class: "s", "stroke-width": 4.5 }],
    ["circle", { cx: 32, cy: 46, r: 5.5, class: "a" }],
    ["path", { d: "M15 55h34", class: "s", "stroke-width": 3 }],
  ],
};

/** A kind's picture as inline SVG (decorative), or its line icon where it has none. */
export function picture(name) {
  if (!PICTURES[name]) return icon(name, "pic");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("class", "pic");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const [tag, attrs] of PICTURES[name]) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.appendChild(el);
  }
  return svg;
}

/** An icon as inline SVG; decorative (hidden from screen readers) unless the caller labels its button. */
export function icon(name, extraClass = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon" + (extraClass ? " " + extraClass : ""));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of PATHS[name] || PATHS.length) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}
