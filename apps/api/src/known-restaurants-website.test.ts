import { describe, expect, it } from "vitest";
import { KnownRestaurants } from "./known-restaurants.js";

describe("KnownRestaurants.findByWebsite", () => {
  const registry = new KnownRestaurants();
  registry.learn([
    { id: "casa-a", name: "Casa A", websiteUrl: "https://www.casa-a.cat/ca/" },
    { id: "bar-b", name: "Bar B", websiteUrl: "https://bar-b.es" },
    { id: "ig-c", name: "Ig C", websiteUrl: "https://www.instagram.com/ig_c/" },
    { id: "ig-d", name: "Ig D", websiteUrl: "https://instagram.com/ig_d/" },
  ]);

  it("finds the restaurant by its host, with or without www and on any page", () => {
    expect(registry.findByWebsite("https://casa-a.cat/menu-del-dia")).toBe("casa-a");
    expect(registry.findByWebsite("bar-b.es")).toBe("bar-b");
  });

  it("finds nothing for a shared host, an unknown host or an empty value", () => {
    expect(registry.findByWebsite("https://www.instagram.com/ig_c/")).toBeUndefined();
    expect(registry.findByWebsite("https://example.com")).toBeUndefined();
    expect(registry.findByWebsite("")).toBeUndefined();
  });

  it("does not take another page of the same host for a restaurant whose website is one page of it", () => {
    const market = new KnownRestaurants();
    market.learn([
      { id: "stall", name: "Stall", websiteUrl: "https://market.example/stalls/green" },
      { id: "platform", name: "Platform", websiteUrl: "https://qr.example/?r=12" },
    ]);
    expect(market.findByWebsite("https://market.example/stalls/green")).toBe("stall");
    expect(market.findByWebsite("https://market.example/stalls/green/menu")).toBe("stall");
    expect(market.findByWebsite("https://market.example/stalls/greengrill")).toBeUndefined();
    expect(market.findByWebsite("https://market.example/stalls/burgers")).toBeUndefined();
    expect(market.findByWebsite("https://market.example/")).toBeUndefined();
    expect(market.findByWebsite("https://qr.example/?r=99")).toBeUndefined();
  });
});
