// Checks the page without a browser (Node 22):
//  - every id the code looks up is in index.html, every control has its name in all languages (the words of its
//    own button, data-t-label on icon-only buttons, a name of its own on every radio and switch), the stylesheet
//    gives every control at least 48 px, and the version line names the game and its version;
//  - then the page itself (js/main.mjs) runs on a stand-in for the browser (dev/fake-dom.mjs) in scenarios, each in a
//    process of its own: a first start in English and a game against the computer move by move (its answer, Undo,
//    Redo, a hint, the moves, the menu, every sheet), the page in Slovak and Czech, a refused move and its explanation, a
//    practice position solved, a capture begun and saved, settings kept, two players across the table or passing
//    the phone, and leaving the app without writing an unchanged game over a newer one.
// Run: node dev/check-page.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const scenario = process.argv[2];

if (!scenario) {
  const problems = [];
  let checks = 0;
  const check = (cond, what) => {
    checks++;
    if (!cond) problems.push(what);
  };
  const html = readFileSync(join(pkg, "index.html"), "utf8");
  const { STRINGS } = await import("../package/js/ui/strings.mjs");
  const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]));
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".mjs") ? [join(dir, e.name)] : [],
    );
  for (const file of walk(join(pkg, "js"))) {
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(/\$\("([\w-]+)"\)|getElementById\("([\w-]+)"\)/g))
      check(
        ids.has(m[1] || m[2]),
        `${file.split("/js/")[1]} looks up #${m[1] || m[2]}, which index.html does not have`,
      );
  }
  // Names: every button has words or a label key; every input is named by an element with a text key.
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    const attrs = m[1];
    const id = (/id="([^"]+)"/.exec(attrs) || [])[1];
    const label = (/data-t-label="([^"]+)"/.exec(attrs) || [])[1];
    const t = (/data-t="([^"]+)"/.exec(attrs) || [])[1] || (/data-t="([^"]+)"/.exec(m[2]) || [])[1];
    const filled = ["btn-continue", "btn-play", "btn-duo", "btn-practice", "confirm-yes"].includes(id);
    check(label || t || filled, `the button #${id} has no name`);
    for (const key of [label, t].filter(Boolean))
      check(
        STRINGS.en[key] && STRINGS.sk[key] && STRINGS.cs[key],
        `the name of #${id} (${key}) is missing in a language`,
      );
    if (!t && !filled) check(Boolean(label), `the icon-only button #${id} has no data-t-label`);
  }
  for (const m of html.matchAll(/<input\b([^>]*)\/?>/g)) {
    const attrs = m[1];
    // The name sits on the input itself: a name taken through aria-labelledby from text inside aria-hidden never
    // reaches Android's accessibility tree, so a screen reader finds the control nameless.
    const aria = (/data-t-(?:aria|label)="([^"]+)"/.exec(attrs) || [])[1];
    check(Boolean(aria), `an input has no name of its own (data-t-aria or data-t-label): ${attrs.trim().slice(0, 60)}`);
    check(!/aria-labelledby=/.test(attrs), `an input takes its name from other text: ${attrs.trim().slice(0, 60)}`);
    if (aria)
      check(
        STRINGS.en[aria] && STRINGS.sk[aria] && STRINGS.cs[aria],
        `the input's name (${aria}) is missing in a language`,
      );
  }
  // Targets: every control's rule gives it at least 48 px.
  const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
  for (const sel of [
    ".icon-btn",
    ".btn",
    ".choice",
    ".opt",
    ".chip-btn",
    ".menu-item",
    ".link",
    ".tile",
    ".mode",
    ".resume",
    ".cta",
    ".scrub",
    ".btn.small",
  ]) {
    const rules = Array.from(css.matchAll(new RegExp(`(^|\\n)${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`, "g")));
    const min = rules.map((r) => /min-height:\s*(\d+)px/.exec(r[2])).find(Boolean);
    check(min && Number(min[1]) >= 48, `${sel} is not at least 48 px high`);
  }
  check(
    /\.choice input\[type="radio"\]\s*\{[^}]*position:\s*absolute;[^}]*inset:/.test(css),
    "a radio covers its whole row",
  );
  check(/\.switch\s*\{[^}]*position:\s*absolute;[^}]*inset:/.test(css), "a switch covers its whole row");
  check(/^Checkers \{version\}$/.test(STRINGS.en.version) && ids.has("version"), "the version line");
  // Across the table the far player's card and the messages for them face them.
  check(/\.far\s*\{[^}]*rotate\(180deg\)/.test(css), "the far player's card and messages are turned to face them");
  // The phone's text zoom does not grow rem lengths: no width or height around text is capped in rem.
  check(!/(?:max-)?(?:width|height):[^;]*\d+(?:\.\d+)?rem/.test(css), "a width or height is capped in rem");
  let failed = 0;
  const scenarios = ["en", "sk", "cs", "refuse", "drill", "pending", "settings", "seat", "leave"];
  for (const s of scenarios) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), s], {
      encoding: "utf8",
      cwd: join(here, ".."),
    });
    const out = (r.stdout || "") + (r.stderr || "");
    const m = /checks (\d+)/.exec(out);
    checks += m ? Number(m[1]) : 0;
    if (r.status !== 0) {
      failed++;
      problems.push(`scenario ${s}:\n${out.trim()}`);
    }
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`page: ok (${checks} checks, ${scenarios.length} scenarios)`);
  process.exit(0);
}

