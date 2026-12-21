// Checks the start screen and the play screen without a browser (Node 22):
//  - the page opens on the start screen, and every function of the game is reachable from one of the two screens;
//  - the screens and the phone's Back (js/ui/screens.mjs) on a stand-in for the page's history: play adds one entry
//    in the tap that enters it, Back and the back arrow return to the start screen, and the start screen keeps no
//    entry, so Back there leaves to Zapli, which asks first; a page reloaded on the play screen stays there and the
//    next tap puts the start screen back under it;
//  - the start screen's cards (js/ui/start-model.mjs) from saved values: Continue shows the true state of the journey
//    in each language, "Wheel 39 of 430" only once the size is known and never past it, today's wheel and its week;
//  - the two ways to play by name: a raised plate with a drawn icon and the name on each card (the endless journey
//    with a line under it, the daily wheel without one), each card's accessible name starting with its name, and the
//    text on each plate readable (4.5:1 or more) in the light and dark looks and in high contrast;
//  - the base-forms sentence (js/wheel/refusal.mjs) at most once per wheel, in every language of the game.
// Run: node dev/check-start.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createI18n } from "../package/js/core/i18n.mjs";
import { STRINGS } from "../package/js/wheel/strings.mjs";
import { createScreens, PLAY_HASH } from "../package/js/ui/screens.mjs";
import { continueCard, todayCard } from "../package/js/ui/start-model.mjs";
import { refusal, baseFormsExample } from "../package/js/wheel/refusal.mjs";
import { nextCue } from "../package/js/ui/cue.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const html = readFileSync(join(pkg, "index.html"), "utf8");
const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
const problems = [];
const ok = (cond, what) => {
  if (!cond) problems.push(what);
};
const eq = (a, b, what) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) problems.push(`${what}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
};

// ---- the page: two screens, and where each control lives

// The text of an element from its opening tag to its matching end (enough for this page's plain markup).
function section(id) {
  const open = new RegExp(`<(\\w+)[^>]*\\sid="${id}"[^>]*>`).exec(html);
  if (!open) return "";
  const tag = open[1];
  let depth = 0;
  const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, "g");
  re.lastIndex = open.index;
  for (let m; (m = re.exec(html)); ) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(open.index, m.index + m[0].length);
  }
  return "";
}
const tagOf = (id) => (new RegExp(`<[^>]*\\sid="${id}"[^>]*>`).exec(html) || [""])[0];
const start = section("start");
const play = section("play");
ok(start && !/^<\w+[^>]*\shidden/.test(start), "the start screen exists and shows before any script runs");
ok(play && /^<\w+[^>]*\shidden/.test(play), "the play screen is hidden until a wheel is chosen");

// Every function of the old icon row, toolbar and status button, with the control that now does it, the screen it is
// on and what its handler in main.mjs must call.
const reach = [
  ["word language", "btn-lang", start, /openPop\(\$\("dlg-lang"\)/],
  ["the endless journey (Continue)", "btn-continue", start, /openEndless\(/],
  ["today's wheel", "btn-today", start, /openDaily\(today\(\)\)/],
  ["the daily calendar (earlier days)", "btn-earlier", start, /openCalendar\b/],
  ["word book", "btn-book", start, /openBook\b/],
  ["statistics", "btn-stats", start, /openDialog\(\$\("dlg-stats"\)\)/],
  ["how to play", "btn-help", start, /openDialog\(\$\("dlg-help"\)\)/],
  ["settings", "btn-settings", start, /openDialog\(\$\("dlg-settings"\)\)/],
  ["back to the start screen", "btn-back", play, /screens\.leave\(\)/],
  ["next wheel, once solved", "btn-next", play, /nextWheel\(/],
  ["hint", "btn-hint", play, /useHint\(/],
  ["the jar and the word book behind it", "btn-jar", play, /openBook\b/],
  ["shuffle", "btn-shuffle", play, /wheel\.shuffle\(/],
  ["delete the last letter", "btn-clear", play, /wheel\.pop\(/],
  ["try the word", "btn-enter", play, /wheel\.submit\(/],
];
for (const [what, id, screen, call] of reach) {
  ok(screen.includes(`id="${id}"`), `${what}: #${id} must be on the ${screen === start ? "start" : "play"} screen`);
  const wired = new RegExp(`on\\("${id}",\\s*([\\s\\S]*?)\\);\\n(?:on|\\$|const|let|for|document|clearBtn|window|//)`).exec(main);
  ok(wired && call.test(wired[1]), `${what}: a tap on #${id} must reach ${call}`);
}
ok(/data-zapli-exit/.test(start), "Exit is on the start screen");
ok(/^function offerExit\(\) \{[\s\S]*?window\.confirmToolExit\(\)[\s\S]*?host\.app\.close\(\)/m.test(main), "Exit asks, then closes");
for (const gone of ["btn-daily", "btn-switch", "toolbar"]) ok(!html.includes(`"${gone}"`), `the old ${gone} is gone`);
// The four corner buttons: delete and the tick at the wheel's top corners, right under the word; Hint and the jar at its
// bottom corners. They sit outside the disc's element, so a touch on them never starts a word.
const corners = { "btn-clear": "tl", "btn-enter": "tr", "btn-hint": "bl", "btn-jar": "br" };
const wheelEl = section("wheel");
for (const [id, corner] of Object.entries(corners)) {
  ok(new RegExp(`class="[^"]*\\bcorner ${corner}\\b`).test(tagOf(id)), `#${id} sits at the wheel's ${corner} corner`);
  ok(section("wheel-wrap").includes(`id="${id}"`) && !wheelEl.includes(`id="${id}"`), `#${id} is beside the disc, not on it`);
}
ok(play.indexOf('id="word-row"') < play.indexOf('id="wheel-wrap"'), "the word line is above the wheel");
ok(section("word-row").includes('id="btn-next"'), "Next wheel takes the word line once the crossword is solved");
// Every control of both screens has a name in each language: its own text, a label from the texts, or one the code sets.
const namedByCode = ["btn-lang", "btn-continue", "btn-hint", "btn-jar"];
for (const m of (start + play).matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)) {
  const b = m[0];
  const id = (/\sid="([^"]+)"/.exec(b) || [])[1];
  const named =
    /data-t-label="\w+"/.test(b) || /aria-labelledby="/.test(b) || /data-t="\w+"/.test(b) || namedByCode.includes(id);
  ok(named, `a button without a name: ${b.slice(0, 80)}`);
  if (id && namedByCode.includes(id)) ok(new RegExp(`\\$\\("${id}"\\)\\.setAttribute\\(\\s*"aria-label"`).test(main), `#${id} gets its name from the code`);
}

