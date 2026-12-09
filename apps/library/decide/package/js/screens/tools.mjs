// The dice, the coin and the number screens. Each result is drawn before anything moves (js/tools/draws.mjs on the
// app's fair generator); the thrown dice, the flipped coin and the rolling digits only show it. Where the phone can
// draw 3D (three.js from Zapli's library shelf and WebGL), dice and coin are 3D (js/ui/dice-view.mjs,
// js/ui/coin-view.mjs); otherwise, and until three.js has loaded, they are the 2D pictures below. A tap during any
// of them skips to the result. With less motion asked for (app.calm), each plays a short version in its place: the
// dice tip onto their faces, the coin turns over once, the digits move one step.

import { planFlip } from "../tools/coin-motion.mjs";
import { createCoinView } from "../ui/coin-view.mjs";
import { createDiceView } from "../ui/dice-view.mjs";
import { fadeIn, rollDigits } from "../ui/reveal.mjs";
import { canDraw3d, whenThree } from "../ui/three-stage.mjs";
import {
  DIE_SIDES,
  MAX_DICE,
  MAX_NUMBERS,
  diceSum,
  drawNumbers,
  flipCoin,
  normRange,
  rollDice,
} from "../tools/draws.mjs";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** three.js and WebGL, both there: resolves with three.js, or null for the 2D pictures. */
function when3d() {
  return whenThree().then((T) => (T && canDraw3d() ? T : null));
}

/** A seed for how a throw or a flip looks; never for a result. */
const lookSeed = () => Math.floor(Math.random() * 2147483647);

/** Restarts a short CSS animation on `node`. */
/** How long the flat dice take to tip onto their faces, and the flat coin to turn, with less motion asked for. */
const CALM_MS = 380;

