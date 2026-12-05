// The number pad's rules. What is typed is kept as plain text with "." as the decimal mark and "+" between amounts
// ("12.50+8" is two amounts added up), and read exactly into whole units: minor units of money, or thousandths of a
// percent for a percentage. The screen shows it with the locale's own decimal mark.

const MAX_LENGTH = 32;
const MAX_WHOLE = 9;

/** The number being typed at the end ("" right after a "+"). */
function lastNumber(expr) {
  const terms = expr.split("+");
  return terms[terms.length - 1];
}

/**
 * The text after a key press. Keys: "0"–"9", "00", ".", "+", "back" and "clear". `decimals` is how many digits may
 * follow the mark (0 hides the mark), `plus` allows adding amounts, `whole` caps the digits before the mark.
 * A leading zero gives way to the next digit, "." on nothing gives "0.", and a key that would break a rule is ignored.
 */
export function press(expr, key, { decimals = 2, plus = true, whole = MAX_WHOLE } = {}) {
  const text = expr || "";
  if (key === "clear") return "";
  if (key === "back") return text.slice(0, -1);
  if (key === "+") {
    if (!plus || text === "") return text;
    const end = text[text.length - 1];
    if (end === "+") return text;
    if (end === ".") return text.slice(0, -1) + "+";
    return text.length + 1 > MAX_LENGTH ? text : text + "+";
  }
  const number = lastNumber(text);
  if (key === ".") {
    if (decimals === 0 || number.includes(".")) return text;
    const add = number === "" ? "0." : ".";
    return text.length + add.length > MAX_LENGTH ? text : text + add;
  }
  if (key !== "00" && !/^\d$/.test(key)) return text;
  let add;
  if (number.includes(".")) {
    const room = decimals - number.split(".")[1].length;
    if (room <= 0) return text;
    add = key === "00" ? "00".slice(0, room) : key;
  } else if (number === "0") {
    if (key === "00" || key === "0") return text;
    return text.slice(0, -1) + key;
  } else if (key === "00") {
    if (number === "") add = "0";
    else if (number.length + 2 > whole) return text;
    else add = "00";
  } else {
    if (number.length >= whole) return text;
    add = key;
  }
  return text.length + add.length > MAX_LENGTH ? text : text + add;
}

/** One number ("12.5") in whole units with `decimals` places (1250 for 2), or null. */
function readNumber(term, decimals) {
  if (!/^\d*\.?\d*$/.test(term) || term === "" || term === ".") return null;
  const [w, f = ""] = term.split(".");
  if (f.length > decimals) return null;
  return Number(w || "0") * 10 ** decimals + Number((f + "000000").slice(0, decimals) || 0);
}

/** The typed text in whole units (the sum of its amounts); null when nothing is typed. A trailing "+" or "." is fine. */
export function toUnits(expr, decimals) {
  let text = String(expr || "").trim();
  while (text.endsWith("+") || text.endsWith(".")) text = text.slice(0, -1);
  if (!text) return null;
  let sum = 0;
  for (const term of text.split("+")) {
    const value = readNumber(term, decimals);
    if (value === null) return null;
    sum += value;
  }
  return Number.isSafeInteger(sum) ? sum : null;
}

/**
 * Whole units as text the pad can go on from (8640 with 2 decimals → "86.40"). `trim` drops zeros after the mark
 * (12500 with 3 decimals → "12.5"), for percentages.
 */
export function fromUnits(units, decimals, { trim = false } = {}) {
  if (units === null || units === undefined) return "";
  const value = Math.max(0, Math.trunc(units));
  if (decimals === 0) return String(value);
  const base = 10 ** decimals;
  let fraction = String(value % base).padStart(decimals, "0");
  if (trim) fraction = fraction.replace(/0+$/, "");
  return Math.floor(value / base) + (fraction ? "." + fraction : "");
}

/** The typed text as people read it: the locale's mark and spaces around "+" ("12,50 + 8"). */
export function display(expr, mark = ".") {
  return String(expr || "")
    .split("+")
    .map((term) => term.replace(".", mark))
    .join(" + ");
}

export function hasPlus(expr) {
  return String(expr || "").includes("+");
}
