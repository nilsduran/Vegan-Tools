import { SCANNED_GTIN, barcodePng } from "./support/barcode-video";
import { expect, mockJson, test } from "./support/app";

const product = {
  gtin: SCANNED_GTIN,
  productName: "E2E oat drink",
  brand: "Test brand",
  verdict: "vegan",
  assurance: "external",
  definitive: false,
  reason: "Open Food Facts marks this product as vegan and no conflicting ingredient was found.",
  matchedIngredients: [],
  findings: [],
  classifierVersion: "e2e",
  traces: [],
  revision: 1,
  evidence: [],
};

test("scans a barcode with the camera and shows the product", async ({ page }) => {
  await mockJson(page, new RegExp(`/v1/products/${SCANNED_GTIN}(\\?|$)`), product);
  const started = Date.now();
  await page.goto("/scanner");

  // The fake camera shows an EAN-13; the app must read it, not report a
  // missing permission (the bug of November 2026 on devices without a
  // native BarcodeDetector).
  await expect(page.getByText(/Camera access is unavailable|barcode reader could not start/i)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "E2E oat drink" })).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(new RegExp(`/product/${SCANNED_GTIN}$`));
  test.info().annotations.push({ type: "scan-to-result-ms", description: String(Date.now() - started) });
});

test("corrects a scanned product: only what the API saves is said to be saved", async ({ page }) => {
  await mockJson(page, new RegExp(`/v1/products/${SCANNED_GTIN}(\\?|$)`), product);
  await page.goto(`/product/${SCANNED_GTIN}`);
  await page.getByRole("button", { name: "Is it wrong? Correct it" }).click();
  await page.getByRole("button", { name: /Log in as\s*tester_local/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Vegetarian" }).click();
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Your change was not saved");

  await mockJson(page, new RegExp(`/v1/products/${SCANNED_GTIN}/correction$`), {
    correction: { verdict: "vegetarian", reason: "Contains milk powder", reasonCa: "Conté llet en pols", correctedAt: new Date().toISOString() },
  });
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog.getByRole("status")).toContainText("Everyone will see the change");
  await dialog.getByRole("button", { name: "Close" }).last().click();
  await expect(page.locator(".product-result")).toContainText("Contains milk powder");
  await expect(page.locator(".product-result")).toContainText("Corrected by a person");
});

test("explains how to enable a denied camera and still allows typing ingredients", async ({ page }) => {
  // Without this the fake camera reads the barcode and leaves the page.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await mockJson(page, /\/v1\/ingredients\/classify$/, {
    verdict: "non_vegetarian", reason: "Contains Cod.", matchedIngredients: ["Cod"], findings: [], traces: [],
    classifierVersion: "test", definitive: true, assurance: "label_based",
  });
  await page.goto("/scanner");
  await expect(page.getByText(/Camera access is unavailable/)).toBeVisible();
  await expect(page.getByRole("button", { name: /How to enable camera/ })).toBeVisible();

  await page.locator("summary", { hasText: /Or type the ingredients|O escriu els ingredients/ }).click();
  await page.locator("#ingredients-text").fill("Ingredients: wheat flour, cod, olive oil, salt");
  await page.getByRole("button", { name: /Check ingredients/ }).click();
  await expect(page.locator(".verdict-non_vegetarian").first()).toBeVisible();
});

test("a restaurant menu QR code leads to the dishes I can order", async ({ page }) => {
  // Keep the fake camera from reading its barcode and leaving the page.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await mockJson(page, /\/v1\/menus\/discover$/, {
    id: "menu-e2e",
    editToken: "token",
    status: "ready",
    restaurantName: "Bar E2E",
    sourceLabel: "Website",
    sourceUrl: "https://bar-e2e.example/carta",
    sourceFiles: [],
    sourceCapturedAt: new Date().toISOString(),
    originalLanguage: "ca",
    sections: [
      {
        id: "s1",
        name: "Plats",
        items: [
          { id: "d1", originalName: "Amanida de cigrons", name: "Amanida de cigrons", verdict: "vegan", reason: "" },
          { id: "d2", originalName: "Croquetes de pernil", name: "Croquetes de pernil", verdict: "non_vegetarian", reason: "" },
        ],
      },
    ],
    createdAt: new Date().toISOString(),
    originalDeleteAt: new Date().toISOString(),
  });

  await page.goto("/scanner");
  // A pasted link is checked straight away, with no "code detected" step.
  await page.locator("#barcode").fill("https://bar-e2e.example/carta");
  await page.locator("#barcode").press("Enter");

  await expect(page).toHaveURL(/\/scan\/menu\?url=/);
  await expect(page.getByText("Amanida de cigrons")).toBeVisible();
  await expect(page.getByText(/classified automatically|classificats automàticament/)).toBeVisible();
});