// ---- a scenario on the stand-in page

const R = await import("../package/js/game/rules.mjs");
const M = await import("../package/js/game/match.mjs");
const dom = await import("./fake-dom.mjs");
const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const env = dom.install();
dom.loadPage(join(pkg, "index.html"));
const errors = [];
process.on("unhandledRejection", (e) => errors.push(String(e && e.stack ? e.stack : e)));
const $ = (id) => document.getElementById(id);
const save = (name, v) => env.storage.set(`checkers/${name}`, JSON.stringify(Object.assign({ at: 1 }, v)));
const load = (name) => JSON.parse(env.storage.get(`checkers/${name}`) || "null");
const wrap = $("board-wrap");
wrap.clientWidth = 400;
wrap.clientHeight = 500;
const cell = (sq) => $("cells").children.find((c) => c.dataset.sq === String(sq));
const shownGame = () => M.normGame(load("game").snap);
const { STRINGS } = await import("../package/js/ui/strings.mjs");

if (scenario === "sk" || scenario === "cs") save("settings", { ui: scenario, seen: true });
if (scenario === "settings") save("settings", { board: "marble", pieces: "jade", marks: false, sound: false });
if (scenario === "refuse") {
  const b = Array.from(
    R.boardFromText(
      ["........", "........", "........", "........", "...b....", "..w.....", ".......w", "........"].join("\n"),
      8,
    ),
  );
  const g = M.createGame({ rules: "english", mode: "duo", start: { b, side: R.LIGHT } });
  save("game", { snap: M.snapshot(g) });
  save("settings", { seen: true });
  env.win.history.replaceState(null, "", "#/play");
}
if (scenario === "pending") {
  const b = Array.from(
    R.boardFromText(
      [".b...b..", "....b...", ".......b", "....b...", "........", "..b...w.", ".w......", "w...w..."].join("\n"),
      8,
    ),
  );
  const g = M.createGame({ rules: "english", mode: "duo", start: { b, side: R.LIGHT } });
  M.stepTo(g, [49, 35]);
  save("game", { snap: M.snapshot(g) });
  save("settings", { seen: true });
  env.win.history.replaceState(null, "", "#/play");
}
if (scenario === "drill") env.win.history.replaceState(null, "", "#/practice/1");
if (scenario === "seat") save("settings", { seen: true });
if (scenario === "leave") {
  save("game", { snap: M.snapshot(M.createGame({ rules: "english", mode: "duo" })) });
  save("settings", { seen: true });
}

await import("../package/js/main.mjs");
await dom.advance(500);

