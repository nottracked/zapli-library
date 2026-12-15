// Checks the page without a browser (Node 22), on the stand-in of dev/fake-dom.mjs. Each scenario runs in a fresh
// process and fails on any exception:
//  - every element the code looks up by id exists in index.html, once; the version line matches the manifest;
//  - every radio, switch, input and button in index.html has a name in English and in Slovak, and each radio and
//    switch is named by the words in its row; rows, buttons and zoom buttons are at least 48 px high in the CSS, and
//    radios and switches cover their rows; an off switch's edge and thumb stand out by at least 3:1 from the sheet
//    and the thumb from the track, in the light look and both dark ones; the page asks for no icon file;
//  - browser: the first start (its first line, the Play button's line), a game against the computer: a tap shows a
//    preview and places nothing, Place puts the stone, the computer answers, Undo takes both back, a taken point is
//    refused, the moves sheet, Back to the start screen with the game to continue, a new game over one in progress
//    asks first and counts it as a loss, every point named, the zoom line, shown until the player zooms in, and the
//    one-tap switch off for a new player;
//  - win: a saved game one stone from five: the win, its line, the result card, statistics, Replay step by step,
//    Undo after the end (the game stays counted), and the finished game replayed from the statistics;
//  - zapli: inside a stand-in Zapli (its store, haptics, pause event, a Slovak phone): Slovak texts, two players,
//    vibration, the store used and the pause event saving;
//  - settings: large text, a saved one-tap value honoured, the one-tap switch turning it off and on, one tap
//    placing, the zoom line in Slovak also with one tap, crosses and circles, the dark look, Slovak, the version line;
//  - puzzle: today's puzzle: a move that is no four goes back, the solution played point by point with the forced
//    answers, the result, the daily streak on the start screen, the list of puzzles, and Show the win;
//  - renju: Black's forbidden point refused with its reason, and Undo for two players;
//  - swap: the player opens with three stones and the computer picks its colour; then the computer opens and the
//    player picks;
//  - reload: a saved game where the computer is to move: it moves after the page loads; no zoom line on 11 × 11.
// Run: node dev/check-page.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const versionText = "Five in a Row " + JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8")).app.version;
const scenario = process.argv[2];

