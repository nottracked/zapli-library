// What the start screen's two cards say, from the saved values of one word language. The page draws it; the checks in
// dev/ read it without a browser. `k` carries the texts and formats: t, tn, number (the language's number format),
// clock (a time played), timer (whether the player shows times), longDate and shortDay (a date's long and short names).

import { addDays, streaks } from "../core/dates.mjs";

/**
 * The journey's line: "Wheel 39" and "of 430" once the journey's size is known; past the size the wheel's number
 * alone and a line saying which round of letters it is on. `share` is how far the line under it is filled.
 */
export function journeyText(k, level, size) {
  const n = level + 1;
  const title = k.t("endlessLabel", { n: k.number(n) });
  if (!(size > 0)) return { title, of: "", round: "", share: null };
  if (n <= size) return { title, of: k.t("journeyOf", { total: k.number(size) }), round: "", share: n / size };
  const round = Math.floor(level / size) + 1;
  return { title, of: "", round: k.t("journeyRound", { round: k.number(round) }), share: ((level % size) + 1) / size };
}

/**
 * The Continue card: the endless wheel a language is on, how far it is played, and the journey's size. Only the
 * growing journey (`setting` "grow") has a size; with a fixed wheel size the card shows the wheel's number alone. Its
 * accessible name starts with the name of the way to play ("Endless journey. Continue: Wheel 39 of 430. …").
 */
export function continueCard(k, progress, size, setting = "grow") {
  const line = journeyText(k, progress.level, setting === "grow" ? size : null);
  const wheel = progress.endless;
  let meta = k.t("contNew");
  if (wheel) {
    meta = wheel.state.done
      ? k.t("contSolved")
      : k.t("progress", { found: wheel.state.found.length, total: wheel.puzzle.words.length });
    if (k.timer && Number.isFinite(wheel.ms) && wheel.ms > 0) meta = `${meta} · ${k.t("contPlayed", { time: k.clock(wheel.ms) })}`;
  }
  const title = line.of ? `${line.title} ${line.of}` : line.title;
  const label = k.t("continueAria", { name: k.t("journeyName"), title, meta: line.round ? `${meta}. ${line.round}` : meta });
  return { ...line, meta, label };
}

/**
 * The card of today's wheel: its date, whether it is played, the streak and the last seven days. `solved` holds the
 * solved daily wheels by date, `open` the daily wheels started and kept.
 */
export function todayCard(k, today, solved, open) {
  const done = solved[today];
  const started = open[today];
  let meta;
  let action;
  if (done) {
    meta = k.timer && Number.isFinite(done.t) ? `${k.t("solvedBadge")} · ${k.clock(done.t)}` : k.t("solvedBadge");
    action = k.t("todayAgain");
  } else if (started) {
    meta = k.t("todayStarted", { found: started.state.found.length, total: started.puzzle.words.length });
    action = k.t("todayResume");
  } else {
    meta = k.t("todayNew");
    action = k.t("playTodayShort");
  }
  const run = streaks(new Set(Object.keys(solved)), today).current;
  const week = [];
  for (let back = 6; back >= 0; back--) {
    const day = addDays(today, -back);
    week.push({
      day,
      name: k.shortDay(day),
      date: Number(day.slice(8)),
      status: solved[day] ? "solved" : open[day] ? "started" : "",
      today: back === 0,
    });
  }
  return {
    date: k.longDate(today),
    meta,
    action,
    streak: run ? k.tn("streakDays", run) : "",
    week,
    weekLabel: k.t("weekSolved", { n: week.filter((d) => d.status === "solved").length }),
  };
}
