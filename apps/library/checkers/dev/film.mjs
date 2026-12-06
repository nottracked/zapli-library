// Development only (not shipped): the moving moments frame by frame in a headless Chromium (dev/browser.mjs), on a
// clock the script moves, each as one contact sheet: a triple capture that ends in a crowning on the 3D board (light
// and dark), the same on the flat board, the calm version (less motion asked for), the opening drop, a flying
// king's long capture in dáma, and a two-player move with the players across the table (the board stays) and
// passing the phone (the board turns to the next player once the move has landed). With --sheet <script> each
// film's frames are also joined into one image by that script (called as: node <script> sheet <out.png> <frames>).
//
//   node dev/film.mjs --out <dir> [--only name,name] [--sheet <script>]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";
import { openBrowser, sleep } from "./browser.mjs";

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : null;
};
const OUT = option("--out");
const ONLY = option("--only") ? option("--only").split(",") : null;
if (!OUT) {
  console.error("usage: node dev/film.mjs --out <dir> [--only a,b] [--sheet <script>]");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const SHEET = option("--sheet");

// A triple jump for light that ends on the far row: 49 over 42, 28 and 12, landing on 3 and crowned.
const TRIPLE = [".b...b..", "....b...", ".......b", "....b...", "........", "..b...w.", ".w......", "w...w..."].join(
  "\n",
);
// A flying king in dáma: the light king on a1 flies over c3, turns at d4 and takes b6, landing on a7.
const FLY = ["...b....", "........", ".b......", "......b.", "........", "..b.....", ".....w..", "W......."].join("\n");

function gameFrom(text, rules, side) {
  const r = R.ruleset(rules);
  return M.createGame({ rules, mode: "duo", start: { b: Array.from(R.boardFromText(text, r.n)), side }, started: 5 });
}

// A two-player game from the start, dark to move: its first legal move.
const DUO = M.createGame({ rules: "english", mode: "duo", started: 5 });
const DUO_MOVE = M.legal(DUO)[0];

const FILMS = [
  {
    name: "capture-crown-3d-light",
    look: "light",
    g: gameFrom(TRIPLE, "english", R.LIGHT),
    taps: [49, 3],
    ms: 1900,
    frames: 8,
  },
  {
    name: "capture-crown-3d-dark",
    look: "dark",
    g: gameFrom(TRIPLE, "english", R.LIGHT),
    taps: [49, 3],
    ms: 1900,
    frames: 8,
    settings: { board: "marble", pieces: "ruby" },
  },
  {
    name: "capture-crown-flat",
    look: "light",
    g: gameFrom(TRIPLE, "english", R.LIGHT),
    taps: [49, 3],
    ms: 1900,
    frames: 8,
    settings: { three: false },
  },
  {
    name: "capture-calm",
    look: "light",
    g: gameFrom(TRIPLE, "english", R.LIGHT),
    taps: [49, 3],
    ms: 400,
    frames: 6,
    reduce: true,
  },
  {
    name: "flying-king-3d",
    look: "light",
    g: gameFrom(FLY, "dama", R.LIGHT),
    taps: [56, 8],
    ms: 1700,
    frames: 8,
    settings: { board: "slate", pieces: "jade" },
  },
  { name: "opening-drop-3d", look: "light", start: true, ms: 1100, frames: 6 },
  {
    name: "duo-across",
    look: "light",
    g: DUO,
    taps: [DUO_MOVE.from, DUO_MOVE.to],
    ms: 1400,
    frames: 8,
    settings: { seat: "across" },
  },
  {
    name: "duo-pass",
    look: "dark",
    g: DUO,
    taps: [DUO_MOVE.from, DUO_MOVE.to],
    ms: 1400,
    frames: 8,
    settings: { seat: "pass" },
  },
];

const errors = [];
const browser = await openBrowser();
try {
  for (const film of FILMS) {
    if (ONLY && !ONLY.includes(film.name)) continue;
    const values = { settings: Object.assign({ seen: true }, film.settings || {}) };
    if (film.g) values.game = { snap: M.snapshot(film.g) };
    const p = await browser.page({
      look: film.look,
      reduce: film.reduce,
      values,
      hash: film.g ? "#/play" : "#/",
      film: true,
      errors,
      name: film.name,
    });
    // Let the page start on real time: three.js arrives and the 3D board is built.
    for (let i = 0; i < 20; i++) {
      await p.advance(50);
      await sleep(150);
    }
    if (film.start) {
      await p.run(`document.getElementById("btn-play").click()`);
      await p.advance(16);
      await sleep(300);
    } else {
      for (const sq of film.taps) {
        await p.run(`document.querySelector('.cell[data-sq="${sq}"]').click()`);
        await p.advance(16);
      }
    }
    const files = [];
    const step = film.ms / (film.frames - 1);
    for (let k = 0; k < film.frames; k++) {
      if (k) await p.advance(step);
      await sleep(120);
      const f = join(OUT, `${film.name}-${k}.png`);
      writeFileSync(f, await p.shot());
      files.push(f);
    }
    const kind = await p.run(`document.documentElement.classList.contains("deep") ? "3d" : "flat"`);
    console.log(`${film.name}: ${kind}`);
    if (SHEET)
      execFileSync("node", [SHEET, "sheet", join(OUT, `film-${film.name}.png`), ...files], { stdio: "ignore" });
    else console.log(files.join("\n"));
    await p.close();
  }
} finally {
  await browser.close();
}
if (errors.length) console.error(errors.join("\n"));
console.log(`films in ${OUT}`);
process.exit(errors.length ? 1 : 0);
