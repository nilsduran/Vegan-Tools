import { describe, expect, it } from "vitest";
import { classifyIngredients } from "./classifier.js";
import lexicon from "./data/animal-lexicon.json" with { type: "json" };
import { toLexiconTerm } from "./animal-lexicon.js";
import { MENU_PLANT_TERMS, MENU_TERM_GROUPS } from "./menu-terms.js";

const verdict = (text: string) => classifyIngredients(text).verdict;

// Words of Catalan and Spanish menus that came out as "probably vegan" until version 2026.12.2.
describe("animal words of Catalan and Spanish menus", () => {
  it.each([
    "entrecot a la brasa", "bistec amb patates", "llom amb formatge", "lomo a la plancha", "costelles a la brasa",
    "costillas a la barbacoa", "galtes al forn", "carrilleras al vino tinto", "solomillo", "chuletón", "melós de bou",
    "vaca a la brasa", "cochinillo asado", "peuets", "cap i pota", "callos con garbanzos", "fetge amb ceba",
    "sang i fetge", "ronyons al xerès", "mollejas", "coca de llardons", "sobrassades", "fuets", "botifarrons",
    "salsitxes amb tomàquet", "salchichas", "xistorra", "salchichón", "espetec", "embotits", "tabla de embutidos",
    "costelletes de cabrit", "cordero lechal", "be a la brasa", "conills", "cargols a la llauna", "perdius amb col",
    "guatlles", "magret amb peres", "pechuga a la plancha", "canelons de rostit", "tira d'asado", "freginat",
  ])("reads the meat dish %s as not vegetarian", (text) => {
    expect(verdict(text)).toBe("non_vegetarian");
  });

  it.each([
    "peixos de llotja", "lubina a la sal", "rodaballo", "orada al forn", "ventresca amb tomàquet", "bonito con tomate",
    "caballa", "arengades", "salmonetes", "cap-roig", "cua de rap, rapets", "rape a la marinera", "anguila",
    "gulas al ajillo", "chanquetes", "sonsos", "cazón en adobo", "esqueixada", "brandada amb torrades", "calamarsets",
    "chipirones", "chocos fritos", "arroz en su tinta", "llagostins a la planxa", "langostinos", "llamàntol",
    "bogavante", "arròs amb bogavant", "escamarlans", "cloïsses a la marinera", "navalles", "vieiras", "zamburiñas", "escopinyes", "ostres",
    "percebes", "garoines", "nècores", "gilda", "arròs del senyoret", "arroz a banda", "paella marinera",
  ])("reads the fish or seafood dish %s as not vegetarian", (text) => {
    expect(verdict(text)).toBe("non_vegetarian");
  });

  it.each([
    "enciam, tomàquet, maionesa", "patatas con mayonesa", "beixamel", "bechamel", "burrata amb tomàquet", "recuit",
    "brossat amb codony", "parmesano", "manchego", "quesadilla", "truita de patates", "tortilla de patatas",
    "pincho de tortilla", "xocolata blanca", "suero en polvo", "llet de vaca", "quesos (vaca, cabra y oveja)",
    "crema pastissera", "bresca", "cera d'abelles",
  ])("reads %s as dairy, egg or bee product", (text) => {
    expect(verdict(text)).toBe("vegetarian");
  });
});

describe("dishes that are animal only sometimes", () => {
  it.each([
    "croquetes", "croquetas de setas", "canelons d'espinacs", "canelón vegetal", "lasaña de verduras", "escudella",
    "fricandó", "fideuà", "hamburguesa", "sandvitx vegetal", "ensaladilla rusa", "patates amb allioli", "pasta al pesto",
    "flam de coco", "crema catalana", "croissants", "magdalenes", "tiramisú", "tarta de manzana", "pastís de poma",
    "gelat de vainilla", "bunyols de vent", "torrijas", "polvorones", "harina, cuajo, sal",
    "Som Tam: papaya verde, cacahuetes y zumo de lima", "ensalada de papaya verde",
  ])("asks to confirm %s instead of calling it vegan or not vegan", (text) => {
    expect(verdict(text)).toBe("probably_vegetarian");
  });

  it.each([
    "croquetes veganes", "canelons vegans", "flam de coco vegà", "tarta de zanahoria vegana", "hamburguesa de llenties",
    "hamburguesa vegetal", "fricandó de seitan", "ceviche de mango", "carpaccio de remolatxa", "fideuà de verdures",
    "caldo de verduras", "cuajo vegetal", "som tam vegano",
  ])("accepts %s, which says it is plant-based", (text) => {
    expect(verdict(text)).toBe("probably_vegan");
  });
});

describe("plant foods with an animal word", () => {
  it.each([
    "sobrassada vegana", "fuet vegà", "gambas veganas", "truita de patates vegana", "gelatina vegetal",
    "costelles de blat de moro", "alitas de coliflor", "caviar d'albergínia", "manteca de cacao", "carn de codony",
    "berenjenas con miel de caña", "nachos con pico de gallo", "setas ostra a la plancha", "amanida d'ous de reig",
    "tomàquet cor de bou", "pisto manchego", "cremor tàrtar", "alubias riñón",
  ])("does not flag %s", (text) => {
    expect(verdict(text)).toBe("probably_vegan");
  });

  // Listed only with their context, or not at all: see the notes in menu-terms.ts.
  it.each([
    "arròs bomba", "tomates al vacío", "manzana asada, pimiento asado", "ceba daurada al forn", "salsa en el seu suc",
    "raons", "6 peces", "tallat a galls", "escalfa l'oli en una paella", "funghi porcini", "peperoni", "pepe nero",
    "chopped tomatoes", "carottes râpées", "pâte à pizza", "Öle (Raps, Palm)", "gambi di sedano", "sweet corn",
    "tallarines", "azúcar morena", "aceitunas sin hueso", "corazones de alcachofa", "albercoc melós",
  ])("does not take %s for an animal word", (text) => {
    expect(verdict(text)).toBe("probably_vegan");
  });
});

describe("plant-based and animal words together", () => {
  it.each([
    ["pollastre vegà amb xai", "non_vegetarian"],
    ["formatge vegà i pernil", "non_vegetarian"],
    ["mousse vegana, ou", "vegetarian"],
    ["queso de cabra no vegano", "vegetarian"],
    ["hamburguesa de ternera opción vegana", "non_vegetarian"],
    ["ous de lluç", "non_vegetarian"],
  ])("still finds the animal ingredient in %s", (text, expected) => {
    expect(verdict(text)).toBe(expected);
  });
});

describe("the hand-written lists", () => {
  const severity = { ambiguous: 1, vegetarian: 2, non_vegetarian: 3 };

  it("never lower what the Open Food Facts lexicon says", () => {
    const lowered = MENU_TERM_GROUPS.flatMap(({ terms, status }) =>
      terms.filter((term) => {
        const plain = toLexiconTerm(term);
        const listed = lexicon.n.includes(plain) ? "non_vegetarian" : lexicon.v.includes(plain) ? "vegetarian" : undefined;
        return listed !== undefined && severity[status] < severity[listed];
      }));
    expect(lowered).toEqual([]);
  });

  it("put each word in one group only", () => {
    const groups = [...MENU_TERM_GROUPS.map(({ terms }) => terms), MENU_PLANT_TERMS].map((terms) => new Set(terms.map(toLexiconTerm)));
    const all = groups.flatMap((group) => [...group]);
    expect(all.filter((term, index) => all.indexOf(term) !== index)).toEqual([]);
  });
});
