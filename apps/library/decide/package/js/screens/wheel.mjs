// The wheel screen: the saved wheels, the spin, the result, taking winners out to draw an order, the list of options
// with their chances and wins, and the editor of a wheel.

import { createWheelView } from "../ui/wheel-view.mjs";
import { PALETTES, chances, optionsText, parseOptions, planSpin, slicesOf, MAX_WEIGHT } from "../tools/wheel.mjs";
import { MAX_WHEELS, newId, normWheels, starterWheel } from "../tools/saved.mjs";
import { STARTERS, followLanguage } from "../tools/starters.mjs";

const SPIN_SECONDS = { short: 3, normal: 5, long: 8 };

export function createWheelScreen(app) {
  const { $, t, tn, fair } = app;
  let wheels = { list: [], current: null };
  let result = null; // { i, label } of the last spin, while it is shown
  let busy = false;
  let editing = null; // { wheel, isNew }
  let lastTickBuzz = 0;

  const view = createWheelView({
    canvas: $("wheel"),
    stage: $("wheel-stage"),
    onTap: () => spin(0, 1),
    onFlick: (speed, dir) => spin(speed, dir),
    onSlow: () => {
      result = null;
      view.setWinner(-1);
      renderResult(t("flickHarder"));
    },
    onTick: (u) => {
      app.sound.tick(u);
      // Every peg is felt once the wheel has slowed enough for each to stand out.
      const now = performance.now();
      if (u > 0.5 && now - lastTickBuzz > 90) {
        lastTickBuzz = now;
        app.buzz("light", 80);
      }
    },
    // In the slow last turn the option under the pointer shows below the wheel, changing at every peg.
    onPass: (i, speed) => {
      const w = current();
      const live = $("wheel-live");
      if (!busy || !w || !w.options[i] || speed > 7) {
        live.hidden = true;
        return;
      }
      live.textContent = w.options[i].label;
      live.style.setProperty("--live", view.colourOf(i));
      live.hidden = false;
      $("wheel-result").classList.add("live");
    },
  });

  function hideLive() {
    $("wheel-live").hidden = true;
    $("wheel-result").classList.remove("live");
  }

  const current = () => wheels.list.find((w) => w.id === wheels.current) || null;
  const save = (now) => app.store.set("wheels", wheels, now);

  function ensureWheel() {
    if (current()) return current();
    if (!wheels.list.length) {
      wheels.list.push(blankWheel(1));
    }
    wheels.current = wheels.list[0].id;
    return wheels.list[0];
  }

  function blankWheel(n) {
    return {
      id: newId(fair),
      name: t("newWheelName", { n }),
      options: [],
      palette: (n - 1) % PALETTES.length,
      auto: false,
      wins: Object.create(null),
      drawn: [],
    };
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function percent(p) {
    return app.formatNumber(p / 100, { style: "percent", maximumFractionDigits: p < 10 ? 1 : 0 });
  }

  // ---- drawing the screen

  /** Starter wheels nobody changed follow the language shown; the wheel open in the editor waits until it closes. */
  function followLang() {
    let changed = false;
    for (const w of wheels.list) {
      if (editing && editing.wheel === w) continue;
      if (followLanguage(w, app.lang)) changed = true;
    }
    if (!changed) return false;
    const o = result ? ensureWheel().options[result.i] : null;
    if (o) result.label = o.label;
    save(true);
    return true;
  }

  function paintWheel() {
    const w = ensureWheel();
    view.setWheel({ options: w.options, palette: w.palette, dark: app.isDark(), accent: app.accent() });
    const live = w.options.filter((o) => !o.out).length;
    $("wheel").setAttribute("aria-label", tn("wheelAria", live));
  }

  function renderResult(idleText) {
    const w = ensureWheel();
    const main = $("wheel-result-main");
    const actions = $("wheel-result-actions");
    main.hidden = false;
    if (busy) {
      $("wheel-result-text").textContent = t("spinning");
      $("wheel-swatch").hidden = true;
      $("wheel-result-sub").textContent = "";
      main.disabled = true;
      main.classList.remove("won");
      main.removeAttribute("aria-label");
      actions.hidden = true;
      return;
    }
    if (result) {
      const o = w.options[result.i];
      $("wheel-result-text").textContent = result.label;
      $("wheel-swatch").hidden = false;
      $("wheel-swatch").style.background = view.colourOf(result.i);
      main.disabled = false;
      main.classList.add("won");
      main.setAttribute("aria-label", t("resultLabel", { text: result.label }));
      const out = !o || o.out;
      $("wheel-result-sub").textContent = out ? t("takenOutNow") : t("chance", { p: percent(result.chance) });
      actions.hidden = false;
      $("btn-take-out").hidden = out || w.options.filter((x) => !x.out).length < 2;
      return;
    }
    main.disabled = true;
    main.classList.remove("won");
    main.removeAttribute("aria-label");
    $("wheel-swatch").hidden = true;
    actions.hidden = true;
    // On a first start the first line already says how to spin.
    let text = idleText || (app.settings.seen ? t("spinIdle") : "");
    if (!w.options.length) text = t("wheelEmpty");
    else if (w.options.every((o) => o.out)) text = t("allOut");
    $("wheel-result-text").textContent = text;
    $("wheel-result-sub").textContent = "";
    // Nothing to say (a first start, whose first line says it): no empty button for a screen reader to find.
    main.hidden = !text;
  }

  function renderDrawn() {
    const w = ensureWheel();
    $("drawn").hidden = w.drawn.length === 0;
    const ol = $("drawn-list");
    ol.textContent = "";
    for (const label of w.drawn) ol.appendChild(el("li", "", label));
  }

  function renderLegend() {
    const w = ensureWheel();
    const ul = $("legend");
    ul.textContent = "";
    const ch = chances(w.options);
    const anyWins = Object.keys(w.wins).length > 0;
    $("btn-reset-tally").hidden = !anyWins;
    w.options.forEach((o, i) => {
      const li = el("li");
      const b = el("button", `legend-item${o.out ? " out" : ""}`);
      b.type = "button";
      b.setAttribute("aria-pressed", String(!o.out));
      b.setAttribute(
        "aria-label",
        o.out ? t("optionOff", { label: o.label }) : t("optionOn", { label: o.label, chance: percent(ch[i]) }),
      );
      const sw = el("span", "swatch");
      sw.style.background = view.colourOf(i);
      sw.setAttribute("aria-hidden", "true");
      b.appendChild(sw);
      b.appendChild(el("span", "legend-label", o.label));
      const meta = el("span", "legend-meta");
      meta.setAttribute("aria-hidden", "true");
      meta.textContent = o.out ? "—" : percent(ch[i]);
      b.appendChild(meta);
      const n = w.wins[o.label] || 0;
      if (n) {
        const badge = el("span", "legend-wins", tn("wins", n));
        b.appendChild(badge);
      }
      b.addEventListener("click", () => toggleOption(i));
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  function renderSpinButton() {
    const w = ensureWheel();
    const btn = $("btn-spin");
    let key = "spin";
    if (!w.options.length) key = "addOptions";
    else if (w.options.every((o) => o.out)) key = "putBack";
    $("spin-label").textContent = t(key);
    btn.dataset.does = key;
    btn.disabled = busy;
    $("btn-edit-wheel").disabled = busy;
    $("btn-wheels").disabled = busy;
  }

  function render() {
    const w = ensureWheel();
    $("wheel-name").textContent = w.name;
    $("btn-wheels").setAttribute("aria-label", `${t("wheelsTitle")}: ${w.name}`);
    $("first-line").hidden = app.settings.seen;
    renderResult();
    renderDrawn();
    renderLegend();
    renderSpinButton();
  }

  // ---- spinning

  function spin(speed, dir) {
    if (busy || view.spinning) return;
    const w = ensureWheel();
    if (!w.options.length) return openEditor(w, false);
    const slices = slicesOf(w.options);
    if (!slices.length) return putBack();
    app.sound.unlock();
    // The result is drawn first, fairly; the wheel's turn is then planned to stop on it.
    const k = fair.weighted(slices.map((s) => w.options[s.i].weight));
    const slice = slices[k];
    const f = 0.12 + 0.76 * fair.fraction();
    const calm = app.calm;
    const base = calm ? 1.2 : SPIN_SECONDS[app.settings.spin] || 5;
    const plan = planSpin({
      from: view.rotation,
      slice,
      f,
      base,
      speed: calm ? 0 : speed,
      dir,
      minTurns: calm ? 1 : 2,
    });
    const chance = chances(w.options)[slice.i];
    busy = true;
    result = null;
    if (!app.settings.seen) {
      app.settings.seen = true;
      app.saveSettings();
    }
    render();
    view.spin(plan, calm).then(() => finish(w, slice.i, chance));
  }

  function finish(w, i, chance) {
    busy = false;
    hideLive();
    const label = w.options[i].label;
    w.wins[label] = (w.wins[label] || 0) + 1;
    result = { i, label, chance };
    view.celebrate(i, app.calm);
    app.sound.chime();
    if (!app.calm) app.sound.sparkle();
    app.buzz("success", 0);
    app.thud($("wheel-stage"));
    app.record({ tool: "wheel", title: w.name, text: label });
    if (w.auto && w.options.filter((o) => !o.out).length > 1) takeOut(i, false);
    else save(true);
    render();
  }

  function takeOut(i, withUndo) {
    const w = ensureWheel();
    const o = w.options[i];
    if (!o || o.out) return;
    o.out = true;
    w.drawn.push(o.label);
    save(true);
    paintWheel();
    view.setWinner(-1);
    render();
    if (withUndo) {
      app.snack(t("tookOut", { label: o.label }), () => {
        o.out = false;
        const at = w.drawn.lastIndexOf(o.label);
        if (at >= 0) w.drawn.splice(at, 1);
        save(true);
        paintWheel();
        if (result && result.i === i) view.setWinner(i);
        render();
      });
    }
  }

  function toggleOption(i) {
    if (busy) return;
    const w = ensureWheel();
    const o = w.options[i];
    if (!o) return;
    o.out = !o.out;
    if (!o.out) {
      const at = w.drawn.lastIndexOf(o.label);
      if (at >= 0) w.drawn.splice(at, 1);
    }
    if (result && result.i === i && o.out) view.setWinner(-1);
    save();
    paintWheel();
    render();
  }

  function putBack() {
    const w = ensureWheel();
    for (const o of w.options) o.out = false;
    w.drawn = [];
    result = null;
    view.setWinner(-1);
    save(true);
    paintWheel();
    render();
  }

  $("btn-spin").addEventListener("click", () => {
    const does = $("btn-spin").dataset.does;
    if (does === "addOptions") openEditor(ensureWheel(), false);
    else if (does === "putBack") putBack();
    else spin(0, 1);
  });
  $("btn-take-out").addEventListener("click", () => {
    if (result) takeOut(result.i, true);
  });
  $("btn-put-back").addEventListener("click", putBack);
  $("btn-reset-tally").addEventListener("click", () => {
    const w = ensureWheel();
    const kept = Object.assign(Object.create(null), w.wins);
    w.wins = Object.create(null);
    save(true);
    render();
    app.snack(t("resetTally"), () => {
      w.wins = kept;
      save(true);
      render();
    });
  });
  $("btn-wheel-share").addEventListener("click", () => {
    if (result) app.share(ensureWheel().name, `${ensureWheel().name}: ${result.label}`);
  });
  $("wheel-result-main").addEventListener("click", () => {
    if (result) app.showBig(ensureWheel().name, result.label);
  });

  // ---- the saved wheels

  function renderWheelList() {
    const ul = $("wheel-list");
    ul.textContent = "";
    for (const w of wheels.list) {
      const li = el("li");
      const b = el("button", "pick-item");
      b.type = "button";
      const strip = el("span", "mini-strip");
      strip.setAttribute("aria-hidden", "true");
      for (const c of PALETTES[w.palette].colors.slice(0, 4)) {
        const s = el("span");
        s.style.background = c;
        strip.appendChild(s);
      }
      b.appendChild(strip);
      const text = el("span", "pick-text");
      text.appendChild(el("span", "pick-title", w.name));
      text.appendChild(el("span", "pick-sub", tn("optionsCount", w.options.length)));
      b.appendChild(text);
      if (w.id === wheels.current) {
        b.setAttribute("aria-current", "true");
        const mark = el("span", "pick-mark", t("currentWheel"));
        b.appendChild(mark);
      }
      b.addEventListener("click", () => {
        select(w.id);
        app.closeDialog($("dlg-wheels"));
      });
      li.appendChild(b);
      ul.appendChild(li);
    }
  }

  function select(id) {
    if (wheels.current === id) return;
    wheels.current = id;
    result = null;
    view.setWinner(-1);
    save();
    paintWheel();
    restRotation();
    render();
  }

  /** Points the wheel at the middle of its first slice, as a wheel at rest. */
  function restRotation() {
    const s = slicesOf(ensureWheel().options)[0];
    view.setRotation(s ? -((s.start + s.end) / 2) * Math.PI * 2 : 0);
  }

  $("btn-wheels").addEventListener("click", () => {
    if (busy) return;
    renderWheelList();
    $("btn-new-wheel").disabled = wheels.list.length >= MAX_WHEELS;
    app.openDialog($("dlg-wheels"));
  });
  $("btn-wheels-close").addEventListener("click", () => app.closeDialog($("dlg-wheels")));
  $("btn-new-wheel").addEventListener("click", () => {
    if (wheels.list.length >= MAX_WHEELS) return;
    const w = blankWheel(wheels.list.length + 1);
    wheels.list.push(w);
    app.closeDialog($("dlg-wheels"));
    select(w.id);
    openEditor(w, true);
  });

  // ---- the editor

  function openEditor(w, isNew) {
    if (busy) return;
    editing = { wheel: w, isNew };
    $("editor-title").textContent = t(isNew ? "editorNew" : "editorEdit");
    $("ed-name").value = w.name;
    $("ed-options").value = optionsText(w.options);
    $("ed-options").placeholder = t("optionsPlaceholder");
    $("ed-dropped").hidden = true;
    $("ed-auto").checked = w.auto;
    renderEditor();
    app.openDialog($("dlg-editor"));
    if (isNew) $("ed-options").focus();
  }

  function renderEditor() {
    if (!editing) return;
    const w = editing.wheel;
    $("ed-count").textContent = tn("optionsCount", w.options.length);
    const ul = $("ed-preview");
    ul.textContent = "";
    const ch = chances(w.options);
    w.options.forEach((o, i) => {
      const li = el("li", `ed-row${o.out ? " out" : ""}`);
      const sw = el("span", "swatch");
      sw.style.background = view.colourOf(i);
      sw.setAttribute("aria-hidden", "true");
      li.appendChild(sw);
      li.appendChild(el("span", "ed-label", o.label));
      li.appendChild(el("span", "ed-chance", o.out ? "—" : percent(ch[i])));
      const less = el("button", "step-btn small");
      less.type = "button";
      less.setAttribute("aria-label", t("lessChance", { label: o.label }));
      less.textContent = "−";
      less.disabled = o.weight <= 1;
      less.addEventListener("click", () => setWeight(i, o.weight - 1));
      const w8 = el("span", "ed-weight", `×${o.weight}`);
      const more = el("button", "step-btn small");
      more.type = "button";
      more.setAttribute("aria-label", t("moreChance", { label: o.label }));
      more.textContent = "+";
      more.disabled = o.weight >= MAX_WEIGHT;
      more.addEventListener("click", () => setWeight(i, o.weight + 1));
      const box = el("span", "ed-steps");
      box.append(less, w8, more);
      li.appendChild(box);
      ul.appendChild(li);
    });
    const pal = $("ed-palettes");
    pal.textContent = "";
    PALETTES.forEach((p, k) => {
      const b = el("button", "palette");
      b.type = "button";
      b.setAttribute("aria-pressed", String(w.palette === k));
      const strip = el("span", "mini-strip");
      strip.setAttribute("aria-hidden", "true");
      for (const c of p.colors.slice(0, 5)) {
        const s = el("span");
        s.style.background = c;
        strip.appendChild(s);
      }
      b.appendChild(strip);
      b.appendChild(el("span", "palette-name", t(`palette_${p.id}`)));
      b.addEventListener("click", () => {
        w.palette = k;
        save();
        paintWheel();
        renderEditor();
        render();
      });
      pal.appendChild(b);
    });
    $("btn-ed-copy").disabled = wheels.list.length >= MAX_WHEELS;
  }

  function setWeight(i, weight) {
    const w = editing.wheel;
    w.options[i].weight = Math.max(1, Math.min(MAX_WEIGHT, weight));
    $("ed-options").value = optionsText(w.options);
    save();
    paintWheel();
    renderEditor();
    render();
  }

  $("ed-name").addEventListener("input", () => {
    if (!editing) return;
    const name = $("ed-name").value.replace(/\s+/g, " ").trim().slice(0, 40);
    if (name) editing.wheel.name = name;
    save();
    render();
  });

  $("ed-options").addEventListener("input", () => {
    if (!editing) return;
    const w = editing.wheel;
    const { options, dropped } = parseOptions($("ed-options").value);
    // An option keeps being out while its line stays.
    const wasOut = new Set(w.options.filter((o) => o.out).map((o) => o.label));
    for (const o of options) if (wasOut.has(o.label)) o.out = true;
    w.options = options;
    const labels = new Set(options.map((o) => o.label));
    for (const label of Object.keys(w.wins)) if (!labels.has(label)) delete w.wins[label];
    w.drawn = w.drawn.filter((l) => labels.has(l));
    $("ed-dropped").hidden = dropped === 0;
    $("ed-dropped").textContent = dropped ? t("dropped", { n: dropped }) : "";
    if (result && (!options[result.i] || options[result.i].label !== result.label)) {
      result = null;
      view.setWinner(-1);
    }
    save();
    paintWheel();
    renderEditor();
    render();
  });

  $("ed-auto").addEventListener("change", () => {
    if (!editing) return;
    editing.wheel.auto = Boolean($("ed-auto").checked);
    save();
  });

  $("btn-ed-share").addEventListener("click", () => {
    if (!editing) return;
    const w = editing.wheel;
    app.share(w.name, `${w.name}\n\n${optionsText(w.options)}`);
  });

  $("btn-ed-copy").addEventListener("click", () => {
    if (!editing || wheels.list.length >= MAX_WHEELS) return;
    const w = editing.wheel;
    const copy = {
      id: newId(fair),
      name: t("copyName", { name: w.name }).slice(0, 40),
      options: w.options.map((o) => ({ label: o.label, weight: o.weight, out: false })),
      palette: w.palette,
      auto: w.auto,
      wins: Object.create(null),
      drawn: [],
    };
    wheels.list.splice(wheels.list.indexOf(w) + 1, 0, copy);
    app.closeDialog($("dlg-editor"));
    select(copy.id);
    openEditor(copy, false);
  });

  $("btn-ed-delete").addEventListener("click", () => {
    if (!editing) return;
    const w = editing.wheel;
    const at = wheels.list.indexOf(w);
    editing = null;
    app.closeDialog($("dlg-editor"));
    if (at < 0) return;
    wheels.list.splice(at, 1);
    const wasCurrent = wheels.current === w.id;
    if (wasCurrent) {
      wheels.current = wheels.list.length ? wheels.list[Math.min(at, wheels.list.length - 1)].id : null;
      result = null;
      view.setWinner(-1);
    }
    ensureWheel();
    save(true);
    paintWheel();
    render();
    app.snack(t("wheelDeleted"), () => {
      wheels.list.splice(Math.min(at, wheels.list.length), 0, w);
      if (wasCurrent) wheels.current = w.id;
      save(true);
      paintWheel();
      restRotation();
      render();
    });
  });

  $("btn-editor-close").addEventListener("click", () => app.closeDialog($("dlg-editor")));
  $("dlg-editor").addEventListener("close", () => {
    if (!editing) return;
    const { wheel, isNew } = editing;
    editing = null;
    // A new wheel left without options is not kept.
    if (isNew && !wheel.options.length && wheels.list.length > 1) {
      wheels.list = wheels.list.filter((w) => w !== wheel);
      wheels.current = wheels.list[wheels.list.length - 1].id;
    }
    save(true);
    paintWheel();
    restRotation();
    render();
  });

  $("btn-edit-wheel").addEventListener("click", () => openEditor(ensureWheel(), false));

  return {
    load() {
      wheels = normWheels(app.store.get("wheels"));
      for (const w of wheels.list) w.wins = Object.assign(Object.create(null), w.wins);
      result = null;
    },
    /** The starter wheels of a first start, in the language shown. */
    addStarters() {
      const set = STARTERS[app.lang] || STARTERS.en;
      for (const s of set) if (wheels.list.length < MAX_WHEELS) wheels.list.push(starterWheel(fair, s));
      if (!wheels.current && wheels.list.length) wheels.current = wheels.list[0].id;
      save(true);
    },
    show() {
      view.layout();
      paintWheel();
      if (!busy && !result) restRotation();
      render();
    },
    layout() {
      view.layout();
    },
    followLang,
    onLang() {
      if (followLang()) paintWheel();
      render();
      if (editing) {
        $("editor-title").textContent = t(editing.isNew ? "editorNew" : "editorEdit");
        renderEditor();
      }
    },
    onLook() {
      paintWheel();
    },
    spin: () => spin(0, 1),
    current: () => ensureWheel(),
    list: () => wheels.list,
  };
}
