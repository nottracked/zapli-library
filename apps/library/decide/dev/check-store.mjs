// Checks saving and reading back without a browser (Node 22):
//  - wheels, name lists, the tools' state, settings and the history survive a save and a new start unchanged, through
//    the store (js/core/store.mjs) on a stand-in localStorage and a stand-in Zapli store;
//  - the newer of the two copies wins, and a save reaches Zapli's store after a moment, or at once when asked;
//  - damaged, older or hostile saves are read safely: wrong types, unknown tools, duplicate ids, too many entries,
//    counts and drawn names of options that no longer exist, an option named "__proto__";
//  - the starter wheels are complete in all languages.
// Run: node dev/check-store.mjs
import { fair } from "../package/js/core/fair.mjs";
import { STARTERS } from "../package/js/tools/starters.mjs";
import {
  MAX_HISTORY,
  MAX_WHEELS,
  normHistory,
  normNames,
  normSettings,
  normTools,
  normWheels,
  starterWheel,
} from "../package/js/tools/saved.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = (v) => JSON.parse(JSON.stringify(v));

// ---- a stand-in browser for the store: localStorage and timers
const storage = new Map();
let timers = [];
globalThis.window = {
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
  },
  setTimeout: (fn) => {
    timers.push(fn);
    return timers.length;
  },
  clearTimeout: () => {},
};
const runTimers = () => {
  const due = timers;
  timers = [];
  due.forEach((fn) => fn());
};
const { createStore } = await import("../package/js/core/store.mjs");
const NAMES = ["settings", "wheels", "names", "tools", "history"];

// ---- the values the app keeps
const wheel = {
  id: "wabc123",
  name: "Friday lunch",
  options: [
    { label: "Pizza", weight: 3, out: false },
    { label: "Soup", weight: 1, out: true },
    { label: "Salt, pepper ×2", weight: 2, out: false },
  ],
  palette: 2,
  auto: true,
  wins: { Pizza: 4, Soup: 1 },
  drawn: ["Soup"],
};
const wheels = { list: [wheel, starterWheel(fair, STARTERS.en[0])], current: "wabc123" };
const names = { lists: [{ id: "wlist1", name: "Class 4B", names: ["Ana", "Boris", "Cyril"] }], current: "wlist1" };
const tools = normTools({
  dice: { count: 3, sides: 8, add: 2, values: [8, 1, 5], held: [true, false, false], sums: [16, 9] },
  coin: { heads: 4, tails: 6, last: "tails", streak: 2 },
  number: { min: -5, max: 50, count: 3, unique: true, last: [7, -2, 40] },
  names: { mode: "teams", pick: 2, hat: true, picked: ["Ana"], hatList: "wlist1", by: "size", teams: 3, size: 4 },
});
const settings = normSettings({
  ui: "sk",
  theme: "dark",
  spin: "long",
  sound: false,
  vibration: true,
  shake: false,
  motion: "full",
  seen: true,
  starters: true,
  tab: "dice",
});
const history = {
  list: [
    { at: 1765000000000, tool: "wheel", title: "Friday lunch", text: "Pizza", detail: "" },
    {
      at: 1764990000000,
      tool: "teams",
      title: "Class 4B",
      text: "2 teams",
      detail: "Team 1: Ana, Cyril\nTeam 2: Boris",
    },
    { at: 1764980000000, tool: "dice", title: "3d8+2", text: "16", detail: "8 + 1 + 5, with +2" },
  ],
};

check(same(normWheels(plain(wheels)), wheels), `wheels read back differ: ${JSON.stringify(normWheels(plain(wheels)))}`);
check(same(normNames(plain(names)), names), "name lists read back differ");
check(same(normTools(plain(tools)), tools), `tools read back differ: ${JSON.stringify(normTools(plain(tools)))}`);
check(same(normSettings(plain(settings)), settings), "settings read back differ");
// Settings saved before the Motion choice existed follow the phone; an unknown value does too.
check(normSettings({ theme: "dark" }).motion === "device", "old settings do not follow the phone's motion");
check(normSettings({ motion: "fast" }).motion === "device", "an unknown motion choice is kept");
check(same(normHistory(plain(history)), history), "history read back differs");

