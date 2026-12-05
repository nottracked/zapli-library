// Calendar days for the history: "2026-11-03" in the phone's own time zone, and whole days between two such dates
// (counted in UTC, so a change to or from summer time never makes a day of 23 or 25 hours).

const pad = (n) => String(n).padStart(2, "0");

/** The local date of a moment as "YYYY-MM-DD". */
export function isoDay(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function utc(day) {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from one date to another (negative when `to` comes first). */
export function daysBetween(from, to) {
  return Math.round((utc(to) - utc(from)) / 86400000);
}
