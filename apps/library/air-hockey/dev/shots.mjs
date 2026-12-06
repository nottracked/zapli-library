// Screenshots, filmstrips and the two-finger check of the page in a headless Chromium (Playwright's cached headless
// shell, or any Chrome named in CHROME), driven over the DevTools protocol with nothing but Node.
//
//   node dev/shots.mjs --out <dir> [--only name,name]   every screen in light and dark, at 100 % and 200 % text,
//                                                        upright and sideways, in English and Slovak
//   node dev/shots.mjs --film --out <dir>                the moments that move, a folder of frames each: a goal
//                                                        with its replay, a hard shot's trail, the start screen
//   node dev/shots.mjs --touch                           two fingers at once (not a picture: it checks and exits
//                                                        1 on a fault)
//
// It reports script errors, anything wider than the screen, switches and choices under 48 × 48 px and button labels
// on more than two lines, and always closes the browser. The page's table is read through index.html?probe. The
// browser and its pages come from dev/browser.mjs.

import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as M from "../package/js/game/match.mjs";
import { CHROME, launch, sleep } from "./browser.mjs";

const option = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const OUT = resolve(option("--out") || join(tmpdir(), "air-hockey-shots"));
const ONLY = option("--only") ? option("--only").split(",") : null;
const FILM = process.argv.includes("--film");
const TOUCH = process.argv.includes("--touch");
if (!CHROME) {
  console.error("No Chromium: set CHROME to a Chrome or headless shell.");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });

// Fictional statistics for the screenshots.
const STATS = {
  matches: 23,
  wins: [5, 6, 3, 1],
  losses: [0, 2, 3, 2],
  draws: [0, 1, 0, 0],
  twoPlayer: 4,
  practice: 3,
  practiceGoals: 41,
  goalsFor: 102,
  goalsAgainst: 77,
  fastest: 2484,
  longestRally: 19,
  seconds: 6120,
  streak: 2,
  bestStreak: 4,
  tables: { classic: 14, bumpers: 5, comeback: 3, twin: 4 },
};

/**
 * A match saved part-way, for the page to resume, with the near player to serve and, if `aside`, the far mallet off
 * to the side (so a straight shot scores for the screenshot).
 */
function savedMatch(opts, near, far, aside = false) {
  let m = M.createMatch(opts);
  for (let s = 1; m.serve !== "near" && s < 50; s++) m = M.createMatch({ ...opts, seed: opts.seed + s });
  m.score = { near, far };
  const snap = M.snapshot(m);
  if (aside) Object.assign(snap.mallets[1], { x: 60, y: 60, tx: 60, ty: 60 });
  return { match: snap };
}

/**
 * A page of the browser with the fictional statistics, the language and settings in `settings`, and the stored
 * values in `extra`; it can take a screenshot with its checks (`shot`) and a run of frames (`film`).
 */
async function openPage(browser, { lang = "en", settings = {}, extra = {}, ...opts }) {
  const values = Object.assign(
    { stats: STATS, settings: Object.assign({ ui: lang, seenHelp: true }, settings) },
    extra,
  );
  const p = await browser.page({ ...opts, values });
  const { errors, evaluate } = p;
  return Object.assign(p, {
    async shot(name) {
      writeFileSync(join(OUT, `${name}.png`), await p.png());
      const wide = await evaluate(
        `Array.from(document.querySelectorAll("body *")).filter((e) => { const r = e.getBoundingClientRect(); return r.width && e.offsetParent !== null && r.right > innerWidth + 1 && getComputedStyle(e).position !== "fixed" && !e.closest(".band"); }).slice(0, 5).map((e) => e.id || e.className || e.tagName).join(", ")`,
      );
      if (wide) errors.push(`${name}: wider than the screen: ${wide}`);
      const faults = await evaluate(`(() => {
  const out = [];
  for (const e of document.querySelectorAll("input, button")) {
    const r = e.getBoundingClientRect();
    if (e.offsetParent !== null && r.width && (r.width < 47.5 || r.height < 47.5))
      out.push(\`\${e.id || e.name + "=" + e.value} is \${Math.round(r.width)} × \${Math.round(r.height)} px\`);
  }
  for (const b of document.querySelectorAll(".btn, .seg span")) {
    if (b.offsetParent === null) continue;
    const tops = new Set();
    const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) tops.add(Math.round(r.top));
    }
    if (tops.size > 2) out.push(\`"\${b.textContent.trim()}" takes \${tops.size} lines\`);
  }
  return out.join(", ");
})()`);
      if (faults) errors.push(`${name}: ${faults}`);
    },
    async film(name, n, gap) {
      const dir = join(OUT, name);
      mkdirSync(dir, { recursive: true });
      for (let i = 0; i < n; i++) {
        writeFileSync(join(dir, `${String(i + 1).padStart(2, "0")}.png`), await p.png());
        await sleep(gap);
      }
    },
  });
}

