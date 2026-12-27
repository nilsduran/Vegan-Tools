import type { RestaurantCandidate } from "@vegan-tools/domain";

// Extract cuisine tags from restaurant cuisine, tags, notes or name (each distinct category gets its own tag)
export function getCuisineTags(restaurant: Pick<RestaurantCandidate, "name" | "cuisine" | "tags">): Array<{ icon: string; label: string }> {
  const name = (restaurant.name || "").toLowerCase();
  const tags = (restaurant.tags ?? []).map((t) => t.toLowerCase());
  const cuisine = (restaurant.cuisine ?? "").toLowerCase();
  const notes = ("notes" in restaurant && typeof (restaurant as Record<string, unknown>).notes === "string"
    ? (restaurant as Record<string, unknown>).notes as string
    : "").toLowerCase();
  const text = `${name} ${tags.join(" ")} ${cuisine} ${notes}`;

  const result: Array<{ icon: string; label: string }> = [];
  const addedLabels = new Set<string>();

  const addTag = (icon: string, label: string) => {
    if (!addedLabels.has(label)) {
      addedLabels.add(label);
      result.push({ icon, label });
    }
  };

  // 1. Brunch (sandwich icon)
  if (name.includes("asante") || text.includes("brunch") || text.includes("breakfast") || text.includes("esmorzar")) {
    addTag("🥪", "Brunch");
  }

  // 2. Coffee & Café (coffee cup icon)
  if (text.includes("cafe") || text.includes("cafè") || text.includes("cafeter") || text.includes("coffee") || text.includes("matcha") || text.includes("chai") || text.includes("morgentau")) {
    addTag("☕", "Café");
  }

  // 3. Fleca / Bakery (bread icon)
  if (text.includes("bakery") || text.includes("fleca") || text.includes("forn") || text.includes("panader") || text.includes("boulangerie") || text.includes("bread") || text.includes(" pa ")) {
    addTag("🥖", "Fleca");
  }

  // 4. Pastisseria / Pastry (croissant icon)
  if (name.includes("besneta") || name.includes("hanai") || text.includes("pastiss") || text.includes("pasteler") || text.includes("croissant") || text.includes("cake") || text.includes("pastry") || text.includes("dolç") || text.includes("pastissos")) {
    addTag("🥐", "Pastisseria");
  }

  // 5. Gelateria / Ice cream
  if (text.includes("ice_cream") || text.includes("gelat") || text.includes("helad") || text.includes("gelateria")) {
    addTag("🍦", "Gelateria");
  }

  // 6. Burgers
  if (name.includes("vrutal") || name.includes("mad mad") || name.includes("quinoa") || text.includes("burger") || text.includes("hamburg") || text.includes("junk food")) {
    addTag("🍔", "Burgers");
  }

  // 7. Pizza
  if (name.includes("blu bar") || text.includes("pizza") || text.includes("pizzeria")) {
    addTag("🍕", "Pizza");
  }

  // 8. Italian / Pasta
  if ((text.includes("itali") || text.includes("pasta") || text.includes("lasagn") || text.includes("spaghetti") || text.includes("ravioli")) && !text.includes("pizza")) {
    addTag("🍝", "Italian");
  }

  // 9. Mexican / Tacos
  if (name.includes("gallo santo") || text.includes("taco") || text.includes("mexic") || text.includes("burrito") || text.includes("quesadilla") || text.includes("guacamole")) {
    addTag("🌮", "Mexican");
  }

  // 10. Japanese & Sushi
  if (name.includes("roots & rolls") || name.includes("desoriente") || text.includes("sushi") || text.includes("maki") || text.includes("nigiri") || text.includes("japan") || text.includes("japones")) {
    addTag("🍣", "Japanese & Sushi");
  }

  // 11. Asian & Ramen
  if (text.includes("ramen") || text.includes("noodle") || text.includes("thai") || text.includes("viet") || text.includes("pho") || text.includes("pad thai") || text.includes("wok") || (text.includes("asian") && !text.includes("sushi"))) {
    addTag("🍜", "Asian & Ramen");
  }

  // 12. Kebab
  if (text.includes("kebab") || text.includes("shawarma") || text.includes("doner") || text.includes("döner")) {
    addTag("🥙", "Kebab");
  }

  // 13. Falafel & Middle Eastern
  if (name.includes("good shit") || text.includes("falafel") || text.includes("hummus") || text.includes("pita") || /\borient/.test(text) || text.includes("lebanese") || text.includes("libanes")) {
    addTag("🧆", "Falafel & Middle Eastern");
  }

  // 14. Paella & Rice
  if (name.includes("bubita") || text.includes("paella") || text.includes("arros") || text.includes("arroz") || text.includes("rice")) {
    addTag("🥘", "Paella & Rice");
  }

  // 15. Indian
  if (text.includes("curry") || text.includes("india") || text.includes("masala") || text.includes("tandoori") || text.includes("nepal")) {
    addTag("🍛", "Indian");
  }

  // 16. Tapas & Pinchos (olive icon)
  if (name.includes("perra verde") || name.includes("cactuscat") || text.includes("tapas") || text.includes("tapa") || text.includes("pincho") || text.includes("pintxo") || text.includes("platet") || text.includes("bistrot") || text.includes("mediterranean") || text.includes("spanish") || text.includes("catalan")) {
    addTag("🫒", "Tapas");
  }

  // 17. BBQ & Grill (grill flame - never meat)
  if (text.includes("grill") || text.includes("bbq") || text.includes("barbacoa") || text.includes("steak") || text.includes("brasa") || text.includes("parrilla")) {
    addTag("🔥", "Grill & BBQ");
  }

  // 18. Poke & Salads
  if (text.includes("poke") || text.includes("bowl") || text.includes("salad") || text.includes("amanida") || text.includes("ensalada") || text.includes("raw") || text.includes("organic")) {
    addTag("🥗", "Poke & Salads");
  }

  // 19. Beer / Craft beer
  if (name.includes("ale & hop") || text.includes("craft beer") || text.includes("cervesa") || text.includes("cerveza") || text.includes("brew") || text.includes("pub")) {
    addTag("🍺", "Craft Beer");
  }

  // 20. Cocktails & Bar
  if (text.includes("cocktail") || text.includes("coctel") || text.includes("copas") || text.includes("drinks") || tags.includes("bar") || tags.includes("pub")) {
    addTag("🍸", "Cocktails & Bar");
  }

  // 21. Chinese & Dumplings
  if (
    text.includes("dumpling") ||
    text.includes("gyoza") ||
    text.includes("dim sum") ||
    text.includes("chinese") ||
    text.includes("xines") ||
    text.includes("xina") ||
    text.includes("chino") ||
    text.includes("china") ||
    text.includes("canton")
  ) {
    addTag("🥟", "Chinese & Dumplings");
  }

  // Fallback if none matched
  if (result.length === 0) {
    if (text.includes("cafe") || text.includes("cafeteria")) addTag("☕", "Café");
    else if (text.includes("bar") || text.includes("pub")) addTag("🍸", "Cocktails & Bar");
  }

  return result;
}