// ---- the screens and Back
// `reloaded`: the page was loaded again on the play screen it had entered, which keeps the page's history (the start
// screen's entry under the play screen's, whose state says so); without it a page starts with one entry.
function fakePage(hash = "", { reloaded = false } = {}) {
  const log = [];
  const location = { pathname: "/index.html", search: "", hash };
  const entries = reloaded ? [{ state: null, hash: "" }, { state: { screen: "play" }, hash }] : [{ state: null, hash }];
  let at = entries.length - 1;
  const history = {
    get length() {
      return entries.length;
    },
    get state() {
      return entries[at].state;
    },
    pushState(state, _, url) {
      entries.splice(at + 1);
      entries.push({ state, hash: url.startsWith("#") ? url : "" });
      at++;
      location.hash = entries[at].hash;
      log.push("push");
    },
    replaceState(state, _, url) {
      entries[at] = { state, hash: url.includes("#") ? url.slice(url.indexOf("#")) : "" };
      location.hash = entries[at].hash;
      log.push("replace");
    },
    back() {
      log.push("back");
      if (at === 0) return; // nothing to go back to: the host leaves
      at--;
      location.hash = entries[at].hash;
      pending = true;
    },
  };
  let pending = false;
  const shown = [];
  const screens = createScreens({ history, location, onShow: (name) => shown.push(name) });
  // popstate arrives after back(), as in a browser
  const settle = () => {
    if (pending) {
      pending = false;
      screens.popped();
    }
  };
  const systemBack = () => {
    if (at === 0) return "leaves";
    history.back();
    settle();
    return "stays";
  };
  return { screens, history, location, shown, log, settle, systemBack, length: () => entries.length };
}
{
  const p = fakePage();
  eq(p.screens.initial(), "start", "a fresh page opens on the start screen");
  eq(p.log, [], "the start screen adds no history entry");
  eq(p.systemBack(), "leaves", "Back on the start screen leaves (Zapli asks first)");
  p.screens.enter();
  eq([p.screens.screen, p.location.hash, p.log], ["play", PLAY_HASH, ["push"]], "Continue or Play today enters play with one entry");
  p.screens.enter();
  eq(p.log, ["push"], "entering twice adds one entry");
  eq(p.systemBack(), "stays", "Back on the play screen stays in the game");
  eq([p.screens.screen, p.shown.at(-1)], ["start", "start"], "and shows the start screen");
  eq(p.systemBack(), "leaves", "a second Back leaves from the start screen");
  p.screens.enter();
  p.screens.leave();
  p.settle();
  eq([p.screens.screen, p.log.slice(-2)], ["start", ["push", "back"]], "the back arrow goes back in history");
  p.screens.leave();
  eq(p.log.length, 4, "the back arrow on the start screen does nothing");
}
{
  const p = fakePage(PLAY_HASH);
  eq(p.screens.initial(), "play", "a page reloaded on the play screen (turned, new theme) stays there");
  p.screens.enter();
  eq(p.log, [], "showing it adds no entry without a tap");
  p.screens.tapped();
  eq([p.log, p.length()], [["replace", "push"], 2], "the next tap puts the start screen's entry under it");
  p.screens.tapped();
  eq(p.log.length, 2, "only once");
  eq(p.systemBack(), "stays", "Back then returns to the start screen");
  eq(p.screens.screen, "start", "on the start screen");
}
{
  const p = fakePage(PLAY_HASH);
  p.screens.initial();
  p.screens.enter();
  p.screens.leave();
  eq([p.screens.screen, p.location.hash, p.log], ["start", "", ["replace"]], "the back arrow before any tap still reaches the start screen");
}
{
  // A reload on the play screen keeps the page's history: the start screen's entry is still under it, so a tap adds
  // nothing, Back returns to the start screen and the next Back leaves, with no press that does nothing.
  const p = fakePage(PLAY_HASH, { reloaded: true });
  eq(p.screens.initial(), "play", "a reloaded play screen stays there");
  p.screens.enter();
  p.screens.tapped();
  eq([p.log, p.length()], [[], 2], "a reload keeps the start screen's entry: a tap adds none");
  eq([p.systemBack(), p.screens.screen], ["stays", "start"], "after a reload, Back returns to the start screen");
  eq(p.systemBack(), "leaves", "and the next Back leaves");
  const q = fakePage(PLAY_HASH, { reloaded: true });
  q.screens.initial();
  q.screens.enter();
  q.screens.leave();
  q.settle();
  eq([q.screens.screen, q.log], ["start", ["back"]], "after a reload, the back arrow goes back in history");
  eq(q.systemBack(), "leaves", "and Back then leaves");
}

