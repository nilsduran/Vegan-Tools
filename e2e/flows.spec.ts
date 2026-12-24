import { expect, mockJson, test } from "./support/app";

/**
 * The core flows that must not break: finding a restaurant and reading what
 * can be ordered, and logging a visit in the diary. The API is mocked; the
 * diary uses the local test login that only exists on localhost.
 */

const restaurant = {
  id: "e2e-green-bowl",
  name: "E2E Green Bowl",
  address: "Carrer de Prova 1, Barcelona",
  latitude: 41.3879,
  longitude: 2.1699,
  mapUrl: "https://www.openstreetmap.org/?mlat=41.3879&mlon=2.1699",
  provider: "openstreetmap",
  isVegan: true,
  placeType: "restaurant",
};

const menu = {
  id: "menu-e2e-green-bowl",
  editToken: "token",
  status: "ready",
  restaurantName: "E2E Green Bowl",
  sourceLabel: "Website",
  sourceUrl: "https://green-bowl.example/carta",
  sourceFiles: [],
  sourceCapturedAt: new Date().toISOString(),
  originalLanguage: "ca",
  sections: [
    {
      id: "s1",
      name: "Plats",
      items: [
        { id: "d1", originalName: "Bol de quinoa i cigrons", name: "Bol de quinoa i cigrons", verdict: "vegan", reason: "" },
        { id: "d2", originalName: "Amanida amb formatge", name: "Amanida amb formatge", verdict: "vegetarian", reason: "" },
      ],
    },
  ],
  createdAt: new Date().toISOString(),
  originalDeleteAt: new Date().toISOString(),
};

test("search a restaurant on the map and read its menu", async ({ page }) => {
  await mockJson(page, /\/v1\/restaurants\/search\?/, [restaurant]);
  await mockJson(page, new RegExp(`/v1/restaurants/${restaurant.id}/menu$`), menu);

  await page.goto("/map");
  const search = page.getByRole("searchbox").or(page.getByPlaceholder(/Search for a restaurant/i)).first();
  await search.fill("Green Bowl");
  await search.press("Enter");

  const result = page.locator(".restaurant-results li", { hasText: restaurant.name });
  await expect(result).toBeVisible({ timeout: 15_000 });
  await result.getByRole("button", { name: "Menu" }).click();

  await expect(page.getByText("Bol de quinoa i cigrons")).toBeVisible({ timeout: 15_000 });
});

