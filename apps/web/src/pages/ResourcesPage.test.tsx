// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ResourcesPage } from "./ResourcesPage";
import { setLanguage } from "../i18n";

const renderPage = (language: "ca" | "en") => {
  setLanguage(language);
  return render(
    <MemoryRouter>
      <ResourcesPage />
    </MemoryRouter>,
  );
};

const links = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLAnchorElement>("a[href^='http']")].map((link) => link.href);

describe("ResourcesPage", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens with the statement, and its jump links lead to sections that exist", () => {
    const { container } = renderPage("ca");
    expect(screen.getByRole("heading", { level: 1, name: "Algú, no alguna cosa." })).toBeDefined();

    const jumps = within(screen.getByRole("navigation", { name: "Seccions" })).getAllByRole("link");
    expect(jumps.length).toBeGreaterThan(2);
    for (const jump of jumps) expect(container.querySelector(jump.getAttribute("href")!)).not.toBeNull();
  });

  it("plays the guessing game to the end, right or wrong, and starts again", () => {
    renderPage("ca");
    const guess = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

    guess("El porc"); // wrong: it is the sheep
    expect(screen.getByText("Sorpresa.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Nature, 2001" })).toBeDefined();
    guess("Següent");
    guess("El borinot");
    expect(screen.getByText("L'has encertat.")).toBeDefined();
    guess("Següent");
    guess("El porc");
    guess("Següent");
    guess("El peix");
    guess("I doncs?");

    expect(screen.getByText("Cap d'ells no hauria de passar una prova per merèixer viure.")).toBeDefined();
    guess("Torna a jugar");
    expect(screen.getByText("1 / 4")).toBeDefined();
  });

  it("offers videos, documentaries with a content warning, and books with the affiliate notice", () => {
    renderPage("ca");
    expect(screen.getByRole("button", { name: /Em vaig fer vegà de broma/ })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Un vespre/ }));
    for (const title of ["Dominion", "Blackfish", "Seaspiracy", "The Game Changers"]) {
      expect(screen.getByRole("heading", { name: title })).toBeDefined();
    }
    expect(screen.getAllByText("Conté imatges reals d'animals que pateixen.")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: /Uns quants dies/ }));
    expect(screen.getByRole("heading", { name: "The Sexual Politics of Meat" })).toBeDefined();
    expect(screen.getByText(/Com a afiliat d'Amazon/)).toBeDefined();
  });

  it("compares the farmland in use today and eating plants", () => {
    renderPage("en");
    expect(screen.getByRole("img", { name: "10 of 40 fields in use; 30 free" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByRole("img", { name: "40 of 40 fields in use" })).toBeDefined();
  });

  it("requests no images or players from third parties, and drops the links that died", () => {
    const { container } = renderPage("en");
    const seen = links(container);
    for (const name of [/An evening/, /A few days/]) {
      fireEvent.click(screen.getByRole("button", { name }));
      seen.push(...links(container));
    }
    expect(container.querySelectorAll("img, iframe")).toHaveLength(0);
    // Expired domain, now a pirate streaming site; and two Amazon pages that no longer exist.
    expect(seen.join(" ")).not.toMatch(/blackfishmovie\.com|1785044243|B07DY7F868/);
    expect(seen.every((url) => url.startsWith("https://"))).toBe(true);
  });

  it("has every text translated into Catalan", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    renderPage("ca");
    for (const name of [/Un vespre/, /Uns quants dies/, "Avui"]) fireEvent.click(screen.getByRole("button", { name }));
    for (const name of ["El porc", "Següent", "El porc", "Següent", "El porc", "Següent", "El porc", "I doncs?"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(warn.mock.calls.filter(([message]) => String(message).includes("[i18n]"))).toEqual([]);
  });
});
