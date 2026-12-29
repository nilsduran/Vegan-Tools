/**
 * @file second-look.ts
 * @description A second look at the dishes of a menu that are not vegan: whether what the first reading said
 * holds, and whether they would be vegan without one ingredient that is easy to leave out.
 */

import type { DietVerdict, MenuItem, MenuSection } from "@vegan-tools/domain";
import type { GeminiRequest } from "./openrouter.js";

const NOT_VEGAN: DietVerdict[] = ["vegetarian", "probably_vegetarian", "non_vegetarian"];
const CHECKED: DietVerdict[] = [...NOT_VEGAN, "unknown"];

export interface LookedDish {
  number: number;
  verdict?: string;
  reason?: string;
  reasonCa?: string;
  without?: string;
  withoutCa?: string;
  offer?: string;
  offerCa?: string;
}

const dishesToCheck = (sections: MenuSection[]) =>
  sections.flatMap((section) => section.items.filter((item) => CHECKED.includes(item.verdict)).map((item) => ({ section, item })));

/** Nothing when every dish is vegan. */
export function secondLookRequest(sections: MenuSection[]): GeminiRequest | undefined {
  const dishes = dishesToCheck(sections);
  if (dishes.length === 0) return undefined;
  const list = dishes.map(({ section, item }, number) => ({
    number, section: section.note ? `${section.name} (${section.note})` : section.name, name: item.originalName, english: item.name, description: item.description, verdict: item.verdict, reason: item.reason,
  }));
  return {
    contents: [{ parts: [{ text: `These dishes of a restaurant menu were classified as not vegan, or unknown (JSON): ${JSON.stringify(list)}
Verdicts: non_vegetarian (has meat, fish, seafood, or stock or fat of them), vegetarian (has dairy, egg or honey, but no meat or fish), probably_vegetarian (most likely so), unknown (cannot be known).
Return in "dishes" only those that need one of these three things. Return an empty list when none does.
1. The verdict is clearly wrong for what the name and the description say: give the right "verdict", and a short "reason" (English) and "reasonCa" (Catalan) that names the ingredient. A doubt is not an error, and neither is that the menu does not speak of rennet, gelatin or additives. "probably_vegan" is only for a dish that the menu itself calls vegan or plant-based ("mechada vegana", "pizza with vegan mozzarella and vegan chicken") and has nothing else of animal origin.
2. The dish would be vegan without ONE animal ingredient that is put on top or beside it and that a kitchen can simply leave out: grated or crumbled cheese on a salad, a sauce served apart, a fried egg on top, yogurt on a curry. Put that ingredient in "without" (English, lower case, no article) and "withoutCa" (Catalan, lower case, no article). Not when the ingredient is what the dish is about (cheese pizza, omelette, tuna salad), when it is inside a dough, batter, filling, stock, cooked sauce or cream, when there are two or more animal ingredients, or when another part usually has them too (brioche bun, fresh egg pasta, croquettes, pesto, mayonnaise).
3. The dish or its section offers a change or a choice that makes it vegan: "vegan cheese +1.50 €" for a pizza with no other animal ingredient, "choose chicken, prawns or tofu" when nothing else is animal, "can be made vegan". Say how in "offer" (English) and "offerCa" (Catalan), in one short sentence with what has to be asked for. Only what is written there, never for a dish that would still have something animal.` }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: { dishes: { type: "ARRAY", items: {
          type: "OBJECT",
          properties: {
            number: { type: "INTEGER" },
            verdict: { type: "STRING", enum: [...CHECKED, "probably_vegan"] },
            reason: { type: "STRING" }, reasonCa: { type: "STRING" }, without: { type: "STRING" }, withoutCa: { type: "STRING" }, offer: { type: "STRING" }, offerCa: { type: "STRING" },
          },
          required: ["number"],
        } } },
        required: ["dishes"],
      },
    },
  } as unknown as GeminiRequest;
}

/** No dish becomes "vegan" here, only "probably" when the menu calls it so, and what the menu itself says about adapting a dish stays. */
export function applySecondLook(sections: MenuSection[], looked: LookedDish[]): MenuSection[] {
  const byItem = new Map(dishesToCheck(sections).map(({ item }, number) => [item, looked.find((dish) => dish.number === number)]));
  return sections.map((section) => ({ ...section, items: section.items.map((item) => corrected(item, byItem.get(item))) }));
}

function corrected(item: MenuItem, dish: LookedDish | undefined): MenuItem {
  if (!dish) return item;
  const result = { ...item };
  const verdict = [...CHECKED, "probably_vegan" as const].find((known) => known === dish.verdict);
  if (verdict && verdict !== item.verdict && dish.reason) {
    Object.assign(result, { verdict, reason: dish.reason, reasonCa: dish.reasonCa || dish.reason });
  }
  const canChange = NOT_VEGAN.includes(result.verdict) && !item.modifiableTo && item.modifications.length === 0;
  if (canChange && dish.offer) {
    const [note, noteCa] = [dish.offer, dish.offerCa || dish.offer];
    Object.assign(result, { modifiableTo: "vegan", modificationNote: note, modificationNoteCa: noteCa, modifications: [{ target: "vegan", note, noteCa }] });
  } else if (canChange && dish.without && dish.withoutCa) {
    const note = `The menu does not say so, but it may be possible without ${dish.without}: ask the staff.`;
    const noteCa = `La carta no ho diu, però potser te'l poden fer sense ${dish.withoutCa}: pregunta-ho.`;
    Object.assign(result, { modifiableTo: "vegan", modificationNote: note, modificationNoteCa: noteCa, modifications: [{ target: "vegan", note, noteCa }] });
  }
  return result;
}