// ---- the start screen's cards
const i18n = createI18n(STRINGS);
const kit = (lang, timer = true) => {
  i18n.setLang(lang);
  const fmt = new Intl.NumberFormat(lang);
  return {
    t: (k, a) => i18n.t(k, a),
    tn: (k, n, a) => i18n.tn(k, n, a),
    number: (n) => fmt.format(n),
    clock: (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`,
    timer,
    longDate: (day) => day,
    shortDay: (day) => day.slice(8),
  };
};
const wheelOf = (found, total, done = false) => ({
  puzzle: { words: Array.from({ length: total }, (_, i) => ({ w: `w${i}` })) },
  state: { found: Array.from({ length: found }, (_, i) => `w${i}`), extras: [], done },
  ms: 807000,
});
const saved = {
  sk: { level: 38, endless: wheelOf(6, 9), open: {} },
  en: { level: 1200, endless: null, open: {} },
};
{
  const c = continueCard(kit("en"), saved.sk, 430);
  // (The time and its word never part: a no-break space.)
  eq([c.title, c.of, c.meta, c.round, c.share], ["Wheel 39", "of 430", "6 of 9 words · 13:27 played", "", 39 / 430], "Continue: the wheel, the journey's size and the true state");
  ok(c.label.includes("Wheel 39 of 430") && c.label.includes("6 of 9 words"), "Continue's name says all of it");
  eq(continueCard(kit("en"), saved.sk, null).of, "", "no total while the journey's size is not known");
  eq(continueCard(kit("en", false), saved.sk, 430).meta, "6 of 9 words", "no time when the timer is off");
  const past = continueCard(kit("en"), { level: 430, endless: wheelOf(0, 7), open: {} }, 430);
  eq([past.title, past.of, past.share !== null], ["Wheel 431", "", true], "past the journey's size: the number alone");
  ok(/2/.test(past.round) && past.round.length > 0, "and a line for the next round");
  eq(continueCard(kit("en"), saved.en, 2012).meta, i18n.t("contNew"), "a journey whose next wheel is not made yet");
  eq(continueCard(kit("en"), saved.en, 2012).of, `of ${new Intl.NumberFormat("en").format(2012)}`, "the size in the language's number format");
  const sk = continueCard(kit("sk"), saved.sk, 1430);
  eq([sk.title, sk.of], ["Koleso 39", "z 1 430"], "Slovak: Koleso 39 z 1 430, with a no-break space in the number");
  eq(continueCard(kit("cs"), saved.sk, 430).of, "z 430", "Czech: z 430");
  // The language decides whose journey the card shows.
  ok(continueCard(kit("en"), saved.sk, 430).title !== continueCard(kit("en"), saved.en, 430).title, "each language keeps its own journey");
  // A fixed wheel size has no journey: the card shows the wheel's number alone, with no total, line or round, however
  // the size of its letter sets compares with the wheel's number. The growing journey keeps all three.
  for (const size of [5, 6, 7]) {
    for (const level of [38, 599]) {
      const c = continueCard(kit("cs"), { level, endless: wheelOf(0, 7), open: {} }, 93, size);
      eq([c.title, c.of, c.round, c.share], [`Kolo ${level + 1}`, "", "", null], `${size} letters, wheel ${level + 1}: the number alone`);
      ok(!c.label.includes("93") && !c.label.includes(kit("cs").t("journeyRound", { round: 7 })), `${size} letters: the card's name has no total or round`);
    }
  }
  eq(continueCard(kit("cs"), saved.sk, 93, "grow").of, "z 93", "Growing keeps its total");
  ok(continueCard(kit("cs"), { level: 599, endless: wheelOf(0, 7), open: {} }, 93, "grow").round !== "", "and its round");
  ok(/continueCard\(k, p, [^;]*, settings\.size\)/.test(main), "the start screen tells the card the wheel-size setting");
  ok(/function askJourney\(lang\) \{\s*if \(settings\.size !== "grow"\) return;/.test(main), "the journey's size is counted only for Growing");
}
{
  const today = "2026-12-21";
  const solved = { "2026-12-15": { w: 8 }, "2026-12-17": { w: 8 }, "2026-12-18": { w: 8 }, "2026-12-19": { w: 8 }, "2026-12-20": { w: 8, t: 90000 } };
  const fresh = todayCard(kit("en"), today, solved, {});
  eq([fresh.meta, fresh.action], [i18n.t("todayNew"), i18n.t("playTodayShort")], "today not played yet");
  eq(fresh.streak, i18n.tn("streakDays", 4), "the streak counts the days in a row up to yesterday");
  eq(fresh.week.map((d) => d.status), ["solved", "", "solved", "solved", "solved", "solved", ""], "the last seven days");
  eq([fresh.week.at(-1).day, fresh.week.at(-1).today], [today, true], "the week ends today");
  const started = todayCard(kit("en"), today, solved, { [today]: wheelOf(3, 8) });
  eq([started.meta, started.action], [i18n.t("todayStarted", { found: 3, total: 8 }), i18n.t("todayResume")], "today started");
  const done = todayCard(kit("en"), today, { ...solved, [today]: { w: 8, t: 125000 } }, {});
  eq([done.meta, done.action], [`${i18n.t("solvedBadge")} · 2:05`, i18n.t("todayAgain")], "today solved");
  eq(todayCard(kit("en"), today, {}, {}).streak, "", "no streak line without a streak");
}

// ---- the two ways to play, by name
{
  const NAMES = {
    en: { journeyName: "Endless journey", journeyLine: "Wheel after wheel", daily: "Daily wheel" },
    sk: { journeyName: "Nekonečná cesta", journeyLine: "Koleso za kolesom", daily: "Koleso dňa" },
    cs: { journeyName: "Nekonečná cesta", journeyLine: "Kolo za kolem", daily: "Kolo dne" },
  };
  for (const [lang, want] of Object.entries(NAMES)) {
    for (const [key, text] of Object.entries(want)) eq(STRINGS[lang][key], text, `${lang}: the start screen's ${key}`);
    // The journey's line never says it has no end (it has a size), and the daily wheel has no line at all.
    for (const [key, text] of Object.entries(STRINGS[lang]))
      ok(typeof text !== "string" || !/bez konca|bez konce|never[ -]ending/i.test(text), `${lang}: "${key}" says the journey never ends`);
    ok(!("dailyLine" in STRINGS[lang]) && !("toToday" in STRINGS[lang]), `${lang}: the daily wheel has its name only, no line or old label`);
  }
  // The plates: the journey's first in its card, then its line; the daily wheel's first in the card's text, followed
  // by the date at once. Each icon is a picture for the eye only.
  const cont = section("btn-continue");
  const card = section("today-card");
  const plate = (box, kind) => (new RegExp(`<span class="mode-plate ${kind}"[^>]*>[\\s\\S]*?</span>\\s*</span>`).exec(box) || [""])[0];
  const jp = plate(cont, "journey-plate");
  const dp = plate(card, "daily-plate");
  ok(/data-t="journeyName"/.test(jp), "the journey's card carries its name on a plate");
  ok(/data-t="daily"/.test(dp) && /id="today-name"/.test(dp), "today's card carries the daily wheel's name on a plate");
  for (const [what, p, icon] of [["journey", jp, "i-journey"], ["daily", dp, "i-sun"]]) {
    ok(new RegExp(`<span class="mode-ico" aria-hidden="true"><svg[^>]*><use href="#${icon}" /></svg></span>`).test(p), `the ${what} plate's icon (#${icon}) is decorative`);
    ok(html.includes(`<symbol id="${icon}"`), `the ${what} plate's icon is drawn in the page`);
  }
  ok(cont.indexOf("mode-plate") > 0 && cont.indexOf("mode-plate") < cont.indexOf('id="cont-art"'), "the journey's name comes first in its card");
  ok(/<\/span>\s*<span class="mode-line" data-t="journeyLine">/.test(cont), "the journey's line follows its plate");
  ok(!/mode-line|today-eyebrow|toToday/.test(card), "today's card has no line under its name and no old label");
  ok(/<div class="t-text">\s*<span class="mode-plate daily-plate"[\s\S]*?<\/span>\s*<\/span>\s*<h2 class="card-title sm" id="today-date">/.test(card), "the date follows the daily plate directly");
  ok(/aria-labelledby="today-name today-date"/.test(tagOf("today-card")), "today's card is named by the daily wheel's name and the date");
  // The journey's button is named by the code: the mode first, then what Continue says, also with a fixed wheel size
  // and past the journey's size.
  for (const lang of ["sk", "en", "cs"]) {
    const k = kit(lang);
    const lead = `${NAMES[lang].journeyName}. ${k.t("continue")}: `;
    const grow = continueCard(k, { level: 20, endless: wheelOf(2, 7), open: {} }, 730);
    ok(grow.label.startsWith(`${lead}${grow.title} ${grow.of}.`), `${lang}: the journey's name, then Continue: ${grow.label}`);
    const fixed = continueCard(k, { level: 20, endless: wheelOf(2, 7), open: {} }, 730, "5");
    ok(fixed.label.startsWith(`${lead}${fixed.title}.`) && !fixed.label.includes("730"), `${lang}: a fixed wheel size: ${fixed.label}`);
    const past = continueCard(k, { level: 730, endless: wheelOf(0, 7), open: {} }, 730);
    ok(past.label.startsWith(`${lead}${past.title}.`) && past.label.endsWith(past.round), `${lang}: past the journey's size: ${past.label}`);
  }
  const skCard = continueCard(kit("sk"), { level: 20, endless: wheelOf(2, 7), open: {} }, 730);
  eq(skCard.label, `Nekonečná cesta. Pokračovať: Koleso 21 z 730. ${skCard.meta}`, "the Slovak journey card's name");
}

// The text on each plate against every colour of its plate, in each look (the light and dark looks share the plates;
// high contrast has its own), from the style sheet's tokens: 4.5:1 or more.
{
  const block = (sel) => {
    const at = css.indexOf(`\n${sel} {`);
    if (at < 0) return new Map();
    const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("\n}", at));
    return new Map(Array.from(body.matchAll(/(--[\w-]+):\s*([^;]+);/g), (m) => [m[1], m[2].trim()]));
  };
  const looks = {
    light: [block(":root")],
    dark: [block(":root"), block(':root[data-theme="dark"]')],
    "contrast light": [block(":root"), block(":root.contrast:not(.dark-now)"), block(":root.contrast")],
    "contrast dark": [block(":root"), block(':root[data-theme="dark"]'), block(":root.contrast.dark-now"), block(":root.contrast")],
  };
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const report = [];
  for (const [look, layers] of Object.entries(looks)) {
    const tokens = new Map(layers.flatMap((m) => [...m]));
    const value = (name, depth = 0) => {
      const v = tokens.get(name) || "";
      const ref = /^var\((--[\w-]+)\)$/.exec(v);
      return ref && depth < 4 ? value(ref[1], depth + 1) : v;
    };
    for (const kind of ["j", "d"]) {
      const what = kind === "j" ? "journey" : "daily";
      const ink = value(`--plate-${kind}-ink`);
      const faces = ["a", "b", "c"].map((s) => value(`--plate-${kind}-${s}`));
      if (![ink, ...faces].every((c) => /^#[0-9a-f]{6}$/i.test(c))) {
        problems.push(`${look}: the ${what} plate's colours are not plain #rrggbb: ${[ink, ...faces].join(" ")}`);
        continue;
      }
      const worst = Math.min(...faces.map((f) => ratio(ink, f)));
      report.push(`${look} ${what} ${worst.toFixed(2)}`);
      ok(worst >= 4.5, `${look}: the ${what} plate's text is ${worst.toFixed(2)}:1 on its lightest colour`);
    }
  }
  if (report.length) console.log(`plate text contrast (worst colour of each plate): ${report.join(", ")}`);
}

// ---- the base-forms sentence: once per wheel, in each language of the game
for (const ui of ["en", "sk", "cs"]) {
  i18n.setLang(ui);
  const t = (k, a) => i18n.t(k, a);
  for (const words of ["sk", "cs"]) {
    const example = baseFormsExample(words, ["a", "o", "á", "ť", "t", "v", "s"]);
    ok(example, `${words}: a base-forms example the wheel cannot make`);
    const long = t("baseForms", { base: example[0], form: example[1] });
    let told = false;
    const first = refusal(t, "SVÁT", example, told);
    told = first.told;
    eq(first.text, `${t("unknown", { word: "SVÁT" })} ${long}`, `${ui}/${words}: the first refusal in a wheel explains base forms`);
    const second = refusal(t, "SVAT", example, told);
    eq([second.text, second.told], [t("unknown", { word: "SVAT" }), true], `${ui}/${words}: later refusals in the same wheel are short`);
    eq(refusal(t, "OSA", example, false).text.includes(long), true, `${ui}/${words}: a new wheel explains once more`);
  }
  eq(baseFormsExample("en", ["c", "a", "t"]), null, `${ui}: English words have no base-forms sentence`);
  ok(/stôl/.test(i18n.t("helpWordsSk1")) && /stůl/.test(i18n.t("helpWordsCs1")), `${ui}: How to play keeps the full explanation`);
}
ok(/refusal\(t, shown, baseFormsExample\(game\.lang, game\.puzzle\.letters\), game\.told\)/.test(main), "the game asks for the refusal with the wheel's own flag");
ok(/saved\.told = true/.test(main) && /told: Boolean\(/.test(main), "the flag is saved with the wheel and read back");

// The Next wheel button's cue: it pulses only while it is the next step and the finish has settled, keeps a steady
// ring with reduced motion, stops when tapped, and the pulse is bounded so the page goes quiet.
for (const show of ["word", "notice", "empty"]) {
  for (const still of [false, true]) eq(nextCue({ show, settled: true, still }), "", `no cue while the line shows ${show}`);
}
eq(nextCue({ show: "next", settled: false, still: false }), "", "no pulse on top of the finish");
eq(nextCue({ show: "next", settled: true, still: false }), "pulse", "the way on pulses once the finish has settled");
eq(nextCue({ show: "next", settled: false, still: true }), "steady", "reduced motion: a steady ring, no pulse");
eq(nextCue({ show: "next", settled: true, still: true }), "steady", "reduced motion: still a steady ring");
const pulseRules = css.match(/\.next-btn\.pulse::(?:before|after) \{[^}]*\}/g) || [];
eq(pulseRules.length, 2, "the pulse draws a ring and a breath");
ok(pulseRules.every((r) => /animation: cue-\w+ 1800ms \S+ 600ms 8;/.test(r)), "the pulse runs 8 beats of 1.8 s, so it ends");
for (const name of ["cue-ring", "cue-breath"]) {
  const body = (css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`)) || [])[1] || "";
  ok(body && !/(width|height|margin|inset|left|top|box-shadow|border)/.test(body), `${name} moves only transform and opacity`);
}
ok(/on\("btn-next", \(\) => \{\s*showCue\(""\);/.test(main), "a tap on Next wheel stops the pulse at once");

// Focus the page moves itself (a new screen, a panel's first choice, back to what opened a panel) goes through one
// function, which marks it while no key moves around the page; such focus shows no ring.
{
  const own = main.replace(/\nfunction moveFocus\(el\) \{[\s\S]*?\n\}\n/, "\n");
  ok(own !== main, "the page has a function that moves focus");
  eq((own.match(/\.focus\(/g) || []).length, 0, "the page moves focus only through it");
  const ring = css.indexOf("button:focus-visible,");
  const quiet = /\n\[data-page-focus\]:focus-visible \{\s*outline: none;\s*\}/.exec(css);
  ok(quiet && quiet.index > ring, "focus the page moved shows no ring, over the ring rule");
}

// At a large text size a number or a time in Statistics never breaks inside, and the word book's search field
// shrinks to its line instead of running past the screen's edge.
{
  // A rule whose selector stands alone (not one of a group).
  const rule = (sel) => (css.match(new RegExp(`\\}\\n${sel.replace(/\./g, "\\.")} \\{([^}]*)\\}`)) || [])[1] || "";
  ok(/white-space: nowrap/.test(rule(".stats td")), "a number or a time in Statistics stays on one line");
  ok(/min-width: 0/.test(rule(".search")) && /min-width: 0/.test(rule(".search input")), "the word book's search field fits its line");
}

// The loading panel fills the play screen while a wheel is made and after it could not be made; the back arrow stays
// on top of it, so it still leads to the start screen (a phone without a Back key has no other way out).
{
  const rule = (sel) => (css.match(new RegExp(`\\n${sel.replace(/\./g, "\\.")} \\{([^}]*)\\}`)) || [])[1] || "";
  const z = (r) => Number((/z-index:\s*(-?\d+)/.exec(r) || [])[1] || 0);
  const back = rule(".back-btn");
  const loading = rule(".loading");
  ok(/position:\s*absolute/.test(loading) && /inset:\s*0/.test(loading), "the loading panel covers the play screen");
  ok(/position:\s*(relative|absolute)/.test(back) && z(back) > z(loading), "the back arrow is drawn above the loading panel");
  ok(play.indexOf('id="btn-back"') < play.indexOf('id="loading"'), "the back arrow is in the play screen with the loading panel");
}
ok(/showCue\(nextCue\(\{ show, settled: !finishing && performance\.now\(\) >= settleUntil, still: fx\.still\(\) \}\)\)/.test(main), "the line's state decides the cue");

// A new wheel's title (js/ui/title.mjs): the journey's number in the game's language, or the daily wheel's line; it
// shows for a wheel opened by a tap, not for one the page restores; a touch ends it and nothing stays; with reduced
// motion it stands still.
{
  const { titleOf, createTitle, TITLE_STILL_MS } = await import("../package/js/ui/title.mjs");
  const words = { en: "Wheel", sk: "Koleso", cs: "Kolo" };
  for (const ui of ["en", "sk", "cs"]) {
    const i18n = createI18n(STRINGS);
    i18n.setLang(ui);
    const k = { t: (key, a) => i18n.t(key, a), number: (n) => String(n), longDate: (d) => `long ${d}`, today: "2026-12-21" };
    eq(titleOf(k, { kind: "endless", puzzle: {} }, 39), { word: words[ui], number: "40", line: "" }, `${ui}: wheel 40's title`);
    eq(titleOf(k, { kind: "daily", day: "2026-12-21" }, 0).line, k.t("todayLabel", { date: "long 2026-12-21" }), `${ui}: today's title`);
    eq(titleOf(k, { kind: "daily", day: "2026-12-20" }, 0).line, k.t("dailyLabel", { date: "long 2026-12-20" }), `${ui}: an earlier day's title`);
  }
  // A stand-in for the few page parts the title uses.
  const listeners = new Map();
  const made = [];
  const fake = (tag) => {
    const el = {
      tag, children: [], style: {}, className: "", textContent: "", anims: [],
      appendChild(c) { c.parent = el; el.children.push(c); return c; },
      remove() { if (el.parent) el.parent.children = el.parent.children.filter((c) => c !== el); },
      querySelector(sel) { const want = sel.split(", ").map((s) => s.slice(1)); return el.children.find((c) => want.includes(c.className)) || null; },
      animate(frames, options) { const a = { frames, options, cancelled: false, cancel() { a.cancelled = true; } }; el.anims.push(a); return a; },
    };
    made.push(el);
    return el;
  };
  const timers = [];
  globalThis.window = { setTimeout: (fn, ms) => timers.push({ fn, ms }) && timers.length, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; } };
  globalThis.document = {
    createElement: fake,
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); },
  };
  let calm = false;
  const layer = fake("div");
  const title = createTitle(layer, { still: () => calm });
  const rect = { left: 0, top: 50, width: 390, height: 400 };
  title.show({ word: "Wheel", number: "40", line: "" }, rect, { letters: 7 });
  const card = layer.children[0]?.children[0];
  eq(layer.children.length, 1, "a new wheel shows its title");
  eq(card && card.children.slice(0, 2).map((c) => c.textContent), ["Wheel", "40"], "the title says the wheel and its number");
  ok(made.some((el) => el.anims.length), "the title moves in");
  ok(made.every((el) => el.anims.every((a) => a.frames.every((f) => Object.keys(f).every((p) => ["opacity", "transform", "offset", "easing"].includes(p))))), "the title moves by transform and opacity only");
  // The title can be read: its card stands fully shown for 1.4 s or more, in true time (no easing over the whole run).
  {
    const run = card.anims[0];
    const shown = run.frames.filter((f) => f.opacity === 1);
    const even = !run.options.easing || run.options.easing === "linear";
    ok(even && (shown[shown.length - 1].offset - shown[0].offset) * run.options.duration >= 1400, "the title stands long enough to read");
    ok(TITLE_STILL_MS >= 1400, "and so does the still one");
  }
  title.show({ word: "Wheel", number: "41", line: "" }, rect, { letters: 7 });
  eq(layer.children.length, 1, "a quick Next wheel never stacks two titles");
  listeners.get("pointerdown")();
  eq([layer.children.length, title.showing, listeners.size], [0, false, 0], "a touch ends the title and leaves nothing behind");
  ok(made.every((el) => el.anims.every((a) => a.cancelled)), "a touch stops every motion of the title");
  calm = true;
  const before = made.length;
  title.show({ word: "Kolo", number: "40", line: "" }, rect, { letters: 6 });
  ok(made.slice(before).every((el) => el.anims.length === 0), "with reduced motion the title stands still");
  eq(layer.children[0].className, "wheel-title still", "with reduced motion the title is a still card");
  const last = timers[timers.length - 1];
  eq(last.ms, TITLE_STILL_MS, "the still title goes by itself");
  last.fn();
  eq(layer.children.length, 0, "and leaves nothing behind");
  delete globalThis.window;
  delete globalThis.document;
}
ok(/if \(pendingTitle\) announce\(g\);/.test(main), "a wheel shows its title only when a tap asked for a new one");
ok(!/pendingTitle = true;\s*await openActive/.test(main), "a wheel the page restores by itself shows no title");
ok(/if \(onStart\) \{\s*pendingTitle = false;\s*title\.end\(\);/.test(main), "leaving for the start screen ends the title");
ok(/function openDialog\(dlg\) \{\s*if \(dlg\.open\) return;\s*title\.end\(\);/.test(main), "a panel ends the title");

if (problems.length) {
  for (const p of problems) console.error(`  ${p}`);
  console.error(`${problems.length} problems`);
  process.exitCode = 1;
} else console.log("start screen, play screen, Back, cards and messages: all checks passed");
