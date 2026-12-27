// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ResourcesPage } from "./ResourcesPage";
import { setLanguage } from "../i18n";

const PUBLIC_DIR = resolve(__dirname, "../../public");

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

  it("opens with the statement and goes straight to the game", () => {
    renderPage("ca");
    expect(screen.getByRole("heading", { level: 1, name: "Algú, no alguna cosa." })).toBeDefined();
    expect(screen.getAllByRole("heading", { level: 2 })[0]?.textContent).toBe("Endevina qui");
  });

  it("plays the guessing game to the end, right or wrong, and starts again", () => {
    renderPage("ca");
    const guess = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

    guess("El porc"); // wrong: it is the sheep
    expect(screen.getByText("Sorpresa.")).toBeDefined();
    guess("L'ovella"); // already answered: it does not change
    expect(screen.getByText("Sorpresa.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Nature, 2001" })).toBeDefined();
    guess("Següent");
    guess("El borinot");
    expect(screen.getByText("L'has encertat.")).toBeDefined();
    guess("Següent");
    guess("El porc");
    guess("Següent");
    guess("El peix");
    guess("Següent");

    expect(document.activeElement).toBe(screen.getByText("Cap d'ells no hauria de passar una prova per merèixer viure."));
    guess("Torna a jugar");
    expect(screen.getByText("1 / 4")).toBeDefined();
  });

  it("offers videos, documentaries with a content warning, and books with the affiliate notice", () => {
    renderPage("ca");
    expect(screen.getByRole("button", { name: /Em vaig fer vegà de broma/ })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Documentals" }));
    for (const title of ["Dominion", "Blackfish", "Seaspiracy", "The Game Changers"]) {
      expect(screen.getByRole("heading", { name: title })).toBeDefined();
    }
    expect(screen.getAllByText("Conté imatges reals d'animals que pateixen.")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Llibres" }));
    expect(screen.getByRole("heading", { name: "The Sexual Politics of Meat" })).toBeDefined();
    expect(screen.getByText(/Com a afiliat d'Amazon/)).toBeDefined();
    // Melanie Joy's book has a Catalan edition; the rest link to the English one.
    expect(screen.getByRole("link", { name: "Web de l'autora" })).toBeDefined();
    expect(
      screen.getAllByRole("link", { name: "Associació Vegana de Catalunya" }).map((link) => link.getAttribute("href")),
    ).toContain(
      "https://associacioveganacatalunya.org/producte/per-que-ens-estimem-els-gossos-ens-mengem-els-porcs-i-ens-vestim-amb-les-vaques/",
    );
    expect(screen.getAllByRole("link", { name: "Amazon" })).toHaveLength(2);
  });

  it("says in words what the farmland chart shows", () => {
    renderPage("en");
    expect(screen.getByRole("img", { name: /75% would be set free and 25% would be enough/ })).toBeDefined();
  });

  it("suggests one organisation for the world and one from Catalonia, not sanctuaries", () => {
    const { container } = renderPage("ca");
    for (const name of ["The Humane League", "Associació Vegana de Catalunya"]) {
      expect(screen.getByRole("link", { name })).toBeDefined();
    }
    expect(container.textContent).not.toMatch(/santuari/i);
  });

  it("asks people to tell their friends about Vegan Tools and copies the link when the browser can't share", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, language: "ca", share: undefined, clipboard: { writeText } });
    try {
      renderPage("ca");
      fireEvent.click(screen.getByRole("button", { name: "Digues-ho als amics" }));
      expect(await screen.findByRole("button", { name: "Enllaç copiat!" })).toBeDefined();
      expect(writeText).toHaveBeenCalledWith(window.location.origin);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows real posters, covers and thumbnails from our own site, with no players, and drops the links that died", () => {
    const { container } = renderPage("en");
    const seen = links(container);
    const images: string[] = [];
    const collect = () => images.push(...[...container.querySelectorAll("img")].map((img) => img.getAttribute("src")!));
    collect();
    for (const name of ["Documentaries", "Books"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      seen.push(...links(container));
      collect();
    }
    expect(container.querySelector("iframe")).toBeNull();
    expect(images).toHaveLength(12);
    for (const src of images) expect(existsSync(`${PUBLIC_DIR}${src}`), src).toBe(true);
    // Expired domain, now a pirate streaming site; and two Amazon pages that no longer exist.
    expect(seen.join(" ")).not.toMatch(/blackfishmovie\.com|1785044243|B07DY7F868/);
    expect(seen.every((url) => url.startsWith("https://"))).toBe(true);
  });

  it("has every text translated into Catalan", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    renderPage("ca");
    for (const name of ["Documentals", "Llibres"]) fireEvent.click(screen.getByRole("button", { name }));
    for (const name of ["El porc", "Següent", "El porc", "Següent", "El porc", "Següent", "El porc", "Següent"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(warn.mock.calls.filter(([message]) => String(message).includes("[i18n]"))).toEqual([]);
  });
});
