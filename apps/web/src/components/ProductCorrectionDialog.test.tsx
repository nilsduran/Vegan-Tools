// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ProductResult } from "@vegan-tools/domain";
import * as api from "../api";
import { reasonUnderBand } from "../utils/verdict";
import { ProductCorrectionDialog } from "./ProductCorrectionDialog";

const product: ProductResult = {
  gtin: "4006381333931", productName: "Galetes", verdict: "vegetarian", assurance: "external", definitive: false,
  reason: "Contains milk.", matchedIngredients: [], findings: [], classifierVersion: "x", traces: [], revision: 1, evidence: [],
};
const correction = { verdict: "vegan" as const, reason: "New recipe", correctedAt: "2026-12-29T00:00:00Z" };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open(context: "diet" | "general" = "diet") {
  const onSaved = vi.fn();
  render(<ProductCorrectionDialog product={product} reason="Contains milk." context={context} onClose={vi.fn()} onSaved={onSaved} />);
  return onSaved;
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save correction" }));

it("does not leave the old reason under a new verdict", async () => {
  const submit = vi.spyOn(api, "correctProductVerdict").mockResolvedValue(correction);
  const onSaved = open();
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Contains milk.");
  fireEvent.click(screen.getByRole("button", { name: "Vegan" }));
  save();
  expect((await screen.findByRole("status")).textContent).toContain("Everyone will see the change");
  expect(submit).toHaveBeenCalledWith(product.gtin, { verdict: "vegan", rawNote: "" });
  expect(onSaved).toHaveBeenCalledWith(correction);
});

it("says that it is saved only when the API does", async () => {
  vi.spyOn(api, "correctProductVerdict").mockRejectedValue(new TypeError("Failed to fetch"));
  const onSaved = open();
  save();
  expect((await screen.findByRole("alert")).textContent).toContain("Your change was not saved");
  expect(screen.queryByRole("status")).toBeNull();
  expect(onSaved).not.toHaveBeenCalled();
});

it("does not offer «vegetarian» for what is not eaten", () => {
  open("general");
  expect(screen.queryByRole("button", { name: "Vegetarian" })).toBeNull();
});

it("does not say «Vegetarian» twice when nobody explained the correction", () => {
  expect(reasonUnderBand("Vegetarian (no meat or fish)", "en")).toBe("No meat or fish.");
  expect(reasonUnderBand("Vegetarià (sense carn ni peix)", "en")).toBe("Sense carn ni peix.");
});
