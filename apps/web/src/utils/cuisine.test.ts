import { describe, expect, it } from "vitest";
import { addCuisine, findCuisines, getCuisineIcon, getCuisineTags } from "./cuisine";

const place = (name: string, tags: string[] = [], cuisine?: string) => ({ name, tags, cuisine });
const labels = (name: string, tags?: string[], cuisine?: string) => getCuisineTags(place(name, tags, cuisine)).map((tag) => tag.label);

describe("cuisine of a place", () => {
  it("draws a concrete cuisine with its group and names it", () => {
    expect(getCuisineIcon(place("Li.ke", [], "thai"))).toBe("asian");
    expect(labels("Li.ke", [], "thai")).toEqual(["Thai"]);
    expect(getCuisineIcon(place("Spice", [], "indian"))).toBe("asian");
    expect(getCuisineIcon(place("Sushi Green"))).toBe("japanese");
    expect(labels("Vöner", ["falafel"])).toEqual(["Falafel"]);
  });

  it("puts kebab inside Middle Eastern food", () => {
    expect(getCuisineIcon(place("Sabors", [], "oriental"))).toBe("kebab");
    expect(labels("Sabors", [], "oriental")).toEqual(["Middle Eastern"]);
    expect(labels("Istanbul Döner Kebab")).toEqual(["Kebab"]);
  });

  it("does not draw a café or a bar as bread", () => {
    expect(getCuisineIcon(place("Cafè del Forn", ["cafe"]))).toBe("coffee");
    expect(getCuisineIcon(place("Bar Pepe"))).toBe("bar");
    expect(getCuisineIcon(place("El Pa i la Sal"))).toBe("cutlery");
  });

  it("keeps the telling group before the kind of place", () => {
    expect(getCuisineIcon(place("Pizza Bar", ["bar"]))).toBe("italian");
    expect(getCuisineIcon(place("Green Poke Bowl", [], "salad"))).toBe("cutlery");
    expect(labels("Green Poke Bowl", [], "salad")).toEqual(["Poke & Salads"]);
  });

  it("lets a side such as sandwiches draw a place only when nothing else does", () => {
    expect(getCuisineIcon(place("Obrador", ["sandwiches"], "bakery"))).toBe("bakery");
    expect(getCuisineIcon(place("Deli", ["sandwiches"]))).toBe("burger");
  });

  it("does not take a salad or juice bar for a bar", () => {
    expect(getCuisineIcon(place("Green", [], "salad_bar"))).toBe("cutlery");
    expect(getCuisineIcon(place("Green", ["juice_bar"]))).toBe("cutlery");
  });

  it("keeps bakery and pastry as two words of one group", () => {
    expect(labels("Forn i Pastisseria")).toEqual(["Bakery", "Pastry shop"]);
  });

  it("does not take «Desoriente» for oriental food, nor a name with «local» for local food", () => {
    expect(labels("Desoriente", ["ramen"], "asian")).toEqual(["Ramen"]);
    expect(getCuisineIcon(place("The Local"))).toBe("cutlery");
  });
});

describe("searching for a cuisine", () => {
  const ca = { Thai: "Tailandès", Indian: "Indi", Asian: "Asiàtic", Kebab: "Kebab" } as Record<string, string>;
  const find = (text: string) => findCuisines(text, (label) => ca[label] ?? label).map((m) => [m.group, m.word ?? "-"]);

  it("finds a concrete cuisine without a drawing of its own, in Catalan or English", () => {
    expect(find("tailan")).toEqual([["asian", "Thai"]]);
    expect(find("thai")).toEqual([["asian", "Thai"]]);
    expect(find("indi")).toEqual([["asian", "Indian"]]);
    expect(find("asiat")).toEqual([["asian", "-"]]);
  });

  it("asking for a whole group forgets the word chosen in it", () => {
    expect(addCuisine(["asian", "asian:Thai", "vegan"], { group: "asian", label: "Asian" })).toEqual(["asian", "vegan"]);
  });

  it("says nothing for a name that is not a cuisine", () => {
    expect(find("Desoriente")).toEqual([]);
    expect(find("th")).toEqual([]);
  });
});