test("dishes appear while the menu is read, and stay in place when it is ready", async ({ page }) => {
  const [quinoa, cheese] = menu.sections[0]!.items;
  const checking = { ...quinoa, verdict: "unknown", checking: true };
  const reading = { ...menu, status: "processing", stage: "finding", sections: [] as unknown[] };
  const withDishes = (stage: string, items: unknown[]) => ({ ...reading, stage, sections: [{ id: "s1", name: "Plats", items }] });
  let answer: unknown = reading;
  await mockJson(page, /\/v1\/restaurants\/search\?/, [{ ...restaurant, websiteUrl: "https://green-bowl.example" }]);
  await mockJson(page, new RegExp(`/v1/restaurants/${restaurant.id}/menu$`), { code: "NOT_FOUND" }, 404);
  await mockJson(page, /\/v1\/restaurants\/(?:resolve|website)/, { ...restaurant, websiteUrl: "https://green-bowl.example" });
  await mockJson(page, /\/v1\/(?:restaurants\/[^/]+\/)?menus?\/discover/, reading, 202);
  await page.route(/\/v1\/menus\/analyses\//, (route) => route.fulfill({ json: answer }));

  await page.goto("/map");
  const search = page.getByRole("searchbox").or(page.getByPlaceholder(/Search for a restaurant/i)).first();
  await search.fill("Green Bowl");
  await search.press("Enter");
  await page.locator(".restaurant-results li", { hasText: restaurant.name }).getByRole("button", { name: "Menu" }).click();
  await expect(page.getByText("Looking for the menu…").first()).toBeVisible({ timeout: 15_000 });

  answer = withDishes("reading", [checking]);
  const first = page.locator("article.menu-dish", { hasText: "Bol de quinoa" });
  await expect(first.getByText("Being checked")).toBeVisible();
  await expect(page.getByText("Reading the menu: 1 dish so far")).toBeVisible();

  answer = withDishes("checking", [checking, cheese]);
  await expect(page.locator("article.menu-dish")).toHaveCount(2);
  await expect(page.locator(".menu-diet-label-vegan")).toHaveCount(0);
  const before = await first.boundingBox();

  answer = menu;
  await expect(first.locator(".menu-diet-label-vegan")).toBeVisible();
  await expect(page.locator("article.menu-dish")).toHaveCount(2);
  const after = await first.boundingBox();
  expect(Math.abs(after!.y - before!.y), "the list must not jump").toBeLessThanOrEqual(2);
});

test("log a visit in the diary and see it on the profile", async ({ page }) => {
  await page.goto("/restaurant/asante-bcn");
  await expect(page.locator("h1").first()).toContainText("Asante", { timeout: 15_000 });

  await page.getByRole("button", { name: "Log a visit" }).click();
  // Not signed in: the local test login (localhost only) stands in for an account.
  await page.getByRole("button", { name: /Log in as\s*tester_local/ }).click();

  const rating = page.getByRole("slider", { name: "Rating", exact: true });
  await rating.focus();
  await rating.press("ArrowRight");
  await rating.press("ArrowRight");
  await page.getByRole("button", { name: /Save visit & review/ }).click();

  // The API does not answer here: the visit stays on the device, and nobody is told the review is out.
  await expect(page.getByRole("alert")).toContainText("the review is not published yet");
  await expect(page.getByText("Saved!")).toHaveCount(0);
  await page.getByRole("alert").getByRole("button", { name: "Close" }).click();

  await page.goto("/profile");
  await expect(page.getByText("Asante").first()).toBeVisible({ timeout: 15_000 });
});

test("add a menu from the restaurant's pane, and go back to it", async ({ page, isMobile }) => {
  await mockJson(page, /\/v1\/restaurants\/search\?/, [restaurant]);
  await mockJson(page, /\/v1\/restaurants\/menu-analys|\/v1\/menus/, menu);

  await page.goto("/map");
  const search = page.getByRole("searchbox").or(page.getByPlaceholder(/Search for a restaurant/i)).first();
  await search.fill("Green Bowl");
  await search.press("Enter");
  await page.locator(".restaurant-results li", { hasText: restaurant.name }).click();

  // The sign-in dialog says what it is for, and is not trapped under the header.
  await page.getByRole("button", { name: /Edit restaurant/ }).click();
  const signIn = page.getByRole("dialog", { name: "Sign in to edit this place" });
  await signIn.getByRole("button", { name: "Close" }).click();
  await expect(signIn).toBeHidden();

  // Once signed in, the form opens over the map and can be closed.
  await page.getByRole("button", { name: /Edit restaurant/ }).click();
  await signIn.getByRole("button", { name: /tester_local/ }).click();
  const editForm = page.getByRole("dialog").filter({ hasText: "Edit restaurant details" });
  await editForm.getByRole("button", { name: "Close" }).click();
  await expect(editForm).toBeHidden();

  await page.getByRole("button", { name: "Upload the menu (photos or PDF)" }).click();

  const form = page.getByRole("region", { name: "Add the menu" });
  await expect(form).toBeInViewport();
  await expect(form.getByText(restaurant.name)).toBeVisible();
  if (isMobile) {
    await page.goBack();
    await expect(form).toBeHidden();
    await page.getByRole("button", { name: "Upload the menu (photos or PDF)" }).click();
    await form.getByRole("button", { name: "Close" }).click();
    await expect(form).toBeHidden();
    await page.getByRole("button", { name: "Upload the menu (photos or PDF)" }).click();
  }

  await form.locator("input[type=file][multiple]").setInputFiles({
    name: "carta.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  });
  await expect(form.getByText("carta.pdf")).toBeVisible();
  await form.getByRole("button", { name: /Analy[sz]e/i }).click();
  await expect(page.getByText("Bol de quinoa i cigrons")).toBeVisible({ timeout: 15_000 });
  // The menu shows a moment before it is in the history.
  await expect(page).toHaveURL(/[?&]menu=1/);

  await page.goBack();
  await expect(page.getByRole("button", { name: "Upload the menu (photos or PDF)" })).toBeVisible();
  if (isMobile) await expect(form).toBeHidden();
});

test("closing a restaurant opened from a link leaves the map in view", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the panel only covers the map on a phone");
  await mockJson(page, new RegExp(`/v1/restaurants/${restaurant.id}$`), restaurant);
  await page.goto(`/map?place=${restaurant.id}`);
  const sheet = page.locator(".bottom-sheet-container");
  await expect(sheet).toHaveClass(/snap-half/);
  await expect(page.getByRole("heading", { name: restaurant.name })).toBeVisible();
  await page.locator(".bottom-sheet-container").getByRole("button", { name: /^(Close|Back)/ }).first().click();
  await expect(sheet).toHaveClass(/snap-collapsed/);
});

test("a restaurant tapped in the search results shows itself, not the list", async ({ page }) => {
  await mockJson(page, /\/v1\/restaurants\/search\?/, [restaurant]);
  await mockJson(page, new RegExp(`/v1/restaurants/${restaurant.id}$`), restaurant);
  await page.goto(`/map?q=${encodeURIComponent(restaurant.name)}`);
  await page.locator(".restaurant-results li", { hasText: restaurant.name }).first().click();
  await expect(page.locator(".restaurant-detail-pane").getByRole("heading", { name: restaurant.name })).toBeInViewport();
});

test("a tap on the handle opens the half-height sheet fully", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the handle is only on a phone");
  await mockJson(page, new RegExp(`/v1/restaurants/${restaurant.id}$`), restaurant);
  await page.goto(`/map?place=${restaurant.id}`);
  await expect(page.locator(".bottom-sheet-container")).toHaveClass(/snap-half/);
  await page.locator(".bottom-sheet-handle-bar").tap();
  await expect(page.locator(".bottom-sheet-container")).toHaveClass(/snap-expanded/);
});

test("correct a restaurant from the map: only what the API saves is said to be saved", async ({ page }) => {
  await mockJson(page, new RegExp(`/v1/restaurants/${restaurant.id}$`), restaurant);
  await mockJson(page, /\/v1\/restaurants\/search\?/, [restaurant]);
  await page.goto(`/map?place=${restaurant.id}`);

  await page.getByRole("button", { name: /Edit restaurant or report closed/ }).click();
  await page.getByRole("button", { name: /Log in as\s*tester_local/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Vegetarian" }).click();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Your change was not saved");

  const corrected = { ...restaurant, isVegan: false, isVegetarian: true };
  await mockJson(page, new RegExp(`/v1/restaurants/${restaurant.id}/edit$`), { success: true, closed: false, restaurant: corrected });
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("status")).toContainText("Everyone will see the change");
  await expect(dialog).toBeHidden();
  await expect(page.locator(".bottom-sheet-container")).toContainText("Vegetarian");
});

test("a featured restaurant that people have closed does not stay open on the map", async ({ page }) => {
  let answer = () => {};
  const asked = new Promise<void>((resolve) => { answer = resolve; });
  await mockJson(page, /\/v1\/restaurants\/curated\?/, []);
  await page.route(/\/v1\/restaurants\/curated\/changes$/, async (route) => {
    await asked;
    await route.fulfill({ json: { closed: ["asante-bcn"], restaurants: [] } });
  });
  await mockJson(page, /\/v1\/location\/approximate/, { latitude: 40.4168, longitude: -3.7038, city: "Madrid" });
  await page.goto("/map?place=asante-bcn");
  const name = page.getByRole("heading", { name: "Asante" });
  await expect(name).toBeVisible();
  answer();
  await expect(name).toHaveCount(0);
});