if (!scenario) {
  const problems = [];
  const html = readFileSync(join(pkg, "index.html"), "utf8");
  const ids = new Map();
  for (const m of html.matchAll(/\sid="([^"]+)"/g)) ids.set(m[1], (ids.get(m[1]) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) problems.push(`id "${id}" appears ${n} times in index.html`);
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".mjs")) {
        const code = readFileSync(path, "utf8");
        for (const m of code.matchAll(/(?:\$|getElementById)\(\s*"([^"]+)"\s*\)/g)) {
          if (!ids.has(m[1])) problems.push(`${entry.name} looks up "#${m[1]}", which index.html does not have`);
        }
      }
    }
  };
  walk(join(pkg, "js"));
  // Ids the code builds from parts.
  const built = ["screen-home", "screen-puzzles", "screen-play", "side-1", "side-2"];
  built.push("side-1-name", "side-1-state", "side-2-name", "side-2-state");
  for (const d of ["new", "moves", "stats", "settings", "help"]) built.push(`btn-${d}-close`, `dlg-${d}`);
  for (const id of built) if (!ids.has(id)) problems.push(`the code builds "#${id}", which index.html does not have`);
  const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
  const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
  const version = /const VERSION = "([^"]+)"/.exec(main);
  if (!version || version[1] !== manifest.app.version) problems.push("the version line differs from the manifest's");
  if (!html.includes('<link rel="icon" href="data:," />'))
    problems.push("no empty icon link: browsers ask for favicon.ico");

  // The board takes the screen's whole width at any text size: the board's room is at least that width plus the zoom
  // buttons' row, and the play screen scrolls the words and buttons around it (an earlier build squeezed it to 60 % at 200 %).
  {
    const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
    const board = readFileSync(join(pkg, "js", "ui", "board.mjs"), "utf8");
    const body = (sel) => {
      const start = css.indexOf(`\n${sel} {`);
      return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
    };
    const room = (/const ZOOM_ROOM = (\d+);/.exec(board) || [])[1];
    const minH =
      /\n\s*min-height: min\(100vw - max\(4px, var\(--safe-l\)\) - max\(4px, var\(--safe-r\)\) \+ (\d+)px, 100dvh\);/;
    const wrapMin = (minH.exec(body(".board-wrap")) || [])[1];
    if (!room || wrapMin !== room) {
      problems.push(
        `the board's room is not the screen's width plus ZOOM_ROOM (${room}px): ${wrapMin || "no such rule"}`,
      );
    }
    if (!/margin: 2px max\(4px, var\(--safe-r\)\) 0 max\(4px, var\(--safe-l\)\);/.test(body(".board-wrap"))) {
      problems.push("the board's side margins differ from those its room is computed with");
    }
    if (!/overflow-y: auto;/.test(body(".play"))) problems.push("the play screen does not scroll at large text");
  }

  // Names: index.html read as a tree. A control's name comes from aria-labelledby (the words of the elements it names,
  // hidden or not), aria-label, data-t-label (the code sets aria-label from it), and for a button its own words; a
  // data-t element says its text in the language, and an element whose text the code sets counts as named.
  const { STRINGS } = await import("../package/js/ui/strings.mjs");
  const tree = { tag: "#root", attrs: {}, children: [], parent: null };
  const byId = new Map();
  const labelFor = new Map();
  const VOID = new Set(["input", "meta", "link", "br", "img", "hr", "source"]);
  let cur = tree;
  for (const m of html.matchAll(
    /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g,
  )) {
    if (m[0].startsWith("<!--")) continue;
    if (m[5] !== undefined) {
      if (m[5].trim()) cur.children.push({ tag: "#text", text: m[5].trim(), attrs: {}, children: [], parent: cur });
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1]) {
      for (let n = cur; n.parent; n = n.parent) {
        if (n.tag === tag) {
          cur = n.parent;
          break;
        }
      }
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] === undefined ? "" : a[2];
    const node = { tag, attrs, children: [], parent: cur };
    cur.children.push(node);
    if (attrs.id) byId.set(attrs.id, node);
    if (tag === "label" && attrs.for) labelFor.set(attrs.for, node);
    if (!m[4] && !VOID.has(tag)) cur = node;
  }
  const filled = new Set(Array.from(main.matchAll(/\$\("([\w-]+)"\)\.textContent\s*=/g), (m) => m[1]));
  const words = (lang, key) => {
    const v = STRINGS[lang][key];
    return typeof v === "string" ? v.trim() : v && typeof v === "object" ? String(v.other || "").trim() : "";
  };
  const textOf = (node, lang, named) => {
    if (node.tag === "#text") return node.text;
    if (!named && node.attrs["aria-hidden"] === "true") return "";
    if ("data-t" in node.attrs) return words(lang, node.attrs["data-t"]);
    if (node.attrs.id && filled.has(node.attrs.id)) return "(set by the code)";
    return node.children
      .map((c) => textOf(c, lang, named))
      .join(" ")
      .trim();
  };
  const labelOf = (node) => {
    for (let n = node.parent; n; n = n.parent) if (n.tag === "label") return n;
    return node.attrs.id ? labelFor.get(node.attrs.id) || null : null;
  };
  const within = (node, box) => {
    for (let n = node; n; n = n.parent) if (n === box) return true;
    return false;
  };
  const nameOf = (node, lang) => {
    const a = node.attrs;
    if (a["aria-labelledby"]) {
      return a["aria-labelledby"]
        .split(/\s+/)
        .map((id) => (byId.has(id) ? textOf(byId.get(id), lang, true) : ""))
        .join(" ")
        .trim();
    }
    if (a["aria-label"]) return a["aria-label"].trim();
    if ("data-t-label" in a) return words(lang, a["data-t-label"]);
    if (node.tag === "button") return textOf(node, lang, false);
    const label = labelOf(node);
    return label ? textOf(label, lang, false) : "";
  };
  const controls = [];
  const collect = (n) => {
    const field = ["input", "select", "textarea", "button"].includes(n.tag) && n.attrs.type !== "hidden";
    if (field || ["switch", "radio", "checkbox", "button", "slider"].includes(n.attrs.role)) controls.push(n);
    n.children.forEach(collect);
  };
  collect(tree);
  if (!controls.some((n) => n.attrs.id === "set-onetap" && n.attrs.role === "switch")) {
    problems.push("no switch #set-onetap for placing with one tap");
  }
  if (controls.length < 40) problems.push(`only ${controls.length} controls read from index.html`);
  const before = problems.length;
  for (const n of controls) {
    const a = n.attrs;
    const kind = a.role || (n.tag === "input" ? a.type || "text" : n.tag);
    const which = a.id ? `#${a.id}` : `${n.tag}[name=${a.name}][value=${a.value}]`;
    for (const lang of ["en", "sk", "cs"])
      if (!nameOf(n, lang)) problems.push(`${kind} ${which} has no name in ${lang}`);
    if (n.tag === "input" && (a.type === "radio" || a.type === "checkbox")) {
      const label = labelOf(n);
      const refs = (a["aria-labelledby"] || "").split(/\s+/).filter(Boolean);
      if (!label || !refs.length || !refs.every((id) => byId.has(id) && within(byId.get(id), label)))
        problems.push(`${kind} ${which} is not named by the words in its row`);
    }
  }
  if (problems.length === before)
    console.log(`names: ${controls.length} controls, each named in English, Slovak and Czech`);

  // Touch targets in the CSS: 48 px at least, and radios and switches cover their rows (border included).
  const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
  const rule = (sel) => {
    const start = css.indexOf(`\n${sel} {`);
    return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
  };
  const px = (body, prop) => Number((new RegExp(`\\n\\s*${prop}:\\s*(\\d+)px;`).exec(body) || [])[1] || 0);
  const sizes = [
    [".zoom-btn", "width"],
    [".zoom-btn", "height"],
    [".icon-btn", "min-width"],
    [".icon-btn", "min-height"],
    [".btn", "min-height"],
    [".choice", "min-height"],
    [".choices.compact .choice", "min-height"],
    [".opt", "min-height"],
  ];
  for (const [sel, prop] of sizes) if (px(rule(sel), prop) < 48) problems.push(`${sel} has ${prop} under 48px`);
  for (const sel of ['.choice input[type="radio"]', ".switch"]) {
    if (!/position: absolute;/.test(rule(sel)) || !/inset: -?\d/.test(rule(sel))) {
      problems.push(`${sel} does not cover its row`);
    }
  }

  // An off switch: its edge and thumb (--switch-off) against the sheet (--surface), and the thumb against the track
  // (--switch-off-track), by WCAG's contrast ratio, in the light look, the phone's dark look and the chosen one.
  const lum = (hex) => {
    const c = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!c) return NaN;
    const ch = [0, 2, 4].map((k) => parseInt(c[1].slice(k, k + 2), 16) / 255);
    const [r, g, b] = ch.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
  const block = (head) => {
    const start = css.indexOf(head);
    return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
  };
  const looks = {
    light: block(":root {"),
    "dark (phone)": block(':root:not([data-theme="light"]) {'),
    "dark (chosen)": block(':root[data-theme="dark"] {'),
  };
  for (const [look, body] of Object.entries(looks)) {
    const v = (name) => (new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6});`).exec(body) || [])[1] || "";
    const sheet = v("--surface");
    const off = v("--switch-off");
    const track = v("--switch-off-track");
    const edge = ratio(off, sheet);
    const thumb = ratio(off, track);
    if (!(edge >= 3 && thumb >= 3)) {
      problems.push(`off switch, ${look}: ${edge.toFixed(2)}:1 against the sheet, ${thumb.toFixed(2)}:1 on its track`);
    } else {
      console.log(
        `off switch, ${look}: ${off} is ${edge.toFixed(2)}:1 on the sheet ${sheet}, ${thumb.toFixed(2)}:1 on the track ${track}`,
      );
    }
  }
  const on = (sel, re) => re.test(rule(sel));
  if (
    !on(".switch::before", /border: 2px solid var\(--switch-off\);/) ||
    !on(".switch::before", /background: var\(--switch-off-track\);/) ||
    !on(".switch::after", /background: var\(--switch-off\);/)
  ) {
    problems.push("the off switch is not drawn in --switch-off on --switch-off-track");
  }
  const scenarios = ["browser", "win", "zapli", "settings", "puzzle", "renju", "swap", "reload"];
  for (const s of scenarios) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), s], { encoding: "utf8" });
    if (r.status !== 0) problems.push(`scenario ${s} failed:\n${(r.stdout + r.stderr).trim()}`);
    else console.log(`scenario ${s}: ok`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("page: ok");
  process.exit(0);
}

const { loadPage, install, advance, doc } = await import("./fake-dom.mjs");
const R = await import("../package/js/game/rules.mjs");
const M = await import("../package/js/game/match.mjs");
const { solveFours } = await import("../package/js/game/ai.mjs");
const { PUZZLES, PUZZLE_SIZE } = await import("../package/js/game/puzzles.mjs");
const { isoDay, daysBetween } = await import("../package/js/core/dates.mjs");
const { rngFor, shuffled } = await import("../package/js/core/rng.mjs");
const { DROP_FALL } = await import("../package/js/ui/art.mjs");

const problems = [];
const check = (cond, what) => {
  if (!cond) problems.push(what);
};
process.on("uncaughtException", (e) => {
  console.error(`exception: ${e && e.stack}`);
  process.exit(1);
});
process.on("unhandledRejection", (e) => {
  console.error(`unhandled rejection: ${e && e.stack}`);
  process.exit(1);
});

loadPage(join(pkg, "index.html"));
const $ = (id) => doc.getElementById(id);
const at = (x, y, n = 15) => y * n + x;

// ---- the host, for the zapli scenario
const kvSets = [];
const haptics = []; // { kind, at }
const appHandlers = {};
const kv = new Map();
const zapli = {
  ready: Promise.resolve(),
  supports: (m) => m === "haptics.impact",
  app: {
    locale: () => "sk-SK",
    on: (name, fn) => {
      appHandlers[name] = fn;
    },
  },
  haptics: {
    impact: (kind) => {
      haptics.push({ kind, at: performance.now() });
      return Promise.resolve();
    },
  },
  data: {
    kv: {
      get: async (k) => kv.get(k),
      set: async (k, v) => {
        kvSets.push(k);
        kv.set(k, JSON.parse(JSON.stringify(v)));
      },
      delete: async (k) => kv.delete(k),
      keys: async () => Array.from(kv.keys()),
    },
  },
};

if (scenario === "settings") globalThis.__textScale = 2;
const env = install(scenario === "zapli" ? { zapli } : {});
$("board-wrap").box = { left: 0, top: 170, width: 390, height: 480 };
const saved = (name) => {
  const raw = env.storage.get(`five-in-a-row/${name}`);
  return raw ? JSON.parse(raw) : null;
};
const put = (name, value) => env.storage.set(`five-in-a-row/${name}`, JSON.stringify(Object.assign({ at: 5 }, value)));
const startAt = (hash) => {
  env.win.history.replaceState({ d: 0 }, "", "#/");
  if (hash !== "#/") env.win.history.pushState({ d: 1 }, "", hash);
};

/** A game made with the game's own code: the moves in turn, Black first. */
function gameWith(o, moves) {
  const g = M.createGame(Object.assign({ started: 1000 }, o));
  for (const i of moves) if (!M.play(g, i).ok) throw new Error(`setup move ${i} refused`);
  return M.snapshot(g);
}

if (scenario === "win") {
  const moves = [at(3, 7), at(3, 9), at(4, 7), at(5, 10), at(5, 7), at(9, 3), at(6, 7), at(12, 12)];
  put("game", { g: gameWith({ mode: "ai", level: 0, n: 15, human: R.BLACK }, moves) });
  startAt("#/play");
}
if (scenario === "renju") {
  const moves = [at(5, 7), at(0, 0), at(6, 7), at(0, 2), at(7, 5), at(0, 4), at(7, 6), at(0, 6)];
  put("game", { g: gameWith({ mode: "duo", n: 15, rule: "renju" }, moves) });
  startAt("#/play");
}
if (scenario === "swap") put("settings", { setup: { level: 1, side: "black", n: 15, rule: "free", opening: "swap" } });
// One tap to place, as an earlier build saved it: it is honoured.
if (scenario === "settings") put("settings", { confirm: false });
if (scenario === "reload") {
  put("game", { g: gameWith({ mode: "ai", level: 1, n: 11, human: R.WHITE }, []) });
  startAt("#/play");
}

await import("../package/js/main.mjs");
await advance(300);

const shown = (name) => !$(`screen-${name}`).hidden;
const hash = () => env.win.location.hash;
const status = () => $("status").textContent;
const cell = (i) => $("cells").children[i];
async function tap(i, times = 2) {
  for (let k = 0; k < times; k++) {
    cell(i).click();
    await advance(80);
  }
}
const movesOf = (slot = "game") => (saved(slot) && saved(slot).g ? saved(slot).g.moves : []);

if (scenario === "browser") {
  check(shown("home") && !shown("play"), "the start screen is not the one shown at start");
  check(!$("btn-play").hidden, "Play is available on a first start");
  check($("play-sub").textContent === "Medium · 15 × 15 · Freestyle", `Play's line: "${$("play-sub").textContent}"`);
  check($("btn-continue").hidden, "a game to continue on a first start");
  $("btn-settings").click();
  check(!$("set-onetap").checked, "one tap to place is on for a new player");
  $("btn-settings-close").click();
  check(/^Puzzle \d+ · win in \d moves$/.test($("daily-sub").textContent), `daily: "${$("daily-sub").textContent}"`);

  $("btn-play").click();
  await advance(100);
  check(hash() === "#/play" && shown("play"), `play at ${hash()}`);
  check($("cells").children.length === 225, `${$("cells").children.length} points on the board`);
  check(status() === "Your move", `status at the start: "${status()}"`);
  check(
    !$("zoom-tip").hidden && $("zoom-tip").textContent === "Pinch the board or tap + to zoom in.",
    "no zoom line on a first 15 × 15 game",
  );
  check($("side-1-name").textContent === "You" && $("side-2-name").textContent === "Computer", "the sides' names");
  check($("side-1").classList.contains("active"), "Black is not shown to move");
  check($("btn-undo").disabled && $("btn-place").disabled, "Undo or Place usable before a move");

  const centre = at(7, 7);
  cell(centre).click();
  await advance(50);
  check(/H8/.test(status()), `a preview's status: "${status()}"`);
  check(!$("btn-place").disabled && $("place-text").textContent === "Place on H8", "Place does not name the point");
  check(movesOf().length === 0, "a single tap placed a stone");
  check(cell(centre).getAttribute("aria-label") === "H8, your stone goes here", "the preview's label");
  $("btn-place").click();
  await advance(60);
  check(movesOf().length === 1, "Place did not place the stone");
  check(status() === "The computer is thinking…", `while the computer thinks: "${status()}"`);
  check($("side-2-state").textContent === "thinking…", `the computer's line: "${$("side-2-state").textContent}"`);
  await advance(1500);
  const reply = movesOf()[1];
  check(movesOf().length === 2, "the computer did not answer");
  check(new RegExp(`^The computer played ${R.coord(15, reply)}\\. Your move\\.$`).test(status()), `"${status()}"`);
  check(
    cell(centre).getAttribute("aria-label") === "H8, Black",
    `a stone's label: ${cell(centre).getAttribute("aria-label")}`,
  );
  check(cell(reply).getAttribute("aria-label").endsWith("White, last move"), "the last move's label");

  $("btn-undo").click();
  await advance(60);
  check(movesOf().length === 0 && status() === "Took back 2 moves", `after Undo: "${status()}"`);
  await tap(centre);
  await advance(1500);
  check(movesOf().length === 2, "the second try was not answered");
  await tap(movesOf()[1], 1);
  check(status() === "That point is taken", `a taken point: "${status()}"`);
  check(movesOf().length === 2, "a taken point was played");

  $("btn-moves").click();
  check($("dlg-moves").open && $("move-list").children.length === 2, "the moves sheet");
  $("btn-moves-close").click();

  env.win.history.back();
  await advance(100);
  check(shown("home") && hash() === "#/", `Back from play: ${hash()}`);
  check(!$("btn-continue").hidden && /move 3$/.test($("continue-sub").textContent), "no game to continue");
  check($("btn-play").hidden && $("btn-options").textContent === "New game", "Continue leads after a move");
  $("btn-continue").click();
  await advance(100);
  check(shown("play") && movesOf().length === 2, "Continue");

  $("btn-new").click();
  check($("dlg-new").open && !$("f-level").hidden, "the new game sheet");
  $("btn-start").click();
  await advance(50);
  check($("dlg-confirm").open, "a new game over one in progress does not ask");
  $("confirm-yes").click();
  await advance(200);
  check(movesOf().length === 0, "the new game is not new");
  check(saved("stats").levels[1].lost === 1, "the game given up is not counted as a loss");
  check(
    saved("recent").list.length === 1 && saved("recent").list[0].resigned,
    "the game given up is not in recent games",
  );
  check(
    $("cells").children.every((b) => b.getAttribute("aria-label")),
    "a point without a name",
  );
  check(!$("zoom-tip").hidden, "the zoom line went before the player zoomed in");
  $("btn-zoom-in").click();
  await advance(400);
  check($("zoom-tip").hidden && saved("settings").zoomTold === true, "the zoom line stays after zooming in");
}

