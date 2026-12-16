// The app's line icons, drawn on a 24 × 24 grid with round ends, in the text colour.

const PATHS = {
  exit: ["M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5", "M10 12h10m-4-4 4 4-4 4"],
  back: ["M19 12H5", "M11 6l-6 6 6 6"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  check: ["M5 12.5l4.5 4.5L19 7"],
  plus: ["M12 5v14", "M5 12h14"],
  minus: ["M5 12h14"],
  history: ["M4 12a8 8 0 1 0 2.4-5.7", "M4 4v4h4", "M12 8v4.5l3 2"],
  settings: [
    "M19.19 10.24 L21.49 10.57 L21.49 13.43 L19.19 13.76 L18.33 15.84 L19.73 17.70 L17.70 19.73 L15.84 18.33 " +
      "L13.76 19.19 L13.43 21.49 L10.57 21.49 L10.24 19.19 L8.16 18.33 L6.30 19.73 L4.27 17.70 L5.67 15.84 " +
      "L4.81 13.76 L2.51 13.43 L2.51 10.57 L4.81 10.24 L5.67 8.16 L4.27 6.30 L6.30 4.27 L8.16 5.67 L10.24 4.81 " +
      "L10.57 2.51 L13.43 2.51 L13.76 4.81 L15.84 5.67 L17.70 4.27 L19.73 6.30 L18.33 8.16 Z",
    "M12 8.8a3.2 3.2 0 1 1 0 6.4a3.2 3.2 0 0 1 0-6.4z",
  ],
  share: [
    "M7 12a2.5 2.5 0 1 1 0 .01",
    "M17 6a2.5 2.5 0 1 1 0 .01",
    "M17 18a2.5 2.5 0 1 1 0 .01",
    "M9.2 10.8l5.6-3.3",
    "M9.2 13.2l5.6 3.3",
  ],
  save: ["M6 4h12v16l-6-4-6 4z"],
  table: ["M4 6h16v12H4z", "M4 10h16", "M10 10v8"],
  people: [
    "M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z",
    "M3.5 19a5.5 5.5 0 0 1 11 0",
    "M16 11a2.5 2.5 0 1 0 0-5",
    "M17 14a4.5 4.5 0 0 1 3.5 5",
  ],
  backspace: ["M9 6h11v12H9l-6-6z", "M12.5 9.5l5 5", "M17.5 9.5l-5 5"],
  trash: ["M5 7h14", "M9 7V4.5h6V7", "M7 7l1 13h8l1-13", "M10.5 11v5.5", "M13.5 11v5.5"],
  undo: ["M9 7L4 12l5 5", "M4 12h10a4.5 4.5 0 0 1 0 9h-3"],
  chevronDown: ["M5 9l7 7 7-7"],
  chevronUp: ["M5 15l7-7 7 7"],
  chevronRight: ["M9 5l7 7-7 7"],
  receipt: ["M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z", "M9 8h6", "M9 12h6", "M9 16h3"],
  fresh: ["M6 3h8l4 4v14H6z", "M14 3v4h4", "M12 10v7", "M8.5 13.5h7"],
  info: ["M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18z", "M12 11v6", "M12 7.5h.01"],
  warning: ["M12 4l9 16H3z", "M12 10v4.5", "M12 17.5h.01"],
  arrow: ["M5 12h14", "M13 6l6 6-6 6"],
  keypad: [
    "M5 3h2v2h-2z",
    "M11 3h2v2h-2z",
    "M17 3h2v2h-2z",
    "M5 9h2v2h-2z",
    "M11 9h2v2h-2z",
    "M17 9h2v2h-2z",
    "M5 15h2v2h-2z",
    "M11 15h2v2h-2z",
    "M17 15h2v2h-2z",
    "M11 20h2v2h-2z",
  ],
  coin: [
    "M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18z",
    "M12 7v10",
    "M15 9.5c-.5-1-1.6-1.5-3-1.5-1.8 0-3 .9-3 2s1.2 1.7 3 2 3 .9 3 2-1.2 2-3 2c-1.4 0-2.5-.5-3-1.5",
  ],
};

/** An icon as inline SVG; decorative (hidden from screen readers) unless the caller labels its button. */
export function icon(name, extraClass = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon" + (extraClass ? " " + extraClass : ""));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of PATHS[name] || PATHS.info) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

export const ICON_NAMES = Object.keys(PATHS);
