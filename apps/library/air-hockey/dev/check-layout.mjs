// Checks in a headless Chromium (dev/browser.mjs) that the words shown on the play screen fit the screen, at 100 %
// and 200 % text (text-size-adjust, which scales every font as the phone's text size does, so a font size cannot be
// capped), in English, Slovak and Czech, against the computer and for two players (whose far end is turned to face them):
//  - sudden death: a timed match saved level a moment before time is up plays on into sudden death;
//  - the serve: a puck saved on its way into a goal goes in; a tap skips the goal's moment, and the player who let
//    the goal in is told the puck is theirs (against the computer the near player; for two, either end).
// When the moment comes, an announcement shows (at each player's end, for two players), and the table keeps its size
// and place. Then, and again once the announcement is over, every piece of text on the play screen:
//  - lies inside the screen;
//  - lies whole inside one place: an end's band (beside its score plate), or the table (an announcement), never
//    across the rail between them;
//  - takes at most two lines;
// and once the announcement is over, no text covers a goal mouth and none is left on the table. The announcement ends
// by itself in sudden death; after a goal a touch of the table ends it.
//
//   node dev/check-layout.mjs [--shots <dir>]   a screenshot of each moment into <dir>
//
// Exit code 0 when everything holds, 1 otherwise, 2 without a Chromium (set CHROME).

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import * as M from "../package/js/game/match.mjs";
import { CHROME, launch, sleep } from "./browser.mjs";