if (scenario === "win") {
  check(shown("play") && status() === "Your move", `status: "${status()}"`);
  await tap(at(7, 7));
  await advance(100);
  const g = saved("game").g;
  check(g.result && g.result.winner === R.BLACK, "five in a row does not win");
  check(status() === "You win!", `status after the win: "${status()}"`);
  check($("side-1").classList.contains("winner"), "the winner's side is not marked");
  check($("btn-hint").disabled && $("btn-place").disabled, "Hint or Place usable after the end");
  await advance(1200);
  check($("dlg-result").open && $("result-title").textContent === "You win!", "no result card");
  check($("result-text").textContent === "Five in a row from D8 to H8.", `"${$("result-text").textContent}"`);
  check($("result-figures").children.length === 3, "the result's figures");
  const st = saved("stats").levels[0];
  check(st.won === 1 && st.played === 1 && st.streak === 1 && st.fastest === 5 && st.clean === 1, "statistics");

  $("btn-review").click();
  await advance(50);
  check(!$("replay-bar").hidden && $("controls").hidden, "Replay does not show its controls");
  check($("rp-pos").textContent === "Move 0 of 9", `replay at "${$("rp-pos").textContent}"`);
  $("btn-rp-next").click();
  check($("rp-pos").textContent === "Move 1 of 9", "Next move");
  check(cell(at(3, 7)).getAttribute("aria-label") === "D8, Black, last move", "the replayed board");
  check(cell(at(7, 7)).getAttribute("aria-label") === "H8, empty", "the replayed board shows later moves");
  $("btn-rp-last").click();
  check($("rp-pos").textContent === "Move 9 of 9", "To the end");
  $("btn-rp-play").click();
  await advance(3000);
  check(/^Move [4-9] of 9$/.test($("rp-pos").textContent), `playing the moves: "${$("rp-pos").textContent}"`);
  $("btn-rp-done").click();
  check($("replay-bar").hidden && !$("controls").hidden, "Done does not end the replay");

  $("btn-undo").click();
  await advance(50);
  const u = saved("game").g;
  check(!u.result && u.counted && u.moves.length === 8, "Undo after the win");
  await tap(at(7, 7));
  await advance(1500);
  check(saved("stats").levels[0].won === 1, "the same game counted twice");
  check(
    Array.from($("result-figures").children).some((li) => /already counted/.test(li.textContent)),
    "no note",
  );
  $("btn-result-close").click();

  env.win.history.back();
  await advance(100);
  $("btn-stats").click();
  check($("dlg-stats").open && $("recent-list").children.length === 1, "recent games");
  check(/^You beat Easy/.test($("recent-list").children[0].textContent), "the recent game's title");
  $("recent-list").children[0].children[0].click();
  await advance(100);
  check(hash() === "#/replay/0" && shown("play") && !$("replay-bar").hidden, `replay from statistics: ${hash()}`);
  check($("play-heading").textContent === "Replay the game", "the replay's heading");
  $("btn-rp-done").click();
  await advance(100);
  check(shown("home"), "Done does not go back");
}

