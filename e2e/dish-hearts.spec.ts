import type { Page } from "@playwright/test";
import { expect, mockJson, test } from "./support/app";

/**
 * A heart on a dish (issue 122): put from the restaurant's page without any visit, kept in the
 * diary form, on a phone and on a computer. The API is mocked and remembers the hearts.
 */

const PLACE = "asante-bcn";

const menu = {
  id: "menu-e2e-hearts",
  editToken: "token",
  status: "ready",
  restaurantName: "Asante",
  sourceLabel: "Website",
  sourceFiles: [],
  sourceCapturedAt: new Date().toISOString(),
  originalLanguage: "ca",
  sections: [
    {
      id: "s1",
      name: "Plats",
      items: [
        { id: "d1", originalName: "Bol de quinoa i cigrons", name: "Bol de quinoa i cigrons", verdict: "vegan", reason: "" },
        { id: "d2", originalName: "Curri de cacauet amb tofu", name: "Curri de cacauet amb tofu", verdict: "vegan", reason: "" },
      ],
    },
  ],
  createdAt: new Date().toISOString(),
  originalDeleteAt: new Date().toISOString(),
};

/** One person already liked the curry, so it comes first. */
async function mockHearts(page: Page): Promise<Set<string>> {
  const mine = new Set<string>();
  await mockJson(page, new RegExp(`/v1/restaurants/${PLACE}/menu$`), menu);
  await page.route(/\/v1\/dish-hearts\?/, (route) => {
    const counts: Record<string, number> = { "Curri de cacauet amb tofu": 1 };
    for (const dish of mine) counts[dish] = (counts[dish] ?? 0) + 1;
    return route.fulfill({ json: { hearts: counts } });
  });
  await page.route(/\/v1\/users\/[^/]+\/dish-hearts/, (route) => {
    const dish = new URL(route.request().url()).searchParams.get("dish");
    if (route.request().method() === "PUT" && dish) mine.add(dish);
    if (route.request().method() === "DELETE" && dish) mine.delete(dish);
    return route.fulfill({ json: dish ? { ok: true } : { hearts: [...mine].map((name) => ({ restaurantId: PLACE, dish: name })) } });
  });
  return mine;
}

test("a heart from the restaurant page needs no visit, and the diary shows it", async ({ page }, testInfo) => {
  const mine = await mockHearts(page);
  await page.goto(`/restaurant/${PLACE}`);
  const dishes = page.locator(".place-menu li");
  await expect(dishes.first()).toContainText("Curri de cacauet", { timeout: 15_000 });

  // Without an account, the heart asks to sign in and saves nothing.
  const quinoa = dishes.filter({ hasText: "Bol de quinoa" }).getByRole("button", { name: /Really liked it/ });
  await quinoa.click();
  const signIn = page.getByRole("dialog", { name: "Sign in to like a dish" });
  await expect(signIn).toBeVisible();
  expect(mine.size).toBe(0);
  await signIn.getByRole("button", { name: /tester_local/ }).click();

  await quinoa.click();
  await expect(quinoa).toHaveAttribute("aria-pressed", "true");
  await expect(quinoa).toContainText("1");
  expect([...mine]).toEqual(["Bol de quinoa i cigrons"]);
  // The list does not move under the finger.
  await expect(dishes.first()).toContainText("Curri de cacauet");
  await page.locator(".place-menu").screenshot({ path: testInfo.outputPath("place-menu.png") });

  await page.getByRole("button", { name: "Been here" }).click();
  const form = page.getByRole("dialog", { name: "Asante Log a visit" });
  await form.getByText("What did you eat?").click();
  await form.getByRole("button", { name: "Bol de quinoa i cigrons", exact: true }).click();
  const inForm = form.getByRole("button", { name: "Really liked it: Bol de quinoa i cigrons" });
  await expect(inForm).toHaveAttribute("aria-pressed", "true");
  await expect(form.getByText(/Hearts are public/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("diary-form.png") });

  await inForm.click();
  await expect(inForm).toHaveAttribute("aria-pressed", "false");
  expect(mine.size).toBe(0);
});

test("the whole menu has a heart on each vegan dish", async ({ page }, testInfo) => {
  await mockHearts(page);
  await page.goto(`/restaurant/${PLACE}/menu`);
  const curry = page.locator("article.menu-dish", { hasText: "Curri de cacauet" });
  await expect(curry.getByRole("button", { name: /Really liked it/ })).toContainText("1", { timeout: 15_000 });
  await page.screenshot({ path: testInfo.outputPath("menu.png") });
});
