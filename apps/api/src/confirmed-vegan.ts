/**
 * @file confirmed-vegan.ts
 * @description Places outside the curated catalog that say themselves that they are 100% vegan, almost
 * always on their website. OpenStreetMap's label alone is not enough: "Miquetes Màgiques" has
 * diet:vegan=only and serves fish. A place is matched by name and position, whatever provider it comes from.
 */

export interface ConfirmedVenue {
  name: string;
  latitude: number;
  longitude: number;
  /** What the venue says, and where, as it was on the date of the comment above its group. */
  evidence: string;
}

export const CONFIRMED_VEGAN_VENUES: ConfirmedVenue[] = [
  // Barcelona, 2026-12-29
  { name: "#Bubita", latitude: 41.3857062, longitude: 2.1816478, evidence: "bubita.es: gastrobar 100% vegetal" },
  { name: "CatBar", latitude: 41.3809949, longitude: 2.1809483, evidence: "catbar.cat: Vegan Craft Beer Bar and Restaurant" },
  { name: "Hanai", latitude: 41.3867601, longitude: 2.1803146, evidence: "hanaivegana.com: pastelería alternativa vegana" },
  { name: "Mundo Vegan", latitude: 41.3888012, longitude: 2.1567808, evidence: "mundoveganbarcelona.com: restaurante vegano" },
  { name: "Umami Plant Based", latitude: 41.3998314, longitude: 2.1606589, evidence: "umamiplantbased.es: cocina 100 % vegetal" },
  // London and Chicago, 2026-12-28
  { name: "elephant & vine", latitude: 41.9241914, longitude: -87.6467432, evidence: "elephantandvine.com: everything on our menu is 100% free of meat, dairy, and eggs" },
  { name: "Club Mexicana", latitude: 51.5125616, longitude: -0.1384118, evidence: "clubmexicana.com: plant based flavour ravers" },
  { name: "Love Shack", latitude: 51.5322132, longitude: -0.0572027, evidence: "loveshackldn.com: 100% vegan" },
  { name: "Penelope's Vegan Taqueria Andersonville", latitude: 41.9764654, longitude: -87.6686892, evidence: "penelopesvegantaqueria.com: 100% plant-based taqueria" },
  { name: "Mildreds", latitude: 51.4941067, longitude: -0.1422977, evidence: "mildreds.com: the menu is entirely plant-based" },
  { name: "Mildreds", latitude: 51.531308, longitude: -0.1171566, evidence: "mildreds.com: the menu is entirely plant-based" },
  { name: "Mildreds", latitude: 51.5130286, longitude: -0.1363909, evidence: "mildreds.com: the menu is entirely plant-based" },
  { name: "Mildreds", latitude: 51.5114949, longitude: -0.1273673, evidence: "mildreds.com: the menu is entirely plant-based" },
  { name: "Andu Ethiopian Vegan Café", latitude: 51.5445381, longitude: -0.0757094, evidence: "anduvegancafe.com: the first vegan Ethiopian restaurant" },
  { name: "Amitabul", latitude: 41.9941131, longitude: -87.7844856, evidence: "amitabulvegan.com: Korean spiritual vegan cuisine" },
  { name: "Mallow", latitude: 51.5062423, longitude: -0.0903798, evidence: "mallowlondon.com: 100% plant-based restaurant" },
  { name: "Purezza", latitude: 51.5380389, longitude: -0.1443265, evidence: "purezza.co.uk: the largest vegan restaurant in the UK" },
  { name: "Gecko Coffeehouse", latitude: 51.5245738, longitude: -0.0727171, evidence: "geckocoffee.house: fully plant based" },
  { name: "E3 Vegan", latitude: 51.5312292, longitude: -0.0390507, evidence: "e3vegan.com: plant based lunches, dinners and fine dining" },
  { name: "Plants of Roselyn", latitude: 51.5042785, longitude: -0.0826262, evidence: "plantsofroselyn.com: tropical plant-based Thai cuisine" },
  { name: "Temple of Seitan", latitude: 51.5459199, longitude: -0.0541743, evidence: "vegnews.com and vice.com, 2017: its founder calls it 100% vegan" },
];