if (scenario === "zapli") {
  check(env.doc.documentElement.lang === "sk", "a Slovak phone does not get Slovak");
  check($("play-sub").textContent === "Stredný · 15 × 15 · Voľné pravidlá", `"${$("play-sub").textContent}"`);
  $("btn-duo").click();
  await advance(100);
  check(status() === "Na ťahu: Čierne", `Slovak status: "${status()}"`);
  check($("side-1-name").textContent === "Čierne", "the sides for two players");
  cell(at(7, 7)).click();
  await advance(80);
  const letGo = performance.now();
  cell(at(7, 7)).click();
  await advance(80);
  check(status() === "Na ťahu: Biele", `after a move: "${status()}"`);
  await advance(100);
  const kinds = haptics.map((h) => h.kind).join(",");
  check(haptics.length >= 2, `vibrations: ${kinds}`);
  // The placing vibration comes with the stone's knock, as it lands (DROP_FALL after the tap, within a frame). An
  // earlier build vibrated as the stone was let go, a tenth of a second before its knock, and this check counted it at once.
  const landing = haptics.filter((h) => h.at > letGo).map((h) => Math.round(h.at - letGo));
  check(
    landing.length === 1 && landing[0] >= DROP_FALL && landing[0] < DROP_FALL + 20,
    `the placing vibration came ${landing.join(", ")} ms after the tap, not with the knock at ${DROP_FALL} ms`,
  );
  await tap(at(8, 8));
  appHandlers.pause();
  await advance(50);
  check(kvSets.includes("five-in-a-row/game"), "the game is not in Zapli's store");
  check(kv.get("five-in-a-row/game").g.moves.length === 2, "the store holds an old game");
  $("btn-undo").click();
  await advance(50);
  check(status() === "Vrátený 1 ťah", `Slovak plural: "${status()}"`);
}