if (scenario === "en") {
  check(
    !$("screen-home").hidden && !$("btn-play").hidden && $("btn-continue").hidden,
    "a first start offers Play without a Continue button",
  );
  check($("play-sub").textContent.includes("English checkers"), "the main button names the rules and strength");
  check($("practice-sub").textContent === "0 of 18 solved", `the practice line (${$("practice-sub").textContent})`);
  check(
    document.title === "Checkers" && $("btn-help").getAttribute("aria-label") === "How to play",
    "names in English",
  );
  $("btn-play").click();
  await dom.advance(800);
  check(!$("screen-play").hidden, "Play opens the game");
  check(
    $("cells").children.length === 32 && $("cells").children.every((c) => c.getAttribute("aria-label")),
    "32 named squares for screen readers",
  );
  let g = shownGame();
  check(
    g && g.mode === "ai" && g.human === R.DARK,
    "the first game: against the computer, the player dark (who moves first)",
  );
  const m = M.legal(g)[0];
  cell(m.from).click();
  await dom.advance(50);
  check(
    /tap where it goes/.test($("status").textContent),
    `choosing a piece asks where it goes (${$("status").textContent})`,
  );
  cell(m.to).click();
  await dom.advance(4000);
  g = shownGame();
  check(g.moves.length === 2, `the move and the computer's answer are played and saved (${g.moves.length})`);
  check(
    /The computer played/.test($("status").textContent),
    `the status names the computer's move (${$("status").textContent})`,
  );
  $("btn-undo").click();
  await dom.advance(100);
  check(shownGame().moves.length === 0 && shownGame().redo.length === 2, "Undo takes back the pair");
  $("btn-redo").click();
  await dom.advance(3000);
  check(shownGame().moves.length === 2, "Redo plays the pair again");
  $("btn-hint").click();
  await dom.advance(3000);
  check(/A good move/.test($("status").textContent), `a hint is shown (${$("status").textContent})`);
  $("btn-moves").click();
  check($("dlg-moves").open && $("move-list").children.length === 1, "the moves sheet lists the moves");
  $("btn-moves-close").click();
  $("btn-menu").click();
  check($("dlg-menu").open && !$("btn-menu-resign").disabled, "the game menu opens");
  $("btn-menu-rules").click();
  check($("dlg-help").open && !$("dlg-menu").open, "the rules of this game open");
  $("btn-help-close").click();
  $("btn-menu").click();
  $("btn-menu-draw").click();
  await dom.advance(10);
  $("confirm-yes").click();
  await dom.advance(3000);
  check(/declines/.test($("status").textContent), `a draw offered early is declined (${$("status").textContent})`);
  $("btn-play-back").click();
  await dom.advance(300);
  check(
    $("btn-play").hidden &&
      $("btn-options").textContent === "New game" &&
      !$("btn-continue").hidden &&
      /English · Strong|English · Casual/.test($("continue-sub").textContent),
    `Continue names the game (${$("continue-sub").textContent})`,
  );
  $("btn-stats").click();
  check($("dlg-stats").open && $("stats-sets").children.length > 0, "statistics open");
  $("btn-stats-close").click();
  $("btn-settings").click();
  const version = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8")).app.version;
  check($("version").textContent === `Checkers ${version}`, `the version line (${$("version").textContent})`);
  $("btn-settings-close").click();
  $("btn-options").click();
  check(
    $("dlg-new").open && $("first-note").textContent === "Dark moves first in these rules.",
    `the new game sheet says who moves first (${$("first-note").textContent})`,
  );
  document
    .querySelectorAll('input[name="rules"]')
    .find((r) => r.value === "international")
    .click();
  check($("first-note").textContent === "Light moves first in these rules.", "the note follows the rules");
  document
    .querySelectorAll('input[name="opp"]')
    .find((r) => r.value === "duo")
    .click();
  check($("f-level").hidden && $("f-side").hidden, "two players need no strength or colour");
  check(!$("f-seat").hidden, "two players choose where they sit");
  $("btn-start").click();
  await dom.advance(10);
  $("confirm-yes").click();
  await dom.advance(800);
  g = shownGame();
  check(
    g.mode === "duo" && g.rules === "international" && $("cells").children.length === 50,
    "a two-player international game on 10 × 10",
  );
  // A finger that misses a piece that can move by a little, into the light square above it, still picks it.
  const s = cell(65).style;
  const x = parseFloat(s.left) + parseFloat(s.width) / 2;
  const y = parseFloat(s.top) + parseFloat(s.height) * (0.5 - 0.62);
  wrap.dispatchEvent(new dom.FakeEvent("pointerdown", { clientX: x, clientY: y }));
  wrap.dispatchEvent(new dom.FakeEvent("click", { clientX: x, clientY: y }));
  check(
    /, chosen$/.test(cell(65).getAttribute("aria-label")),
    `a tap just beside a piece that can move picks it (${cell(65).getAttribute("aria-label")})`,
  );
}

