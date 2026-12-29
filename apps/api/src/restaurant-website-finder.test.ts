import { describe, expect, it } from "vitest";
import { chooseWebsite, mentionsPlace } from "./restaurant-website-finder.js";

describe("the official website of a restaurant", () => {
  it("is the one the model gives, not the first page it consulted", () => {
    const sources = ["https://guia.barcelona.cat/ca/detall/dionisos", "https://dionisos.com/"];
    expect(chooseWebsite("Dionisos", "The official website is **https://dionisos.com**.", sources)).toBe("https://dionisos.com/");
  });

  it("is never a directory when the model finds none", () => {
    expect(chooseWebsite("Santa Vegana", "NONE", ["https://es.restaurantguru.com/Santa-Vegana", "https://mapcarta.com/123"])).toBeUndefined();
  });

  it("is a consulted page only when its domain has the whole name", () => {
    const sources = ["https://carta.menu/el-vato-loco", "https://www.elvatoloco.es/carta"];
    expect(chooseWebsite("El Vato Loco", undefined, sources)).toBe("https://www.elvatoloco.es/carta");
    expect(chooseWebsite("El Vato Loco", undefined, ["https://loco.example"])).toBeUndefined();
  });

  it("skips a social profile in the answer", () => {
    expect(chooseWebsite("La Perra Verde", "https://www.instagram.com/laperraverde or https://laperraverde.com/", [])).toBe("https://laperraverde.com/");
  });

  const place = { name: "Veggie Garden", address: "Gran Via de les Corts Catalanes, 602, Barcelona" };
  it("does not belong to the place when the domain now shows something else", () => {
    expect(mentionsPlace(place, "https://www.heymikeysicecream.example/", "<title>Mahjong slot online</title>")).toBe(false);
  });

  it("belongs to it by its domain, its name or its street, with or without accents", () => {
    expect(mentionsPlace(place, "https://veggiegarden.example/", "<div id=root></div>")).toBe(true);
    expect(mentionsPlace(place, "https://example.com/", "Benvinguts a VEGGIE GARDEN")).toBe(true);
    expect(mentionsPlace({ name: "Mannà", address: "Carrer dels Banys Nous, 22" }, "https://example.com/", "Som a Banys Nous")).toBe(true);
  });

  it("cannot be ruled out when the name has nothing of its own", () => {
    expect(mentionsPlace({ name: "Vegan Food", address: "" }, "https://example.com/", "")).toBe(true);
  });
});
