// Checks the page without a browser (Node 22), on the stand-in of dev/fake-dom.mjs. Each scenario runs in a fresh
// process and fails on any exception:
//  - every element the code looks up by id exists in index.html, once; the version line matches the manifest;
//  - the layout rules of large text and touch, read from the style sheet: every tab keeps its name on screen (names
//    grow at most 1.5 times and the bar still fits them), big results grow less than body text, each radio covers
//    its row and carries its own name, and controls below the fold fade out above the dock;
//  - first: the first start (four starter wheels, the first line), a spin from the button with its result, chance
//    and history entry, taking the winner out with Undo, an option left off from the list, putting all back, another
//    wheel from the sheet, the editor (a pasted list with weights, the + button, a new wheel, deleting with Undo), the
//    big result and the history screen with Back;
//  - flick: a flick on the wheel spins it, a slow drag does not, a tap does;
//  - order: a wheel that takes out each winner draws everyone once, then offers to put all back;
//  - dice: rolls in range with the sum shown, a kept die, other sides, more dice and a number added; each die named by
//    its shape and value ("6-sided die: 4"), and "kept" when kept;
//  - coin: flips counted, the streak, starting the count again with Undo;
//  - number: a range, several numbers without repeats, the count held to what the range allows;
//  - names: the empty state (the hat and one action; the ways to draw come with the names), a list typed in, picks
//    from the hat until it is empty, an order, teams by number and by size, a list copied from the wheel;
//  - zapli: inside a stand-in Zapli (its store, haptics, share, pause, a Slovak phone): Slovak starters and texts,
//    the store used, haptics on a spin, sharing a result, the pause saving;
//  - settings: large text, Slovak (starter wheels, their history entries and the first list nobody changed follow
//    it, both ways; an edited wheel and its entries keep their words), the dark look, the spin length, sounds and
//    vibration switches, the version line;
//  - reload: saved wheels, tools and history come back after a new start, on the tool used last;
//  - hostile: saved dice values that are not numbers ("<b>") never reach the page as markup;
//  - back: the tabs and Back between them, the history and dialogs.
// Run: node dev/check-page.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..", "package");
const scenario = process.argv[2];
const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
const SCENARIOS = [
  "first",
  "flick",
  "order",
  "dice",
  "coin",
  "number",
  "names",
  "zapli",
  "settings",
  "reload",
  "hostile",
  "back",
];