const option = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const SHOTS = option("--shots") ? resolve(option("--shots")) : null;
if (!CHROME) {
  console.error("No Chromium: set CHROME to a Chrome or headless shell.");
  process.exit(2);
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** A match saved with the mallets at home, changed by `edit`. */
function saved(opts, edit) {
  const m = M.createMatch(opts);
  M.homeMallets(m);
  const s = M.snapshot(m);
  edit(s);
  return { match: s };
}

/** The puck on its way into `into`'s goal, both mallets out of its path. */
const intoGoal = (into) => (s) => {
  const near = into === "near";
  Object.assign(s.pucks[0], { x: 180, y: near ? 540 : 100, vx: 0, vy: near ? 1600 : -1600, live: true });
  Object.assign(s.mallets[0], { x: 50, y: 600, tx: 50, ty: 600, vx: 0, vy: 0 });
  Object.assign(s.mallets[1], { x: 310, y: 40, tx: 310, ty: 40, vx: 0, vy: 0 });
};
const levelTime = (score) => (s) => {
  s.score = { near: score, far: score };
  s.clock = 300;
};

const SCENES = [
  {
    name: "sudden-computer",
    kind: "sudden",
    saved: saved({ mode: "timed", seconds: 60, opponent: "computer", level: 1, seed: 3 }, levelTime(2)),
  },
  {
    name: "sudden-two",
    kind: "sudden",
    both: true,
    saved: saved({ mode: "timed", seconds: 60, opponent: "human", seed: 3 }, levelTime(1)),
  },
  {
    name: "serve-computer",
    kind: "serve",
    saved: saved({ mode: "target", opponent: "computer", level: 1, seed: 4 }, intoGoal("near")),
  },
  {
    name: "serve-two-near",
    kind: "serve",
    saved: saved({ mode: "target", opponent: "human", seed: 4 }, intoGoal("near")),
  },
  {
    name: "serve-two-far",
    kind: "serve",
    saved: saved({ mode: "target", opponent: "human", seed: 4 }, intoGoal("far")),
  },
];

/** In the page: the table, the bands, the goal mouths and every piece of text shown in the play screen's stage. */
const MEASURE = `(() => {
  const plain = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  const probe = window.airHockeyProbe();
  const c = document.getElementById("table").getBoundingClientRect();
  const b = probe.box;
  const s = b.scale;
  const T = { left: c.left + b.left, top: c.top + b.top, right: c.left + b.right, bottom: c.top + b.bottom };
  const X = (T.left + T.right) / 2;
  const mouths = [
    { name: "the far goal mouth", left: X - probe.goals.far * s, right: X + probe.goals.far * s, top: T.top - 16 * s, bottom: T.top + 70 * s },
    { name: "the near goal mouth", left: X - probe.goals.near * s, right: X + probe.goals.near * s, top: T.bottom - 70 * s, bottom: T.bottom + 16 * s },
  ];
  const places = [
    { name: "the far band", ...plain(document.getElementById("band-far").getBoundingClientRect()) },
    { name: "the near band", ...plain(document.getElementById("band-near").getBoundingClientRect()) },
    { name: "the table", ...T },
  ];
  const texts = [];
  const walk = document.createTreeWalker(document.getElementById("stage"), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent.trim();
    if (!text) continue;
    if (!n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) continue;
    const lines = [];
    for (const r of rects) {
      const mid = (r.top + r.bottom) / 2;
      if (!lines.some((y) => Math.abs(y - mid) < r.height / 2)) lines.push(mid);
    }
    texts.push({
      text,
      lines: lines.length,
      left: Math.min(...rects.map((r) => r.left)),
      top: Math.min(...rects.map((r) => r.top)),
      right: Math.max(...rects.map((r) => r.right)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    });
  }
  return { table: T, mid: (T.top + T.bottom) / 2, places, mouths, texts, vw: innerWidth, vh: innerHeight };
})()`;

const inside = (a, p, tol = 1) =>
  a.left >= p.left - tol && a.right <= p.right + tol && a.top >= p.top - tol && a.bottom <= p.bottom + tol;
const overlaps = (a, p) =>
  Math.min(a.right, p.right) - Math.max(a.left, p.left) > 1 &&
  Math.min(a.bottom, p.bottom) - Math.max(a.top, p.top) > 1;
const sameBox = (a, b) => ["left", "top", "right", "bottom"].every((k) => Math.abs(a[k] - b[k]) < 0.5);
const px = (r) => `${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)}`;

/** The rules every piece of text keeps at moment `at`; `over`: the announcement is over. */
function judge(label, at, m, over) {
  const out = [];
  for (const t of m.texts) {
    const what = `${label}, ${at}: "${t.text}"`;
    if (!inside(t, { left: 0, top: 0, right: m.vw, bottom: m.vh })) out.push(`${what} runs off the screen (${px(t)})`);
    if (!m.places.some((p) => inside(t, p)))
      out.push(`${what} (${px(t)}) lies across the rail, not inside a band or the table`);
    if (t.lines > 2) out.push(`${what} takes ${t.lines} lines`);
    if (over) for (const g of m.mouths) if (overlaps(t, g)) out.push(`${what} covers ${g.name} (${px(t)})`);
  }
  return out;
}

async function poll(p, expr, ms = 4000) {
  for (let t = 0; t < ms; t += 50) {
    if (await p.evaluate(expr)) return true;
    await sleep(50);
  }
  return false;
}

async function runScene(browser, scene, text, lang) {
  const label = `${scene.name} at ${text} % (${lang})`;
  const problems = [];
  const p = await browser.page({
    width: 412,
    height: 915,
    text,
    values: { settings: { ui: lang, seenHelp: true }, saved: scene.saved },
  });
  try {
    await p.open("#/play", 1000);
    if (!(await poll(p, `Boolean(window.airHockeyProbe() && window.airHockeyProbe().paused)`))) {
      problems.push(`${label}: the saved match did not open paused`);
      return problems;
    }
    if ((await p.evaluate("document.documentElement.lang")) !== lang) problems.push(`${label}: wrong language`);
    const before = await p.evaluate(MEASURE);
    await p.evaluate(`document.getElementById("pause-resume").click()`);
    if (scene.kind === "sudden") {
      if (!(await poll(p, `window.airHockeyProbe().sudden`))) {
        problems.push(`${label}: the match never went into sudden death`);
        return problems;
      }
    } else {
      if (!(await poll(p, `window.airHockeyProbe().seq`))) {
        problems.push(`${label}: the puck never went in`);
        return problems;
      }
      await sleep(400);
      await p.evaluate(`(() => {
  const st = document.getElementById("stage");
  const r = st.getBoundingClientRect();
  const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 9, pointerType: "touch", bubbles: true, cancelable: true, isPrimary: true };
  st.dispatchEvent(new PointerEvent("pointerdown", at));
  st.dispatchEvent(new PointerEvent("pointerup", at));
})()`);
      if (!(await poll(p, `(() => { const q = window.airHockeyProbe(); return !q.seq && q.phase === "play"; })()`))) {
        problems.push(`${label}: a tap did not skip the goal's moment`);
        return problems;
      }
    }
    await sleep(900);
    const now = await p.evaluate(MEASURE);
    if (SHOTS) writeFileSync(join(SHOTS, `${scene.name}-${text}-${lang}.png`), await p.png());
    if (scene.kind === "serve") {
      // A touch in the near half's corner, away from the puck: the announcement goes.
      await p.evaluate(`(() => {
  const st = document.getElementById("stage");
  const c = document.getElementById("table").getBoundingClientRect();
  const b = window.airHockeyProbe().box;
  const at = { clientX: c.left + b.left + 30 * b.scale, clientY: c.top + b.top + 630 * b.scale, pointerId: 8, pointerType: "touch", bubbles: true, cancelable: true, isPrimary: true };
  st.dispatchEvent(new PointerEvent("pointerdown", at));
  st.dispatchEvent(new PointerEvent("pointerup", at));
})()`);
      await sleep(600);
    } else await sleep(2800);
    const later = await p.evaluate(MEASURE);
    const left = later.texts.filter((t) => inside(t, later.table));
    if (left.length)
      problems.push(
        `${label}: "${left[0].text}" is still on the table ${scene.kind === "serve" ? "after a touch" : "4 s later"}`,
      );
    if (SHOTS) writeFileSync(join(SHOTS, `${scene.name}-${text}-${lang}-later.png`), await p.png());

    const known = new Set(before.texts.map((t) => t.text));
    const fresh = now.texts.filter((t) => !known.has(t.text));
    if (!fresh.length) problems.push(`${label}: no announcement shows`);
    if (scene.both) {
      const ends = new Set(fresh.map((t) => ((t.top + t.bottom) / 2 < now.mid ? "far" : "near")));
      if (ends.size < 2) problems.push(`${label}: the announcement shows at one end only`);
    }
    if (!sameBox(before.table, now.table) || !sameBox(before.table, later.table))
      problems.push(`${label}: the table moved or changed size (${px(before.table)}, then ${px(now.table)})`);
    problems.push(...judge(label, "at once", now, false), ...judge(label, "after it", later, true));
  } catch (e) {
    problems.push(`${label}: ${e.message}`);
  } finally {
    for (const e of p.errors) problems.push(`${label}: script: ${e}`);
    await p.close();
  }
  return problems;
}

const jobs = [];
for (const text of [100, 200])
  for (const lang of ["en", "sk", "cs"]) for (const scene of SCENES) jobs.push([scene, text, lang]);
const browser = await launch();
const problems = [];
try {
  const queue = jobs.slice();
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) problems.push(...(await runScene(browser, ...job)));
  };
  await Promise.all(Array.from({ length: 5 }, worker));
} finally {
  await browser.close();
}
const n = jobs.length;
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`check-layout: ${problems.length} problems in ${n} moments`);
  process.exit(1);
}
console.log(
  `check-layout: ${n} moments (sudden death and the serve, both seatings, 100 and 200 % text, en, sk and cs) fit`,
);
