import type { Page } from "@playwright/test";
import { expect, test } from "./support/app";

/**
 * A page that cannot be shown must not take the whole app with it: the header and the
 * navigation stay, the person is told, and going to another page works.
 */

// The service worker keeps a copy of every page file and would hide the failure.
test.use({ serviceWorkers: "block" });

const RESOURCES_FILE = /\/assets\/ResourcesPage-[^/]+\.js$/;

/** How many times the browser has loaded the document: more than expected means a reload loop. */
function countLoads(page: Page): () => number {
  let loads = 0;
  page.on("domcontentloaded", () => loads++);
  return () => loads;
}

/** Enough for a reload in the middle, on a slow machine. */
const AFTER_RELOAD = { timeout: 15_000 };

async function expectPageError(page: Page) {
  await expect(page.getByRole("alert")).toContainText("This page could not be opened", AFTER_RELOAD);
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect(page.locator(".site-header")).toBeVisible();
  await expect(page.getByRole("navigation").first()).toBeAttached();
}

const resourcesHeading = (page: Page) => page.getByRole("heading", { name: "Someone, not something." });

/** Uses the navigation that fits the screen, as a person would. */
async function goToProfile(page: Page) {
  await page.getByRole("navigation").getByRole("link", { name: "Profile" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.locator("main h1, main h2").first()).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
}

test("a page file that does not load leaves the app usable", async ({ page }) => {
  await page.route(RESOURCES_FILE, (route) => route.fulfill({ status: 404, body: "Not found" }));
  const loads = countLoads(page);

  await page.goto("/");
  await page.locator(".site-footer").getByRole("link", { name: "Resources" }).click();
  await expectPageError(page);
  await goToProfile(page);
  // The version is the same, so a reload would not have helped.
  expect(loads()).toBe(1);

  await page.unroute(RESOURCES_FILE);
  await page.locator(".site-footer").getByRole("link", { name: "Resources" }).click();
  // The browser remembers the failed file, so the button is what brings the page back.
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(resourcesHeading(page)).toBeVisible(AFTER_RELOAD);
});

test("an error while drawing a page leaves the app usable", async ({ page }) => {
  await page.route(RESOURCES_FILE, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "export const ResourcesPage = () => { throw new Error('broken page'); };",
    }),
  );
  await page.goto("/resources");
  await expectPageError(page);
  await goToProfile(page);
});

test.describe("after a deploy", () => {
  const VERSION_CHECK = /\/index\.html\?/;

  /** What the server answers once a new version is published: another entry file. */
  async function publishNewVersion(page: Page) {
    await page.route(VERSION_CHECK, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><script type="module" crossorigin src="/assets/index-NEWBUILD.js"></script><div id="root"></div>',
      }),
    );
  }

  test("a tab with the old version reloads by itself and shows the page", async ({ page }) => {
    const loads = countLoads(page);
    await page.goto("/");
    await publishNewVersion(page);
    // The old file is missing for as long as the old version is open: a browser may ask for it twice.
    let oldVersion = true;
    page.on("request", (request) => {
      if (request.isNavigationRequest()) oldVersion = false;
    });
    await page.route(RESOURCES_FILE, (route) =>
      oldVersion ? route.fulfill({ status: 404, body: "Not found" }) : route.fallback(),
    );

    await page.locator(".site-footer").getByRole("link", { name: "Resources" }).click();
    await expect.poll(loads, AFTER_RELOAD).toBe(2);
    await expect(resourcesHeading(page)).toBeVisible(AFTER_RELOAD);
  });

  test("it reloads only once when the page is still missing", async ({ page }) => {
    const loads = countLoads(page);
    await publishNewVersion(page);
    await page.route(RESOURCES_FILE, (route) => route.fulfill({ status: 404, body: "Not found" }));

    await page.goto("/resources");
    await expectPageError(page);
    // Long enough for another reload to show, if there were one.
    await page.waitForTimeout(1_500);
    expect(loads()).toBe(2);
    await expectPageError(page);
  });
});
