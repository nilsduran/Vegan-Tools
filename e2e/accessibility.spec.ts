import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { SCANNED_GTIN } from "./support/barcode-video";
import { expect, mockJson, test } from "./support/app";

/**
 * WCAG 2.2 A and AA, as far as a program can tell (axe finds only part of the
 * problems; the rest needs a keyboard, a screen reader and a person). Light theme
 * only: the dark one still has too many contrast failures to list them here.
 *
 * KNOWN lists every failure accepted for now, so the number can only go down:
 * something new fails the test, and so does an entry that no longer happens.
 * Fixed one? Delete its line. Do not add lines without asking.
 *
 * Measured on the phone profile only: in December 2026 it showed every failure the
 * desktop one did, and half the pages is half the time in CI.
 */
interface Known {
  rule: string;
  /** axe only measures it on some machines (fonts decide whether it is in view), so it may be missing. */
  sometimes?: boolean;
  /** Matches the failing elements. */
  selector: string;
  why: string;
}

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const KNOWN: Record<string, Known[]> = {
  map: [
    { rule: "target-size", selector: ".search-clear-btn", why: "29 x 21 px; the minimum is 24 x 24" },
  ],
  resources: [
    { rule: "color-contrast", selector: ".amazon-affiliate-disclaimer p", why: "#94a3b8 on the page, 2.47:1; the minimum is 4.5:1" },
  ],
  "sign-in dialog": [
    { rule: "color-contrast", selector: ".auth-mode-tabs button", why: "#64748b on #f1f5f9, 4.34:1" },
    { rule: "color-contrast", selector: ".auth-divider span", why: "#94a3b8 on white, 2.56:1" },
    { rule: "color-contrast", selector: ".auth-privacy-note", why: "#94a3b8 on white, 2.56:1", sometimes: true },
    { rule: "color-contrast", selector: ".auth-field button, .auth-form + div button", why: "#059669 on white, 3.76:1" },
    { rule: "target-size", selector: ".auth-field button", why: "«Forgot password?» is 19 px high and touches the field" },
  ],
};

async function expectAccessible(page: Page, name: string) {
  // Colours are read once they have stopped changing.
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  const { violations } = await new AxeBuilder({ page })
    .withTags(TAGS)
    // The pins overlap depending on the zoom, and their place on the map is what they say.
    .exclude(".leaflet-container")
    // Quick sign-in that only exists on localhost.
    .exclude(".auth-localhost-box")
    // One page is enough: these have no frames from other sites to look into.
    .setLegacyMode()
    .analyze();

  const known = KNOWN[name] ?? [];
  const seen = new Set<Known>();
  const unexpected: string[] = [];
  for (const violation of violations) {
    if (violation.impact !== "serious" && violation.impact !== "critical") continue;
    for (const node of violation.nodes) {
      const target = String(node.target[0]);
      const element = page.locator(target).first();
      let match: Known | undefined;
      for (const entry of known) {
        if (entry.rule === violation.id && (await element.evaluate((el, selector) => el.matches(selector), entry.selector))) match = entry;
      }
      if (match) seen.add(match);
      else unexpected.push(`${violation.id}: ${target}\n    ${node.failureSummary?.split("\n").slice(1).join(" ").trim()}\n    ${violation.helpUrl}`);
    }
  }
  expect(unexpected, `new accessibility failures (${name})`).toEqual([]);
  expect(
    known.filter((entry) => !entry.sometimes && !seen.has(entry)).map((entry) => `${entry.rule}: ${entry.selector}`),
    `no longer failing: delete these lines from KNOWN["${name}"]`,
  ).toEqual([]);
}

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

for (const [name, path] of [
  ["home", "/"],
  ["restaurant", "/restaurant/asante-bcn"],
  ["resources", "/resources"],
  ["settings", "/settings"],
] as const) {
  test(`${name} has no new accessibility failures`, async ({ page, isMobile }) => {
    test.skip(!isMobile, "measured once, on the phone profile");
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    await expectAccessible(page, name);
  });
}

test("the map with a restaurant open has no new accessibility failures", async ({ page, isMobile }) => {
  test.skip(!isMobile, "measured once, on the phone profile");
  await mockJson(page, /\/v1\/restaurants\/search\?/, [restaurant]);
  await page.goto("/map");
  const search = page.getByRole("textbox", { name: /Search for a restaurant/i });
  await search.fill("Green Bowl");
  await search.press("Enter");
  await page.locator(".restaurant-results li", { hasText: restaurant.name }).click();
  await expect(page.getByRole("region", { name: restaurant.name })).toBeVisible();
  await expectAccessible(page, "map");
});

test("a scanned product is read out, and has no new accessibility failures", async ({ page, isMobile }) => {
  test.skip(!isMobile, "measured once, on the phone profile");
  await mockJson(page, new RegExp(`/v1/products/${SCANNED_GTIN}(\\?|$)`), {
    gtin: SCANNED_GTIN,
    productName: "E2E fish soup",
    verdict: "non_vegetarian",
    assurance: "external",
    definitive: false,
    reason: "Contains cod.",
    matchedIngredients: [],
    findings: [],
    classifierVersion: "e2e",
    traces: [],
    revision: 1,
    evidence: [],
  });
  await page.goto(`/product/${SCANNED_GTIN}`);
  await expect(page.getByRole("status").filter({ hasText: "E2E fish soup. Non-vegetarian. Contains cod." })).toBeAttached();
  await expectAccessible(page, "product");
});

test("the sign-in dialog works with the keyboard, and has no new accessibility failures", async ({ page, isMobile }) => {
  await page.goto("/profile");
  const opener = page.getByRole("button", { name: "Sign in / Create account" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeFocused();
  if (isMobile) await expectAccessible(page, "sign-in dialog");

  // Tab goes round inside it: the last control leads to the first.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
