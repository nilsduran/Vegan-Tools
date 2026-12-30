// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ProductScannerPage } from "./ProductScannerPage.js";
import * as api from "../api.js";
import { setLanguage } from "../i18n.js";
import type { ProductResult } from "@vegan-tools/domain";

vi.mock("../api.js", () => ({
  getProduct: vi.fn(),
  classifyIngredientList: vi.fn(),
  extractIngredientText: vi.fn(),
  extractProductIngredientText: vi.fn(),
  analyzeScanPhoto: vi.fn(),
  analyzeScanUrl: vi.fn(),
  getBrandEthics: vi.fn(),
}));

const readCodeFromPhoto = vi.fn<(file: File) => Promise<string | undefined>>(async () => undefined);
vi.mock("../components/BarcodeCamera.js", () => ({
  readCodeFromPhoto: (file: File) => readCodeFromPhoto(file),
  BarcodeCamera: ({ onDetected }: { onDetected: (code: string) => void }) => (
    <div data-testid="mock-barcode-camera">
      <button type="button" onClick={() => onDetected("3017620422003")}>
        Simulate QR/Barcode Scan
      </button>
    </div>
  ),
}));

function renderScanner(initialEntry = "/product") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/product" element={<ProductScannerPage />} />
          <Route path="/product/:gtin" element={<ProductScannerPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ProductScannerPage Form UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    globalThis.URL.createObjectURL = vi.fn(() => "blob:mock-image-url");
    globalThis.URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("explains an Amazon warehouse sticker and checks an Amazon product code", async () => {
    const user = userEvent.setup();
    vi.mocked(api.analyzeScanUrl).mockResolvedValue({
      subject: "food",
      title: "Multivitamin",
      verdict: "unknown",
      reason: "The ingredient list could not be checked.",
      concerns: [],
      alternatives: [],
      findings: [],
      traces: [],
      assurance: "unverified",
      sources: [],
    });
    renderScanner("/product");
    const input = screen.getByLabelText(/enter a barcode/i);

    await user.type(input, "X000YDE42L");
    await user.click(screen.getByRole("button", { name: /look up/i }));
    expect(await screen.findByText("This is an Amazon warehouse sticker")).toBeDefined();
    expect(api.analyzeScanUrl).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, "B07PGL2ZSL");
    await user.click(screen.getByRole("button", { name: /look up/i }));
    await waitFor(() => expect(api.analyzeScanUrl).toHaveBeenCalledWith("https://www.amazon.es/dp/B07PGL2ZSL", expect.anything()));
    expect(api.analyzeScanUrl).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("heading", { name: "Multivitamin" })).toBeDefined();
  });

  it("shows the reason about the materials in the language of the app", async () => {
    vi.mocked(api.getProduct).mockResolvedValue({
      gtin: "3017620422003", productName: "Boots", verdict: "non_vegetarian", assurance: "unverified", definitive: false,
      reason: "The upper is leather.", reasonCa: "La part superior és de cuir.", matchedIngredients: [], findings: [],
      classifierVersion: "x", traces: [], revision: 1, evidence: [], category: "other",
    });
    setLanguage("ca");
    renderScanner("/product/3017620422003");
    expect(await screen.findByText("La part superior és de cuir.")).toBeDefined();
    act(() => setLanguage("en"));
    expect(await screen.findByText("The upper is leather.")).toBeDefined();
    expect(screen.queryByText("La part superior és de cuir.")).toBeNull();
  });

  it("allows entering a barcode manually and searching for it", async () => {
    const user = userEvent.setup();
    const mockProduct: ProductResult = {
      gtin: "3017620422003",
      productName: "Nutella",
      brand: "Ferrero",
      verdict: "vegetarian",
      assurance: "external",
      definitive: false,
      reason: "Contains milk and whey powder.",
      matchedIngredients: ["milk", "whey"],
      findings: [
        {
          id: "milk",
          name: "Milk",
          matchedAlias: "milk",
          status: "vegetarian",
          reason: "Animal-derived milk product",
          substitutions: [],
        },
      ],
      classifierVersion: "1.0",
      traces: [],
      revision: 1,
      evidence: [],
    };

    vi.mocked(api.getProduct).mockResolvedValueOnce(mockProduct);

    renderScanner("/product");

    const input = screen.getByLabelText(/enter a barcode/i);
    expect(input).toBeDefined();

    await user.type(input, "3017620422003");
    expect((input as HTMLInputElement).value).toBe("3017620422003");

    const searchButton = screen.getByRole("button", { name: /look up/i });
    expect(searchButton).toBeDefined();

    await user.click(searchButton);

    await waitFor(() => {
      expect(api.getProduct).toHaveBeenCalledWith("3017620422003", expect.any(String));
    });

    expect(await screen.findByText("Nutella")).toBeDefined();
    expect(screen.getByText("Not vegan", { selector: ".verdict--banner" })).toBeDefined();
    expect(screen.getByText("Vegetarian", { selector: ".result-reason mark" })).toBeDefined();
  });

  it("handles QR/barcode camera detection event", async () => {
    const user = userEvent.setup();
    const mockProduct: ProductResult = {
      gtin: "3017620422003",
      productName: "Oat Milk",
      brand: "Oatly",
      verdict: "vegan",
      assurance: "external",
      definitive: false,
      reason: "Pure plant-based oat drink.",
      matchedIngredients: ["oats", "water"],
      findings: [],
      classifierVersion: "1.0",
      traces: [],
      revision: 1,
      evidence: [],
    };

    vi.mocked(api.getProduct).mockResolvedValueOnce(mockProduct);

    renderScanner("/product");

    const scanButton = screen.getByText("Simulate QR/Barcode Scan");
    await user.click(scanButton);

    await waitFor(() => {
      expect(api.getProduct).toHaveBeenCalledWith("3017620422003", expect.any(String));
    });

    expect(await screen.findByText("Oat Milk")).toBeDefined();
    expect(screen.getByText("Vegan", { selector: ".verdict" })).toBeDefined();
  });

  it("classifies typed ingredient text", async () => {
    const user = userEvent.setup();

    vi.mocked(api.classifyIngredientList).mockResolvedValueOnce({
      verdict: "vegan",
      assurance: "label_based",
      definitive: true,
      reason: "All identified ingredients appear plant-based.",
      findings: [],
      matchedIngredients: ["water", "sugar", "soy"],
      traces: [],
      classifierVersion: "1.0",
    });

    renderScanner("/product");

    const textarea = screen.getByPlaceholderText(/Ingredients: cocoa mass/i);
    expect(textarea).toBeDefined();

    fireEvent.change(textarea, { target: { value: "Water, sugar, soy lecithin" } });

    const checkButton = screen.getByRole("button", { name: /check ingredients/i });
    expect(checkButton).toBeDefined();

    fireEvent.click(checkButton);

    expect(await screen.findByText("All identified ingredients appear plant-based.")).toBeDefined();
    expect(api.classifyIngredientList).toHaveBeenCalledWith(
      { text: "Water, sugar, soy lecithin", reading: undefined },
      expect.anything(),
    );
  });

  it("shows an error banner when the API network request fails", async () => {
    vi.mocked(api.getProduct).mockRejectedValueOnce(
      new Error("Could not reach the Vegan Tools API. fetch failed"),
    );

    renderScanner("/product/3017620422003");

    expect(
      await screen.findByText(/Could not reach the Vegan Tools API. fetch failed/i),
    ).toBeDefined();
  });

  it("shows photo OCR recommendation card when product is not found in database", async () => {
    vi.mocked(api.getProduct).mockRejectedValueOnce(
      new Error("Product not found in Open Food Facts database."),
    );

    renderScanner("/product/9999999999999");

    expect(
      await screen.findByText(/Product not found in Open Food Facts database/i),
    ).toBeDefined();
    expect(
      screen.getByText(/take a photo of the ingredients list|pots fer una foto a l'etiqueta/i),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: /take photo of ingredient label|fes foto a l'etiqueta/i }),
    ).toBeDefined();
  });

  it("blurs the picture of a product with meat among the recent ones", () => {
    const recent = (gtin: string, verdict: string) => ({ gtin, productName: gtin, verdict, imageUrl: `https://example.com/${gtin}.jpg`, timestamp: 1 });
    localStorage.setItem("vegan-tools-recent-scans", JSON.stringify([recent("1", "non_vegetarian"), recent("2", "vegan")]));
    renderScanner("/product");
    const blurred = [...document.querySelectorAll(".recent-scan-img")].map((image) => image.classList.contains("is-sensitive-blurred"));
    expect(blurred).toEqual([true, false]);
  });

  it("persists successfully scanned products to recent scans in localStorage", async () => {
    const mockProduct: ProductResult = {
      gtin: "8410000000001",
      productName: "Tofu Bio",
      brand: "Taifun",
      verdict: "vegan",
      assurance: "external",
      definitive: true,
      reason: "Organic soya product.",
      matchedIngredients: ["soy"],
      findings: [],
      classifierVersion: "1.0",
      traces: [],
      revision: 1,
      evidence: [],
    };

    vi.mocked(api.getProduct).mockResolvedValueOnce(mockProduct);

    renderScanner("/product/8410000000001");

    expect(await screen.findByText("Tofu Bio")).toBeDefined();

    // Check localStorage contains the saved scan
    const saved = JSON.parse(localStorage.getItem("vegan-tools-recent-scans") || "[]");
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      gtin: "8410000000001",
      productName: "Tofu Bio",
      brand: "Taifun",
      verdict: "vegan",
    });
  });

  it("recognises a photographed ingredient label and copies it for correction", async () => {
    vi.mocked(api.analyzeScanPhoto).mockResolvedValueOnce({
      subject: "ingredient_label",
      title: "Granola",
      verdict: "probably_vegan",
      reason: "No animal-derived ingredient was recognised, but not every ingredient on the list could be verified.",
      concerns: [],
      alternatives: [],
      ingredientsText: "Oat flakes, sugar, sunflower oil",
      findings: [],
      traces: [],
      assurance: "label_based",
      sources: [],
    });

    renderScanner("/product");

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const testFile = new File(["dummy content"], "label.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [testFile] } });

    await waitFor(() => {
      expect(api.analyzeScanPhoto).toHaveBeenCalledWith(testFile, expect.anything());
    });
    expect(await screen.findByRole("heading", { name: "Granola" })).toBeDefined();
    await waitFor(() => {
      expect((screen.getByLabelText(/type the ingredients/i) as HTMLTextAreaElement).value).toBe(
        "Oat flakes, sugar, sunflower oil",
      );
    });
  });

  it("remembers what the photo showed when its text is corrected and checked again", async () => {
    const labelReading = { text: "Fariña, auga, unto, sa1", slaughter: ["unto"], secretion: [], unsure: [], unknown: [] };
    vi.mocked(api.analyzeScanPhoto).mockResolvedValueOnce({
      subject: "ingredient_label",
      title: "Pan",
      verdict: "non_vegetarian",
      reason: "Contains Unto.",
      concerns: [],
      alternatives: [],
      ingredientsText: labelReading.text,
      labelReading,
      findings: [],
      traces: [],
      assurance: "label_based",
      sources: [],
    });
    renderScanner("/product");
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [new File(["x"], "label.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByRole("heading", { name: "Pan" })).toBeDefined();
    const textarea = screen.getByLabelText(/type the ingredients/i);
    const check = () => fireEvent.click(screen.getByRole("button", { name: /check ingredients/i }));

    fireEvent.change(textarea, { target: { value: "Fariña, auga, unto, sal" } });
    check();
    await waitFor(() => expect(api.classifyIngredientList).toHaveBeenLastCalledWith(
      { text: "Fariña, auga, unto, sal", reading: labelReading }, expect.anything()));

    // Another list, typed from scratch.
    fireEvent.change(textarea, { target: { value: "" } });
    fireEvent.change(textarea, { target: { value: "Water, sugar" } });
    check();
    await waitFor(() => expect(api.classifyIngredientList).toHaveBeenLastCalledWith(
      { text: "Water, sugar", reading: undefined }, expect.anything()));
  });

  it("reads a code in a photo on the device instead of sending the photo away", async () => {
    readCodeFromPhoto.mockResolvedValueOnce("3017620422003");
    renderScanner("/product");
    const fileInput = screen.getByTestId("scan-photo-input") as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [new File(["x"], "barcode.jpg", { type: "image/jpeg" })] } });

    await waitFor(() => expect(api.getProduct).toHaveBeenCalledWith("3017620422003", expect.any(String)));
    expect(api.analyzeScanPhoto).not.toHaveBeenCalled();
  });

  it("shows an activity as not vegan with alternatives", async () => {
    vi.mocked(api.analyzeScanPhoto).mockResolvedValueOnce({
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

    renderScanner("/product");
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [new File(["x"], "horse.jpg", { type: "image/jpeg" })] } });

    expect(await screen.findByRole("heading", { name: "Horse riding" })).toBeDefined();
    expect(screen.getByText("Not vegan")).toBeDefined();
    expect(screen.getByText("Visit an animal sanctuary")).toBeDefined();
    expect(screen.getByText(/Automatic recognition/)).toBeDefined();
  });
});
