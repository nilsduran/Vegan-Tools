// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MenuView } from "./MenuView.js";
import * as api from "../api.js";
import type { MenuDraft } from "@vegan-tools/domain";

vi.mock("../api.js", () => ({
  submitDishFeedback: vi.fn(),
  updateRestaurantNotes: vi.fn(),
  reanalyzeMenuDraft: vi.fn(),
  resolveApiUrl: (url: string) => url,
  sourcePdfPageUrl: (url: string, page: number) => `${url}#page=${page}`,
}));

describe("MenuView and DishCorrectionDialog Form UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  const sampleMenu: MenuDraft = {
    id: "menu-test-1",
    editToken: "token-test-1",
    status: "ready",
    restaurantName: "Trattoria Vegana",
    sourceLabel: "Uploaded menu",
    sourceFiles: [],
    sourceCapturedAt: new Date().toISOString(),
    originalLanguage: "ca",
    sections: [
      {
        id: "sec-1",
        name: "Pastes",
        nameCa: "Pastes",
        items: [
          {
            id: "dish-tagliatelle",
            originalName: "Tagliatelle al pesto",
            name: "Tagliatelle al pesto",
            description: "Fresh pasta with basil pesto",
            price: "11,00 €",
            verdict: "vegan",
            reason: "Vegetable ingredients",
            reasonCa: "Ingredients vegetals",
            modifications: [],
          },
        ],
      },
    ],
    createdAt: new Date().toISOString(),
    originalDeleteAt: new Date().toISOString(),
  };

  const item = sampleMenu.sections[0]!.items[0]!;
  const arriving = (patch: Partial<MenuDraft>): MenuDraft => ({
    ...sampleMenu,
    status: "processing",
    stage: "reading",
    sections: [{
      ...sampleMenu.sections[0]!,
      items: [
        { ...item, verdict: "unknown", reason: "", reasonCa: undefined, checking: true },
        { ...item, id: "dish-lasagne", name: "Lasagne", originalName: "Lasagne", verdict: "non_vegetarian" },
      ],
    }],
    ...patch,
  });

  it("shows arriving dishes without calling them vegan, and all of them stay when the menu is ready", () => {
    const { container, rerender } = render(<MenuView menu={arriving({})} />);
    expect(container.querySelector(".menu-reading-status")?.textContent).toMatch(/2 (?:dishes|plats)/);
    expect(screen.getByText(/^(?:Being checked|S'està comprovant)$/)).toBeTruthy();
    expect(container.querySelector(".menu-diet-label-vegan")).toBeNull();
    expect([...container.querySelectorAll<HTMLButtonElement>(".menu-filter-bar button")].every((button) => button.disabled)).toBe(true);

    const [vegan, meat] = arriving({}).sections[0]!.items;
    rerender(<MenuView menu={{ ...sampleMenu, sections: [{ ...sampleMenu.sections[0]!, items: [{ ...vegan!, ...item, checking: undefined }, meat!] }] }} />);
    expect(container.querySelectorAll("article.menu-dish")).toHaveLength(2);
    expect(container.querySelector(".menu-diet-label-vegan")).toBeTruthy();
    expect(container.querySelector(".menu-reading-status")).toBeNull();
  });

  it("says that a menu cut short is incomplete and its vegan dishes are not checked", () => {
    const { container } = render(<MenuView menu={arriving({ status: "failed", stage: undefined })} onEditSources={() => {}} />);
    expect(screen.getByRole("alert").textContent).toMatch(/stopped halfway|tallat a mig fer/);
    expect(screen.getByText(/^(?:Not checked|Sense comprovar)$/)).toBeTruthy();
    expect(container.querySelectorAll("article.menu-dish")).toHaveLength(2);
  });

  it("opens correction modal, submits feedback and triggers update callback", async () => {
    const user = userEvent.setup();
    const onUpdateMenu = vi.fn();

    vi.mocked(api.submitDishFeedback).mockResolvedValueOnce({
      menu: sampleMenu,
      updatedDish: {
        id: "dish-tagliatelle",
        originalName: "Tagliatelle al pesto",
        name: "Tagliatelle al pesto",
        description: "Fresh pasta with basil pesto",
        price: "11,00 €",
        verdict: "non_vegetarian",
        reason: "Contains egg (fresh pasta is made with eggs)",
        reasonCa: "Conté ou (la pasta fresca porta ou)",
        modifiableTo: "vegan",
        modifications: [
          {
            target: "vegan",
            note: "Ask for dried pasta",
            noteCa: "Demanar pasta seca",
          },
        ],
      },
    });

    render(<MenuView menu={sampleMenu} onUpdateMenu={onUpdateMenu} />);

    expect(screen.getByText("Tagliatelle al pesto")).toBeDefined();

    const editButton = screen.getByRole("button", { name: /correct dish/i });
    await user.click(editButton);

    expect(await screen.findByText(/Dish correction/i)).toBeDefined();

    const noteInput = screen.getByRole("textbox");
    await user.clear(noteInput);
    await user.type(noteInput, "pasta port ous");

    const saveButton = screen.getByRole("button", { name: /save correction/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(api.submitDishFeedback).toHaveBeenCalledWith(
        "menu-test-1",
        "dish-tagliatelle",
        expect.objectContaining({
          rawNote: "pasta port ous",
        }),
        "token-test-1",
      );
    });

    expect(onUpdateMenu).toHaveBeenCalled();
  });

  it("triggers menu reanalysis when clicking Reanalyze button", async () => {
    const user = userEvent.setup();
    const onUpdateMenu = vi.fn();
    const menuWithSources: MenuDraft = {
      ...sampleMenu,
      sourceFiles: [{ name: "menu.pdf", mimeType: "application/pdf", url: "/v1/sources/menu.pdf" }],
    };

    vi.mocked(api.reanalyzeMenuDraft).mockResolvedValueOnce({
      ...menuWithSources,
      restaurantName: "Trattoria Vegana (Reanalyzed)",
    });

    render(<MenuView menu={menuWithSources} onUpdateMenu={onUpdateMenu} />);

    const reanalyzeBtn = screen.getByRole("button", { name: /reanalitza|reanalyze/i });
    expect(reanalyzeBtn).toBeDefined();

    await user.click(reanalyzeBtn);

    await waitFor(() => {
      expect(api.reanalyzeMenuDraft).toHaveBeenCalledWith(
        "menu-test-1",
        "token-test-1",
        { highAccuracy: true },
      );
    });

    expect(onUpdateMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantName: "Trattoria Vegana (Reanalyzed)",
      }),
    );
  });
});
