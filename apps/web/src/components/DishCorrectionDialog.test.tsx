// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MenuItem } from "@vegan-tools/domain";
import * as api from "../api";
import { DishCorrectionDialog } from "./DishCorrectionDialog";

const dish: MenuItem = {
  id: "d", originalName: "Crema", name: "Crema", description: "", price: "6,80 €",
  verdict: "probably_vegetarian", reason: "", modifications: [],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = (item: MenuItem) => {
  const submit = vi.spyOn(api, "submitDishFeedback").mockResolvedValue({ updatedDish: item, shared: true } as never);
  render(<DishCorrectionDialog item={item} menuId="m" restaurantId="r" isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
  return submit;
};
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save correction" }));

it("does not turn a doubtful dish into a sure one unless the person says so", async () => {
  const submit = open(dish);
  expect(screen.getByRole("group", { name: "What is it?" }).querySelector('[aria-pressed="true"]')).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "To vegan" }));
  save();
  await waitFor(() => expect(submit.mock.calls[0]![2]).toMatchObject({ verdict: "probably_vegetarian", targetModification: "vegan" }));
});

it("does not say that a vegan dish can be adapted", async () => {
  const submit = open({ ...dish, verdict: "vegetarian", modifiableTo: "vegan" });
  fireEvent.click(screen.getByRole("button", { name: "Vegan" }));
  expect(screen.queryByRole("group", { name: "Can they adapt it?" })).toBeNull();
  save();
  await waitFor(() => expect(submit.mock.calls[0]![2]).toMatchObject({ verdict: "vegan", targetModification: undefined }));
});