if (scenario === "settings") {
  check(env.doc.documentElement.classList.contains("big-text"), "large text not noticed");
  $("btn-settings").click();
  check($("dlg-settings").open && $("version").textContent === versionText, "the version line");
  check($("set-coords").checked && $("set-vibration").checked && $("set-sound").checked, "the switches' defaults");
  check($("set-onetap").checked, "a saved one-tap value is not honoured");
  $("set-onetap").click();
  check(saved("settings").confirm === true, "the one-tap switch does not turn one tap off");
  $("set-onetap").click();
  const radio = (name, value) => env.doc.querySelectorAll(`input[name="${name}"]`).find((r) => r.value === value);
  radio("style", "paper").click();
  radio("theme", "dark").click();
  radio("ui", "cs").click();
  await advance(50);
  check(
    env.doc.documentElement.lang === "cs" &&
      $("settings-title").textContent === "Nastavení" &&
      saved("settings").ui === "cs",
    "Czech was not applied and saved",
  );
  radio("ui", "sk").click();
  await advance(50);
  check(env.doc.documentElement.dataset.theme === "dark", "the dark look");
  check(env.doc.documentElement.classList.contains("paper"), "crosses and circles");
  check($("settings-title").textContent === "Nastavenia", "the language switch");
  check($("version").textContent === versionText, "the version line translates the name");
  $("btn-settings-close").click();
  $("btn-play").click();
  await advance(100);
  check(
    !$("zoom-tip").hidden && $("zoom-tip").textContent === "Plochu priblížiš dvoma prstami alebo tlačidlom +.",
    `the zoom line with one tap: "${$("zoom-tip").textContent}"`,
  );
  await tap(at(7, 7), 1);
  check(movesOf().length === 1, "one tap does not place with the one-tap switch on");
  check(!$("zoom-tip").hidden, "the zoom line went after a stone with one tap");
  check(cell(at(7, 7)).getAttribute("aria-label") === "H8, Krížiky, posledný ťah", "paper's names");
  const s = saved("settings");
  check(s.confirm === false && s.style === "paper" && s.theme === "dark" && s.ui === "sk", "settings not saved");
}

