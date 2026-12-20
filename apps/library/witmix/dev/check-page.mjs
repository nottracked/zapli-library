import assert from "node:assert/strict";
import { gameModules, html, page } from "./page.mjs";

const { PipTraining: T } = gameModules();
const t = (en) => en;
for (const language of ["en", "sk-SK", "cs-CZ"]) {
  const { main, sheet, tap } = await page(language);
  assert.ok(main.innerHTML.includes("Witmix"));
  assert.ok(main.innerHTML.includes("data-zapli-exit"));
  tap("settings");
  assert.ok(sheet.open);
  assert.ok(sheet.innerHTML.includes("Witmix · 1.2.0"));
  // The microphone switch; this stand-in has no microphone, so it says so in one sentence and stays off.
  assert.match(sheet.innerHTML, /<button data-action="mic" role="switch" aria-checked="false" class="toggle" disabled>/);
  assert.match(sheet.innerHTML, /class="mic-note" role="status">[^<]+</);
  const screens = [main.innerHTML, sheet.innerHTML];
  // The sheet of a new game, with its two ways to start, a speaking game's with its switch, and the help on levels.
  tap("game-lake");
  screens.push(sheet.innerHTML);
  tap("game-brief");
  assert.match(sheet.innerHTML, /class="voice-note"[\s\S]*data-action="mic"/);
  screens.push(sheet.innerHTML);
  tap("levels");
  screens.push(sheet.innerHTML);
  for (const html of screens) {
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/);
    for (const [, attrs, body] of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const label = body.replace(/<svg\b[\s\S]*?<\/svg>|<[^>]+>/g, "").trim();
      assert.ok(label || /aria-label="[^"]+"/.test(attrs), attrs);
    }
    for (const [input] of html.matchAll(/<input\b[^>]*>/g)) assert.match(input, /aria-label="[^"]+"/);
  }
  assert.ok(!(await page(language, false)).main.innerHTML.includes("data-zapli-exit"));
}

