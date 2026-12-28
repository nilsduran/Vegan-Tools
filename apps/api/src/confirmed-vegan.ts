/**
 * @file confirmed-vegan.ts
 * @description Places that OpenStreetMap lists as 100% vegan and that say so themselves, almost always
 * on their website, by their OpenStreetMap id. Every dish there is vegan, whatever it is called. The label alone is not enough:
 * "Miquetes Màgiques" has it, and its website only speaks of vegan options.
 */

/** What the website says, as it was on 2026-12-28. */
const CONFIRMED: Record<string, string> = {
  "node-10034726486": "elephantandvine.com: everything on our menu is 100% free of meat, dairy, and eggs",
  "node-10936397805": "clubmexicana.com: plant based flavour ravers",
  "node-5671603521": "loveshackldn.com: 100% vegan",
  "way-209942944": "penelopesvegantaqueria.com: 100% plant-based taqueria",
  "node-11940248363": "bubita.es: todo 100% vegetal",
  "node-1290648033": "mildreds.com: the menu is entirely plant-based",
  "node-13577345319": "mildreds.com: the menu is entirely plant-based",
  "node-3582040396": "mildreds.com: the menu is entirely plant-based",
  "node-5248732621": "anduvegancafe.com: the first vegan Ethiopian restaurant",
  "node-5968013418": "amitabulvegan.com: Korean spiritual vegan cuisine",
  "node-9842144897": "mallowlondon.com: 100% plant-based restaurant",
  "way-146481555": "mildreds.com: the menu is entirely plant-based",
  "way-232387703": "purezza.co.uk: the largest vegan restaurant in the UK",
  "way-373262267": "geckocoffee.house: fully plant based",
  "way-744654196": "e3vegan.com: plant based lunches, dinners and fine dining",
  "way-90376674": "plantsofroselyn.com: tropical plant-based Thai cuisine",
  "node-4608144334": "Temple of Seitan: its founder calls it 100% vegan (vegnews.com, vice.com, 2017); its website could not be read",
};

export const isConfirmedVegan = (id: string) => Object.hasOwn(CONFIRMED, id);
