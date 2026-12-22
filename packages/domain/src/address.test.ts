import { describe, expect, it } from "vitest";
import { shortAddress, townWithArea } from "./address.js";
import { FEATURED_CITY_HUBS } from "./featured-restaurants.js";

describe("townWithArea", () => {
  it.each([
    ["Vic", "Catalunya", "España", "Vic"],
    ["Vitoria-Gasteiz", "Euskadi", "España", "Vitoria-Gasteiz, Euskadi"],
    ["Vic", undefined, "Espanya", "Vic"],
    ["Toledo", "Ohio", "United States", "Toledo, Ohio, United States"],
  ])("%s, %s, %s → %s", (name, state, country, expected) => {
    expect(townWithArea(name, state, country)).toBe(expected);
  });
});

describe("shortAddress", () => {
  it.each([
    ["Rambla de Catalunya, 3, 08007 Barcelona, Barcelona, Catalunya, Espanya", "Rambla de Catalunya, 3, Barcelona"],
    ["Carrer d'Elkano, 63, Poble-sec, 08004 Barcelona", "Carrer d'Elkano, 63, Barcelona"],
    ["3, Rambla de Catalunya, l'Eixample, Barcelona, Barcelonès, Barcelona, Catalunya, 08007, España", "Rambla de Catalunya, 3, Barcelona"],
    ["Plaça d'Espanya, 5, Barcelona, Catalonia, Spain", "Plaça d'Espanya, 5, Barcelona"],
    ["Barcelona, Barcelonès, Barcelona, Catalunya, España", "Barcelona"],
    ["Carrer de Colom, 4, 46004 València, Comunitat Valenciana, Espanya", "Carrer de Colom, 4, València"],
    ["Can Albets, s/n, 25283 Lladurs, Solsonès", "Can Albets, s/n, Lladurs"],
    ["8284 Melrose Ave, Los Angeles, CA 90046", "8284 Melrose Ave, Los Angeles"],
    ["Marstalsgade 8, Østerbro, 2100 København Ø", "Marstalsgade 8, København Ø"],
    ["Catalunya, Espanya", ""],
    ["Vic", "Vic"],
    ["", ""],
  ])("%s → %s", (address, expected) => {
    expect(shortAddress(address)).toBe(expected);
  });

  it("never ends in a region or country for the featured restaurants, and keeps the street", () => {
    for (const { address } of FEATURED_CITY_HUBS.flatMap((hub) => hub.restaurants)) {
      const short = shortAddress(address);
      expect(short.startsWith(address.split(",")[0]!)).toBe(true);
      expect(short).toMatch(/, /);
      expect(short).not.toMatch(/(?:Catalunya|Espanya|España|Spain)$/);
    }
  });
});