if (scenario === "puzzle") {
  const day = isoDay(new Date());
  const order = shuffled(
    PUZZLES.map((_, k) => k),
    rngFor("five-in-a-row daily puzzles"),
  );
  const d = daysBetween("2026-01-01", day);
  const idx = order[((d % PUZZLES.length) + PUZZLES.length) % PUZZLES.length];
  $("btn-daily").click();
  await advance(100);
  check(hash() === "#/puzzle/daily" && shown("play"), `the daily puzzle at ${hash()}`);
  check($("play-heading").textContent === "Daily puzzle", "the daily puzzle's heading");
  check(/to move\. Win by fours/.test(status()), `puzzle status: "${status()}"`);
  check(!$("btn-solution").hidden && $("btn-new").hidden, "the puzzle's buttons");
  const current = () => M.normGame(saved("puzzle").g);
  check(current().puzzle === idx + 1, `daily puzzle ${current().puzzle}, expected ${idx + 1}`);

  // A point far from everything is no four: it goes back.
  const cells0 = M.cellsOf(current());
  const far = [0, 14, 210, 224].find((i) => !cells0[i]);
  await tap(far);
  check(status().startsWith("That is not a four"), `a wrong move: "${status()}"`);
  check(current().moves.length === 0, "the wrong move stayed");

  // The win, point by point.
  for (let step = 0; step < 12 && !current().result; step++) {
    const g = current();
    const r = solveFours(g.n, "free", M.cellsOf(g), g.human, 12, 3000);
    if (!r) {
      problems.push("the solver finds no win in the puzzle");
      break;
    }
    await tap(r.line[0]);
    await advance(700);
    if (!current().result) check(/^Forced: the other side blocks on/.test(status()), `"${status()}"`);
  }
  check(current().result && current().result.winner === current().human, "the puzzle is not solved");
  await advance(1200);
  check($("dlg-result").open && $("result-title").textContent === "Solved!", "no Solved card");
  check($("btn-again").textContent === "Next puzzle", "the puzzle's next button");
  const p = saved("progress");
  check(p.days.includes(day) && p.solved[idx + 1] === day, "the solved puzzle is not recorded");
  $("btn-result-close").click();
  env.win.history.back();
  await advance(100);
  check($("daily-sub").textContent === "Solved today", `daily line: "${$("daily-sub").textContent}"`);
  check(!$("daily-streak").hidden && $("daily-streak").textContent === "1 day in a row", "the daily streak");
  check($("puzzles-sub").textContent === `1 of ${PUZZLES.length} solved`, "the puzzles' count");
  $("btn-puzzles").click();
  await advance(100);
  const tiles = $("puzzle-list").children.filter((c) => c.tagName === "DIV");
  check(tiles.reduce((n, div) => n + div.children.length, 0) === PUZZLES.length, "puzzle tiles");
  check(
    tiles.some((div) => div.children.some((b) => b.className === "tile solved")),
    "no solved tile",
  );
  void PUZZLE_SIZE;

  // Show the win: the solution plays itself, and the puzzle does not count as solved.
  const other = idx === 0 ? 2 : 1;
  env.win.location.hash = `#/puzzle/${other}`;
  await advance(100);
  check(current().puzzle === other && current().moves.length === 0, `puzzle ${other} does not open fresh`);
  $("btn-solution").click();
  await advance(12000);
  check(current().result && saved("puzzle").shown, "Show the win does not play the win");
  check(!saved("progress").solved[other], "a shown solution counts as solved");
  check($("result-text").textContent === "Here is one way to win.", `"${$("result-text").textContent}"`);
}