/** In the page: pointer events at table points, as fingers: [[type, id, x, y, waitMs], ...]. */
const touches = (steps) => `(async () => {
  const st = document.getElementById("stage");
  const c = document.getElementById("table").getBoundingClientRect();
  const box = window.airHockeyProbe().box;
  const at = (id, x, y) => ({ clientX: c.left + box.left + x * box.scale, clientY: c.top + box.top + y * box.scale, pointerId: id, pointerType: "touch", bubbles: true, cancelable: true, isPrimary: id === 1 });
  for (const [type, id, x, y, wait] of ${JSON.stringify(steps)}) {
    st.dispatchEvent(new PointerEvent(type, at(id, x, y)));
    await new Promise((res) => setTimeout(res, wait || 16));
  }
})()`;

/** A straight shot from below the served puck through it, up the table. */
function strike(x = 180, from = 610, to = 330, frames = 10) {
  const steps = [["pointerdown", 1, x, from, 30]];
  for (let i = 1; i <= frames; i++) steps.push(["pointermove", 1, x, from + ((to - from) * i) / frames, 16]);
  steps.push(["pointerup", 1, x, to, 20]);
  return touches(steps);
}

const SCENES = [
  ["home-light", { width: 412, height: 915 }, async (p) => p.open("#/", 1200)],
  [
    "home-dark",
    { width: 412, height: 915, look: "dark", settings: { opponent: "human", table: "bumpers" } },
    async (p) => p.open("#/", 1200),
  ],
  [
    "home-dark-scrolled",
    { width: 412, height: 915, look: "dark", settings: { mode: "timed" } },
    async (p) => {
      await p.open("#/", 1000);
      await p.evaluate(`document.getElementById("home-scroll").scrollTop = 700`);
      await sleep(300);
    },
  ],
  ["home-200", { width: 412, height: 915, text: 200 }, async (p) => p.open("#/", 1200)],
  [
    "home-200-bottom",
    { width: 412, height: 915, text: 200, lang: "sk", settings: { mode: "timed" } },
    async (p) => {
      await p.open("#/", 1000);
      await p.evaluate(`document.getElementById("home-scroll").scrollTop = 1400`);
      await sleep(300);
    },
  ],
  [
    "home-resume",
    { width: 412, height: 915, extra: { saved: savedMatch({ opponent: "computer", level: 2, seed: 5 }, 4, 3) } },
    async (p) => p.open("#/", 1200),
  ],
  ["home-landscape", { width: 915, height: 412, look: "dark" }, async (p) => p.open("#/", 1200)],
  [
    "play-computer-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(strike(150, 610, 380, 8));
      await sleep(250);
    },
  ],
  [
    "play-two-dark",
    { width: 412, height: 915, look: "dark", settings: { opponent: "human", table: "bumpers" } },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(
        touches([
          ["pointerdown", 1, 120, 560, 30],
          ["pointerdown", 2, 240, 90, 30],
          ["pointermove", 1, 140, 520, 40],
          ["pointermove", 2, 210, 120, 40],
        ]),
      );
      await sleep(300);
    },
  ],
  [
    "play-timed-200",
    { width: 412, height: 915, text: 200, settings: { mode: "timed", table: "comeback" } },
    async (p) => {
      await p.open("#/play", 1500);
    },
  ],
  [
    "play-twin-sk",
    {
      width: 412,
      height: 915,
      lang: "sk",
      look: "dark",
      settings: { table: "twin", opponent: "human", mode: "timed" },
    },
    async (p) => p.open("#/play", 1500),
  ],
  ["play-landscape", { width: 915, height: 412, settings: { opponent: "human" } }, async (p) => p.open("#/play", 1500)],
  [
    "pause-200",
    { width: 412, height: 915, text: 200 },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("btn-pause").click()`);
      await sleep(400);
    },
  ],
  [
    "pause-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark" },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("btn-pause").click()`);
      await sleep(400);
    },
  ],
  [
    "result-light",
    {
      width: 412,
      height: 915,
      extra: { saved: savedMatch({ mode: "target", target: 3, opponent: "computer", level: 0, seed: 7 }, 2, 1) },
    },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("pause-resume").click()`);
      await sleep(400);
      await p.evaluate(strike());
      await sleep(4200);
    },
  ],
  [
    "result-two-dark",
    {
      width: 412,
      height: 915,
      look: "dark",
      settings: { replays: false },
      extra: { saved: savedMatch({ mode: "target", target: 3, opponent: "human", seed: 8 }, 2, 2, true) },
    },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("pause-resume").click()`);
      await sleep(300);
      await p.evaluate(strike());
      await sleep(2000);
    },
  ],
  [
    "result-timed",
    {
      width: 412,
      height: 915,
      look: "dark",
      extra: {
        saved: (() => {
          const s = savedMatch({ mode: "timed", seconds: 60, opponent: "computer", level: 0, seed: 3 }, 1, 0);
          s.match.clock = 1500;
          return s;
        })(),
      },
    },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("pause-resume").click()`);
      await sleep(2600);
      const open = await p.evaluate(`document.getElementById("dlg-result").open`);
      if (!open) p.errors.push("time ran out with a lead, and no result showed");
    },
  ],
  [
    "sudden-computer-dark",
    { width: 412, height: 915, look: "dark", extra: { saved: suddenSoon("computer") } },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("pause-resume").click()`);
      await sleep(1300);
    },
  ],
  [
    "sudden-two-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark", extra: { saved: suddenSoon("human") } },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("pause-resume").click()`);
      await sleep(1300);
    },
  ],
  [
    "sudden-later-200",
    { width: 412, height: 915, text: 200, extra: { saved: suddenSoon("computer") } },
    async (p) => {
      await p.open("#/play", 1200);
      await p.evaluate(`document.getElementById("pause-resume").click()`);
      await sleep(4000);
    },
  ],
  [
    "pause-sudden-200-sk",
    { width: 412, height: 915, text: 200, lang: "sk", extra: { saved: suddenSoon("computer", 0) } },
    async (p) => p.open("#/play", 1500),
  ],
  [
    "stats-light",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/", 900);
      await p.evaluate(`document.getElementById("btn-stats").click()`);
      await sleep(500);
    },
  ],
  [
    "settings-200",
    { width: 412, height: 915, text: 200 },
    async (p) => {
      await p.open("#/", 900);
      await p.evaluate(`document.getElementById("btn-settings").click()`);
      await sleep(500);
    },
  ],
  [
    "settings-200-sk-bottom",
    { width: 412, height: 915, text: 200, lang: "sk", look: "dark" },
    async (p) => {
      await p.open("#/", 900);
      await p.evaluate(`document.getElementById("btn-settings").click()`);
      await sleep(400);
      await p.evaluate(`document.querySelector("#dlg-settings .sheet-body").scrollTop = 5000`);
      await sleep(300);
    },
  ],
  [
    "help-dark",
    { width: 412, height: 915, look: "dark" },
    async (p) => {
      await p.open("#/", 900);
      await p.evaluate(`document.getElementById("btn-help").click()`);
      await sleep(500);
    },
  ],
];

/** A timed match saved level, `ms` before time is up (0: already in sudden death). */
function suddenSoon(opponent, ms = 300) {
  const s = savedMatch({ mode: "timed", seconds: 60, opponent, level: 1, seed: 3 }, 2, 2);
  s.match.clock = ms;
  s.match.sudden = ms === 0;
  return s;
}

const FILMS = [
  [
    "film-sudden",
    { width: 412, height: 915, look: "dark", slow: 0.5, extra: { saved: suddenSoon("computer", 40) } },
    async (p) => {
      await p.open("#/play", 1500);
      await p.evaluate(`document.getElementById("pause-resume").click()`);
    },
    [8, 240],
  ],
  [
    "film-goal",
    { width: 412, height: 915, look: "dark", slow: 0.4, settings: { mode: "practice" } },
    async (p) => {
      await p.open("#/play", 1500);
      await p.evaluate(strike(176, 610, 330, 8));
    },
    [8, 260],
  ],
  [
    "film-replay",
    { width: 412, height: 915, slow: 0.5, settings: { mode: "practice", table: "comeback" } },
    async (p) => {
      await p.open("#/play", 1500);
      await p.evaluate(strike(184, 610, 330, 8));
      await sleep(1300);
    },
    [8, 330],
  ],
  [
    "film-shot",
    { width: 412, height: 915, slow: 0.35, settings: { opponent: "human", table: "bumpers" } },
    async (p) => {
      await p.open("#/play", 1500);
      const y = await p.evaluate(`window.airHockeyProbe().pucks[0].y`);
      if (y > 320)
        await p.evaluate(
          touches([
            ["pointerdown", 1, 60, 600, 30],
            ...Array.from({ length: 8 }, (_, i) => ["pointermove", 1, 60 + i * 16, 600 - i * 22, 16]),
          ]),
        );
      else
        await p.evaluate(
          touches([
            ["pointerdown", 2, 300, 40, 30],
            ...Array.from({ length: 8 }, (_, i) => ["pointermove", 2, 300 - i * 16, 40 + i * 22, 16]),
          ]),
        );
    },
    [8, 120],
  ],
  [
    "film-home",
    { width: 412, height: 915 },
    async (p) => {
      await p.open("#/", 600);
      await p.evaluate(`window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`);
    },
    [6, 500],
  ],
];

/** Two fingers at once: each moves its own half's mallet, at the same time, and never the other's. */
async function touchCheck(browser) {
  const problems = [];
  const p = await openPage(browser, { width: 412, height: 915, settings: { opponent: "human" } });
  await p.open("#/play", 1500);
  const get = () => p.evaluate(`window.airHockeyProbe()`);
  const near = (st) => st.mallets.find((x) => x.side === 1);
  const far = (st) => st.mallets.find((x) => x.side === -1);
  // Both fingers down at once, then moving together in small steps, as two hands do.
  const steps = [
    ["pointerdown", 11, 90, 560, 5],
    ["pointerdown", 12, 270, 80, 5],
  ];
  for (let i = 1; i <= 12; i++) {
    steps.push(["pointermove", 11, 90 + i * 8, 560 - i * 6, 0]);
    steps.push(["pointermove", 12, 270 - i * 8, 80 + i * 6, 16]);
  }
  await p.evaluate(touches(steps));
  await sleep(250);
  let st = await get();
  const n1 = near(st);
  const f1 = far(st);
  const okNear = Math.hypot(n1.x - 186, n1.y - 488) < 3;
  const okFar = Math.hypot(f1.x - 174, f1.y - 152) < 3;
  if (!okNear)
    problems.push(`the near mallet is at ${n1.x.toFixed(1)},${n1.y.toFixed(1)}, not under its finger at 186,488`);
  if (!okFar)
    problems.push(`the far mallet is at ${f1.x.toFixed(1)},${f1.y.toFixed(1)}, not under its finger at 174,152`);
  // The near finger slides over the centre line: its mallet stops at the line, and the far mallet stays its own.
  await p.evaluate(
    touches([
      ["pointermove", 11, 186, 250, 16],
      ["pointermove", 11, 186, 200, 16],
    ]),
  );
  await sleep(250);
  st = await get();
  if (near(st).y < 320 + 30 - 0.01) problems.push(`the near mallet crossed the centre line (${near(st).y.toFixed(1)})`);
  if (Math.hypot(far(st).x - 174, far(st).y - 152) > 3)
    problems.push("a near finger in the far half moved the far mallet");
  // The far finger lifts: its mallet stays; a new touch in the far half takes it.
  await p.evaluate(
    touches([
      ["pointerup", 12, 174, 152, 16],
      ["pointerdown", 13, 100, 60, 16],
      ["pointermove", 13, 110, 70, 16],
    ]),
  );
  await sleep(250);
  st = await get();
  if (Math.hypot(far(st).x - 110, far(st).y - 70) > 3)
    problems.push("a new touch in the far half does not take the far mallet");
  await p.evaluate(
    touches([
      ["pointerup", 11, 186, 200, 5],
      ["pointerup", 13, 110, 70, 5],
    ]),
  );
  for (const e of p.errors) problems.push(`script: ${e}`);
  await p.close();
  return {
    problems,
    summary: `near ${n1.x.toFixed(1)},${n1.y.toFixed(1)} and far ${f1.x.toFixed(1)},${f1.y.toFixed(1)} after both moved together`,
  };
}

const browser = await launch();
const problems = [];
try {
  if (TOUCH) {
    const r = await touchCheck(browser);
    problems.push(...r.problems);
    console.log(`two fingers: ${r.problems.length ? "fault" : "ok"} (${r.summary})`);
  } else {
    for (const [name, opts, run, [n, gap]] of FILM ? FILMS : []) {
      if (ONLY && !ONLY.includes(name)) continue;
      const page = await openPage(browser, opts);
      await run(page);
      await page.film(name, n, gap);
      for (const e of page.errors) problems.push(`${name}: ${e}`);
      await page.close();
    }
    for (const [name, opts, run] of FILM ? [] : SCENES) {
      if (ONLY && !ONLY.includes(name)) continue;
      const page = await openPage(browser, opts);
      await run(page);
      await page.shot(name);
      for (const e of page.errors) problems.push(`${name}: ${e}`);
      await page.close();
    }
    console.log(`shots in ${OUT}`);
  }
} finally {
  await browser.close();
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