// Through the store: saved in one session, read in the next.
{
  const s1 = createStore("decide", NAMES);
  s1.loadLocal();
  s1.set("wheels", wheels);
  s1.set("names", names);
  s1.set("tools", tools);
  s1.set("settings", settings);
  s1.set("history", history);
  const s2 = createStore("decide", NAMES);
  s2.loadLocal();
  const strip = (v) => {
    const c = plain(v);
    delete c.at;
    return c;
  };
  check(same(normWheels(strip(s2.get("wheels"))), wheels), "wheels differ after a new start");
  check(same(normNames(strip(s2.get("names"))), names), "name lists differ after a new start");
  check(same(normTools(strip(s2.get("tools"))), tools), "tools differ after a new start");
  check(same(normSettings(strip(s2.get("settings"))), settings), "settings differ after a new start");
  check(same(normHistory(strip(s2.get("history"))), history), "the history differs after a new start");

  // Zapli's store: the newer copy wins in both directions, and saves reach it.
  const kv = new Map();
  const sets = [];
  const host = {
    ready: Promise.resolve(),
    data: {
      kv: {
        get: async (k) => (kv.has(k) ? plain(kv.get(k)) : undefined),
        set: async (k, v) => {
          sets.push(k);
          kv.set(k, plain(v));
        },
      },
    },
  };
  const newer = { list: [{ ...wheel, name: "From the other copy" }], current: wheel.id, at: Date.now() + 10_000 };
  kv.set("decide/wheels", newer);
  const s3 = createStore("decide", NAMES);
  s3.loadLocal();
  const changed = await s3.loadKv(host);
  check(changed === true, "a newer copy in Zapli's store is not taken");
  check(s3.get("wheels").list[0].name === "From the other copy", "the newer wheels are not the ones read");
  await new Promise((r) => setImmediate(r));
  check(
    kv.has("decide/history") && kv.get("decide/history").list.length === 3,
    "the local history did not reach Zapli's store",
  );
  sets.length = 0;
  s3.set("history", { list: [] });
  await new Promise((r) => setImmediate(r));
  check(!sets.includes("decide/history"), "a save reached Zapli's store before its moment");
  runTimers();
  await new Promise((r) => setImmediate(r));
  check(
    sets.includes("decide/history") && kv.get("decide/history").list.length === 0,
    "a save did not reach Zapli's store",
  );
  s3.set("tools", tools, true);
  await new Promise((r) => setImmediate(r));
  check(sets.includes("decide/tools"), "a save asked for at once did not reach Zapli's store");
}

// ---- damaged saves
for (const bad of [null, undefined, 5, "x", [], { list: "x" }, { list: [null, 3, "a", {}] }]) {
  check(same(normWheels(bad), { list: [], current: null }), `wheels from ${JSON.stringify(bad)}`);
  check(same(normNames(bad), { lists: [], current: null }), `names from ${JSON.stringify(bad)}`);
  check(normHistory(bad).list.length === 0, `history from ${JSON.stringify(bad)}`);
  const t = normTools(bad);
  check(t.dice.count === 2 && t.dice.sides === 6 && t.number.min === 1 && t.number.max === 100, "default tools");
  check(normSettings(bad).spin === "normal" && normSettings(bad).vibration === true, "default settings");
}
{
  const w = normWheels({
    list: [
      {
        id: "w1",
        name: "  A   wheel  ",
        options: [{ label: "x", weight: 1e9 }, { label: "" }, { label: 5 }, { label: "__proto__", weight: 2 }],
        wins: { x: 3, gone: 9, __proto__: 1 },
        drawn: ["gone", "x", 5],
        palette: 99,
      },
      { id: "w1", name: "duplicate" },
      { id: "BAD ID", name: "bad" },
      { id: "w2", options: "nope" },
    ],
    current: "missing",
  });
  check(
    w.list.length === 2 && w.list[0].name === "A wheel" && w.list[1].name === "?",
    `damaged wheels: ${JSON.stringify(w)}`,
  );
  check(w.current === "w1", "a missing current wheel falls back to the first");
  check(w.list[0].options.length === 2 && w.list[0].options[0].weight === 100, "a damaged option list");
  check(w.list[0].wins.x === 3 && !("gone" in w.list[0].wins), "the count of a gone option stays");
  check(Object.getPrototypeOf(w.list[0].wins) === null, "counts are not a plain record");
  check(same(w.list[0].drawn, ["x"]), "a drawn name that is no option stays");
  check(w.list[0].palette === 0, "an unknown colour set stays");
  const many = {
    list: Array.from({ length: MAX_WHEELS + 20 }, (_, i) => ({ id: `w${i}`, name: `W${i}`, options: [] })),
  };
  check(normWheels(many).list.length === MAX_WHEELS, "more wheels than allowed are read");
  const big = {
    list: Array.from({ length: MAX_HISTORY + 50 }, (_, i) => ({
      at: 1000 + i,
      tool: "coin",
      title: "Coin",
      text: "Heads",
    })),
  };
  const h = normHistory(big).list;
  check(h.length === MAX_HISTORY && h[0].at > h[1].at, "a long history is not cut or not newest first");
  check(
    normHistory({
      list: [
        { at: 5, tool: "lottery", text: "x" },
        { at: "5", tool: "coin", text: "x" },
        { at: 6, tool: "coin", text: "" },
      ],
    }).list.length === 0,
    "entries of unknown tools or without a text are read",
  );
  const t = normTools({
    dice: { count: 9, sides: 7, values: [9, 9], held: [true] },
    number: { min: 9, max: 2, count: 50 },
  });
  check(
    t.dice.count === 2 && t.dice.sides === 6 && t.dice.values.length === 0,
    `damaged dice: ${JSON.stringify(t.dice)}`,
  );
  check(t.number.min === 2 && t.number.max === 9, "a range given the wrong way round is not put in order");
}

// ---- the starter wheels
for (const lang of ["en", "sk", "cs"]) {
  const set = STARTERS[lang];
  check(set.length === 4, `${lang}: four starter wheels`);
  for (const s of set) {
    const w = normWheels({ list: [starterWheel(fair, s)] }).list[0];
    check(
      w && w.options.length === s.options.length && w.name === s.name,
      `${lang}: the starter "${s.name}" does not read back`,
    );
  }
}
check(
  Object.values(STARTERS).every(
    (set) => STARTERS.en.map((s) => s.options.length).join() === set.map((s) => s.options.length).join(),
  ),
  "the starters differ between the languages",
);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`store: ok (${checks} checks)`);
