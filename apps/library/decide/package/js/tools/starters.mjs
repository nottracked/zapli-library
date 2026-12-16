// The wheels a first start offers, written for this app in all supported languages. They are the person's own wheels
// at once (rename, change or delete them like any other); until the person changes a starter's words, it follows the
// language the app is shown in.

export const STARTERS = {
  en: [
    { name: "Yes or no", palette: 0, options: ["Yes", "No"] },
    {
      name: "What to eat",
      palette: 2,
      options: ["Pizza", "Soup", "Salad", "Curry", "Noodles", "Pancakes", "Pasta", "Something new"],
    },
    {
      name: "Who goes first",
      palette: 1,
      options: [
        "The youngest",
        "The oldest",
        "Whoever spun",
        "Left of whoever spun",
        "Right of whoever spun",
        "Last one to arrive",
      ],
    },
    {
      name: "Chores",
      palette: 3,
      options: ["Dishes", "Laundry", "Vacuuming", "Taking out the bins", "Watering the plants", "Bathroom"],
    },
  ],
  sk: [
    { name: "Áno alebo nie", palette: 0, options: ["Áno", "Nie"] },
    {
      name: "Čo na jedlo",
      palette: 2,
      options: ["Pizza", "Polievka", "Šalát", "Halušky", "Rizoto", "Palacinky", "Cestoviny", "Niečo nové"],
    },
    {
      name: "Kto začína",
      palette: 1,
      options: [
        "Najmladší",
        "Najstarší",
        "Kto točil",
        "Ten vľavo od toho, kto točil",
        "Ten vpravo od toho, kto točil",
        "Kto prišiel posledný",
      ],
    },
    {
      name: "Domáce práce",
      palette: 3,
      options: ["Riad", "Pranie", "Vysávanie", "Vyniesť smeti", "Poliať kvety", "Kúpeľňa"],
    },
  ],
  cs: [
    { name: "Ano, nebo ne", palette: 0, options: ["Ano", "Ne"] },
    {
      name: "Co k jídlu",
      palette: 2,
      options: ["Pizza", "Polévka", "Salát", "Knedlíky", "Rizoto", "Palačinky", "Těstoviny", "Něco nového"],
    },
    {
      name: "Kdo začíná",
      palette: 1,
      options: [
        "Nejmladší",
        "Nejstarší",
        "Kdo roztočil kolo",
        "Nalevo od toho, kdo točil",
        "Napravo od toho, kdo točil",
        "Kdo přišel poslední",
      ],
    },
    {
      name: "Domácí práce",
      palette: 3,
      options: ["Umýt nádobí", "Vyprat prádlo", "Vyluxovat", "Vynést odpadky", "Zalít květiny", "Uklidit koupelnu"],
    },
  ],
};

/** The index of the starter a wheel still is word for word, in any language; -1 once its name or an option's text
 *  was changed, or options were added or removed. */
export function starterOf(wheel) {
  for (const set of Object.values(STARTERS)) {
    const k = set.findIndex(
      (s) =>
        s.name === wheel.name &&
        s.options.length === wheel.options.length &&
        s.options.every((label, j) => wheel.options[j].label === label),
    );
    if (k >= 0) return k;
  }
  return -1;
}

/** Puts a starter wheel nobody changed into the words of `lang`, keeping its weights, its counts, the options taken
 *  out and the order drawn so far. Returns whether it changed; a wheel the person changed keeps its words. */
export function followLanguage(wheel, lang) {
  const k = starterOf(wheel);
  const s = k >= 0 ? (STARTERS[lang] || STARTERS.en)[k] : null;
  if (!s || (s.name === wheel.name && s.options.every((label, j) => wheel.options[j].label === label))) return false;
  const words = new Map(wheel.options.map((o, j) => [o.label, s.options[j]]));
  wheel.name = s.name;
  wheel.options.forEach((o, j) => {
    o.label = s.options[j];
  });
  const wins = Object.create(null);
  for (const [label, n] of Object.entries(wheel.wins || {})) if (words.has(label)) wins[words.get(label)] = n;
  wheel.wins = wins;
  wheel.drawn = (wheel.drawn || []).filter((label) => words.has(label)).map((label) => words.get(label));
  return true;
}

/** Puts a history entry of a starter wheel into the words of `lang`, as followLanguage does for the wheel, so one
 *  wheel never shows up under two names. Only an entry whose wheel name and result are a starter's own words follows,
 *  and only while none of `wheels` (the saved ones) carries that name with words the person changed: that wheel's
 *  entries keep their words with it. Returns whether the entry changed. */
export function followEntry(entry, lang, wheels) {
  if (!entry || entry.tool !== "wheel") return false;
  for (const set of Object.values(STARTERS)) {
    const k = set.findIndex((s) => s.name === entry.title);
    if (k < 0) continue;
    const j = set[k].options.indexOf(entry.text);
    if (j < 0 || wheels.some((w) => w.name === entry.title && starterOf(w) < 0)) return false;
    const s = (STARTERS[lang] || STARTERS.en)[k];
    if (s.name === entry.title && s.options[j] === entry.text) return false;
    entry.title = s.name;
    entry.text = s.options[j];
    return true;
  }
  return false;
}