if (scenario === "sk" || scenario === "cs") {
  check(
    document.documentElement.lang === scenario && $("home-title").textContent === "Checkers",
    "the page language or game name is wrong",
  );
  for (const el of document.querySelectorAll("[data-t]"))
    check(el.textContent === STRINGS[scenario][el.dataset.t], `#${el.id || el.dataset.t} is not in ${scenario}`);
  for (const el of document.querySelectorAll("[data-t-label]"))
    check(
      el.getAttribute("aria-label") === STRINGS[scenario][el.dataset.tLabel],
      `the label of #${el.id} is not in ${scenario}`,
    );
  check(
    $("practice-sub").textContent === (scenario === "cs" ? "Vyřešeno 0 z 18" : "Vyriešené 0 z 18"),
    `the practice line in ${scenario} (${$("practice-sub").textContent})`,
  );
}

if (scenario === "refuse") {
  cell(55).click();
  await dom.advance(50);
  check(
    !$("btn-why").hidden && $("status").textContent === STRINGS.en.why_mustCapture,
    `a refused piece says why (${$("status").textContent})`,
  );
  $("btn-why").click();
  check(
    $("dlg-why").open && $("why-rule").textContent === STRINGS.en.whyRule_english,
    "the explanation names the rule set's rule",
  );
  $("btn-why-show").click();
  check(!$("dlg-why").open, "Show me closes the explanation");
  cell(42).click();
  cell(28).click();
  await dom.advance(2500);
  check(shownGame().moves.length === 1, "the compulsory capture is played");
}

if (scenario === "pending") {
  check(/Keep jumping/.test($("status").textContent), `a capture begun is resumed (${$("status").textContent})`);
  cell(21).click();
  await dom.advance(1200);
  check(shownGame().pending && shownGame().pending.length === 3, "the next landing is kept");
  cell(3).click();
  await dom.advance(2500);
  const g = shownGame();
  check(g.moves.length === 1 && g.moves[0].caps.length === 3 && M.position(g).b[3] === 2, "the capture ends crowned");
}

if (scenario === "drill") {
  const { PRACTICE } = await import("../package/js/game/practice.mjs");
  const p = PRACTICE[0];
  check(
    !$("screen-play").hidden && !$("btn-solution").hidden && $("btn-hint").hidden,
    "a practice position shows its own controls",
  );
  const rules = R.ruleset(p.rules);
  let pos = { b: R.boardFromText(p.board.join("\n"), rules.n), side: p.side };
  for (let i = 0; i < p.line.length; i += 2) {
    const m = R.parseMove(pos, rules, p.line[i]);
    for (const sq of [m.from, m.to]) cell(sq).click();
    await dom.advance(4000);
    const d = M.normGame(load("practice").snap);
    pos = M.position(d);
  }
  check(load("progress") && load("progress").solved[p.id], "the position is solved and kept");
  check($("dlg-result").open && $("btn-again").textContent === "Next position", "the result offers the next position");
}

