// Motion on the bill's paper. Every number and every place is final the moment a part of the screen is drawn; what
// moves only shows the way there: digits roll from the value shown before, keyed pieces glide from where they were,
// new pieces print, tear, pop or drop in. A tap anywhere ends every running animation at its end. With "reduce
// motion" on, or without the Web Animations API (an old web view, the checks in Node), nothing moves and nothing is
// lost. No animation repeats for ever and nothing draws frame by frame, so a still screen costs nothing.

import { buzz } from "./haptics.mjs";
import { play, hush } from "./sound.mjs";
import { h } from "./ui.mjs";

/** True when the phone asks for less motion. */
export function reduced() {
  try {
    const w = typeof window !== "undefined" ? window : null;
    return Boolean(w && w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

/** True when pieces may move: the Web Animations API is there and the phone does not ask for less motion. */
export function canAnimate() {
  return typeof Element !== "undefined" && typeof Element.prototype.animate === "function" && !reduced();
}

// ---------------------------------------------------------------- rolling digits

const shownText = new Map();
const shownValue = new Map();

/**
 * Which characters of `to` differ from `from`, lined up at the right (amounts, so the cents stay over the cents) or
 * at the left (typed text, where a new digit comes at the end).
 */
export function rollPlan(from, to, align = "right") {
  const a = [...String(from ?? "")];
  const b = [...String(to ?? "")];
  const shift = align === "right" ? b.length - a.length : 0;
  return b.map((ch, i) => {
    const j = i - shift;
    const old = j >= 0 && j < a.length ? a[j] : "";
    return { ch, from: old, changed: old !== ch };
  });
}

/** Whether the digits of `to` make a number at least as large as those of `from` (the way the digits roll). */
export function rises(from, to) {
  const digits = (s) => (String(s).match(/\d/g) || []).join("").replace(/^0+/, "");
  const x = digits(from);
  const y = digits(to);
  return y.length !== x.length ? y.length > x.length : y >= x;
}

/**
 * The text of a rolling number as nodes: the characters that differ from what `key` showed last roll in, up when
 * the number grew and down when it shrank, the old character leaving the other way. Read as text (by a screen
 * reader, a check) it is always exactly `text`. `from` starts the roll from a given text ("" rolls every digit in).
 */
export function rolling(key, text, { align = "right", from, delay = 0 } = {}) {
  const value = String(text ?? "");
  const before = from !== undefined ? String(from) : shownText.has(key) ? shownText.get(key) : value;
  shownText.set(key, value);
  if (before === value || reduced()) return [value];
  const dir = rises(before, value) ? "up" : "down";
  let n = 0;
  return rollPlan(before, value, align).map((p) =>
    p.changed && p.ch.trim()
      ? h("span", {
          class: "roll " + dir,
          "data-from": p.from,
          style: `--i:${n++};--d:${delay}ms`,
          text: p.ch,
        })
      : p.ch,
  );
}

/** True when `value` differs from the one `key` had the last time (never the first time): a cue for a bounce. */
export function changedFrom(key, value) {
  const had = shownValue.has(key);
  const before = shownValue.get(key);
  shownValue.set(key, value);
  return had && before !== value;
}

// ---------------------------------------------------------------- keyed pieces

const SPRING = "cubic-bezier(.2, 1.3, .35, 1)";

const num = (el, name) => Number(el.getAttribute(name)) || 0;

/** The entrances, by the name in a piece's `data-enter`: [keyframes, timing]. Transforms add to the piece's own. */
export const ENTER = {
  // A line of the receipt printed by a thermal printer: revealed downwards in a few steps.
  print: () => [
    [
      { clipPath: "inset(0 0 100% 0)", opacity: 0.3 },
      { clipPath: "inset(0 0 0 0)", opacity: 1 },
    ],
    { duration: 260, easing: "steps(5, end)" },
  ],
  // The tip's strip fed onto the receipt from the side, settling with a little overshoot.
  feed: () => [
    [{ transform: "translateX(-106%) rotate(-3deg)" }, { transform: "translateX(0) rotate(0deg)" }],
    {
      duration: 520,
      easing: SPRING,
    },
  ],
  // A person's strip torn off the bottom of the receipt, sliding down to its owner with a swing.
  tear: (el) => {
    const i = num(el, "data-i");
    const n = num(el, "data-n") || 1;
    const side = i - (n - 1) / 2;
    const tilt = Math.max(-7, Math.min(7, side * 2.4 || (i % 2 ? 2 : -2)));
    return [
      [
        { transform: `translate(${(-side * 0.35).toFixed(2)}rem, -104%) rotate(0deg)` },
        { transform: `translate(0, 7%) rotate(${tilt}deg)`, offset: 0.6 },
        { transform: `translate(0, -2%) rotate(${(-tilt * 0.35).toFixed(2)}deg)`, offset: 0.82 },
        { transform: "translate(0, 0) rotate(0deg)" },
      ],
      { duration: 700, easing: "cubic-bezier(.3, .7, .3, 1)" },
    ];
  },
  // A scrap of paper thrown off where the receipt tears: up a little, then falling and turning as it fades.
  shred: (el) => {
    const i = num(el, "data-i");
    const dx = (((i * 37) % 23) - 11) * 0.24;
    const up = 0.7 + ((i * 13) % 7) * 0.24;
    const spin = ((i * 71) % 320) - 160;
    return [
      [
        { transform: "translate(0, 0) rotate(0deg) scale(.6)", opacity: 0 },
        {
          transform: `translate(${(dx * 0.35).toFixed(2)}rem, ${(-up).toFixed(2)}rem) rotate(${(spin * 0.3).toFixed(0)}deg) scale(1)`,
          opacity: 1,
          offset: 0.28,
        },
        {
          transform: `translate(${dx.toFixed(2)}rem, ${(3.2 + up).toFixed(2)}rem) rotate(${spin}deg) scale(.8)`,
          opacity: 0,
        },
      ],
      { duration: 700 + (i % 4) * 50, easing: "cubic-bezier(.3, .5, .6, 1)" },
    ];
  },
  // A token arriving: from nothing to a little too big, then its size.
  pop: () => [
    [
      { transform: "scale(0)", opacity: 0 },
      { transform: "scale(1.2)", opacity: 1, offset: 0.58 },
      { transform: "scale(.94)", offset: 0.8 },
      { transform: "scale(1)" },
    ],
    { duration: 480, easing: "ease-out" },
  ],
  // A coin dropped from above: it falls, bounces twice and lies still.
  drop: () => [
    [
      { transform: "translateY(-4.5rem) scale(.8)", opacity: 0, easing: "cubic-bezier(.5, 0, 1, .6)" },
      { transform: "translateY(0) scale(1.1, .82)", opacity: 1, offset: 0.48, easing: "cubic-bezier(0, .4, .5, 1)" },
      { transform: "translateY(-.9rem) scale(1)", offset: 0.66, easing: "cubic-bezier(.5, 0, 1, .6)" },
      { transform: "translateY(0) scale(1.04, .94)", offset: 0.82, easing: "cubic-bezier(0, .4, .5, 1)" },
      { transform: "translateY(-.2rem)", offset: 0.91, easing: "cubic-bezier(.5, 0, 1, .6)" },
      { transform: "translateY(0)" },
    ],
    { duration: 760 },
  ],
  // A piece of a dish's bar growing from its left edge when someone else had the dish too.
  grow: () => [
    [
      { transform: "scaleX(0)", opacity: 0.4 },
      { transform: "scaleX(1)", opacity: 1 },
    ],
    {
      duration: 380,
      easing: SPRING,
    },
  ],
  // A row of the table card rising into place.
  rise: () => [
    [
      { opacity: 0, transform: "translateY(1rem)" },
      { opacity: 1, transform: "translateY(0)" },
    ],
    {
      duration: 380,
      easing: "cubic-bezier(.2, .8, .3, 1)",
    },
  ],
  // A saved receipt dealt onto the pile.
  deal: (el) => {
    const side = num(el, "data-i") % 2 ? 1 : -1;
    return [
      [
        { opacity: 0, transform: `translate(${side * 1.5}rem, -1.25rem) rotate(${side * 4}deg)` },
        { opacity: 1, transform: "translate(0, 0) rotate(0deg)" },
      ],
      { duration: 460, easing: SPRING },
    ];
  },
  // A rubber stamp pressed onto the paper.
  stamp: () => [
    [
      { transform: "scale(2.4)", opacity: 0 },
      { transform: "scale(.9)", opacity: 1, offset: 0.55 },
      { transform: "scale(1.04)", offset: 0.78 },
      { transform: "scale(1)" },
    ],
    { duration: 440, easing: "cubic-bezier(.5, 0, .5, 1)" },
  ],
};

/** Short moves for a piece drawn again that should answer a change: the paper feeding, a number landing. */
export const PULSE = {
  // The receipt pushed a line further out of the printer.
  feed: () => [
    [{ transform: "translateY(-.3rem)" }, { transform: "translateY(0)" }],
    { duration: 160, easing: "ease-out" },
  ],
  // The amount each pays landing: down a little, squashed, then still.
  land: () => [
    [
      { transform: "translateY(-.45rem) scale(1.03)" },
      { transform: "translateY(.12rem) scale(1.02, .97)", offset: 0.55 },
      { transform: "translateY(0) scale(1)" },
    ],
    { duration: 420, easing: "cubic-bezier(.3, .8, .3, 1)" },
  ],
  // A strip whose amount changed hopping on its string; the strips' own delays make it a wave.
  hop: (el) => {
    const side = num(el, "data-i") % 2 ? 1 : -1;
    return [
      [
        { transform: "translateY(0) rotate(0deg)" },
        { transform: `translateY(-.4rem) rotate(${side * 1.6}deg)`, offset: 0.35 },
        { transform: `translateY(.1rem) rotate(${-side * 0.6}deg)`, offset: 0.7 },
        { transform: "translateY(0) rotate(0deg)" },
      ],
      { duration: 420, easing: "ease-out" },
    ];
  },
  // A chosen button answering the tap.
  bump: () => [
    [{ transform: "scale(.9)" }, { transform: "scale(1.06)", offset: 0.55 }, { transform: "scale(1)" }],
    {
      duration: 300,
      easing: "ease-out",
    },
  ],
};

/** How far a piece is from its frame (the nearest `data-frame`, else the page), and how large it is. */
function frameOf(el) {
  const r = el.getBoundingClientRect();
  if (!r || (!r.width && !r.height)) return null;
  const box = el.closest ? el.closest("[data-frame]") : null;
  const o = box && box !== el ? box.getBoundingClientRect() : { left: 0, top: 0 };
  return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
}

/** Where each keyed piece (`data-flip`) of `root` is before a part of it is drawn again. */
export function snapshot(root) {
  const map = new Map();
  if (!root || !root.isConnected || !canAnimate()) return map;
  for (const el of root.querySelectorAll("[data-flip]")) {
    const f = frameOf(el);
    if (f) map.set(el.getAttribute("data-flip"), { el, ...f });
  }
  return map;
}

/**
 * Splits keyframes into their transforms (added to the piece's own when it has one, so a tilted piece stays tilted)
 * and the rest (opacity and clipping, which replace the piece's own: "from 0" must mean hidden).
 */
export function splitFrames(frames) {
  const keep = (f, pick) => {
    const out = {};
    for (const [k, v] of Object.entries(f)) if (k === "offset" || k === "easing" || pick(k)) out[k] = v;
    return out;
  };
  const moves = frames.map((f) => keep(f, (k) => k === "transform"));
  const looks = frames.map((f) => keep(f, (k) => k !== "transform"));
  const has = (list, pick) =>
    frames.some((f) => Object.keys(f).some((k) => k !== "offset" && k !== "easing" && pick(k)));
  return {
    moves: has(frames, (k) => k === "transform") ? moves : null,
    looks: has(frames, (k) => k !== "transform") ? looks : null,
  };
}

/**
 * How a move meets the piece's own transform: added to it when the piece has one (a tilted piece stays tilted),
 * else in its place, which lets the phone's compositor play the move without the page drawing each frame.
 */
export function compositeFor(el) {
  try {
    const own = typeof getComputedStyle === "function" ? getComputedStyle(el).transform : "";
    return own && own !== "none" ? "add" : "replace";
  } catch {
    return "add";
  }
}

// Buzzes still to come (a piece's `data-buzz`, in step with its move); a tap that ends the motion ends them too.
const buzzes = new Set();

function buzzLater(kind, delay) {
  if (typeof setTimeout !== "function") return;
  const timer = setTimeout(() => {
    buzzes.delete(timer);
    buzz(kind);
  }, delay);
  buzzes.add(timer);
}

/**
 * Plays a named entrance or pulse on `el`, after its `data-delay`, with the sound its `data-sound` names and the
 * buzz its `data-buzz` names.
 */
function run(el, table, name, composite) {
  const make = table[name];
  if (!make) return null;
  const [frames, timing] = make(el);
  const delay = num(el, "data-delay");
  const { moves, looks } = splitFrames(frames);
  const options = { ...timing, delay, fill: "backwards" };
  const anim = moves ? el.animate(moves, { ...options, composite }) : null;
  const look = looks ? el.animate(looks, options) : null;
  const sound = el.getAttribute("data-sound");
  if (sound) play(sound, { at: (delay + num(el, "data-sound-at")) / 1000, pitch: num(el, "data-pitch") || 1 });
  const feel = el.getAttribute("data-buzz");
  if (feel) buzzLater(feel, delay);
  return anim || look;
}

/**
 * After a part of `root` was drawn again: keyed pieces that were there before glide from their old place (and size,
 * for `data-size` "w", "h" or "wh"), new ones play their `data-enter`, and pieces with `data-pulse` play it. Returns
 * the animations started (none when nothing may move).
 */
export function settle(root, before = new Map()) {
  const started = [];
  if (!root || !root.isConnected || !canAnimate()) return started;
  // Every place and style is read first and only then is anything started: an animation started between two reads
  // would make the page lay itself out again for the next one.
  const plan = [];
  for (const el of root.querySelectorAll("[data-flip]")) {
    const old = before.get(el.getAttribute("data-flip"));
    if (old && old.el === el) continue;
    const now = frameOf(el);
    if (now) plan.push({ el, old, now, composite: compositeFor(el) });
  }
  const pulses = Array.from(root.querySelectorAll("[data-pulse]"), (el) => ({
    el,
    name: el.getAttribute("data-pulse"),
    composite: compositeFor(el),
  }));
  const entered = new Set();
  for (const { el, old, now, composite } of plan) {
    if (!old) {
      const name = el.getAttribute("data-enter");
      const anim = name ? run(el, ENTER, name, composite) : null;
      if (anim) {
        started.push(anim);
        entered.add(el);
      }
      continue;
    }
    const dx = old.x - now.x;
    const dy = old.y - now.y;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      started.push(
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], {
          duration: 440,
          easing: SPRING,
          composite,
        }),
      );
    }
    const size = el.getAttribute("data-size") || "";
    const from = {};
    const to = {};
    if (size.includes("w") && Math.abs(old.w - now.w) > 0.5) {
      from.width = old.w + "px";
      to.width = now.w + "px";
    }
    if (size.includes("h") && Math.abs(old.h - now.h) > 0.5) {
      from.height = old.h + "px";
      to.height = now.h + "px";
    }
    if (Object.keys(from).length) started.push(el.animate([from, to], { duration: 440, easing: SPRING }));
  }
  // A piece that just came in has said enough; the others answer their change.
  for (const { el, name, composite } of pulses) {
    el.removeAttribute("data-pulse");
    const anim = entered.has(el) ? null : run(el, PULSE, name, composite);
    if (anim) started.push(anim);
  }
  return started;
}

/** One move on one element, from a tap (a key pressed down, a token squashed): nothing when motion is off. */
export function nudge(el, frames, timing) {
  if (!el || !canAnimate() || typeof el.animate !== "function") return null;
  return el.animate(frames, { composite: "add", ...timing });
}

/**
 * Ends every running animation at its end, and the sounds still to come: a tap shows the outcome at once. Endless
 * ones (the text cursor's blink) are left alone.
 */
export function skipAll() {
  hush();
  for (const timer of buzzes) clearTimeout(timer);
  buzzes.clear();
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") return 0;
  let n = 0;
  for (const a of document.getAnimations()) {
    const timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    if (!timing || timing.endTime === Infinity || a.playState === "finished") continue;
    try {
      a.finish();
      n++;
    } catch {
      // An animation that cannot finish is left as it is.
    }
  }
  return n;
}