test("a misread barcode number is rejected instead of looked up", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await page.goto("/scanner");
  await page.locator("#barcode").fill("3017620422004");
  await page.locator("#barcode").press("Enter");
  await expect(page.getByRole("alert")).toContainText(/not valid|no és vàlid/);
  await expect(page).toHaveURL(/\/scanner$/);
});

test("the camera recognises an activity from a photo", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await mockJson(page, /\/v1\/scan\/photo/, {
    subject: "activity",
    title: "Horse riding",
    verdict: "non_vegetarian",
    reason: "Horses are used for riding.",
    concerns: ["Animals used for entertainment"],
    alternatives: ["Visit an animal sanctuary"],
    findings: [],
    traces: [],
    assurance: "unverified",
    sources: [],
  });

  await page.goto("/scanner");
  await page.getByTestId("scan-photo-input").setInputFiles({
    name: "horse.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  });

  await expect(page.getByRole("heading", { name: "Horse riding" })).toBeVisible();
  await expect(page.getByText("Visit an animal sanctuary")).toBeVisible();
  await expect(page.getByText(/Automatic recognition|Reconeixement automàtic/)).toBeVisible();
});

test("a heavy photo is made smaller before it is sent", async ({ page }) => {
  let sent = 0;
  await page.route(/\/v1\/scan\/photo/, async (route) => {
    sent = route.request().postDataBuffer()?.byteLength ?? 0;
    await route.fulfill({
      status: 503,
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { code: "SCAN_UNAVAILABLE", message: "Busy" },
    });
  });
  // Without the camera: its simulated barcode would be read first and change the page.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await page.goto("/scanner");
  await page.getByTestId("scan-photo-input").waitFor({ state: "attached" });
  // A noisy 12 MP picture, as heavy as a phone's, made in the page itself.
  const original = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext("2d")!;
    const tile = context.createImageData(500, 500);
    for (let index = 0; index < tile.data.length; index += 1) tile.data[index] = index % 4 === 3 ? 255 : 90 + Math.random() * 80;
    for (let x = 0; x < 4000; x += 500) for (let y = 0; y < 3000; y += 500) context.putImageData(tile, x, y);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), "image/jpeg", 0.92));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "label.jpg", { type: "image/jpeg" }));
    const input = document.querySelector<HTMLInputElement>('[data-testid="scan-photo-input"]')!;
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return blob.size;
  });
  await expect.poll(() => sent, { timeout: 25_000 }).toBeGreaterThan(0);
  expect(original).toBeGreaterThan(3_000_000);
  expect(sent).toBeLessThan(original / 2);
});

test("an unknown link can be checked and its page is classified", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await mockJson(page, /\/v1\/scan\/url$/, {
    subject: "activity",
    title: "Rutes a cavall",
    verdict: "non_vegetarian",
    reason: "Horses are ridden.",
    concerns: [],
    alternatives: [],
    findings: [],
    traces: [],
    assurance: "unverified",
    sources: [],
  });

  await page.goto("/scanner");
  await page.locator("#barcode").fill("https://hipica.example/");
  await page.locator("#barcode").press("Enter");
  await expect(page.getByRole("heading", { name: "Rutes a cavall" })).toBeVisible();
});

test("a photo of the barcode works when the live camera does not", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await mockJson(page, new RegExp(`/v1/products/${SCANNED_GTIN}(\\?|$)`), product);
  await page.goto("/scanner");
  await page.getByTestId("scan-photo-input").setInputFiles({
    name: "barcode.png",
    mimeType: "image/png",
    buffer: barcodePng(SCANNED_GTIN),
  });
  await expect(page.getByRole("heading", { name: "E2E oat drink" })).toBeVisible({ timeout: 15_000 });
});

test("the shutter photographs something without a code and recognises it", async ({ page }) => {
  // A camera that films something with no code in it (an animated canvas), so
  // the live reader finds nothing and the photo is what gets checked.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const context = canvas.getContext("2d")!;
      let tick = 0;
      const draw = () => {
        tick += 1;
        context.fillStyle = "#c8b48a";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#5a3d1e";
        context.font = "120px sans-serif";
        context.fillText("Horse riding", 200 + (tick % 20), 380);
      };
      draw();
      window.setInterval(draw, 100);
      return canvas.captureStream(10);
    };
  });
  await mockJson(page, /\/v1\/scan\/photo/, {
    subject: "activity",
    title: "Horse riding",
    verdict: "non_vegetarian",
    reason: "Horses are used for riding.",
    concerns: ["Animals used for entertainment"],
    alternatives: ["Visit an animal sanctuary"],
    findings: [],
    traces: [],
    assurance: "unverified",
    sources: [],
  });

  await page.goto("/scanner");
  await page.getByRole("button", { name: /Take a photo|Fes una foto/ }).click();
  await expect(page.getByRole("heading", { name: "Horse riding" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Visit an animal sanctuary")).toBeVisible();
});