if (scenario === "renju") {
  check(status() === "Black to move", `status: "${status()}"`);
  await tap(at(7, 7), 1);
  check(status() === "Black may not play H8: it would make two open threes", `forbidden: "${status()}"`);
  check(movesOf().length === 8, "a forbidden point was played");
  $("btn-undo").click();
  await advance(50);
  check(movesOf().length === 7 && status() === "Took back 1 move", `Undo for two: "${status()}"`);
}

if (scenario === "swap") {
  $("btn-play").click();
  await advance(100);
  check(status().startsWith("Swap: place three stones"), `swap status: "${status()}"`);
  for (const i of [at(7, 7), at(8, 8), at(6, 8)]) await tap(i);
  await advance(2000);
  let g = saved("game").g;
  check(g.chosen && g.moves.length >= 3, "the computer did not choose a colour");
  if (g.human === R.WHITE) check(/^The computer takes Black\./.test(status()) || /Your move/.test(status()), status());
  else check(g.moves.length === 4 && /Your move/.test(status()), `after the computer took White: "${status()}"`);

  // Now the computer opens.
  $("btn-new").click();
  env.doc
    .querySelectorAll('input[name="side"]')
    .find((r) => r.value === "white")
    .click();
  $("btn-start").click();
  await advance(50);
  if ($("dlg-confirm").open) $("confirm-yes").click();
  await advance(1500);
  g = saved("game").g;
  check(g.moves.length === 3 && !g.chosen, `the computer's opening: ${g.moves.length} stones`);
  check(!$("swap-bar").hidden && status() === "Pick your colour. White moves next.", `"${status()}"`);
  $("btn-take-white").click();
  await advance(50);
  check(saved("game").g.human === R.WHITE && status() === "Your move", `after taking White: "${status()}"`);
}

if (scenario === "reload") {
  check(shown("play"), "the saved game is not shown");
  check($("zoom-tip").hidden, "a zoom line on an 11 × 11 board");
  await advance(1500);
  check(movesOf().length === 1 && movesOf()[0] === at(5, 5, 11), "the computer did not move after the page loaded");
  check(/Your move/.test(status()), `status: "${status()}"`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
process.exit(0);
