// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { RestaurantMenuPage } from "./RestaurantMenuPage";
import { saveCachedRestaurant } from "../utils/restaurantCache";

const place: RestaurantCandidate = {
  id: "node-7", name: "Mad Mad Vegan", address: "Calle Mayor, 1, Madrid", latitude: 40.41, longitude: -3.7,
  mapUrl: "https://www.openstreetmap.org/node/7", provider: "openstreetmap",
};
const menu: MenuDraft = {
  id: "m", editToken: "cached", status: "ready", restaurantName: place.name, sourceLabel: "Restaurant website",
  sourceUrl: "https://www.madmadvegan.com/", sourceFiles: [], sourceCapturedAt: "2025-01-01T00:00:00Z", originalLanguage: "ca",
  createdAt: "2026-12-01T00:00:00Z", originalDeleteAt: "2026-12-01T00:00:00Z",
  sections: [{ id: "s", name: "Plats", items: [{ id: "d", originalName: "Hummus", name: "Hummus", description: "", price: "", verdict: "vegan", reason: "", modifications: [] }] }],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("says whose menu it is when it is read again from its website", async () => {
  saveCachedRestaurant(place);
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes("/v1/menus/discover")) sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(menu), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  render(
    <MemoryRouter initialEntries={[`/restaurant/${place.id}/menu`]}>
      <Routes><Route path="/restaurant/:id/menu" element={<RestaurantMenuPage />} /></Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /update menu/i }));
  await waitFor(() => expect(sent).toEqual([{ websiteUrl: menu.sourceUrl, restaurantId: place.id, restaurantName: place.name }]));
});
