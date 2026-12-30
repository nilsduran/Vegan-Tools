import { describe, expect, it } from "vitest";
import { cityPageBody, restaurantJsonLd, type CityVenue } from "./city-page-html.js";

const venues: CityVenue[] = [
  { id: "asante-bcn", name: "Asante & <Co>", address: "Carrer d'Elkano, 63", cuisine: "brunch", latitude: 41.374, longitude: 2.16 },
];

describe("city page", () => {
  it("lists each venue with a link to its own page, without JavaScript", () => {
    const html = cityPageBody({ slug: "barcelona", name: "Barcelona", intro: "Locals curats." }, venues);
    expect(html).toContain("<h1>Restaurants vegans a Barcelona</h1>");
    expect(html).toContain('<a href="/restaurant/asante-bcn">Asante &amp; &lt;Co&gt;</a>');
    expect(html).not.toContain("<script");
  });

  it("writes JSON-LD Restaurant entries that cannot close their script tag", () => {
    const json = restaurantJsonLd(venues, "https://vegantools.org");
    expect(json).not.toMatch(/[<>&]/);
    const data = JSON.parse(json);
    expect(data["@graph"][0]).toMatchObject({ "@type": "Restaurant", name: "Asante & <Co>", url: "https://vegantools.org/restaurant/asante-bcn" });
  });
});