if (!scenario) {
  const problems = [];
  const html = readFileSync(join(pkg, "index.html"), "utf8");
  const ids = new Map();
  for (const m of html.matchAll(/\sid="([^"]+)"/g)) ids.set(m[1], (ids.get(m[1]) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) problems.push(`id "${id}" appears ${n} times in index.html`);
  for (const m of html.matchAll(/href="#([^"]+)"/g))
    if (!ids.has(m[1])) problems.push(`index.html uses the icon #${m[1]}, which it lacks`);
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".mjs")) {
        const code = readFileSync(path, "utf8");
        for (const m of code.matchAll(/(?:\$|getElementById)\(\s*"([^"]+)"\s*\)/g)) {
          if (!ids.has(m[1])) problems.push(`${entry.name} looks up "#${m[1]}", which index.html does not have`);
        }
        for (const m of code.matchAll(/#(i-[a-z-]+)/g))
          if (!ids.has(m[1])) problems.push(`${entry.name} uses the icon #${m[1]}, which index.html lacks`);
      }
    }
  };
  walk(join(pkg, "js"));
  // Ids the code builds from parts.
  const built = [];
  for (const s of ["wheel", "dice", "coin", "number", "names", "history"]) built.push(`screen-${s}`);
  for (const s of ["wheel", "dice", "coin", "number", "names"]) built.push(`tab-${s}`);
  for (const id of built) if (!ids.has(id)) problems.push(`the code builds "#${id}", which index.html does not have`);
  const main = readFileSync(join(pkg, "js", "main.mjs"), "utf8");
  const version = /const VERSION = "([^"]+)"/.exec(main);
  if (!version || version[1] !== manifest.app.version) problems.push("the version line differs from the manifest's");
  // The layout rules a phone needs at large text and for touch, as written in the style sheet.
  const css = readFileSync(join(pkg, "css", "app.css"), "utf8");
  const rule = (sel) => {
    const at = css.indexOf(`\n${sel} {`);
    return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
  };
  const big = rule(":root.tz-big");
  if (/\.tab-label[^{]*\{[^}]*clip/.test(css)) problems.push("a rule hides the tab names");
  if (!/font-size: calc\(0\.78rem \* var\(--tab-k, 1\)\)/.test(rule(".tab"))) problems.push("tab names grow in full");
  if (!/--tab-k: min\(1, calc\(1\.5 \/ var\(--tz\)\)\)/.test(big))
    problems.push("large text sets no cap for tab names");
  // At large text a tab is the bar's padding, the icon, the gap and one line of its name at 1.5 times.
  const tabsH = Number((/--tabs-h: calc\((\d+)px/.exec(big) || [])[1]);
  const tabNeeds = 4 + 2 + 30 + 2 + 0.78 * 16 * 1.5 * 1.25 + 2;
  if (!(tabNeeds <= tabsH)) problems.push(`a tab at large text needs ${tabNeeds} px, the bar has ${tabsH}`);
  if (!/--big-k: min\(1, calc\(1\.\d+ \/ var\(--tz\)\)\)/.test(big))
    problems.push("large text sets no cap for results");
  // The bar's titles grow at most 1.5 times, and a long wheel name wraps instead of losing its end.
  if (!/--title-k: min\(1, calc\(1\.5 \/ var\(--tz\)\)\)/.test(big)) problems.push("large text sets no cap for titles");
  for (const sel of [".bar-title", ".bar-pick"])
    if (!/font-size: calc\([\d.]+rem \* var\(--title-k, 1\)\)/.test(rule(sel))) problems.push(`${sel} grows in full`);
  if (!/white-space: normal/.test(rule(":root.tz-big .bar-pick-text"))) problems.push("a long wheel name is cut");
  for (const sel of [".big-number", ".big-word"])
    if (!new RegExp(`\\n\\${sel} \\{\\s*font-size: calc\\([^;]*\\* var\\(--big-k, 1\\)\\);`).test(css))
      problems.push(`${sel} grows with the text in full`);
  for (const sel of [".choice input", ".seg-item input"]) {
    const r = rule(sel);
    if (!/position: absolute/.test(r) || !/inset: 0/.test(r) || /pointer-events: none/.test(r))
      problems.push(`${sel} does not cover its row`);
  }
  const rowH = Number((/min-height: (\d+)px/.exec(rule(".choice")) || [])[1]);
  if (!(rowH >= 48)) problems.push(`a settings row is ${rowH} px high`);
  for (const m of html.matchAll(/<input [^>]*type="(?:radio|checkbox)"[^>]*>/g))
    if (!/data-t-label="/.test(m[0])) problems.push(`a radio or switch has no name of its own: ${m[0]}`);
  const switchH = Number((/height: (\d+)px/.exec(rule(".switch")) || [])[1]);
  if (!(switchH >= 48)) problems.push(`a switch is ${switchH} px high`);
  // The empty names: the hat, a title and a line; the one action is the big button below.
  const emptyNames = (/<div id="names-empty"[\s\S]*?<\/p>\s*<\/div>/.exec(html) || [""])[0];
  if (!/class="hat-art"/.test(emptyNames) || !/data-t="namesEmptyTitle"/.test(emptyNames) || /<button/.test(emptyNames))
    problems.push("the empty names state is not the hat with one action");
  const fade = rule(".dock::before");
  const fadeH = Number((/height: (\d+)px/.exec(fade) || [])[1]);
  const bodyPad = Number((/padding: 0 max\(16px, var\(--safe-r\)\) (\d+)px/.exec(rule(".tool-body")) || [])[1]);
  if (!/background-attachment: fixed/.test(fade) || !(bodyPad >= fadeH))
    problems.push(`the dock's fade (${fadeH} px) is missing or covers the end of the controls (${bodyPad} px)`);
  for (const s of SCENARIOS) {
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

const { loadPage, install, advance, doc, FakeEvent } = await import("./fake-dom.mjs");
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

// ---- the host, for the zapli scenario
const kvSets = [];
const haptics = [];
const shared = [];
const appHandlers = {};
const kv = new Map();
const zapli = {
  ready: Promise.resolve(),
  supports: (m) => m === "haptics.impact" || m === "share",
  app: {
    locale: () => "sk-SK",
    on: (name, fn) => {
      appHandlers[name] = fn;
    },
  },
  haptics: {
    impact: (kind) => {
      haptics.push(kind);
      return Promise.resolve();
    },
  },
  share: async (what) => {
    shared.push(what);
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
for (const id of ["wheel-stage", "wheel"]) $(id).box = { left: 0, top: 80, width: 360, height: 360 };
const saved = (name) => {
  const raw = env.storage.get(`decide/${name}`);
  return raw ? JSON.parse(raw) : null;
};
const put = (name, value) => env.storage.set(`decide/${name}`, JSON.stringify(Object.assign({ at: 5 }, value)));
const kids = (el) => el.children;
const text = (id) => $(id).textContent;
const input = (id, value, type = "input") => {
  $(id).value = value;
  $(id).dispatchEvent(new FakeEvent(type, { target: $(id) }));
};
const visible = (id) => !$(id).hidden;
const entries = () => (saved("history") || { list: [] }).list;
const wheelNow = () => {
  const w = saved("wheels");
  return w.list.find((x) => x.id === w.current);
};
const legendButtons = () => kids($("legend")).map((li) => li.children[0]);
const pointer = (type, x, y) =>
  $("wheel").dispatchEvent(new FakeEvent(type, { pointerId: 1, clientX: x, clientY: y, target: $("wheel") }));

async function spin() {
  $("btn-spin").click();
  await advance(9500);
}

if (scenario === "reload") {
  put("settings", { starters: true, seen: true, tab: "dice" });
  put("wheels", {
    list: [
      {
        id: "wone",
        name: "Board games",
        options: [
          { label: "Chess", weight: 1 },
          { label: "Go", weight: 2 },
        ],
      },
      { id: "wtwo", name: "Films", options: [{ label: "Comedy", weight: 1 }] },
    ],
    current: "wtwo",
  });
  put("tools", { dice: { count: 3, sides: 6, add: 1, values: [2, 3, 4], held: [false, true, false], sums: [10, 7] } });
  put("history", { list: [{ at: Date.now() - 1000, tool: "wheel", title: "Films", text: "Comedy" }] });
  put("names", { lists: [{ id: "wl", name: "Team", names: ["Ana", "Boris"] }], current: "wl" });
}
if (scenario === "hostile") {
  put("settings", { starters: true, seen: true, tab: "dice" });
  put("tools", { dice: { count: 3, sides: 20, add: 0, values: ["<b>", '7"><b>x</b>', 5], held: [], sums: [] } });
}
if (scenario === "settings") {
  // Results of two starter wheels from before: one stays as it came, the other ("Yes or no") is changed below.
  put("history", {
    list: [
      { at: Date.now() - 1000, tool: "wheel", title: "Yes or no", text: "Yes" },
      { at: Date.now() - 2000, tool: "wheel", title: "What to eat", text: "Soup" },
    ],
  });
}

await import("../package/js/main.mjs");
await advance(100);

if (scenario === "first") {
  const w = saved("wheels");
  check(w && w.list.length === 4, "a first start does not give four starter wheels");
  check(text("wheel-name") === "Yes or no", `the first wheel is "${text("wheel-name")}"`);
  check(visible("first-line"), "the first line is not shown on a first start");
  check(visible("screen-wheel") && !visible("screen-dice"), "the wheel is not the first screen");
  check(legendButtons().length === 2, "the legend does not list the wheel's two options");
  check(text("spin-label") === "Spin", "the big button is not Spin");
  check($("wheel-result-main").hidden, "an empty, nameless result button shows on a first start");
  $("btn-spin").click();
  await advance(50);
  check(text("wheel-result-text") === "Spinning…", "no word while the wheel spins");
  check(!$("wheel-result-main").hidden, "the result button does not show while the wheel spins");
  check($("btn-spin").disabled, "Spin can be tapped again while spinning");
  await advance(9500);
  const won = text("wheel-result-text");
  check(["Yes", "No"].includes(won), `the result is "${won}"`);
  check(/50\s?% chance/.test(text("wheel-result-sub")), `the chance line is "${text("wheel-result-sub")}"`);
  check(!$("btn-spin").disabled && !$("wheel-result-actions").hidden, "the result has no actions");
  check(
    entries().length === 1 && entries()[0].text === won && entries()[0].title === "Yes or no",
    "the spin is not in the history",
  );
  check(!visible("first-line") && saved("settings").seen === true, "the first line stays after a spin");
  check(wheelNow().wins[won] === 1, "the win is not counted");
  // Take the winner out, then Undo.
  $("btn-take-out").click();
  check(wheelNow().options.find((o) => o.label === won).out === true, "Take it out does not take the winner out");
  check(visible("drawn") && kids($("drawn-list")).length === 1, "the drawn list does not show the winner");
  check(visible("snack") && /off the wheel/.test(text("snack-text")), "no message with Undo after taking out");
  $("snack-undo").click();
  check(
    !visible("snack") && wheelNow().options.every((o) => !o.out) && wheelNow().drawn.length === 0,
    "Undo does not put the winner back",
  );
  // Leave one option off from the list, then the other: the button puts all back.
  legendButtons()[0].click();
  check(
    wheelNow().options[0].out === true && legendButtons()[0].getAttribute("aria-pressed") === "false",
    "an option tapped in the list stays on",
  );
  legendButtons()[1].click();
  check(text("spin-label") === "Put all back", "with every option off, the big button does not offer to put them back");
  $("btn-spin").click();
  check(
    wheelNow().options.every((o) => !o.out),
    "Put all back does not",
  );
  // Another wheel from the sheet.
  $("btn-wheels").click();
  check($("dlg-wheels").open && kids($("wheel-list")).length === 4, "the wheels sheet does not list four wheels");
  kids($("wheel-list"))[1].children[0].click();
  check(!$("dlg-wheels").open && text("wheel-name") === "What to eat", "choosing a wheel does not switch to it");
  // The editor: a pasted list with weights.
  $("btn-edit-wheel").click();
  check(
    $("dlg-editor").open && $("ed-options").value.split("\n").length === 8,
    "the editor does not show the eight options",
  );
  input("ed-options", "- Pizza\n- Soup ×3\nSalad,2\n\nCurry");
  check(kids($("ed-preview")).length === 4, "the editor's preview does not show four options");
  const opts = wheelNow()
    .options.map((o) => `${o.label}:${o.weight}`)
    .join(" ");
  check(opts === "Pizza:1 Soup:3 Salad:2 Curry:1", `the pasted list is read as ${opts}`);
  // The + button of the first option.
  const firstRow = kids($("ed-preview"))[0];
  const plus = firstRow.children[3].children[2];
  plus.click();
  check(
    wheelNow().options[0].weight === 2 && /^Pizza ×2/.test($("ed-options").value),
    "the + button does not raise the weight",
  );
  input("ed-name", "  Lunch   today ");
  check(wheelNow().name === "Lunch today", `the name is "${wheelNow().name}"`);
  $("btn-editor-close").click();
  check(!$("dlg-editor").open && text("wheel-name") === "Lunch today", "closing the editor does not show the new name");
  check(legendButtons().length === 4, "the legend does not follow the edit");
  // A new wheel left empty is not kept; a new wheel with options is.
  $("btn-wheels").click();
  $("btn-new-wheel").click();
  check($("dlg-editor").open && text("editor-title") === "New wheel", "New wheel does not open the editor");
  $("btn-editor-close").click();
  check(saved("wheels").list.length === 4, "an empty new wheel was kept");
  $("btn-wheels").click();
  $("btn-new-wheel").click();
  input("ed-options", "Red\nBlue");
  $("btn-editor-close").click();
  check(saved("wheels").list.length === 5 && wheelNow().options.length === 2, "a new wheel with options was not kept");
  // Delete it, then Undo.
  $("btn-edit-wheel").click();
  $("btn-ed-delete").click();
  check(saved("wheels").list.length === 4 && visible("snack"), "deleting a wheel did not, or gave no Undo");
  $("snack-undo").click();
  check(saved("wheels").list.length === 5 && text("wheel-name") === "Wheel 5", "Undo did not bring the wheel back");
  // The result in big letters.
  await spin();
  $("wheel-result-main").click();
  check($("dlg-big").open && ["Red", "Blue"].includes(text("big-text")), "the result does not open big");
  $("btn-big-close").click();
  // The history screen, and Back.
  doc.querySelectorAll(".js-history")[0].click();
  await advance(50);
  check(visible("screen-history") && $("tabs").hidden, "the history is not shown");
  check(kids($("history-list")).length >= 2, "the history lists no day and entries");
  $("btn-history-back").click();
  await advance(50);
  check(visible("screen-wheel") && !$("tabs").hidden, "Back from the history does not return to the wheel");
}

if (scenario === "flick") {
  const before = entries().length;
  // A fast flick: three moves in 60 ms around the centre (180, 180 + 0.04 * 360 within the canvas).
  pointer("pointerdown", 300, 160);
  await advance(16);
  pointer("pointermove", 300, 210);
  await advance(16);
  pointer("pointermove", 280, 260);
  await advance(16);
  pointer("pointermove", 240, 300);
  pointer("pointerup", 240, 300);
  await advance(50);
  check(text("wheel-result-text") === "Spinning…", "a flick does not spin the wheel");
  await advance(15000);
  check(entries().length === before + 1, "a flick's spin gave no result");
  // A slow drag turns the wheel but does not spin it.
  pointer("pointerdown", 300, 160);
  for (let k = 0; k < 10; k++) {
    await advance(100);
    pointer("pointermove", 300 - k * 2, 165 + k * 4);
  }
  await advance(300);
  pointer("pointerup", 282, 201);
  await advance(50);
  check(
    text("wheel-result-text") === "Flick a little faster to spin",
    `a slow drag says "${text("wheel-result-text")}"`,
  );
  check(entries().length === before + 1, "a slow drag gave a result");
  // A tap spins.
  pointer("pointerdown", 180, 200);
  pointer("pointerup", 180, 200);
  await advance(10000);
  check(entries().length === before + 2, "a tap on the wheel does not spin it");
}

if (scenario === "order") {
  $("btn-edit-wheel").click();
  input("ed-options", "Ana\nBoris\nCyril\nDana\nEmil");
  $("ed-auto").checked = true;
  $("ed-auto").dispatchEvent(new FakeEvent("change", { target: $("ed-auto") }));
  $("btn-editor-close").click();
  const seen = [];
  for (let k = 0; k < 5; k++) {
    await spin();
    seen.push(text("wheel-result-text"));
  }
  check(new Set(seen).size === 5, `drawing an order repeated a name: ${seen}`);
  check(wheelNow().drawn.length === 4, `the drawn list holds ${wheelNow().drawn.length} names after five spins`);
  check(kids($("drawn-list")).length === 4, "the drawn list on screen does not follow");
  check(wheelNow().options.filter((o) => !o.out).length === 1, "the last name was taken out too");
  $("btn-put-back").click();
  check(wheelNow().options.every((o) => !o.out) && !visible("drawn"), "Put all back does not");
}

if (scenario === "dice") {
  $("tab-dice").click();
  await advance(50);
  check(visible("screen-dice") && $("tab-dice").getAttribute("aria-current") === "page", "the dice tab does not open");
  check(text("dice-sum") === "–" && kids($("dice-tray")).length === 2, "dice before a roll");
  const dieName = (k) => kids($("dice-tray"))[k].getAttribute("aria-label");
  check(dieName(0) === "6-sided die, not rolled yet", `a die before a roll is "${dieName(0)}"`);
  for (let k = 0; k < 20; k++) {
    $("btn-roll").click();
    await advance(1000);
    const d = saved("tools").dice;
    check(d.values.length === 2 && d.values.every((v) => v >= 1 && v <= 6), `two dice gave ${d.values}`);
    check(
      text("dice-sum") === String(d.values[0] + d.values[1]),
      `the sum shown is ${text("dice-sum")} for ${d.values}`,
    );
  }
  check(entries().length === 20 && entries()[0].title === "2d6", "the rolls are not in the history");
  check(dieName(1) === `6-sided die: ${saved("tools").dice.values[1]}`, `a rolled die is "${dieName(1)}"`);
  // Keep the first die.
  const kept = saved("tools").dice.values[0];
  kids($("dice-tray"))[0].click();
  check(kids($("dice-tray"))[0].getAttribute("aria-pressed") === "true", "a tapped die is not kept");
  check(dieName(0) === `6-sided die: ${kept}, kept`, `a kept die is "${dieName(0)}"`);
  for (let k = 0; k < 10; k++) {
    $("btn-roll").click();
    await advance(1000);
    check(saved("tools").dice.values[0] === kept, "a kept die changed");
  }
  // Twenty sides, six dice and three added.
  kids($("dice-sides"))[5].click();
  for (let k = 0; k < 4; k++) $("dice-more").click();
  for (let k = 0; k < 3; k++) $("add-more").click();
  check(text("dice-count") === "6" && text("dice-add") === "+3", "the dice settings do not show");
  check($("dice-more").disabled, "more than six dice can be asked for");
  $("btn-roll").click();
  await advance(1000);
  const d = saved("tools").dice;
  const sum = d.values.reduce((a, b) => a + b, 0) + 3;
  check(
    d.sides === 20 && d.values.length === 6 && d.values.every((v) => v >= 1 && v <= 20),
    `six dice of 20 gave ${d.values}`,
  );
  check(text("dice-sum") === String(sum) && sum >= 9 && sum <= 123, `the sum with three added is ${text("dice-sum")}`);
  check(dieName(5) === `20-sided die: ${d.values[5]}`, `a d20 is "${dieName(5)}"`);
  check(
    entries()[0].title === "6d20+3" && /with \+3/.test(entries()[0].detail),
    `the history says ${JSON.stringify(entries()[0])}`,
  );
  check(/Last sums/.test(text("dice-recent")), "the last sums are not shown");
}

if (scenario === "coin") {
  $("tab-coin").click();
  await advance(50);
  check(text("coin-result") === "Tap the coin", "the coin's first word");
  for (let k = 0; k < 12; k++) {
    $("coin").click();
    await advance(1300);
  }
  const c = saved("tools").coin;
  check(c.heads + c.tails === 12, `twelve flips counted as ${c.heads} + ${c.tails}`);
  check(text("tally-heads") === String(c.heads) && text("tally-tails") === String(c.tails), "the tally on screen");
  check(["Heads", "Tails"].includes(text("coin-result")), "the result word");
  check(entries().length === 12, "the flips are not in the history");
  check(c.streak >= 1 && (c.streak < 2 || /in a row/.test(text("coin-sub"))), "the streak line");
  $("btn-coin-reset").click();
  check(saved("tools").coin.heads + saved("tools").coin.tails === 0, "Start the count again does not");
  $("snack-undo").click();
  check(saved("tools").coin.heads + saved("tools").coin.tails === 12, "Undo does not bring the count back");
}

if (scenario === "number") {
  $("tab-number").click();
  await advance(50);
  check($("num-min").value === "1" && $("num-max").value === "100", "the default range is not 1 to 100");
  input("num-min", "5", "change");
  input("num-max", "9", "change");
  for (let k = 0; k < 8; k++) $("num-more").click();
  check(
    text("num-count") === "5" && $("num-more").disabled,
    `five unique numbers fit 5..9, the count shows ${text("num-count")}`,
  );
  $("btn-draw-number").click();
  await advance(1200);
  const last = saved("tools").number.last;
  check(last.length === 5 && new Set(last).size === 5 && last.every((v) => v >= 5 && v <= 9), `drew ${last}`);
  check(entries()[0].title === "5–9" && entries()[0].text === last.join(", "), "the draw is not in the history");
  // With repeats allowed, more numbers than the range holds.
  $("num-unique").click();
  for (let k = 0; k < 10; k++) $("num-more").click();
  $("btn-draw-number").click();
  await advance(1200);
  check(
    saved("tools").number.last.length === 15,
    `with repeats, ${saved("tools").number.last.length} numbers were drawn`,
  );
  // A preset.
  kids($("num-presets"))[0].click();
  check($("num-min").value === "1" && $("num-max").value === "6", "the 1–6 preset");
}

if (scenario === "names") {
  $("tab-names").click();
  await advance(50);
  check(visible("names-empty") && text("names-go-label") === "Add names", "the empty state of names");
  check(text("list-sub") === "No names yet", `the empty list says "${text("list-sub")}"`);
  check(
    !visible("names-modes") && !visible("mode-pick") && !visible("btn-lists") && "empty" in $("names-body").dataset,
    "an empty list still shows the ways to draw or the list card",
  );

  $("btn-names-go").click();
  check($("dlg-lists").open, "Add names does not open the list");
  input("li-names", "Ana\nBoris\n\n  Cyril \nDana\nEmil\nFilip\nGréta");
  check(text("li-count") === "7 names", `the count says "${text("li-count")}"`);
  $("btn-lists-close").click();
  check(!visible("names-empty") && /7 names/.test(text("list-sub")), "the list does not show its seven names");
  check(
    visible("names-modes") && visible("mode-pick") && visible("btn-lists") && !("empty" in $("names-body").dataset),
    "the ways to draw do not come with the names",
  );
  // Pick two at a time from the hat, until it is empty.
  $("pick-hat").click();
  $("pick-more").click();
  check(text("names-go-label") === "Pick 2 names", `the button says "${text("names-go-label")}"`);
  const got = [];
  for (let k = 0; k < 4; k++) {
    $("btn-names-go").click();
    await advance(50);
    got.push(...entries()[0].text.split(", "));
  }
  check(got.length === 7 && new Set(got).size === 7, `the hat gave ${got}`);
  check($("btn-names-go").disabled && /Everyone/.test(text("hat-text")), "an empty hat still offers a pick");
  $("btn-hat-reset").click();
  check(!$("btn-names-go").disabled, "Put all back does not refill the hat");
  // The order.
  doc.querySelectorAll('input[name="namesMode"]')[1].click();
  $("btn-names-go").click();
  await advance(50);
  const order = entries()[0].detail.split("\n");
  check(order.length === 7 && order[0].startsWith("1. "), `the order: ${order}`);
  // Teams: three teams, then teams of two.
  doc.querySelectorAll('input[name="namesMode"]')[2].click();
  $("teams-more").click();
  check(text("teams-count") === "3", "three teams");
  $("btn-names-go").click();
  await advance(50);
  const sizes = entries()[0]
    .detail.split("\n")
    .map((l) => l.split(": ")[1].split(", ").length)
    .sort();
  check(sizes.join() === "2,2,3", `three teams of seven have ${sizes}`);
  doc.querySelectorAll('input[name="teamsBy"]')[1].click();
  $("teams-less").click();
  check(text("teams-count") === "2", "teams of two");
  $("btn-names-go").click();
  await advance(50);
  check(entries()[0].detail.split("\n").length === 4, "seven people in teams of two make four teams");
  check(!$("names-actions").hidden, "the result has no share or big buttons");
  // Copy the wheel's options.
  $("btn-lists").click();
  $("btn-li-from-wheel").click();
  check($("li-names").value === "Yes\nNo", `the list copied from the wheel is ${JSON.stringify($("li-names").value)}`);
  $("btn-lists-close").click();
}

if (scenario === "zapli") {
  check(text("wheel-name") === "Áno alebo nie", `a Slovak phone's first wheel is "${text("wheel-name")}"`);
  check(text("spin-label") === "Točiť" && $("tab-wheel").children.length >= 0, "the page is not in Slovak");
  await spin();
  check(["Áno", "Nie"].includes(text("wheel-result-text")), "the result is not a Slovak option");
  check(haptics.includes("success"), `no haptic for the result: ${haptics}`);
  check(kv.has("decide/wheels") || kvSets.includes("decide/wheels"), "the wheels did not reach Zapli's store");
  $("btn-wheel-share").click();
  await advance(10);
  check(
    shared.length === 1 && shared[0].text.includes(text("wheel-result-text")),
    `share sent ${JSON.stringify(shared)}`,
  );
  check(!$("dlg-share").open, "the copy dialog opened although Zapli can share");
  check(typeof appHandlers.pause === "function", "the pause event is not used");
  kvSets.length = 0;
  $("tab-dice").click();
  await advance(50);
  $("btn-roll").click();
  await advance(1000);
  appHandlers.pause();
  await advance(10);
  check(kvSets.includes("decide/tools") && kvSets.includes("decide/history"), `the pause did not save: ${kvSets}`);
}

if (scenario === "settings") {
  check(env.doc.documentElement.classList.contains("tz-huge"), "large text is not noticed");
  // The first wheel gets a third option, so it is the person's own; the other starters stay as they came.
  $("btn-edit-wheel").click();
  input("ed-options", "Yes\nNo\nMaybe");
  $("btn-editor-close").click();
  doc.querySelectorAll(".js-settings")[0].click();
  check($("dlg-settings").open && text("version") === "Decide " + manifest.app.version, `the version line is "${text("version")}"`);
  check($("opt-shake").hidden, "the shake switch shows where the page gets no motion");
  const radio = (name, value) => doc.querySelectorAll(`input[name="${name}"]`).find((r) => r.value === value);
  check(
    radio("ui", "en").getAttribute("aria-label") === "English" &&
      radio("spin", "long").getAttribute("aria-label") === "Long" &&
      radio("motion", "device").getAttribute("aria-label") === "Follow phone" &&
      radio("motion", "full").getAttribute("aria-label") === "Full",
    "a settings radio has no name of its own",
  );
  // Motion follows the phone by default; this phone asks for nothing, so there is no note about it.
  check(radio("motion", "device").checked && !radio("motion", "full").checked, "Motion does not follow the phone");
  check($("motion-note").hidden, "the note about less motion shows on a phone that does not ask for it");
  radio("motion", "full").click();
  check(saved("settings").motion === "full", "the Motion choice is not saved");
  radio("motion", "device").click();
  check(saved("settings").motion === "device", "Motion cannot go back to following the phone");
  const wheelNames = () =>
    saved("wheels")
      .list.map((w) => w.name)
      .join(" | ");
  radio("ui", "sk").click();
  check(text("spin-label") === "Točiť" && text("version") === "Decide " + manifest.app.version, "Slovak is not applied at once");
  check(
    radio("motion", "device").getAttribute("aria-label") === "Podľa telefónu" &&
      radio("motion", "full").getAttribute("aria-label") === "Naplno",
    "the Motion choices are not in Slovak",
  );
  check(text("wheel-name") === "Yes or no", "a language change renamed a wheel the person changed");
  check(
    wheelNames() === "Yes or no | Čo na jedlo | Kto začína | Domáce práce",
    `in Slovak the wheels are ${wheelNames()}`,
  );
  check(
    saved("wheels").list[3].options[0].label === "Riad" && saved("names").lists[0].name === "Môj zoznam",
    "the starters' options or the first list did not follow Slovak",
  );
  const entryWords = () =>
    entries()
      .map((e) => `${e.title}: ${e.text}`)
      .join(" | ");
  check(
    entryWords() === "Yes or no: Yes | Čo na jedlo: Polievka",
    `in Slovak the history says ${entryWords()} (a starter's entry follows, the changed wheel's stays)`,
  );
  radio("ui", "cs").click();
  check(text("spin-label") === "Točit" && saved("settings").ui === "cs", "Czech was not applied and saved");
  check(wheelNames() === "Yes or no | Co k jídlu | Kdo začíná | Domácí práce", "Czech starters");
  check(saved("names").lists[0].name === "Můj seznam", "Czech first list");
  check(entryWords() === "Yes or no: Yes | Co k jídlu: Polévka", "Czech starter history");
  radio("ui", "en").click();
  check(wheelNames() === "Yes or no | What to eat | Who goes first | Chores", `back in English: ${wheelNames()}`);
  check(entryWords() === "Yes or no: Yes | What to eat: Soup", `back in English the history says ${entryWords()}`);
  radio("ui", "sk").click();
  radio("theme", "dark").click();
  check(env.doc.documentElement.dataset.theme === "dark", "the dark look is not applied");
  radio("spin", "short").click();
  $("set-sound").click();
  $("set-vibration").click();
  const s = saved("settings");
  check(
    s.ui === "sk" && s.theme === "dark" && s.spin === "short" && !s.sound && !s.vibration,
    `settings saved: ${JSON.stringify(s)}`,
  );
  $("btn-settings-close").click();
  $("btn-spin").click();
  await advance(3300);
  check(entries().length === 3, "a short spin is not over after three seconds");
  // Motion seen: the shake switch appears, and a shake rolls the dice.
  env.win.dispatchEvent(new FakeEvent("devicemotion", { accelerationIncludingGravity: { x: 0, y: 9.8, z: 0 } }));
  doc.querySelectorAll(".js-settings")[0].click();
  check(!$("opt-shake").hidden, "the shake switch does not appear once motion is seen");
  $("btn-settings-close").click();
  $("tab-dice").click();
  await advance(50);
  for (let k = 0; k < 4; k++) {
    env.win.dispatchEvent(
      new FakeEvent("devicemotion", {
        accelerationIncludingGravity: k % 2 ? { x: 20, y: -10, z: 5 } : { x: -20, y: 10, z: -5 },
      }),
    );
    await advance(60);
  }
  await advance(1000);
  check(entries()[0].tool === "dice", "a shake does not roll the dice");
}

if (scenario === "hostile") {
  const faces = () => kids($("dice-tray")).map((b) => b.children[0].innerHTML);
  check(visible("screen-dice") && faces().length === 3, `the dice show ${faces().length} faces`);
  check(
    faces().every((m) => m.startsWith("<svg") && !/<b|<\/b|&lt;/.test(m)),
    `a saved value reached the page as markup: ${faces().join(" ")}`,
  );
  const { dieSvg } = await import("../package/js/screens/tools.mjs");
  // The last one counts as a number in a comparison but turns into markup as text.
  const odd = ["<b>", '7"><b>x</b>', "12<b>", null, undefined, 3.7, { valueOf: () => 5, toString: () => "<b>" }];
  for (const sides of [4, 6, 8, 10, 12, 20])
    for (const v of odd) {
      const svg = dieSvg(sides, v);
      check(!/<b|<\/b/.test(svg), `dieSvg(${sides}, ${String(v)}) gives markup: ${svg}`);
    }
  check(/>17</.test(dieSvg(20, "17")) && />3</.test(dieSvg(8, 3.7)), "a number given as text is not drawn whole");
}

if (scenario === "reload") {
  check(visible("screen-dice"), "the page does not open on the tool used last");
  check(
    text("dice-sum") === "10" && kids($("dice-tray"))[1].getAttribute("aria-pressed") === "true",
    "the saved dice do not come back",
  );
  $("tab-wheel").click();
  await advance(50);
  check(visible("screen-wheel") && text("wheel-name") === "Films", `the saved wheel is "${text("wheel-name")}"`);
  check(saved("wheels").list.length === 2, "starter wheels were added to saved ones");
  doc.querySelectorAll(".js-history")[0].click();
  await advance(50);
  check(kids($("history-list")).length === 2 && $("history-empty").hidden, "the saved history does not show");
  $("btn-history-clear").click();
  check(!visible("history-empty") === false && entries().length === 0, "clearing the history does not");
  $("snack-undo").click();
  check(entries().length === 1, "Undo does not bring the history back");
}

if (scenario === "back") {
  $("tab-dice").click();
  await advance(50);
  $("tab-coin").click();
  await advance(50);
  check(visible("screen-coin"), "the coin tab");
  env.win.history.back();
  await advance(50);
  check(visible("screen-wheel"), "Back from a tool does not return to the wheel");
  $("tab-names").click();
  await advance(50);
  doc.querySelectorAll(".js-history")[4].click();
  await advance(50);
  check(visible("screen-history"), "the history from the names");
  env.win.history.back();
  await advance(50);
  check(visible("screen-names"), "Back from the history does not return to the names");
  $("btn-lists").click();
  check($("dlg-lists").open, "the lists sheet");
  $("tab-wheel").click();
  await advance(50);
  check(visible("screen-wheel") && !$("dlg-lists").open, "a sheet stays open over another screen");
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