// Play sits in the sheet's pinned footer in every state of a game's sheet: a new game, a new
// game with Choose a level remembered, a played game, an unfinished set and How to start.
{
  const saved = T.profile("en");
  T.opening(saved, "sums", "choose", 9);
  const run = T.start(saved, "sums", "sums");
  while (run.answers.length < 5) T.assess(saved, run, T.context(run, t), true, 5);
  T.record(saved, "sums", T.today());
  T.opening(saved, "parcel", "find");
  T.start(saved, "parcel", "parcel");
  for (const language of ["en", "sk"]) {
    const { sheet, tap } = await page(language, true, { ...structuredClone(saved), language });
    for (const id of ["lake", "sums", "parcel"]) {
      tap("game-" + id);
      assert.match(sheet.innerHTML, /<div class="sheet-foot"><button data-action="begin" class="primary"/, id);
      assert.equal(sheet.innerHTML.match(/data-action="begin"/g).length, 1, id);
    }
  }
  assert.match(html, /\$\{foot\("restartpick", t\("Play"/);
}
// A level slider that shows in a game's sheet rests whole above the pinned Play button, also when
// the sheet opens with Choose a level already picked. After layout the sheet scrolls just enough
// to lift the slider's box above the footer, and its scroll padding follows the footer's height.
{
  const rect = (top, bottom) => ({
    offsetHeight: bottom - top,
    getBoundingClientRect: () => ({ top, bottom }),
    getClientRects: () => (bottom > top ? [{ top, bottom }] : []),
  });
  // The footer from 700 to 793; the shown slider's box ends at `end`; a hidden one has no box.
  function laidOut(sheet, end) {
    const foot = rect(700, 793);
    Object.assign(sheet, {
      style: {},
      scrollTop: 0,
      querySelector: (selector) => (selector === ".sheet-foot" ? foot : null),
      querySelectorAll: () => [rect(0, 0), end ? rect(end - 110, end) : rect(0, 0)],
    });
  }
  for (const [pick, end, lifted] of [
    ["choose", 760, 68],
    ["choose", 600, 0],
    ["find", 0, 0],
  ]) {
    const { sheet, tap, frames } = await page("en", true, { ...T.profile("en"), newGame: pick });
    tap("game-market");
    assert.match(sheet.innerHTML, new RegExp(`data-action="pick-${pick}" aria-pressed="true"`));
    assert.equal(frames.length, 1, `${pick}: the sheet does not wait for layout`);
    laidOut(sheet, end);
    frames.shift()();
    assert.equal(sheet.scrollTop, lifted, `${pick}: slider ending at ${end} lifted by ${sheet.scrollTop}`);
    assert.equal(sheet.style.scrollPaddingBottom, "101px");
  }
}
// The unchosen way to start shows its title only, and the footer sticks to the sheet's bottom edge.
assert.match(html, /\.start-pick \[aria-pressed="false"\] small \{\s*display: none;/);
assert.match(html, /\.sheet-foot \{\s*position: sticky;\s*bottom: 0;/);

// Targets: every size given to these controls is at least 48 px, in every rule that names them.
const css = Array.from(html.matchAll(/<style>([\s\S]*?)<\/style>/g), (m) => m[1])
  .join("\n")
  .replace(/\/\*[\s\S]*?\*\//g, "");
const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), ([, selectors, body]) => ({
  selectors: selectors.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
  body,
}));
for (const [selector, round] of [
  [".search-button", true],
  [".shelf-toolbar button", false],
  [".hero-actions .focus-button", false],
  [".pt-recap .retry-button", false],
  // Pitch Match's Sing and Stop, Replay, Show keys and the speed, and How to play over a game's title.
  [".ear-controls button", false],
  [".ear-actions button", false],
  [".game-info", false],
  [".rules-open", false],
]) {
  const sizes = rules
    .filter((rule) => rule.selectors.includes(selector))
    .flatMap((rule) => Array.from(rule.body.matchAll(/(?:^|[;\s])((?:min-)?(?:height|width)):\s*(\d+(?:\.\d+)?)px/g)));
  const heights = sizes.filter((m) => m[1].endsWith("height"));
  assert.ok(heights.length, selector + " has a height");
  if (round)
    assert.ok(
      sizes.some((m) => m[1].endsWith("width")),
      selector + " has a width",
    );
  for (const [, property, px] of sizes) assert.ok(Number(px) >= 48, `${selector} ${property}: ${px}px`);
}
assert.match(html, /\.hero-plan i \{ white-space: nowrap; min-width: 2em; min-height: 2em;/);
assert.match(html, /\.st-bar > div \{ order: 4; flex: 1 0 100%;/);
assert.match(html, /\[data-zapli-exit\]\s*\{\s*min-height: 48px; min-width: 48px;/);
// A segmented choice never breaks inside a word: a word may only wrap when it alone is wider than the row, and an
// option that does not fit moves to another row. So does a sheet's one-word title beside its buttons.
const rule = (selector) => rules.filter((r) => r.selectors.includes(selector)).map((r) => r.body).join(";");
for (const selector of [".options button", ".mode-pick button", ".sheet-heading h2"])
  assert.match(rule(selector), /overflow-wrap: break-word/, selector);
assert.match(rule(".options"), /flex-wrap: wrap/);
assert.match(rule(".sheet-heading"), /flex-wrap: wrap-reverse/);
assert.match(rule(".sheet-tools"), /margin-inline-start: auto/);
assert.match(rule(".sheet-heading h2"), /flex: 1 1 0/);
// The microphone switch spans its row like the other switches, with its switch at the end.
assert.match(rule(".mic-row"), /flex-direction: column/);
console.log(
  "Passed home and settings controls, version, Exit support, readable session numbers, Play pinned in every game sheet, the level slider above it, 48 px targets, whole words in choices and the microphone switch's row.",
);
