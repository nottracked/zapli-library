// What the game says to a word its list does not have. Czech and Slovak count only base forms, so the first such
// word in a wheel also gets one sentence about them; later ones in the same wheel get the short message, and How to
// play keeps the full explanation.

import { tiles as tilesOf } from "../core/letters.mjs";

// Pairs of a base form and another form. The example shown is one the wheel's letters cannot make, so it never gives
// a word away.
const BASE_FORMS = {
  cs: [
    ["stůl", "stoly"],
    ["dělat", "dělám"],
    ["pěkný", "pěkná"],
    ["kniha", "knihy"],
  ],
  sk: [
    ["stôl", "stoly"],
    ["ryba", "ryby"],
    ["robiť", "robím"],
    ["pekný", "pekná"],
    ["kniha", "knihy"],
  ],
};

/** A [base, form] pair the wheel's letters (tiles) cannot make, or null (English, or every pair fits the wheel). */
export function baseFormsExample(lang, letters) {
  const canMake = (word) => {
    const left = letters.slice();
    return (tilesOf(word, lang) || []).every((x) => {
      const i = left.indexOf(x);
      if (i < 0) return false;
      left.splice(i, 1);
      return true;
    });
  };
  return (BASE_FORMS[lang] || []).find(([base]) => !canMake(base)) || null;
}

/**
 * The message for `word`, and whether the wheel has had the base-forms sentence (`told`) once this is shown. The
 * sentence comes only while the wheel has not had it.
 */
export function refusal(t, word, example, told) {
  const short = t("unknown", { word });
  if (!example || told) return { text: short, told: Boolean(told) };
  return { text: `${short} ${t("baseForms", { base: example[0], form: example[1] })}`, told: true };
}
