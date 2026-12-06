// Development only (not shipped): screenshots of the main screens in a headless Chromium (dev/browser.mjs), in light
// and dark, at 200 % text, turned, flat and with less motion. Every shot starts from saved values written into
// localStorage before the page loads (games made with the game's own code).
//
//   node dev/shots.mjs --out <dir> [--only name,name]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";
import { answer } from "../package/js/game/ai.mjs";
import { openBrowser, sleep } from "./browser.mjs";

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : null;
};
const OUT = option("--out");
const ONLY = option("--only") ? option("--only").split(",") : null;
if (!OUT) {
  console.error("usage: node dev/shots.mjs --out <dir> [--only a,b]");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });

/** A game played by the computer against itself for some moves, left with the player to move. */
export function played(o, plies, level = 1) {
  const g = M.createGame(Object.assign({ started: 1000 }, o));
  for (let k = 0; k < plies && !g.result; k++)
    M.play(g, answer(Object.assign(M.aiRequest(g, level, 50 + k), { ignoreTime: true })));
  if (g.mode === "ai" && !g.result && M.actor(g) !== "human")
    M.play(g, answer(Object.assign(M.aiRequest(g, level, 9), { ignoreTime: true })));
  return g;
}

const mid = played({ rules: "english", mode: "ai", level: 2, human: R.LIGHT }, 16);
const intl = played({ rules: "international", mode: "ai", level: 3, human: R.LIGHT }, 18);
const dama = played({ rules: "dama", mode: "duo" }, 22);
const duo = played({ rules: "english", mode: "duo" }, 12);
const snap = (g) => ({ snap: M.snapshot(g) });
const base = { seen: true };
const stats = {
  sets: {
    english: {
      levels: [
        { played: 6, won: 5, lost: 1, drawn: 0, streak: 3, best: 4 },
        { played: 9, won: 5, lost: 3, drawn: 1, streak: 1, best: 3 },
        { played: 4, won: 1, lost: 2, drawn: 1, streak: 0, best: 1 },
        {},
      ],
      duo: { played: 3, light: 2, dark: 1, drawn: 0 },
    },
    dama: { levels: [{}, { played: 2, won: 1, lost: 1, drawn: 0, streak: 1, best: 1 }, {}, {}] },
  },
};

export const SHOTS = [
  { name: "home-light", look: "light", hash: "#/", values: { settings: base, game: snap(mid) }, wait: 1600 },
  { name: "home-dark", look: "dark", hash: "#/", values: { settings: base, game: snap(mid) }, wait: 1600 },
  { name: "home-first", look: "light", hash: "#/", values: {}, wait: 1600 },
  { name: "play-light", look: "light", hash: "#/play", values: { settings: base, game: snap(mid) } },
  { name: "play-dark", look: "dark", hash: "#/play", values: { settings: base, game: snap(mid) } },
  {
    name: "play-flat",
    look: "light",
    hash: "#/play",
    values: { settings: Object.assign({ three: false }, base), game: snap(mid) },
  },
  {
    name: "play-intl-dark",
    look: "dark",
    hash: "#/play",
    values: { settings: Object.assign({ board: "marble", pieces: "ruby" }, base), game: snap(intl) },
  },
  {
    name: "play-dama-slate",
    look: "light",
    hash: "#/play",
    values: { settings: Object.assign({ board: "slate", pieces: "jade" }, base), game: snap(dama) },
  },
  { name: "play-calm", look: "light", hash: "#/play", reduce: true, values: { settings: base, game: snap(mid) } },
  { name: "play-text200", look: "light", hash: "#/play", text: 200, values: { settings: base, game: snap(mid) } },
  {
    name: "play-landscape",
    look: "light",
    hash: "#/play",
    size: [915, 412],
    values: { settings: base, game: snap(mid) },
  },
  {
    name: "duo-across-light",
    look: "light",
    hash: "#/play",
    values: { settings: Object.assign({ seat: "across" }, base), game: snap(duo) },
  },
  {
    name: "duo-across-text200",
    look: "dark",
    hash: "#/play",
    text: 200,
    values: { settings: Object.assign({ seat: "across", ui: "sk" }, base), game: snap(duo) },
  },
  {
    name: "duo-pass-light",
    look: "light",
    hash: "#/play",
    values: { settings: Object.assign({ seat: "pass" }, base), game: snap(duo) },
  },
  {
    name: "play-intl-text200",
    look: "light",
    hash: "#/play",
    text: 200,
    values: { settings: base, game: snap(intl) },
  },
  { name: "newgame-light", look: "light", hash: "#/", click: "btn-options", values: { settings: base } },
  { name: "newgame-duo-dark", look: "dark", hash: "#/", click: "btn-duo", values: { settings: base } },
  { name: "settings-dark", look: "dark", hash: "#/", click: "btn-settings", values: { settings: base } },
  {
    name: "settings-text200",
    look: "light",
    hash: "#/",
    click: "btn-settings",
    text: 200,
    values: { settings: Object.assign({ ui: "sk" }, base) },
  },
  { name: "stats-light", look: "light", hash: "#/", click: "btn-stats", values: { settings: base, stats } },
  { name: "help-dark", look: "dark", hash: "#/", click: "btn-help", values: { settings: base } },
  {
    name: "practice-light",
    look: "light",
    hash: "#/practice",
    values: { settings: base, progress: { solved: { 1: true, 2: true, 7: true } } },
  },
  { name: "drill-light", look: "light", hash: "#/practice/1", values: { settings: base } },
  {
    name: "home-sk",
    look: "light",
    hash: "#/",
    values: { settings: Object.assign({ ui: "sk" }, base), game: snap(mid) },
    wait: 1600,
  },
  {
    name: "home-text200-sk",
    look: "light",
    hash: "#/",
    text: 200,
    values: { settings: Object.assign({ ui: "sk" }, base), game: snap(mid) },
    wait: 1600,
  },
];

const errors = [];
const browser = await openBrowser();
try {
  for (const shot of SHOTS) {
    if (ONLY && !ONLY.includes(shot.name)) continue;
    const [width, height] = shot.size || [412, 915];
    const p = await browser.page({
      width,
      height,
      look: shot.look,
      text: shot.text || 100,
      reduce: shot.reduce,
      values: shot.values,
      hash: shot.hash,
      errors,
      name: shot.name,
    });
    await sleep(1500);
    if (shot.click) {
      await p.run(`document.getElementById(${JSON.stringify(shot.click)}).click()`);
      await sleep(700);
    }
    await sleep(shot.wait || 600);
    writeFileSync(join(OUT, `${shot.name}.png`), await p.shot());
    await p.close();
  }
} finally {
  await browser.close();
}
if (errors.length) console.error(errors.join("\n"));
console.log(`shots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
