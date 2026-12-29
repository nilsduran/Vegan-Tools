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
    // Nobody has saved this one, so it cannot be refreshed: it is read again.
    if (String(input).endsWith("/menu/refresh")) {
      return new Response(JSON.stringify({ code: "MENU_NOT_FOUND" }), { status: 404 });
    }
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

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const showMenuPage = () => render(
  <MemoryRouter initialEntries={[`/restaurant/${place.id}/menu`]}>
    <Routes><Route path="/restaurant/:id/menu" element={<RestaurantMenuPage />} /></Routes>
  </MemoryRouter>,
);

it("says so when the website still has the same menu", async () => {
  saveCachedRestaurant(place);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) =>
    answer(String(input).endsWith("/menu/refresh") ? { outcome: "unchanged" } : menu)));
  showMenuPage();
  fireEvent.click(await screen.findByRole("button", { name: /update menu/i }));
  expect(await screen.findByText("The website still has the same menu.")).toBeTruthy();
});

it("says so when a new reading does not replace the saved menu", async () => {
  saveCachedRestaurant(place);
  const read = { ...menu, id: "new", sections: [{ ...menu.sections[0]!, items: [{ ...menu.sections[0]!.items[0]!, name: "Falafel", originalName: "Falafel" }] }] };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) =>
    answer(String(input).endsWith("/menu/refresh") ? { outcome: "reading", draft: read } : menu)));
  showMenuPage();
  fireEvent.click(await screen.findByRole("button", { name: /update menu/i }));
  expect(await screen.findByText(/only for you/)).toBeTruthy();
  expect(screen.getByText("Falafel")).toBeTruthy();
});