function bump(node, cls) {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

// ---- dice

const PIPS = {
  1: [[50, 50]],
  2: [
    [30, 30],
    [70, 70],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [30, 30],
    [70, 30],
    [30, 70],
    [70, 70],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [30, 26],
    [70, 26],
    [30, 50],
    [70, 50],
    [30, 74],
    [70, 74],
  ],
};

const SHAPES = {
  4: { body: "M50 10 92 84H8Z", text: 66, lines: "" },
  8: { body: "M50 5 94 50 50 95 6 50Z", text: 56, lines: "M6 50h88" },
  10: { body: "M50 5 93 42 50 95 7 42Z", text: 52, lines: "M7 42 50 58 93 42M50 58v37" },
  12: { body: "M50 6 93.7 37.8 77 89.2H23L6.3 37.8Z", text: 56, lines: "" },
  20: { body: "M50 4 90 27v46L50 96 10 73V27Z", text: 59, lines: "M50 22 76 68H24Z" },
};

/** One die as SVG markup (values only, no user text). A value of 0 shows an empty face. */
export function dieSvg(sides, value) {
  // A whole number only: the value may come from a saved state, and this text becomes markup.
  value = Number(value) | 0;
  if (sides === 6) {
    const pips = (PIPS[value] || []).map(([x, y]) => `<circle class="pip" cx="${x}" cy="${y}" r="8.5"/>`).join("");
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect class="body" x="7" y="7" width="86" height="86" rx="20"/>${pips}</svg>`;
  }
  const s = SHAPES[sides] || SHAPES[20];
  const mark = value === 6 || value === 9 ? `<path class="num-mark" d="M41 ${s.text + 13}h18"/>` : "";
  const lines = s.lines ? `<path class="facet" d="${s.lines}"/>` : "";
  const num = value > 0 ? `<text class="num" x="50" y="${s.text}">${value}</text>${mark}` : "";
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><path class="body" d="${s.body}"/>${lines}${num}</svg>`;
}

export function createDiceScreen(app) {
  const { $, t, tn, fair } = app;
  let rolling = false;
  let timer = 0;
  let view = null; // the 3D tray, once it can be drawn
  let three = null;
  let broken = false;
  let running = 0; // the sum shown while the dice come to rest
  let counted = false; // whether any die adds to it yet
  let pending = null; // the throw on its way: { final, held }
  let skippedAt = -1;
  let fallbackEnd = null;

  const d = () => app.tools.dice;

  when3d().then((T) => {
    three = T;
    if (three && !$("screen-dice").hidden) upgrade();
  });

  function upgrade() {
    if (view || broken || !three || rolling) return;
    try {
      view = createDiceView({
        THREE: three,
        host: $("dice-3d"),
        dark: app.isDark(),
        onImpact: (s) => {
          app.sound.clack(s);
          if (s > 0.35) app.buzz("light", 70);
        },
        onSettle: settleOne,
        onLayout: placeButtons,
        onLost: fallBack,
      });
    } catch (e) {
      view = null;
    }
    if (!view) {
      broken = true;
      return;
    }
    $("dice-stage").classList.add("is-3d");
    syncView();
  }

  /** The phone took the 3D drawing away: back to the 2D dice, with any throw ended. */
  function fallBack() {
    broken = true;
    const v = view;
    view = null;
    $("dice-stage").classList.remove("is-3d", "rolling");
    if (v) v.dispose();
    if (pending) finishRoll(pending.final, pending.held);
    else render();
  }

  function syncView() {
    if (!view) return;
    const x = d();
    const has = x.values.length === x.count;
    view.setDice({
      sides: x.sides,
      count: x.count,
      values: x.values,
      held: has ? x.held.map(Boolean) : [],
      dark: app.isDark(),
    });
  }

  /** Puts each die's button over its die in the 3D tray, at least 48 pixels across. */
  function placeButtons() {
    if (!view) return;
    const places = view.places();
    Array.from($("dice-tray").children).forEach((b, k) => {
      const p = places[k];
      if (!p) return;
      const s = Math.max(48, Math.round(p.r * 1.9));
      b.style.left = `${Math.round(p.x - s / 2)}px`;
      b.style.top = `${Math.round(p.y - s / 2)}px`;
      b.style.width = `${s}px`;
      b.style.height = `${s}px`;
    });
  }

  function settleOne(k) {
    if (!pending || pending.held[k]) return;
    running += pending.final[k];
    counted = true;
    const sumEl = $("dice-sum");
    sumEl.textContent = app.formatNumber(running);
    bump(sumEl, "bump");
  }

  function notation() {
    const x = d();
    const add = x.add ? (x.add > 0 ? `+${x.add}` : `−${-x.add}`) : "";
    return t("diceNotation", { n: x.count, s: x.sides }) + add;
  }

  function renderTray(values) {
    const x = d();
    const tray = $("dice-tray");
    tray.textContent = "";
    tray.dataset.count = String(x.count);
    for (let k = 0; k < x.count; k++) {
      const v = Number(values[k]) | 0;
      const held = Boolean(x.held[k]) && v > 0;
      const b = el("button", `die s${x.sides}${held ? " held" : ""}`);
      b.type = "button";
      b.setAttribute("aria-pressed", String(held));
      // Its shape and value, as "20-sided die: 17"; "kept" when it stays for the next roll.
      b.setAttribute("aria-label", t(held ? "dieHeldAria" : v ? "dieAria" : "dieIdleAria", { s: x.sides, v }));
      const face = el("span", "die-face");
      face.innerHTML = dieSvg(x.sides, v);
      b.appendChild(face);
      if (held) {
        const badge = el("span", "held-badge");
        badge.innerHTML = '<svg class="ico small" aria-hidden="true"><use href="#i-lock"/></svg>';
        b.appendChild(badge);
      }
      b.addEventListener("click", () => toggleHold(k));
      tray.appendChild(b);
    }
    placeButtons();
  }

  function render() {
    const x = d();
    if (!rolling) renderTray(x.values);
    const has = x.values.length === x.count;
    const sumEl = $("dice-sum");
    if (rolling && view) sumEl.textContent = counted ? app.formatNumber(running) : "–";
    else sumEl.textContent = has ? app.formatNumber(diceSum(x.values, x.add)) : "–";
    sumEl.classList.toggle("counting", rolling && Boolean(view));
    sumEl.disabled = !has;
    sumEl.setAttribute(
      "aria-label",
      has ? t("resultLabel", { text: String(diceSum(x.values, x.add)) }) : t("diceIdle"),
    );
    let sub = t("diceIdle");
    if (has) {
      const values = x.values.join(" + ");
      sub = x.add
        ? t("diceWithAdd", { values, add: x.add > 0 ? `+${x.add}` : `−${-x.add}` })
        : x.count > 1
          ? values
          : notation();
      const kept = x.held.filter(Boolean).length;
      if (kept) sub += ` · ${tn("diceKept", kept)}`;
    }
    $("dice-sub").textContent = sub;
    $("dice-count").textContent = String(x.count);
    $("dice-less").disabled = x.count <= 1 || rolling;
    $("dice-more").disabled = x.count >= MAX_DICE || rolling;
    $("dice-add").textContent = x.add > 0 ? `+${x.add}` : x.add < 0 ? `−${-x.add}` : "0";
    $("add-less").disabled = x.add <= -99 || rolling;
    $("add-more").disabled = x.add >= 99 || rolling;
    const box = $("dice-sides");
    box.textContent = "";
    for (const s of DIE_SIDES) {
      const b = el("button", "chip", t("sidesChip", { s }));
      b.type = "button";
      b.setAttribute("aria-label", tn("sidesAria", s));
      b.setAttribute("aria-pressed", String(x.sides === s));
      b.disabled = rolling;
      b.addEventListener("click", () => change({ sides: s }));
      box.appendChild(b);
    }
    $("dice-hint").textContent = t(app.motion ? "diceHintShake" : "diceHint");
    $("dice-recent").textContent = x.sums.length > 1 ? t("diceRecent", { list: x.sums.slice(0, 6).join(" · ") }) : "";
    $("btn-roll").disabled = rolling;
  }

  function change(next) {
    if (rolling) return;
    const x = d();
    Object.assign(x, next);
    if ("sides" in next || "count" in next) {
      x.values = [];
      x.held = [];
    }
    app.saveTools();
    syncView();
    render();
  }

  function toggleHold(k) {
    const x = d();
    if (rolling || x.values.length !== x.count) return;
    if (skippedAt >= 0 && performance.now() - skippedAt < 400) return; // the tap that skipped a throw
    x.held[k] = !x.held[k];
    for (let i = 0; i < x.count; i++) x.held[i] = Boolean(x.held[i]);
    app.buzz("light");
    app.saveTools();
    if (view) view.setHeld(x.held);
    render();
  }

  function finishRoll(final, held) {
    const x = d();
    window.clearTimeout(timer);
    rolling = false;
    pending = null;
    fallbackEnd = null;
    $("dice-tray").classList.remove("rolling", "settling");
    $("dice-stage").classList.remove("rolling");
    $("dice-box").removeAttribute("aria-busy");
    x.values = final;
    x.held = held.length ? held.slice() : final.map(() => false);
    const sum = diceSum(final, x.add);
    x.sums = [sum, ...x.sums].slice(0, 8);
    app.saveTools();
    app.buzz("medium", 0);
    const detail = x.add
      ? t("diceWithAdd", { values: final.join(" + "), add: x.add > 0 ? `+${x.add}` : `−${-x.add}` })
      : final.join(" + ");
    app.record({ tool: "dice", title: notation(), text: String(sum), detail: x.count > 1 || x.add ? detail : "" });
    render();
    const sumEl = $("dice-sum");
    if (app.calm) fadeIn(sumEl);
    else bump(sumEl, "landed");
  }

  function roll() {
    if (rolling) return;
    const x = d();
    const held = x.values.length === x.count ? x.held : [];
    if (held.length && held.filter(Boolean).length === x.count) return; // every die is kept: nothing to roll
    const final = rollDice(fair, x.count, x.sides, x.values, held);
    app.sound.unlock();
    rolling = true;
    pending = { final, held };
    if (view) {
      const keep = final.map((v, k) => Boolean(held[k]));
      running = x.add + final.reduce((s, v, k) => s + (keep[k] ? v : 0), 0);
      counted = keep.some(Boolean);
      $("dice-stage").classList.add("rolling");
      // The sum counts up as dice settle; screen readers hear only the final one.
      $("dice-box").setAttribute("aria-busy", "true");
      render();
      view.roll({ values: final, held: keep, seed: lookSeed(), calm: app.calm }).then(() => finishRoll(final, held));
      return;
    }
    app.sound.rattle(x.count - held.filter(Boolean).length);
    $("dice-tray").classList.add("rolling");
    const steps = app.calm ? 0 : 7;
    let k = 0;
    fallbackEnd = () => {
      k = steps;
      tick();
    };
    const tick = () => {
      if (k < steps) {
        k++;
        // Faces flicker while the dice tumble; kept dice stay as they are.
        renderTray(final.map((v, i) => (held[i] ? v : 1 + fair.below(x.sides))));
        timer = window.setTimeout(tick, 75);
        return;
      }
      finishRoll(final, held);
    };
    render();
    if (app.calm) {
      // No tumbling: the dice show their new faces at once and tip onto them, then the sum shows.
      renderTray(final);
      $("dice-tray").classList.add("settling");
      timer = window.setTimeout(tick, CALM_MS);
    } else tick();
  }

  $("btn-roll").addEventListener("click", roll);
  // A tap on the tray during a throw shows its end at once.
  $("dice-stage").addEventListener("pointerdown", () => {
    if (!rolling) return;
    skippedAt = performance.now();
    if (view) view.skip();
    else if (fallbackEnd) {
      window.clearTimeout(timer);
      fallbackEnd();
    }
  });
  $("dice-less").addEventListener("click", () => change({ count: Math.max(1, d().count - 1) }));
  $("dice-more").addEventListener("click", () => change({ count: Math.min(MAX_DICE, d().count + 1) }));
  $("add-less").addEventListener("click", () => change({ add: Math.max(-99, d().add - 1) }));
  $("add-more").addEventListener("click", () => change({ add: Math.min(99, d().add + 1) }));
  $("dice-sum").addEventListener("click", () => {
    const x = d();
    if (x.values.length === x.count) app.showBig(notation(), String(diceSum(x.values, x.add)));
  });

  return {
    load() {
      rolling = false;
      window.clearTimeout(timer);
      syncView();
    },
    show() {
      upgrade();
      if (view) {
        view.resize();
        if (!rolling) syncView();
      }
      render();
    },
    onLang: render,
    onLook() {
      if (view && !rolling) syncView();
    },
    roll,
    get rolling() {
      return rolling;
    },
  };
}

// ---- the coin

export function createCoinScreen(app) {
  const { $, t, tn, fair } = app;
  let flipping = false;
  let angle = 0;
  let timer = 0;
  let view = null; // the 3D coin, once it can be drawn
  let three = null;
  let broken = false;
  let landNow = null;

  const c = () => app.tools.coin;

  when3d().then((T) => {
    three = T;
    if (three && !$("screen-coin").hidden) upgrade();
  });

  function upgrade() {
    if (view || broken || !three || flipping) return;
    try {
      view = createCoinView({
        THREE: three,
        host: $("coin-3d"),
        dark: app.isDark(),
        onImpact: (s) => {
          app.sound.clink(s);
          if (s > 0.5) app.buzz("medium", 0);
          else if (s > 0.2) app.buzz("light", 60);
        },
        onLost: () => {
          broken = true;
          const v = view;
          view = null;
          $("coin-stage").classList.remove("is-3d");
          if (v) v.dispose();
          if (landNow) landNow();
        },
      });
    } catch (e) {
      view = null;
    }
    if (!view) {
      broken = true;
      return;
    }
    $("coin-stage").classList.add("is-3d");
    view.show(c().last || "heads");
  }

  function setFace(side, animate) {
    const calm = Boolean(animate) && app.calm;
    const now = ((angle % 360) + 360) % 360;
    const target = side === "tails" ? 180 : 0;
    // With less motion asked for, the coin turns over once onto the other side, or rocks where it stays the same.
    if (calm) angle += now === target ? 0 : 180;
    else angle = angle - now + 360 * (animate ? 5 : 0) + target;
    const inner = $("coin-inner");
    inner.classList.toggle("moving", Boolean(animate));
    inner.style.transform = `rotateY(${angle}deg)`;
    $("coin").classList.toggle("tossed", Boolean(animate) && !calm);
    $("coin").classList.toggle("rocked", calm && now === target);
  }

  function render() {
    const x = c();
    const word = $("coin-result");
    if (flipping) {
      word.textContent = "…";
      word.disabled = true;
    } else if (x.last) {
      word.textContent = t(x.last);
      word.disabled = false;
      word.setAttribute("aria-label", t("resultLabel", { text: t(x.last) }));
    } else {
      word.textContent = t("coinIdle");
      word.disabled = true;
      word.removeAttribute("aria-label");
    }
    $("coin-sub").textContent =
      !flipping && x.last && x.streak >= 2 ? tn("coinStreak", x.streak, { side: t(x.last) }) : "";
    $("tally-heads").textContent = app.formatNumber(x.heads);
    $("tally-tails").textContent = app.formatNumber(x.tails);
    const total = x.heads + x.tails;
    $("coin-streak").textContent = total ? tn("coinFlips", total) : "";
    $("btn-coin-reset").hidden = total === 0;
    $("btn-flip").disabled = flipping;
  }

  function flip() {
    if (flipping) {
      // A tap during a flip shows where it lands at once.
      if (view) view.skip();
      else if (landNow) landNow();
      return;
    }
    const side = flipCoin(fair);
    const x = c();
    app.sound.unlock();
    flipping = true;
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      window.clearTimeout(timer);
      landNow = null;
      flipping = false;
      $("coin").classList.remove("tossed", "rocked");
      x.streak = x.last === side ? x.streak + 1 : 1;
      x.last = side;
      x[side] += 1;
      app.saveTools();
      app.buzz("medium", 0);
      app.record({ tool: "coin", title: t("tabCoin"), text: t(side) });
      render();
      if (app.calm) fadeIn($("coin-result"));
      else bump($("coin-result"), "landed");
    };
    landNow = land;
    if (view) {
      const plan = planFlip({ side, from: x.last || "heads", seed: lookSeed(), calm: app.calm, yaw: view.yaw });
      if (!app.calm) app.sound.toss();
      render();
      view.flip(plan).then(land);
      return;
    }
    const ms = app.calm ? CALM_MS : 1100;
    app.sound.coin(ms / 1000);
    setFace(side, true);
    render();
    timer = window.setTimeout(land, ms);
  }

  $("coin").addEventListener("click", flip);
  $("btn-flip").addEventListener("click", flip);
  $("coin-result").addEventListener("click", () => {
    if (c().last) app.showBig(t("tabCoin"), t(c().last));
  });
  $("btn-coin-reset").addEventListener("click", () => {
    const x = c();
    const kept = { heads: x.heads, tails: x.tails, streak: x.streak, last: x.last };
    Object.assign(x, { heads: 0, tails: 0, streak: 0 });
    app.saveTools();
    render();
    app.snack(t("resetCount"), () => {
      Object.assign(x, kept);
      app.saveTools();
      render();
    });
  });

  return {
    load() {
      flipping = false;
      window.clearTimeout(timer);
    },
    show() {
      upgrade();
      if (!flipping) {
        setFace(c().last || "heads", false);
        if (view) view.show(c().last || "heads");
      }
      render();
    },
    onLang: render,
    onLook() {
      if (view) view.setDark(app.isDark());
    },
  };
}

// ---- a number in a range

const PRESETS = [
  [1, 6],
  [1, 10],
  [1, 100],
  [1, 1000],
];

export function createNumberScreen(app) {
  const { $, t, tn, fair } = app;
  let drawing = false;
  let reveal = null;

  const n = () => app.tools.number;

  function readRange() {
    const x = n();
    const minText = $("num-min").value.trim();
    const maxText = $("num-max").value.trim();
    const min = minText === "" || !/^-?\d+$/.test(minText) ? x.min : Number(minText);
    const max = maxText === "" || !/^-?\d+$/.test(maxText) ? x.max : Number(maxText);
    const r = normRange(min, max, x.count, x.unique);
    Object.assign(x, { min: r.min, max: r.max, count: r.count });
  }

  function render(keepInputs) {
    const x = n();
    if (!keepInputs) {
      $("num-min").value = String(x.min);
      $("num-max").value = String(x.max);
    }
    $("num-count").textContent = String(x.count);
    $("num-less").disabled = x.count <= 1 || drawing;
    $("num-more").disabled = x.count >= Math.min(MAX_NUMBERS, x.unique ? x.max - x.min + 1 : MAX_NUMBERS) || drawing;
    $("num-unique").checked = x.unique;
    const box = $("num-presets");
    box.textContent = "";
    for (const [a, b] of PRESETS) {
      const chip = el("button", "chip", `${a}–${app.formatNumber(b)}`);
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(x.min === a && x.max === b));
      chip.addEventListener("click", () => {
        Object.assign(x, normRange(a, b, x.count, x.unique));
        app.saveTools();
        render();
      });
      box.appendChild(chip);
    }
    const out = $("number-result");
    if (!drawing) {
      out.textContent = x.last.length ? x.last.map((v) => app.formatNumber(v)).join("  ") : "–";
      out.dataset.many = String(Math.min(4, x.last.length));
      out.disabled = !x.last.length;
      if (x.last.length) out.setAttribute("aria-label", t("resultLabel", { text: x.last.join(", ") }));
      else out.removeAttribute("aria-label");
    }
    $("number-sub").textContent = x.last.length
      ? tn("numbersFromTo", x.last.length, { min: app.formatNumber(x.min), max: app.formatNumber(x.max) })
      : t("numberIdle");
    $("btn-draw-number").disabled = drawing;
  }

  function draw() {
    if (drawing) return;
    readRange();
    const x = n();
    const values = drawNumbers(fair, x.min, x.max, x.count, x.unique);
    app.sound.unlock();
    drawing = true;
    render();
    const out = $("number-result");
    out.dataset.many = String(Math.min(4, values.length));
    // The digits roll into place like an odometer's wheels, each reel clicking as it stops.
    let clicks = 0;
    reveal = rollDigits(
      out,
      values.map((v) => app.formatNumber(v)),
      {
        calm: app.calm,
        onStop: () => {
          if (clicks++ < 12) app.sound.reel();
        },
      },
    );
    reveal.done.then(() => {
      reveal = null;
      drawing = false;
      x.last = values;
      app.saveTools();
      app.sound.chime();
      app.buzz("success", 0);
      app.record({ tool: "number", title: `${x.min}–${x.max}`, text: values.join(", ") });
      render();
      if (!app.calm) bump(out, "landed");
    });
  }

  for (const id of ["num-min", "num-max"]) {
    $(id).addEventListener("change", () => {
      readRange();
      app.saveTools();
      render();
    });
  }
  $("num-less").addEventListener("click", () => {
    n().count = Math.max(1, n().count - 1);
    app.saveTools();
    render();
  });
  $("num-more").addEventListener("click", () => {
    readRange();
    const x = n();
    Object.assign(x, normRange(x.min, x.max, x.count + 1, x.unique));
    app.saveTools();
    render();
  });
  $("num-unique").addEventListener("change", () => {
    const x = n();
    Object.assign(x, normRange(x.min, x.max, x.count, $("num-unique").checked));
    app.saveTools();
    render();
  });
  $("btn-draw-number").addEventListener("click", draw);
  // A tap on the number while its digits roll shows it at once.
  $("number-box").addEventListener("pointerdown", () => {
    if (reveal) reveal.skip();
  });
  $("number-result").addEventListener("click", () => {
    const x = n();
    if (x.last.length) app.showBig(`${x.min}–${x.max}`, x.last.join(", "));
  });

  return {
    load() {
      if (reveal) reveal.skip();
      drawing = false;
    },
    show: () => render(),
    onLang: () => render(),
  };
}
