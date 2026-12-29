// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { BrandEthics, UniversalScanResult } from "@vegan-tools/domain";
import { afterEach, describe, expect, it, vi } from "vitest";

const getBrandEthics = vi.fn<(brand: string, language: string) => Promise<BrandEthics>>();
vi.mock("../api", () => ({ getBrandEthics: (brand: string, language: string) => getBrandEthics(brand, language) }));

import { setLanguage } from "../i18n";
import { UniversalResult } from "./UniversalResult";

const cleanser: UniversalScanResult = {
  subject: "cosmetic",
  title: "Hydrating Cleanser",
  brand: "SomeBrand",
  verdict: "unknown",
  reason: "The ingredient list could not be checked.",
  concerns: ["Possible animal testing"],
  alternatives: [],
  findings: [],
  traces: [],
  assurance: "unverified",
  sources: [],
};

function renderResult(result: UniversalScanResult) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <UniversalResult result={result} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  getBrandEthics.mockReset();
});

describe("UniversalResult for cosmetics", () => {
  it("waits for the brand check and then gives one verdict", async () => {
    let answer: (value: BrandEthics) => void = () => {};
    getBrandEthics.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderResult(cleanser);

    // No verdict yet, so nothing can be contradicted a moment later.
    expect(screen.getByRole("status").textContent).toMatch(/brand tests on animals/i);
    expect(screen.queryByText(/Unknown|Desconegut/)).toBeNull();

    answer({
      brand: "SomeBrand",
      status: "tests_on_animals",
      summary: "Sold where animal testing is required.",
      sources: [],
      checkedAt: "2026-11-23T00:00:00.000Z",
    });
    expect(await screen.findByText(/Not cruelty-free: the brand tests on animals/)).toBeTruthy();
    expect(screen.getByText("Not vegan")).toBeTruthy();
    // The model's guess ("possible animal testing") would only repeat it vaguely.
    expect(screen.queryByText("Possible animal testing")).toBeNull();
  });

  it("does not wait when the ingredients already say it is not vegan", () => {
    getBrandEthics.mockReturnValue(new Promise(() => {}));
    renderResult({ ...cleanser, verdict: "probably_vegetarian", reason: "Contains honey.", concerns: [] });
    expect(screen.getByText("Contains honey.")).toBeTruthy();
  });

  it("gives the verdict once when the brand check fails, without asking again and again", async () => {
    getBrandEthics.mockRejectedValue(new Error("Automatic recognition is busy right now. Try again in a minute."));
    renderResult(cleanser);
    expect(await screen.findByText("The ingredient list could not be checked.")).toBeTruthy();
    expect(screen.getByText(/could not check whether the brand tests on animals/i)).toBeTruthy();
    // A failed query used to be retried by every component that mounted, and
    // the page swapped between "checking" and the verdict forever.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(getBrandEthics).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps the product's own verdict when the brand is cruelty-free", async () => {
    getBrandEthics.mockResolvedValue({
      brand: "SomeBrand",
      status: "cruelty_free",
      summary: "Leaping Bunny certified.",
      sources: [],
      checkedAt: "2026-11-23T00:00:00.000Z",
    });
    renderResult({ ...cleanser, verdict: "probably_vegan", reason: "No animal ingredient found.", concerns: [] });
    expect(await screen.findByText("No animal ingredient found.")).toBeTruthy();
  });
});

describe("UniversalResult for a label that could not be copied", () => {
  it("says in Catalan what to do, and does not claim the list was checked", () => {
    setLanguage("ca");
    renderResult({
      ...cleanser,
      subject: "ingredient_label",
      title: "",
      brand: undefined,
      concerns: [],
      reason: "This label could not be read in full. Scan the barcode or type the ingredients.",
    });
    expect(screen.getByText("No s'ha pogut llegir tota l'etiqueta. Escaneja el codi de barres o escriu els ingredients.")).toBeDefined();
    expect(screen.getByText(/Reconeixement automàtic/)).toBeDefined();
    setLanguage("en");
  });
});

describe("UniversalResult for a food or cosmetic read from a photo or a link", () => {
  const list = "Farina, llet, sucre";
  const own = "Vegetarian but not vegan: contains Milk.";

  it.each(["food", "cosmetic"] as const)("gives our reason in Catalan when the list judged a %s", (subject) => {
    setLanguage("ca");
    renderResult({ ...cleanser, subject, brand: undefined, concerns: [], verdict: "probably_vegetarian", reason: own, ingredientsText: list });
    expect(screen.getByText(/Conté llet\./)).toBeDefined();
    expect(screen.queryByText(/contains/)).toBeNull();
    setLanguage("en");
  });

  it("leaves the model's reason as it is", () => {
    setLanguage("ca");
    const reason = "Conté Llet, segons la fitxa. Made with milk.";
    renderResult({ ...cleanser, subject: "food", brand: undefined, concerns: [], reason, ingredientsText: undefined });
    expect(screen.getByText(reason)).toBeDefined();
    setLanguage("en");
  });
});
