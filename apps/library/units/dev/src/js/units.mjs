// Every unit of the app: its symbol, its English, Slovak and Czech names, words people search for, and its factor to the
// category's base unit, written exactly (decimals and fractions, π where it belongs). Each unit names where its
// factor comes from (`src`, a key of SOURCES); where NIST Special Publication 811 prints the factor, `nist` holds the
// printed value and the unit it converts to, and `x` says the publication marks it exact. dev/check-logic.mjs checks
// every factor against those printed values.
//
// A unit is one of:
// - plain: value in base = value × f;
// - with an offset (temperatures): value in base = value × f + o;
// - inverse (fuel use, running pace): value in base = f ÷ value;
// - compound (5 ft 11 in, 7 lb 8 oz, 5:30 min/km): a plain or inverse unit written in two parts, `parts` giving each
//   part's symbol and its size in the unit, and `dec` the decimals of the second part.

import { evaluate } from "./exact.mjs";

/** The publications and definitions the factors come from (named in the exact-value sheet and in dev/README.md). */
export const SOURCES = {
  sp811: {
    en: "NIST Special Publication 811 (2008), Appendix B.8",
    sk: "NIST Special Publication 811 (2008), príloha B.8",
    cs: "NIST Special Publication 811 (2008), příloha B.8",
  },
  si: {
    en: "The International System of Units, SI Brochure (9th edition, 2019): units and prefixes",
    sk: "Medzinárodná sústava jednotiek, brožúra SI (9. vydanie, 2019), jednotky a predpony",
    cs: "Mezinárodní soustava jednotek, brožura SI (9. vydání, 2019), jednotky a předpony",
  },
  iec: {
    en: "Binary prefixes of IEC 80000-13, as listed by NIST (prefixes for binary multiples)",
    sk: "Binárne predpony podľa IEC 80000-13 v prehľade NIST",
    cs: "Binární předpony podle IEC 80000-13 v přehledu NIST",
  },
  hb44: {
    en: "NIST Handbook 44, Appendix C: general tables of units of measurement",
    sk: "NIST Handbook 44, príloha C, všeobecné tabuľky meracích jednotiek",
    cs: "NIST Handbook 44, příloha C, obecné tabulky měřicích jednotek",
  },
  uk: {
    en: "UK Weights and Measures Act 1985, Schedule 1: imperial units",
    sk: "Britský zákon o mierach a váhach z roku 1985, príloha 1, britské jednotky",
    cs: "Britský zákon o mírách a vahách z roku 1985, příloha 1, britské jednotky",
  },
  fda: {
    en: "US 21 CFR 101.9(b)(5)(viii): household measures on nutrition labels",
    sk: "Americký predpis 21 CFR 101.9(b)(5)(viii) o domácich mierach na etiketách potravín",
    cs: "Americký předpis 21 CFR 101.9(b)(5)(viii) o domácích mírách na etiketách potravin",
  },
  iau: {
    en: "IAU resolutions: the Julian year, the light-year and the parsec",
    sk: "Uznesenia IAU o juliánskom roku, svetelnom roku a parseku",
    cs: "Usnesení IAU o juliánském roce, světelném roce a parseku",
  },
  greg: {
    en: "The Gregorian calendar: 146 097 days in 400 years",
    sk: "Gregoriánsky kalendár má 146 097 dní za 400 rokov",
    cs: "Gregoriánský kalendář má 146 097 dní za 400 let",
  },
  cook: {
    en: "Kitchen measures in common use: the metric cup and spoons, the Australian tablespoon, the Japanese cup",
    sk: "Bežné kuchynské miery vrátane metrických, austrálskej lyžice a japonského hrnčeka",
    cs: "Běžné kuchyňské míry včetně metrických, australské lžíce a japonského hrnku",
  },
  def: {
    en: "Follows from the exact units it is made of",
    sk: "Odvodené z presných definícií zložiek tejto jednotky",
    cs: "Odvozeno z přesných definic částí této jednotky",
  },
};

/** Exact constants the factors are built from, in metres, kilograms, litres and joules. */
const CONSTANT_TEXT = [
  ["IN", "0.0254"], // the international inch (1959), SP 811 B.8: exact
  ["FT", "0.3048"],
  ["YD", "0.9144"],
  ["MI", "1609.344"],
  ["LB", "0.45359237"], // the international avoirdupois pound (1959): exact
  ["G0", "9.80665"], // standard acceleration of gravity: exact
  ["LBF", "LB*G0"],
  ["GAL", "IN*IN*IN*231000"], // the US gallon is 231 cubic inches: 3.785411784 litres
  ["IGAL", "4.54609"], // the imperial gallon in litres: exact
  ["CALIT", "4.1868"], // the International Table calorie in joules: exact
  ["BTU", "CALIT*LB*1000*5/9"], // the IT British thermal unit: 1055.05585262 joules
  ["C", "299792458"], // the speed of light in metres per second: exact
];

export const CONSTANTS = {};
for (const [name, text] of CONSTANT_TEXT) CONSTANTS[name] = evaluate(text, CONSTANTS);

const unit = (id, sym, en, sk, cs, f, more = {}) => ({ id, sym, en, sk, cs, f, ...more });

