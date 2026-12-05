// The names screen: saved lists of names, and three ways to use one: pick one or several (optionally each name once,
// as from a hat), shuffle the whole list into an order, or split it into teams of fair sizes.

import { cleanNames, makeTeams, pickNames, shuffleNames, teamsForSize, MAX_TEAMS } from "../tools/draws.mjs";
import { MAX_LISTS, newId, normNames } from "../tools/saved.mjs";
import { dealCards } from "../ui/reveal.mjs";
import { STRINGS } from "../ui/strings.mjs";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function createNamesScreen(app) {
  const { $, t, tn, fair } = app;
  let names = { lists: [], current: null };
  let shown = null; // { mode, title, items: [text] | teams: [[text]] }: the last result, while the list stays
  let editingId = null;
  let cards = []; // the result's names as shown, in the order they were dealt
  let deal = null;

  const opts = () => app.tools.names;
  const save = (now) => app.store.set("names", names, now);

  function current() {
    let l = names.lists.find((x) => x.id === names.current);
    if (!l) {
      if (!names.lists.length) names.lists.push({ id: newId(fair), name: t("listDefaultName"), names: [] });
      l = names.lists[0];
      names.current = l.id;
    }
    return l;
  }

  /** The hat belongs to one list; another list, or a changed one, starts with a full hat. */
  function hatPicked() {
    const o = opts();
    const l = current();
    if (o.hatList !== l.id) return [];
    const set = new Set(l.names);
    return o.picked.filter((n) => set.has(n));
  }

  function resetHat() {
    const o = opts();
    o.picked = [];
    o.hatList = current().id;
  }

  function teamCount() {
    const o = opts();
    const people = current().names.length;
    const k = o.by === "size" ? teamsForSize(people, o.size) : o.teams;
    return Math.max(1, Math.min(k, people || 1, MAX_TEAMS));
  }

  // ---- drawing the screen

  function renderResult() {
    const box = $("names-result");
    box.textContent = "";
    cards = [];
    const l = current();
    const o = opts();
    $("names-empty").hidden = l.names.length > 0;
    $("names-actions").hidden = !shown;
    if (!l.names.length) return;
    if (!shown) {
      const idle = { pick: "namesIdlePick", order: "namesIdleOrder", teams: "namesIdleTeams" }[o.mode];
      box.appendChild(el("p", "names-idle", t(idle)));
      return;
    }
    if (shown.mode === "pick") {
      const wrap = el("div", `picked n${Math.min(4, shown.items.length)}`);
      for (const name of shown.items) cards.push(wrap.appendChild(el("span", "picked-name", name)));
      box.appendChild(wrap);
    } else if (shown.mode === "order") {
      const ol = el("ol", "order-list");
      for (const name of shown.items) cards.push(ol.appendChild(el("li", "", name)));
      box.appendChild(ol);
    } else {
      const grid = el("div", "teams");
      const stacks = [];
      shown.teams.forEach((team, k) => {
        const card = el("section", `team t${k % 8}`);
        const head = el("h3", "team-head");
        head.appendChild(el("span", "team-name", t("teamName", { n: k + 1 })));
        head.appendChild(el("span", "team-count", String(team.length)));
        card.appendChild(head);
        const ul = el("ul", "team-list");
        stacks.push(team.map((name) => ul.appendChild(el("li", "", name))));
        card.appendChild(ul);
        grid.appendChild(card);
      });
      box.appendChild(grid);
      // Dealt in turn, one name to each team, as the teams were made.
      const most = Math.max(0, ...stacks.map((s) => s.length));
      for (let j = 0; j < most; j++) for (const s of stacks) if (s[j]) cards.push(s[j]);
    }
  }

  /** The first list keeps the default name in the language shown until the person renames it. */
  function followLang() {
    const defaults = new Set(Object.values(STRINGS).map((s) => s.listDefaultName));
    const name = t("listDefaultName");
    let changed = false;
    for (const l of names.lists) {
      if (l.name !== name && defaults.has(l.name)) {
        l.name = name;
        changed = true;
      }
    }
    if (changed) save(true);
    return changed;
  }

  function render() {
    const l = current();
    const o = opts();
    const people = l.names.length;
    $("list-name").textContent = l.name;
    $("list-sub").textContent = people ? t("listTapToEdit", { count: tn("namesCount", people) }) : t("listNoNames");
    document.querySelectorAll('input[name="namesMode"]').forEach((r) => {
      r.checked = r.value === o.mode;
    });
    document.querySelectorAll('input[name="teamsBy"]').forEach((r) => {
      r.checked = r.value === o.by;
    });
    // An empty list shows only the hat and the one way on, Add names; the ways to draw come with the names.
    if (people) delete $("names-body").dataset.empty;
    else $("names-body").dataset.empty = "";
    $("btn-lists").hidden = !people && names.lists.length < 2;
    $("names-modes").hidden = !people;
    $("mode-pick").hidden = !people || o.mode !== "pick";
    $("mode-teams").hidden = !people || o.mode !== "teams";
    // Pick
    const left = o.hat ? people - hatPicked().length : people;
    const pickMax = Math.max(1, o.hat ? left : people);
    const k = Math.min(o.pick, pickMax);
    $("pick-count").textContent = String(k);
    $("pick-less").disabled = k <= 1;
    $("pick-more").disabled = k >= pickMax;
    $("pick-hat").checked = o.hat;
    $("hat-line").hidden = !o.hat || !people;
    $("hat-text").textContent = left > 0 ? tn("hatLeft", left) : t("hatEmpty");
    $("btn-hat-reset").hidden = left === people;
    // Teams
    const bySize = o.by === "size";
    $("teams-label").textContent = t(bySize ? "teamsSizeLabel" : "teamsCountLabel");
    const value = bySize ? o.size : o.teams;
    $("teams-count").textContent = String(value);
    $("teams-less").disabled = bySize ? o.size <= 1 : o.teams <= 2;
    $("teams-more").disabled = bySize
      ? o.size >= Math.max(1, people)
      : o.teams >= Math.min(MAX_TEAMS, Math.max(2, people));
    // The button
    let label = t("teamsGo");
    if (!people) label = t("addNames");
    else if (o.mode === "pick") label = k === 1 ? t("pickOne") : tn("pickGo", k);
    else if (o.mode === "order") label = t("orderGo");
    $("names-go-label").textContent = label;
    $("btn-names-go").disabled = Boolean(people) && o.mode === "pick" && o.hat && left === 0;
    renderResult();
  }

  // ---- the draws

  function go() {
    const l = current();
    const o = opts();
    if (!l.names.length) return openLists();
    app.sound.unlock();
    if (o.mode === "pick") {
      const skip = o.hat ? hatPicked() : [];
      const left = l.names.filter((n) => !skip.includes(n));
      const idx = pickNames(fair, left, Math.min(o.pick, left.length));
      const items = idx.map((i) => left[i]);
      if (!items.length) return;
      if (o.hat) {
        o.hatList = l.id;
        o.picked = skip.concat(items);
      }
      shown = { mode: "pick", items };
      app.record({ tool: "pick", title: l.name, text: items.join(", ") });
    } else if (o.mode === "order") {
      const items = shuffleNames(fair, l.names);
      shown = { mode: "order", items };
      app.record({
        tool: "order",
        title: l.name,
        text: items.slice(0, 3).join(", ") + (items.length > 3 ? " …" : ""),
        detail: items.map((n, i) => `${i + 1}. ${n}`).join("\n"),
      });
    } else {
      const teams = makeTeams(fair, l.names, teamCount());
      shown = { mode: "teams", teams };
      app.record({
        tool: "teams",
        title: l.name,
        text: tn("teamsMade", teams.length),
        detail: teams.map((team, k) => `${t("teamName", { n: k + 1 })}: ${team.join(", ")}`).join("\n"),
      });
    }
    app.saveTools();
    app.buzz("success", 0);
    if (deal) deal.skip();
    render();
    const box = $("names-result");
    if (typeof box.scrollIntoView === "function")
      box.scrollIntoView({ block: "nearest", behavior: app.calm ? "auto" : "smooth" });
    // The names are dealt from a shuffled deck into their places, a flick for each card, then the chime.
    deal = dealCards(box, cards, { calm: app.calm });
    if (deal.step) {
      app.sound.cards(cards.length, deal.step / 1000, 0.26);
      window.setTimeout(() => app.sound.chime(), 260 + Math.min(cards.length, 24) * deal.step + 200);
    } else app.sound.chime();
  }

  function shownText() {
    if (!shown) return "";
    if (shown.mode === "pick") return shown.items.join(", ");
    if (shown.mode === "order") return shown.items.map((n, i) => `${i + 1}. ${n}`).join("\n");
    return shown.teams.map((team, k) => `${t("teamName", { n: k + 1 })}: ${team.join(", ")}`).join("\n");
  }

  $("btn-names-go").addEventListener("click", go);
  // A tap on the names while they are dealt puts them all in place at once.
  $("names-result").addEventListener("pointerdown", () => {
    if (deal) deal.skip();
  });

  $("btn-names-share").addEventListener("click", () => {
    if (shown) app.share(current().name, `${current().name}\n${shownText()}`);
  });
  $("btn-names-big").addEventListener("click", () => {
    if (shown) app.showBig(current().name, shownText());
  });

  document.querySelectorAll('input[name="namesMode"]').forEach((r) =>
    r.addEventListener("change", () => {
      if (!r.checked) return;
      opts().mode = r.value;
      shown = null;
      app.saveTools();
      render();
    }),
  );
  document.querySelectorAll('input[name="teamsBy"]').forEach((r) =>
    r.addEventListener("change", () => {
      if (!r.checked) return;
      opts().by = r.value;
      app.saveTools();
      render();
    }),
  );
  $("pick-less").addEventListener("click", () => {
    opts().pick = Math.max(1, opts().pick - 1);
    app.saveTools();
    render();
  });
  $("pick-more").addEventListener("click", () => {
    opts().pick = Math.min(200, opts().pick + 1);
    app.saveTools();
    render();
  });
  $("pick-hat").addEventListener("change", () => {
    opts().hat = Boolean($("pick-hat").checked);
    resetHat();
    app.saveTools();
    render();
  });
  $("btn-hat-reset").addEventListener("click", () => {
    resetHat();
    shown = null;
    app.saveTools();
    render();
  });
  $("teams-less").addEventListener("click", () => {
    const o = opts();
    if (o.by === "size") o.size = Math.max(1, o.size - 1);
    else o.teams = Math.max(2, o.teams - 1);
    app.saveTools();
    render();
  });
  $("teams-more").addEventListener("click", () => {
    const o = opts();
    if (o.by === "size") o.size = Math.min(200, o.size + 1);
    else o.teams = Math.min(MAX_TEAMS, o.teams + 1);
    app.saveTools();
    render();
  });

  // ---- the lists

  function renderLists() {
    const l = current();
    const box = $("list-tabs");
    box.textContent = "";
    for (const x of names.lists) {
      const b = el("button", "chip", x.name);
      b.type = "button";
      b.setAttribute("aria-pressed", String(x.id === l.id));
      b.addEventListener("click", () => {
        if (x.id === names.current) return;
        names.current = x.id;
        shown = null;
        save();
        fillEditor();
        render();
      });
      box.appendChild(b);
    }
    $("btn-li-new").disabled = names.lists.length >= MAX_LISTS;
  }

  function fillEditor() {
    const l = current();
    editingId = l.id;
    $("li-name").value = l.name;
    $("li-names").value = l.names.join("\n");
    $("li-names").placeholder = t("namesPlaceholder");
    $("li-count").textContent = tn("namesCount", l.names.length);
    renderLists();
  }

  function openLists() {
    fillEditor();
    app.openDialog($("dlg-lists"));
    if (!current().names.length) $("li-names").focus();
  }

  $("btn-lists").addEventListener("click", openLists);
  $("btn-lists-close").addEventListener("click", () => app.closeDialog($("dlg-lists")));
  $("dlg-lists").addEventListener("close", () => {
    editingId = null;
    save(true);
    render();
  });

  $("li-name").addEventListener("input", () => {
    const l = names.lists.find((x) => x.id === editingId);
    if (!l) return;
    const name = $("li-name").value.replace(/\s+/g, " ").trim().slice(0, 40);
    if (name) l.name = name;
    save();
    renderLists();
    render();
  });

  $("li-names").addEventListener("input", () => {
    const l = names.lists.find((x) => x.id === editingId);
    if (!l) return;
    l.names = cleanNames($("li-names").value);
    $("li-count").textContent = tn("namesCount", l.names.length);
    shown = null;
    save();
    render();
  });

  $("btn-li-new").addEventListener("click", () => {
    if (names.lists.length >= MAX_LISTS) return;
    const l = { id: newId(fair), name: t("newListName", { n: names.lists.length + 1 }), names: [] };
    names.lists.push(l);
    names.current = l.id;
    shown = null;
    save();
    fillEditor();
    render();
    $("li-names").focus();
  });

  $("btn-li-from-wheel").addEventListener("click", () => {
    const l = names.lists.find((x) => x.id === editingId);
    const w = app.currentWheel();
    if (!l || !w) return;
    l.names = cleanNames(w.options.map((o) => o.label).join("\n"));
    shown = null;
    save();
    fillEditor();
    render();
    app.snack(t("fromWheelDone", { wheel: w.name }));
  });

  $("btn-li-delete").addEventListener("click", () => {
    const at = names.lists.findIndex((x) => x.id === editingId);
    if (at < 0) return;
    const [gone] = names.lists.splice(at, 1);
    names.current = names.lists.length ? names.lists[Math.min(at, names.lists.length - 1)].id : null;
    shown = null;
    app.closeDialog($("dlg-lists"));
    current();
    save(true);
    render();
    app.snack(t("listDeleted"), () => {
      if (!gone.names.length && names.lists.length === 1 && !names.lists[0].names.length) names.lists = [];
      names.lists.splice(Math.min(at, names.lists.length), 0, gone);
      names.current = gone.id;
      save(true);
      render();
    });
  });

  return {
    load() {
      names = normNames(app.store.get("names"));
      shown = null;
    },
    addFirstList() {
      if (!names.lists.length) {
        current();
        save(true);
      }
    },
    show: render,
    followLang,
    onLang() {
      followLang();
      render();
      if (editingId) fillEditor();
    },
  };
}
