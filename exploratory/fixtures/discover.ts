/**
 * Fixture data for "discover-and-decide": three restaurants that differ in how vegan they are,
 * and two menus with deliberately ambiguous dishes (the system must not call them "Vegà").
 * Names are invented. Used only in fixture mode; live mode asks the real providers.
 */

const base = {
  mapUrl: "https://www.openstreetmap.org/?mlat=41.3985&mlon=2.1401",
  provider: "openstreetmap",
  placeType: "restaurant",
};

export const GREEN_BOWL = { ...base, id: "explore-green-bowl", name: "Green Bowl Prova", address: "Carrer de Prova 1, Barcelona", latitude: 41.3985, longitude: 2.1401, isVegan: true, isVegetarian: true, tags: ["vegan", "restaurant"] };
export const CANTINA_MIXTA = { ...base, id: "explore-cantina-mixta", name: "La Cantina Mixta Prova", address: "Carrer de Prova 2, Barcelona", latitude: 41.3992, longitude: 2.1423, tags: ["vegan_options", "restaurant"] };
export const BRASERIA = { ...base, id: "explore-braseria", name: "Braseria Can Prova", address: "Carrer de Prova 3, Barcelona", latitude: 41.3971, longitude: 2.1388, tags: ["restaurant"] };

export const SEARCH_RESULTS = [GREEN_BOWL, CANTINA_MIXTA, BRASERIA];

const now = new Date().toISOString();

function menu(id: string, restaurantName: string, items: Array<{ id: string; name: string; verdict: string; reason: string }>) {
  return {
    id: `menu-${id}`,
    editToken: "cached",
    status: "ready",
    restaurantName,
    sourceLabel: "Web del restaurant",
    sourceUrl: `https://${id}.example/carta`,
    sourceFiles: [],
    sourceCapturedAt: now,
    originalLanguage: "ca",
    sections: [{ id: "s1", name: "Plats", items: items.map((item) => ({ ...item, originalName: item.name })) }],
    createdAt: now,
    originalDeleteAt: now,
  };
}

export const MENUS: Record<string, ReturnType<typeof menu>> = {
  [GREEN_BOWL.id]: menu("green-bowl", GREEN_BOWL.name, [
    { id: "g1", name: "Bol de quinoa i cigrons", verdict: "vegan", reason: "Tots els ingredients són d'origen vegetal." },
    { id: "g2", name: "Hamburguesa de llenties", verdict: "vegan", reason: "Local 100% vegà; ingredients d'origen vegetal." },
    { id: "g3", name: "Pastís de la casa", verdict: "unknown", reason: "La carta no diu si porta mantega o ous." },
  ]),
  [CANTINA_MIXTA.id]: menu("cantina-mixta", CANTINA_MIXTA.name, [
    { id: "c1", name: "Amanida de cigrons", verdict: "vegan", reason: "Només ingredients d'origen vegetal." },
    { id: "c2", name: "Pasta al pesto", verdict: "vegetarian", reason: "El pesto tradicional porta parmesà." },
    { id: "c3", name: "Hamburguesa de la casa", verdict: "unknown", reason: "La carta no diu si porta ou o maionesa." },
    { id: "c4", name: "Croquetes de pernil", verdict: "non_vegetarian", reason: "Porta pernil." },
  ]),
};