const RAW = [
  {
    id: "length",
    en: "Length",
    sk: "Dĺžka",
    cs: "Délka",
    pair: ["cm", "in"],
    units: [
      unit("km", "km", "Kilometre", "Kilometer", "Kilometr", "1000", {
        src: "si",
        c: 1,
        a: "kilometer kilometers kilometres kilometrov kilometry kilometrů",
      }),
      unit("m", "m", "Metre", "Meter", "Metr", "1", {
        src: "si",
        c: 1,
        a: "meter meters metres metre metrov metry metrů",
      }),
      unit("dm", "dm", "Decimetre", "Decimeter", "Decimetr", "0.1", { src: "si", a: "decimeter decimetrov" }),
      unit("cm", "cm", "Centimetre", "Centimeter", "Centimetr", "0.01", {
        src: "si",
        c: 1,
        a: "centimeter centimeters centimetrov centimetry centimetrů",
      }),
      unit("mm", "mm", "Millimetre", "Milimeter", "Milimetr", "0.001", {
        src: "si",
        c: 1,
        a: "millimeter millimeters milimetrov milimetry milimetrů",
      }),
      unit("um", "µm", "Micrometre", "Mikrometer", "Mikrometr", "1e-6", {
        src: "si",
        a: "micrometer micron mikron um",
      }),
      unit("nm", "nm", "Nanometre", "Nanometer", "Nanometr", "1e-9", { src: "si", a: "nanometer nanometrov" }),
      unit("ang", "Å", "Ångström", "Angström", "Ångström", "1e-10", {
        src: "sp811",
        nist: ["1.0 E-10", "m"],
        x: 1,
        a: "angstrom",
      }),
      unit("in", "in", "Inch", "Palec", "Palec", "IN", {
        src: "sp811",
        nist: ["2.54 E-02", "m"],
        x: 1,
        c: 1,
        a: 'inches inch palce palcov palca palců " ″',
      }),
      unit("ft", "ft", "Foot", "Stopa", "Stopa", "FT", {
        src: "sp811",
        nist: ["3.048 E-01", "m"],
        x: 1,
        c: 1,
        a: "feet stopy stop ′ '",
      }),
      unit("ftin", "ft + in", "Feet and inches", "Stopy a palce", "Stopy a palce", "FT", {
        src: "def",
        c: 1,
        parts: [
          ["ft", "1"],
          ["in", "1/12"],
        ],
        dec: 2,
        a: "height feet inches vyska stopy palce",
      }),
      unit("yd", "yd", "Yard", "Yard", "Yard", "YD", {
        src: "sp811",
        nist: ["9.144 E-01", "m"],
        x: 1,
        c: 1,
        a: "yards yardy yardov",
      }),
      unit("mi", "mi", "Mile", "Míľa", "Míle", "MI", {
        src: "sp811",
        nist: ["1.609 344 E+03", "m"],
        x: 1,
        c: 1,
        a: "miles mile mile mil",
      }),
      unit("nmi", "nmi", "Nautical mile", "Námorná míľa", "Námořní míle", "1852", {
        src: "sp811",
        nist: ["1.852 E+03", "m"],
        x: 1,
        a: "sea mile namorne mile námořních mil",
      }),
      unit("thou", "thou", "Thou (mil)", "Tisícina palca", "Tisícina palce", "IN/1000", {
        src: "def",
        a: "mil mils thou",
      }),
      unit("au", "au", "Astronomical unit", "Astronomická jednotka", "Astronomická jednotka", "149597870700", {
        src: "si",
        nist: ["1.495 979 E+11", "m"],
        a: "AU astronomicka jednotka",
      }),
      unit("ly", "ly", "Light-year", "Svetelný rok", "Světelný rok", "C*31557600", {
        src: "iau",
        nist: ["9.460 73 E+15", "m"],
        a: "light year lightyear svetelne roky",
      }),
      unit("pc", "pc", "Parsec", "Parsek", "Parsek", "149597870700*648000/PI", { src: "iau", a: "parsecs parseky" }),
    ],
  },
  {
    id: "mass",
    en: "Weight",
    sk: "Hmotnosť",
    cs: "Hmotnost",
    pair: ["kg", "lb"],
    units: [
      unit("t", "t", "Tonne", "Tona", "Tuna", "1000", {
        src: "sp811",
        nist: ["1.0 E+03", "kg"],
        x: 1,
        c: 1,
        a: "metric ton tonnes tony ton tuny tun",
      }),
      unit("q", "q", "Quintal", "Metrický cent", "Metrický cent", "100", {
        src: "def",
        a: "quintal metricky cent centov metrák metráky",
      }),
      unit("kg", "kg", "Kilogram", "Kilogram", "Kilogram", "1", {
        src: "si",
        c: 1,
        a: "kilo kilos kilogramy kilogramov kila kilogramů",
      }),
      unit("dag", "dag", "Decagram", "Dekagram", "Dekagram", "0.01", {
        src: "si",
        c: 1,
        a: "dekagram deka dkg dekagramy",
      }),
      unit("g", "g", "Gram", "Gram", "Gram", "0.001", { src: "si", c: 1, a: "grams gramy gramov gramů" }),
      unit("mg", "mg", "Milligram", "Miligram", "Miligram", "1e-6", { src: "si", c: 1, a: "milligram miligramy" }),
      unit("ug", "µg", "Microgram", "Mikrogram", "Mikrogram", "1e-9", { src: "si", a: "microgram mcg ug mikrogramy" }),
      unit("ct", "ct", "Carat", "Karát", "Karát", "0.0002", {
        src: "sp811",
        nist: ["2.0 E-01", "g"],
        x: 1,
        a: "carats karaty karat",
      }),
      unit("lb", "lb", "Pound", "Libra", "Libra", "LB", {
        src: "sp811",
        nist: ["4.535 924 E-01", "kg"],
        c: 1,
        a: "pounds lbs libry libier liber",
      }),
      unit("oz", "oz", "Ounce", "Unca", "Unce", "LB/16", {
        src: "sp811",
        nist: ["2.834 952 E+01", "g"],
        c: 1,
        a: "ounces unce uncí",
      }),
      unit("lboz", "lb + oz", "Pounds and ounces", "Libry a unce", "Libry a unce", "LB", {
        src: "def",
        c: 1,
        parts: [
          ["lb", "1"],
          ["oz", "1/16"],
        ],
        dec: 1,
        a: "pounds ounces baby birth weight libry unce",
      }),
      unit("st", "st", "Stone", "Stone", "Stone", "LB*14", { src: "uk", c: 1, a: "stones stone kamen" }),
      unit("stlb", "st + lb", "Stone and pounds", "Stone a libry", "Stone a libry", "LB*14", {
        src: "def",
        c: 1,
        parts: [
          ["st", "1"],
          ["lb", "1/14"],
        ],
        dec: 1,
        a: "stone pounds body weight vaha",
      }),
      unit("gr", "gr", "Grain", "Gran", "Grán", "LB/7000", {
        src: "sp811",
        nist: ["6.479 891 E+01", "mg"],
        x: 1,
        a: "grains grany",
      }),
      unit("ozt", "oz t", "Troy ounce", "Trójska unca", "Trojská unce", "LB/7000*480", {
        src: "sp811",
        nist: ["3.110 348 E+01", "g"],
        a: "troy ozt gold silver trojska zlato striebro stříbro",
      }),
      unit("tons", "ton US", "Short ton (US)", "Krátka tona (americká)", "Krátká tuna (americká)", "LB*2000", {
        src: "sp811",
        nist: ["9.071 847 E+02", "kg"],
        a: "short ton us ton kratka tona",
      }),
      unit("tonl", "ton UK", "Long ton (UK)", "Dlhá tona (britská)", "Dlouhá tuna (britská)", "LB*2240", {
        src: "sp811",
        nist: ["1.016 047 E+03", "kg"],
        a: "long ton imperial ton dlha tona",
      }),
    ],
  },
  {
    id: "temperature",
    en: "Temperature",
    sk: "Teplota",
    cs: "Teplota",
    signed: true,
    pair: ["c", "f"],
    units: [
      unit("c", "°C", "Degree Celsius", "Stupeň Celzia", "Stupeň Celsia", "1", {
        o: "273.15",
        src: "si",
        c: 1,
        a: "celsius centigrade C stupne celzia stupňů celsia",
      }),
      unit("f", "°F", "Degree Fahrenheit", "Stupeň Fahrenheita", "Stupeň Fahrenheita", "5/9", {
        o: "45967/180",
        src: "sp811",
        c: 1,
        a: "fahrenheit F stupne fahrenheita stupňů",
      }),
      unit("k", "K", "Kelvin", "Kelvin", "Kelvin", "1", { src: "si", c: 1, a: "kelvins kelviny kelvinov" }),
      unit("r", "°R", "Degree Rankine", "Stupeň Rankina", "Stupeň Rankina", "5/9", { src: "sp811", a: "rankine R" }),
    ],
  },
  {
    id: "volume",
    en: "Volume",
    sk: "Objem",
    cs: "Objem",
    pair: ["l", "galus"],
    units: [
      unit("m3", "m³", "Cubic metre", "Kubický meter", "Metr krychlový", "1000", {
        src: "si",
        c: 1,
        a: "cubic meter kubik kubicky meter kubikov m3 kubický metr kubíky kubíků metry krychlové",
      }),
      unit("hl", "hl", "Hectolitre", "Hektoliter", "Hektolitr", "100", { src: "si", a: "hectoliter hektolitre" }),
      unit("l", "l", "Litre", "Liter", "Litr", "1", {
        src: "sp811",
        nist: ["1.0 E-03", "m3"],
        x: 1,
        c: 1,
        a: "liter liters litres litre litre litrov L litry litrů",
      }),
      unit("dl", "dl", "Decilitre", "Deciliter", "Decilitr", "0.1", { src: "si", c: 1, a: "deciliter decilitre deci" }),
      unit("cl", "cl", "Centilitre", "Centiliter", "Centilitr", "0.01", { src: "si", a: "centiliter" }),
      unit("ml", "ml", "Millilitre", "Mililiter", "Mililitr", "0.001", {
        src: "si",
        c: 1,
        a: "milliliter milliliters mililitre mL mililitry mililitrů",
      }),
      unit("cm3", "cm³", "Cubic centimetre", "Kubický centimeter", "Centimetr krychlový", "0.001", {
        src: "si",
        a: "cc ccm cubic centimeter cm3 kubický centimetr",
      }),
      unit("in3", "in³", "Cubic inch", "Kubický palec", "Palec krychlový", "IN*IN*IN*1000", {
        src: "def",
        a: "cubic inches kubicke palce in3",
      }),
      unit("ft3", "ft³", "Cubic foot", "Kubická stopa", "Stopa krychlová", "FT*FT*FT*1000", {
        src: "def",
        c: 1,
        a: "cubic feet cu ft ft3",
      }),
      unit("yd3", "yd³", "Cubic yard", "Kubický yard", "Yard krychlový", "YD*YD*YD*1000", {
        src: "def",
        a: "cubic yards yd3",
      }),
      unit("galus", "gal US", "Gallon, US", "Galón, americký", "Americký galon", "GAL", {
        src: "sp811",
        nist: ["3.785 412 E+00", "l"],
        c: 1,
        a: "gallon gallons us gal galony americky",
      }),
      unit("qtus", "qt US", "Quart, US", "Kvart, americký", "Americký kvart", "GAL/4", {
        src: "sp811",
        nist: ["9.463 529 E-01", "l"],
        a: "quart quarts kvarty",
      }),
      unit("ptus", "pt US", "Pint, US", "Pinta, americká", "Americká pinta", "GAL/8", {
        src: "sp811",
        nist: ["4.731 765 E-01", "l"],
        c: 1,
        a: "pint pints pinty",
      }),
      unit("flozus", "fl oz US", "Fluid ounce, US", "Tekutá unca, americká", "Americká tekutá unce", "GAL/128", {
        src: "sp811",
        nist: ["2.957 353 E+01", "ml"],
        c: 1,
        a: "fluid ounce floz ounces tekuta unca",
      }),
      unit("bbl", "bbl", "Barrel of oil", "Barel ropy", "Barel ropy", "GAL*42", {
        src: "sp811",
        nist: ["1.589 873 E+02", "l"],
        a: "barrel oil petroleum barel barely",
      }),
      unit("galimp", "gal imp", "Gallon, imperial", "Galón, britský", "Britský galon", "IGAL", {
        src: "sp811",
        nist: ["4.546 09 E+00", "l"],
        x: 1,
        c: 1,
        a: "gallon imperial uk gal galony britsky",
      }),
      unit("qtimp", "qt imp", "Quart, imperial", "Kvart, britský", "Britský kvart", "IGAL/4", {
        src: "uk",
        a: "quart imperial uk",
      }),
      unit("ptimp", "pt imp", "Pint, imperial", "Pinta, britská", "Britská pinta", "IGAL/8", {
        src: "uk",
        c: 1,
        a: "pint imperial uk beer pivo pinty",
      }),
      unit("flozimp", "fl oz imp", "Fluid ounce, imperial", "Tekutá unca, britská", "Britská tekutá unce", "IGAL/160", {
        src: "sp811",
        nist: ["2.841 306 E+01", "ml"],
        a: "fluid ounce imperial uk floz",
      }),
    ],
  },
  {
    id: "cooking",
    en: "Cooking",
    sk: "Varenie",
    cs: "Vaření",
    pair: ["cupus", "ml"],
    units: [
      unit("ml", "ml", "Millilitre", "Mililiter", "Mililitr", "0.001", { src: "si", c: 1, a: "milliliter mL" }),
      unit("dl", "dl", "Decilitre", "Deciliter", "Decilitr", "0.1", { src: "si", c: 1, a: "deciliter deci" }),
      unit("l", "l", "Litre", "Liter", "Litr", "1", { src: "si", c: 1, a: "liter litre litrov L" }),
      unit("tsp", "tsp", "Teaspoon, metric", "Čajová lyžička, metrická", "Metrická čajová lžička", "0.005", {
        src: "cook",
        c: 1,
        a: "teaspoon teaspoons cajova lyzicka lyzicky lžičky lžiček",
      }),
      unit("dsp", "dsp", "Dessert spoon, metric", "Dezertná lyžica, metrická", "Metrická dezertní lžíce", "0.01", {
        src: "cook",
        a: "dessert spoon dessertspoon dezertna lyzica",
      }),
      unit("tbsp", "tbsp", "Tablespoon, metric", "Polievková lyžica, metrická", "Metrická polévková lžíce", "0.015", {
        src: "cook",
        c: 1,
        a: "tablespoon tablespoons polievkova lyzica lyzice lžic",
      }),
      unit(
        "tbspau",
        "tbsp AU",
        "Tablespoon, Australian",
        "Polievková lyžica, austrálska",
        "Australská polévková lžíce",
        "0.02",
        {
          src: "cook",
          a: "tablespoon australia australian australska",
        },
      ),
      unit("cup", "cup", "Cup, metric", "Hrnček, metrický", "Metrický hrnek", "0.25", {
        src: "cook",
        c: 1,
        a: "cup cups metric hrncek hrnceky salka hrnky hrnků hrníček šálek",
      }),
      unit("cupjp", "cup JP", "Cup, Japanese", "Hrnček, japonský", "Japonský hrnek", "0.2", {
        src: "cook",
        a: "japanese cup japan japonsky",
      }),
      unit("tspus", "tsp US", "Teaspoon, US", "Čajová lyžička, americká", "Americká čajová lžička", "GAL/768", {
        src: "sp811",
        nist: ["4.928 922 E+00", "ml"],
        c: 1,
        a: "teaspoon us american cajova lyzicka americka",
      }),
      unit(
        "tbspus",
        "tbsp US",
        "Tablespoon, US",
        "Polievková lyžica, americká",
        "Americká polévková lžíce",
        "GAL/256",
        {
          src: "sp811",
          nist: ["1.478 676 E+01", "ml"],
          c: 1,
          a: "tablespoon us american polievkova lyzica americka",
        },
      ),
      unit("flozus", "fl oz US", "Fluid ounce, US", "Tekutá unca, americká", "Americká tekutá unce", "GAL/128", {
        src: "sp811",
        nist: ["2.957 353 E+01", "ml"],
        c: 1,
        a: "fluid ounce us floz",
      }),
      unit("cupus", "cup US", "Cup, US", "Hrnček, americký", "Americký hrnek", "GAL/16", {
        src: "sp811",
        nist: ["2.365 882 E+02", "ml"],
        c: 1,
        a: "cup cups us american hrncek americky hrnky hrnků hrníček šálek",
      }),
      unit(
        "cuplabel",
        "cup US label",
        "Cup, US nutrition label",
        "Hrnček, z amerických etikiet",
        "Americký hrnek z etikety",
        "0.24",
        {
          src: "fda",
          a: "legal cup label nutrition etiketa",
        },
      ),
      unit("ptus", "pt US", "Pint, US", "Pinta, americká", "Americká pinta", "GAL/8", {
        src: "sp811",
        nist: ["4.731 765 E-01", "l"],
        a: "pint us",
      }),
      unit("qtus", "qt US", "Quart, US", "Kvart, americký", "Americký kvart", "GAL/4", {
        src: "sp811",
        nist: ["9.463 529 E-01", "l"],
        a: "quart us",
      }),
      unit("tspimp", "tsp imp", "Teaspoon, imperial", "Čajová lyžička, britská", "Britská čajová lžička", "IGAL/768", {
        src: "uk",
        a: "teaspoon imperial uk british britska",
      }),
      unit(
        "tbspimp",
        "tbsp imp",
        "Tablespoon, imperial",
        "Polievková lyžica, britská",
        "Britská polévková lžíce",
        "IGAL/256",
        {
          src: "uk",
          a: "tablespoon imperial uk british britska",
        },
      ),
      unit("flozimp", "fl oz imp", "Fluid ounce, imperial", "Tekutá unca, britská", "Britská tekutá unce", "IGAL/160", {
        src: "sp811",
        nist: ["2.841 306 E+01", "ml"],
        a: "fluid ounce imperial uk",
      }),
      unit("cupimp", "cup imp", "Cup, imperial", "Hrnček, britský", "Britský hrnek", "IGAL/16", {
        src: "uk",
        a: "cup imperial uk british britsky hrnky hrnků hrníček šálek",
      }),
      unit("ptimp", "pt imp", "Pint, imperial", "Pinta, britská", "Britská pinta", "IGAL/8", {
        src: "uk",
        a: "pint imperial uk",
      }),
    ],
  },
  {
    id: "area",
    en: "Area",
    sk: "Plocha",
    cs: "Plocha",
    pair: ["m2", "ft2"],
    units: [
      unit("km2", "km²", "Square kilometre", "Štvorcový kilometer", "Kilometr čtvereční", "1e6", {
        src: "si",
        c: 1,
        a: "square kilometer km2 stvorcovy",
      }),
      unit("ha", "ha", "Hectare", "Hektár", "Hektar", "1e4", {
        src: "sp811",
        nist: ["1.0 E+04", "m2"],
        x: 1,
        c: 1,
        a: "hectares hektare hektarov hektary hektarů",
      }),
      unit("a", "a", "Are", "Ár", "Ar", "100", { src: "si", c: 1, a: "ares ar ary arov" }),
      unit("m2", "m²", "Square metre", "Štvorcový meter", "Metr čtvereční", "1", {
        src: "si",
        c: 1,
        a: "square meter m2 sqm stvorcovy meter metry čtvereční metrů čtverečních",
      }),
      unit("cm2", "cm²", "Square centimetre", "Štvorcový centimeter", "Centimetr čtvereční", "1e-4", {
        src: "si",
        a: "square centimeter cm2",
      }),
      unit("mm2", "mm²", "Square millimetre", "Štvorcový milimeter", "Milimetr čtvereční", "1e-6", {
        src: "si",
        a: "square millimeter mm2",
      }),
      unit("in2", "in²", "Square inch", "Štvorcový palec", "Palec čtvereční", "IN*IN", {
        src: "def",
        a: "square inches sq in in2",
      }),
      unit("ft2", "ft²", "Square foot", "Štvorcová stopa", "Stopa čtvereční", "FT*FT", {
        src: "def",
        c: 1,
        a: "square feet sq ft sqft ft2",
      }),
      unit("yd2", "yd²", "Square yard", "Štvorcový yard", "Yard čtvereční", "YD*YD", {
        src: "def",
        a: "square yards sq yd yd2",
      }),
      unit("acre", "ac", "Acre", "Aker", "Akr", "FT*FT*43560", { src: "hb44", c: 1, a: "acres akre akrov" }),
      unit("mi2", "mi²", "Square mile", "Štvorcová míľa", "Míle čtvereční", "MI*MI", {
        src: "def",
        c: 1,
        a: "square miles sq mi mi2",
      }),
    ],
  },
  {
    id: "speed",
    en: "Speed",
    sk: "Rýchlosť",
    cs: "Rychlost",
    pair: ["kmh", "mph"],
    units: [
      unit("ms", "m/s", "Metre per second", "Meter za sekundu", "Metr za sekundu", "1", {
        src: "si",
        c: 1,
        a: "meters per second mps",
      }),
      unit("kmh", "km/h", "Kilometre per hour", "Kilometer za hodinu", "Kilometr za hodinu", "1000/3600", {
        src: "sp811",
        nist: ["2.777 778 E-01", "ms"],
        c: 1,
        a: "kph kmh kilometers per hour",
      }),
      unit("mph", "mph", "Mile per hour", "Míľa za hodinu", "Míle za hodinu", "MI/3600", {
        src: "sp811",
        nist: ["4.4704 E-01", "ms"],
        x: 1,
        c: 1,
        a: "miles per hour mi/h",
      }),
      unit("kn", "kn", "Knot", "Uzol", "Uzel", "1852/3600", {
        src: "sp811",
        nist: ["5.144 444 E-01", "ms"],
        c: 1,
        a: "knots kt uzly uzlov",
      }),
      unit("fts", "ft/s", "Foot per second", "Stopa za sekundu", "Stopa za sekundu", "FT", {
        src: "sp811",
        nist: ["3.048 E-01", "ms"],
        x: 1,
        a: "feet per second fps",
      }),
      unit("pacekm", "min/km", "Pace per kilometre", "Tempo na kilometer", "Tempo na kilometr", "1000/60", {
        src: "def",
        inv: 1,
        c: 1,
        parts: [
          ["min", "1"],
          ["s", "1/60"],
        ],
        clock: 1,
        dec: 0,
        a: "pace running min/km tempo beh běžecké",
      }),
      unit("pacemi", "min/mi", "Pace per mile", "Tempo na míľu", "Tempo na míli", "MI/60", {
        src: "def",
        inv: 1,
        c: 1,
        parts: [
          ["min", "1"],
          ["s", "1/60"],
        ],
        clock: 1,
        dec: 0,
        a: "pace running min/mile tempo beh běžecké",
      }),
      unit("c", "c", "Speed of light", "Rýchlosť svetla", "Rychlost světla", "C", {
        src: "si",
        a: "light speed rychlost svetla",
      }),
    ],
  },
  {
    id: "time",
    en: "Time",
    sk: "Čas",
    cs: "Čas",
    pair: ["h", "min"],
    units: [
      unit("ns", "ns", "Nanosecond", "Nanosekunda", "Nanosekunda", "1e-9", { src: "si", a: "nanoseconds nanosekundy" }),
      unit("us", "µs", "Microsecond", "Mikrosekunda", "Mikrosekunda", "1e-6", {
        src: "si",
        a: "microseconds us mikrosekundy",
      }),
      unit("ms", "ms", "Millisecond", "Milisekunda", "Milisekunda", "0.001", {
        src: "si",
        c: 1,
        a: "milliseconds milisekundy",
      }),
      unit("s", "s", "Second", "Sekunda", "Sekunda", "1", {
        src: "si",
        c: 1,
        a: "seconds sec sekundy sekund vteřina vteřiny vteřin",
      }),
      unit("min", "min", "Minute", "Minúta", "Minuta", "60", { src: "si", c: 1, a: "minutes minuty minut" }),
      unit("h", "h", "Hour", "Hodina", "Hodina", "3600", {
        src: "sp811",
        nist: ["3.6 E+03", "s"],
        x: 1,
        c: 1,
        a: "hours hr hodiny hodin",
      }),
      unit("hmin", "h + min", "Hours and minutes", "Hodiny a minúty", "Hodiny a minuty", "3600", {
        src: "def",
        c: 1,
        parts: [
          ["h", "1"],
          ["min", "1/60"],
        ],
        dec: 1,
        a: "hours minutes hodiny minuty",
      }),
      unit("d", "d", "Day", "Deň", "Den", "86400", {
        src: "sp811",
        nist: ["8.64 E+04", "s"],
        x: 1,
        c: 1,
        a: "days dni den dny dnů",
      }),
      unit("wk", "wk", "Week", "Týždeň", "Týden", "604800", {
        src: "def",
        c: 1,
        a: "weeks tyzdne tyzdnov týdny týdnů",
      }),
      unit("mo", "mo", "Month, average", "Mesiac, priemerný", "Průměrný měsíc", "2629746", {
        src: "greg",
        c: 1,
        a: "months mesiace mesiacov měsíce měsíců",
      }),
      unit("yr", "yr", "Year of 365 days", "Rok s 365 dňami", "Rok s 365 dny", "31536000", {
        src: "sp811",
        nist: ["3.1536 E+07", "s"],
        x: 1,
        c: 1,
        a: "year years roky rokov let",
      }),
      unit("yrg", "yr avg", "Year, average", "Rok, priemerný", "Průměrný rok", "31556952", {
        src: "greg",
        a: "gregorian year average rok",
      }),
    ],
  },
  {
    id: "fuel",
    en: "Fuel use",
    sk: "Spotreba paliva",
    cs: "Spotřeba paliva",
    pair: ["l100", "mpgus"],
    units: [
      unit("l100", "l/100 km", "Litres per 100 km", "Litre na 100 km", "Litry na 100 km", "100", {
        src: "def",
        inv: 1,
        c: 1,
        a: "l/100km consumption spotreba litre na sto",
      }),
      unit("kml", "km/l", "Kilometres per litre", "Kilometre na liter", "Kilometry na litr", "1", {
        src: "def",
        c: 1,
        a: "kmpl km/l",
      }),
      unit(
        "mpgus",
        "mpg US",
        "Miles per gallon, US",
        "Míle na galón, americký",
        "Míle na americký galon",
        "MI/1000/GAL",
        {
          src: "sp811",
          nist: ["4.251 437 E-01", "kml"],
          c: 1,
          a: "mpg miles per gallon us american",
        },
      ),
      unit(
        "mpgimp",
        "mpg imp",
        "Miles per gallon, imperial",
        "Míle na galón, britský",
        "Míle na britský galon",
        "MI/1000/IGAL",
        {
          src: "def",
          c: 1,
          a: "mpg miles per gallon imperial uk british",
        },
      ),
      unit(
        "g100us",
        "gal/100 mi",
        "US gallons per 100 miles",
        "Americké galóny na 100 míľ",
        "Americké galony na 100 mil",
        "MI/10/GAL",
        {
          src: "def",
          inv: 1,
          a: "gallons per 100 miles",
        },
      ),
    ],
  },
  {
    id: "data",
    en: "Data size",
    sk: "Veľkosť dát",
    cs: "Velikost dat",
    pair: ["gb", "gib"],
    units: [
      unit("bit", "bit", "Bit", "Bit", "Bit", "1/8", { src: "iec", c: 1, a: "bits bity bitov" }),
      unit("b", "B", "Byte", "Bajt", "Bajt", "1", { src: "iec", c: 1, a: "bytes bajty bajtov" }),
      unit("kb", "kB", "Kilobyte", "Kilobajt", "Kilobajt", "1000", { src: "si", c: 1, a: "kilobytes kilobajty KB" }),
      unit("mb", "MB", "Megabyte", "Megabajt", "Megabajt", "1e6", { src: "si", c: 1, a: "megabytes megabajty mega" }),
      unit("gb", "GB", "Gigabyte", "Gigabajt", "Gigabajt", "1e9", {
        src: "si",
        c: 1,
        a: "gigabytes gigabajty giga gigas",
      }),
      unit("tb", "TB", "Terabyte", "Terabajt", "Terabajt", "1e12", { src: "si", c: 1, a: "terabytes terabajty tera" }),
      unit("pb", "PB", "Petabyte", "Petabajt", "Petabajt", "1e15", { src: "si", a: "petabytes petabajty" }),
      unit("kib", "KiB", "Kibibyte", "Kibibajt", "Kibibajt", "1024", { src: "iec", c: 1, a: "kibibytes binary kib" }),
      unit("mib", "MiB", "Mebibyte", "Mebibajt", "Mebibajt", "1048576", {
        src: "iec",
        c: 1,
        a: "mebibytes binary mib",
      }),
      unit("gib", "GiB", "Gibibyte", "Gibibajt", "Gibibajt", "1073741824", {
        src: "iec",
        c: 1,
        a: "gibibytes binary gib",
      }),
      unit("tib", "TiB", "Tebibyte", "Tebibajt", "Tebibajt", "1099511627776", {
        src: "iec",
        c: 1,
        a: "tebibytes binary tib",
      }),
      unit("pib", "PiB", "Pebibyte", "Pebibajt", "Pebibajt", "1125899906842624", {
        src: "iec",
        a: "pebibytes binary pib",
      }),
      unit("kbit", "kbit", "Kilobit", "Kilobit", "Kilobit", "125", { src: "si", a: "kilobits kb kilobity" }),
      unit("mbit", "Mbit", "Megabit", "Megabit", "Megabit", "125000", { src: "si", a: "megabits mb megabity" }),
      unit("gbit", "Gbit", "Gigabit", "Gigabit", "Gigabit", "125000000", { src: "si", a: "gigabits gb gigabity" }),
    ],
  },
  {
    id: "datarate",
    en: "Data rate",
    sk: "Rýchlosť prenosu",
    cs: "Rychlost přenosu",
    pair: ["mbps", "mbyps"],
    units: [
      unit("bps", "bit/s", "Bit per second", "Bit za sekundu", "Bit za sekundu", "1", {
        src: "si",
        c: 1,
        a: "bps bits per second",
      }),
      unit("kbps", "kbit/s", "Kilobit per second", "Kilobit za sekundu", "Kilobit za sekundu", "1000", {
        src: "si",
        c: 1,
        a: "kbps kilobits",
      }),
      unit("mbps", "Mbit/s", "Megabit per second", "Megabit za sekundu", "Megabit za sekundu", "1e6", {
        src: "si",
        c: 1,
        a: "mbps megabits internet speed rychlost internetu",
      }),
      unit("gbps", "Gbit/s", "Gigabit per second", "Gigabit za sekundu", "Gigabit za sekundu", "1e9", {
        src: "si",
        c: 1,
        a: "gbps gigabits",
      }),
      unit("byps", "B/s", "Byte per second", "Bajt za sekundu", "Bajt za sekundu", "8", {
        src: "iec",
        a: "bytes per second",
      }),
      unit("kbyps", "kB/s", "Kilobyte per second", "Kilobajt za sekundu", "Kilobajt za sekundu", "8000", {
        src: "si",
        c: 1,
        a: "kilobytes per second",
      }),
      unit("mbyps", "MB/s", "Megabyte per second", "Megabajt za sekundu", "Megabajt za sekundu", "8e6", {
        src: "si",
        c: 1,
        a: "megabytes per second download",
      }),
      unit("gbyps", "GB/s", "Gigabyte per second", "Gigabajt za sekundu", "Gigabajt za sekundu", "8e9", {
        src: "si",
        a: "gigabytes per second",
      }),
      unit("kibyps", "KiB/s", "Kibibyte per second", "Kibibajt za sekundu", "Kibibajt za sekundu", "8192", {
        src: "iec",
        a: "kibibytes per second",
      }),
      unit("mibyps", "MiB/s", "Mebibyte per second", "Mebibajt za sekundu", "Mebibajt za sekundu", "8388608", {
        src: "iec",
        c: 1,
        a: "mebibytes per second",
      }),
      unit("gibyps", "GiB/s", "Gibibyte per second", "Gibibajt za sekundu", "Gibibajt za sekundu", "8589934592", {
        src: "iec",
        a: "gibibytes per second",
      }),
    ],
  },
  {
    id: "energy",
    en: "Energy",
    sk: "Energia",
    cs: "Energie",
    pair: ["kcal", "kj"],
    units: [
      unit("j", "J", "Joule", "Joule", "Joule", "1", { src: "si", c: 1, a: "joules jouly" }),
      unit("kj", "kJ", "Kilojoule", "Kilojoule", "Kilojoule", "1000", { src: "si", c: 1, a: "kilojoules kilojouly" }),
      unit("mj", "MJ", "Megajoule", "Megajoule", "Megajoule", "1e6", { src: "si", a: "megajoules" }),
      unit("gj", "GJ", "Gigajoule", "Gigajoule", "Gigajoule", "1e9", { src: "si", a: "gigajoules" }),
      unit("wh", "Wh", "Watt-hour", "Watthodina", "Watthodina", "3600", {
        src: "sp811",
        nist: ["3.6 E+03", "j"],
        x: 1,
        c: 1,
        a: "watt hour",
      }),
      unit("kwh", "kWh", "Kilowatt-hour", "Kilowatthodina", "Kilowatthodina", "3.6e6", {
        src: "sp811",
        nist: ["3.6 E+06", "j"],
        x: 1,
        c: 1,
        a: "kilowatt hour electricity elektrina elektřina",
      }),
      unit("mwh", "MWh", "Megawatt-hour", "Megawatthodina", "Megawatthodina", "3.6e9", {
        src: "def",
        a: "megawatt hour",
      }),
      unit("cal", "cal", "Calorie", "Kalória", "Kalorie", "4.184", {
        src: "sp811",
        nist: ["4.184 E+00", "j"],
        x: 1,
        c: 1,
        a: "calorie calories thermochemical kalorie",
      }),
      unit("kcal", "kcal", "Kilocalorie (food)", "Kilokalória (v potravinách)", "Kilokalorie (v potravinách)", "4184", {
        src: "sp811",
        nist: ["4.184 E+03", "j"],
        x: 1,
        c: 1,
        a: "kilocalorie food calories kalorie kilokalorie Cal",
      }),
      unit("calit", "cal IT", "Calorie, IT", "Kalória, medzinárodná", "Mezinárodní kalorie", "CALIT", {
        src: "sp811",
        nist: ["4.1868 E+00", "j"],
        x: 1,
        a: "international table calorie",
      }),
      unit(
        "kcalit",
        "kcal IT",
        "Kilocalorie, IT",
        "Kilokalória, medzinárodná",
        "Mezinárodní kilokalorie",
        "CALIT*1000",
        {
          src: "sp811",
          nist: ["4.1868 E+03", "j"],
          x: 1,
          a: "international table kilocalorie",
        },
      ),
      unit("btu", "BTU", "British thermal unit", "Britská tepelná jednotka", "Britská tepelná jednotka", "BTU", {
        src: "sp811",
        nist: ["1.055 056 E+03", "j"],
        c: 1,
        a: "btu british thermal unit",
      }),
      unit("thm", "thm", "Therm (US)", "Therm (americký)", "Americký therm", "105480400", {
        src: "sp811",
        nist: ["1.054 804 E+08", "j"],
        x: 1,
        a: "therm therms gas plyn",
      }),
      unit("ev", "eV", "Electronvolt", "Elektrónvolt", "Elektronvolt", "1.602176634e-19", {
        src: "si",
        nist: ["1.602 177 E-19", "j"],
        a: "electron volt elektronvolt",
      }),
      unit("erg", "erg", "Erg", "Erg", "Erg", "1e-7", { src: "sp811", nist: ["1.0 E-07", "j"], x: 1, a: "ergs" }),
      unit("ftlbf", "ft·lbf", "Foot-pound", "Stopa-libra", "Stopa-libra", "FT*LBF", {
        src: "sp811",
        nist: ["1.355 818 E+00", "j"],
        a: "foot pound force ft lbf",
      }),
      unit("tnt", "t TNT", "Ton of TNT", "Tona TNT", "Tuna TNT", "4.184e9", {
        src: "sp811",
        nist: ["4.184 E+09", "j"],
        x: 1,
        a: "tnt explosive",
      }),
    ],
  },
  {
    id: "power",
    en: "Power",
    sk: "Výkon",
    cs: "Výkon",
    pair: ["kw", "hp"],
    units: [
      unit("mw", "mW", "Milliwatt", "Miliwatt", "Miliwatt", "0.001", { src: "si", a: "milliwatts" }),
      unit("w", "W", "Watt", "Watt", "Watt", "1", { src: "si", c: 1, a: "watts watty wattov" }),
      unit("kw", "kW", "Kilowatt", "Kilowatt", "Kilowatt", "1000", { src: "si", c: 1, a: "kilowatts kilowatty" }),
      unit("mwatt", "MW", "Megawatt", "Megawatt", "Megawatt", "1e6", { src: "si", a: "megawatts megawatty" }),
      unit("hp", "hp", "Horsepower, mechanical", "Konská sila, mechanická", "Mechanická koňská síla", "FT*LBF*550", {
        src: "sp811",
        nist: ["7.456 999 E+02", "w"],
        c: 1,
        a: "horsepower bhp konska sila konske sily koně koní koňských sil",
      }),
      unit("ps", "PS", "Horsepower, metric", "Konská sila, metrická", "Metrická koňská síla", "G0*75", {
        src: "sp811",
        nist: ["7.354 988 E+02", "w"],
        c: 1,
        a: "metric horsepower cv ch k konska sila konske sily koně koní koňských sil",
      }),
      unit("hpe", "hp(E)", "Horsepower, electric", "Konská sila, elektrická", "Elektrická koňská síla", "746", {
        src: "sp811",
        nist: ["7.46 E+02", "w"],
        x: 1,
        a: "electric horsepower",
      }),
      unit("btuh", "BTU/h", "BTU per hour", "BTU za hodinu", "BTU za hodinu", "BTU/3600", {
        src: "def",
        c: 1,
        a: "btu per hour air conditioning klimatizacia klimatizace",
      }),
      unit("tr", "TR", "Ton of refrigeration", "Chladiaca tona", "Chladicí tuna", "BTU*12000/3600", {
        src: "sp811",
        nist: ["3.516 853 E+03", "w"],
        a: "refrigeration ton cooling chladenie",
      }),
      unit(
        "kcalh",
        "kcal/h",
        "Kilocalorie per hour",
        "Kilokalória za hodinu",
        "Kilokalorie za hodinu",
        "CALIT*1000/3600",
        {
          src: "def",
          a: "kilocalories per hour heating kurenie topení",
        },
      ),
      unit(
        "ftlbfs",
        "ft·lbf/s",
        "Foot-pound per second",
        "Stopa-libra za sekundu",
        "Stopa-libra za sekundu",
        "FT*LBF",
        {
          src: "sp811",
          nist: ["1.355 818 E+00", "w"],
          a: "foot pound per second",
        },
      ),
    ],
  },
  {
    id: "pressure",
    en: "Pressure",
    sk: "Tlak",
    cs: "Tlak",
    pair: ["bar", "psi"],
    units: [
      unit("pa", "Pa", "Pascal", "Pascal", "Pascal", "1", { src: "si", c: 1, a: "pascals pascaly" }),
      unit("hpa", "hPa", "Hectopascal", "Hektopascal", "Hektopascal", "100", {
        src: "si",
        c: 1,
        a: "hectopascal weather pocasie počasí",
      }),
      unit("kpa", "kPa", "Kilopascal", "Kilopascal", "Kilopascal", "1000", { src: "si", c: 1, a: "kilopascal" }),
      unit("mpa", "MPa", "Megapascal", "Megapascal", "Megapascal", "1e6", { src: "si", a: "megapascal" }),
      unit("bar", "bar", "Bar", "Bar", "Bar", "1e5", { src: "si", c: 1, a: "bars bary tyres pneumatiky" }),
      unit("mbar", "mbar", "Millibar", "Milibar", "Milibar", "100", { src: "si", a: "millibar milibary" }),
      unit("atm", "atm", "Standard atmosphere", "Fyzikálna atmosféra", "Fyzikální atmosféra", "101325", {
        src: "sp811",
        nist: ["1.013 25 E+05", "pa"],
        x: 1,
        c: 1,
        a: "atmosphere atmosfera",
      }),
      unit("at", "at", "Technical atmosphere", "Technická atmosféra", "Technická atmosféra", "98066.5", {
        src: "sp811",
        nist: ["9.806 65 E+04", "pa"],
        x: 1,
        a: "technical atmosphere kgf/cm2",
      }),
      unit(
        "psi",
        "psi",
        "Pound per square inch",
        "Libra na štvorcový palec",
        "Libra síly na čtvereční palec",
        "LBF/IN/IN",
        {
          src: "sp811",
          nist: ["6.894 757 E+03", "pa"],
          c: 1,
          a: "psi pounds per square inch tyres pneumatiky",
        },
      ),
      unit(
        "mmhg",
        "mmHg",
        "Millimetre of mercury",
        "Milimeter ortuťového stĺpca",
        "Milimetr rtuťového sloupce",
        "13595.1*G0/1000",
        {
          src: "sp811",
          nist: ["1.333 224 E+02", "pa"],
          c: 1,
          a: "mercury blood pressure tlak krvi ortut krevní tlak rtuť",
        },
      ),
      unit("inhg", "inHg", "Inch of mercury", "Palec ortuťového stĺpca", "Palec rtuťového sloupce", "13595.1*G0*IN", {
        src: "sp811",
        nist: ["3.386 389 E+03", "pa"],
        a: "inch mercury barometer",
      }),
      unit("torr", "Torr", "Torr", "Torr", "Torr", "101325/760", {
        src: "sp811",
        nist: ["1.333 224 E+02", "pa"],
        a: "torr",
      }),
      unit(
        "cmh2o",
        "cmH₂O",
        "Centimetre of water",
        "Centimeter vodného stĺpca",
        "Centimetr vodního sloupce",
        "98.0665",
        {
          src: "sp811",
          nist: ["9.806 65 E+01", "pa"],
          x: 1,
          a: "centimeter water cmh2o voda",
        },
      ),
      unit("inh2o", "inH₂O", "Inch of water", "Palec vodného stĺpca", "Palec vodního sloupce", "G0*1000*IN", {
        src: "sp811",
        nist: ["2.490 889 E+02", "pa"],
        a: "inch water inh2o",
      }),
    ],
  },
  {
    id: "angle",
    en: "Angle",
    sk: "Uhol",
    cs: "Úhel",
    signed: true,
    pair: ["deg", "rad"],
    units: [
      unit("turn", "turn", "Turn", "Otáčka", "Otáčka", "360", {
        src: "sp811",
        nist: ["6.283 185 E+00", "rad"],
        c: 1,
        a: "revolution turns full circle otacka kruh",
      }),
      unit("deg", "°", "Degree", "Stupeň", "Stupeň", "1", {
        src: "sp811",
        nist: ["1.745 329 E-02", "rad"],
        c: 1,
        a: "degrees deg stupne stupnov stupňů",
      }),
      unit("arcmin", "′", "Minute of arc", "Uhlová minúta", "Úhlová minuta", "1/60", {
        src: "sp811",
        nist: ["2.908 882 E-04", "rad"],
        c: 1,
        a: "arcminute arc minute minuta",
      }),
      unit("arcsec", "″", "Second of arc", "Uhlová sekunda", "Úhlová vteřina", "1/3600", {
        src: "sp811",
        nist: ["4.848 137 E-06", "rad"],
        c: 1,
        a: "arcsecond arc second sekunda úhlová sekunda",
      }),
      unit("rad", "rad", "Radian", "Radián", "Radián", "180/PI", { src: "si", c: 1, a: "radians radiany" }),
      unit("mrad", "mrad", "Milliradian", "Miliradián", "Miliradián", "180/1000/PI", {
        src: "si",
        a: "milliradian mil",
      }),
      unit("gon", "gon", "Gradian", "Grad", "Gradián", "0.9", {
        src: "sp811",
        nist: ["9.0 E-01", "deg"],
        x: 1,
        c: 1,
        a: "gradian grade grads gon grady",
      }),
      unit("mil", "mil", "Mil (6400 a turn)", "Dielec (6400 na otáčku)", "Dílec (6 400 na otáčku)", "360/6400", {
        src: "sp811",
        nist: ["5.625 E-02", "deg"],
        x: 1,
        a: "nato mil dielec dielce",
      }),
    ],
  },
  {
    id: "force",
    en: "Force",
    sk: "Sila",
    cs: "Síla",
    pair: ["n", "lbf"],
    units: [
      unit("n", "N", "Newton", "Newton", "Newton", "1", { src: "si", c: 1, a: "newtons newtony" }),
      unit("kn", "kN", "Kilonewton", "Kilonewton", "Kilonewton", "1000", { src: "si", c: 1, a: "kilonewtons" }),
      unit("kgf", "kgf", "Kilogram-force", "Kilopond", "Kilopond", "G0", {
        src: "sp811",
        nist: ["9.806 65 E+00", "n"],
        x: 1,
        c: 1,
        a: "kilogram force kp kilopond",
      }),
      unit("lbf", "lbf", "Pound-force", "Libra sily", "Libra síly", "LBF", {
        src: "sp811",
        nist: ["4.448 222 E+00", "n"],
        c: 1,
        a: "pound force libra sily",
      }),
      unit("dyn", "dyn", "Dyne", "Dyn", "Dyn", "1e-5", {
        src: "sp811",
        nist: ["1.0 E-05", "n"],
        x: 1,
        a: "dyne dynes",
      }),
    ],
  },
  {
    id: "torque",
    en: "Torque",
    sk: "Krútiaci moment",
    cs: "Točivý moment",
    pair: ["nm", "lbfft"],
    units: [
      unit("nm", "N·m", "Newton-metre", "Newtonmeter", "Newtonmetr", "1", {
        src: "si",
        c: 1,
        a: "newton meter nm newtonmetre",
      }),
      unit("ncm", "N·cm", "Newton-centimetre", "Newtoncentimeter", "Newtoncentimetr", "0.01", {
        src: "si",
        a: "newton centimeter ncm",
      }),
      unit("knm", "kN·m", "Kilonewton-metre", "Kilonewtonmeter", "Kilonewtonmetr", "1000", {
        src: "si",
        a: "kilonewton meter knm",
      }),
      unit("kgfm", "kgf·m", "Kilogram-force metre", "Kilopondmeter", "Kilopondmetr", "G0", {
        src: "sp811",
        nist: ["9.806 65 E+00", "nm"],
        x: 1,
        c: 1,
        a: "kilogram force meter kpm",
      }),
      unit("lbfft", "lbf·ft", "Pound-foot", "Libra-stopa", "Libra-stopa", "LBF*FT", {
        src: "sp811",
        nist: ["1.355 818 E+00", "nm"],
        c: 1,
        a: "pound foot foot pound lb ft torque krouticí moment",
      }),
      unit("lbfin", "lbf·in", "Pound-inch", "Libra-palec", "Libra-palec", "LBF*IN", {
        src: "sp811",
        nist: ["1.129 848 E-01", "nm"],
        c: 1,
        a: "pound inch lb in",
      }),
    ],
  },
  {
    id: "frequency",
    en: "Frequency",
    sk: "Frekvencia",
    cs: "Frekvence",
    pair: ["rpm", "hz"],
    units: [
      unit("hz", "Hz", "Hertz", "Hertz", "Hertz", "1", { src: "si", c: 1, a: "hertz herty kmitočet" }),
      unit("khz", "kHz", "Kilohertz", "Kilohertz", "Kilohertz", "1000", { src: "si", c: 1, a: "kilohertz" }),
      unit("mhz", "MHz", "Megahertz", "Megahertz", "Megahertz", "1e6", { src: "si", c: 1, a: "megahertz" }),
      unit("ghz", "GHz", "Gigahertz", "Gigahertz", "Gigahertz", "1e9", { src: "si", c: 1, a: "gigahertz" }),
      unit("rpm", "rpm", "Revolutions per minute", "Otáčky za minútu", "Otáčky za minutu", "1/60", {
        src: "def",
        c: 1,
        a: "rpm revolutions per minute bpm beats otacky",
      }),
      unit("rads", "rad/s", "Radian per second", "Radián za sekundu", "Radián za sekundu", "1/2/PI", {
        src: "si",
        a: "angular velocity radians per second",
      }),
    ],
  },
];

/** The categories, each with its units ready to compute: `F` (and `O`, `R` for each part) evaluated exactly. */
export const CATEGORIES = RAW.map((cat) => ({
  ...cat,
  signed: Boolean(cat.signed),
  units: cat.units.map((u) => ({
    ...u,
    cat: cat.id,
    F: evaluate(u.f, CONSTANTS),
    O: u.o ? evaluate(u.o, CONSTANTS) : null,
    inv: Boolean(u.inv),
    common: Boolean(u.c),
    parts: u.parts ? u.parts.map(([sym, size]) => ({ sym, size: evaluate(size, CONSTANTS) })) : null,
  })),
}));

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export function category(id) {
  return BY_ID.get(id) || null;
}

export function unitOf(catId, unitId) {
  const cat = BY_ID.get(catId);
  return (cat && cat.units.find((u) => u.id === unitId)) || null;
}

/** Unknown languages fall back to English, as the screen texts do. */
export const unitName = (u, lang) => (lang === "sk" || lang === "cs" ? u[lang] : u.en);
export const categoryName = (c, lang) => (lang === "sk" || lang === "cs" ? c[lang] : c.en);
