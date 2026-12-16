// What the app keeps, read back safely: every saved value passes through one of these before the app uses it, so a
// damaged or older save never breaks the page. The values are plain JSON in the store (js/core/store.mjs):
//
//   settings  the person's choices
//   wheels    { list: [wheel], current: id }; a wheel is { id, name, options: [{ label, weight, out }], palette,
//             auto (take out each winner), wins: { label: count }, drawn: [label] (the order drawn so far) }
//   names     { lists: [{ id, name, names: [text] }], current: id }
//   tools     the last state of the dice, the coin, the numbers and the names tools
//   history   { list: [{ at, tool, title, text, detail }] }, newest first

import { normOptions, PALETTES } from "./wheel.mjs";
import { DIE_SIDES, MAX_DICE, MAX_NUMBERS, MAX_TEAMS, normRange } from "./draws.mjs";

export const MAX_WHEELS = 100;
export const MAX_LISTS = 50;
export const MAX_HISTORY = 300;
export const TOOLS = ["wheel", "dice", "coin", "number", "pick", "order", "teams"];

const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const bool = (v, d) => (typeof v === "boolean" ? v : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
const text = (v, max) =>
  typeof v === "string" ? Array.from(v.replace(/\s+/g, " ").trim()).slice(0, max).join("") : "";
const idOk = (v) => typeof v === "string" && /^[a-z0-9]{1,24}$/.test(v);

/** A short id for a wheel or a list, from the app's generator. */
export function newId(fair) {
  return `w${fair.u32().toString(36)}${fair.u32().toString(36)}`.slice(0, 24);
}

export function normSettings(raw) {
  const r = obj(raw);
  return {
    ui: oneOf(r.ui, ["auto", "en", "sk", "cs"], "auto"),
    theme: oneOf(r.theme, ["device", "light", "dark"], "device"),
    spin: oneOf(r.spin, ["short", "normal", "long"], "normal"),
    sound: bool(r.sound, true),
    vibration: bool(r.vibration, true),
    shake: bool(r.shake, true),
    motion: oneOf(r.motion, ["device", "full"], "device"),
    seen: bool(r.seen, false),
    starters: bool(r.starters, false),
    tab: oneOf(r.tab, ["wheel", "dice", "coin", "number", "names"], "wheel"),
  };
}

export function normWheel(raw) {
  const r = obj(raw);
  if (!idOk(r.id)) return null;
  const options = normOptions(r.options);
  const labels = new Set(options.map((o) => o.label));
  const wins = Object.create(null);
  for (const [label, n] of Object.entries(obj(r.wins))) {
    if (labels.has(label) && Number.isInteger(n) && n > 0) wins[label] = Math.min(n, 1e6);
  }
  const drawn = Array.isArray(r.drawn)
    ? r.drawn.filter((l) => typeof l === "string" && labels.has(l)).slice(0, 200)
    : [];
  return {
    id: r.id,
    name: text(r.name, 40) || "?",
    options,
    palette: int(r.palette, 0, PALETTES.length - 1, 0),
    auto: bool(r.auto, false),
    wins,
    drawn,
  };
}

export function normWheels(raw) {
  const r = obj(raw);
  const list = [];
  const seen = new Set();
  for (const w of Array.isArray(r.list) ? r.list : []) {
    const n = normWheel(w);
    if (n && !seen.has(n.id)) {
      seen.add(n.id);
      list.push(n);
    }
    if (list.length >= MAX_WHEELS) break;
  }
  const current = seen.has(r.current) ? r.current : list.length ? list[0].id : null;
  return { list, current };
}

export function normNames(raw) {
  const r = obj(raw);
  const lists = [];
  const seen = new Set();
  for (const l of Array.isArray(r.lists) ? r.lists : []) {
    const o = obj(l);
    if (!idOk(o.id) || seen.has(o.id)) continue;
    seen.add(o.id);
    const names = Array.isArray(o.names)
      ? o.names
          .map((n) => text(n, 60))
          .filter(Boolean)
          .slice(0, 200)
      : [];
    lists.push({ id: o.id, name: text(o.name, 40) || "?", names });
    if (lists.length >= MAX_LISTS) break;
  }
  const current = seen.has(r.current) ? r.current : lists.length ? lists[0].id : null;
  return { lists, current };
}

export function normTools(raw) {
  const r = obj(raw);
  const d = obj(r.dice);
  const sides = oneOf(d.sides, DIE_SIDES, 6);
  const count = int(d.count, 1, MAX_DICE, 2);
  const values = Array.isArray(d.values) ? d.values.slice(0, count).map((v) => int(v, 1, sides, 0)) : [];
  const held = Array.isArray(d.held) ? d.held.slice(0, count).map((v) => v === true) : [];
  const c = obj(r.coin);
  const nb = obj(r.number);
  const range = normRange(
    Number.isInteger(nb.min) ? nb.min : 1,
    Number.isInteger(nb.max) ? nb.max : 100,
    Number.isInteger(nb.count) ? nb.count : 1,
    bool(nb.unique, true),
  );
  const nm = obj(r.names);
  return {
    dice: {
      count,
      sides,
      add: int(d.add, -99, 99, 0),
      values: values.every((v) => v > 0) && values.length === count ? values : [],
      held: values.length === count ? held : [],
      sums: Array.isArray(d.sums) ? d.sums.filter((v) => Number.isInteger(v)).slice(0, 8) : [],
    },
    coin: {
      heads: int(c.heads, 0, 1e9, 0),
      tails: int(c.tails, 0, 1e9, 0),
      last: oneOf(c.last, ["heads", "tails"], null),
      streak: int(c.streak, 0, 1e9, 0),
    },
    number: {
      min: range.min,
      max: range.max,
      count: int(nb.count, 1, MAX_NUMBERS, 1),
      unique: range.unique,
      last: Array.isArray(nb.last) ? nb.last.filter((v) => Number.isInteger(v)).slice(0, MAX_NUMBERS) : [],
    },
    names: {
      mode: oneOf(nm.mode, ["pick", "order", "teams"], "pick"),
      pick: int(nm.pick, 1, 200, 1),
      hat: bool(nm.hat, false),
      picked: Array.isArray(nm.picked) ? nm.picked.filter((v) => typeof v === "string" && v).slice(0, 200) : [],
      hatList: typeof nm.hatList === "string" ? nm.hatList : "",
      by: oneOf(nm.by, ["count", "size"], "count"),
      teams: int(nm.teams, 2, MAX_TEAMS, 2),
      size: int(nm.size, 1, 200, 3),
    },
  };
}

export function normEntry(raw) {
  const r = obj(raw);
  if (!Number.isFinite(r.at) || !TOOLS.includes(r.tool)) return null;
  const t = text(r.text, 400);
  if (!t) return null;
  const detail = typeof r.detail === "string" ? r.detail.slice(0, 6000) : "";
  return { at: r.at, tool: r.tool, title: text(r.title, 60), text: t, detail };
}

export function normHistory(raw) {
  const r = obj(raw);
  const list = [];
  for (const e of Array.isArray(r.list) ? r.list : []) {
    const n = normEntry(e);
    if (n) list.push(n);
    if (list.length >= MAX_HISTORY) break;
  }
  list.sort((a, b) => b.at - a.at);
  return { list };
}

/** A wheel made from a starter (js/tools/starters.mjs). */
export function starterWheel(fair, s) {
  return {
    id: newId(fair),
    name: s.name,
    options: s.options.map((label) => ({ label, weight: 1, out: false })),
    palette: s.palette,
    auto: false,
    wins: {},
    drawn: [],
  };
}