if (scenario === "seat") {
  const radio = (name, value) => document.querySelectorAll(`input[name="${name}"]`).find((r) => r.value === value);
  const top = (sq) => parseFloat(cell(sq).style.top);
  const turned = () => top(1) > top(62);
  $("btn-options").click();
  check($("f-seat").hidden, "a game against the computer asks nothing about seats");
  $("btn-new-close").click();
  $("btn-duo").click();
  check(
    $("dlg-new").open && !$("f-seat").hidden && radio("seat", "across").checked && !radio("seat", "pass").checked,
    "two players start across the table unless they chose otherwise",
  );
  $("btn-start").click();
  await dom.advance(1500);
  let g = shownGame();
  check(g.mode === "duo" && M.sideToMove(g) === R.DARK, "a two-player game starts, dark to move");
  check(!turned(), "across the table the board shows light at the bottom");
  check(
    $("side-top").classList.contains("far") && !$("side-bottom").classList.contains("far"),
    "the far player's card faces them",
  );
  check($("side-bottom").parentNode === $("players-near"), "the near player's card sits below the board");
  check($("status-row").classList.contains("far"), "the message for the far player, who moves, faces them");
  let m = M.legal(g)[0];
  cell(m.from).click();
  cell(m.to).click();
  await dom.advance(3000);
  g = shownGame();
  check(g.moves.length === 1 && M.sideToMove(g) === R.LIGHT, "dark's move is played");
  check(!turned(), "across the table the board stays where it is after a move");
  check(!$("status-row").classList.contains("far"), "the message for the near player, who moves now, faces them");
  $("btn-settings").click();
  check(!$("set-turn").checked, "the Settings switch is in step: the board does not turn");
  $("set-turn").click();
  await dom.advance(100);
  check(load("settings").seat === "pass", "switching it on chooses passing the phone");
  $("btn-settings-close").click();
  check(
    !$("side-top").classList.contains("far") && $("side-bottom").parentNode === $("players"),
    "passing the phone, both cards sit above the board, upright",
  );
  m = M.legal(g)[0];
  cell(m.from).click();
  cell(m.to).click();
  await dom.advance(400);
  check(!turned(), "the board does not turn while the move is still moving");
  await dom.advance(3000);
  check(turned(), "passing the phone, the board turns to dark once the move has settled");
  $("btn-menu").click();
  $("btn-menu-new").click();
  check(radio("seat", "pass").checked && !radio("seat", "across").checked, "the new game sheet remembers the seats");
  radio("seat", "across").click();
  $("btn-start").click();
  await dom.advance(10);
  $("confirm-yes").click();
  await dom.advance(1500);
  check(load("settings").seat === "across" && !turned(), "choosing across the table there is kept and used");
  $("btn-settings").click();
  check(!$("set-turn").checked, "and the Settings switch follows it");
  $("btn-settings-close").click();
}

if (scenario === "leave") {
  // Something newer reaches the store behind the page (a game restored, say); leaving the app must not write the
  // page's unchanged game over it.
  const newer = M.createGame({ rules: "international", mode: "duo" });
  env.storage.set("checkers/game", JSON.stringify({ snap: M.snapshot(newer), at: 9e15 }));
  env.win.dispatchEvent(new dom.FakeEvent("pagehide"));
  document.hidden = true;
  document.dispatchEvent(new dom.FakeEvent("visibilitychange"));
  await dom.advance(600);
  check(load("game").snap.rules === "international", "leaving the app writes no unchanged game over a newer save");
}

if (scenario === "settings") {
  $("btn-settings").click();
  const checked = (name) => document.querySelectorAll(`input[name="${name}"]`).find((r) => r.checked);
  check(checked("board").value === "marble" && checked("pieces").value === "jade", "saved looks are shown");
  check(!$("set-marks").checked && !$("set-sound").checked && $("set-vibration").checked, "saved switches are shown");
  check(
    $("set-3d").disabled && $("d-set-3d").textContent === STRINGS.en.set3dNone,
    "without WebGL the 3D switch says why it is off",
  );
  $("set-marks").click();
  document
    .querySelectorAll('input[name="theme"]')
    .find((r) => r.value === "dark")
    .click();
  await dom.advance(600);
  const s = load("settings");
  check(
    s.marks === true && s.theme === "dark" && document.documentElement.dataset.theme === "dark",
    "changed settings are kept and applied",
  );
}

check(errors.length === 0, `errors: ${errors.join("\n")}`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`checks ${checks}`);
process.exit(0);
